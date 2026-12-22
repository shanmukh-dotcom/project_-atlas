import { Square } from 'lucide-react';
import { useSimStore } from '../../store/useSimStore';

const TOTAL_SECONDS = 72;

function fmtTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

/**
 * 3-second countdown + 72-second choreographed live showcase overlay.
 * Includes Stop rehearsal and Escape hint without blocking the 3D scene.
 */
export function RehearsalOverlay() {
  const phase = useSimStore((s) => s.rehearsalPhase);
  const countdown = useSimStore((s) => s.rehearsalCountdown);
  const time = useSimStore((s) => s.rehearsalTime);
  const caption = useSimStore((s) => s.rehearsalCaption);
  const stopRehearsal = useSimStore((s) => s.stopRehearsal);

  if (phase === 'idle') return null;

  if (phase === 'countdown') {
    return (
      <div className="fixed inset-0 z-40 pointer-events-none flex flex-col items-center justify-center bg-black/28">
        <div className="font-mono text-[11px] tracking-[0.28em] uppercase text-orange-400 mb-2">
          ATLAS Rehearsal Sequence Starting
        </div>
        <div className="font-mono text-[104px] leading-none font-semibold text-white drop-shadow-[0_0_24px_rgba(249,115,22,0.45)]">
          {countdown}
        </div>
        <button
          onClick={stopRehearsal}
          className="pointer-events-auto mt-6 hud-panel px-4 py-1.5 font-mono text-[11px] uppercase tracking-[0.14em] text-zinc-200 hover:text-white hover:border-orange-400 flex items-center gap-2 cursor-pointer"
        >
          <Square className="w-3 h-3 fill-current" /> Stop rehearsal (Esc)
        </button>
      </div>
    );
  }

  const pct = Math.min(100, (time / TOTAL_SECONDS) * 100);

  return (
    <div className="fixed top-[58px] left-1/2 -translate-x-1/2 z-30 w-[min(92vw,540px)] pointer-events-auto">
      <div className="hud-panel-strong px-3 py-2 flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                phase === 'running' ? 'bg-orange-500 animate-pulse' : 'bg-emerald-400'
              }`}
            />
            <span className="font-mono text-[10px] tracking-[0.1em] text-white truncate">
              {caption}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="font-mono text-[10px] text-zinc-400">
              {fmtTime(time)} / 01:12
            </span>
            <button
              onClick={stopRehearsal}
              className="px-2 py-0.5 text-[9px] font-mono uppercase tracking-wider border border-orange-500/60 bg-orange-500/15 hover:bg-orange-500/30 text-orange-200 flex items-center gap-1 cursor-pointer"
            >
              <Square className="w-2.5 h-2.5 fill-current" />
              {phase === 'completed' ? 'Close' : 'Stop'}
            </button>
          </div>
        </div>
        <div className="h-[2px] w-full bg-white/15 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-orange-500 to-cyan-400 transition-[width] duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
    </div>
  );
}
