export type PathPoint = { x: number; y: number };
const EPS = 1e-11;
const cross = (a: PathPoint, b: PathPoint, c: PathPoint) =>
  (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
const samePoint = (a: PathPoint, b: PathPoint) =>
  Math.abs(a.x - b.x) < EPS && Math.abs(a.y - b.y) < EPS;

function onSegment(p: PathPoint, a: PathPoint, b: PathPoint) {
  return Math.abs(cross(a, b, p)) <= EPS
    && p.x >= Math.min(a.x, b.x) - EPS && p.x <= Math.max(a.x, b.x) + EPS
    && p.y >= Math.min(a.y, b.y) - EPS && p.y <= Math.max(a.y, b.y) + EPS;
}

/** Includes X crossings, T contacts, shared endpoints and collinear overlaps.
 * Only an ordinary consecutive-segment join may be explicitly allowed.
 */
export function pathSegmentsConflict(
  a: PathPoint, b: PathPoint, c: PathPoint, d: PathPoint, allowSharedEndpoint = false,
) {
  if (Math.max(a.x, b.x) < Math.min(c.x, d.x) - EPS
    || Math.max(c.x, d.x) < Math.min(a.x, b.x) - EPS
    || Math.max(a.y, b.y) < Math.min(c.y, d.y) - EPS
    || Math.max(c.y, d.y) < Math.min(a.y, b.y) - EPS) return false;
  if (allowSharedEndpoint) {
    const common = samePoint(a, c) || samePoint(a, d) ? a
      : samePoint(b, c) || samePoint(b, d) ? b : undefined;
    if (common) {
      const u = samePoint(common, a) ? b : a;
      const v = samePoint(common, c) ? d : c;
      return Math.abs(cross(common, u, v)) <= EPS
        && (u.x - common.x) * (v.x - common.x) + (u.y - common.y) * (v.y - common.y) > EPS;
    }
  }
  const abC = cross(a, b, c);
  const abD = cross(a, b, d);
  const cdA = cross(c, d, a);
  const cdB = cross(c, d, b);
  if (((abC > EPS && abD < -EPS) || (abC < -EPS && abD > EPS))
    && ((cdA > EPS && cdB < -EPS) || (cdA < -EPS && cdB > EPS))) return true;
  return onSegment(c, a, b) || onSegment(d, a, b) || onSegment(a, c, d) || onSegment(b, c, d);
}

function pointSegmentDistance2(p: PathPoint, a: PathPoint, b: PathPoint) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const denominator = dx * dx + dy * dy;
  const t = denominator ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / denominator)) : 0;
  return (p.x - a.x - t * dx) ** 2 + (p.y - a.y - t * dy) ** 2;
}

export function pathSegmentDistance2(a: PathPoint, b: PathPoint, c: PathPoint, d: PathPoint) {
  if (pathSegmentsConflict(a, b, c, d)) return 0;
  return Math.min(
    pointSegmentDistance2(a, c, d), pointSegmentDistance2(b, c, d),
    pointSegmentDistance2(c, a, b), pointSegmentDistance2(d, a, b),
  );
}

/** Conservative distance between NON-consecutive portions of one open line.
 * Spatial buckets avoid a full quadratic scan while dragging the camera.
 * A zero result means touching/crossing, including a degenerate projection.
 */
export function simplePathSegmentClearances(points: readonly PathPoint[]): number[] {
  if (points.length < 4) return points.slice(1).map(() => Infinity);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  points.forEach(point => {
    minX = Math.min(minX, point.x); maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y); maxY = Math.max(maxY, point.y);
  });
  const cell = Math.max(maxX - minX, maxY - minY) / Math.sqrt(points.length);
  if (!Number.isFinite(cell) || cell < EPS) return points.slice(1).map(() => 0);
  const buckets = new Map<string, number[]>();
  const bounds = points.slice(1).map((point, index) => ({
    minX: Math.min(point.x, points[index].x), maxX: Math.max(point.x, points[index].x),
    minY: Math.min(point.y, points[index].y), maxY: Math.max(point.y, points[index].y),
  }));
  bounds.forEach((box, index) => {
    for (let x = Math.floor(box.minX / cell); x <= Math.floor(box.maxX / cell); x += 1) {
      for (let y = Math.floor(box.minY / cell); y <= Math.floor(box.maxY / cell); y += 1) {
        const key = `${x},${y}`;
        const bucket = buckets.get(key) ?? [];
        bucket.push(index);
        buckets.set(key, bucket);
      }
    }
  });
  // Underestimating clearance is safe. Only pairs closer than this initial
  // bound need testing, and an expanded bounding box finds every such pair.
  const clearances = bounds.map(() => cell);
  for (let index = 0; index < bounds.length; index += 1) {
    const box = bounds[index];
    const seen = new Set<number>();
    let best = clearances[index];
    for (let x = Math.floor((box.minX - best) / cell); x <= Math.floor((box.maxX + best) / cell); x += 1) {
      for (let y = Math.floor((box.minY - best) / cell); y <= Math.floor((box.maxY + best) / cell); y += 1) {
        for (const other of buckets.get(`${x},${y}`) ?? []) {
          if (Math.abs(other - index) <= 1 || seen.has(other)) continue;
          seen.add(other);
          const candidate = bounds[other];
          const gapX = Math.max(0, box.minX - candidate.maxX, candidate.minX - box.maxX);
          const gapY = Math.max(0, box.minY - candidate.maxY, candidate.minY - box.maxY);
          if (gapX * gapX + gapY * gapY >= best * best) continue;
          best = Math.min(best, Math.sqrt(pathSegmentDistance2(
            points[index], points[index + 1], points[other], points[other + 1],
          )));
          if (best <= EPS) best = 0;
        }
      }
    }
    clearances[index] = best;
  }
  return clearances;
}

export function simplePathClearance(points: readonly PathPoint[]): number {
  return simplePathSegmentClearances(points).reduce((best, value) => Math.min(best, value), Infinity);
}
