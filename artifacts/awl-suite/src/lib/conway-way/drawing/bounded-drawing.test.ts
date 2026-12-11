import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGrid } from '../geometry';
import { applyPlanarOperations } from '../planar-operators';
import { prepareDrawing } from './prepare';
import { freshDrawingSettings } from './document';
import type { DrawingDocument, DrawingPoint, RecordedStroke } from './types';
import { signedArea, triangles, type PlanarMesh } from '../planar-mesh';

const square = (x: number, y: number, size: number) =>
  [{ x, y }, { x: x + size, y }, { x: x + size, y: y + size }, { x, y: y + size }, { x, y }];
const stroke = (points: DrawingPoint[], i = 0): RecordedStroke =>
  ({ id: `s${i}`, source: 'manual', color: '#d02040', opacity: .7, width: 3, seed: 17, points });
const doc = (paths: DrawingPoint[][]): DrawingDocument =>
  ({ format: 'awl-drawing', version: 1, width: 600, height: 400, seed: 3, strokes: paths.map(stroke) });

function check(input: DrawingDocument, ribbons = false) {
  const settings = freshDrawingSettings();
  settings.interpretation = ribbons ? 'ribbons' : 'lines';
  const before = JSON.stringify(input), result = prepareDrawing(input, settings), graph = buildGrid(result.packet);
  assert.equal(JSON.stringify(input), before);
  assert.ok(Math.abs(graph.area - graph.faces.reduce((sum, face) => sum +
    face.reduce((area, a, i) => area + graph.vertices[a].x * graph.vertices[face[(i + 1) % face.length]].y -
      graph.vertices[face[(i + 1) % face.length]].x * graph.vertices[a].y, 0) / 2, 0)) < 1e-5);
  assert.ok(graph.faces.every(f => new Set(f).size === f.length));
  assert.ok(graph.edges.every(e => e.family !== 'region-partition'), 'drawing layers must not gain partition edges');
  const uses = new Map<string, number[]>();
  for (const face of graph.faces) face.forEach((a, i) => {
    const b = face[(i + 1) % face.length], key = [a, b].sort((a, b) => a - b).join(':');
    const signs = uses.get(key) ?? []; signs.push(a < b ? 1 : -1); uses.set(key, signs);
  });
  for (const signs of uses.values()) {
    assert.ok(signs.length <= 2);
    if (signs.length === 2) assert.equal(signs[0] + signs[1], 0);
  }
  for (const op of ['k', 'a', 's']) {
    const transformed = applyPlanarOperations(graph, null, op, true).at(-1)!;
    assert.ok(transformed.graph.faces.length > 0, op);
    assert.ok(Math.abs(transformed.graph.area - graph.area) < 1e-4, `${op} area`);
  }
  return result;
}

test('an isolated closed loop stays one polygon layer without partitioning its outside', () => {
  const result = check(doc([square(50, 50, 100)]));
  const graph = buildGrid(result.packet);
  assert.equal(result.cells, 1);
  assert.equal(graph.faces.length, 1);
  assert.equal(graph.faceLayerIds?.length, 1);
  assert.equal(graph.area, 10000);
  const legacy = buildGrid({ ...result.packet, coverage: 'bounded-drawing' });
  assert.equal(legacy.faces.length, 1);
  assert.ok(legacy.edges.every(e => e.family !== 'region-partition'));
  const legacyFilled = buildGrid({ ...result.packet, coverage: 'bounded-drawing',
    polygons: [[{x:0,y:0},{x:600,y:0},{x:600,y:400},{x:0,y:400}], square(50,50,100)],
    polygonFills: [null, { color: '#336699', opacity: .65 }] });
  assert.equal(legacyFilled.sourceFills?.[0]?.color, '#336699');
});
test('nested loops remain separate independent layers instead of triangulating the annuli', () => {
  const result = check(doc([square(50, 50, 150), square(70, 70, 80), square(90, 90, 20)]));
  const graph = buildGrid(result.packet);
  assert.equal(graph.faces.length, 3);
  assert.deepEqual(graph.faceLayerIds, [0, 1, 2]);
  assert.deepEqual(graph.faces.map(face => face.length), [4, 4, 4]);
  assert.equal(graph.area, 150 ** 2 + 80 ** 2 + 20 ** 2);
});
test('a frame-crossing quadrilateral grid keeps its six original cells in one layer', () => {
  const segments = [
    { a: { x: 200, y: 0 }, b: { x: 200, y: 400 }, color: '#d02040', family: 'vertical' },
    { a: { x: 400, y: 0 }, b: { x: 400, y: 400 }, color: '#d02040', family: 'vertical' },
    { a: { x: 0, y: 200 }, b: { x: 600, y: 200 }, color: '#2040d0', family: 'horizontal' },
  ];
  const graph = buildGrid({ format: 'conway-way-grid', version: 1, source: 'quad grid',
    width: 600, height: 400, segments, coverage: 'layered-drawing' });
  assert.equal(graph.faces.length, 6);
  assert.ok(graph.faces.every(face => face.length === 4));
  assert.deepEqual(new Set(graph.faceLayerIds), new Set([0]));
  assert.equal(graph.area, 600 * 400);
  assert.ok(graph.edges.every(e => e.family !== 'region-partition'));
});
test('a single pentagon and a concave polygon remain n-gons before operators run', () => {
  const ringPacket = (points: {x:number;y:number}[]) => buildGrid({
    format: 'conway-way-grid', version: 1, source: 'polygon', width: 600, height: 400,
    coverage: 'layered-drawing',
    segments: points.map((a, i) => ({ a, b: points[(i + 1) % points.length], color: '#d02040', family: 'shape' })),
  });
  const pentagon = ringPacket([{x:250,y:60},{x:360,y:140},{x:320,y:270},{x:180,y:270},{x:140,y:140}]);
  assert.equal(pentagon.faces.length, 1);
  assert.equal(pentagon.faces[0].length, 5);
  const concave = ringPacket([{x:100,y:70},{x:270,y:70},{x:270,y:150},{x:180,y:150},{x:180,y:280},{x:100,y:280}]);
  assert.equal(concave.faces.length, 1);
  assert.equal(concave.faces[0].length, 6);
});
test('selected nested polygon layers transform independently and retain their layer ids', () => {
  const input = doc([square(50, 50, 150), square(85, 85, 80), square(115, 115, 20)]);
  const graph = buildGrid(prepareDrawing(input, freshDrawingSettings()).packet);
  const result = applyPlanarOperations(graph, null, 'k', true, [1]).at(-1)!;
  assert.equal(result.graph.faces.filter((_, i) => result.graph.faceLayerIds?.[i] === 0).length, 1);
  assert.equal(result.graph.faces.filter((_, i) => result.graph.faceLayerIds?.[i] === 1).length, 4);
  assert.equal(result.graph.faces.filter((_, i) => result.graph.faceLayerIds?.[i] === 2).length, 1);
  assert.equal(JSON.stringify(graph), JSON.stringify(buildGrid(prepareDrawing(input, freshDrawingSettings()).packet)));
});
test('same-place vertices in nested layers stay topologically independent through an all-layer KIS', () => {
  const input = doc([square(50, 50, 150), square(85, 85, 80), square(115, 115, 20)]);
  const graph = buildGrid(prepareDrawing(input, freshDrawingSettings()).packet);
  const result = applyPlanarOperations(graph, null, 'k').at(-1)!.graph;
  assert.deepEqual([0, 1, 2].map(layer =>
    result.faces.filter((_, i) => result.faceLayerIds?.[i] === layer).length), [4, 4, 4]);
  const centerIds = new Set<number>();
  result.faces.forEach((face, i) => {
    const layer = result.faceLayerIds?.[i] ?? 0;
    if (layer < 3) face.forEach(vertex => {
      const point = result.vertices[vertex];
      if (Math.abs(point.x - 125) < 1e-8 && Math.abs(point.y - 125) < 1e-8) centerIds.add(vertex);
    });
  });
  assert.equal(centerIds.size, 3, 'coincident centers remain separate vertices, one per layer');
});
test('dangling paths, self crossings, coincident segments and pinched loops remain usable', () => {
  check(doc([
    [{ x: 30, y: 30 }, { x: 200, y: 180 }, { x: 30, y: 180 }, { x: 200, y: 30 }, { x: 30, y: 30 }],
    [{ x: 30, y: 30 }, { x: 120, y: 30 }],
    [{ x: 300, y: 40 }, { x: 350, y: 70 }],
  ]));
});
test('crossed and reversing railroad cells are split, not rejected as overlapping strips', () => {
  check(doc([[{ x: 80, y: 80 }, { x: 210, y: 180 }, { x: 80, y: 180 },
    { x: 210, y: 80 }, { x: 80, y: 80 }, { x: 150, y: 80 }, { x: 80, y: 80 }]]), true);
});
test('seam-crossing railroad closes on the flat frame without inventing a diagonal', () => {
  const result = check(doc([[{ x: 570, y: 380 }, { x: 630, y: 430 }]]), true);
  assert.ok(result.packet.drawing!.seams.length > 0);
});
test('seam-crossing line export stays cut at the frame and warns that Conway is not periodic', () => {
  const input = doc([
    square(100, 100, 120),
    [{ x: 570, y: 200 }, { x: 630, y: 200 }],
  ]);
  const result = prepareDrawing(input, freshDrawingSettings());
  const seamSegments = result.packet.segments.filter(s => s.family === 's1');
  assert.deepEqual(seamSegments.map(s => [s.a.x, s.b.x]), [[570, 600], [0, 30]]);
  assert.equal(result.packet.drawing!.seams.length, 1);
  assert.ok(result.warnings.some(w => w.includes('opposite edges are not periodic neighbors')));
  const graph = buildGrid(result.packet);
  for (const op of ['a', 'k']) {
    const transformed = applyPlanarOperations(graph, null, op).at(-1)!.graph;
    const falseBridges = transformed.edges.filter(e => e.kind === 'conway').filter(e => {
      const a = transformed.vertices[e.a], b = transformed.vertices[e.b];
      const crossesX = Math.abs(a.x - b.x) > 599 && Math.abs(a.y - b.y) < 1e-7 && a.y > 0 && a.y < 400;
      const crossesY = Math.abs(a.y - b.y) > 399 && Math.abs(a.x - b.x) < 1e-7 && a.x > 0 && a.x < 600;
      return crossesX || crossesY;
    });
    assert.deepEqual(falseBridges, [], `${op} must not join opposite frame edges with a visible segment`);
  }
});
test('concave ear clipping preserves area and collinear boundary contacts', () => {
  const points = [[0,0,0],[20,0,0],[40,0,0],[40,40,0],[30,40,0],[30,10,0],[10,10,0],[10,40,0],[0,40,0]];
  const face = points.map((_, i) => i);
  const mesh: PlanarMesh = { planar:true, vertices:points, faces:[face], faceParents:[0],
    vertexSources:points.map(()=>[]), edgeSources:{} };
  const result = triangles(face, mesh);
  assert.ok(Math.abs(result.reduce((n,f)=>n+signedArea(f, points),0)-signedArea(face,points)) < 1e-8);
  assert.ok(face.every(v=>result.some(f=>f.includes(v))));
});

test('concave cells with many collinear contacts triangulate with a conforming boundary', () => {
  for (let count = 5; count <= 20; count++) {
    const points: number[][] = [];
    for (let i = 0; i < count; i++) {
      const angle = i / count * Math.PI * 2, next = (i + 1) / count * Math.PI * 2;
      const radius = i % 2 ? 80 : 40, nextRadius = (i + 1) % count % 2 ? 80 : 40;
      const a = [100 + Math.cos(angle) * radius, 100 + Math.sin(angle) * radius, 0];
      const b = [100 + Math.cos(next) * nextRadius, 100 + Math.sin(next) * nextRadius, 0];
      points.push(a, a.map((x, k) => (x + b[k]) / 2));
    }
    const face = points.map((_, i) => i);
    const mesh: PlanarMesh = { planar:true, vertices:points, faces:[face], faceParents:[0],
      vertexSources:points.map(()=>[]), edgeSources:{} };
    const cells = triangles(face, mesh);
    const uses = new Map<string, number>();
    for (const f of cells) f.forEach((a, i) => {
      const k = [a, f[(i + 1) % f.length]].sort((a,b)=>a-b).join(':');
      uses.set(k, (uses.get(k) ?? 0) + 1);
    });
    const boundary = new Set(face.map((a, i) => [a, face[(i + 1) % face.length]].sort((a,b)=>a-b).join(':')));
    for (const [k, count] of uses) assert.equal(count, boundary.has(k) ? 1 : 2, k);
    for (const k of boundary) assert.equal(uses.get(k), 1, k);
  }
});
