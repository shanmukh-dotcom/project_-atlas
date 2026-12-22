import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Brain,
  CheckCircle2,
  Download,
  GraduationCap,
  Pause,
  Play,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { ACADEMY_CHALLENGES, ACADEMY_MODULES, type DifficultyTier } from '../../../engines/academy/curriculum';
import { buildExperimentRecord } from '../../../engines/academy/experimentRunner';
import {
  BUILTIN_MODEL_INFO,
  ML_TERRAIN_CLASSES,
  type MlTerrainClass,
} from '../../../engines/ml/mlTypes';
import { onnxRuntimeAdapter } from '../../../engines/ml/onnxRuntimeAdapter';
import { requestLiveFrameCapture } from '../../../engines/ml/frameCapture';
import {
  deleteMissionRecord,
  listExperimentRecords,
  listMissionRecords,
  saveExperimentRecord,
  saveMissionRecord,
  type SavedExperimentRecord,
} from '../../../engines/missions/indexedDbStorage';
import { MISSION_STAGE_ORDER, type SavedMissionRecord } from '../../../engines/missions/missionTypes';
import { computeReplayFrame } from '../../../engines/missions/replayEngine';
import {
  generateMissionReport,
  traceToCsv,
  triggerDownload,
} from '../../../engines/missions/reportAndExport';
import { useSimStore } from '../../../store/useSimStore';
import { useWorkspaceStore } from '../../../store/useWorkspaceStore';

const ML_CLASS_COLOR: Record<MlTerrainClass, string> = {
  bedrock: '#6b7280',
  regolith: '#c2410c',
  sand: '#f59e0b',
  rock: '#22d3ee',
  unknown: '#18181b',
};

export function AiLabTab() {
  const fileRef = useRef<HTMLInputElement>(null);
  const segCanvasRef = useRef<HTMLCanvasElement>(null);
  const lastMlResult = useWorkspaceStore((s) => s.lastMlResult);
  const setLastMlResult = useWorkspaceStore((s) => s.setLastMlResult);
  const [status, setStatus] = useState(() => onnxRuntimeAdapter.getState());
  const [busy, setBusy] = useState(false);

  const refresh = () => setStatus(onnxRuntimeAdapter.getState());

  const handleLoadBuiltin = async () => {
    setBusy(true);
    try {
      await onnxRuntimeAdapter.loadModel(BUILTIN_MODEL_INFO.url!, BUILTIN_MODEL_INFO);
      refresh();
    } catch {
      refresh();
    } finally {
      setBusy(false);
    }
  };

  const handleUploadOnnx = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const buf = await file.arrayBuffer();
      await onnxRuntimeAdapter.loadModel(buf, {
        ...BUILTIN_MODEL_INFO,
        id: `custom-${Date.now()}`,
        name: file.name,
        provenance: 'User-supplied ONNX model file.',
        limitations: 'Expects float32 [N, 5] input and [N, 5] class probabilities.',
      });
      refresh();
    } catch {
      refresh();
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handleRunLiveInference = async () => {
    if (onnxRuntimeAdapter.getState().status !== 'ready') return;
    setBusy(true);
    try {
      const w = 64;
      const h = 36;
      const imgData = await requestLiveFrameCapture(w, h);
      const res = await onnxRuntimeAdapter.runSegmentation(imgData, w, h);
      setLastMlResult(res);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const c = segCanvasRef.current;
    if (!c || !lastMlResult) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    c.width = lastMlResult.width;
    c.height = lastMlResult.height;
    const img = ctx.createImageData(lastMlResult.width, lastMlResult.height);
    for (let i = 0; i < lastMlResult.classMask.length; i++) {
      const name = ML_TERRAIN_CLASSES[lastMlResult.classMask[i]] ?? 'unknown';
      const hex = ML_CLASS_COLOR[name];
      const r = parseInt(hex.slice(1, 3), 16);
      const g = parseInt(hex.slice(3, 5), 16);
      const b = parseInt(hex.slice(5, 7), 16);
      img.data[i * 4] = r;
      img.data[i * 4 + 1] = g;
      img.data[i * 4 + 2] = b;
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }, [lastMlResult]);

  return (
    <div className="flex flex-col gap-4 text-xs">
      {/* Honest Separation Notice */}
      <div className="grid grid-cols-3 gap-2 font-mono text-[9px]">
        <div className="border border-white/12 bg-black/50 p-2">
          <div className="text-zinc-400">GEOMETRY (Default Navcam)</div>
          <div className="text-cyan-300 font-semibold mt-0.5">Shader + Projection</div>
        </div>
        <div className="border border-white/12 bg-black/50 p-2">
          <div className="text-zinc-400">RULE-BASED (Terrain Tab)</div>
          <div className="text-amber-300 font-semibold mt-0.5">Slope/Soil Thresholds</div>
        </div>
        <div className="border border-orange-500/60 bg-orange-500/10 p-2">
          <div className="text-orange-200">REAL ML (This Tab)</div>
          <div className="text-white font-semibold mt-0.5">ONNX Runtime Web ({status.provider.toUpperCase()})</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="border border-white/12 bg-black/45 p-3 flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <h3 className="font-mono text-[10px] uppercase tracking-[0.14em] text-white flex items-center gap-1.5">
              <Brain className="w-3.5 h-3.5 text-orange-400" /> ONNX Model Execution
            </h3>
            <span className="font-mono text-[9px] text-cyan-300">
              {status.status.toUpperCase()} · {status.webGpuSupported ? 'WebGPU OK' : 'WASM'}
            </span>
          </div>

          <div className="border border-white/10 bg-black/50 p-2 font-mono text-[9px] flex flex-col gap-1">
            <div className="text-white font-semibold">{status.model.name} (v{status.model.version})</div>
            <div className="text-zinc-400">Params: {status.model.parameterCount} · Input: [N, 5] float32</div>
            <div className="text-zinc-500 leading-relaxed">{status.model.provenance}</div>
            <div className="text-amber-300/90 leading-relaxed">Limit: {status.model.limitations}</div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={handleLoadBuiltin}
              disabled={busy}
              className="hud-btn border-cyan-400/60 text-cyan-200 px-3 py-1.5 font-mono text-[9px] uppercase cursor-pointer"
            >
              {busy ? 'Working…' : 'Load Built-in ONNX (1.1 KB)'}
            </button>
            <input ref={fileRef} type="file" accept=".onnx" className="hidden" onChange={handleUploadOnnx} />
            <button
              onClick={() => fileRef.current?.click()}
              disabled={busy}
              className="hud-btn px-2.5 py-1.5 font-mono text-[9px] uppercase cursor-pointer flex items-center gap-1"
            >
              <Upload className="w-3 h-3" /> Custom .onnx
            </button>
            <button
              onClick={handleRunLiveInference}
              disabled={busy || status.status !== 'ready'}
              className="px-3 py-1.5 bg-orange-500 text-black font-mono text-[9px] font-semibold uppercase cursor-pointer disabled:opacity-40"
            >
              Run Inference on Frame
            </button>
          </div>
          {status.error && (
            <div className="font-mono text-[9px] text-red-300 border border-red-500/50 bg-red-950/60 p-2">
              {status.error}
            </div>
          )}
        </section>

        <section className="border border-white/12 bg-black/45 p-3 flex flex-col gap-2">
          <h3 className="font-mono text-[10px] uppercase tracking-[0.14em] text-white">
            Pixel-Level ML Output & Telemetry
          </h3>
          {!lastMlResult ? (
            <div className="flex-1 flex items-center justify-center min-h-[140px] font-mono text-[9px] text-zinc-500 border border-dashed border-white/15">
              Load the ONNX model and click &ldquo;Run Inference on Frame&rdquo; to execute real tensor inference.
            </div>
          ) : (
            <>
              <div className="flex gap-3 items-start">
                <canvas
                  ref={segCanvasRef}
                  className="w-44 h-24 border border-white/20"
                  style={{ imageRendering: 'pixelated' }}
                />
                <div className="font-mono text-[9px] flex flex-col gap-1 flex-1">
                  <div className="flex justify-between">
                    <span className="text-zinc-400">Provider</span>
                    <span className="text-cyan-300 uppercase">{lastMlResult.provider}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-400">Latency</span>
                    <span className="text-white">{lastMlResult.latencyMs.toFixed(2)} ms</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-400">Throughput</span>
                    <span className="text-white">{lastMlResult.throughputSamplesPerSec.toFixed(0)} px/s</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-400">Mean Conf.</span>
                    <span className="text-emerald-300">{(lastMlResult.meanConfidence * 100).toFixed(1)}%</span>
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 font-mono text-[8px]">
                {ML_TERRAIN_CLASSES.map((c) => (
                  <span key={c} className="flex items-center gap-1 text-zinc-300">
                    <i className="w-2 h-2 inline-block" style={{ backgroundColor: ML_CLASS_COLOR[c] }} />
                    {c}: {lastMlResult.classHistogram[c]}
                  </span>
                ))}
              </div>
              <p className="font-mono text-[8px] text-zinc-500">
                Note: Live accuracy / mIoU requires a labeled ground-truth mask (see unit tests in `ml.test.ts`). No unverified accuracy score is fabricated on unlabelled live frames.
              </p>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

export function MissionsTab() {
  const trace = useSimStore((s) => s.trace);
  const telemetry = useSimStore((s) => s.telemetry);
  const replanCount = useSimStore((s) => s.replanCount);
  const samples = useSimStore((s) => s.samplesCollected);
  const alerts = useSimStore((s) => s.alerts);
  const navStatus = useSimStore((s) => s.navStatus);

  const stage = useWorkspaceStore((s) => s.missionStage);
  const missionName = useWorkspaceStore((s) => s.missionName);
  const missionObjective = useWorkspaceStore((s) => s.missionObjective);
  const setMeta = useWorkspaceStore((s) => s.setMissionMeta);
  const algo = useWorkspaceStore((s) => s.selectedAlgorithm);

  const [savedList, setSavedList] = useState<SavedMissionRecord[]>([]);
  const [replayRecord, setReplayRecord] = useState<SavedMissionRecord | null>(null);
  const [cursor, setCursor] = useState(0);
  const [playing, setPlaying] = useState(false);

  const loadList = async () => {
    setSavedList(await listMissionRecords());
  };

  useEffect(() => {
    void loadList();
  }, []);

  useEffect(() => {
    if (!playing || !replayRecord) return;
    const id = window.setInterval(() => {
      setCursor((c) => {
        if (c + 1 >= replayRecord.trace.length) {
          setPlaying(false);
          return c;
        }
        return c + 1;
      });
    }, 220);
    return () => window.clearInterval(id);
  }, [playing, replayRecord]);

  const activeTrace = replayRecord ? replayRecord.trace : trace;
  const replay = computeReplayFrame(activeTrace, replayRecord?.events ?? [], cursor, playing, 1);

  const report = useMemo(
    () =>
      generateMissionReport({
        name: replayRecord?.name ?? missionName,
        objective: replayRecord?.objective ?? missionObjective,
        algorithm: replayRecord?.algorithm ?? algo,
        completionStatus:
          replayRecord?.completionStatus ?? (navStatus === 'ARRIVED' ? 'COMPLETED' : 'ACTIVE'),
        distanceM: replayRecord?.distanceM ?? telemetry.distanceTraveled,
        replanCount: replayRecord?.replanCount ?? replanCount,
        terrainEncountered: replayRecord?.terrainEncountered ?? [telemetry.soil],
        samples: replayRecord?.samples ?? samples,
        warningsCount: replayRecord?.warningsCount ?? alerts.filter((a) => a.severity !== 'info').length,
        trace: activeTrace,
      }),
    [replayRecord, missionName, missionObjective, algo, navStatus, telemetry, replanCount, samples, alerts, activeTrace]
  );

  const handleSave = async () => {
    const rec: SavedMissionRecord = {
      id: `m-${Date.now()}`,
      name: missionName,
      objective: missionObjective,
      createdAtIso: new Date().toISOString(),
      algorithm: algo,
      durationSec: report.durationSec,
      distanceM: telemetry.distanceTraveled,
      replanCount,
      samplesCount: samples.length,
      completionStatus: navStatus === 'ARRIVED' ? 'COMPLETED' : 'ACTIVE',
      energyConsumedWh: report.estimatedEnergyWh,
      terrainEncountered: report.terrainEncountered,
      warningsCount: report.warningsCount,
      trace: [...trace],
      events: alerts.map((a) => ({
        t: a.time,
        kind: a.severity === 'critical' ? 'warning' : 'stage',
        label: a.message,
      })),
      samples: [...samples],
    };
    await saveMissionRecord(rec);
    await loadList();
  };

  return (
    <div className="flex flex-col gap-4 text-xs">
      {/* 8-Stage State Machine Strip */}
      <div className="flex flex-wrap gap-1 font-mono text-[8px] uppercase">
        {MISSION_STAGE_ORDER.map((st, idx) => (
          <span
            key={st}
            className={`px-2 py-1 border ${
              stage === st
                ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
                : 'border-white/10 bg-black/40 text-zinc-500'
            }`}
          >
            {idx + 1}. {st.replace('-', ' ')}
          </span>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Mission Builder & IndexedDB History */}
        <section className="border border-white/12 bg-black/45 p-3 flex flex-col gap-2">
          <h3 className="font-mono text-[10px] uppercase tracking-[0.14em] text-white">
            Mission Record & IndexedDB Persistence
          </h3>
          <div className="grid grid-cols-2 gap-2 font-mono text-[9px]">
            <input
              value={missionName}
              onChange={(e) => setMeta(e.target.value, missionObjective)}
              placeholder="Mission name"
              className="bg-black/70 border border-white/15 px-2 py-1 text-white"
            />
            <input
              value={missionObjective}
              onChange={(e) => setMeta(missionName, e.target.value)}
              placeholder="Objective"
              className="bg-black/70 border border-white/15 px-2 py-1 text-white"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={handleSave}
              className="hud-btn border-cyan-400/60 text-cyan-200 px-2.5 py-1 font-mono text-[9px] uppercase cursor-pointer flex items-center gap-1"
            >
              <Save className="w-3 h-3" /> Save Current Run
            </button>
            <button
              onClick={() => triggerDownload('atlas-mission-report.json', JSON.stringify(report, null, 2), 'application/json')}
              className="hud-btn px-2.5 py-1 font-mono text-[9px] uppercase cursor-pointer flex items-center gap-1"
            >
              <Download className="w-3 h-3" /> Report JSON
            </button>
            <button
              onClick={() => triggerDownload('atlas-mission-trace.csv', traceToCsv(activeTrace), 'text/csv')}
              disabled={activeTrace.length === 0}
              className="hud-btn px-2.5 py-1 font-mono text-[9px] uppercase cursor-pointer flex items-center gap-1"
            >
              <Download className="w-3 h-3" /> Trace CSV
            </button>
          </div>

          <div className="max-h-36 overflow-y-auto flex flex-col gap-1 pt-1">
            {savedList.length === 0 ? (
              <div className="font-mono text-[9px] text-zinc-500">No saved missions in IndexedDB yet.</div>
            ) : (
              savedList.map((m) => (
                <div key={m.id} className="flex items-center justify-between bg-black/55 border border-white/10 px-2 py-1 font-mono text-[9px]">
                  <button
                    onClick={() => {
                      setReplayRecord(m);
                      setCursor(0);
                      setPlaying(false);
                    }}
                    className="text-left text-white hover:text-cyan-300 cursor-pointer truncate flex-1"
                  >
                    {m.name} · {m.distanceM.toFixed(1)}m · {m.trace.length} pts
                  </button>
                  <button
                    onClick={async () => {
                      await deleteMissionRecord(m.id);
                      await loadList();
                    }}
                    className="text-zinc-500 hover:text-red-300 cursor-pointer ml-2"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Non-Destructive Mission Replay Scrubber + Telemetry Chart */}
        <section className="border border-white/12 bg-black/45 p-3 flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <h3 className="font-mono text-[10px] uppercase tracking-[0.14em] text-white">
              Non-Destructive Replay & Report
            </h3>
            {replayRecord && (
              <button
                onClick={() => setReplayRecord(null)}
                className="font-mono text-[8px] text-orange-300 underline cursor-pointer"
              >
                Live Trace
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 font-mono text-[9px]">
            <button
              onClick={() => setPlaying(!playing)}
              disabled={activeTrace.length < 2}
              className="hud-btn p-1.5 cursor-pointer"
            >
              {playing ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3 fill-current" />}
            </button>
            <input
              type="range"
              min={0}
              max={Math.max(0, activeTrace.length - 1)}
              value={cursor}
              onChange={(e) => setCursor(Number(e.target.value))}
              className="flex-1 accent-cyan-400 cursor-pointer"
            />
            <span className="text-zinc-300 w-16 text-right">
              {replay.currentTimeSec.toFixed(0)} / {replay.durationSec.toFixed(0)}s
            </span>
          </div>

          {/* Inline SVG Speed & Battery Curve */}
          <svg viewBox="0 0 320 80" className="w-full h-20 bg-black/50 border border-white/10">
            {activeTrace.length >= 2 && (
              <>
                <polyline
                  fill="none"
                  stroke="#22d3ee"
                  strokeWidth="1.5"
                  points={activeTrace
                    .map((s, i) => {
                      const x = (i / (activeTrace.length - 1)) * 316 + 2;
                      const y = 76 - Math.min(1, s.speed / 4.5) * 68;
                      return `${x},${y}`;
                    })
                    .join(' ')}
                />
                <polyline
                  fill="none"
                  stroke="#f97316"
                  strokeWidth="1.3"
                  points={activeTrace
                    .map((s, i) => {
                      const x = (i / (activeTrace.length - 1)) * 316 + 2;
                      const y = 76 - (s.battery / 100) * 68;
                      return `${x},${y}`;
                    })
                    .join(' ')}
                />
                <line
                  x1={(cursor / Math.max(1, activeTrace.length - 1)) * 316 + 2}
                  y1={2}
                  x2={(cursor / Math.max(1, activeTrace.length - 1)) * 316 + 2}
                  y2={78}
                  stroke="#fff"
                  strokeDasharray="2 2"
                />
              </>
            )}
          </svg>

          <div className="grid grid-cols-3 gap-2 font-mono text-[9px] text-zinc-300">
            <span>Dist: <b className="text-white">{report.distanceM.toFixed(1)}m</b></span>
            <span>Min Batt: <b className="text-orange-300">{report.minBatteryPct.toFixed(1)}%</b></span>
            <span>Replans: <b className="text-cyan-300">{report.replanCount}</b></span>
          </div>
        </section>
      </div>
    </div>
  );
}

export function AcademyTab() {
  const telemetry = useSimStore((s) => s.telemetry);
  const replanCount = useSimStore((s) => s.replanCount);
  const samples = useSimStore((s) => s.samplesCollected);
  const navStatus = useSimStore((s) => s.navStatus);
  const algo = useWorkspaceStore((s) => s.selectedAlgorithm);
  const seed = useWorkspaceStore((s) => s.navSeed);

  const [tierFilter, setTierFilter] = useState<'ALL' | DifficultyTier>('ALL');
  const [expTitle, setExpTitle] = useState('Soil Weight vs. Slip Study');
  const [expObs, setExpObs] = useState('');
  const [experiments, setExperiments] = useState<SavedExperimentRecord[]>([]);

  useEffect(() => {
    void listExperimentRecords().then(setExperiments);
  }, []);

  const visibleModules =
    tierFilter === 'ALL' ? ACADEMY_MODULES : ACADEMY_MODULES.filter((m) => m.tier === tierFilter);

  const saveExp = async () => {
    const rec = buildExperimentRecord({
      title: expTitle,
      algorithm: algo,
      seed,
      datasetId: 'procedural-jezero-default',
      independentVar: 'soil / slope cost weight',
      dependentVar: 'distance, slip, VO drift',
      params: { seed, algo },
      results: {
        distanceM: Number(telemetry.distanceTraveled.toFixed(2)),
        voDriftM: Number(telemetry.voDriftM.toFixed(2)),
        batteryPct: Number(telemetry.batteryPct.toFixed(1)),
        replanCount,
      },
      observations: expObs || 'Saved live from ATLAS Research Centre.',
    });
    await saveExperimentRecord(rec);
    setExperiments(await listExperimentRecords());
    setExpObs('');
  };

  return (
    <div className="flex flex-col gap-4 text-xs">
      {/* Challenges Rubric Grid */}
      <section className="border border-white/12 bg-black/45 p-3">
        <h3 className="font-mono text-[10px] uppercase tracking-[0.14em] text-white flex items-center gap-1.5 mb-2">
          <GraduationCap className="w-3.5 h-3.5 text-orange-400" /> Live Engineering Challenges
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 font-mono text-[9px]">
          {ACADEMY_CHALLENGES.map((ch) => {
            const ev = ch.evaluate({
              distanceM: telemetry.distanceTraveled,
              replanCount,
              samplesCount: samples.length,
              batteryPct: telemetry.batteryPct,
              voDriftM: telemetry.voDriftM,
              exploredPct: telemetry.exploredPct,
              navStatus,
            });
            return (
              <div
                key={ch.id}
                className={`border p-2 flex flex-col gap-1 ${
                  ev.passed ? 'border-emerald-500/70 bg-emerald-500/12' : 'border-white/10 bg-black/50'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-white font-semibold truncate">{ch.title}</span>
                  {ev.passed ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  ) : (
                    <span className="text-[8px] text-zinc-500">{ch.tier}</span>
                  )}
                </div>
                <span className="text-zinc-400 leading-snug">{ch.criteriaText}</span>
                <span className={ev.passed ? 'text-emerald-300' : 'text-cyan-300'}>{ev.progressLabel}</span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Curriculum Modules */}
      <section className="border border-white/12 bg-black/45 p-3 flex flex-col gap-2">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <h3 className="font-mono text-[10px] uppercase tracking-[0.14em] text-white">
            7-Discipline Learning Modules
          </h3>
          <div className="flex flex-wrap gap-1">
            {(['ALL', 'BEGINNER', 'INTERMEDIATE', 'ADVANCED'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTierFilter(t)}
                className={`px-2 py-0.5 font-mono text-[8px] uppercase cursor-pointer border ${
                  tierFilter === t ? 'hud-btn-active' : 'hud-btn text-zinc-400'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {visibleModules.map((m) => (
            <div key={m.id} className="border border-white/10 bg-black/55 p-2.5 flex flex-col gap-1 font-mono text-[9px]">
              <div className="flex items-center justify-between">
                <span className="text-white font-semibold">{m.title}</span>
                <span className="text-orange-300 text-[8px]">{m.discipline}</span>
              </div>
              <p className="text-zinc-300 leading-snug">{m.objective}</p>
              <p className="text-zinc-500 leading-snug">Task: {m.instructions}</p>
              <p className="text-amber-300/80 text-[8px] leading-snug">Limit: {m.limitations}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Reproducible Experiment Logger */}
      <section className="border border-white/12 bg-black/45 p-3 flex flex-col gap-2 font-mono text-[9px]">
        <h3 className="text-[10px] uppercase tracking-[0.14em] text-white">
          Reproducible Research Experiment Log ({experiments.length})
        </h3>
        <div className="flex flex-wrap gap-2">
          <input
            value={expTitle}
            onChange={(e) => setExpTitle(e.target.value)}
            className="flex-1 min-w-[160px] bg-black/70 border border-white/15 px-2 py-1 text-white"
            placeholder="Experiment title"
          />
          <input
            value={expObs}
            onChange={(e) => setExpObs(e.target.value)}
            className="flex-1 min-w-[160px] bg-black/70 border border-white/15 px-2 py-1 text-white"
            placeholder="Observations"
          />
          <button
            onClick={saveExp}
            className="hud-btn border-cyan-400/60 text-cyan-200 px-3 py-1 uppercase cursor-pointer"
          >
            Save Snapshot
          </button>
        </div>
      </section>
    </div>
  );
}
