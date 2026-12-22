import { sampleSoilType } from '../../sim/terrain';
import type { GeologicalClass } from './types';

/**
 * Geological classification estimator — strictly decoupled from rendering materials.
 * Never claims spectroscopic mineral identification from color or geometry alone:
 * all returned classes represent heuristic terrain-type estimates.
 */
export function estimateGeologicalClass(
  x: number,
  z: number,
  slopeDeg: number,
  roughnessM: number,
  isCustomDtm: boolean
): GeologicalClass {
  // Custom uploaded DEMs do not inherit synthetic Jezero sand ellipses — classify from morphology only!
  if (isCustomDtm) {
    if (slopeDeg >= 24 || roughnessM >= 0.48) return 'rocky';
    if (slopeDeg >= 15 && roughnessM >= 0.22) return 'bedrock';
    if (slopeDeg < 5 && roughnessM < 0.08) return 'sand';
    if (slopeDeg < 15) return 'regolith';
    return 'unclassified';
  }

  // Procedural Jezero-inspired site maps deterministically from terrain.ts soil zones + morphology
  if (roughnessM >= 0.55) return 'rocky';
  const base = sampleSoilType(x, z);
  if (base === 'sand' || base === 'bedrock' || base === 'carbonate' || base === 'regolith') {
    return base;
  }
  return 'unclassified';
}

export const GEOLOGY_METADATA: Record<
  GeologicalClass,
  { label: string; colorHex: string; note: string }
> = {
  bedrock: {
    label: 'Bedrock (Est.)',
    colorHex: '#6b7280',
    note: 'Firm surface estimate; low sinkage, high traction.',
  },
  regolith: {
    label: 'Regolith (Est.)',
    colorHex: '#b45309',
    note: 'Compacted granular dust/soil matrix.',
  },
  sand: {
    label: 'Loose Sand (Est.)',
    colorHex: '#f59e0b',
    note: 'Low shear-strength aeolian drift; elevated slip/entrapment risk.',
  },
  carbonate: {
    label: 'Carbonate Margin (Est.)',
    colorHex: '#d6d3d1',
    note: 'Margin-terrace morphology proxy (NOT spectral confirmation).',
  },
  rocky: {
    label: 'Rocky / High Relief (Est.)',
    colorHex: '#0ea5e9',
    note: 'Elevated local roughness or fractured scree proxy.',
  },
  unclassified: {
    label: 'Unclassified',
    colorHex: '#52525b',
    note: 'Outside known heuristic classification bounds.',
  },
};
