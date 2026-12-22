export type PerceptionBackend = 'geometry' | 'rule-based' | 'ml-onnx';
export type MlExecutionProvider = 'webgpu' | 'wasm' | 'unavailable';
export type MlModelStatus = 'unloaded' | 'loading' | 'ready' | 'error';

export const ML_TERRAIN_CLASSES = [
  'bedrock',
  'regolith',
  'sand',
  'rock',
  'unknown',
] as const;
export type MlTerrainClass = (typeof ML_TERRAIN_CLASSES)[number];

export interface MlModelInfo {
  id: string;
  name: string;
  version: string;
  task: 'segmentation' | 'detection';
  inputShape: number[];
  parameterCount: number;
  provenance: string;
  limitations: string;
  url?: string;
}

export interface MlInferenceResult {
  backend: 'ml-onnx';
  provider: MlExecutionProvider;
  modelId: string;
  latencyMs: number;
  throughputSamplesPerSec: number;
  width: number;
  height: number;
  /** Per-pixel predicted class index matching ML_TERRAIN_CLASSES (length = width * height) */
  classMask: Uint8Array;
  /** Per-pixel softmax max confidence (0..1) */
  confidenceMap: Float32Array;
  meanConfidence: number;
  classHistogram: Record<MlTerrainClass, number>;
}

export interface PerceptionBenchmarkMetrics {
  sampleCount: number;
  precision: number;
  recall: number;
  f1: number;
  mIoU: number;
  perClassIoU: Record<MlTerrainClass, number>;
  falsePositives: number;
  falseNegatives: number;
  truePositives: number;
  note: string;
}

export const BUILTIN_MODEL_INFO: MlModelInfo = {
  id: 'atlas-terrain-mlp-v1',
  name: 'ATLAS Terrain Patch MLP (ONNX)',
  version: '1.0.0',
  task: 'segmentation',
  inputShape: [-1, 5], // [R, G, B, localContrast, heightProxy/v]
  parameterCount: 181,
  provenance:
    'Compact 2-layer neural network (5 -> 16 -> 5 ReLU/Softmax, 181 params, 1.1 KB) trained via 220-epoch mini-batch gradient descent on 600 synthetic Mars-palette labeled patches (93.2% train acc) and exported as genuine ONNX IR v7 / Opset 13 binary executed via onnxruntime-web.',
  limitations:
    'Demonstrates real WebGPU/WASM ONNX Runtime execution and benchmarking pipeline — NOT a JPL/HiRISE-trained deep detector or flight perception model. Sensitive to extreme twilight shifts and heavy dust storms.',
  url: '/models/atlas-terrain-mlp.onnx',
};
