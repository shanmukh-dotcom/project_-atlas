import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mulberry32 } from '../../sim/noise';
import { sampleHeight } from '../../sim/terrain';
import { createRockPBRTextures } from '../../sim/textures';
import type { RockObstacle } from '../../sim/types';
import { useSimStore } from '../../store/useSimStore';

/**
 * Generates an angular, stratified Martian basalt boulder mesh deterministically
 * from a rock's seed so every obstacle reads crisply in shadows and Navcam boxes.
 */
function buildBoulderGeometry(rock: RockObstacle): THREE.BufferGeometry {
  const geom = new THREE.IcosahedronGeometry(1, 2);
  const pos = geom.attributes.position;
  const rng = mulberry32(rock.seed);

  // Pick 5 geological cleavage planes for realistic fractured basalt silhouettes
  const planes = Array.from({ length: 5 }, () => {
    const theta = rng() * Math.PI * 2;
    const phi = rng() * Math.PI;
    return {
      nx: Math.sin(phi) * Math.cos(theta),
      ny: Math.cos(phi),
      nz: Math.sin(phi) * Math.sin(theta),
      bias: 0.54 + rng() * 0.24,
    };
  });

  const phaseA = rng() * 10;
  const phaseB = rng() * 10;

  for (let i = 0; i < pos.count; i++) {
    let vx = pos.getX(i);
    let vy = pos.getY(i);
    let vz = pos.getZ(i);

    const n =
      0.86 +
      Math.sin(vx * 3.1 + phaseA) * 0.09 +
      Math.cos(vz * 3.5 + phaseB) * 0.09 +
      Math.sin(vy * 4.4 + vx * 2.2) * 0.055;

    vx *= n;
    vy *= n;
    vz *= n;

    for (let p = 0; p < planes.length; p++) {
      const pl = planes[p];
      const dot = vx * pl.nx + vy * pl.ny + vz * pl.nz;
      if (dot > pl.bias) {
        const push = (dot - pl.bias) * 0.62;
        vx -= pl.nx * push;
        vy -= pl.ny * push;
        vz -= pl.nz * push;
      }
    }

    if (vy < -0.25) {
      vy = -0.25 + (vy + 0.25) * 0.35;
    }

    pos.setXYZ(
      i,
      vx * rock.radius * rock.stretchX,
      vy * rock.height,
      vz * rock.radius * rock.stretchZ
    );
  }

  geom.computeVertexNormals();
  return geom;
}

function RockMesh({
  rock,
  rockPBR,
  rebuildTick,
}: {
  rock: RockObstacle;
  rockPBR: { map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture };
  rebuildTick: number;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const ringRef = useRef<THREE.Mesh>(null);

  const groundY = useMemo(() => {
    void rebuildTick;
    return sampleHeight(rock.x, rock.z);
  }, [rock.x, rock.z, rebuildTick]);
  const geometry = useMemo(() => buildBoulderGeometry(rock), [rock]);
  const colorHex = useMemo(() => {
    if (rock.dynamic) return '#714335';
    const palette = ['#8f5038', '#9b593e', '#7c432e', '#a56244', '#6d3927'];
    return palette[rock.seed % palette.length];
  }, [rock.seed, rock.dynamic]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  useFrame((state) => {
    if (rock.dynamic && groupRef.current && rock.placedAt) {
      const age = (performance.now() - rock.placedAt) / 360;
      if (age < 1) {
        const eased = 1 - Math.pow(1 - age, 3);
        groupRef.current.position.y = groundY + rock.height * 0.26 + (1 - eased) * 5.2;
        groupRef.current.scale.setScalar(0.75 + 0.25 * eased);
      } else {
        groupRef.current.position.y = groundY + rock.height * 0.26;
        groupRef.current.scale.setScalar(1);
      }
    }

    if (rock.dynamic && ringRef.current) {
      const pulse = 0.88 + Math.sin(state.clock.elapsedTime * 4.2) * 0.12;
      ringRef.current.scale.setScalar(pulse);
    }
  });

  const apronRx = rock.radius * rock.stretchX * 1.12;
  const apronRz = rock.radius * rock.stretchZ * 1.12;

  return (
    <group>
      <group
        ref={groupRef}
        position={[rock.x, groundY + rock.height * 0.26, rock.z]}
        rotation={[0, rock.rotationY, 0]}
      >
        <mesh geometry={geometry} castShadow receiveShadow>
          <meshStandardMaterial
            color={colorHex}
            map={rockPBR.map}
            normalMap={rockPBR.normalMap}
            normalScale={new THREE.Vector2(1.15, 1.15)}
            roughness={0.91}
            metalness={0.05}
          />
        </mesh>
      </group>

      {/* Soft dust drift contact ring fading naturally into regolith */}
      {!rock.dynamic && (
        <mesh
          name="dust-apron"
          position={[rock.x, groundY + 0.04, rock.z]}
          rotation={[-Math.PI / 2, 0, rock.rotationY]}
          scale={[apronRx * 1.18, apronRz * 1.18, 1]}
          receiveShadow
        >
          <circleGeometry args={[1, 20]} />
          <meshStandardMaterial
            color="#3d190d"
            transparent
            opacity={0.3}
            roughness={1}
            depthWrite={false}
          />
        </mesh>
      )}

      {rock.dynamic && (
        <mesh
          ref={ringRef}
          position={[rock.x, groundY + 0.16, rock.z]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <ringGeometry
            args={[
              rock.radius * Math.max(rock.stretchX, rock.stretchZ) + 0.35,
              rock.radius * Math.max(rock.stretchX, rock.stretchZ) + 0.58,
              32,
            ]}
          />
          <meshBasicMaterial
            color="#f97316"
            transparent
            opacity={0.85}
            depthWrite={false}
          />
        </mesh>
      )}
    </group>
  );
}

export function RockField() {
  const rocks = useSimStore((s) => s.rocks);
  const rebuildTick = useSimStore((s) => s.terrainRebuildTick);
  const rockPBR = useMemo(() => createRockPBRTextures(), []);

  useEffect(() => {
    return () => {
      rockPBR.map.dispose();
      rockPBR.normalMap.dispose();
    };
  }, [rockPBR]);

  return (
    <group name="rock-field">
      {rocks.map((rock) => (
        <RockMesh key={rock.id} rock={rock} rockPBR={rockPBR} rebuildTick={rebuildTick} />
      ))}
    </group>
  );
}
