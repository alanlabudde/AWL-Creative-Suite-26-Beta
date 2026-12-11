import type { Point2 } from '@/spectre-geometry';

export type DiskPackingSizingMode = 'edge-fit' | 'edge-scale';

/**
 * Returns the shortest distance from a point to a finite polygon edge.
 * This deliberately uses the finite segment rather than an infinite line so
 * the sizing remains valid for arbitrary convex polygons, including future
 * Ammann-derived tiles.
 */
export function pointToSegmentDistance(
  point: Point2,
  first: Point2,
  second: Point2,
) {
  const dx = second.x - first.x;
  const dy = second.y - first.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared <= 1e-18) {
    return Math.hypot(point.x - first.x, point.y - first.y);
  }
  const projection = Math.max(
    0,
    Math.min(
      1,
      ((point.x - first.x) * dx + (point.y - first.y) * dy) / lengthSquared,
    ),
  );
  return Math.hypot(
    point.x - (first.x + projection * dx),
    point.y - (first.y + projection * dy),
  );
}

/**
 * The largest circle centered at `center` that can fit inside the polygon
 * without crossing one of its edges. For a centered triangle this is its
 * inradius; for a future polygon family it is the same edge-clearance rule.
 */
export function polygonClearanceRadius(
  vertices: readonly Point2[],
  center: Point2,
) {
  if (vertices.length === 0) return 0;
  let minimum = Number.POSITIVE_INFINITY;
  vertices.forEach((first, index) => {
    const second = vertices[(index + 1) % vertices.length];
    minimum = Math.min(minimum, pointToSegmentDistance(center, first, second));
  });
  return Number.isFinite(minimum) ? Math.max(0, minimum) : 0;
}

export function maxClearanceRadius(radii: readonly number[]) {
  let maximum = 0;
  radii.forEach(radius => {
    maximum = Math.max(maximum, Number.isFinite(radius) ? radius : 0);
  });
  return Math.max(maximum, 1e-9);
}

export function normalizedClearanceRadius(radius: number, reference: number) {
  return Math.max(
    0.000001,
    Math.min(1, Math.max(0, radius) / Math.max(reference, 1e-9)),
  );
}