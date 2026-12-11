import { Vector3 } from 'three';
import { buildRenderDataFromMesh, type PolyhedronRenderData } from '../polyhedronAdapter';
import type { PackingSnapshot } from './search';

/** Assemble for the existing renderer. Physics poses retain original units; only the whole view is fitted. */
export function packingRenderData(source: PolyhedronRenderData, snapshot: PackingSnapshot): PolyhedronRenderData {
  const vertices: number[][] = [];
  const faces: number[][] = [];
  const stages: number[] = [];
  const visibleFaces: boolean[] = [];
  // Keep faces intact for separated/penetrating/partial contacts. A bond is not a hole.
  const internal = new Set<string>();
  const scale = 1.35 / snapshot.viewRadius;
  snapshot.poses.forEach((pose, body) => {
    const offset = vertices.length;
    for (let i = 0; i < source.vertices.length; i += 3) {
      const p = new Vector3().fromArray(source.vertices, i).applyQuaternion(pose.rotation).add(pose.position).multiplyScalar(scale);
      vertices.push([p.x, p.y, p.z]);
    }
    source.faces.forEach((face, index) => {
      faces.push(face.map(v => v + offset));
      stages.push(body);
      visibleFaces.push(!internal.has(`${body}:${index}`));
    });
  });
  return buildRenderDataFromMesh({
    recipe: source.recipe,
    name: `${source.name} · magnetic packing experiment`,
    vertices, faces, visibleFaces,
    faceBirthStages: Uint8Array.from(stages),
    conwayStageLabels: snapshot.poses.map((_, i) => `Body ${i + 1}`),
    cellCount: snapshot.poses.length,
    isCellAssembly: true,
  });
}
