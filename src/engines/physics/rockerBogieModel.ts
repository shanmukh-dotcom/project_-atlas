import { clamp } from '../../sim/noise';
import type { RockerBogieState, RoverMobilityParams, WheelId } from './types';

export interface WheelHeights {
  FL: number;
  FR: number;
  ML: number;
  MR: number;
  RL: number;
  RR: number;
}

/**
 * Quasi-static 6-wheel rocker-bogie differential suspension solver.
 * Approximates left/right rocker pitch, rear bogie tilt, differential balance bar,
 * and longitudinal/lateral normal load transfer under Mars gravity (3.71 m/s^2).
 */
export function solveRockerBogieSuspension(
  h: WheelHeights,
  params: RoverMobilityParams
): { suspension: RockerBogieState; wheelLoadsKN: Record<WheelId, number>; wheelArticulationM: Record<WheelId, number> } {
  const wheelbase = params.wheelZFrontM - params.wheelZRearM;
  const bogieSpan = params.wheelZMidM - params.wheelZRearM;
  const track = params.trackHalfWidthM * 2;

  const avgY = (h.FL + h.FR + h.ML + h.MR + h.RL + h.RR) / 6;
  const frontAvg = (h.FL + h.FR) * 0.5;
  const rearAvg = (h.RL + h.RR) * 0.5;
  const leftAvg = (h.FL + h.ML + h.RL) / 3;
  const rightAvg = (h.FR + h.MR + h.RR) / 3;

  // Differential averages left & right rocker angles to halve chassis pitch disturbance
  const leftRockerRad = Math.atan2(h.FL - (h.ML + h.RL) * 0.5, params.wheelZFrontM - (params.wheelZMidM + params.wheelZRearM) * 0.5);
  const rightRockerRad = Math.atan2(h.FR - (h.MR + h.RR) * 0.5, params.wheelZFrontM - (params.wheelZMidM + params.wheelZRearM) * 0.5);
  const differentialRad = (leftRockerRad - rightRockerRad) * 0.5;

  const leftBogieRad = Math.atan2(h.ML - h.RL, bogieSpan);
  const rightBogieRad = Math.atan2(h.MR - h.RR, bogieSpan);

  const pitchRad = Math.atan2(frontAvg - rearAvg, wheelbase);
  const rollRad = Math.atan2(leftAvg - rightAvg, track);

  // Per-wheel vertical articulation offset from rigid chassis plane
  const planeY = (lx: number, lz: number) => avgY + Math.sin(pitchRad) * lz + Math.sin(rollRad) * lx;
  const rawArt: Record<WheelId, number> = {
    FL: h.FL - planeY(params.trackHalfWidthM, params.wheelZFrontM),
    FR: h.FR - planeY(-params.trackHalfWidthM, params.wheelZFrontM),
    ML: h.ML - planeY(params.trackHalfWidthM, params.wheelZMidM),
    MR: h.MR - planeY(-params.trackHalfWidthM, params.wheelZMidM),
    RL: h.RL - planeY(params.trackHalfWidthM, params.wheelZRearM),
    RR: h.RR - planeY(-params.trackHalfWidthM, params.wheelZRearM),
  };

  let limitReached = false;
  const wheelArticulationM: Record<WheelId, number> = {
    FL: 0,
    FR: 0,
    ML: 0,
    MR: 0,
    RL: 0,
    RR: 0,
  };
  for (const id of ['FL', 'FR', 'ML', 'MR', 'RL', 'RR'] as WheelId[]) {
    const clamped = clamp(rawArt[id], -params.maxSuspensionTravelM, params.maxSuspensionTravelM);
    if (Math.abs(rawArt[id]) > params.maxSuspensionTravelM) limitReached = true;
    wheelArticulationM[id] = clamped;
  }

  // Distribute total Martian normal force (m * g * cos(tilt)) across 6 wheels with CG shift on pitch/roll
  const tiltRad = Math.acos(clamp(Math.cos(pitchRad) * Math.cos(rollRad), 0, 1));
  const totalNormalKN = (params.massKg * params.gravityMs2 * Math.cos(tiltRad)) / 1000;
  const cgHeightM = 1.05; // approx Mars 2020 CG height above wheel plane
  const longTransfer = clamp((cgHeightM / wheelbase) * Math.sin(pitchRad), -0.22, 0.22);
  const latTransfer = clamp((cgHeightM / track) * Math.sin(rollRad), -0.22, 0.22);

  // Rocker-bogie equalizes roughly ~1/3 per axle on flat ground; tilt shifts load downhill
  const frontShare = (1 / 3) - longTransfer * 0.6;
  const midShare = (1 / 3);
  const rearShare = (1 / 3) + longTransfer * 0.6;

  const leftShare = 0.5 - latTransfer * 0.6;
  const rightShare = 0.5 + latTransfer * 0.6;

  const wheelLoadsKN: Record<WheelId, number> = {
    FL: Math.max(0.08, totalNormalKN * frontShare * leftShare),
    FR: Math.max(0.08, totalNormalKN * frontShare * rightShare),
    ML: Math.max(0.08, totalNormalKN * midShare * leftShare),
    MR: Math.max(0.08, totalNormalKN * midShare * rightShare),
    RL: Math.max(0.08, totalNormalKN * rearShare * leftShare),
    RR: Math.max(0.08, totalNormalKN * rearShare * rightShare),
  };

  return {
    suspension: {
      leftRockerDeg: (leftRockerRad * 180) / Math.PI,
      rightRockerDeg: (rightRockerRad * 180) / Math.PI,
      leftBogieDeg: (leftBogieRad * 180) / Math.PI,
      rightBogieDeg: (rightBogieRad * 180) / Math.PI,
      differentialDeg: (differentialRad * 180) / Math.PI,
      chassisPitchDeg: (pitchRad * 180) / Math.PI,
      chassisRollDeg: (rollRad * 180) / Math.PI,
      seatedChassisYM: avgY - 0.03,
      limitReached,
    },
    wheelLoadsKN,
    wheelArticulationM,
  };
}
