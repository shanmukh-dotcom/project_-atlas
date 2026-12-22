import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { roverRuntime } from '../../sim/roverRuntime';
import { sampleHeight } from '../../sim/terrain';
import {
  createContactShadowTexture,
  createKaptonNormalTexture,
  createRoverDecalTexture,
  createSolarPanelTexture,
} from '../../sim/textures';
import { useSimStore } from '../../store/useSimStore';

const WHEEL_RADIUS = 0.34;
const WHEEL_WIDTH = 0.25;
const TRACK_HALF = 0.96; // lateral half-width to wheel centers
const WHEEL_Z_FRONT = 1.18;
const WHEEL_Z_MID = 0.04;
const WHEEL_Z_REAR = -1.16;

function MarsWheel({
  spinRef,
  steer,
  sideSign,
}: {
  spinRef: React.MutableRefObject<number>;
  steer?: 'front' | 'rear' | 'none';
  sideSign: 1 | -1;
}) {
  const wheelSpinGroup = useRef<THREE.Group>(null);
  const steerGroup = useRef<THREE.Group>(null);

  useFrame(() => {
    if (wheelSpinGroup.current) {
      wheelSpinGroup.current.rotation.x = spinRef.current;
    }
    if (steerGroup.current && steer && steer !== 'none') {
      const sign = steer === 'front' ? 1 : -0.82;
      steerGroup.current.rotation.y = roverRuntime.steerAngle * sign;
    }
  });

  const cleatAngles = useMemo(
    () => Array.from({ length: 12 }, (_, i) => (i / 12) * Math.PI * 2),
    []
  );
  const spokeAngles = useMemo(
    () => Array.from({ length: 6 }, (_, i) => (i / 6) * Math.PI * 2),
    []
  );

  return (
    <group ref={steerGroup}>
      {/* Steering yoke knuckle */}
      {steer && steer !== 'none' && (
        <mesh position={[0, 0.26, 0]} castShadow>
          <cylinderGeometry args={[0.065, 0.075, 0.28, 12]} />
          <meshStandardMaterial color="#b4b8be" metalness={0.78} roughness={0.32} />
        </mesh>
      )}
      {/* Axle hub */}
      <mesh position={[sideSign * -0.14, 0, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.065, 0.065, 0.18, 12]} />
        <meshStandardMaterial color="#40444a" metalness={0.8} roughness={0.38} />
      </mesh>

      <group ref={wheelSpinGroup}>
        {/* Main dark titanium drum tread */}
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow receiveShadow>
          <cylinderGeometry args={[WHEEL_RADIUS, WHEEL_RADIUS, WHEEL_WIDTH, 24]} />
          <meshStandardMaterial color="#1f2226" metalness={0.72} roughness={0.48} />
        </mesh>

        {/* Machined edge rims */}
        <mesh position={[sideSign * 0.12, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <torusGeometry args={[WHEEL_RADIUS - 0.015, 0.02, 8, 24]} />
          <meshStandardMaterial color="#737982" metalness={0.85} roughness={0.3} />
        </mesh>
        <mesh position={[sideSign * -0.12, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <torusGeometry args={[WHEEL_RADIUS - 0.015, 0.02, 8, 24]} />
          <meshStandardMaterial color="#737982" metalness={0.85} roughness={0.3} />
        </mesh>

        {/* Outer traction cleats / grousers */}
        {cleatAngles.map((a, idx) => (
          <mesh
            key={idx}
            position={[0, Math.cos(a) * WHEEL_RADIUS, Math.sin(a) * WHEEL_RADIUS]}
            rotation={[a, 0, 0]}
            castShadow
          >
            <boxGeometry args={[WHEEL_WIDTH + 0.018, 0.022, 0.036]} />
            <meshStandardMaterial color="#383c42" metalness={0.78} roughness={0.4} />
          </mesh>
        ))}

        {/* Curved titanium spokes */}
        {spokeAngles.map((a, idx) => (
          <mesh
            key={idx}
            position={[sideSign * 0.04, Math.cos(a) * 0.17, Math.sin(a) * 0.17]}
            rotation={[a, 0, 0]}
          >
            <boxGeometry args={[0.03, 0.24, 0.025]} />
            <meshStandardMaterial color="#8f959e" metalness={0.85} roughness={0.3} />
          </mesh>
        ))}

        {/* Planetary drive hub cap with subtle Mars-orange ring */}
        <mesh position={[sideSign * 0.11, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.095, 0.11, 0.06, 16]} />
          <meshStandardMaterial color="#2f333a" metalness={0.7} roughness={0.35} />
        </mesh>
        <mesh position={[sideSign * 0.145, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.055, 0.055, 0.02, 16]} />
          <meshStandardMaterial color="#ea580c" metalness={0.35} roughness={0.45} />
        </mesh>
      </group>
    </group>
  );
}

export function RoverModel() {
  const rootRef = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const leftRockerRef = useRef<THREE.Group>(null);
  const rightRockerRef = useRef<THREE.Group>(null);
  const mastHeadRef = useRef<THREE.Group>(null);
  const dishRef = useRef<THREE.Group>(null);
  const wheelSpinRef = useRef(0);
  const navStatus = useSimStore((s) => s.navStatus);
  const cameraMode = useSimStore((s) => s.cameraMode);

  const solarTex = useMemo(() => createSolarPanelTexture(), []);
  const kaptonNormal = useMemo(() => createKaptonNormalTexture(), []);
  const decalTex = useMemo(() => createRoverDecalTexture(), []);
  const contactShadowTex = useMemo(() => createContactShadowTexture(), []);
  useEffect(() => {
    return () => {
      solarTex.dispose();
      kaptonNormal.dispose();
      decalTex.dispose();
      contactShadowTex.dispose();
    };
  }, [solarTex, kaptonNormal, decalTex, contactShadowTex]);

  // Smooth visual suspension angles
  const smoothPitch = useRef(0);
  const smoothRoll = useRef(0);
  const smoothLeftRock = useRef(0);
  const smoothRightRock = useRef(0);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const root = rootRef.current;
    if (!root) return;

    const h = roverRuntime.heading;
    const fx = Math.sin(h);
    const fz = Math.cos(h);
    const lx = Math.cos(h);
    const lz = -Math.sin(h);

    // Sample all 6 exact wheel contact ground heights on Martian terrain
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

    const avgY = (hFL + hFR + hML + hMR + hRL + hRR) / 6;
    roverRuntime.y = avgY;

    // Ground plane pitch (positive = nose up) & roll (positive = left side up)
    const frontY = (hFL + hFR) * 0.5;
    const rearY = (hRL + hRR) * 0.5;
    const leftY = (hFL + hML + hRL) / 3;
    const rightY = (hFR + hMR + hRR) / 3;

    const targetPitch = Math.atan2(frontY - rearY, WHEEL_Z_FRONT - WHEEL_Z_REAR);
    const targetRoll = Math.atan2(leftY - rightY, TRACK_HALF * 2);

    const lerpRate = Math.min(1, dt * 10);
    smoothPitch.current += (targetPitch - smoothPitch.current) * lerpRate;
    smoothRoll.current += (targetRoll - smoothRoll.current) * lerpRate;

    roverRuntime.pitch = smoothPitch.current;
    roverRuntime.roll = smoothRoll.current;

    root.position.set(roverRuntime.x, avgY, roverRuntime.z);
    root.rotation.order = 'YXZ';
    root.rotation.y = h;
    // Negative rotation.x tilts local +Z (front) UP when frontY > rearY
    root.rotation.x = -smoothPitch.current;
    root.rotation.z = smoothRoll.current;

    // Subtle chassis micro-compliance while rolling over Martian regolith
    if (bodyRef.current) {
      const bounce =
        Math.abs(roverRuntime.speed) > 0.15
          ? Math.sin(roverRuntime.wheelSpin * 2.2) * 0.012
          : 0;
      bodyRef.current.position.y = 0.72 + bounce;
    }

    // Rocker-bogie suspension differential articulation
    const leftPitch = Math.atan2(hFL - hRL, WHEEL_Z_FRONT - WHEEL_Z_REAR) - smoothPitch.current;
    const rightPitch = Math.atan2(hFR - hRR, WHEEL_Z_FRONT - WHEEL_Z_REAR) - smoothPitch.current;
    smoothLeftRock.current += (leftPitch - smoothLeftRock.current) * lerpRate;
    smoothRightRock.current += (rightPitch - smoothRightRock.current) * lerpRate;

    if (leftRockerRef.current) leftRockerRef.current.rotation.x = -smoothLeftRock.current * 0.7;
    if (rightRockerRef.current) rightRockerRef.current.rotation.x = -smoothRightRock.current * 0.7;

    // Sync wheel spin ref
    wheelSpinRef.current = roverRuntime.wheelSpin;

    // Gentle remote sensing mast scan while driving autonomously
    if (mastHeadRef.current) {
      if (cameraMode === 'navcam') {
        mastHeadRef.current.rotation.y = 0;
      } else if (navStatus === 'NAVIGATING' || navStatus === 'REPLANNING') {
        mastHeadRef.current.rotation.y = Math.sin(state.clock.elapsedTime * 0.85) * 0.24;
      } else {
        mastHeadRef.current.rotation.y *= 0.94;
      }
    }

    // Slight slow dish tracking
    if (dishRef.current) {
      dishRef.current.rotation.y = Math.sin(state.clock.elapsedTime * 0.2) * 0.16;
    }

    // Update exact world-space Navcam pose aligned with mast binocular optics
    const worldMastOffset = new THREE.Vector3(-0.36, 2.08, 0.9);
    worldMastOffset.applyEuler(root.rotation);
    roverRuntime.navcamPos.x = root.position.x + worldMastOffset.x;
    roverRuntime.navcamPos.y = root.position.y + worldMastOffset.y;
    roverRuntime.navcamPos.z = root.position.z + worldMastOffset.z;

    const lookOffset = new THREE.Vector3(-0.36, 1.15, 9.6);
    lookOffset.applyEuler(root.rotation);
    roverRuntime.navcamLook.x = root.position.x + lookOffset.x;
    roverRuntime.navcamLook.y = root.position.y + lookOffset.y;
    roverRuntime.navcamLook.z = root.position.z + lookOffset.z;
  });

  const statusLedColor =
    navStatus === 'BLOCKED'
      ? '#ef4444'
      : navStatus === 'REPLANNING'
      ? '#f97316'
      : navStatus === 'NAVIGATING' || navStatus === 'MANUAL'
      ? '#22d3ee'
      : '#a1a1aa';

  return (
    <group ref={rootRef} name="atlas-rover">
      {/* Main Warm Electronics Box (Chassis) */}
      <group ref={bodyRef} position={[0, 0.72, 0]}>
        {/* Lower structural belly pan (dark carbon/titanium) */}
        <mesh position={[0, -0.1, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.38, 0.22, 2.02]} />
          <meshStandardMaterial color="#27292e" metalness={0.7} roughness={0.42} />
        </mesh>

        {/* Main thermal-coated white/titanium fuselage */}
        <mesh position={[0, 0.16, -0.02]} castShadow receiveShadow>
          <boxGeometry args={[1.46, 0.42, 2.12]} />
          <meshStandardMaterial color="#e4e4e7" metalness={0.32} roughness={0.42} />
        </mesh>

        {/* Top deck plate */}
        <mesh position={[0, 0.39, -0.04]} castShadow receiveShadow>
          <boxGeometry args={[1.54, 0.06, 2.18]} />
          <meshStandardMaterial color="#d4d4d8" metalness={0.4} roughness={0.35} />
        </mesh>

        {/* Gold Kapton MLI thermal foil side bays with crinkled normal relief */}
        <mesh position={[0.745, 0.12, -0.05]}>
          <boxGeometry args={[0.03, 0.3, 1.32]} />
          <meshStandardMaterial
            color="#d89e2e"
            normalMap={kaptonNormal}
            normalScale={new THREE.Vector2(1.2, 1.2)}
            metalness={0.94}
            roughness={0.26}
          />
        </mesh>
        <mesh position={[-0.745, 0.12, -0.05]}>
          <boxGeometry args={[0.03, 0.3, 1.32]} />
          <meshStandardMaterial
            color="#d89e2e"
            normalMap={kaptonNormal}
            normalScale={new THREE.Vector2(1.2, 1.2)}
            metalness={0.94}
            roughness={0.26}
          />
        </mesh>

        {/* Painted ATLAS-01 identification hull decals */}
        <mesh position={[0.742, 0.18, 0.72]} rotation={[0, Math.PI / 2, 0]}>
          <planeGeometry args={[0.58, 0.16]} />
          <meshStandardMaterial map={decalTex} roughness={0.45} metalness={0.2} />
        </mesh>
        <mesh position={[-0.742, 0.18, 0.72]} rotation={[0, -Math.PI / 2, 0]}>
          <planeGeometry args={[0.58, 0.16]} />
          <meshStandardMaterial map={decalTex} roughness={0.45} metalness={0.2} />
        </mesh>
        <mesh position={[0, 0.14, -1.088]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[0.88, 0.22]} />
          <meshStandardMaterial map={decalTex} roughness={0.48} metalness={0.2} />
        </mesh>

        {/* Aerospace orange accent trim stripes & side badge plates */}
        <mesh position={[0.752, 0.31, -0.04]}>
          <boxGeometry args={[0.02, 0.05, 1.98]} />
          <meshStandardMaterial color="#ea580c" roughness={0.38} metalness={0.25} />
        </mesh>
        <mesh position={[-0.752, 0.31, -0.04]}>
          <boxGeometry args={[0.02, 0.05, 1.98]} />
          <meshStandardMaterial color="#ea580c" roughness={0.38} metalness={0.25} />
        </mesh>
        <mesh position={[0, 0.25, 1.055]}>
          <boxGeometry args={[1.18, 0.06, 0.03]} />
          <meshStandardMaterial color="#ea580c" roughness={0.38} metalness={0.25} />
        </mesh>

        {/* Front Hazcam binocular bar */}
        <group position={[0, -0.01, 1.06]}>
          <mesh castShadow>
            <boxGeometry args={[0.64, 0.14, 0.1]} />
            <meshStandardMaterial color="#1f2126" metalness={0.65} roughness={0.35} />
          </mesh>
          <mesh position={[0.18, 0, 0.055]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.042, 0.042, 0.02, 16]} />
            <meshStandardMaterial color="#0ea5e9" emissive="#22d3ee" emissiveIntensity={0.9} />
          </mesh>
          <mesh position={[-0.18, 0, 0.055]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.042, 0.042, 0.02, 16]} />
            <meshStandardMaterial color="#0ea5e9" emissive="#22d3ee" emissiveIntensity={0.9} />
          </mesh>
        </group>

        {/* Rear status lightbar */}
        <mesh position={[0, 0.25, -1.085]}>
          <boxGeometry args={[0.88, 0.05, 0.025]} />
          <meshStandardMaterial
            color={statusLedColor}
            emissive={statusLedColor}
            emissiveIntensity={1.9}
          />
        </mesh>

        {/* Radiator louvers on sides */}
        {[-0.45, -0.22, 0.01, 0.24].map((lz, i) => (
          <group key={i}>
            <mesh position={[0.75, -0.04, lz]}>
              <boxGeometry args={[0.04, 0.12, 0.12]} />
              <meshStandardMaterial color="#18181b" metalness={0.5} roughness={0.6} />
            </mesh>
            <mesh position={[-0.75, -0.04, lz]}>
              <boxGeometry args={[0.04, 0.12, 0.12]} />
              <meshStandardMaterial color="#18181b" metalness={0.5} roughness={0.6} />
            </mesh>
          </group>
        ))}

        {/* Twin deployed photovoltaic solar array wings */}
        <group position={[0.98, 0.44, -0.18]} rotation={[0, 0, -0.08]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.78, 0.03, 1.56]} />
            <meshStandardMaterial color="#2f3237" metalness={0.65} roughness={0.35} />
          </mesh>
          <mesh position={[0, 0.018, 0]} receiveShadow>
            <boxGeometry args={[0.72, 0.01, 1.48]} />
            <meshStandardMaterial map={solarTex} metalness={0.55} roughness={0.2} />
          </mesh>
        </group>
        <group position={[-0.98, 0.44, -0.18]} rotation={[0, 0, 0.08]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.78, 0.03, 1.56]} />
            <meshStandardMaterial color="#2f3237" metalness={0.65} roughness={0.35} />
          </mesh>
          <mesh position={[0, 0.018, 0]} receiveShadow>
            <boxGeometry args={[0.72, 0.01, 1.48]} />
            <meshStandardMaterial map={solarTex} metalness={0.55} roughness={0.2} />
          </mesh>
        </group>

        {/* Cross-chassis rocker differential linkage bar */}
        <mesh position={[0, 0.48, -0.04]} castShadow>
          <boxGeometry args={[1.28, 0.04, 0.09]} />
          <meshStandardMaterial color="#a1a1aa" metalness={0.8} roughness={0.3} />
        </mesh>
        <mesh position={[0, 0.45, -0.04]} castShadow>
          <cylinderGeometry args={[0.09, 0.11, 0.08, 16]} />
          <meshStandardMaterial color="#3f3f46" metalness={0.7} roughness={0.4} />
        </mesh>

        {/* Aft MMRTG radioisotope thermal generator with cooling fins */}
        <group position={[0, 0.42, -1.16]} rotation={[-0.48, 0, 0]}>
          <mesh castShadow receiveShadow>
            <cylinderGeometry args={[0.24, 0.27, 0.72, 16]} />
            <meshStandardMaterial color="#d4d4d8" metalness={0.45} roughness={0.42} />
          </mesh>
          {Array.from({ length: 8 }, (_, i) => {
            const a = (i / 8) * Math.PI * 2;
            return (
              <mesh
                key={i}
                position={[Math.cos(a) * 0.27, 0, Math.sin(a) * 0.27]}
                rotation={[0, -a, 0]}
                castShadow
              >
                <boxGeometry args={[0.14, 0.64, 0.025]} />
                <meshStandardMaterial color="#52525b" metalness={0.7} roughness={0.45} />
              </mesh>
            );
          })}
          <mesh position={[0, 0.37, 0]}>
            <cylinderGeometry args={[0.2, 0.22, 0.05, 16]} />
            <meshStandardMaterial color="#27272a" metalness={0.7} roughness={0.38} />
          </mesh>
        </group>

        {/* Remote Sensing Mast (Left-Front deck) */}
        <group position={[-0.36, 0.42, 0.72]}>
          {/* Turret base collar */}
          <mesh position={[0, 0.05, 0]} castShadow>
            <cylinderGeometry args={[0.14, 0.17, 0.1, 16]} />
            <meshStandardMaterial color="#3f3f46" metalness={0.7} roughness={0.38} />
          </mesh>
          {/* Main vertical mast column */}
          <mesh position={[0, 0.48, 0]} castShadow>
            <cylinderGeometry args={[0.058, 0.068, 0.86, 16]} />
            <meshStandardMaterial color="#e4e4e7" metalness={0.38} roughness={0.38} />
          </mesh>
          {/* Cable harness ring details */}
          {[0.24, 0.48, 0.7].map((my, i) => (
            <mesh key={i} position={[0, my, 0]}>
              <cylinderGeometry args={[0.072, 0.072, 0.03, 12]} />
              <meshStandardMaterial color="#18181b" metalness={0.6} roughness={0.5} />
            </mesh>
          ))}

          {/* Articulated Sensor Head (SuperCam + Stereo Navcam) */}
          <group ref={mastHeadRef} position={[0, 0.94, 0]}>
            <mesh castShadow>
              <boxGeometry args={[0.42, 0.24, 0.32]} />
              <meshStandardMaterial color="#f4f4f5" metalness={0.3} roughness={0.38} />
            </mesh>
            {/* Dark recessed front optic visor */}
            <mesh position={[0, 0.0, 0.158]}>
              <boxGeometry args={[0.36, 0.17, 0.03]} />
              <meshStandardMaterial color="#18181b" metalness={0.65} roughness={0.28} />
            </mesh>
            {/* Central SuperCam cyclops lens */}
            <mesh position={[0, 0.02, 0.175]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.062, 0.068, 0.05, 20]} />
              <meshStandardMaterial color="#09090b" metalness={0.9} roughness={0.1} />
            </mesh>
            <mesh position={[0, 0.02, 0.202]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.044, 0.044, 0.01, 20]} />
              <meshStandardMaterial
                color="#22d3ee"
                emissive="#22d3ee"
                emissiveIntensity={1.5}
              />
            </mesh>
            {/* Stereo Navcam binocular optics */}
            <mesh position={[-0.13, -0.02, 0.175]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.028, 0.028, 0.03, 14]} />
              <meshStandardMaterial color="#0891b2" emissive="#22d3ee" emissiveIntensity={0.6} />
            </mesh>
            <mesh position={[0.13, -0.02, 0.175]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.028, 0.028, 0.03, 14]} />
              <meshStandardMaterial color="#0891b2" emissive="#22d3ee" emissiveIntensity={0.6} />
            </mesh>
            {/* Top wind sensor & beacon */}
            <mesh position={[0.14, 0.16, -0.08]}>
              <cylinderGeometry args={[0.016, 0.016, 0.12, 8]} />
              <meshStandardMaterial color="#71717a" metalness={0.8} roughness={0.3} />
            </mesh>
            <mesh position={[0.14, 0.23, -0.08]}>
              <sphereGeometry args={[0.025, 10, 10]} />
              <meshStandardMaterial
                color={statusLedColor}
                emissive={statusLedColor}
                emissiveIntensity={2.0}
              />
            </mesh>
          </group>
        </group>

        {/* High-Gain Dish Antenna & UHF Whip (Rear deck) */}
        <group position={[0.42, 0.44, -0.58]}>
          <mesh position={[0, 0.12, 0]} castShadow>
            <cylinderGeometry args={[0.035, 0.045, 0.24, 12]} />
            <meshStandardMaterial color="#52525b" metalness={0.7} roughness={0.4} />
          </mesh>
          <group ref={dishRef} position={[0, 0.26, 0]} rotation={[0.48, 0, 0]}>
            <mesh castShadow>
              <cylinderGeometry args={[0.29, 0.07, 0.1, 24, 1, false]} />
              <meshStandardMaterial color="#f4f4f5" metalness={0.28} roughness={0.34} />
            </mesh>
            <mesh position={[0, 0.14, 0]}>
              <cylinderGeometry args={[0.01, 0.014, 0.22, 8]} />
              <meshStandardMaterial color="#3f3f46" metalness={0.8} roughness={0.3} />
            </mesh>
            <mesh position={[0, 0.24, 0]}>
              <cylinderGeometry args={[0.035, 0.028, 0.05, 12]} />
              <meshStandardMaterial color="#ea580c" roughness={0.4} metalness={0.4} />
            </mesh>
          </group>
        </group>

        {/* UHF Whip Antenna */}
        <mesh position={[-0.48, 0.72, -0.78]} castShadow>
          <cylinderGeometry args={[0.01, 0.024, 0.62, 8]} />
          <meshStandardMaterial color="#d4d4d8" metalness={0.8} roughness={0.32} />
        </mesh>

        {/* 5-DOF Robotic Coring Arm folded neatly on front chassis */}
        <group position={[0.38, 0.02, 1.06]}>
          {/* Shoulder turret */}
          <mesh castShadow>
            <cylinderGeometry args={[0.1, 0.12, 0.14, 14]} />
            <meshStandardMaterial color="#27272a" metalness={0.75} roughness={0.35} />
          </mesh>
          {/* Upper arm segment */}
          <mesh position={[-0.14, 0.06, 0.24]} rotation={[0.22, -0.45, 0]} castShadow>
            <boxGeometry args={[0.07, 0.08, 0.56]} />
            <meshStandardMaterial color="#e4e4e7" metalness={0.35} roughness={0.38} />
          </mesh>
          {/* Elbow joint */}
          <mesh position={[-0.26, 0.1, 0.48]} rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.065, 0.065, 0.12, 14]} />
            <meshStandardMaterial color="#ea580c" metalness={0.4} roughness={0.4} />
          </mesh>
          {/* Forearm segment */}
          <mesh position={[-0.46, 0.04, 0.34]} rotation={[-0.18, 0.65, 0]} castShadow>
            <boxGeometry args={[0.065, 0.07, 0.48]} />
            <meshStandardMaterial color="#d4d4d8" metalness={0.4} roughness={0.35} />
          </mesh>
          {/* Science Coring Turret Hand */}
          <mesh position={[-0.64, -0.02, 0.2]} castShadow>
            <cylinderGeometry args={[0.12, 0.1, 0.14, 12]} />
            <meshStandardMaterial color="#3f3f46" metalness={0.75} roughness={0.35} />
          </mesh>
        </group>

        {/* Subtle underside chassis shadow grounding glow / sensor beacon */}
        <pointLight
          position={[0, 0.1, 1.3]}
          color="#22d3ee"
          intensity={navStatus === 'NAVIGATING' || navStatus === 'REPLANNING' ? 1.8 : 0.6}
          distance={4.5}
        />
      </group>

      {/* Soft ground contact shadow under rover footprint */}
      <mesh position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[2.9, 3.6]} />
        <meshBasicMaterial
          map={contactShadowTex}
          transparent
          opacity={0.72}
          depthWrite={false}
        />
      </mesh>

      {/* Left Rocker-Bogie Suspension + 3 Wheels */}
      <group ref={leftRockerRef} position={[TRACK_HALF, WHEEL_RADIUS, 0]}>
        {/* Main titanium rocker strut */}
        <mesh position={[-0.08, 0.34, 0.56]} rotation={[0.56, 0, 0]} castShadow>
          <cylinderGeometry args={[0.036, 0.036, 1.36, 10]} />
          <meshStandardMaterial color="#a1a1aa" metalness={0.85} roughness={0.28} />
        </mesh>
        <mesh position={[-0.08, 0.34, -0.58]} rotation={[-0.56, 0, 0]} castShadow>
          <cylinderGeometry args={[0.036, 0.036, 1.36, 10]} />
          <meshStandardMaterial color="#a1a1aa" metalness={0.85} roughness={0.28} />
        </mesh>
        <mesh position={[-0.08, 0.18, 0.04]} castShadow>
          <cylinderGeometry args={[0.034, 0.034, 0.36, 10]} />
          <meshStandardMaterial color="#a1a1aa" metalness={0.85} roughness={0.28} />
        </mesh>
        {/* Cross strut to body pivot */}
        <mesh position={[-0.22, 0.56, -0.04]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.042, 0.042, 0.32, 10]} />
          <meshStandardMaterial color="#71717a" metalness={0.85} roughness={0.3} />
        </mesh>

        {/* Left Wheels (FL, ML, RL) */}
        <group position={[0, 0, WHEEL_Z_FRONT]}>
          <MarsWheel spinRef={wheelSpinRef} steer="front" sideSign={1} />
        </group>
        <group position={[0, 0, WHEEL_Z_MID]}>
          <MarsWheel spinRef={wheelSpinRef} steer="none" sideSign={1} />
        </group>
        <group position={[0, 0, WHEEL_Z_REAR]}>
          <MarsWheel spinRef={wheelSpinRef} steer="rear" sideSign={1} />
        </group>
      </group>

      {/* Right Rocker-Bogie Suspension + 3 Wheels */}
      <group ref={rightRockerRef} position={[-TRACK_HALF, WHEEL_RADIUS, 0]}>
        <mesh position={[0.08, 0.34, 0.56]} rotation={[0.56, 0, 0]} castShadow>
          <cylinderGeometry args={[0.036, 0.036, 1.36, 10]} />
          <meshStandardMaterial color="#a1a1aa" metalness={0.85} roughness={0.28} />
        </mesh>
        <mesh position={[0.08, 0.34, -0.58]} rotation={[-0.56, 0, 0]} castShadow>
          <cylinderGeometry args={[0.036, 0.036, 1.36, 10]} />
          <meshStandardMaterial color="#a1a1aa" metalness={0.85} roughness={0.28} />
        </mesh>
        <mesh position={[0.08, 0.18, 0.04]} castShadow>
          <cylinderGeometry args={[0.034, 0.034, 0.36, 10]} />
          <meshStandardMaterial color="#a1a1aa" metalness={0.85} roughness={0.28} />
        </mesh>
        <mesh position={[0.22, 0.56, -0.04]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.042, 0.042, 0.32, 10]} />
          <meshStandardMaterial color="#71717a" metalness={0.85} roughness={0.3} />
        </mesh>

        {/* Right Wheels (FR, MR, RR) */}
        <group position={[0, 0, WHEEL_Z_FRONT]}>
          <MarsWheel spinRef={wheelSpinRef} steer="front" sideSign={-1} />
        </group>
        <group position={[0, 0, WHEEL_Z_MID]}>
          <MarsWheel spinRef={wheelSpinRef} steer="none" sideSign={-1} />
        </group>
        <group position={[0, 0, WHEEL_Z_REAR]}>
          <MarsWheel spinRef={wheelSpinRef} steer="rear" sideSign={-1} />
        </group>
      </group>
    </group>
  );
}
