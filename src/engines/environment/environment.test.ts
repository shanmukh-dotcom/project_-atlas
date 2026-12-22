import { describe, expect, it } from 'vitest';
import { DEFAULT_ENV_CONFIG, MarsEnvironmentModel } from './environmentModel';

describe('Mars Environmental Science Engine', () => {
  it('computes physically realistic thin CO2 density (~0.015-0.02 kg/m^3)', () => {
    const model = new MarsEnvironmentModel();
    const state = model.step(DEFAULT_ENV_CONFIG, 1, 10);
    expect(state.densityKgM3).toBeGreaterThan(0.01);
    expect(state.densityKgM3).toBeLessThan(0.025);
    // Thin Mars air means 6.2 m/s wind produces tiny aerodynamic drag (< 2 N)!
    expect(state.aerodynamicDragN).toBeLessThan(2.0);
  });

  it('reduces irradiance and visibility sharply under regional dust storms', () => {
    const model = new MarsEnvironmentModel();
    const clear = model.step({ ...DEFAULT_ENV_CONFIG, dustTau: 0.3, solHour: 12 }, 1, 8);
    const storm = model.step({ ...DEFAULT_ENV_CONFIG, dustTau: 2.0, solHour: 12 }, 1, 8);
    expect(storm.solarIrradianceWm2).toBeLessThan(clear.solarIrradianceWm2 * 0.55);
    expect(storm.visibilityM).toBeLessThan(clear.visibilityM * 0.25);
  });

  it('evolves surface & component temperature via thermal inertia and accumulates dust when enabled', () => {
    const model = new MarsEnvironmentModel();
    const s0 = model.step({ ...DEFAULT_ENV_CONFIG, solHour: 5.5, dustAccumulationEnabled: true, dustTau: 1.5 }, 1, 30);
    const s1 = model.step({ ...DEFAULT_ENV_CONFIG, solHour: 13.0, dustAccumulationEnabled: true, dustTau: 1.5 }, 10, 8);
    expect(s1.surfaceTempC).toBeGreaterThan(s0.surfaceTempC);
    expect(s1.dustAccumulationPct).toBeGreaterThan(s0.dustAccumulationPct);
  });
});
