import { describe, expect, it } from 'vitest';
import { createInitialRocks } from '../../sim/terrain';
import { WheelEncoderSimulator } from './encoderModel';
import { ImuSimulator } from './imuModel';
import { scanLidar } from './lidarSim';
import { PoseFusionFilter } from './sensorFusion';
import { sensorManager } from './sensorManager';
import { estimateStereoDepth } from './stereoCamera';

describe('Advanced Sensor & Perception Suite', () => {
  it('grows stereo depth uncertainty quadratically with range and dust', () => {
    const nearClear = estimateStereoDepth(5, 0.3);
    const farClear = estimateStereoDepth(25, 0.3);
    const farDusty = estimateStereoDepth(25, 1.6);
    expect(farClear.depthUncertaintyM).toBeGreaterThan(nearClear.depthUncertaintyM * 10);
    expect(farDusty.depthUncertaintyM).toBeGreaterThan(farClear.depthUncertaintyM);
    expect(estimateStereoDepth(60, 0.3).valid).toBe(false);
  });

  it('generates LiDAR point clouds and obstacle clusters with dust dropout', () => {
    const rocks = createInitialRocks();
    const clear = scanLidar({ x: 0, y: 2.0, z: 0 }, Math.atan2(6.2, -4.2), rocks, 0.3);
    const storm = scanLidar({ x: 0, y: 2.0, z: 0 }, Math.atan2(6.2, -4.2), rocks, 2.0);
    expect(clear.points.length).toBeGreaterThan(50);
    expect(storm.dropoutPct).toBeGreaterThanOrEqual(clear.dropoutPct);
  });

  it('produces IMU drift and wheel-encoder slip error distinct from true state', () => {
    const imu = new ImuSimulator();
    const enc = new WheelEncoderSimulator();
    let r = imu.sample(0, 0, 45, 0, 0.1, 1);
    for (let i = 0; i < 40; i++) r = imu.sample(0, 0, 45, 0, 0.1, 1);
    expect(r.gyroBiasRadS).not.toBe(0);

    let er = enc.step(0.2, 0, 0.1, 0, 0.4);
    for (let i = 0; i < 10; i++) er = enc.step(0.2, 0, 0.1 * (i + 2), 0, 0.4);
    expect(er.slipErrorM).toBeGreaterThan(0.5);
  });

  it('reduces localization error when VO fusion is active vs blind encoder drift', () => {
    const imu = new ImuSimulator();
    const enc = new WheelEncoderSimulator();
    const fused = new PoseFusionFilter();
    const er = enc.step(5, 0, 0, 2.5, 0.5);
    const ir = imu.sample(0, 0, 0, 0, 0.1, 1);
    const withVo = fused.update(er, ir, 0, 2.5, 2.5, 0.5, 0.4, true);
    expect(Math.abs(withVo.z - 2.5)).toBeLessThan(Math.abs(er.deadReckonZ - 2.5));
    expect(withVo.sigmaZM).toBeGreaterThan(0);
  });

  it('handles sensor dropout and dust degradation status transitions', () => {
    sensorManager.setEnabled('stereo', true);
    sensorManager.applyDustDegradation(1.8);
    expect(sensorManager.getStatus('stereo')).toBe('DEGRADED');
    sensorManager.injectFault('stereo', true);
    expect(sensorManager.getStatus('stereo')).toBe('FAULT');
    sensorManager.injectFault('stereo', false);
    sensorManager.applyDustDegradation(0.4);
    expect(sensorManager.getStatus('stereo')).toBe('ONLINE');
  });
});
