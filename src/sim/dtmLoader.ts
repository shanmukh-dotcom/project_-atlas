import { setDtmHeightmap } from './terrain';
import { invalidateTerrainGrid } from './astar';

/**
 * Loads a grayscale Digital Terrain Model (DTM) image (e.g., NASA HiRISE / MRO
 * Jezero Crater elevation PNG exported to 0..255 height values) directly into
 * the simulation's single-source-of-truth heightfield.
 */
export async function loadDtmFromFile(file: File, elevationScaleM = 18): Promise<{ width: number; height: number }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode DTM image file.'));
      el.src = url;
    });

    const maxDim = 256;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const width = Math.max(32, Math.round(img.width * scale));
    const height = Math.max(32, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');
    ctx.drawImage(img, 0, 0, width, height);

    const pixels = ctx.getImageData(0, 0, width, height).data;
    const data = new Float32Array(width * height);
    for (let i = 0; i < width * height; i++) {
      // Normalized 0..1 grayscale elevation
      data[i] = pixels[i * 4] / 255;
    }

    setDtmHeightmap(data, width, height, elevationScaleM);
    invalidateTerrainGrid();
    return { width, height };
  } finally {
    URL.revokeObjectURL(url);
  }
}
