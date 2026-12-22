import { useEffect } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from 'lucide-react';
import { useSimStore } from '../../store/useSimStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';

/**
 * Handles keyboard driving (WASD / Arrow keys), Space pause, Escape rehearsal cancel,
 * and displays clean responsive on-screen controls when Manual mode is active.
 */
export function ManualPad() {
  const driveMode = useSimStore((s) => s.driveMode);
  const setControlInput = useSimStore((s) => s.setControlInput);

  useEffect(() => {
    const pressed = new Set<string>();

    const updateInput = () => {
      const fwd =
        (pressed.has('ArrowUp') || pressed.has('KeyW') ? 1 : 0) -
        (pressed.has('ArrowDown') || pressed.has('KeyS') ? 1 : 0);
      const turn =
        (pressed.has('ArrowLeft') || pressed.has('KeyA') ? 1 : 0) -
        (pressed.has('ArrowRight') || pressed.has('KeyD') ? 1 : 0);
      useSimStore.getState().setControlInput({ forward: fwd, turn });
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (useWorkspaceStore.getState().isOpen) return;
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }

      if (e.code === 'Escape') {
        const s = useSimStore.getState();
        if (s.rehearsalPhase !== 'idle') {
          s.stopRehearsal();
          return;
        }
        if (s.cameraMode === 'navcam') {
          s.setCameraMode('orbit');
          return;
        }
        if (s.showControlsDrawer) {
          s.setShowControlsDrawer(false);
        }
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        useSimStore.getState().togglePause();
        return;
      }

      if (
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(
          e.code
        )
      ) {
        if (useSimStore.getState().driveMode !== 'manual') {
          useSimStore.getState().setDriveMode('manual');
        }
        e.preventDefault();
        pressed.add(e.code);
        updateInput();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (pressed.delete(e.code)) {
        updateInput();
      }
    };

    const onBlur = () => {
      pressed.clear();
      useSimStore.getState().setControlInput({ forward: 0, turn: 0 });
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  if (driveMode !== 'manual') return null;

  const bindBtn = (forward: number, turn: number) => ({
    onPointerDown: () => setControlInput({ forward, turn }),
    onPointerUp: () => setControlInput({ forward: 0, turn: 0 }),
    onPointerLeave: () => setControlInput({ forward: 0, turn: 0 }),
    onPointerCancel: () => setControlInput({ forward: 0, turn: 0 }),
  });

  return (
    <div className="fixed bottom-20 md:bottom-24 right-4 z-30 hud-panel p-2 flex flex-col items-center gap-1 select-none touch-none">
      <span className="font-mono text-[8px] uppercase tracking-[0.14em] text-zinc-400 mb-0.5">
        Manual · WASD
      </span>
      <button
        {...bindBtn(1, 0)}
        className="w-10 h-10 hud-btn flex items-center justify-center active:bg-orange-500/40 cursor-pointer"
        aria-label="Drive Forward"
      >
        <ArrowUp className="w-4 h-4" />
      </button>
      <div className="flex items-center gap-1">
        <button
          {...bindBtn(0, 1)}
          className="w-10 h-10 hud-btn flex items-center justify-center active:bg-orange-500/40 cursor-pointer"
          aria-label="Turn Left"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <button
          {...bindBtn(-1, 0)}
          className="w-10 h-10 hud-btn flex items-center justify-center active:bg-orange-500/40 cursor-pointer"
          aria-label="Reverse"
        >
          <ArrowDown className="w-4 h-4" />
        </button>
        <button
          {...bindBtn(0, -1)}
          className="w-10 h-10 hud-btn flex items-center justify-center active:bg-orange-500/40 cursor-pointer"
          aria-label="Turn Right"
        >
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
