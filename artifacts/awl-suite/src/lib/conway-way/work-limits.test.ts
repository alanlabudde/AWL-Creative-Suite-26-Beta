import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkWorkLimit, TransformLimitError, UnsupportedOperationError, transformErrorDetails, WORK_LIMITS } from './work-limits';
test('soft limits offer a genuine higher-budget retry, not an identical rerun', () => {
  for (const kind of ['elements', 'halfEdges', 'ancestry'] as const) {
    const work = WORK_LIMITS.normal[kind] + 1;
    assert.throws(() => checkWorkLimit(work, kind, false), e => e instanceof TransformLimitError && e.retryable);
    assert.doesNotThrow(() => checkWorkLimit(work, kind, true));
    assert.throws(() => checkWorkLimit(WORK_LIMITS.heavy[kind] + 1, kind, false), e => e instanceof TransformLimitError && !e.retryable);
    assert.throws(() => checkWorkLimit(WORK_LIMITS.heavy[kind] + 1, kind, true), e => e instanceof TransformLimitError && !e.retryable);
  }
  assert.equal(WORK_LIMITS.normal.milliseconds, 20000);
  assert.equal(WORK_LIMITS.heavy.milliseconds, 90000);
});
test('worker sends retry eligibility only for work limits, not invalid operations', () => {
  assert.equal(transformErrorDetails(new TransformLimitError('Heavy', true)).retryable, true);
  assert.equal(transformErrorDetails(new TransformLimitError('Safety ceiling', false)).retryable, false);
  assert.deepEqual(transformErrorDetails(new TransformLimitError('Heavy', true)), {
    error: 'Heavy', retryable: true, failureKind: 'complexity',
  });
  assert.deepEqual(transformErrorDetails(new UnsupportedOperationError('Not available in 2D')), {
    error: 'Not available in 2D', retryable: false, failureKind: 'unsupported',
  });
  assert.deepEqual(transformErrorDetails(new Error('Requires triangular faces')), {
    error: 'Requires triangular faces', retryable: false, failureKind: 'error',
  });
});
