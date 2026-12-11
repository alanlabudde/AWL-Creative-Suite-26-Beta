import { aspectScale, type FieldAspect } from "../field-playground/field-model";

export const ARC_COMMAND_STRIDE = 13;

type Point = { x: number; y: number };
type Edge = { a: Point; b: Point; aKey: string; bKey: string; used: boolean };
type Polyline = { points: Point[]; closed: boolean };
type CircleFit = { cx: number; cy: number; radius: number; start: number; end: number; anticlockwise: boolean };

const TAU = Math.PI * 2;
const KEY_SCALE = 1_000_000;
const MAX_POINTS_PER_ARC = 64;
const FIT_TOLERANCE = 1.5 / 700;

function wrappedKeyCoordinate(value: number, toroidal: boolean) {
  const rounded = Math.round(value * KEY_SCALE);
  return toroidal ? ((rounded % KEY_SCALE) + KEY_SCALE) % KEY_SCALE : rounded;
}

function pointKey(point: Point, toroidal: boolean) {
  return `${wrappedKeyCoordinate(point.x, toroidal)},${wrappedKeyCoordinate(point.y, toroidal)}`;
}

function unwrapNear(point: Point, reference: Point, toroidal: boolean): Point {
  if (!toroidal) return point;
  let x = point.x;
  let y = point.y;
  if (x - reference.x > .5) x -= 1;
  else if (x - reference.x < -.5) x += 1;
  if (y - reference.y > .5) y -= 1;
  else if (y - reference.y < -.5) y += 1;
  return { x, y };
}

function tracePolyline(edges: Edge[], adjacency: Map<string, number[]>, startKey: string, firstEdge: number, toroidal: boolean): Polyline {
  const first = edges[firstEdge];
  const start = first.aKey === startKey ? first.a : first.b;
  const points: Point[] = [{ ...start }];
  let current = { ...start };
  let previous: Point | null = null;
  let currentKey = startKey;
  let edgeId = firstEdge;
  let closed = false;

  for (let guard = 0; guard <= edges.length; guard++) {
    const edge = edges[edgeId];
    if (edge.used) break;
    edge.used = true;
    const rawEnd = edge.aKey === currentKey ? edge.b : edge.a;
    const endKey = edge.aKey === currentKey ? edge.bKey : edge.aKey;
    const next = unwrapNear(rawEnd, current, toroidal);
    if (Math.hypot(next.x - current.x, next.y - current.y) > 1e-10) points.push(next);
    previous = current;
    current = next;
    currentKey = endKey;

    if (currentKey === startKey) {
      closed = Math.hypot(current.x - start.x, current.y - start.y) < 1e-5;
      break;
    }

    const candidates = (adjacency.get(currentKey) ?? []).filter(id => !edges[id].used);
    if (!candidates.length) break;
    if (candidates.length === 1 || !previous) {
      edgeId = candidates[0];
      continue;
    }

    const inX = current.x - previous.x;
    const inY = current.y - previous.y;
    const inLength = Math.hypot(inX, inY) || 1;
    let best = candidates[0];
    let bestScore = -Infinity;
    for (const candidateId of candidates) {
      const candidate = edges[candidateId];
      const rawTarget = candidate.aKey === currentKey ? candidate.b : candidate.a;
      const target = unwrapNear(rawTarget, current, toroidal);
      const outX = target.x - current.x;
      const outY = target.y - current.y;
      const outLength = Math.hypot(outX, outY) || 1;
      const score = (inX * outX + inY * outY) / (inLength * outLength);
      if (score > bestScore) {
        bestScore = score;
        best = candidateId;
      }
    }
    edgeId = best;
  }

  return { points, closed };
}

export function reconstructPolylines(segments: Float32Array, levelCount: number, toroidal: boolean): Map<number, Polyline[]> {
  const byLevel = new Map<number, Edge[]>();
  const levels = Math.max(1, levelCount - 1);
  for (let index = 0; index + 4 < segments.length; index += 5) {
    const level = Math.max(0, Math.min(levelCount - 1, Math.round(segments[index + 4] * levels)));
    const a = { x: segments[index], y: segments[index + 1] };
    const b = { x: segments[index + 2], y: segments[index + 3] };
    const edges = byLevel.get(level) ?? [];
    edges.push({ a, b, aKey: pointKey(a, toroidal), bKey: pointKey(b, toroidal), used: false });
    byLevel.set(level, edges);
  }

  const output = new Map<number, Polyline[]>();
  for (const [level, edges] of Array.from(byLevel)) {
    const adjacency = new Map<string, number[]>();
    edges.forEach((edge, index) => {
      const a = adjacency.get(edge.aKey) ?? [];
      a.push(index);
      adjacency.set(edge.aKey, a);
      const b = adjacency.get(edge.bKey) ?? [];
      b.push(index);
      adjacency.set(edge.bKey, b);
    });

    const lines: Polyline[] = [];
    for (const [key, adjacent] of Array.from(adjacency)) {
      if (adjacent.length === 2) continue;
      for (const edgeId of adjacent) {
        if (!edges[edgeId].used) lines.push(tracePolyline(edges, adjacency, key, edgeId, toroidal));
      }
    }
    for (let edgeId = 0; edgeId < edges.length; edgeId++) {
      if (!edges[edgeId].used) lines.push(tracePolyline(edges, adjacency, edges[edgeId].aKey, edgeId, toroidal));
    }
    output.set(level, lines);
  }
  return output;
}

function normalizeAngle(angle: number) {
  return ((angle % TAU) + TAU) % TAU;
}

function fitCircle(points: Point[], startIndex: number, endIndex: number): CircleFit | null {
  if (endIndex - startIndex < 2) return null;
  const middleIndex = (startIndex + endIndex) >> 1;
  const a = points[startIndex], b = points[middleIndex], c = points[endIndex];
  const determinant = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(determinant) < 1e-12) return null;
  const aa = a.x * a.x + a.y * a.y;
  const bb = b.x * b.x + b.y * b.y;
  const cc = c.x * c.x + c.y * c.y;
  const cx = (aa * (b.y - c.y) + bb * (c.y - a.y) + cc * (a.y - b.y)) / determinant;
  const cy = (aa * (c.x - b.x) + bb * (a.x - c.x) + cc * (b.x - a.x)) / determinant;
  const radius = Math.hypot(a.x - cx, a.y - cy);
  if (!Number.isFinite(radius) || radius < 1e-8) return null;

  const start = Math.atan2(a.y - cy, a.x - cx);
  const middle = Math.atan2(b.y - cy, b.x - cx);
  const end = Math.atan2(c.y - cy, c.x - cx);
  const ccwSweep = normalizeAngle(end - start);
  const middleCcw = normalizeAngle(middle - start);
  const anticlockwise = middleCcw <= ccwSweep + .02;
  const sweep = anticlockwise ? ccwSweep : TAU - ccwSweep;
  if (sweep < .015 || sweep > Math.PI + .04) return null;

  let previousAngle = -1;
  for (let index = startIndex; index <= endIndex; index++) {
    const point = points[index];
    const radialError = Math.abs(Math.hypot(point.x - cx, point.y - cy) - radius);
    if (radialError > FIT_TOLERANCE) return null;
    const angle = Math.atan2(point.y - cy, point.x - cx);
    const progress = anticlockwise ? normalizeAngle(angle - start) : normalizeAngle(start - angle);
    if (progress > sweep + .04 || progress + .04 < previousAngle) return null;
    previousAngle = progress;
  }
  return { cx, cy, radius, start, end, anticlockwise };
}

function command(
  output: number[],
  level: number,
  operation: 0 | 1 | 2,
  start: Point,
  circle: CircleFit | null,
  end: Point,
  startsSubpath: boolean,
) {
  output.push(
    level,
    operation,
    start.x,
    start.y,
    circle?.cx ?? 0,
    circle?.cy ?? 0,
    circle?.radius ?? 0,
    circle?.start ?? 0,
    circle?.end ?? 0,
    circle?.anticlockwise ? 1 : 0,
    end.x,
    end.y,
    startsSubpath ? 1 : 0,
  );
}

/**
 * Reconnect marching-squares segments and replace smooth runs with true
 * circular arcs. Commands use a fixed 13-float layout documented by the
 * renderer; points are scaled into the artwork's aspect-corrected coordinates.
 */
export function fitContourSegmentsToArcSpline(
  segments: Float32Array,
  levelCount: number,
  aspect: FieldAspect,
  toroidal: boolean,
): Float32Array {
  if (!segments.length || !levelCount) return new Float32Array();
  const ratio = aspectScale(aspect);
  const polylines = reconstructPolylines(segments, levelCount, toroidal);
  const output: number[] = [];

  for (const [level, lines] of Array.from(polylines)) {
    for (const line of lines) {
      if (line.points.length < 2) continue;
      const points = line.points.map(point => ({ x: point.x * ratio, y: point.y }));
      let index = 0;
      let firstCommand = true;
      while (index < points.length - 1) {
        let endIndex = Math.min(points.length - 1, index + MAX_POINTS_PER_ARC);
        let circle: CircleFit | null = null;
        while (endIndex >= index + 2) {
          circle = fitCircle(points, index, endIndex);
          if (circle) break;
          endIndex = index + Math.floor((endIndex - index) / 2);
        }
        if (circle) {
          command(output, level, 1, points[index], circle, points[endIndex], firstCommand);
        } else {
          endIndex = index + 1;
          command(output, level, 0, points[index], null, points[endIndex], firstCommand);
        }
        firstCommand = false;
        index = endIndex;
      }
      if (line.closed) {
        output.push(level, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
      }
    }
  }
  return new Float32Array(output);
}
