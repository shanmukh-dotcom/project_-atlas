import { clamp, fbm2D, mulberry32, ridged2D } from './noise';
import type { CraterDef, MineralClass, RockObstacle, SoilType, Vec3 } from './types';

/** Real Mars planetary & NASA Perseverance physical constants */
export const MARS_GRAVITY_MS2 = 3.71;
export const ROVER_MASS_KG = 1025;
export const MARS_WEIGHT_KN = (ROVER_MASS_KG * MARS_GRAVITY_MS2) / 1000; // ~3.80 kN
export const REAL_PERSEVERANCE_SPEED_MS = 0.042; // ~4.2 cm/s (152 m/hr AutoNav top speed)

/** World geometry dimensions (meters) */
export const WORLD_SIZE = 320; // Full visual terrain incl. layered canyon rim
export const PLAYABLE_HALF = 54; // Rovers and waypoints operate inside [-54, 54]
export const CANYON_INNER_RADIUS = 58; // Sedimentary canyon rim begins rising here
export const CANYON_OUTER_RADIUS = 132;
export const MAX_TRAVERSABLE_SLOPE_DEG = 25;
export const CAUTION_SLOPE_DEG = 14;
export const ROVER_CLEARANCE_M = 2.15; // Safe margin around Perseverance's 2.7m wide chassis & corner swing
export const DEFAULT_WAYPOINT = { x: 26, z: -24 };

/** Soil physical properties (friction mu, rolling resistance, sinkage cm, A* cost penalty, track imprint visibility) */
export interface SoilProps {
  label: string;
  mu: number;
  rollingResistance: number;
  sinkageM: number;
  costMultiplier: number;
  tracksRetained: boolean;
  colorHex: string;
}

export const SOIL_PROPERTIES: Record<SoilType, SoilProps> = {
  bedrock: {
    label: 'Fractured Bedrock',
    mu: 0.78,
    rollingResistance: 0.035,
    sinkageM: 0.004,
    costMultiplier: 0.92, // Preferred firm ground!
    tracksRetained: false,
    colorHex: '#6e5146',
  },
  carbonate: {
    label: 'Carbonate Margin',
    mu: 0.72,
    rollingResistance: 0.045,
    sinkageM: 0.008,
    costMultiplier: 0.98,
    tracksRetained: false,
    colorHex: '#b38d6d',
  },
  regolith: {
    label: 'Compacted Regolith',
    mu: 0.56,
    rollingResistance: 0.075,
    sinkageM: 0.025,
    costMultiplier: 1.0,
    tracksRetained: true,
    colorHex: '#c06237',
  },
  sand: {
    label: 'Loose Aeolian Sand',
    mu: 0.34, // High slip hazard — mirrors NASA Séítah / Purgatory dune traps!
    rollingResistance: 0.165,
    sinkageM: 0.068,
    costMultiplier: 2.35, // Strong A* cost penalty so planner routes around sand traps!
    tracksRetained: true,
    colorHex: '#d99862',
  },
};

/** Optional grayscale HiRISE/MRO DTM override data (drop public/models/jezero-dtm.png to activate real DEM) */
let dtmOverride: { data: Float32Array; width: number; height: number; minY: number; maxY: number } | null = null;
export function setDtmHeightmap(
  data: Float32Array,
  width: number,
  height: number,
  elevationScaleM = 16
): void {
  if (width <= 0 || height <= 0 || data.length === 0) {
    dtmOverride = null;
    return;
  }
  dtmOverride = { data, width, height, minY: -elevationScaleM * 0.35, maxY: elevationScaleM * 0.65 };
}
export function clearDtmHeightmap(): void {
  dtmOverride = null;
}
export function hasRealDtmLoaded(): boolean {
  return dtmOverride !== null;
}

/** Sample soil class deterministically across the Jezero-inspired basin */
export function sampleSoilType(x: number, z: number): SoilType {
  // Loose aeolian sand drift corridors / megaripple traps placed meaningfully near paths
  const sandA = Math.hypot((x - 14.5) * 0.9, (z + 2.5) * 1.15);
  const sandB = Math.hypot((x + 11.5) * 0.85, (z + 18.0) * 1.1);
  const sandC = Math.hypot((x - 2.0) * 0.72, (z - 19.5) * 1.25);
  const warp = fbm2D(x * 0.08, z * 0.08, 2, 2.0, 0.5, 613) * 3.2;
  if (sandA + warp < 7.2 || sandB + warp < 6.4 || sandC + warp < 6.8) {
    return 'sand';
  }

  // Pale Mg-carbonate rim terrace band hugging the western delta flank
  const canyon = sampleCanyonWallFactor(x, z);
  const deltaBand = fbm2D(x * 0.04, z * 0.04, 3, 2.0, 0.5, 319);
  if (canyon > 0.04 && canyon < 0.28 && deltaBand > -0.1) {
    return 'carbonate';
  }

  // Exposed fractured bedrock slabs across elevated ridges and crater ejecta shoulders
  const bedrockField = fbm2D(x * 0.062 + 7, z * 0.062 - 4, 3, 2.1, 0.48, 821);
  if (bedrockField > 0.26) {
    return 'bedrock';
  }

  return 'regolith';
}

/** Fixed Mars crater catalog for dramatic elevation relief and realistic detouring */
export const CRATERS: CraterDef[] = [
  { x: -18, z: -15, radius: 10.5, depth: 2.8, rimHeight: 1.35 },
  { x: 14, z: 12, radius: 8.8, depth: 2.35, rimHeight: 1.05 },
  { x: 34, z: 22, radius: 12.2, depth: 3.1, rimHeight: 1.55 },
  { x: -30, z: 24, radius: 11.0, depth: 2.7, rimHeight: 1.4 },
  { x: 5, z: -34, radius: 9.2, depth: 2.5, rimHeight: 1.15 },
  { x: -40, z: -32, radius: 14.0, depth: 3.6, rimHeight: 1.75 },
  { x: 42, z: -34, radius: 11.5, depth: 2.9, rimHeight: 1.45 },
];

/** Landing pad clearance radius around (0, 0) */
export const LANDING_CLEAR_RADIUS = 7.5;

/**
 * Computes canyon terrace height outside the playable Jezero-like floor.
 * Layered step-terraces give unmistakable stratified Martian canyon walls.
 */
function canyonWallElevation(x: number, z: number): number {
  const warpX = fbm2D(x * 0.018, z * 0.018, 2, 2.0, 0.5, 701) * 14;
  const warpZ = fbm2D(x * 0.018 + 11, z * 0.018 - 7, 2, 2.0, 0.5, 709) * 14;
  // Slightly elongated canyon floor oriented NW-SE
  const ex = (x + warpX) * 0.94;
  const ez = (z + warpZ) * 1.06;
  const dist = Math.hypot(ex, ez);

  if (dist <= CANYON_INNER_RADIUS) return 0;

  const t = clamp((dist - CANYON_INNER_RADIUS) / (CANYON_OUTER_RADIUS - CANYON_INNER_RADIUS), 0, 1.35);
  const baseRise = Math.pow(clamp(t, 0, 1.15), 1.45) * 34;

  // Add stratified sedimentary canyon benches / ledges
  const strataPeriod = 6.2;
  const strata = baseRise / strataPeriod;
  const bench = Math.floor(strata) + smoothBench(strata - Math.floor(strata));
  const terraced = bench * strataPeriod;

  // Blend smooth slope with crisp canyon ledges
  const ledgeMix = 0.62;
  let wall = baseRise * (1 - ledgeMix) + terraced * ledgeMix;

  // Distant mountain ridges crowning the canyon rim
  const ridgeMask = clamp((t - 0.35) / 0.65, 0, 1);
  wall += ridged2D(x * 0.022, z * 0.022, 3, 913) * 15 * ridgeMask;
  wall += fbm2D(x * 0.055, z * 0.055, 3, 2.1, 0.48, 307) * 3.8 * clamp(t * 2, 0, 1);

  return wall;
}

function smoothBench(f: number): number {
  // Sharp step rise then flat sedimentary terrace shelf
  const clamped = clamp(f, 0, 1);
  return Math.pow(clamped, 3.2) * 0.92 + clamped * 0.08;
}

/**
 * Computes exact Martian terrain surface elevation y at world position (x, z).
 * Used identically by terrain mesh vertices, rover wheels, rock seating,
 * A* slope evaluation, route projection, and top-down map rendering.
 */
export function sampleHeight(x: number, z: number): number {
  if (dtmOverride) {
    const u = clamp((x / WORLD_SIZE) + 0.5, 0, 1);
    const v = clamp((z / WORLD_SIZE) + 0.5, 0, 1);
    const fx = u * (dtmOverride.width - 1);
    const fz = v * (dtmOverride.height - 1);
    const x0 = Math.floor(fx);
    const z0 = Math.floor(fz);
    const x1 = Math.min(dtmOverride.width - 1, x0 + 1);
    const z1 = Math.min(dtmOverride.height - 1, z0 + 1);
    const tx = fx - x0;
    const tz = fz - z0;
    const h00 = dtmOverride.data[z0 * dtmOverride.width + x0];
    const h10 = dtmOverride.data[z0 * dtmOverride.width + x1];
    const h01 = dtmOverride.data[z1 * dtmOverride.width + x0];
    const h11 = dtmOverride.data[z1 * dtmOverride.width + x1];
    const top = h00 + (h10 - h00) * tx;
    const bot = h01 + (h11 - h01) * tx;
    return dtmOverride.minY + (top + (bot - top) * tz) * (dtmOverride.maxY - dtmOverride.minY);
  }

  // Gentle rolling Martian plain & dunes across the basin floor
  const broad = fbm2D(x * 0.024, z * 0.024, 4, 2.02, 0.5, 1337) * 3.4;
  const dune = Math.sin(x * 0.11 + z * 0.065 + fbm2D(x * 0.05, z * 0.05, 2, 2, 0.5, 55) * 2.2) * 0.42;
  const micro = fbm2D(x * 0.12, z * 0.12, 2, 2.1, 0.45, 991) * 0.24;

  // Subtle central ridge to create interesting slope-aware routing decisions
  const ridgeDist = Math.hypot((x - 10) * 0.85, (z + 10) * 1.15);
  const centralMound = Math.max(0, 1 - ridgeDist / 16);
  const ridge = centralMound * centralMound * 2.35;

  // Flatten slightly around landing pad (0, 0) for crisp starting contact
  const r0 = Math.hypot(x, z);
  const landingFlatten = clamp((r0 - 2.5) / 8.5, 0, 1);

  let h = (broad + dune + micro + ridge) * (0.2 + 0.8 * landingFlatten);

  // Carve impact craters with depressed bowls and raised ejecta rims
  for (let i = 0; i < CRATERS.length; i++) {
    const c = CRATERS[i];
    const d = Math.hypot(x - c.x, z - c.z);
    if (d < c.radius * 1.65) {
      const n = d / c.radius;
      if (n < 1.0) {
        // Bowl depression (parabolic floor)
        const bowl = (1 - n * n);
        h -= bowl * bowl * c.depth;
        // Inner rim lip
        const rimT = Math.exp(-Math.pow((n - 0.96) / 0.16, 2));
        h += rimT * c.rimHeight;
      } else {
        // Ejecta rim tapering outward
        const ejecta = Math.exp(-Math.pow((n - 0.96) / 0.26, 2));
        h += ejecta * c.rimHeight;
      }
    }
  }

  // Add stratified surrounding canyon walls
  h += canyonWallElevation(x, z);

  return h;
}

const NORMAL_EPS = 0.45;

export function sampleNormal(x: number, z: number): Vec3 {
  const hL = sampleHeight(x - NORMAL_EPS, z);
  const hR = sampleHeight(x + NORMAL_EPS, z);
  const hD = sampleHeight(x, z - NORMAL_EPS);
  const hU = sampleHeight(x, z + NORMAL_EPS);

  const nx = hL - hR;
  const ny = 2 * NORMAL_EPS;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  return { x: nx / len, y: ny / len, z: nz / len };
}

export function sampleSlopeDeg(x: number, z: number): number {
  const n = sampleNormal(x, z);
  const cosTheta = clamp(n.y, -1, 1);
  return Math.acos(cosTheta) * (180 / Math.PI);
}

export function sampleCanyonWallFactor(x: number, z: number): number {
  return clamp((canyonWallElevation(x, z) - 0.8) / 14, 0, 1);
}

/**
 * Generates deterministic scattered boulders, rock clusters, and outcrops.
 * Carefully keeps landing pad and default waypoint approachable while placing
 * compelling obstacles so the initial route curves cleanly around hazards.
 */
export function createInitialRocks(): RockObstacle[] {
  const rng = mulberry32(20260418);
  const rocks: RockObstacle[] = [];

  // Curated hero boulders placed to frame early autonomous navigation and Navcam views
  // First 6 include named geological science targets matching real Jezero mineralogy
  const heroSpecs: Array<{
    x: number;
    z: number;
    radius: number;
    height: number;
    mineral?: MineralClass;
    scienceName?: string;
  }> = [
    { x: 6.2, z: -4.2, radius: 1.55, height: 1.25, mineral: 'Olivine Basalt', scienceName: 'MÁAZ-01' },
    { x: 11.4, z: -9.8, radius: 1.9, height: 1.55, mineral: 'Fe/Mg Smectite Clay', scienceName: 'KODIAK-02' },
    { x: 16.5, z: -16.8, radius: 1.45, height: 1.2, mineral: 'Deltaic Mudstone', scienceName: 'HAWKSBILL-03' },
    { x: 19.2, z: -8.6, radius: 2.1, height: 1.65, mineral: 'Mg-Carbonate Outcrop', scienceName: 'MARGIN-04' },
    { x: -5.8, z: -8.2, radius: 1.4, height: 1.1, mineral: 'Vesicular Basalt', scienceName: 'SÉÍTAH-05' },
    { x: -9.2, z: 4.5, radius: 1.8, height: 1.45, mineral: 'Olivine Basalt', scienceName: 'ROCHETTE-06' },
    { x: 4.8, z: 10.6, radius: 1.5, height: 1.25 },
    { x: 22.8, z: -14.2, radius: 1.75, height: 1.4 },
    { x: 12.2, z: -20.5, radius: 2.0, height: 1.6 },
    { x: -1.5, z: -16.2, radius: 1.65, height: 1.35 },
    { x: -12.6, z: -24.5, radius: 2.2, height: 1.75 },
    { x: 28.5, z: -6.5, radius: 2.35, height: 1.9 },
  ];

  heroSpecs.forEach((h, i) => {
    rocks.push({
      id: `rock-hero-${i}`,
      x: h.x,
      z: h.z,
      radius: h.radius,
      height: h.height,
      seed: 100 + i * 37,
      rotationY: rng() * Math.PI * 2,
      stretchX: 0.85 + rng() * 0.45,
      stretchZ: 0.85 + rng() * 0.45,
      dynamic: false,
      mineral: h.mineral,
      scienceName: h.scienceName,
    });
  });

  // Procedural boulder field across playable basin
  let attempts = 0;
  let count = 0;
  while (count < 42 && attempts < 600) {
    attempts++;
    const x = (rng() * 2 - 1) * (PLAYABLE_HALF - 4);
    const z = (rng() * 2 - 1) * (PLAYABLE_HALF - 4);

    // Keep landing pad & default waypoint accessible
    if (Math.hypot(x, z) < LANDING_CLEAR_RADIUS + 2.2) continue;
    if (Math.hypot(x - DEFAULT_WAYPOINT.x, z - DEFAULT_WAYPOINT.z) < 4.5) continue;

    // Avoid deep crater bottoms (some rocks ok on rims!)
    let inDeepCrater = false;
    for (const c of CRATERS) {
      if (Math.hypot(x - c.x, z - c.z) < c.radius * 0.62) {
        inDeepCrater = true;
        break;
      }
    }
    if (inDeepCrater) continue;

    const radius = 0.85 + Math.pow(rng(), 1.4) * 1.95;

    // Prevent severe rock overlap
    let overlaps = false;
    for (const other of rocks) {
      if (Math.hypot(x - other.x, z - other.z) < radius + other.radius + 1.4) {
        overlaps = true;
        break;
      }
    }
    if (overlaps) continue;

    rocks.push({
      id: `rock-${count}`,
      x,
      z,
      radius,
      height: radius * (0.62 + rng() * 0.48),
      seed: 500 + count * 53,
      rotationY: rng() * Math.PI * 2,
      stretchX: 0.78 + rng() * 0.55,
      stretchZ: 0.78 + rng() * 0.55,
      dynamic: false,
    });
    count++;
  }

  return rocks;
}

/**
 * Classifies a terrain cell into hazard zones for segmentation & top-down map.
 * 0 = traversable regolith, 1 = moderate slope / caution, 2 = hazardous slope / canyon wall
 */
export function classifyTerrainSlope(slopeDeg: number, x: number, z: number): 0 | 1 | 2 {
  if (slopeDeg >= MAX_TRAVERSABLE_SLOPE_DEG || Math.abs(x) > PLAYABLE_HALF || Math.abs(z) > PLAYABLE_HALF) {
    return 2;
  }
  if (slopeDeg >= CAUTION_SLOPE_DEG || sampleCanyonWallFactor(x, z) > 0.15) {
    return 1;
  }
  return 0;
}
