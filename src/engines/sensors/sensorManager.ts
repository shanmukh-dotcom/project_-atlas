import { WheelEncoderSimulator } from './encoderModel';
import { ImuSimulator } from './imuModel';
import { PoseFusionFilter } from './sensorFusion';
import type { SensorDescriptor, SensorId, SensorStatus } from './types';

/**
 * Central ATLAS sensor manager governing enable/disable flags, update frequencies,
 * fault injection, dust-induced degradation, and latest diagnostic readings.
 */
class SensorManager {
  private sensors: Record<SensorId, SensorDescriptor> = {
    navcam: {
      id: 'navcam',
      label: 'Navcam-L (Geometry Sim)',
      enabled: true,
      status: 'ONLINE',
      updateHz: 15,
      lastUpdateMs: 0,
      noiseScale: 1,
      healthNote: 'Monochrome mast optics + shader segmentation/depth.',
    },
    stereo: {
      id: 'stereo',
      label: 'Stereo Pair (24 cm base)',
      enabled: true,
      status: 'ONLINE',
      updateHz: 10,
      lastUpdateMs: 0,
      noiseScale: 1,
      healthNote: 'Analytical disparity uncertainty model.',
    },
    lidar: {
      id: 'lidar',
      label: 'LiDAR Rangefinder (Sim)',
      enabled: false,
      status: 'OFFLINE',
      updateHz: 2,
      lastUpdateMs: 0,
      noiseScale: 1,
      healthNote: 'Throttled heightfield/rock raycast cloud.',
    },
    imu: {
      id: 'imu',
      label: '6-Axis IMU (Noisy)',
      enabled: true,
      status: 'ONLINE',
      updateHz: 60,
      lastUpdateMs: 0,
      noiseScale: 1,
      healthNote: 'Gaussian noise + gyro random-walk drift.',
    },
    encoders: {
      id: 'encoders',
      label: '6-Wheel Encoders',
      enabled: true,
      status: 'ONLINE',
      updateHz: 60,
      lastUpdateMs: 0,
      noiseScale: 1,
      healthNote: '1024 ticks/rev quantized; drifts under slip.',
    },
  };

  readonly imu = new ImuSimulator();
  readonly encoders = new WheelEncoderSimulator();
  readonly fusion = new PoseFusionFilter();

  list(): SensorDescriptor[] {
    return Object.values(this.sensors);
  }

  get(id: SensorId): SensorDescriptor {
    return this.sensors[id];
  }

  setEnabled(id: SensorId, enabled: boolean): void {
    const s = this.sensors[id];
    s.enabled = enabled;
    s.status = enabled ? 'ONLINE' : 'OFFLINE';
  }

  injectFault(id: SensorId, fault: boolean): void {
    const s = this.sensors[id];
    s.status = fault ? 'FAULT' : s.enabled ? 'ONLINE' : 'OFFLINE';
  }

  applyDustDegradation(dustTau: number): void {
    for (const id of ['navcam', 'stereo', 'lidar'] as SensorId[]) {
      const s = this.sensors[id];
      if (!s.enabled || s.status === 'FAULT') continue;
      if (dustTau >= 1.5) {
        s.status = 'DEGRADED';
        s.noiseScale = 1 + (dustTau - 0.5) * 0.9;
      } else {
        s.status = 'ONLINE';
        s.noiseScale = 1 + Math.max(0, dustTau - 0.4) * 0.35;
      }
    }
  }

  getStatus(id: SensorId): SensorStatus {
    return this.sensors[id].status;
  }

  reset(): void {
    this.imu.reset();
    this.encoders.reset();
    this.fusion.reset();
  }
}

export const sensorManager = new SensorManager();
