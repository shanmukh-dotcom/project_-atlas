import type { RockObstacle, Vec2 } from '../../sim/types';
import {
  buildResearchCostmap,
  evaluatePathMetrics,
  gridIndexToWorld,
  worldToGridIndex,
} from './costmap';
import { DEFAULT_COST_WEIGHTS, type PlannerRunOptions, type ResearchPlanResult } from './types';

const DIRS: ReadonlyArray<[number, number, number]> = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
];

/**
 * Genuine D* Lite incremental reverse-search planner (Koenig & Likhachev).
 * Searches backwards from goal -> start maintaining g(u) and one-step lookahead rhs(u),
 * enabling efficient local cost updates around newly discovered obstacles.
 */
export function runDStarLitePlanner(
  start: Vec2,
  goal: Vec2,
  rocks: RockObstacle[],
  options: PlannerRunOptions
): ResearchPlanResult {
  const t0 = performance.now();
  const weights = options.weights ?? DEFAULT_COST_WEIGHTS;
  const costmap = buildResearchCostmap(rocks, weights, options);
  const { res, halfSpanM, cellSizeM, heights, blocked, cellPenalty } = costmap;

  const sx = worldToGridIndex(start.x, halfSpanM, cellSizeM, res);
  const sz = worldToGridIndex(start.z, halfSpanM, cellSizeM, res);
  const gx = worldToGridIndex(goal.x, halfSpanM, cellSizeM, res);
  const gz = worldToGridIndex(goal.z, halfSpanM, cellSizeM, res);
  const startIdx = sz * res + sx;
  const goalIdx = gz * res + gx;

  if (blocked[goalIdx]) {
    return {
      algorithm: 'dstar-lite',
      spaceType: 'grid',
      found: false,
      reason: 'Goal lies inside an obstacle clearance zone or impassable slope.',
      points: [],
      pathLengthM: 0,
      totalCost: Infinity,
      maxSlopeDeg: 0,
      avgSlopeDeg: 0,
      minClearanceM: 0,
      estimatedEnergyWh: 0,
      nodesExpanded: 0,
      computeMs: performance.now() - t0,
      exploredPoints: [],
    };
  }

  const total = res * res;
  const g = new Float32Array(total);
  const rhs = new Float32Array(total);
  g.fill(Infinity);
  rhs.fill(Infinity);
  rhs[goalIdx] = 0;

  const inOpen = new Uint8Array(total);
  const openList: Array<{ idx: number; k1: number; k2: number }> = [];

  const heuristic = (aIdx: number, bIdx: number) => {
    const ax = aIdx % res;
    const az = (aIdx - ax) / res;
    const bx = bIdx % res;
    const bz = (bIdx - bx) / res;
    return Math.hypot(ax - bx, az - bz) * cellSizeM * weights.distance;
  };

  const calcKey = (u: number): [number, number] => {
    const m = Math.min(g[u], rhs[u]);
    return [m + heuristic(startIdx, u), m];
  };

  const keyLess = (a: [number, number], b: [number, number]) =>
    a[0] < b[0] - 1e-6 || (Math.abs(a[0] - b[0]) <= 1e-6 && a[1] < b[1] - 1e-6);

  const edgeCost = (u: number, v: number): number => {
    if (blocked[v]) return Infinity;
    const ux = u % res;
    const uz = (u - ux) / res;
    const vx = v % res;
    const vz = (v - vx) / res;
    const dx = vx - ux;
    const dz = vz - uz;
    if (dx !== 0 && dz !== 0) {
      if (blocked[uz * res + vx] || blocked[vz * res + ux]) return Infinity;
    }
    const step = (dx !== 0 && dz !== 0 ? Math.SQRT2 : 1) * cellSizeM;
    const climb = Math.abs(heights[v] - heights[u]);
    return step * (weights.distance + Math.max(0, cellPenalty[v])) + climb * weights.energy * 1.4;
  };

  const pushOrUpdate = (u: number) => {
    const [k1, k2] = calcKey(u);
    if (inOpen[u]) {
      const existing = openList.find((e) => e.idx === u);
      if (existing) {
        existing.k1 = k1;
        existing.k2 = k2;
      }
    } else {
      openList.push({ idx: u, k1, k2 });
      inOpen[u] = 1;
    }
  };

  const popMin = () => {
    let bestI = 0;
    for (let i = 1; i < openList.length; i++) {
      if (
        openList[i].k1 < openList[bestI].k1 - 1e-6 ||
        (Math.abs(openList[i].k1 - openList[bestI].k1) <= 1e-6 &&
          openList[i].k2 < openList[bestI].k2)
      ) {
        bestI = i;
      }
    }
    const item = openList[bestI];
    openList[bestI] = openList[openList.length - 1];
    openList.pop();
    inOpen[item.idx] = 0;
    return item;
  };

  const updateVertex = (u: number) => {
    if (u !== goalIdx) {
      const ux = u % res;
      const uz = (u - ux) / res;
      let best = Infinity;
      for (let i = 0; i < DIRS.length; i++) {
        const nx = ux + DIRS[i][0];
        const nz = uz + DIRS[i][1];
        if (nx < 0 || nx >= res || nz < 0 || nz >= res) continue;
        const v = nz * res + nx;
        const c = edgeCost(u, v) + g[v];
        if (c < best) best = c;
      }
      rhs[u] = best;
    }
    if (Math.abs(g[u] - rhs[u]) > 1e-5) {
      pushOrUpdate(u);
    }
  };

  pushOrUpdate(goalIdx);
  const exploredPoints: Vec2[] = [];
  let nodesExpanded = 0;
  const maxIter = total * 2;

  while (openList.length > 0 && nodesExpanded < maxIter) {
    // Peek minimum key
    let top = openList[0];
    for (let i = 1; i < openList.length; i++) {
      if (keyLess([openList[i].k1, openList[i].k2], [top.k1, top.k2])) top = openList[i];
    }
    const sKey = calcKey(startIdx);
    if (!keyLess([top.k1, top.k2], sKey) && Math.abs(rhs[startIdx] - g[startIdx]) <= 1e-5) {
      break;
    }

    const uItem = popMin();
    const u = uItem.idx;
    nodesExpanded++;
    const ux = u % res;
    const uz = (u - ux) / res;
    if (nodesExpanded <= 2800 || nodesExpanded % 3 === 0) {
      exploredPoints.push({
        x: gridIndexToWorld(ux, halfSpanM, cellSizeM),
        z: gridIndexToWorld(uz, halfSpanM, cellSizeM),
      });
    }

    const kNew = calcKey(u);
    if (keyLess([uItem.k1, uItem.k2], kNew)) {
      pushOrUpdate(u);
    } else if (g[u] > rhs[u]) {
      g[u] = rhs[u];
      for (let i = 0; i < DIRS.length; i++) {
        const px = ux + DIRS[i][0];
        const pz = uz + DIRS[i][1];
        if (px < 0 || px >= res || pz < 0 || pz >= res) continue;
        const pred = pz * res + px;
        if (!blocked[pred]) updateVertex(pred);
      }
    } else {
      g[u] = Infinity;
      updateVertex(u);
      for (let i = 0; i < DIRS.length; i++) {
        const px = ux + DIRS[i][0];
        const pz = uz + DIRS[i][1];
        if (px < 0 || px >= res || pz < 0 || pz >= res) continue;
        const pred = pz * res + px;
        if (!blocked[pred]) updateVertex(pred);
      }
    }
  }

  if (!Number.isFinite(g[startIdx])) {
    return {
      algorithm: 'dstar-lite',
      spaceType: 'grid',
      found: false,
      reason: 'D* Lite found no traversable reverse-cost chain from goal to start.',
      points: [],
      pathLengthM: 0,
      totalCost: Infinity,
      maxSlopeDeg: 0,
      avgSlopeDeg: 0,
      minClearanceM: 0,
      estimatedEnergyWh: 0,
      nodesExpanded,
      computeMs: performance.now() - t0,
      exploredPoints,
    };
  }

  // Extract steepest-descent path from start -> goal
  const raw: Vec2[] = [{ x: start.x, z: start.z }];
  let cur = startIdx;
  const visited = new Set<number>([cur]);
  while (cur !== goalIdx && raw.length < res * 4) {
    const cx = cur % res;
    const cz = (cur - cx) / res;
    let bestV = -1;
    let bestCost = Infinity;
    for (let i = 0; i < DIRS.length; i++) {
      const nx = cx + DIRS[i][0];
      const nz = cz + DIRS[i][1];
      if (nx < 0 || nx >= res || nz < 0 || nz >= res) continue;
      const v = nz * res + nx;
      if (visited.has(v)) continue;
      const c = edgeCost(cur, v) + g[v];
      if (c < bestCost) {
        bestCost = c;
        bestV = v;
      }
    }
    if (bestV === -1 || !Number.isFinite(bestCost)) break;
    visited.add(bestV);
    cur = bestV;
    raw.push({
      x: gridIndexToWorld(cur % res, halfSpanM, cellSizeM),
      z: gridIndexToWorld((cur - (cur % res)) / res, halfSpanM, cellSizeM),
    });
  }
  raw[raw.length - 1] = { x: goal.x, z: goal.z };

  const reached = cur === goalIdx;
  const metrics = reached
    ? evaluatePathMetrics(raw, rocks, costmap)
    : { points: [], pathLengthM: 0, maxSlopeDeg: 0, avgSlopeDeg: 0, minClearanceM: 0, estimatedEnergyWh: 0 };

  return {
    algorithm: 'dstar-lite',
    spaceType: 'grid',
    found: reached,
    reason: reached ? undefined : 'Path extraction failed to reach goal.',
    ...metrics,
    totalCost: reached ? g[startIdx] : Infinity,
    nodesExpanded,
    computeMs: performance.now() - t0,
    exploredPoints,
  };
}
