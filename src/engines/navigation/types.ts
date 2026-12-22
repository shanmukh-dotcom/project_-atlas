import type { Vec2, Vec3 } from '../../sim/types';

export type PlannerAlgorithm =
  | 'dijkstra'
  | 'astar'
  | 'weighted-astar'
  | 'dstar-lite'
  | 'rrt-star';

export interface CostWeights {
  distance: number;
  slope: number;
  roughness: number;
  soil: number;
  obstacleProximity: number;
  energy: number;
  slipRisk: number;
  uncertainty: number;
}

export const DEFAULT_COST_WEIGHTS: CostWeights = {
  distance: 1.0,
  slope: 4.2,
  roughness: 1.8,
  soil: 1.0,
  obstacleProximity: 2.2,
  energy: 0.6,
  slipRisk: 1.4,
  uncertainty: 0.5,
};

export interface MissionWaypoint {
  id: string;
  label: string;
  x: number;
  z: number;
  priority: 'HIGH' | 'NORMAL' | 'LOW';
  isScienceStop: boolean;
  rockId?: string;
  completed?: boolean;
}

export interface PlannerRunOptions {
  algorithm: PlannerAlgorithm;
  weights?: CostWeights;
  maxSlopeDeg?: number;
  clearanceM?: number;
  weightedEpsilon?: number;
  seed?: number;
  rrtIterations?: number;
  exploredMask?: Uint8Array;
  knownRockIds?: Set<string>;
}

export interface ResearchPlanResult {
  algorithm: PlannerAlgorithm;
  spaceType: 'grid' | 'continuous-sampling';
  found: boolean;
  reason?: string;
  points: Vec3[];
  pathLengthM: number;
  totalCost: number;
  maxSlopeDeg: number;
  avgSlopeDeg: number;
  minClearanceM: number;
  estimatedEnergyWh: number;
  nodesExpanded: number;
  computeMs: number;
  /** Sampled explored grid cells (for optional visualization) */
  exploredPoints: Vec2[];
  /** Optional tree edges for RRT* candidate visualization */
  candidateEdges?: Array<{ a: Vec2; b: Vec2 }>;
}

export interface PlannerBenchmarkRow {
  algorithm: PlannerAlgorithm;
  label: string;
  spaceType: 'grid' | 'continuous-sampling';
  found: boolean;
  pathLengthM: number;
  totalCost: number;
  maxSlopeDeg: number;
  minClearanceM: number;
  estimatedEnergyWh: number;
  nodesExpanded: number;
  computeMs: number;
  replans: number;
}
