import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDrawingSettings } from './document';
import { buildRailroadArtwork, paintRailroadArtwork } from './railroad';
import type { DrawingDocument } from './types';

const document = (points = [{ x: 100, y: 100 }, { x: 300, y: 100 }]): DrawingDocument => ({
  format: 'awl-drawing', version: 1, width: 1024, height: 576, seed: 17,
  strokes: [{ id: 's1', source: 'manual', seed: 17, color: '#ff0000', opacity: .6, width: 2, points }],
});

test('railroad art contains two rails and shared crossbars, not the center path', () => {
  const doc = document(), before = JSON.stringify(doc);
  const artwork = buildRailroadArtwork(doc, freshDrawingSettings().ribbon);
  assert.equal(artwork.sourcePoints, 2);
  assert.equal(artwork.segments.length, 16); // 10 side pieces + 6 unique crossbars
  assert.ok(artwork.segments.every(s => s.color === '#ff0000' && s.opacity === .6));
  assert.ok(artwork.segments.filter(s => s.a.y === s.b.y).every(s => s.a.y === 90 || s.a.y === 110));
  assert.equal(JSON.stringify(doc), before);
});

test('railroad art wraps to exact HDTV edges without a false across-frame diagonal', () => {
  const artwork = buildRailroadArtwork(document([{ x: 1000, y: 560 }, { x: 1050, y: 590 }]), freshDrawingSettings().ribbon);
  assert.ok(artwork.segments.some(s => s.a.x === 0 || s.b.x === 0));
  assert.ok(artwork.segments.some(s => s.a.y === 0 || s.b.y === 0));
  assert.ok(artwork.segments.every(s => [s.a, s.b].every(p => p.x >= 0 && p.x <= 1024 && p.y >= 0 && p.y <= 576)));
  assert.ok(artwork.segments.every(s => Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y) < 80));
});

test('railroad golden spacing is reproducible and changes only with the chosen seed', () => {
  const settings = { ...freshDrawingSettings().ribbon, spacingMode: 'golden' as const };
  const doc = document(), a = buildRailroadArtwork(doc, settings);
  assert.deepEqual(buildRailroadArtwork(doc, settings), a);
  assert.notDeepEqual(buildRailroadArtwork(doc, { ...settings, seed: settings.seed + 1 }), a);
});

test('railroad painting uses the same frame and scaled geometry for screen and image saving', () => {
  const artwork = buildRailroadArtwork(document(), freshDrawingSettings().ribbon);
  const scales: number[][] = [], rects: number[][] = [], points: number[][] = [];
  let restored = false;
  const ctx = { save() {}, restore() { restored = true; }, clearRect() { assert.fail('Do not erase the opaque cover hiding the center paths.'); }, beginPath() {}, clip() {}, fillRect() {},
    scale: (...a: number[]) => scales.push(a), rect: (...a: number[]) => rects.push(a),
    moveTo: (...a: number[]) => points.push(a), lineTo() {}, stroke() {} } as unknown as CanvasRenderingContext2D;
  paintRailroadArtwork(ctx, artwork, { lineWidth: 2, scale: 4, background: '#ffffff' });
  assert.deepEqual(scales, [[4, 4]]);
  assert.deepEqual(rects, [[0, 0, 1024, 576]]);
  assert.ok(points.some(([x, y]) => x === 100 && y === 90));
  assert.equal(restored, true);
});
