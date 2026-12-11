import type { Graph } from '../conway-way/geometry';
import { buildHalfEdgeMesh, computeSafeCentroid, undirectedEdgeKey } from './seeds';
import { normalizeToroidalMesh } from './torus';
import { unwrapFaceLoop } from './torus';
import type { EdgeMetadata, FaceMetadata, HalfEdgeMesh, MeshBuildOptions, TorusDomain, Vec3 } from './types';
import { periodX, periodY, wrapMod } from '../../pages/app6/torusDims';

function cross2D(a: Vec3, b: Vec3, c: Vec3): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function onSegment(a: Vec3, b: Vec3, p: Vec3, crossTolerance: number, pointTolerance: number): boolean {
  return Math.abs(cross2D(a, b, p)) <= crossTolerance &&
    p.x >= Math.min(a.x, b.x) - pointTolerance && p.x <= Math.max(a.x, b.x) + pointTolerance &&
    p.y >= Math.min(a.y, b.y) - pointTolerance && p.y <= Math.max(a.y, b.y) + pointTolerance;
}

function segmentsIntersect(
  a: Vec3, b: Vec3, c: Vec3, d: Vec3, crossTolerance: number, pointTolerance: number,
): boolean {
  const c1 = cross2D(a, b, c), c2 = cross2D(a, b, d);
  const c3 = cross2D(c, d, a), c4 = cross2D(c, d, b);
  if (((c1 > crossTolerance && c2 < -crossTolerance) || (c1 < -crossTolerance && c2 > crossTolerance)) &&
      ((c3 > crossTolerance && c4 < -crossTolerance) || (c3 < -crossTolerance && c4 > crossTolerance))) return true;
  return (Math.abs(c1) <= crossTolerance && onSegment(a, b, c, crossTolerance, pointTolerance)) ||
    (Math.abs(c2) <= crossTolerance && onSegment(a, b, d, crossTolerance, pointTolerance)) ||
    (Math.abs(c3) <= crossTolerance && onSegment(c, d, a, crossTolerance, pointTolerance)) ||
    (Math.abs(c4) <= crossTolerance && onSegment(c, d, b, crossTolerance, pointTolerance));
}

function facePoints(loop: number[], graph: Graph, torusDomain?: TorusDomain): Vec3[] {
  const points = loop.map(id => {
    const point = graph.vertices[id];
    return { x: point.x, y: point.y, z: 0 };
  });
  return torusDomain ? unwrapFaceLoop(points, torusDomain) : points;
}

function checkSimpleLoop(loop: number[], graph: Graph, faceIndex: number, torusDomain?: TorusDomain): void {
  if (loop.length < 3) throw new Error(`Face #${faceIndex} has fewer than three vertices.`);
  if (new Set(loop).size !== loop.length) throw new Error(`Face #${faceIndex} repeats a vertex.`);

  const points = facePoints(loop, graph, torusDomain);
  for (const point of points) {
    if (![point.x, point.y].every(Number.isFinite)) throw new Error(`Face #${faceIndex} has a non-finite point.`);
  }
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, area2 = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    minX = Math.min(minX, a.x); minY = Math.min(minY, a.y);
    maxX = Math.max(maxX, a.x); maxY = Math.max(maxY, a.y);
    if (Math.hypot(b.x - a.x, b.y - a.y) === 0) throw new Error(`Face #${faceIndex} contains a zero-length edge.`);
    area2 += a.x * b.y - b.x * a.y;
  }
  const extent = Math.max(maxX - minX, maxY - minY);
  const bboxArea = (maxX - minX) * (maxY - minY);
  const scaleArea = Math.max(bboxArea, extent * extent * Number.EPSILON);
  if (Math.abs(area2) <= 2 * scaleArea * 1e-8) throw new Error(`Face #${faceIndex} has scale-relative zero area.`);

  const crossTolerance = Math.max(extent * extent * Number.EPSILON * 64, Number.MIN_VALUE);
  const pointTolerance = Math.max(extent * Number.EPSILON * 64, Number.MIN_VALUE);
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    const c = points[(i + 2) % points.length];
    const incoming = { x: b.x - a.x, y: b.y - a.y };
    const outgoing = { x: c.x - b.x, y: c.y - b.y };
    if (Math.abs(cross2D(a, b, c)) <= crossTolerance &&
        incoming.x * outgoing.x + incoming.y * outgoing.y < -crossTolerance) {
      throw new Error(`Face #${faceIndex} doubles back along a collinear edge.`);
    }
    for (let j = i + 2; j < points.length; j++) {
      if (i === 0 && j === points.length - 1) continue;
      if (segmentsIntersect(a, b, points[j], points[(j + 1) % points.length], crossTolerance, pointTolerance)) {
        throw new Error(`Face #${faceIndex} has touching or crossing non-adjacent edges.`);
      }
    }
  }
}

function vertexFanComponents(mesh: HalfEdgeMesh): Map<number, number[][]> {
  const outgoing = new Map<number, number[]>();
  for (const he of mesh.halfEdges.values()) {
    const list = outgoing.get(he.originId) ?? [];
    list.push(he.id);
    outgoing.set(he.originId, list);
  }
  const result = new Map<number, number[][]>();
  for (const [vertexId, ids] of outgoing) {
    const adjacent = new Map(ids.map(id => [id, new Set<number>()]));
    for (const id of ids) {
      const he = mesh.halfEdges.get(id)!;
      const prev = mesh.halfEdges.get(he.prevId);
      const acrossPrev = prev?.twinId === null || prev?.twinId === undefined ? undefined : mesh.halfEdges.get(prev.twinId);
      const acrossNext = he.twinId === null ? undefined : mesh.halfEdges.get(he.twinId)?.nextId;
      for (const candidate of [acrossPrev?.id, acrossNext]) {
        if (candidate !== undefined && adjacent.has(candidate)) {
          adjacent.get(id)!.add(candidate);
          adjacent.get(candidate)!.add(id);
        }
      }
    }
    const visited = new Set<number>();
    const components: number[][] = [];
    for (const id of ids) {
      if (visited.has(id)) continue;
      const component: number[] = [];
      const stack = [id];
      while (stack.length) {
        const current = stack.pop()!;
        if (visited.has(current)) continue;
        visited.add(current);
        component.push(current);
        stack.push(...adjacent.get(current)!);
      }
      components.push(component);
    }
    if (components.length > 1) result.set(vertexId, components);
  }
  return result;
}

function assertSingleFanPerVertex(mesh: HalfEdgeMesh): void {
  const pinched = vertexFanComponents(mesh);
  for (const [vertexId] of pinched) {
    throw new Error(`Vertex #${vertexId} has disconnected face fans (pinch point).`);
  }
}

/** Split pinch vertices into one manifold vertex per disconnected face fan. */
function splitPinchVertices(mesh: HalfEdgeMesh): void {
  const pinched = vertexFanComponents(mesh);
  if (!pinched.size) return;
  let nextVertexId = 0;
  for (const id of mesh.vertices.keys()) if (id >= nextVertexId) nextVertexId = id + 1;
  for (const [vertexId, components] of pinched) {
    const source = mesh.vertices.get(vertexId);
    if (!source) continue;
    source.halfEdgeId = components[0][0];
    source.isBoundary = true;
    for (let c = 1; c < components.length; c++) {
      const newId = nextVertexId++;
      const fan = components[c];
      mesh.vertices.set(newId, {
        id: newId,
        pos: { ...source.pos },
        halfEdgeId: fan[0],
        isBoundary: true,
      });
      for (const heId of fan) {
        const he = mesh.halfEdges.get(heId);
        if (he) he.originId = newId;
      }
    }
  }
}

export function mixHexColors(c1?: string, c2?: string): string | undefined {
  if (!c1) return c2;
  if (!c2 || c1.toLowerCase() === c2.toLowerCase()) return c1;
  const parse = (value: string) => {
    const match = value.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (!match) return undefined;
    const digits = match[1].length === 3 ? [...match[1]].map(ch => ch + ch).join('') : match[1];
    return [0, 2, 4].map(index => Number.parseInt(digits.slice(index, index + 2), 16));
  };
  const a = parse(c1), b = parse(c2);
  if (!a || !b) return c1;
  const hex = (n: number) => Math.round(n).toString(16).padStart(2, '0');
  return `#${hex((a[0] + b[0]) / 2)}${hex((a[1] + b[1]) / 2)}${hex((a[2] + b[2]) / 2)}`;
}

export interface GraphToLtccOptions {
  /** When true, prune degenerate/overlapping faces and split pinch vertices instead of aborting. */
  repair?: boolean;
  /** Join matching vertices on opposite frame edges before building the LTCC mesh. */
  torusDomain?: TorusDomain;
}

function boundaryIntervalKey(a: number, b: number, tolerance: number): string {
  const left = Math.round(a / tolerance), right = Math.round(b / tolerance);
  return left < right ? `${left}:${right}` : `${right}:${left}`;
}

function countPairedFrameEdges(graph: Graph, domain: TorusDomain, tolerance: number) {
  const width = periodX(domain), height = periodY(domain);
  const left = new Set<string>(), right = new Set<string>(), top = new Set<string>(), bottom = new Set<string>();
  for (const edge of graph.edges) {
    if (edge.kind !== 'frame') continue;
    const a = graph.vertices[edge.a], b = graph.vertices[edge.b];
    if (!a || !b) continue;
    if (Math.abs(a.x) <= tolerance && Math.abs(b.x) <= tolerance) left.add(boundaryIntervalKey(wrapMod(a.y, height), wrapMod(b.y, height), tolerance));
    if (Math.abs(a.x - width) <= tolerance && Math.abs(b.x - width) <= tolerance) right.add(boundaryIntervalKey(wrapMod(a.y, height), wrapMod(b.y, height), tolerance));
    if (Math.abs(a.y) <= tolerance && Math.abs(b.y) <= tolerance) top.add(boundaryIntervalKey(wrapMod(a.x, width), wrapMod(b.x, width), tolerance));
    if (Math.abs(a.y - height) <= tolerance && Math.abs(b.y - height) <= tolerance) bottom.add(boundaryIntervalKey(wrapMod(a.x, width), wrapMod(b.x, width), tolerance));
  }
  const pairedVertical = [...left].filter(key => right.has(key)).length;
  const pairedHorizontal = [...top].filter(key => bottom.has(key)).length;
  return {
    pairedSeamEdges: pairedVertical + pairedHorizontal,
    unpairedSeamEdges: left.size + right.size + top.size + bottom.size - 2 * (pairedVertical + pairedHorizontal),
  };
}

function seamFaceGroups(graph: Graph, domain: TorusDomain, tolerance: number): number[] {
  const parent = graph.faces.map((_, index) => index);
  const find = (value: number): number => {
    while (parent[value] !== value) {
      parent[value] = parent[parent[value]];
      value = parent[value];
    }
    return value;
  };
  const join = (a: number, b: number) => {
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent[Math.max(ra, rb)] = Math.min(ra, rb);
  };
  const facesByEdge = new Map<string, number[]>();
  graph.faces.forEach((loop, faceIndex) => loop.forEach((a, index) => {
    const key = undirectedEdgeKey(a, loop[(index + 1) % loop.length]);
    const owners = facesByEdge.get(key) ?? [];
    owners.push(faceIndex);
    facesByEdge.set(key, owners);
  }));

  const sides = {
    left: new Map<string, number[]>(), right: new Map<string, number[]>(),
    top: new Map<string, number[]>(), bottom: new Map<string, number[]>(),
  };
  const add = (side: Map<string, number[]>, key: string, edgeKey: string) => {
    const owners = side.get(key) ?? [];
    owners.push(...(facesByEdge.get(edgeKey) ?? []));
    side.set(key, owners);
  };
  const width = periodX(domain), height = periodY(domain);
  for (const edge of graph.edges) {
    if (edge.kind !== 'frame') continue;
    const a = graph.vertices[edge.a], b = graph.vertices[edge.b];
    const key = undirectedEdgeKey(edge.a, edge.b);
    if (Math.abs(a.x) <= tolerance && Math.abs(b.x) <= tolerance) {
      add(sides.left, boundaryIntervalKey(wrapMod(a.y, height), wrapMod(b.y, height), tolerance), key);
    } else if (Math.abs(a.x - width) <= tolerance && Math.abs(b.x - width) <= tolerance) {
      add(sides.right, boundaryIntervalKey(wrapMod(a.y, height), wrapMod(b.y, height), tolerance), key);
    } else if (Math.abs(a.y) <= tolerance && Math.abs(b.y) <= tolerance) {
      add(sides.top, boundaryIntervalKey(wrapMod(a.x, width), wrapMod(b.x, width), tolerance), key);
    } else if (Math.abs(a.y - height) <= tolerance && Math.abs(b.y - height) <= tolerance) {
      add(sides.bottom, boundaryIntervalKey(wrapMod(a.x, width), wrapMod(b.x, width), tolerance), key);
    }
  }
  const pairSides = (first: Map<string, number[]>, second: Map<string, number[]>) => {
    for (const [key, firstFaces] of first) {
      const secondFaces = second.get(key);
      if (!secondFaces) continue;
      for (const a of firstFaces) for (const b of secondFaces) join(a, b);
    }
  };
  pairSides(sides.left, sides.right);
  pairSides(sides.top, sides.bottom);
  return graph.faces.map((_, index) => find(index));
}

/** Split a face walk at seam-merged vertices so winding regions remain fillable fragments. */
function splitRepeatedVertexLoop(loop: number[]): number[][] {
  const compact = loop.filter((id, index) => index === 0 || id !== loop[index - 1]);
  if (compact.length > 1 && compact[0] === compact[compact.length - 1]) compact.pop();
  const pending = [compact];
  const fragments: number[][] = [];
  while (pending.length) {
    const current = pending.pop()!;
    const firstIndex = new Map<number, number>();
    let repeated: [number, number] | undefined;
    for (let index = 0; index < current.length; index++) {
      const first = firstIndex.get(current[index]);
      if (first !== undefined) {
        repeated = [first, index];
        break;
      }
      firstIndex.set(current[index], index);
    }
    if (!repeated) {
      if (current.length >= 3) fragments.push(current);
      continue;
    }

    const [first, second] = repeated;
    const inner = current.slice(first, second);
    const outer = [...current.slice(second), ...current.slice(0, first)];
    if (inner.length >= 3) pending.push(inner);
    if (outer.length >= 3) pending.push(outer);
  }
  return fragments;
}

function sourceCrossesBothPeriodicAxes(graph: Graph, domain: TorusDomain, tolerance: number): boolean {
  let crossesX = false, crossesY = false;
  for (const edge of graph.edges) {
    if (edge.kind === 'frame') continue;
    const a = graph.vertices[edge.a], b = graph.vertices[edge.b];
    if (!a || !b) continue;
    if ([a.x, b.x].some(x => Math.abs(x) <= tolerance || Math.abs(x - domain.width) <= tolerance)) crossesX = true;
    if ([a.y, b.y].some(y => Math.abs(y) <= tolerance || Math.abs(y - domain.height) <= tolerance)) crossesY = true;
    if (crossesX && crossesY) return true;
  }
  return false;
}

/**
 * The border is not part of the drawing. After opposite sides are glued, join the two faces on
 * either side of each hidden frame edge into one face, then drop border-crossing points that only
 * mark where a line wraps. A frame edge stays (as an invisible cut) only when removing it would
 * leave a face that is not a simple loop, such as a band wrapping all the way around the torus.
 */
function dissolveFrameEdges(graph: Graph, sourceFaceIndices: number[], domain: TorusDomain, tolerance: number) {
  const frameKeys = new Set(graph.edges.filter(edge => edge.kind === 'frame' && !edge.sourceColors?.length)
    .map(edge => undirectedEdgeKey(edge.a, edge.b)));
  const faces = graph.faces.map(face => [...face]);
  const sources = [...sourceFaceIndices];
  const origin = graph.faces.map((_, index) => index);
  const kept = new Set<string>();
  let count = 0;
  for (let guard = 0; guard < 20_000; guard++) {
    let found: { i: number; k: number; a: number; b: number } | undefined;
    for (let i = 0; i < faces.length && !found; i++) for (let k = 0; k < faces[i].length; k++) {
      const a = faces[i][k], b = faces[i][(k + 1) % faces[i].length];
      const key = undirectedEdgeKey(a, b);
      if (frameKeys.has(key) && !kept.has(key)) { found = { i, k, a, b }; break; }
    }
    if (!found) break;
    const { i, k, a, b } = found;
    const key = undirectedEdgeKey(a, b);
    const j = faces.findIndex((face, index) => index !== i &&
      face.some((id, m) => id === b && face[(m + 1) % face.length] === a));
    if (j < 0) { kept.add(key); continue; }
    const fi = faces[i], fj = faces[j];
    const m = fj.findIndex((id, index) => id === b && fj[(index + 1) % fj.length] === a);
    const fromI = [...fi.slice(k + 1), ...fi.slice(0, k + 1)]; // b ... a
    const fromJ = [...fj.slice(m + 1), ...fj.slice(0, m + 1)]; // a ... b
    const merged = [...fromI, ...fromJ.slice(1, -1)];
    if (new Set(merged).size !== merged.length || merged.length < 3) { kept.add(key); continue; }
    // Operators (dual especially) need any two faces to meet along one run of edges.
    const mergedEdges = merged.map((id, index) => undirectedEdgeKey(id, merged[(index + 1) % merged.length]));
    const splitsContact = faces.some((face, index) => {
      if (index === i || index === j) return false;
      const theirs = new Set(face.map((id, n) => undirectedEdgeKey(id, face[(n + 1) % face.length])));
      const shared = mergedEdges.map(edgeKey => theirs.has(edgeKey));
      let runs = 0;
      shared.forEach((value, n) => { if (value && !shared[(n + shared.length - 1) % shared.length]) runs++; });
      return runs > 1 || (runs === 0 && shared.every(Boolean) && shared.length > 0);
    });
    if (splitsContact) { kept.add(key); continue; }
    faces[i] = merged;
    faces.splice(j, 1);
    sources.splice(j, 1);
    origin.splice(j, 1);
    count++;
  }
  // Remove wrap markers: border points joined to exactly two drawn neighbours.
  const onBorder = (id: number) => {
    const p = graph.vertices[id];
    return Math.abs(p.x) <= tolerance || Math.abs(p.x - domain.width) <= tolerance ||
      Math.abs(p.y) <= tolerance || Math.abs(p.y - domain.height) <= tolerance;
  };
  const neighbours = new Map<number, Set<number>>();
  const edgeByKey = new Map<string, Graph['edges'][number]>();
  for (const edge of graph.edges) {
    const key = undirectedEdgeKey(edge.a, edge.b);
    if (frameKeys.has(key) && !kept.has(key)) continue;
    if (!edgeByKey.has(key)) edgeByKey.set(key, edge);
    for (const [x, y] of [[edge.a, edge.b], [edge.b, edge.a]]) {
      const set = neighbours.get(x) ?? new Set<number>();
      set.add(y); neighbours.set(x, set);
    }
  }
  const torusStep = (a: number, b: number, period: number) => {
    let d = b - a;
    if (d > period / 2) d -= period;
    else if (d < -period / 2) d += period;
    return d;
  };
  const edges = [...edgeByKey.values()];
  for (const [id, set] of neighbours) {
    if (set.size !== 2 || !onBorder(id)) continue;
    const [u, w] = [...set];
    if (u === w || neighbours.get(u)?.has(w)) continue;
    if ([u, w].some(other => frameKeys.has(undirectedEdgeKey(id, other)))) continue;
    if (faces.some(face => face.length <= 3 && face.includes(id))) continue;
    // Never dissolve a border marker if the direct chord u->w would exceed half a tile
    // and flip backward across the inside of the torus under shortest-image unwrapping.
    const pu = graph.vertices[u], pid = graph.vertices[id], pw = graph.vertices[w];
    const pathDx = torusStep(pu.x, pid.x, domain.width) + torusStep(pid.x, pw.x, domain.width);
    const pathDy = torusStep(pu.y, pid.y, domain.height) + torusStep(pid.y, pw.y, domain.height);
    if (Math.abs(pathDx) >= domain.width * 0.45 || Math.abs(pathDy) >= domain.height * 0.45) continue;
    for (let f = 0; f < faces.length; f++) faces[f] = faces[f].filter(vertex => vertex !== id);
    const template = edgeByKey.get(undirectedEdgeKey(id, u))!;
    edges.push({ ...template, a: u, b: w });
    neighbours.get(u)!.delete(id); neighbours.get(u)!.add(w);
    neighbours.get(w)!.delete(id); neighbours.get(w)!.add(u);
    set.clear();
  }
  const used = new Set(faces.flat().map(String));
  const finalEdges = edges.filter(edge => used.has(String(edge.a)) || used.has(String(edge.b)) ||
    !(edge.kind === 'frame'));
  return {
    graph: {
      ...graph, faces, edges: finalEdges.filter(edge => neighbours.get(edge.a)?.has(edge.b) ?? true),
      ...(graph.faceParents ? { faceParents: origin.map(index => graph.faceParents![index]) } : {}),
      ...(graph.faceLayerIds ? { faceLayerIds: origin.map(index => graph.faceLayerIds![index]) } : {}),
      ...(graph.sourceFills ? { sourceFills: origin.map(index => graph.sourceFills![index]) } : {}),
    },
    sourceFaceIndices: sources, count,
  };
}

/**
 * Split any edge spanning more than 45% of the tile width or height before torus
 * gluing so shortest-image unwrapping can never flip a long straight leg backward
 * across the tile. Matching opposite frame edges split at identical coordinates.
 */
function subdivideLongTorusEdges(graph: Graph, domain: TorusDomain): Graph {
  const maxX = domain.width * 0.45;
  const maxY = domain.height * 0.45;
  const longKeys = new Set<string>();
  for (const edge of graph.edges) {
    const a = graph.vertices[edge.a], b = graph.vertices[edge.b];
    if (Math.abs(b.x - a.x) >= maxX || Math.abs(b.y - a.y) >= maxY) {
      longKeys.add(undirectedEdgeKey(edge.a, edge.b));
    }
  }
  if (!longKeys.size) return graph;

  const vertices = graph.vertices.map(point => ({ ...point }));
  const vertexSources = graph.vertexSources ? graph.vertexSources.map(list => [...list]) : undefined;
  const splitChains = new Map<string, { lo: number; hi: number; mids: number[] }>();

  const getChain = (a: number, b: number): number[] => {
    const lo = Math.min(a, b), hi = Math.max(a, b);
    const key = `${lo}:${hi}`;
    if (!longKeys.has(key)) return [a, b];
    let entry = splitChains.get(key);
    if (!entry) {
      const pa = vertices[lo], pb = vertices[hi];
      const count = Math.max(
        1,
        Math.ceil(Math.abs(pb.x - pa.x) / maxX),
        Math.ceil(Math.abs(pb.y - pa.y) / maxY),
      );
      const mids: number[] = [];
      for (let step = 1; step < count; step++) {
        const t = step / count;
        const id = vertices.length;
        vertices.push({ x: pa.x + (pb.x - pa.x) * t, y: pa.y + (pb.y - pa.y) * t });
        if (vertexSources) vertexSources.push([]);
        mids.push(id);
      }
      entry = { lo, hi, mids };
      splitChains.set(key, entry);
    }
    return a === entry.lo ? [a, ...entry.mids, b] : [a, ...[...entry.mids].reverse(), b];
  };

  const edges = graph.edges.flatMap(edge => {
    const chain = getChain(edge.a, edge.b);
    if (chain.length === 2) return [edge];
    const out: Graph['edges'] = [];
    for (let index = 0; index + 1 < chain.length; index++) {
      out.push({ ...edge, a: chain[index], b: chain[index + 1] });
    }
    return out;
  });

  const faces = graph.faces.map(loop => {
    const expanded: number[] = [];
    for (let index = 0; index < loop.length; index++) {
      const a = loop[index], b = loop[(index + 1) % loop.length];
      const chain = getChain(a, b);
      for (let step = 0; step + 1 < chain.length; step++) expanded.push(chain[step]);
    }
    return expanded;
  });

  return {
    ...graph,
    vertices,
    edges,
    faces,
    ...(vertexSources ? { vertexSources } : {}),
  };
}

function periodicizeGraph(inputGraph: Graph, domain: TorusDomain): {
  graph: Graph; pairedSeamEdges: number; unpairedSeamEdges: number;
  sourceFaceIndices: number[]; sourceSeamGroups: number[]; warning?: string; dissolvedSeamEdges?: number;
} {
  const graph = subdivideLongTorusEdges(inputGraph, domain);
  const tolerance = Math.max(domain.width, domain.height, 1) * 1e-8;
  const parent = graph.vertices.map((_, index) => index);
  const find = (value: number): number => {
    while (parent[value] !== value) {
      parent[value] = parent[parent[value]];
      value = parent[value];
    }
    return value;
  };
  const join = (a: number, b: number) => {
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent[Math.max(ra, rb)] = Math.min(ra, rb);
  };
  const buckets = (axis: 'x' | 'y', target: number) => {
    const result = new Map<number, number[]>();
    graph.vertices.forEach((point, id) => {
      if (Math.abs(point[axis] - target) > tolerance) return;
      const coordinate = axis === 'x' ? point.y : point.x;
      const key = Math.round(coordinate / tolerance);
      const list = result.get(key) ?? [];
      list.push(id);
      result.set(key, list);
    });
    return result;
  };
  const joinOppositeSides = (axis: 'x' | 'y', first: number, second: number) => {
    const opposite = buckets(axis, second);
    let matched = 0;
    graph.vertices.forEach((point, id) => {
      if (Math.abs(point[axis] - first) > tolerance) return;
      const coordinate = axis === 'x' ? point.y : point.x;
      const key = Math.round(coordinate / tolerance);
      let best: { id: number; distance: number } | undefined;
      for (let offset = -1; offset <= 1; offset++) {
        for (const candidate of opposite.get(key + offset) ?? []) {
          const other = graph.vertices[candidate];
          const otherCoordinate = axis === 'x' ? other.y : other.x;
          const distance = Math.abs(coordinate - otherCoordinate);
          if (distance <= tolerance && (!best || distance < best.distance)) best = { id: candidate, distance };
        }
      }
      if (best) { join(id, best.id); matched++; }
    });
    return matched;
  };
  const matchedVertices = joinOppositeSides('x', 0, domain.width) + joinOppositeSides('y', 0, domain.height);
  const frameCounts = countPairedFrameEdges(graph, domain, tolerance);
  const sourceSeamGroups = seamFaceGroups(graph, domain, tolerance);
  const cornerCrossing = sourceCrossesBothPeriodicAxes(graph, domain, tolerance);
  if (!matchedVertices || !frameCounts.pairedSeamEdges) {
    return {
      graph, ...frameCounts, sourceFaceIndices: graph.faces.map((_, index) => index), sourceSeamGroups,
      warning: !matchedVertices
        ? 'No matching opposite-edge vertices were found; this import remains frame-locked.'
        : 'No matching frame-edge segments were found; this import remains frame-locked.',
    };
  }

  const remappedFaces = graph.faces.map(loop => loop.map(find));
  const faceFragments = remappedFaces.flatMap((loop, sourceIndex) => {
    const seamRepeatCount = loop.length - new Set(loop).size;
    const fragments = seamRepeatCount === 0 ? [loop] : splitRepeatedVertexLoop(loop);
    return fragments.map(fragment => ({ fragment, sourceIndex }));
  });
  const sourceFaceIndices = faceFragments.map(face => face.sourceIndex);
  if (!faceFragments.length) {
    return {
      graph, pairedSeamEdges: 0, unpairedSeamEdges: frameCounts.unpairedSeamEdges,
      sourceFaceIndices: graph.faces.map((_, index) => index), sourceSeamGroups,
      warning: 'Every face would collapse at the seam; this import remains frame-locked instead of creating a broken mesh.',
    };
  }
  const skippedFaces = graph.faces.length - new Set(sourceFaceIndices).size;

  const representativeIds = new Map<number, number>();
  const oldToNew = graph.vertices.map((_, id) => {
    const root = find(id);
    if (!representativeIds.has(root)) representativeIds.set(root, representativeIds.size);
    return representativeIds.get(root)!;
  });
  const vertices = [...representativeIds.keys()].map(root => graph.vertices[root]);
  const mergedSources = graph.vertexSources ? vertices.map(() => [] as { color: string; family: string }[]) : undefined;
  if (mergedSources && graph.vertexSources) graph.vertexSources.forEach((sources, oldId) => {
    const target = mergedSources[oldToNew[oldId]];
    for (const source of sources ?? []) {
      if (!target.some(existing => existing.color === source.color && existing.family === source.family)) target.push(source);
    }
  });
  const periodicGraph: Graph = {
    ...graph,
    vertices,
    faces: faceFragments.map(face =>
      face.fragment.map(id => representativeIds.get(id)!)),
    ...(graph.faceParents ? { faceParents: sourceFaceIndices.map(index => graph.faceParents![index]) } : {}),
    ...(graph.faceLayerIds ? { faceLayerIds: sourceFaceIndices.map(index => graph.faceLayerIds![index]) } : {}),
    ...(graph.sourceFills ? { sourceFills: sourceFaceIndices.map(index => graph.sourceFills![index]) } : {}),
    edges: graph.edges.flatMap(edge => {
      const a = oldToNew[edge.a], b = oldToNew[edge.b];
      return a === b ? [] : [{ ...edge, a, b }];
    }),
    ...(mergedSources ? { vertexSources: mergedSources } : {}),
  };
  const dissolved = dissolveFrameEdges(periodicGraph, sourceFaceIndices, domain, tolerance);
  return {
    graph: dissolved.graph, ...frameCounts, sourceFaceIndices: dissolved.sourceFaceIndices, sourceSeamGroups,
    dissolvedSeamEdges: dissolved.count,
    ...(skippedFaces ? { warning: `Skipped ${skippedFaces} face${skippedFaces === 1 ? '' : 's'} that collapse at the torus seam; LTCC stores one boundary loop per face.` } : {}),
  };
}

export function graphToLtccMesh(
  sourceGraph: Graph,
  defaultTension = 0.33,
  options: GraphToLtccOptions = {},
): HalfEdgeMesh {
  const periodic = options.torusDomain ? periodicizeGraph(sourceGraph, options.torusDomain) : undefined;
  const graph = periodic?.graph ?? sourceGraph;
  const validationTorusDomain = periodic?.pairedSeamEdges ? options.torusDomain : undefined;
  if (!graph.faces.length) throw new Error('LTCC requires closed polygon faces. Use ribbons or close loops first.');
  if (graph.vertices.length > 100_000 || graph.faces.length > 6_000 ||
      graph.faces.reduce((sum, face) => sum + face.length, 0) > 100_000) {
    throw new Error('LTCC import is limited to 100,000 vertices and face corners across at most 6,000 faces.');
  }

  const repair = !!options.repair;
  const signatures = new Set<string>();
  const validFaces: number[][] = [];
  const faceMetadata: FaceMetadata[] = [];
  const directedUsed = new Set<string>();
  const undirectedCounts = new Map<string, number>();
  let prunedSlivers = 0;

  graph.faces.forEach((loop, index) => {
    if (!repair) {
      checkSimpleLoop(loop, graph, index, validationTorusDomain);
      // Reject both same-order and opposite-winding duplicates as in the packet contract.
      const signature = [...loop].sort((a, b) => a - b).join(',');
      if (signatures.has(signature)) throw new Error(`Face #${index} duplicates another face.`);
      signatures.add(signature);
      validFaces.push(loop);
      faceMetadata.push({
        fill: graph.sourceFills?.[index] ?? null,
        ...(graph.faceLayerIds?.[index] === undefined ? {} : { layerId: graph.faceLayerIds[index] }),
        sourceFaceIndex: periodic?.sourceFaceIndices[index] ?? index,
        ...(periodic ? { seamGroupId: periodic.sourceSeamGroups[periodic.sourceFaceIndices[index] ?? index] } : {}),
      });
      return;
    }

    try {
      checkSimpleLoop(loop, graph, index, validationTorusDomain);
      const signature = [...loop].sort((a, b) => a - b).join(',');
      if (signatures.has(signature)) { prunedSlivers++; return; }
      const pts = facePoints(loop, graph, validationTorusDomain);
      computeSafeCentroid(pts, '2d');
      for (let i = 0; i < loop.length; i++) {
        const a = loop[i], b = loop[(i + 1) % loop.length];
        const dirKey = `${a}->${b}`;
        const undirKey = undirectedEdgeKey(a, b);
        if (directedUsed.has(dirKey) || (undirectedCounts.get(undirKey) ?? 0) >= 2) {
          prunedSlivers++;
          return;
        }
      }
      signatures.add(signature);
      for (let i = 0; i < loop.length; i++) {
        const a = loop[i], b = loop[(i + 1) % loop.length];
        directedUsed.add(`${a}->${b}`);
        const undirKey = undirectedEdgeKey(a, b);
        undirectedCounts.set(undirKey, (undirectedCounts.get(undirKey) ?? 0) + 1);
      }
      validFaces.push(loop);
      faceMetadata.push({
        fill: graph.sourceFills?.[index] ?? null,
        ...(graph.faceLayerIds?.[index] === undefined ? {} : { layerId: graph.faceLayerIds[index] }),
        sourceFaceIndex: periodic?.sourceFaceIndices[index] ?? index,
        ...(periodic ? { seamGroupId: periodic.sourceSeamGroups[periodic.sourceFaceIndices[index] ?? index] } : {}),
      });
    } catch {
      prunedSlivers++;
    }
  });

  if (!validFaces.length) {
    throw new Error('LTCC requires closed polygon faces. Use ribbons or close loops first.');
  }

  // Imported packets use the visible frame origin (0, 0), while torus operators
  // use a domain centered on the origin. Pair opposite frame edges first in
  // packet coordinates, then shift the paired mesh into the torus coordinate
  // system so the drawing's center stays at the center of its tile.
  const canUseTorus = !!options.torusDomain && !!periodic?.pairedSeamEdges;
  const positions: Vec3[] = graph.vertices.map(point => ({
    x: canUseTorus && options.torusDomain ? point.x - options.torusDomain.width / 2 : point.x,
    y: canUseTorus && options.torusDomain ? point.y - options.torusDomain.height / 2 : point.y,
    z: 0,
  }));
  const edgeMetadata = new Map<string, EdgeMetadata>();
  for (const edge of graph.edges) {
    const key = undirectedEdgeKey(edge.a, edge.b);
    const previous = edgeMetadata.get(key);
    const frameOnly = edge.kind === 'frame' && !edge.sourceColors?.length;
    const colors = [...new Set([
      ...(previous?.sourceColors ?? []),
      ...(previous?.color && previous.stroke !== false ? [previous.color] : []),
      ...(edge.sourceColors ?? []),
      ...(edge.kind !== 'frame' && edge.color ? [edge.color] : []),
    ])];
    edgeMetadata.set(key, {
      ...(previous?.color ?? edge.color ? { color: previous?.color ?? edge.color } : {}),
      ...(colors.length ? { sourceColors: colors } : {}),
      ...(previous?.family ?? edge.family ? { family: previous?.family ?? edge.family } : {}),
      ...(frameOnly || previous?.stroke === false ? { stroke: false } : {}),
    });
  }

  const meshOptions: MeshBuildOptions = canUseTorus && options.torusDomain
    ? { faceMetadata, edgeMetadata, toroidalDomain: { ...options.torusDomain } }
    : { faceMetadata, edgeMetadata, importFrame: { minX: 0, minY: 0, maxX: graph.width, maxY: graph.height } };
  const mesh = buildHalfEdgeMesh(positions, validFaces, '2d', defaultTension, meshOptions);
  if (periodic) {
    const actualPairedSeamEdges = [...mesh.halfEdges.values()].filter(edge =>
      edge.stroke === false && edge.twinId !== null && edge.id < edge.twinId).length +
      (periodic.dissolvedSeamEdges ?? 0);
    mesh.toroidalDiagnostics = {
      pairedSeamEdges: actualPairedSeamEdges,
      unpairedSeamEdges: periodic.unpairedSeamEdges,
      ...(periodic.warning ? { warning: periodic.warning } : {}),
    };
    if (!actualPairedSeamEdges) {
      const fallback = graphToLtccMesh(sourceGraph, defaultTension, { repair });
      fallback.toroidalDiagnostics = {
        pairedSeamEdges: 0,
        unpairedSeamEdges: periodic.unpairedSeamEdges,
        warning: periodic.warning ?? 'No periodic seam edges were retained in the mesh; this import remains frame-locked.',
      };
      return fallback;
    }
    if (!canUseTorus) {
      mesh.toroidalDomain = undefined;
    }
  }
  if (repair) splitPinchVertices(mesh);
  if (mesh.toroidalDomain) normalizeToroidalMesh(mesh, mesh.toroidalDomain);
  // In v1 every loop is an independently fillable face; nested loops are not cutout holes.
  assertSingleFanPerVertex(mesh);
  if (prunedSlivers > 0) mesh.diagnostics = { prunedSlivers };
  return mesh;
}
