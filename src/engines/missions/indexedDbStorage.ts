import type { SavedMissionRecord } from './missionTypes';

const DB_NAME = 'atlas_missions_db';
const DB_VERSION = 1;
const STORE_MISSIONS = 'missions';
const STORE_EXPERIMENTS = 'experiments';

export interface SavedExperimentRecord {
  id: string;
  title: string;
  createdAtIso: string;
  algorithm: string;
  seed: number;
  datasetId: string;
  independentVar: string;
  dependentVar: string;
  paramsJson: string;
  resultsJson: string;
  observations: string;
}

// Graceful in-memory fallback when IndexedDB is unavailable (e.g., private mode / Node tests)
const memoryMissions = new Map<string, SavedMissionRecord>();
const memoryExperiments = new Map<string, SavedExperimentRecord>();

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_MISSIONS)) {
        db.createObjectStore(STORE_MISSIONS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_EXPERIMENTS)) {
        db.createObjectStore(STORE_EXPERIMENTS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'));
  });
}

export function validateMissionRecord(rec: unknown): rec is SavedMissionRecord {
  if (!rec || typeof rec !== 'object') return false;
  const r = rec as Partial<SavedMissionRecord>;
  return (
    typeof r.id === 'string' &&
    typeof r.name === 'string' &&
    typeof r.distanceM === 'number' &&
    Array.isArray(r.trace)
  );
}

export async function saveMissionRecord(record: SavedMissionRecord): Promise<void> {
  if (!validateMissionRecord(record)) {
    throw new Error('Invalid mission record schema.');
  }
  if (!hasIndexedDb()) {
    memoryMissions.set(record.id, record);
    return;
  }
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_MISSIONS, 'readwrite');
    tx.objectStore(STORE_MISSIONS).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function listMissionRecords(): Promise<SavedMissionRecord[]> {
  if (!hasIndexedDb()) {
    return Array.from(memoryMissions.values()).sort((a, b) =>
      b.createdAtIso.localeCompare(a.createdAtIso)
    );
  }
  const db = await openDb();
  const rows = await new Promise<SavedMissionRecord[]>((resolve, reject) => {
    const tx = db.transaction(STORE_MISSIONS, 'readonly');
    const req = tx.objectStore(STORE_MISSIONS).getAll();
    req.onsuccess = () => resolve((req.result as SavedMissionRecord[]).filter(validateMissionRecord));
    req.onerror = () => reject(req.error);
  });
  db.close();
  return rows.sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
}

export async function deleteMissionRecord(id: string): Promise<void> {
  if (!hasIndexedDb()) {
    memoryMissions.delete(id);
    return;
  }
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_MISSIONS, 'readwrite');
    tx.objectStore(STORE_MISSIONS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function saveExperimentRecord(rec: SavedExperimentRecord): Promise<void> {
  if (!hasIndexedDb()) {
    memoryExperiments.set(rec.id, rec);
    return;
  }
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_EXPERIMENTS, 'readwrite');
    tx.objectStore(STORE_EXPERIMENTS).put(rec);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function listExperimentRecords(): Promise<SavedExperimentRecord[]> {
  if (!hasIndexedDb()) {
    return Array.from(memoryExperiments.values()).sort((a, b) =>
      b.createdAtIso.localeCompare(a.createdAtIso)
    );
  }
  const db = await openDb();
  const rows = await new Promise<SavedExperimentRecord[]>((resolve, reject) => {
    const tx = db.transaction(STORE_EXPERIMENTS, 'readonly');
    const req = tx.objectStore(STORE_EXPERIMENTS).getAll();
    req.onsuccess = () => resolve(req.result as SavedExperimentRecord[]);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return rows.sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
}
