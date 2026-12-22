import { useEffect, useState } from 'react';
import { Camera, Maximize2, Minimize2, X } from 'lucide-react';
import { roverRuntime } from '../../sim/roverRuntime';
import type { DetectedBox, PerceptionMode } from '../../sim/types';
import { useSimStore } from '../../store/useSimStore';

const MODES: Array<{ id: PerceptionMode; label: string; short: string }> = [
  { id: 'mono', label: 'Mono', short: 'MONO' },
  { id: 'detection', label: 'Detect', short: 'DET' },
  { id: 'segmentation', label: 'Segment', short: 'SEG' },
  { id: 'depth', label: 'Depth', short: 'DPT' },
];

function BoundingBoxLayer({ boxes, compact }: { boxes: DetectedBox[]; compact?: boolean }) {
  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden">
      {boxes.map((b) => {
        const left = (b.screenX - b.width / 2) * 100;
        const top = (b.screenY - b.height / 2) * 100;
        const w = b.width * 100;
        const h = b.height * 100;
        const isCritical = b.hazard === 'CRITICAL';
        const stroke = isCritical ? '#f97316' : '#22d3ee';
        const labelBg = isCritical ? 'bg-orange-500/85 text-black' : 'bg-cyan-400/85 text-black';

        return (
          <div
            key={b.id}
            style={{
              left: `${left}%`,
              top: `${top}%`,
              width: `${w}%`,
              height: `${h}%`,
              borderColor: `${stroke}66`,
            }}
            className="absolute border"
          >
            {/* Sharp HUD corner brackets */}
            <span
              className="absolute -top-px -left-px w-2 h-2 border-t-2 border-l-2"
              style={{ borderColor: stroke }}
            />
            <span
              className="absolute -top-px -right-px w-2 h-2 border-t-2 border-r-2"
              style={{ borderColor: stroke }}
            />
            <span
              className="absolute -bottom-px -left-px w-2 h-2 border-b-2 border-l-2"
              style={{ borderColor: stroke }}
            />
            <span
              className="absolute -bottom-px -right-px w-2 h-2 border-b-2 border-r-2"
              style={{ borderColor: stroke }}
            />

            {/* Range + Class Tag */}
            <div
              className={`absolute -top-4 left-0 whitespace-nowrap font-mono font-semibold tracking-tight px-1 py-px ${labelBg} ${
                compact ? 'text-[8px] leading-none' : 'text-[10px] leading-tight'
              }`}
            >
              {compact ? `${b.distanceM.toFixed(1)}m` : `${b.hazard} · ${b.distanceM.toFixed(1)}m`}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ReticleOverlay({
  mode,
  compact,
  hideLegend,
}: {
  mode: PerceptionMode;
  compact?: boolean;
  hideLegend?: boolean;
}) {
  return (
    <div className="absolute inset-0 pointer-events-none">
      {/* Subtle center crosshair */}
      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 opacity-40">
        <div className="w-6 h-px bg-cyan-200" />
        <div className="h-6 w-px bg-cyan-200 absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2" />
      </div>

      {/* Subtle corner scanline vignette */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at center, transparent 58%, rgba(0,0,0,0.45) 100%)',
        }}
      />

      {/* Perception-specific legends (PiP renders inside bottom-left; full-screen renders in top-center bar) */}
      {!hideLegend && mode === 'segmentation' && (
        <div
          className={`absolute bottom-1.5 left-1.5 flex items-center gap-2 font-mono uppercase tracking-wider bg-black/75 border border-white/15 px-1.5 py-0.5 ${
            compact ? 'text-[7px]' : 'text-[9px]'
          }`}
        >
          <span className="flex items-center gap-1">
            <i className="w-1.5 h-1.5 bg-emerald-400 inline-block" /> Safe
          </span>
          <span className="flex items-center gap-1">
            <i className="w-1.5 h-1.5 bg-amber-400 inline-block" /> Slope/Sand
          </span>
          <span className="flex items-center gap-1">
            <i className="w-1.5 h-1.5 bg-red-500 inline-block" /> Hazard
          </span>
          <span className="flex items-center gap-1">
            <i className="w-1.5 h-1.5 bg-cyan-400 inline-block" /> Rock
          </span>
        </div>
      )}

      {!hideLegend && mode === 'depth' && (
        <div
          className={`absolute bottom-1.5 left-1.5 flex items-center gap-1.5 font-mono uppercase bg-black/75 border border-white/15 px-1.5 py-0.5 ${
            compact ? 'text-[7px]' : 'text-[9px]'
          }`}
        >
          <span className="text-cyan-100">1.5m</span>
          <span
            className={`${compact ? 'w-12 h-1.5' : 'w-20 h-2'} inline-block`}
            style={{
              background:
                'linear-gradient(90deg, #f0f9ff 0%, #22d3ee 32%, #0c628f 68%, #07070c 100%)',
            }}
          />
          <span className="text-zinc-400">48m</span>
        </div>
      )}
    </div>
  );
}

/**
 * Displays simulated Rover Navcam bounding boxes & HUD overlays
 * either full-screen (Navcam camera mode) or inside the floating PiP slot.
 */
export function NavcamHudOverlay() {
  const cameraMode = useSimStore((s) => s.cameraMode);
  const perceptionMode = useSimStore((s) => s.perceptionMode);
  const setPerceptionMode = useSimStore((s) => s.setPerceptionMode);
  const setCameraMode = useSimStore((s) => s.setCameraMode);
  const showNavcamPip = useSimStore((s) => s.showNavcamPip);
  const toggleNavcamPip = useSimStore((s) => s.toggleNavcamPip);
  const showControlsDrawer = useSimStore((s) => s.showControlsDrawer);
  const rehearsalPhase = useSimStore((s) => s.rehearsalPhase);

  const [boxes, setBoxes] = useState<DetectedBox[]>([]);

  // Poll projected detection boxes smoothly (~15 Hz) without triggering scene re-renders
  useEffect(() => {
    const id = window.setInterval(() => {
      setBoxes([...roverRuntime.detectedBoxes]);
    }, 66);
    return () => window.clearInterval(id);
  }, []);

  if (cameraMode === 'navcam') {
    const topOffset = rehearsalPhase === 'running' || rehearsalPhase === 'completed' ? 'top-[122px]' : 'top-16';
    return (
      <div className="fixed inset-0 pointer-events-none z-10">
        {perceptionMode === 'detection' && <BoundingBoxLayer boxes={boxes} />}
        <ReticleOverlay mode={perceptionMode} hideLegend />

        {/* Navcam top-center mode indicator, legend & explicit Simulated Perception badge */}
        <div className={`pointer-events-auto absolute ${topOffset} left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5`}>
          <div className="hud-panel flex items-center gap-2 px-3 py-1 font-mono text-[10px] tracking-[0.14em] uppercase whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
            <span>NAVCAM-L · {perceptionMode}</span>
            <span className="text-white/30">|</span>
            <span className="text-orange-400">SIMULATED · GEOMETRY ONLY (NO ML)</span>
          </div>

          <div className="flex items-center gap-1 hud-panel p-1">
            {MODES.map((m) => (
              <button
                key={m.id}
                onClick={() => setPerceptionMode(m.id)}
                className={`px-2.5 py-1 text-[10px] font-mono uppercase tracking-wider cursor-pointer transition ${
                  perceptionMode === m.id
                    ? 'hud-btn-cyan font-semibold'
                    : 'text-zinc-300 hover:bg-white/10 border border-transparent'
                }`}
              >
                {m.label}
              </button>
            ))}
            <button
              onClick={() => setCameraMode('orbit')}
              className="ml-1 px-2 py-1 text-[10px] font-mono uppercase text-zinc-300 hover:text-white hover:bg-white/10 flex items-center gap-1 cursor-pointer"
              title="Exit Navcam"
            >
              <Minimize2 className="w-3 h-3" /> Surface
            </button>
          </div>

          {/* Inline unobstructed legends for Segmentation & Depth */}
          {perceptionMode === 'segmentation' && (
            <div className="hud-panel flex items-center gap-3 px-2.5 py-1 font-mono text-[9px] uppercase tracking-wider">
              <span className="flex items-center gap-1">
                <i className="w-2 h-2 bg-emerald-400 inline-block" /> Safe Terrain
              </span>
              <span className="flex items-center gap-1">
                <i className="w-2 h-2 bg-amber-400 inline-block" /> Slope / Loose Sand
              </span>
              <span className="flex items-center gap-1">
                <i className="w-2 h-2 bg-red-500 inline-block" /> Hazard / Cliff
              </span>
              <span className="flex items-center gap-1">
                <i className="w-2 h-2 bg-cyan-400 inline-block" /> Rock Obstacle
              </span>
            </div>
          )}

          {perceptionMode === 'depth' && (
            <div className="hud-panel flex items-center gap-2 px-2.5 py-1 font-mono text-[9px] uppercase tracking-wider">
              <span className="text-cyan-100">NEAR 1.5m</span>
              <span
                className="w-28 h-2 inline-block"
                style={{
                  background:
                    'linear-gradient(90deg, #f0f9ff 0%, #22d3ee 32%, #0c628f 68%, #07070c 100%)',
                }}
              />
              <span className="text-zinc-400">FAR 48m</span>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (!showNavcamPip) return null;

  // Keep corner PiP unobstructed when Lab drawer opens on desktop
  const pipVisibility = showControlsDrawer
    ? 'hidden lg:flex right-[338px]'
    : 'hidden md:flex right-4';

  return (
    <div
      data-guide="rover-cam"
      className={`${pipVisibility} flex-col fixed top-[62px] z-20 w-[268px] border border-white/18 shadow-2xl overflow-hidden pointer-events-auto bg-transparent`}
    >
      {/* Compact Header (only header & footer use translucent backdrop, keeping aperture 100% transparent to WebGL scissor!) */}
      <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-white/14 bg-black/82 backdrop-blur-md">
        <div className="flex items-center gap-1.5">
          <Camera className="w-3 h-3 text-cyan-400" />
          <span className="font-mono text-[10px] tracking-[0.12em] uppercase text-white font-medium">
            Rover Cam
          </span>
          <span className="font-mono text-[8px] px-1 py-px bg-orange-500/20 text-orange-300 border border-orange-500/40 tracking-wider uppercase">
            SIM
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => setCameraMode('navcam')}
            className="p-0.5 text-zinc-400 hover:text-white cursor-pointer"
            title="Expand Navcam full screen"
          >
            <Maximize2 className="w-3 h-3" />
          </button>
          <button
            onClick={toggleNavcamPip}
            className="p-0.5 text-zinc-400 hover:text-white cursor-pointer"
            title="Hide Rover Cam"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Live WebGL Scissor Aperture (strictly transparent — zero backdrop blur or dark fill!) */}
      <div id="navcam-pip-viewport" className="relative w-full h-[150px] bg-transparent pointer-events-none">
        {perceptionMode === 'detection' && <BoundingBoxLayer boxes={boxes} compact />}
        <ReticleOverlay mode={perceptionMode} compact />
        <div className="absolute top-1.5 right-1.5 font-mono text-[8px] uppercase tracking-wider px-1 py-px bg-black/75 border border-white/15 text-cyan-200">
          {boxes.length} OBJ · NO ML
        </div>
      </div>

      {/* Perception Mode Switcher */}
      <div className="grid grid-cols-4 border-t border-white/14 bg-black/85 backdrop-blur-md">
        {MODES.map((m) => (
          <button
            key={m.id}
            onClick={() => setPerceptionMode(m.id)}
            className={`py-1 font-mono text-[9px] uppercase tracking-wider cursor-pointer transition border-r last:border-r-0 border-white/10 ${
              perceptionMode === m.id
                ? 'bg-cyan-400/20 text-cyan-200 font-semibold'
                : 'text-zinc-400 hover:text-white hover:bg-white/5'
            }`}
          >
            {m.short}
          </button>
        ))}
      </div>
    </div>
  );
}
