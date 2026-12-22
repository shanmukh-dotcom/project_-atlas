import { describe, expect, it } from 'vitest';
import { listMissionRecords, saveMissionRecord, deleteMissionRecord } from './indexedDbStorage';
import { computeReplayFrame } from './replayEngine';
import { generateMissionReport, traceToCsv } from './reportAndExport';

const sampleTrace = [
  { t: 0, x: 0, y: 0, z: 0, headingDeg: 90, speed: 0, battery: 100, status: 'IDLE' as const },
  { t: 5, x: 10, y: 0.4, z: -2, headingDeg: 85, speed: 2.1, battery: 98.4, status: 'NAVIGATING' as const },
  { t: 10, x: 20, y: 0.9, z: -4, headingDeg: 82, speed: 0, battery: 96.8, status: 'ARRIVED' as const },
];

describe('Mission Operations & Replay System', () => {
  it('reconstructs replay frames cleanly without mutating source trace', () => {
    const f = computeReplayFrame(sampleTrace, [{ t: 4, kind: 'replan', label: 'Detour' }], 1, true, 2);
    expect(f.sample?.x).toBe(10);
    expect(f.durationSec).toBe(10);
    expect(f.activeEvents).toHaveLength(1);
    expect(sampleTrace[1].x).toBe(10);
  });

  it('generates structured mission report and documented unit-labeled CSV', () => {
    const rep = generateMissionReport({
      name: 'Jezero Scout',
      objective: 'Test replanning',
      algorithm: 'astar',
      completionStatus: 'COMPLETED',
      distanceM: 22.4,
      replanCount: 1,
      terrainEncountered: ['regolith', 'sand', 'regolith'],
      samples: [],
      warningsCount: 2,
      trace: sampleTrace,
    });
    expect(rep.terrainEncountered).toEqual(['regolith', 'sand']);
    expect(rep.durationSec).toBe(10);
    expect(rep.minBatteryPct).toBeCloseTo(96.8, 1);

    const csv = traceToCsv(sampleTrace);
    expect(csv.split('\n')[0]).toBe('time_s,pos_x_m,pos_y_m,pos_z_m,heading_deg,speed_ms,battery_pct,status');
    expect(csv.split('\n')).toHaveLength(4);
  });

  it('persists, lists, and deletes missions cleanly via storage fallback', async () => {
    await saveMissionRecord({
      id: 'm-test-1',
      name: 'Test Run',
      objective: 'Persist check',
      createdAtIso: new Date().toISOString(),
      algorithm: 'astar',
      durationSec: 10,
      distanceM: 22,
      replanCount: 1,
      samplesCount: 0,
      completionStatus: 'COMPLETED',
      energyConsumedWh: 12,
      terrainEncountered: ['bedrock'],
      warningsCount: 0,
      trace: sampleTrace,
      events: [],
      samples: [],
    });
    const list = await listMissionRecords();
    expect(list.some((r) => r.id === 'm-test-1')).toBe(true);
    await deleteMissionRecord('m-test-1');
    const after = await listMissionRecords();
    expect(after.some((r) => r.id === 'm-test-1')).toBe(false);
  });
});
