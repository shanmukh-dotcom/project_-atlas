import { clamp } from '../../sim/noise';
import type { MissionTraceEntry } from '../../sim/types';
import type { MissionEventMarker } from './missionTypes';

export interface ReplayState {
  playing: boolean;
  speed: 0.5 | 1 | 2 | 4;
  cursorIndex: number;
  currentTimeSec: number;
  durationSec: number;
  sample: MissionTraceEntry | null;
  activeEvents: MissionEventMarker[];
}

/**
 * Pure non-destructive mission replay engine.
 * Reconstructs telemetry snapshots from a recorded trace without ever mutating
 * live rover physics or current mission state.
 */
export function computeReplayFrame(
  trace: MissionTraceEntry[],
  events: MissionEventMarker[],
  cursorIndex: number,
  playing: boolean,
  speed: 0.5 | 1 | 2 | 4
): ReplayState {
  if (trace.length === 0) {
    return {
      playing: false,
      speed,
      cursorIndex: 0,
      currentTimeSec: 0,
      durationSec: 0,
      sample: null,
      activeEvents: [],
    };
  }
  const idx = clamp(Math.floor(cursorIndex), 0, trace.length - 1);
  const sample = trace[idx];
  const t0 = trace[0].t;
  const durationSec = Math.max(0, trace[trace.length - 1].t - t0);
  const curRel = sample.t - t0;
  const activeEvents = events.filter((e) => e.t <= sample.t);
  return {
    playing,
    speed,
    cursorIndex: idx,
    currentTimeSec: curRel,
    durationSec,
    sample,
    activeEvents,
  };
}
