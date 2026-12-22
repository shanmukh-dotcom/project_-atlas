import { mulberry32 } from '../../sim/noise';
import {
  MAX_TRAVERSABLE_SLOPE_DEG,
  PLAYABLE_HALF,
  ROVER_CLEARANCE_M,
  sampleHeight,
  sampleSlopeDeg,
} from '../../sim/terrain';
import type { RockObstacle, Vec2 } from '../../sim/types';
import { buildResearchCostmap, evaluatePathMetrics, isContinuousPointClear } from './costmap';
import { DEFAULT_COST_WEIGHTS, type PlannerRunOptions, type ResearchPlanResult } from './types';

interface RrtNode {
  x: number;
  z: number;
  parent: number;
  cost: number;
}

/**
 * Deterministic continuous-space sampling-based RRT* planner with asymptotic rewiring.
 * Distinct from grid planners: explores continuous (x, z) coordinates rather than fixed cells.
 */
export function runRrtStarPlanner(
  start: Vec2,
  goal: Vec2,
  rocks: RockObstacle[],
  options: PlannerRunOptions
): ResearchPlanResult {
  const t0 = performance.now();
  const weights = options.weights ?? DEFAULT_COST_WEIGHTS;
  const maxSlopeDeg = options.maxSlopeDeg ?? MAX_TRAVERSABLE_SLOPE_DEG;
  const clearanceM = options.clearanceM ?? ROVER_CLEARANCE_M;
  const maxIter = options.rrtIterations ?? 1100;
  const rng = mulberry32(options.seed ?? 20261222);
  const activeRocks = options.knownRockIds
    ? rocks.filter((r) => options.knownRockIds!.has(r.id))
    : rocks;

  const costmap = buildResearchCostmap(rocks, weights, options);

  if (!isContinuousPointClear(goal.x, goal.z, activeRocks, clearanceM, maxSlopeDeg)) {
    return {
      algorithm: 'rrt-star',
      spaceType: 'continuous-sampling',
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
      candidateEdges: [],
    };
  }

  const edgeClear = (ax: number, az: number, bx: number, bz: number): boolean => {
    const d = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(3, Math.ceil(d / 0.8));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      if (!isContinuousPointClear(ax + (bx - ax) * t, az + (bz - az) * t, activeRocks, clearanceM, maxSlopeDeg)) {
        return false;
      }
    }
    return true;
  };

  const edgeCost = (ax: number, az: number, bx: number, bz: number): number => {
    const d = Math.hypot(bx - ax, bz - az);
    const midSlope = sampleSlopeDeg((ax + bx) * 0.5, (az + bz) * 0.5);
    const climb = Math.abs(sampleHeight(bx, bz) - sampleHeight(ax, az));
    return d * (weights.distance + (midSlope / maxSlopeDeg) * weights.slope * 0.4) + climb * weights.energy;
  };

  const stepSize = 4.2;
  const rewireRadius = 8.2;
  const nodes: RrtNode[] = [{ x: start.x, z: start.z, parent: -1, cost: 0 }];
  const candidateEdges: Array<{ a: Vec2; b: Vec2 }> = [];
  let goalNodeIdx = -1;
  let bestGoalCost = Infinity;

  for (let it = 0; it < maxIter; it++) {
    // 14% goal bias speeds convergence cleanly
    const rx = rng() < 0.14 ? goal.x : (rng() * 2 - 1) * (PLAYABLE_HALF - 2);
    const rz = rng() < 0.14 ? goal.z : (rng() * 2 - 1) * (PLAYABLE_HALF - 2);

    let nearestIdx = 0;
    let nearestDist = Infinity;
    for (let i = 0; i < nodes.length; i++) {
      const d = Math.hypot(rx - nodes[i].x, rz - nodes[i].z);
      if (d < nearestDist) {
        nearestDist = d;
        nearestIdx = i;
      }
    }

    const base = nodes[nearestIdx];
    const scale = nearestDist > stepSize ? stepSize / nearestDist : 1;
    const nx = base.x + (rx - base.x) * scale;
    const nz = base.z + (rz - base.z) * scale;
    if (!edgeClear(base.x, base.z, nx, nz)) continue;

    // Choose lowest-cost parent within rewire radius
    let bestParent = nearestIdx;
    let bestCost = base.cost + edgeCost(base.x, base.z, nx, nz);
    const neighbors: number[] = [];
    for (let i = 0; i < nodes.length; i++) {
      const d = Math.hypot(nx - nodes[i].x, nz - nodes[i].z);
      if (d <= rewireRadius) {
        neighbors.push(i);
        const cand = nodes[i].cost + edgeCost(nodes[i].x, nodes[i].z, nx, nz);
        if (cand < bestCost && edgeClear(nodes[i].x, nodes[i].z, nx, nz)) {
          bestCost = cand;
          bestParent = i;
        }
      }
    }

    const newIdx = nodes.length;
    nodes.push({ x: nx, z: nz, parent: bestParent, cost: bestCost });
    if (candidateEdges.length < 480) {
      candidateEdges.push({ a: { x: nodes[bestParent].x, z: nodes[bestParent].z }, b: { x: nx, z: nz } });
    }

    // Rewire nearby nodes through new node when cheaper
    for (let k = 0; k < neighbors.length; k++) {
      const ni = neighbors[k];
      if (ni === bestParent || ni === 0) continue;
      const cand = bestCost + edgeCost(nx, nz, nodes[ni].x, nodes[ni].z);
      if (cand + 1e-4 < nodes[ni].cost && edgeClear(nx, nz, nodes[ni].x, nodes[ni].z)) {
        nodes[ni].parent = newIdx;
        nodes[ni].cost = cand;
      }
    }

    // Attempt direct connection to goal when close
    const dGoal = Math.hypot(goal.x - nx, goal.z - nz);
    if (dGoal <= 7.5 && edgeClear(nx, nz, goal.x, goal.z)) {
      const gCost = bestCost + edgeCost(nx, nz, goal.x, goal.z);
      if (gCost < bestGoalCost) {
        bestGoalCost = gCost;
        if (goalNodeIdx === -1) {
          goalNodeIdx = nodes.length;
          nodes.push({ x: goal.x, z: goal.z, parent: newIdx, cost: gCost });
        } else {
          nodes[goalNodeIdx].parent = newIdx;
          nodes[goalNodeIdx].cost = gCost;
        }
      }
    }
  }

  const exploredPoints = nodes.map((n) => ({ x: n.x, z: n.z }));
  if (goalNodeIdx === -1) {
    return {
      algorithm: 'rrt-star',
      spaceType: 'continuous-sampling',
      found: false,
      reason: `RRT* did not connect to goal within ${maxIter} deterministic samples.`,
      points: [],
      pathLengthM: 0,
      totalCost: Infinity,
      maxSlopeDeg: 0,
      avgSlopeDeg: 0,
      minClearanceM: 0,
      estimatedEnergyWh: 0,
      nodesExpanded: nodes.length,
      computeMs: performance.now() - t0,
      exploredPoints,
      candidateEdges,
    };
  }

  const raw: Vec2[] = [];
  let trace = goalNodeIdx;
  let guard = 0;
  while (trace !== -1 && guard < nodes.length + 2) {
    raw.push({ x: nodes[trace].x, z: nodes[trace].z });
    trace = nodes[trace].parent;
    guard++;
  }
  raw.reverse();

  const metrics = evaluatePathMetrics(raw, rocks, costmap);
  return {
    algorithm: 'rrt-star',
    spaceType: 'continuous-sampling',
    found: true,
    ...metrics,
    totalCost: bestGoalCost,
    nodesExpanded: nodes.length,
    computeMs: performance.now() - t0,
    exploredPoints,
    candidateEdges,
  };
}
