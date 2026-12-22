export type SensorId = 'navcam' | 'stereo' | 'lidar' | 'imu' | 'encoders';
export type SensorStatus = 'ONLINE' | 'DEGRADED' | 'OFFLINE' | 'FAULT';

export interface SensorDescriptor {
  id: SensorId;
  label: string;
  enabled: boolean;
  status: SensorStatus;
  updateHz: number;
  lastUpdateMs: number;
  noiseScale: number;
  healthNote: string;
}

export interface LidarPoint {
  x: number;
  y: number;
  z: number;
  rangeM: number;
  isObstacle: boolean;
}

export interface LidarCluster {
  cx: number;
  cz: number;
  pointCount: number;
  minRangeM: number;
}

export interface ImuReading {
  accelMs2: { x: number; y: number; z: number };
  gyroRadS: { x: number; y: number; z: number };
  orientationDeg: { pitch: number; roll: number; yaw: number };
  trueOrientationDeg: { pitch: number; roll: number; yaw: number };
  gyroBiasRadS: number;
}

export interface EncoderReading {
  ticks: [number, number, number, number, number, number];
  deadReckonX: number;
  deadReckonZ: number;
  slipErrorM: number;
  ticksPerRev: number;
}

export interface FusedPoseEstimate {
  x: number;
  z: number;
  yawDeg: number;
  sigmaXM: number;
  sigmaZM: number;
  sigmaYawDeg: number;
  voFixActive: boolean;
}

export interface StereoEstimate {
  baselineM: number;
  focalLengthPx: number;
  disparityPx: number;
  estimatedDepthM: number;
  depthUncertaintyM: number;
  valid: boolean;
}
