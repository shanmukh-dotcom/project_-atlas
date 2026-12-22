import { clamp } from '../../sim/noise';

/** Reference Martian CO2 gas constant (J / (kg * K)) */
export const R_CO2 = 188.92;
export const MARS_SOLAR_CONSTANT_WM2 = 586;

export interface MarsEnvironmentConfig {
  solHour: number; // 0..24 MTC
  dustTau: number; // 0.2..2.5 optical depth
  pressurePa: number; // ~610 Pa typical Jezero (~6.1 mbar)
  windSpeedMs: number; // 0..35 m/s
  windDirDeg: number; // 0..360 deg
  dustAccumulationEnabled: boolean;
  solarPanelAreaM2: number; // rover projected cross-section for drag (~2.2 m^2)
}

export const DEFAULT_ENV_CONFIG: MarsEnvironmentConfig = {
  solHour: 9.4,
  dustTau: 0.45,
  pressurePa: 650, // ~6.5 mbar Jezero baseline estimate
  windSpeedMs: 6.2,
  windDirDeg: 118,
  dustAccumulationEnabled: false,
  solarPanelAreaM2: 2.2,
};

export interface MarsEnvironmentState {
  pressurePa: number;
  densityKgM3: number;
  airTempC: number;
  surfaceTempC: number;
  componentTempC: number;
  dustTau: number;
  visibilityM: number;
  windSpeedMs: number;
  windDirDeg: number;
  aerodynamicDragN: number;
  solarIrradianceWm2: number;
  dustAccumulationPct: number;
  /** Relative radiation exposure index (1.0 = nominal daytime Jezero surface estimate — NOT calibrated dosimetry!) */
  relativeRadiationIndex: number;
  commsDisrupted: boolean;
}

/**
 * Separated physical Mars environmental model (decoupled from visual shaders!).
 * Computes CO2 ideal-gas density, thermal-inertia surface & component ODE temperatures,
 * thin-air aerodynamic drag (0.5 * rho * v^2 * Cd * A), Beer-Lambert solar attenuation,
 * Koschmieder visibility estimate, and optional dust settling accumulation.
 */
export class MarsEnvironmentModel {
  private surfaceTempC = -46;
  private componentTempC = 14; // Warm Electronics Box managed by MMRTG fluid loop + heaters
  private dustAccumPct = 2.4;

  step(
    cfg: MarsEnvironmentConfig,
    dtSec: number,
    heaterPowerW: number,
    commsBlackoutEvent = false
  ): MarsEnvironmentState {
    const dayPhase = ((cfg.solHour - 6.0) / 12.0) * Math.PI;
    const sinElev = Math.sin(dayPhase);
    const tau = clamp(cfg.dustTau, 0.2, 2.5);
    const airmass = 1 / Math.max(0.14, Math.max(0.05, sinElev));

    const solarIrradianceWm2 =
      sinElev <= 0
        ? 0
        : Math.max(0, MARS_SOLAR_CONSTANT_WM2 * sinElev * Math.exp(-tau * Math.min(airmass, 4.5) * 0.55));

    // Equilibrium air temperature (lagged diurnal cycle dampened slightly by dust greenhouse/shading)
    const airPhase = ((cfg.solHour - 8.5) / 12.0) * Math.PI;
    const dustShift = (tau - 0.45) * (sinElev > 0.3 ? -6 : 9);
    const airTempC = clamp(-52 + Math.sin(airPhase) * 34 + dustShift, -96, -12);

    // Thermal-inertia ODE for regolith surface temperature (warms faster in direct sunlight, radiates rapidly at night)
    const targetSurfaceC = airTempC + (solarIrradianceWm2 / 586) * 18 - (sinElev <= 0 ? 8 : 0);
    const surfRate = Math.min(1, dtSec * 0.08);
    this.surfaceTempC += (targetSurfaceC - this.surfaceTempC) * surfRate;

    // Rover WEB component thermal balance (MMRTG waste heat + electric heater vs thin-air loss)
    const webTargetC = 12 + heaterPowerW * 0.22 + (airTempC + 52) * 0.14;
    this.componentTempC += (webTargetC - this.componentTempC) * Math.min(1, dtSec * 0.05);

    // Ideal gas law for Mars CO2 atmosphere: rho = P / (R_CO2 * T_K)
    const tempK = Math.max(150, airTempC + 273.15);
    const densityKgM3 = cfg.pressurePa / (R_CO2 * tempK);

    // Thin-air aerodynamic drag on rover profile (demonstrates why Martian winds push much weaker than Earth!)
    const cd = 1.25;
    const aerodynamicDragN =
      0.5 * densityKgM3 * cfg.windSpeedMs * cfg.windSpeedMs * cd * cfg.solarPanelAreaM2;

    // Visibility estimate scales inversely with dust optical depth
    const visibilityM = clamp(4200 / Math.max(0.2, tau), 120, 22000);

    // Optional slow dust settling accumulation (faster during storms, partial clearing in gusts)
    if (cfg.dustAccumulationEnabled) {
      const settle = tau * 0.03 * dtSec;
      const blowOff = cfg.windSpeedMs > 18 ? (cfg.windSpeedMs - 18) * 0.015 * dtSec : 0;
      this.dustAccumPct = clamp(this.dustAccumPct + settle - blowOff, 0, 100);
    }

    // Relative radiation exposure index (lower during heavy dust shielding & night solar-component drop; NOT calibrated mSv!)
    const relativeRadiationIndex = clamp(
      0.72 + Math.max(0, sinElev) * 0.35 - Math.min(0.25, (tau - 0.3) * 0.12),
      0.4,
      1.3
    );

    return {
      pressurePa: cfg.pressurePa,
      densityKgM3,
      airTempC,
      surfaceTempC: this.surfaceTempC,
      componentTempC: this.componentTempC,
      dustTau: tau,
      visibilityM,
      windSpeedMs: cfg.windSpeedMs,
      windDirDeg: cfg.windDirDeg,
      aerodynamicDragN,
      solarIrradianceWm2,
      dustAccumulationPct: this.dustAccumPct,
      relativeRadiationIndex,
      commsDisrupted: commsBlackoutEvent || tau >= 2.05,
    };
  }

  reset(): void {
    this.surfaceTempC = -46;
    this.componentTempC = 14;
    this.dustAccumPct = 2.4;
  }
}
