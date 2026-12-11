import { test } from 'node:test';
import assert from 'node:assert/strict';
import { frameOffset, placeBar, computeFrameRect, HELP_ITEMS, FRAME_BAR_HEIGHT, FRAME_TOP_RESERVE } from './frameBarLayout';

for (const [name, vw, vh, w, h] of [
  ['iPad square', 1024, 768, 600, 600], ['iPad HDTV', 1024, 768, 960, 540],
  ['short HDTV', 1280, 560, 960, 540], ['phone square', 402, 874, 600, 600], ['tiny', 400, 300, 960, 540],
] as const) {
  test(`bar never overlaps frame: ${name}`, () => {
    const off = frameOffset(vw, vh, w, h);
    assert.ok(off.y >= FRAME_TOP_RESERVE);
    const pos = placeBar(computeFrameRect(null, off, w, h), vw);
    assert.ok(pos.top >= 4);
    assert.ok(pos.top + FRAME_BAR_HEIGHT <= off.y, `bar bottom ${pos.top + FRAME_BAR_HEIGHT} > frame top ${off.y}`);
    assert.ok(pos.left >= 4 && pos.left + pos.width <= Math.max(vw - 4, pos.left + 200));
  });
}

test('frame stays centred when there is room', () => {
  const off = frameOffset(1024, 1000, 600, 600);
  assert.equal(off.x, 212);
  assert.equal(off.y, FRAME_TOP_RESERVE + (1000 - FRAME_TOP_RESERVE - 600) / 2);
});

test('help is honest about bounded Conway', () => {
  const text = HELP_ITEMS.map(h => h[1]).join(' ');
  assert.match(text, /not toroidal/);
  assert.match(text, /not your painting|preview only/);
});

import { resolvePanelPos, PANEL_GAP, PANEL_HEADER } from './frameBarLayout';
const hdtvBar = { left: 32, top: 102, width: 960, height: 40 };
const overlaps = (x: number, y: number, w: number, h: number, b: typeof hdtvBar) =>
  x < b.left + b.width && x + w > b.left && y < b.top + b.height && y + h > b.top;

test('expanded panel default start is pushed below the toolbar (tester HDTV case)', () => {
  const r = resolvePanelPos({ x: 8, y: 52 }, { width: 320, height: 700 }, hdtvBar, 1024, 768);
  assert.equal(r.y, 142 + PANEL_GAP);
  assert.ok(!overlaps(r.x, r.y, 320, 700, hdtvBar));
  assert.equal(r.bodyMax, 768 - r.y - PANEL_HEADER - 8);
});
test('collapsed header above toolbar stays when no overlap', () => {
  const r = resolvePanelPos({ x: 8, y: 52 }, { width: 320, height: 32 }, hdtvBar, 1024, 768);
  assert.equal(r.y, 52);
});
test('dragging onto the toolbar resolves below it', () => {
  const r = resolvePanelPos({ x: 400, y: 110 }, { width: 320, height: 400 }, hdtvBar, 1024, 768);
  assert.ok(!overlaps(r.x, r.y, 320, 400, hdtvBar));
});
test('no horizontal overlap keeps wanted spot; clamps into viewport', () => {
  const r = resolvePanelPos({ x: 2000, y: 5000 }, { width: 320, height: 400 }, { ...hdtvBar, width: 100 }, 1024, 768);
  assert.ok(r.x <= 1024 - 120 && r.y <= 768 - PANEL_HEADER);
  assert.ok(r.bodyMax >= 80);
});
