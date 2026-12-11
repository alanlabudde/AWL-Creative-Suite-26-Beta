import assert from 'node:assert/strict';
import test from 'node:test';
import {
  analyzeVertexRings, packVertexGeometry, vertexGeometryFromPolygons,
  DEFAULT_VERTEX_RING_STYLE, type RingPoint,
} from './vertex-rings';
import { drawVertexRings } from './vertex-ring-drawing';
import { spectreBlendSourceColor, spectreCompositeOperation } from './spectre-palette';

const square = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
const pack = (points: RingPoint[]) => Float64Array.from(points.flatMap(p => [p.x, p.y, p.z ?? 0]));

test('shared tile corners and floating-point duplicates count once', () => {
  const geometry = vertexGeometryFromPolygons([
    square, square.map(p => ({ x: p.x + 1 + 1e-10, y: p.y })),
  ]);
  assert.equal(geometry.vertices.length, 6);
  assert.ok(Math.abs(geometry.edgeLength - 1) < 1e-8);
});

test('each square vertex has exactly two unit-circumference neighbors, excluding itself', () => {
  const result = analyzeVertexRings(pack(square), 1, 1e-6);
  assert.deepEqual(Array.from(result.counts), [2, 2, 2, 2]);
  assert.equal(result.maxHits, 2);
  assert.equal(result.leaders, 4);
});

test('the central cross vertex wins; vertices inside its ring do not count', () => {
  const points = [
    { x: 0, y: 0 }, { x: 1, y: 0 }, { x: -1, y: 0 },
    { x: 0, y: 1 }, { x: 0, y: -1 }, { x: 0.25, y: 0 },
  ];
  const result = analyzeVertexRings(pack(points), 1, 0.001);
  assert.equal(result.counts[0], 4);
  assert.equal(result.maxHits, 4);
  assert.equal(result.leaders, 1);
});

test('tolerance controls circumference hits without using display line width', () => {
  const points = pack([{ x: 0, y: 0 }, { x: 0.99, y: 0 }]);
  assert.deepEqual(Array.from(analyzeVertexRings(points, 1, 0.005).counts), [0, 0]);
  assert.deepEqual(Array.from(analyzeVertexRings(points, 1, 0.02).counts), [1, 1]);
});

test('3D rings do not count off-plane vertices or projected screen overlaps', () => {
  const points = pack([
    { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 },
    { x: 1, y: 0, z: 1 }, { x: 0, y: 0, z: 1 },
  ]);
  assert.deepEqual(Array.from(analyzeVertexRings(points, 1, 0.001).counts), [1, 1, 1, 1]);
});

test('spatial index agrees with brute force for negative coordinates and several radii', () => {
  const points = Array.from({ length: 120 }, (_, i) => ({
    x: Math.sin(i * 7.3) * 5, y: Math.cos(i * 3.7) * 4, z: i % 3,
  }));
  for (const radius of [0, 0.5, 1.2, 4]) {
    const tolerance = 0.1;
    const expected = points.map((p, i) => points.filter((q, j) => (
      i !== j && Math.abs(p.z - q.z) <= tolerance
      && Math.abs(Math.hypot(p.x - q.x, p.y - q.y) - radius) <= tolerance
    )).length);
    assert.deepEqual(Array.from(analyzeVertexRings(pack(points), radius, tolerance).counts), expected);
  }
});

test('edge-relative radius is invariant to source scale, translation and planar rotation', () => {
  const first = vertexGeometryFromPolygons([square]);
  const second = vertexGeometryFromPolygons([square.map(p => ({
    x: 70 + 3 * (p.x * Math.cos(0.3) - p.y * Math.sin(0.3)),
    y: -40 + 3 * (p.x * Math.sin(0.3) + p.y * Math.cos(0.3)),
  }))]);
  const a = analyzeVertexRings(packVertexGeometry(first), first.edgeLength, first.edgeLength * 0.001);
  const b = analyzeVertexRings(packVertexGeometry(second), second.edgeLength, second.edgeLength * 0.001);
  assert.deepEqual(Array.from(a.counts), Array.from(b.counts));
});

test('empty sources have no strongest rings and invalid search parameters fail explicitly', () => {
  const result = analyzeVertexRings(new Float64Array(), 1, 0.1);
  assert.equal(result.maxHits, 0);
  assert.equal(result.leaders, 0);
  assert.throws(() => analyzeVertexRings(new Float64Array(), -1, 0.1));
  assert.throws(() => analyzeVertexRings(new Float64Array(), 1, 0));
});

test('shared drawing uses exact vertex size/color and independent ring stroke width', () => {
  const arcs: number[] = [], fills: string[] = [], widths: number[] = [], strokes: string[] = [];
  const mock = {
    fillStyle: '', strokeStyle: '', lineWidth: 0,
    save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {},
    arc(_x: number, _y: number, radius: number) { arcs.push(radius); },
    fill() { fills.push(this.fillStyle); },
    stroke() { widths.push(this.lineWidth); strokes.push(this.strokeStyle); },
  };
  const geometry = vertexGeometryFromPolygons([square]);
  const style = { ...DEFAULT_VERTEX_RING_STYLE, diameter: 10, color: '#aabbcc', rings: true, ringWidth: 3, highlightStrongest: false };
  const analysis = analyzeVertexRings(packVertexGeometry(geometry), 1, 0.01);
  drawVertexRings(mock as unknown as CanvasRenderingContext2D, geometry,
    p => ({ x: 30 + p.x * 10, y: 30 + p.y * 10, visible: true }),
    style, true, { analysis, pending: false, error: null }, 100, 100, true);
  assert.deepEqual(arcs, [5, 5, 5, 5]);
  assert.ok(fills.every(color => color === '#aabbcc'));
  assert.deepEqual(widths, [3, 3, 3, 3]);
  assert.ok(strokes.every(color => color === style.ringColor));
});

test('strongest-only hides zero-hit rings and does not hide independent vertex dots', () => {
  let strokes = 0, dots = 0;
  const mock = {
    save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {},
    arc() { dots += 1; }, fill() {}, stroke() { strokes += 1; },
  };
  const geometry = vertexGeometryFromPolygons([square]);
  drawVertexRings(mock as unknown as CanvasRenderingContext2D, geometry,
    p => ({ x: 30 + p.x * 10, y: 30 + p.y * 10 }),
    { ...DEFAULT_VERTEX_RING_STYLE, rings: true, radius: 0.3, strongestOnly: true }, true,
    { analysis: { counts: new Uint32Array(4), maxHits: 0, leaders: 0 }, pending: false, error: null },
    100, 100, true);
  assert.equal(strokes, 0);
  assert.equal(dots, 4);
});

test('secondary vertex dots keep independent size and opacity and export as white invert masks', () => {
  const draws: Array<{ color: string; alpha: number; diameter: number }> = [];
  let composite: GlobalCompositeOperation = 'source-over';
  const compositeHistory: GlobalCompositeOperation[] = [];
  const mock = {
    globalAlpha: 1,
    fillStyle: '',
    save() {},
    restore() {},
    beginPath() {},
    arc(_x: number, _y: number, radius: number) { this.diameter = radius * 2; },
    fill() { draws.push({ color: this.fillStyle, alpha: this.globalAlpha, diameter: this.diameter }); },
    diameter: 0,
  };
  Object.defineProperty(mock, 'globalCompositeOperation', {
    get: () => composite,
    set: (value: GlobalCompositeOperation) => {
      composite = value;
      compositeHistory.push(value);
    },
  });
  const geometry = vertexGeometryFromPolygons([square]);
  drawVertexRings(
    mock as unknown as CanvasRenderingContext2D,
    geometry,
    point => ({ x: 20 + point.x * 10, y: 20 + point.y * 10 }),
    {
      ...DEFAULT_VERTEX_RING_STYLE,
      secondaryVertices: true,
      secondaryDiameter: 12,
      secondaryColor: '#f59e0b',
      secondaryOpacity: 0.35,
    },
    false,
    { analysis: null, pending: false, error: null },
    100,
    100,
    true,
    'invert',
  );
  assert.equal(composite, 'source-over'); // save/restore leaves the caller's state intact
  assert.ok(compositeHistory.includes('difference'));
  assert.equal(spectreCompositeOperation('invert'), 'difference');
  assert.equal(spectreBlendSourceColor('rgba(10, 20, 30, 0.4)', 'invert'), 'rgba(255, 255, 255, 0.4)');
  assert.equal(draws.length, 4);
  assert.ok(draws.every(draw => draw.color === '#ffffff'));
  assert.ok(draws.every(draw => draw.alpha === 0.35 && draw.diameter === 12));
});
