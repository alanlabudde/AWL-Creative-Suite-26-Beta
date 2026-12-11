import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  cloneDrawingWithFullMasters, simplifyDrawingDocument, resolveSimplificationTolerance,
} from './drawing-simplification';
import type { DrawingDocument } from '../conway-way/drawing/types';

function documentWith(points: DrawingDocument['strokes'][number]['points'], closed = false): DrawingDocument {
  return {
    format: 'awl-drawing', version: 1, width: 600, height: 600, seed: 1,
    strokes: [{ id: 'test', source: 'manual', points, color: '#000000', opacity: 1, width: 2, closed, seed: 1 }],
  };
}

test('LTCC reduction is non-destructive and reaches stronger detail reduction', () => {
  const points = Array.from({ length: 101 }, (_, index) => ({
    x: index * 3, y: 30 * Math.sin(index * 0.22), time: index, color: '#123456',
  }));
  const source = documentWith(points);
  const original = JSON.stringify(source);
  const mild = simplifyDrawingDocument(source, 10);
  const strong = simplifyDrawingDocument(source, 20);

  assert.equal(JSON.stringify(source), original);
  assert.ok(mild.workingPoints < mild.sourcePoints);
  assert.ok(strong.workingPoints < mild.workingPoints);
  assert.equal(strong.document.strokes[0].points[0].time, 0);
  assert.equal(strong.document.strokes[0].points.at(-1)?.time, 100);
  assert.equal(resolveSimplificationTolerance(10), 12.6);
  assert.equal(resolveSimplificationTolerance(20), 50.1);
  assert.equal(resolveSimplificationTolerance(0), 0,
    'the slider minimum must restore every retained source point exactly');
  const extreme = simplifyDrawingDocument(documentWith(points.map(point => ({
    ...point, y: 60 * Math.sin(point.x / 3 * 0.22),
  }))), 20);
  assert.ok(extreme.workingPoints < points.length,
    'the strongest setting still reduces the source without imposing an arbitrary point cap');
});

test('LTCC restores the immutable master after a high-detail reduction and repeated sweeps', () => {
  const points = Array.from({ length: 257 }, (_, index) => ({
    x: index * 2,
    y: 90 * Math.sin(index * 0.11) + 18 * Math.sin(index * 0.37),
    time: index * 4,
    width: 1 + index % 5,
  }));
  const source = documentWith(points);
  const original = JSON.stringify(source);
  let current = source;
  for (const setting of [20, 15, 8, 0, 20, 3, 0]) {
    const result = simplifyDrawingDocument(current, setting);
    assert.equal(result.sourcePoints, points.length,
      'source point totals must report the immutable master on every sweep');
    current = result.document;
  }

  assert.deepEqual(current.strokes[0].points, points,
    'returning the slider to minimum must restore every original sample and style value');
  assert.deepEqual(current.strokes[0].masterPoints, points,
    'the derived document must retain the complete master for any later sweep');
  assert.equal(JSON.stringify(source), original, 'slider sweeps must not mutate the recorded source');
});

test('worker transfer snapshots full masters before each simplification pass', () => {
  const points = Array.from({ length: 129 }, (_, index) => ({
    x: index * 2, y: 40 * Math.sin(index * 0.17), time: index,
  }));
  const source = documentWith(points);
  let transferred = cloneDrawingWithFullMasters(source);
  assert.equal(transferred.strokes[0].points.length, points.length);
  assert.equal(transferred.strokes[0].masterPoints?.length, points.length);

  const high = simplifyDrawingDocument(transferred, 20).document;
  assert.ok(high.strokes[0].points.length < points.length);
  transferred = cloneDrawingWithFullMasters(high);
  assert.deepEqual(transferred.strokes[0].points, points,
    'a second worker transfer must promote the immutable master, not forward reduced points');

  const minimum = simplifyDrawingDocument(transferred, 0);
  assert.equal(minimum.workingPoints, points.length);
  assert.deepEqual(minimum.document.strokes[0].points, points,
    'the minimum setting after transfer must restore the exact source samples');
  assert.deepEqual(source.strokes[0].points, points, 'transfer snapshots must leave the source document untouched');
});

test('LTCC simplification measures a seam-crossing stroke continuously', () => {
  const source = documentWith([
    { x: 590, y: 120 }, { x: 595, y: 121 }, { x: 600, y: 120 },
    { x: 605, y: 119 }, { x: 610, y: 120 },
  ]);
  const result = simplifyDrawingDocument(source, 10);
  const simplified = result.document.strokes[0].points;

  assert.equal(simplified.length, 2);
  assert.deepEqual(simplified.map(point => point.x), [590, 610]);
  assert.equal(JSON.stringify(source).includes('"x":610'), true);
});

test('strong simplification keeps source style samples without an arbitrary point cap', () => {
  const raw = Array.from({ length: 101 }, (_, index) => ({
    x: index * 3,
    y: 4 * Math.sin(index * 0.2),
    color: index % 2 ? '#ff0000' : '#000000',
    width: 1 + index % 4,
    opacity: index % 2 ? 0.7 : 1,
  }));
  const original = JSON.stringify(raw);
  const reduced = simplifyDrawingDocument(documentWith(raw), 20).document.strokes[0].points;
  const sourceByX = new Map(raw.map(point => [point.x, point]));

  assert.ok(reduced.length < raw.length, 'per-sample style variation must not prevent reduction');
  assert.deepEqual(reduced.map(point => point.x), [...new Set(reduced.map(point => point.x))],
    'simplification keeps source vertices rather than inserting or spreading points');
  for (const point of reduced) assert.deepEqual(point, sourceByX.get(point.x));
  assert.equal(JSON.stringify(raw), original, 'simplification leaves the retained master untouched');

  const loop = Array.from({ length: 32 }, (_, index) => {
    const angle = 2 * Math.PI * index / 32;
    return { x: 300 + Math.cos(angle) * 80, y: 300 + Math.sin(angle) * 80 };
  });
  const reducedLoop = simplifyDrawingDocument(documentWith(loop, true), 20).document.strokes[0].points;
  assert.ok(reducedLoop.length >= 8,
    'extreme simplification must preserve enough source vertices to keep a closed loop recognizable');
  assert.ok(reducedLoop.length < loop.length);
});

test('extreme simplification retains a corner-centered torus loop and crossing line', () => {
  const loop = Array.from({ length: 241 }, (_, index) => {
    const angle = 2 * Math.PI * index / 240;
    return { x: 100 * Math.cos(angle), y: 100 * Math.sin(angle) };
  });
  const source = documentWith(loop, true);
  source.strokes.push({
    id: 'crossing-line', source: 'manual', points: [{ x: -150, y: 0 }, { x: 150, y: 0 }],
    color: '#ff0000', opacity: 1, width: 2, seed: 2,
  });
  const counts = [17, 17.5, 18, 18.5, 19, 19.5, 20].map(setting =>
    simplifyDrawingDocument(source, setting).workingPoints);
  const strongest = simplifyDrawingDocument(source, 20).document.strokes;
  assert.ok(counts.every(count => count >= 8),
    'the corner-centered closed loop must not collapse to a crossing chord at the slider maximum');
  assert.ok(counts.every((count, index) => index === 0 || count <= counts[index - 1]),
    'increasing simplification must not add samples');
  assert.ok(Math.max(...counts) - Math.min(...counts) <= 4,
    'the extreme range must not abruptly delete most of the loop in one slider step');
  assert.deepEqual(strongest[1].points, [{ x: -150, y: 0 }, { x: 150, y: 0 }],
    'the independent straight line must retain both endpoints through the same slider sweep');
  const area = (points: readonly { x: number; y: number }[]) => Math.abs(points.reduce((sum, point, index) => {
    const next = points[(index + 1) % points.length];
    return sum + point.x * next.y - next.x * point.y;
  }, 0)) / 2;
  assert.ok(area(strongest[0].points) / area(loop) > 0.8,
    'the corner-centered loop must retain at least 80% of its source area at the strongest setting');
});

test('maximum simplification keeps a crossing fish tail closed, also across the torus seam', async () => {
  const { buildGrid } = await import('../conway-way/geometry');
  const { defaultDrawingSettings } = await import('../conway-way/drawing/types');
  const { preparePeriodicDrawing } = await import('./periodicDrawing');
  const dense = (key: [number, number][], cx: number) => {
    const out: { x: number; y: number; time: number }[] = [];
    for (let i = 0; i < key.length - 1; i++) {
      const a = key[i], b = key[i + 1], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3));
      for (let s = 0; s < n; s++) out.push({ x: cx + a[0] + (b[0] - a[0]) * s / n + Math.sin(out.length * 1.7) * 0.7,
        y: 300 + a[1] + (b[1] - a[1]) * s / n + Math.cos(out.length * 1.3) * 0.7, time: out.length });
    }
    const last = key.at(-1)!; out.push({ x: cx + last[0], y: 300 + last[1], time: out.length });
    return out;
  };
  const alpha: [number, number][] = [[110, -35], [60, 0], [20, 25], [-30, 35], [-70, 20], [-85, 0], [-70, -20], [-30, -35], [20, -25], [60, 0], [110, 35]];
  for (const cx of [300, 520]) {
    const document = { format: 'awl-drawing' as const, version: 1 as const, width: 600, height: 600, seed: 1, strokes: [
      { id: 'fish', source: 'pointer-master', color: '#000000', opacity: 1, width: 2, seed: 1, points: dense(alpha, cx) },
      { id: 'tail', source: 'pointer-master', color: '#000000', opacity: 1, width: 2, seed: 2, points: dense([[110, -35], [112, 0], [110, 35]], cx) },
    ] };
    const full = buildGrid(preparePeriodicDrawing(document, { ...defaultDrawingSettings, tolerance: 0 }).packet).faces.length;
    const simplified = simplifyDrawingDocument(document, 20);
    const faces = buildGrid(preparePeriodicDrawing(simplified.document, { ...defaultDrawingSettings, tolerance: 0 }).packet).faces.length;
    assert.equal(faces, full, `fish at x=${cx} keeps every closed shape`);
    assert.ok(simplified.workingPoints < 20, `strong reduction still applies (${simplified.workingPoints} points)`);
  }
});
