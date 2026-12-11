import { mixLineColors } from './line-colors';
import { simpleFaceRings } from './bounded-regions';
/** Renderer-independent, bounded planar line arrangement. No hierarchy grouping. */
export type Point = { x: number; y: number };
export type Segment = { a: Point; b: Point; color: string; family: string; opacity?: number };
export type PolygonFill = { color: string; opacity: number };
export type GridPacket = {
  format: 'conway-way-grid'; version: 1; source: string;
  width: number; height: number; segments: Segment[];
  /** Authoritative finite tiling coverage; unlike a scaffold, it need not fill the frame. */
  polygons?: Point[][];
  polygonFills?: (PolygonFill | null)[];
  /** Cut-flat drawing snapshots need not fill the frame or consist only of closed paths. */
  coverage?: 'drawing' | 'ribbon' | 'bounded-drawing' | 'layered-drawing';
  drawing?: { version: 1; sourcePoints: number; workingPoints: number;
    seams: { a: Point; b: Point; stroke: string }[] };
};
export type Graph = {
  width: number; height: number; vertices: Point[];
  edges: { a: number; b: number; color: string; family: string; opacity?: number; kind: 'grid' | 'frame' | 'kis' | 'conway'; parentFace?: number; sourceColors?: string[]; sourceFamilies?: { color: string; family: string }[] }[];
  faces: number[][]; area: number;
  /** Kis child triangle -> original cell, retained independently of display color. */
  faceParents?: number[];
  /** Disconnected polygon components stay independent even when their fills overlap. */
  faceLayerIds?: number[];
  /** Mixed line ancestry for arbitrary operator-created points, not polygon fill colors. */
  vertexSources?: { color: string; family: string }[][];
  sourceFills?: (PolygonFill | null)[];
};
const MAX_SEGMENTS = 700;
const cross = (a: Point, b: Point) => a.x * b.y - a.y * b.x;
const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
const lerp = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const edgeKey = (a: number, b: number) => a < b ? `${a}:${b}` : `${b}:${a}`;

export function parsePacket(text: string): GridPacket {
  if (text.length > 2_000_000) throw new Error('Grid file is too large (2 MB limit). Simplify the drawing or export fewer scaffold levels.');
  const p = JSON.parse(text);
  if (p?.format !== 'conway-way-grid' || p.version !== 1) throw new Error('Expected a Conway Way grid export, version 1.');
  if (![p.width, p.height].every(n => typeof n === 'number' && Number.isFinite(n) && n > 0 && n <= 100_000))
    throw new Error('Invalid frame dimensions.');
  if (p.coverage !== undefined && !['drawing', 'ribbon', 'bounded-drawing', 'layered-drawing'].includes(p.coverage)) throw new Error('Invalid drawing coverage mode.');
  const maxSegments = p.polygons === undefined && !p.coverage ? MAX_SEGMENTS : 6000;
  if (!Array.isArray(p.segments) || p.segments.length > maxSegments)
    throw new Error(`Use at most ${maxSegments} lines. Reduce scaffold levels or zoom in before exporting.`);
  for (const s of p.segments) {
    if (![s?.a?.x, s?.a?.y, s?.b?.x, s?.b?.y].every(n => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 1e9))
      throw new Error('A grid line has invalid coordinates.');
    if (typeof s.family !== 'string' || s.family.length > 100 || !/^#[0-9a-f]{6}$/i.test(s.color))
      throw new Error('A grid line has invalid family or color metadata.');
    if (s.opacity !== undefined && (typeof s.opacity !== 'number' || !Number.isFinite(s.opacity) || s.opacity < 0 || s.opacity > 1))
      throw new Error('A drawing line has invalid opacity.');
  }
  if (typeof p.source !== 'string' || p.source.length > 200) throw new Error('Invalid grid source.');
  if (p.drawing !== undefined && (p.drawing?.version !== 1 ||
      ![p.drawing.sourcePoints, p.drawing.workingPoints].every(n => Number.isInteger(n) && n >= 0 && n <= 250_000) ||
      !Array.isArray(p.drawing.seams) || p.drawing.seams.length > 12_000 ||
      p.drawing.seams.some((s: { stroke: string; a: Point; b: Point }) => typeof s?.stroke !== 'string' || s.stroke.length > 150 ||
        ![s?.a?.x, s?.a?.y, s?.b?.x, s?.b?.y].every(n => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 1e9))))
    throw new Error('Invalid recorded drawing seam metadata.');
  if (p.polygons !== undefined) {
    if (!Array.isArray(p.polygons) || p.polygons.length > 6000 ||
        p.polygons.some((face: Point[]) => !Array.isArray(face) || face.length < 3 || face.length > 256 ||
          face.some(pt => !pt || ![pt.x, pt.y].every(n => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 1e9))))
      throw new Error('Invalid polygon coverage in vector export.');
    if (p.polygons.reduce((n: number, face: Point[]) => n + face.length, 0) > 100_000)
      throw new Error('Too many polygon vertices in vector export.');
  }
  if (p.polygonFills !== undefined && (!Array.isArray(p.polygonFills) || !Array.isArray(p.polygons) ||
    p.polygonFills.length !== p.polygons.length || p.polygonFills.some((fill: PolygonFill | null) =>
      fill !== null && (!fill || !/^#[0-9a-f]{6}$/i.test(fill.color) ||
        typeof fill.opacity !== 'number' || !Number.isFinite(fill.opacity) || fill.opacity < 0 || fill.opacity > 1))))
    throw new Error('Invalid source polygon fill colors or opacity.');
  return p;
}

export function clipSegment(s: Segment, width: number, height: number): Segment | null {
  const d = sub(s.b, s.a);
  let lo = 0, hi = 1;
  for (const [p, q] of [[-d.x, s.a.x], [d.x, width - s.a.x], [-d.y, s.a.y], [d.y, height - s.a.y]]) {
    if (Math.abs(p) < 1e-15) { if (q < 0) return null; continue; }
    const t = q / p;
    if (p < 0) lo = Math.max(lo, t); else hi = Math.min(hi, t);
    if (lo > hi) return null;
  }
  return { ...s, a: lerp(s.a, s.b, lo), b: lerp(s.a, s.b, hi) };
}

export function polygonArea(face: number[], vertices: Point[]): number {
  return face.reduce((sum, a, i) => sum + cross(vertices[a], vertices[face[(i + 1) % face.length]]), 0) / 2;
}

/** Group faces that share an edge; point-touching components stay independent. */
export function faceLayerIds(faces: number[][]): number[] {
  const parent = faces.map((_, i) => i);
  const root = (value: number): number => {
    while (parent[value] !== value) {
      parent[value] = parent[parent[value]];
      value = parent[value];
    }
    return value;
  };
  const join = (a: number, b: number) => {
    const ra = root(a), rb = root(b);
    if (ra !== rb) parent[Math.max(ra, rb)] = Math.min(ra, rb);
  };
  const owner = new Map<string, number>();
  faces.forEach((face, index) => face.forEach((a, i) => {
    const key = edgeKey(a, face[(i + 1) % face.length]);
    const previous = owner.get(key);
    if (previous === undefined) owner.set(key, index);
    else join(index, previous);
  }));
  const ids = new Map<number, number>();
  return faces.map((_, index) => {
    const representative = root(index);
    if (!ids.has(representative)) ids.set(representative, ids.size);
    return ids.get(representative)!;
  });
}

export function buildGrid(packet: GridPacket): Graph {
  // Validate even when called from a worker rather than the paste/file path.
  const p = parsePacket(JSON.stringify(packet));
  const { width, height } = p;
  const eps = Math.max(width, height) * 1e-8;
  const corners = [{ x: 0, y: 0 }, { x: width, y: 0 }, { x: width, y: height }, { x: 0, y: height }];
  const lines: Segment[] = [
    ...p.segments.map(s => clipSegment(s, width, height)).filter((s): s is Segment => !!s),
    ...corners.map((a, i) => ({ a, b: corners[(i + 1) % 4], color: '#94a3b8', family: 'frame' })),
  ].filter(s => Math.hypot(s.a.x - s.b.x, s.a.y - s.b.y) > eps);
  const cuts = lines.map(() => [0, 1]);
  const add = (i: number, t: number) => { if (t >= -1e-10 && t <= 1 + 1e-10) cuts[i].push(Math.max(0, Math.min(1, t))); };
  for (let i = 0; i < lines.length; i++) {
    const a = lines[i], r = sub(a.b, a.a);
    const rr = r.x * r.x + r.y * r.y;
    for (let j = i + 1; j < lines.length; j++) {
      const b = lines[j], s = sub(b.b, b.a), q = sub(b.a, a.a);
      const ss = s.x * s.x + s.y * s.y, den = cross(r, s);
      if (Math.abs(den) > 1e-12 * Math.sqrt(rr * ss)) {
        const t = cross(q, s) / den, u = cross(q, r) / den;
        if (t >= -1e-10 && t <= 1 + 1e-10 && u >= -1e-10 && u <= 1 + 1e-10) { add(i, t); add(j, u); }
      } else if (Math.abs(cross(q, r)) <= eps * Math.sqrt(rr)) {
        // Coincident/overlapping families: split at both endpoints before deduplication.
        for (const pt of [b.a, b.b]) add(i, ((pt.x - a.a.x) * r.x + (pt.y - a.a.y) * r.y) / rr);
        for (const pt of [a.a, a.b]) add(j, ((pt.x - b.a.x) * s.x + (pt.y - b.a.y) * s.y) / ss);
      }
    }
  }
  const vertices: Point[] = [], buckets = new Map<string, number[]>();
  const vertex = (raw: Point): number => {
    const pt = { x: Math.max(0, Math.min(width, raw.x)), y: Math.max(0, Math.min(height, raw.y)) };
    const x = Math.floor(pt.x / eps), y = Math.floor(pt.y / eps);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++)
      for (const id of buckets.get(`${x + dx}:${y + dy}`) ?? [])
        if (Math.hypot(vertices[id].x - pt.x, vertices[id].y - pt.y) <= eps) return id;
    const id = vertices.length, key = `${x}:${y}`;
    vertices.push(pt); buckets.set(key, [...(buckets.get(key) ?? []), id]); return id;
  };
  const edges: Graph['edges'] = [], edgeMap = new Map<string, number>();
  lines.forEach((line, i) => {
    const sorted = cuts[i].sort((a, b) => a - b);
    for (let k = 1; k < sorted.length; k++) {
      const a = vertex(lerp(line.a, line.b, sorted[k - 1])), b = vertex(lerp(line.a, line.b, sorted[k]));
      if (a === b) continue;
      const key = edgeKey(a, b), previous = edgeMap.get(key);
      const kind = line.family === 'frame' ? 'frame' : 'grid';
      if (previous !== undefined) {
        const sourceColors = [...new Set([...(edges[previous].sourceColors ?? []), ...(kind === 'grid' ? [line.color.toLowerCase()] : [])])];
        if (kind === 'frame') edges[previous] = { a, b, color: line.color, family: 'frame', kind, sourceColors };
        else edges[previous].sourceColors = sourceColors;
      } else {
        edgeMap.set(key, edges.length);
        edges.push({ a, b, color: line.color, family: line.family, kind, ...(line.opacity === undefined ? {} : { opacity: line.opacity }), sourceColors: kind === 'grid' ? [line.color.toLowerCase()] : [] });
      }
      if (edges.length > 80_000) throw new Error('This grid is too dense. Reduce scaffold levels or zoom in.');
    }
  });
  const neighbors: number[][] = vertices.map(() => []);
  edges.forEach(({ a, b }) => { neighbors[a].push(b); neighbors[b].push(a); });
  neighbors.forEach((list, a) => list.sort((b, c) =>
    Math.atan2(vertices[b].y - vertices[a].y, vertices[b].x - vertices[a].x) -
    Math.atan2(vertices[c].y - vertices[a].y, vertices[c].x - vertices[a].x)));
  const visited = new Set<string>(), faces: number[][] = [], walks: number[][] = [];
  for (const edge of edges) for (const [startA, startB] of [[edge.a, edge.b], [edge.b, edge.a]]) {
    if (visited.has(`${startA}:${startB}`)) continue;
    const face: number[] = [];
    let a = startA, b = startB;
    do {
      const key = `${a}:${b}`;
      if (visited.has(key)) throw new Error('The grid contains an inconsistent cell boundary.');
      visited.add(key); face.push(a);
      const list = neighbors[b], at = list.indexOf(a);
      const next = list[(at - 1 + list.length) % list.length];
      a = b; b = next;
      if (face.length > edges.length * 2) throw new Error('Could not close a grid cell.');
    } while (a !== startA || b !== startB);
    walks.push(face);
    if (face.length >= 3 && polygonArea(face, vertices) > eps * eps) faces.push(face);
  }
  if (p.coverage === 'layered-drawing' || p.coverage === 'bounded-drawing') {
    const sourceEdges = new Set(edges.filter(edge => edge.kind !== 'frame' || (edge.sourceColors?.length ?? 0) > 0)
      .map(edge => edgeKey(edge.a, edge.b)));
    // Positive half-edge walks are the actual bounded cells. Ignore the synthetic
    // frame-only walk: the outside of a closed loop is not triangulated into a
    // collection of invented Conway faces.
    const retained = simpleFaceRings(walks, vertices, eps).filter(face => polygonArea(face, vertices) > eps * eps &&
      new Set(face).size === face.length &&
      face.some((a, i) => sourceEdges.has(edgeKey(a, face[(i + 1) % face.length]))))
      .map((face, order) => ({ face, order, area: Math.abs(polygonArea(face, vertices)) }))
      // Paint nested loops from outside in, so inner polygons sit above their parents.
      .sort((a, b) => b.area - a.area || a.order - b.order)
      .map(entry => entry.face);
    let sourceFills: (PolygonFill | null)[] | undefined;
    if (p.polygonFills) {
      if (p.polygonFills.length === retained.length) sourceFills = p.polygonFills;
      else if (p.polygons) {
        const inside = (point: Point, polygon: Point[]) => {
          let hit = false;
          for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
            const a = polygon[i], b = polygon[j];
            if ((a.y > point.y) !== (b.y > point.y) && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) hit = !hit;
          }
          return hit;
        };
        sourceFills = retained.map(face => {
          const a = vertices[face[0]], b = vertices[face[1]], dx = b.x - a.x, dy = b.y - a.y;
          const length = Math.hypot(dx, dy) || 1;
          const probe = { x: (a.x + b.x) / 2 - dy / length * eps * .1,
            y: (a.y + b.y) / 2 + dx / length * eps * .1 };
          for (let i = p.polygons!.length - 1; i >= 0; i--)
            if (inside(probe, p.polygons![i])) return p.polygonFills![i] ?? null;
          return null;
        });
      }
    }
    return { width, height, vertices, edges, faces: retained, faceLayerIds: faceLayerIds(retained),
      area: retained.reduce((sum, face) => sum + polygonArea(face, vertices), 0),
      ...(sourceFills ? { sourceFills } : {}) };
  }
  if (p.polygons) {
    const inside = (point: Point, poly: Point[]) => {
      let hit = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i], b = poly[j];
        if ((a.y > point.y) !== (b.y > point.y) &&
            point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) hit = !hit;
      }
      return hit;
    };
    // A tiny step to the left of an oriented face edge lies inside that face,
    // including concave Spectre cells whose arithmetic centroid can be outside.
    const retained: number[][] = [], sourceFills: (PolygonFill | null)[] = [];
    faces.forEach(face => {
      const a = vertices[face[0]], b = vertices[face[1]];
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      const probe = { x: (a.x + b.x) / 2 - (b.y - a.y) / length * eps * .1,
        y: (a.y + b.y) / 2 + (b.x - a.x) / length * eps * .1 };
      // Last painted cell wins where projected source polygons overlap.
      let source = -1;
      for (let i = p.polygons!.length - 1; i >= 0; i--) if (inside(probe, p.polygons![i])) { source = i; break; }
      if (source >= 0) { retained.push(face); sourceFills.push(p.polygonFills?.[source] ?? null); }
    });
    if (!retained.length && p.polygons.length) throw new Error('No closed visible polygons were found in this export.');
    return { width, height, vertices, edges, faces: retained, faceLayerIds: faceLayerIds(retained),
      ...(p.polygonFills ? { sourceFills } : {}),
      area: retained.reduce((sum, f) => sum + polygonArea(f, vertices), 0) };
  }
  if (p.coverage === 'drawing') {
    const frameEdges = new Set(edges.filter(e => e.kind === 'frame').map(e => edgeKey(e.a, e.b)));
    const removeSpurs = (input: number[]) => {
      const face = [...input];
      let changed = true;
      while (changed && face.length > 2) {
        changed = false;
        for (let i = 0; i < face.length; i++) {
          if (face[(i + face.length - 1) % face.length] !== face[(i + 1) % face.length]) continue;
          const next = (i + 1) % face.length;
          face.splice(Math.max(i, next), 1); face.splice(Math.min(i, next), 1); changed = true; break;
        }
      }
      return face;
    };
    const cleaned = faces.map(removeSpurs);
    if (cleaned.some(face => face.length >= 3 && new Set(face).size !== face.length &&
      face.some((a, i) => !frameEdges.has(edgeKey(a, face[(i + 1) % face.length])))))
      throw new Error('A drawn region has a pinched or hole-containing boundary. Split it into simple cells or use ribbons; previous work was kept.');
    const retained = cleaned.filter(face => face.length >= 3 && new Set(face).size === face.length &&
      face.some((a, i) => !frameEdges.has(edgeKey(a, face[(i + 1) % face.length]))));
    const contains = (point: Point, face: number[]) => {
      let hit = false;
      for (let i = 0, j = face.length - 1; i < face.length; j = i++) {
        const a = vertices[face[i]], b = vertices[face[j]];
        if ((a.y > point.y) !== (b.y > point.y) && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) hit = !hit;
      }
      return hit;
    };
    // Disconnected nested rings require holes, not overlapping filled disks.
    for (let i = 0; i < retained.length; i++) for (let j = i + 1; j < retained.length; j++) {
      if (retained[i].some(v => retained[j].includes(v))) continue;
      if (contains(vertices[retained[i][0]], retained[j]) || contains(vertices[retained[j][0]], retained[i]))
        throw new Error('Nested disconnected loops need a hole-aware cell construction. Join the regions or export ribbons; holes were not silently filled.');
    }
    return { width, height, vertices, edges, faces: retained, faceLayerIds: faceLayerIds(retained),
      area: retained.reduce((sum, f) => sum + polygonArea(f, vertices), 0) };
  }
  const area = faces.reduce((sum, face) => sum + polygonArea(face, vertices), 0);
  if (Math.abs(area - width * height) > width * height * 1e-6)
    throw new Error('Cells do not cover the frame exactly. Import a complete bounded scaffold grid.');
  if (vertices.length - edges.length + faces.length !== 1)
    throw new Error('The grid is disconnected. Use complete scaffold lines crossing the frame.');
  return { width, height, vertices, edges, faces, faceLayerIds: faceLayerIds(faces), area };
}

/** Flat Kis for convex cells in a straight-line arrangement; original stays immutable. */
export function kisGraph(graph: Graph): Graph {
  const vertices = graph.vertices.map(v => ({ ...v })), edges = graph.edges.map(e => ({ ...e }));
  const incidentColors = graph.vertices.map(() => new Set<string>());
  for (const edge of graph.edges) {
    const colors = edge.sourceColors ?? (edge.kind === 'grid' ? [edge.color] : []);
    for (const color of colors) {
      incidentColors[edge.a].add(color);
      incidentColors[edge.b].add(color);
    }
  }
  const vertexColors = incidentColors.map(colors => mixLineColors(colors));
  const faces: number[][] = [], faceParents: number[] = [];
  graph.faces.forEach((face, parentFace) => {
    let x = 0, y = 0, total = 0;
    face.forEach((a, i) => {
      const p = vertices[a], q = vertices[face[(i + 1) % face.length]], c = cross(p, q);
      total += c; x += (p.x + q.x) * c; y += (p.y + q.y) * c;
    });
    const center = vertices.length;
    vertices.push({ x: x / (3 * total), y: y / (3 * total) });
    face.forEach((a, i) => {
      edges.push({ a, b: center, color: vertexColors[a], family: 'kis', kind: 'kis', parentFace });
      faces.push([a, face[(i + 1) % face.length], center]);
      faceParents.push(parentFace);
    });
  });
  return { ...graph, vertices, edges, faces, faceParents };
}
