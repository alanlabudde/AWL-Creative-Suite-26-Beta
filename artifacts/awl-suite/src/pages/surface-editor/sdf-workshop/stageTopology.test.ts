import assert from 'node:assert/strict';
import test from 'node:test';
import { buildGeneratedConwayRenderData, buildPolyhedronRenderData, type PolyhedronRenderData } from '../polyhedronAdapter.ts';
import { currentStageMesh, composeLibraryStage, type LibraryStageGroup } from './libraryStage.ts';
import { workshopMeshToRenderData } from './stageAdapter.ts';

const restored: LibraryStageGroup['restore'] = { geometryMode: 'polyhedron', polyhedronRecipe: 'D',
  stretchX: 1, stretchY: 1, stretchZ: 1, tilingEnabled: false, netView: false };
const roundTrip = (data: PolyhedronRenderData, stretch = [1, 1, 1]) =>
  workshopMeshToRenderData(currentStageMesh(data, stretch), 'sdf:topology-check');
const apply = (data: PolyhedronRenderData, operators: string) =>
  buildGeneratedConwayRenderData(data, operators, `${operators}sdf:topology-check`);
const d = buildPolyhedronRenderData('D');

test('Stage retains dodecahedron polygons, render mappings, shared vertices and history without mutation', () => {
  const before = JSON.stringify(d);
  const stage = roundTrip(d);
  assert.deepEqual(stage.vertices, d.vertices);
  assert.deepEqual(stage.faces, d.faces);
  assert.deepEqual(stage.fillPositions, d.fillPositions);
  assert.deepEqual(stage.fillFaceIndices, d.fillFaceIndices);
  assert.deepEqual(stage.faceBirthStages, d.faceBirthStages);
  assert.deepEqual(stage.conwayStageLabels, d.conwayStageLabels);
  assert.equal(stage.edgeCount, 30);
  assert.equal(stage.fillPositions.length / 9, 36);
  assert.equal(stage.faceCount, 12);
  assert.equal(JSON.stringify(d), before);
});

const operators = ['a', 's', 'd', 'k(5,0.12)', 'g', 'p', 'c(0.45)', 't', 'o', 'm', 'b', 'r', 'w',
  'n(0,0.48,-0.18)', 'x(0,0.28)', 'l(0,0.5)', 'P', 'q', 'u(2,0)', 'L', 'I', 'K', 'H(0.52,0.15)',
  'da', 'sa', 'as', 'ka'];
for (const operator of operators) {
  test(`Library/Stage → ${operator} matches direct operator geometry`, () => {
    const direct = apply(d, operator), staged = apply(roundTrip(d), operator);
    assert.deepEqual(staged.vertices, direct.vertices);
    assert.deepEqual(staged.faces, direct.faces);
    assert.deepEqual(staged.fillPositions, direct.fillPositions);
    assert.equal(staged.edgeCount, direct.edgeCount);
  });
}

test('a second separately staged operation retains polygon topology and previous face history', () => {
  const first = apply(roundTrip(d), 'a'), stagedAgain = roundTrip(first);
  assert.deepEqual(stagedAgain.faces, first.faces);
  assert.deepEqual(stagedAgain.faceBirthStages, first.faceBirthStages);
  assert.deepEqual(stagedAgain.conwayStageLabels, first.conwayStageLabels);
  assert.deepEqual(apply(stagedAgain, 's').vertices, apply(first, 's').vertices);
});

test('nonuniform stretch affects shared vertices and rendering positions exactly once', () => {
  const stage = roundTrip(d, [2, .7, 1.3]);
  const reference = { ...d, vertices: d.vertices.map((value, i) => value * [2, .7, 1.3][i % 3]) };
  assert.deepEqual(apply(stage, 'a').vertices, apply(reference, 'a').vertices);
  assert.deepEqual(roundTrip(stage, [4, 5, 6]).vertices, stage.vertices, 'baked stretch must not repeat');
});

test('composition keeps object vertex indices separate, applies offsets, and preserves genuine triangles', () => {
  const cube = currentStageMesh(buildPolyhedronRenderData('C'), [1, 1, 1]);
  const ico = currentStageMesh(buildPolyhedronRenderData('I'), [1, 1, 1]);
  const base = currentStageMesh(d, [1, 1, 1]);
  const mesh = composeLibraryStage({ base, restore: restored, items: [
    { id: 'cube', name: 'Cube', mesh: { ...cube, faceColorGroups: undefined } },
    { id: 'ico', name: 'Icosahedron', mesh: ico },
    { id: 'D2', name: 'D2', mesh: base },
  ] });
  const data = workshopMeshToRenderData(mesh, 'sdf:composed');
  assert.equal(data.vertexCount, 20 + 8 + 12 + 20);
  assert.equal(data.faceCount, 12 + 6 + 20 + 12);
  assert.equal(data.faces.filter(face => face.length === 3).length, 20);
  const vertexSets = [data.faces.slice(0, 12), data.faces.slice(12, 18), data.faces.slice(18, 38), data.faces.slice(38)];
  let vertexOffset = 0;
  [20, 8, 12, 20].forEach((count, i) => {
    assert.ok(vertexSets[i].every(face => face.every(vertex => vertex >= vertexOffset && vertex < vertexOffset + count)));
    vertexOffset += count;
  });
  const output = apply(data, 'a');
  assert.equal(output.vertexCount, 30 + 12 + 30 + 30);
  assert.equal(output.faceCount, 32 + 14 + 32 + 32);
});

test('legacy triangle-only data is not silently merged or passed to any Conway operator', () => {
  const mesh = { positions: d.fillPositions.slice(), resolution: 0, triangleCount: 36, sourceNames: ['D'] };
  const original = mesh.positions.slice(), legacy = workshopMeshToRenderData(mesh, 'sdf:legacy');
  assert.equal(legacy.faceCount, 36, 'do not guess polygon intent from coplanarity');
  for (const operator of ['a', 's', 'd', 'k']) assert.throws(() => apply(legacy, operator), /no verified polygon boundaries/);
  assert.throws(() => apply({ ...legacy, topologySource: undefined }, 'a'), /no verified polygon boundaries/);
  assert.deepEqual(mesh.positions, original);
  const composed = composeLibraryStage({ base: mesh, restore: restored, items: [] });
  assert.throws(() => apply(workshopMeshToRenderData(composed, 'sdf:legacy-composed'), 's'), /no verified polygon boundaries/);
});

test('fresh extracted SDF surface triangles remain intentional triangles', () => {
  const ico = buildPolyhedronRenderData('I');
  const surface = workshopMeshToRenderData({ positions: ico.fillPositions, triangleCount: 20,
    resolution: 24, sourceNames: ['SDF surface'] }, 'sdf:fresh-surface');
  assert.equal(surface.topologySource, 'surface-triangles');
  assert.equal(surface.faceCount, 20);
  assert.equal(apply(surface, 'a').vertexCount, 30);
});

test('invalid or mismatched topology fails explicitly without altering input', () => {
  const mesh = currentStageMesh(d, [1, 1, 1]);
  assert.throws(() => workshopMeshToRenderData({ ...mesh, topology: { ...mesh.topology!,
    triangleFaces: new Uint32Array(1) } }, 'sdf:bad-map'), /metadata/);
  const vertices = mesh.topology!.vertices.slice(); vertices[0] += .5;
  assert.throws(() => workshopMeshToRenderData({ ...mesh, topology: { ...mesh.topology!, vertices } }, 'sdf:bad-position'), /not aligned/);
});
