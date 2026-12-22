import { clamp } from '../../sim/noise';
import type { SoilType } from '../../sim/types';
import { evaluateRoverEnergy } from './energyModel';
import { solveRockerBogieSuspension, type WheelHeights } from './rockerBogieModel';
import {
  DEFAULT_ROVER_PARAMS,
  type MobilityFaultCode,
  type MobilitySnapshot,
  type PerWheelState,
  type RoverMobilityParams,
  type WheelId,
} from './types';
import { computeWheelSoilForces } from './wheelSoilInteraction';

export const FIXED_PHYSICS_DT = 1 / 60; // 60 Hz deterministic fixed step

/**
 * Decoupled fixed-timestep accumulator ensuring physics produces identical results
 * across 30 fps, 60 fps, and 120 fps displays.
 */
export class FixedTimestepAccumulator {
  private accumulator = 0;
  readonly stepDt: number;
  readonly maxFrameDt: number;

  constructor(stepDt = FIXED_PHYSICS_DT, maxFrameDt = 0.05) {
    this.stepDt = stepDt;
    this.maxFrameDt = maxFrameDt;
  }

  advance(rawFrameDt: number, onStep: (dt: number) => void): number {
    this.accumulator += Math.min(Math.max(0, rawFrameDt), this.maxFrameDt);
    let steps = 0;
    while (this.accumulator >= this.stepDt && steps < 10) {
      onStep(this.stepDt);
      this.accumulator -= this.stepDt;
      steps++;
    }
    return steps;
  }

  reset(): void {
    this.accumulator = 0;
  }
}

export function stepRoverMobility(
  wheelHeights: WheelHeights,
  soil: SoilType,
  currentSpeedMs: number,
  targetSpeedMs: number,
  ambientTempC: number,
  batteryPct: number,
  dtSec: number,
  params: RoverMobilityParams = DEFAULT_ROVER_PARAMS
): MobilitySnapshot {
  const { suspension, wheelLoadsKN, wheelArticulationM } = solveRockerBogieSuspension(
    wheelHeights,
    params
  );

  const pitchRad = (suspension.chassisPitchDeg * Math.PI) / 180;
  const maxAccel = 1.25; // smooth Mars actuator limit
  const maxBrake = 1.85;
  // Downhill gravity component gently aids acceleration along slope
  const gravityAssist = -params.gravityMs2 * Math.sin(pitchRad) * 0.25;
  const accelCmd = clamp(
    (targetSpeedMs - currentSpeedMs) / Math.max(dtSec, 1e-4) + gravityAssist,
    -maxBrake,
    maxAccel
  );
  const nextSpeed = currentSpeedMs + accelCmd * dtSec;

  const ids: WheelId[] = ['FL', 'FR', 'ML', 'MR', 'RL', 'RR'];
  const wheels: PerWheelState[] = ids.map((id) =>
    computeWheelSoilForces(
      id,
      wheelHeights[id],
      wheelArticulationM[id],
      wheelLoadsKN[id],
      soil,
      nextSpeed,
      pitchRad,
      params
    )
  );

  let totalNormalLoadKN = 0;
  let totalTractionLimitKN = 0;
  let slipSum = 0;
  let maxSinkageM = 0;
  let totalMotorPowerW = 0;
  let motorOverload = false;
  const wheelMaxTorqueNm = params.maxMotorTorqueNm * params.gearRatio * params.driveEfficiency;

  for (const w of wheels) {
    totalNormalLoadKN += w.normalLoadKN;
    totalTractionLimitKN += w.tractionLimitKN;
    slipSum += w.slipRatio;
    if (w.sinkageM > maxSinkageM) maxSinkageM = w.sinkageM;
    totalMotorPowerW += w.motorPowerW;
    if (w.torqueNm >= wheelMaxTorqueNm * 0.96) motorOverload = true;
  }

  const avgSlipRatio = slipSum / wheels.length;
  const requiredForceKN =
    (params.massKg * params.gravityMs2 * Math.max(0, Math.sin(pitchRad)) + 0.06 * totalNormalLoadKN * 1000) /
    1000;
  const tractionMarginKN = totalTractionLimitKN - requiredForceKN;

  const energy = evaluateRoverEnergy(totalMotorPowerW, ambientTempC, batteryPct, dtSec, params);

  const faults: MobilityFaultCode[] = [];
  if (avgSlipRatio >= params.entrapmentSlipRatio) faults.push('WHEEL_ENTRAPMENT');
  else if (avgSlipRatio >= params.slipWarnRatio) faults.push('EXCESSIVE_SLIP');
  if (tractionMarginKN < 0.25) faults.push('LOW_TRACTION');
  if (Math.hypot(suspension.chassisPitchDeg, suspension.chassisRollDeg) >= params.maxSafeTiltDeg) {
    faults.push('EXCESSIVE_TILT');
  }
  if (motorOverload) faults.push('MOTOR_OVERLOAD');
  if (suspension.limitReached) faults.push('SUSPENSION_LIMIT');
  if (energy.powerConstrained) faults.push('POWER_CONSTRAINT');

  return {
    speedMs: nextSpeed,
    accelMs2: accelCmd,
    totalNormalLoadKN,
    totalTractionLimitKN,
    tractionMarginKN,
    avgSlipRatio,
    maxSinkageM,
    totalMotorPowerW,
    soil,
    suspension,
    wheels,
    energy,
    faults,
  };
}
