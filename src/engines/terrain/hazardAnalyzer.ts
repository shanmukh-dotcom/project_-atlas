import { clamp } from '../../sim/noise';
import type { RockObstacle } from '../../sim/types';
import type { GeologicalClass, HazardAssessment, HazardFactor, HazardThresholds } from './types';

export const DEFAULT_HAZARD_THRESHOLDS: HazardThresholds = {
  maxSlopeDeg: 25,
  cautionSlopeDeg: 14,
  maxRoughnessM: 0.48,
  looseSoilPenalty: 28,
  rockDensityRadiusM: 6.0,
  maxRocksInRadius: 4,
  minPassageWidthM: 3.4,
  roverClearanceM: 2.15,
  entrapmentSlipThreshold: 0.45,
};

/**
 * Evaluates a multi-factor explainable terrain hazard score (0..100) for a given world cell.
 */
export function evaluateTerrainHazard(
  x: number,
  z: number,
  slopeDeg: number,
  roughnessM: number,
  geology: GeologicalClass,
  rocks: RockObstacle[] = [],
  thresholds: HazardThresholds = DEFAULT_HAZARD_THRESHOLDS
): HazardAssessment {
  const factors: HazardFactor[] = [];
  let total = 0;

  // 1. Slope contribution
  if (slopeDeg >= thresholds.maxSlopeDeg) {
    factors.push({
      factor: 'slope',
      contribution: 60,
      detail: `Slope ${slopeDeg.toFixed(1)}° exceeds ${thresholds.maxSlopeDeg}° hard limit`,
    });
    total += 60;
  } else if (slopeDeg >= thresholds.cautionSlopeDeg) {
    const ratio = (slopeDeg - thresholds.cautionSlopeDeg) / Math.max(1, thresholds.maxSlopeDeg - thresholds.cautionSlopeDeg);
    const pts = Math.round(12 + ratio * 28);
    factors.push({
      factor: 'slope',
      contribution: pts,
      detail: `Moderate slope ${slopeDeg.toFixed(1)}° (limit ${thresholds.maxSlopeDeg}°)`,
    });
    total += pts;
  }

  // 2. Local RMS roughness contribution
  if (roughnessM > 0.08) {
    const pts = Math.round(clamp((roughnessM / thresholds.maxRoughnessM) * 26, 0, 32));
    if (pts >= 4) {
      factors.push({
        factor: 'roughness',
        contribution: pts,
        detail: `RMS roughness ${roughnessM.toFixed(2)}m`,
      });
      total += pts;
    }
  }

  // 3. Loose sand / entrapment risk
  if (geology === 'sand') {
    const pts = thresholds.looseSoilPenalty;
    factors.push({
      factor: 'loose-soil',
      contribution: pts,
      detail: 'Loose aeolian sand estimate — reduced Coulomb shear traction',
    });
    total += pts;
    if (slopeDeg >= 8) {
      factors.push({
        factor: 'entrapment',
        contribution: 16,
        detail: `Sand + ${slopeDeg.toFixed(1)}° slope poses wheel-entrapment risk`,
      });
      total += 16;
    }
  } else if (geology === 'rocky') {
    factors.push({
      factor: 'roughness',
      contribution: 18,
      detail: 'Fractured rocky morphology increases underbody clearance risk',
    });
    total += 18;
  }

  // 4. Local rock density & narrow-passage check
  if (rocks.length > 0) {
    let count = 0;
    let d1 = Infinity;
    let d2 = Infinity;
    for (let i = 0; i < rocks.length; i++) {
      const r = rocks[i];
      const rad = r.radius * Math.max(r.stretchX, r.stretchZ);
      const edgeDist = Math.hypot(x - r.x, z - r.z) - rad;
      if (edgeDist <= thresholds.rockDensityRadiusM) count++;
      if (edgeDist < d1) {
        d2 = d1;
        d1 = edgeDist;
      } else if (edgeDist < d2) {
        d2 = edgeDist;
      }
    }

    if (count >= 2) {
      const pts = Math.round(clamp((count / thresholds.maxRocksInRadius) * 20, 0, 26));
      factors.push({
        factor: 'rock-density',
        contribution: pts,
        detail: `${count} obstacles within ${thresholds.rockDensityRadiusM}m`,
      });
      total += pts;
    }

    if (d1 < thresholds.roverClearanceM * 0.6) {
      factors.push({
        factor: 'narrow-passage',
        contribution: 55,
        detail: `Inside rover clearance buffer (${Math.max(0, d1).toFixed(1)}m to rock edge)`,
      });
      total += 55;
    } else if (d1 + d2 < thresholds.minPassageWidthM && d2 < 8) {
      factors.push({
        factor: 'narrow-passage',
        contribution: 24,
        detail: `Pinched gap (${(d1 + d2).toFixed(1)}m < ${thresholds.minPassageWidthM}m recommended)`,
      });
      total += 24;
    }
  }

  const score = clamp(total, 0, 100);
  const level: HazardAssessment['level'] =
    score >= 70 || slopeDeg >= thresholds.maxSlopeDeg
      ? 'IMPASSABLE'
      : score >= 45
      ? 'HIGH'
      : score >= 20
      ? 'CAUTION'
      : 'SAFE';

  return { score, level, factors };
}
