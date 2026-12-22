import type { SavedExperimentRecord } from '../missions/indexedDbStorage';
import type { PlannerAlgorithm } from '../navigation/types';

export interface ExperimentConfig {
  title: string;
  algorithm: PlannerAlgorithm;
  seed: number;
  datasetId: string;
  independentVar: string;
  dependentVar: string;
  params: Record<string, number | string | boolean>;
  results: Record<string, number | string | boolean>;
  observations: string;
}

export function buildExperimentRecord(cfg: ExperimentConfig): SavedExperimentRecord {
  return {
    id: `exp-${Date.now()}-${cfg.seed}`,
    title: cfg.title.trim() || 'Untitled ATLAS Experiment',
    createdAtIso: new Date().toISOString(),
    algorithm: cfg.algorithm,
    seed: cfg.seed,
    datasetId: cfg.datasetId,
    independentVar: cfg.independentVar,
    dependentVar: cfg.dependentVar,
    paramsJson: JSON.stringify(cfg.params, null, 2),
    resultsJson: JSON.stringify(cfg.results, null, 2),
    observations: cfg.observations,
  };
}
