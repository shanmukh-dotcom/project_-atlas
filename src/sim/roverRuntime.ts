import { GRID_RES } from './astar';
import type { DetectedBox, SoilType } from './types';

/**
 * High-frequency mutable simulation state updated inside R3F `useFrame`
 * to guarantee silky 60fps animation with zero React reconciliation overhead.
 */
export interface RoverRuntimeState {
  x: number;
  y: number;
  z: number;
  /** Dead-reckoned wheel-encoder estimate (drifts vs true / Visual Odometry when wheels slip!) */
  encoderX: number;
  encoderZ: number;
  voDriftM: number;
  heading: number; // radians; forward = (sin(heading), 0, cos(heading))
  pitch: number; // radians
  roll: number; // radians
  speed: number; // m/s signed (display/demo scaled)
  angularVel: number; // rad/s
  wheelSpin: number; // radians
  steerAngle: number; // radians (visual Ackermann front/rear wheel yaw)
  routeIndex: number;
  distanceTraveled: number;
  totalRouteDistance: number;
  batteryPct: number;
  solTime: number; // simulated Mars seconds elapsed
  wheelSlipPct: number;
  powerDrawW: number;
  mmrtgOutputW: number;
  heaterDrawW: number;
  solarChargeW: number; // legacy field -> net MMRTG charging margin
  ambientTempC: number;
  sunIrradianceWm2: number;
  normalForceKN: number;
  tractionLimitKN: number;
  currentSoil: SoilType;
  nearestRockM: number | null;
  activeDetections: number;
  suspensionBounce: number;
  /** Shared world->screen rock detection overlay updated by Navcam projection */
  detectedBoxes: DetectedBox[];
  /** Breadcrumb trail of rover positions for map + 3D tracks */
  breadcrumb: Array<{ x: number; z: number }>;
  lastBreadcrumbX: number;
  lastBreadcrumbZ: number;
  /** AutoNav Local stereo discovery state */
  exploredGrid: Uint8Array;
  exploredPct: number;
  discoveredRockIds: Set<string>;
  exploredVersion: number;
  /** Active SuperCam laser beam target for science sampling visual */
  laserTarget: { x: number; y: number; z: number; untilMs: number } | null;
  /** Rehearsal elapsed seconds (0..72) */
  rehearsalElapsed: number;
  rehearsalRockPlaced: boolean;
  /** Current rover camera reference pose for offscreen/live Navcam */
  navcamPos: { x: number; y: number; z: number };
  navcamLook: { x: number; y: number; z: number };
  orbitResetTick: number;
}

export const INITIAL_ROVER_HEADING = Math.atan2(26, -24);

export const roverRuntime: RoverRuntimeState = {
  x: 0,
  y: 0,
  z: 0,
  encoderX: 0,
  encoderZ: 0,
  voDriftM: 0,
  heading: INITIAL_ROVER_HEADING,
  pitch: 0,
  roll: 0,
  speed: 0,
  angularVel: 0,
  wheelSpin: 0,
  steerAngle: 0,
  routeIndex: 0,
  distanceTraveled: 0,
  totalRouteDistance: 0,
  batteryPct: 100,
  solTime: 0,
  wheelSlipPct: 0,
  powerDrawW: 94,
  mmrtgOutputW: 110,
  heaterDrawW: 16,
  solarChargeW: 110,
  ambientTempC: -42,
  sunIrradianceWm2: 390,
  normalForceKN: 3.8,
  tractionLimitKN: 2.13,
  currentSoil: 'regolith',
  nearestRockM: null,
  activeDetections: 0,
  suspensionBounce: 0,
  detectedBoxes: [],
  breadcrumb: [{ x: 0, z: 0 }],
  lastBreadcrumbX: 0,
  lastBreadcrumbZ: 0,
  exploredGrid: new Uint8Array(GRID_RES * GRID_RES),
  exploredPct: 0,
  discoveredRockIds: new Set<string>(),
  exploredVersion: 0,
  laserTarget: null,
  rehearsalElapsed: 0,
  rehearsalRockPlaced: false,
  navcamPos: { x: 0, y: 2.1, z: 0 },
  navcamLook: { x: 5, y: 1.5, z: -5 },
  orbitResetTick: 0,
};

export function resetRoverRuntime(startY: number): void {
  roverRuntime.x = 0;
  roverRuntime.y = startY;
  roverRuntime.z = 0;
  roverRuntime.encoderX = 0;
  roverRuntime.encoderZ = 0;
  roverRuntime.voDriftM = 0;
  roverRuntime.heading = INITIAL_ROVER_HEADING;
  roverRuntime.pitch = 0;
  roverRuntime.roll = 0;
  roverRuntime.speed = 0;
  roverRuntime.angularVel = 0;
  roverRuntime.wheelSpin = 0;
  roverRuntime.steerAngle = 0;
  roverRuntime.routeIndex = 0;
  roverRuntime.distanceTraveled = 0;
  roverRuntime.totalRouteDistance = 0;
  roverRuntime.batteryPct = 100;
  roverRuntime.solTime = 0;
  roverRuntime.wheelSlipPct = 0;
  roverRuntime.powerDrawW = 94;
  roverRuntime.mmrtgOutputW = 110;
  roverRuntime.heaterDrawW = 16;
  roverRuntime.solarChargeW = 110;
  roverRuntime.nearestRockM = null;
  roverRuntime.activeDetections = 0;
  roverRuntime.suspensionBounce = 0;
  roverRuntime.detectedBoxes = [];
  roverRuntime.breadcrumb = [{ x: 0, z: 0 }];
  roverRuntime.lastBreadcrumbX = 0;
  roverRuntime.lastBreadcrumbZ = 0;
  roverRuntime.exploredGrid.fill(0);
  roverRuntime.exploredPct = 0;
  roverRuntime.discoveredRockIds.clear();
  roverRuntime.exploredVersion++;
  roverRuntime.laserTarget = null;
  roverRuntime.orbitResetTick++;
}
