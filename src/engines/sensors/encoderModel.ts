import type { EncoderReading } from './types';

/**
 * Individual 6-wheel quantized encoder simulator modeling slip-induced dead-reckoning drift.
 */
export class WheelEncoderSimulator {
  readonly ticksPerRev: number;
  readonly wheelRadiusM: number;
  private accumTicks: [number, number, number, number, number, number] = [0, 0, 0, 0, 0, 0];
  private drX = 0;
  private drZ = 0;

  constructor(ticksPerRev = 1024, wheelRadiusM = 0.2625) {
    this.ticksPerRev = ticksPerRev;
    this.wheelRadiusM = wheelRadiusM;
  }

  step(
    commandedDistM: number,
    headingRad: number,
    trueX: number,
    trueZ: number,
    slipRatio: number
  ): EncoderReading {
    const revDelta = commandedDistM / (2 * Math.PI * this.wheelRadiusM);
    // Slight deterministic per-wheel slip variance across left/right sides
    const wheelFactors = [1.0, 1.0 + slipRatio * 0.04, 1.0, 1.0 + slipRatio * 0.03, 1.0, 1.0 + slipRatio * 0.05];
    for (let i = 0; i < 6; i++) {
      this.accumTicks[i] += revDelta * this.ticksPerRev * wheelFactors[i];
    }
    const quantized: [number, number, number, number, number, number] = [
      Math.round(this.accumTicks[0]),
      Math.round(this.accumTicks[1]),
      Math.round(this.accumTicks[2]),
      Math.round(this.accumTicks[3]),
      Math.round(this.accumTicks[4]),
      Math.round(this.accumTicks[5]),
    ];

    this.drX += Math.sin(headingRad) * commandedDistM;
    this.drZ += Math.cos(headingRad) * commandedDistM;

    return {
      ticks: quantized,
      deadReckonX: this.drX,
      deadReckonZ: this.drZ,
      slipErrorM: Math.hypot(this.drX - trueX, this.drZ - trueZ),
      ticksPerRev: this.ticksPerRev,
    };
  }

  reset(): void {
    this.accumTicks = [0, 0, 0, 0, 0, 0];
    this.drX = 0;
    this.drZ = 0;
  }
}
