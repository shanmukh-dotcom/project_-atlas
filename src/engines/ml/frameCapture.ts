/**
 * Zero-overhead one-shot WebGL frame capture bridge.
 * Avoids enabling `preserveDrawingBuffer: true` (which degrades mobile GPU frame rates)
 * while still allowing AI Lab to grab a crisp live rendered frame for ONNX inference.
 */
interface CaptureRequest {
  width: number;
  height: number;
  resolve: (data: Uint8ClampedArray) => void;
}

let pending: CaptureRequest | null = null;

export function requestLiveFrameCapture(width: number, height: number): Promise<Uint8ClampedArray> {
  return new Promise((resolve) => {
    pending = { width, height, resolve };
  });
}

export function fulfillPendingFrameCapture(sourceCanvas: HTMLCanvasElement): void {
  if (!pending) return;
  const req = pending;
  pending = null;
  const off = document.createElement('canvas');
  off.width = req.width;
  off.height = req.height;
  const ctx = off.getContext('2d');
  if (!ctx) {
    req.resolve(new Uint8ClampedArray(req.width * req.height * 4));
    return;
  }
  ctx.drawImage(sourceCanvas, 0, 0, req.width, req.height);
  req.resolve(ctx.getImageData(0, 0, req.width, req.height).data);
}
