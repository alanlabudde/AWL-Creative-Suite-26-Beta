import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildGrid, type GridPacket, type Graph } from './geometry';
import { applyPlanarOperations } from './planar-operators';
import { assessPlanarRecipe, PLANAR_UNAVAILABLE, planarCapability } from './planar-catalogue';
import { operationGroups } from './catalogue';
import { signedArea, type PlanarMesh, edgeKey } from './planar-mesh';
import { projectedGridPacket } from './heisenberg-export';
import { createSpectrePatch, SPECTRE_PATCH_POLYGON, transformSpectreTilePoint, getSpectrePatchBounds } from '../../spectre-geometry';
import { createPenroseRhombusPatch } from '../../penrose-geometry';
import { danzerSevenfold } from '../../danzer-geometry';
import { TransformLimitError } from './work-limits';

const packet: GridPacket = { format: 'conway-way-grid', version: 1, source: 'Approximation Again',
  width: 160, height: 90, segments: [
    { a: { x: 80, y: 0 }, b: { x: 80, y: 90 }, color: '#ff0000', family: 'red' },
    { a: { x: 0, y: 45 }, b: { x: 160, y: 45 }, color: '#00ff00', family: 'green' },
  ] };
const graph = buildGrid(packet);
const apply = (g: Graph, op: string, previous: PlanarMesh | null = null, heavy = false) =>
  applyPlanarOperations(g, previous, op, heavy).at(-1)!;

test('every dropdown operator is color-coded by planar capability and recipes preview that capability', () => {
  const entries = operationGroups.flatMap(group => group.options);
  assert.equal(entries.length, 27);
  assert.ok(entries.every(([token]) => ['ready', 'unchanged', 'unavailable'].includes(planarCapability(token[0]))));
  assert.equal(planarCapability('x'), 'unchanged');
  assert.equal(planarCapability('c'), 'unavailable');
  assert.equal(planarCapability('k'), 'ready');
  assert.equal(assessPlanarRecipe('dk')?.kind, 'ready');
  assert.match(assessPlanarRecipe('dk')!.message, /can be combined/);
  assert.equal(assessPlanarRecipe('kx')?.kind, 'unchanged');
  assert.equal(assessPlanarRecipe('dc')?.kind, 'unavailable');
  assert.equal(assessPlanarRecipe('d?')?.kind, 'invalid');
  assert.equal(assessPlanarRecipe('') , null);
});

function checkPlanar(result: ReturnType<typeof apply>, original: Graph, fullArea = true) {
  const mesh = result.mesh as PlanarMesh;
  assert.equal(mesh.planar, true);
  for (const p of mesh.vertices) {
    assert.equal(p[2], 0);
    assert.ok(p.every(Number.isFinite));
    assert.ok(p[0] >= -1e-7 && p[0] <= original.width + 1e-7);
    assert.ok(p[1] >= -1e-7 && p[1] <= original.height + 1e-7);
  }
  const uses = new Map<string, number[]>();
  for (const face of mesh.faces) {
    assert.ok(signedArea(face, mesh.vertices) > 0);
    face.forEach((a, i) => {
      const b = face[(i + 1) % face.length], key = edgeKey(a, b), list = uses.get(key) ?? [];
      list.push(a < b ? 1 : -1); uses.set(key, list);
    });
  }
  for (const signs of uses.values()) {
    assert.ok(signs.length <= 2);
    if (signs.length === 2) assert.equal(signs[0] + signs[1], 0);
  }
  if (fullArea) assert.ok(Math.abs(result.graph.area - original.area) < original.area * 1e-8,
    `area ${result.graph.area} vs ${original.area} for ${result.operation}`);
  assert.equal(result.graph.width, original.width); assert.equal(result.graph.height, original.height);
  assert.deepEqual(result.graph.vertices.slice(0, original.vertices.length), original.vertices);
  assert.deepEqual(result.graph.edges.slice(0, original.edges.length), original.edges);
  assert.ok(result.graph.faceParents!.every(parent => parent >= 0 && parent < original.faces.length));
}

test('all menu operators either have an explicit flat construction or explain the missing rule', () => {
  const before = JSON.stringify(graph), supported: string[] = [];
  for (const group of operationGroups) for (const [token] of group.options) {
    if (PLANAR_UNAVAILABLE[token[0]]) {
      assert.throws(() => apply(graph, token), /Previous drawing kept/);
    } else {
      const result = apply(graph, token[0] === 'u' ? `${token}Z` : token);
      checkPlanar(result, graph, token[0] !== 'H');
      supported.push(token);
    }
    assert.equal(JSON.stringify(graph), before);
  }
  console.log('Planar menu coverage:', supported.join(', '));
  assert.equal(supported.length, 22);
});

test('planar result metadata distinguishes changed geometry from a genuine no-op', () => {
  const depthOnly = apply(graph, 'x');
  assert.equal(depthOnly.changed, false);
  assert.match(depthOnly.warnings.join(' '), /depth|no geometry changed/i);

  const unmatched = apply(graph, 'k(5,0.12)');
  assert.equal(unmatched.changed, false);
  assert.match(unmatched.warnings.join(' '), /No 5-sided cells matched/);

  const ambo = apply(graph, 'a');
  assert.equal(ambo.changed, true);
  assert.notDeepEqual(ambo.graph.faces, graph.faces);
});

test('Gyro, Propellor and Snub preserve local placement rather than projecting onto a sphere', () => {
  for (const op of ['g', 'p', 's']) {
    const result = apply(graph, op);
    checkPlanar(result, graph);
    assert.ok(result.warnings.every(w => !w.includes('thin boundary skirt')));
    // The complete boundary is retained, not squeezed toward the center or cut by the frame.
    for (const [x, y] of [[0, 0], [160, 0], [160, 90], [0, 90]])
      assert.ok(result.mesh.vertices.some(p => Math.abs(p[0] - x) < 1e-8 && Math.abs(p[1] - y) < 1e-8));
  }
});

test('flat geometry is translation-equivariant, including Snub and repeated operations', () => {
  const tile = [{ vertices: [{ x: 20, y: 20 }, { x: 60, y: 20 }, { x: 60, y: 50 }, { x: 20, y: 50 }] }];
  const make = (offset: number) => buildGrid(projectedGridPacket('test', tile,
    p => ({ x: p.x + offset, y: p.y + offset, visible: true }), 160, 100, '#ff0000'));
  const a = make(0), b = make(12);
  for (const op of ['a', 'g', 's', 'd', 'sg', 'aa']) {
    const aa = apply(a, op), bb = apply(b, op);
    checkPlanar(aa, a); checkPlanar(bb, b);
    assert.deepEqual(aa.mesh.faces, bb.mesh.faces);
    assert.equal(aa.mesh.vertices.length, bb.mesh.vertices.length);
    aa.mesh.vertices.forEach((p, i) => {
      assert.ok(Math.abs(bb.mesh.vertices[i][0] - p[0] - 12) < 1e-8);
      assert.ok(Math.abs(bb.mesh.vertices[i][1] - p[1] - 12) < 1e-8);
    });
  }
});

test('repeated transforms, recipe order, rollback and line ancestry remain independent of fills', () => {
  const first = apply(graph, 'k(0,0.12)'), before = JSON.stringify(first);
  const second = apply(graph, 'a', first.mesh as PlanarMesh);
  const batch = applyPlanarOperations(graph, null, 'ak(0,0.12)');
  assert.deepEqual(batch.map(step => step.operation), ['k(0,0.12)', 'a']);
  assert.deepEqual(second, batch[1]);
  assert.equal(JSON.stringify(first), before);
  assert.ok(!apply(graph, 'a').warnings.some(w => w.includes('concave cells needed')),
    'convex cells should go directly through Ambo without helper partitions');
  assert.throws(() => applyPlanarOperations(graph, first.mesh, 'Ca'), /Canonicalize/);
  assert.equal(JSON.stringify(first), before);
  const crossing = graph.vertices.findIndex(v => v.x === 80 && v.y === 45);
  const spokes = first.graph.edges.filter(e => e.kind === 'conway' && (e.a === crossing || e.b === crossing));
  assert.ok(spokes.length > 0);
  for (const edge of spokes) assert.equal(edge.color, '#bcbc00');
  assert.deepEqual(apply(graph, 'k(0,99)').graph, apply(graph, 'k(0,0)').graph, 'height has no planar effect');
  const filtered = apply(graph, 'k(5,.1)');
  assert.equal(filtered.mesh.faces.length, graph.faces.length);
  assert.ok(filtered.warnings.some(w => w.includes('No 5-sided')));
  assert.throws(() => apply(graph, 'n(0,1.5,0)'), /inset amount/);
  assert.throws(() => apply(graph, 'u(2,0)'), /Triangulate first/);
  checkPlanar(apply(graph, 'u(3,0)Z'), graph);
});

test('concave Spectre, Penrose and Danzer patches work without inventing an outer rectangle', () => {
  const spectres = createSpectrePatch(1);
  const spectreTiles = spectres.map(t => ({ vertices: SPECTRE_PATCH_POLYGON.map(p => transformSpectreTilePoint(t, p)) }));
  for (const tiles of [spectreTiles, createPenroseRhombusPatch(1), danzerSevenfold.createPatch(1)]) {
    const points = tiles.flatMap(t => [...t.vertices]);
    const minX = Math.min(...points.map(p => p.x)), minY = Math.min(...points.map(p => p.y));
    const factor = 70 / Math.max(Math.max(...points.map(p => p.x)) - minX, Math.max(...points.map(p => p.y)) - minY);
    const g = buildGrid(projectedGridPacket('Heisenberg', tiles,
      p => ({ x: 15 + (p.x - minX) * factor, y: 15 + (p.y - minY) * factor, visible: true }), 110, 110, '#123456'));
    for (const op of ['a', 'k', 's', 'aa']) {
      try { checkPlanar(apply(g, op), g); }
      catch (error) { throw new Error(`${tiles === spectreTiles ? 'Spectre' : 'Penrose/Danzer'} ${op}: ${(error as Error).message}`, { cause: error }); }
    }
    const ambo = apply(g, 'a');
    checkPlanar(ambo, g);
    if (ambo.warnings.some(w => w.includes('concave cells needed')))
      assert.ok(ambo.warnings.some(w => w.includes('local safety partition')));
    if (tiles === spectreTiles) assert.ok(apply(g, 'g').warnings.some(w => w.includes('concave')));
  }
});

test('Ambo does not create center spokes at a concentrated multi-way crossing', () => {
  const segments = Array.from({ length: 8 }, (_, i) => {
    const angle = i * Math.PI / 4, radius = 600;
    return { a: { x: 300 - Math.cos(angle) * radius, y: 300 - Math.sin(angle) * radius },
      b: { x: 300 + Math.cos(angle) * radius, y: 300 + Math.sin(angle) * radius },
      color: '#ff0000', family: `crossing-${i}` };
  });
  const input = buildGrid({ format: 'conway-way-grid', version: 1, source: 'multi-way crossing',
    width: 600, height: 600, segments, coverage: 'layered-drawing' });
  const result = apply(input, 'a');
  checkPlanar(result, input);
  const center = result.graph.vertices.findIndex(p => Math.abs(p.x - 300) < 1e-8 && Math.abs(p.y - 300) < 1e-8);
  assert.ok(center >= 0);
  assert.equal(result.graph.edges.filter(e => e.kind === 'conway' && (e.a === center || e.b === center)).length, 0,
    'Ambo should form its midpoint neighborhood without spokes from the crossing vertex');
});

test('finite islands and holes keep their blank spaces after flat transforms', () => {
  const tiles = [
    { vertices: [{x:10,y:10},{x:30,y:10},{x:30,y:30},{x:10,y:30}] },
    { vertices: [{x:70,y:70},{x:90,y:70},{x:90,y:90},{x:70,y:90}] },
  ];
  const g = buildGrid(projectedGridPacket('islands', tiles, p => ({...p,visible:true}), 100,100,'#123456'));
  for (const op of ['a', 'd', 's']) {
    const result = apply(g, op); checkPlanar(result, g);
    assert.ok(result.mesh.faces.every(face => face.every(id => result.mesh.vertices[id][0] <= 30 + 1e-8) ||
      face.every(id => result.mesh.vertices[id][0] >= 70 - 1e-8)));
  }
  const hollow = apply(graph, 'H(.5,.1)');
  assert.ok(hollow.graph.area < graph.area);
  const again = apply(graph, 'a', hollow.mesh as PlanarMesh);
  assert.ok(Math.abs(again.graph.area - hollow.graph.area) < 1e-6);
});

test('normal work limits still offer a real extended attempt; no old solid history is silently flattened', () => {
  const first = apply(graph, 'k');
  const mesh = first.mesh as PlanarMesh;
  const repeated = { ...mesh, faces: Array.from({length:5000}, () => mesh.faces[0]) };
  assert.throws(() => apply(graph, 'r', repeated), e => e instanceof TransformLimitError && e.retryable);
  // The larger budget gets past the first guard, but overlapping duplicate cells are a topology error.
  assert.throws(() => apply(graph, 'r', repeated, true), /overlap|non-manifold/);
  const { planar: _, ...old } = mesh;
  assert.throws(() => applyPlanarOperations(graph, old, 'a'), /Reset to the original/);
});

test('larger Spectre export supports flat Ambo with a genuine extended attempt if needed', () => {
  const tiles = createSpectrePatch(3), bounds = getSpectrePatchBounds(tiles);
  const factor = 800 / Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY);
  const g = buildGrid(projectedGridPacket('Spectre', tiles.map(t => ({
    vertices: SPECTRE_PATCH_POLYGON.map(p => transformSpectreTilePoint(t, p)),
  })), p => ({ x: 100 + (p.x - bounds.minX) * factor, y: 100 + (p.y - bounds.minY) * factor, visible: true }),
  1000, 1000, '#ff0000'));
  try { checkPlanar(apply(g, 'a'), g); }
  catch (error) {
    assert.ok(error instanceof TransformLimitError && error.retryable);
    checkPlanar(apply(g, 'a', null, true), g);
  }
});
