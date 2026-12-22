import { useEffect, useMemo, useRef } from 'react';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { roverRuntime } from '../../sim/roverRuntime';
import { sampleHeight } from '../../sim/terrain';
import { createContactShadowTexture } from '../../sim/textures';
import { useSimStore } from '../../store/useSimStore';

const PERSEVERANCE_URL = '/models/25042_Perseverance.glb';
const WHEEL_RADIUS_REAL = 0.264;
const PROCEDURAL_WHEEL_RADIUS = 0.34;
const TRACK_HALF = 1.18;
const WHEEL_Z_FRONT = 1.12;
const WHEEL_Z_MID = -0.03;
const WHEEL_Z_REAR = -1.16;

type WheelKey = 'FL' | 'FR' | 'ML' | 'MR' | 'RL' | 'RR';

interface WheelRig {
  key: WheelKey;
  steerGroup: THREE.Group;
  spinGroup: THREE.Group;
  steerRole: 'front' | 'rear' | 'none';
  baseY: number;
  localX: number;
  localZ: number;
  offsetY: number;
}

/**
 * Splits NASA Perseverance's merged `Wheels_objs` primitives into 6 independent
 * axle-centered spinning (and front/rear steering) wheel rigs.
 */
function splitPerseveranceWheels(wheelsNode: THREE.Object3D): WheelRig[] | null {
  const sourceMeshes: THREE.Mesh[] = [];
  wheelsNode.traverse((child) => {
    if (child instanceof THREE.Mesh && child.geometry) {
      sourceMeshes.push(child);
    }
  });
  if (sourceMeshes.length === 0) return null;

  const bucketKeys: WheelKey[] = ['FL', 'FR', 'ML', 'MR', 'RL', 'RR'];
  const classify = (cx: number, cz: number): WheelKey => {
    const side = cx >= 0 ? 'L' : 'R';
    if (cz > 0.55) return (`F${side}` as WheelKey);
    if (cz < -0.55) return (`R${side}` as WheelKey);
    return (`M${side}` as WheelKey);
  };

  // Track triangle arrays per (wheelKey, sourceMeshIndex)
  const buckets = new Map<
    WheelKey,
    {
      min: THREE.Vector3;
      max: THREE.Vector3;
      meshes: Map<number, { pos: number[]; norm: number[]; uv: number[] }>;
    }
  >();

  for (const k of bucketKeys) {
    buckets.set(k, {
      min: new THREE.Vector3(Infinity, Infinity, Infinity),
      max: new THREE.Vector3(-Infinity, -Infinity, -Infinity),
      meshes: new Map(),
    });
  }

  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const na = new THREE.Vector3();
  const nb = new THREE.Vector3();
  const nc = new THREE.Vector3();

  for (let mIdx = 0; mIdx < sourceMeshes.length; mIdx++) {
    const mesh = sourceMeshes[mIdx];
    const geo = mesh.geometry;
    const posAttr = geo.attributes.position as THREE.BufferAttribute | undefined;
    const normAttr = geo.attributes.normal as THREE.BufferAttribute | undefined;
    const uvAttr = geo.attributes.uv as THREE.BufferAttribute | undefined;
    if (!posAttr) continue;

    const index = geo.index;
    const triCount = index ? Math.floor(index.count / 3) : Math.floor(posAttr.count / 3);

    const pushVertex = (
      target: { pos: number[]; norm: number[]; uv: number[] },
      vIdx: number,
      p: THREE.Vector3,
      n: THREE.Vector3
    ) => {
      target.pos.push(p.x, p.y, p.z);
      target.norm.push(n.x, n.y, n.z);
      if (uvAttr) {
        target.uv.push(uvAttr.getX(vIdx), uvAttr.getY(vIdx));
      }
    };

    for (let t = 0; t < triCount; t++) {
      const i0 = index ? index.getX(t * 3) : t * 3;
      const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;

      a.fromBufferAttribute(posAttr, i0);
      b.fromBufferAttribute(posAttr, i1);
      c.fromBufferAttribute(posAttr, i2);

      const cx = (a.x + b.x + c.x) / 3;
      const cz = (a.z + b.z + c.z) / 3;
      const key = classify(cx, cz);
      const bucket = buckets.get(key)!;

      let entry = bucket.meshes.get(mIdx);
      if (!entry) {
        entry = { pos: [], norm: [], uv: [] };
        bucket.meshes.set(mIdx, entry);
      }

      if (normAttr) {
        na.fromBufferAttribute(normAttr, i0);
        nb.fromBufferAttribute(normAttr, i1);
        nc.fromBufferAttribute(normAttr, i2);
      } else {
        na.set(0, 1, 0);
        nb.set(0, 1, 0);
        nc.set(0, 1, 0);
      }

      bucket.min.min(a).min(b).min(c);
      bucket.max.max(a).max(b).max(c);

      pushVertex(entry, i0, a, na);
      pushVertex(entry, i1, b, nb);
      pushVertex(entry, i2, c, nc);
    }
  }

  // Ensure every bucket actually received geometry before hiding original
  for (const k of bucketKeys) {
    const b = buckets.get(k)!;
    if (b.meshes.size === 0 || !Number.isFinite(b.min.x)) return null;
  }

  const parent = wheelsNode.parent;
  if (!parent) return null;

  const rigs: WheelRig[] = [];
  const rigsContainer = new THREE.Group();
  rigsContainer.name = 'perseverance-wheel-rigs';
  rigsContainer.position.copy(wheelsNode.position);
  rigsContainer.rotation.copy(wheelsNode.rotation);
  rigsContainer.scale.copy(wheelsNode.scale);
  parent.add(rigsContainer);

  for (const key of bucketKeys) {
    const bucket = buckets.get(key)!;
    const center = new THREE.Vector3()
      .addVectors(bucket.min, bucket.max)
      .multiplyScalar(0.5);

    const steerGroup = new THREE.Group();
    steerGroup.name = `wheel-steer-${key}`;
    steerGroup.position.copy(center);

    const spinGroup = new THREE.Group();
    spinGroup.name = `wheel-spin-${key}`;
    steerGroup.add(spinGroup);

    for (const [mIdx, data] of bucket.meshes.entries()) {
      const geo = new THREE.BufferGeometry();
      const shiftedPos = new Float32Array(data.pos.length);
      for (let i = 0; i < data.pos.length; i += 3) {
        shiftedPos[i] = data.pos[i] - center.x;
        shiftedPos[i + 1] = data.pos[i + 1] - center.y;
        shiftedPos[i + 2] = data.pos[i + 2] - center.z;
      }
      geo.setAttribute('position', new THREE.BufferAttribute(shiftedPos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(data.norm, 3));
      if (data.uv.length > 0) {
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(data.uv, 2));
      }

      const part = new THREE.Mesh(geo, sourceMeshes[mIdx].material);
      part.castShadow = true;
      part.receiveShadow = true;
      spinGroup.add(part);
    }

    rigsContainer.add(steerGroup);
    rigs.push({
      key,
      steerGroup,
      spinGroup,
      steerRole: key.startsWith('F') ? 'front' : key.startsWith('R') ? 'rear' : 'none',
      baseY: center.y,
      localX: center.x + wheelsNode.position.x,
      localZ: center.z + wheelsNode.position.z,
      offsetY: 0,
    });
  }

  // Hide the original merged static wheel node
  wheelsNode.visible = false;
  return rigs;
}

export function PerseveranceRover() {
  const gltf = useGLTF(PERSEVERANCE_URL);
  const rootRef = useRef<THREE.Group>(null);
  const smoothPitch = useRef(0);
  const smoothRoll = useRef(0);
  const navStatus = useSimStore((s) => s.navStatus);
  const cameraMode = useSimStore((s) => s.cameraMode);

  const contactShadowTex = useMemo(() => createContactShadowTexture(), []);

  const { clonedScene, headNode, dishNode, wheelRigs } = useMemo(() => {
    const clone = gltf.scene.clone(true);

    clone.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = true;
        child.receiveShadow = true;
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const m of mats) {
          if (m instanceof THREE.MeshStandardMaterial) {
            if (m.map) m.map.anisotropy = 4;
            if (m.normalMap) m.normalMap.anisotropy = 4;
          }
        }
      }
    });

    const wheelsNode = clone.getObjectByName('Wheels_objs');
    const rigs = wheelsNode ? splitPerseveranceWheels(wheelsNode) : null;
    const head = clone.getObjectByName('head') ?? null;
    const dish = clone.getObjectByName('antenna_hg') ?? null;

    return { clonedScene: clone, headNode: head, dishNode: dish, wheelRigs: rigs };
  }, [gltf.scene]);

  useEffect(() => {
    return () => {
      contactShadowTex.dispose();
      // Dispose split wheel BufferGeometries to avoid VRAM leaks when toggling rover assets
      if (wheelRigs) {
        for (const rig of wheelRigs) {
          rig.spinGroup.traverse((child) => {
            if (child instanceof THREE.Mesh && child.geometry) {
              child.geometry.dispose();
            }
          });
        }
      }
    };
  }, [contactShadowTex, wheelRigs]);

  // Base head/dish rotations so gentle scanning pivots relative to NASA default pose
  const baseHeadY = useRef<number | null>(null);
  const baseDishY = useRef<number | null>(null);
  const wheelProbe = useRef(new THREE.Vector3());

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const root = rootRef.current;
    if (!root) return;

    const h = roverRuntime.heading;
    const fx = Math.sin(h);
    const fz = Math.cos(h);
    const lx = Math.cos(h);
    const lz = -Math.sin(h);

    const sampleWheelY = (localX: number, localZ: number) =>
      sampleHeight(
        roverRuntime.x + fx * localZ + lx * localX,
        roverRuntime.z + fz * localZ + lz * localX
      );

    const hFL = sampleWheelY(TRACK_HALF, WHEEL_Z_FRONT);
    const hFR = sampleWheelY(-TRACK_HALF, WHEEL_Z_FRONT);
    const hML = sampleWheelY(TRACK_HALF, WHEEL_Z_MID);
    const hMR = sampleWheelY(-TRACK_HALF, WHEEL_Z_MID);
    const hRL = sampleWheelY(TRACK_HALF, WHEEL_Z_REAR);
    const hRR = sampleWheelY(-TRACK_HALF, WHEEL_Z_REAR);

    // Weight chassis slightly toward the lower wheel footprint & nestle tires 3cm into loose regolith
    const sorted = [hFL, hFR, hML, hMR, hRL, hRR].sort((p, q) => p - q);
    const avgY = (hFL + hFR + hML + hMR + hRL + hRR) / 6;
    const seatedY = avgY * 0.65 + ((sorted[0] + sorted[1]) * 0.5) * 0.35 - 0.03;
    roverRuntime.y = seatedY;

    const frontY = (hFL + hFR) * 0.5;
    const rearY = (hRL + hRR) * 0.5;
    const leftY = (hFL + hML + hRL) / 3;
    const rightY = (hFR + hMR + hRR) / 3;

    const targetPitch = Math.atan2(frontY - rearY, WHEEL_Z_FRONT - WHEEL_Z_REAR);
    const targetRoll = Math.atan2(leftY - rightY, TRACK_HALF * 2);

    const lerpRate = Math.min(1, dt * 13);
    smoothPitch.current += (targetPitch - smoothPitch.current) * lerpRate;
    smoothRoll.current += (targetRoll - smoothRoll.current) * lerpRate;

    roverRuntime.pitch = smoothPitch.current;
    roverRuntime.roll = smoothRoll.current;

    root.position.set(roverRuntime.x, seatedY, roverRuntime.z);
    root.rotation.order = 'YXZ';
    root.rotation.y = h;
    root.rotation.x = -smoothPitch.current;
    root.rotation.z = smoothRoll.current;

    // Spin, Ackermann-steer, and independently ground all 6 split Perseverance wheels
    if (wheelRigs) {
      const spinAngle = roverRuntime.wheelSpin * (PROCEDURAL_WHEEL_RADIUS / WHEEL_RADIUS_REAL);
      const suspLerp = Math.min(1, dt * 16);
      for (let i = 0; i < wheelRigs.length; i++) {
        const rig = wheelRigs[i];
        rig.spinGroup.rotation.x = spinAngle;
        if (rig.steerRole === 'front') {
          rig.steerGroup.rotation.y = roverRuntime.steerAngle;
        } else if (rig.steerRole === 'rear') {
          rig.steerGroup.rotation.y = -roverRuntime.steerAngle * 0.82;
        }

        // Exact world ground-contact delta beneath this wheel's bottom
        wheelProbe.current.set(rig.localX, 0, rig.localZ).applyEuler(root.rotation).add(root.position);
        const groundAtWheel = sampleHeight(wheelProbe.current.x, wheelProbe.current.z);
        // Clamp suspension travel so wheels hug micro-dips/crests without detaching from struts
        const targetOffset = Math.max(-0.22, Math.min(0.16, groundAtWheel - wheelProbe.current.y));
        rig.offsetY += (targetOffset - rig.offsetY) * suspLerp;
        rig.steerGroup.position.y = rig.baseY + rig.offsetY;
      }
    }

    // Gentle articulated Mastcam-Z / SuperCam head scanning
    if (headNode) {
      if (baseHeadY.current === null) baseHeadY.current = headNode.rotation.y;
      if (cameraMode === 'navcam') {
        headNode.rotation.y = baseHeadY.current;
      } else if (navStatus === 'NAVIGATING' || navStatus === 'REPLANNING') {
        headNode.rotation.y = baseHeadY.current + Math.sin(state.clock.elapsedTime * 0.82) * 0.24;
      } else {
        headNode.rotation.y += (baseHeadY.current - headNode.rotation.y) * Math.min(1, dt * 3);
      }
    }

    if (dishNode) {
      if (baseDishY.current === null) baseDishY.current = dishNode.rotation.y;
      dishNode.rotation.y = baseDishY.current + Math.sin(state.clock.elapsedTime * 0.22) * 0.16;
    }

    // Align Navcam pose straight with Perseverance's real Mastcam-Z optic visor
    const worldMastOffset = new THREE.Vector3(-0.55, 2.02, 0.88);
    worldMastOffset.applyEuler(root.rotation);
    roverRuntime.navcamPos.x = root.position.x + worldMastOffset.x;
    roverRuntime.navcamPos.y = root.position.y + worldMastOffset.y;
    roverRuntime.navcamPos.z = root.position.z + worldMastOffset.z;

    const lookOffset = new THREE.Vector3(-0.55, 1.15, 9.6);
    lookOffset.applyEuler(root.rotation);
    roverRuntime.navcamLook.x = root.position.x + lookOffset.x;
    roverRuntime.navcamLook.y = root.position.y + lookOffset.y;
    roverRuntime.navcamLook.z = root.position.z + lookOffset.z;
  });

  return (
    <group ref={rootRef} name="atlas-rover">
      <primitive object={clonedScene} />

      {/* Soft contact shadow anchored beneath real Perseverance wheelbase */}
      <mesh position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[3.4, 3.85]} />
        <meshBasicMaterial
          map={contactShadowTex}
          transparent
          opacity={0.74}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}

useGLTF.preload(PERSEVERANCE_URL);
