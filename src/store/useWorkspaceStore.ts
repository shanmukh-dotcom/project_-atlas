import { create } from 'zustand';
import type { TerrainOverlayLayer } from '../engines/terrain/types';
import type {
  CostWeights,
  MissionWaypoint,
  PlannerAlgorithm,
  PlannerBenchmarkRow,
  ResearchPlanResult,
} from '../engines/navigation/types';
import { DEFAULT_COST_WEIGHTS } from '../engines/navigation/types';
import type { MlInferenceResult } from '../engines/ml/mlTypes';
import type { MarsEventId } from '../engines/environment/environmentEvents';
import type { MissionStage } from '../engines/missions/missionTypes';
import {
  DEFAULT_ENV_CONFIG,
  type MarsEnvironmentConfig,
  type MarsEnvironmentState,
} from '../engines/environment/environmentModel';
import type { MobilitySnapshot } from '../engines/physics/types';
import type { LidarPoint } from '../engines/sensors/types';

export type WorkspaceTab =
  | 'terrain'
  | 'physics'
  | 'navigation'
  | 'sensors'
  | 'ai'
  | 'environment'
  | 'missions'
  | 'academy';

export interface WorkspaceState {
  isOpen: boolean;
  activeTab: WorkspaceTab;

  // Terrain Science (default OFF -> zero visual regression!)
  terrainOverlayLayer: TerrainOverlayLayer;
  datasetVersion: number;

  // Navigation Research
  selectedAlgorithm: PlannerAlgorithm;
  costWeights: CostWeights;
  navSeed: number;
  showNavResearchOverlay: boolean;
  lastResearchResult: ResearchPlanResult | null;
  benchmarkRows: PlannerBenchmarkRow[];
  waypointQueue: MissionWaypoint[];

  // Sensors
  showLidarCloud: boolean;
  lidarPoints: LidarPoint[];
  lidarClusterCount: number;
  lidarDropoutPct: number;
  voFusionEnabled: boolean;

  // AI / ML Lab
  lastMlResult: MlInferenceResult | null;

  // Physics telemetry snapshot (updated lazily when workspace open or every ~250ms)
  physicsSnapshot: MobilitySnapshot | null;

  // Environment Science
  envConfig: MarsEnvironmentConfig;
  envState: MarsEnvironmentState | null;
  activeEventId: MarsEventId | null;
  activeEventUntilMs: number;
  commsBlackout: boolean;

  // Mission Stage
  missionStage: MissionStage;
  missionName: string;
  missionObjective: string;

  // Actions
  setOpen: (open: boolean) => void;
  setActiveTab: (tab: WorkspaceTab) => void;
  setTerrainOverlayLayer: (layer: TerrainOverlayLayer) => void;
  bumpDatasetVersion: () => void;
  setSelectedAlgorithm: (algo: PlannerAlgorithm) => void;
  setCostWeights: (patch: Partial<CostWeights>) => void;
  setNavSeed: (seed: number) => void;
  setShowNavResearchOverlay: (show: boolean) => void;
  setResearchResult: (res: ResearchPlanResult | null) => void;
  setBenchmarkRows: (rows: PlannerBenchmarkRow[]) => void;
  addWaypoint: (wp: MissionWaypoint) => void;
  removeWaypoint: (id: string) => void;
  clearWaypoints: () => void;
  markWaypointDone: (id: string) => void;
  setShowLidarCloud: (show: boolean) => void;
  setLidarScan: (pts: LidarPoint[], clusterCount: number, dropoutPct: number) => void;
  setVoFusionEnabled: (enabled: boolean) => void;
  setLastMlResult: (res: MlInferenceResult | null) => void;
  setPhysicsSnapshot: (snap: MobilitySnapshot | null) => void;
  setEnvConfig: (patch: Partial<MarsEnvironmentConfig>) => void;
  setEnvState: (state: MarsEnvironmentState | null) => void;
  triggerEnvEvent: (id: MarsEventId, durationSec: number, commsBlackout?: boolean) => void;
  clearEnvEvent: () => void;
  setMissionStage: (stage: MissionStage) => void;
  setMissionMeta: (name: string, objective: string) => void;
}

export const useWorkspaceStore = create<WorkspaceState>((set) => ({
  isOpen: false,
  activeTab: 'terrain',
  terrainOverlayLayer: 'none',
  datasetVersion: 0,
  selectedAlgorithm: 'astar',
  costWeights: { ...DEFAULT_COST_WEIGHTS },
  navSeed: 20261222,
  showNavResearchOverlay: false,
  lastResearchResult: null,
  benchmarkRows: [],
  waypointQueue: [],
  showLidarCloud: false,
  lidarPoints: [],
  lidarClusterCount: 0,
  lidarDropoutPct: 0,
  voFusionEnabled: true,
  lastMlResult: null,
  physicsSnapshot: null,
  envConfig: { ...DEFAULT_ENV_CONFIG },
  envState: null,
  activeEventId: null,
  activeEventUntilMs: 0,
  commsBlackout: false,
  missionStage: 'initialization',
  missionName: 'Jezero Canyon Recon',
  missionObjective: 'Autonomous slope/soil-aware traverse with mineral sampling',

  setOpen: (isOpen) => set({ isOpen }),
  setActiveTab: (activeTab) => set({ activeTab }),
  setTerrainOverlayLayer: (terrainOverlayLayer) => set({ terrainOverlayLayer }),
  bumpDatasetVersion: () => set((s) => ({ datasetVersion: s.datasetVersion + 1 })),
  setSelectedAlgorithm: (selectedAlgorithm) => set({ selectedAlgorithm }),
  setCostWeights: (patch) => set((s) => ({ costWeights: { ...s.costWeights, ...patch } })),
  setNavSeed: (navSeed) => set({ navSeed }),
  setShowNavResearchOverlay: (showNavResearchOverlay) => set({ showNavResearchOverlay }),
  setResearchResult: (lastResearchResult) => set({ lastResearchResult }),
  setBenchmarkRows: (benchmarkRows) => set({ benchmarkRows }),
  addWaypoint: (wp) => set((s) => ({ waypointQueue: [...s.waypointQueue, wp] })),
  removeWaypoint: (id) =>
    set((s) => ({ waypointQueue: s.waypointQueue.filter((w) => w.id !== id) })),
  clearWaypoints: () => set({ waypointQueue: [] }),
  markWaypointDone: (id) =>
    set((s) => ({
      waypointQueue: s.waypointQueue.map((w) => (w.id === id ? { ...w, completed: true } : w)),
    })),
  setShowLidarCloud: (showLidarCloud) => set({ showLidarCloud }),
  setLidarScan: (lidarPoints, lidarClusterCount, lidarDropoutPct) =>
    set({ lidarPoints, lidarClusterCount, lidarDropoutPct }),
  setVoFusionEnabled: (voFusionEnabled) => set({ voFusionEnabled }),
  setLastMlResult: (lastMlResult) => set({ lastMlResult }),
  setPhysicsSnapshot: (physicsSnapshot) => set({ physicsSnapshot }),
  setEnvConfig: (patch) => set((s) => ({ envConfig: { ...s.envConfig, ...patch } })),
  setEnvState: (envState) => set({ envState }),
  triggerEnvEvent: (id, durationSec, commsBlackout = false) =>
    set({
      activeEventId: id,
      activeEventUntilMs: performance.now() + durationSec * 1000,
      commsBlackout,
    }),
  clearEnvEvent: () => set({ activeEventId: null, activeEventUntilMs: 0, commsBlackout: false }),
  setMissionStage: (missionStage) => set({ missionStage }),
  setMissionMeta: (missionName, missionObjective) => set({ missionName, missionObjective }),
}));
