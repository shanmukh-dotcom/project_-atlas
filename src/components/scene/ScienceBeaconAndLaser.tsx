import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { roverRuntime } from '../../sim/roverRuntime';
import { sampleHeight } from '../../sim/terrain';
import { useSimStore } from '../../store/useSimStore';

/**
 * Displays subtle mineral science markers above the 6 named Jezero outcrops
 * and renders Perseverance's pulsing cyan SuperCam LIBS laser beam during sampling.
 */
export function ScienceBeaconAndLaser() {
  const rocks = useSimStore((s) => s.rocks);
  const samplesCollected = useSimStore((s) => s.samplesCollected);
  const laserLineRef = useRef<THREE.Mesh>(null);
  const impactRef = useRef<THREE.Mesh>(null);

  const scienceRocks = useMemo(
    () => rocks.filter((r) => Boolean(r.mineral && r.scienceName)),
    [rocks]
  );

  const tmpStart = useMemo(() => new THREE.Vector3(), []);
  const tmpEnd = useMemo(() => new THREE.Vector3(), []);
  const tmpDir = useMemo(() => new THREE.Vector3(), []);
  const tmpUp = useMemo(() => new THREE.Vector3(0, 1, 0), []);

  useFrame((state) => {
    const target = roverRuntime.laserTarget;
    const beam = laserLineRef.current;
    const spark = impactRef.current;
    const active = Boolean(target && performance.now() < target.untilMs);

    if (beam && spark) {
      beam.visible = active;
      spark.visible = active;
      if (active && target) {
        tmpStart.set(roverRuntime.navcamPos.x, roverRuntime.navcamPos.y, roverRuntime.navcamPos.z);
        tmpEnd.set(target.x, target.y, target.z);
        tmpDir.subVectors(tmpEnd, tmpStart);
        const len = Math.max(0.1, tmpDir.length());
        beam.position.copy(tmpStart).addScaledVector(tmpDir, 0.5);
        beam.scale.set(1, len, 1);
        beam.quaternion.setFromUnitVectors(tmpUp, tmpDir.normalize());

        const pulse = 0.65 + Math.abs(Math.sin(state.clock.elapsedTime * 28)) * 0.85;
        spark.position.copy(tmpEnd);
        spark.scale.setScalar(pulse * 0.24);
      }
    }
  });

  return (
    <group name="science-overlay">
      {scienceRocks.map((rock) => {
        const collected = samplesCollected.some((s) => s.rockId === rock.id);
        const ry = sampleHeight(rock.x, rock.z) + rock.height + 0.9;
        const col = collected ? '#10b981' : '#f59e0b';
        return (
          <group key={rock.id} position={[rock.x, ry, rock.z]}>
            <mesh rotation={[0, Math.PI / 4, 0]}>
              <octahedronGeometry args={[0.16, 0]} />
              <meshStandardMaterial
                color={col}
                emissive={col}
                emissiveIntensity={collected ? 0.9 : 1.5}
                roughness={0.25}
              />
            </mesh>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.35, 0]}>
              <ringGeometry args={[0.26, 0.31, 20]} />
              <meshBasicMaterial color={col} transparent opacity={0.55} side={THREE.DoubleSide} />
            </mesh>
          </group>
        );
      })}

      {/* Pulsing SuperCam LIBS cyan laser beam */}
      <mesh ref={laserLineRef} visible={false}>
        <cylinderGeometry args={[0.022, 0.022, 1, 8]} />
        <meshBasicMaterial
          color="#67e8f9"
          transparent
          opacity={0.92}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
      <mesh ref={impactRef} visible={false}>
        <sphereGeometry args={[0.5, 10, 10]} />
        <meshBasicMaterial
          color="#ecfeff"
          transparent
          opacity={0.95}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}
