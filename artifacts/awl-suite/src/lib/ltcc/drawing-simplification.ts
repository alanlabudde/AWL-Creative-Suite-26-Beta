import type { DrawingDocument, DrawingPoint, RecordedStroke } from '../conway-way/drawing/types';

export interface SimplificationResult {
  document: DrawingDocument;
  sourcePoints: number;
  workingPoints: number;
  maximumTolerance: number;
  /** True when a path had too many self-crossings to pin them all (dense pendulum paths). */
  topologyLimited?: boolean;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const pointDistance = (
  a: Pick<DrawingPoint, 'x' | 'y'>,
  b: Pick<DrawingPoint, 'x' | 'y'>,
) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Snapshot every stroke from its authoritative source samples before crossing a
 * worker/message boundary. `points` and `masterPoints` intentionally share the
 * same array so structured cloning does not duplicate the full vector payload.
 */
export function cloneDrawingWithFullMasters(source: DrawingDocument): DrawingDocument {
  return {
    ...source,
    strokes: source.strokes.map(stroke => {
      const points = (stroke.masterPoints ?? stroke.points).map(point => ({ ...point }));
      return { ...stroke, points, masterPoints: points };
    }),
  };
}

/** Map the shared 0–20 scale onto Substitute Teacher's quadratic 0.1–50.1 px curve. */
export function resolveSimplificationTolerance(setting: number): number {
  const value = clamp(Number.isFinite(setting) ? setting : 0, 0, 20);
  if (value <= 0) return 0;
  const reduction = value / 20;
  return 0.1 + reduction * reduction * 50;
}

function unwrapForMetric(points: readonly DrawingPoint[], width: number, height: number): DrawingPoint[] {
  if (!points.length) return [];
  const result = [{ ...points[0] }];
  for (let index = 1; index < points.length; index++) {
    const previous = result[index - 1];
    const source = points[index];
    let x = source.x, y = source.y;
    let dx = x - previous.x, dy = y - previous.y;
    if (Math.abs(dx) > width / 2) {
      x += dx > 0 ? -width : width;
      dx = x - previous.x;
    }
    if (Math.abs(dy) > height / 2) {
      y += dy > 0 ? -height : height;
      dy = y - previous.y;
    }
    result.push({ ...source, x, y });
  }
  return result;
}

function distanceToLine(point: Pick<DrawingPoint, 'x' | 'y'>, start: Pick<DrawingPoint, 'x' | 'y'>, end: Pick<DrawingPoint, 'x' | 'y'>) {
  const dx = end.x - start.x, dy = end.y - start.y;
  const length = Math.hypot(dx, dy);
  if (length < 1e-12) return pointDistance(point, start);
  return Math.abs(dy * point.x - dx * point.y + end.x * start.y - end.y * start.x) / length;
}

/** Same line-distance RDP used by Substitute Teacher; returns source indices only. */
export function simplifyRdpIndices(
  points: readonly Pick<DrawingPoint, 'x' | 'y'>[],
  tolerance: number,
): number[] {
  if (points.length <= 2 || tolerance <= 0) return points.map((_, index) => index);
  const keep = new Set<number>([0, points.length - 1]);
  const stack: Array<[number, number]> = [[0, points.length - 1]];
  while (stack.length) {
    const [start, end] = stack.pop()!;
    let farthest = -1, greatest = tolerance;
    for (let index = start + 1; index < end; index++) {
      const distance = distanceToLine(points[index], points[start], points[end]);
      if (distance > greatest) {
        greatest = distance;
        farthest = index;
      }
    }
    if (farthest >= 0) {
      keep.add(farthest);
      stack.push([start, farthest], [farthest, end]);
    }
  }
  return [...keep].sort((a, b) => a - b);
}

function distanceToSimplifiedRing(
  point: Pick<DrawingPoint, 'x' | 'y'>,
  metric: readonly Pick<DrawingPoint, 'x' | 'y'>[],
  indices: readonly number[],
  closureIndex: number,
): number {
  let closest = Infinity;
  for (let index = 0; index < indices.length; index++) {
    const start = metric[indices[index]];
    const end = index + 1 < indices.length ? metric[indices[index + 1]] : metric[closureIndex];
    closest = Math.min(closest, distanceToLine(point, start, end));
  }
  return closest;
}

/** Keep a closed loop legible at extreme settings without inventing new samples. */
function preserveClosedRingDetail(
  metric: readonly DrawingPoint[],
  indices: readonly number[],
  sourcePointCount: number,
  minimumPoints = 8,
): number[] {
  const kept = new Set(indices.filter(index => index < sourcePointCount));
  const target = Math.min(minimumPoints, sourcePointCount);
  while (kept.size < target) {
    let bestIndex = -1;
    let greatestError = -1;
    const selected = [...kept].sort((a, b) => a - b);
    for (let index = 0; index < sourcePointCount; index++) {
      if (kept.has(index)) continue;
      const error = distanceToSimplifiedRing(metric[index], metric, selected, sourcePointCount);
      if (error > greatestError) {
        greatestError = error;
        bestIndex = index;
      }
    }
    if (bestIndex < 0) break;
    kept.add(bestIndex);
  }
  return [...kept].sort((a, b) => a - b);
}

/** A point where this stroke must stay pinned: a crossing or a line end touching it. */
type Pin = { segment: number; t: number };

/** Contact distance for a line end that touches another line (T-junction). */
export const JUNCTION_SNAP_RADIUS = 4;
/** Small pieces get proportionally gentler simplification so tails and loops keep their shape. */
const PIECE_TOLERANCE_FRACTION = 0.12;
/**
 * Dense pendulum paths can cross themselves thousands of times. Pinning every crossing
 * would keep thousands of dots, so above this many crossing pins only line-end junctions
 * are pinned and simplification works as before for those paths.
 */
export const MAX_CROSSING_PINS = 1200;

type StrokeMetric = { points: DrawingPoint[]; loop: DrawingPoint[] };

function strokeMetric(stroke: RecordedStroke, width: number, height: number): StrokeMetric {
  const masterPoints = stroke.masterPoints ?? stroke.points;
  const points = unwrapForMetric(masterPoints, width, height);
  if (!stroke.closed || !points.length) return { points, loop: points };
  const closure = { ...points[0] };
  const last = points.at(-1)!;
  const closeDx = closure.x - last.x, closeDy = closure.y - last.y;
  if (Math.abs(closeDx) > width / 2) closure.x += closeDx > 0 ? -width : width;
  if (Math.abs(closeDy) > height / 2) closure.y += closeDy > 0 ? -height : height;
  return { points, loop: [...points, closure] };
}

/**
 * Find crossings and T-junctions between all retained paths on the torus, so the
 * simplifier can keep them exactly. Losing a crossing is what opens a closed shape
 * (a fish tail) and makes Conway drop it.
 */
export function findTopologyPins(
  metrics: readonly StrokeMetric[], closedFlags: readonly boolean[], width: number, height: number,
  limited: { value: boolean } = { value: false },
): Pin[][] {
  const pins: Pin[][] = metrics.map(() => []);
  type Seg = { stroke: number; index: number; ax: number; ay: number; bx: number; by: number };
  const segments: Seg[] = [];
  const cell = Math.max(8, Math.max(width, height) / 64);
  const cols = Math.max(1, Math.ceil(width / cell)), rows = Math.max(1, Math.ceil(height / cell));
  const grid = new Map<number, number[]>();
  const broad: number[] = [];
  const mod = (value: number, size: number) => ((value % size) + size) % size;
  metrics.forEach((metric, stroke) => {
    const loop = metric.loop;
    for (let index = 0; index < loop.length - 1; index++) {
      const a = loop[index], b = loop[index + 1];
      const sx = Math.floor(a.x / width) * width, sy = Math.floor(a.y / height) * height;
      const seg = { stroke, index, ax: a.x - sx, ay: a.y - sy, bx: b.x - sx, by: b.y - sy };
      const id = segments.push(seg) - 1;
      const x0 = Math.floor((Math.min(seg.ax, seg.bx) - JUNCTION_SNAP_RADIUS) / cell);
      const x1 = Math.floor((Math.max(seg.ax, seg.bx) + JUNCTION_SNAP_RADIUS) / cell);
      const y0 = Math.floor((Math.min(seg.ay, seg.by) - JUNCTION_SNAP_RADIUS) / cell);
      const y1 = Math.floor((Math.max(seg.ay, seg.by) + JUNCTION_SNAP_RADIUS) / cell);
      if ((x1 - x0 + 1) * (y1 - y0 + 1) > 400) { broad.push(id); continue; }
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
        const key = mod(x, cols) * rows + mod(y, rows);
        const list = grid.get(key);
        if (list) list.push(id); else grid.set(key, [id]);
      }
    }
  });

  const adjacent = (p: Seg, q: Seg) => {
    if (p.stroke !== q.stroke) return false;
    const n = metrics[p.stroke].loop.length - 1;
    const d = Math.abs(p.index - q.index);
    return d <= 1 || (closedFlags[p.stroke] && d === n - 1);
  };
  const image = (value: number, reference: number, period: number) =>
    value + Math.round((reference - value) / period) * period;
  const seen = new Set<string>();
  const testPair = (i: number, j: number) => {
    if (i === j) return;
    const key = i < j ? `${i}:${j}` : `${j}:${i}`;
    if (seen.has(key)) return;
    seen.add(key);
    const p = segments[i], q = segments[j];
    if (adjacent(p, q)) return;
    // Bring q to the torus image nearest p before intersecting.
    const ox = image((q.ax + q.bx) / 2, (p.ax + p.bx) / 2, width) - (q.ax + q.bx) / 2;
    const oy = image((q.ay + q.by) / 2, (p.ay + p.by) / 2, height) - (q.ay + q.by) / 2;
    const qax = q.ax + ox, qay = q.ay + oy, qbx = q.bx + ox, qby = q.by + oy;
    const rx = p.bx - p.ax, ry = p.by - p.ay, sx = qbx - qax, sy = qby - qay;
    const denom = rx * sy - ry * sx;
    if (Math.abs(denom) < 1e-12) return;
    const t = ((qax - p.ax) * sy - (qay - p.ay) * sx) / denom;
    const u = ((qax - p.ax) * ry - (qay - p.ay) * rx) / denom;
    if (t < -1e-9 || t > 1 + 1e-9 || u < -1e-9 || u > 1 + 1e-9) return;
    pins[p.stroke].push({ segment: p.index, t: clamp(t, 0, 1) });
    pins[q.stroke].push({ segment: q.index, t: clamp(u, 0, 1) });
  };
  const neighbours = (id: number): number[] => {
    const seg = segments[id];
    const x0 = Math.floor((Math.min(seg.ax, seg.bx) - JUNCTION_SNAP_RADIUS) / cell);
    const x1 = Math.floor((Math.max(seg.ax, seg.bx) + JUNCTION_SNAP_RADIUS) / cell);
    const y0 = Math.floor((Math.min(seg.ay, seg.by) - JUNCTION_SNAP_RADIUS) / cell);
    const y1 = Math.floor((Math.max(seg.ay, seg.by) + JUNCTION_SNAP_RADIUS) / cell);
    const found = new Set<number>(broad);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 400) return segments.map((_, index) => index);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++)
      for (const other of grid.get(mod(x, cols) * rows + mod(y, rows)) ?? []) found.add(other);
    return [...found];
  };
  let crossingPins = 0;
  outer: for (let id = 0; id < segments.length; id++) for (const other of neighbours(id)) {
    const before = pins[segments[id].stroke].length;
    testPair(id, other);
    if (pins[segments[id].stroke].length !== before && (crossingPins += 2) > MAX_CROSSING_PINS) {
      pins.forEach(list => { list.length = 0; });
      limited.value = true;
      break outer;
    }
  }

  // T-junctions: an open line end resting on another line pins that line there.
  metrics.forEach((metric, stroke) => {
    if (closedFlags[stroke] || metric.points.length < 2) return;
    const lastSegment = metric.points.length - 2;
    for (const [endIndex, ownSegment] of [[0, 0], [metric.points.length - 1, lastSegment]] as const) {
      const end = metric.points[endIndex];
      const ex = end.x - Math.floor(end.x / width) * width, ey = end.y - Math.floor(end.y / height) * height;
      let best: { id: number; t: number; distance: number } | null = null;
      const cx = Math.floor(ex / cell), cy = Math.floor(ey / cell);
      const candidates = new Set<number>(broad);
      for (let x = cx - 1; x <= cx + 1; x++) for (let y = cy - 1; y <= cy + 1; y++)
        for (const other of grid.get(mod(x, cols) * rows + mod(y, rows)) ?? []) candidates.add(other);
      for (const id of candidates) {
        const seg = segments[id];
        if (seg.stroke === stroke && Math.abs(seg.index - ownSegment) <= 2) continue;
        const px = image(ex, (seg.ax + seg.bx) / 2, width), py = image(ey, (seg.ay + seg.by) / 2, height);
        const dx = seg.bx - seg.ax, dy = seg.by - seg.ay, len2 = dx * dx + dy * dy;
        const t = len2 > 1e-12 ? clamp(((px - seg.ax) * dx + (py - seg.ay) * dy) / len2, 0, 1) : 0;
        const distance = Math.hypot(seg.ax + dx * t - px, seg.ay + dy * t - py);
        if (distance <= JUNCTION_SNAP_RADIUS && (!best || distance < best.distance)) best = { id, t, distance };
      }
      if (best) pins[segments[best.id].stroke].push({ segment: segments[best.id].index, t: best.t });
    }
  });
  return pins;
}

function farthestFromChord(points: readonly DrawingPoint[], start: number, end: number, exclude: Set<number>): number {
  let best = -1, greatest = -1;
  for (let index = start + 1; index < end; index++) {
    if (exclude.has(index)) continue;
    const distance = Math.max(
      distanceToLine(points[index], points[start], points[end]),
      // A piece that returns to its start has no chord: use distance from the start.
      pointDistance(points[start], points[end]) < 1e-6 ? pointDistance(points[index], points[start]) : 0,
    );
    if (distance > greatest) { greatest = distance; best = index; }
  }
  return best;
}

function simplifyStroke(
  stroke: RecordedStroke, metric: StrokeMetric, pins: readonly Pin[], setting: number, continuous = false,
): RecordedStroke {
  const masterPoints = stroke.masterPoints ?? stroke.points;
  if (masterPoints.length <= (stroke.closed ? 3 : 2) || setting <= 0) {
    if (continuous) return {
      ...stroke,
      points: metric.points.map(point => ({ ...point })),
      masterPoints: masterPoints.map(point => ({ ...point })),
      continuous: true,
    };
    return {
      ...stroke,
      points: masterPoints.map(point => ({ ...point })),
      ...(stroke.masterPoints ? { masterPoints: masterPoints.map(point => ({ ...point })) } : {}),
    };
  }
  const tolerance = resolveSimplificationTolerance(setting);
  const loop = metric.loop;
  const closed = !!stroke.closed;

  // Augmented working list: metric samples plus exact pinned crossing/junction points.
  type Working = { metric: DrawingPoint; out: DrawingPoint; source: number };
  const working: Working[] = [];
  const anchors = new Set<number>();
  const sortedPins = [...pins].sort((a, b) => a.segment - b.segment || a.t - b.t);
  let pinCursor = 0;
  for (let index = 0; index < loop.length; index++) {
    const sourceIndex = index < masterPoints.length ? index : 0;
    const source = masterPoints[sourceIndex];
    const shiftX = source.x - metric.points[sourceIndex].x, shiftY = source.y - metric.points[sourceIndex].y;
    const out = index < masterPoints.length ? { ...source } : { ...source, x: loop[index].x + shiftX, y: loop[index].y + shiftY };
    working.push({ metric: loop[index], out, source: sourceIndex });
    while (pinCursor < sortedPins.length && sortedPins[pinCursor].segment === index) {
      const { t } = sortedPins[pinCursor++];
      if (index + 1 >= loop.length) continue;
      if (t <= 1e-6) { anchors.add(working.length - 1); continue; }
      const a = loop[index], b = loop[index + 1];
      if (t >= 1 - 1e-6) { anchors.add(working.length); continue; }
      const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
      const time = a.time !== undefined && b.time !== undefined ? a.time + (b.time - a.time) * t : a.time;
      const pinned = { ...a, x, y, ...(time !== undefined ? { time } : {}) };
      anchors.add(working.push({ metric: pinned, out: { ...source, x: x + shiftX, y: y + shiftY, ...(time !== undefined ? { time } : {}) }, source: sourceIndex }) - 1);
    }
  }
  anchors.add(0);
  anchors.add(working.length - 1);
  const anchorList = [...anchors].filter(index => index < working.length).sort((a, b) => a - b);
  const points = working.map(item => item.metric);
  const kept = new Set<number>(anchorList);

  for (let piece = 0; piece + 1 < anchorList.length; piece++) {
    const start = anchorList[piece], end = anchorList[piece + 1];
    if (end - start < 2) continue;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let index = start; index <= end; index++) {
      minX = Math.min(minX, points[index].x); maxX = Math.max(maxX, points[index].x);
      minY = Math.min(minY, points[index].y); maxY = Math.max(maxY, points[index].y);
    }
    const size = Math.hypot(maxX - minX, maxY - minY);
    const returns = pointDistance(points[start], points[end]) < Math.max(1, size * 0.25);
    const pieceTolerance = returns
      ? Math.min(tolerance, Math.max(0.1, size * PIECE_TOLERANCE_FRACTION))
      : tolerance;
    const slice = points.slice(start, end + 1);
    const selected = simplifyRdpIndices(slice, pieceTolerance).map(index => index + start);
    const local = new Set(selected);
    // A piece that leaves and returns to the same place is a small loop (a tail):
    // keep at least two interior points so it stays an open-area shape.
    const minimumInterior = returns ? 2 : 0;
    while (local.size - 2 < minimumInterior && local.size < end - start + 1) {
      const sorted = [...local].sort((a, b) => a - b);
      let added = false;
      for (let k = 0; k + 1 < sorted.length && local.size - 2 < minimumInterior; k++) {
        const candidate = farthestFromChord(points, sorted[k], sorted[k + 1], local);
        if (candidate >= 0) { local.add(candidate); added = true; }
      }
      if (!added) break;
    }
    local.forEach(index => kept.add(index));
  }

  let indices = [...kept].sort((a, b) => a - b);
  if (closed) {
    // Keep a closed loop legible at extreme settings without inventing new samples.
    const loopEnd = working.length - 1;
    indices = preserveClosedRingDetail(points, indices.filter(index => index < loopEnd), loopEnd);
  }
  const output = indices
    .filter(index => !(closed && index === working.length - 1))
    .map(index => ({ ...(continuous ? working[index].metric : working[index].out) }));
  return {
    ...stroke,
    masterPoints: masterPoints.map(point => ({ ...point })),
    points: output,
    ...(continuous ? { continuous: true } : {}),
  };
}

/** Reduce a derived copy of recorded paths, measuring each path across torus seams. */
export function simplifyDrawingDocument(
  source: DrawingDocument,
  setting: number,
  options: {
    /**
     * Output one continuous (unwrapped) coordinate path per stroke for Conway preparation.
     * Long simplified legs and pinned points near a seam are otherwise ambiguous: a leg
     * longer than half the frame looks like a seam jump and became a border-to-border line.
     */
    continuous?: boolean;
  } = {},
): SimplificationResult {
  const sourcePoints = source.strokes.reduce((sum, stroke) =>
    sum + (stroke.masterPoints?.length ?? stroke.points.length), 0);
  const metrics = source.strokes.map(stroke => strokeMetric(stroke, source.width, source.height));
  const limited = { value: false };
  const pins = setting > 0
    ? findTopologyPins(metrics, source.strokes.map(stroke => !!stroke.closed), source.width, source.height, limited)
    : source.strokes.map(() => []);
  const strokes = source.strokes.map((stroke, index) =>
    simplifyStroke(stroke, metrics[index], pins[index], setting, !!options.continuous));
  const workingPoints = strokes.reduce((sum, stroke) => sum + stroke.points.length, 0);
  return {
    document: { ...source, strokes },
    sourcePoints,
    workingPoints,
    maximumTolerance: resolveSimplificationTolerance(setting),
    ...(limited.value ? { topologyLimited: true } : {}),
  };
}
