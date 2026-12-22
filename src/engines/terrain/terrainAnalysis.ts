import { clamp } from '../../sim/noise';
import { GEOLOGY_CODES, type GeologicalClass, type TerrainAnalysisGrid } from './types';

export interface AnalysisConfig {
  res: number;
  halfSpanM: number;
  sampleHeightFn: (x: number, z: number) => number;
  classifyGeologyFn: (x: number, z: number, slopeDeg: number, roughnessM: number) => GeologicalClass;
  computeHazardFn?: (x: number, z: number, slopeDeg: number, roughnessM: number, geo: GeologicalClass) => number;
}

/** Consistent world <-> grid coordinate conversion helpers */
export function worldToAnalysisIdx(world: number, halfSpanM: number, res: number): number {
  const cell = (halfSpanM * 2) / (res - 1);
  return clamp(Math.round((world + halfSpanM) / cell), 0, res - 1);
}

export function analysisIdxToWorld(idx: number, halfSpanM: number, res: number): number {
  const cell = (halfSpanM * 2) / (res - 1);
  return -halfSpanM + idx * cell;
}

/**
 * Computes typed-array elevation, finite-difference gradient, slope (deg),
 * 3x3 RMS local roughness, elevation range, discrete Laplacian curvature,
 * estimated geological class, and hazard score in a single cached pass.
 */
export function buildTerrainAnalysisGrid(cfg: AnalysisConfig): TerrainAnalysisGrid {
  const { res, halfSpanM, sampleHeightFn, classifyGeologyFn, computeHazardFn } = cfg;
  const total = res * res;
  const cellSizeM = (halfSpanM * 2) / (res - 1);

  const elevations = new Float32Array(total);
  const gradX = new Float32Array(total);
  const gradZ = new Float32Array(total);
  const slopesDeg = new Float32Array(total);
  const roughnessM = new Float32Array(total);
  const elevationRangeM = new Float32Array(total);
  const curvature = new Float32Array(total);
  const geology = new Uint8Array(total);
  const hazardScore = new Float32Array(total);

  let minElevM = Infinity;
  let maxElevM = -Infinity;

  // 1. Sample exact heightfield
  for (let gz = 0; gz < res; gz++) {
    const z = -halfSpanM + gz * cellSizeM;
    for (let gx = 0; gx < res; gx++) {
      const x = -halfSpanM + gx * cellSizeM;
      const h = sampleHeightFn(x, z);
      const idx = gz * res + gx;
      elevations[idx] = h;
      if (h < minElevM) minElevM = h;
      if (h > maxElevM) maxElevM = h;
    }
  }

  // 2. Derivatives, 3x3 RMS roughness (residual vs local plane mean), range, Laplacian curvature
  for (let gz = 0; gz < res; gz++) {
    const z = -halfSpanM + gz * cellSizeM;
    const zm = Math.max(0, gz - 1);
    const zp = Math.min(res - 1, gz + 1);
    for (let gx = 0; gx < res; gx++) {
      const x = -halfSpanM + gx * cellSizeM;
      const xm = Math.max(0, gx - 1);
      const xp = Math.min(res - 1, gx + 1);
      const idx = gz * res + gx;

      const hC = elevations[idx];
      const hL = elevations[gz * res + xm];
      const hR = elevations[gz * res + xp];
      const hD = elevations[zm * res + gx];
      const hU = elevations[zp * res + gx];

      const dX = (hR - hL) / ((xp - xm || 1) * cellSizeM);
      const dZ = (hU - hD) / ((zp - zm || 1) * cellSizeM);
      gradX[idx] = dX;
      gradZ[idx] = dZ;

      const mag = Math.hypot(dX, dZ);
      slopesDeg[idx] = Math.atan(mag) * (180 / Math.PI);

      // Discrete Laplacian curvature (m^-1): positive = concave bowl, negative = convex crest
      curvature[idx] = (hL + hR + hD + hU - 4 * hC) / (cellSizeM * cellSizeM);

      let sum = 0;
      let nMin = Infinity;
      let nMax = -Infinity;
      let cnt = 0;
      for (let nz = zm; nz <= zp; nz++) {
        for (let nx = xm; nx <= xp; nx++) {
          const nh = elevations[nz * res + nx];
          sum += nh;
          if (nh < nMin) nMin = nh;
          if (nh > nMax) nMax = nh;
          cnt++;
        }
      }
      const mean = sum / cnt;
      let sq = 0;
      for (let nz = zm; nz <= zp; nz++) {
        for (let nx = xm; nx <= xp; nx++) {
          const diff = elevations[nz * res + nx] - mean;
          sq += diff * diff;
        }
      }
      const rough = Math.sqrt(sq / cnt);
      roughnessM[idx] = rough;
      elevationRangeM[idx] = nMax - nMin;

      const geo = classifyGeologyFn(x, z, slopesDeg[idx], rough);
      geology[idx] = Math.max(0, GEOLOGY_CODES.indexOf(geo));
      hazardScore[idx] = computeHazardFn ? computeHazardFn(x, z, slopesDeg[idx], rough, geo) : 0;
    }
  }

  return {
    res,
    halfSpanM,
    cellSizeM,
    elevations,
    slopesDeg,
    gradX,
    gradZ,
    roughnessM,
    elevationRangeM,
    curvature,
    geology,
    hazardScore,
    minElevM,
    maxElevM,
  };
}
