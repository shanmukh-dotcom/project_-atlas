import { describe, expect, it } from 'vitest';
import { validateScaleMetadata } from './demIngestion';
import { estimateGeologicalClass } from './geologyClassifier';
import { DEFAULT_HAZARD_THRESHOLDS, evaluateTerrainHazard } from './hazardAnalyzer';
import { analysisIdxToWorld, buildTerrainAnalysisGrid, worldToAnalysisIdx } from './terrainAnalysis';

describe('Terrain Science Engine', () => {
  it('converts world and grid coordinates symmetrically', () => {
    const res = 73;
    const half = 54;
    for (const w of [-54, -27, 0, 12, 54]) {
      const idx = worldToAnalysisIdx(w, half, res);
      expect(analysisIdxToWorld(idx, half, res)).toBeCloseTo(w, 2);
    }
  });

  it('computes accurate slope and zero roughness on a tilted plane', () => {
    // z = 0.5 * x -> angle = atan(0.5) ~= 26.565 deg
    const grid = buildTerrainAnalysisGrid({
      res: 15,
      halfSpanM: 7,
      sampleHeightFn: (x) => 0.5 * x,
      classifyGeologyFn: () => 'regolith',
    });
    const centerIdx = 7 * 15 + 7;
    expect(grid.slopesDeg[centerIdx]).toBeCloseTo(Math.atan(0.5) * (180 / Math.PI), 1);
    expect(grid.roughnessM[centerIdx]).toBeGreaterThan(0.1);
    expect(grid.curvature[centerIdx]).toBeCloseTo(0, 4);
  });

  it('rejects missing or invalid DEM elevation scales', () => {
    expect(
      validateScaleMetadata({
        name: 'Bad',
        source: 'test',
        worldSpanXM: 100,
        worldSpanZM: 100,
        elevationMinM: 20,
        elevationMaxM: 10,
      })
    ).toMatch(/strictly greater/i);

    expect(
      validateScaleMetadata({
        name: '',
        source: 'test',
        worldSpanXM: 100,
        worldSpanZM: 100,
        elevationMinM: 0,
        elevationMaxM: 10,
      })
    ).toMatch(/name/i);
  });

  it('classifies custom DTM terrain purely by morphology without synthetic sand leak', () => {
    expect(estimateGeologicalClass(14.5, -2.5, 26, 0.55, true)).toBe('rocky');
    expect(estimateGeologicalClass(14.5, -2.5, 3, 0.04, true)).toBe('sand');
    expect(estimateGeologicalClass(14.5, -2.5, 8, 0.14, true)).toBe('regolith');
  });

  it('scores steep loose sand with explainable hazard factors', () => {
    const assess = evaluateTerrainHazard(0, 0, 28, 0.25, 'sand', [], DEFAULT_HAZARD_THRESHOLDS);
    expect(assess.level).toBe('IMPASSABLE');
    expect(assess.score).toBeGreaterThanOrEqual(70);
    expect(assess.factors.some((f) => f.factor === 'slope')).toBe(true);
    expect(assess.factors.some((f) => f.factor === 'loose-soil')).toBe(true);
    expect(assess.factors.some((f) => f.factor === 'entrapment')).toBe(true);
  });
});
