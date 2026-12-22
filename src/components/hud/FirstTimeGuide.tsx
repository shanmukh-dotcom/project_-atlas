import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { ChevronRight, X } from 'lucide-react';
import { useSimStore } from '../../store/useSimStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';

const STORAGE_KEY = 'atlas_guide_seen_v1';

interface GuideStep {
  id: string;
  selector: string;
  title: string;
  body: string;
  placement: 'bottom' | 'top' | 'left' | 'right';
}

const GUIDE_STEPS: GuideStep[] = [
  {
    id: 'camera',
    selector: '[data-guide="camera"]',
    title: 'Camera Views',
    body: 'Switch between Orbit, Chase, Cinematic (default), and first-person Navcam anytime.',
    placement: 'bottom',
  },
  {
    id: 'map',
    selector: '[data-guide="map"]',
    title: 'Terrain Map & Navigation',
    body: 'Click anywhere on the map or Mars surface to pick a destination — the camera automatically switches to Chase view.',
    placement: 'right',
  },
  {
    id: 'rover-cam',
    selector: '[data-guide="rover-cam"]',
    title: 'Rover Cam (Simulated)',
    body: 'Toggle Mono, Detect, Segment, and Depth mastcam feeds — computed directly from 3D geometry (no ML).',
    placement: 'left',
  },
  {
    id: 'actions',
    selector: '[data-guide="actions"]',
    title: 'Drive & Obstacle Controls',
    body: 'Switch Waypoint or Place Rock tools, drop + Rock on Route to watch live A* replanning, or drive manually with WASD.',
    placement: 'top',
  },
  {
    id: 'centre',
    selector: '[data-guide="centre"]',
    title: 'Research & Mission Centre',
    body: 'Open 8 engineering modules: Terrain Science, 6-wheel Physics, 5-Planner Nav Lab, 3D LiDAR, WebGPU ONNX AI Lab, Environment, Missions & Academy.',
    placement: 'bottom',
  },
  {
    id: 'lab',
    selector: '[data-guide="lab"]',
    title: 'Mars Engineering Lab',
    body: 'Adjust Sol time, dust storms, time scale, AutoNav Local fog-of-war, or replay this guide anytime.',
    placement: 'bottom',
  },
];

function computeDurationMs(text: string): number {
  return Math.min(5000, Math.max(3000, 1450 + text.length * 32));
}

function readSeen(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return true;
  }
}

function writeSeen(): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, '1');
  } catch {
    // Ignore storage quota/privacy mode failures
  }
}

interface Rect {
  top: number;
  left: number;
  width: number;
  height: number;
}

/**
 * First-time guided pop-up bubble tour.
 * Automatically steps through each HUD control section (3s–5s per bubble based on content length),
 * persists completion in localStorage, and leaves returning users' views 100% untouched.
 */
export function FirstTimeGuide() {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [targetRect, setTargetRect] = useState<Rect | null>(null);
  const [progress, setProgress] = useState(0);

  const rehearsalPhase = useSimStore((s) => s.rehearsalPhase);
  const isCentreOpen = useWorkspaceStore((s) => s.isOpen);

  const finish = useCallback(() => {
    writeSeen();
    setActiveIndex(null);
    setTargetRect(null);
  }, []);

  // Trigger once for first-time users after initial scene settles
  useEffect(() => {
    if (readSeen()) return;
    const t = window.setTimeout(() => {
      if (useSimStore.getState().rehearsalPhase === 'idle' && !useWorkspaceStore.getState().isOpen) {
        setActiveIndex(0);
      }
    }, 1400);
    return () => window.clearTimeout(t);
  }, []);

  // Listen for manual replay from inside the Lab drawer
  useEffect(() => {
    const onReplay = () => {
      useSimStore.getState().setShowControlsDrawer(false);
      setActiveIndex(0);
    };
    window.addEventListener('atlas:replay-guide', onReplay);
    return () => window.removeEventListener('atlas:replay-guide', onReplay);
  }, []);

  // Close cleanly if user launches Rehearsal or opens Centre modal
  useEffect(() => {
    if (activeIndex !== null && (rehearsalPhase !== 'idle' || isCentreOpen)) {
      finish();
    }
  }, [activeIndex, rehearsalPhase, isCentreOpen, finish]);

  // Escape dismisses guide
  useEffect(() => {
    if (activeIndex === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeIndex, finish]);

  // Locate target bounding rect whenever step or viewport changes
  useLayoutEffect(() => {
    if (activeIndex === null) return;
    const step = GUIDE_STEPS[activeIndex];
    const measure = () => {
      const el = document.querySelector(step.selector);
      if (!el) {
        setTargetRect(null);
        return;
      }
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) {
        setTargetRect(null);
        return;
      }
      setTargetRect({ top: r.top, left: r.left, width: r.width, height: r.height });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [activeIndex]);

  // Auto-advance timer (3s–5s scaled to content length) + smooth progress bar
  useEffect(() => {
    if (activeIndex === null) return;
    const step = GUIDE_STEPS[activeIndex];
    const durationMs = computeDurationMs(step.body);
    const startedAt = performance.now();
    setProgress(0);

    const tick = window.setInterval(() => {
      const pct = Math.min(100, ((performance.now() - startedAt) / durationMs) * 100);
      setProgress(pct);
    }, 50);

    const advance = window.setTimeout(() => {
      if (activeIndex >= GUIDE_STEPS.length - 1) {
        finish();
      } else {
        setActiveIndex(activeIndex + 1);
      }
    }, durationMs);

    return () => {
      window.clearInterval(tick);
      window.clearTimeout(advance);
    };
  }, [activeIndex, finish]);

  if (activeIndex === null) return null;
  const step = GUIDE_STEPS[activeIndex];
  const durationSec = (computeDurationMs(step.body) / 1000).toFixed(1);

  const bubbleW = Math.min(296, window.innerWidth - 24);
  const gap = 12;
  let style: React.CSSProperties = {
    left: '50%',
    bottom: 84,
    transform: 'translateX(-50%)',
    width: bubbleW,
  };

  if (targetRect) {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let top = targetRect.top;
    let left = targetRect.left;

    if (step.placement === 'bottom') {
      top = targetRect.top + targetRect.height + gap;
      left = targetRect.left + targetRect.width / 2 - bubbleW / 2;
    } else if (step.placement === 'top') {
      top = Math.max(16, targetRect.top - 134 - gap);
      left = targetRect.left + targetRect.width / 2 - bubbleW / 2;
    } else if (step.placement === 'right') {
      top = targetRect.top + targetRect.height / 2 - 58;
      left = targetRect.left + targetRect.width + gap;
    } else {
      top = targetRect.top + targetRect.height / 2 - 58;
      left = targetRect.left - bubbleW - gap;
    }

    // Clamp cleanly inside viewport margins
    left = Math.max(12, Math.min(vw - bubbleW - 12, left));
    top = Math.max(54, Math.min(vh - 150, top));
    style = { top, left, width: bubbleW };
  }

  return (
    <div className="fixed inset-0 z-40 pointer-events-none">
      {/* Subtle non-blocking highlight ring around the active control section */}
      {targetRect && (
        <div
          className="fixed border border-cyan-400/90 transition-all duration-300 ease-out"
          style={{
            top: targetRect.top - 3,
            left: targetRect.left - 3,
            width: targetRect.width + 6,
            height: targetRect.height + 6,
            boxShadow: '0 0 0 1px rgba(249,115,22,0.5), 0 0 22px rgba(34,211,238,0.35)',
          }}
        />
      )}

      {/* Sleek translucent mission-control popup bubble */}
      <div
        role="dialog"
        aria-label={`ATLAS Guide: ${step.title}`}
        className="pointer-events-auto fixed hud-panel-strong border border-cyan-400/60 shadow-2xl overflow-hidden transition-all duration-300 ease-out"
        style={style}
      >
        <div className="flex items-center justify-between px-3 py-1.5 border-b border-white/12 bg-black/75">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[9px] px-1.5 py-px bg-orange-500/20 border border-orange-400/60 text-orange-300">
              {activeIndex + 1}/{GUIDE_STEPS.length}
            </span>
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-white font-semibold">
              {step.title}
            </span>
          </div>
          <button
            onClick={finish}
            className="text-zinc-400 hover:text-white cursor-pointer p-0.5"
            aria-label="Skip guide"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="px-3 py-2.5 text-[11px] leading-relaxed text-zinc-200 bg-[#08090d]/90">
          {step.body}
          <div className="flex items-center justify-between mt-2.5 pt-2 border-t border-white/10 font-mono text-[9px]">
            <button
              onClick={finish}
              className="text-zinc-400 hover:text-white uppercase tracking-wider cursor-pointer"
            >
              Skip Tour
            </button>
            <div className="flex items-center gap-2">
              <span className="text-zinc-500">{durationSec}s</span>
              <button
                onClick={() =>
                  activeIndex >= GUIDE_STEPS.length - 1 ? finish() : setActiveIndex(activeIndex + 1)
                }
                className="px-2 py-0.5 bg-cyan-400 text-black font-semibold uppercase tracking-wider flex items-center gap-0.5 cursor-pointer hover:bg-cyan-300"
              >
                {activeIndex >= GUIDE_STEPS.length - 1 ? 'Done' : 'Next'}
                {activeIndex < GUIDE_STEPS.length - 1 && <ChevronRight className="w-3 h-3" />}
              </button>
            </div>
          </div>
        </div>

        {/* Auto-advance countdown bar */}
        <div className="h-[2px] w-full bg-white/10">
          <div
            className="h-full bg-gradient-to-r from-cyan-400 to-orange-400 transition-[width] duration-75"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>
    </div>
  );
}
