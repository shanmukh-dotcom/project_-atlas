import { describe, expect, it } from 'vitest';
import { createInitialRocks, DEFAULT_WAYPOINT } from '../../sim/terrain';
import { benchmarkAllPlanners, runResearchPlanner } from './plannerBenchmark';
import { orientedRockEdgeDistance } from './costmap';

const rocks = createInitialRocks();

describe('Autonomous Navigation Research Engine', () => {
  it('computes oriented rock edge distance accurately for elongated boulders', () => {
    const rock = {
      id: 'r1',
      x: 0,
      z: 0,
      radius: 1,
      height: 1,
      seed: 1,
      rotationY: 0,
      stretchX: 3,
      stretchZ: 1,
    };
    expect(orientedRockEdgeDistance(3.5, 0, rock)).toBeCloseTo(0.5, 2);
    expect(orientedRockEdgeDistance(0, 1.5, rock)).toBeCloseTo(0.5, 2);
    expect(orientedRockEdgeDistance(0, 0, rock)).toBeLessThan(0);
  });

  it('finds valid paths across Dijkstra, A*, Weighted A*, D* Lite, and RRT*', () => {
    const { rows } = benchmarkAllPlanners({ x: 0, z: 0 }, DEFAULT_WAYPOINT, rocks, undefined, 42);
    expect(rows).toHaveLength(5);
    for (const r of rows) {
      expect(r.found).toBe(true);
      expect(r.pathLengthM).toBeGreaterThan(20);
    }
    const dijkstra = rows.find((r) => r.algorithm === 'dijkstra')!;
    const weighted = rows.find((r) => r.algorithm === 'weighted-astar')!;
    // Weighted A* expands strictly fewer nodes than uniform-cost Dijkstra
    expect(weighted.nodesExpanded).toBeLessThan(dijkstra.nodesExpanded);
  });

  it('returns identical deterministic routes for identical seeds', () => {
    const a = runResearchPlanner({ x: 0, z: 0 }, DEFAULT_WAYPOINT, rocks, {
      algorithm: 'rrt-star',
      seed: 777,
    });
    const b = runResearchPlanner({ x: 0, z: 0 }, DEFAULT_WAYPOINT, rocks, {
      algorithm: 'rrt-star',
      seed: 777,
    });
    expect(a.pathLengthM).toBeCloseTo(b.pathLengthM, 6);
    expect(a.nodesExpanded).toBe(b.nodesExpanded);
  });

  it('reports unreachable goals cleanly inside rock clearance', () => {
    const hero = rocks[0];
    const res = runResearchPlanner({ x: 0, z: 0 }, { x: hero.x, z: hero.z }, rocks, {
      algorithm: 'dstar-lite',
    });
    expect(res.found).toBe(false);
    expect(res.reason).toBeDefined();
  });
});
