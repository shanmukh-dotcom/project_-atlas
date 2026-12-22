import type { RockObstacle, Vec2 } from '../../sim/types';
import {
  buildResearchCostmap,
  evaluatePathMetrics,
  gridIndexToWorld,
  worldToGridIndex,
} from './costmap';
import { DEFAULT_COST_WEIGHTS, type PlannerRunOptions, type ResearchPlanResult } from './types';

class BinaryMinHeap {
  private nodes: Int32Array;
  private f: Float32Array;
  private size = 0;
  constructor(cap: number) {
    this.nodes = new Int32Array(cap);
    this.f = new Float32Array(cap);
  }
  get length(): number {
    return this.size;
  }
  push(n: number, score: number): void {
    let i = this.size++;
    this.nodes[i] = n;
    this.f[i] = score;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.f[p] <= this.f[i]) break;
      this.swap(i, p);
      i = p;
    }
  }
  pop(): number {
    const top = this.nodes[0];
    this.size--;
    if (this.size > 0) {
      this.nodes[0] = this.nodes[this.size];
      this.f[0] = this.f[this.size];
      let i = 0;
      while (true) {
        let s = i;
        const l = (i << 1) + 1;
        const r = l + 1;
        if (l < this.size && this.f[l] < this.f[s]) s = l;
        if (r < this.size && this.f[r] < this.f[s]) s = r;
        if (s === i) break;
        this.swap(i, s);
        i = s;
      }
    }
    return top;
  }
  private swap(a: number, b: number): void {
    const tn = this.nodes[a];
    this.nodes[a] = this.nodes[b];
    this.nodes[b] = tn;
    const tf = this.f[a];
    this.f[a] = this.f[b];
    this.f[b] = tf;
  }
}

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
 * Unified grid-search engine backing three distinct classical planners:
 * - Dijkstra (heuristicWeight = 0)
 * - A* (heuristicWeight = 1.0)
 * - Weighted A* (heuristicWeight = weightedEpsilon, default 1.8)
 */
export function runGridSearchPlanner(
  start: Vec2,
  goal: Vec2,
  rocks: RockObstacle[],
  options: PlannerRunOptions
): ResearchPlanResult {
  const t0 = performance.now();
  const weights = options.weights ?? DEFAULT_COST_WEIGHTS;
  const hWeight =
    options.algorithm === 'dijkstra'
      ? 0
      : options.algorithm === 'weighted-astar'
      ? options.weightedEpsilon ?? 1.8
      : 1.0;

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
      algorithm: options.algorithm,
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
  const gScore = new Float32Array(total);
  gScore.fill(Infinity);
  const cameFrom = new Int32Array(total);
  cameFrom.fill(-1);
  const closed = new Uint8Array(total);
  const heap = new BinaryMinHeap(total);

  gScore[startIdx] = 0;
  const h = (x: number, z: number) => Math.hypot(gx - x, gz - z) * cellSizeM * hWeight * weights.distance;
  heap.push(startIdx, h(sx, sz));

  const exploredPoints: Vec2[] = [];
  let nodesExpanded = 0;
  let reached = false;

  while (heap.length > 0) {
    const cur = heap.pop();
    if (closed[cur]) continue;
    closed[cur] = 1;
    nodesExpanded++;
    const cx = cur % res;
    const cz = (cur - cx) / res;

    // Sample explored points cleanly so visual heatmap stays light
    if (nodesExpanded <= 2800 || nodesExpanded % 3 === 0) {
      exploredPoints.push({
        x: gridIndexToWorld(cx, halfSpanM, cellSizeM),
        z: gridIndexToWorld(cz, halfSpanM, cellSizeM),
      });
    }

    if (cur === goalIdx) {
      reached = true;
      break;
    }

    const curH = heights[cur];
    for (let i = 0; i < DIRS.length; i++) {
      const [dx, dz, stepMult] = DIRS[i];
      const nx = cx + dx;
      const nz = cz + dz;
      if (nx < 0 || nx >= res || nz < 0 || nz >= res) continue;
      const nIdx = nz * res + nx;
      if (closed[nIdx] || blocked[nIdx]) continue;
      if (dx !== 0 && dz !== 0) {
        if (blocked[cz * res + (cx + dx)] || blocked[(cz + dz) * res + cx]) continue;
      }

      const step = stepMult * cellSizeM;
      const climb = Math.abs(heights[nIdx] - curH);
      const edgeCost =
        step * (weights.distance + Math.max(0, cellPenalty[nIdx])) + climb * weights.energy * 1.4;
      const tentative = gScore[cur] + edgeCost;
      if (tentative < gScore[nIdx]) {
        cameFrom[nIdx] = cur;
        gScore[nIdx] = tentative;
        heap.push(nIdx, tentative + h(nx, nz));
      }
    }
  }

  if (!reached) {
    return {
      algorithm: options.algorithm,
      spaceType: 'grid',
      found: false,
      reason: 'No traversable grid path found.',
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

  const raw: Vec2[] = [];
  let trace = goalIdx;
  while (trace !== -1) {
    const tx = trace % res;
    const tz = (trace - tx) / res;
    raw.push({
      x: gridIndexToWorld(tx, halfSpanM, cellSizeM),
      z: gridIndexToWorld(tz, halfSpanM, cellSizeM),
    });
    trace = cameFrom[trace];
  }
  raw.reverse();
  raw[0] = { x: start.x, z: start.z };
  raw[raw.length - 1] = { x: goal.x, z: goal.z };

  const metrics = evaluatePathMetrics(raw, rocks, costmap);
  return {
    algorithm: options.algorithm,
    spaceType: 'grid',
    found: true,
    ...metrics,
    totalCost: gScore[goalIdx],
    nodesExpanded,
    computeMs: performance.now() - t0,
    exploredPoints,
  };
}
