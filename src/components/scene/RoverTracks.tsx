import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { roverRuntime } from '../../sim/roverRuntime';
import { SOIL_PROPERTIES, sampleHeight, sampleSoilType } from '../../sim/terrain';
import { createChevronTrackTexture } from '../../sim/textures';
import { useSimStore } from '../../store/useSimStore';

const MAX_TRACK_STAMPS = 240;

/**
 * Stamps authentic Perseverance zig-zag/chevron grouser tire imprints
 * with raised sunlit berms onto soft regolith and loose sand (skipped on bedrock!).
 */
export function RoverTracks() {
  const leftRef = useRef<THREE.InstancedMesh>(null);
  const rightRef = useRef<THREE.InstancedMesh>(null);
  const stampCount = useRef(0);
  const lastX = useRef(0);
  const lastZ = useRef(0);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const initialized = useRef(false);
  const chevronTex = useMemo(() => createChevronTrackTexture(), []);

  useEffect(() => () => chevronTex.dispose(), [chevronTex]);

  const resetAll = () => {
    const l = leftRef.current;
    const r = rightRef.current;
    if (!l || !r) return;
    dummy.position.set(0, -999, 0);
    dummy.scale.set(0.001, 0.001, 0.001);
    dummy.updateMatrix();
    for (let i = 0; i < MAX_TRACK_STAMPS; i++) {
      l.setMatrixAt(i, dummy.matrix);
      r.setMatrixAt(i, dummy.matrix);
    }
    l.instanceMatrix.needsUpdate = true;
    r.instanceMatrix.needsUpdate = true;
    stampCount.current = 0;
    lastX.current = roverRuntime.x;
    lastZ.current = roverRuntime.z;
  };

  useEffect(() => {
    resetAll();
    initialized.current = true;
  }, []);

  useFrame(() => {
    if (!initialized.current) return;
    // Detect mission reset (breadcrumb reset back to 1)
    if (roverRuntime.breadcrumb.length <= 1 && stampCount.current > 2) {
      resetAll();
      return;
    }

    const d = Math.hypot(roverRuntime.x - lastX.current, roverRuntime.z - lastZ.current);
    if (d < 0.56) return;

    const l = leftRef.current;
    const r = rightRef.current;
    if (!l || !r) return;

    const h = roverRuntime.heading;
    const lx = Math.cos(h);
    const lz = -Math.sin(h);
    const fx = Math.sin(h);
    const fz = Math.cos(h);

    const baseX = roverRuntime.x - fx * 0.55;
    const baseZ = roverRuntime.z - fz * 0.55;

    const idx = stampCount.current % MAX_TRACK_STAMPS;
    stampCount.current++;

    const wheelOffset = useSimStore.getState().roverVariant === 'perseverance' ? 1.18 : 0.96;
    const place = (mesh: THREE.InstancedMesh, side: number) => {
      const tx = baseX + lx * wheelOffset * side;
      const tz = baseZ + lz * wheelOffset * side;
      const soil = sampleSoilType(tx, tz);
      // Real Perseverance wheels leave zero deep imprints on hard exposed bedrock / carbonate!
      if (!SOIL_PROPERTIES[soil].tracksRetained) return;
      const ty = sampleHeight(tx, tz) + 0.04;
      dummy.position.set(tx, ty, tz);
      dummy.rotation.set(-Math.PI / 2, 0, -h);
      const scaleW = soil === 'sand' ? 0.44 : 0.36;
      dummy.scale.set(scaleW, 0.62, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
      mesh.instanceMatrix.needsUpdate = true;
    };

    place(l, 1);
    place(r, -1);

    lastX.current = roverRuntime.x;
    lastZ.current = roverRuntime.z;
  });

  return (
    <group name="rover-tracks">
      <instancedMesh ref={leftRef} args={[undefined, undefined, MAX_TRACK_STAMPS]} frustumCulled={false}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={chevronTex} transparent opacity={0.86} depthWrite={false} />
      </instancedMesh>
      <instancedMesh ref={rightRef} args={[undefined, undefined, MAX_TRACK_STAMPS]} frustumCulled={false}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={chevronTex} transparent opacity={0.86} depthWrite={false} />
      </instancedMesh>
    </group>
  );
}
