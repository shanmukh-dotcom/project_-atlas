import { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { computeMarsAtmosphere } from '../../sim/atmosphere';
import { clamp, normalizeAngle } from '../../sim/noise';
import { roverRuntime } from '../../sim/roverRuntime';
import {
  MARS_GRAVITY_MS2,
  MAX_TRAVERSABLE_SLOPE_DEG,
  PLAYABLE_HALF,
  REAL_PERSEVERANCE_SPEED_MS,
  ROVER_MASS_KG,
  SOIL_PROPERTIES,
  sampleHeight,
  sampleSlopeDeg,
  sampleSoilType,
} from '../../sim/terrain';
import type { DetectedBox } from '../../sim/types';
import { useSimStore } from '../../store/useSimStore';

const WHEEL_RADIUS = 0.34;
const REHEARSAL_DURATION = 72; // seconds

/**
 * Core Mars physics loop:
 * - Real gravity (3.71 m/s^2), mass (1,025 kg), normal force (mg cos theta) & soil traction limit (mu)
 * - Real time-scale selector (1x Real = 4.2 cm/s, 25x Sim, 80x Demo)
 * - Real MMRTG steady output (~110 W) + thermal survival heater draw vs battery buffer
 * - Dead-reckoned wheel-encoder drift vs Visual Odometry / true pose
 * - AutoNav Local fog-of-war discovery & Earth-Mars comms delay queue
 * - Occlusion-culled simulated Navcam rock bounding-box projection (NO ML inference)
 */
export function RoverSimulationLoop() {
  const { camera } = useThree();
  const telemetryAccum = useRef(0);
  const traceAccum = useRef(0);
  const exploreAccum = useRef(0);
  const emergencyReplanCooldown = useRef(0);
  const rehearsalSecondTick = useRef(-1);
  const countdownStartMs = useRef<number | null>(null);
  const tmpVec = useRef(new THREE.Vector3());
  const tmpVecTop = useRef(new THREE.Vector3());
  const navcamMat = useRef(new THREE.PerspectiveCamera(52, 16 / 9, 0.25, 160));

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const store = useSimStore.getState();

    // Tick Earth-Mars one-way light-time comms queue (wall-clock accurate!)
    if (store.queuedCommand) {
      store.tickCommsQueue();
    }

    // --- Rehearsal countdown (wall-clock seconds) & timeline choreography ---
    if (store.rehearsalPhase === 'countdown') {
      if (countdownStartMs.current === null) {
        countdownStartMs.current = performance.now();
      }
      const elapsedSec = (performance.now() - countdownStartMs.current) / 1000;
      const remaining = Math.max(0, Math.ceil(3 - elapsedSec));
      if (remaining !== store.rehearsalCountdown && remaining > 0) {
        store.setRehearsalState({ countdown: remaining });
      }
      if (elapsedSec >= 3) {
        countdownStartMs.current = null;
        roverRuntime.rehearsalElapsed = 0;
        roverRuntime.rehearsalRockPlaced = false;
        rehearsalSecondTick.current = -1;
        store.setRehearsalState({
          phase: 'running',
          time: 0,
          caption: '01 / Establishing orbit over Jezero canyon basin',
        });
        store.setTimeScale(80);
        store.selectWaypoint(28, -26, true, true);
        store.setCameraMode('orbit');
        store.setPerceptionMode('mono');
      }
    } else if (store.rehearsalPhase === 'running') {
      countdownStartMs.current = null;
      roverRuntime.rehearsalElapsed += dt;
      const t = roverRuntime.rehearsalElapsed;
      const sec = Math.floor(t);
      if (sec !== rehearsalSecondTick.current) {
        rehearsalSecondTick.current = sec;
        let caption = store.rehearsalCaption;

        if (sec === 6) {
          store.setCameraMode('chase');
          caption = '02 / Chase view — following live slope/soil-aware A* route';
        } else if (sec === 16) {
          if (store.navStatus === 'ARRIVED' || store.navStatus === 'IDLE') {
            store.selectWaypoint(-22, -24, true, true);
          }
          store.setCameraMode('navcam');
          store.setPerceptionMode('detection');
          caption = '03 / Monochrome Navcam — occlusion-culled cyan obstacle boxes';
        } else if (sec === 26) {
          if (store.navStatus === 'ARRIVED' || store.navStatus === 'IDLE') {
            store.selectWaypoint(-24, 18, true, true);
          }
          store.setPerceptionMode('segmentation');
          caption = '04 / Terrain segmentation — bedrock, sand, slopes & hazard cliffs';
        } else if (sec === 35) {
          store.setPerceptionMode('depth');
          caption = '05 / Simulated depth buffer — range estimate from geometry';
        } else if (sec === 43) {
          const target = Math.hypot(roverRuntime.x - 24, roverRuntime.z - 16) > 22
            ? { x: 24, z: 16 }
            : { x: -24, z: -22 };
          if (store.navStatus === 'ARRIVED' || store.navStatus === 'IDLE' || !store.route?.found) {
            store.selectWaypoint(target.x, target.z, true, true);
          }
          store.setCameraMode('chase');
          store.setPerceptionMode('detection');
          if (!roverRuntime.rehearsalRockPlaced) {
            roverRuntime.rehearsalRockPlaced = true;
            const placed = store.placeRockOnRoute();
            if (!placed) {
              store.selectWaypoint(target.x, target.z, true, true);
              window.setTimeout(() => {
                useSimStore.getState().placeRockOnRoute();
              }, 350);
            }
          }
          caption = '06 / Obstacle injected on route — live A* replanning detour';
        } else if (sec === 54) {
          store.setCameraMode('cinematic');
          if (store.navStatus === 'ARRIVED' || store.navStatus === 'IDLE') {
            store.selectWaypoint(-16, 18, true, true);
          }
          caption = '07 / Cinematic flyby — rover navigating dynamic detour';
        } else if (sec === 65) {
          store.setCameraMode('orbit');
          caption = '08 / Mission complete — ATLAS live telemetry active';
        }

        store.setRehearsalState({ time: Math.min(t, REHEARSAL_DURATION), caption });
      }

      if (t >= REHEARSAL_DURATION) {
        store.setRehearsalState({
          phase: 'completed',
          time: REHEARSAL_DURATION,
          caption: 'Rehearsal sequence finished — explore freely or replay.',
        });
      }
    } else {
      countdownStartMs.current = null;
    }

    // --- Real Mars Atmospheric & Thermal State ---
    const atm = computeMarsAtmosphere(store.solHour, store.dustTau);
    roverRuntime.ambientTempC = atm.ambientTempC;
    roverRuntime.sunIrradianceWm2 = atm.sunIrradianceWm2;

    // --- Real Mars Soil, Normal Force & Traction Physics ---
    const curSoil = sampleSoilType(roverRuntime.x, roverRuntime.z);
    const soilProps = SOIL_PROPERTIES[curSoil];
    roverRuntime.currentSoil = curSoil;

    const curSlope = sampleSlopeDeg(roverRuntime.x, roverRuntime.z);
    const slopeRad = (curSlope * Math.PI) / 180;
    const normalForceKN = (ROVER_MASS_KG * MARS_GRAVITY_MS2 * Math.cos(slopeRad)) / 1000;
    const tractionLimitKN = normalForceKN * soilProps.mu;
    roverRuntime.normalForceKN = normalForceKN;
    roverRuntime.tractionLimitKN = tractionLimitKN;

    // Display speed scaled cleanly by user's Time Scale (1x = real 4.2 cm/s, 25x = 1.05 m/s, 80x = 3.36 m/s)
    const maxAutoSpeed = REAL_PERSEVERANCE_SPEED_MS * store.timeScale;
    const maxManualSpeed = REAL_PERSEVERANCE_SPEED_MS * Math.max(store.timeScale, 25) * 1.25;

    const isActive = !store.isPaused && roverRuntime.batteryPct > 0.05;
    let targetSpeed = 0;
    let steerCmd = 0;

    if (emergencyReplanCooldown.current > 0) {
      emergencyReplanCooldown.current = Math.max(0, emergencyReplanCooldown.current - dt);
    }

    if (isActive) {
      roverRuntime.solTime += dt * Math.min(store.timeScale, 20);

      if (store.driveMode === 'manual') {
        const { forward, turn } = store.controlInput;
        targetSpeed = forward * maxManualSpeed;
        steerCmd = turn;
      } else if (
        (store.navStatus === 'NAVIGATING' || store.navStatus === 'REPLANNING') &&
        store.route?.found &&
        store.route.points.length >= 2
      ) {
        const pts = store.route.points;
        const goal = pts[pts.length - 1];
        const distToGoal = Math.hypot(goal.x - roverRuntime.x, goal.z - roverRuntime.z);

        if (distToGoal < 0.95) {
          roverRuntime.speed = 0;
          roverRuntime.angularVel = 0;
          store.setNavStatus('ARRIVED');
          store.pushAlert('info', 'Destination reached! Rover safely parked on Martian surface.');
        } else {
          let idx = Math.min(roverRuntime.routeIndex, pts.length - 1);
          while (
            idx < pts.length - 1 &&
            Math.hypot(pts[idx].x - roverRuntime.x, pts[idx].z - roverRuntime.z) < 1.85
          ) {
            idx++;
          }
          roverRuntime.routeIndex = idx;

          // Shorter lookahead near obstacles prevents pure-pursuit corner-cutting into rocks
          const nearRock = roverRuntime.nearestRockM !== null && roverRuntime.nearestRockM < 3.4;
          const lookDist = nearRock ? 2.1 : 2.85;
          let lookIdx = idx;
          let lookAccum = 0;
          while (lookIdx < pts.length - 1 && lookAccum < lookDist) {
            const a = pts[lookIdx];
            const b = pts[lookIdx + 1];
            lookAccum += Math.hypot(b.x - a.x, b.z - a.z);
            lookIdx++;
          }
          const targetPt = pts[lookIdx];
          let aimX = targetPt.x - roverRuntime.x;
          let aimZ = targetPt.z - roverRuntime.z;
          const aimLen = Math.hypot(aimX, aimZ) || 1;
          aimX /= aimLen;
          aimZ /= aimLen;

          // Reactive local potential-field repulsion keeps rover smoothly arcing around ANY nearby rock!
          let avoidX = 0;
          let avoidZ = 0;
          for (let i = 0; i < store.rocks.length; i++) {
            const rk = store.rocks[i];
            const rad = rk.radius * Math.max(rk.stretchX, rk.stretchZ);
            const dxr = roverRuntime.x - rk.x;
            const dzr = roverRuntime.z - rk.z;
            const d = Math.hypot(dxr, dzr);
            const influence = rad + 3.4;
            if (d < influence && d > 0.01) {
              const strength = Math.pow((influence - d) / (influence - rad), 2) * 1.9;
              const rx = dxr / d;
              const rz = dzr / d;
              // Add slight tangent bias consistent with current aim so rover NEVER deadlocks head-on!
              const t1x = -rz;
              const t1z = rx;
              const sign = t1x * aimX + t1z * aimZ >= 0 ? 1 : -1;
              avoidX += (rx * 0.65 + t1x * sign * 0.85) * strength;
              avoidZ += (rz * 0.65 + t1z * sign * 0.85) * strength;
            }
          }

          const finalX = aimX + avoidX;
          const finalZ = aimZ + avoidZ;
          const desiredHeading = Math.atan2(finalX, finalZ);
          const headingErr = normalizeAngle(desiredHeading - roverRuntime.heading);

          steerCmd = clamp(headingErr * 2.15, -1, 1);

          const turnFactor = clamp(1 - Math.abs(headingErr) / 1.5, 0.28, 1);
          const goalFactor = clamp(distToGoal / 5.0, 0.28, 1);
          const slopeFactor = clamp(1 - curSlope / 42, 0.52, 1);
          const soilDragFactor = curSoil === 'sand' ? 0.62 : 1.0;
          // Gentle slow roll during live REPLANNING instead of a dead freeze!
          const replanFactor = store.navStatus === 'REPLANNING' ? 0.35 : 1.0;

          targetSpeed = maxAutoSpeed * turnFactor * goalFactor * slopeFactor * soilDragFactor * replanFactor;
        }
      }
    }

    const accel = store.driveMode === 'manual' ? 5.2 : 3.6;
    roverRuntime.speed += clamp(targetSpeed - roverRuntime.speed, -accel * dt, accel * dt);

    const turnScale =
      store.driveMode === 'manual'
        ? Math.abs(roverRuntime.speed) > 0.2
          ? 1.45 * (roverRuntime.speed >= 0 ? 1 : -1)
          : 0.95
        : 1.7;

    const targetAngVel = steerCmd * turnScale;
    roverRuntime.angularVel += (targetAngVel - roverRuntime.angularVel) * Math.min(1, dt * 8);
    roverRuntime.steerAngle += (steerCmd * 0.42 - roverRuntime.steerAngle) * Math.min(1, dt * 10);

    // Slip fraction driven by Mars gravity normal force vs required grade + rolling resistance!
    const requiredForceKN =
      (ROVER_MASS_KG * MARS_GRAVITY_MS2 * (Math.sin(Math.max(0, roverRuntime.pitch)) + soilProps.rollingResistance)) /
      1000;
    const tractionDemandRatio = requiredForceKN / Math.max(0.25, tractionLimitKN);
    const commandedAbsSpeed = Math.abs(roverRuntime.speed);
    const wheelSlipFraction =
      commandedAbsSpeed > 0.01
        ? clamp((tractionDemandRatio - 0.14) * 0.55 + (curSoil === 'sand' ? 0.22 : 0) + Math.abs(roverRuntime.angularVel) * 0.04, 0, 0.68)
        : 0;

    // Proposed next position (slip reduces effective ground advance while wheel encoders still spin!)
    const nextHeading = normalizeAngle(roverRuntime.heading + roverRuntime.angularVel * dt);
    const commandedDist = roverRuntime.speed * dt;
    const actualDist = commandedDist * (1 - wheelSlipFraction * 0.55);

    const dx = Math.sin(nextHeading) * actualDist;
    const dz = Math.cos(nextHeading) * actualDist;
    let nx = clamp(roverRuntime.x + dx, -PLAYABLE_HALF + 1.5, PLAYABLE_HALF - 1.5);
    let nz = clamp(roverRuntime.z + dz, -PLAYABLE_HALF + 1.5, PLAYABLE_HALF - 1.5);

    // Wheel-encoder dead reckoning accumulates genuine slip error relative to VO / true position
    roverRuntime.encoderX += Math.sin(nextHeading) * commandedDist;
    roverRuntime.encoderZ += Math.cos(nextHeading) * commandedDist;

    let hitObstacle = false;
    let nearestRock = Infinity;
    for (let i = 0; i < store.rocks.length; i++) {
      const rock = store.rocks[i];
      const d = Math.hypot(nx - rock.x, nz - rock.z);
      const rad = rock.radius * Math.max(rock.stretchX, rock.stretchZ);
      const minClear = rad + 1.45;
      const surfaceDist = Math.max(0, d - rad);
      if (surfaceDist < nearestRock) nearestRock = surfaceDist;
      if (d < minClear) {
        hitObstacle = true;
        // Mark newly contacted rock discovered in Local mode so A* immediately routes around it
        if (store.navKnowledgeMode === 'local') {
          roverRuntime.discoveredRockIds.add(rock.id);
        }
        const pushX = d > 0.001 ? (nx - rock.x) / d : 1;
        const pushZ = d > 0.001 ? (nz - rock.z) / d : 0;
        // Slide smoothly tangentially around rock instead of halting into a stall loop!
        const remX = nx - roverRuntime.x;
        const remZ = nz - roverRuntime.z;
        const inward = remX * pushX + remZ * pushZ;
        const tangX = remX - inward * pushX;
        const tangZ = remZ - inward * pushZ;
        nx = rock.x + pushX * (minClear + 0.04) + tangX * 0.65;
        nz = rock.z + pushZ * (minClear + 0.04) + tangZ * 0.65;
        // Only gently scrub speed on contact (never zero-halt into deadlock!)
        roverRuntime.speed *= 0.86;
        if (store.driveMode === 'auto' && emergencyReplanCooldown.current <= 0) {
          emergencyReplanCooldown.current = 0.8;
          store.replanFromCurrentPose();
        }
      }
    }

    const nextSlope = sampleSlopeDeg(nx, nz);
    if (store.driveMode === 'manual' && nextSlope > MAX_TRAVERSABLE_SLOPE_DEG + 4) {
      nx = roverRuntime.x;
      nz = roverRuntime.z;
      roverRuntime.speed *= 0.15;
    }

    const moved = Math.hypot(nx - roverRuntime.x, nz - roverRuntime.z);
    roverRuntime.x = nx;
    roverRuntime.z = nz;
    roverRuntime.heading = nextHeading;
    roverRuntime.distanceTraveled += moved;
    roverRuntime.wheelSpin += (commandedDist / WHEEL_RADIUS);
    roverRuntime.nearestRockM = Number.isFinite(nearestRock) ? nearestRock : null;
    roverRuntime.voDriftM = Math.hypot(roverRuntime.encoderX - nx, roverRuntime.encoderZ - nz);

    if (Math.hypot(nx - roverRuntime.lastBreadcrumbX, nz - roverRuntime.lastBreadcrumbZ) >= 0.9) {
      roverRuntime.breadcrumb.push({ x: nx, z: nz });
      if (roverRuntime.breadcrumb.length > 420) roverRuntime.breadcrumb.shift();
      roverRuntime.lastBreadcrumbX = nx;
      roverRuntime.lastBreadcrumbZ = nz;
    }

    // Frequent AutoNav Local fog-of-war stereo sweep so hidden rocks are spotted well ahead!
    exploreAccum.current += dt;
    if (exploreAccum.current >= 0.08) {
      exploreAccum.current = 0;
      store.updateExploration();
    }

    // --- Real MMRTG + Dual Li-Ion Buffer Battery + Thermal Heater Draw ---
    roverRuntime.wheelSlipPct = clamp(wheelSlipFraction * 100 + (hitObstacle ? 24 : 0), 0, 88);
    // Steady radioisotope thermoelectric generator output (~110 W at landing, no solar panels!)
    const mmrtgOutputW = 110;
    // Survival electrical heater load climbs when ambient Jezero air cools below -40 C
    const heaterDrawW = clamp((-32 - atm.ambientTempC) * 0.72, 4, 46);
    const avionicsW = 68;
    const mobilityMotorW =
      commandedAbsSpeed > 0.01
        ? (commandedAbsSpeed / Math.max(1, store.timeScale / 80)) * (26 + curSlope * 2.2) * (1 + soilProps.rollingResistance * 4) +
          Math.abs(roverRuntime.angularVel) * 14
        : 0;
    const totalDrawW = avionicsW + heaterDrawW + mobilityMotorW;

    roverRuntime.mmrtgOutputW = mmrtgOutputW;
    roverRuntime.heaterDrawW = heaterDrawW;
    roverRuntime.powerDrawW = totalDrawW;
    roverRuntime.solarChargeW = Math.max(0, mmrtgOutputW - totalDrawW);

    // Battery buffer gently discharges under peak mobility/cold nights and recharges from MMRTG surplus when idle
    const netDrainW = totalDrawW - mmrtgOutputW;
    const battDelta = (netDrainW / 1200) * dt * 1.45;
    if (!store.isPaused) {
      roverRuntime.batteryPct = clamp(roverRuntime.batteryPct - battDelta, 0, 100);
      if (roverRuntime.batteryPct <= 0.05 && store.navStatus !== 'BATTERY_EMPTY') {
        store.setNavStatus('BATTERY_EMPTY');
        store.pushAlert('critical', 'Battery buffer depleted — pause to let MMRTG recharge.');
      }
    }

    // --- Occlusion-Culled Simulated Navcam Obstacle Detection (NO ML inference) ---
    const nc = navcamMat.current;
    if (store.cameraMode === 'navcam' && camera instanceof THREE.PerspectiveCamera) {
      nc.fov = camera.fov;
      nc.aspect = camera.aspect;
      nc.near = camera.near;
      nc.far = camera.far;
      nc.position.copy(camera.position);
      nc.quaternion.copy(camera.quaternion);
    } else {
      const slot = document.getElementById('navcam-pip-viewport');
      const pipAspect = slot && slot.clientHeight > 0 ? slot.clientWidth / slot.clientHeight : 268 / 150;
      nc.fov = 52;
      nc.aspect = pipAspect;
      nc.near = 0.25;
      nc.far = 160;
      nc.position.set(roverRuntime.navcamPos.x, roverRuntime.navcamPos.y, roverRuntime.navcamPos.z);
      nc.lookAt(roverRuntime.navcamLook.x, roverRuntime.navcamLook.y, roverRuntime.navcamLook.z);
    }
    nc.updateMatrixWorld();
    nc.updateProjectionMatrix();

    const rawBoxes: DetectedBox[] = [];
    for (let i = 0; i < store.rocks.length; i++) {
      const rock = store.rocks[i];
      const groundY = sampleHeight(rock.x, rock.z);
      const centerY = groundY + rock.height * 0.42;
      const dist = Math.hypot(rock.x - nc.position.x, centerY - nc.position.y, rock.z - nc.position.z);
      if (dist > 42 || dist < 1.2) continue;

      tmpVec.current.set(rock.x, centerY, rock.z).project(nc);
      if (tmpVec.current.z < -1 || tmpVec.current.z > 1) continue;
      const cx = (tmpVec.current.x + 1) * 0.5;
      const cy = (1 - tmpVec.current.y) * 0.5;
      if (cx < 0.04 || cx > 0.96 || cy < 0.06 || cy > 0.94) continue;

      const rad = rock.radius * Math.max(rock.stretchX, rock.stretchZ);
      tmpVec.current.set(rock.x, groundY + 0.04, rock.z).project(nc);
      tmpVecTop.current.set(rock.x, groundY + rock.height * 0.92, rock.z).project(nc);
      const syBottom = clamp((1 - tmpVec.current.y) * 0.5, 0.02, 0.98);
      const syTop = clamp((1 - tmpVecTop.current.y) * 0.5, 0.02, 0.98);
      const boxH = clamp(Math.abs(syBottom - syTop), 0.045, 0.44);
      const boxCenterY = (syBottom + syTop) * 0.5;
      const boxW = clamp(boxH * (rad / Math.max(rock.height * 0.88, 0.45)) * 0.92, 0.045, 0.42);

      const hazard: DetectedBox['hazard'] =
        rock.dynamic || dist < 7.5
          ? 'CRITICAL'
          : rad >= 1.75
          ? 'BOULDER'
          : 'ROCK';

      rawBoxes.push({
        id: rock.id,
        screenX: cx,
        screenY: boxCenterY,
        width: boxW,
        height: boxH,
        distanceM: dist,
        radiusM: rad,
        hazard,
        dynamic: rock.dynamic,
      });
    }

    // Sort front-to-back and cull background boxes hidden behind foreground boulders!
    rawBoxes.sort((a, b) => a.distanceM - b.distanceM);
    const visibleBoxes: DetectedBox[] = [];
    for (let i = 0; i < rawBoxes.length; i++) {
      const cand = rawBoxes[i];
      let occluded = false;
      for (let j = 0; j < visibleBoxes.length; j++) {
        const occ = visibleBoxes[j];
        const insideX = Math.abs(cand.screenX - occ.screenX) < occ.width * 0.44;
        const insideY = Math.abs(cand.screenY - occ.screenY) < occ.height * 0.44;
        if (insideX && insideY && occ.distanceM + 0.6 < cand.distanceM) {
          occluded = true;
          break;
        }
      }
      if (!occluded) visibleBoxes.push(cand);
      if (visibleBoxes.length >= 10) break;
    }

    roverRuntime.detectedBoxes = visibleBoxes;
    roverRuntime.activeDetections = visibleBoxes.length;

    // --- Throttled UI Telemetry Sync (~12 Hz) ---
    telemetryAccum.current += dt;
    if (telemetryAccum.current >= 0.085) {
      telemetryAccum.current = 0;

      let remaining = 0;
      if (store.route?.found && store.route.points.length >= 2) {
        const pts = store.route.points;
        const startI = clamp(roverRuntime.routeIndex, 0, pts.length - 1);
        remaining += Math.hypot(pts[startI].x - roverRuntime.x, pts[startI].z - roverRuntime.z);
        for (let i = startI; i < pts.length - 1; i++) {
          remaining += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].z - pts[i].z);
        }
      }

      const totalDist = Math.max(roverRuntime.totalRouteDistance, remaining, 0.01);
      const progressPct =
        store.navStatus === 'ARRIVED'
          ? 100
          : store.route?.found
          ? clamp((1 - remaining / totalDist) * 100, 0, 99.9)
          : 0;

      store.syncTelemetry({
        x: roverRuntime.x,
        y: roverRuntime.y,
        z: roverRuntime.z,
        encoderX: roverRuntime.encoderX,
        encoderZ: roverRuntime.encoderZ,
        voDriftM: roverRuntime.voDriftM,
        headingDeg: ((roverRuntime.heading * 180) / Math.PI + 360) % 360,
        pitchDeg: (roverRuntime.pitch * 180) / Math.PI,
        rollDeg: (roverRuntime.roll * 180) / Math.PI,
        speed: commandedAbsSpeed,
        distanceTraveled: roverRuntime.distanceTraveled,
        remainingDistance: remaining,
        progressPct,
        batteryPct: roverRuntime.batteryPct,
        slopeDeg: curSlope,
        solTime: roverRuntime.solTime,
        soil: curSoil,
        ambientTempC: atm.ambientTempC,
        mmrtgOutputW,
        heaterDrawW,
        powerDrawW: totalDrawW,
        solarChargeW: Math.max(0, mmrtgOutputW - totalDrawW),
        normalForceKN,
        tractionLimitKN,
        wheelSlipPct: roverRuntime.wheelSlipPct,
        nearestRockM: roverRuntime.nearestRockM,
        activeDetections: roverRuntime.activeDetections,
        exploredPct: roverRuntime.exploredPct,
        sunIrradianceWm2: atm.sunIrradianceWm2,
      });
    }

    traceAccum.current += dt;
    if (traceAccum.current >= 1.0 && commandedAbsSpeed > 0.02) {
      traceAccum.current = 0;
      store.recordTrace({
        t: Number(roverRuntime.solTime.toFixed(1)),
        x: Number(roverRuntime.x.toFixed(2)),
        y: Number(roverRuntime.y.toFixed(2)),
        z: Number(roverRuntime.z.toFixed(2)),
        headingDeg: Number((((roverRuntime.heading * 180) / Math.PI + 360) % 360).toFixed(1)),
        speed: Number(commandedAbsSpeed.toFixed(3)),
        battery: Number(roverRuntime.batteryPct.toFixed(1)),
        status: store.navStatus,
      });
    }
  });

  return null;
}
