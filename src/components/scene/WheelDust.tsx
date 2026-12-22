import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { roverRuntime } from '../../sim/roverRuntime';
import { sampleHeight } from '../../sim/terrain';
import { useSimStore } from '../../store/useSimStore';

const MAX_PARTICLES = 90;

interface DustParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  size: number;
}

/**
 * Instanced Martian dust plumes kicked up by the rover's six wheels
 * proportionally to speed and slope slip. Also renders subtle ambient wind dust motes.
 */
export function WheelDust() {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const spawnCursor = useRef(0);
  const emitAccum = useRef(0);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const particles = useRef<DustParticle[]>(
    Array.from({ length: MAX_PARTICLES }, () => ({
      x: 0,
      y: -999,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      age: 99,
      life: 1,
      size: 0.1,
    }))
  );

  // Soft radial dust puff alpha texture
  const puffTex = useMemo(() => {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0, 'rgba(222, 134, 84, 0.72)');
    grad.addColorStop(0.55, 'rgba(186, 102, 62, 0.34)');
    grad.addColorStop(1, 'rgba(140, 70, 42, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    return new THREE.CanvasTexture(canvas);
  }, []);

  useEffect(() => () => puffTex.dispose(), [puffTex]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const mesh = meshRef.current;
    if (!mesh) return;

    const absSpeed = Math.abs(roverRuntime.speed);
    const arr = particles.current;

    // Scale dust emission physically: negligible on firm bedrock at slow crawl, stronger in loose sand or slip/storms
    const dustTau = useSimStore.getState().dustTau;
    const soilFactor =
      roverRuntime.currentSoil === 'sand'
        ? 1.55
        : roverRuntime.currentSoil === 'regolith'
        ? 0.72
        : 0.14;
    if (absSpeed > 0.12) {
      emitAccum.current +=
        dt * (absSpeed * 3.8 * soilFactor + roverRuntime.wheelSlipPct * 0.14 * soilFactor) * (0.8 + dustTau * 0.45);
      const fwdX = Math.sin(roverRuntime.heading);
      const fwdZ = Math.cos(roverRuntime.heading);
      const rightX = Math.cos(roverRuntime.heading);
      const rightZ = -Math.sin(roverRuntime.heading);

      const wheelSide = useSimStore.getState().roverVariant === 'perseverance' ? 1.2 : 1.02;
      while (emitAccum.current >= 1) {
        emitAccum.current -= 1;
        const p = arr[spawnCursor.current % MAX_PARTICLES];
        spawnCursor.current++;

        const side = Math.random() > 0.5 ? wheelSide : -wheelSide;
        const rearDist = (Math.random() * 1.9 - 0.6) * (roverRuntime.speed >= 0 ? -1 : 1);
        const wx = roverRuntime.x + fwdX * rearDist + rightX * side + (Math.random() - 0.5) * 0.25;
        const wz = roverRuntime.z + fwdZ * rearDist + rightZ * side + (Math.random() - 0.5) * 0.25;
        const wy = sampleHeight(wx, wz) + 0.14;

        p.x = wx;
        p.y = wy;
        p.z = wz;
        // Slight backward fling + gentle Martian breeze (+X/+Z drift)
        p.vx = -fwdX * absSpeed * 0.12 + (Math.random() - 0.35) * (0.35 + dustTau * 0.28);
        p.vy = 0.18 + Math.random() * 0.24;
        p.vz = -fwdZ * absSpeed * 0.12 + (Math.random() - 0.35) * (0.35 + dustTau * 0.28);
        p.age = 0;
        p.life = 0.9 + Math.random() * 0.8;
        p.size = 0.18 + Math.random() * 0.22 + Math.min(absSpeed * 0.05, 0.14);
      }
    }

    const cam = state.camera;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = arr[i];
      if (p.age < p.life) {
        p.age += dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.vx *= 0.96;
        p.vz *= 0.96;
        p.vy *= 0.95;

        const progress = p.age / p.life;
        const scale = p.size * (0.7 + progress * 2.4) * Math.max(0, 1 - progress * 0.65);

        dummy.position.set(p.x, p.y, p.z);
        dummy.quaternion.copy(cam.quaternion);
        dummy.scale.set(scale, scale, 1);
      } else {
        dummy.position.set(0, -999, 0);
        dummy.scale.set(0.001, 0.001, 0.001);
      }
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }

    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, MAX_PARTICLES]} frustumCulled={false}>
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial
        map={puffTex}
        transparent
        opacity={0.32}
        depthWrite={false}
      />
    </instancedMesh>
  );
}
