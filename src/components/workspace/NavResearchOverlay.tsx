import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { sampleHeight } from '../../sim/terrain';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';

/**
 * Optional 3D research visualization displaying explored planner nodes,
 * RRT* candidate tree branches, and research-computed path.
 * Default OFF for zero visual regression.
 */
export function NavResearchOverlay() {
  const show = useWorkspaceStore((s) => s.showNavResearchOverlay);
  const result = useWorkspaceStore((s) => s.lastResearchResult);

  const { pointsGeo, treeGeo, pathObj } = useMemo(() => {
    if (!show || !result) return { pointsGeo: null, treeGeo: null, pathObj: null };

    // Explored nodes point cloud
    const pts = result.exploredPoints.slice(0, 1800);
    const pArr = new Float32Array(pts.length * 3);
    for (let i = 0; i < pts.length; i++) {
      pArr[i * 3] = pts[i].x;
      pArr[i * 3 + 1] = sampleHeight(pts[i].x, pts[i].z) + 0.24;
      pArr[i * 3 + 2] = pts[i].z;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pArr, 3));

    // Candidate edges (for RRT* continuous sampling tree)
    let tGeo: THREE.BufferGeometry | null = null;
    if (result.candidateEdges && result.candidateEdges.length > 0) {
      const eArr = new Float32Array(result.candidateEdges.length * 6);
      for (let i = 0; i < result.candidateEdges.length; i++) {
        const e = result.candidateEdges[i];
        eArr[i * 6] = e.a.x;
        eArr[i * 6 + 1] = sampleHeight(e.a.x, e.a.z) + 0.28;
        eArr[i * 6 + 2] = e.a.z;
        eArr[i * 6 + 3] = e.b.x;
        eArr[i * 6 + 4] = sampleHeight(e.b.x, e.b.z) + 0.28;
        eArr[i * 6 + 5] = e.b.z;
      }
      tGeo = new THREE.BufferGeometry();
      tGeo.setAttribute('position', new THREE.BufferAttribute(eArr, 3));
    }

    // Highlighted research path line
    let pObj: THREE.Line | null = null;
    if (result.found && result.points.length >= 2) {
      const linePts = result.points.map(
        (pt) => new THREE.Vector3(pt.x, sampleHeight(pt.x, pt.z) + 0.34, pt.z)
      );
      pObj = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(linePts),
        new THREE.LineBasicMaterial({ color: '#f59e0b', transparent: true, opacity: 0.95 })
      );
    }

    return { pointsGeo: pGeo, treeGeo: tGeo, pathObj: pObj };
  }, [show, result]);

  useEffect(() => {
    return () => {
      pointsGeo?.dispose();
      treeGeo?.dispose();
      if (pathObj) {
        pathObj.geometry.dispose();
        (pathObj.material as THREE.Material).dispose();
      }
    };
  }, [pointsGeo, treeGeo, pathObj]);

  if (!show || !result) return null;

  return (
    <group name="nav-research-overlay">
      {pointsGeo && (
        <points geometry={pointsGeo}>
          <pointsMaterial color="#67e8f9" size={0.35} transparent opacity={0.55} depthWrite={false} />
        </points>
      )}
      {treeGeo && (
        <lineSegments geometry={treeGeo}>
          <lineBasicMaterial color="#38bdf8" transparent opacity={0.45} />
        </lineSegments>
      )}
      {pathObj && <primitive object={pathObj} />}
    </group>
  );
}
