import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { DrawingDocument } from '../../lib/conway-way/drawing/types';
import {
  findNearbyStrokeEndpoint,
  pointAtNearestTorusImage,
  screenRadiusToDrawingUnits,
} from './endpointJoining';

const document: DrawingDocument = {
  format: 'awl-drawing', version: 1, width: 100, height: 80, seed: 1,
  strokes: [
    {
      id: 'vertical', source: 'live-pointer-master', color: '#fff', width: 2, opacity: 1, seed: 1,
      points: [{ x: 40, y: 10 }, { x: 40, y: 79 }],
    },
    {
      id: 'unrelated', source: 'pendulum-0', color: '#fff', width: 2, opacity: 1, seed: 2,
      points: [{ x: 41, y: 79 }, { x: 55, y: 79 }],
    },
    {
      id: 'corner', source: 'pointer-master', color: '#fff', width: 2, opacity: 1, seed: 3,
      points: [{ x: 99, y: 79 }, { x: 99, y: 60 }],
    },
  ],
};

test('finds the nearest open endpoint across a torus corner', () => {
  const join = findNearbyStrokeEndpoint(document, { x: 2, y: -1 }, 5);
  assert.deepEqual(join, {
    strokeId: 'corner',
    side: 'start',
    point: { x: -1, y: -1 },
    distance: 3,
  });
});

test('does not connect mid-line points, unrelated paths, or distant endpoints', () => {
  assert.equal(findNearbyStrokeEndpoint(document, { x: 42, y: 45 }, 5), null);
  assert.equal(findNearbyStrokeEndpoint(document, { x: 55, y: 60 }, 5), null);
  assert.equal(findNearbyStrokeEndpoint(
    document, { x: 40, y: 79 }, 5, document, new Set(['vertical']),
  ), null);
});

test('keeps the requested snap radius in CSS pixels and returns the closest tile image', () => {
  assert.equal(screenRadiusToDrawingUnits(10, 600, 300), 20);
  assert.deepEqual(
    pointAtNearestTorusImage({ x: 99, y: 79 }, { x: 2, y: 1 }, { width: 100, height: 80 }),
    { x: -1, y: -1 },
  );
});
