import type { MissionTraceEntry, ScienceSample, SoilType } from '../../sim/types';
import type { MissionWaypoint, PlannerAlgorithm } from '../navigation/types';

export type MissionStage =
  | 'initialization'
  | 'deployment'
  | 'navigation'
  | 'obstacle-avoidance'
  | 'scientific-investigation'
  | 'data-collection'
  | 'completion'
  | 'summary';

export const MISSION_STAGE_ORDER: readonly MissionStage[] = [
  'initialization',
  'deployment',
  'navigation',
  'obstacle-avoidance',
  'scientific-investigation',
  'data-collection',
  'completion',
  'summary',
];

export interface MissionConfig {
  id: string;
  name: string;
  objective: string;
  algorithm: PlannerAlgorithm;
  waypoints: MissionWaypoint[];
  solHour: number;
  dustTau: number;
  roverVariant: 'perseverance' | 'procedural';
  commsDelayEnabled: boolean;
  seed: number;
}

export interface MissionCommandLog {
  id: number;
  sentAtSolS: number;
  command: string;
  status: 'QUEUED' | 'DELAYED' | 'ACKNOWLEDGED' | 'INTERRUPTED';
  delaySec: number;
  ackAtSolS?: number;
}

export interface MissionEventMarker {
  t: number;
  kind: 'stage' | 'obstacle' | 'replan' | 'science' | 'warning' | 'comms';
  label: string;
}

export interface SavedMissionRecord {
  id: string;
  name: string;
  objective: string;
  createdAtIso: string;
  algorithm: PlannerAlgorithm;
  durationSec: number;
  distanceM: number;
  replanCount: number;
  samplesCount: number;
  completionStatus: 'COMPLETED' | 'INTERRUPTED' | 'ACTIVE';
  energyConsumedWh: number;
  terrainEncountered: SoilType[];
  warningsCount: number;
  trace: MissionTraceEntry[];
  events: MissionEventMarker[];
  samples: ScienceSample[];
}

export interface MissionReport {
  missionName: string;
  objective: string;
  completionStatus: SavedMissionRecord['completionStatus'];
  durationSec: number;
  distanceM: number;
  algorithm: PlannerAlgorithm;
  terrainEncountered: SoilType[];
  estimatedEnergyWh: number;
  replanCount: number;
  scienceInvestigations: ScienceSample[];
  warningsCount: number;
  avgSpeedMs: number;
  minBatteryPct: number;
  generatedAtIso: string;
}
