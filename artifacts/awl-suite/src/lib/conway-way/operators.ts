import { operationTokens as tokens, parseOperations } from './catalogue';
import { generatePoly, setOpParser } from '../../pages/surface-editor/vendor/polyhedronisme/parser.js';
import type { Graph, Point } from './geometry';
import { mixLineColors } from './line-colors';
import { checkWorkLimit, WORK_LIMITS } from './work-limits';
import { sameGraphDrawing } from './mesh-outcomes';

export { operationGroups, parseOperations, MAX_HISTORY } from './catalogue';
export type Source = { color: string; family: string };
export type WorkingMesh = { vertices: number[][]; faces: number[][]; vertexSources: Source[][]; edgeSources: Record<string, Source[]> };
export type OperationStep = { operation: string; graph: Graph; mesh: WorkingMesh; warnings: string[]; changed: boolean };
const key = (a: number, b: number) => a < b ? `${a}:${b}` : `${b}:${a}`;
const unique = (sources: Source[]) => [...new Map(sources.map(s => [`${s.family}:${s.color}`, s])).values()];
// This worker has its own parser instance. Graham Bell's parser and defaults stay unchanged.
setOpParser({ parse: text => tokens(text).map(({ op, args }) => ({ op, args })) });

function edgesOf(faces: number[][]) {
  const edges = new Map<string, [number, number]>();
  for (const f of faces) f.forEach((a, i) => { const b = f[(i + 1) % f.length]; edges.set(key(a, b), [a, b]); });
  return [...edges.values()];
}
const center = (face: number[], vertices: number[][]) => face.reduce((v, id) =>
  v.map((n, i) => n + vertices[id][i] / face.length), [0, 0, 0]);
const distance2 = (a: number[], b: number[]) => a.reduce((sum, n, i) => sum + (n - b[i]) ** 2, 0);
function segmentDistance2(p: number[], a: number[], b: number[]) {
  const d = b.map((n, i) => n - a[i]), length = d.reduce((s, n) => s + n * n, 0);
  const t = Math.max(0, Math.min(1, length ? p.reduce((s, n, i) => s + (n - a[i]) * d[i], 0) / length : 0));
  return distance2(p, a.map((n, i) => n + t * d[i]));
}

/** Close only the boundary with a thin skirt/back, so the complete existing engine can be tried.
 * The drawing stays in front; this is an experimental top-view adapter, not a claim that every
 * solid-specific operator has a distinct planar definition. The original graph is never edited. */
export function makeWorkingMesh(graph: Graph): WorkingMesh {
  // Finite patches may leave the frame disconnected. It is still drawn, but its
  // unused vertices must not become isolated vertices in the solid worker.
  const used = [...new Set(graph.faces.flat())].sort((a, b) => a - b);
  if (used.length !== graph.vertices.length) {
    const remap = new Map(used.map((id, i) => [id, i]));
    graph = { ...graph, vertices: used.map(id => graph.vertices[id]),
      faces: graph.faces.map(face => face.map(id => remap.get(id)!)),
      edges: graph.edges.filter(e => remap.has(e.a) && remap.has(e.b))
        .map(e => ({ ...e, a: remap.get(e.a)!, b: remap.get(e.b)! })) };
  }
  const scale = 2 / Math.max(graph.width, graph.height);
  const vertices = graph.vertices.map(p => [(p.x - graph.width / 2) * scale, (p.y - graph.height / 2) * scale, .04]);
  const vertexSources: Source[][] = graph.vertices.map(() => []);
  const edgeSources: Record<string, Source[]> = {};
  for (const e of graph.edges) {
    const sources = e.kind === 'frame' ? [] : (e.sourceColors ?? [e.color]).map(color => ({ color, family: e.family }));
    edgeSources[key(e.a, e.b)] = sources;
    vertexSources[e.a].push(...sources); vertexSources[e.b].push(...sources);
  }
  for (let i = 0; i < vertexSources.length; i++) vertexSources[i] = unique(vertexSources[i]);
  const uses = new Map<string, { a: number; b: number; count: number }>();
  for (const f of graph.faces) f.forEach((a, i) => {
    const b = f[(i + 1) % f.length], k = key(a, b), old = uses.get(k);
    uses.set(k, { a, b, count: (old?.count ?? 0) + 1 });
  });
  const boundary = [...uses.values()].filter(e => e.count === 1);
  if (boundary.length < 3) throw new Error('The grid has no usable outer boundary.');
  const next = new Map(boundary.map(e => [e.a, e.b]));
  if (next.size !== boundary.length) throw new Error('The drawing has cells touching only at a vertex. Use a connected patch before applying solid operators.');
  const loops: number[][] = [], visited = new Set<number>();
  for (const edge of boundary) {
    if (visited.has(edge.a)) continue;
    const loop: number[] = [];
    let at = edge.a;
    do {
      if (visited.has(at) || !next.has(at)) throw new Error('The drawing has an inconsistent boundary.');
      visited.add(at); loop.push(at); at = next.get(at)!;
    } while (at !== edge.a);
    loops.push(loop);
  }
  const bottom = new Map<number, number>();
  for (const a of boundary.map(e => e.a)) {
    bottom.set(a, vertices.length); vertices.push([vertices[a][0], vertices[a][1], -.04]);
    vertexSources.push(vertexSources[a]);
  }
  const faces = graph.faces.map(f => [...f]);
  // Keep the existing single-loop adapter. With holes or disconnected islands,
  // mirror the actual cells instead of inventing a cap across empty space.
  if (loops.length === 1) faces.push(loops[0].map(id => bottom.get(id)!).reverse());
  else for (const face of graph.faces) faces.push(face.map(id => {
    if (!bottom.has(id)) {
      bottom.set(id, vertices.length); vertices.push([vertices[id][0], vertices[id][1], -.04]);
      vertexSources.push(vertexSources[id]);
    }
    return bottom.get(id)!;
  }).reverse());
  for (const { a, b } of boundary) {
    faces.push([b, a, bottom.get(a)!, bottom.get(b)!]);
    edgeSources[key(bottom.get(a)!, bottom.get(b)!)] = edgeSources[key(a, b)] ?? [];
    edgeSources[key(a, bottom.get(a)!)] = vertexSources[a];
  }
  return { vertices, faces, vertexSources, edgeSources };
}

/** Propagate LINE ancestry; never read a polygon display color.
 * Exact retained edges keep their original sources. For newly created geometry, match the
 * nearest previous vertex/edge/face-center; prefer endpoint line contacts over face centers.
 * This geometric fallback is approximate for operators that move/project geometry strongly. */
function inheritMesh(vertices: number[][], faces: number[][], previous: WorkingMesh, heavy = false): WorkingMesh {
  const oldEdges = edgesOf(previous.faces);
  checkWorkLimit(vertices.length * (previous.vertices.length + oldEdges.length + previous.faces.length), 'ancestry', heavy);
  const centers = previous.faces.map(f => center(f, previous.vertices));
  const faceSources = previous.faces.map(f => unique(f.flatMap((a, i) =>
    previous.edgeSources[key(a, f[(i + 1) % f.length])] ?? previous.vertexSources[a])));
  const matches = vertices.map(p => {
    let distance = Infinity, rank = 2, sources: Source[] = [], vertex = -1;
    previous.vertices.forEach((v, i) => {
      const d = distance2(p, v);
      if (d < distance) { distance = d; rank = 0; sources = previous.vertexSources[i]; vertex = i; }
    });
    oldEdges.forEach(([a, b]) => {
      const d = segmentDistance2(p, previous.vertices[a], previous.vertices[b]);
      if (d < distance - 1e-14) { distance = d; rank = 1; vertex = -1; sources = previous.edgeSources[key(a, b)] ?? unique([...previous.vertexSources[a], ...previous.vertexSources[b]]); }
    });
    centers.forEach((c, i) => {
      const d = distance2(p, c);
      if (d < distance - 1e-14) { distance = d; rank = 2; vertex = -1; sources = faceSources[i]; }
    });
    return { sources, rank, exact: distance < 1e-16 && rank === 0 ? vertex : -1 };
  });
  const edgeSources: Record<string, Source[]> = {};
  for (const [a, b] of edgesOf(faces)) {
    const ma = matches[a], mb = matches[b];
    const retained = ma.exact >= 0 && mb.exact >= 0 ? previous.edgeSources[key(ma.exact, mb.exact)] : undefined;
    edgeSources[key(a, b)] = retained ?? unique(ma.rank < mb.rank ? ma.sources : mb.rank < ma.rank ? mb.sources : [...ma.sources, ...mb.sources]);
  }
  return { vertices, faces, vertexSources: matches.map(m => m.sources), edgeSources };
}

/** Ambo already names each output vertex after its source edge. Use that exact
 * topology rather than an O(new vertices × old geometry) nearest-color search. */
function inheritAmboMesh(raw: { vertices: number[][]; faces: number[][]; vertNames?: string[] }, previous: WorkingMesh, heavy: boolean): WorkingMesh {
  const sourceEdges = raw.vertNames?.map(name => /^\d+_\d+$/.test(name) ? name.split('_').map(Number) : []);
  if (!sourceEdges || sourceEdges.length !== raw.vertices.length ||
      sourceEdges.some(edge => edge.length !== 2 || edge.some(id => id >= previous.vertices.length)))
    return inheritMesh(raw.vertices, raw.faces, previous, heavy);
  const vertexSources = sourceEdges.map(([a, b]) =>
    previous.edgeSources[key(a, b)] ?? unique([...previous.vertexSources[a], ...previous.vertexSources[b]]));
  const edgeSources: Record<string, Source[]> = {};
  for (const [a, b] of edgesOf(raw.faces)) edgeSources[key(a, b)] = unique([...vertexSources[a], ...vertexSources[b]]);
  return { vertices: raw.vertices, faces: raw.faces, vertexSources, edgeSources };
}

const area = (face: Point[]) => face.reduce((s, p, i) => {
  const q = face[(i + 1) % face.length]; return s + p.x * q.y - q.x * p.y;
}, 0) / 2;
function clipFace(input: Point[], width: number, height: number) {
  let points = input;
  for (const [axis, value, side] of [['x', 0, 1], ['x', width, -1], ['y', 0, 1], ['y', height, -1]] as const) {
    const output: Point[] = [];
    points.forEach((a, i) => {
      const b = points[(i + 1) % points.length], da = (a[axis] - value) * side, db = (b[axis] - value) * side;
      if (da >= 0) output.push(a);
      if ((da >= 0) !== (db >= 0)) {
        const t = da / (da - db);
        output.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      }
    });
    points = output;
  }
  return points;
}
function contains(point: Point, face: number[], graph: Graph) {
  let inside = false;
  face.forEach((id, i) => {
    const a = graph.vertices[id], b = graph.vertices[face[(i + 1) % face.length]];
    if ((a.y > point.y) !== (b.y > point.y) && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  });
  return inside;
}

export function projectMesh(mesh: WorkingMesh, original: Graph, heavy = false): Graph {
  const { width, height } = original, scale = Math.max(width, height) / 2, epsilon = Math.max(width, height) * 1e-7;
  const vertices = original.vertices.map(p => ({ ...p })), vertexSources = original.vertices.map(() => [] as Source[]);
  const coordinateKey = (p: Point) => `${Math.round(p.x / epsilon)},${Math.round(p.y / epsilon)}`;
  const ids = new Map(vertices.map((p, i) => [coordinateKey(p), i]));
  const edges: Graph['edges'] = original.edges.map(e => ({ ...e }));
  const edgeIds = new Map(edges.map((e, i) => [key(e.a, e.b), i]));
  const faces: number[][] = [], faceParents: number[] = [], seen = new Set<string>();
  let totalArea = 0;
  mesh.faces.forEach(face => {
    const projected = face.map(id => ({ x: mesh.vertices[id][0] * scale + width / 2, y: mesh.vertices[id][1] * scale + height / 2 }));
    // Front-facing polygons only; omit the back and edge-on skirt, then clip to the real frame.
    if (area(projected) <= epsilon * epsilon) return;
    const clipped = clipFace(projected, width, height);
    if (clipped.length < 3 || area(clipped) <= epsilon * epsilon) return;
    const sources = unique(face.flatMap((a, i) => mesh.edgeSources[key(a, face[(i + 1) % face.length])] ?? []));
    const output = clipped.map(p => {
      const k = coordinateKey(p);
      let id = ids.get(k);
      if (id === undefined) { id = vertices.length; ids.set(k, id); vertices.push(p); vertexSources.push([]); }
      vertexSources[id].push(...sources);
      return id;
    }).filter((id, i, list) => id !== list[(i + 1) % list.length]);
    if (new Set(output).size < 3) return;
    const signature = [...output].sort((a, b) => a - b).join(':');
    if (seen.has(signature)) return;
    seen.add(signature); faces.push(output); totalArea += area(clipped);
    const c = clipped.reduce((s, p) => ({ x: s.x + p.x / clipped.length, y: s.y + p.y / clipped.length }), { x: 0, y: 0 });
    const parent = original.faces.findIndex(f => contains(c, f, original));
    faceParents.push(Math.max(0, parent));
    output.forEach((a, i) => {
      const b = output[(i + 1) % output.length], k = key(a, b);
      if (edgeIds.has(k)) return;
      // A clipped edge belongs to its contributing mesh edge where possible, not a fill.
      const pa = vertices[a], pb = vertices[b];
      const mid = { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 };
      let best = Infinity, ancestry = sources;
      face.forEach((v, j) => {
        const u = face[(j + 1) % face.length], p = projected[j], q = projected[(j + 1) % projected.length];
        const d = segmentDistance2([mid.x, mid.y, 0], [p.x, p.y, 0], [q.x, q.y, 0]);
        if (d < best) { best = d; ancestry = mesh.edgeSources[key(v, u)] ?? sources; }
      });
      edgeIds.set(k, edges.length);
      edges.push({ a, b, kind: 'conway', family: 'conway', color: mixLineColors(ancestry.map(s => s.color)), sourceColors: [...new Set(ancestry.map(s => s.color))], sourceFamilies: ancestry });
    });
  });
  if (!faces.length) throw new Error('This operator produced no visible polygons in the frame. Previous drawing kept.');
  checkWorkLimit(Math.max(faces.length, vertices.length), 'elements', heavy);
  return { width, height, vertices, edges, faces, area: totalArea, faceParents, vertexSources: vertexSources.map(unique) };
}

export function applyOperations(original: Graph, previous: WorkingMesh | null, recipe: string, heavy = false): OperationStep[] {
  let mesh = previous ?? makeWorkingMesh(original);
  let visibleGraph = previous ? projectMesh(mesh, original, heavy) : original;
  const steps: OperationStep[] = [];
  for (const operation of parseOperations(recipe)) {
    checkWorkLimit(mesh.faces.reduce((n, f) => n + f.length, 0), 'halfEdges', heavy);
    const parsed = tokens(operation)[0];
    if (parsed.op === 'u' && mesh.faces.some(f => f.length !== 3)) throw new Error('Triangular subdivision requires triangular faces. Try Triangulate first, then subdivision.');
    let raw: { vertices: number[][]; faces: number[][]; vertNames?: string[] };
    try {
      raw = parsed.op === 'r'
        ? { vertices: mesh.vertices.map(v => [-v[0], v[1], v[2]]), faces: mesh.faces.map(f => [...f].reverse()) }
        : generatePoly(`${operation}C`, { ...mesh, name: 'grid' }, { normalize: false, paint: false, maxElements: WORK_LIMITS[heavy ? 'heavy' : 'normal'].elements });
    } catch (error) {
      const limit = error as { code?: string; actual?: number };
      if (limit.code === 'CONWAY_GEOMETRY_LIMIT' && typeof limit.actual === 'number') checkWorkLimit(limit.actual, 'elements', heavy);
      throw error;
    }
    checkWorkLimit(Math.max(raw.vertices.length, raw.faces.length), 'elements', heavy);
    // In a planar tiling, a degree-two bend belongs to just two cells. Ambo
    // turns that bend into a digon, not a fillable polygon. Remove it ONLY if
    // the two real faces already share that edge in opposite directions:
    // dropping it then leaves a closed surface, not a hole or lost cell.
    const realFaces = raw.faces.filter(face => face.length >= 3);
    const uses = new Map<string, number[]>();
    realFaces.forEach(face => face.forEach((a, i) => {
      const b = face[(i + 1) % face.length], edge = key(a, b);
      uses.set(edge, [...(uses.get(edge) ?? []), a < b ? 1 : -1]);
    }));
    const removable = raw.faces.filter(face => face.length === 2 &&
      Number.isInteger(face[0]) && Number.isInteger(face[1]) && face[0] !== face[1] &&
      uses.get(key(face[0], face[1]))?.length === 2 &&
      uses.get(key(face[0], face[1]))!.reduce((sum, n) => sum + n, 0) === 0);
    if (removable.length) {
      const remove = new Set(removable);
      raw = { ...raw, faces: raw.faces.filter(face => !remove.has(face)) };
    }
    if (!raw.vertices.length ||
      raw.vertices.some(v => v.length !== 3 || !v.every(Number.isFinite)) ||
      raw.faces.some(f => f.length < 3 || f.some(id => !Number.isInteger(id) || id < 0 || id >= raw.vertices.length)))
      throw new Error(`${operation} produced invalid geometry, not a size-limit failure. More waiting cannot repair its topology. Previous drawing kept.`);
    const warnings = ['Experimental top view: a thin boundary skirt lets the solid operators run. Some operators may move, overlap, or hide faces.'];
    if (removable.length) warnings.push(`${removable.length} zero-area two-sided faces were reduced to shared edges; actual polygons and vertices were retained.`);
    const nextMesh = parsed.op === 'r' ? { ...mesh, vertices: raw.vertices, faces: raw.faces }
      : parsed.op === 'a' ? inheritAmboMesh(raw, mesh, heavy)
      : inheritMesh(raw.vertices, raw.faces, mesh, heavy);
    mesh = nextMesh;
    const graph = projectMesh(mesh, original, heavy);
    const changed = !sameGraphDrawing(visibleGraph, graph);
    if (!changed) warnings.unshift('No geometry changed. A face-size filter may not match this drawing, or this adjustment is already satisfied.');
    if (graph.area > original.width * original.height * 1.01) warnings.push('Projected faces overlap; this is not a non-overlapping planar tiling.');
    steps.push({ operation, mesh, graph, warnings, changed });
    visibleGraph = graph;
  }
  return steps;
}
