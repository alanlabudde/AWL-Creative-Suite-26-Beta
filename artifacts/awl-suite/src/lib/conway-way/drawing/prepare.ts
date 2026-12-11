import { buildGrid, parsePacket, type GridPacket, type Point, type Segment } from '../geometry';
import { clipPolygon } from '../heisenberg-export';
import { parseDrawingDocument, validateDrawingSettings } from './document';
import { simplifyDrawing } from './simplify';
import { ribbonCells } from './ribbon';
import type { DrawingDocument, DrawingSettings, PreparedDrawing, PreparationProgress } from './types';

export class DrawingLimitError extends Error { retryable = true; }
const cross = (a: Point, b: Point, c: Point) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export function assertSimpleRing(points: Point[]) {
  if (points.length > 256) throw new Error('A ribbon cell has over 256 boundary vertices. Increase crossbar density or simplify the path; waiting longer cannot change this cell limit.');
  for (let i = 0; i < points.length; i++) for (let j = i + 2; j < points.length; j++) {
    if (i === 0 && j === points.length - 1) continue;
    const a = points[i], b = points[(i + 1) % points.length], c = points[j], d = points[(j + 1) % points.length];
    if (cross(a, b, c) * cross(a, b, d) < -1e-12 && cross(c, d, a) * cross(c, d, b) < -1e-12)
      throw new Error('Ribbon boundaries cross inside a cell. Reduce geometry width or use denser crossbars at this bend. Previous artwork was kept.');
  }
}

/** Split a continuous unwrapped leg into exact flat pieces, including multiple circuits. */
export function splitPeriodicSegment(a: Point, b: Point, width: number, height: number):
  { pieces: { a: Point; b: Point }[]; seams: { a: Point; b: Point }[] } {
  const cuts = [0, 1], dx = b.x - a.x, dy = b.y - a.y;
  for (const [start, delta, period] of [[a.x, dx, width], [a.y, dy, height]]) {
    if (Math.abs(delta) < 1e-12) continue;
    const lo = Math.floor(Math.min(start, start + delta) / period), hi = Math.floor(Math.max(start, start + delta) / period);
    if (hi - lo > 1000) throw new DrawingLimitError('One drawing leg crosses over 1,000 tiles. Split the source path before exporting.');
    for (let k = lo + 1; k <= hi; k++) {
      const t = (k * period - start) / delta;
      if (t > 1e-10 && t < 1 - 1e-10) cuts.push(t);
    }
  }
  const sorted = [...new Set(cuts)].sort((a, b) => a - b);
  const pieces = sorted.slice(1).flatMap((to, i) => {
    const from = sorted[i], mid = (from + to) / 2;
    const sx = Math.floor((a.x + dx * mid) / width) * width, sy = Math.floor((a.y + dy * mid) / height) * height;
    const point = (t: number) => ({ x: Math.max(0, Math.min(width, a.x + dx * t - sx)),
      y: Math.max(0, Math.min(height, a.y + dy * t - sy)) });
    const first = point(from), last = point(to);
    return dist(first, last) > 1e-8 ? [{ a: first, b: last }] : [];
  });
  return { pieces, seams: pieces.slice(1).map((p, i) => ({ a: pieces[i].b, b: p.a })) };
}

/**
 * Recorded paths are meant to be continuous (unwrapped) torus coordinates, but some
 * sources store points already folded into the frame. A sample-to-sample jump of more
 * than half the frame between two in-frame points is a seam crossing, not a line across
 * the picture; shift the rest of the path to the nearest image so splitting cuts it at
 * the edge instead of drawing a border-to-border line. Two-point strokes keep their
 * deliberate long legs.
 */
export function unwrapStrokePoints<T extends Point>(points: readonly T[], width: number, height: number): T[] {
  if (points.length < 3) return [...points];
  const inside = (p: Point) => p.x >= 0 && p.x <= width && p.y >= 0 && p.y <= height;
  let shiftX = 0, shiftY = 0;
  return points.map((point, index) => {
    if (index > 0) {
      const prev = points[index - 1];
      if (inside(prev) && inside(point)) {
        const dx = point.x - prev.x, dy = point.y - prev.y;
        if (Math.abs(dx) > width / 2) shiftX -= Math.round(dx / width) * width;
        if (Math.abs(dy) > height / 2) shiftY -= Math.round(dy / height) * height;
      }
    }
    return shiftX || shiftY ? { ...point, x: point.x + shiftX, y: point.y + shiftY } : point;
  });
}

type EndpointRef = {
  strokeIndex: number; strokeId: string; side: 'start' | 'end'; point: Point;
};
type EndpointSeal = { a: Point; b: Point; color: string; opacity: number; family: string };

function nearestTorusImage(point: Point, reference: Point, width: number, height: number): Point {
  return {
    x: point.x + Math.round((reference.x - point.x) / width) * width,
    y: point.y + Math.round((reference.y - point.y) / height) * height,
  };
}

/**
 * Close only endpoint gaps with one mutual-nearest match. This works on derived copies:
 * the user's retained source paths are never moved or rewritten.
 */
export function sealNearbyStrokeEndpoints(
  input: readonly DrawingDocument['strokes'][number][],
  width: number,
  height: number,
  joinPercent = 2,
): { strokes: DrawingDocument['strokes']; connectors: EndpointSeal[]; warnings: string[] } {
  const radius = Math.min(width, height) * Math.max(0, Math.min(5, joinPercent)) / 100;
  const strokes = input.map(stroke => ({ ...stroke, points: stroke.points.map(point => ({ ...point })) }));
  if (radius <= 0) return { strokes, connectors: [], warnings: [] };
  const endpointEligible = (stroke: DrawingDocument['strokes'][number]) =>
    /^(manual|pointer-master|live-pointer-master)$/.test(stroke.source) &&
    !stroke.closed && stroke.points.length >= 2;
  const endpoints: EndpointRef[] = [];
  strokes.forEach((stroke, strokeIndex) => {
    if (!endpointEligible(stroke)) return;
    endpoints.push(
      { strokeIndex, strokeId: stroke.id, side: 'start', point: stroke.points[0] },
      { strokeIndex, strokeId: stroke.id, side: 'end', point: stroke.points.at(-1)! },
    );
  });
  const positiveMod = (value: number, size: number) => ((value % size) + size) % size;
  const columns = Math.max(1, Math.floor(width / radius));
  const rows = Math.max(1, Math.floor(height / radius));
  const cellWidth = width / columns, cellHeight = height / rows;
  const buckets = new Map<string, number[]>();
  const cellOf = (point: Point) => ({
    x: Math.min(columns - 1, Math.floor(positiveMod(point.x, width) / cellWidth)),
    y: Math.min(rows - 1, Math.floor(positiveMod(point.y, height) / cellHeight)),
  });
  endpoints.forEach((endpoint, index) => {
    const cell = cellOf(endpoint.point), key = `${cell.x}:${cell.y}`;
    const bucket = buckets.get(key) ?? [];
    bucket.push(index);
    buckets.set(key, bucket);
  });
  const candidates = endpoints.map((endpoint, index) => {
    const cell = cellOf(endpoint.point), nearby = new Set<number>();
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = (cell.x + dx + columns) % columns;
      const y = (cell.y + dy + rows) % rows;
      for (const candidate of buckets.get(`${x}:${y}`) ?? []) nearby.add(candidate);
    }
    return [...nearby].flatMap(otherIndex => {
      if (index === otherIndex) return [];
      const other = endpoints[otherIndex];
      if (endpoint.strokeIndex === other.strokeIndex &&
          strokes[endpoint.strokeIndex].points.length < 3) return [];
      const point = nearestTorusImage(other.point, endpoint.point, width, height);
      const distance = Math.hypot(point.x - endpoint.point.x, point.y - endpoint.point.y);
      return distance <= radius ? [{ index: otherIndex, point, distance }] : [];
    });
  });

  const connectors: EndpointSeal[] = [];
  const paired = new Set<number>();
  const closedIds = new Set<string>();
  const ambiguous = new Set<number>();
  endpoints.forEach((endpoint, index) => {
    if (paired.has(index)) return;
    if (candidates[index].length !== 1) {
      if (candidates[index].length > 1) ambiguous.add(index);
      return;
    }
    const match = candidates[index][0];
    if (candidates[match.index].length !== 1 || candidates[match.index][0].index !== index) {
      ambiguous.add(index);
      if (candidates[match.index].length > 1) ambiguous.add(match.index);
      return;
    }
    const other = endpoints[match.index];
    const pairKey = [index, match.index].sort((a, b) => a - b).join(':');
    if (connectors.some(connector => connector.family === `endpoint-seal:${pairKey}`)) return;
    paired.add(index);
    paired.add(match.index);
    const first = strokes[endpoint.strokeIndex];
    const second = strokes[other.strokeIndex];
    if (endpoint.strokeIndex === other.strokeIndex) {
      if (first.points.length >= 3) {
        first.closed = true;
        closedIds.add(first.id);
      }
      return;
    }
    connectors.push({
      a: { ...endpoint.point },
      b: { ...match.point },
      color: first.color || second.color,
      opacity: Math.min(first.opacity, second.opacity),
      family: `endpoint-seal:${pairKey}`,
    });
  });

  const warnings: string[] = [];
  if (closedIds.size) warnings.push(
    `Closed ${closedIds.size} hand-drawn loop${closedIds.size === 1 ? '' : 's'} whose endpoints returned within ${radius.toFixed(1)} px.`,
  );
  if (connectors.length) warnings.push(
    `Joined ${connectors.length} clear endpoint gap${connectors.length === 1 ? '' : 's'} within ${radius.toFixed(1)} px to form closed regions.`,
  );
  if (ambiguous.size) warnings.push(
    `Left ${ambiguous.size} ambiguous endpoint${ambiguous.size === 1 ? '' : 's'} unsealed; nearby choices were not unique.`,
  );
  return { strokes, connectors, warnings };
}

export function prepareDrawing(
  input: DrawingDocument, options: DrawingSettings, heavy = false, progress: PreparationProgress = () => {},
): PreparedDrawing {
  progress('Validating retained paths…');
  const doc = parseDrawingDocument(JSON.stringify(input)), settings = validateDrawingSettings(options);
  if (!doc.strokes.length) throw new Error('No recorded paths yet. Make a new drawing; existing painted pixels are not automatically vectors.');
  const sourcePoints = doc.strokes.reduce((n, s) => n + s.points.length, 0);
  progress('Preparing non-destructive path detail…');
  const simplified = simplifyDrawing(doc, settings);
  const sealing = settings.sealNearbyEndpoints
    ? sealNearbyStrokeEndpoints(simplified.strokes, doc.width, doc.height, settings.endpointJoinPercent)
    : { strokes: simplified.strokes, connectors: [], warnings: [] };
  const strokes = sealing.strokes;
  const warnings = [...simplified.warnings, ...sealing.warnings];
  const workingPoints = strokes.reduce((n, s) => n + s.points.length, 0);
  const segments: Segment[] = [];
  const paintedCells: { points: Point[]; color: string; opacity: number }[] = [];
  const seams: NonNullable<GridPacket['drawing']>['seams'] = [];
  const seen = new Set<string>(), maxSegments = heavy ? 6000 : 1500;
  const addSegment = (s: Segment) => {
    if (dist(s.a, s.b) < 1e-8) return;
    const key = [s.a, s.b].map(p => `${Math.round(p.x * 1e7)},${Math.round(p.y * 1e7)}`).sort().join('|') + s.color;
    if (seen.has(key)) return;
    seen.add(key); segments.push(s);
    if (segments.length > maxSegments) throw new DrawingLimitError(
      heavy ? 'This input exceeds the 6,000-segment arrangement ceiling. Increase simplification or crossbar spacing; the master remains intact.'
        : 'This drawing has over 1,500 prepared segments. Attempt heavy preparation to allow up to 6,000, or simplify first.');
  };
  const masters = new Map(doc.strokes.map(s => [s.id, s]));
  for (const stroke of strokes) {
    const continuous = stroke.continuous ? stroke.points : unwrapStrokePoints(stroke.points, doc.width, doc.height);
    let points = continuous;
    if (stroke.closed && stroke.continuous) {
      // Already continuous: close to the image of the first point nearest the last point.
      const first = continuous[0], last = continuous[continuous.length - 1];
      points = [...continuous, { ...first,
        x: first.x + Math.round((last.x - first.x) / doc.width) * doc.width,
        y: first.y + Math.round((last.y - first.y) / doc.height) * doc.height }];
    } else if (stroke.closed) {
      // Close in the same tile shift the path accumulated while being unwrapped.
      const n = continuous.length - 1, first = continuous[0];
      points = [...continuous, { ...first,
        x: first.x + continuous[n].x - stroke.points[n].x,
        y: first.y + continuous[n].y - stroke.points[n].y }];
    }
    for (let i = 1; i < points.length; i++) {
      const split = splitPeriodicSegment(points[i - 1], points[i], doc.width, doc.height);
      seams.push(...split.seams.map(s => ({ ...s, stroke: stroke.id })));
      if (settings.interpretation === 'lines') split.pieces.forEach(p =>
        addSegment({ ...p, color: points[i - 1].color ?? stroke.color, family: stroke.id.slice(0, 100),
          opacity: points[i - 1].opacity ?? stroke.opacity }));
    }
    if (settings.interpretation === 'ribbons') {
      progress(`Constructing ribbon tracks: ${segments.length.toLocaleString()} segments…`);
      const ribbon = ribbonCells(masters.get(stroke.id)!, stroke, settings.ribbon);
      warnings.push(...ribbon.warnings);
      for (const cell of ribbon.cells) {
        const box = cell.points.reduce((b, p) => [Math.min(b[0], p.x), Math.min(b[1], p.y), Math.max(b[2], p.x), Math.max(b[3], p.y)],
          [Infinity, Infinity, -Infinity, -Infinity]);
        const x0 = Math.floor(box[0] / doc.width), x1 = Math.floor(box[2] / doc.width);
        const y0 = Math.floor(box[1] / doc.height), y1 = Math.floor(box[3] / doc.height);
        if ((x1 - x0 + 1) * (y1 - y0 + 1) > 100)
          throw new DrawingLimitError('One track cell spans over 100 tiles. Reduce its width or spacing; source drawing is unchanged.');
        for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
          const clipped = clipPolygon(cell.points.map(p => ({ x: p.x - x * doc.width, y: p.y - y * doc.height })), doc.width, doc.height);
          if (clipped.length >= 3) paintedCells.push({ points: clipped, color: cell.color, opacity: cell.opacity });
        }
        // The visible tracks, not an assumed simple filled strip, are authoritative.
        // Crossings and doubled-back rails are split by the shared line arrangement.
        cell.points.forEach((a, i) => {
          const split = splitPeriodicSegment(a, cell.points[(i + 1) % cell.points.length], doc.width, doc.height);
          split.pieces.forEach(p => addSegment({ ...p, color: cell.color,
            family: stroke.id.slice(0, 100), opacity: cell.opacity }));
        });
      }
    }
  }
  for (const connector of sealing.connectors) {
    const split = splitPeriodicSegment(connector.a, connector.b, doc.width, doc.height);
    seams.push(...split.seams.map(seam => ({ ...seam, stroke: connector.family })));
    split.pieces.forEach(piece => addSegment({
      ...piece, color: connector.color, family: connector.family, opacity: connector.opacity,
    }));
  }
  if (!segments.length) throw new Error('No visible segments remain with these preparation settings. The retained master is unchanged.');
  if (seams.length) warnings.push(
    `${seams.length} torus seam crossing${seams.length === 1 ? '' : 's'} cut at the frame. This Conway drawing is flat; opposite edges are not periodic neighbors.`,
  );
  progress('Splitting intersections and finding fillable cells…');
  const packet = parsePacket(JSON.stringify({
    format: 'conway-way-grid', version: 1, source: 'Chaotic Pendulums · retained vector drawing',
    width: doc.width, height: doc.height, segments, coverage: 'layered-drawing',
    drawing: { version: 1, sourcePoints, workingPoints, seams },
  } satisfies GridPacket));
  const graph = buildGrid(packet);
  const cells = graph.faces.map(f => f.map(i => graph.vertices[i]));
  if (cells.length <= 6000 && cells.reduce((n, f) => n + f.length, 0) <= 100_000 && cells.every(f => f.length <= 256)) {
    packet.polygons = cells;
    if (paintedCells.length) {
      const eps = Math.max(doc.width, doc.height) * 1e-9;
      packet.polygonFills = cells.map(face => {
        const a = face[0], b = face[1], length = dist(a, b);
        const probe = { x: (a.x + b.x) / 2 - (b.y - a.y) / length * eps,
          y: (a.y + b.y) / 2 + (b.x - a.x) / length * eps };
        for (let i = paintedCells.length - 1; i >= 0; i--) {
          const cell = paintedCells[i];
          let inside = false;
          for (let j = 0, k = cell.points.length - 1; j < cell.points.length; k = j++) {
            const u = cell.points[j], v = cell.points[k];
            if ((u.y > probe.y) !== (v.y > probe.y) &&
              probe.x < (v.x - u.x) * (probe.y - u.y) / (v.y - u.y) + u.x) inside = !inside;
          }
          if (inside) return { color: cell.color, opacity: cell.opacity };
        }
        return null; // Negative space is a usable cell, not an invented source fill.
      });
    }
  } else warnings.push('Detailed cells are kept in the line arrangement; use Simplify for a lighter polygon preview.');
  if (graph.faceLayerIds && new Set(graph.faceLayerIds).size > 1)
    warnings.push('Disconnected closed regions are separate Conway layers. Nested loops are composited independently; the outside frame is not triangulated.');
  if (!graph.faces.length) warnings.push('This drawing has open paths but no closed cells. It can be viewed or painted; use ribbons or close loops for face-based Conway operators.');
  return { packet, sourcePoints, workingPoints, cells: graph.faces.length,
    previewPaths: strokes, warnings: [...new Set(warnings)],
    previewPartitions: graph.edges.filter(e => e.family === 'region-partition').map(e =>
      ({ a: graph.vertices[e.a], b: graph.vertices[e.b] })) };
}
