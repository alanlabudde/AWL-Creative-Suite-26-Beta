import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPolyhedronRenderData, buildRenderDataFromMesh } from './polyhedronAdapter.ts';
import { colorPolyhedronFaces, buildFaceColorAttribute } from './polyhedron-palette.ts';
import { getFaceColorGroups } from './faceColorGroups.ts';
import { currentStageMesh, composeLibraryStage } from './sdf-workshop/libraryStage.ts';
import { workshopMeshToRenderData } from './sdf-workshop/stageAdapter.ts';

test('a library dodecahedron keeps one Adjacent color per original pentagon', () => {
  const source = buildPolyhedronRenderData('D');
  const mesh = currentStageMesh(source, [1, 1, 1]);
  const stage = workshopMeshToRenderData(mesh, 'sdf:library-D');
  assert.deepEqual(stage.fillPositions, source.fillPositions, 'rendering triangles must not change');
  assert.equal(stage.faceCount, 12, 'logical geometry keeps 12 pentagons');
  assert.equal(stage.fillPositions.length / 9, 36, 'the GPU still receives 36 triangles');
  assert.equal(new Set(getFaceColorGroups(stage)).size, 12, 'coloring sees the 12 original pentagons');
  const original = buildFaceColorAttribute(colorPolyhedronFaces(source, 'adjacency', 'tibetan')!, source.fillFaceIndices);
  const converted = buildFaceColorAttribute(colorPolyhedronFaces(stage, 'adjacency', 'tibetan')!, stage.fillFaceIndices);
  assert.deepEqual(converted, original, 'library conversion must retain polygon-level adjacency');
  assert.equal(new Set(colorPolyhedronFaces(stage, 'size', 'tibetan')).size, 1,
    'equal pentagon areas must not be replaced with unequal triangle areas');
});

test('older triangle-only library meshes recover coplanar pentagon color panels', () => {
  const source = buildPolyhedronRenderData('D');
  const stage = workshopMeshToRenderData({
    positions: source.fillPositions, triangleCount: 36, sourceNames: ['D'], resolution: 0,
  }, 'sdf:old-D');
  assert.equal(new Set(getFaceColorGroups(stage)).size, 12);
  const oldSession = { ...stage, faceColorGroups: undefined };
  assert.equal(new Set(getFaceColorGroups(oldSession)).size, 12, 'also repairs an already-built session mesh');
  assert.equal(getFaceColorGroups(oldSession), getFaceColorGroups(oldSession), 'recovery is cached');
});

test('source polygon identifiers survive composition, repeated objects and XYZ stretch', () => {
  const d = currentStageMesh(buildPolyhedronRenderData('D'), [2, .7, 1.4]);
  const c = currentStageMesh(buildPolyhedronRenderData('C'), [1, 1, 1]);
  const composite = composeLibraryStage({
    base: d, items: [{ id: 'a', name: 'cube', mesh: c }, { id: 'b', name: 'second D', mesh: d }],
    restore: { geometryMode: 'polyhedron', polyhedronRecipe: 'D', stretchX: 1, stretchY: 1, stretchZ: 1,
      tilingEnabled: false, netView: false },
  });
  const stage = workshopMeshToRenderData(composite, 'sdf:composite');
  assert.equal(new Set(getFaceColorGroups(stage)).size, 12 + 6 + 12);
  const colors = colorPolyhedronFaces(stage, 'adjacency', 'tibetan')!;
  const groups = getFaceColorGroups(stage), seen = new Map<number, string>();
  groups.forEach((group, face) => {
    if (seen.has(group)) assert.equal(colors[face], seen.get(group));
    seen.set(group, colors[face]);
  });
});

test('explicit source grouping preserves even a warped polygon without flattening it', () => {
  const source = buildRenderDataFromMesh({
    recipe: 'warped', name: 'warped quad', vertices: [[0, 0, 0], [1, 0, 0], [1, 1, .2], [0, 1, 0]],
    faces: [[0, 1, 2, 3]], faceBirthStages: new Uint8Array(1), conwayStageLabels: ['Seed'],
  });
  const stage = workshopMeshToRenderData(currentStageMesh(source, [1, 1, 1]), 'sdf:warped');
  assert.deepEqual(stage.fillPositions, source.fillPositions);
  assert.equal(new Set(getFaceColorGroups(stage)).size, 1);
  assert.equal(new Set(colorPolyhedronFaces(stage, 'adjacency', 'tibetan')).size, 1);
});

test('genuine sharp triangle faces, Fill source and Conway retain their behavior', () => {
  const source = buildPolyhedronRenderData('I');
  const stage = workshopMeshToRenderData(currentStageMesh(source, [1, 1, 1]), 'sdf:I');
  assert.equal(new Set(getFaceColorGroups(stage)).size, 20);
  assert.equal(colorPolyhedronFaces(stage, 'source', 'tibetan'), null);
  assert.equal(new Set(colorPolyhedronFaces(stage, 'conway', 'tibetan')).size, 1);
  assert.throws(() => getFaceColorGroups({ ...stage, faceColorGroups: new Uint32Array(1) }), /do not match/);
});
