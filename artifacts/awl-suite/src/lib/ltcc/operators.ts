import { createCurveEngine } from './curveEngines';
import { resolveLtccCurves, type CurveOverride } from './curveResolver';
import { parseNotation, type OpNode } from './parser';
import {
  buildHalfEdgeMesh, computeSafeCentroid, createSeedFromCode, normalize, undirectedEdgeKey,
} from './seeds';
import { normalizeToroidalMesh } from './torus';
import type {
  EdgeCurve, EdgeMetadata, Face, FaceMetadata, HalfEdge, HalfEdgeMesh, OperatorContext, TorusDomain, Vec3,
} from './types';

const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const scale = (v: Vec3, n: number): Vec3 => ({ x: v.x * n, y: v.y * n, z: v.z * n });
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
const length = (v: Vec3) => Math.hypot(v.x, v.y, v.z);
const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => add(scale(a, 1 - t), scale(b, t));

function clampTension(value: number): number {
  return Number.isFinite(value) ? Math.max(0.05, Math.min(2, value)) : 0.33;
}

function computeTension(node: OpNode, ctx: OperatorContext, offset = 0): number {
  return clampTension(ctx.baseTension + offset + node.mods.tensionDelta * 0.12);
}

function edgeDestination(mesh: HalfEdgeMesh, edge: HalfEdge): number {
  const next = mesh.halfEdges.get(edge.nextId);
  if (!next) throw new Error(`Half-edge ${edge.id} has a missing next edge.`);
  return next.originId;
}

function getFaceHalfEdges(mesh: HalfEdgeMesh, faceId: number): HalfEdge[] {
  const face = mesh.faces.get(faceId);
  if (!face) return [];
  const result: HalfEdge[] = [];
  let current = face.halfEdgeId, guard = 0;
  do {
    const edge = mesh.halfEdges.get(current);
    if (!edge) throw new Error(`Face ${faceId} has a broken half-edge loop.`);
    result.push(edge);
    current = edge.nextId;
    if (++guard > mesh.halfEdges.size) throw new Error(`Face ${faceId} loop did not close.`);
  } while (current !== face.halfEdgeId);
  return result;
}

function buildOutgoingIndex(mesh: HalfEdgeMesh): Map<number, HalfEdge[]> {
  const index = new Map<number, HalfEdge[]>();
  for (const he of mesh.halfEdges.values()) {
    const list = index.get(he.originId) ?? [];
    list.push(he);
    index.set(he.originId, list);
  }
  return index;
}

/** Walk each connected fan of outgoing edges without sorting by screen angle. */
function walkVertexFans(mesh: HalfEdgeMesh, outgoing: HalfEdge[]): HalfEdge[][] {
  const visited = new Set<number>(), fans: HalfEdge[][] = [];
  for (const seed of outgoing) {
    if (visited.has(seed.id)) continue;
    let start = seed;
    const rewindSeen = new Set<number>([start.id]);
    while (start.twinId !== null) {
      const twin = mesh.halfEdges.get(start.twinId);
      const next = twin && mesh.halfEdges.get(twin.nextId);
      if (!next || rewindSeen.has(next.id)) break;
      rewindSeen.add(next.id);
      start = next;
    }
    const fan: HalfEdge[] = [];
    let current: HalfEdge | undefined = start;
    while (current && !visited.has(current.id)) {
      visited.add(current.id);
      fan.push(current);
      const prev = mesh.halfEdges.get(current.prevId);
      current = prev?.twinId === null || prev?.twinId === undefined
        ? undefined : mesh.halfEdges.get(prev.twinId);
    }
    if (fan.length) fans.push(fan);
  }
  return fans;
}

function canonicalEval(mesh: HalfEdgeMesh, edge: HalfEdge, t: number, ctx: OperatorContext): Vec3 {
  if (edge.twinId !== null && edge.twinId < edge.id) {
    const twin = mesh.halfEdges.get(edge.twinId);
    if (!twin) throw new Error(`Half-edge ${edge.id} has a missing twin.`);
    return ctx.engine.eval(twin.curve, 1 - t);
  }
  return ctx.engine.eval(edge.curve, t);
}

function canonicalTangent(mesh: HalfEdgeMesh, edge: HalfEdge, t: number, ctx: OperatorContext): Vec3 {
  if (edge.twinId !== null && edge.twinId < edge.id) {
    const twin = mesh.halfEdges.get(edge.twinId);
    if (!twin) throw new Error(`Half-edge ${edge.id} has a missing twin.`);
    return scale(ctx.engine.tangent(twin.curve, 1 - t), -1);
  }
  return ctx.engine.tangent(edge.curve, t);
}

function canonicalNormal(mesh: HalfEdgeMesh, edge: HalfEdge, t: number, faceNormal: Vec3, ctx: OperatorContext): Vec3 {
  return normalize(cross(faceNormal, canonicalTangent(mesh, edge, t, ctx)), faceNormal);
}

function faceMetadata(face: Face, fill: 'inherit' | 'clear' = 'inherit'): FaceMetadata {
  return {
    fill: fill === 'inherit' ? face.fill ?? null : null,
    ...(face.layerId === undefined ? {} : { layerId: face.layerId }),
    ...(face.sourceFaceIndex === undefined ? {} : { sourceFaceIndex: face.sourceFaceIndex }),
    ...(face.seamGroupId === undefined ? {} : { seamGroupId: face.seamGroupId }),
  };
}

function mixMany(colors: string[]): string | undefined {
  const unique = [...new Set(colors.filter(Boolean))];
  if (!unique.length) return undefined;
  const parsed = unique.map(color => {
    const match = color.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (!match) return undefined;
    const digits = match[1].length === 3 ? [...match[1]].map(ch => ch + ch).join('') : match[1];
    return [0, 2, 4].map(index => Number.parseInt(digits.slice(index, index + 2), 16));
  });
  if (parsed.some(rgb => !rgb)) return unique[0];
  const rgb = [0, 1, 2].map(channel =>
    Math.round(parsed.reduce((sum, color) => sum + color![channel], 0) / parsed.length));
  return `#${rgb.map(channel => channel.toString(16).padStart(2, '0')).join('')}`;
}

function styleOf(...edges: (HalfEdge | undefined)[]): EdgeMetadata {
  const presentEdges = edges.filter((edge): edge is HalfEdge => !!edge);
  const sourceColors = [...new Set(presentEdges.flatMap(edge =>
    edge ? [...(edge.sourceColors ?? []), ...(edge.color && edge.stroke !== false ? [edge.color] : [])] : []))];
  const families = [...new Set(presentEdges.map(edge => edge.family).filter((family): family is string => !!family))];
  return {
    ...(mixMany(sourceColors) ? { color: mixMany(sourceColors) } : {}),
    ...(sourceColors.length ? { sourceColors } : {}),
    ...(families.length === 1 ? { family: families[0] } : {}),
    ...(presentEdges.length && presentEdges.every(edge => edge.stroke === false) ? { stroke: false } : {}),
  };
}

function mergeStyle(a: EdgeMetadata | undefined, b: EdgeMetadata): EdgeMetadata {
  const sourceColors = [...new Set([
    ...(a?.sourceColors ?? []), ...(a?.color ? [a.color] : []),
    ...(b.sourceColors ?? []), ...(b.color ? [b.color] : []),
  ])];
  const families = [...new Set([a?.family, b.family].filter((value): value is string => !!value))];
  return {
    ...(mixMany(sourceColors) ? { color: mixMany(sourceColors) } : {}),
    ...(sourceColors.length ? { sourceColors } : {}),
    ...(families.length === 1 ? { family: families[0] } : {}),
    ...(a ? (a.stroke === false && b.stroke === false ? { stroke: false } : {}) :
      b.stroke === false ? { stroke: false } : {}),
  };
}

interface Output {
  positions: Vec3[];
  loops: number[][];
  faceMetadata: FaceMetadata[];
  edgeMetadata: Map<string, EdgeMetadata>;
  prunedSlivers: number;
}

function output(): Output {
  return { positions: [], loops: [], faceMetadata: [], edgeMetadata: new Map(), prunedSlivers: 0 };
}

function addFace(out: Output, loop: number[], meta: FaceMetadata): void {
  if (loop.length < 3) { out.prunedSlivers++; return; }
  out.loops.push(loop);
  out.faceMetadata.push(meta);
}

function hasMeaningfulArea(loop: number[], positions: Vec3[]): boolean {
  let area2 = 0, minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < loop.length; i++) {
    const a = positions[loop[i]], b = positions[loop[(i + 1) % loop.length]];
    area2 += a.x * b.y - b.x * a.y;
    minX = Math.min(minX, a.x); maxX = Math.max(maxX, a.x);
    minY = Math.min(minY, a.y); maxY = Math.max(maxY, a.y);
  }
  const extent = Math.max(maxX - minX, maxY - minY, Number.MIN_VALUE);
  return Math.abs(area2) > Math.max((maxX - minX) * (maxY - minY), extent * extent * Number.EPSILON) * 1e-12;
}

function addStyle(out: Output, a: number, b: number, style: EdgeMetadata): void {
  if (!style.color && !style.sourceColors?.length && !style.family && style.stroke !== false) return;
  const key = undirectedEdgeKey(a, b);
  out.edgeMetadata.set(key, mergeStyle(out.edgeMetadata.get(key), style));
}

function addStyleForFace(out: Output, loop: number[], styles: EdgeMetadata[]): void {
  for (let i = 0; i < loop.length; i++) addStyle(out, loop[i], loop[(i + 1) % loop.length], styles[i] ?? {});
}

function pointKey(p: Vec3): string {
  return `${p.x.toPrecision(14)}:${p.y.toPrecision(14)}:${p.z.toPrecision(14)}`;
}

function getOrAddPoint(out: Output, index: Map<string, number>, point: Vec3): number {
  const key = pointKey(point);
  const previous = index.get(key);
  if (previous !== undefined) return previous;
  const id = out.positions.length;
  out.positions.push({ ...point });
  index.set(key, id);
  return id;
}

function finish(mesh: HalfEdgeMesh, out: Output, tension: number,
  overrides: Map<string, CurveOverride>, node: OpNode, ctx: OperatorContext): HalfEdgeMesh {
  const loops: number[][] = [], metadata: FaceMetadata[] = [];
  for (let index = 0; index < out.loops.length; index++) {
    const loop = out.loops[index];
    try {
      if (!hasMeaningfulArea(loop, out.positions)) {
        out.prunedSlivers++;
        continue;
      }
      computeSafeCentroid(loop.map(id => out.positions[id]), '2d');
      loops.push(loop);
      metadata.push(out.faceMetadata[index]);
    } catch {
      out.prunedSlivers++;
    }
  }
  if (!loops.length) throw new Error('This operator produced no valid faces after sliver pruning.');
  const result = buildHalfEdgeMesh(out.positions, loops, mesh.dimension, tension, {
    faceMetadata: metadata,
    edgeMetadata: out.edgeMetadata,
    importFrame: mesh.importFrame,
    toroidalDomain: mesh.toroidalDomain,
  });
  result.toroidalDiagnostics = mesh.toroidalDiagnostics ? { ...mesh.toroidalDiagnostics } : undefined;
  if (!result.toroidalDomain) applyImportedFrameConstraints(result);
  result.diagnostics = {
    prunedSlivers: (mesh.diagnostics?.prunedSlivers ?? 0) + out.prunedSlivers,
  };
  resolveLtccCurves(result, mesh, overrides, ctx, node, tension);
  return result;
}

function applyImportedFrameConstraints(mesh: HalfEdgeMesh): void {
  const frame = mesh.importFrame;
  if (!frame) return;
  const extent = Math.max(frame.maxX - frame.minX, frame.maxY - frame.minY, 1);
  const tolerance = extent * 1e-8;
  for (const vertex of mesh.vertices.values()) {
    if (!vertex.isBoundary) continue;
    vertex.pos.x = Math.max(frame.minX, Math.min(frame.maxX, vertex.pos.x));
    vertex.pos.y = Math.max(frame.minY, Math.min(frame.maxY, vertex.pos.y));
    if (Math.abs(vertex.pos.x - frame.minX) <= tolerance) vertex.pos.x = frame.minX;
    if (Math.abs(vertex.pos.x - frame.maxX) <= tolerance) vertex.pos.x = frame.maxX;
    if (Math.abs(vertex.pos.y - frame.minY) <= tolerance) vertex.pos.y = frame.minY;
    if (Math.abs(vertex.pos.y - frame.maxY) <= tolerance) vertex.pos.y = frame.maxY;
  }
  for (const face of mesh.faces.values()) {
    face.centroid = computeSafeCentroid(getFaceHalfEdges(mesh, face.id)
      .map(edge => mesh.vertices.get(edge.originId)!.pos), '2d');
  }
  const onFrame = (point: Vec3) =>
    Math.abs(point.x - frame.minX) <= tolerance ||
    Math.abs(point.x - frame.maxX) <= tolerance ||
    Math.abs(point.y - frame.minY) <= tolerance ||
    Math.abs(point.y - frame.maxY) <= tolerance;
  for (const edge of mesh.halfEdges.values()) {
    if (!edge.isBoundary || edge.stroke === false || edge.sourceColors?.length || edge.color) continue;
    const next = mesh.halfEdges.get(edge.nextId);
    const start = mesh.vertices.get(edge.originId)?.pos;
    const end = next && mesh.vertices.get(next.originId)?.pos;
    if (start && end && onFrame(start) && onFrame(end) &&
        (Math.abs(start.x - end.x) <= tolerance || Math.abs(start.y - end.y) <= tolerance)) {
      edge.stroke = false;
    }
  }
}

function dual(mesh: HalfEdgeMesh, node: OpNode, ctx: OperatorContext): HalfEdgeMesh {
  const out = output(), overrides = new Map<string, CurveOverride>();
  const tension = computeTension(node, ctx);
  const faceVertex = new Map<number, number>();
  for (const face of mesh.faces.values()) {
    faceVertex.set(face.id, out.positions.length);
    out.positions.push({ ...face.centroid });
  }
  const boundaryMid = new Map<number, number>();
  for (const he of mesh.halfEdges.values()) if (he.isBoundary) {
    boundaryMid.set(he.id, out.positions.length);
    out.positions.push(canonicalEval(mesh, he, 0.5, ctx));
  }
  const outgoing = buildOutgoingIndex(mesh);
  for (const vertex of mesh.vertices.values()) {
    for (const fan of walkVertexFans(mesh, outgoing.get(vertex.id) ?? [])) {
      const loop: number[] = [];
      const first = fan[0], last = fan[fan.length - 1];
      const lastPrev = mesh.halfEdges.get(last.prevId);
      if (first.isBoundary) loop.push(boundaryMid.get(first.id)!);
      for (const he of fan) loop.push(faceVertex.get(he.faceId)!);
      if (lastPrev?.isBoundary) loop.push(boundaryMid.get(lastPrev.id)!);
      if (vertex.isBoundary) {
        loop.push(out.positions.length);
        out.positions.push({ ...vertex.pos });
      }
      addFace(out, loop, { fill: null });
    }
  }
  for (const he of mesh.halfEdges.values()) {
    if (he.twinId === null || he.id > he.twinId) continue;
    const twin = mesh.halfEdges.get(he.twinId)!;
    const a = faceVertex.get(he.faceId)!, b = faceVertex.get(twin.faceId)!;
    addStyle(out, a, b, styleOf(he));
    const n = canonicalNormal(mesh, he, 0.5, mesh.faces.get(he.faceId)!.normal, ctx);
    const dir = dot(n, sub(out.positions[b], out.positions[a])) >= 0 ? n : scale(n, -1);
    overrides.set(`${a}->${b}`, { t0: dir, t1: dir, tension, inflect: node.mods.inflect });
  }
  return finish(mesh, out, tension, overrides, node, ctx);
}

function kis(mesh: HalfEdgeMesh, node: OpNode, ctx: OperatorContext): HalfEdgeMesh {
  const out = output(), overrides = new Map<string, CurveOverride>();
  const tension = computeTension(node, ctx);
  const oldVertex = new Map<number, number>();
  for (const vertex of mesh.vertices.values()) {
    oldVertex.set(vertex.id, out.positions.length);
    out.positions.push({ ...vertex.pos });
  }
  for (const face of mesh.faces.values()) {
    const edges = getFaceHalfEdges(mesh, face.id);
    if (node.param && edges.length !== node.param) {
      const loop = edges.map(he => oldVertex.get(he.originId)!);
      addFace(out, loop, faceMetadata(face));
      addStyleForFace(out, loop, edges.map(he => styleOf(he)));
      continue;
    }
    const hub = out.positions.length;
    out.positions.push({ ...face.centroid });
    for (let i = 0; i < edges.length; i++) {
      const he = edges[i], prev = edges[(i + edges.length - 1) % edges.length];
      const u = oldVertex.get(he.originId)!;
      const v = oldVertex.get(edgeDestination(mesh, he))!;
      const loop = [hub, u, v];
      addFace(out, loop, faceMetadata(face));
      const spoke = styleOf(prev, he);
      addStyleForFace(out, loop, [spoke, styleOf(he), spoke]);
      const direction = normalize(sub(out.positions[u], out.positions[hub]));
      const swirl = 0.15 + node.mods.tensionDelta * 0.18 + (node.mods.inflect ? 0.2 : 0);
      overrides.set(`${hub}->${u}`, {
        t0: rotate(direction, face.normal, swirl),
        t1: rotate(direction, face.normal, -swirl),
        tension, inflect: node.mods.inflect,
      });
    }
  }
  return finish(mesh, out, tension, overrides, node, ctx);
}

function rotate(v: Vec3, axis: Vec3, angle: number): Vec3 {
  const c = Math.cos(angle), s = Math.sin(angle), n = normalize(axis, { x: 0, y: 0, z: 1 });
  return add(add(scale(v, c), scale(cross(n, v), s)), scale(n, dot(n, v) * (1 - c)));
}

function ambo(mesh: HalfEdgeMesh, node: OpNode, ctx: OperatorContext): HalfEdgeMesh {
  const out = output(), overrides = new Map<string, CurveOverride>();
  const tension = computeTension(node, ctx, 0.12), midpoint = new Map<number, number>();
  const byUndirected = new Map<string, number>();
  for (const he of mesh.halfEdges.values()) {
    const dest = edgeDestination(mesh, he), key = undirectedEdgeKey(he.originId, dest);
    let id = byUndirected.get(key);
    if (id === undefined) {
      id = out.positions.length;
      out.positions.push(canonicalEval(mesh, he, 0.5, ctx));
      byUndirected.set(key, id);
    }
    midpoint.set(he.id, id);
  }

  for (const face of mesh.faces.values()) {
    const edges = getFaceHalfEdges(mesh, face.id);
    const loop = edges.map(he => midpoint.get(he.id)!);
    addFace(out, loop, faceMetadata(face));
    for (let i = 0; i < edges.length; i++) {
      const curr = edges[i], next = edges[(i + 1) % edges.length];
      const a = midpoint.get(curr.id)!, b = midpoint.get(next.id)!;
      const n0 = canonicalNormal(mesh, curr, 0.5, face.normal, ctx);
      const n1 = canonicalNormal(mesh, next, 0.5, face.normal, ctx);
      overrides.set(`${a}->${b}`, { t0: n0, t1: scale(n1, -1), tension, inflect: node.mods.inflect });
      addStyle(out, a, b, styleOf(curr, next));
    }
  }

  const outgoing = buildOutgoingIndex(mesh);
  for (const vertex of mesh.vertices.values()) for (const fan of walkVertexFans(mesh, outgoing.get(vertex.id) ?? [])) {
    const loop = fan.map(he => midpoint.get(he.id)!);
    const lastPrev = mesh.halfEdges.get(fan[fan.length - 1].prevId);
    if (lastPrev?.isBoundary) loop.push(midpoint.get(lastPrev.id)!);
    if (vertex.isBoundary) {
      loop.push(out.positions.length);
      out.positions.push({ ...vertex.pos });
    }
    if (!hasMeaningfulArea(loop, out.positions)) { out.prunedSlivers++; continue; }
    addFace(out, loop, { fill: null });
    for (let i = 0; i < loop.length; i++) {
      const source = fan[i % fan.length];
      addStyle(out, loop[i], loop[(i + 1) % loop.length], styleOf(source));
    }
  }
  return finish(mesh, out, tension, overrides, node, ctx);
}

function truncate(mesh: HalfEdgeMesh, node: OpNode, ctx: OperatorContext, cut = 0.25): HalfEdgeMesh {
  const out = output(), overrides = new Map<string, CurveOverride>(), ids = new Map<string, number>();
  const tension = computeTension(node, ctx, 0.1), safeCut = Math.max(0.05, Math.min(0.45, cut));
  const start = new Map<number, number>(), end = new Map<number, number>();
  for (const he of mesh.halfEdges.values()) {
    start.set(he.id, getOrAddPoint(out, ids, canonicalEval(mesh, he, safeCut, ctx)));
    end.set(he.id, getOrAddPoint(out, ids, canonicalEval(mesh, he, 1 - safeCut, ctx)));
  }

  for (const face of mesh.faces.values()) {
    const edges = getFaceHalfEdges(mesh, face.id), loop: number[] = [], styles: EdgeMetadata[] = [];
    for (const he of edges) {
      const s = start.get(he.id)!, e = end.get(he.id)!;
      loop.push(s, e);
      styles.push(styleOf(he), styleOf(he));
      overrides.set(`${s}->${e}`, {
        t0: canonicalTangent(mesh, he, safeCut, ctx),
        t1: canonicalTangent(mesh, he, 1 - safeCut, ctx),
        tension, inflect: node.mods.inflect,
      });
    }
    addFace(out, loop, faceMetadata(face));
    addStyleForFace(out, loop, styles);
  }

  const outgoing = buildOutgoingIndex(mesh);
  for (const vertex of mesh.vertices.values()) for (const fan of walkVertexFans(mesh, outgoing.get(vertex.id) ?? [])) {
    const loop = fan.map(he => start.get(he.id)!);
    const lastPrev = mesh.halfEdges.get(fan[fan.length - 1].prevId);
    if (lastPrev?.isBoundary) loop.push(end.get(lastPrev.id)!);
    if (vertex.isBoundary) {
      loop.push(out.positions.length);
      out.positions.push({ ...vertex.pos });
    }
    if (!hasMeaningfulArea(loop, out.positions)) { out.prunedSlivers++; continue; }
    addFace(out, loop, { fill: null });
    for (let i = 0; i < loop.length; i++) {
      addStyle(out, loop[i], loop[(i + 1) % loop.length], styleOf(fan[i % fan.length], fan[(i + 1) % fan.length]));
    }
  }
  return finish(mesh, out, tension, overrides, node, ctx);
}

function bevel(mesh: HalfEdgeMesh, node: OpNode, ctx: OperatorContext): HalfEdgeMesh {
  const intermediate = ambo(mesh, { ...node, op: 'a', mods: { tensionDelta: 0, inflect: false } }, ctx);
  return truncate(intermediate, node, ctx);
}

function gyro(mesh: HalfEdgeMesh, node: OpNode, ctx: OperatorContext, chirality = 1): HalfEdgeMesh {
  const out = output(), overrides = new Map<string, CurveOverride>(), ids = new Map<string, number>();
  const tension = computeTension(node, ctx, 0.1);
  const swirl = chirality * (25 + node.mods.tensionDelta * 12) * Math.PI / 180;
  for (const face of mesh.faces.values()) {
    const edges = getFaceHalfEdges(mesh, face.id);
    const hub = getOrAddPoint(out, ids, face.centroid);
    const corners = edges.map(he => getOrAddPoint(out, ids, mesh.vertices.get(he.originId)!.pos));
    const p33 = edges.map(he => getOrAddPoint(out, ids, canonicalEval(mesh, he, 1 / 3, ctx)));
    const p67 = edges.map(he => getOrAddPoint(out, ids, canonicalEval(mesh, he, 2 / 3, ctx)));
    for (let i = 0; i < edges.length; i++) {
      const prev = (i + edges.length - 1) % edges.length;
      const loop = [hub, p33[prev], p67[prev], corners[i], p33[i]];
      addFace(out, loop, faceMetadata(face));
      addStyleForFace(out, loop, [
        styleOf(edges[prev]), styleOf(edges[prev]), styleOf(edges[i]), styleOf(edges[i]), styleOf(edges[i]),
      ]);
      for (let j = 0; j < loop.length; j++) {
        const a = loop[j], b = loop[(j + 1) % loop.length];
        const dir = normalize(sub(out.positions[b], out.positions[a]));
        overrides.set(`${a}->${b}`, {
          t0: rotate(dir, face.normal, swirl),
          t1: rotate(dir, face.normal, node.mods.inflect ? swirl : -swirl),
          tension, inflect: node.mods.inflect,
        });
      }
    }
  }
  return finish(mesh, out, tension, overrides, node, ctx);
}

function expand(mesh: HalfEdgeMesh, node: OpNode, ctx: OperatorContext): HalfEdgeMesh {
  const out = output(), overrides = new Map<string, CurveOverride>(), shrunk = new Map<string, number>();
  const tension = computeTension(node, ctx, 0.12);
  for (const face of mesh.faces.values()) {
    const edges = getFaceHalfEdges(mesh, face.id), loop: number[] = [];
    for (const he of edges) {
      const id = out.positions.length;
      out.positions.push(lerp(face.centroid, mesh.vertices.get(he.originId)!.pos, 0.62));
      shrunk.set(`${face.id}:${he.originId}`, id);
      loop.push(id);
    }
    addFace(out, loop, faceMetadata(face));
    const bow = 0.28 + node.mods.tensionDelta * 0.1;
    for (let i = 0; i < loop.length; i++) {
      const a = loop[i], b = loop[(i + 1) % loop.length], dir = normalize(sub(out.positions[b], out.positions[a]));
      overrides.set(`${a}->${b}`, {
        t0: rotate(dir, face.normal, -bow),
        t1: rotate(dir, face.normal, bow),
        tension, inflect: node.mods.inflect,
      });
    }
  }
  const bridged = new Set<string>();
  for (const he of mesh.halfEdges.values()) {
    if (he.twinId === null) continue;
    const dest = edgeDestination(mesh, he), key = undirectedEdgeKey(he.originId, dest);
    if (bridged.has(key)) continue;
    bridged.add(key);
    const twin = mesh.halfEdges.get(he.twinId)!;
    const loop = [
      shrunk.get(`${he.faceId}:${he.originId}`)!,
      shrunk.get(`${twin.faceId}:${he.originId}`)!,
      shrunk.get(`${twin.faceId}:${dest}`)!,
      shrunk.get(`${he.faceId}:${dest}`)!,
    ];
    addFace(out, loop, { fill: null });
    addStyleForFace(out, loop, [styleOf(he), styleOf(he), styleOf(he), styleOf(he)]);
  }
  return finish(mesh, out, tension, overrides, node, ctx);
}

/**
 * Inset-based planar approximations share a robust ring construction. Adjacent
 * face rings are joined across each source edge; frame edges remain connected
 * to the original boundary instead of producing loose wires.
 */
function insetOperator(
  mesh: HalfEdgeMesh,
  node: OpNode,
  ctx: OperatorContext,
  ratio: number,
  options: { twist?: number; hollow?: boolean } = {},
): HalfEdgeMesh {
  const out = output(), ringVertex = new Map<string, number>();
  const sourceVertex = new Map<number, number>();
  const tension = computeTension(node, ctx, 0.08);
  const getSourceVertex = (id: number) => {
    let index = sourceVertex.get(id);
    if (index === undefined) {
      index = out.positions.length;
      out.positions.push({ ...mesh.vertices.get(id)!.pos });
      sourceVertex.set(id, index);
    }
    return index;
  };
  for (const face of mesh.faces.values()) {
    const edges = getFaceHalfEdges(mesh, face.id);
    const twist = (options.twist ?? 0) * (face.id % 2 ? -1 : 1);
    const loop: number[] = [];
    for (const edge of edges) {
      const original = mesh.vertices.get(edge.originId)!.pos;
      const radial = rotate(sub(original, face.centroid), face.normal, twist);
      const id = out.positions.length;
      out.positions.push(add(face.centroid, scale(radial, Math.max(0.08, Math.min(0.82, 1 - ratio)))));
      ringVertex.set(`${face.id}:${edge.originId}`, id);
      loop.push(id);
    }
    addFace(out, loop, options.hollow ? faceMetadata(face, 'clear') : faceMetadata(face));
    addStyleForFace(out, loop, edges.map(edge => styleOf(edge)));
  }

  const seenEdges = new Set<string>();
  for (const edge of mesh.halfEdges.values()) {
    const destination = edgeDestination(mesh, edge);
    const key = undirectedEdgeKey(edge.originId, destination);
    if (seenEdges.has(key)) continue;
    seenEdges.add(key);
    const innerStart = ringVertex.get(`${edge.faceId}:${edge.originId}`);
    const innerEnd = ringVertex.get(`${edge.faceId}:${destination}`);
    if (innerStart === undefined || innerEnd === undefined) continue;
    let loop: number[];
    if (edge.twinId !== null) {
      const twin = mesh.halfEdges.get(edge.twinId)!;
      const farStart = ringVertex.get(`${twin.faceId}:${destination}`);
      const farEnd = ringVertex.get(`${twin.faceId}:${edge.originId}`);
      if (farStart === undefined || farEnd === undefined) continue;
      loop = [innerEnd, innerStart, farEnd, farStart];
    } else {
      loop = [
        getSourceVertex(edge.originId), getSourceVertex(destination),
        innerEnd, innerStart,
      ];
    }
    addFace(out, loop, { fill: null });
    addStyleForFace(out, loop, loop.map(() => styleOf(edge)));
  }
  return finish(mesh, out, tension, new Map(), node, ctx);
}

function applyComposite(mesh: HalfEdgeMesh, ops: OpNode[], ctx: OperatorContext): HalfEdgeMesh {
  return ops.reduce((result, node) => applyOperator(result, node, ctx), mesh);
}

function propellor(mesh: HalfEdgeMesh, node: OpNode, ctx: OperatorContext): HalfEdgeMesh {
  return insetOperator(mesh, node, ctx, 0.38, { twist: 0.20 });
}

function snub(mesh: HalfEdgeMesh, node: OpNode, ctx: OperatorContext): HalfEdgeMesh {
  return gyro(mesh, node, ctx, -1);
}

function whirl(mesh: HalfEdgeMesh, node: OpNode, ctx: OperatorContext): HalfEdgeMesh {
  const inset = insetOperator(mesh, node, ctx, 0.32, { twist: 0.16 });
  return gyro(inset, node, ctx, -1);
}

type TruchetPort = { id: number; edge: HalfEdge; t: number };
type TruchetPair = [TruchetPort, TruchetPort];

function signedArea2(loop: number[], positions: Vec3[]): number {
  let area2 = 0;
  for (let i = 0; i < loop.length; i++) {
    const a = positions[loop[i]], b = positions[loop[(i + 1) % loop.length]];
    area2 += a.x * b.y - b.x * a.y;
  }
  return area2;
}

/** Extract the bounded cells of one planar boundary-plus-chords graph. */
function extractTruchetCells(edges: Map<string, [number, number]>, positions: Vec3[]): number[][] {
  const outgoing = new Map<number, number[]>();
  for (const [a, b] of edges.values()) {
    if (a === b) continue;
    outgoing.set(a, [...(outgoing.get(a) ?? []), b]);
    outgoing.set(b, [...(outgoing.get(b) ?? []), a]);
  }
  for (const [origin, neighbors] of outgoing) {
    const point = positions[origin];
    neighbors.sort((a, b) => {
      const pa = positions[a], pb = positions[b];
      return Math.atan2(pa.y - point.y, pa.x - point.x) -
        Math.atan2(pb.y - point.y, pb.x - point.x);
    });
  }

  const visited = new Set<string>(), cells: number[][] = [];
  const directedKey = (a: number, b: number) => `${a}->${b}`;
  for (const [a0, b0] of [...edges.values(), ...[...edges.values()].map(([a, b]) => [b, a] as [number, number])]) {
    const startKey = directedKey(a0, b0);
    if (visited.has(startKey)) continue;
    let a = a0, b = b0, closed = false;
    const loop: number[] = [];
    for (let guard = 0; guard <= edges.size * 2 + 1; guard++) {
      const key = directedKey(a, b);
      if (visited.has(key)) { closed = key === startKey; break; }
      visited.add(key);
      loop.push(a);
      const neighbors = outgoing.get(b) ?? [];
      const reverseIndex = neighbors.indexOf(a);
      if (reverseIndex < 0 || !neighbors.length) break;
      const next = neighbors[(reverseIndex + neighbors.length - 1) % neighbors.length];
      a = b;
      b = next;
      if (directedKey(a, b) === startKey) { closed = true; break; }
    }
    if (closed && loop.length >= 3 && signedArea2(loop, positions) > 0) cells.push(loop);
  }
  return cells;
}

function splitCurveAt(curve: EdgeCurve, cuts: number[], engine: OperatorContext['engine']): EdgeCurve[] {
  const pieces: EdgeCurve[] = [];
  let remainder = curve, previous = 0;
  for (const cut of cuts) {
    const localT = (cut - previous) / (1 - previous);
    const [piece, next] = engine.split(remainder, localT);
    pieces.push(piece);
    remainder = next;
    previous = cut;
  }
  pieces.push(remainder);
  return pieces;
}

function truchetParity(face: Face, flip: boolean): number {
  const gx = Math.round(face.centroid.x * 13.7 + 0.5);
  const gy = Math.round(face.centroid.y * 17.3 + 0.5);
  let h = (Math.imul(gx, 374761393) ^ Math.imul(gy, 668265263) ^ Math.imul(face.id + 1, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  const bit = ((h ^ (h >>> 16)) >>> 0) & 1;
  return flip ? bit ^ 1 : bit;
}

function truchet(mesh: HalfEdgeMesh, node: OpNode, ctx: OperatorContext): HalfEdgeMesh {
  if (node.param !== undefined && node.param !== 1 && node.param !== 2) {
    throw new Error('Truchet supports one or two ports per edge (r or r2).');
  }
  const out = output(), overrides = new Map<string, CurveOverride>();
  const tension = computeTension(node, ctx, 0.22), portsPerEdge = node.param === 2 ? 2 : 1;
  const cuts = portsPerEdge === 2 ? [1 / 3, 2 / 3] : [0.5];
  const pointIndex = new Map<string, number>();
  const vertexIds = new Map<number, number>();
  for (const vertex of mesh.vertices.values()) {
    const id = out.positions.length;
    out.positions.push({ ...vertex.pos });
    vertexIds.set(vertex.id, id);
    pointIndex.set(pointKey(vertex.pos), id);
  }

  for (const face of mesh.faces.values()) {
    const edges = getFaceHalfEdges(mesh, face.id);
    if (edges.length < 3) { out.prunedSlivers++; continue; }
    const ports: TruchetPort[][] = edges.map(edge => cuts.map(t => ({
      id: getOrAddPoint(out, pointIndex, canonicalEval(mesh, edge, t, ctx)),
      edge,
      t,
    })));
    const localEdges = new Map<string, [number, number]>();
    const addLocalEdge = (a: number, b: number, style: EdgeMetadata = {}) => {
      if (a === b) { out.prunedSlivers++; return; }
      localEdges.set(undirectedEdgeKey(a, b), [a, b]);
      addStyle(out, a, b, style);
    };

    // Retain each source boundary as a hidden topological edge so the routed
    // chords can form fillable cells without drawing the original scaffold.
    for (let i = 0; i < edges.length; i++) {
      const edge = edges[i], destination = edgeDestination(mesh, edge);
      const ids = [vertexIds.get(edge.originId)!, ...ports[i].map(port => port.id), vertexIds.get(destination)!];
      const pieces = splitCurveAt(edge.curve, cuts, ctx.engine);
      for (let j = 0; j < ids.length - 1; j++) {
        addLocalEdge(ids[j], ids[j + 1], { ...styleOf(edge), stroke: false });
        const curvePiece = pieces[j];
        overrides.set(`${ids[j]}->${ids[j + 1]}`, {
          t0: curvePiece.t0, t1: curvePiece.t1, tension: curvePiece.tension,
          inflect: curvePiece.inflect, curve: curvePiece,
        });
      }
    }

    const parity = truchetParity(face, node.mods.inflect);
    const pairs: TruchetPair[] = [];
    if (portsPerEdge === 1) {
      // Pair adjacent perimeter ports into non-crossing Truchet arcs.
      // Spatial hash + parity selects the orientation; `~` flips it.
      if (edges.length % 2 === 0) {
        if (parity === 0) {
          for (let i = 0; i < edges.length; i += 2) pairs.push([ports[i][0], ports[i + 1][0]]);
        } else {
          pairs.push([ports[edges.length - 1][0], ports[0][0]]);
          for (let i = 1; i < edges.length - 1; i += 2) pairs.push([ports[i][0], ports[i + 1][0]]);
        }
      } else if (parity === 0) {
        for (let i = 0; i < edges.length - 1; i += 2) pairs.push([ports[i][0], ports[i + 1][0]]);
        // An odd number of boundary ports cannot be perfectly paired; the one
        // remaining port is intentionally left as an open strand endpoint.
      } else {
        for (let i = 1; i < edges.length - 1; i += 2) pairs.push([ports[i][0], ports[i + 1][0]]);
      }
    } else if (edges.length % 2 === 0) {
      // Twin nested corner arcs across paired adjacent edges (all distinct
      // edges, zero crossings). Face parity rotates the pairing; `~` flips it.
      const edgePairs: [number, number][] = parity === 0
        ? Array.from({ length: edges.length / 2 }, (_, k) => [k * 2, k * 2 + 1])
        : [[edges.length - 1, 0], ...Array.from({ length: edges.length / 2 - 1 }, (_, k) => [k * 2 + 1, k * 2 + 2]) as [number, number][]];
      for (const [a, b] of edgePairs) {
        pairs.push([ports[a][1], ports[b][0]]);
        pairs.push([ports[a][0], ports[b][1]]);
      }
    } else {
      // On odd-sided faces, pair each corner's adjacent distinct edges so all
      // 2n ports connect without crossings.
      for (let i = 0; i < edges.length; i++) {
        const previous = (i + edges.length - 1) % edges.length;
        pairs.push([ports[previous][1], ports[i][0]]);
      }
    }

    for (const [start, end] of pairs) {
      if (start.id === end.id) { out.prunedSlivers++; continue; }
      addLocalEdge(start.id, end.id, styleOf(start.edge, end.edge));
      // Enter perpendicular to start.edge (inward normal) and exit
      // perpendicular to end.edge (outward normal) for C1 continuity across tiles.
      overrides.set(`${start.id}->${end.id}`, {
        t0: canonicalNormal(mesh, start.edge, start.t, face.normal, ctx),
        t1: scale(canonicalNormal(mesh, end.edge, end.t, face.normal, ctx), -1),
        tension,
        inflect: false,
      });
    }

    for (const loop of extractTruchetCells(localEdges, out.positions)) {
      addFace(out, loop, faceMetadata(face));
    }
  }
  return finish(mesh, out, tension, overrides, node, ctx);
}

export function applyOperator(mesh: HalfEdgeMesh, node: OpNode, ctx: OperatorContext): HalfEdgeMesh {
  if (mesh.dimension !== '2d') throw new Error('LTCC Pass 1 operators accept flat 2D meshes only.');
  switch (node.op) {
    case 'd': return dual(mesh, node, ctx);
    case 'a': return ambo(mesh, node, ctx);
    case 'k': return kis(mesh, node, ctx);
    case 't': return truncate(mesh, node, ctx);
    case 'b': return bevel(mesh, node, ctx);
    case 'g': return gyro(mesh, node, ctx);
    case 'e': return expand(mesh, node, ctx);
    case 'r': return truchet(mesh, node, ctx);
    case 's': return snub(mesh, node, ctx);
    case 'j': return applyComposite(mesh, [{ ...node, op: 'a' }, { ...node, op: 'd' }], ctx);
    case 'o': return applyComposite(mesh, [
      { ...node, op: 'a' }, { ...node, op: 'd' }, { ...node, op: 'a' }, { ...node, op: 'd' },
    ], ctx);
    case 'm': return applyComposite(mesh, [
      { ...node, op: 'a' }, { ...node, op: 'd' }, { ...node, op: 'k' },
    ], ctx);
    case 'p': case 'P': return propellor(mesh, node, ctx);
    case 'n': case 'I': return insetOperator(mesh, node, ctx, 0.34);
    case 'H': return insetOperator(mesh, node, ctx, 0.52, { hollow: true });
    case 'c': return truncate(mesh, node, ctx, 0.16);
    case 'w': return whirl(mesh, node, ctx);
    case 'l': return insetOperator(mesh, node, ctx, 0.48, { twist: 0.05 });
    case 'L': return insetOperator(mesh, node, ctx, 0.62, { twist: 0.12 });
    case 'q': return applyComposite(mesh, [
      { ...node, op: 'a' }, { ...node, op: 'k' },
    ], ctx);
    case 'K': return kis(mesh, node, ctx);
  }
}

function cloneMesh(mesh: HalfEdgeMesh): HalfEdgeMesh {
  const vertices = [...mesh.vertices.values()].sort((a, b) => a.id - b.id);
  const positions = vertices.map(vertex => ({ ...vertex.pos }));
  const loops: number[][] = [];
  const metadata: FaceMetadata[] = [];
  for (const face of [...mesh.faces.values()].sort((a, b) => a.id - b.id)) {
    const edges = getFaceHalfEdges(mesh, face.id);
    loops.push(edges.map(edge => edge.originId));
    metadata.push(faceMetadata(face));
  }
  const styles = new Map<string, EdgeMetadata>();
  for (const he of mesh.halfEdges.values()) {
    const key = undirectedEdgeKey(he.originId, edgeDestination(mesh, he));
    if (!he.color && !he.sourceColors?.length && !he.family && he.stroke !== false) continue;
    styles.set(key, mergeStyle(styles.get(key), styleOf(he)));
  }
  const clone = buildHalfEdgeMesh(positions, loops, mesh.dimension, 0.33, {
    faceMetadata: metadata,
    edgeMetadata: styles,
    importFrame: mesh.importFrame,
    toroidalDomain: mesh.toroidalDomain,
  });
  clone.diagnostics = mesh.diagnostics ? { ...mesh.diagnostics } : undefined;
  clone.toroidalDiagnostics = mesh.toroidalDiagnostics ? { ...mesh.toroidalDiagnostics } : undefined;
  return clone;
}

const TORUS_DEFAULT: TorusDomain = { width: 320, height: 320 };
export const LTCC_MAX_HALF_EDGES = 50_000;
const DEFAULT_HALF_EDGE_LIMIT = 12_000;

export function applyPipeline(
  notation: string,
  ctx: OperatorContext,
  initialMesh?: HalfEdgeMesh,
  options: { maxHalfEdges?: number } = {},
): HalfEdgeMesh {
  if (!Number.isFinite(ctx.baseTension) || ctx.baseTension < 0.05 || ctx.baseTension > 2) {
    throw new Error('Base tension must be between 0.05 and 2.00.');
  }
  const { seed, pipeline } = parseNotation(notation, { allowSeed: !initialMesh });
  const limit = Math.max(DEFAULT_HALF_EDGE_LIMIT, Math.min(LTCC_MAX_HALF_EDGES,
    Math.floor(options.maxHalfEdges ?? LTCC_MAX_HALF_EDGES)));
  if (initialMesh && seed) throw new Error('Imported LTCC drawings use seedless operator notation.');
  if (!initialMesh && !seed) throw new Error('Enter a seed (S, H, or Pn) or provide an imported mesh.');
  if (initialMesh?.dimension !== undefined && initialMesh.dimension !== '2d') {
    throw new Error('LTCC Pass 1 accepts flat 2D imported meshes only.');
  }

  const toroidal = ctx.boundaryMode === 'toroidal' &&
    ((!initialMesh && seed === 'S') || !!initialMesh?.toroidalDomain);
  const effectiveContext = toroidal ? ctx : { ...ctx, boundaryMode: ctx.boundaryMode === 'toroidal' ? 'frame-lock' as const : ctx.boundaryMode };
  const domain = initialMesh?.toroidalDomain ?? effectiveContext.torusDomain ?? TORUS_DEFAULT;
  let mesh = initialMesh ? cloneMesh(initialMesh) : createSeedFromCode(seed, toroidal);
  if (mesh.halfEdges.size > limit) {
    throw new Error(limit < LTCC_MAX_HALF_EDGES
      ? `Mesh too dense (> ${limit.toLocaleString()} half-edges). Reduce source complexity or enable the full 50,000 limit.`
      : 'The hard 50,000 half-edge limit was reached. Reduce source complexity or remove a repeat.');
  }
  if (toroidal) normalizeToroidalMesh(mesh, domain);

  for (const node of pipeline) {
    mesh = applyOperator(mesh, node, effectiveContext);
    if (toroidal) normalizeToroidalMesh(mesh, domain);
    if (mesh.halfEdges.size > limit) {
      throw new Error(limit < LTCC_MAX_HALF_EDGES
        ? `Mesh too dense (> ${limit.toLocaleString()} half-edges). Reduce repeats or enable the full 50,000 limit.`
        : 'The hard 50,000 half-edge limit was reached. Reduce repeats or remove an operator.');
    }
  }
  return mesh;
}

export function getOperatorEngine(kind: OperatorContext['engine']['kind']) {
  return createCurveEngine(kind);
}
