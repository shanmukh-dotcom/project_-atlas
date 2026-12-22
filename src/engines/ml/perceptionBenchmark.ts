import { ML_TERRAIN_CLASSES, type MlTerrainClass, type PerceptionBenchmarkMetrics } from './mlTypes';

/**
 * Evaluates pixel-level segmentation predictions strictly against a labeled
 * ground-truth class mask (never fakes accuracy against unlabelled heuristics).
 * Positive class for binary Precision/Recall/F1 treats `rock` (index 3) as obstacle hazard.
 */
export function evaluateSegmentationBenchmark(
  predicted: Uint8Array,
  groundTruth: Uint8Array,
  obstacleClassIdx = 3,
  datasetLabel = 'Labeled Ground-Truth Mask'
): PerceptionBenchmarkMetrics {
  const n = Math.min(predicted.length, groundTruth.length);
  if (n === 0) {
    return {
      sampleCount: 0,
      precision: 0,
      recall: 0,
      f1: 0,
      mIoU: 0,
      perClassIoU: { bedrock: 0, regolith: 0, sand: 0, rock: 0, unknown: 0 },
      falsePositives: 0,
      falseNegatives: 0,
      truePositives: 0,
      note: 'Empty mask — no samples evaluated.',
    };
  }

  const numC = ML_TERRAIN_CLASSES.length;
  const inter = new Int32Array(numC);
  const union = new Int32Array(numC);

  let tp = 0;
  let fp = 0;
  let fn = 0;

  for (let i = 0; i < n; i++) {
    const p = predicted[i];
    const g = groundTruth[i];
    if (p === g && p < numC) inter[p]++;
    if (p < numC) union[p]++;
    if (g < numC && g !== p) union[g]++;

    if (p === obstacleClassIdx && g === obstacleClassIdx) tp++;
    else if (p === obstacleClassIdx && g !== obstacleClassIdx) fp++;
    else if (p !== obstacleClassIdx && g === obstacleClassIdx) fn++;
  }

  const perClassIoU = {} as Record<MlTerrainClass, number>;
  let iouSum = 0;
  let activeClasses = 0;
  for (let c = 0; c < numC; c++) {
    const name = ML_TERRAIN_CLASSES[c];
    if (union[c] > 0) {
      const val = inter[c] / union[c];
      perClassIoU[name] = val;
      iouSum += val;
      activeClasses++;
    } else {
      perClassIoU[name] = 0;
    }
  }

  const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
  const mIoU = activeClasses > 0 ? iouSum / activeClasses : 0;

  return {
    sampleCount: n,
    precision,
    recall,
    f1,
    mIoU,
    perClassIoU,
    falsePositives: fp,
    falseNegatives: fn,
    truePositives: tp,
    note: `Evaluated against: ${datasetLabel} (${activeClasses} present classes).`,
  };
}
