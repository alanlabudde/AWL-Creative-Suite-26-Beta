import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  clampPendulumReduction, pendulumDetailFromReduction, pendulumPixelToleranceFromReduction,
  pendulumReductionFromDetail, pendulumReductionFromTolerance, pendulumToleranceFromReduction,
  parsePendulumFrame,
} from './pendulum-source';

test('the shared simplification scale maps to the existing 0–20 tolerance contract', () => {
  assert.equal(pendulumReductionFromTolerance(0), 0);
  assert.equal(pendulumReductionFromTolerance(10), 500);
  assert.equal(pendulumReductionFromTolerance(20), 1000);
  assert.equal(pendulumToleranceFromReduction(500), 10);
  assert.equal(pendulumToleranceFromReduction(1000), 20);
  assert.ok(
    Math.abs(pendulumReductionFromTolerance(pendulumToleranceFromReduction(810)) - 810) < 1e-9,
    'the 810% LTCC position maps back to the same shared live-slider setting',
  );
  assert.equal(pendulumDetailFromReduction(810), 19);
  assert.equal(pendulumReductionFromDetail(19), 810,
    'the LTCC detail conversion and parent simplification percentage must be exact inverses');
  assert.ok(Math.abs(pendulumPixelToleranceFromReduction(810) - 32.905) < 1e-9,
    'the visible readout must use the same quadratic pixel tolerance as simplification');
  assert.equal(pendulumPixelToleranceFromReduction(0), 0);
  assert.equal(pendulumPixelToleranceFromReduction(1000), 50.1);
  assert.equal(clampPendulumReduction(-1), 0);
  assert.equal(clampPendulumReduction(1200), 1000);
});

test('frame metadata accepts valid square and HDTV sizes and rejects malformed sizes', () => {
  assert.deepEqual(parsePendulumFrame({ width: 600, height: 600 }), { width: 600, height: 600 });
  assert.deepEqual(parsePendulumFrame({ width: 1024, height: 576 }), { width: 1024, height: 576 });
  assert.equal(parsePendulumFrame({ width: 0, height: 576 }), null);
  assert.equal(parsePendulumFrame(null), null);
});
