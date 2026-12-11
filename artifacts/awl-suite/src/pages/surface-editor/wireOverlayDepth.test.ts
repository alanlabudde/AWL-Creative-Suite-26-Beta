import assert from 'node:assert/strict';
import test from 'node:test';
import { wireOverlayDepth } from './wireOverlayDepth.ts';

test('only overlay biases faces, leaving mesh-only and solid-only modes unchanged', () => {
  for (const mode of ['mesh', 'surface']) {
    assert.deepEqual(wireOverlayDepth(mode, 12), {
      polygonOffset: false, polygonOffsetFactor: 0, polygonOffsetUnits: 0,
    });
  }
  assert.equal(wireOverlayDepth('overlay', 12).polygonOffset, true);
});

test('overlay bias covers wider line footprints and stays finite at extreme inputs', () => {
  assert.ok(wireOverlayDepth('overlay', 12).polygonOffsetFactor >
    wireOverlayDepth('overlay', 1.5).polygonOffsetFactor);
  for (const width of [0, .25, 1.5, 12, 111, 10000, NaN, Infinity]) {
    const state = wireOverlayDepth('overlay', width);
    assert.ok(Number.isFinite(state.polygonOffsetFactor));
    assert.ok(state.polygonOffsetFactor >= 1 && state.polygonOffsetFactor < 80);
    assert.equal(state.polygonOffsetUnits, 1);
  }
});
