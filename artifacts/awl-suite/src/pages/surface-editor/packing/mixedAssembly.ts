import { Vector3 } from 'three';
import { buildRenderDataFromMesh, type PolyhedronRenderData } from '../polyhedronAdapter';
import type { MixedPackingSnapshot } from './multiSearch';

export function mixedPackingRenderData(
  bodySources: PolyhedronRenderData[],
  snapshot: MixedPackingSnapshot,
  activeRecipe: string,
): PolyhedronRenderData {
  if (bodySources.length !== snapshot.poses.length) {
    throw new Error('The mixed packing snapshot no longer matches its selected solids.');
  }
  const meanSize = snapshot.bodyScales.reduce((sum, factor) => sum + factor, 0)
    / Math.max(1, snapshot.bodyScales.length);
  const scale = 1.35 * meanSize / Math.max(snapshot.viewRadius, 1e-6);
  const vertices: number[][] = [];
  const faces: number[][] = [];
  const stages: number[] = [];
  const stageLabels: string[] = [];
  snapshot.poses.forEach((pose, body) => {
    const source = bodySources[body];
    const offset = vertices.length;
    const factor = snapshot.bodyScales[body] ?? 1;
    for (let index = 0; index < source.vertices.length; index += 3) {
      const point = new Vector3(
        source.vertices[index] * snapshot.stretch.x * factor,
        source.vertices[index + 1] * snapshot.stretch.y * factor,
        source.vertices[index + 2] * snapshot.stretch.z * factor,
      ).applyQuaternion(pose.rotation).add(pose.position).multiplyScalar(scale);
      vertices.push([point.x, point.y, point.z]);
    }
    source.faces.forEach(face => {
      faces.push(face.map(vertex => vertex + offset));
      stages.push(Math.min(255, body));
    });
    stageLabels[body] = `${source.name} · ${source.recipe}`;
  });
  const result = buildRenderDataFromMesh({
    recipe: activeRecipe.replace(/\s+/g, ''),
    name: `Mixed-shape fuzzy packing · ${snapshot.poses.length} bodies`,
    vertices,
    faces,
    faceBirthStages: Uint8Array.from(stages),
    conwayStageLabels: stageLabels,
    cellCount: snapshot.poses.length,
    isCellAssembly: true,
  });
  result.stretchBaked = true;
  return result;
}
