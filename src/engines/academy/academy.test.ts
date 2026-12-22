import { describe, expect, it } from 'vitest';
import { ACADEMY_CHALLENGES, ACADEMY_MODULES } from './curriculum';
import { buildExperimentRecord } from './experimentRunner';

describe('Academy & Research Centre', () => {
  it('covers all 7 planetary robotics disciplines cleanly', () => {
    const disciplines = new Set(ACADEMY_MODULES.map((m) => m.discipline));
    expect(disciplines.size).toBe(7);
  });

  it('evaluates challenge rubrics deterministically', () => {
    const ch = ACADEMY_CHALLENGES.find((c) => c.id === 'ch-detour')!;
    expect(
      ch.evaluate({
        distanceM: 40,
        replanCount: 0,
        samplesCount: 0,
        batteryPct: 95,
        voDriftM: 0,
        exploredPct: 20,
        navStatus: 'ARRIVED',
      }).passed
    ).toBe(false);
    expect(
      ch.evaluate({
        distanceM: 40,
        replanCount: 1,
        samplesCount: 0,
        batteryPct: 95,
        voDriftM: 0,
        exploredPct: 20,
        navStatus: 'ARRIVED',
      }).passed
    ).toBe(true);
  });

  it('serializes reproducible experiment records with seed and dataset id', () => {
    const rec = buildExperimentRecord({
      title: 'Sand Penalty Study',
      algorithm: 'astar',
      seed: 1234,
      datasetId: 'procedural-jezero-default',
      independentVar: 'soil weight',
      dependentVar: 'slip ratio',
      params: { soilWeight: 2.35 },
      results: { pathLengthM: 58.4 },
      observations: 'Detour avoided sand ellipse.',
    });
    expect(rec.seed).toBe(1234);
    expect(rec.datasetId).toBe('procedural-jezero-default');
    expect(JSON.parse(rec.resultsJson).pathLengthM).toBe(58.4);
  });
});
