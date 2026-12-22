import { clamp } from '../../sim/noise';
import type { EnergyBreakdown, RoverMobilityParams } from './types';

/**
 * Separated MMRTG + dual Li-ion buffer energy model.
 * Never models MMRTG output as solar generation: radioisotope output is continuous (~110 W),
 * while peak mobility & cold-weather survival heaters temporarily draw down the battery buffer.
 */
export function evaluateRoverEnergy(
  motorDemandW: number,
  ambientTempC: number,
  currentBatteryPct: number,
  dtSec: number,
  params: RoverMobilityParams,
  isInstrumentActive = false
): EnergyBreakdown {
  const mmrtgGenerationW = params.mmrtgNominalW;
  const computingDemandW = params.computingDemandW;
  // Survival heaters scale up linearly as Mars air drops below -32°C
  const heaterDemandW = clamp((-32 - ambientTempC) * 0.72, 4, 46);
  const instrumentDemandW = params.instrumentDemandW + (isInstrumentActive ? 18 : 0);
  const auxiliaryDemandW = params.auxiliaryDemandW;

  const totalDemandW =
    motorDemandW + computingDemandW + heaterDemandW + instrumentDemandW + auxiliaryDemandW;
  const mmrtgMarginW = mmrtgGenerationW - totalDemandW;

  // Integrate Wh change against battery capacity (positive margin charges buffer)
  const deltaWh = (mmrtgMarginW * dtSec) / 3600;
  const nextPct = clamp(currentBatteryPct + (deltaWh / params.batteryCapacityWh) * 100, 0, 100);

  return {
    mmrtgGenerationW,
    motorDemandW,
    computingDemandW,
    heaterDemandW,
    instrumentDemandW,
    auxiliaryDemandW,
    totalDemandW,
    mmrtgMarginW,
    batteryPct: nextPct,
    powerConstrained: nextPct < 20 || mmrtgMarginW < -90,
  };
}
