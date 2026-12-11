import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { DrawingDocument } from '../../lib/conway-way/drawing/types';
import { moveVectorPoint } from './vectorPointEditing';

const document: DrawingDocument = {
  format: 'awl-drawing', version: 1, width: 100, height: 80, seed: 1,
  strokes: [
    {
      id: 'first', source: 'pendulum-0', color: '#fff', width: 2, opacity: 1, seed: 1,
      points: [{ x: 10, y: 10 }, { x: 30, y: 10 }],
    },
    {
      id: 'second', source: 'gravity-1', color: '#f00', width: 3, opacity: 0.8, seed: 2,
      points: [{ x: 90, y: 10 }, { x: 70, y: 20 }],
    },
  ],
};

test('moving a vector vertex preserves its master point and snaps across the torus seam', () => {
  const result = moveVectorPoint(document, {
    strokeId: 'first', pointIndex: 0, x: 96, y: 11,
  }, 10);

  assert.equal(result.moved, true);
  assert.deepEqual(result.snappedTo, { strokeId: 'second', pointIndex: 0 });
  assert.deepEqual(result.document.strokes[0].points[0], { x: 90, y: 10 });
  assert.deepEqual(document.strokes[0].points[0], { x: 10, y: 10 },
    'editing must not mutate the undo snapshot/master document');
});

test('moving a vertex away from others changes only that stroke', () => {
  const result = moveVectorPoint(document, {
    strokeId: 'first', pointIndex: 1, x: 45, y: 33,
  });

  assert.equal(result.moved, true);
  assert.equal(result.snappedTo, undefined);
  assert.deepEqual(result.document.strokes[0].points[1], { x: 45, y: 33 });
  assert.deepEqual(result.document.strokes[1], document.strokes[1]);
});

test('invalid vertex indexes are ignored without changing the document', () => {
  const result = moveVectorPoint(document, {
    strokeId: 'first', pointIndex: 8, x: 1, y: 1,
  });

  assert.equal(result.moved, false);
  assert.equal(result.document, document);
});

const openLoop: DrawingDocument = {
  format: 'awl-drawing', version: 1, width: 200, height: 200, seed: 1,
  strokes: [{
    id: 'loop', source: 'pointer-master', color: '#fff', width: 2, opacity: 1, seed: 1,
    points: [{ x: 50, y: 50 }, { x: 150, y: 50 }, { x: 150, y: 150 }, { x: 62, y: 140 }],
  }],
};

test('dropping one end near the other end closes the line into a polygon', () => {
  const result = moveVectorPoint(openLoop, { strokeId: 'loop', pointIndex: 3, x: 58, y: 60 });
  assert.equal(result.moved, true);
  assert.equal(result.closed, true);
  assert.equal(result.document.strokes[0].closed, true);
  assert.deepEqual(result.document.strokes[0].points[3], { x: 50, y: 50 });
});

test('dragging a visible vertex bends the master points up to its neighbors', () => {
  const dense: DrawingDocument = {
    ...openLoop,
    strokes: [{
      ...openLoop.strokes[0],
      points: Array.from({ length: 9 }, (_, index) => ({ x: 20 + index * 10, y: 100 })),
    }],
  };
  const result = moveVectorPoint(dense, {
    strokeId: 'loop', pointIndex: 4, x: 60, y: 60, influenceStart: 0, influenceEnd: 8,
  });
  const points = result.document.strokes[0].points;
  assert.deepEqual(points[0], { x: 20, y: 100 });
  assert.deepEqual(points[8], { x: 100, y: 100 });
  assert.deepEqual(points[4], { x: 60, y: 60 });
  assert.deepEqual(points[2], { x: 40, y: 80 });
  assert.deepEqual(points[6], { x: 80, y: 80 });
});
