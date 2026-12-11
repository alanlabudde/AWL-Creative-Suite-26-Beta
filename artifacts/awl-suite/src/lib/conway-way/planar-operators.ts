import type { Graph, Point } from './geometry';
import type { OperationStep, WorkingMesh, Source } from './operators';
import { operationTokens, parseOperations } from './catalogue';
import { mixLineColors } from './line-colors';
import { checkWorkLimit, UnsupportedOperationError } from './work-limits';
import { PLANAR_UNAVAILABLE, planarOperationNote } from './planar-catalogue';
import { PlanarBuilder, seedPlanarMesh, convexCells, triangles, signedArea, blend, edgeKey,
  edgeSources, faceSources, uniqueSources, type PlanarMesh } from './planar-mesh';
import { sameWorkingMeshDrawing } from './mesh-outcomes';

type Arc = { path: number[]; parent: number };
/** Join the wedges around a vertex by topology, not polar angle (which fails at holes).
 * Open fans close through the original boundary vertex; closed fans need no cap. */
function vertexCells(builder: PlanarBuilder, arcs: Map<number, Arc[]>) {
  for (const [vertex, wedges] of arcs) {
    const outgoing = new Map<number, Arc>(), incoming = new Set<number>();
    for (const arc of wedges) {
      if (outgoing.has(arc.path[0])) throw new Error('Cells touch or overlap ambiguously at a vertex. Previous drawing kept.');
      outgoing.set(arc.path[0], arc); incoming.add(arc.path.at(-1)!);
    }
    const starts = wedges.filter(a => !incoming.has(a.path[0]));
    if (starts.length > 1) throw new Error('Separate cell fans meet only at a point. Planar vertex operators need an unambiguous boundary.');
    const first = starts[0] ?? wedges[0], path = [...first.path];
    const visited = new Set<Arc>([first]);
    let next = outgoing.get(path.at(-1)!);
    while (next && !visited.has(next)) {
      path.push(...next.path.slice(1)); visited.add(next);
      next = outgoing.get(path.at(-1)!);
    }
    if (visited.size !== wedges.length) throw new Error('The polygon neighborhood is disconnected at a vertex. Previous drawing kept.');
    if (path.at(-1) === path[0]) path.pop();
    else path.push(vertex);
    builder.face(path, first.parent);
  }
}
const addArc = (arcs: Map<number, Arc[]>, v: number, path: number[], parent: number) => {
  const list = arcs.get(v) ?? []; list.push({ path, parent }); arcs.set(v, list);
};

function medial(mesh: PlanarMesh, heavy: boolean, dual: boolean): PlanarMesh {
  const b = new PlanarBuilder(mesh, heavy), arcs = new Map<number, Arc[]>();
  mesh.faces.forEach((face, i) => {
    const mids = face.map((v, j) => b.along(v, face[(j + 1) % face.length]));
    const center = dual ? b.center(face) : -1;
    if (!dual) b.face(mids, mesh.faceParents[i]);
    face.forEach((v, j) => addArc(arcs, v,
      dual ? [mids[j], center, mids[(j + face.length - 1) % face.length]]
        : [mids[j], mids[(j + face.length - 1) % face.length]], mesh.faceParents[i]));
  });
  vertexCells(b, arcs);
  return b.finish();
}

function faceFilter(args: number[]) {
  const n = args[0] ?? 0;
  if (!Number.isInteger(n) || (n !== 0 && n < 3)) throw new Error('The face-size filter must be 0 for all cells, or an integer of at least 3.');
  return n;
}
function kis(mesh: PlanarMesh, heavy: boolean, filter = 0): PlanarMesh {
  const b = new PlanarBuilder(mesh, heavy);
  mesh.faces.forEach((f, i) => {
    if (filter && f.length !== filter) { b.face(f, mesh.faceParents[i]); return; }
    const c = b.center(f);
    f.forEach((v, j) => {
      b.source(v, c, mesh.vertexSources[v]);
      b.face([v, f[(j + 1) % f.length], c], mesh.faceParents[i]);
    });
  });
  return b.finish();
}
function gyroOrPropellor(mesh: PlanarMesh, heavy: boolean, propellor: boolean): PlanarMesh {
  const b = new PlanarBuilder(mesh, heavy);
  mesh.faces.forEach((f, i) => {
    const forward = f.map((v, j) => b.along(v, f[(j + 1) % f.length], 1 / 3));
    const reverse = f.map((v, j) => b.along(v, f[(j + 1) % f.length], 2 / 3));
    const c = propellor ? -1 : b.center(f);
    if (propellor) b.face(forward, mesh.faceParents[i]);
    f.forEach((v, j) => {
      const next = (j + 1) % f.length;
      b.face([...(propellor ? [] : [c]), forward[j], reverse[j], f[next], forward[next]], mesh.faceParents[i]);
    });
  });
  return b.finish();
}
function inset(mesh: PlanarMesh, heavy: boolean, filter: number, amount: number, hollow = false): PlanarMesh {
  if (!(amount > 0 && amount < 1)) throw new Error('Flat inset amount must be greater than 0 and less than 1, so cells do not collapse or turn inside out.');
  const b = new PlanarBuilder(mesh, heavy);
  mesh.faces.forEach((f, i) => {
    if (filter && f.length !== filter) { b.face(f, mesh.faceParents[i]); return; }
    const c = b.center(f), center = b.vertices[c];
    const inner = f.map(v => b.point(blend(mesh.vertices[v], center, amount), mesh.vertexSources[v]));
    if (!hollow) b.face(inner, mesh.faceParents[i]);
    f.forEach((v, j) => {
      const next = (j + 1) % f.length;
      b.face([v, f[next], inner[next], inner[j]], mesh.faceParents[i]);
    });
  });
  return b.finish();
}

/** Face-local constructions from the solid topology, but with no depth or global normalization.
 * Join-lace/Perspectiva join two half-edge regions only where a neighbor actually exists. */
function laceFamily(mesh: PlanarMesh, heavy: boolean, code: string): PlanarMesh {
  const b = new PlanarBuilder(mesh, heavy);
  const joins = new Map<string, { a: number; u: number; inner: number; parent: number }[]>();
  mesh.faces.forEach((f, i) => {
    const c = b.center(f), center = b.vertices[c], parent = mesh.faceParents[i];
    const mids = f.map((v, j) => b.along(v, f[(j + 1) % f.length]));
    const inner = mids.map(v => b.point(blend(b.vertices[v], center, .5), b.vertexSources[v]));
    if (code !== 'K') b.face(inner, parent);
    f.forEach((v, j) => {
      const next = (j + 1) % f.length, previous = (j + f.length - 1) % f.length;
      if (code === 'q') b.face([inner[previous], mids[previous], v, mids[j], inner[j]], parent);
      else {
        b.face([inner[previous], v, inner[j], ...(code === 'K' ? [c] : [])], parent);
        if (code === 'I' || code === 'P') {
          const key = edgeKey(v, f[next]), halves = joins.get(key) ?? [];
          halves.push({ a: v, u: f[next], inner: inner[j], parent }); joins.set(key, halves);
        } else b.face([v, f[next], inner[j]], parent);
      }
    });
  });
  for (const halves of joins.values()) {
    if (halves.length > 2) throw new Error('More than two cells share an edge. Previous drawing kept.');
    const h = halves[0], other = halves[1];
    if (!other) b.face([h.a, h.u, h.inner], h.parent);
    else if (code === 'P') {
      b.face([h.a, other.inner, h.inner], h.parent);
      b.face([h.u, h.inner, other.inner], other.parent);
    } else b.face([h.a, other.inner, h.u, h.inner], h.parent);
  }
  return b.finish();
}

function subdivide(mesh: PlanarMesh, heavy: boolean, frequency?: number): PlanarMesh {
  const b = new PlanarBuilder(mesh, heavy);
  if (frequency !== undefined && mesh.faces.some(f => f.length !== 3))
    throw new Error('Triangular subdivision requires triangular cells. Apply Triangulate first, or use the recipe u(2,0)Z.');
  mesh.faces.forEach((f, id) => {
    if (frequency === undefined) {
      checkWorkLimit(f.length ** 2, 'ancestry', heavy);
      triangles(f, mesh).forEach(t => b.face(t, mesh.faceParents[id])); return;
    }
    const [a, u, v] = f, n = frequency, points = new Map<string, number>();
    const all = faceSources(mesh, f);
    const point = (i: number, j: number) => {
      const key = `${i}:${j}`;
      if (points.has(key)) return points.get(key)!;
      const sources = j === 0 ? edgeSources(mesh, a, u) : i === 0 ? edgeSources(mesh, a, v)
        : i + j === n ? edgeSources(mesh, u, v) : all;
      const p = [0, 1].map(axis => mesh.vertices[a][axis] * (1 - (i + j) / n) +
        mesh.vertices[u][axis] * i / n + mesh.vertices[v][axis] * j / n);
      const value = b.point([...p, 0], sources); points.set(key, value); return value;
    };
    for (let i = 0; i < n; i++) for (let j = 0; j < n - i; j++) {
      b.face([point(i, j), point(i + 1, j), point(i, j + 1)], mesh.faceParents[id]);
      if (i + j < n - 1) b.face([point(i + 1, j), point(i + 1, j + 1), point(i, j + 1)], mesh.faceParents[id]);
    }
  });
  return b.finish();
}

function run(mesh: PlanarMesh, code: string, args: number[], heavy: boolean, warnings: string[], width: number): PlanarMesh {
  if (PLANAR_UNAVAILABLE[code]) throw new UnsupportedOperationError(`${PLANAR_UNAVAILABLE[code]} Previous drawing kept.`);
  if (code === 'r') {
    const reflected: PlanarMesh = { ...mesh, vertices: mesh.vertices.map(p => [width - p[0], p[1], 0]),
      faces: mesh.faces.map(f => [...f].reverse()) };
    return new PlanarBuilder(reflected, heavy).copyAll();
  }
  if (code === 'x') { warnings.push(planarOperationNote(code)); return mesh; }
  if (code === 'Z' || code === 'u') return subdivide(mesh, heavy, code === 'u' ? args[0] ?? 2 : undefined);
  // Keep face filters meaningful: select BEFORE splitting a concave cell.
  const filter = ['k', 'n', 'l'].includes(code) ? faceFilter(args) : 0;
  if (filter) {
    const selected = mesh.faces.filter(f => f.length === filter);
    if (!selected.length) { warnings.push(`No ${filter}-sided cells matched; no geometry changed.`); return mesh; }
    if (selected.some(f => f.some((v, j) => {
      const a = mesh.vertices[f[(j + f.length - 1) % f.length]], p = mesh.vertices[v], q = mesh.vertices[f[(j + 1) % f.length]];
      return (p[0] - a[0]) * (q[1] - p[1]) - (p[1] - a[1]) * (q[0] - p[0]) < -1e-9;
    }))) throw new Error('The matching cells are concave. Triangulate first and use face filter 0 for a safe flat construction.');
  }
  if (code === 'a') {
    // Try the edge/vertex construction on the user's actual cells first.
    // Some deeply concave layouts still need a safety partition to remain
    // manifold; only add that partition after the direct construction fails.
    try {
      return medial(mesh, heavy, false);
    } catch (error) {
      if (!(error instanceof Error) || !/non-manifold|overlaps/i.test(error.message)) throw error;
      const safe = convexCells(mesh, heavy);
      if (!safe.split) throw error;
      warnings.push(`${safe.split} concave cells needed a local safety partition for Ambo; the retained source drawing is unchanged.`);
      return medial(safe.mesh, heavy, false);
    }
  }
  const prepared = filter ? { mesh, split: 0 } : convexCells(mesh, heavy);
  mesh = prepared.mesh;
  if (prepared.split) warnings.push(`${prepared.split} concave cells were partitioned locally into convex cells before placement to prevent crossings; the original outline and fill ancestry were retained.`);
  switch (code) {
    case 'a': return medial(mesh, heavy, false);
    case 'd': return medial(mesh, heavy, true);
    case 'k': return kis(mesh, heavy, filter);
    case 'g': return gyroOrPropellor(mesh, heavy, false);
    case 'p': return gyroOrPropellor(mesh, heavy, true);
    case 's': return run(run(mesh, 'g', [], heavy, warnings, width), 'd', [], heavy, warnings, width);
    case 't': return run(run(run(mesh, 'd', [], heavy, warnings, width), 'k', [faceFilter(args)], heavy, warnings, width), 'd', [], heavy, warnings, width);
    case 'b': return run(run(mesh, 'a', [], heavy, warnings, width), 't', [], heavy, warnings, width);
    case 'o': return ['a', 'd', 'a', 'd'].reduce((m, op) => run(m, op, [], heavy, warnings, width), mesh);
    case 'm': return ['a', 'd', 'k'].reduce((m, op) => run(m, op, [], heavy, warnings, width), mesh);
    case 'n': case 'l': return inset(mesh, heavy, filter, args[1] ?? .5);
    case 'H': warnings.push('Hollow intentionally leaves holes in the cell centers. Depth thickness is not applied.'); return inset(mesh, heavy, 0, args[0] ?? .52, true);
    case 'q': case 'L': case 'I': case 'K': case 'P': return laceFamily(mesh, heavy, code);
    default: throw new UnsupportedOperationError(`Operator ${code} has no planar placement rule yet. No solid fallback was run. Previous drawing kept.`);
  }
}

/** Overlay the unchanged original lines, but make only current planar cells fillable. */
export function planarGraph(mesh: PlanarMesh, original: Graph, heavy: boolean): Graph {
  const vertices = original.vertices.map(p => ({ ...p }));
  const vertexSources: Source[][] = vertices.map(() => []);
  const epsilon = Math.max(original.width, original.height) * 1e-10;
  const coord = (x: number, y: number) => `${Math.round(x / epsilon)}:${Math.round(y / epsilon)}`;
  const geometricEdgeKey = (a: Point, b: Point) => [coord(a.x, a.y), coord(b.x, b.y)].sort().join('|');
  const ids = new Map<string, number>();
  const originalLayerByVertex = new Map<number, number>();
  original.faces.forEach((face, faceIndex) => {
    const layer = original.faceLayerIds?.[faceIndex] ?? 0;
    face.forEach(v => {
      const key = `${layer}:${coord(original.vertices[v].x, original.vertices[v].y)}`;
      if (ids.has(key)) return;
      const previousLayer = originalLayerByVertex.get(v);
      if (previousLayer === undefined || previousLayer === layer) {
        ids.set(key, v); originalLayerByVertex.set(v, layer);
      } else {
        const clone = vertices.length;
        vertices.push({ ...original.vertices[v] }); vertexSources.push([]);
        ids.set(key, clone);
      }
    });
  });
  const vertexLayers = mesh.vertices.map(() => 0);
  mesh.faces.forEach((face, faceIndex) => face.forEach(v => { vertexLayers[v] = mesh.faceLayerIds[faceIndex] ?? 0; }));
  const mapped = mesh.vertices.map((p, i) => {
    if (p[2] !== 0 || !p.every(Number.isFinite) || p[0] < -epsilon || p[1] < -epsilon ||
      p[0] > original.width + epsilon || p[1] > original.height + epsilon)
      throw new Error('A flat construction left the drawing frame. No automatic zoom or clipping was used; previous drawing kept.');
    const key = `${vertexLayers[i]}:${coord(p[0], p[1])}`;
    let id = ids.get(key);
    if (id === undefined) { id = vertices.length; ids.set(key, id); vertices.push({ x: p[0], y: p[1] }); vertexSources.push([]); }
    vertexSources[id] = mesh.vertexSources[i]; return id;
  });
  checkWorkLimit(vertices.length, 'elements', heavy);
  const edges = original.edges.map(e => ({ ...e }));
  const existingByLayer = new Set<string>(), addedByLayer = new Set<string>();
  original.faces.forEach((face, faceIndex) => {
    const layer = original.faceLayerIds?.[faceIndex] ?? 0;
    face.forEach((a, i) => {
      const b = face[(i + 1) % face.length];
      existingByLayer.add(`${layer}:${geometricEdgeKey(original.vertices[a], original.vertices[b])}`);
    });
  });
  const faces = mesh.faces.map(f => f.map(v => mapped[v]));
  mesh.faces.forEach((f, faceIndex) => f.forEach((a, i) => {
    const b = f[(i + 1) % f.length], layer = mesh.faceLayerIds[faceIndex] ?? 0;
    const geometryKey = `${layer}:${geometricEdgeKey(
      { x: mesh.vertices[a][0], y: mesh.vertices[a][1] },
      { x: mesh.vertices[b][0], y: mesh.vertices[b][1] },
    )}`;
    if (existingByLayer.has(geometryKey) || addedByLayer.has(geometryKey)) return;
    addedByLayer.add(geometryKey);
    const sources = mesh.edgeSources[edgeKey(a, b)] ?? [];
    edges.push({ a: mapped[a], b: mapped[b], kind: 'conway', family: 'conway',
      color: mixLineColors(sources.map(s => s.color)), sourceColors: [...new Set(sources.map(s => s.color))],
      sourceFamilies: sources });
  }));
  return { width: original.width, height: original.height, vertices, faces, edges,
    area: mesh.faces.reduce((sum, f) => sum + signedArea(f, mesh.vertices), 0),
    faceParents: mesh.faceParents, faceLayerIds: mesh.faceLayerIds, vertexSources: vertexSources.map(uniqueSources) };
}

function layerMesh(mesh: PlanarMesh, layerId: number): PlanarMesh {
  const selected = mesh.faces.flatMap((face, i) => mesh.faceLayerIds[i] === layerId ? [i] : []);
  const used = [...new Set(selected.flatMap(i => mesh.faces[i]))].sort((a, b) => a - b);
  const remap = new Map(used.map((vertex, i) => [vertex, i]));
  const faces = selected.map(i => mesh.faces[i].map(v => remap.get(v)!));
  const edgeSources: Record<string, Source[]> = {};
  selected.forEach(i => mesh.faces[i].forEach((a, j) => {
    const b = mesh.faces[i][(j + 1) % mesh.faces[i].length], sources = mesh.edgeSources[edgeKey(a, b)];
    if (sources) edgeSources[edgeKey(remap.get(a)!, remap.get(b)!)] = sources;
  }));
  return { planar: true, vertices: used.map(v => [...mesh.vertices[v]]), faces,
    vertexSources: used.map(v => [...mesh.vertexSources[v]]), edgeSources,
    faceParents: selected.map(i => mesh.faceParents[i]), faceLayerIds: selected.map(() => layerId) };
}

function combineLayers(meshes: PlanarMesh[]): PlanarMesh {
  const vertices: number[][] = [], vertexSources: Source[][] = [], faces: number[][] = [];
  const faceParents: number[] = [], faceLayerIds: number[] = [];
  const edgeSources: Record<string, Source[]> = {};
  for (const mesh of meshes) {
    const offset = vertices.length;
    vertices.push(...mesh.vertices.map(v => [...v]));
    vertexSources.push(...mesh.vertexSources.map(s => [...s]));
    faces.push(...mesh.faces.map(f => f.map(v => v + offset)));
    faceParents.push(...mesh.faceParents);
    faceLayerIds.push(...mesh.faceLayerIds);
    for (const [key, sources] of Object.entries(mesh.edgeSources)) {
      const [a, b] = key.split(':').map(Number);
      edgeSources[edgeKey(a + offset, b + offset)] = sources;
    }
  }
  return { planar: true, vertices, faces, vertexSources, edgeSources, faceParents, faceLayerIds };
}

export function applyPlanarOperations(original: Graph, previous: WorkingMesh | null, recipe: string, heavy = false,
  selectedLayerIds?: number[]): OperationStep[] {
  if (previous && !('planar' in previous && previous.planar === true))
    throw new Error('This history was created by the old solid adapter. Reset to the original grid before using Planar 2D. The current drawing has been kept.');
  let mesh = (previous as PlanarMesh | null) ?? seedPlanarMesh(original, heavy);
  const selected = selectedLayerIds === undefined ? null : new Set(selectedLayerIds);
  if (selected?.size === 0) throw new Error('Select at least one polygon layer to transform. Previous drawing kept.');
  const steps: OperationStep[] = [];
  for (const text of parseOperations(recipe)) {
    checkWorkLimit(mesh.faces.reduce((n, f) => n + f.length, 0), 'halfEdges', heavy);
    const { op, args } = operationTokens(text)[0], warnings: string[] = [];
    let changed = false;
    const layerIds = [...new Set(mesh.faceLayerIds)];
    mesh = combineLayers(layerIds.map(id => {
      const isolated = layerMesh(mesh, id);
      if (selected !== null && !selected.has(id)) return isolated;
      const result = run(isolated, op, args, heavy, warnings, original.width);
      if (!sameWorkingMeshDrawing(isolated, result)) changed = true;
      return result;
    }));
    if (!changed && !warnings.some(warning => /no geometry changed|no visible effect in flat 2d/i.test(warning))) {
      warnings.push('No geometry changed under the current selection and settings.');
    }
    const graph = planarGraph(mesh, original, heavy);
    warnings.unshift('Planar 2D: fixed frame, zero depth, no spherical projection or automatic zoom.');
    if (['d', 's', 't', 'b', 'o', 'm'].includes(op)) warnings.push(planarOperationNote(op));
    steps.push({ operation: text, graph, mesh, warnings, changed });
  }
  return steps;
}
