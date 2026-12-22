import { clamp, mulberry32 } from '../../sim/noise';
import { sampleHeight } from '../../sim/terrain';
import type { RockObstacle } from '../../sim/types';
import type { LidarCluster, LidarPoint } from './types';

export interface LidarConfig {
  maxRangeM: number;
  horizFovDeg: number;
  vertFovDeg: number;
  horizSteps: number;
  vertSteps: number;
  rangeNoiseM: number;
}

export const DEFAULT_LIDAR_CONFIG: LidarConfig = {
  maxRangeM: 34,
  horizFovDeg: 100,
  vertFovDeg: 34,
  horizSteps: 36,
  vertSteps: 9,
  rangeNoiseM: 0.04,
};

function gaussianFromRng(rng: () => number): number {
  const u1 = Math.max(1e-6, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(Math.PI * 2 * u2);
}

/**
 * Throttled CPU ray-marched heightfield + rock sphere/cylinder LiDAR point-cloud generator.
 * Includes Beer-Lambert dust attenuation dropout and naive range-bucket obstacle clustering.
 */
export function scanLidar(
  sensorPos: { x: number; y: number; z: number },
  headingRad: number,
  rocks: RockObstacle[],
  dustTau: number,
  config: LidarConfig = DEFAULT_LIDAR_CONFIG,
  seed = 101
): { points: LidarPoint[]; clusters: LidarCluster[]; dropoutPct: number } {
  const rng = mulberry32(seed);
  const points: LidarPoint[] = [];
  const totalRays = config.horizSteps * config.vertSteps;
  let dropped = 0;

  // Visibility shrinks under high optical depth storms
  const effectiveMaxRange = config.maxRangeM * clamp(1 - (dustTau - 0.3) * 0.28, 0.32, 1.0);
  const sigmaNoise = config.rangeNoiseM * (1 + Math.max(0, dustTau - 0.3) * 0.8);

  const halfH = (config.horizFovDeg * Math.PI) / 360;
  const halfV = (config.vertFovDeg * Math.PI) / 360;

  // Pre-filter rocks inside range for fast intersection
  const nearRocks = rocks.filter(
    (r) => Math.hypot(r.x - sensorPos.x, r.z - sensorPos.z) <= effectiveMaxRange + r.radius * 2
  );

  for (let vi = 0; vi < config.vertSteps; vi++) {
    const pitch = -halfV * 0.85 + (vi / Math.max(1, config.vertSteps - 1)) * (halfV * 1.35) - 0.14;
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);

    for (let hi = 0; hi < config.horizSteps; hi++) {
      const yaw = headingRad - halfH + (hi / Math.max(1, config.horizSteps - 1)) * (halfH * 2);
      const dx = Math.sin(yaw) * cosP;
      const dy = sinP;
      const dz = Math.cos(yaw) * cosP;

      let hitDist = -1;
      let isObstacle = false;
      const stepM = 0.85;

      for (let d = 1.6; d <= effectiveMaxRange; d += stepM) {
        const px = sensorPos.x + dx * d;
        const py = sensorPos.y + dy * d;
        const pz = sensorPos.z + dz * d;

        // Check rock intersection first
        for (let ri = 0; ri < nearRocks.length; ri++) {
          const rk = nearRocks[ri];
          const rad = rk.radius * Math.max(rk.stretchX, rk.stretchZ);
          const gy = sampleHeight(rk.x, rk.z);
          if (
            py >= gy &&
            py <= gy + rk.height * 0.95 &&
            Math.hypot(px - rk.x, pz - rk.z) <= rad
          ) {
            hitDist = d;
            isObstacle = true;
            break;
          }
        }
        if (hitDist > 0) break;

        if (py <= sampleHeight(px, pz)) {
          hitDist = d;
          break;
        }
      }

      if (hitDist < 0) continue;

      // Probabilistic dust backscatter dropout
      const dropoutProb = clamp((dustTau - 0.5) * 0.12 * (hitDist / config.maxRangeM), 0, 0.45);
      if (rng() < dropoutProb) {
        dropped++;
        continue;
      }

      const noisyRange = Math.max(0.5, hitDist + gaussianFromRng(rng) * sigmaNoise);
      points.push({
        x: sensorPos.x + dx * noisyRange,
        y: sensorPos.y + dy * noisyRange,
        z: sensorPos.z + dz * noisyRange,
        rangeM: noisyRange,
        isObstacle,
      });
    }
  }

  // Group obstacle returns into coarse 3.5m spatial clusters
  const buckets = new Map<string, { sx: number; sz: number; n: number; minR: number }>();
  for (const pt of points) {
    if (!pt.isObstacle) continue;
    const key = `${Math.round(pt.x / 3.5)}_${Math.round(pt.z / 3.5)}`;
    const cur = buckets.get(key) ?? { sx: 0, sz: 0, n: 0, minR: Infinity };
    cur.sx += pt.x;
    cur.sz += pt.z;
    cur.n++;
    if (pt.rangeM < cur.minR) cur.minR = pt.rangeM;
    buckets.set(key, cur);
  }

  const clusters: LidarCluster[] = Array.from(buckets.values())
    .filter((b) => b.n >= 2)
    .map((b) => ({ cx: b.sx / b.n, cz: b.sz / b.n, pointCount: b.n, minRangeM: b.minR }))
    .sort((a, b) => a.minRangeM - b.minRangeM);

  return {
    points,
    clusters,
    dropoutPct: totalRays > 0 ? (dropped / totalRays) * 100 : 0,
  };
}
