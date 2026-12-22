import { create } from 'zustand';
import {
  CELL_SIZE,
  GRID_HALF,
  GRID_RES,
  findPointAheadOnRoute,
  planRouteAStar,
} from '../sim/astar';
import { resetRoverRuntime, roverRuntime } from '../sim/roverRuntime';
import {
  createInitialRocks,
  DEFAULT_WAYPOINT,
  sampleHeight,
  sampleSlopeDeg,
  sampleSoilType,
} from '../sim/terrain';
import type {
  AlertEvent,
  CameraMode,
  ControlInput,
  DriveMode,
  InteractionTool,
  MineralClass,
  MissionTraceEntry,
  NavStatus,
  PerceptionMode,
  QueuedCommand,
  RehearsalPhase,
  RockObstacle,
  RouteResult,
  ScienceSample,
  TelemetrySnapshot,
  Vec2,
} from '../sim/types';

let alertCounter = 1;
let dynamicRockCounter = 1;
let commandCounter = 1;
let replanTimer: number | null = null;

const MINERAL_COMPOSITIONS: Record<MineralClass, string> = {
  'Olivine Basalt': 'Mg₂SiO₄ 38% · Pyroxene 34% · Plagioclase 28%',
  'Fe/Mg Smectite Clay': 'Phyllosilicate 46% · Fe-Oxide 19% · Silica 35%',
  'Mg-Carbonate Outcrop': 'MgCO₃ 42% · Olivine 24% · Dust Matrix 34%',
  'Deltaic Mudstone': 'Fine Siltstone 58% · Clay 26% · Hematite 16%',
  'Vesicular Basalt': 'Plagioclase 41% · Augite 36% · Fe-Oxide 23%',
};

function revealAtPose(
  x: number,
  z: number,
  heading: number,
  rocks: RockObstacle[]
): RockObstacle[] {
  const fx = Math.sin(heading);
  const fz = Math.cos(heading);
  const navRange = 24;
  const hazRange = 9.5;
  const cosHalfFov = Math.cos((62 * Math.PI) / 180);

  const explored = roverRuntime.exploredGrid;
  const minX = Math.max(0, Math.floor((x - navRange + GRID_HALF) / CELL_SIZE));
  const maxX = Math.min(GRID_RES - 1, Math.ceil((x + navRange + GRID_HALF) / CELL_SIZE));
  const minZ = Math.max(0, Math.floor((z - navRange + GRID_HALF) / CELL_SIZE));
  const maxZ = Math.min(GRID_RES - 1, Math.ceil((z + navRange + GRID_HALF) / CELL_SIZE));

  let revealedAny = false;
  for (let gz = minZ; gz <= maxZ; gz++) {
    const wz = -GRID_HALF + gz * CELL_SIZE;
    const dz = wz - z;
    for (let gx = minX; gx <= maxX; gx++) {
      const idx = gz * GRID_RES + gx;
      if (explored[idx]) continue;
      const wx = -GRID_HALF + gx * CELL_SIZE;
      const dx = wx - x;
      const d = Math.hypot(dx, dz);
      if (d <= hazRange) {
        explored[idx] = 1;
        revealedAny = true;
      } else if (d <= navRange && d > 0.01) {
        const dot = (dx * fx + dz * fz) / d;
        if (dot >= cosHalfFov) {
          explored[idx] = 1;
          revealedAny = true;
        }
      }
    }
  }

  const newlyDiscovered: RockObstacle[] = [];
  for (let i = 0; i < rocks.length; i++) {
    const r = rocks[i];
    if (roverRuntime.discoveredRockIds.has(r.id)) continue;
    const dx = r.x - x;
    const dz = r.z - z;
    const d = Math.hypot(dx, dz);
    const seen =
      d <= hazRange + r.radius ||
      (d <= navRange + r.radius && d > 0.01 && (dx * fx + dz * fz) / d >= cosHalfFov);
    if (seen) {
      roverRuntime.discoveredRockIds.add(r.id);
      newlyDiscovered.push(r);
      revealedAny = true;
    }
  }

  if (revealedAny) {
    let seenCount = 0;
    for (let i = 0; i < explored.length; i++) seenCount += explored[i];
    roverRuntime.exploredPct = (seenCount / explored.length) * 100;
    roverRuntime.exploredVersion++;
  }

  return newlyDiscovered;
}

function makeInitialTelemetry(): TelemetrySnapshot {
  const y = sampleHeight(0, 0);
  const slope = sampleSlopeDeg(0, 0);
  return {
    x: 0,
    y,
    z: 0,
    encoderX: 0,
    encoderZ: 0,
    voDriftM: 0,
    headingDeg: ((roverRuntime.heading * 180) / Math.PI + 360) % 360,
    pitchDeg: 0,
    rollDeg: 0,
    speed: 0,
    distanceTraveled: 0,
    remainingDistance: 0,
    progressPct: 0,
    batteryPct: 100,
    slopeDeg: slope,
    solTime: 0,
    soil: sampleSoilType(0, 0),
    ambientTempC: -42,
    mmrtgOutputW: 110,
    heaterDrawW: 16,
    powerDrawW: 94,
    solarChargeW: 110,
    normalForceKN: 3.8,
    tractionLimitKN: 2.13,
    wheelSlipPct: 0,
    nearestRockM: null,
    activeDetections: 0,
    exploredPct: roverRuntime.exploredPct,
    sunIrradianceWm2: 390,
  };
}

function computeRoutes(
  start: Vec2,
  goal: Vec2 | null,
  rocks: RockObstacle[],
  plannerMode: 'slope-aware' | 'distance-only',
  navKnowledgeMode: 'global' | 'local'
): { primary: RouteResult | null; compare: RouteResult | null } {
  if (!goal) return { primary: null, compare: null };
  const knownRockIds = navKnowledgeMode === 'local' ? roverRuntime.discoveredRockIds : undefined;
  const primary = planRouteAStar(start, goal, rocks, { mode: plannerMode, knownRockIds });
  const compareMode = plannerMode === 'slope-aware' ? 'distance-only' : 'slope-aware';
  const compare = planRouteAStar(start, goal, rocks, { mode: compareMode, knownRockIds });
  return { primary, compare };
}

const INITIAL_ROCKS = createInitialRocks();
roverRuntime.y = sampleHeight(0, 0);
revealAtPose(0, 0, roverRuntime.heading, INITIAL_ROCKS);
const INITIAL_ROUTES = computeRoutes(
  { x: 0, z: 0 },
  DEFAULT_WAYPOINT,
  INITIAL_ROCKS,
  'slope-aware',
  'global'
);
roverRuntime.totalRouteDistance = INITIAL_ROUTES.primary?.distance ?? 0;

export interface SimStoreState {
  rocks: RockObstacle[];
  waypoint: Vec2 | null;
  route: RouteResult | null;
  compareRoute: RouteResult | null;
  plannerMode: 'slope-aware' | 'distance-only';
  navKnowledgeMode: 'global' | 'local';
  showCompareRoute: boolean;
  driveMode: DriveMode;
  cameraMode: CameraMode;
  perceptionMode: PerceptionMode;
  tool: InteractionTool;
  navStatus: NavStatus;
  isPaused: boolean;
  showNavcamPip: boolean;
  showMapExpanded: boolean;
  showControlsDrawer: boolean;
  telemetry: TelemetrySnapshot;
  alerts: AlertEvent[];
  trace: MissionTraceEntry[];
  controlInput: ControlInput;
  rehearsalPhase: RehearsalPhase;
  rehearsalCountdown: number;
  rehearsalTime: number;
  rehearsalCaption: string;
  replanFlashTick: number;
  blockedWarning: string | null;
  lastReplanDeltaM: number | null;
  replanCount: number;
  hoveredWorld: Vec2 | null;
  roverVariant: 'perseverance' | 'procedural';
  /** Time acceleration multiplier (1× Real = 4.2 cm/s, 25× Sim, 80× Demo) */
  timeScale: 1 | 25 | 80;
  /** Martian Coordinated Time (hours 5.5..19.5) */
  solHour: number;
  /** Dust atmospheric optical depth tau (0.2 clear .. 2.2 regional dust storm) */
  dustTau: number;
  /** Toggle simulated Earth-Mars one-way light-time comms queue */
  commsDelayEnabled: boolean;
  queuedCommand: QueuedCommand | null;
  /** Collected geological sample tubes */
  samplesCollected: ScienceSample[];
  dtmLoadedLabel: string | null;
  terrainRebuildTick: number;

  // Actions
  selectWaypoint: (x: number, z: number, autoStart?: boolean, bypassComms?: boolean) => boolean;
  setRoverVariant: (variant: 'perseverance' | 'procedural') => void;
  setTimeScale: (scale: 1 | 25 | 80) => void;
  setSolHour: (hour: number) => void;
  setDustTau: (tau: number) => void;
  setNavKnowledgeMode: (mode: 'global' | 'local') => void;
  toggleCommsDelay: () => void;
  tickCommsQueue: () => void;
  updateExploration: () => void;
  collectNearestScienceTarget: () => boolean;
  markDtmLoaded: (label: string) => void;
  placeRock: (x: number, z: number, radius?: number, dynamic?: boolean) => boolean;
  placeRockOnRoute: () => boolean;
  clearDynamicRocks: () => void;
  setDriveMode: (mode: DriveMode) => void;
  setCameraMode: (mode: CameraMode) => void;
  setPerceptionMode: (mode: PerceptionMode) => void;
  setTool: (tool: InteractionTool) => void;
  setPlannerMode: (mode: 'slope-aware' | 'distance-only') => void;
  toggleCompareRoute: () => void;
  toggleNavcamPip: () => void;
  toggleMapExpanded: () => void;
  setShowControlsDrawer: (open: boolean) => void;
  togglePause: () => void;
  startMission: () => void;
  resetMission: (keepRehearsal?: boolean) => void;
  setControlInput: (input: Partial<ControlInput>) => void;
  syncTelemetry: (snap: TelemetrySnapshot) => void;
  recordTrace: (entry: MissionTraceEntry) => void;
  setNavStatus: (status: NavStatus) => void;
  pushAlert: (severity: AlertEvent['severity'], message: string) => void;
  replanFromCurrentPose: () => void;
  setHoveredWorld: (pt: Vec2 | null) => void;
  startRehearsal: () => void;
  stopRehearsal: () => void;
  setRehearsalState: (patch: {
    phase?: RehearsalPhase;
    countdown?: number;
    time?: number;
    caption?: string;
  }) => void;
  resetCameraView: () => void;
}

export const useSimStore = create<SimStoreState>((set, get) => ({
  rocks: INITIAL_ROCKS,
  waypoint: { ...DEFAULT_WAYPOINT },
  route: INITIAL_ROUTES.primary,
  compareRoute: INITIAL_ROUTES.compare,
  plannerMode: 'slope-aware',
  navKnowledgeMode: 'global',
  showCompareRoute: false,
  driveMode: 'auto',
  cameraMode: 'cinematic',
  perceptionMode: 'detection',
  tool: 'waypoint',
  navStatus: 'IDLE',
  isPaused: false,
  showNavcamPip: true,
  showMapExpanded: false,
  showControlsDrawer: false,
  telemetry: {
    ...makeInitialTelemetry(),
    remainingDistance: INITIAL_ROUTES.primary?.distance ?? 0,
  },
  alerts: [
    {
      id: alertCounter++,
      time: 0,
      severity: 'info',
      message: `A* soil/slope route plotted (${(INITIAL_ROUTES.primary?.distance ?? 0).toFixed(1)} m, ${INITIAL_ROUTES.primary?.nodesExpanded ?? 0} nodes). MMRTG nominal ~110 W.`,
    },
  ],
  trace: [],
  controlInput: { forward: 0, turn: 0 },
  rehearsalPhase: 'idle',
  rehearsalCountdown: 3,
  rehearsalTime: 0,
  rehearsalCaption: '',
  replanFlashTick: 0,
  blockedWarning: null,
  lastReplanDeltaM: null,
  replanCount: 0,
  hoveredWorld: null,
  roverVariant: 'perseverance',
  timeScale: 80,
  solHour: 9.4,
  dustTau: 0.45,
  commsDelayEnabled: false,
  queuedCommand: null,
  samplesCollected: [],
  dtmLoadedLabel: null,
  terrainRebuildTick: 0,

  setRoverVariant: (roverVariant) => set({ roverVariant }),
  setTimeScale: (timeScale) => {
    set({ timeScale });
    get().pushAlert(
      'info',
      timeScale === 1
        ? 'Time scale 1× Real (4.2 cm/s true NASA Perseverance cruise).'
        : `Time scale ${timeScale}× demo acceleration enabled.`
    );
  },
  setSolHour: (solHour) => set({ solHour: Math.max(5.5, Math.min(19.5, solHour)) }),
  setDustTau: (dustTau) => set({ dustTau: Math.max(0.2, Math.min(2.2, dustTau)) }),

  setNavKnowledgeMode: (mode) => {
    const state = get();
    if (mode === 'local') {
      roverRuntime.exploredGrid.fill(0);
      roverRuntime.discoveredRockIds.clear();
      revealAtPose(roverRuntime.x, roverRuntime.z, roverRuntime.heading, state.rocks);
    }
    const { primary, compare } = computeRoutes(
      { x: roverRuntime.x, z: roverRuntime.z },
      state.waypoint,
      state.rocks,
      state.plannerMode,
      mode
    );
    roverRuntime.routeIndex = 0;
    if (primary?.found) roverRuntime.totalRouteDistance = Math.max(primary.distance, 0.01);
    set({
      navKnowledgeMode: mode,
      route: primary,
      compareRoute: compare,
      replanFlashTick: state.replanFlashTick + 1,
    });
    state.pushAlert(
      'info',
      mode === 'local'
        ? 'AutoNav Local active: hazards discovered incrementally in Navcam/Hazcam range.'
        : 'Global Map active: planner knows all obstacles upfront.'
    );
  },

  toggleCommsDelay: () => {
    const next = !get().commsDelayEnabled;
    set({ commsDelayEnabled: next, queuedCommand: null });
    get().pushAlert(
      'info',
      next
        ? 'Earth–Mars comms delay ON (4s scaled light-time queue ≈ 11 min real).'
        : 'Earth–Mars comms delay OFF (instant uplink).'
    );
  },

  tickCommsQueue: () => {
    const cmd = get().queuedCommand;
    if (!cmd) return;
    const rem = (cmd.deliverAtMs - performance.now()) / 1000;
    if (rem <= 0) {
      set({ queuedCommand: null });
      get().selectWaypoint(cmd.targetX, cmd.targetZ, true, true);
    } else if (Math.abs(rem - cmd.remainingSec) >= 0.08) {
      set({ queuedCommand: { ...cmd, remainingSec: rem } });
    }
  },

  updateExploration: () => {
    const state = get();
    const newlySeen = revealAtPose(
      roverRuntime.x,
      roverRuntime.z,
      roverRuntime.heading,
      state.rocks
    );
    if (state.navKnowledgeMode !== 'local' || newlySeen.length === 0) return;

    // Check if any newly discovered rock lies within rover clearance margin of the active route
    const pts = state.route?.points ?? [];
    let threatensRoute = false;
    for (const r of newlySeen) {
      const clear = r.radius * Math.max(r.stretchX, r.stretchZ) + 2.35;
      for (let i = Math.max(0, roverRuntime.routeIndex); i < pts.length; i++) {
        if (Math.hypot(pts[i].x - r.x, pts[i].z - r.z) < clear) {
          threatensRoute = true;
          break;
        }
      }
      if (threatensRoute) break;
    }

    if (threatensRoute && state.waypoint) {
      const { primary, compare } = computeRoutes(
        { x: roverRuntime.x, z: roverRuntime.z },
        state.waypoint,
        state.rocks,
        state.plannerMode,
        'local'
      );
      if (primary?.found) {
        roverRuntime.routeIndex = 0;
        roverRuntime.totalRouteDistance = Math.max(primary.distance, 0.01);
        set({
          route: primary,
          compareRoute: compare,
          navStatus: state.navStatus === 'NAVIGATING' ? 'REPLANNING' : state.navStatus,
          replanFlashTick: state.replanFlashTick + 1,
          replanCount: state.replanCount + 1,
        });
        state.pushAlert(
          'warn',
          `AutoNav spotted ${newlySeen.length} new rock(s) — replanned detour (${primary.distance.toFixed(1)} m).`
        );
        if (replanTimer !== null) window.clearTimeout(replanTimer);
        replanTimer = window.setTimeout(() => {
          if (get().navStatus === 'REPLANNING' && !get().isPaused) {
            set({ navStatus: 'NAVIGATING' });
          }
          replanTimer = null;
        }, 700);
      } else {
        set({
          route: primary,
          compareRoute: compare,
          navStatus: 'BLOCKED',
          blockedWarning: primary?.reason ?? 'Discovered hazard blocks all routes.',
        });
        state.pushAlert('critical', primary?.reason ?? 'Route blocked by discovered rock.');
      }
    }
  },

  collectNearestScienceTarget: () => {
    const state = get();
    let best: RockObstacle | null = null;
    let bestDist = Infinity;
    for (const r of state.rocks) {
      if (!r.mineral) continue;
      if (state.samplesCollected.some((s) => s.rockId === r.id)) continue;
      const d = Math.hypot(r.x - roverRuntime.x, r.z - roverRuntime.z);
      if (d < bestDist) {
        bestDist = d;
        best = r;
      }
    }
    if (!best || bestDist > 12.5) {
      state.pushAlert(
        'warn',
        best
          ? `Nearest uncollected target (${best.scienceName}) is ${bestDist.toFixed(1)} m away — drive within 12.5 m.`
          : 'All 6 Jezero science sample targets collected!'
      );
      return false;
    }

    const ry = sampleHeight(best.x, best.z) + best.height * 0.45;
    roverRuntime.laserTarget = {
      x: best.x,
      y: ry,
      z: best.z,
      untilMs: performance.now() + 2600,
    };

    const sample: ScienceSample = {
      rockId: best.id,
      label: best.scienceName ?? best.id,
      mineral: best.mineral!,
      composition: MINERAL_COMPOSITIONS[best.mineral!],
      solCollected: 148 + Math.floor(roverRuntime.solTime / 600),
      x: best.x,
      z: best.z,
      tubeIndex: state.samplesCollected.length + 1,
    };
    set({ samplesCollected: [...state.samplesCollected, sample] });
    state.pushAlert(
      'info',
      `SuperCam LIBS scan + Tube #${sample.tubeIndex}: ${sample.label} (${sample.mineral}).`
    );
    return true;
  },

  markDtmLoaded: (label) => {
    const state = get();
    const { primary, compare } = computeRoutes(
      { x: roverRuntime.x, z: roverRuntime.z },
      state.waypoint,
      state.rocks,
      state.plannerMode,
      state.navKnowledgeMode
    );
    set({
      dtmLoadedLabel: label,
      terrainRebuildTick: state.terrainRebuildTick + 1,
      route: primary,
      compareRoute: compare,
      replanFlashTick: state.replanFlashTick + 1,
    });
    state.pushAlert('info', `Loaded real DTM heightmap: ${label}. Terrain & A* rebuilt.`);
  },

  pushAlert: (severity, message) => {
    set((s) => ({
      alerts: [
        { id: alertCounter++, time: roverRuntime.solTime, severity, message },
        ...s.alerts,
      ].slice(0, 14),
    }));
  },

  selectWaypoint: (x, z, autoStart = true, bypassComms = false) => {
    const state = get();
    if (state.commsDelayEnabled && !bypassComms && state.rehearsalPhase === 'idle') {
      const cmd: QueuedCommand = {
        id: commandCounter++,
        label: `WP (${x.toFixed(1)}, ${z.toFixed(1)})`,
        targetX: x,
        targetZ: z,
        remainingSec: 4.0,
        totalSec: 4.0,
        deliverAtMs: performance.now() + 4000,
      };
      set({ queuedCommand: cmd });
      state.pushAlert('info', `Uplink queued (4s sim ≈ 11m one-way light time): ${cmd.label}`);
      return true;
    }

    const start = { x: roverRuntime.x, z: roverRuntime.z };
    const goal = { x, z };
    const { primary, compare } = computeRoutes(
      start,
      goal,
      state.rocks,
      state.plannerMode,
      state.navKnowledgeMode
    );

    if (!primary || !primary.found) {
      const reason = primary?.reason ?? 'Destination unreachable.';
      set({
        waypoint: goal,
        route: primary,
        compareRoute: compare,
        navStatus: 'BLOCKED',
        blockedWarning: reason,
        lastReplanDeltaM: null,
      });
      state.pushAlert('critical', reason);
      return false;
    }

    roverRuntime.routeIndex = 0;
    roverRuntime.totalRouteDistance = Math.max(primary.distance, 0.01);

    set({
      waypoint: goal,
      route: primary,
      compareRoute: compare,
      driveMode: 'auto',
      isPaused: false,
      blockedWarning: null,
      lastReplanDeltaM: null,
      navStatus: autoStart ? 'NAVIGATING' : 'IDLE',
      cameraMode: autoStart && state.rehearsalPhase === 'idle' ? 'chase' : state.cameraMode,
      replanFlashTick: state.replanFlashTick + 1,
    });
    state.pushAlert(
      'info',
      `Waypoint (${x.toFixed(1)}, ${z.toFixed(1)}) — A* route ${primary.distance.toFixed(1)} m in ${primary.computeMs.toFixed(1)} ms.`
    );
    return true;
  },

  placeRock: (x, z, radius = 1.65, dynamic = true) => {
    const state = get();
    const distToRover = Math.hypot(x - roverRuntime.x, z - roverRuntime.z);
    if (distToRover < radius + 2.9) {
      state.pushAlert('warn', 'Cannot drop boulder inside rover safety zone.');
      return false;
    }

    const clampedX = Math.max(-51, Math.min(51, x));
    const clampedZ = Math.max(-51, Math.min(51, z));

    const newRock: RockObstacle = {
      id: `rock-dyn-${dynamicRockCounter++}`,
      x: clampedX,
      z: clampedZ,
      radius,
      height: radius * 0.92,
      seed: 1200 + dynamicRockCounter * 71,
      rotationY: (dynamicRockCounter * 1.37) % (Math.PI * 2),
      stretchX: 1.05,
      stretchZ: 0.94,
      dynamic,
      placedAt: performance.now(),
    };

    // Ensure dynamic rocks placed by user on route are immediately known in Local mode if close/visible
    if (state.navKnowledgeMode === 'local') {
      roverRuntime.discoveredRockIds.add(newRock.id);
    }

    const nextRocks = [...state.rocks, newRock];
    const oldDist = state.route?.found ? state.route.distance : 0;

    if (!state.waypoint) {
      set({ rocks: nextRocks });
      state.pushAlert('info', `Obstacle added at (${clampedX.toFixed(1)}, ${clampedZ.toFixed(1)}).`);
      return true;
    }

    const start = { x: roverRuntime.x, z: roverRuntime.z };
    const { primary, compare } = computeRoutes(
      start,
      state.waypoint,
      nextRocks,
      state.plannerMode,
      state.navKnowledgeMode
    );

    if (replanTimer !== null) {
      window.clearTimeout(replanTimer);
      replanTimer = null;
    }

    if (!primary || !primary.found) {
      const reason = primary?.reason ?? 'Added obstacle blocked all safe routes.';
      set({
        rocks: nextRocks,
        route: primary,
        compareRoute: compare,
        navStatus: 'BLOCKED',
        blockedWarning: reason,
        replanFlashTick: state.replanFlashTick + 1,
        replanCount: state.replanCount + 1,
      });
      state.pushAlert('critical', `Route blocked! ${reason}`);
      return true;
    }

    const delta = primary.distance - oldDist;
    roverRuntime.routeIndex = 0;
    roverRuntime.totalRouteDistance = Math.max(primary.distance, 0.01);

    const wasNavigating =
      state.navStatus === 'NAVIGATING' ||
      state.navStatus === 'REPLANNING' ||
      state.navStatus === 'PLANNING';

    set({
      rocks: nextRocks,
      route: primary,
      compareRoute: compare,
      blockedWarning: null,
      navStatus: wasNavigating ? 'REPLANNING' : state.navStatus === 'ARRIVED' ? 'IDLE' : state.navStatus,
      replanFlashTick: state.replanFlashTick + 1,
      lastReplanDeltaM: oldDist > 0 ? delta : null,
      replanCount: state.replanCount + 1,
    });

    state.pushAlert(
      'warn',
      `Obstacle detected! A* replanned detour: ${primary.distance.toFixed(1)} m (${delta >= 0 ? '+' : ''}${delta.toFixed(1)} m) in ${primary.computeMs.toFixed(1)} ms.`
    );

    if (wasNavigating) {
      replanTimer = window.setTimeout(() => {
        const cur = get();
        if (cur.navStatus === 'REPLANNING' && !cur.isPaused) {
          set({ navStatus: 'NAVIGATING' });
        }
        replanTimer = null;
      }, 420);
    }

    return true;
  },

  placeRockOnRoute: () => {
    const state = get();
    if (!state.route || !state.route.found || state.route.points.length < 4) {
      state.pushAlert('warn', 'No active route to block. Select a waypoint first.');
      return false;
    }

    const spot = findPointAheadOnRoute(
      state.route.points,
      { x: roverRuntime.x, z: roverRuntime.z },
      7.0,
      11.5
    );
    if (!spot) {
      state.pushAlert('warn', 'Rover is too close to the waypoint to insert a detour boulder.');
      return false;
    }

    return state.placeRock(spot.x, spot.z, 1.85, true);
  },

  clearDynamicRocks: () => {
    const state = get();
    const baseRocks = state.rocks.filter((r) => !r.dynamic);
    if (baseRocks.length === state.rocks.length) return;
    const start = { x: roverRuntime.x, z: roverRuntime.z };
    const { primary, compare } = computeRoutes(
      start,
      state.waypoint,
      baseRocks,
      state.plannerMode,
      state.navKnowledgeMode
    );
    roverRuntime.routeIndex = 0;
    if (primary?.found) roverRuntime.totalRouteDistance = Math.max(primary.distance, 0.01);

    set({
      rocks: baseRocks,
      route: primary,
      compareRoute: compare,
      blockedWarning: primary?.found ? null : primary?.reason ?? null,
      navStatus: primary?.found && state.navStatus === 'BLOCKED' ? 'IDLE' : state.navStatus,
      lastReplanDeltaM: null,
      replanFlashTick: state.replanFlashTick + 1,
    });
    state.pushAlert('info', 'Cleared added boulders and refreshed A* route.');
  },

  setDriveMode: (mode) => {
    const state = get();
    if (mode === 'manual') {
      set({ driveMode: 'manual', isPaused: false, navStatus: 'MANUAL' });
      state.pushAlert('info', 'Manual drive active (WASD / Arrow keys or touch pad).');
    } else {
      const hasRoute = Boolean(state.route?.found);
      set({
        driveMode: 'auto',
        isPaused: false,
        controlInput: { forward: 0, turn: 0 },
        navStatus: hasRoute ? 'NAVIGATING' : 'IDLE',
      });
      if (state.waypoint) {
        const start = { x: roverRuntime.x, z: roverRuntime.z };
        const { primary, compare } = computeRoutes(
          start,
          state.waypoint,
          state.rocks,
          state.plannerMode,
          state.navKnowledgeMode
        );
        if (primary?.found) {
          roverRuntime.routeIndex = 0;
          roverRuntime.totalRouteDistance = Math.max(primary.distance, 0.01);
          set({ route: primary, compareRoute: compare, blockedWarning: null, navStatus: 'NAVIGATING' });
        } else {
          set({ route: primary, compareRoute: compare, blockedWarning: primary?.reason ?? null, navStatus: 'BLOCKED' });
        }
      }
      state.pushAlert('info', 'Autonomous A* navigation engaged.');
    }
  },

  setCameraMode: (mode) => {
    const prev = get().cameraMode;
    if (mode === 'orbit' && prev !== 'orbit') {
      roverRuntime.orbitResetTick++;
    }
    set({ cameraMode: mode });
  },

  setPerceptionMode: (mode) => set({ perceptionMode: mode }),
  setTool: (tool) => set({ tool }),

  setPlannerMode: (mode) => {
    const state = get();
    const start = { x: roverRuntime.x, z: roverRuntime.z };
    const { primary, compare } = computeRoutes(
      start,
      state.waypoint,
      state.rocks,
      mode,
      state.navKnowledgeMode
    );
    if (primary?.found) {
      roverRuntime.routeIndex = 0;
      roverRuntime.totalRouteDistance = Math.max(primary.distance, 0.01);
    }
    set({
      plannerMode: mode,
      route: primary,
      compareRoute: compare,
      replanFlashTick: state.replanFlashTick + 1,
      blockedWarning: primary?.found ? null : primary?.reason ?? null,
    });
    state.pushAlert(
      'info',
      mode === 'slope-aware'
        ? 'Slope & soil-aware A* costmap active (avoids loose sand traps & steep grades).'
        : 'Distance-only A* active (shortest obstacle-free path).'
    );
  },

  toggleCompareRoute: () => set((s) => ({ showCompareRoute: !s.showCompareRoute })),
  toggleNavcamPip: () => set((s) => ({ showNavcamPip: !s.showNavcamPip })),
  toggleMapExpanded: () => set((s) => ({ showMapExpanded: !s.showMapExpanded })),
  setShowControlsDrawer: (open) => set({ showControlsDrawer: open }),

  togglePause: () => {
    const state = get();
    if (state.isPaused) {
      const resumeStatus: NavStatus =
        state.driveMode === 'manual' ? 'MANUAL' : state.route?.found ? 'NAVIGATING' : 'IDLE';
      set({ isPaused: false, navStatus: resumeStatus });
    } else {
      set({ isPaused: true, navStatus: 'PAUSED' });
    }
  },

  startMission: () => {
    const state = get();
    if (roverRuntime.batteryPct <= 0.1) {
      state.pushAlert('critical', 'Battery depleted — wait for MMRTG recharge or reset.');
      return;
    }
    if (!state.waypoint) {
      state.selectWaypoint(DEFAULT_WAYPOINT.x, DEFAULT_WAYPOINT.z, true);
      return;
    }
    if (state.navStatus === 'ARRIVED') {
      state.resetMission();
      set({ isPaused: false, navStatus: 'NAVIGATING', driveMode: 'auto' });
      return;
    }
    const start = { x: roverRuntime.x, z: roverRuntime.z };
    const { primary, compare } = computeRoutes(
      start,
      state.waypoint,
      state.rocks,
      state.plannerMode,
      state.navKnowledgeMode
    );
    if (!primary?.found) {
      set({ route: primary, compareRoute: compare, navStatus: 'BLOCKED', blockedWarning: primary?.reason ?? null });
      state.pushAlert('critical', primary?.reason ?? 'Route blocked.');
      return;
    }
    roverRuntime.routeIndex = 0;
    roverRuntime.totalRouteDistance = Math.max(primary.distance, 0.01);
    set({
      driveMode: 'auto',
      isPaused: false,
      route: primary,
      compareRoute: compare,
      blockedWarning: null,
      navStatus: 'NAVIGATING',
    });
    state.pushAlert('info', 'Autonomous traversal started.');
  },

  resetMission: (keepRehearsal = false) => {
    if (replanTimer !== null) {
      window.clearTimeout(replanTimer);
      replanTimer = null;
    }
    const freshRocks = createInitialRocks();
    resetRoverRuntime(sampleHeight(0, 0));
    revealAtPose(0, 0, roverRuntime.heading, freshRocks);
    const { plannerMode, navKnowledgeMode } = get();
    const { primary, compare } = computeRoutes(
      { x: 0, z: 0 },
      DEFAULT_WAYPOINT,
      freshRocks,
      plannerMode,
      navKnowledgeMode
    );
    roverRuntime.totalRouteDistance = primary?.distance ?? 0;

    set((s) => ({
      rocks: freshRocks,
      waypoint: { ...DEFAULT_WAYPOINT },
      route: primary,
      compareRoute: compare,
      driveMode: 'auto',
      tool: 'waypoint',
      isPaused: false,
      navStatus: 'IDLE',
      blockedWarning: null,
      lastReplanDeltaM: null,
      replanCount: 0,
      queuedCommand: null,
      samplesCollected: [],
      controlInput: { forward: 0, turn: 0 },
      trace: [],
      telemetry: {
        ...makeInitialTelemetry(),
        remainingDistance: primary?.distance ?? 0,
      },
      alerts: [
        {
          id: alertCounter++,
          time: 0,
          severity: 'info',
          message: 'Mission reset to landing zone (0, 0). MMRTG nominal ~110 W, battery 100%.',
        },
      ],
      ...(keepRehearsal
        ? {}
        : {
            rehearsalPhase: 'idle' as RehearsalPhase,
            rehearsalCountdown: 3,
            rehearsalTime: 0,
            rehearsalCaption: '',
          }),
      replanFlashTick: s.replanFlashTick + 1,
    }));
  },

  setControlInput: (input) =>
    set((s) => ({
      controlInput: { ...s.controlInput, ...input },
    })),

  syncTelemetry: (snap) => set({ telemetry: snap }),

  recordTrace: (entry) =>
    set((s) => ({
      trace: [...s.trace, entry].slice(-360),
    })),

  replanFromCurrentPose: () => {
    const state = get();
    if (!state.waypoint || state.driveMode !== 'auto') return;
    const { primary, compare } = computeRoutes(
      { x: roverRuntime.x, z: roverRuntime.z },
      state.waypoint,
      state.rocks,
      state.plannerMode,
      state.navKnowledgeMode
    );
    if (primary?.found) {
      roverRuntime.routeIndex = 0;
      roverRuntime.totalRouteDistance = Math.max(primary.distance, 0.01);
      set({
        route: primary,
        compareRoute: compare,
        blockedWarning: null,
        navStatus: state.isPaused ? 'PAUSED' : 'NAVIGATING',
        replanFlashTick: state.replanFlashTick + 1,
        replanCount: state.replanCount + 1,
      });
    }
  },

  setNavStatus: (status) => set({ navStatus: status }),
  setHoveredWorld: (pt) => set({ hoveredWorld: pt }),

  startRehearsal: () => {
    get().resetMission(true);
    roverRuntime.rehearsalElapsed = 0;
    roverRuntime.rehearsalRockPlaced = false;
    set({
      cameraMode: 'orbit',
      perceptionMode: 'mono',
      showNavcamPip: true,
      showMapExpanded: false,
      rehearsalPhase: 'countdown',
      rehearsalCountdown: 3,
      rehearsalTime: 0,
      rehearsalCaption: 'Preparing 72s autonomous showcase sequence…',
    });
  },

  stopRehearsal: () => {
    roverRuntime.speed = 0;
    roverRuntime.angularVel = 0;
    const cur = get();
    set({
      rehearsalPhase: 'idle',
      rehearsalCountdown: 3,
      rehearsalTime: 0,
      rehearsalCaption: '',
      navStatus: cur.navStatus === 'NAVIGATING' || cur.navStatus === 'REPLANNING' ? 'IDLE' : cur.navStatus,
    });
  },

  setRehearsalState: (patch) =>
    set((s) => ({
      rehearsalPhase: patch.phase ?? s.rehearsalPhase,
      rehearsalCountdown: patch.countdown ?? s.rehearsalCountdown,
      rehearsalTime: patch.time ?? s.rehearsalTime,
      rehearsalCaption: patch.caption ?? s.rehearsalCaption,
    })),

  resetCameraView: () => {
    roverRuntime.orbitResetTick++;
    set({ cameraMode: 'orbit' });
  },
}));
