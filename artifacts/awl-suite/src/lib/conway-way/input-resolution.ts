import type { GridPacket, Point } from './geometry';

export type ResolutionResult = {
  packet: GridPacket;
  sourcePoints: number;
  workingPoints: number;
  tolerance: number;
};

const pointKey = (p: Point) => `${Math.round(p.x * 1e6)},${Math.round(p.y * 1e6)}`;
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const cross = (a: Point, b: Point, c: Point) =>
  (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

function pointLineDistance(p: Point, a: Point, b: Point) {
  const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
  if (!length) return distance(p, a);
  return Math.abs(dx * (a.y - p.y) - (a.x - p.x) * dy) / length;
}

function signedArea(points: readonly Point[]) {
  return points.reduce((sum, p, i) => {
    const next = points[(i + 1) % points.length];
    return sum + p.x * next.y - next.x * p.y;
  }, 0) / 2;
}

function properlyIntersects(a: Point, b: Point, c: Point, d: Point) {
  const abC = cross(a, b, c), abD = cross(a, b, d);
  const cdA = cross(c, d, a), cdB = cross(c, d, b);
  return abC * abD < -1e-12 && cdA * cdB < -1e-12;
}

/** Remove only nearly-collinear ring vertices whose replacement chord stays simple. */
function simplifyRing(input: readonly Point[], tolerance: number, removablePoints?: ReadonlySet<string>): Point[] {
  let points = [...input];
  if (points.length > 3 && distance(points[0], points.at(-1)!) < 1e-8) points.pop();
  if (tolerance <= 0 || points.length <= 3) return points;
  const originalSign = Math.sign(signedArea(points));
  let changed = true;
  while (changed && points.length > 3) {
    changed = false;
    let best = -1, bestError = Infinity;
    for (let i = 0; i < points.length; i++) {
      const prevIndex = (i + points.length - 1) % points.length;
      const nextIndex = (i + 1) % points.length;
      const prev = points[prevIndex], current = points[i], next = points[nextIndex];
      if (removablePoints && !removablePoints.has(pointKey(current))) continue;
      const incoming = { x: current.x - prev.x, y: current.y - prev.y };
      const outgoing = { x: next.x - current.x, y: next.y - current.y };
      const turnCosine = (incoming.x * outgoing.x + incoming.y * outgoing.y) /
        (Math.hypot(incoming.x, incoming.y) * Math.hypot(outgoing.x, outgoing.y) || 1);
      if (turnCosine < 0.98) continue;
      const error = pointLineDistance(current, prev, next);
      if (error > tolerance || error >= bestError) continue;
      const candidate = points.filter((_, index) => index !== i);
      const nextArea = signedArea(candidate);
      if (!originalSign || Math.sign(nextArea) !== originalSign || Math.abs(nextArea) < 1e-10) continue;
      let crossesBoundary = false;
      for (let edge = 0; edge < candidate.length; edge++) {
        const a = candidate[edge], b = candidate[(edge + 1) % candidate.length];
        if ((pointKey(a) === pointKey(prev) && pointKey(b) === pointKey(next)) ||
            (pointKey(a) === pointKey(next) && pointKey(b) === pointKey(prev))) continue;
        if (properlyIntersects(prev, next, a, b)) { crossesBoundary = true; break; }
      }
      if (!crossesBoundary) { best = i; bestError = error; }
    }
    if (best >= 0) { points.splice(best, 1); changed = true; }
  }
  return points;
}

type StyledSegment = GridPacket['segments'][number];

/** Merge a degree-two collinear subdivision only when both edges have identical style. */
function simplifySegments(input: readonly StyledSegment[], tolerance: number): { segments: StyledSegment[]; removedPoints: Set<string> } {
  let segments = [...input];
  const removedPoints = new Set<string>();
  if (tolerance <= 0) return { segments, removedPoints };
  let merged = true, passes = 0;
  while (merged && passes++ < input.length) {
    merged = false;
    const incident = new Map<string, number[]>();
    segments.forEach((segment, index) => {
      for (const p of [segment.a, segment.b]) {
        const key = pointKey(p), list = incident.get(key) ?? [];
        list.push(index); incident.set(key, list);
      }
    });
    for (const [key, ids] of incident) {
      if (ids.length !== 2 || ids[0] === ids[1]) continue;
      const first = segments[ids[0]], second = segments[ids[1]];
      if (first.color !== second.color || first.family !== second.family || first.opacity !== second.opacity) continue;
      const junction = first.a && pointKey(first.a) === key ? first.a : first.b;
      const a = pointKey(first.a) === key ? first.b : first.a;
      const b = pointKey(second.a) === key ? second.b : second.a;
      const inX = junction.x - a.x, inY = junction.y - a.y;
      const outX = b.x - junction.x, outY = b.y - junction.y;
      const turnCosine = (inX * outX + inY * outY) /
        (Math.hypot(inX, inY) * Math.hypot(outX, outY) || 1);
      if (turnCosine < 0.98 || pointLineDistance(junction, a, b) > tolerance) continue;
      const replacement: StyledSegment = { ...first, a, b };
      removedPoints.add(key);
      const remove = new Set(ids);
      segments = segments.filter((_, index) => !remove.has(index));
      segments.push(replacement);
      merged = true;
      break;
    }
  }
  return { segments, removedPoints };
}

function pointCount(packet: GridPacket) {
  return packet.segments.length * 2 + (packet.polygons?.reduce((sum, polygon) => sum + polygon.length, 0) ?? 0);
}

/**
 * Apply a non-destructive, topology-guarded detail reduction to a Conway packet.
 * 0 is coarsest, 100 preserves the input. The midpoint uses a modest frame-relative
 * tolerance and never drops whole lines or faces.
 */
export function simplifyGridPacketForResolution(packet: GridPacket, resolution: number): ResolutionResult {
  const value = Math.max(0, Math.min(100, Number.isFinite(resolution) ? resolution : 50));
  const tolerance = Math.min(packet.width, packet.height) * 0.01 * ((100 - value) / 100) ** 2;
  const reducedSegments = simplifySegments(packet.segments, tolerance);
  const simplified: GridPacket = {
    ...packet,
    segments: reducedSegments.segments,
    ...(packet.polygons ? { polygons: packet.polygons.map(polygon =>
      simplifyRing(polygon, tolerance, packet.segments.length ? reducedSegments.removedPoints : undefined)) } : {}),
  };
  return { packet: simplified, sourcePoints: pointCount(packet), workingPoints: pointCount(simplified), tolerance };
}
