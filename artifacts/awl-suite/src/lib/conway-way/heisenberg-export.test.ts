import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSpectrePatch, SPECTRE_PATCH_POLYGON, transformSpectreTilePoint, getSpectrePatchBounds } from '../../spectre-geometry';
import { projectedGridPacket } from './heisenberg-export';
import { buildGrid } from './geometry';
import { makeWorkingMesh, applyOperations } from './operators';
import { createPenroseRhombusPatch } from '../../penrose-geometry';
import { danzerSevenfold } from '../../danzer-geometry';
import { parsePacket } from './geometry';
import { TransformLimitError } from './work-limits';
import { prepareFills, originalFillDefaults, conwayFillDefaults } from './fills';
import { applyPlanarOperations } from './planar-operators';

function assertClosed(mesh: ReturnType<typeof makeWorkingMesh>) {
  const uses = new Map<string, number[]>();
  for (const face of mesh.faces) {
    assert.ok(face.length >= 3);
    face.forEach((a, i) => {
      const b = face[(i + 1) % face.length], edge = [a, b].sort((a, b) => a - b).join(':');
      uses.set(edge, [...(uses.get(edge) ?? []), a < b ? 1 : -1]);
    });
  }
  for (const directions of uses.values()) assert.deepEqual(directions.sort(), [-1, 1]);
}

test('finite Spectre patches retain their cells and support Ambo without reaching the frame', () => {
  for (let level = 0; level <= 3; level++) {
    const tiles = createSpectrePatch(level), b = getSpectrePatchBounds(tiles);
    const scale = 800 / Math.max(b.maxX - b.minX, b.maxY - b.minY);
    const packet = projectedGridPacket('Spectre', tiles.map(t => ({
      vertices: SPECTRE_PATCH_POLYGON.map(p => transformSpectreTilePoint(t, p)),
    })), p => ({ x: 100 + (p.x - b.minX) * scale, y: 100 + (p.y - b.minY) * scale, visible: true }), 1000, 1000, '#ff0000');
    const graph = buildGrid(packet), mesh = makeWorkingMesh(graph);
    const before = JSON.stringify(graph);
    assert.ok(graph.area < 1000 * 1000);
    const result = applyOperations(graph, null, 'a').at(-1)!;
    assert.ok(result.graph.faces.length > 0);
    assert.ok(result.mesh.vertices.flat().every(Number.isFinite));
    assertClosed(mesh); assertClosed(result.mesh);
    assert.equal(JSON.stringify(graph), before);
    if (level === 1) {
      assert.ok(result.warnings.some(w => w.includes('two-sided')));
      const again = applyOperations(graph, result.mesh, 'a').at(-1)!;
      assertClosed(again.mesh);
      assert.ok(again.graph.faces.length > 0);
    }
  }
});

test('finite Penrose and Danzer patches retain real cells and support Ambo', () => {
  for (const tiles of [createPenroseRhombusPatch(1), danzerSevenfold.createPatch(2)]) {
    const points = tiles.flatMap(tile => [...tile.vertices]);
    const minX = Math.min(...points.map(p => p.x)), minY = Math.min(...points.map(p => p.y));
    const scale = 800 / Math.max(Math.max(...points.map(p => p.x)) - minX, Math.max(...points.map(p => p.y)) - minY);
    const packet = projectedGridPacket('test tiling', tiles, p => ({ x: 100 + (p.x - minX) * scale,
      y: 100 + (p.y - minY) * scale, visible: true }), 1000, 1000, '#123456');
    const graph = buildGrid(parsePacket(JSON.stringify(packet)));
    assert.equal(graph.faces.length, tiles.length);
    assert.ok(graph.area < 800_001);
    assertClosed(applyOperations(graph, null, 'a').at(-1)!.mesh);
  }
});

test('clipping splits the frame at tile contacts and keeps independent edge colors', () => {
  const polygons = [
    { vertices: [{ x: -20, y: -20 }, { x: 50, y: -20 }, { x: 50, y: 120 }, { x: -20, y: 120 }], color: '#ff0000' },
    { vertices: [{ x: 50, y: -20 }, { x: 120, y: -20 }, { x: 120, y: 120 }, { x: 50, y: 120 }], color: '#0000ff' },
  ];
  const packet = projectedGridPacket('clipped', polygons, p => ({ ...p, visible: true }), 100, 100, '#ffffff');
  const graph = buildGrid(packet);
  assert.equal(graph.faces.length, 2); assert.equal(graph.area, 10_000);
  for (const y of [0, 100]) assert.ok(graph.vertices.some(p => p.x === 50 && p.y === y));
  assert.deepEqual(new Set(graph.edges.flatMap(e => e.sourceColors ?? [])), new Set(['#ff0000', '#0000ff']));
});

test('open paths stay open, empty camera views fail clearly, and clipping keeps enclosing cells', () => {
  const packet = projectedGridPacket('open path', [], p => ({ ...p, visible: true }), 100, 100, '#123456',
    [{ vertices: [{ x: 20, y: 20 }, { x: 40, y: 30 }, { x: 60, y: 20 }] }]);
  assert.equal(packet.segments.length, 2);
  const graph = buildGrid(packet);
  assert.equal(graph.faces.length, 0);
  assert.throws(() => applyOperations(graph, null, 'a'), /boundary/);
  const enclosing = [{ vertices: [{ x: -10, y: -10 }, { x: 110, y: -10 }, { x: 110, y: 110 }, { x: -10, y: 110 }] }];
  assert.equal(buildGrid(projectedGridPacket('enclosing', enclosing, p => ({ ...p, visible: true }), 100, 100, '#123456')).area, 10_000);
  assert.throws(() => projectedGridPacket('hidden', enclosing, p => ({ ...p, visible: false }), 100, 100, '#123456'), /No visible/);
});

test('actual size limits remain retryable, while topology errors are not mislabeled as density', () => {
  const packet = projectedGridPacket('finite', [{ vertices: [{ x: 10, y: 10 }, { x: 90, y: 10 }, { x: 50, y: 90 }] }],
    p => ({ ...p, visible: true }), 100, 100, '#123456');
  const graph = buildGrid(packet), mesh = makeWorkingMesh(graph);
  const repeated = { ...mesh, faces: Array.from({ length: 5000 }, () => mesh.faces[0]) };
  assert.throws(() => applyOperations(graph, repeated, 'r'), e => e instanceof TransformLimitError && e.retryable);
  assert.ok(applyOperations(graph, repeated, 'r', true).length);
});

test('original polygon colors and opacity survive clipping, copy/paste and planar transformations independently of lines', () => {
  const packet = projectedGridPacket('source fill colors', [
    { vertices: [{x:-20,y:-20},{x:50,y:-20},{x:50,y:120},{x:-20,y:120}], fill: {color:'#c312ab',opacity:.35} },
    { vertices: [{x:50,y:-20},{x:120,y:-20},{x:120,y:120},{x:50,y:120}], fill: {color:'#127ac3',opacity:.8} },
    // This offscreen cell must not shift the remaining paint/cell alignment.
    { vertices: [{x:200,y:200},{x:250,y:200},{x:250,y:250},{x:200,y:250}], fill: {color:'#000000',opacity:1} },
  ], p => ({...p,visible:true}), 100,100,'#00ff00');
  const imported = parsePacket(JSON.stringify(packet)), graph = buildGrid(imported);
  assert.equal(imported.polygonFills!.length, 2);
  assert.equal(graph.sourceFills!.length, graph.faces.length);
  const before = JSON.stringify(graph);
  const sourceStyle = {...originalFillDefaults, mode:'source' as const, opacity:1};
  const paints = prepareFills(graph, sourceStyle);
  graph.faces.forEach((face, id) => {
    const left = face.every(v => graph.vertices[v].x <= 50);
    assert.deepEqual(paints.paints[id], left ? {color:'#c312ab',opacity:.35} : {color:'#127ac3',opacity:.8});
  });
  assert.ok(graph.edges.filter(e => e.kind === 'grid').every(e => e.color === '#00ff00'));
  const result = applyPlanarOperations(graph, null, 'ak').at(-1)!.graph;
  const inherited = prepareFills(result, conwayFillDefaults, paints);
  result.faces.forEach((_, id) => assert.deepEqual(inherited.paints[id], paints.paints[result.faceParents![id]]));
  const palette = prepareFills(graph, originalFillDefaults);
  assert.notDeepEqual(palette.paints, paints.paints);
  assert.deepEqual(prepareFills(graph, sourceStyle), paints, 'Original fill colors restores the imported values');
  assert.equal(JSON.stringify(graph), before);
});

test('transparent source cells stay transparent and invalid fill metadata fails explicitly', () => {
  const packet = projectedGridPacket('transparent colors', [
    {vertices:[{x:0,y:0},{x:50,y:0},{x:50,y:100},{x:0,y:100}],fill:{color:'#ff0000',opacity:0}},
    {vertices:[{x:50,y:0},{x:100,y:0},{x:100,y:100},{x:50,y:100}]},
  ], p => ({...p,visible:true}),100,100,'#00ff00');
  const g = buildGrid(packet), style = {...originalFillDefaults,mode:'source' as const};
  assert.ok(prepareFills(g, style).paints.every(p => p.opacity === 0));
  for (const polygonFills of [[], [{color:'#zzzzzz',opacity:1},null], [{color:'#000000',opacity:2},null]]) {
    assert.throws(() => parsePacket(JSON.stringify({...packet,polygonFills})), /Invalid source polygon fill/);
  }
  const {polygonFills:_,...legacy}=packet;
  assert.throws(() => prepareFills(buildGrid(legacy),style), /older export/);
});

test('CSS rgb fill colors from the live Penrose and shared tiling renderers export as hexadecimal', () => {
  const packet = projectedGridPacket('live renderer colors', [
    { vertices:[{x:0,y:0},{x:50,y:0},{x:50,y:100},{x:0,y:100}],
      fill:{color:'rgb(195,18,171)',opacity:.6} },
    { vertices:[{x:50,y:0},{x:100,y:0},{x:100,y:100},{x:50,y:100}],
      fill:{color:'rgb(18, 122, 195)',opacity:.8} },
  ], p=>({...p,visible:true}),100,100,'#fff');
  assert.deepEqual(packet.polygonFills,[{color:'#c312ab',opacity:.6},{color:'#127ac3',opacity:.8}]);
  assert.ok(packet.segments.every(s=>s.color==='#ffffff'));
  assert.equal(buildGrid(parsePacket(JSON.stringify(packet))).sourceFills!.length,2);
});
