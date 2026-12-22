import { clamp } from '../../sim/noise';
import type { StereoEstimate } from './types';

export interface StereoConfig {
  baselineM: number;
  focalLengthPx: number;
  imageWidthPx: number;
  disparitySigmaPx: number;
  maxRangeM: number;
}

export const DEFAULT_STEREO_CONFIG: StereoConfig = {
  baselineM: 0.24, // NASA Navcam-scale ~24 cm baseline approximation
  focalLengthPx: 620,
  imageWidthPx: 1280,
  disparitySigmaPx: 0.35,
  maxRangeM: 42,
};

/**
 * Computes simulated stereo disparity (px), depth estimate (m), and textbook
 * quadratic depth uncertainty: sigma_z = z^2 * sigma_d / (f * B).
 * Explicitly marked as simulated mathematical correspondence (no live pixel SGM).
 */
export function estimateStereoDepth(
  trueRangeM: number,
  dustTau: number,
  config: StereoConfig = DEFAULT_STEREO_CONFIG,
  noiseUnit = 0 // -3..3 Gaussian sample
): StereoEstimate {
  if (trueRangeM <= 0.4 || trueRangeM > config.maxRangeM) {
    return {
      baselineM: config.baselineM,
      focalLengthPx: config.focalLengthPx,
      disparityPx: 0,
      estimatedDepthM: 0,
      depthUncertaintyM: Infinity,
      valid: false,
    };
  }

  // Atmospheric dust lowers contrast, inflating disparity correspondence noise proportionally to optical depth
  const dustNoiseMult = 1 + clamp((dustTau - 0.35) * 0.9, 0, 2.5);
  const sigmaDisp = config.disparitySigmaPx * dustNoiseMult;

  const trueDisp = (config.focalLengthPx * config.baselineM) / trueRangeM;
  const noisyDisp = Math.max(0.15, trueDisp + noiseUnit * sigmaDisp);
  const estDepth = (config.focalLengthPx * config.baselineM) / noisyDisp;
  const sigmaZ = (trueRangeM * trueRangeM * sigmaDisp) / (config.focalLengthPx * config.baselineM);

  return {
    baselineM: config.baselineM,
    focalLengthPx: config.focalLengthPx,
    disparityPx: noisyDisp,
    estimatedDepthM: estDepth,
    depthUncertaintyM: sigmaZ,
    valid: true,
  };
}
