import { clamp } from './noise';
import {
  MAX_TRAVERSABLE_SLOPE_DEG,
  PLAYABLE_HALF,
  ROVER_CLEARANCE_M,
  SOIL_PROPERTIES,
  sampleHeight,
  sampleSlopeDeg,
  sampleSoilType,
} from './terrain';
import type { RockObstacle, RouteResult, Vec2, Vec3 } from './types';

export const GRID_HALF = PLAYABLE_HALF; // 54m
export const CELL_SIZE = 1.5; // 1.5m grid resolution
export const GRID_RES = Math.round((GRID_HALF * 2) / CELL_SIZE) + 1; // 73 x 73 = 5,329 cells

interface TerrainGridCache {
  heights: Float32Array;
  slopes: Float32Array;
  soilCost: Float32Array;
  staticBlocked: Uint8Array;
}

let cachedGrid: TerrainGridCache | null = null;

export function invalidateTerrainGrid(): void {
  cachedGrid = null;
}

export function getTerrainGrid(): TerrainGridCache {
  if (cachedGrid) return cachedGrid;

  const total = GRID_RES * GRID_RES;
  const heights = new Float32Array(total);
  const slopes = new Float32Array(total);
  const soilCost = new Float32Array(total);
  const staticBlocked = new Uint8Array(total);

  for (let gz = 0; gz < GRID_RES; gz++) {
    const z = gridToWorld(gz);
    for (let gx = 0; gx < GRID_RES; gx++) {
      const x = gridToWorld(gx);
      const idx = gz * GRID_RES + gx;
      heights[idx] = sampleHeight(x, z);
      const s = sampleSlopeDeg(x, z);
      slopes[idx] = s;
      soilCost[idx] = SOIL_PROPERTIES[sampleSoilType(x, z)].costMultiplier;

      // Perimeter buffer + impassable slopes
      const edge = gx === 0 || gz === 0 || gx === GRID_RES - 1 || gz === GRID_RES - 1;
      staticBlocked[idx] = edge || s > MAX_TRAVERSABLE_SLOPE_DEG ? 1 : 0;
    }
  }

  cachedGrid = { heights, slopes, soilCost, staticBlocked };
  return cachedGrid;
}

export function gridToWorld(gi: number): number {
  return -GRID_HALF + gi * CELL_SIZE;
}

export function worldToGrid(w: number): number {
  return Math.round((w + GRID_HALF) / CELL_SIZE);
}

function inBounds(gx: number, gz: number): boolean {
  return gx >= 0 && gx < GRID_RES && gz >= 0 && gz < GRID_RES;
}

/**
 * Min-heap priority queue for fast deterministic A* expansion.
 */
class MinHeap {
  private nodes: Int32Array;
  private scores: Float32Array;
  private size = 0;

  constructor(capacity: number) {
    this.nodes = new Int32Array(capacity);
    this.scores = new Float32Array(capacity);
  }

  get length(): number {
    return this.size;
  }

  push(node: number, score: number): void {
    let i = this.size++;
    this.nodes[i] = node;
    this.scores[i] = score;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.scores[p] <= this.scores[i]) break;
      this.swap(i, p);
      i = p;
    }
  }

  pop(): number {
    const top = this.nodes[0];
    this.size--;
    if (this.size > 0) {
      this.nodes[0] = this.nodes[this.size];
      this.scores[0] = this.scores[this.size];
      this.sinkDown(0);
    }
    return top;
  }

  private sinkDown(i: number): void {
    while (true) {
      let smallest = i;
      const l = (i << 1) + 1;
      const r = l + 1;
      if (l < this.size && this.scores[l] < this.scores[smallest]) smallest = l;
      if (r < this.size && this.scores[r] < this.scores[smallest]) smallest = r;
      if (smallest === i) break;
      this.swap(i, smallest);
      i = smallest;
    }
  }

  private swap(a: number, b: number): void {
    const tn = this.nodes[a];
    this.nodes[a] = this.nodes[b];
    this.nodes[b] = tn;
    const ts = this.scores[a];
    this.scores[a] = this.scores[b];
    this.scores[b] = ts;
  }
}

/**
 * Builds an obstacle occupancy + proximity cost map for the current rocks.
 */
function buildDynamicCostMap(rocks: RockObstacle[], clearance = ROVER_CLEARANCE_M): {
  blocked: Uint8Array;
  proximityPenalty: Float32Array;
} {
  const grid = getTerrainGrid();
  const total = GRID_RES * GRID_RES;
  const blocked = new Uint8Array(grid.staticBlocked);
  const proximityPenalty = new Float32Array(total);

  for (let i = 0; i < rocks.length; i++) {
    const rock = rocks[i];
    const effectiveRadius = rock.radius * Math.max(rock.stretchX, rock.stretchZ) + clearance;
    const softRadius = effectiveRadius + 2.6;

    const minX = clamp(Math.floor((rock.x - softRadius + GRID_HALF) / CELL_SIZE), 0, GRID_RES - 1);
    const maxX = clamp(Math.ceil((rock.x + softRadius + GRID_HALF) / CELL_SIZE), 0, GRID_RES - 1);
    const minZ = clamp(Math.floor((rock.z - softRadius + GRID_HALF) / CELL_SIZE), 0, GRID_RES - 1);
    const maxZ = clamp(Math.ceil((rock.z + softRadius + GRID_HALF) / CELL_SIZE), 0, GRID_RES - 1);

    for (let gz = minZ; gz <= maxZ; gz++) {
      const wz = gridToWorld(gz);
      for (let gx = minX; gx <= maxX; gx++) {
        const wx = gridToWorld(gx);
        const d = Math.hypot(wx - rock.x, wz - rock.z);
        const idx = gz * GRID_RES + gx;
        if (d <= effectiveRadius) {
          blocked[idx] = 1;
        } else if (d < softRadius) {
          const prox = 1 - (d - effectiveRadius) / (softRadius - effectiveRadius);
          proximityPenalty[idx] = Math.max(proximityPenalty[idx], prox * prox * 2.4);
        }
      }
    }
  }

  return { blocked, proximityPenalty };
}

/**
 * Checks if a world coordinate is free of obstacles & steep canyon walls.
 */
export function isPointClear(x: number, z: number, rocks: RockObstacle[], padding = ROVER_CLEARANCE_M): boolean {
  if (Math.abs(x) > PLAYABLE_HALF - 1 || Math.abs(z) > PLAYABLE_HALF - 1) return false;
  if (sampleSlopeDeg(x, z) > MAX_TRAVERSABLE_SLOPE_DEG) return false;
  for (let i = 0; i < rocks.length; i++) {
    const r = rocks[i];
    const eff = r.radius * Math.max(r.stretchX, r.stretchZ) + padding;
    if (Math.hypot(x - r.x, z - r.z) <= eff) return false;
  }
  return true;
}

/**
 * Checks if a line segment between two world points clears all blocked grid cells.
 */
function segmentClear(
  a: Vec2,
  b: Vec2,
  blocked: Uint8Array,
  startIdx: number
): boolean {
  const dist = Math.hypot(b.x - a.x, b.z - a.z);
  const steps = Math.max(3, Math.ceil(dist / 0.5));
  for (let s = 1; s < steps; s++) {
    const t = s / steps;
    const x = a.x + (b.x - a.x) * t;
    const z = a.z + (b.z - a.z) * t;
    const gx = worldToGrid(x);
    const gz = worldToGrid(z);
    if (!inBounds(gx, gz)) return false;
    const idx = gz * GRID_RES + gx;
    if (blocked[idx] && (idx !== startIdx || s > 1)) return false;
  }
  return true;
}

/**
 * Smooths raw grid nodes into natural curved driving waypoints using
 * constrained string-pulling + linear resampling (no cutting through obstacles).
 */
function smoothAndLiftPath(
  raw: Vec2[],
  blocked: Uint8Array,
  startIdx: number,
  sampleSpacing = 1.0
): { points: Vec3[]; distance: number; maxSlopeDeg: number; avgSlopeDeg: number } {
  if (raw.length === 0) {
    return { points: [], distance: 0, maxSlopeDeg: 0, avgSlopeDeg: 0 };
  }

  // Constrained string pulling (keep only necessary corner anchors)
  const anchors: Vec2[] = [raw[0]];
  let current = 0;
  while (current < raw.length - 1) {
    let furthest = current + 1;
    // Limit skip window so curves follow gentle slope contours
    const maxLook = Math.min(raw.length - 1, current + 12);
    for (let j = maxLook; j > current + 1; j--) {
      if (segmentClear(raw[current], raw[j], blocked, startIdx)) {
        furthest = j;
        break;
      }
    }
    anchors.push(raw[furthest]);
    current = furthest;
  }

  // Gentle corner rounding via Chaikin subdivision (validated against blocked cells)
  let poly = anchors;
  if (poly.length >= 3) {
    const rounded: Vec2[] = [poly[0]];
    for (let i = 0; i < poly.length - 1; i++) {
      const p0 = poly[i];
      const p1 = poly[i + 1];
      if (i === 0) {
        const q = { x: p0.x * 0.25 + p1.x * 0.75, z: p0.z * 0.25 + p1.z * 0.75 };
        if (segmentClear(p0, q, blocked, startIdx)) rounded.push(q);
      } else if (i === poly.length - 2) {
        const q = { x: p0.x * 0.75 + p1.x * 0.25, z: p0.z * 0.75 + p1.z * 0.25 };
        if (segmentClear(rounded[rounded.length - 1], q, blocked, startIdx)) rounded.push(q);
      } else {
        const a = { x: p0.x * 0.75 + p1.x * 0.25, z: p0.z * 0.75 + p1.z * 0.25 };
        const b = { x: p0.x * 0.25 + p1.x * 0.75, z: p0.z * 0.25 + p1.z * 0.75 };
        if (
          segmentClear(rounded[rounded.length - 1], a, blocked, startIdx) &&
          segmentClear(a, b, blocked, startIdx)
        ) {
          rounded.push(a, b);
        } else {
          rounded.push(p1);
        }
      }
    }
    rounded.push(poly[poly.length - 1]);
    poly = rounded;
  }

  // Resample densely onto true terrain surface heights
  const points: Vec3[] = [];
  let distance = 0;
  let maxSlopeDeg = 0;
  let slopeSum = 0;
  let slopeSamples = 0;

  for (let i = 0; i < poly.length; i++) {
    const cur = poly[i];
    if (i === 0) {
      const y = sampleHeight(cur.x, cur.z);
      points.push({ x: cur.x, y, z: cur.z });
      continue;
    }
    const prev = poly[i - 1];
    const segLen = Math.hypot(cur.x - prev.x, cur.z - prev.z);
    const steps = Math.max(1, Math.ceil(segLen / sampleSpacing));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const x = prev.x + (cur.x - prev.x) * t;
      const z = prev.z + (cur.z - prev.z) * t;
      const y = sampleHeight(x, z);
      const last = points[points.length - 1];
      distance += Math.hypot(x - last.x, z - last.z);
      const sl = sampleSlopeDeg(x, z);
      if (sl > maxSlopeDeg) maxSlopeDeg = sl;
      slopeSum += sl;
      slopeSamples++;
      points.push({ x, y, z });
    }
  }

  return {
    points,
    distance,
    maxSlopeDeg,
    avgSlopeDeg: slopeSamples > 0 ? slopeSum / slopeSamples : 0,
  };
}

const NEIGHBORS: ReadonlyArray<[number, number, number]> = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
];

export interface PlanOptions {
  /** 'slope-aware' adds quadratic slope, loose-sand soil penalty & rock margin; 'distance-only' minimizes Euclidean length while still avoiding blocked cells */
  mode?: 'slope-aware' | 'distance-only';
  clearance?: number;
  /** Optional AutoNav Local discovery filter: only treat rock IDs in this set as known obstacles */
  knownRockIds?: Set<string>;
}

/**
 * Computes an A* route from start to goal on the Martian terrain grid.
 * Never uses fake or prerecorded paths.
 */
export function planRouteAStar(
  start: Vec2,
  goal: Vec2,
  rocks: RockObstacle[],
  options: PlanOptions = {}
): RouteResult {
  const t0 = performance.now();
  const mode = options.mode ?? 'slope-aware';
  const clearance = options.clearance ?? ROVER_CLEARANCE_M;
  const activeRocks = options.knownRockIds
    ? rocks.filter((r) => options.knownRockIds!.has(r.id))
    : rocks;

  const grid = getTerrainGrid();
  const { blocked, proximityPenalty } = buildDynamicCostMap(activeRocks, clearance);

  const sx = clamp(worldToGrid(start.x), 1, GRID_RES - 2);
  const sz = clamp(worldToGrid(start.z), 1, GRID_RES - 2);
  const gx = clamp(worldToGrid(goal.x), 0, GRID_RES - 1);
  const gz = clamp(worldToGrid(goal.z), 0, GRID_RES - 1);

  const startIdx = sz * GRID_RES + sx;
  const goalIdx = gz * GRID_RES + gx;

  // Reject out-of-bounds, steep hazard, or rock-blocked destinations explicitly
  if (Math.abs(goal.x) > PLAYABLE_HALF - 1 || Math.abs(goal.z) > PLAYABLE_HALF - 1) {
    return {
      found: false,
      reason: 'Waypoint lies outside the navigable canyon floor.',
      points: [],
      rawPoints: [],
      distance: 0,
      maxSlopeDeg: 0,
      avgSlopeDeg: 0,
      nodesExpanded: 0,
      computeMs: performance.now() - t0,
      blockedTarget: true,
    };
  }

  if (blocked[goalIdx]) {
    const slope = grid.slopes[goalIdx];
    const reason =
      slope > MAX_TRAVERSABLE_SLOPE_DEG
        ? `Waypoint blocked: terrain slope ${slope.toFixed(1)}° exceeds ${MAX_TRAVERSABLE_SLOPE_DEG}° limit.`
        : 'Waypoint blocked by obstacle or rover clearance zone.';
    return {
      found: false,
      reason,
      points: [],
      rawPoints: [],
      distance: 0,
      maxSlopeDeg: 0,
      avgSlopeDeg: 0,
      nodesExpanded: 0,
      computeMs: performance.now() - t0,
      blockedTarget: true,
    };
  }

  // Allow rover to escape if a dynamic rock spawned directly overlapping its start cell
  const total = GRID_RES * GRID_RES;
  const gScore = new Float32Array(total);
  gScore.fill(Infinity);
  const cameFrom = new Int32Array(total);
  cameFrom.fill(-1);
  const closed = new Uint8Array(total);

  const open = new MinHeap(total);
  gScore[startIdx] = 0;

  const heuristic = (ax: number, az: number) =>
    Math.hypot(gx - ax, gz - az) * CELL_SIZE;

  open.push(startIdx, heuristic(sx, sz));
  let nodesExpanded = 0;
  let reached = false;

  while (open.length > 0) {
    const curIdx = open.pop();
    if (closed[curIdx]) continue;
    closed[curIdx] = 1;
    nodesExpanded++;

    if (curIdx === goalIdx) {
      reached = true;
      break;
    }

    const cx = curIdx % GRID_RES;
    const cz = (curIdx - cx) / GRID_RES;
    const curH = grid.heights[curIdx];

    const minDistCheck = activeRocks;
    const isEscapingCell = (idx: number, fromIdx: number) => {
      // Allow moving OUT of a rock clearance buffer if the rover started slightly close (e.g. Manual or close drop)
      if (!blocked[fromIdx]) return false;
      const fx = gridToWorld(fromIdx % GRID_RES);
      const fz = gridToWorld((fromIdx - (fromIdx % GRID_RES)) / GRID_RES);
      const nx = gridToWorld(idx % GRID_RES);
      const nz = gridToWorld((idx - (idx % GRID_RES)) / GRID_RES);
      let minCur = Infinity;
      let minNext = Infinity;
      for (let r = 0; r < minDistCheck.length; r++) {
        const rk = minDistCheck[r];
        const dc = Math.hypot(fx - rk.x, fz - rk.z) - rk.radius * Math.max(rk.stretchX, rk.stretchZ);
        const dn = Math.hypot(nx - rk.x, nz - rk.z) - rk.radius * Math.max(rk.stretchX, rk.stretchZ);
        if (dc < minCur) minCur = dc;
        if (dn < minNext) minNext = dn;
      }
      return minNext > minCur + 0.05 && minNext > 0.65;
    };

    for (let i = 0; i < NEIGHBORS.length; i++) {
      const [dx, dz, stepMult] = NEIGHBORS[i];
      const nx = cx + dx;
      const nz = cz + dz;
      if (!inBounds(nx, nz)) continue;

      const nIdx = nz * GRID_RES + nx;
      if (closed[nIdx]) continue;
      if (blocked[nIdx] && !isEscapingCell(nIdx, curIdx)) continue;

      // Prevent diagonal corner cutting through rocks/cliffs (except when escaping start cell)
      if (dx !== 0 && dz !== 0 && !blocked[curIdx]) {
        const adj1 = cz * GRID_RES + (cx + dx);
        const adj2 = (cz + dz) * GRID_RES + cx;
        if (blocked[adj1] || blocked[adj2]) continue;
      }

      const stepDist = stepMult * CELL_SIZE;
      let moveCost = stepDist;

      if (mode === 'slope-aware') {
        const nSlope = grid.slopes[nIdx];
        const slopeRatio = nSlope / MAX_TRAVERSABLE_SLOPE_DEG;
        const heightDelta = Math.abs(grid.heights[nIdx] - curH);
        const gradePenalty = heightDelta * 1.45;
        const slopePenalty = slopeRatio * slopeRatio * 4.4 * stepDist;
        const rockMargin = proximityPenalty[nIdx] * stepDist;
        const soilMult = grid.soilCost[nIdx];
        moveCost = stepDist * soilMult + gradePenalty + slopePenalty + rockMargin;
      }

      const tentativeG = gScore[curIdx] + moveCost;
      if (tentativeG < gScore[nIdx]) {
        cameFrom[nIdx] = curIdx;
        gScore[nIdx] = tentativeG;
        open.push(nIdx, tentativeG + heuristic(nx, nz));
      }
    }
  }

  if (!reached) {
    return {
      found: false,
      reason: 'No safe traversable route exists around current obstacles and slopes.',
      points: [],
      rawPoints: [],
      distance: 0,
      maxSlopeDeg: 0,
      avgSlopeDeg: 0,
      nodesExpanded,
      computeMs: performance.now() - t0,
      blockedTarget: false,
    };
  }

  // Reconstruct raw path from goal back to start
  const raw: Vec2[] = [];
  let trace = goalIdx;
  while (trace !== -1) {
    const tx = trace % GRID_RES;
    const tz = (trace - tx) / GRID_RES;
    raw.push({ x: gridToWorld(tx), z: gridToWorld(tz) });
    trace = cameFrom[trace];
  }
  raw.reverse();

  // Anchor exact start & goal world coordinates
  raw[0] = { x: start.x, z: start.z };
  raw[raw.length - 1] = { x: goal.x, z: goal.z };

  const smoothed = smoothAndLiftPath(raw, blocked, startIdx, 0.9);
  return {
    found: true,
    points: smoothed.points,
    rawPoints: raw,
    distance: smoothed.distance,
    maxSlopeDeg: smoothed.maxSlopeDeg,
    avgSlopeDeg: smoothed.avgSlopeDeg,
    nodesExpanded,
    computeMs: performance.now() - t0,
    blockedTarget: false,
  };
}

/**
 * Picks a realistic point ahead of the rover on the active planned route
 * to place a blocking boulder for instant detour demonstration.
 */
export function findPointAheadOnRoute(
  route: Vec3[],
  roverPos: Vec2,
  minAheadM = 9.5,
  targetAheadM = 13.5
): Vec2 | null {
  if (route.length < 4) return null;

  // Find closest segment index to rover
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < route.length; i++) {
    const d = Math.hypot(route[i].x - roverPos.x, route[i].z - roverPos.z);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }

  let accum = 0;
  let fallback: Vec2 | null = null;
  for (let i = bestIdx; i < route.length - 2; i++) {
    const a = route[i];
    const b = route[i + 1];
    accum += Math.hypot(b.x - a.x, b.z - a.z);
    if (accum >= minAheadM) {
      fallback = { x: b.x, z: b.z };
    }
    if (accum >= targetAheadM) {
      return { x: b.x, z: b.z };
    }
  }

  return fallback;
}
