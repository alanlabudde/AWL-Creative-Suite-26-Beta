import test from 'node:test';
import assert from 'node:assert/strict';
import { DrawingRecorder, DocumentHistory, freshDrawingSettings, parseDrawingDocument, validateDrawingSettings } from './document';
import { prepareDrawing, splitPeriodicSegment } from './prepare';
import { crossbarDistances, ribbonCells } from './ribbon';
import { simplifyDrawing } from './simplify';
import { graphPaintPaths } from './paint';
import { buildGrid, parsePacket } from '../geometry';
import type { DrawingDocument, DrawingPoint, RecordedStroke } from './types';
import { continuousTorusStep, getGhostOffsets, torusDelta2D } from '../../../pages/app6/torusWrap';
import { drawTorusLine, drawExportTorusLine } from '../../../pages/app6/torusDrawing';

const stroke = (points: DrawingPoint[], options: Partial<RecordedStroke> = {}): RecordedStroke =>
  ({ id: 'stroke-1', source: 'manual', color: '#de2040', opacity: .7, width: 3, seed: 17, points, ...options });
const document = (strokes: RecordedStroke[], width = 600, height = 337.5): DrawingDocument =>
  ({ format: 'awl-drawing', version: 1, width, height, seed: 3, strokes });
const square = (x = 50, y = 50, s = 100) => [{ x, y }, { x: x + s, y }, { x: x + s, y: y + s }, { x, y: y + s }, { x, y }];

test('recorder snapshots are immutable while live color/width samples continue', () => {
  const r = new DrawingRecorder(600, 337.5);
  r.recordLine('pen', { x: 1, y: 1 }, { x: 5, y: 1 }, { color: 'rgb(255,0,0)', width: 3, opacity: .5, speed: .2 });
  const saved = r.document;
  r.recordLine('pen', { x: 5, y: 1 }, { x: 9, y: 2 }, { color: '#00ff00', width: 5, opacity: .8, speed: .4 });
  assert.equal(saved.strokes[0].points.length, 2);
  assert.equal(saved.strokes[0].points[1].color, '#ff0000');
  assert.equal(r.document.strokes.length, 1);
  assert.equal(r.document.strokes[0].points[1].color, '#00ff00');
  assert.equal(r.document.strokes[0].points[2].speed, .4);
  r.finishStroke(); assert.ok(r.undo()); assert.equal(r.document.strokes.length, 0);
  assert.ok(r.redo()); assert.equal(r.document.strokes[0].points.length, 3);
});

test('frame placement and clear can be undone without altering master coordinates', () => {
  const r = new DrawingRecorder();
  r.recordStroke(stroke(square()));
  const original = r.document;
  r.setFrame(1000, 600, 'center');
  assert.equal(r.document.strokes[0].points[0].x, 250);
  assert.equal(original.strokes[0].points[0].x, 50);
  r.undo(); assert.equal(r.document.width, 600);
  r.clear(); assert.equal(r.document.strokes.length, 0);
  r.undo(); assert.equal(r.document.strokes.length, 1);
  assert.deepEqual(parseDrawingDocument(r.exportText()), r.document);
});

test('recorded reduced strokes preserve and reposition their full-resolution master', () => {
  const masterPoints = Array.from({ length: 5 }, (_, index) => ({
    x: 50 + index * 25, y: index % 2 ? 75 : 50,
  }));
  const r = new DrawingRecorder();
  r.recordStroke(stroke([masterPoints[0], masterPoints.at(-1)!], { masterPoints }));
  const before = r.document;

  r.setFrame(1000, 600, 'center');

  assert.equal(before.strokes[0].masterPoints?.[0].x, 50,
    'recording a derived view must not mutate its original master');
  assert.equal(r.document.strokes[0].points[0].x, 250);
  assert.equal(r.document.strokes[0].masterPoints?.[0].x, 250,
    'frame changes must transform both the visible view and the restorable master');
  assert.deepEqual(parseDrawingDocument(r.exportText()), r.document);
});

test('invalid document/settings do not replace retained data', () => {
  const r = new DrawingRecorder(); r.recordStroke(stroke(square()));
  const before = r.exportText();
  assert.throws(() => r.load({ ...r.document, width: -1 }));
  assert.equal(r.exportText(), before);
  assert.throws(() => parseDrawingDocument(JSON.stringify(document([stroke([{ x: 0, y: 0 }, { x: 1, y: 1, speed: -1 }])]))));
  assert.throws(() => validateDrawingSettings({ ...freshDrawingSettings(), ribbon: { ...freshDrawingSettings().ribbon, minGap: 200, maxGap: 10 } }));
});

test('bounded history discards future only after a new edit', () => {
  const h = new DocumentHistory(0, 1000, 3);
  h.commit(1); h.commit(2); h.commit(3);
  assert.ok(h.undo()); assert.equal(h.value, 2);
  assert.ok(h.redo()); assert.equal(h.value, 3);
  h.undo(); h.commit(4); assert.equal(h.canRedo, false);
  assert.throws(() => new DocumentHistory('', 20).commit('a'.repeat(100)));
});

test('HDTV torus splits all axes and corner crossings without a long false diagonal', () => {
  const horizontal = splitPeriodicSegment({ x: 590, y: 100 }, { x: 620, y: 100 }, 600, 337.5);
  assert.deepEqual(horizontal.pieces.map(s => [s.a.x, s.b.x]), [[590, 600], [0, 20]]);
  assert.equal(horizontal.seams.length, 1);
  const corner = splitPeriodicSegment({ x: 590, y: 327.5 }, { x: 610, y: 347.5 }, 600, 337.5);
  assert.equal(corner.pieces.length, 2);
  assert.deepEqual(corner.seams[0], { a: { x: 600, y: 337.5 }, b: { x: 0, y: 0 } });
  const circuits = splitPeriodicSegment({ x: 10, y: 100 }, { x: 1810, y: 100 }, 600, 337.5);
  assert.equal(circuits.pieces.length, 4);
  assert.ok(circuits.pieces.every(s => Math.abs(s.b.x - s.a.x) <= 600));
});

test('successive wrapped legs retain one continuous master stroke across circuits', () => {
  const r = new DrawingRecorder(600, 337.5), style = { color: '#ff0000', opacity: 1, width: 2 };
  r.recordLine('motion', { x: 590, y: 100 }, { x: 610, y: 100 }, style);
  r.recordLine('motion', { x: 10, y: 100 }, { x: 30, y: 100 }, style);
  assert.equal(r.document.strokes.length, 1);
  assert.deepEqual(r.document.strokes[0].points.map(p => p.x), [590, 610, 630]);
});

test('shared host wrapping preserves square defaults and uses the distinct HDTV vertical period', () => {
  assert.deepEqual(torusDelta2D(1020, 570, 4, 6, 1024, 576), { dx: 8, dy: 12 });
  assert.deepEqual(continuousTorusStep(1020, 570, 4, 6, 1024, 576),
    { dx: 8, dy: 12, unwrappedX: 1028, unwrappedY: 582 });
  assert.deepEqual(torusDelta2D(590, 590, 10, 10, 600), { dx: 20, dy: 20 });
  const ghosts = getGhostOffsets(1020, 573, 10, 1024, 576);
  assert.deepEqual(ghosts, [{ dx: 0, dy: 0 }, { dx: 0, dy: -576 }, { dx: -1024, dy: 0 }, { dx: -1024, dy: -576 }]);
});

test('display and high-resolution line painters clip and wrap to a rectangle without stretching coordinates', () => {
  const rects: number[][] = [], moves: number[][] = [];
  const ctx = { lineWidth: 4, save() {}, restore() {}, beginPath() {}, clip() {}, stroke() {},
    rect: (...a: number[]) => rects.push(a), moveTo: (...a: number[]) => moves.push(a), lineTo() {} } as unknown as CanvasRenderingContext2D;
  drawTorusLine(ctx, 20, 570, 30, 590, 5, 7, 1024, true, null, 576);
  assert.deepEqual(rects[0], [5, 7, 1024, 576]);
  assert.ok(moves.some(p => p[0] === 25 && p[1] === 1));
  rects.length = 0; moves.length = 0;
  drawExportTorusLine(ctx, 20, 570, 30, 590, 2, 1024, true, 576);
  assert.deepEqual(rects[0], [0, 0, 2048, 1152]);
  assert.ok(moves.some(p => p[0] === 40 && p[1] === -12));
});

test('generated drawing replacement is atomic on invalid recursion', () => {
  const r = new DrawingRecorder(); r.recordStroke(stroke(square()));
  const before = r.exportText();
  assert.throws(() => r.replaceStrokes([stroke(square()), stroke([{ x: 0, y: 0 }, { x: NaN, y: 0 }])]));
  assert.equal(r.exportText(), before);
  r.replaceStrokes([stroke(square(10, 10, 10))]);
  assert.equal(r.document.strokes[0].points[0].x, 10);
  r.undo(); assert.equal(r.document.strokes[0].points[0].x, 50);
});

test('open paths remain visible without turning the whole frame into an invented polygon', () => {
  const result = prepareDrawing(document([stroke([{ x: 10, y: 10 }, { x: 100, y: 40 }])]), freshDrawingSettings());
  const graph = buildGrid(result.packet);
  assert.equal(graph.faces.length, 0);
  assert.equal(graph.area, 0);
  assert.equal(graph.edges.filter(e => e.kind === 'grid').length, 1);
});

test('crossed scribble extracts bounded source cells without filling the outside frame', () => {
  const input = document([
    stroke(square()),
    stroke([{ x: 50, y: 50 }, { x: 150, y: 150 }], { id: 'stroke-2', color: '#2288ee' }),
  ]);
  const result = prepareDrawing(input, freshDrawingSettings()), graph = buildGrid(result.packet);
  assert.equal(result.cells, 2);
  assert.equal(graph.faces.filter(f => f.every(i => graph.vertices[i].x >= 50 && graph.vertices[i].x <= 150 &&
    graph.vertices[i].y >= 50 && graph.vertices[i].y <= 150)).length, 2);
  assert.equal(graph.area, 10000);
  assert.ok(graph.edges.some(e => e.color === '#2288ee'));
  assert.ok(graph.edges.some(e => e.opacity === .7));
});

test('a nearly closed hand-drawn triangle seals its unique gap into one fillable face', () => {
  const triangle = [
    { x: 50, y: 50 }, { x: 150, y: 50 }, { x: 100, y: 150 }, { x: 51, y: 52 },
  ];
  const input = document([stroke(triangle)]);
  const before = JSON.stringify(input);
  const result = prepareDrawing(input, freshDrawingSettings());
  const graph = buildGrid(result.packet);
  assert.equal(graph.faces.length, 1);
  assert.ok(result.warnings.some(warning => /Closed 1 hand-drawn loop/.test(warning)));
  assert.equal(JSON.stringify(input), before, 'automatic sealing only changes the prepared copy');
});

test('three separate strokes with mutually unique close endpoints form a triangle region', () => {
  const input = document([
    stroke([{ x: 50, y: 50 }, { x: 150, y: 50 }], { id: 'edge-a' }),
    stroke([{ x: 152, y: 52 }, { x: 100, y: 150 }], { id: 'edge-b' }),
    stroke([{ x: 98, y: 149 }, { x: 52, y: 52 }], { id: 'edge-c' }),
  ]);
  const result = prepareDrawing(input, freshDrawingSettings());
  const graph = buildGrid(result.packet);
  assert.equal(graph.faces.length, 1);
  assert.ok(result.packet.segments.filter(segment => segment.family.startsWith('endpoint-seal:')).length >= 3);
  assert.ok(result.warnings.some(warning => /Joined 3 clear endpoint gaps/.test(warning)));
});

test('the adjustable gap threshold joins separate strokes only when enabled distance reaches the gap', () => {
  const input = document([
    stroke([{ x: 50, y: 50 }, { x: 150, y: 50 }], { id: 'edge-a' }),
    stroke([{ x: 152, y: 52 }, { x: 100, y: 150 }], { id: 'edge-b' }),
    stroke([{ x: 98, y: 149 }, { x: 52, y: 52 }], { id: 'edge-c' }),
  ]);
  const disabled = prepareDrawing(input, { ...freshDrawingSettings(), endpointJoinPercent: 0 });
  assert.equal(buildGrid(disabled.packet).faces.length, 0, '0% disables automatic endpoint joining');
  const narrow = prepareDrawing(input, { ...freshDrawingSettings(), endpointJoinPercent: 0.5 });
  assert.equal(buildGrid(narrow.packet).faces.length, 0);
  const wider = prepareDrawing(input, { ...freshDrawingSettings(), endpointJoinPercent: 1 });
  assert.equal(buildGrid(wider.packet).faces.length, 1);
});

test('a single open S-like stroke stays visible and open at the maximum gap setting', () => {
  const openS = stroke([
    { x: 40, y: 45 }, { x: 150, y: 45 }, { x: 250, y: 100 },
    { x: 350, y: 220 }, { x: 450, y: 285 }, { x: 560, y: 285 },
  ]);
  const result = prepareDrawing(document([openS]), {
    ...freshDrawingSettings(), endpointJoinPercent: 5,
  });
  const graph = buildGrid(result.packet);
  assert.equal(graph.faces.length, 0, 'a far-apart start and end must not create a fill');
  assert.ok(graph.edges.length > 0, 'the open source line must remain in the graph');
});

test('ambiguous nearby endpoints stay open, and automatic sealing can be disabled', () => {
  const input = document([
    stroke([{ x: 40, y: 40 }, { x: 100, y: 100 }], { id: 'ambiguous-a' }),
    stroke([{ x: 101, y: 100 }, { x: 150, y: 140 }], { id: 'ambiguous-b' }),
    stroke([{ x: 99, y: 100 }, { x: 50, y: 150 }], { id: 'ambiguous-c' }),
  ]);
  const guarded = prepareDrawing(input, freshDrawingSettings());
  assert.equal(guarded.packet.segments.filter(segment => segment.family.startsWith('endpoint-seal:')).length, 0);
  assert.ok(guarded.warnings.some(warning => /ambiguous endpoint/.test(warning)));

  const settings = freshDrawingSettings();
  settings.sealNearbyEndpoints = false;
  const disabled = prepareDrawing(input, settings);
  assert.equal(disabled.packet.segments.filter(segment => segment.family.startsWith('endpoint-seal:')).length, 0);
  assert.ok(!disabled.warnings.some(warning => /Joined .* endpoint gaps/.test(warning)));
});

test('dangling interior strokes do not erase an otherwise enclosed polygon layer', () => {
  const result = prepareDrawing(document([
    stroke(square()),
    stroke([{ x: 50, y: 100 }, { x: 100, y: 100 }], { id: 'stroke-2' }),
  ]), freshDrawingSettings());
  assert.equal(result.cells, 1);
  assert.equal(buildGrid(result.packet).area, 10000);
});

test('nested disconnected loops remain two independent polygon layers', () => {
  const result = prepareDrawing(document([stroke(square()), stroke(square(70, 70, 30), { id: 'stroke-2' })]), freshDrawingSettings());
  const graph = buildGrid(result.packet);
  assert.equal(graph.faces.length, 2);
  assert.deepEqual(graph.faceLayerIds, [0, 1]);
  assert.equal(graph.area, 10000 + 900);
});

test('detail can return to the master without accumulating simplification error', () => {
  const points = Array.from({ length: 101 }, (_, i) => ({ x: 20 + i, y: 20 + Math.sin(i / 20) * .1 }));
  const doc = document([stroke(points)]), settings = freshDrawingSettings();
  settings.tolerance = 2;
  const coarse = simplifyDrawing(doc, settings);
  assert.ok(coarse.strokes[0].points.length < points.length);
  settings.tolerance = 0;
  const fine = simplifyDrawing(doc, settings);
  assert.equal(fine.strokes[0].points.length, 101);
  assert.deepEqual(doc.strokes[0].points, points);
});

test('detail reduces sharp high-frequency pointer jitter instead of pinning every sample', () => {
  const points = Array.from({ length: 101 }, (_, i) => ({
    x: 20 + i * 3,
    y: 80 + (i % 2 ? 3 : -3),
  }));
  const doc = document([stroke(points)]), settings = freshDrawingSettings();
  settings.tolerance = 10;
  const reduced = simplifyDrawing(doc, settings).strokes[0].points;
  assert.ok(reduced.length < points.length / 3, `${reduced.length} working points should be fewer than one third of ${points.length}`);
  assert.deepEqual(doc.strokes[0].points, points, 'the retained master must remain unchanged');
  const preview = prepareDrawing(doc, settings);
  assert.ok(preview.workingPoints < preview.sourcePoints / 3);
  assert.equal(preview.packet.drawing?.workingPoints, preview.workingPoints);
});

test('detail keeps color transitions and explicit opt-in feature reduction leaves master intact', () => {
  const points = [{ x: 1, y: 1, color: '#ff0000' }, { x: 2, y: 1, color: '#00ff00' }, { x: 3, y: 1, color: '#00ff00' }];
  const doc = document([stroke(points)]), settings = freshDrawingSettings();
  settings.tolerance = 10;
  assert.equal(simplifyDrawing(doc, settings).strokes[0].points.length, 3);
  settings.minimumFeature = 10;
  assert.equal(simplifyDrawing(doc, settings).strokes.length, 0);
  assert.equal(doc.strokes.length, 1);
});

test('golden crossbars are reproducible and bounded independently of detail', () => {
  const r = { ...freshDrawingSettings().ribbon, spacingMode: 'golden' as const, minGap: 10, maxGap: 80 };
  const a = crossbarDistances(1000, r, 42), b = crossbarDistances(1000, r, 42);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, crossbarDistances(1000, r, 43));
  assert.ok(a.slice(1).every((d, i) => d - a[i] <= 80 + 1e-8));
});

test('straight ribbon retains its five painted cells without frame partitions', () => {
  const doc = document([stroke([{ x: 100, y: 100 }, { x: 300, y: 100 }])]), settings = freshDrawingSettings();
  settings.interpretation = 'ribbons';
  const result = prepareDrawing(doc, settings), graph = buildGrid(result.packet);
  assert.equal(result.cells, 5);
  assert.ok(graph.area > 0 && graph.area < 600 * 337.5);
  assert.ok(graph.edges.every(e => e.family !== 'region-partition'));
  assert.equal(result.packet.polygonFills!.filter(Boolean).length, 5);
  assert.ok(graph.sourceFills!.filter(Boolean).every(f => f!.color === '#de2040' && f!.opacity === .7));
});

test('velocity ribbon width uses recorded speed and an explicit fallback when absent', () => {
  const s = stroke([{ x: 100, y: 100, speed: 0 }, { x: 300, y: 100, speed: 10 }]);
  const r = { ...freshDrawingSettings().ribbon, widthMode: 'velocity' as const, minWidth: 2, maxWidth: 20, smoothing: 0 };
  const result = ribbonCells(s, s, r);
  const first = result.cells[0].points, last = result.cells.at(-1)!.points;
  const height = (p: DrawingPoint[]) => Math.max(...p.map(q => q.y)) - Math.min(...p.map(q => q.y));
  assert.ok(height(first) < height(last));
  assert.match(ribbonCells(stroke(s.points.map(({ x, y }) => ({ x, y }))), s, r).warnings.join(' '), /no complete recorded speed/);
});

test('tapered ribbon creates a genuine triangular end cell, not zero-length edges', () => {
  const s = stroke([{ x: 100, y: 100 }, { x: 300, y: 100 }]);
  const cells = ribbonCells(s, s, { ...freshDrawingSettings().ribbon, taperTips: true }).cells;
  assert.equal(cells[0].points.length, 3); assert.equal(cells.at(-1)!.points.length, 3);
  const settings = freshDrawingSettings(); settings.interpretation = 'ribbons'; settings.ribbon.taperTips = true;
  assert.ok(prepareDrawing(document([s]), settings).cells > 0);
});

test('curvature response and reversal change ribbon geometry independently of point reduction', () => {
  const s = stroke([{ x: 100, y: 100 }, { x: 150, y: 100 }, { x: 150, y: 150 }, { x: 200, y: 150 }]);
  const r = { ...freshDrawingSettings().ribbon, widthMode: 'curvature' as const, minWidth: 1, maxWidth: 5, spacing: 10 };
  const a = ribbonCells(s, s, r), b = ribbonCells(s, s, { ...r, reverse: true });
  assert.equal(a.cells.length, b.cells.length);
  assert.notDeepEqual(a.cells, b.cells);
  const settings = freshDrawingSettings(); settings.interpretation = 'ribbons'; settings.ribbon = r;
  assert.ok(prepareDrawing(document([s]), settings).cells > 0);
});

test('ribbon cells preserve source color/opacity transitions rather than averaging a whole path', () => {
  const s = stroke([{ x: 100, y: 100, color: '#ff0000', opacity: .5 },
    { x: 200, y: 100, color: '#0000ff', opacity: .8 }, { x: 300, y: 100, color: '#0000ff', opacity: .8 }]);
  const settings = freshDrawingSettings(); settings.interpretation = 'ribbons';
  const result = prepareDrawing(document([s]), settings);
  assert.ok(result.packet.polygonFills!.some(f => f?.color === '#ff0000' && f.opacity === .5));
  assert.ok(result.packet.polygonFills!.some(f => f?.color === '#0000ff' && f.opacity === .8));
});

test('density warnings offer heavy preparation only when it can increase the actual budget', () => {
  const points = Array.from({ length: 1602 }, (_, i) => ({ x: 50 + i / 10, y: 100 + (i % 2) / 100 }));
  const doc = document([stroke(points)]);
  assert.throws(() => prepareDrawing(doc, freshDrawingSettings()), error =>
    error instanceof Error && /Attempt heavy/.test(error.message) && 'retryable' in error && !!error.retryable);
  const heavy = prepareDrawing(doc, freshDrawingSettings(), true);
  assert.equal(heavy.packet.segments.length, 1601);
  assert.equal(doc.strokes[0].points.length, 1602);
});

test('closed ribbon preserves its center as a separate cell without filling the outside frame', () => {
  const points = Array.from({ length: 65 }, (_, i) => ({ x: 300 + Math.cos(i / 64 * Math.PI * 2) * 80,
    y: 160 + Math.sin(i / 64 * Math.PI * 2) * 80 }));
  const settings = freshDrawingSettings(); settings.interpretation = 'ribbons'; settings.ribbon.width = 10;
  const result = prepareDrawing(document([stroke(points, { closed: true })]), settings), graph = buildGrid(result.packet);
  assert.ok(graph.area > 0 && graph.area < 600 * 337.5);
  assert.ok(graph.sourceFills!.some(f => f === null));
  assert.ok(graph.sourceFills!.some(f => f?.color === '#de2040'));
});

test('painting traverses branches without duplicates or false connecting edges', () => {
  const result = prepareDrawing(document([
    stroke(square()), stroke([{ x: 50, y: 50 }, { x: 150, y: 150 }], { id: 'stroke-2' }),
  ]), freshDrawingSettings()), graph = buildGrid(result.packet);
  const paths = graphPaintPaths(graph);
  assert.equal(paths.reduce((n, p) => n + p.vertices.length - 1, 0), graph.edges.filter(e => e.kind !== 'frame').length);
  assert.deepEqual(parsePacket(JSON.stringify(result.packet)), result.packet);
});

test('in-frame wrapped samples cross the torus seam instead of spanning the frame', () => {
  const doc = {
    format: 'awl-drawing', version: 1, width: 600, height: 600, seed: 1,
    strokes: [{ id: 'wrapped', source: 'pointer-master', color: '#ff0000', opacity: 1, width: 2, seed: 1,
      points: [[500, 300], [560, 310], [20, 300], [100, 320], [160, 300]].map(([x, y], time) => ({ x, y, time })) }],
  };
  const prepared = prepareDrawing(doc as never, freshDrawingSettings());
  assert.equal(prepared.packet.segments.filter(s => Math.abs(s.a.x - s.b.x) > 300).length, 0);
  assert.equal(prepared.packet.drawing?.seams.length, 1);
});
