import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { scanLidar } from '../../engines/sensors/lidarSim';
import { sensorManager } from '../../engines/sensors/sensorManager';
import { roverRuntime } from '../../sim/roverRuntime';
import { useSimStore } from '../../store/useSimStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';

/**
 * Optional throttled (2 Hz) 3D LiDAR point-cloud overlay.
 * Disabled by default so zero runtime overhead or visual change occurs on load.
 */
export function LidarPointCloudOverlay() {
  const enabled = useWorkspaceStore((s) => s.showLidarCloud);
  const accumRef = useRef(0.6);
  const seedRef = useRef(100);
  const maxPts = 420;

  const { geometry, posArr, colArr } = useMemo(() => {
    const p = new Float32Array(maxPts * 3);
    const c = new Float32Array(maxPts * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    g.setDrawRange(0, 0);
    return { geometry: g, posArr: p, colArr: c };
  }, []);

  const dotTexture = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 32;
    const ctx = c.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(16, 16, 1, 16, 16, 15);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(0.55, 'rgba(255,255,255,0.85)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 32, 32);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }, []);

  useEffect(() => {
    return () => {
      geometry.dispose();
      dotTexture.dispose();
    };
  }, [geometry, dotTexture]);

  useFrame((_, delta) => {
    if (!enabled) return;
    accumRef.current += Math.min(delta, 0.05);
    if (accumRef.current < 0.5) return;
    accumRef.current = 0;

    const sim = useSimStore.getState();
    seedRef.current++;
    const scan = scanLidar(
      roverRuntime.navcamPos,
      roverRuntime.heading,
      sim.rocks,
      sim.dustTau,
      undefined,
      seedRef.current
    );
    sensorManager.setEnabled('lidar', true);

    const n = Math.min(maxPts, scan.points.length);
    for (let i = 0; i < n; i++) {
      const pt = scan.points[i];
      posArr[i * 3] = pt.x;
      posArr[i * 3 + 1] = pt.y + 0.08;
      posArr[i * 3 + 2] = pt.z;
      if (pt.isObstacle) {
        // High-contrast Mars orange for rock obstacle returns
        colArr[i * 3] = 0.98;
        colArr[i * 3 + 1] = 0.45;
        colArr[i * 3 + 2] = 0.09;
      } else {
        // Crisp cyan for ground returns
        colArr[i * 3] = 0.13;
        colArr[i * 3 + 1] = 0.83;
        colArr[i * 3 + 2] = 0.93;
      }
    }

    geometry.setDrawRange(0, n);
    (geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    useWorkspaceStore.getState().setLidarScan(scan.points, scan.clusters.length, scan.dropoutPct);
  });

  if (!enabled) return null;

  return (
    <points name="lidar-point-cloud" geometry={geometry} frustumCulled={false}>
      <pointsMaterial
        map={dotTexture}
        alphaTest={0.08}
        vertexColors
        size={0.34}
        transparent
        opacity={0.92}
        depthWrite={false}
        sizeAttenuation
      />
    </points>
  );
}
