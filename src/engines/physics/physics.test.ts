import { describe, expect, it } from 'vitest';
import { FIXED_PHYSICS_DT, FixedTimestepAccumulator, stepRoverMobility } from './mobilityStep';
import { DEFAULT_ROVER_PARAMS } from './types';

const flat = { FL: 0, FR: 0, ML: 0, MR: 0, RL: 0, RR: 0 };
const uphill = { FL: 0.4, FR: 0.4, ML: 0.2, MR: 0.2, RL: 0, RR: 0 };
const downhill = { FL: 0, FR: 0, ML: 0.2, MR: 0.2, RL: 0.4, RR: 0.4 };

describe('Advanced Rover Physics Engine', () => {
  it('applies real Mars gravity normal load (~3.80 kN) on flat ground', () => {
    const snap = stepRoverMobility(flat, 'bedrock', 0, 0.042, -40, 100, FIXED_PHYSICS_DT);
    expect(snap.totalNormalLoadKN).toBeCloseTo((1025 * 3.71) / 1000, 2);
    expect(snap.wheels).toHaveLength(6);
    expect(snap.faults).not.toContain('WHEEL_ENTRAPMENT');
  });

  it('produces higher slip and sinkage in loose sand than fractured bedrock', () => {
    const rockSnap = stepRoverMobility(uphill, 'bedrock', 0.04, 0.042, -40, 100, FIXED_PHYSICS_DT);
    const sandSnap = stepRoverMobility(uphill, 'sand', 0.04, 0.042, -40, 100, FIXED_PHYSICS_DT);
    expect(sandSnap.avgSlipRatio).toBeGreaterThan(rockSnap.avgSlipRatio);
    expect(sandSnap.maxSinkageM).toBeGreaterThan(rockSnap.maxSinkageM);
    expect(sandSnap.totalTractionLimitKN).toBeLessThan(rockSnap.totalTractionLimitKN);
  });

  it('models downhill gravity assist and increased cold-weather heater demand', () => {
    const up = stepRoverMobility(uphill, 'regolith', 0.04, 0.042, -30, 100, FIXED_PHYSICS_DT);
    const down = stepRoverMobility(downhill, 'regolith', 0.04, 0.042, -85, 100, FIXED_PHYSICS_DT);
    expect(down.accelMs2).toBeGreaterThan(up.accelMs2);
    expect(down.energy.heaterDemandW).toBeGreaterThan(up.energy.heaterDemandW);
    expect(down.energy.mmrtgGenerationW).toBe(DEFAULT_ROVER_PARAMS.mmrtgNominalW);
  });

  it('flags power constraint when battery buffer is low', () => {
    const low = stepRoverMobility(flat, 'regolith', 0, 0, -80, 12, FIXED_PHYSICS_DT);
    expect(low.faults).toContain('POWER_CONSTRAINT');
  });

  it('flags suspension limit when a wheel sits far beyond travel range', () => {
    const extreme = { FL: 0.9, FR: 0, ML: 0, MR: 0, RL: 0, RR: -0.6 };
    const snap = stepRoverMobility(extreme, 'regolith', 0, 0, -40, 100, FIXED_PHYSICS_DT);
    expect(snap.faults).toContain('SUSPENSION_LIMIT');
  });

  it('steps identically across 30fps and 120fps frame rates via fixed accumulator', () => {
    const run = (fps: number) => {
      const acc = new FixedTimestepAccumulator(FIXED_PHYSICS_DT, 0.1);
      let pos = 0;
      let speed = 0;
      for (let i = 0; i < fps * 2; i++) {
        acc.advance(1 / fps, (dt) => {
          const s = stepRoverMobility(flat, 'regolith', speed, 0.042, -40, 100, dt);
          speed = s.speedMs;
          pos += speed * dt;
        });
      }
      return pos;
    };
    expect(run(30)).toBeCloseTo(run(120), 4);
  });
});
