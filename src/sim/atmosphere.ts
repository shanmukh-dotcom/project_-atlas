import * as THREE from 'three';
import { clamp, lerp } from './noise';

export interface MarsAtmosphereState {
  sunDir: THREE.Vector3;
  elevationDeg: number;
  sunIrradianceWm2: number;
  ambientTempC: number;
  skyHorizon: THREE.Color;
  skyMid: THREE.Color;
  skyZenith: THREE.Color;
  haloColor: THREE.Color;
  sunLightColor: THREE.Color;
  sunIntensity: number;
  hemiSkyColor: THREE.Color;
  hemiGroundColor: THREE.Color;
  hemiIntensity: number;
  fogColor: THREE.Color;
  fogNear: number;
  fogFar: number;
  /** 0 = daytime amber dust scattering, 1 = blue-grey twilight Mie halo */
  twilightFactor: number;
}

const tmpHorizon = new THREE.Color();
const tmpMid = new THREE.Color();
const tmpZenith = new THREE.Color();
const tmpHalo = new THREE.Color();
const tmpSunCol = new THREE.Color();
const tmpHemiSky = new THREE.Color();
const tmpHemiGround = new THREE.Color();
const tmpFog = new THREE.Color();
const tmpSunDir = new THREE.Vector3();

let cachedKey = '';
let cachedAtm: MarsAtmosphereState | null = null;

/**
 * Physical Martian atmosphere & thermal state driven by Sol time-of-day (MTC hours)
 * and dust optical depth (tau: 0.2 clear .. 2.2 regional dust storm).
 * Memoized by quantized (solHour, dustTau) to prevent redundant per-frame allocations.
 */
export function computeMarsAtmosphere(solHour: number, dustTau: number): MarsAtmosphereState {
  const key = `${Math.round(solHour * 100)}_${Math.round(dustTau * 100)}`;
  if (cachedAtm && key === cachedKey) return cachedAtm;
  cachedKey = key;
  // Sun rises ~06:00, transits ~12:00, sets ~18:00 (slight twilight range 05:30..19:30)
  const dayPhase = ((solHour - 6.0) / 12.0) * Math.PI; // 0 = sunrise, pi/2 = noon, pi = sunset
  const sinElev = Math.sin(dayPhase);
  const cosAzim = Math.cos(dayPhase);
  const elevClamped = clamp(sinElev, -0.06, 1);
  const elevationDeg = Math.asin(elevClamped) * (180 / Math.PI);

  // Sun sweeps smoothly East -> South-high -> West
  const y = Math.max(0.045, sinElev * 0.88 + 0.045);
  const x = cosAzim * 0.92;
  const z = 0.42;
  tmpSunDir.set(x, y, z).normalize();

  // Beer-Lambert dust optical depth attenuation on ~586 W/m^2 Mars solar constant
  const airmass = 1 / Math.max(0.14, Math.max(0.05, sinElev));
  const tauClamped = clamp(dustTau, 0.2, 2.2);
  const sunIrradianceWm2 =
    sinElev <= 0
      ? 0
      : Math.max(0, 586 * sinElev * Math.exp(-tauClamped * Math.min(airmass, 4.5) * 0.55));

  // Diurnal Jezero temperature cycle (-86°C pre-dawn -> -18°C warm afternoon, lagged peak ~14:30)
  const tempPhase = ((solHour - 8.5) / 12.0) * Math.PI;
  const baseTemp = -52 + Math.sin(tempPhase) * 34;
  // Heavy dust storms slightly dampen daytime peak and warm nights modestly
  const dustTempShift = (tauClamped - 0.45) * (sinElev > 0.3 ? -6 : 9);
  const ambientTempC = clamp(baseTemp + dustTempShift, -94, -14);

  // Twilight factor rises sharply when sun approaches the horizon (< ~16°)
  const twilightFactor = clamp(1 - (elevationDeg - 3) / 18, 0, 1);
  const stormFactor = clamp((tauClamped - 0.35) / 1.85, 0, 1);

  // Daytime butterscotch vs twilight muted slate-blue vs heavy ochre dust storm
  tmpHorizon.setRGB(
    lerp(0.84, 0.54, twilightFactor),
    lerp(0.53, 0.36, twilightFactor),
    lerp(0.34, 0.28, twilightFactor)
  );
  tmpHorizon.lerp(new THREE.Color('#c56e3a'), stormFactor * 0.65);

  tmpMid.setRGB(
    lerp(0.54, 0.25, twilightFactor),
    lerp(0.29, 0.19, twilightFactor),
    lerp(0.19, 0.20, twilightFactor)
  );
  tmpMid.lerp(new THREE.Color('#8e4626'), stormFactor * 0.6);

  tmpZenith.setRGB(
    lerp(0.12, 0.05, twilightFactor),
    lerp(0.08, 0.05, twilightFactor),
    lerp(0.10, 0.08, twilightFactor)
  );

  // Real Mars optics: forward Mie scattering by iron-oxide dust makes the solar halo COOL BLUE at sunset/sunrise!
  tmpHalo.setRGB(
    lerp(1.0, 0.52, twilightFactor),
    lerp(0.85, 0.72, twilightFactor),
    lerp(0.68, 0.98, twilightFactor)
  );

  tmpSunCol.setRGB(
    lerp(1.0, 0.88, twilightFactor),
    lerp(0.88, 0.74, twilightFactor),
    lerp(0.75, 0.70, twilightFactor)
  );

  const sunIntensity = clamp((0.65 + Math.max(0, sinElev) * 2.75) * (1 - stormFactor * 0.58), 0.35, 3.4);

  tmpHemiSky.set('#f6c49a').lerp(new THREE.Color('#9ab2ce'), twilightFactor * 0.55);
  tmpHemiGround.set('#632e1d').lerp(new THREE.Color('#3b2018'), twilightFactor * 0.45);
  const hemiIntensity = lerp(0.88, 0.48, twilightFactor) * (1 + stormFactor * 0.18);

  tmpFog.copy(tmpHorizon).lerp(new THREE.Color('#a85932'), stormFactor * 0.35);
  const fogNear = lerp(48, 12, stormFactor);
  const fogFar = lerp(176, 62, stormFactor);

  cachedAtm = {
    sunDir: tmpSunDir.clone(),
    elevationDeg,
    sunIrradianceWm2,
    ambientTempC,
    skyHorizon: tmpHorizon.clone(),
    skyMid: tmpMid.clone(),
    skyZenith: tmpZenith.clone(),
    haloColor: tmpHalo.clone(),
    sunLightColor: tmpSunCol.clone(),
    sunIntensity,
    hemiSkyColor: tmpHemiSky.clone(),
    hemiGroundColor: tmpHemiGround.clone(),
    hemiIntensity,
    fogColor: tmpFog.clone(),
    fogNear,
    fogFar,
    twilightFactor,
  };
  return cachedAtm;
}
