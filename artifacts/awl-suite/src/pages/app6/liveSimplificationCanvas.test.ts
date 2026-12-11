import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { DrawingDocument } from '../../lib/conway-way/drawing/types';
import {
  LatestOnlyTaskQueue,
  createLiveSimplificationDocument,
  isLiveSimplificationSource,
  resolveLiveSimplificationTarget,
} from './liveSimplificationCanvas';
import { simplifyDrawingDocument } from '../../lib/ltcc/drawing-simplification';

test('non-simplified strokes stay on the artwork canvas instead of a cleared preview layer', () => {
  const artwork = { name: 'artwork' };
  const preview = { name: 'preview' };
  assert.equal(resolveLiveSimplificationTarget(artwork, preview, true, false), artwork);
  assert.equal(resolveLiveSimplificationTarget(artwork, preview, false, true), artwork);
  assert.equal(resolveLiveSimplificationTarget(artwork, null, true, true), artwork);
  assert.equal(resolveLiveSimplificationTarget(artwork, preview, true, true), preview);
});

test('live preview calculations run serially and discard superseded slider states', async () => {
  const queue = new LatestOnlyTaskQueue(0);
  const ran: string[] = [];
  let releaseFirst!: () => void;
  let finishLatest!: () => void;
  const firstStarted = new Promise<void>(resolve => {
    releaseFirst = resolve;
  });
  const latestFinished = new Promise<void>(resolve => {
    finishLatest = resolve;
  });

  queue.enqueue(async () => {
    ran.push('first');
    await firstStarted;
  });
  queue.enqueue(async () => { ran.push('superseded'); });
  queue.enqueue(async () => {
    ran.push('latest');
    finishLatest();
  });

  await Promise.resolve();
  assert.deepEqual(ran, ['first'], 'only one worker calculation should run at a time');
  releaseFirst();
  await latestFinished;
  await Promise.resolve();
  assert.deepEqual(ran, ['first', 'latest'],
    'rapid slider updates should skip obsolete calculations and finish at the latest value');
});

test('live preview queue rate-limits starts and runs only the latest pending snapshot', async () => {
  const queue = new LatestOnlyTaskQueue(35);
  const starts: Array<{ value: string; time: number }> = [];
  let releaseFirst!: () => void;
  const firstFinished = new Promise<void>(resolve => {
    releaseFirst = resolve;
  });
  let latestFinished!: () => void;
  const latestDone = new Promise<void>(resolve => {
    latestFinished = resolve;
  });

  queue.enqueue(async () => {
    starts.push({ value: 'first', time: Date.now() });
    await firstFinished;
  });
  await new Promise(resolve => setTimeout(resolve, 5));
  queue.enqueue(async () => { starts.push({ value: 'stale', time: Date.now() }); });
  queue.enqueue(async () => {
    starts.push({ value: 'latest', time: Date.now() });
    latestFinished();
  });

  releaseFirst();
  await latestDone;
  assert.deepEqual(starts.map(start => start.value), ['first', 'latest']);
  assert.ok(starts[1].time - starts[0].time >= 30,
    'calculations must not restart immediately after a worker completes');
});

test('clearing the live preview queue cancels a scheduled pending calculation', async () => {
  const queue = new LatestOnlyTaskQueue(50);
  let runs = 0;

  queue.enqueue(async () => { runs++; });
  await new Promise(resolve => setTimeout(resolve, 0));
  queue.enqueue(async () => { runs++; });
  queue.clear();
  await new Promise(resolve => setTimeout(resolve, 60));
  assert.equal(runs, 1, 'clear should discard pending work and its rate-limit timer');
});

test('live canvas derives simplified paths from the retained pointer master', () => {
  const source: DrawingDocument = {
    format: 'awl-drawing', version: 1, width: 100, height: 80, seed: 1,
    strokes: [
      { id: 'live', source: 'live-pointer-master', color: '#123456', width: 3, opacity: 0.8, seed: 1,
        points: [{ x: 90, y: 20 }, { x: 110, y: 20 }],
        masterPoints: [{ x: 90, y: 20 }, { x: 100, y: 22 }, { x: 110, y: 20 }] },
      { id: 'older', source: 'pointer-master', color: '#ff0000', width: 2, opacity: 1, seed: 2,
        points: [{ x: 1, y: 1 }, { x: 2, y: 2 }] },
      { id: 'raster-neighbor', source: 'manual', color: '#00ff00', width: 2, opacity: 1, seed: 3,
        points: [{ x: 3, y: 3 }, { x: 4, y: 4 }] },
      { id: 'pendulum', source: 'pendulum-0', color: '#ffffff', width: 2, opacity: 0.8, seed: 4,
        points: [{ x: 8, y: 8 }, { x: 9, y: 10 }, { x: 10, y: 12 }] },
      { id: 'gravity', source: 'gravity-moon-1', color: '#aabbcc', width: 2, opacity: 0.7, seed: 5,
        points: [{ x: 12, y: 8 }, { x: 13, y: 10 }, { x: 14, y: 12 }] },
      { id: 'auto', source: 'auto', color: '#abcdef', width: 2, opacity: 1, seed: 6,
        points: [{ x: 15, y: 8 }, { x: 16, y: 10 }] },
    ],
  };
  const result = createLiveSimplificationDocument(source, [
    { x: 20, y: 30, time: 1, color: '#abcdef', width: 4, opacity: 0.6 },
    { x: 25, y: 31, time: 2, color: '#abcdef', width: 4, opacity: 0.6 },
  ], { color: '#abcdef', width: 4, opacity: 0.6, blendMode: 'source-over' });

  assert.deepEqual(result.strokes.map(stroke => stroke.source), [
    'live-pointer-master', 'pendulum-0', 'gravity-moon-1', 'live-pointer-master',
  ]);
  assert.equal(result.strokes[0].points.length, 3,
    'the full master is restored before every live slider update');
  assert.equal(result.strokes[0].masterPoints?.length, 3,
    'the master remains explicitly available across document transfer');
  assert.equal(result.strokes[3].points[1].x, 25,
    'an in-progress stroke is included in a slider redraw');
  assert.equal(result.strokes[1].points.length, 3,
    'pendulum trails are included in the replaceable live vector layer');
  assert.equal(source.strokes.length, 6, 'the source document is not modified');
  assert.equal(source.strokes[0].points.length, 2, 'building a transfer snapshot does not alter the displayed view');
  assert.equal(isLiveSimplificationSource('pendulum-0'), true);
  assert.equal(isLiveSimplificationSource('gravity-moon-1'), true);
  assert.equal(isLiveSimplificationSource('auto'), false);
});

test('live canvas keeps a full master when it receives an already-reduced view', () => {
  const masterPoints = Array.from({ length: 81 }, (_, index) => ({
    x: index * 2, y: 35 * Math.sin(index * 0.16), time: index,
  }));
  const source: DrawingDocument = {
    format: 'awl-drawing', version: 1, width: 200, height: 80, seed: 1,
    strokes: [{
      id: 'reduced', source: 'live-pointer-master', color: '#123456',
      width: 3, opacity: 1, seed: 1, points: [masterPoints[0], masterPoints.at(-1)!],
      masterPoints,
    }],
  };

  const canvasDocument = createLiveSimplificationDocument(source, [], {
    color: '#123456', width: 3, opacity: 1, blendMode: 'source-over',
  });
  const restored = simplifyDrawingDocument(canvasDocument, 0);

  assert.equal(restored.sourcePoints, masterPoints.length);
  assert.deepEqual(restored.document.strokes[0].points, masterPoints,
    'the minimum slider setting must use the preserved master rather than the reduced view');
  assert.equal(source.strokes[0].points.length, 2,
    'the live preview must not mutate the retained source document');
});

test('the live slider changes pendulum linework and restores all samples at minimum', () => {
  const points = Array.from({ length: 101 }, (_, index) => ({
    x: index * 4,
    y: 45 + Math.sin(index * 0.23) * 2,
  }));
  const source: DrawingDocument = {
    format: 'awl-drawing', version: 1, width: 500, height: 100, seed: 1,
    strokes: [{
      id: 'pendulum-0', source: 'pendulum-0', color: '#ffffff',
      width: 3, opacity: 1, seed: 1, points,
    }],
  };
  const liveDocument = createLiveSimplificationDocument(source, [], {
    color: '#ffffff', width: 3, opacity: 1, blendMode: 'source-over',
  });
  const simplified = simplifyDrawingDocument(liveDocument, 20);
  const restored = simplifyDrawingDocument(liveDocument, 0);

  assert.ok(simplified.document.strokes[0].points.length < points.length,
    'a strong slider setting visibly reduces the pendulum line vertices');
  assert.equal(restored.document.strokes[0].points.length, points.length,
    'the minimum slider setting restores the full pendulum source line');
});
