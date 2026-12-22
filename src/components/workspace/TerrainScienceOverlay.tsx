import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { GEOLOGY_METADATA } from '../../engines/terrain/geologyClassifier';
import { terrainDataManager } from '../../engines/terrain/terrainDataManager';
import { GEOLOGY_CODES } from '../../engines/terrain/types';
import { useSimStore } from '../../store/useSimStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';

/**
 * Optional translucent scientific overlay draped smoothly above the playable Mars basin.
 * Renders NOTHING when `terrainOverlayLayer === 'none'` (zero visual regression on load).
 */
export function TerrainScienceOverlay() {
  const layer = useWorkspaceStore((s) => s.terrainOverlayLayer);
  const datasetVersion = useWorkspaceStore((s) => s.datasetVersion);
  const rocks = useSimStore((s) => s.rocks);

  const geometry = useMemo(() => {
    if (layer === 'none') return null;
    void datasetVersion;
    const grid = terrainDataManager.getAnalysisGrid(rocks, 73);
    const { res, halfSpanM, elevations, slopesDeg, roughnessM, geology, hazardScore, minElevM, maxElevM } = grid;
    const span = halfSpanM * 2;
    const geo = new THREE.PlaneGeometry(span, span, res - 1, res - 1);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    const elevSpan = Math.max(0.01, maxElevM - minElevM);

    for (let i = 0; i < pos.count; i++) {
      pos.setY(i, elevations[i] + 0.19);
      if (layer === 'elevation') {
        const t = Math.min(1, Math.max(0, (elevations[i] - minElevM) / elevSpan));
        c.setHSL(0.62 - t * 0.56, 0.85, 0.42 + t * 0.16);
      } else if (layer === 'slope') {
        const s = slopesDeg[i];
        c.set(s >= 25 ? '#ef4444' : s >= 14 ? '#f59e0b' : '#10b981');
      } else if (layer === 'roughness') {
        const r = Math.min(1, roughnessM[i] / 0.5);
        c.setHSL(0.54 - r * 0.48, 0.9, 0.45);
      } else if (layer === 'geology') {
        const gCode = GEOLOGY_CODES[geology[i]] ?? 'unclassified';
        c.set(GEOLOGY_METADATA[gCode].colorHex);
      } else if (layer === 'traversability') {
        const hz = hazardScore[i];
        c.set(hz >= 70 ? '#ef4444' : hz >= 45 ? '#f97316' : hz >= 20 ? '#eab308' : '#22d3ee');
      } else {
        // hazard
        const t = Math.min(1, hazardScore[i] / 100);
        c.setHSL(0.32 - t * 0.32, 0.95, 0.44 + (1 - t) * 0.08);
      }

      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    return geo;
  }, [layer, datasetVersion, rocks]);

  useEffect(() => {
    return () => {
      geometry?.dispose();
    };
  }, [geometry]);

  if (!geometry || layer === 'none') return null;

  return (
    <mesh name="terrain-science-overlay" geometry={geometry} renderOrder={1}>
      <meshBasicMaterial
        vertexColors
        transparent
        opacity={0.46}
        depthWrite={false}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}
