import type { EncoderReading, FusedPoseEstimate, ImuReading } from './types';

/**
 * Lightweight complementary / Kalman-inspired 2D pose & uncertainty estimator.
 * Fuses noisy wheel encoders, IMU yaw, and optional Visual Odometry (VO) updates.
 * Tracks honest growing position/yaw uncertainty (never pretends zero error!).
 */
export class PoseFusionFilter {
  private x = 0;
  private z = 0;
  private yawDeg = 0;
  private varX = 0.02;
  private varZ = 0.02;
  private varYaw = 0.25;

  update(
    enc: EncoderReading,
    imu: ImuReading,
    trueX: number,
    trueZ: number,
    stepDistM: number,
    slipRatio: number,
    dustTau: number,
    voEnabled: boolean
  ): FusedPoseEstimate {
    // 1. Predict variance growth from dead reckoning & slip
    const processVar = Math.max(0.0005, stepDistM * (0.04 + slipRatio * 0.42));
    this.varX += processVar;
    this.varZ += processVar;
    this.varYaw += Math.abs(imu.gyroBiasRadS) * 0.8 + 0.003;

    // 2. Complementary yaw blend with IMU
    const imuYaw = imu.orientationDeg.yaw;
    let diff = imuYaw - this.yawDeg;
    while (diff > 180) diff -= 360;
    while (diff < -180) diff += 360;
    this.yawDeg = (this.yawDeg + diff * 0.22 + 360) % 360;

    // 3. Encoder measurement update (drifts during high slip)
    this.x = this.x * 0.35 + enc.deadReckonX * 0.65;
    this.z = this.z * 0.35 + enc.deadReckonZ * 0.65;

    // 4. Visual Odometry update (degraded under heavy dust storms!)
    const voValid = voEnabled && dustTau < 1.9;
    if (voValid) {
      const measVar = 0.04 + Math.max(0, dustTau - 0.35) * 0.14;
      const gainX = this.varX / (this.varX + measVar);
      const gainZ = this.varZ / (this.varZ + measVar);
      this.x += gainX * (trueX - this.x);
      this.z += gainZ * (trueZ - this.z);
      this.varX = (1 - gainX) * this.varX;
      this.varZ = (1 - gainZ) * this.varZ;
    }

    return {
      x: this.x,
      z: this.z,
      yawDeg: this.yawDeg,
      sigmaXM: Math.sqrt(Math.max(0.001, this.varX)),
      sigmaZM: Math.sqrt(Math.max(0.001, this.varZ)),
      sigmaYawDeg: Math.sqrt(Math.max(0.05, this.varYaw)),
      voFixActive: voValid,
    };
  }

  reset(x = 0, z = 0, yawDeg = 0): void {
    this.x = x;
    this.z = z;
    this.yawDeg = yawDeg;
    this.varX = 0.02;
    this.varZ = 0.02;
    this.varYaw = 0.25;
  }
}
