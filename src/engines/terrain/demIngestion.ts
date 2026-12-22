import type { DemDataset, DemMetadata } from './types';

export interface DemScaleInput {
  name: string;
  source: string;
  worldSpanXM: number;
  worldSpanZM: number;
  elevationMinM: number;
  elevationMaxM: number;
  crs?: string;
  notes?: string;
}

export const DEM_LIMITS = {
  minDim: 16,
  maxDim: 4096,
  maxPixels: 4_194_304, // 2048 x 2048 cap to keep browser memory safe
  maxSpanM: 50_000,
};

/**
 * Validates explicit elevation scale metadata.
 * Refuses to interpret raw pixels as meters without explicit elevation bounds and horizontal span.
 */
export function validateScaleMetadata(input: DemScaleInput): string | null {
  if (!input.name.trim()) return 'Dataset name is required.';
  if (!Number.isFinite(input.worldSpanXM) || input.worldSpanXM <= 0 || input.worldSpanXM > DEM_LIMITS.maxSpanM) {
    return `worldSpanXM must be between 1 and ${DEM_LIMITS.maxSpanM} meters.`;
  }
  if (!Number.isFinite(input.worldSpanZM) || input.worldSpanZM <= 0 || input.worldSpanZM > DEM_LIMITS.maxSpanM) {
    return `worldSpanZM must be between 1 and ${DEM_LIMITS.maxSpanM} meters.`;
  }
  if (!Number.isFinite(input.elevationMinM) || !Number.isFinite(input.elevationMaxM)) {
    return 'Explicit numeric elevationMinM and elevationMaxM are required.';
  }
  if (input.elevationMaxM <= input.elevationMinM) {
    return 'elevationMaxM must be strictly greater than elevationMinM.';
  }
  return null;
}

/**
 * Pure TypeScript baseline uncompressed TIFF / GeoTIFF decoder (supports 8-bit uint,
 * 16-bit uint, and 32-bit float single-band grayscale elevation rasters, little- or big-endian).
 * Extracts ModelPixelScale (tag 33550) when present. Compressed LZW/Deflate TIFFs return a clear error.
 */
export function decodeBaselineGeoTiff(
  buffer: ArrayBuffer,
  scaleOverride?: Partial<DemScaleInput>
): { width: number; height: number; elevations: Float32Array; pixelScaleX?: number; pixelScaleY?: number; minRaw: number; maxRaw: number } {
  if (buffer.byteLength < 8) {
    throw new Error('File too small to be a valid TIFF/GeoTIFF.');
  }
  const view = new DataView(buffer);
  const bom = view.getUint16(0, false);
  const littleEndian = bom === 0x4949;
  if (!littleEndian && bom !== 0x4d4d) {
    throw new Error('Unsupported TIFF byte order marker.');
  }
  const magic = view.getUint16(2, littleEndian);
  if (magic !== 42) {
    throw new Error(`Unsupported TIFF magic number (${magic}). BigTIFF is not supported.`);
  }

  const ifdOffset = view.getUint32(4, littleEndian);
  if (ifdOffset + 2 > buffer.byteLength) {
    throw new Error('Corrupt TIFF IFD offset.');
  }

  const entryCount = view.getUint16(ifdOffset, littleEndian);
  const tags = new Map<number, { type: number; count: number; valueOffset: number }>();

  for (let i = 0; i < entryCount; i++) {
    const base = ifdOffset + 2 + i * 12;
    if (base + 12 > buffer.byteLength) break;
    tags.set(view.getUint16(base, littleEndian), {
      type: view.getUint16(base + 2, littleEndian),
      count: view.getUint32(base + 4, littleEndian),
      valueOffset: base + 8,
    });
  }

  const readUint = (tagId: number): number | undefined => {
    const t = tags.get(tagId);
    if (!t) return undefined;
    if (t.type === 3) return view.getUint16(t.valueOffset, littleEndian); // SHORT
    if (t.type === 4) return view.getUint32(t.valueOffset, littleEndian); // LONG
    return view.getUint16(t.valueOffset, littleEndian);
  };

  const readUintArray = (tagId: number): number[] => {
    const t = tags.get(tagId);
    if (!t) return [];
    const bytesPer = t.type === 3 ? 2 : 4;
    const totalBytes = t.count * bytesPer;
    const start = totalBytes <= 4 ? t.valueOffset : view.getUint32(t.valueOffset, littleEndian);
    const out: number[] = [];
    for (let i = 0; i < t.count; i++) {
      const off = start + i * bytesPer;
      if (off + bytesPer > buffer.byteLength) break;
      out.push(t.type === 3 ? view.getUint16(off, littleEndian) : view.getUint32(off, littleEndian));
    }
    return out;
  };

  const width = readUint(256) ?? 0;
  const height = readUint(257) ?? 0;
  const bitsPerSample = readUint(258) ?? 8;
  const compression = readUint(259) ?? 1;
  const samplesPerPixel = readUint(277) ?? 1;
  const sampleFormat = readUint(339) ?? 1; // 1 = uint, 3 = IEEE float

  if (compression !== 1) {
    throw new Error(`Compressed GeoTIFF (compression=${compression}) is not supported by the built-in zero-dependency decoder. Export an uncompressed GeoTIFF or grayscale PNG.`);
  }
  if (width < DEM_LIMITS.minDim || height < DEM_LIMITS.minDim || width > DEM_LIMITS.maxDim || height > DEM_LIMITS.maxDim) {
    throw new Error(`Invalid GeoTIFF dimensions (${width}×${height}). Expected ${DEM_LIMITS.minDim}..${DEM_LIMITS.maxDim}.`);
  }
  if (width * height > DEM_LIMITS.maxPixels) {
    throw new Error(`GeoTIFF exceeds pixel limit (${width * height} > ${DEM_LIMITS.maxPixels}). Downsample before importing.`);
  }
  if (samplesPerPixel < 1) {
    throw new Error('GeoTIFF has invalid samplesPerPixel.');
  }

  const stripOffsets = readUintArray(273);
  const stripByteCounts = readUintArray(279);
  const rowsPerStrip = readUint(278) ?? height;
  if (stripOffsets.length === 0) {
    throw new Error('GeoTIFF missing StripOffsets (tiled TIFFs are not supported).');
  }

  // Optional GeoTIFF ModelPixelScaleTag (33550)
  let pixelScaleX: number | undefined;
  let pixelScaleY: number | undefined;
  const scaleTag = tags.get(33550);
  if (scaleTag && scaleTag.type === 12 && scaleTag.count >= 2) {
    const off = view.getUint32(scaleTag.valueOffset, littleEndian);
    if (off + 16 <= buffer.byteLength) {
      pixelScaleX = view.getFloat64(off, littleEndian);
      pixelScaleY = view.getFloat64(off + 8, littleEndian);
    }
  }

  const raw = new Float32Array(width * height);
  let minRaw = Infinity;
  let maxRaw = -Infinity;
  const bytesPerSample = bitsPerSample / 8;
  const stride = bytesPerSample * samplesPerPixel;

  for (let s = 0; s < stripOffsets.length; s++) {
    const stripOff = stripOffsets[s];
    const startRow = s * rowsPerStrip;
    const endRow = Math.min(height, startRow + rowsPerStrip);
    const maxBytes = stripByteCounts[s] ?? (endRow - startRow) * width * stride;
    let cursor = stripOff;
    for (let y = startRow; y < endRow; y++) {
      for (let x = 0; x < width; x++) {
        if (cursor + bytesPerSample > buffer.byteLength || cursor - stripOff >= maxBytes) {
          throw new Error('Truncated GeoTIFF raster strip.');
        }
        let val = 0;
        if (sampleFormat === 3 && bitsPerSample === 32) {
          val = view.getFloat32(cursor, littleEndian);
        } else if (bitsPerSample === 16) {
          val = view.getUint16(cursor, littleEndian);
        } else if (bitsPerSample === 8) {
          val = view.getUint8(cursor);
        } else {
          throw new Error(`Unsupported GeoTIFF sample layout (${bitsPerSample}-bit, format=${sampleFormat}).`);
        }
        cursor += stride;
        const idx = y * width + x;
        if (!Number.isFinite(val)) {
          val = minRaw !== Infinity ? minRaw : 0;
        }
        raw[idx] = val;
        if (val < minRaw) minRaw = val;
        if (val > maxRaw) maxRaw = val;
      }
    }
  }

  if (maxRaw <= minRaw) {
    throw new Error('GeoTIFF contains constant/empty elevation data.');
  }

  const elevations = new Float32Array(raw.length);
  const span = maxRaw - minRaw;
  for (let i = 0; i < raw.length; i++) {
    elevations[i] = (raw[i] - minRaw) / span;
  }

  void scaleOverride;
  return { width, height, elevations, pixelScaleX, pixelScaleY, minRaw, maxRaw };
}

/**
 * Ingests a browser File (PNG/WebP grayscale DEM or uncompressed GeoTIFF)
 * with full validation and explicit scale metadata.
 */
export async function ingestDemFile(file: File, scaleInput: DemScaleInput): Promise<DemDataset> {
  const metaErr = validateScaleMetadata(scaleInput);
  if (metaErr) throw new Error(metaErr);

  const lower = file.name.toLowerCase();
  const isTiff = lower.endsWith('.tif') || lower.endsWith('.tiff') || file.type === 'image/tiff';
  const isImage =
    lower.endsWith('.png') ||
    lower.endsWith('.webp') ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    file.type.startsWith('image/');

  if (!isTiff && !isImage) {
    throw new Error(`Unsupported DEM format (${file.name}). Use grayscale PNG/WebP or uncompressed GeoTIFF (.tif).`);
  }

  if (isTiff) {
    const buf = await file.arrayBuffer();
    const decoded = decodeBaselineGeoTiff(buf, scaleInput);
    const meta: DemMetadata = {
      id: `dem-tif-${Date.now()}`,
      name: scaleInput.name,
      source: scaleInput.source || file.name,
      format: 'geotiff',
      width: decoded.width,
      height: decoded.height,
      worldSpanXM: scaleInput.worldSpanXM,
      worldSpanZM: scaleInput.worldSpanZM,
      elevationMinM: scaleInput.elevationMinM,
      elevationMaxM: scaleInput.elevationMaxM,
      resolutionMPerPx: scaleInput.worldSpanXM / decoded.width,
      crs: scaleInput.crs || 'Local Mars DTM (user-specified scale)',
      notes:
        decoded.pixelScaleX !== undefined
          ? `Embedded GeoTIFF ModelPixelScaleX=${decoded.pixelScaleX.toFixed(4)}`
          : scaleInput.notes,
    };
    return { metadata: meta, elevations: decoded.elevations, createdAtMs: Date.now() };
  }

  // Standard browser image decoding (grayscale PNG / WebP / JPEG)
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode DEM image file.'));
      el.src = url;
    });

    if (img.width < DEM_LIMITS.minDim || img.height < DEM_LIMITS.minDim) {
      throw new Error(`Image too small (${img.width}×${img.height}). Minimum ${DEM_LIMITS.minDim}×${DEM_LIMITS.minDim}.`);
    }
    if (img.width > DEM_LIMITS.maxDim || img.height > DEM_LIMITS.maxDim) {
      throw new Error(`Image exceeds maximum dimensions (${DEM_LIMITS.maxDim}px).`);
    }

    const targetMax = 512;
    const scale = Math.min(1, targetMax / Math.max(img.width, img.height));
    const width = Math.max(DEM_LIMITS.minDim, Math.round(img.width * scale));
    const height = Math.max(DEM_LIMITS.minDim, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas unavailable for DEM decoding.');
    ctx.drawImage(img, 0, 0, width, height);

    const pixels = ctx.getImageData(0, 0, width, height).data;
    const elevations = new Float32Array(width * height);
    let minV = 1;
    let maxV = 0;
    for (let i = 0; i < width * height; i++) {
      // Luminance formula handles slightly tinted exports cleanly
      const lum = (0.299 * pixels[i * 4] + 0.587 * pixels[i * 4 + 1] + 0.114 * pixels[i * 4 + 2]) / 255;
      elevations[i] = lum;
      if (lum < minV) minV = lum;
      if (lum > maxV) maxV = lum;
    }

    if (maxV - minV < 0.004) {
      throw new Error('DEM image has negligible elevation variation (nearly flat or blank).');
    }

    const metadata: DemMetadata = {
      id: `dem-png-${Date.now()}`,
      name: scaleInput.name,
      source: scaleInput.source || file.name,
      format: 'png-dem',
      width,
      height,
      worldSpanXM: scaleInput.worldSpanXM,
      worldSpanZM: scaleInput.worldSpanZM,
      elevationMinM: scaleInput.elevationMinM,
      elevationMaxM: scaleInput.elevationMaxM,
      resolutionMPerPx: scaleInput.worldSpanXM / width,
      crs: scaleInput.crs || 'Local Mars DTM (explicit user scale)',
      notes: scaleInput.notes,
    };

    return { metadata, elevations, createdAtMs: Date.now() };
  } finally {
    URL.revokeObjectURL(url);
  }
}
