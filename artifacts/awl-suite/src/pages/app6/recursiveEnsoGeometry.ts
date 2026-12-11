import { hasPeriod, periodX, periodY, type TorusDims } from './torusDims';
import type { EnsoStroke } from "./ensoBrush";
import type { RecursiveEnsoSlots } from "./recursiveEnsoLibrary";

export interface EnsoAnchor { x: number; y: number }
export type EnsoTargetMode = "self" | "guide";

export const RECURSIVE_ENSO_MAX_PATHS = 2400;
export const RECURSIVE_ENSO_MAX_POINTS = 240_000;

export function simplifyPolyline<T extends EnsoAnchor>(points: readonly T[], tolerance = 3): T[] {
  if (points.length <= 2) return [...points];
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack: Array<[number, number]> = [[0, points.length - 1]];
  while (stack.length) {
    const [start, end] = stack.pop()!;
    const a = points[start], b = points[end];
    const dx = b.x - a.x, dy = b.y - a.y, denom = dx * dx + dy * dy;
    let best = tolerance, bestIndex = -1;
    for (let i = start + 1; i < end; i++) {
      const p = points[i];
      const t = denom > 1e-12 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / denom)) : 0;
      const distance = Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
      if (distance > best) { best = distance; bestIndex = i; }
    }
    if (bestIndex >= 0) {
      keep[bestIndex] = 1;
      stack.push([start, bestIndex], [bestIndex, end]);
    }
  }
  return points.filter((_, index) => keep[index] === 1);
}

export function getPolylineSegments(paths: readonly (readonly EnsoAnchor[])[], tolerance = 3, relativeTolerance = 0.005): Array<[EnsoAnchor, EnsoAnchor]> {
  const segments: Array<[EnsoAnchor, EnsoAnchor]> = [];
  for (const path of paths) {
    // An absolute 3px tolerance erased small child motifs at deeper levels.
    // Scale tolerance with each host path so recursion retains its corners.
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const point of path) {
      minX = Math.min(minX, point.x); maxX = Math.max(maxX, point.x);
      minY = Math.min(minY, point.y); maxY = Math.max(maxY, point.y);
    }
    const span = Math.hypot(maxX - minX, maxY - minY);
    const points = simplifyPolyline(path, Math.min(tolerance, Math.max(1e-8, span * relativeTolerance)));
    for (let i = 1; i < points.length; i++) {
      if (Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y) > 1e-6) {
        segments.push([points[i - 1], points[i]]);
      }
    }
  }
  return segments;
}

export function getToroidalLineSegments(
  anchorA: EnsoAnchor, anchorB: EnsoAnchor, torusSize: TorusDims,
): Array<[EnsoAnchor, EnsoAnchor]> {
  if (!hasPeriod(torusSize)) return [[anchorA, anchorB]];
  const pw = periodX(torusSize), ph = periodY(torusSize);
  const dx = nearestPeriodicImage(anchorB.x, anchorA.x, pw) - anchorA.x;
  const dy = nearestPeriodicImage(anchorB.y, anchorA.y, ph) - anchorA.y;
  const breaks = [0, 1];
  if (Math.abs(dx) > 1e-9) {
    const boundary = dx > 0
      ? Math.floor(anchorA.x / pw) * pw + pw
      : Math.ceil(anchorA.x / pw) * pw - pw;
    const t = (boundary - anchorA.x) / dx;
    if (t > 1e-9 && t < 1 - 1e-9) breaks.push(t);
  }
  if (Math.abs(dy) > 1e-9) {
    const boundary = dy > 0
      ? Math.floor(anchorA.y / ph) * ph + ph
      : Math.ceil(anchorA.y / ph) * ph - ph;
    const t = (boundary - anchorA.y) / dy;
    if (t > 1e-9 && t < 1 - 1e-9) breaks.push(t);
  }
  breaks.sort((a, b) => a - b);
  return breaks.slice(1).map((endT, index) => {
    const startT = breaks[index];
    const middleT = (startT + endT) / 2;
    const tileX = Math.floor((anchorA.x + dx * middleT) / pw) * pw;
    const tileY = Math.floor((anchorA.y + dy * middleT) / ph) * ph;
    const at = (t: number) => ({
      x: anchorA.x + dx * t - tileX,
      y: anchorA.y + dy * t - tileY,
    });
    return [at(startT), at(endT)] as [EnsoAnchor, EnsoAnchor];
  });
}

function nearestPeriodicImage(value: number, reference: number, torusSize: number): number {
  return value + Math.round((reference - value) / torusSize) * torusSize;
}

function alignMotifStrokesToCapture(
  motif: readonly EnsoStroke[],
  torusSize: TorusDims,
): EnsoStroke[] {
  // Align disconnected captured strokes with the capture's own origin,
  // never with a movable A/B handle. Moving A must not move the source motif.
  const origin = motif.find(stroke => stroke.points.length)?.points[0];
  if (!origin) return [...motif];
  return motif.map(stroke => {
    const first = stroke.points[0];
    if (!first) return stroke;
    const shiftX = Math.round((origin.x - first.x) / periodX(torusSize)) * periodX(torusSize);
    const shiftY = Math.round((origin.y - first.y) / periodY(torusSize)) * periodY(torusSize);
    if (shiftX === 0 && shiftY === 0) return stroke;
    return {
      ...stroke,
      points: stroke.points.map(point => ({ ...point, x: point.x + shiftX, y: point.y + shiftY })),
    };
  });
}

/** Default handles share the captured geometry's continuous coordinate frame. */
export function getCapturedMotifAnchors(
  motif: readonly EnsoStroke[], torusSize: TorusDims,
): { a: EnsoAnchor; b: EnsoAnchor } {
  const aligned = alignMotifStrokesToCapture(motif, torusSize).filter(stroke => stroke.points.length);
  if (!aligned.length) throw new Error("Record a motif before setting its anchors.");
  const first = aligned[0].points[0];
  const lastStroke = aligned[aligned.length - 1];
  const last = lastStroke.points[lastStroke.points.length - 1];
  return { a: { x: first.x, y: first.y }, b: { x: last.x, y: last.y } };
}

export function mapMotifToSegment(
  motif: readonly EnsoStroke[],
  anchorA: EnsoAnchor,
  anchorB: EnsoAnchor,
  targetA: EnsoAnchor,
  targetB: EnsoAnchor,
  /** Captured-stroke seam alignment only; A/B always means the displayed line. */
  torusSize?: TorusDims,
): EnsoStroke[] {
  const sourceMotif = hasPeriod(torusSize)
    ? alignMotifStrokesToCapture(motif, torusSize)
    : motif;
  // Reference handles are not artwork: do not fold their length/direction
  // around the torus. Extending A/B must reduce, not enlarge, each copy.
  const sx = anchorB.x - anchorA.x, sy = anchorB.y - anchorA.y;
  const tx = targetB.x - targetA.x, ty = targetB.y - targetA.y;
  const sourceLength = Math.hypot(sx, sy), targetLength = Math.hypot(tx, ty);
  if (sourceLength < 1e-6 || targetLength < 1e-6) throw new Error("Choose distinct motif anchors and non-zero target segments.");
  const scale = targetLength / sourceLength;
  const brushScale = Math.min(1, scale);
  const cos = (sx * tx + sy * ty) / (sourceLength * targetLength);
  const sin = (sx * ty - sy * tx) / (sourceLength * targetLength);
  const transform = (p: EnsoAnchor) => {
    const x = p.x - anchorA.x, y = p.y - anchorA.y;
    return { x: targetA.x + scale * (cos * x - sin * y), y: targetA.y + scale * (sin * x + cos * y) };
  };
  return sourceMotif.map(stroke => ({
    ...stroke,
    width: stroke.width * brushScale,
    velocityWidthMin: stroke.velocityWidthMin * brushScale,
    velocityWidthMax: stroke.velocityWidthMax * brushScale,
    bristleDiameter: stroke.bristleDiameter === undefined ? undefined : stroke.bristleDiameter * brushScale,
    bristleSpread: (stroke.bristleSpread ?? 1) * brushScale,
    brushGeometryScale: (stroke.brushGeometryScale ?? 1) * brushScale,
    points: stroke.points.map(point => ({
      ...point,
      ...transform(point),
      velocityWidth: point.velocityWidth === undefined ? undefined : point.velocityWidth * brushScale,
    })),
  }));
}

export function substituteEnsoLevel(
  motif: readonly EnsoStroke[],
  anchors: { a: EnsoAnchor; b: EnsoAnchor },
  targets: readonly (readonly EnsoAnchor[])[],
  limits = { paths: RECURSIVE_ENSO_MAX_PATHS, points: RECURSIVE_ENSO_MAX_POINTS },
  /** Optional torus period; omitted to retain the original Euclidean API. */
  torusSize?: TorusDims,
): EnsoStroke[] {
  const segments = getPolylineSegments(targets);
  const totalPoints = motif.reduce((count, stroke) => count + stroke.points.length, 0) * segments.length;
  if (motif.length * segments.length > limits.paths || totalPoints > limits.points) {
    throw new Error(`Generation exceeds the safety budget (${limits.paths.toLocaleString()} strokes / ${limits.points.toLocaleString()} points). Reduce depth or use a simpler target.`);
  }
  const output: EnsoStroke[] = [];
  for (const [a, b] of segments) {
    output.push(...mapMotifToSegment(motif, anchors.a, anchors.b, a, b, torusSize));
  }
  return output;
}

export function substituteEnsoSequenceLevel(
  slots: RecursiveEnsoSlots,
  sequence: readonly number[],
  targets: readonly (readonly EnsoAnchor[])[],
  limits = { paths: RECURSIVE_ENSO_MAX_PATHS, points: RECURSIVE_ENSO_MAX_POINTS },
  torusSize?: TorusDims,
): EnsoStroke[] {
  if (!sequence.length) throw new Error("Remember a sequence or select an occupied motif slot first.");
  const segments = getPolylineSegments(hasPeriod(torusSize)
    ? targets.map(path => unwrapPolyline(path, torusSize))
    : targets);
  const resolved = sequence.map(id => {
    const slot = slots[id - 1];
    if (!slot) throw new Error(`Sequence slot ${id} is empty. Record that motif or edit the sequence.`);
    return slot;
  });
  const pathCount = segments.reduce((total, _segment, index) =>
    total + resolved[index % resolved.length].strokes.length, 0);
  const pointCount = segments.reduce((total, _segment, index) => total +
    resolved[index % resolved.length].strokes.reduce((sum, stroke) => sum + stroke.points.length, 0), 0);
  if (pathCount > limits.paths || pointCount > limits.points) {
    throw new Error(`Generation exceeds the safety budget (${limits.paths.toLocaleString()} strokes / ${limits.points.toLocaleString()} points). Reduce depth or use a simpler target.`);
  }
  const output: EnsoStroke[] = [];
  segments.forEach(([a, b], index) => {
    const slot = resolved[index % resolved.length];
    output.push(...mapMotifToSegment(slot.strokes, slot.anchors.a, slot.anchors.b, a, b, torusSize));
  });
  return output;
}

export function unwrapPolyline(path: readonly EnsoAnchor[], torusSize: TorusDims): EnsoAnchor[] {
  if (!path.length) return [];
  const result = [{ ...path[0] }];
  for (let i = 1; i < path.length; i++) {
    result.push({
      x: nearestPeriodicImage(path[i].x, result[i - 1].x, periodX(torusSize)),
      y: nearestPeriodicImage(path[i].y, result[i - 1].y, periodY(torusSize)),
    });
  }
  return result;
}
