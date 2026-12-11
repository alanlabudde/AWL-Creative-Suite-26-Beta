import {
  resolveSimplificationTolerance, simplifyRdpIndices,
} from '../../lib/ltcc/drawing-simplification';

export type LivePathPoint = { x: number; y: number };

const livePathMasters = new WeakMap<object, readonly LivePathPoint[]>();

/**
 * Returns a simplified view of pointer samples without changing the source
 * array. Callers can retain the original samples and re-run this at any
 * tolerance, including zero, to recover every point.
 */
export function simplifyLivePath<T extends LivePathPoint>(points: readonly T[], tolerance: number): T[] {
  const master = (livePathMasters.get(points as object) as readonly T[] | undefined) ?? points;
  if (master.length < 3 || !Number.isFinite(tolerance) || tolerance <= 0) {
    const restored = [...master];
    livePathMasters.set(restored, master);
    return restored;
  }
  const effectiveTolerance = resolveSimplificationTolerance(tolerance);
  const reduced = simplifyRdpIndices(master, effectiveTolerance).map(index => master[index]);
  livePathMasters.set(reduced, master);
  return reduced;
}

/** Speed response only replaces the base width when explicitly enabled. */
export function resolveDrawingWidth(baseWidth: number, speedWidthEnabled: boolean, speedWidth: number): number {
  return speedWidthEnabled ? speedWidth : baseWidth;
}
