import { clamp } from '../../sim/noise';
import { SOIL_PROPERTIES } from '../../sim/terrain';
import type { SoilType } from '../../sim/types';
import type { PerWheelState, RoverMobilityParams, WheelId } from './types';

/**
 * Documented quasi-static soil-wheel interaction approximation.
 * Note: NOT a calibrated Bekker-Wong terramechanics fit (Mars soil cohesion/modulus
 * values vary widely per outcrop); uses soil class friction (mu), rolling resistance,
 * and a pressure-scaled sinkage estimate proportional to normal load and soil softness.
 */
export function computeWheelSoilForces(
  wheelId: WheelId,
  groundYM: number,
  articulationM: number,
  normalLoadKN: number,
  soil: SoilType,
  commandedSpeedMs: number,
  pitchRad: number,
  params: RoverMobilityParams
): PerWheelState {
  const props = SOIL_PROPERTIES[soil];
  const tractionLimitKN = normalLoadKN * props.mu;

  // Grade force per wheel (positive = uphill resistance, negative = downhill gravity assist!)
  const gradeShareKN = ((params.massKg * params.gravityMs2 * Math.sin(pitchRad)) / 1000) / 6;
  const rollingResistKN = normalLoadKN * props.rollingResistance;
  const requiredForceKN = gradeShareKN + rollingResistKN;

  // Effective wheel torque after gear reduction (clamped by motor actuator ceiling)
  const wheelMaxTorqueNm = params.maxMotorTorqueNm * params.gearRatio * params.driveEfficiency;
  const requiredTorqueNm = Math.max(0, Math.abs(requiredForceKN) * 1000 * params.wheelRadiusM);
  const torqueNm = Math.min(wheelMaxTorqueNm, requiredTorqueNm + (Math.abs(commandedSpeedMs) > 0.005 ? 6.5 : 0));

  // Simplified pressure-scaled sinkage estimate (scales props.sinkageM by load vs nominal ~0.63 kN/wheel)
  const nominalLoadKN = (params.massKg * params.gravityMs2) / 6000;
  const sinkageM = props.sinkageM * Math.pow(Math.max(0.2, normalLoadKN / nominalLoadKN), 0.72);

  // Slip ratio climbs when traction demand approaches/exceeds Coulomb mu*N limit or on loose sand
  const demandRatio = Math.abs(requiredForceKN) / Math.max(0.08, tractionLimitKN);
  const moving = Math.abs(commandedSpeedMs) > 0.004;
  const slipRatio = moving
    ? clamp((demandRatio - 0.14) * 0.55 + (soil === 'sand' ? 0.2 : 0), 0, 0.85)
    : 0;

  const angularVelRadS = Math.abs(commandedSpeedMs) / params.wheelRadiusM;
  const rpm = (angularVelRadS * 60) / (Math.PI * 2);
  const motorPowerW = moving
    ? Math.max(0.2, (torqueNm * angularVelRadS) / Math.max(0.2, params.driveEfficiency))
    : 0;

  return {
    id: wheelId,
    groundYM,
    articulationM,
    normalLoadKN,
    tractionLimitKN,
    torqueNm,
    rpm,
    angularVelRadS,
    slipRatio,
    sinkageM,
    motorPowerW,
    inContact: true,
    limitReached: Math.abs(articulationM) >= params.maxSuspensionTravelM - 1e-4,
  };
}
