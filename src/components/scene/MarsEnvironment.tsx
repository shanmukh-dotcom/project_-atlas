import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { computeMarsAtmosphere } from '../../sim/atmosphere';
import { fbm2D, mulberry32 } from '../../sim/noise';
import {
  CRATERS,
  PLAYABLE_HALF,
  sampleCanyonWallFactor,
  sampleHeight,
  sampleSoilType,
  WORLD_SIZE,
} from '../../sim/terrain';
import { createMarsPBRTextures } from '../../sim/textures';
import { useSimStore } from '../../store/useSimStore';

const TERRAIN_SEGMENTS = 216;

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uHorizonColor;
  uniform vec3 uMidColor;
  uniform vec3 uZenithColor;
  uniform vec3 uHaloColor;
  uniform float uHazeStrength;
  varying vec3 vWorldDir;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = clamp(dir.y, -0.1, 1.0);

    vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.25, max(h, 0.0)));
    col = mix(col, uZenithColor, smoothstep(0.18, 0.82, max(h, 0.0)));

    // Thin high-altitude Martian water-ice cirrus wisps
    if (dir.y > 0.05) {
      vec2 cloudUv = dir.xz / (dir.y + 0.18) * 1.45;
      float c = vnoise(cloudUv * 1.8) * 0.6 + vnoise(cloudUv * 4.2 + 3.1) * 0.4;
      float streak = smoothstep(0.58, 0.88, c) * smoothstep(0.05, 0.25, dir.y) * smoothstep(0.85, 0.35, dir.y);
      col = mix(col, uHaloColor * 0.95, streak * 0.20);
    }

    // Dusty haze band hugging the canyon rim
    float haze = exp(-abs(dir.y) * mix(8.5, 4.2, uHazeStrength));
    col = mix(col, uHorizonColor * 1.08, haze * (0.45 + uHazeStrength * 0.32));

    // Distant smaller Martian sun disc (~0.35 deg apparent) & forward Mie scattering halo (turns cool blue at sunset!)
    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
    float halo = pow(sunDot, 9.0) * 0.36 + pow(sunDot, 68.0) * 0.48;
    float disc = smoothstep(0.9990, 0.9996, sunDot);
    col += uHaloColor * halo * (1.0 - uHazeStrength * 0.45);
    col += mix(vec3(1.0, 0.96, 0.90), vec3(0.86, 0.94, 1.0), uHazeStrength * 0.3) * disc * 1.45;

    gl_FragColor = vec4(col, 1.0);
  }
`;

export function MarsSkyDome() {
  const matRef = useRef<THREE.ShaderMaterial>(null);
  const uniforms = useMemo(
    () => ({
      uSunDir: { value: new THREE.Vector3(0.75, 0.35, 0.42).normalize() },
      uHorizonColor: { value: new THREE.Color('#d68a57') },
      uMidColor: { value: new THREE.Color('#8a4a30') },
      uZenithColor: { value: new THREE.Color('#1f151a') },
      uHaloColor: { value: new THREE.Color('#ffd9b3') },
      uHazeStrength: { value: 0.15 },
    }),
    []
  );

  useFrame(() => {
    const mat = matRef.current;
    if (!mat) return;
    const { solHour, dustTau } = useSimStore.getState();
    const atm = computeMarsAtmosphere(solHour, dustTau);
    mat.uniforms.uSunDir.value.copy(atm.sunDir);
    mat.uniforms.uHorizonColor.value.copy(atm.skyHorizon);
    mat.uniforms.uMidColor.value.copy(atm.skyMid);
    mat.uniforms.uZenithColor.value.copy(atm.skyZenith);
    mat.uniforms.uHaloColor.value.copy(atm.haloColor);
    mat.uniforms.uHazeStrength.value = Math.min(1, Math.max(0, (dustTau - 0.3) / 1.9));
  });

  return (
    <mesh name="mars-sky-dome" scale={[280, 280, 280]}>
      <sphereGeometry args={[1, 48, 28]} />
      <shaderMaterial
        ref={matRef}
        side={THREE.BackSide}
        depthWrite={false}
        uniforms={uniforms}
        vertexShader={SKY_VERTEX_SHADER}
        fragmentShader={SKY_FRAGMENT_SHADER}
      />
    </mesh>
  );
}

/**
 * Two subtle drifting Martian dust devils spiraling across the distant canyon floor.
 */
function MartianDustDevils() {
  const dev1 = useRef<THREE.Group>(null);
  const dev2 = useRef<THREE.Group>(null);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const dustBoost = Math.min(1.6, 0.75 + useSimStore.getState().dustTau * 0.45);

    if (dev1.current) {
      const x = -28 + Math.sin(t * 0.055) * 16;
      const z = -34 + Math.cos(t * 0.04) * 12;
      dev1.current.position.set(x, sampleHeight(x, z), z);
      dev1.current.rotation.y = t * 1.4;
      dev1.current.scale.set(1, dustBoost, 1);
    }
    if (dev2.current) {
      const x = 36 + Math.cos(t * 0.048) * 12;
      const z = -14 + Math.sin(t * 0.062) * 18;
      dev2.current.position.set(x, sampleHeight(x, z), z);
      dev2.current.rotation.y = -t * 1.7;
      dev2.current.scale.set(0.82, dustBoost * 0.85, 0.82);
    }
  });

  const vortex = (ref: React.RefObject<THREE.Group | null>, name: string) => (
    <group ref={ref} name={name}>
      {[0, 1, 2, 3].map((i) => (
        <mesh key={i} position={[Math.sin(i * 1.7) * 0.35, 3 + i * 3.8, Math.cos(i * 1.7) * 0.35]}>
          <cylinderGeometry args={[1.1 + i * 0.65, 0.65 + i * 0.4, 4.4, 14, 1, true]} />
          <meshBasicMaterial
            color="#d98b5b"
            transparent
            opacity={0.075 - i * 0.012}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}
    </group>
  );

  return (
    <group name="dust-devils">
      {vortex(dev1, 'dust-devil-1')}
      {vortex(dev2, 'dust-devil-2')}
    </group>
  );
}

function MartianCobbleScatter({ rebuildTick }: { rebuildTick: number }) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const count = 420;

  const { geometry, matrices, colors } = useMemo(() => {
    void rebuildTick;
    const geom = new THREE.DodecahedronGeometry(0.14, 0);
    geom.scale(1.15, 0.62, 0.95);
    const rng = mulberry32(55123);

    const mats: THREE.Matrix4[] = [];
    const cols: THREE.Color[] = [];
    const palette = ['#6f3b27', '#83462d', '#5d2f1f', '#9a5a3a', '#4f281b'];
    const dummy = new THREE.Object3D();

    for (let i = 0; i < count; i++) {
      let x = 0;
      let z = 0;
      if (i < 160) {
        const c = CRATERS[i % CRATERS.length];
        const ang = rng() * Math.PI * 2;
        const rad = c.radius * (0.86 + rng() * 0.55);
        x = c.x + Math.cos(ang) * rad;
        z = c.z + Math.sin(ang) * rad;
      } else {
        x = (rng() * 2 - 1) * (PLAYABLE_HALF + 8);
        z = (rng() * 2 - 1) * (PLAYABLE_HALF + 8);
      }

      const y = sampleHeight(x, z);
      const sx = 0.55 + Math.pow(rng(), 1.6) * 2.1;
      const sy = 0.45 + rng() * 1.1;
      const sz = 0.55 + Math.pow(rng(), 1.6) * 2.0;

      dummy.position.set(x, y + 0.03 * sy, z);
      dummy.rotation.set((rng() - 0.5) * 0.5, rng() * Math.PI * 2, (rng() - 0.5) * 0.5);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      mats.push(dummy.matrix.clone());
      cols.push(new THREE.Color(palette[Math.floor(rng() * palette.length)]));
    }

    return { geometry: geom, matrices: mats, colors: cols };
  }, [rebuildTick]);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    for (let i = 0; i < count; i++) {
      mesh.setMatrixAt(i, matrices[i]);
      mesh.setColorAt(i, colors[i]);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    return () => geometry.dispose();
  }, [geometry, matrices, colors]);

  return (
    <instancedMesh
      ref={meshRef}
      name="mars-cobbles"
      args={[geometry, undefined, count]}
      castShadow
      receiveShadow
    >
      <meshStandardMaterial roughness={0.92} metalness={0.04} />
    </instancedMesh>
  );
}

function AmbientDustMotes() {
  const ptsRef = useRef<THREE.Points>(null);
  const count = 180;

  const { geometry, basePositions, speeds } = useMemo(() => {
    const rng = mulberry32(88421);
    const pos = new Float32Array(count * 3);
    const base = new Float32Array(count * 3);
    const spd = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const x = (rng() * 2 - 1) * 58;
      const z = (rng() * 2 - 1) * 58;
      const y = sampleHeight(x, z) + 0.8 + rng() * 14;
      pos[i * 3] = base[i * 3] = x;
      pos[i * 3 + 1] = base[i * 3 + 1] = y;
      pos[i * 3 + 2] = base[i * 3 + 2] = z;
      spd[i] = 0.6 + rng() * 1.4;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return { geometry: g, basePositions: base, speeds: spd };
  }, []);

  useEffect(() => () => geometry.dispose(), [geometry]);

  useFrame((state) => {
    const attr = geometry.attributes.position as THREE.BufferAttribute;
    const t = state.clock.elapsedTime;
    const storm = 0.8 + useSimStore.getState().dustTau * 1.1;
    for (let i = 0; i < count; i++) {
      const s = speeds[i];
      let x = basePositions[i * 3] + ((t * s * 1.4 * storm) % 116);
      if (x > 58) x -= 116;
      const y = basePositions[i * 3 + 1] + Math.sin(t * 0.6 + i) * 0.35;
      const z = basePositions[i * 3 + 2] + Math.cos(t * 0.35 + i * 0.7) * 0.8;
      attr.setXYZ(i, x, y, z);
    }
    attr.needsUpdate = true;
    if (ptsRef.current) ptsRef.current.visible = true;
  });

  return (
    <points ref={ptsRef} geometry={geometry} name="ambient-dust">
      <pointsMaterial
        color="#f5c69e"
        size={0.18}
        transparent
        opacity={0.38}
        depthWrite={false}
        sizeAttenuation
      />
    </points>
  );
}

function LandingOriginRings({ rebuildTick }: { rebuildTick: number }) {
  const outerObj = useMemo(() => {
    void rebuildTick;
    const pts: THREE.Vector3[] = [];
    const segs = 64;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const x = Math.cos(a) * 2.75;
      const z = Math.sin(a) * 2.75;
      pts.push(new THREE.Vector3(x, sampleHeight(x, z) + 0.14, z));
    }
    return new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.42 })
    );
  }, [rebuildTick]);

  const innerObj = useMemo(() => {
    void rebuildTick;
    const pts: THREE.Vector3[] = [];
    const segs = 64;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const x = Math.cos(a) * 3.55;
      const z = Math.sin(a) * 3.55;
      pts.push(new THREE.Vector3(x, sampleHeight(x, z) + 0.14, z));
    }
    return new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color: '#f97316', transparent: true, opacity: 0.48 })
    );
  }, [rebuildTick]);

  useEffect(() => {
    return () => {
      outerObj.geometry.dispose();
      (outerObj.material as THREE.Material).dispose();
      innerObj.geometry.dispose();
      (innerObj.material as THREE.Material).dispose();
    };
  }, [outerObj, innerObj]);

  return (
    <group name="landing-origin">
      <primitive object={outerObj} />
      <primitive object={innerObj} />
    </group>
  );
}

export function MarsTerrain() {
  const tool = useSimStore((s) => s.tool);
  const selectWaypoint = useSimStore((s) => s.selectWaypoint);
  const placeRock = useSimStore((s) => s.placeRock);
  const setHoveredWorld = useSimStore((s) => s.setHoveredWorld);
  const hoveredWorld = useSimStore((s) => s.hoveredWorld);
  const terrainRebuildTick = useSimStore((s) => s.terrainRebuildTick);

  const pointerDownPos = useRef<{ x: number; y: number } | null>(null);

  const { geometry, pbr } = useMemo(() => {
    void terrainRebuildTick;
    const geom = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, TERRAIN_SEGMENTS, TERRAIN_SEGMENTS);
    geom.rotateX(-Math.PI / 2);

    const pos = geom.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const color = new THREE.Color();

    const baseRegolith = new THREE.Color('#c06237');
    const sunlitSand = new THREE.Color('#e0a168');
    const bedrockTint = new THREE.Color('#6c4b40');
    const carbonateTint = new THREE.Color('#c9a480');
    const basaltPatch = new THREE.Color('#7a3721');
    const strataLight = new THREE.Color('#d9844e');
    const strataDark = new THREE.Color('#662517');
    const strataRed = new THREE.Color('#9f3b22');
    const craterRimColor = new THREE.Color('#e39a65');
    const craterFloorColor = new THREE.Color('#863a21');

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = sampleHeight(x, z);
      pos.setY(i, y);

      const wallFactor = sampleCanyonWallFactor(x, z);
      const soil = sampleSoilType(x, z);
      const patchNoise = fbm2D(x * 0.045, z * 0.045, 3, 2.0, 0.5, 412);
      const detailNoise = fbm2D(x * 0.14, z * 0.14, 2, 2.1, 0.5, 811);

      color.copy(baseRegolith);
      if (soil === 'sand') {
        color.lerp(sunlitSand, 0.78);
      } else if (soil === 'bedrock') {
        color.lerp(bedrockTint, 0.68);
      } else if (soil === 'carbonate') {
        color.lerp(carbonateTint, 0.62);
      } else {
        if (patchNoise > 0) {
          color.lerp(sunlitSand, patchNoise * 0.42);
        } else {
          color.lerp(basaltPatch, -patchNoise * 0.52);
        }
      }

      for (let c = 0; c < CRATERS.length; c++) {
        const cr = CRATERS[c];
        const d = Math.hypot(x - cr.x, z - cr.z) / cr.radius;
        if (d < 1.38) {
          if (d < 0.78) {
            color.lerp(craterFloorColor, (1 - d / 0.78) * 0.58);
          } else if (d < 1.18) {
            const rim = Math.exp(-Math.pow((d - 0.96) / 0.14, 2));
            color.lerp(craterRimColor, rim * 0.56);
          }
        }
      }

      if (wallFactor > 0.02) {
        const strataPhase = y * 0.52 + fbm2D(x * 0.03, z * 0.03, 2, 2, 0.5, 222) * 1.4;
        const bandA = Math.sin(strataPhase * Math.PI);
        const bandB = Math.sin(strataPhase * Math.PI * 0.42 + 1.3);
        const wallColor = strataRed.clone();
        if (bandA > 0.22) {
          wallColor.lerp(strataLight, (bandA - 0.22) * 0.88);
        } else if (bandA < -0.18) {
          wallColor.lerp(strataDark, (-bandA - 0.18) * 0.96);
        }
        if (bandB > 0.36) {
          wallColor.lerp(sunlitSand, (bandB - 0.36) * 0.58);
        }
        color.lerp(wallColor, wallFactor * 0.94);
      }

      color.offsetHSL(0, detailNoise * 0.02, detailNoise * 0.05);

      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
    }

    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geom.computeVertexNormals();

    return {
      geometry: geom,
      pbr: createMarsPBRTextures(),
    };
  }, [terrainRebuildTick]);

  useEffect(() => {
    return () => {
      geometry.dispose();
      pbr.map.dispose();
      pbr.normalMap.dispose();
      pbr.roughnessMap.dispose();
    };
  }, [geometry, pbr]);

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return;
    pointerDownPos.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerMove = (e: ThreeEvent<PointerEvent>) => {
    const pt = e.point;
    if (Math.abs(pt.x) <= PLAYABLE_HALF && Math.abs(pt.z) <= PLAYABLE_HALF) {
      setHoveredWorld({ x: pt.x, z: pt.z });
    } else {
      setHoveredWorld(null);
    }
  };

  const handlePointerUp = (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0 || !pointerDownPos.current) return;
    const dx = e.clientX - pointerDownPos.current.x;
    const dy = e.clientY - pointerDownPos.current.y;
    pointerDownPos.current = null;
    if (Math.hypot(dx, dy) > 6) return;

    const pt = e.point;
    if (Math.abs(pt.x) > PLAYABLE_HALF || Math.abs(pt.z) > PLAYABLE_HALF) return;

    e.stopPropagation();
    if (tool === 'rock') {
      placeRock(pt.x, pt.z, 1.75, true);
    } else {
      selectWaypoint(pt.x, pt.z, true);
    }
  };

  const hoverY = hoveredWorld ? sampleHeight(hoveredWorld.x, hoveredWorld.z) + 0.16 : 0;

  return (
    <group>
      <mesh
        name="mars-terrain"
        geometry={geometry}
        receiveShadow
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerOut={() => setHoveredWorld(null)}
        onPointerUp={handlePointerUp}
      >
        <meshStandardMaterial
          vertexColors
          map={pbr.map}
          normalMap={pbr.normalMap}
          normalScale={new THREE.Vector2(1.05, 1.05)}
          roughnessMap={pbr.roughnessMap}
          roughness={0.96}
          metalness={0.02}
        />
      </mesh>

      <LandingOriginRings rebuildTick={terrainRebuildTick} />
      <MartianCobbleScatter rebuildTick={terrainRebuildTick} />
      <AmbientDustMotes />
      <MartianDustDevils />

      {hoveredWorld && (
        <group position={[hoveredWorld.x, hoverY, hoveredWorld.z]} rotation={[-Math.PI / 2, 0, 0]}>
          <mesh>
            <ringGeometry args={[tool === 'rock' ? 1.55 : 0.72, tool === 'rock' ? 1.85 : 0.96, 36]} />
            <meshBasicMaterial
              color={tool === 'rock' ? '#f97316' : '#22d3ee'}
              transparent
              opacity={0.78}
              depthWrite={false}
            />
          </mesh>
          <mesh>
            <ringGeometry args={[tool === 'rock' ? 3.1 : 1.35, tool === 'rock' ? 3.22 : 1.44, 36]} />
            <meshBasicMaterial
              color={tool === 'rock' ? '#fb923c' : '#67e8f9'}
              transparent
              opacity={0.38}
              depthWrite={false}
            />
          </mesh>
        </group>
      )}

      <PlayableBoundaryOutline rebuildTick={terrainRebuildTick} />
    </group>
  );
}

function PlayableBoundaryOutline({ rebuildTick }: { rebuildTick: number }) {
  const geo = useMemo(() => {
    void rebuildTick;
    const pts: THREE.Vector3[] = [];
    const step = 3;
    const h = PLAYABLE_HALF - 0.5;
    const edges: Array<[number, number, number, number]> = [
      [-h, -h, h, -h],
      [h, -h, h, h],
      [h, h, -h, h],
      [-h, h, -h, -h],
    ];
    for (const [x0, z0, x1, z1] of edges) {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const count = Math.ceil(len / step);
      for (let i = 0; i < count; i++) {
        const t0 = i / count;
        const t1 = Math.min(1, (i + 0.55) / count);
        const ax = x0 + (x1 - x0) * t0;
        const az = z0 + (z1 - z0) * t0;
        const bx = x0 + (x1 - x0) * t1;
        const bz = z0 + (z1 - z0) * t1;
        pts.push(new THREE.Vector3(ax, sampleHeight(ax, az) + 0.22, az));
        pts.push(new THREE.Vector3(bx, sampleHeight(bx, bz) + 0.22, bz));
      }
    }
    return new THREE.BufferGeometry().setFromPoints(pts);
  }, [rebuildTick]);

  useEffect(() => () => geo.dispose(), [geo]);

  return (
    <lineSegments geometry={geo}>
      <lineBasicMaterial color="#ffffff" transparent opacity={0.14} />
    </lineSegments>
  );
}
