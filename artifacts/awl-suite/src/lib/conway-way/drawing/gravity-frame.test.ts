import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { useGravityPen, type GravityPenRefs, type GravityPenDrawState, type GravityPenDrawFns } from '../../../pages/app6/useGravityPen';

type Moon = { x: number; y: number; vx: number; vy: number; mass: number; prevX?: number; prevY?: number;
  crossedBoundary?: boolean; hasPrev?: boolean };

/** Exercise the actual hook's physics, not a duplicate minimum-image formula. */
function runStep(width: number, height: number | undefined, moons: Moon[],
  nodes: { x: number; y: number; mass: number }[] = [], gravity = 0, dt = 1) {
  const refs = {
    moonsRef: { current: moons }, gravNodesRef: { current: nodes },
    gravGRef: { current: gravity }, gravMoonMassLogRef: { current: 0 },
    globalMoonMassActiveRef: { current: false }, globalMoonMassValueRef: { current: 1 },
    gravMaxSpeedRef: { current: 10_000 }, gravMinDistRef: { current: 1 },
  } as unknown as GravityPenRefs;
  let step: ((dt: number) => void) | undefined;
  function Probe() {
    const state = { TORUS_SIZE: width, ...(height === undefined ? {} : { TORUS_HEIGHT: height }) } as GravityPenDrawState;
    step = useGravityPen(refs, state, {} as GravityPenDrawFns).gravityPenStep;
    return null;
  }
  renderToStaticMarkup(createElement(Probe));
  assert.ok(step);
  step(dt);
}

test('gravity movement wraps independently at both HDTV periods', () => {
  const moon: Moon = { x: 1020, y: 570, vx: 8, vy: 12, mass: 1 };
  runStep(1024, 576, [moon]);
  assert.equal(moon.x, 4);
  assert.equal(moon.y, 6);
  assert.equal(moon.prevX, 1020);
  assert.equal(moon.prevY, 570);
  assert.equal(moon.crossedBoundary, true);
});

test('gravity nodes attract across the short vertical seam, not across the square period', () => {
  const moon: Moon = { x: 100, y: 572, vx: 0, vy: 0, mass: 1 };
  runStep(1024, 576, [moon], [{ x: 100, y: 4, mass: 1 }], 100, .01);
  assert.equal(moon.vx, 0);
  assert.ok(Math.abs(moon.vy - 100 / 64 * .01) < 1e-10);
});

test('mutual gravity uses the HDTV seam and preserves equal opposite acceleration', () => {
  const a: Moon = { x: 100, y: 572, vx: 0, vy: 0, mass: 1 };
  const b: Moon = { x: 100, y: 4, vx: 0, vy: 0, mass: 1 };
  runStep(1024, 576, [a, b], [], 100, .01);
  assert.ok(a.vy > 0);
  assert.ok(b.vy < 0);
  assert.ok(Math.abs(a.vy + b.vy) < 1e-10);
});

test('omitting a separate height preserves the old square behavior', () => {
  const moon: Moon = { x: 590, y: 590, vx: 20, vy: 20, mass: 1 };
  runStep(600, undefined, [moon]);
  assert.equal(moon.x, 10);
  assert.equal(moon.y, 10);
});
