import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { sampleHeight } from '../../sim/terrain';
import { createRouteChevronTexture } from '../../sim/textures';
import type { Vec3 } from '../../sim/types';
import { useSimStore } from '../../store/useSimStore';

/**
 * Builds a ground-conforming ribbon mesh along an array of terrain-lifted points.
 * Uses arc-length U coordinates so cyan directional chevrons scroll evenly.
 */
function buildGroundRibbonGeometry(
  points: Vec3[],
  halfWidth: number,
  yOffset: number
): { geometry: THREE.BufferGeometry; totalLength: number } {
  if (points.length < 2) {
    return { geometry: new THREE.BufferGeometry(), totalLength: 0 };
  }

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  let arc = 0;

  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];

    if (i > 0) {
      arc += Math.hypot(p.x - prev.x, p.z - prev.z);
    }

    let tx = next.x - prev.x;
    let tz = next.z - prev.z;
    const tlen = Math.hypot(tx, tz) || 1;
    tx /= tlen;
    tz /= tlen;

    // Perpendicular lateral vector on XZ plane
    const lx = -tz;
    const lz = tx;

    const leftX = p.x + lx * halfWidth;
    const leftZ = p.z + lz * halfWidth;
    const rightX = p.x - lx * halfWidth;
    const rightZ = p.z - lz * halfWidth;

    const leftY = sampleHeight(leftX, leftZ) + yOffset;
    const rightY = sampleHeight(rightX, rightZ) + yOffset;

    positions.push(leftX, leftY, leftZ);
    positions.push(rightX, rightY, rightZ);

    const u = arc * 0.28; // chevron density
    uvs.push(u, 0);
    uvs.push(u, 1);

    if (i < points.length - 1) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2);
      indices.push(base + 1, base + 3, base + 2);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  return { geometry, totalLength: arc };
}

export function RouteOverlay() {
  const route = useSimStore((s) => s.route);
  const compareRoute = useSimStore((s) => s.compareRoute);
  const showCompareRoute = useSimStore((s) => s.showCompareRoute);
  const waypoint = useSimStore((s) => s.waypoint);
  const navStatus = useSimStore((s) => s.navStatus);
  const replanFlashTick = useSimStore((s) => s.replanFlashTick);

  const chevronTex = useMemo(() => createRouteChevronTexture(), []);
  const coreMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const glowMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const beaconRef = useRef<THREE.Group>(null);
  const flashRef = useRef(0);

  useEffect(() => {
    flashRef.current = 1.0;
  }, [replanFlashTick]);

  const primaryRibbon = useMemo(() => {
    if (!route?.found || route.points.length < 2) return null;
    return buildGroundRibbonGeometry(route.points, 0.56, 0.14);
  }, [route]);

  const glowRibbon = useMemo(() => {
    if (!route?.found || route.points.length < 2) return null;
    return buildGroundRibbonGeometry(route.points, 0.95, 0.11);
  }, [route]);

  const compareLineObj = useMemo(() => {
    if (!showCompareRoute || !compareRoute?.found || compareRoute.points.length < 2) return null;
    const pts = compareRoute.points.map(
      (p) => new THREE.Vector3(p.x, sampleHeight(p.x, p.z) + 0.24, p.z)
    );
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({ color: '#fb923c', transparent: true, opacity: 0.9 });
    return new THREE.Line(geo, mat);
  }, [compareRoute, showCompareRoute]);

  useEffect(() => {
    return () => {
      primaryRibbon?.geometry.dispose();
    };
  }, [primaryRibbon]);

  useEffect(() => {
    return () => {
      glowRibbon?.geometry.dispose();
    };
  }, [glowRibbon]);

  useEffect(() => {
    return () => {
      if (compareLineObj) {
        compareLineObj.geometry.dispose();
        (compareLineObj.material as THREE.Material).dispose();
      }
    };
  }, [compareLineObj]);

  useEffect(() => {
    return () => {
      chevronTex.dispose();
    };
  }, [chevronTex]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const activeDrive = navStatus === 'NAVIGATING' || navStatus === 'REPLANNING';
    chevronTex.offset.x -= dt * (activeDrive ? 0.95 : 0.35);

    if (flashRef.current > 0) {
      flashRef.current = Math.max(0, flashRef.current - dt * 1.4);
    }

    if (coreMatRef.current) {
      coreMatRef.current.opacity = 0.85 + flashRef.current * 0.15;
    }
    if (glowMatRef.current) {
      glowMatRef.current.opacity = 0.24 + flashRef.current * 0.42;
      if (navStatus === 'REPLANNING') {
        glowMatRef.current.color.set('#67e8f9');
      } else {
        glowMatRef.current.color.set('#06b6d4');
      }
    }

    if (beaconRef.current) {
      const pulse = 1 + Math.sin(state.clock.elapsedTime * 3.6) * 0.08;
      beaconRef.current.scale.set(pulse, 1, pulse);
    }
  });

  const wpY = waypoint ? sampleHeight(waypoint.x, waypoint.z) : 0;
  const isBlocked = navStatus === 'BLOCKED';
  const beaconColor = isBlocked ? '#f97316' : '#22d3ee';

  return (
    <group name="route-overlay">
      {/* Projected glowing cyan under-strip */}
      {glowRibbon && (
        <mesh geometry={glowRibbon.geometry} renderOrder={2}>
          <meshBasicMaterial
            ref={glowMatRef}
            color="#06b6d4"
            transparent
            opacity={0.26}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}

      {/* Main animated cyan direction-chevron ribbon */}
      {primaryRibbon && (
        <mesh geometry={primaryRibbon.geometry} renderOrder={3}>
          <meshBasicMaterial
            ref={coreMatRef}
            map={chevronTex}
            color="#67e8f9"
            transparent
            opacity={0.94}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}

      {/* Optional distance-only vs slope-aware comparison route */}
      {compareLineObj && <primitive object={compareLineObj} />}

      {/* Active Waypoint Destination Beacon */}
      {waypoint && (
        <group position={[waypoint.x, wpY, waypoint.z]}>
          {/* Ground pulsing reticle rings */}
          <group ref={beaconRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.16, 0]}>
            <mesh>
              <ringGeometry args={[0.85, 1.12, 36]} />
              <meshBasicMaterial color={beaconColor} transparent opacity={0.92} depthWrite={false} />
            </mesh>
            <mesh>
              <ringGeometry args={[1.55, 1.66, 36]} />
              <meshBasicMaterial color={beaconColor} transparent opacity={0.45} depthWrite={false} />
            </mesh>
          </group>

          {/* Holographic vertical beacon pillar */}
          <mesh position={[0, 2.4, 0]}>
            <cylinderGeometry args={[0.045, 0.045, 4.8, 12]} />
            <meshBasicMaterial color={beaconColor} transparent opacity={0.78} depthWrite={false} />
          </mesh>
          <mesh position={[0, 2.0, 0]}>
            <cylinderGeometry args={[0.45, 0.78, 3.8, 24, 1, true]} />
            <meshBasicMaterial
              color={beaconColor}
              transparent
              opacity={0.14}
              depthWrite={false}
              side={THREE.DoubleSide}
              blending={THREE.AdditiveBlending}
            />
          </mesh>

          {/* Floating diamond marker cap */}
          <mesh position={[0, 5.1, 0]} rotation={[0, Math.PI / 4, 0]}>
            <octahedronGeometry args={[0.38, 0]} />
            <meshStandardMaterial
              color={beaconColor}
              emissive={beaconColor}
              emissiveIntensity={1.6}
              roughness={0.2}
              metalness={0.5}
            />
          </mesh>
        </group>
      )}
    </group>
  );
}
