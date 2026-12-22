import { mulberry32 } from '../../sim/noise';
import type { ImuReading } from './types';

/**
 * Simulated 6-axis Mars rover IMU with configurable Gaussian noise, constant bias,
 * and random-walk gyro drift. Distinguishes true pose from noisy measured output.
 */
export class ImuSimulator {
  private rng = mulberry32(314159);
  private gyroBias = 0.0025; // rad/s
  private driftYawDeg = 0;

  private gauss(): number {
    const u1 = Math.max(1e-6, this.rng());
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(Math.PI * 2 * this.rng());
  }

  sample(
    truePitchDeg: number,
    trueRollDeg: number,
    trueYawDeg: number,
    trueAngVelRadS: number,
    dtSec: number,
    noiseScale = 1.0
  ): ImuReading {
    // Random-walk bias drift
    this.gyroBias += this.gauss() * 0.00018 * dtSec * noiseScale;
    const noisyGyroY = trueAngVelRadS + this.gyroBias + this.gauss() * 0.004 * noiseScale;
    this.driftYawDeg += (this.gyroBias * 180) / Math.PI * dtSec;

    const pitchRad = (truePitchDeg * Math.PI) / 180;
    const rollRad = (trueRollDeg * Math.PI) / 180;
    // Gravity projection in rover body frame (Mars g = 3.71 m/s^2)
    const g = 3.71;
    const accelNoise = 0.035 * noiseScale;

    return {
      accelMs2: {
        x: Math.sin(rollRad) * g + this.gauss() * accelNoise,
        y: Math.cos(pitchRad) * Math.cos(rollRad) * g + this.gauss() * accelNoise,
        z: -Math.sin(pitchRad) * g + this.gauss() * accelNoise,
      },
      gyroRadS: {
        x: this.gauss() * 0.003 * noiseScale,
        y: noisyGyroY,
        z: this.gauss() * 0.003 * noiseScale,
      },
      orientationDeg: {
        pitch: truePitchDeg + this.gauss() * 0.18 * noiseScale,
        roll: trueRollDeg + this.gauss() * 0.18 * noiseScale,
        yaw: (trueYawDeg + this.driftYawDeg + this.gauss() * 0.25 * noiseScale + 360) % 360,
      },
      trueOrientationDeg: {
        pitch: truePitchDeg,
        roll: trueRollDeg,
        yaw: trueYawDeg,
      },
      gyroBiasRadS: this.gyroBias,
    };
  }

  reset(seed = 314159): void {
    this.rng = mulberry32(seed);
    this.gyroBias = 0.0025;
    this.driftYawDeg = 0;
  }
}
