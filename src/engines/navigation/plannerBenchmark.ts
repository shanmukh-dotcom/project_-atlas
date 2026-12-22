import type { RockObstacle, Vec2 } from '../../sim/types';
import { runDStarLitePlanner } from './dstarLite';
import { runGridSearchPlanner } from './gridSearch';
import { runRrtStarPlanner } from './rrtStar';
import {
  DEFAULT_COST_WEIGHTS,
  type CostWeights,
  type PlannerAlgorithm,
  type PlannerBenchmarkRow,
  type PlannerRunOptions,
  type ResearchPlanResult,
} from './types';

export const PLANNER_LABELS: Record<PlannerAlgorithm, string> = {
  dijkstra: 'Dijkstra (Uniform-Cost)',
  astar: 'A* (Slope + Soil)',
  'weighted-astar': 'Weighted A* (ε = 1.8)',
  'dstar-lite': 'D* Lite (Incremental)',
  'rrt-star': 'RRT* (Continuous Sampling)',
};

export function runResearchPlanner(
  start: Vec2,
  goal: Vec2,
  rocks: RockObstacle[],
  options: PlannerRunOptions
): ResearchPlanResult {
  if (options.algorithm === 'dstar-lite') {
    return runDStarLitePlanner(start, goal, rocks, options);
  }
  if (options.algorithm === 'rrt-star') {
    return runRrtStarPlanner(start, goal, rocks, options);
  }
  return runGridSearchPlanner(start, goal, rocks, options);
}

/**
 * Deterministic head-to-head benchmark comparing all 5 planners
 * on identical terrain, obstacles, start/goal, weights, and RNG seed.
 */
export function benchmarkAllPlanners(
  start: Vec2,
  goal: Vec2,
  rocks: RockObstacle[],
  weights: CostWeights = DEFAULT_COST_WEIGHTS,
  seed = 20261222
): { rows: PlannerBenchmarkRow[]; results: Record<PlannerAlgorithm, ResearchPlanResult> } {
  const algos: PlannerAlgorithm[] = [
    'dijkstra',
    'astar',
    'weighted-astar',
    'dstar-lite',
    'rrt-star',
  ];
  const results = {} as Record<PlannerAlgorithm, ResearchPlanResult>;
  const rows: PlannerBenchmarkRow[] = [];

  for (const algorithm of algos) {
    const res = runResearchPlanner(start, goal, rocks, {
      algorithm,
      weights,
      seed,
      weightedEpsilon: 1.8,
      rrtIterations: 900,
    });
    results[algorithm] = res;
    rows.push({
      algorithm,
      label: PLANNER_LABELS[algorithm],
      spaceType: res.spaceType,
      found: res.found,
      pathLengthM: res.pathLengthM,
      totalCost: res.totalCost,
      maxSlopeDeg: res.maxSlopeDeg,
      minClearanceM: res.minClearanceM,
      estimatedEnergyWh: res.estimatedEnergyWh,
      nodesExpanded: res.nodesExpanded,
      computeMs: res.computeMs,
      replans: 0,
    });
  }

  return { rows, results };
}
