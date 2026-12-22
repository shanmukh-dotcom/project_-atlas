import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { buildSoilDataTexture } from '../../engines/terrain/soilDataTexture';
import { terrainDataManager } from '../../engines/terrain/terrainDataManager';
import { fulfillPendingFrameCapture } from '../../engines/ml/frameCapture';
import { computeMarsAtmosphere } from '../../sim/atmosphere';
import { roverRuntime } from '../../sim/roverRuntime';
import { useSimStore } from '../../store/useSimStore';
import {
  createDepthMaterial,
  createMonoNavcamMaterial,
  createSegmentationRockMaterial,
  createSegmentationTerrainMaterial,
} from './perceptionShaders';

/**
 * Single-context WebGL2 renderer controller that draws:
 * 1) The primary viewport (applying real geometry perception shaders when in Navcam mode)
 * 2) The live picture-in-picture Navcam corner feed via viewport/scissor when in Surface view
 */
export const NAVCAM_PIP_FOV = 52;

export function NavcamPipRenderer() {
  const { gl, scene, camera } = useThree();
  const navcam = useMemo(() => new THREE.PerspectiveCamera(NAVCAM_PIP_FOV, 16 / 9, 0.25, 160), []);

  const terrainRebuildTick = useSimStore((s) => s.terrainRebuildTick);
  const soilTex = useMemo(() => {
    void terrainRebuildTick;
    return buildSoilDataTexture(terrainDataManager.getAnalysisGrid());
  }, [terrainRebuildTick]);

  const shaders = useMemo(
    () => ({
      monoTerrain: createMonoNavcamMaterial(false),
      monoRock: createMonoNavcamMaterial(true),
      segTerrain: createSegmentationTerrainMaterial(soilTex),
      segRock: createSegmentationRockMaterial(),
      depth: createDepthMaterial(),
    }),
    [soilTex]
  );

  useEffect(() => {
    return () => {
      soilTex.dispose();
      shaders.monoTerrain.dispose();
      shaders.monoRock.dispose();
      shaders.segTerrain.dispose();
      shaders.segRock.dispose();
      shaders.depth.dispose();
    };
  }, [shaders, soilTex]);

  const savedMaterials = useRef<Array<{ mesh: THREE.Mesh; mat: THREE.Material | THREE.Material[] }>>([]);
  const sizeVec = useRef(new THREE.Vector2());

  const applyPerceptionOverride = (
    mode: 'mono' | 'detection' | 'segmentation' | 'depth',
    applyMonoOverride: boolean
  ) => {
    savedMaterials.current = [];
    const terrainObj = scene.getObjectByName('mars-terrain');
    const rockGroup = scene.getObjectByName('rock-field');
    const skyObj = scene.getObjectByName('mars-sky-dome');
    const roverObj = scene.getObjectByName('atlas-rover');
    const routeObj = scene.getObjectByName('route-overlay');
    const tracksObj = scene.getObjectByName('rover-tracks');
    const dustObj = scene.getObjectByName('ambient-dust');
    const cobblesObj = scene.getObjectByName('mars-cobbles');
    const devilsObj = scene.getObjectByName('dust-devils');
    const scienceObj = scene.getObjectByName('science-overlay');
    const sciOverlayObj = scene.getObjectByName('terrain-science-overlay');
    const lidarOverlayObj = scene.getObjectByName('lidar-point-cloud');
    const navResOverlayObj = scene.getObjectByName('nav-research-overlay');

    const prevSkyVis = skyObj ? skyObj.visible : true;
    const prevRoverVis = roverObj ? roverObj.visible : true;
    const prevRouteVis = routeObj ? routeObj.visible : true;
    const prevTracksVis = tracksObj ? tracksObj.visible : true;
    const prevDustVis = dustObj ? dustObj.visible : true;
    const prevCobblesVis = cobblesObj ? cobblesObj.visible : true;
    const prevDevilsVis = devilsObj ? devilsObj.visible : true;
    const prevScienceVis = scienceObj ? scienceObj.visible : true;
    const prevSciOverlayVis = sciOverlayObj ? sciOverlayObj.visible : true;
    const prevLidarVis = lidarOverlayObj ? lidarOverlayObj.visible : true;
    const prevNavResVis = navResOverlayObj ? navResOverlayObj.visible : true;

    const hideAuxOverlays = () => {
      if (sciOverlayObj) sciOverlayObj.visible = false;
      if (lidarOverlayObj) lidarOverlayObj.visible = false;
      if (navResOverlayObj) navResOverlayObj.visible = false;
    };

    const swap = (obj: THREE.Object3D | undefined, mat: THREE.Material) => {
      if (!obj) return;
      obj.traverse((child) => {
        if (child instanceof THREE.Mesh && !(child instanceof THREE.InstancedMesh)) {
          if (child.name === 'dust-apron') {
            savedMaterials.current.push({ mesh: child, mat: child.material });
            child.visible = false;
            return;
          }
          savedMaterials.current.push({ mesh: child, mat: child.material });
          child.material = mat;
        }
      });
    };

    if (mode === 'segmentation') {
      if (skyObj) skyObj.visible = false;
      if (routeObj) routeObj.visible = false;
      if (tracksObj) tracksObj.visible = false;
      if (dustObj) dustObj.visible = false;
      if (cobblesObj) cobblesObj.visible = false;
      if (devilsObj) devilsObj.visible = false;
      if (scienceObj) scienceObj.visible = false;
      hideAuxOverlays();
      swap(terrainObj, shaders.segTerrain);
      swap(rockGroup, shaders.segRock);
    } else if (mode === 'depth') {
      if (skyObj) skyObj.visible = false;
      if (routeObj) routeObj.visible = false;
      if (tracksObj) tracksObj.visible = false;
      if (dustObj) dustObj.visible = false;
      if (cobblesObj) cobblesObj.visible = false;
      if (devilsObj) devilsObj.visible = false;
      if (scienceObj) scienceObj.visible = false;
      hideAuxOverlays();
      swap(terrainObj, shaders.depth);
      swap(rockGroup, shaders.depth);
    } else if (applyMonoOverride) {
      // Hide warm Martian sky dome, tracks & instanced gravel so monochrome Navcam stays pure silver + cyan
      if (skyObj) skyObj.visible = false;
      if (tracksObj) tracksObj.visible = false;
      if (dustObj) dustObj.visible = false;
      if (cobblesObj) cobblesObj.visible = false;
      if (devilsObj) devilsObj.visible = false;
      if (scienceObj) scienceObj.visible = false;
      hideAuxOverlays();
      swap(terrainObj, shaders.monoTerrain);
      swap(rockGroup, shaders.monoRock);
    }

    return () => {
      for (let i = 0; i < savedMaterials.current.length; i++) {
        const entry = savedMaterials.current[i];
        entry.mesh.material = entry.mat;
        if (entry.mesh.name === 'dust-apron') entry.mesh.visible = true;
      }
      savedMaterials.current = [];
      if (skyObj) skyObj.visible = prevSkyVis;
      if (roverObj) roverObj.visible = prevRoverVis;
      if (routeObj) routeObj.visible = prevRouteVis;
      if (tracksObj) tracksObj.visible = prevTracksVis;
      if (dustObj) dustObj.visible = prevDustVis;
      if (cobblesObj) cobblesObj.visible = prevCobblesVis;
      if (devilsObj) devilsObj.visible = prevDevilsVis;
      if (scienceObj) scienceObj.visible = prevScienceVis;
      if (sciOverlayObj) sciOverlayObj.visible = prevSciOverlayVis;
      if (lidarOverlayObj) lidarOverlayObj.visible = prevLidarVis;
      if (navResOverlayObj) navResOverlayObj.visible = prevNavResVis;
    };
  };

  useFrame(() => {
    const store = useSimStore.getState();
    const { cameraMode, perceptionMode, showNavcamPip, solHour, dustTau } = store;
    const atm = computeMarsAtmosphere(solHour, dustTau);
    shaders.monoTerrain.uniforms.uSunDir.value.copy(atm.sunDir);
    shaders.monoRock.uniforms.uSunDir.value.copy(atm.sunDir);
    shaders.segTerrain.uniforms.uSunDir.value.copy(atm.sunDir);
    shaders.segRock.uniforms.uSunDir.value.copy(atm.sunDir);

    gl.getSize(sizeVec.current);
    const fullW = sizeVec.current.x;
    const fullH = sizeVec.current.y;

    // 1. Primary viewport render
    gl.setScissorTest(false);
    gl.setViewport(0, 0, fullW, fullH);

    const roverObj = scene.getObjectByName('atlas-rover');
    if (cameraMode === 'navcam' && roverObj) {
      // Hide own mast/chassis in first-person Navcam so view is unobstructed
      roverObj.visible = false;
    }

    const restoreMain =
      cameraMode === 'navcam'
        ? applyPerceptionOverride(perceptionMode, true)
        : null;

    const prevBg = scene.background;
    if (cameraMode === 'navcam') {
      scene.background = new THREE.Color(
        perceptionMode === 'depth'
          ? '#07070b'
          : perceptionMode === 'segmentation'
          ? '#0e1116'
          : '#26262a'
      );
    }

    gl.render(scene, camera);
    fulfillPendingFrameCapture(gl.domElement);

    if (restoreMain) restoreMain();
    scene.background = prevBg;
    if (roverObj) roverObj.visible = true;

    // 2. Picture-in-Picture Rover Navcam corner render
    if (cameraMode === 'navcam' || !showNavcamPip) return;

    const slot = document.getElementById('navcam-pip-viewport');
    if (!slot) return;

    const canvasRect = gl.domElement.getBoundingClientRect();
    const slotRect = slot.getBoundingClientRect();
    if (slotRect.width < 20 || slotRect.height < 20) return;

    const x = slotRect.left - canvasRect.left;
    const y = canvasRect.height - (slotRect.bottom - canvasRect.top);
    const w = slotRect.width;
    const h = slotRect.height;

    navcam.position.set(roverRuntime.navcamPos.x, roverRuntime.navcamPos.y, roverRuntime.navcamPos.z);
    navcam.lookAt(roverRuntime.navcamLook.x, roverRuntime.navcamLook.y, roverRuntime.navcamLook.z);
    navcam.fov = NAVCAM_PIP_FOV;
    navcam.aspect = w / h;
    navcam.updateProjectionMatrix();

    if (roverObj) roverObj.visible = false;
    const restorePip = applyPerceptionOverride(perceptionMode, true);
    const savedBg2 = scene.background;
    scene.background = new THREE.Color(
      perceptionMode === 'depth' ? '#06070a' : perceptionMode === 'segmentation' ? '#0c1114' : '#26282e'
    );

    gl.setScissorTest(true);
    gl.setScissor(x, y, w, h);
    gl.setViewport(x, y, w, h);
    gl.clear(true, true, false);
    gl.render(scene, navcam);

    restorePip();
    scene.background = savedBg2;
    gl.setScissorTest(false);
    gl.setViewport(0, 0, fullW, fullH);
    if (roverObj) roverObj.visible = true;
  }, 1);

  return null;
}
