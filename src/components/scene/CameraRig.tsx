import { useEffect, useRef } from 'react';
import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { roverRuntime } from '../../sim/roverRuntime';
import { sampleHeight } from '../../sim/terrain';
import { useSimStore } from '../../store/useSimStore';

/**
 * Manages Orbit, Chase, Cinematic, and first-person Navcam camera modes seamlessly.
 * User orbit dragging & zooming remain completely responsive in Orbit mode.
 */
export function CameraRig() {
  const { camera } = useThree();
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const cameraMode = useSimStore((s) => s.cameraMode);
  const lastOrbitReset = useRef(0);
  const desiredPos = useRef(new THREE.Vector3());
  const desiredLook = useRef(new THREE.Vector3());
  const orbitInitialized = useRef(false);

  useEffect(() => {
    if (!orbitInitialized.current) {
      const h = roverRuntime.heading;
      const startY = sampleHeight(roverRuntime.x, roverRuntime.z);
      camera.position.set(
        roverRuntime.x - Math.sin(h) * 11 + Math.cos(h) * 8,
        startY + 6.4,
        roverRuntime.z - Math.cos(h) * 11 - Math.sin(h) * 8
      );
      if (controlsRef.current) {
        controlsRef.current.target.set(roverRuntime.x, startY + 1.1, roverRuntime.z);
        controlsRef.current.update();
      }
      orbitInitialized.current = true;
    }
  }, [camera]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const controls = controlsRef.current;

    if (cameraMode === 'orbit') {
      if (roverRuntime.orbitResetTick !== lastOrbitReset.current) {
        lastOrbitReset.current = roverRuntime.orbitResetTick;
        const h = roverRuntime.heading;
        desiredPos.current.set(
          roverRuntime.x - Math.sin(h) * 11 + Math.cos(h) * 7.5,
          roverRuntime.y + 6.2,
          roverRuntime.z - Math.cos(h) * 11 - Math.sin(h) * 7.5
        );
        camera.position.copy(desiredPos.current);
        if (controls) {
          controls.target.set(roverRuntime.x, roverRuntime.y + 1.0, roverRuntime.z);
          controls.update();
        }
      }
      if (controls) {
        controls.enabled = true;
        controls.update();
      }
      return;
    }

    if (controls) {
      controls.enabled = false;
    }

    const h = roverRuntime.heading;
    const fx = Math.sin(h);
    const fz = Math.cos(h);
    const lx = Math.cos(h);
    const lz = -Math.sin(h);

    if (cameraMode === 'chase') {
      const cx = roverRuntime.x - fx * 9.2 + lx * 1.4;
      const cz = roverRuntime.z - fz * 9.2 + lz * 1.4;
      const minGround = sampleHeight(cx, cz) + 2.4;
      desiredPos.current.set(cx, Math.max(roverRuntime.y + 4.3, minGround), cz);
      desiredLook.current.set(roverRuntime.x + fx * 3.8, roverRuntime.y + 1.05, roverRuntime.z + fz * 3.8);

      const alpha = Math.min(1, dt * 4.5);
      camera.position.lerp(desiredPos.current, alpha);
      camera.lookAt(desiredLook.current);
      if (controls) controls.target.copy(desiredLook.current);
    } else if (cameraMode === 'cinematic') {
      const t = state.clock.elapsedTime * 0.22;
      const radius = 15.5 + Math.sin(t * 0.7) * 2.5;
      const cx = roverRuntime.x + Math.cos(t) * radius;
      const cz = roverRuntime.z + Math.sin(t) * radius;
      const cy = Math.max(roverRuntime.y + 5.8 + Math.sin(t * 0.5) * 1.6, sampleHeight(cx, cz) + 2.6);

      desiredPos.current.set(cx, cy, cz);
      desiredLook.current.set(roverRuntime.x + fx * 1.6, roverRuntime.y + 1.15, roverRuntime.z + fz * 1.6);

      const alpha = Math.min(1, dt * 2.8);
      camera.position.lerp(desiredPos.current, alpha);
      camera.lookAt(desiredLook.current);
      if (controls) controls.target.copy(desiredLook.current);
    } else if (cameraMode === 'navcam') {
      desiredPos.current.set(
        roverRuntime.navcamPos.x,
        roverRuntime.navcamPos.y,
        roverRuntime.navcamPos.z
      );
      desiredLook.current.set(
        roverRuntime.navcamLook.x,
        roverRuntime.navcamLook.y,
        roverRuntime.navcamLook.z
      );
      const alpha = Math.min(1, dt * 12);
      camera.position.lerp(desiredPos.current, alpha);
      camera.lookAt(desiredLook.current);
      if (controls) controls.target.copy(desiredLook.current);
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.07}
      minDistance={4.2}
      maxDistance={92}
      maxPolarAngle={Math.PI * 0.485}
      minPolarAngle={0.08}
      enablePan={true}
    />
  );
}
