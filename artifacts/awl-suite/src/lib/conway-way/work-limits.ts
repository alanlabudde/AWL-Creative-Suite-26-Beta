export const WORK_LIMITS = {
  normal: { elements: 12000, halfEdges: 14000, ancestry: 30_000_000, milliseconds: 20000 },
  heavy: { elements: 24000, halfEdges: 28000, ancestry: 120_000_000, milliseconds: 90000 },
} as const;
export type OperationFailureKind = 'complexity' | 'unsupported' | 'error';
export class TransformLimitError extends Error {
  constructor(message: string, public retryable: boolean) { super(message); this.name = 'TransformLimitError'; }
}
export class UnsupportedOperationError extends Error {
  constructor(message: string) { super(message); this.name = 'UnsupportedOperationError'; }
}
export function checkWorkLimit(actual: number, kind: 'elements' | 'halfEdges' | 'ancestry', heavy: boolean) {
  const limit = WORK_LIMITS[heavy ? 'heavy' : 'normal'][kind];
  if (actual <= limit) return;
  const label = kind === 'elements' ? 'vertices or faces' : kind === 'halfEdges' ? 'polygon edge uses' : 'line-color calculations';
  const retryable = !heavy && actual <= WORK_LIMITS.heavy[kind];
  throw new TransformLimitError(
    `This transform needs ${actual.toLocaleString('en-US')} ${label}; the ${heavy ? 'extended' : 'normal'} limit is ${limit.toLocaleString('en-US')}.` +
    (retryable ? ' An extended attempt may work if you wait.' : ' Reduce the grid or undo a step; more waiting cannot bypass the safety ceiling.'),
    retryable,
  );
}
export function transformErrorDetails(error: unknown) {
  return {
    error: error instanceof Error ? error.message : String(error),
    retryable: error instanceof TransformLimitError && error.retryable,
    failureKind: error instanceof TransformLimitError ? 'complexity' as const
      : error instanceof UnsupportedOperationError ? 'unsupported' as const : 'error' as const,
  };
}
