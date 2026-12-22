export interface Vec2 {
  x: number;
  z: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type SoilType = 'bedrock' | 'regolith' | 'sand' | 'carbonate';

export type MineralClass =
  | 'Olivine Basalt'
  | 'Fe/Mg Smectite Clay'
  | 'Mg-Carbonate Outcrop'
  | 'Deltaic Mudstone'
  | 'Vesicular Basalt';

export interface ScienceSample {
  rockId: string;
  label: string;
  mineral: MineralClass;
  composition: string;
  solCollected: number;
  x: number;
  z: number;
  tubeIndex: number;
}

export interface RockObstacle {
  id: string;
  x: number;
  z: number;
  radius: number;
  height: number;
  seed: number;
  rotationY: number;
  stretchX: number;
  stretchZ: number;
  /** True when added dynamically by user or rehearsal */
  dynamic?: boolean;
  /** Timestamp when placed for pop-in animation */
  placedAt?: number;
  /** Optional geological mineral classification for science stops */
  mineral?: MineralClass;
  scienceName?: string;
}

export interface QueuedCommand {
  id: number;
  label: string;
  targetX: number;
  targetZ: number;
  remainingSec: number;
  totalSec: number;
  deliverAtMs: number;
}

export interface CraterDef {
  x: number;
  z: number;
  radius: number;
  depth: number;
  rimHeight: number;
}

export type DriveMode = 'auto' | 'manual';

export type CameraMode = 'orbit' | 'chase' | 'cinematic' | 'navcam';

export type PerceptionMode = 'mono' | 'detection' | 'segmentation' | 'depth';

export type InteractionTool = 'waypoint' | 'rock';

export type NavStatus =
  | 'IDLE'
  | 'PLANNING'
  | 'NAVIGATING'
  | 'REPLANNING'
  | 'ARRIVED'
  | 'BLOCKED'
  | 'MANUAL'
  | 'PAUSED'
  | 'BATTERY_EMPTY';

export type RehearsalPhase =
  | 'idle'
  | 'countdown'
  | 'running'
  | 'completed';

export interface RouteResult {
  found: boolean;
  reason?: string;
  points: Vec3[];
  rawPoints: Vec2[];
  distance: number;
  maxSlopeDeg: number;
  avgSlopeDeg: number;
  nodesExpanded: number;
  computeMs: number;
  blockedTarget: boolean;
}

export interface AlertEvent {
  id: number;
  time: number;
  severity: 'info' | 'warn' | 'critical';
  message: string;
}

export interface MissionTraceEntry {
  t: number;
  x: number;
  y: number;
  z: number;
  headingDeg: number;
  speed: number;
  battery: number;
  status: NavStatus;
}

export interface TelemetrySnapshot {
  x: number;
  y: number;
  z: number;
  /** Dead-reckoned wheel-encoder estimate (accumulates real slip drift vs VO/true pose!) */
  encoderX: number;
  encoderZ: number;
  voDriftM: number;
  headingDeg: number;
  pitchDeg: number;
  rollDeg: number;
  speed: number;
  distanceTraveled: number;
  remainingDistance: number;
  progressPct: number;
  batteryPct: number;
  slopeDeg: number;
  solTime: number;
  soil: SoilType;
  ambientTempC: number;
  mmrtgOutputW: number;
  heaterDrawW: number;
  powerDrawW: number;
  solarChargeW: number; // kept for legacy compatibility -> maps to net MMRTG chargeW
  normalForceKN: number;
  tractionLimitKN: number;
  wheelSlipPct: number;
  nearestRockM: number | null;
  activeDetections: number;
  exploredPct: number;
  sunIrradianceWm2: number;
}

export interface ControlInput {
  forward: number; // -1..1
  turn: number; // -1..1 (positive = left/CCW, negative = right/CW)
}

export interface DetectedBox {
  id: string;
  screenX: number; // normalized 0..1
  screenY: number; // normalized 0..1
  width: number; // normalized 0..1
  height: number; // normalized 0..1
  distanceM: number;
  radiusM: number;
  hazard: 'ROCK' | 'BOULDER' | 'CRITICAL';
  dynamic?: boolean;
}
