import { invalidateTerrainGrid } from '../../sim/astar';
import { PLAYABLE_HALF, sampleHeight, setDtmHeightmap, WORLD_SIZE } from '../../sim/terrain';
import type { RockObstacle } from '../../sim/types';
import { estimateGeologicalClass } from './geologyClassifier';
import { DEFAULT_HAZARD_THRESHOLDS, evaluateTerrainHazard } from './hazardAnalyzer';
import { buildTerrainAnalysisGrid } from './terrainAnalysis';
import type { DemDataset, DemMetadata, HazardThresholds, TerrainAnalysisGrid } from './types';

export const PROCEDURAL_DATASET_META: DemMetadata = {
  id: 'procedural-jezero-default',
  name: 'Jezero-Inspired Procedural Basin',
  source: 'ATLAS procedural noise + 7 synthetic craters',
  format: 'procedural',
  width: 216,
  height: 216,
  worldSpanXM: WORLD_SIZE,
  worldSpanZM: WORLD_SIZE,
  elevationMinM: -3.6,
  elevationMaxM: 49.0,
  resolutionMPerPx: WORLD_SIZE / 216,
  crs: 'Local Cartesian Mars Frame (+Y Up, +Z North-Ref)',
  notes: 'Synthetic Jezero-inspired relief — NOT measured HiRISE telemetry.',
};

/**
 * Modular terrain dataset registry & analysis cache.
 * Allows switching between the protected default procedural basin and user-loaded DEMs
 * without mutating or destroying the original environment.
 */
class TerrainDataManager {
  private datasets = new Map<string, DemDataset>();
  private activeId: string = PROCEDURAL_DATASET_META.id;
  private cachedAnalysis: TerrainAnalysisGrid | null = null;
  private thresholds: HazardThresholds = { ...DEFAULT_HAZARD_THRESHOLDS };

  getActiveMetadata(): DemMetadata {
    if (this.activeId === PROCEDURAL_DATASET_META.id) return PROCEDURAL_DATASET_META;
    return this.datasets.get(this.activeId)?.metadata ?? PROCEDURAL_DATASET_META;
  }

  listDatasets(): DemMetadata[] {
    return [PROCEDURAL_DATASET_META, ...Array.from(this.datasets.values()).map((d) => d.metadata)];
  }

  isCustomDatasetActive(): boolean {
    return this.activeId !== PROCEDURAL_DATASET_META.id;
  }

  getThresholds(): HazardThresholds {
    return this.thresholds;
  }

  setThresholds(patch: Partial<HazardThresholds>): void {
    this.thresholds = { ...this.thresholds, ...patch };
    this.cachedAnalysis = null;
  }

  registerAndActivate(dataset: DemDataset): void {
    this.datasets.set(dataset.metadata.id, dataset);
    this.activate(dataset.metadata.id);
  }

  activate(id: string): boolean {
    if (id === PROCEDURAL_DATASET_META.id) {
      this.activeId = id;
      setDtmHeightmap(new Float32Array(0), 0, 0, 0);
      // Restore procedural branch cleanly by passing null via helper below
      resetProceduralHeightmapHook();
      invalidateTerrainGrid();
      this.cachedAnalysis = null;
      return true;
    }
    const found = this.datasets.get(id);
    if (!found) return false;
    this.activeId = id;
    const span = found.metadata.elevationMaxM - found.metadata.elevationMinM;
    setDtmHeightmap(found.elevations, found.metadata.width, found.metadata.height, span);
    invalidateTerrainGrid();
    this.cachedAnalysis = null;
    return true;
  }

  invalidateCache(): void {
    this.cachedAnalysis = null;
  }

  getAnalysisGrid(rocks: RockObstacle[] = [], res = 73): TerrainAnalysisGrid {
    if (this.cachedAnalysis && this.cachedAnalysis.res === res) {
      return this.cachedAnalysis;
    }
    const isCustom = this.isCustomDatasetActive();
    this.cachedAnalysis = buildTerrainAnalysisGrid({
      res,
      halfSpanM: PLAYABLE_HALF,
      sampleHeightFn: sampleHeight,
      classifyGeologyFn: (x, z, slopeDeg, roughM) =>
        estimateGeologicalClass(x, z, slopeDeg, roughM, isCustom),
      computeHazardFn: (x, z, slopeDeg, roughM, geo) =>
        evaluateTerrainHazard(x, z, slopeDeg, roughM, geo, rocks, this.thresholds).score,
    });
    return this.cachedAnalysis;
  }
}

let resetHook: (() => void) | null = null;
export function registerProceduralResetHook(fn: () => void): void {
  resetHook = fn;
}
function resetProceduralHeightmapHook(): void {
  resetHook?.();
}

export const terrainDataManager = new TerrainDataManager();
