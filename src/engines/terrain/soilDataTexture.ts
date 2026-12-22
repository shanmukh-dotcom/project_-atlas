import * as THREE from 'three';
import { GEOLOGY_CODES, type TerrainAnalysisGrid } from './types';

/**
 * Generates a single-source-of-truth RGBA DataTexture encoding exact terrain analysis channels
 * across the playable basin [-halfSpanM, +halfSpanM]:
 * - R: normalized slope (0..45 deg -> 0..255)
 * - G: normalized elevation (min..max -> 0..255)
 * - B: geological class index (0..5 scaled into 0..255)
 * - A: normalized hazard score (0..100 -> 0..255)
 *
 * Ensures Navcam Segment & 3D Terrain Science overlays NEVER drift from A* or physics!
 */
export function buildSoilDataTexture(grid: TerrainAnalysisGrid): THREE.DataTexture {
  const { res, elevations, slopesDeg, geology, hazardScore, minElevM, maxElevM } = grid;
  const data = new Uint8Array(res * res * 4);
  const elevSpan = Math.max(0.01, maxElevM - minElevM);

  for (let i = 0; i < res * res; i++) {
    const p = i * 4;
    data[p] = Math.round(Math.min(1, slopesDeg[i] / 45) * 255);
    data[p + 1] = Math.round(Math.min(1, Math.max(0, (elevations[i] - minElevM) / elevSpan)) * 255);
    data[p + 2] = geology[i]; // raw class index 0..5 for crisp shader lookup
    data[p + 3] = Math.round(Math.min(1, hazardScore[i] / 100) * 255);
  }

  const tex = new THREE.DataTexture(data, res, res, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

export function getSandClassIndex(): number {
  return GEOLOGY_CODES.indexOf('sand');
}
