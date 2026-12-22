import { clamp } from '../../sim/noise';
import {
  MAX_TRAVERSABLE_SLOPE_DEG,
  PLAYABLE_HALF,
  ROVER_CLEARANCE_M,
  SOIL_PROPERTIES,
  sampleHeight,
  sampleSlopeDeg,
} from '../../sim/terrain';
import type { RockObstacle } from '../../sim/types';
import { terrainDataManager } from '../terrain/terrainDataManager';
import { GEOLOGY_CODES } from '../terrain/types';
import type { CostWeights } from './types';

export interface ResearchCostmap {
  res: number;
  halfSpanM: number;
  cellSizeM: number;
  heights: Float32Array;
  slopesDeg: Float32Array;
  roughnessM: Float32Array;
  blocked: Uint8Array;
  cellPenalty: Float32Array; // multiplicative cost overhead per cell
  rockEdgeDist: Float32Array; // distance to nearest oriented obstacle edge
}

export function gridIndexToWorld(gi: number, halfSpanM: number, cellSizeM: number): number {
  return -halfSpanM + gi * cellSizeM;
}

export function worldToGridIndex(w: number, halfSpanM: number, cellSizeM: number, res: number): number {
  return clamp(Math.round((w + halfSpanM) / cellSizeM), 0, res - 1);
}

/**
 * Computes signed distance from point (px, pz) to an oriented elliptical boulder footprint.
 * Respects rock stretchX, stretchZ, and rotationY (improvement over circular approximation).
 */
export function orientedRockEdgeDistance(px: number, pz: number, rock: RockObstacle): number {
  const dx = px - rock.x;
  const dz = pz - rock.z;
  const cos = Math.cos(-rock.rotationY);
  const sin = Math.sin(-rock.rotationY);
  // Rotate into rock local frame
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;
  const rx = Math.max(0.25, rock.radius * rock.stretchX);
  const rz = Math.max(0.25, rock.radius * rock.stretchZ);
  // Normalized elliptical radius
  const k = Math.hypot(lx / rx, lz / rz);
  if (k < 1e-4) return -Math.min(rx, rz);
  // Approximate Euclidean edge distance along radial vector
  const approxSurfDist = ((k - 1) / k) * Math.hypot(lx, lz);
  return approxSurfDist;
}

/**
 * Builds a unified weighted costmap directly from TerrainDataManager (single source of truth).
 */
export function buildResearchCostmap(
  rocks: RockObstacle[],
  weights: CostWeights,
  options: {
    maxSlopeDeg?: number;
    clearanceM?: number;
    exploredMask?: Uint8Array;
    knownRockIds?: Set<string>;
  } = {}
): ResearchCostmap {
  const maxSlopeDeg = options.maxSlopeDeg ?? MAX_TRAVERSABLE_SLOPE_DEG;
  const clearanceM = options.clearanceM ?? ROVER_CLEARANCE_M;
  const activeRocks = options.knownRockIds
    ? rocks.filter((r) => options.knownRockIds!.has(r.id))
    : rocks;

  const analysis = terrainDataManager.getAnalysisGrid(activeRocks, 73);
  const { res, halfSpanM, cellSizeM, elevations, slopesDeg, roughnessM, geology } = analysis;
  const total = res * res;

  const blocked = new Uint8Array(total);
  const cellPenalty = new Float32Array(total);
  const rockEdgeDist = new Float32Array(total);
  rockEdgeDist.fill(Infinity);

  // 1. Static slope, roughness, soil, slip & uncertainty penalties
  for (let gz = 0; gz < res; gz++) {
    for (let gx = 0; gx < res; gx++) {
      const idx = gz * res + gx;
      const edge = gx === 0 || gz === 0 || gx === res - 1 || gz === res - 1;
      const slope = slopesDeg[idx];
      if (edge || slope > maxSlopeDeg) {
        blocked[idx] = 1;
        continue;
      }

      const geoName = GEOLOGY_CODES[geology[idx]];
      const isSand = geoName === 'sand';
      const isBedrock = geoName === 'bedrock';
      const soilMult = isSand
        ? SOIL_PROPERTIES.sand.costMultiplier
        : isBedrock
        ? SOIL_PROPERTIES.bedrock.costMultiplier
        : 1.0;

      const slopeRatio = slope / Math.max(1, maxSlopeDeg);
      const roughRatio = Math.min(2, roughnessM[idx] / 0.35);
      const slipRisk = isSand ? 0.65 + slopeRatio * 0.5 : slopeRatio * 0.4;
      const unknownPenalty = options.exploredMask && !options.exploredMask[idx] ? weights.uncertainty : 0;

      cellPenalty[idx] =
        (soilMult - 1) * weights.soil +
        slopeRatio * slopeRatio * weights.slope +
        roughRatio * weights.roughness * 0.35 +
        slipRisk * weights.slipRisk * 0.45 +
        unknownPenalty;
    }
  }

  // 2. Oriented elliptical rock obstacle inflation + proximity field
  for (let r = 0; r < activeRocks.length; r++) {
    const rock = activeRocks[r];
    const maxRad = rock.radius * Math.max(rock.stretchX, rock.stretchZ);
    const softRad = maxRad + clearanceM + 2.8;
    const minX = clamp(Math.floor((rock.x - softRad + halfSpanM) / cellSizeM), 0, res - 1);
    const maxX = clamp(Math.ceil((rock.x + softRad + halfSpanM) / cellSizeM), 0, res - 1);
    const minZ = clamp(Math.floor((rock.z - softRad + halfSpanM) / cellSizeM), 0, res - 1);
    const maxZ = clamp(Math.ceil((rock.z + softRad + halfSpanM) / cellSizeM), 0, res - 1);

    for (let gz = minZ; gz <= maxZ; gz++) {
      const wz = gridIndexToWorld(gz, halfSpanM, cellSizeM);
      for (let gx = minX; gx <= maxX; gx++) {
        const wx = gridIndexToWorld(gx, halfSpanM, cellSizeM);
        const edgeD = orientedRockEdgeDistance(wx, wz, rock);
        const idx = gz * res + gx;
        if (edgeD < rockEdgeDist[idx]) rockEdgeDist[idx] = edgeD;
        if (edgeD <= clearanceM) {
          blocked[idx] = 1;
        } else if (edgeD < clearanceM + 2.8) {
          const prox = 1 - (edgeD - clearanceM) / 2.8;
          cellPenalty[idx] += prox * prox * weights.obstacleProximity;
        }
      }
    }
  }

  return {
    res,
    halfSpanM,
    cellSizeM,
    heights: elevations,
    slopesDeg,
    roughnessM,
    blocked,
    cellPenalty,
    rockEdgeDist,
  };
}

/** Shared path metric evaluator so every planner algorithm is benchmarked identically */
export function evaluatePathMetrics(
  rawPoints: Array<{ x: number; z: number }>,
  rocks: RockObstacle[],
  costmap: ResearchCostmap
): {
  points: Array<{ x: number; y: number; z: number }>;
  pathLengthM: number;
  maxSlopeDeg: number;
  avgSlopeDeg: number;
  minClearanceM: number;
  estimatedEnergyWh: number;
} {
  const points: Array<{ x: number; y: number; z: number }> = [];
  let pathLengthM = 0;
  let maxSlopeDeg = 0;
  let slopeSum = 0;
  let minClearanceM = Infinity;
  let energyJ = 0;

  for (let i = 0; i < rawPoints.length; i++) {
    const p = rawPoints[i];
    const y = sampleHeight(p.x, p.z);
    points.push({ x: p.x, y, z: p.z });

    const s = sampleSlopeDeg(p.x, p.z);
    if (s > maxSlopeDeg) maxSlopeDeg = s;
    slopeSum += s;

    for (let r = 0; r < rocks.length; r++) {
      const ed = orientedRockEdgeDistance(p.x, p.z, rocks[r]);
      if (ed < minClearanceM) minClearanceM = ed;
    }

    if (i > 0) {
      const prev = points[i - 1];
      const seg = Math.hypot(p.x - prev.x, p.z - prev.z);
      pathLengthM += seg;
      const climb = Math.max(0, y - prev.y);
      // Approximate energy work at 1025 kg, 3.71 m/s^2, ~0.075 rolling resistance, 0.72 efficiency
      const gx = worldToGridIndex(p.x, costmap.halfSpanM, costmap.cellSizeM, costmap.res);
      const gz = worldToGridIndex(p.z, costmap.halfSpanM, costmap.cellSizeM, costmap.res);
      const pen = costmap.cellPenalty[gz * costmap.res + gx];
      energyJ += (1025 * 3.71 * (climb + seg * (0.075 + Math.min(0.12, pen * 0.02)))) / 0.72;
    }
  }

  return {
    points,
    pathLengthM,
    maxSlopeDeg,
    avgSlopeDeg: rawPoints.length > 0 ? slopeSum / rawPoints.length : 0,
    minClearanceM: Number.isFinite(minClearanceM) ? Math.max(0, minClearanceM) : 99,
    estimatedEnergyWh: energyJ / 3600,
  };
}

export function isContinuousPointClear(
  x: number,
  z: number,
  rocks: RockObstacle[],
  clearanceM = ROVER_CLEARANCE_M,
  maxSlopeDeg = MAX_TRAVERSABLE_SLOPE_DEG
): boolean {
  if (Math.abs(x) > PLAYABLE_HALF - 1 || Math.abs(z) > PLAYABLE_HALF - 1) return false;
  if (sampleSlopeDeg(x, z) > maxSlopeDeg) return false;
  for (let i = 0; i < rocks.length; i++) {
    if (orientedRockEdgeDistance(x, z, rocks[i]) <= clearanceM) return false;
  }
  return true;
}
