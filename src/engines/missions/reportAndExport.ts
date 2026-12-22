import type { MissionTraceEntry, ScienceSample, SoilType } from '../../sim/types';
import type { PlannerAlgorithm } from '../navigation/types';
import type { MissionReport, SavedMissionRecord } from './missionTypes';

/**
 * Builds a structured mission completion report from recorded telemetry & events.
 */
export function generateMissionReport(input: {
  name: string;
  objective: string;
  algorithm: PlannerAlgorithm;
  completionStatus: SavedMissionRecord['completionStatus'];
  distanceM: number;
  replanCount: number;
  terrainEncountered: SoilType[];
  samples: ScienceSample[];
  warningsCount: number;
  trace: MissionTraceEntry[];
}): MissionReport {
  const trace = input.trace;
  const durationSec = trace.length >= 2 ? trace[trace.length - 1].t - trace[0].t : 0;
  let speedSum = 0;
  let minBatt = 100;
  for (const s of trace) {
    speedSum += s.speed;
    if (s.battery < minBatt) minBatt = s.battery;
  }
  const avgSpeedMs = trace.length > 0 ? speedSum / trace.length : 0;
  // Estimate energy expended relative to ~430 Wh buffer capacity
  const estimatedEnergyWh = Math.max(0, ((100 - minBatt) / 100) * 430);

  return {
    missionName: input.name,
    objective: input.objective,
    completionStatus: input.completionStatus,
    durationSec,
    distanceM: input.distanceM,
    algorithm: input.algorithm,
    terrainEncountered: Array.from(new Set(input.terrainEncountered)),
    estimatedEnergyWh,
    replanCount: input.replanCount,
    scienceInvestigations: input.samples,
    warningsCount: input.warningsCount,
    avgSpeedMs,
    minBatteryPct: minBatt,
    generatedAtIso: new Date().toISOString(),
  };
}

/**
 * Exports mission telemetry as CSV with explicit unit headers.
 */
export function traceToCsv(trace: MissionTraceEntry[]): string {
  const header = 'time_s,pos_x_m,pos_y_m,pos_z_m,heading_deg,speed_ms,battery_pct,status';
  const rows = trace.map(
    (s) =>
      `${s.t.toFixed(2)},${s.x.toFixed(3)},${s.y.toFixed(3)},${s.z.toFixed(3)},${s.headingDeg.toFixed(1)},${s.speed.toFixed(3)},${s.battery.toFixed(2)},"${s.status}"`
  );
  return [header, ...rows].join('\n');
}

export function triggerDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
