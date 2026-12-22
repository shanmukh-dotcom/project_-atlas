import { useRef } from 'react';
import {
  AlertTriangle,
  BatteryCharging,
  Camera,
  Compass,
  Download,
  Flag,
  FlaskConical,
  HelpCircle,
  Mountain,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Route,
  SlidersHorizontal,
  Sun,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import { loadDtmFromFile } from '../../sim/dtmLoader';
import { SOIL_PROPERTIES } from '../../sim/terrain';
import type { CameraMode, NavStatus } from '../../sim/types';
import { useSimStore } from '../../store/useSimStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { TerrainMap } from './TerrainMap';

const CAMERA_OPTIONS: Array<{ id: CameraMode; label: string }> = [
  { id: 'orbit', label: 'Orbit' },
  { id: 'chase', label: 'Chase' },
  { id: 'cinematic', label: 'Cinematic' },
  { id: 'navcam', label: 'Navcam' },
];

const STATUS_STYLE: Record<NavStatus, string> = {
  IDLE: 'border-white/25 text-zinc-200 bg-white/5',
  PLANNING: 'border-cyan-400/60 text-cyan-200 bg-cyan-500/15',
  NAVIGATING: 'border-cyan-400/75 text-cyan-100 bg-cyan-500/20',
  REPLANNING: 'border-orange-400/85 text-orange-100 bg-orange-500/25',
  ARRIVED: 'border-emerald-400/75 text-emerald-200 bg-emerald-500/20',
  BLOCKED: 'border-red-500/80 text-red-200 bg-red-500/25',
  MANUAL: 'border-orange-400/70 text-orange-200 bg-orange-500/15',
  PAUSED: 'border-zinc-400/50 text-zinc-300 bg-white/10',
  BATTERY_EMPTY: 'border-red-500/80 text-red-200 bg-red-500/25',
};

function fmtSolHour(h: number): string {
  const hr = Math.floor(h);
  const mn = Math.round((h - hr) * 60) % 60;
  return `${String(hr).padStart(2, '0')}:${String(mn).padStart(2, '0')}`;
}

export function MissionHud() {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const navStatus = useSimStore((s) => s.navStatus);
  const cameraMode = useSimStore((s) => s.cameraMode);
  const setCameraMode = useSimStore((s) => s.setCameraMode);
  const driveMode = useSimStore((s) => s.driveMode);
  const setDriveMode = useSimStore((s) => s.setDriveMode);
  const tool = useSimStore((s) => s.tool);
  const setTool = useSimStore((s) => s.setTool);
  const isPaused = useSimStore((s) => s.isPaused);
  const togglePause = useSimStore((s) => s.togglePause);
  const startMission = useSimStore((s) => s.startMission);
  const resetMission = useSimStore((s) => s.resetMission);
  const placeRockOnRoute = useSimStore((s) => s.placeRockOnRoute);
  const clearDynamicRocks = useSimStore((s) => s.clearDynamicRocks);
  const rocks = useSimStore((s) => s.rocks);
  const route = useSimStore((s) => s.route);
  const compareRoute = useSimStore((s) => s.compareRoute);
  const plannerMode = useSimStore((s) => s.plannerMode);
  const setPlannerMode = useSimStore((s) => s.setPlannerMode);
  const navKnowledgeMode = useSimStore((s) => s.navKnowledgeMode);
  const setNavKnowledgeMode = useSimStore((s) => s.setNavKnowledgeMode);
  const showCompareRoute = useSimStore((s) => s.showCompareRoute);
  const toggleCompareRoute = useSimStore((s) => s.toggleCompareRoute);
  const showNavcamPip = useSimStore((s) => s.showNavcamPip);
  const toggleNavcamPip = useSimStore((s) => s.toggleNavcamPip);
  const showControlsDrawer = useSimStore((s) => s.showControlsDrawer);
  const setShowControlsDrawer = useSimStore((s) => s.setShowControlsDrawer);
  const telemetry = useSimStore((s) => s.telemetry);
  const alerts = useSimStore((s) => s.alerts);
  const trace = useSimStore((s) => s.trace);
  const blockedWarning = useSimStore((s) => s.blockedWarning);
  const rehearsalPhase = useSimStore((s) => s.rehearsalPhase);
  const startRehearsal = useSimStore((s) => s.startRehearsal);
  const replanCount = useSimStore((s) => s.replanCount);
  const perceptionMode = useSimStore((s) => s.perceptionMode);
  const setPerceptionMode = useSimStore((s) => s.setPerceptionMode);
  const roverVariant = useSimStore((s) => s.roverVariant);
  const setRoverVariant = useSimStore((s) => s.setRoverVariant);
  const timeScale = useSimStore((s) => s.timeScale);
  const setTimeScale = useSimStore((s) => s.setTimeScale);
  const solHour = useSimStore((s) => s.solHour);
  const setSolHour = useSimStore((s) => s.setSolHour);
  const dustTau = useSimStore((s) => s.dustTau);
  const setDustTau = useSimStore((s) => s.setDustTau);
  const commsDelayEnabled = useSimStore((s) => s.commsDelayEnabled);
  const toggleCommsDelay = useSimStore((s) => s.toggleCommsDelay);
  const queuedCommand = useSimStore((s) => s.queuedCommand);
  const samplesCollected = useSimStore((s) => s.samplesCollected);
  const collectNearestScienceTarget = useSimStore((s) => s.collectNearestScienceTarget);
  const dtmLoadedLabel = useSimStore((s) => s.dtmLoadedLabel);
  const markDtmLoaded = useSimStore((s) => s.markDtmLoaded);
  const pushAlert = useSimStore((s) => s.pushAlert);

  const dynamicRockCount = rocks.filter((r) => r.dynamic).length;
  const totalScienceTargets = rocks.filter((r) => Boolean(r.mineral)).length;

  const handleExportTrace = () => {
    const payload = {
      mission: 'ATLAS',
      exportedAt: new Date().toISOString(),
      plannerMode,
      navKnowledgeMode,
      timeScale,
      replanCount,
      samplesCollected,
      samples: trace,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `atlas-mission-trace-${Math.floor(telemetry.solTime)}s.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDtmUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const info = await loadDtmFromFile(file, 18);
      markDtmLoaded(`${file.name} (${info.width}×${info.height})`);
    } catch (err) {
      pushAlert('critical', err instanceof Error ? err.message : 'Failed to load DTM heightmap.');
    } finally {
      e.target.value = '';
    }
  };

  const showStartPrimary = navStatus === 'IDLE' || navStatus === 'ARRIVED';

  return (
    <div className="fixed inset-0 pointer-events-none z-20 flex flex-col justify-between p-3 md:p-4">
      {/* === TOP BAR === */}
      <header className="flex items-start justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-2 hud-panel px-3 py-1.5">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 bg-orange-500 rotate-45 inline-block" />
            <span className="font-semibold tracking-[0.14em] text-xs md:text-sm uppercase text-white">
              ATLAS <span className="font-normal text-zinc-400 hidden sm:inline">Mars Lab</span>
            </span>
          </div>
          <span className="h-3.5 w-px bg-white/15" />
          <span
            className={`font-mono text-[9px] md:text-[10px] tracking-[0.12em] uppercase px-1.5 py-0.5 border ${STATUS_STYLE[navStatus]}`}
          >
            {navStatus.replace('_', ' ')}
          </span>
          <span className="hidden lg:inline font-mono text-[9px] text-zinc-400 border border-white/12 px-1.5 py-0.5">
            {timeScale === 1 ? '1× REAL' : `${timeScale}× SIM`}
          </span>
        </div>

        <nav
          data-guide="camera"
          className="pointer-events-auto hidden sm:flex items-center hud-panel p-0.5"
          aria-label="Camera views"
        >
          {CAMERA_OPTIONS.map((cam) => (
            <button
              key={cam.id}
              onClick={() => setCameraMode(cam.id)}
              className={`px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.1em] cursor-pointer transition border ${
                cameraMode === cam.id
                  ? 'hud-btn-active'
                  : 'border-transparent text-zinc-400 hover:text-white hover:bg-white/5'
              }`}
            >
              {cam.label}
            </button>
          ))}
        </nav>

        <div className="pointer-events-auto flex items-center gap-1.5">
          {rehearsalPhase === 'idle' && (
            <button
              onClick={startRehearsal}
              className="hud-panel hover:border-orange-400/80 hover:bg-orange-500/15 px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-orange-200 flex items-center gap-1.5 cursor-pointer transition"
              title="Run 3s countdown + 72s autonomous showcase reel"
            >
              <Video className="w-3.5 h-3.5 text-orange-400" />
              <span className="hidden sm:inline">Rehearse</span>
            </button>
          )}
          {!showNavcamPip && cameraMode !== 'navcam' && (
            <button
              onClick={toggleNavcamPip}
              className="hidden md:flex hud-panel hover:bg-white/10 px-2 py-1.5 font-mono text-[10px] uppercase tracking-wider text-zinc-300 items-center gap-1 cursor-pointer"
              title="Show Rover Cam"
            >
              <Camera className="w-3.5 h-3.5 text-cyan-400" />
            </button>
          )}
          <button
            data-guide="centre"
            onClick={() => useWorkspaceStore.getState().setOpen(true)}
            className="hud-panel hover:border-cyan-400/70 hover:bg-cyan-500/12 px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-cyan-200 flex items-center gap-1.5 cursor-pointer transition"
            title="ATLAS Research & Mission Centre (Terrain, Physics, Nav Lab, Sensors, AI, Env, Missions, Academy)"
          >
            <Compass className="w-3.5 h-3.5 text-cyan-400" />
            <span className="hidden md:inline">Centre</span>
          </button>
          <button
            data-guide="lab"
            onClick={() => setShowControlsDrawer(!showControlsDrawer)}
            className={`hud-panel px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] flex items-center gap-1.5 cursor-pointer transition ${
              showControlsDrawer
                ? 'border-orange-400/80 bg-orange-500/18 text-white'
                : 'text-zinc-200 hover:bg-white/10'
            }`}
            title="Mars Physics, Atmosphere, Autonomy & Science Lab"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Lab</span>
          </button>
        </div>
      </header>

      {/* Queued Earth-Mars Light-Time Command Banner (top-left, clear of PiP & Lab) */}
      {queuedCommand && (
        <div className="pointer-events-auto self-start mt-1.5 max-w-[min(90vw,390px)] hud-panel-strong border-amber-400/70 bg-amber-950/80 px-2.5 py-1 flex items-center gap-2 text-xs text-amber-100">
          <Radio className="w-3.5 h-3.5 text-amber-400 animate-pulse shrink-0" />
          <span className="font-mono text-[9px] uppercase tracking-wider truncate">
            Uplink {queuedCommand.label} · {queuedCommand.remainingSec.toFixed(1)}s (≈11m light time)
          </span>
        </div>
      )}

      {/* Blocked Waypoint Warning Banner */}
      {blockedWarning && (
        <div className="pointer-events-auto self-center mt-2 max-w-[90vw] md:max-w-lg hud-panel-strong border-red-500/70 bg-red-950/75 px-3 py-1.5 flex items-center gap-2 text-xs text-red-100">
          <AlertTriangle className="w-4 h-4 text-orange-400 shrink-0" />
          <span className="font-mono text-[11px]">{blockedWarning}</span>
        </div>
      )}

      {/* === RIGHT INSPECTOR DRAWER === */}
      {showControlsDrawer && (
        <aside className="pointer-events-auto fixed top-[58px] right-3 md:right-4 bottom-20 md:bottom-auto md:max-h-[calc(100vh-146px)] w-[min(92vw,316px)] hud-panel-strong z-40 flex flex-col overflow-hidden">
          <div className="flex items-center justify-between px-3 py-2 border-b border-white/12">
            <span className="font-mono text-[10px] tracking-[0.14em] uppercase text-white font-semibold">
              Mars Engineering Lab
            </span>
            <button
              onClick={() => setShowControlsDrawer(false)}
              className="text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-3 overflow-y-auto flex flex-col gap-3 text-xs">
            {/* Mobile Camera & Perception Switchers */}
            <div className="sm:hidden flex flex-col gap-1.5">
              <div className="font-mono text-[9px] uppercase tracking-[0.14em] text-zinc-400">
                Camera View
              </div>
              <div className="grid grid-cols-4 gap-1">
                {CAMERA_OPTIONS.map((cam) => (
                  <button
                    key={cam.id}
                    onClick={() => setCameraMode(cam.id)}
                    className={`py-1 font-mono text-[9px] uppercase cursor-pointer border ${
                      cameraMode === cam.id ? 'hud-btn-active' : 'hud-btn text-zinc-300'
                    }`}
                  >
                    {cam.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="md:hidden flex flex-col gap-1.5">
              <div className="font-mono text-[9px] uppercase tracking-[0.14em] text-zinc-400">
                Navcam Perception (Simulated)
              </div>
              <div className="grid grid-cols-4 gap-1">
                {([
                  { id: 'mono', label: 'MONO' },
                  { id: 'detection', label: 'DET' },
                  { id: 'segmentation', label: 'SEG' },
                  { id: 'depth', label: 'DPT' },
                ] as const).map((m) => (
                  <button
                    key={m.id}
                    onClick={() => {
                      setPerceptionMode(m.id);
                      setCameraMode('navcam');
                    }}
                    className={`py-1 font-mono text-[9px] uppercase cursor-pointer border ${
                      perceptionMode === m.id ? 'hud-btn-cyan' : 'hud-btn text-zinc-300'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Rover 3D Model & Time Scale */}
            <div className="flex flex-col gap-1.5">
              <div className="font-mono text-[9px] uppercase tracking-[0.14em] text-zinc-400">
                Rover 3D Asset & Time Scale
              </div>
              <div className="grid grid-cols-2 gap-1">
                <button
                  onClick={() => setRoverVariant('perseverance')}
                  className={`py-1 px-2 font-mono text-[9px] uppercase cursor-pointer border ${
                    roverVariant === 'perseverance' ? 'hud-btn-active' : 'hud-btn text-zinc-300'
                  }`}
                >
                  Perseverance GLB
                </button>
                <button
                  onClick={() => setRoverVariant('procedural')}
                  className={`py-1 px-2 font-mono text-[9px] uppercase cursor-pointer border ${
                    roverVariant === 'procedural' ? 'hud-btn-cyan' : 'hud-btn text-zinc-300'
                  }`}
                >
                  ATLAS-01 Proc
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1">
                {([1, 25, 80] as const).map((sc) => (
                  <button
                    key={sc}
                    onClick={() => setTimeScale(sc)}
                    className={`py-1 font-mono text-[9px] uppercase cursor-pointer border ${
                      timeScale === sc ? 'hud-btn-cyan' : 'hud-btn text-zinc-400'
                    }`}
                    title={sc === 1 ? 'True NASA Perseverance 4.2 cm/s crawl' : `${sc}× demo speed`}
                  >
                    {sc === 1 ? '1× Real' : `${sc}× Sim`}
                  </button>
                ))}
              </div>
            </div>

            {/* Mars Atmosphere: Sol Time-of-Day & Dust Optical Depth */}
            <div className="flex flex-col gap-1.5 border-t border-white/10 pt-2.5">
              <div className="flex items-center justify-between font-mono text-[9px] uppercase tracking-[0.14em] text-zinc-400">
                <span className="flex items-center gap-1">
                  <Sun className="w-3 h-3 text-orange-400" /> Sol Atmosphere
                </span>
                <span className="text-white">
                  {fmtSolHour(solHour)} MTC · {telemetry.ambientTempC.toFixed(0)}°C
                </span>
              </div>
              <label className="flex items-center gap-2 font-mono text-[9px] text-zinc-300">
                <span className="w-12 shrink-0">Sol Hr</span>
                <input
                  type="range"
                  min={5.5}
                  max={19.0}
                  step={0.1}
                  value={solHour}
                  onChange={(e) => setSolHour(Number(e.target.value))}
                  className="flex-1 accent-orange-500 cursor-pointer"
                />
                <span className="w-9 text-right text-zinc-400">{solHour.toFixed(1)}</span>
              </label>
              <label className="flex items-center gap-2 font-mono text-[9px] text-zinc-300">
                <span className="w-12 shrink-0">Dust τ</span>
                <input
                  type="range"
                  min={0.2}
                  max={2.2}
                  step={0.05}
                  value={dustTau}
                  onChange={(e) => setDustTau(Number(e.target.value))}
                  className="flex-1 accent-amber-500 cursor-pointer"
                />
                <span className="w-9 text-right text-zinc-400">{dustTau.toFixed(2)}</span>
              </label>
            </div>

            {/* Autonomy: Soil/Slope A*, Local AutoNav Fog-of-War & Comms Delay */}
            <div className="flex flex-col gap-1.5 border-t border-white/10 pt-2.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-zinc-400 flex items-center gap-1">
                  <Route className="w-3 h-3 text-cyan-400" /> AutoNav & A*
                </span>
                <span className="font-mono text-[9px] text-zinc-500">{replanCount} replans</span>
              </div>
              <div className="grid grid-cols-2 gap-1">
                <button
                  onClick={() => setPlannerMode('slope-aware')}
                  className={`py-1 px-1.5 font-mono text-[9px] uppercase cursor-pointer border ${
                    plannerMode === 'slope-aware' ? 'hud-btn-cyan' : 'hud-btn text-zinc-300'
                  }`}
                >
                  Slope + Soil
                </button>
                <button
                  onClick={() => setPlannerMode('distance-only')}
                  className={`py-1 px-1.5 font-mono text-[9px] uppercase cursor-pointer border ${
                    plannerMode === 'distance-only' ? 'hud-btn-active' : 'hud-btn text-zinc-300'
                  }`}
                >
                  Distance-Only
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1">
                <button
                  onClick={() => setNavKnowledgeMode('global')}
                  className={`py-1 px-1.5 font-mono text-[9px] uppercase cursor-pointer border ${
                    navKnowledgeMode === 'global' ? 'hud-btn-cyan' : 'hud-btn text-zinc-300'
                  }`}
                >
                  Global Map
                </button>
                <button
                  onClick={() => setNavKnowledgeMode('local')}
                  className={`py-1 px-1.5 font-mono text-[9px] uppercase cursor-pointer border ${
                    navKnowledgeMode === 'local' ? 'hud-btn-active' : 'hud-btn text-zinc-300'
                  }`}
                >
                  AutoNav Local
                </button>
              </div>
              <label className="flex items-center justify-between cursor-pointer text-[10px] text-zinc-300 pt-0.5">
                <span>Overlay alt route (orange)</span>
                <input
                  type="checkbox"
                  checked={showCompareRoute}
                  onChange={toggleCompareRoute}
                  className="accent-orange-500 cursor-pointer"
                />
              </label>
              <label className="flex items-center justify-between cursor-pointer text-[10px] text-zinc-300">
                <span>Earth–Mars comms delay (4s sim)</span>
                <input
                  type="checkbox"
                  checked={commsDelayEnabled}
                  onChange={toggleCommsDelay}
                  className="accent-amber-500 cursor-pointer"
                />
              </label>

              {route?.found && compareRoute?.found && (
                <div className="grid grid-cols-2 gap-1.5 font-mono text-[9px] border border-white/10 bg-black/50 p-1.5">
                  <div>
                    <div className="text-cyan-400 uppercase text-[8px]">Active ({plannerMode === 'slope-aware' ? 'soil+slp' : 'dist'})</div>
                    <div className="text-white">{route.distance.toFixed(1)} m</div>
                    <div className="text-zinc-400">max {route.maxSlopeDeg.toFixed(1)}°</div>
                  </div>
                  <div className="border-l border-white/10 pl-2">
                    <div className="text-orange-400 uppercase text-[8px]">Alt route</div>
                    <div className="text-white">{compareRoute.distance.toFixed(1)} m</div>
                    <div className="text-zinc-400">max {compareRoute.maxSlopeDeg.toFixed(1)}°</div>
                  </div>
                </div>
              )}
            </div>

            {/* Real Mars Physics, MMRTG Power & VO Slip Telemetry */}
            <div className="flex flex-col gap-1 border-t border-white/10 pt-2.5">
              <div className="font-mono text-[9px] uppercase tracking-[0.14em] text-zinc-400 flex items-center gap-1">
                <BatteryCharging className="w-3 h-3 text-orange-400" /> Mars Physics & MMRTG
              </div>
              <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 font-mono text-[9px]">
                <span className="text-zinc-400">Surface Soil</span>
                <span className="text-right text-amber-200">{SOIL_PROPERTIES[telemetry.soil].label}</span>
                <span className="text-zinc-400">MMRTG / Draw</span>
                <span className="text-right text-white">
                  {telemetry.mmrtgOutputW.toFixed(0)}W / {telemetry.powerDrawW.toFixed(0)}W
                </span>
                <span className="text-zinc-400">Heater Load</span>
                <span className="text-right text-white">{telemetry.heaterDrawW.toFixed(0)} W</span>
                <span className="text-zinc-400">Normal / Grip</span>
                <span className="text-right text-white">
                  {telemetry.normalForceKN.toFixed(2)} / {telemetry.tractionLimitKN.toFixed(2)} kN
                </span>
                <span className="text-zinc-400">Slip / VO Drift</span>
                <span className="text-right text-white">
                  {telemetry.wheelSlipPct.toFixed(0)}% / {telemetry.voDriftM.toFixed(2)}m
                </span>
                <span className="text-zinc-400">Irradiance</span>
                <span className="text-right text-zinc-300">{telemetry.sunIrradianceWm2.toFixed(0)} W/m²</span>
              </div>
            </div>

            {/* Science Core Samples & Real DTM Loader */}
            <div className="flex flex-col gap-1.5 border-t border-white/10 pt-2.5">
              <div className="flex items-center justify-between font-mono text-[9px] uppercase tracking-[0.14em] text-zinc-400">
                <span className="flex items-center gap-1">
                  <FlaskConical className="w-3 h-3 text-amber-400" /> Science Cache ({samplesCollected.length}/{totalScienceTargets})
                </span>
                <button
                  onClick={collectNearestScienceTarget}
                  className="px-1.5 py-0.5 border border-amber-400/60 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25 text-[8px] cursor-pointer"
                >
                  Scan / Sample
                </button>
              </div>
              {samplesCollected.length > 0 && (
                <div className="flex flex-col gap-0.5 max-h-20 overflow-y-auto font-mono text-[8px] bg-black/45 p-1.5 border border-white/10">
                  {samplesCollected.map((s) => (
                    <div key={s.rockId} className="text-emerald-200">
                      #{s.tubeIndex} {s.label} — {s.mineral}
                    </div>
                  ))}
                </div>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={handleDtmUpload}
              />
              <button
                onClick={() => fileInputRef.current?.click()}
                className="hud-btn py-1 px-2 font-mono text-[9px] uppercase tracking-wider flex items-center justify-center gap-1 cursor-pointer text-zinc-300"
                title="Load a real grayscale NASA HiRISE/MRO Jezero DTM PNG heightmap"
              >
                <Upload className="w-3 h-3" /> {dtmLoadedLabel ? `DTM: ${dtmLoadedLabel.slice(0, 18)}` : 'Load HiRISE DTM (.png)'}
              </button>
            </div>

            {/* Utility Actions */}
            <div className="grid grid-cols-2 gap-1.5 border-t border-white/10 pt-2">
              <button
                onClick={clearDynamicRocks}
                disabled={dynamicRockCount === 0}
                className="hud-btn py-1.5 px-2 font-mono text-[9px] uppercase tracking-wider flex items-center justify-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" /> Clear Rocks ({dynamicRockCount})
              </button>
              <button
                onClick={handleExportTrace}
                disabled={trace.length === 0}
                className="hud-btn py-1.5 px-2 font-mono text-[9px] uppercase tracking-wider flex items-center justify-center gap-1 cursor-pointer"
              >
                <Download className="w-3 h-3" /> Trace ({trace.length})
              </button>
            </div>
            <button
              onClick={() => window.dispatchEvent(new Event('atlas:replay-guide'))}
              className="hud-btn py-1 px-2 font-mono text-[9px] uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer text-cyan-200 border-cyan-400/40"
            >
              <HelpCircle className="w-3 h-3 text-cyan-400" /> Replay Quick Guide
            </button>

            <div className="md:hidden border-t border-white/10 pt-2 flex justify-center">
              <TerrainMap size={220} allowExpand={false} />
            </div>

            {/* Live Alert Stream */}
            <div className="flex flex-col gap-1 border-t border-white/10 pt-2">
              <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-zinc-400">
                Mission Log
              </span>
              <div className="flex flex-col gap-1 max-h-28 overflow-y-auto pr-1">
                {alerts.map((a) => (
                  <div
                    key={a.id}
                    className={`font-mono text-[9px] leading-snug border-l-2 pl-2 py-0.5 ${
                      a.severity === 'critical'
                        ? 'border-red-500 text-red-200'
                        : a.severity === 'warn'
                        ? 'border-orange-400 text-orange-100'
                        : 'border-cyan-400/70 text-zinc-300'
                    }`}
                  >
                    <span className="text-zinc-500 mr-1">+{a.time.toFixed(0)}s</span>
                    {a.message}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </aside>
      )}

      {/* === BOTTOM BAR === */}
      <footer className="flex items-end justify-between gap-3 pointer-events-none">
        <div className="pointer-events-auto flex flex-col items-start gap-2">
          <div data-guide="map" className="hidden md:block w-fit">
            <TerrainMap />
          </div>

          <div className="hud-panel px-2.5 py-1.5 flex items-center gap-3 md:gap-3.5 font-mono text-[10px]">
            <div className="flex flex-col">
              <span className="text-[8px] text-zinc-500 uppercase tracking-wider">POS</span>
              <span className="text-white tabular-nums">
                {telemetry.x.toFixed(1)}, {telemetry.z.toFixed(1)}
              </span>
            </div>
            <div className="flex flex-col">
              <span className="text-[8px] text-zinc-500 uppercase tracking-wider">SPD</span>
              <span className="text-white tabular-nums">
                {telemetry.speed < 0.2 ? `${(telemetry.speed * 100).toFixed(1)} cm/s` : `${telemetry.speed.toFixed(1)} m/s`}
              </span>
            </div>
            <div className="hidden sm:flex flex-col">
              <span className="text-[8px] text-zinc-500 uppercase tracking-wider">SOIL</span>
              <span className="text-amber-200 uppercase text-[9px]">{telemetry.soil}</span>
            </div>
            <div className="hidden sm:flex flex-col">
              <span className="text-[8px] text-zinc-500 uppercase tracking-wider">TEMP</span>
              <span className="text-white tabular-nums">{telemetry.ambientTempC.toFixed(0)}°C</span>
            </div>
            <div className="flex flex-col">
              <span className="text-[8px] text-zinc-500 uppercase tracking-wider">BATT</span>
              <span
                className={`tabular-nums ${
                  telemetry.batteryPct < 25 ? 'text-orange-400' : 'text-white'
                }`}
              >
                {telemetry.batteryPct.toFixed(0)}%
              </span>
            </div>
            <div className="hidden sm:flex flex-col min-w-[52px]">
              <div className="flex items-center justify-between text-[8px] text-zinc-500 uppercase tracking-wider">
                <span>PROG</span>
                <span className="text-cyan-300">{telemetry.progressPct.toFixed(0)}%</span>
              </div>
              <div className="h-1 w-full bg-white/15 mt-1 overflow-hidden">
                <div
                  className="h-full bg-cyan-400 transition-[width] duration-150"
                  style={{ width: `${telemetry.progressPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        <div data-guide="actions" className="pointer-events-auto flex flex-wrap items-center justify-end gap-1.5 hud-panel p-1.5">
          <div className="flex items-center border-r border-white/12 pr-1.5 gap-1">
            <button
              onClick={() => setTool('waypoint')}
              className={`px-2 py-1.5 font-mono text-[10px] uppercase tracking-wider flex items-center gap-1 cursor-pointer border transition ${
                tool === 'waypoint' ? 'hud-btn-cyan' : 'border-transparent text-zinc-400 hover:text-white'
              }`}
              title="Click terrain or map to set destination"
            >
              <Flag className="w-3 h-3" />
              <span className="hidden lg:inline">Waypoint</span>
            </button>
            <button
              onClick={() => setTool('rock')}
              className={`px-2 py-1.5 font-mono text-[10px] uppercase tracking-wider flex items-center gap-1 cursor-pointer border transition ${
                tool === 'rock' ? 'hud-btn-active' : 'border-transparent text-zinc-400 hover:text-white'
              }`}
              title="Click terrain or map to place a boulder"
            >
              <Mountain className="w-3 h-3" />
              <span className="hidden lg:inline">Place Rock</span>
            </button>
          </div>

          <button
            onClick={collectNearestScienceTarget}
            className="hidden sm:flex hud-btn border-amber-500/45 text-amber-200 hover:bg-amber-500/20 px-2 py-1.5 font-mono text-[10px] uppercase tracking-wider items-center gap-1 cursor-pointer transition"
            title="Fire SuperCam laser & cache nearby mineral target (<12.5m)"
          >
            <FlaskConical className="w-3 h-3" />
            <span>{samplesCollected.length}/{totalScienceTargets}</span>
          </button>

          <button
            onClick={placeRockOnRoute}
            className="hud-btn border-orange-500/45 text-orange-200 hover:bg-orange-500/20 px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-wider cursor-pointer transition"
            title="Drop a boulder onto the cyan route ahead to trigger live A* replanning"
          >
            + Rock on Route
          </button>

          <div className="flex items-center border-l border-white/12 pl-1.5 gap-1">
            <button
              onClick={() => setDriveMode(driveMode === 'auto' ? 'manual' : 'auto')}
              className={`px-2 py-1.5 font-mono text-[10px] uppercase tracking-wider cursor-pointer border transition ${
                driveMode === 'manual' ? 'hud-btn-active' : 'hud-btn text-zinc-200'
              }`}
              title="Switch between autonomous A* navigation and manual WASD driving"
            >
              {driveMode === 'auto' ? 'Auto' : 'Manual'}
            </button>
          </div>

          <button
            onClick={showStartPrimary ? startMission : togglePause}
            className="px-3 py-1.5 bg-white text-black hover:bg-orange-400 hover:text-black font-mono text-[10px] font-semibold uppercase tracking-wider flex items-center gap-1 cursor-pointer transition"
          >
            {showStartPrimary ? (
              <>
                <Play className="w-3 h-3 fill-current" />
                {navStatus === 'ARRIVED' ? 'Restart' : 'Start'}
              </>
            ) : isPaused ? (
              <>
                <Play className="w-3 h-3 fill-current" /> Resume
              </>
            ) : (
              <>
                <Pause className="w-3 h-3 fill-current" /> Pause
              </>
            )}
          </button>

          <button
            onClick={() => resetMission(false)}
            className="hud-btn p-1.5 text-zinc-300 hover:text-white cursor-pointer"
            title="Reset mission to landing zone"
            aria-label="Reset mission"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </footer>
    </div>
  );
}
