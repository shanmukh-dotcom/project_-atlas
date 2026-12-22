import { useEffect } from 'react';
import { Wind, Zap } from 'lucide-react';
import { MARS_EVENT_CATALOG, type MarsEventId } from '../../../engines/environment/environmentEvents';
import { MarsEnvironmentModel } from '../../../engines/environment/environmentModel';
import { FIXED_PHYSICS_DT, stepRoverMobility } from '../../../engines/physics/mobilityStep';
import { roverRuntime } from '../../../sim/roverRuntime';
import { sampleHeight } from '../../../sim/terrain';
import { useSimStore } from '../../../store/useSimStore';
import { useWorkspaceStore } from '../../../store/useWorkspaceStore';

const envModelSingleton = new MarsEnvironmentModel();

export function PhysicsTab() {
  const telemetry = useSimStore((s) => s.telemetry);
  const snap = useWorkspaceStore((s) => s.physicsSnapshot);
  const setSnap = useWorkspaceStore((s) => s.setPhysicsSnapshot);

  useEffect(() => {
    const samplePhysics = () => {
      const h = roverRuntime.heading;
      const fx = Math.sin(h);
      const fz = Math.cos(h);
      const lx = Math.cos(h);
      const lz = -Math.sin(h);
      const sy = (ox: number, oz: number) =>
        sampleHeight(roverRuntime.x + fx * oz + lx * ox, roverRuntime.z + fz * oz + lz * ox);
      const timeScale = Math.max(1, useSimStore.getState().timeScale);
      const realMarsSpeedMs = roverRuntime.speed / timeScale;
      const next = stepRoverMobility(
        {
          FL: sy(1.18, 1.12),
          FR: sy(-1.18, 1.12),
          ML: sy(1.18, -0.03),
          MR: sy(-1.18, -0.03),
          RL: sy(1.18, -1.16),
          RR: sy(-1.18, -1.16),
        },
        roverRuntime.currentSoil,
        realMarsSpeedMs,
        realMarsSpeedMs,
        roverRuntime.ambientTempC,
        roverRuntime.batteryPct,
        FIXED_PHYSICS_DT
      );
      setSnap(next);
    };
    samplePhysics();
    const id = window.setInterval(samplePhysics, 220);
    return () => window.clearInterval(id);
  }, [setSnap]);

  if (!snap) return null;
  const e = snap.energy;

  return (
    <div className="flex flex-col gap-4 text-xs">
      {/* Fault / Warning Banner */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-mono text-[9px] uppercase tracking-wider text-zinc-400 mr-1">
          Mobility Status:
        </span>
        {snap.faults.length === 0 ? (
          <span className="font-mono text-[9px] px-2 py-0.5 border border-emerald-500/60 bg-emerald-500/15 text-emerald-200">
            NOMINAL · 6/6 WHEELS CONTACT
          </span>
        ) : (
          snap.faults.map((f) => (
            <span
              key={f}
              className="font-mono text-[9px] px-2 py-0.5 border border-orange-500/75 bg-orange-500/20 text-orange-200"
            >
              {f.replace('_', ' ')}
            </span>
          ))
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Per-Wheel Rocker-Bogie Load & Telemetry */}
        <section className="border border-white/12 bg-black/45 p-3 flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <h3 className="font-mono text-[10px] uppercase tracking-[0.14em] text-white">
              6-Wheel Rocker-Bogie Telemetry
            </h3>
            <span className="font-mono text-[9px] text-cyan-300">
              Diff {snap.suspension.differentialDeg.toFixed(1)}°
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {snap.wheels.map((w) => (
              <div
                key={w.id}
                className="border border-white/10 bg-black/55 p-2 font-mono text-[9px] flex flex-col gap-0.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-white font-semibold">{w.id}</span>
                  <span className={w.slipRatio >= 0.35 ? 'text-orange-400' : 'text-emerald-300'}>
                    {(w.slipRatio * 100).toFixed(0)}% slip
                  </span>
                </div>
                <div className="flex justify-between text-zinc-400">
                  <span>Load / Grip</span>
                  <span className="text-zinc-200">
                    {w.normalLoadKN.toFixed(2)} / {w.tractionLimitKN.toFixed(2)} kN
                  </span>
                </div>
                <div className="flex justify-between text-zinc-400">
                  <span>RPM / Torque</span>
                  <span className="text-zinc-200">
                    {w.rpm.toFixed(1)} / {w.torqueNm.toFixed(0)} Nm
                  </span>
                </div>
                <div className="flex justify-between text-zinc-400">
                  <span>Sinkage / Susp</span>
                  <span className="text-zinc-200">
                    {(w.sinkageM * 1000).toFixed(0)}mm / {(w.articulationM * 100).toFixed(1)}cm
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="font-mono text-[9px] text-zinc-500 flex justify-between pt-1 border-t border-white/10">
            <span>L Rocker {snap.suspension.leftRockerDeg.toFixed(1)}° · Bogie {snap.suspension.leftBogieDeg.toFixed(1)}°</span>
            <span>R Rocker {snap.suspension.rightRockerDeg.toFixed(1)}° · Bogie {snap.suspension.rightBogieDeg.toFixed(1)}°</span>
          </div>
        </section>

        {/* Dynamic MMRTG Power-Flow SVG Diagram */}
        <section className="border border-white/12 bg-black/45 p-3 flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <h3 className="font-mono text-[10px] uppercase tracking-[0.14em] text-white flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5 text-orange-400" /> MMRTG Power-Flow Diagram
            </h3>
            <span className={`font-mono text-[9px] ${e.mmrtgMarginW >= 0 ? 'text-emerald-300' : 'text-orange-300'}`}>
              {e.mmrtgMarginW >= 0 ? `+${e.mmrtgMarginW.toFixed(0)} W charge` : `${e.mmrtgMarginW.toFixed(0)} W discharge`}
            </span>
          </div>

          <svg viewBox="0 0 360 175" className="w-full h-44 bg-black/40 border border-white/10">
            {/* MMRTG Source Box */}
            <rect x="14" y="62" width="90" height="50" fill="rgba(249,115,22,0.16)" stroke="#f97316" strokeWidth="1.2" />
            <text x="59" y="83" fill="#fff" fontSize="10" fontFamily="monospace" textAnchor="middle" fontWeight="bold">MMRTG</text>
            <text x="59" y="99" fill="#fed7aa" fontSize="10" fontFamily="monospace" textAnchor="middle">{e.mmrtgGenerationW.toFixed(0)} W</text>

            {/* Power Bus Spine */}
            <line x1="104" y1="87" x2="150" y2="87" stroke="#22d3ee" strokeWidth="2" />
            <line x1="150" y1="22" x2="150" y2="152" stroke="#22d3ee" strokeWidth="1.5" />

            {/* Load Branches */}
            {[
              { y: 22, label: 'COMPUTING', w: e.computingDemandW, col: '#22d3ee' },
              { y: 54, label: 'HEATERS', w: e.heaterDemandW, col: '#f97316' },
              { y: 87, label: 'MOTORS (6×)', w: e.motorDemandW, col: '#eab308' },
              { y: 120, label: 'INSTRUMENTS', w: e.instrumentDemandW, col: '#a855f7' },
              { y: 152, label: 'AUX / COMMS', w: e.auxiliaryDemandW, col: '#71717a' },
            ].map((b) => (
              <g key={b.label}>
                <line x1="150" y1={b.y} x2="195" y2={b.y} stroke={b.col} strokeWidth="1.5" />
                <rect x="195" y={b.y - 12} width="152" height="24" fill="rgba(255,255,255,0.04)" stroke={b.col} strokeOpacity="0.6" strokeWidth="1" />
                <text x="203" y={b.y + 3} fill="#d4d4d8" fontSize="9" fontFamily="monospace">{b.label}</text>
                <text x="339" y={b.y + 3} fill="#fff" fontSize="9" fontFamily="monospace" textAnchor="end">{b.w.toFixed(1)} W</text>
              </g>
            ))}

            {/* Battery Buffer Node */}
            <rect x="14" y="128" width="90" height="36" fill="rgba(34,211,238,0.12)" stroke="#22d3ee" strokeWidth="1" />
            <text x="59" y="143" fill="#cffafe" fontSize="8" fontFamily="monospace" textAnchor="middle">LI-ION BUFFER</text>
            <text x="59" y="156" fill="#fff" fontSize="10" fontFamily="monospace" textAnchor="middle">{telemetry.batteryPct.toFixed(0)}%</text>
            <line x1="59" y1="112" x2="59" y2="128" stroke="#22d3ee" strokeDasharray="3 2" strokeWidth="1.2" />
          </svg>

          <p className="font-mono text-[9px] text-zinc-500 leading-relaxed">
            Steady radioisotope MMRTG (~110 W, NOT solar). Motor torque, gear ratio (160:1), and soil sinkage use documented quasi-static engineering approximations (not proprietary JPL specs).
          </p>
        </section>
      </div>
    </div>
  );
}

export function EnvironmentTab() {
  const solHour = useSimStore((s) => s.solHour);
  const dustTau = useSimStore((s) => s.dustTau);
  const setSolHour = useSimStore((s) => s.setSolHour);
  const setDustTau = useSimStore((s) => s.setDustTau);
  const pushAlert = useSimStore((s) => s.pushAlert);

  const envConfig = useWorkspaceStore((s) => s.envConfig);
  const setEnvConfig = useWorkspaceStore((s) => s.setEnvConfig);
  const envState = useWorkspaceStore((s) => s.envState);
  const setEnvState = useWorkspaceStore((s) => s.setEnvState);
  const activeEventId = useWorkspaceStore((s) => s.activeEventId);
  const triggerEnvEvent = useWorkspaceStore((s) => s.triggerEnvEvent);
  const clearEnvEvent = useWorkspaceStore((s) => s.clearEnvEvent);
  const commsBlackout = useWorkspaceStore((s) => s.commsBlackout);

  useEffect(() => {
    const tick = () => {
      const state = envModelSingleton.step(
        { ...envConfig, solHour, dustTau },
        0.5,
        roverRuntime.heaterDrawW,
        commsBlackout
      );
      setEnvState(state);
    };
    tick();
    const id = window.setInterval(tick, 400);
    return () => window.clearInterval(id);
  }, [envConfig, solHour, dustTau, commsBlackout, setEnvState]);

  const fireEvent = (id: MarsEventId) => {
    const ev = MARS_EVENT_CATALOG[id];
    if (ev.solHourOverride !== undefined) setSolHour(ev.solHourOverride);
    if (ev.tauDelta > 0) setDustTau(Math.min(2.2, dustTau + ev.tauDelta));
    if (ev.windDeltaMs > 0) setEnvConfig({ windSpeedMs: Math.min(35, envConfig.windSpeedMs + ev.windDeltaMs) });
    triggerEnvEvent(id, ev.durationSec, Boolean(ev.commsBlackout));
    pushAlert('warn', `Mars Event triggered: ${ev.label} — ${ev.description}`);
  };

  const resetEnv = () => {
    clearEnvEvent();
    setSolHour(9.4);
    setDustTau(0.45);
    setEnvConfig({ windSpeedMs: 6.2, pressurePa: 650 });
    envModelSingleton.reset();
  };

  return (
    <div className="flex flex-col gap-4 text-xs">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="border border-white/12 bg-black/45 p-3 flex flex-col gap-2">
          <h3 className="font-mono text-[10px] uppercase tracking-[0.14em] text-white flex items-center gap-1.5">
            <Wind className="w-3.5 h-3.5 text-cyan-400" /> Martian CO₂ Physical State
          </h3>
          {envState && (
            <div className="grid grid-cols-2 gap-y-1 gap-x-3 font-mono text-[9px] bg-black/50 p-2.5 border border-white/10">
              <span className="text-zinc-400">Pressure (CO₂)</span>
              <span className="text-right text-white">{envState.pressurePa.toFixed(0)} Pa ({(envState.pressurePa / 100).toFixed(1)} mbar)</span>
              <span className="text-zinc-400">Air Density ρ</span>
              <span className="text-right text-cyan-300">{envState.densityKgM3.toFixed(4)} kg/m³</span>
              <span className="text-zinc-400">Air / Surface Temp</span>
              <span className="text-right text-white">{envState.airTempC.toFixed(1)}°C / {envState.surfaceTempC.toFixed(1)}°C</span>
              <span className="text-zinc-400">WEB Component Temp</span>
              <span className="text-right text-emerald-300">{envState.componentTempC.toFixed(1)}°C</span>
              <span className="text-zinc-400">Wind / Thin-Air Drag</span>
              <span className="text-right text-white">{envState.windSpeedMs.toFixed(1)} m/s · {envState.aerodynamicDragN.toFixed(2)} N</span>
              <span className="text-zinc-400">Visibility (est.)</span>
              <span className="text-right text-white">{envState.visibilityM.toFixed(0)} m</span>
              <span className="text-zinc-400">Solar Irradiance</span>
              <span className="text-right text-white">{envState.solarIrradianceWm2.toFixed(0)} W/m²</span>
              <span className="text-zinc-400">Dust Accumulation</span>
              <span className="text-right text-amber-200">{envState.dustAccumulationPct.toFixed(1)}%</span>
              <span className="text-zinc-400">Rel. Radiation Index</span>
              <span className="text-right text-zinc-300">{envState.relativeRadiationIndex.toFixed(2)}× (rel.)</span>
            </div>
          )}

          <div className="flex flex-col gap-1.5 font-mono text-[9px] pt-1">
            <label className="flex items-center gap-2 text-zinc-300">
              <span className="w-24 shrink-0">Wind (m/s)</span>
              <input
                type="range"
                min={0}
                max={35}
                step={0.5}
                value={envConfig.windSpeedMs}
                onChange={(e) => setEnvConfig({ windSpeedMs: Number(e.target.value) })}
                className="flex-1 accent-cyan-400 cursor-pointer"
              />
              <span className="w-10 text-right">{envConfig.windSpeedMs.toFixed(1)}</span>
            </label>
            <label className="flex items-center gap-2 text-zinc-300">
              <span className="w-24 shrink-0">Pressure (Pa)</span>
              <input
                type="range"
                min={450}
                max={950}
                step={10}
                value={envConfig.pressurePa}
                onChange={(e) => setEnvConfig({ pressurePa: Number(e.target.value) })}
                className="flex-1 accent-orange-500 cursor-pointer"
              />
              <span className="w-10 text-right">{envConfig.pressurePa}</span>
            </label>
            <label className="flex items-center justify-between text-zinc-300 pt-1 cursor-pointer">
              <span>Enable dust settling accumulation</span>
              <input
                type="checkbox"
                checked={envConfig.dustAccumulationEnabled}
                onChange={(e) => setEnvConfig({ dustAccumulationEnabled: e.target.checked })}
                className="accent-amber-500 cursor-pointer"
              />
            </label>
          </div>
        </section>

        <section className="border border-white/12 bg-black/45 p-3 flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <h3 className="font-mono text-[10px] uppercase tracking-[0.14em] text-white">
              Reproducible Environmental Events
            </h3>
            <button onClick={resetEnv} className="hud-btn px-2 py-0.5 font-mono text-[9px] uppercase cursor-pointer">
              Reset Env
            </button>
          </div>
          {activeEventId && (
            <div className="font-mono text-[9px] border border-orange-500/70 bg-orange-500/15 text-orange-200 px-2 py-1">
              ACTIVE: {MARS_EVENT_CATALOG[activeEventId].label}
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            {Object.values(MARS_EVENT_CATALOG).map((ev) => (
              <button
                key={ev.id}
                onClick={() => fireEvent(ev.id)}
                className="hud-btn p-2 text-left flex flex-col gap-0.5 cursor-pointer hover:border-orange-400/70"
              >
                <span className="font-mono text-[10px] uppercase text-white font-medium">{ev.label}</span>
                <span className="font-mono text-[8px] text-zinc-400">{ev.description}</span>
              </button>
            ))}
          </div>
          <p className="font-mono text-[8px] text-zinc-500 leading-relaxed pt-1">
            Relative radiation index is NOT calibrated dosimetry (mSv). Density uses ideal gas law ρ = P / (188.92·T_K).
          </p>
        </section>
      </div>
    </div>
  );
}
