import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Graph } from './geometry';
import { graphDrawingKey, sameGraphDrawing, sameLtccMeshDrawing, sameWorkingMeshDrawing } from './mesh-outcomes';
import { buildHalfEdgeMesh } from '../ltcc/seeds';

const graph = (permuted = false): Graph => {
  const vertices = permuted
    ? [{ x: 10, y: 10 }, { x: 0, y: 10 }, { x: 0, y: 0 }, { x: 10, y: 0 }]
    : [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }];
  const ids = permuted ? [2, 3, 0, 1] : [0, 1, 2, 3];
  return {
    width: 10, height: 10, vertices,
    edges: [0, 1, 2, 3].map(i => ({
      a: ids[i], b: ids[(i + 1) % 4], color: '#eeeeee', family: 'outline',
      kind: 'grid' as const,
    })),
    faces: [permuted ? [0, 1, 2, 3] : [0, 1, 2, 3]], area: 100,
  };
};

test('drawing comparison ignores vertex IDs and polygon traversal order but retains visible styles', () => {
  assert.equal(graphDrawingKey(graph()), graphDrawingKey(graph(true)));
  assert.equal(sameGraphDrawing(graph(), graph(true)), true);
  const recolored = graph();
  recolored.edges[0].color = '#000000';
  assert.equal(sameGraphDrawing(graph(), recolored), false);
  const changedTopology = graph();
  changedTopology.faces = [[0, 1, 2]];
  assert.equal(sameGraphDrawing(graph(), changedTopology), false);
});

test('planar mesh comparison distinguishes a no-op from changed line ancestry', () => {
  const mesh = {
    vertices: [[0, 0, 0], [10, 0, 0], [10, 10, 0], [0, 10, 0]],
    faces: [[0, 1, 2, 3]],
    edgeSources: { '0:1': [{ color: '#ff0000', family: 'red' }] },
  };
  assert.equal(sameWorkingMeshDrawing(mesh, structuredClone(mesh)), true);
  const changed = structuredClone(mesh);
  changed.edgeSources['0:1'][0].color = '#0000ff';
  assert.equal(sameWorkingMeshDrawing(mesh, changed), false);
});

test('LTCC comparison includes curve controls, fills and source color ancestry', () => {
  const points = [
    { x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0 },
    { x: 10, y: 10, z: 0 }, { x: 0, y: 10, z: 0 },
  ];
  const mesh = buildHalfEdgeMesh(points, [[0, 1, 2, 3]]);
  const identical = buildHalfEdgeMesh(points, [[0, 1, 2, 3]]);
  assert.equal(sameLtccMeshDrawing(mesh, identical), true);

  const curved = buildHalfEdgeMesh(points, [[0, 1, 2, 3]], '2d', 0.7);
  assert.equal(sameLtccMeshDrawing(mesh, curved), false);
  const colored = buildHalfEdgeMesh(points, [[0, 1, 2, 3]]);
  colored.halfEdges.get(0)!.sourceColors = ['#ff0000'];
  assert.equal(sameLtccMeshDrawing(mesh, colored), false);
  const filled = buildHalfEdgeMesh(points, [[0, 1, 2, 3]]);
  filled.faces.get(0)!.fill = { color: '#00ff00', opacity: 0.5 };
  assert.equal(sameLtccMeshDrawing(mesh, filled), false);
});
