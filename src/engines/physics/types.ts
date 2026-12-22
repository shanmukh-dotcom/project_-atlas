import type { SoilType } from '../../sim/types';

export type WheelId = 'FL' | 'FR' | 'ML' | 'MR' | 'RL' | 'RR';

export type MobilityFaultCode =
  | 'EXCESSIVE_SLIP'
  | 'WHEEL_ENTRAPMENT'
  | 'LOW_TRACTION'
  | 'EXCESSIVE_TILT'
  | 'MOTOR_OVERLOAD'
  | 'SUSPENSION_LIMIT'
  | 'POWER_CONSTRAINT';

/**
 * Configurable rover mobility & drivetrain parameters.
 * Note: mass (1025 kg), Mars gravity (3.71 m/s^2), wheel radius (~0.2625 m),
 * track width (~2.36 m) and MMRTG output (~110 W) reflect public NASA Mars 2020 facts;
 * motor torque limits, gear ratio and soil pressure-sinkage constants are documented
 * engineering approximations (NOT proprietary JPL hardware specs).
 */
export interface RoverMobilityParams {
  massKg: number;
  gravityMs2: number;
  wheelRadiusM: number;
  wheelWidthM: number;
  trackHalfWidthM: number;
  wheelZFrontM: number;
  wheelZMidM: number;
  wheelZRearM: number;
  gearRatio: number;
  maxMotorTorqueNm: number; // shaft torque before gear reduction (estimate)
  driveEfficiency: number;
  maxSuspensionTravelM: number;
  maxSafeTiltDeg: number;
  slipWarnRatio: number;
  entrapmentSlipRatio: number;
  mmrtgNominalW: number;
  computingDemandW: number;
  instrumentDemandW: number;
  auxiliaryDemandW: number;
  batteryCapacityWh: number;
}

export const DEFAULT_ROVER_PARAMS: RoverMobilityParams = {
  massKg: 1025,
  gravityMs2: 3.71,
  wheelRadiusM: 0.2625,
  wheelWidthM: 0.4,
  trackHalfWidthM: 1.18,
  wheelZFrontM: 1.12,
  wheelZMidM: -0.03,
  wheelZRearM: -1.16,
  gearRatio: 160,
  maxMotorTorqueNm: 1.35, // estimated actuator torque prior to gearbox
  driveEfficiency: 0.72,
  maxSuspensionTravelM: 0.22,
  maxSafeTiltDeg: 25,
  slipWarnRatio: 0.35,
  entrapmentSlipRatio: 0.62,
  mmrtgNominalW: 110,
  computingDemandW: 52,
  instrumentDemandW: 10,
  auxiliaryDemandW: 6,
  batteryCapacityWh: 430, // public Mars 2020 dual Li-ion buffer ballpark
};

export interface PerWheelState {
  id: WheelId;
  groundYM: number;
  articulationM: number;
  normalLoadKN: number;
  tractionLimitKN: number;
  torqueNm: number;
  rpm: number;
  angularVelRadS: number;
  slipRatio: number;
  sinkageM: number;
  motorPowerW: number;
  inContact: boolean;
  limitReached: boolean;
}

export interface RockerBogieState {
  leftRockerDeg: number;
  rightRockerDeg: number;
  leftBogieDeg: number;
  rightBogieDeg: number;
  differentialDeg: number;
  chassisPitchDeg: number;
  chassisRollDeg: number;
  seatedChassisYM: number;
  limitReached: boolean;
}

export interface EnergyBreakdown {
  mmrtgGenerationW: number;
  motorDemandW: number;
  computingDemandW: number;
  heaterDemandW: number;
  instrumentDemandW: number;
  auxiliaryDemandW: number;
  totalDemandW: number;
  /** Positive = MMRTG surplus charging buffer; Negative = discharging buffer */
  mmrtgMarginW: number;
  batteryPct: number;
  powerConstrained: boolean;
}

export interface MobilitySnapshot {
  speedMs: number;
  accelMs2: number;
  totalNormalLoadKN: number;
  totalTractionLimitKN: number;
  tractionMarginKN: number;
  avgSlipRatio: number;
  maxSinkageM: number;
  totalMotorPowerW: number;
  soil: SoilType;
  suspension: RockerBogieState;
  wheels: PerWheelState[];
  energy: EnergyBreakdown;
  faults: MobilityFaultCode[];
}
