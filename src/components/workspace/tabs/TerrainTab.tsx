import { useRef, useState } from 'react';
import { RotateCcw, Upload } from 'lucide-react';
import { ingestDemFile } from '../../../engines/terrain/demIngestion';
import { GEOLOGY_METADATA } from '../../../engines/terrain/geologyClassifier';
import { evaluateTerrainHazard } from '../../../engines/terrain/hazardAnalyzer';
import { PROCEDURAL_DATASET_META, terrainDataManager } from '../../../engines/terrain/terrainDataManager';
import type { TerrainOverlayLayer } from '../../../engines/terrain/types';
import { sampleSlopeDeg } from '../../../sim/terrain';
import { useSimStore } from '../../../store/useSimStore';
import { useWorkspaceStore } from '../../../store/useWorkspaceStore';

const OVERLAY_OPTIONS: Array<{ id: TerrainOverlayLayer; label: string }> = [
  { id: 'none', label: 'Off' },
  { id: 'elevation', label: 'Elevation' },
  { id: 'slope', label: 'Slope' },
  { id: 'roughness', label: 'Roughness' },
  { id: 'geology', label: 'Geology' },
  { id: 'traversability', label: 'Travers.' },
  { id: 'hazard', label: 'Hazard' },
];

export function TerrainTab() {
  const fileRef = useRef<HTMLInputElement>(null);
  const layer = useWorkspaceStore((s) => s.terrainOverlayLayer);
  const setLayer = useWorkspaceStore((s) => s.setTerrainOverlayLayer);
  const bumpDataset = useWorkspaceStore((s) => s.bumpDatasetVersion);
  const telemetry = useSimStore((s) => s.telemetry);
  const rocks = useSimStore((s) => s.rocks);
  const markDtmLoaded = useSimStore((s) => s.markDtmLoaded);
  const pushAlert = useSimStore((s) => s.pushAlert);

  const [spanM, setSpanM] = useState(320);
  const [elevMin, setElevMin] = useState(-4);
  const [elevMax, setElevMax] = useState(28);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [thresholds, setThresholds] = useState(() => ({ ...terrainDataManager.getThresholds() }));

  const meta = terrainDataManager.getActiveMetadata();
  const datasets = terrainDataManager.listDatasets();
  const curSlope = sampleSlopeDeg(telemetry.x, telemetry.z);
  const hazard = evaluateTerrainHazard(
    telemetry.x,
    telemetry.z,
    curSlope,
    0.16,
    telemetry.soil,
    rocks,
    thresholds
  );

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const ds = await ingestDemFile(file, {
        name: file.name.replace(/\.[^.]+$/, ''),
        source: file.name,
        worldSpanXM: spanM,
        worldSpanZM: spanM,
        elevationMinM: elevMin,
        elevationMaxM: elevMax,
      });
      terrainDataManager.registerAndActivate(ds);
      bumpDataset();
      markDtmLoaded(`${ds.metadata.name} (${ds.metadata.width}×${ds.metadata.height})`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid DEM file.';
      setErrorMsg(msg);
      pushAlert('critical', msg);
    } finally {
      e.target.value = '';
    }
  };

  const handleResetProcedural = () => {
    terrainDataManager.activate(PROCEDURAL_DATASET_META.id);
    bumpDataset();
    markDtmLoaded('');
  };

  const updateThresh = (key: 'maxSlopeDeg' | 'cautionSlopeDeg' | 'maxRoughnessM', val: number) => {
    const next = { ...thresholds, [key]: val };
    setThresholds(next);
    terrainDataManager.setThresholds(next);
    bumpDataset();
  };

  return (
    <div className="flex flex-col gap-4 text-xs">
      {/* Scientific 3D Overlay Layer Switcher */}
      <section className="border border-white/12 bg-black/45 p-3">
        <div className="flex items-center justify-between mb-2">
          <h3 className="font-mono text-[10px] uppercase tracking-[0.14em] text-white">
            Optional 3D Scientific Terrain Overlays
          </h3>
          <span className="font-mono text-[9px] text-zinc-500">Default: Off (protects base Mars look)</span>
        </div>
        <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
          {OVERLAY_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              onClick={() => setLayer(opt.id)}
              className={`py-1.5 px-2 font-mono text-[9px] uppercase cursor-pointer border transition ${
                layer === opt.id ? 'hud-btn-cyan' : 'hud-btn text-zinc-300'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        {layer === 'geology' && (
          <div className="flex flex-wrap gap-3 mt-2.5 pt-2 border-t border-white/10 font-mono text-[9px]">
            {Object.entries(GEOLOGY_METADATA).map(([k, v]) => (
              <span key={k} className="flex items-center gap-1.5 text-zinc-300">
                <i className="w-2.5 h-2.5 inline-block" style={{ backgroundColor: v.colorHex }} />
                {v.label}
              </span>
            ))}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* DEM Ingestion & Dataset Manager */}
        <section className="border border-white/12 bg-black/45 p-3 flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <h3 className="font-mono text-[10px] uppercase tracking-[0.14em] text-white">
              DEM Dataset Manager (PNG / Uncompressed GeoTIFF)
            </h3>
            {terrainDataManager.isCustomDatasetActive() && (
              <button
                onClick={handleResetProcedural}
                className="hud-btn px-2 py-0.5 font-mono text-[9px] uppercase flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" /> Procedural
              </button>
            )}
          </div>

          <div className="border border-white/10 bg-black/50 p-2 font-mono text-[9px] grid grid-cols-2 gap-y-1 gap-x-2">
            <span className="text-zinc-500">Active</span>
            <span className="text-white text-right truncate">{meta.name}</span>
            <span className="text-zinc-500">Format / Grid</span>
            <span className="text-cyan-300 text-right">{meta.format} · {meta.width}×{meta.height}</span>
            <span className="text-zinc-500">Resolution</span>
            <span className="text-right text-white">{meta.resolutionMPerPx.toFixed(2)} m/px</span>
            <span className="text-zinc-500">Elev Bounds</span>
            <span className="text-right text-white">{meta.elevationMinM}m .. {meta.elevationMaxM}m</span>
          </div>

          <div className="grid grid-cols-3 gap-2 font-mono text-[9px]">
            <label className="flex flex-col gap-1 text-zinc-400">
              Span (m)
              <input
                type="number"
                value={spanM}
                onChange={(e) => setSpanM(Number(e.target.value))}
                className="bg-black/70 border border-white/15 px-1.5 py-1 text-white"
              />
            </label>
            <label className="flex flex-col gap-1 text-zinc-400">
              Elev Min (m)
              <input
                type="number"
                value={elevMin}
                onChange={(e) => setElevMin(Number(e.target.value))}
                className="bg-black/70 border border-white/15 px-1.5 py-1 text-white"
              />
            </label>
            <label className="flex flex-col gap-1 text-zinc-400">
              Elev Max (m)
              <input
                type="number"
                value={elevMax}
                onChange={(e) => setElevMax(Number(e.target.value))}
                className="bg-black/70 border border-white/15 px-1.5 py-1 text-white"
              />
            </label>
          </div>

          <input
            ref={fileRef}
            type="file"
            accept=".png,.webp,.jpg,.tif,.tiff,image/png,image/webp,image/tiff"
            className="hidden"
            onChange={handleUpload}
          />
          <button
            onClick={() => fileRef.current?.click()}
            className="hud-btn border-cyan-400/50 text-cyan-200 hover:bg-cyan-500/15 py-1.5 px-3 font-mono text-[10px] uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" /> Import DEM with Explicit Scale ({datasets.length} loaded)
          </button>

          {errorMsg && (
            <div className="font-mono text-[9px] text-red-300 border border-red-500/50 bg-red-950/60 px-2 py-1">
              {errorMsg}
            </div>
          )}
          <p className="font-mono text-[9px] text-zinc-500 leading-relaxed">
            Explicit scale metadata is required so raw pixel intensity is never misinterpreted as real elevation. Geological classes are morphological estimates (not spectral mineral confirmation).
          </p>
        </section>

        {/* Hazard Analyzer & Configurable Thresholds */}
        <section className="border border-white/12 bg-black/45 p-3 flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <h3 className="font-mono text-[10px] uppercase tracking-[0.14em] text-white">
              Live Rover-Cell Hazard Breakdown
            </h3>
            <span
              className={`font-mono text-[9px] px-1.5 py-0.5 border ${
                hazard.level === 'IMPASSABLE'
                  ? 'border-red-500 text-red-200 bg-red-500/20'
                  : hazard.level === 'HIGH'
                  ? 'border-orange-500 text-orange-200 bg-orange-500/20'
                  : hazard.level === 'CAUTION'
                  ? 'border-amber-400 text-amber-200 bg-amber-500/20'
                  : 'border-emerald-400 text-emerald-200 bg-emerald-500/20'
              }`}
            >
              {hazard.level} · {hazard.score}/100
            </span>
          </div>

          <div className="flex flex-col gap-1 font-mono text-[9px] bg-black/50 p-2 border border-white/10 min-h-[70px]">
            {hazard.factors.length === 0 ? (
              <span className="text-emerald-300">No elevated hazard factors detected at current cell.</span>
            ) : (
              hazard.factors.map((f, i) => (
                <div key={i} className="flex items-center justify-between gap-2">
                  <span className="text-zinc-300">{f.detail}</span>
                  <span className="text-orange-300 shrink-0">+{f.contribution}</span>
                </div>
              ))
            )}
          </div>

          <div className="flex flex-col gap-1.5 font-mono text-[9px]">
            <label className="flex items-center gap-2 text-zinc-300">
              <span className="w-28 shrink-0">Max Slope (°)</span>
              <input
                type="range"
                min={14}
                max={35}
                step={1}
                value={thresholds.maxSlopeDeg}
                onChange={(e) => updateThresh('maxSlopeDeg', Number(e.target.value))}
                className="flex-1 accent-orange-500 cursor-pointer"
              />
              <span className="w-8 text-right">{thresholds.maxSlopeDeg}°</span>
            </label>
            <label className="flex items-center gap-2 text-zinc-300">
              <span className="w-28 shrink-0">Caution Slope (°)</span>
              <input
                type="range"
                min={6}
                max={24}
                step={1}
                value={thresholds.cautionSlopeDeg}
                onChange={(e) => updateThresh('cautionSlopeDeg', Number(e.target.value))}
                className="flex-1 accent-amber-500 cursor-pointer"
              />
              <span className="w-8 text-right">{thresholds.cautionSlopeDeg}°</span>
            </label>
            <label className="flex items-center gap-2 text-zinc-300">
              <span className="w-28 shrink-0">Max Roughness (m)</span>
              <input
                type="range"
                min={0.15}
                max={1.2}
                step={0.05}
                value={thresholds.maxRoughnessM}
                onChange={(e) => updateThresh('maxRoughnessM', Number(e.target.value))}
                className="flex-1 accent-cyan-400 cursor-pointer"
              />
              <span className="w-8 text-right">{thresholds.maxRoughnessM.toFixed(2)}</span>
            </label>
          </div>
        </section>
      </div>
    </div>
  );
}
