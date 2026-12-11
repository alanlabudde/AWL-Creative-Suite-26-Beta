import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { buildPolyhedronRenderData } from '../polyhedronAdapter';
import { getCagePositions } from './cages';
import { defaultBlender, smoothVolume } from './blender';
import { prepareSource, sampleSignedVolume } from './volume';
import { extractSurface } from './extract';
import { workshopMeshToRenderData } from './stageAdapter';
import { assignNodeSource, nodeSource } from './nodeAssignments';

async function main() {
  const start = performance.now();
  const defaults = [{ recipe: 'C', label: 'Cube' }, { recipe: 'T', label: 'Tetrahedron' }];
  const empty = {};
  const assigned = assignNodeSource(empty, 0, { recipe: 'O', label: 'Octahedron' });
  assert.deepEqual(empty, {}, 'Choosing a node does not modify default assignments');
  assert.equal(nodeSource(0, defaults, assigned).recipe, 'O');
  assert.equal(nodeSource(1, defaults, assigned).recipe, 'T', 'Other nodes keep their object');
  const assignedAgain = assignNodeSource(assigned, 13, { recipe: 'I', label: 'Icosahedron' });
  assert.equal(nodeSource(13, defaults, assignedAgain).recipe, 'I', 'All fourteen nodes support direct assignment');
  assert.equal(nodeSource(0, defaults, assignedAgain).recipe, 'O', 'Later assignments preserve earlier ones');
  assert.equal(nodeSource(0, [...defaults].reverse(), assignedAgain).recipe, 'O', 'Object-set reordering does not replace manual choices');
  for (const [kind, count] of [['line', 2], ['triangle', 3], ['ring', 6], ['tetrahedron', 4], ['cube', 8], ['rhombic', 14]] as const) {
    const positions = getCagePositions(kind);
    assert.equal(positions.length, count);
    assert.equal(new Set(positions.map(p => p.join(','))).size, count);
    assert(positions.flat().every(Number.isFinite));
  }
  assert.equal(getCagePositions('ring', 2).length, 2);
  assert.equal(getCagePositions('ring', 8).length, 8);
  assert.deepEqual([...defaultBlender.blend([new Float32Array([2, -2]), new Float32Array([4, 2])], [1, 1])], [3, 0]);
  assert.deepEqual([...defaultBlender.blend([new Float32Array([2, -2]), new Float32Array([4, 2])], [1, 0])], [2, -2]);
  assert.throws(() => defaultBlender.blend([], []));
  const volumes = [];
  for (const recipe of ['C', 'T', 'O', 'I', 'D', 'P3']) {
    const data = buildPolyhedronRenderData(recipe);
    const geometry = prepareSource(data.fillPositions, [1, 1, 1]);
    const volume = await sampleSignedVolume(geometry, 24);
    geometry.dispose();
    const center = 12 + 12 * 24 + 12 * 24 * 24;
    assert(volume.values[center] < 0, `${recipe} center must be inside`);
    assert(volume.values[0] > 0, `${recipe} outer corner must be outside`);
    assert(volume.values.every(Number.isFinite));
    const mesh = extractSurface(volume, [data.name]);
    assert(mesh.triangleCount > 100, `${recipe} extracted surface is not empty`);
    assert(mesh.positions.every(Number.isFinite));
    volumes.push(volume);
  }
  const cube = volumes[0], n = 24, step = 2.8 / n;
  const xIndex = 20;
  assert(Math.abs(cube.values[xIndex + 12 * n + 12 * n * n] - ((xIndex - 12) * step - 0.675)) < 0.002,
    'Cube exterior distance agrees with analytical box distance');
  const blended = { ...cube, values: defaultBlender.blend([cube.values, volumes[1].values], [0.4, 0.6]) };
  assert.equal(smoothVolume(blended, 0), blended);
  const mesh = extractSurface(smoothVolume(blended, 1), ['Cube', 'Tetrahedron']);
  const stage = workshopMeshToRenderData(mesh, 'sdf:test');
  assert.equal(stage.faceCount, mesh.triangleCount);
  assert.equal(stage.fillPositions.length, mesh.positions.length);
  assert.equal(stage.stretchBaked, true);
  assert(stage.edgePositions.length > 0);
  assert(stage.faces.every(face => face.every(index => index >= 0 && index < stage.vertexCount)));
  // Open geometry must fail explicitly instead of silently claiming it is signed.
  assert.throws(() => prepareSource(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), [1, 1, 1]), /open|non-manifold/);
  const geometry = prepareSource(buildPolyhedronRenderData('C').fillPositions, [1, 1, 1]);
  await assert.rejects(sampleSignedVolume(geometry, 24, () => true), { name: 'AbortError' });
  geometry.dispose();
  const rapier = await import('@dimforge/rapier3d-compat');
  await rapier.init();
  assert(rapier.ColliderDesc.convexHull(stage.vertices), 'Rapier accepts generated vertices');
  console.log(`PASS: six cages, SDF signs on six solids, analytical box distance, weighted blending, smoothing, mesh/stage buffers, open-source rejection, cancellation, and Rapier hull (${((performance.now() - start) / 1000).toFixed(2)}s).`);
}

void main().catch(error => { console.error(error); process.exitCode = 1; });
