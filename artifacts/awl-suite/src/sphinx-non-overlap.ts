import { createSphinxPatch, SPHINX_POLYGON, SPHINX_GENERATION_MAX } from './sphinx-geometry';
import { pathSegmentDistance2, pathSegmentsConflict, simplePathClearance, type PathPoint } from './simple-path-geometry';

type Center = PathPoint & { centerId?: string };
export type SphinxNonOverlapPath = {
  points: readonly Center[];
  centers: readonly Center[];
  segments: Array<{ vertices: Center[]; markerVertices: Center[] }>;
  clearance: number;
};
const cache = new Map<number, SphinxNonOverlapPath>();
const normalize = (p: PathPoint): PathPoint => ({
  x: (p.x - 1.5) / 3, y: (p.y - Math.sqrt(3) / 2) / 3,
});
const boundary = SPHINX_POLYGON.map(normalize);
const distance = (a: PathPoint, b: PathPoint) => Math.hypot(a.x - b.x, a.y - b.y);

function inside(point: PathPoint) {
  let result = false;
  boundary.forEach((a, index) => {
    const b = boundary[(index + 1) % boundary.length];
    const cross = (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x);
    if (Math.abs(cross) < 1e-11
      && point.x >= Math.min(a.x, b.x) - 1e-11 && point.x <= Math.max(a.x, b.x) + 1e-11
      && point.y >= Math.min(a.y, b.y) - 1e-11 && point.y <= Math.max(a.y, b.y) + 1e-11) {
      result = true;
      return;
    }
  });
  if (result) return true;
  boundary.forEach((a, index) => {
    const b = boundary[(index + 1) % boundary.length];
    if ((a.y > point.y) !== (b.y > point.y)
      && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) result = !result;
  });
  return result;
}

/** Test each interval separated by a parent-boundary intersection, not just
 * the midpoint: a short excursion across the concave notch must be rejected.
 */
export function segmentInsideSphinx(a: PathPoint, b: PathPoint) {
  const cuts = [0, 1];
  const dx = b.x - a.x, dy = b.y - a.y;
  boundary.forEach((p, index) => {
    const q = boundary[(index + 1) % boundary.length];
    const ex = q.x - p.x, ey = q.y - p.y;
    const denominator = dx * ey - dy * ex;
    if (Math.abs(denominator) < 1e-14) return;
    const t = ((p.x - a.x) * ey - (p.y - a.y) * ex) / denominator;
    const u = ((p.x - a.x) * dy - (p.y - a.y) * dx) / denominator;
    if (t > 0 && t < 1 && u >= -1e-11 && u <= 1 + 1e-11) cuts.push(t);
  });
  cuts.sort((u, v) => u - v);
  return cuts.slice(1).every((end, index) => {
    const t = (end + cuts[index]) / 2;
    return inside({ x: a.x + t * dx, y: a.y + t * dy });
  });
}

function nearbyPoints(points: readonly Center[], level: number) {
  const size = 1 / (2 ** level);
  const buckets = new Map<string, number[]>();
  points.forEach((point, index) => {
    const key = `${Math.floor(point.x / size)},${Math.floor(point.y / size)}`;
    const bucket = buckets.get(key) ?? [];
    bucket.push(index);
    buckets.set(key, bucket);
  });
  return points.map((point, index) => {
    const x = Math.floor(point.x / size), y = Math.floor(point.y / size);
    const candidates = new Set<number>();
    for (let radius = 0; radius <= 4 && candidates.size < Math.min(16, points.length); radius += 1) {
      for (let gx = x - radius; gx <= x + radius; gx += 1) {
        for (let gy = y - radius; gy <= y + radius; gy += 1) {
          (buckets.get(`${gx},${gy}`) ?? []).forEach(other => { if (other !== index) candidates.add(other); });
        }
      }
    }
    return Array.from(candidates).sort((a, b) =>
      distance(point, points[a]) - distance(point, points[b]) || a - b).slice(0, 16);
  });
}

/**
 * A separate simple center traversal, NOT a modification of the Rep-4
 * entry/exit planner. Seed with a y-monotone serpentine walk (the parent is
 * y-monotone), then shorten it using only planarity-preserving 2-opt moves.
 * The four-child visitation order is intentionally relaxed in this mode.
 */
export function sphinxNonOverlapPath(level: number): SphinxNonOverlapPath {
  const depth = Math.max(0, Math.min(SPHINX_GENERATION_MAX, Math.floor(level)));
  const cached = cache.get(depth);
  if (cached) return cached;
  const rows = new Map<number, Center[]>();
  createSphinxPatch(depth).forEach(tile => {
    const row = Math.round(tile.center.y / (Math.sqrt(3) / (10 * 2 ** depth)));
    const centers = rows.get(row) ?? [];
    centers.push({ ...normalize(tile.center), centerId: tile.id });
    rows.set(row, centers);
  });
  const points: Center[] = [];
  Array.from(rows).sort((a, b) => a[0] - b[0]).forEach(([, centers], index) => {
    centers.sort((a, b) => a.x - b.x);
    if (index % 2) centers.reverse();
    const previous = points[points.length - 1];
    if (previous && !segmentInsideSphinx(previous, centers[0])) {
      // The only reflex corner is needed if a row transition straddles the
      // notch. It is a route bend, never an additional center marker.
      points.push({ x: 0, y: 0 });
    }
    points.push(...centers);
  });
  const neighbors = nearbyPoints(points, depth);
  const order = points.map((_, index) => index);
  const positions = order.slice();
  const initialClearance = simplePathClearance(points);
  const margin = Number.isFinite(initialClearance) ? initialClearance * 0.8 : 0;
  const margin2 = margin * margin;
  const gridSize = 1 / (2 ** depth);
  type Edge = { u: number; v: number; buckets: string[] };
  const edges = new Map<string, Edge>();
  const grid = new Map<string, Set<string>>();
  const keyFor = (u: number, v: number) => u < v ? `${u}:${v}` : `${v}:${u}`;
  const bucketKeys = (a: Center, b: Center, padding = 0) => {
    const keys: string[] = [];
    for (let x = Math.floor((Math.min(a.x, b.x) - padding) / gridSize);
      x <= Math.floor((Math.max(a.x, b.x) + padding) / gridSize); x += 1) {
      for (let y = Math.floor((Math.min(a.y, b.y) - padding) / gridSize);
        y <= Math.floor((Math.max(a.y, b.y) + padding) / gridSize); y += 1) keys.push(`${x},${y}`);
    }
    return keys;
  };
  const addEdge = (u: number, v: number) => {
    const key = keyFor(u, v);
    const buckets = bucketKeys(points[u], points[v]);
    edges.set(key, { u, v, buckets });
    buckets.forEach(bucket => {
      const contents = grid.get(bucket) ?? new Set<string>();
      contents.add(key);
      grid.set(bucket, contents);
    });
  };
  const removeEdge = (key: string) => {
    edges.get(key)!.buckets.forEach(bucket => grid.get(bucket)!.delete(key));
    edges.delete(key);
  };
  order.slice(1).forEach((v, index) => addEdge(order[index], v));
  const clearConnection = (u: number, v: number, omitted: Set<string>) => {
    const checked = new Set<string>();
    for (const bucket of bucketKeys(points[u], points[v], margin)) {
      for (const key of Array.from(grid.get(bucket) ?? [])) {
        if (omitted.has(key) || checked.has(key)) continue;
        checked.add(key);
        const edge = edges.get(key)!;
        const a = points[u], b = points[v], c = points[edge.u], d = points[edge.v];
        if (pathSegmentsConflict(a, b, c, d, true)) return false;
        const shared = u === edge.u || u === edge.v || v === edge.u || v === edge.v;
        if (!shared && pathSegmentDistance2(a, b, c, d) < margin2) return false;
      }
    }
    return true;
  };
  for (let pass = 0; pass < (depth >= 5 ? 2 : 4); pass += 1) {
    let changes = 0;
    for (let i = 0; i < order.length - 2; i += 1) {
      const a = points[order[i]];
      for (const candidate of neighbors[order[i]]) {
        const j = positions[candidate];
        if (j <= i + 1 || j >= order.length - 1) continue;
        const b = points[order[i + 1]], c = points[order[j]], d = points[order[j + 1]];
        if (distance(a, c) + distance(b, d) >= distance(a, b) + distance(c, d) - 1e-10) continue;
        if (!segmentInsideSphinx(a, c) || !segmentInsideSphinx(b, d)
          || pathSegmentDistance2(a, c, b, d) < margin2 || pathSegmentsConflict(a, c, b, d)) continue;
        const omitted = new Set([keyFor(order[i], order[i + 1]), keyFor(order[j], order[j + 1])]);
        if (!clearConnection(order[i], order[j], omitted) || !clearConnection(order[i + 1], order[j + 1], omitted)) continue;
        omitted.forEach(removeEdge);
        addEdge(order[i], order[j]);
        addEdge(order[i + 1], order[j + 1]);
        for (let left = i + 1, right = j; left < right; left += 1, right -= 1) {
          [order[left], order[right]] = [order[right], order[left]];
        }
        for (let position = i + 1; position <= j; position += 1) positions[order[position]] = position;
        changes += 1;
      }
    }
    if (!changes) break;
  }
  const route = order.map(index => points[index]);
  const centers = route.filter(point => point.centerId !== undefined);
  const segments: SphinxNonOverlapPath['segments'] = [];
  let start = 0;
  for (let end = 1; end < route.length; end += 1) {
    if (!route[end].centerId) continue;
    segments.push({ vertices: route.slice(start, end + 1), markerVertices: [route[start], route[end]] });
    start = end;
  }
  const clearance = simplePathClearance(route);
  if (route.length > 3 && clearance <= 0) throw new Error('Sphinx no-overlap route failed its clearance check.');
  const result = { points: route, centers, segments, clearance };
  cache.set(depth, result);
  return result;
}
