import * as THREE from 'three';
import { mulberry32 } from './noise';

/**
 * Generates seamless tileable procedural PBR textures (albedo grain, tangent-space
 * Sobel normal maps, basalt rock pitting, crinkled Kapton foil, rover decals,
 * chevron route ribbon, and solar cells). Zero external assets required.
 */

function heightToNormalData(height: Float32Array, size: number, strength: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;

      const tl = height[ym * size + xm];
      const t = height[ym * size + x];
      const tr = height[ym * size + xp];
      const l = height[y * size + xm];
      const r = height[y * size + xp];
      const bl = height[yp * size + xm];
      const b = height[yp * size + x];
      const br = height[yp * size + xp];

      // Sobel gradient (periodic wrap for seamless tiling)
      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;

      const invLen = 1 / Math.hypot(dx, dy, dz);
      const idx = (y * size + x) * 4;
      out[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      out[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      out[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }
  return out;
}

/**
 * Tileable organic Martian regolith grain + sinuous aeolian ripple heightfield.
 * Returns BOTH neutral albedo multiplier map and true tangent-space normal map.
 */
export function createMarsPBRTextures(): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 512;
  const height = new Float32Array(size * size);
  const rng = mulberry32(90210);
  const tau = Math.PI * 2;

  // Periodic multi-frequency sand ripples + warped dunes + mineral grain
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;

      // Smooth organic domain warp so ripples snake naturally rather than forming straight stripes
      const warp =
        Math.sin(tau * (u * 2 + v * 1) + 0.4) * 0.11 +
        Math.cos(tau * (u * 1 - v * 2) + 1.7) * 0.08 +
        Math.sin(tau * (u * 3 - v * 3) + 2.5) * 0.035;

      // Asymmetric wind-carved sand ripples (diagonal periodic wave)
      const phaseA = tau * (u * 5 + v * 3 + warp);
      const rippleA = Math.pow(0.5 + 0.5 * Math.sin(phaseA), 1.35) * 0.44;

      const phaseB = tau * (u * 9 + v * 6 - warp * 0.8 + 0.3);
      const rippleB = (0.5 + 0.5 * Math.sin(phaseB)) * 0.18;

      // Broad regolith patch undulations
      const broad =
        Math.sin(tau * (u * 2 - v * 2) + 0.9) * 0.12 +
        Math.cos(tau * (u * 3 + v * 1) + 2.1) * 0.09;

      // High-frequency crisp grit
      const grit = (rng() - 0.5) * 0.18;

      height[y * size + x] = 0.5 + rippleA + rippleB + broad + grit - 0.3;
    }
  }

  // Stamp scattered tileable small pebbles directly into heightfield
  for (let i = 0; i < 650; i++) {
    const cx = Math.floor(rng() * size);
    const cy = Math.floor(rng() * size);
    const rad = 1.2 + Math.pow(rng(), 2.2) * 4.2;
    const amp = 0.22 + rng() * 0.32;
    const ir = Math.ceil(rad);
    for (let dy = -ir; dy <= ir; dy++) {
      for (let dx = -ir; dx <= ir; dx++) {
        const d = Math.hypot(dx, dy) / rad;
        if (d <= 1) {
          const px = (cx + dx + size) % size;
          const py = (cy + dy + size) % size;
          const bump = Math.sqrt(1 - d * d) * amp;
          height[py * size + px] = Math.min(1.35, height[py * size + px] + bump);
        }
      }
    }
  }

  // Neutral albedo variation canvas (preserves vivid terrain vertex colors!)
  const mapCanvas = document.createElement('canvas');
  mapCanvas.width = size;
  mapCanvas.height = size;
  const mCtx = mapCanvas.getContext('2d')!;
  const mImg = mCtx.createImageData(size, size);

  // Roughness variation canvas (fine dust matte 0.97, pebbles slightly smoother 0.80)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);

  for (let i = 0; i < size * size; i++) {
    const h = height[i];
    // Crest dust brighter, troughs slightly deeper terracotta shade
    const tone = Math.max(176, Math.min(255, Math.round(212 + (h - 0.5) * 68)));
    const p = i * 4;
    mImg.data[p] = tone;
    mImg.data[p + 1] = Math.max(162, tone - 6);
    mImg.data[p + 2] = Math.max(152, tone - 14);
    mImg.data[p + 3] = 255;

    const rVal = Math.max(198, Math.min(250, Math.round(240 - Math.max(0, h - 0.55) * 72)));
    rImg.data[p] = rVal;
    rImg.data[p + 1] = rVal;
    rImg.data[p + 2] = rVal;
    rImg.data[p + 3] = 255;
  }
  mCtx.putImageData(mImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  // Tangent-space Sobel normal map
  const normCanvas = document.createElement('canvas');
  normCanvas.width = size;
  normCanvas.height = size;
  const nCtx = normCanvas.getContext('2d')!;
  const normData = heightToNormalData(height, size, 2.8);
  nCtx.putImageData(new ImageData(new Uint8ClampedArray(normData), size, size), 0, 0);

  const setup = (canvas: HTMLCanvasElement, isColor: boolean) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(20, 20);
    tex.anisotropy = 4;
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };

  return {
    map: setup(mapCanvas, true),
    normalMap: setup(normCanvas, false),
    roughnessMap: setup(roughCanvas, false),
  };
}

/**
 * Vesicular Martian basalt PBR textures (dust-filled fractures + pitted rock grain).
 */
export function createRockPBRTextures(): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
} {
  const size = 256;
  const height = new Float32Array(size * size);
  const rng = mulberry32(77331);
  const tau = Math.PI * 2;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Layered volcanic stratification + angular mineral noise
      const strata = Math.sin(tau * (v * 6 + Math.sin(tau * u * 2) * 0.08)) * 0.14;
      const mid =
        Math.sin(tau * (u * 5 - v * 4) + 1.1) * 0.12 +
        Math.cos(tau * (u * 8 + v * 7) + 0.5) * 0.08;
      const grit = (rng() - 0.5) * 0.24;
      height[y * size + x] = 0.55 + strata + mid + grit;
    }
  }

  // Carve vesicular basalt air-pocket pits
  for (let i = 0; i < 420; i++) {
    const cx = Math.floor(rng() * size);
    const cy = Math.floor(rng() * size);
    const rad = 1 + rng() * 3.5;
    const depth = 0.18 + rng() * 0.28;
    const ir = Math.ceil(rad);
    for (let dy = -ir; dy <= ir; dy++) {
      for (let dx = -ir; dx <= ir; dx++) {
        const d = Math.hypot(dx, dy) / rad;
        if (d < 1) {
          const px = (cx + dx + size) % size;
          const py = (cy + dy + size) % size;
          height[py * size + px] -= (1 - d * d) * depth;
        }
      }
    }
  }

  const mapCanvas = document.createElement('canvas');
  mapCanvas.width = size;
  mapCanvas.height = size;
  const mCtx = mapCanvas.getContext('2d')!;
  const mImg = mCtx.createImageData(size, size);

  for (let i = 0; i < size * size; i++) {
    const h = height[i];
    // Darker basalt ridges, slightly dusty ochre-tinted pits
    const p = i * 4;
    if (h < 0.42) {
      // Settled Martian dust inside vesicles/crevices
      mImg.data[p] = 218;
      mImg.data[p + 1] = 166;
      mImg.data[p + 2] = 132;
    } else {
      const v = Math.max(125, Math.min(242, Math.round(168 + (h - 0.45) * 140)));
      mImg.data[p] = v;
      mImg.data[p + 1] = Math.round(v * 0.92);
      mImg.data[p + 2] = Math.round(v * 0.87);
    }
    mImg.data[p + 3] = 255;
  }
  mCtx.putImageData(mImg, 0, 0);

  const normCanvas = document.createElement('canvas');
  normCanvas.width = size;
  normCanvas.height = size;
  const nCtx = normCanvas.getContext('2d')!;
  const normData = heightToNormalData(height, size, 3.2);
  nCtx.putImageData(new ImageData(new Uint8ClampedArray(normData), size, size), 0, 0);

  const map = new THREE.CanvasTexture(mapCanvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const normalMap = new THREE.CanvasTexture(normCanvas);
  normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.anisotropy = 4;

  return { map, normalMap };
}

/**
 * Crinkled gold Kapton MLI thermal foil normal map for rover electronics bay.
 */
export function createKaptonNormalTexture(): THREE.CanvasTexture {
  const size = 256;
  const height = new Float32Array(size * size);
  const rng = mulberry32(4455);

  // Faceted crinkle centers (mini Voronoi-like ridges)
  const pts = Array.from({ length: 42 }, () => ({ x: rng() * size, y: rng() * size }));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let d1 = 9999;
      let d2 = 9999;
      for (let i = 0; i < pts.length; i++) {
        let dx = Math.abs(x - pts[i].x);
        let dy = Math.abs(y - pts[i].y);
        if (dx > size / 2) dx = size - dx;
        if (dy > size / 2) dy = size - dy;
        const d = Math.hypot(dx, dy);
        if (d < d1) {
          d2 = d1;
          d1 = d;
        } else if (d < d2) {
          d2 = d;
        }
      }
      // Sharp foil creases along Voronoi edges
      height[y * size + x] = Math.min(1, (d2 - d1) / 24);
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const norm = heightToNormalData(height, size, 3.6);
  ctx.putImageData(new ImageData(new Uint8ClampedArray(norm), size, size), 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * Crisp aerospace identification decal (`ATLAS-01`) painted on rover flanks.
 */
export function createRoverDecalTexture(): THREE.CanvasTexture {
  const width = 512;
  const height = 128;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#e5e5e8';
  ctx.fillRect(0, 0, width, height);

  // Subtle weathered lower Mars dust gradient across chassis edge
  const dust = ctx.createLinearGradient(0, 0, 0, height);
  dust.addColorStop(0, 'rgba(180, 92, 52, 0.0)');
  dust.addColorStop(0.75, 'rgba(160, 78, 44, 0.08)');
  dust.addColorStop(1, 'rgba(146, 68, 36, 0.24)');
  ctx.fillStyle = dust;
  ctx.fillRect(0, 0, width, height);

  // Crisp aerospace orange accent bar
  ctx.fillStyle = '#ea580c';
  ctx.fillRect(16, 18, width - 32, 10);

  // Technical panel seam lines & rivet ticks
  ctx.strokeStyle = 'rgba(30, 32, 38, 0.26)';
  ctx.lineWidth = 2;
  ctx.strokeRect(12, 12, width - 24, height - 24);
  ctx.beginPath();
  ctx.moveTo(160, 12);
  ctx.lineTo(160, height - 12);
  ctx.moveTo(352, 12);
  ctx.lineTo(352, height - 12);
  ctx.stroke();

  // Mission badge & ID typography
  ctx.fillStyle = '#18181b';
  ctx.font = 'bold 42px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ATLAS-01', 256, 74);

  ctx.font = 'bold 16px monospace';
  ctx.fillStyle = '#52525b';
  ctx.fillText('JPL-SIM', 86, 68);
  ctx.fillText('JEZERO', 432, 68);
  ctx.font = '12px monospace';
  ctx.fillStyle = '#ea580c';
  ctx.fillText('AUTONAV LAB', 86, 90);
  ctx.fillText('SOL 0148', 432, 90);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Soft radial ground contact shadow beneath the rover chassis & wheels.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 18, size / 2, size / 2, size / 2 - 4);
  grad.addColorStop(0, 'rgba(18, 8, 5, 0.56)');
  grad.addColorStop(0.55, 'rgba(24, 10, 6, 0.28)');
  grad.addColorStop(1, 'rgba(24, 10, 6, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

/**
 * Authentic Perseverance zig-zag / chevron grouser tire tread imprint texture
 * with slightly raised sunlit side berms for displaced loose Martian sand.
 */
export function createChevronTrackTexture(): THREE.CanvasTexture {
  const width = 128;
  const height = 128;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, width, height);

  // Displaced side berm highlights flanking the wheel rut
  const leftBerm = ctx.createLinearGradient(0, 0, 22, 0);
  leftBerm.addColorStop(0, 'rgba(218, 134, 82, 0.0)');
  leftBerm.addColorStop(0.5, 'rgba(218, 134, 82, 0.28)');
  leftBerm.addColorStop(1, 'rgba(72, 28, 14, 0.4)');
  ctx.fillStyle = leftBerm;
  ctx.fillRect(0, 0, 22, height);

  const rightBerm = ctx.createLinearGradient(width - 22, 0, width, 0);
  rightBerm.addColorStop(0, 'rgba(72, 28, 14, 0.4)');
  rightBerm.addColorStop(0.5, 'rgba(218, 134, 82, 0.28)');
  rightBerm.addColorStop(1, 'rgba(218, 134, 82, 0.0)');
  ctx.fillStyle = rightBerm;
  ctx.fillRect(width - 22, 0, 22, height);

  // Subtle compressed tread floor
  ctx.fillStyle = 'rgba(66, 26, 14, 0.26)';
  ctx.fillRect(18, 0, width - 36, height);

  // Crisp alternating chevron grouser bar imprints (like NASA Mars 2020 wheel cleats)
  ctx.strokeStyle = 'rgba(38, 14, 8, 0.72)';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    const y = i * 32 + 16;
    ctx.beginPath();
    ctx.moveTo(22, y - 7);
    ctx.lineTo(width / 2, y + 6);
    ctx.lineTo(width - 22, y - 7);
    ctx.stroke();

    // Subtle sunlit ridge trailing each pressed cleat
    ctx.strokeStyle = 'rgba(214, 126, 76, 0.28)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(24, y - 12);
    ctx.lineTo(width / 2, y + 1);
    ctx.lineTo(width - 24, y - 12);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(38, 14, 8, 0.72)';
    ctx.lineWidth = 7;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * High-contrast cyan directional chevron ribbon texture for A* ground route projection.
 */
export function createRouteChevronTexture(): THREE.CanvasTexture {
  const width = 256;
  const height = 128;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, width, height);

  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0.0, 'rgba(34, 211, 238, 0.0)');
  grad.addColorStop(0.14, 'rgba(34, 211, 238, 0.45)');
  grad.addColorStop(0.5, 'rgba(103, 232, 249, 0.16)');
  grad.addColorStop(0.86, 'rgba(34, 211, 238, 0.45)');
  grad.addColorStop(1.0, 'rgba(34, 211, 238, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = 'rgba(165, 243, 252, 0.85)';
  ctx.fillRect(0, 14, width, 4);
  ctx.fillRect(0, height - 18, width, 4);

  ctx.strokeStyle = '#67e8f9';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = '#22d3ee';
  ctx.shadowBlur = 12;

  for (let c = 0; c < 2; c++) {
    const cx = c * 128 + 64;
    ctx.beginPath();
    ctx.moveTo(cx - 28, 28);
    ctx.lineTo(cx + 22, height / 2);
    ctx.lineTo(cx - 28, height - 28);
    ctx.stroke();
  }

  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(236, 254, 255, 0.92)';
  ctx.lineWidth = 3.5;
  for (let c = 0; c < 2; c++) {
    const cx = c * 128 + 64;
    ctx.beginPath();
    ctx.moveTo(cx - 28, 28);
    ctx.lineTo(cx + 22, height / 2);
    ctx.lineTo(cx - 28, height - 28);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Detailed spacecraft photovoltaic solar array texture.
 */
export function createSolarPanelTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0c162b';
  ctx.fillRect(0, 0, size, size);

  const cols = 4;
  const rows = 8;
  const cw = size / cols;
  const rh = size / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const grad = ctx.createLinearGradient(c * cw, r * rh, (c + 1) * cw, (r + 1) * rh);
      grad.addColorStop(0, '#102145');
      grad.addColorStop(0.5, '#19356a');
      grad.addColorStop(1, '#0b1936');
      ctx.fillStyle = grad;
      ctx.fillRect(c * cw + 2, r * rh + 2, cw - 4, rh - 4);

      ctx.strokeStyle = 'rgba(180, 210, 255, 0.24)';
      ctx.lineWidth = 1;
      for (let f = 1; f < 4; f++) {
        ctx.beginPath();
        ctx.moveTo(c * cw + 2, r * rh + (rh / 4) * f);
        ctx.lineTo((c + 1) * cw - 2, r * rh + (rh / 4) * f);
        ctx.stroke();
      }
    }
  }

  ctx.strokeStyle = '#d4a149';
  ctx.lineWidth = 2;
  for (let c = 0; c <= cols; c++) {
    ctx.beginPath();
    ctx.moveTo(c * cw, 0);
    ctx.lineTo(c * cw, size);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
