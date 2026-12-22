import { useEffect, useState } from 'react';
import { Play, Plus, Radar, Route, Trash2 } from 'lucide-react';
import {
  PLANNER_LABELS,
  benchmarkAllPlanners,
  runResearchPlanner,
} from '../../../engines/navigation/plannerBenchmark';
import type { PlannerAlgorithm } from '../../../engines/navigation/types';
import { sensorManager } from '../../../engines/sensors/sensorManager';
import { estimateStereoDepth } from '../../../engines/sensors/stereoCamera';
import { roverRuntime } from '../../../sim/roverRuntime';
import { DEFAULT_WAYPOINT } from '../../../sim/terrain';
import { useSimStore } from '../../../store/useSimStore';
import { useWorkspaceStore } from '../../../store/useWorkspaceStore';

const ALGOS: PlannerAlgorithm[] = ['dijkstra', 'astar', 'weighted-astar', 'dstar-lite', 'rrt-star'];

export function NavLabTab() {
  const rocks = useSimStore((s) => s.rocks);
  const waypoint = useSimStore((s) => s.waypoint) ?? DEFAULT_WAYPOINT;
  const selectWaypoint = useSimStore((s) => s.selectWaypoint);
  const pushAlert = useSimStore((s) => s.pushAlert);

  const selectedAlgorithm = useWorkspaceStore((s) => s.selectedAlgorithm);
  const setSelectedAlgorithm = useWorkspaceStore((s) => s.setSelectedAlgorithm);
  const weights = useWorkspaceStore((s) => s.costWeights);
  const setWeights = useWorkspaceStore((s) => s.setCostWeights);
  const seed = useWorkspaceStore((s) => s.navSeed);
  const setSeed = useWorkspaceStore((s) => s.setNavSeed);
  const showOverlay = useWorkspaceStore((s) => s.showNavResearchOverlay);
  const setShowOverlay = useWorkspaceStore((s) => s.setShowNavResearchOverlay);
  const rows = useWorkspaceStore((s) => s.benchmarkRows);
  const setRows = useWorkspaceStore((s) => s.setBenchmarkRows);
  const setResult = useWorkspaceStore((s) => s.setResearchResult);
  const queue = useWorkspaceStore((s) => s.waypointQueue);
  const addWp = useWorkspaceStore((s) => s.addWaypoint);
  const removeWp = useWorkspaceStore((s) => s.removeWaypoint);
  const clearWps = useWorkspaceStore((s) => s.clearWaypoints);

  const runSingle = (algo: PlannerAlgorithm = selectedAlgorithm) => {
    setSelectedAlgorithm(algo);
    const res = runResearchPlanner({ x: roverRuntime.x, z: roverRuntime.z }, waypoint, rocks, {
      algorithm: algo,
      weights,
      seed,
      rrtIterations: 900,
    });
    setResult(res);
    setShowOverlay(true);
    pushAlert(
      res.found ? 'info' : 'warn',
      `${PLANNER_LABELS[algo]}: ${
        res.found
          ? `${res.pathLengthM.toFixed(1)}m, ${res.nodesExpanded} nodes, ${res.computeMs.toFixed(1)}ms`
          : res.reason
      }`
    );
  };

  const runBenchmark = () => {
    const out = benchmarkAllPlanners(
      { x: roverRuntime.x, z: roverRuntime.z },
      waypoint,
      rocks,
      weights,
      seed
    );
    setRows(out.rows);
    setResult(out.results[selectedAlgorithm]);
    setShowOverlay(true);
  };

  const maxNodes = Math.max(1, ...rows.map((r) => r.nodesExpanded));

  return (
    <div className="flex flex-col gap-4 text-xs">
      {/* Algorithm Selector & Actions */}
      <section className="border border-white/12 bg-black/45 p-3 flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-mono text-[10px] uppercase tracking-[0.14em] text-white flex items-center gap-1.5">
            <Route className="w-3.5 h-3.5 text-cyan-400" /> Research Planner Suite (Default A* stays intact)
          </h3>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5 font-mono text-[9px] text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={showOverlay}
                onChange={(e) => setShowOverlay(e.target.checked)}
                className="accent-cyan-400 cursor-pointer"
              />
              3D Explored Overlay
            </label>
            <button
              onClick={runBenchmark}
              className="px-2.5 py-1 bg-cyan-400 text-black font-mono text-[9px] font-semibold uppercase tracking-wider cursor-pointer hover:bg-cyan-300"
            >
              Run 5-Planner Benchmark
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
          {ALGOS.map((a) => (
            <button
              key={a}
              onClick={() => runSingle(a)}
              className={`py-1.5 px-2 font-mono text-[9px] uppercase cursor-pointer border transition ${
                selectedAlgorithm === a ? 'hud-btn-cyan' : 'hud-btn text-zinc-300'
              }`}
            >
              {a}
            </button>
          ))}
        </div>

        {/* Cost Weights + Seed */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-1.5 font-mono text-[9px] pt-1">
          {([
            ['slope', 'Slope'],
            ['roughness', 'Roughness'],
            ['soil', 'Soil'],
            ['obstacleProximity', 'Obstacle Clear'],
            ['slipRisk', 'Slip Risk'],
            ['energy', 'Energy'],
          ] as const).map(
            ([key, label]) => (
              <label key={key} className="flex flex-col gap-0.5 text-zinc-400">
                <div className="flex justify-between">
                  <span className="uppercase">{label}</span>
                  <span className="text-white">{weights[key].toFixed(1)}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={6}
                  step={0.2}
                  value={weights[key]}
                  onChange={(e) => setWeights({ [key]: Number(e.target.value) })}
                  className="accent-orange-500 cursor-pointer"
                />
              </label>
            )
          )}
          <label className="flex flex-col gap-0.5 text-zinc-400">
            <span>RNG SEED</span>
            <input
              type="number"
              value={seed}
              onChange={(e) => setSeed(Number(e.target.value))}
              className="bg-black/70 border border-white/15 px-1.5 py-0.5 text-white"
            />
          </label>
        </div>
      </section>

      {/* Benchmark Comparison Table & SVG Node Bar Chart */}
      {rows.length > 0 && (
        <section className="border border-white/12 bg-black/45 p-3 flex flex-col gap-2.5 overflow-x-auto">
          <table className="w-full font-mono text-[9px] border-collapse">
            <thead>
              <tr className="text-zinc-500 border-b border-white/12 text-left">
                <th className="py-1 pr-2">Algorithm</th>
                <th className="py-1 px-2">Space</th>
                <th className="py-1 px-2 text-right">Length</th>
                <th className="py-1 px-2 text-right">Max Slope</th>
                <th className="py-1 px-2 text-right">Min Clear</th>
                <th className="py-1 px-2 text-right">Est. Wh</th>
                <th className="py-1 px-2 text-right">Nodes</th>
                <th className="py-1 pl-2 text-right">Time</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.algorithm} className="border-b border-white/5 text-zinc-200">
                  <td className="py-1.5 pr-2 text-white font-medium">{r.label}</td>
                  <td className="py-1.5 px-2 text-zinc-400">{r.spaceType === 'grid' ? 'Grid' : 'Continuous'}</td>
                  <td className="py-1.5 px-2 text-right">{r.found ? `${r.pathLengthM.toFixed(1)}m` : 'FAIL'}</td>
                  <td className="py-1.5 px-2 text-right">{r.found ? `${r.maxSlopeDeg.toFixed(1)}°` : '—'}</td>
                  <td className="py-1.5 px-2 text-right">{r.found ? `${r.minClearanceM.toFixed(2)}m` : '—'}</td>
                  <td className="py-1.5 px-2 text-right">{r.found ? r.estimatedEnergyWh.toFixed(2) : '—'}</td>
                  <td className="py-1.5 px-2 text-right text-cyan-300">{r.nodesExpanded}</td>
                  <td className="py-1.5 pl-2 text-right">{r.computeMs.toFixed(1)} ms</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="flex flex-col gap-1 pt-1">
            <span className="font-mono text-[8px] uppercase tracking-wider text-zinc-500">
              Nodes Expanded / Sampled Comparison
            </span>
            {rows.map((r) => (
              <div key={r.algorithm} className="flex items-center gap-2 font-mono text-[9px]">
                <span className="w-28 text-zinc-400 truncate">{r.algorithm}</span>
                <div className="flex-1 h-2 bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-cyan-400 to-orange-500"
                    style={{ width: `${(r.nodesExpanded / maxNodes) * 100}%` }}
                  />
                </div>
                <span className="w-12 text-right text-white">{r.nodesExpanded}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Multi-Waypoint Mission Queue */}
      <section className="border border-white/12 bg-black/45 p-3 flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <h3 className="font-mono text-[10px] uppercase tracking-[0.14em] text-white">
            Multi-Waypoint Mission Queue ({queue.length})
          </h3>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() =>
                addWp({
                  id: `wp-${Date.now()}`,
                  label: `WP (${waypoint.x.toFixed(0)}, ${waypoint.z.toFixed(0)})`,
                  x: waypoint.x,
                  z: waypoint.z,
                  priority: 'NORMAL',
                  isScienceStop: false,
                })
              }
              className="hud-btn px-2 py-0.5 font-mono text-[9px] uppercase flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3 h-3" /> Add Active WP
            </button>
            <button
              onClick={() =>
                rocks
                  .filter((r) => Boolean(r.mineral))
                  .slice(0, 2)
                  .forEach((rk) =>
                    addWp({
                      id: `sci-${rk.id}-${Date.now()}`,
                      label: rk.scienceName ?? rk.id,
                      x: rk.x - 3.6,
                      z: rk.z + 2.4,
                      priority: 'HIGH',
                      isScienceStop: true,
                      rockId: rk.id,
                    })
                  )
              }
              className="hud-btn px-2 py-0.5 font-mono text-[9px] uppercase cursor-pointer text-amber-200 border-amber-400/50"
            >
              + Science Stops
            </button>
            <button onClick={clearWps} className="hud-btn p-1 cursor-pointer" title="Clear queue">
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        </div>
        {queue.length === 0 ? (
          <div className="font-mono text-[9px] text-zinc-500">Queue empty — add active waypoints or science targets.</div>
        ) : (
          <div className="flex flex-col gap-1">
            {queue.map((w, idx) => (
              <div key={w.id} className="flex items-center justify-between font-mono text-[9px] bg-black/50 border border-white/10 px-2 py-1">
                <span className={w.isScienceStop ? 'text-amber-200' : 'text-white'}>
                  {idx + 1}. {w.label} · ({w.x.toFixed(1)}, {w.z.toFixed(1)})
                </span>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => selectWaypoint(w.x, w.z, true)}
                    className="hud-btn px-1.5 py-0.5 text-cyan-200 cursor-pointer flex items-center gap-0.5"
                  >
                    <Play className="w-2.5 h-2.5 fill-current" /> Go
                  </button>
                  <button onClick={() => removeWp(w.id)} className="text-zinc-500 hover:text-white cursor-pointer px-1">
                    ×
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export function SensorsTab() {
  const dustTau = useSimStore((s) => s.dustTau);
  const telemetry = useSimStore((s) => s.telemetry);
  const showLidar = useWorkspaceStore((s) => s.showLidarCloud);
  const setShowLidar = useWorkspaceStore((s) => s.setShowLidarCloud);
  const lidarPoints = useWorkspaceStore((s) => s.lidarPoints);
  const lidarClusters = useWorkspaceStore((s) => s.lidarClusterCount);
  const lidarDropout = useWorkspaceStore((s) => s.lidarDropoutPct);
  const voEnabled = useWorkspaceStore((s) => s.voFusionEnabled);
  const setVoEnabled = useWorkspaceStore((s) => s.setVoFusionEnabled);

  const [tick, setTick] = useState(0);
  const [stereoRange, setStereoRange] = useState(12);

  useEffect(() => {
    const id = window.setInterval(() => {
      sensorManager.applyDustDegradation(dustTau);
      setTick((t) => t + 1);
    }, 300);
    return () => window.clearInterval(id);
  }, [dustTau]);

  void tick;
  const sensors = sensorManager.list();
  const stereo = estimateStereoDepth(stereoRange, dustTau);
  const imuReading = sensorManager.imu.sample(
    telemetry.pitchDeg,
    telemetry.rollDeg,
    telemetry.headingDeg,
    roverRuntime.angularVel,
    0.1,
    sensorManager.get('imu').noiseScale
  );
  const encReading = sensorManager.encoders.step(
    0,
    roverRuntime.heading,
    roverRuntime.x,
    roverRuntime.z,
    telemetry.wheelSlipPct / 100
  );
  const fused = sensorManager.fusion.update(
    encReading,
    imuReading,
    roverRuntime.x,
    roverRuntime.z,
    0,
    telemetry.wheelSlipPct / 100,
    dustTau,
    voEnabled
  );

  return (
    <div className="flex flex-col gap-4 text-xs">
      <section className="border border-white/12 bg-black/45 p-3">
        <div className="flex items-center justify-between mb-2">
          <h3 className="font-mono text-[10px] uppercase tracking-[0.14em] text-white flex items-center gap-1.5">
            <Radar className="w-3.5 h-3.5 text-cyan-400" /> Virtual Sensor Manager (Simulated)
          </h3>
          <label className="flex items-center gap-1.5 font-mono text-[9px] text-cyan-200 cursor-pointer">
            <input
              type="checkbox"
              checked={showLidar}
              onChange={(e) => {
                setShowLidar(e.target.checked);
                sensorManager.setEnabled('lidar', e.target.checked);
              }}
              className="accent-cyan-400 cursor-pointer"
            />
            3D LiDAR Point Cloud ({lidarPoints.length} pts)
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 font-mono text-[9px]">
          {sensors.map((s) => (
            <div key={s.id} className="border border-white/10 bg-black/55 p-2 flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <span className="text-white font-medium">{s.label}</span>
                <span
                  className={`px-1 py-px text-[8px] border ${
                    s.status === 'ONLINE'
                      ? 'border-emerald-500/60 text-emerald-300'
                      : s.status === 'DEGRADED'
                      ? 'border-amber-400/70 text-amber-200'
                      : s.status === 'FAULT'
                      ? 'border-red-500/70 text-red-200'
                      : 'border-zinc-600 text-zinc-400'
                  }`}
                >
                  {s.status}
                </span>
              </div>
              <span className="text-zinc-500">{s.healthNote}</span>
              <div className="flex items-center justify-between pt-0.5 text-zinc-400">
                <span>{s.updateHz} Hz · noise ×{s.noiseScale.toFixed(2)}</span>
                <button
                  onClick={() => sensorManager.injectFault(s.id, s.status !== 'FAULT')}
                  className="text-orange-300 hover:text-orange-200 cursor-pointer underline"
                >
                  {s.status === 'FAULT' ? 'Clear Fault' : 'Fault Test'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 font-mono text-[9px]">
        <div className="border border-white/12 bg-black/45 p-3 flex flex-col gap-1.5">
          <div className="text-cyan-300 uppercase">Stereo Camera (24 cm base)</div>
          <label className="flex items-center gap-2 text-zinc-400">
            <span>Range</span>
            <input
              type="range"
              min={2}
              max={40}
              value={stereoRange}
              onChange={(e) => setStereoRange(Number(e.target.value))}
              className="flex-1 accent-cyan-400 cursor-pointer"
            />
            <span className="text-white">{stereoRange}m</span>
          </label>
          <div className="flex justify-between">
            <span className="text-zinc-400">Disparity</span>
            <span className="text-white">{stereo.disparityPx.toFixed(2)} px</span>
          </div>
          <div className="flex justify-between">
            <span className="text-zinc-400">Depth Uncertainty σz</span>
            <span className="text-amber-200">±{stereo.depthUncertaintyM.toFixed(2)} m</span>
          </div>
        </div>

        <div className="border border-white/12 bg-black/45 p-3 flex flex-col gap-1">
          <div className="text-orange-300 uppercase">6-Axis IMU (Noisy vs True)</div>
          <div className="flex justify-between">
            <span className="text-zinc-400">Measured Pitch/Roll</span>
            <span className="text-white">{imuReading.orientationDeg.pitch.toFixed(1)}° / {imuReading.orientationDeg.roll.toFixed(1)}°</span>
          </div>
          <div className="flex justify-between">
            <span className="text-zinc-400">True Pitch/Roll</span>
            <span className="text-zinc-300">{telemetry.pitchDeg.toFixed(1)}° / {telemetry.rollDeg.toFixed(1)}°</span>
          </div>
          <div className="flex justify-between">
            <span className="text-zinc-400">Gyro Bias Drift</span>
            <span className="text-amber-200">{(imuReading.gyroBiasRadS * 1000).toFixed(2)} mrad/s</span>
          </div>
          <div className="flex justify-between">
            <span className="text-zinc-400">LiDAR Clusters / Drop</span>
            <span className="text-white">{lidarClusters} / {lidarDropout.toFixed(0)}%</span>
          </div>
        </div>

        <div className="border border-white/12 bg-black/45 p-3 flex flex-col gap-1">
          <div className="flex items-center justify-between">
            <span className="text-emerald-300 uppercase">Kalman-Style Fusion</span>
            <label className="flex items-center gap-1 cursor-pointer text-zinc-300">
              <input
                type="checkbox"
                checked={voEnabled}
                onChange={(e) => setVoEnabled(e.target.checked)}
                className="accent-emerald-400 cursor-pointer"
              />
              VO
            </label>
          </div>
          <div className="flex justify-between">
            <span className="text-zinc-400">Fused Pose (x, z)</span>
            <span className="text-white">{fused.x.toFixed(2)}, {fused.z.toFixed(2)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-zinc-400">Uncertainty σx / σz</span>
            <span className="text-amber-200">±{fused.sigmaXM.toFixed(2)} / ±{fused.sigmaZM.toFixed(2)} m</span>
          </div>
          <div className="flex justify-between">
            <span className="text-zinc-400">Encoder Drift (true)</span>
            <span className="text-white">{telemetry.voDriftM.toFixed(2)} m</span>
          </div>
          <div className="flex justify-between">
            <span className="text-zinc-400">VO Status</span>
            <span className={fused.voFixActive ? 'text-emerald-300' : 'text-red-300'}>
              {fused.voFixActive ? 'LOCKED' : 'DUST/OFFLINE'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
