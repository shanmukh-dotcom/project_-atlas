import { describe, expect, it } from 'vitest';
import { evaluateSegmentationBenchmark } from './perceptionBenchmark';

describe('AI & ML Research Lab Metrics', () => {
  it('computes exact IoU, mIoU, precision, recall, and F1 against labeled mask', () => {
    // Classes: 0=bedrock, 1=regolith, 2=sand, 3=rock
    const gt = new Uint8Array([0, 0, 1, 1, 3, 3, 2, 2]);
    const pred = new Uint8Array([0, 1, 1, 1, 3, 2, 2, 2]);
    const m = evaluateSegmentationBenchmark(pred, gt, 3, 'Unit test mask');
    expect(m.truePositives).toBe(1);
    expect(m.falsePositives).toBe(0);
    expect(m.falseNegatives).toBe(1);
    expect(m.precision).toBeCloseTo(1.0, 4);
    expect(m.recall).toBeCloseTo(0.5, 4);
    expect(m.f1).toBeCloseTo(2 / 3, 4);
    expect(m.perClassIoU.bedrock).toBeCloseTo(0.5, 4);
    expect(m.perClassIoU.regolith).toBeCloseTo(2 / 3, 4);
    expect(m.perClassIoU.rock).toBeCloseTo(0.5, 4);
    expect(m.perClassIoU.sand).toBeCloseTo(2 / 3, 4);
    expect(m.mIoU).toBeGreaterThan(0.5);
  });

  it('handles empty masks safely without NaN', () => {
    const m = evaluateSegmentationBenchmark(new Uint8Array(), new Uint8Array());
    expect(m.sampleCount).toBe(0);
    expect(m.mIoU).toBe(0);
    expect(Number.isFinite(m.f1)).toBe(true);
  });
});
