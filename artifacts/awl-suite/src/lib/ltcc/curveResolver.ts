import type { OpNode } from './parser';
import type {
  CurveIntent, EdgeCurve, HalfEdge, HalfEdgeMesh, OperatorContext, Vec3,
} from './types';

export interface CurveOverride {
  t0: Vec3;
  t1: Vec3;
  tension?: number;
  inflect?: boolean;
  curve?: EdgeCurve;
}

const EPS = 1e-9;
const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const scale = (v: Vec3, n: number): Vec3 => ({ x: v.x * n, y: v.y * n, z: v.z * n });
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross2 = (a: Vec3, b: Vec3) => a.x * b.y - a.y * b.x;
const length = (v: Vec3) => Math.hypot(v.x, v.y, v.z);

function normalize(v: Vec3, fallback: Vec3): Vec3 {
  const magnitude = length(v);
  return magnitude > EPS ? scale(v, 1 / magnitude) : fallback;
}

function destination(mesh: HalfEdgeMesh, edge: HalfEdge): number {
  const next = mesh.halfEdges.get(edge.nextId);
  if (!next) throw new Error(`Half-edge ${edge.id} has a missing next edge.`);
  return next.originId;
}

function pointKey(point: Vec3): string {
  return `${point.x.toPrecision(13)}:${point.y.toPrecision(13)}:${point.z.toPrecision(13)}`;
}

function geometricEdgeKey(a: Vec3, b: Vec3): string {
  const ka = pointKey(a), kb = pointKey(b);
  return ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
}

function reverseCurve(curve: EdgeCurve): EdgeCurve {
  return {
    ...curve,
    p0: curve.p1,
    p1: curve.p0,
    t0: scale(curve.t1, -1),
    t1: scale(curve.t0, -1),
    ...(curve.bulge === undefined ? {} : { bulge: -curve.bulge }),
  };
}

function edgeMapByGeometry(mesh: HalfEdgeMesh): Map<string, HalfEdge> {
  const result = new Map<string, HalfEdge>();
  for (const edge of mesh.halfEdges.values()) {
    if (edge.twinId !== null && edge.id > edge.twinId) continue;
    const a = mesh.vertices.get(edge.originId)?.pos;
    const b = mesh.vertices.get(destination(mesh, edge))?.pos;
    if (a && b) result.set(geometricEdgeKey(a, b), edge);
  }
  return result;
}

function adjacentFaceSign(mesh: HalfEdgeMesh, edge: HalfEdge, end: Vec3): -1 | 1 {
  const twin = edge.twinId === null ? undefined : mesh.halfEdges.get(edge.twinId);
  const faceIds = [edge.faceId, twin?.faceId].filter((id): id is number => id !== undefined).sort((a, b) => a - b);
  const face = mesh.faces.get(faceIds[0]);
  const start = mesh.vertices.get(edge.originId)!.pos;
  const chord = sub(end, start), midpoint = scale(add(start, end), 0.5);
  const side = face ? cross2(chord, sub(face.centroid, midpoint)) : 0;
  if (Math.abs(side) > EPS * Math.max(1, length(chord))) return side > 0 ? 1 : -1;
  const hash = (Math.imul(edge.originId + 1, 374761393) ^ Math.imul(end.x * 1e6 | 0, 668265263)) | 0;
  return (hash & 1) === 0 ? 1 : -1;
}

function findOverride(
  overrides: ReadonlyMap<string, CurveOverride>,
  edge: HalfEdge,
  endId: number,
): CurveOverride | undefined {
  const direct = overrides.get(`${edge.originId}->${endId}`);
  if (direct) return direct;
  const reverse = overrides.get(`${endId}->${edge.originId}`);
  if (!reverse) return undefined;
  if (reverse.curve) return { ...reverse, curve: reverseCurve(reverse.curve) };
  return { ...reverse, t0: scale(reverse.t1, -1), t1: scale(reverse.t0, -1) };
}

function reflectedTangent(tangent: Vec3, direction: Vec3): Vec3 {
  return sub(scale(direction, 2 * dot(tangent, direction)), tangent);
}

function isBent(curve: EdgeCurve): boolean {
  if (curve.bulge !== undefined && Math.abs(curve.bulge) > 1e-7) return true;
  const chord = normalize(sub(curve.p1, curve.p0), { x: 1, y: 0, z: 0 });
  return Math.abs(cross2(chord, curve.t0)) > 1e-5 ||
    Math.abs(cross2(chord, curve.t1)) > 1e-5 || curve.inflect;
}

function tangentPair(direction: Vec3, bulge: number): { t0: Vec3; t1: Vec3 } {
  const normal = { x: -direction.y, y: direction.x, z: 0 };
  const angle = 2 * Math.atan(2 * Math.abs(bulge));
  const side = bulge < 0 ? -1 : 1;
  const along = Math.cos(angle), across = Math.sin(angle) * side;
  return {
    t0: normalize(add(scale(direction, along), scale(normal, across)), direction),
    t1: normalize(sub(scale(direction, along), scale(normal, across)), direction),
  };
}

function canonicalIntent(
  mesh: HalfEdgeMesh,
  sourceByGeometry: ReadonlyMap<string, HalfEdge>,
  sourceMesh: HalfEdgeMesh,
  edge: HalfEdge,
  overrides: ReadonlyMap<string, CurveOverride>,
  operator: OpNode,
  tension: number,
): { curve: EdgeCurve; intent: CurveIntent } {
  const endId = destination(mesh, edge);
  const p0 = mesh.vertices.get(edge.originId)!.pos;
  const p1 = mesh.vertices.get(endId)!.pos;
  const chord = sub(p1, p0), chordLength = length(chord);
  const direction = normalize(chord, { x: 1, y: 0, z: 0 });
  const sourceEdge = sourceByGeometry.get(geometricEdgeKey(p0, p1));
  const override = findOverride(overrides, edge, endId);
  const inheritedCurve = sourceEdge
    ? (sourceMesh.vertices.get(sourceEdge.originId)!.pos.x === p0.x &&
      sourceMesh.vertices.get(sourceEdge.originId)!.pos.y === p0.y
      ? sourceEdge.curve : reverseCurve(sourceEdge.curve))
    : undefined;
  const suppliedCurve = override?.curve ?? inheritedCurve;
  const hidden = edge.stroke === false;
  const mode: CurveIntent['mode'] = hidden
    ? (sourceEdge?.curveIntent?.mode ?? (suppliedCurve && isBent(suppliedCurve) ? 'curved' : 'straight'))
    : sourceEdge?.curveIntent?.mode === 'straight' ? 'straight' : 'curved';
  const role: CurveIntent['role'] = hidden ? 'boundary'
    : operator.op === 'r' ? 'truchet'
      : sourceEdge ? 'inherited'
        : override ? 'connector' : 'other';

  const suppliedT0 = override?.curve?.t0 ?? override?.t0 ?? inheritedCurve?.t0;
  const suppliedT1 = override?.curve?.t1 ?? override?.t1 ?? inheritedCurve?.t1;
  const hasCurvedTangents = Boolean(
    suppliedT0 && suppliedT1 && (
      Math.abs(cross2(direction, normalize(suppliedT0, direction))) > 1e-4 ||
      Math.abs(cross2(direction, normalize(suppliedT1, direction))) > 1e-4
    ),
  );

  let bulgeSign: -1 | 1;
  if (hasCurvedTangents && suppliedT0 && suppliedT1) {
    const s0 = cross2(direction, normalize(suppliedT0, direction));
    const s1 = -cross2(direction, normalize(suppliedT1, direction));
    const dominant = Math.abs(s0) >= Math.abs(s1) ? s0 : s1;
    bulgeSign = dominant < 0 ? -1 : 1;
  } else {
    bulgeSign = sourceEdge?.curveIntent?.bulgeSign ??
      (suppliedCurve?.bulge !== undefined && suppliedCurve.bulge !== 0
        ? suppliedCurve.bulge < 0 ? -1 : 1
        : adjacentFaceSign(mesh, edge, p1));
  }
  if (operator.mods.inflect) bulgeSign = bulgeSign === 1 ? -1 : 1;
  const magnitude = mode === 'curved'
    ? Math.min(0.49, Math.max(0.0125, tension * 0.25))
    : 0;
  let bulge = bulgeSign * magnitude;

  let tangentHint: { t0: Vec3; t1: Vec3 };
  if (hasCurvedTangents && suppliedT0 && suppliedT1 && mode === 'curved') {
    let t0 = normalize(suppliedT0, direction), t1 = normalize(suppliedT1, direction);
    if (operator.mods.inflect) {
      t0 = reflectedTangent(t0, direction);
      t1 = reflectedTangent(t1, direction);
    }
    tangentHint = { t0, t1 };
  } else {
    tangentHint = tangentPair(direction, bulge);
  }

  if (mode === 'straight' || chordLength < 1e-6) {
    bulge = 0;
    tangentHint = { t0: direction, t1: direction };
  }
  const intent: CurveIntent = {
    mode, role, bulgeSign,
    tangentHint: { t0: { ...tangentHint.t0 }, t1: { ...tangentHint.t1 } },
  };
  const curve: EdgeCurve = {
    p0: { ...p0 }, p1: { ...p1 },
    t0: { ...tangentHint.t0 }, t1: { ...tangentHint.t1 },
    tension: Math.max(0.05, Math.min(2, tension)),
    inflect: false,
    bulge,
  };
  return { curve, intent };
}

function assignTwin(
  edge: HalfEdge,
  twin: HalfEdge | undefined,
  curve: EdgeCurve,
  intent: CurveIntent,
): void {
  edge.curve = curve;
  edge.curveIntent = intent;
  if (!twin) return;
  twin.curve = reverseCurve(curve);
  twin.curveIntent = {
    ...intent,
    bulgeSign: intent.bulgeSign === 1 ? -1 : 1,
    ...(intent.tangentHint ? {
      tangentHint: {
        t0: scale(intent.tangentHint.t1, -1),
        t1: scale(intent.tangentHint.t0, -1),
      },
    } : {}),
  };
}

interface BoundarySegment {
  a: Vec3;
  b: Vec3;
  edgeId: number;
}

function segmentsForFace(mesh: HalfEdgeMesh, faceId: number, engine: OperatorContext['engine']): BoundarySegment[] {
  const face = mesh.faces.get(faceId);
  if (!face) return [];
  const edges: HalfEdge[] = [];
  let current = face.halfEdgeId, guard = 0;
  do {
    const edge = mesh.halfEdges.get(current);
    if (!edge) return [];
    edges.push(edge);
    current = edge.nextId;
    if (++guard > mesh.halfEdges.size) return [];
  } while (current !== face.halfEdgeId);
  if (edges.length > 512) return [];

  const segments: BoundarySegment[] = [];
  const samplesPerEdge = edges.length > 96 ? 3 : 10;
  for (const edge of edges) {
    const points = engine.sample(edge.curve, samplesPerEdge);
    for (let i = 0; i < points.length - 1; i++) {
      segments.push({ a: points[i], b: points[i + 1], edgeId: edge.id });
    }
  }
  return segments;
}

function properIntersection(a: Vec3, b: Vec3, c: Vec3, d: Vec3, epsilon: number): boolean {
  const ab = sub(b, a), ac = sub(c, a), ad = sub(d, a);
  const cd = sub(d, c), ca = sub(a, c), cb = sub(b, c);
  const o1 = cross2(ab, ac), o2 = cross2(ab, ad);
  const o3 = cross2(cd, ca), o4 = cross2(cd, cb);
  return ((o1 > epsilon && o2 < -epsilon) || (o1 < -epsilon && o2 > epsilon)) &&
    ((o3 > epsilon && o4 < -epsilon) || (o3 < -epsilon && o4 > epsilon));
}

function findCrossing(segments: BoundarySegment[]): [number, number] | undefined {
  if (segments.length < 4) return undefined;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const segment of segments) for (const point of [segment.a, segment.b]) {
    minX = Math.min(minX, point.x); maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y); maxY = Math.max(maxY, point.y);
  }
  const epsilon = Math.max(maxX - minX, maxY - minY, 1) ** 2 * 1e-10;
  for (let i = 0; i < segments.length; i++) {
    const first = segments[i];
    for (let j = i + 2; j < segments.length; j++) {
      if (i === 0 && j === segments.length - 1) continue;
      const second = segments[j];
      if (first.edgeId === second.edgeId &&
          (length(sub(first.b, second.a)) < EPS || length(sub(first.a, second.b)) < EPS)) continue;
      if (properIntersection(first.a, first.b, second.a, second.b, epsilon)) {
        return [first.edgeId, second.edgeId];
      }
    }
  }
  return undefined;
}

function reduceEdgeBulge(mesh: HalfEdgeMesh, edgeId: number, factor: number): void {
  const edge = mesh.halfEdges.get(edgeId);
  if (!edge || !edge.curveIntent || edge.curveIntent.mode !== 'curved') return;
  const start = mesh.vertices.get(edge.originId)!.pos;
  const end = mesh.vertices.get(destination(mesh, edge))!.pos;
  const chord = normalize(sub(end, start), { x: 1, y: 0, z: 0 });
  const previousMagnitude = Math.abs(edge.curve.bulge ?? 0);
  const nextMagnitude = previousMagnitude * factor;
  const bulge = (edge.curve.bulge ?? edge.curveIntent.bulgeSign * 0.1) * factor;
  const blendHint = (hint: Vec3 | undefined) => normalize(add(
    scale(chord, 1 - factor),
    scale(normalize(hint ?? chord, chord), factor),
  ), chord);
  const t0 = blendHint(edge.curveIntent.tangentHint?.t0 ?? edge.curve.t0);
  const t1 = blendHint(edge.curveIntent.tangentHint?.t1 ?? edge.curve.t1);
  const nextCurve: EdgeCurve = { ...edge.curve, t0, t1, bulge, tension: edge.curve.tension * factor };
  const nextIntent: CurveIntent = {
    ...edge.curveIntent,
    tangentHint: { t0: { ...t0 }, t1: { ...t1 } },
  };
  const twin = edge.twinId === null ? undefined : mesh.halfEdges.get(edge.twinId);
  assignTwin(edge, twin, nextCurve, nextIntent);
  if (nextMagnitude < 0.004) {
    const straight: EdgeCurve = {
      ...nextCurve, t0: chord, t1: chord, tension: 0.05, inflect: false, bulge: 0,
    };
    assignTwin(edge, twin, straight, { ...nextIntent, mode: 'straight' });
  }
}

/**
 * Assigns one deterministic curve intent to each undirected output edge, then
 * derives the twin half-edge in reverse so a shared edge cannot disagree.
 */
export function resolveLtccCurves(
  mesh: HalfEdgeMesh,
  sourceMesh: HalfEdgeMesh,
  overrides: ReadonlyMap<string, CurveOverride>,
  context: OperatorContext,
  operator: OpNode,
  tension: number,
): void {
  const sourceByGeometry = edgeMapByGeometry(sourceMesh);
  for (const edge of mesh.halfEdges.values()) {
    if (edge.twinId !== null && edge.id > edge.twinId) continue;
    const endId = destination(mesh, edge);
    const p0 = mesh.vertices.get(edge.originId)!.pos;
    const p1 = mesh.vertices.get(endId)!.pos;
    const sourceEdge = sourceByGeometry.get(geometricEdgeKey(p0, p1));
    const override = findOverride(overrides, edge, endId);
    const { curve, intent } = canonicalIntent(mesh, sourceByGeometry, sourceMesh, edge, overrides, operator, tension);
    let selected = curve;
    if (edge.stroke === false && override?.curve) {
      selected = {
        ...override.curve,
        p0: { ...p0 }, p1: { ...p1 },
        tension: Math.max(0.05, Math.min(2, tension)),
        ...(override.curve.bulge === undefined ? {} : { bulge: override.curve.bulge }),
      };
    } else if (edge.stroke === false && sourceEdge?.curve) {
      const sourceForward = sourceMesh.vertices.get(sourceEdge.originId)!.pos;
      const inherited = sourceForward.x === p0.x && sourceForward.y === p0.y
        ? sourceEdge.curve : reverseCurve(sourceEdge.curve);
      selected = { ...inherited, p0: { ...p0 }, p1: { ...p1 } };
    }
    const twin = edge.twinId === null ? undefined : mesh.halfEdges.get(edge.twinId);
    assignTwin(edge, twin, selected, intent);
  }

  const repaired = new Set<number>();
  if (context.engine.kind !== 'straight') {
    for (let pass = 0; pass < 2; pass++) {
      for (const face of mesh.faces.values()) {
        for (let attempt = 0; attempt < 8; attempt++) {
          const crossing = findCrossing(segmentsForFace(mesh, face.id, context.engine));
          if (!crossing) break;
          let changed = false;
          for (const id of new Set(crossing)) {
            const edge = mesh.halfEdges.get(id);
            const canonical = edge?.twinId !== null && edge?.twinId !== undefined &&
              edge.twinId < edge.id ? edge.twinId : id;
            const before = mesh.halfEdges.get(canonical)?.curve.bulge ?? 0;
            reduceEdgeBulge(mesh, canonical, 0.72);
            const after = mesh.halfEdges.get(canonical)?.curve.bulge ?? 0;
            if (Math.abs(after - before) > EPS) {
              repaired.add(canonical);
              changed = true;
            }
          }
          if (!changed) break;
        }
      }
    }
  }
  mesh.diagnostics = {
    ...(mesh.diagnostics ?? { prunedSlivers: 0 }),
    repairedCount: (sourceMesh.diagnostics?.repairedCount ?? 0) + repaired.size,
  };
}
