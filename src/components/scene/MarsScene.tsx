import { useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { computeMarsAtmosphere } from '../../sim/atmosphere';
import { useSimStore } from '../../store/useSimStore';
import { MarsSkyDome, MarsTerrain } from './MarsEnvironment';
import { RockField } from './RockField';
import { RouteOverlay } from './RouteOverlay';
import { RoverSwitch } from './RoverSwitch';
import { RoverTracks } from './RoverTracks';
import { WheelDust } from './WheelDust';
import { ScienceBeaconAndLaser } from './ScienceBeaconAndLaser';
import { CameraRig } from './CameraRig';
import { RoverSimulationLoop } from './RoverSimulationLoop';
import { NavcamPipRenderer } from '../perception/NavcamPipRenderer';
import { TerrainScienceOverlay } from '../workspace/TerrainScienceOverlay';
import { LidarPointCloudOverlay } from '../workspace/LidarPointCloudOverlay';
import { NavResearchOverlay } from '../workspace/NavResearchOverlay';

function AtmosphereController() {
  const { scene } = useThree();
  const dirLightRef = useRef<THREE.DirectionalLight>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight>(null);
  const fogRef = useRef<THREE.Fog>(null);
  const bgRef = useRef<THREE.Color>(null);

  useFrame(() => {
    const { solHour, dustTau } = useSimStore.getState();
    const atm = computeMarsAtmosphere(solHour, dustTau);

    if (dirLightRef.current) {
      dirLightRef.current.position.copy(atm.sunDir).multiplyScalar(110);
      dirLightRef.current.color.copy(atm.sunLightColor);
      dirLightRef.current.intensity = atm.sunIntensity;
    }
    if (hemiLightRef.current) {
      hemiLightRef.current.color.copy(atm.hemiSkyColor);
      hemiLightRef.current.groundColor.copy(atm.hemiGroundColor);
      hemiLightRef.current.intensity = atm.hemiIntensity;
    }
    if (fogRef.current) {
      fogRef.current.color.copy(atm.fogColor);
      fogRef.current.near = atm.fogNear;
      fogRef.current.far = atm.fogFar;
    }
    if (bgRef.current) {
      bgRef.current.copy(atm.fogColor);
      scene.background = bgRef.current;
    }
  });

  return (
    <>
      <color ref={bgRef} attach="background" args={['#c67a4e']} />
      <fog ref={fogRef} attach="fog" args={['#c67a4e', 48, 176]} />
      <hemisphereLight ref={hemiLightRef} args={['#f6c49a', '#632e1d', 0.88]} />
      <ambientLight intensity={0.18} color="#e7a67d" />
      <directionalLight
        ref={dirLightRef}
        position={[76, 33, 44]}
        intensity={3.1}
        color="#ffe0be"
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-radius={2.5}
        shadow-camera-near={15}
        shadow-camera-far={230}
        shadow-camera-left={-62}
        shadow-camera-right={62}
        shadow-camera-top={62}
        shadow-camera-bottom={-62}
        shadow-bias={-0.00035}
        shadow-normalBias={0.04}
      />
      <directionalLight position={[-68, 26, -48]} intensity={0.56} color="#9db4d2" />
    </>
  );
}

/**
 * Full 3D Mars surface renderer with dynamic Sol lighting, blue-halo twilight,
 * dust storm optical depth, layered canyon rim walls, NASA Perseverance GLB,
 * chevron grouser tracks, dust devils, and real-time A* routing.
 */
export function MarsScene() {
  return (
    <div className="relative w-full h-full">
      <Canvas
        shadows="percentage"
        dpr={[1, 2]}
        camera={{ fov: 46, near: 0.25, far: 420, position: [12, 7.5, 10] }}
        gl={{
          antialias: true,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.06,
        }}
      >
        <AtmosphereController />
        <MarsSkyDome />
        <MarsTerrain />
        <RoverTracks />
        <RockField />
        <ScienceBeaconAndLaser />
        <RouteOverlay />
        <TerrainScienceOverlay />
        <NavResearchOverlay />
        <LidarPointCloudOverlay />
        <RoverSwitch />
        <WheelDust />
        <CameraRig />
        <RoverSimulationLoop />
        <NavcamPipRenderer />
      </Canvas>
    </div>
  );
}
