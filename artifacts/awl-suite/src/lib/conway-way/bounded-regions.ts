import earcut from 'earcut';
import type { Point } from './geometry';

const area = (ring: number[], points: Point[]) => ring.reduce((sum, v, i) => {
  const a = points[v], b = points[ring[(i + 1) % ring.length]], o = points[ring[0]];
  return sum + (a.x - o.x) * (b.y - o.y) - (b.x - o.x) * (a.y - o.y);
}, 0) / 2;
const turn = (a: Point, b: Point, c: Point) =>
  (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
const key = (a: number, b: number) => a < b ? `${a}:${b}` : `${b}:${a}`;

/** A face walk can include a dangling stroke twice or several loops meeting at a point.
 * Split at repeated vertices instead of rejecting the entire recorded drawing. */
function ringsOf(walk: number[]): number[][] {
  const stack: number[][] = [walk], result: number[][] = [];
  while (stack.length) {
    const ring = stack.pop()!;
    const seen = new Map<number, number>();
    let split = false;
    for (let i = 0; i < ring.length; i++) {
      const previous = seen.get(ring[i]);
      if (previous !== undefined) {
        stack.push(ring.slice(previous, i), [...ring.slice(0, previous), ...ring.slice(i)]);
        split = true; break;
      }
      seen.set(ring[i], i);
    }
    if (!split && ring.length >= 3) result.push(ring);
  }
  return result;
}

/** Split repeated-vertex face walks into their simple boundary loops without triangulating them. */
export function simpleFaceRings(walks: number[][], points: Point[], epsilon: number): number[][] {
  return walks.flatMap(ringsOf).filter(ring => ring.length >= 3 && Math.abs(area(ring, points)) > epsilon * epsilon);
}

function contains(p: Point, ring: number[], points: Point[]) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = points[ring[i]], b = points[ring[j]];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}

/** Restore collinear contacts discarded by earcut. Both neighboring faces then
 * share the same split boundary, rather than a long edge opposite several short ones. */
export function triangulateRegion(outer: number[], holes: number[][], points: Point[], epsilon: number): number[][] {
  const rings = [outer, ...holes], ids = rings.flat();
  const starts: number[] = [];
  let size = outer.length;
  for (const h of holes) { starts.push(size); size += h.length; }
  const indices = earcut(ids.flatMap(v => [points[v].x, points[v].y]), starts, 2);
  const result: number[][] = [];
  for (let i = 0; i < indices.length; i += 3) {
    let triangle = indices.slice(i, i + 3).map(v => ids[v]);
    if (Math.abs(area(triangle, points)) <= epsilon * epsilon) continue;
    if (area(triangle, points) < 0) triangle = triangle.reverse();
    const expanded: number[] = [];
    for (let j = 0; j < 3; j++) {
      const a = triangle[j], b = triangle[(j + 1) % 3], p = points[a], q = points[b];
      const dx = q.x - p.x, dy = q.y - p.y, length2 = dx * dx + dy * dy;
      const contacts = [...new Set(ids)].flatMap(v => {
        if (v === a || v === b) return [];
        const s = points[v], t = ((s.x - p.x) * dx + (s.y - p.y) * dy) / length2;
        return t > 0 && t < 1 && Math.abs(turn(p, q, s)) <= epsilon * Math.sqrt(length2)
          ? [{ v, t }] : [];
      }).sort((u, v) => u.t - v.t);
      expanded.push(a, ...contacts.map(c => c.v));
    }
    result.push(expanded);
  }
  const expected = Math.abs(area(outer, points)) - holes.reduce((n, h) => n + Math.abs(area(h, points)), 0);
  const actual = result.reduce((n, f) => n + area(f, points), 0);
  if (!result.length || Math.abs(actual - expected) > Math.max(epsilon * epsilon, expected * 1e-7))
    throw new Error('Could not partition an enclosed region without losing area. The source drawing is unchanged; try a smaller simplification tolerance.');
  return result;
}

/** Merge partition triangles when their union is convex; do not erase real boundaries. */
function mergeCells(input: number[][], points: Point[], epsilon: number): number[][] {
  let cells = input;
  for (let pass = 0; pass < 8; pass++) {
    const owners = new Map<string, number>(), consumed = new Set<number>(), next: number[][] = [];
    let changed = false;
    cells.forEach((f, i) => f.forEach((a, j) => owners.set(`${a}:${f[(j + 1) % f.length]}`, i)));
    for (let i = 0; i < cells.length; i++) {
      if (consumed.has(i)) continue;
      const p = cells[i];
      let merged: number[] | null = null;
      for (let j = 0; j < p.length; j++) {
        const other = owners.get(`${p[(j + 1) % p.length]}:${p[j]}`);
        if (other === undefined || other === i || consumed.has(other)) continue;
        const q = cells[other], k = q.indexOf(p[(j + 1) % p.length]);
        const joined = Array.from({ length: p.length }, (_, n) => p[(j + 1 + n) % p.length])
          .concat(Array.from({ length: q.length - 2 }, (_, n) => q[(k + 2 + n) % q.length]));
        if (joined.length > 256 || new Set(joined).size !== joined.length ||
          joined.some((v, n) => turn(points[joined[(n + joined.length - 1) % joined.length]], points[v],
            points[joined[(n + 1) % joined.length]]) < -epsilon * epsilon)) continue;
        merged = joined; consumed.add(other); changed = true; break;
      }
      consumed.add(i); next.push(merged ?? p);
    }
    cells = next;
    if (!changed) break;
  }
  return cells;
}

/** Return every region inside the frame, including space outside disconnected
 * loops. Only regions with holes require extra partition edges for Conway cells. */
export function boundedRegions(walks: number[][], vertices: Point[], epsilon: number) {
  const rings = walks.flatMap(ringsOf).filter(r => Math.abs(area(r, vertices)) > epsilon * epsilon);
  const outers = rings.filter(r => area(r, vertices) > 0);
  const holes: number[][][] = outers.map(() => []);
  for (const hole of rings.filter(r => area(r, vertices) < 0)) {
    const a = vertices[hole[0]], b = vertices[hole[1]], length = Math.hypot(b.x - a.x, b.y - a.y);
    // Left of a clockwise hole lies in its containing region, not in the hole.
    const probe = { x: (a.x + b.x) / 2 - (b.y - a.y) / length * epsilon * .1,
      y: (a.y + b.y) / 2 + (b.x - a.x) / length * epsilon * .1 };
    let owner = -1, smallest = Infinity;
    outers.forEach((r, i) => {
      const size = area(r, vertices);
      if (size < smallest && contains(probe, r, vertices)) { owner = i; smallest = size; }
    });
    if (owner >= 0) holes[owner].push(hole);
  }
  const faces = outers.flatMap((r, i) => holes[i].length
    ? mergeCells(triangulateRegion(r, holes[i], vertices, epsilon), vertices, epsilon) : [r]);
  const edges = new Map<string, [number, number]>();
  faces.forEach(f => f.forEach((a, i) => {
    const b = f[(i + 1) % f.length]; edges.set(key(a, b), [a, b]);
  }));
  return { faces, edges: [...edges.values()] };
}
