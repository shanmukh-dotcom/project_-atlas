import {
  BUILTIN_MODEL_INFO,
  ML_TERRAIN_CLASSES,
  type MlExecutionProvider,
  type MlInferenceResult,
  type MlModelInfo,
  type MlModelStatus,
  type MlTerrainClass,
} from './mlTypes';

type OrtModule = typeof import('onnxruntime-web');
type OrtSession = import('onnxruntime-web').InferenceSession;

/**
 * Lazy-loaded ONNX Runtime Web adapter.
 * Zero initial bundle impact: dynamically imports `onnxruntime-web` ONLY when
 * the user opens AI Lab and activates real ML inference.
 */
class OnnxRuntimeAdapter {
  private ort: OrtModule | null = null;
  private session: OrtSession | null = null;
  private provider: MlExecutionProvider = 'unavailable';
  private status: MlModelStatus = 'unloaded';
  private activeModel: MlModelInfo = BUILTIN_MODEL_INFO;
  private lastError: string | null = null;

  getState() {
    return {
      status: this.status,
      provider: this.provider,
      model: this.activeModel,
      error: this.lastError,
      webGpuSupported: typeof navigator !== 'undefined' && 'gpu' in navigator,
    };
  }

  private async ensureOrt(): Promise<OrtModule> {
    if (this.ort) return this.ort;
    // Resolve both WASM binary and Emscripten MJS loader via Vite asset URLs so
    // dev server and hashed production builds work 100% offline with zero CDN dependency.
    const [mod, wasmMod, mjsMod] = await Promise.all([
      import('onnxruntime-web'),
      import('onnxruntime-web/ort-wasm-simd-threaded.jsep.wasm?url'),
      import('onnxruntime-web/ort-wasm-simd-threaded.jsep.mjs?url'),
    ]);
    mod.env.wasm.numThreads = 1;
    mod.env.wasm.wasmPaths = {
      wasm: wasmMod.default,
      mjs: mjsMod.default,
    };
    this.ort = mod;
    return mod;
  }

  async loadModel(source: string | ArrayBuffer, info: MlModelInfo = BUILTIN_MODEL_INFO): Promise<MlExecutionProvider> {
    await this.dispose();
    this.status = 'loading';
    this.lastError = null;
    this.activeModel = info;

    try {
      const ort = await this.ensureOrt();
      const tryProviders: MlExecutionProvider[] =
        typeof navigator !== 'undefined' && 'gpu' in navigator
          ? ['webgpu', 'wasm']
          : ['wasm'];

      let lastErr: unknown = null;
      for (const ep of tryProviders) {
        try {
          const opts = { executionProviders: [ep] as ('webgpu' | 'wasm')[] };
          this.session =
            typeof source === 'string'
              ? await ort.InferenceSession.create(source, opts)
              : await ort.InferenceSession.create(new Uint8Array(source), opts);
          this.provider = ep;
          this.status = 'ready';
          return ep;
        } catch (err) {
          lastErr = err;
        }
      }
      throw lastErr ?? new Error('No compatible ONNX execution provider (WebGPU/WASM) available.');
    } catch (err) {
      this.status = 'error';
      this.provider = 'unavailable';
      this.lastError = err instanceof Error ? err.message : 'Failed to initialize ONNX model.';
      throw err;
    }
  }

  /**
   * Executes real ONNX Runtime Web forward inference on a downsampled RGBA frame
   * (e.g., 48 x 27 = 1,296 feature vectors extracted from the live Navcam canvas).
   */
  async runSegmentation(
    rgba: Uint8ClampedArray,
    width: number,
    height: number
  ): Promise<MlInferenceResult> {
    if (!this.session || !this.ort || this.status !== 'ready') {
      throw new Error('ONNX model session is not loaded.');
    }

    const n = width * height;
    const features = new Float32Array(n * 5);

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const p = i * 4;
        const r = rgba[p] / 255;
        const g = rgba[p + 1] / 255;
        const b = rgba[p + 2] / 255;
        // Local horizontal luminance contrast
        const px = Math.min(width - 1, x + 1);
        const rp = (y * width + px) * 4;
        const lumA = 0.299 * r + 0.587 * g + 0.114 * b;
        const lumB = (0.299 * rgba[rp] + 0.587 * rgba[rp + 1] + 0.114 * rgba[rp + 2]) / 255;
        const contrast = Math.min(1, Math.abs(lumA - lumB) * 4.5);
        const vNorm = y / Math.max(1, height - 1);

        features[i * 5] = r;
        features[i * 5 + 1] = g;
        features[i * 5 + 2] = b;
        features[i * 5 + 3] = contrast;
        features[i * 5 + 4] = vNorm;
      }
    }

    const inputName = this.session.inputNames[0];
    const outputName = this.session.outputNames[0];
    const tensor = new this.ort.Tensor('float32', features, [n, 5]);

    const t0 = performance.now();
    const outMap = await this.session.run({ [inputName]: tensor });
    const latencyMs = performance.now() - t0;

    const probs = outMap[outputName].data as Float32Array;
    const numClasses = ML_TERRAIN_CLASSES.length;

    const classMask = new Uint8Array(n);
    const confidenceMap = new Float32Array(n);
    const histogram: Record<MlTerrainClass, number> = {
      bedrock: 0,
      regolith: 0,
      sand: 0,
      rock: 0,
      unknown: 0,
    };
    let confSum = 0;

    for (let i = 0; i < n; i++) {
      let bestC = 0;
      let bestP = -1;
      for (let c = 0; c < numClasses; c++) {
        const val = probs[i * numClasses + c] ?? 0;
        if (val > bestP) {
          bestP = val;
          bestC = c;
        }
      }
      classMask[i] = bestC;
      confidenceMap[i] = bestP;
      confSum += bestP;
      histogram[ML_TERRAIN_CLASSES[bestC]]++;
    }

    return {
      backend: 'ml-onnx',
      provider: this.provider,
      modelId: this.activeModel.id,
      latencyMs,
      throughputSamplesPerSec: latencyMs > 0 ? (n / latencyMs) * 1000 : 0,
      width,
      height,
      classMask,
      confidenceMap,
      meanConfidence: n > 0 ? confSum / n : 0,
      classHistogram: histogram,
    };
  }

  async dispose(): Promise<void> {
    if (this.session) {
      try {
        await this.session.release();
      } catch {
        // Ignore release errors during unmount
      }
      this.session = null;
    }
    this.status = 'unloaded';
    this.provider = 'unavailable';
  }
}

export const onnxRuntimeAdapter = new OnnxRuntimeAdapter();
