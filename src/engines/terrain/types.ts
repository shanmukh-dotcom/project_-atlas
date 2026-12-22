export type TerrainOverlayLayer =
  | 'none'
  | 'elevation'
  | 'slope'
  | 'roughness'
  | 'geology'
  | 'traversability'
  | 'hazard';

export type GeologicalClass =
  | 'bedrock'
  | 'regolith'
  | 'sand'
  | 'carbonate'
  | 'rocky'
  | 'unclassified';

export interface DemMetadata {
  id: string;
  name: string;
  source: string;
  format: 'procedural' | 'png-dem' | 'geotiff';
  width: number;
  height: number;
  /** Horizontal meters covered by dataset width (required — never guessed!) */
  worldSpanXM: number;
  /** Horizontal meters covered by dataset height (required — never guessed!) */
  worldSpanZM: number;
  /** Physical elevation (meters) corresponding to normalized value 0.0 */
  elevationMinM: number;
  /** Physical elevation (meters) corresponding to normalized value 1.0 */
  elevationMaxM: number;
  /** Spatial resolution in meters per pixel */
  resolutionMPerPx: number;
  crs: string;
  notes?: string;
}

export interface DemDataset {
  metadata: DemMetadata;
  /** Normalized elevation values 0..1 (length = width * height) */
  elevations: Float32Array;
  createdAtMs: number;
}

export interface TerrainCellMetrics {
  elevationM: number;
  gradX: number;
  gradZ: number;
  slopeDeg: number;
  normalX: number;
  normalY: number;
  normalZ: number;
  roughnessM: number;
  elevationRangeM: number;
  curvature: number;
  geology: GeologicalClass;
  geologyIsEstimate: true;
}

export interface HazardThresholds {
  maxSlopeDeg: number;
  cautionSlopeDeg: number;
  maxRoughnessM: number;
  looseSoilPenalty: number;
  rockDensityRadiusM: number;
  maxRocksInRadius: number;
  minPassageWidthM: number;
  roverClearanceM: number;
  entrapmentSlipThreshold: number;
}

export interface HazardFactor {
  factor: 'slope' | 'roughness' | 'loose-soil' | 'rock-density' | 'narrow-passage' | 'entrapment';
  contribution: number; // 0..100 points
  detail: string;
}

export interface HazardAssessment {
  score: number; // 0..100 clamped
  level: 'SAFE' | 'CAUTION' | 'HIGH' | 'IMPASSABLE';
  factors: HazardFactor[];
}

export interface TerrainAnalysisGrid {
  res: number;
  halfSpanM: number;
  cellSizeM: number;
  elevations: Float32Array;
  slopesDeg: Float32Array;
  gradX: Float32Array;
  gradZ: Float32Array;
  roughnessM: Float32Array;
  elevationRangeM: Float32Array;
  curvature: Float32Array;
  geology: Uint8Array; // maps via GEOLOGY_CODES
  hazardScore: Float32Array;
  minElevM: number;
  maxElevM: number;
}

export const GEOLOGY_CODES: readonly GeologicalClass[] = [
  'bedrock',
  'regolith',
  'sand',
  'carbonate',
  'rocky',
  'unclassified',
];
