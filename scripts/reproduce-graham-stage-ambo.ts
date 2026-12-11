/**
 * Regression check of the original Stage/Ambo distortion.
 * Run from workspace root: pnpm exec tsx scripts/reproduce-graham-stage-ambo.ts
 */
import assert from 'node:assert/strict';
import { buildPolyhedronRenderData, buildGeneratedConwayRenderData, type PolyhedronRenderData } from '../artifacts/awl-suite/src/pages/surface-editor/polyhedronAdapter.ts';
import { currentStageMesh } from '../artifacts/awl-suite/src/pages/surface-editor/sdf-workshop/libraryStage.ts';
import { workshopMeshToRenderData } from '../artifacts/awl-suite/src/pages/surface-editor/sdf-workshop/stageAdapter.ts';

function inspect(mesh: PolyhedronRenderData) {
  const v = mesh.vertices;
  let worstFacePlaneError = 0;
  for (const face of mesh.faces) {
    const n = [0, 0, 0], center = [0, 0, 0];
    for (let j = 0; j < face.length; j++) {
      const a = face[j] * 3, b = face[(j + 1) % face.length] * 3;
      n[0] += (v[a + 1] - v[b + 1]) * (v[a + 2] + v[b + 2]);
      n[1] += (v[a + 2] - v[b + 2]) * (v[a] + v[b]);
      n[2] += (v[a] - v[b]) * (v[a + 1] + v[b + 1]);
      for (let k = 0; k < 3; k++) center[k] += v[a + k] / face.length;
    }
    const length = Math.hypot(...n) || 1;
    for (const vertex of face) {
      const i = vertex * 3;
      worstFacePlaneError = Math.max(worstFacePlaneError, Math.abs(
        (v[i] - center[0]) * n[0] + (v[i + 1] - center[1]) * n[1] + (v[i + 2] - center[2]) * n[2],
      ) / length);
    }
  }
  return { vertices: mesh.vertexCount, edges: mesh.edgeCount, faces: mesh.faceCount, worstFacePlaneError };
}

const original = buildPolyhedronRenderData('D');
const staged = workshopMeshToRenderData(currentStageMesh(original, [1, 1, 1]), 'asdf:reproduction-source');
const direct = inspect(buildGeneratedConwayRenderData(original, 'a', 'asdf:direct-Ambo'));
const throughStage = inspect(buildGeneratedConwayRenderData(staged, 'a', 'asdf:staged-Ambo'));
assert.deepEqual([direct.vertices, direct.edges, direct.faces], [30, 60, 32]);
assert.ok(direct.worstFacePlaneError < 1e-4, 'The direct baseline should be nearly planar.');
const topologyMatches = direct.vertices === throughStage.vertices
  && direct.edges === throughStage.edges && direct.faces === throughStage.faces;
const planarityMatches = throughStage.worstFacePlaneError < 1e-4;
console.log(JSON.stringify({ direct, throughStage, topologyMatches, planarityMatches }, null, 2));
assert.ok(topologyMatches, 'Stage/Ambo must retain the direct polygon topology.');
assert.ok(planarityMatches, 'Stage/Ambo must not introduce warped faces.');
console.log('PASS: staged Ambo matches direct topology and face planarity. Other operators are covered by stageTopology.test.ts.');
