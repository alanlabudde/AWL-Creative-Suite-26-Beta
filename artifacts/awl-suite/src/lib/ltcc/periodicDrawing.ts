import { buildGrid, type Graph, type GridPacket, type Point, type PolygonFill, type Segment } from '../conway-way/geometry';
import { prepareDrawing } from '../conway-way/drawing/prepare';
import type { DrawingDocument, DrawingSettings, PreparedDrawing } from '../conway-way/drawing/types';

const TILE_COPIES = 3;
const ARRANGEMENT_LIMIT = 6_000;
const edgeKey = (a: number, b: number) => a < b ? `${a}:${b}` : `${b}:${a}`;

function periodicPacket(source: PreparedDrawing, progress: (text: string) => void): GridPacket {
  const { width, height } = source.packet;
  const expandedWidth = width * TILE_COPIES;
  const expandedHeight = height * TILE_COPIES;
  const segments: Segment[] = [];
  const polygons: Point[][] = [];
  const polygonFills: (PolygonFill | null)[] = [];
  const hasFills = !!source.packet.polygonFills;

  for (let row = 0; row < TILE_COPIES; row++) {
    for (let column = 0; column < TILE_COPIES; column++) {
      const dx = column * width, dy = row * height;
      for (const segment of source.packet.segments) {
        segments.push({
          ...segment,
          a: { x: segment.a.x + dx, y: segment.a.y + dy },
          b: { x: segment.b.x + dx, y: segment.b.y + dy },
        });
      }
      for (let index = 0; index < (source.packet.polygons?.length ?? 0); index++) {
        polygons.push(source.packet.polygons![index].map(point => ({
          x: point.x + dx, y: point.y + dy,
        })));
        if (hasFills) polygonFills.push(source.packet.polygonFills![index] ?? null);
      }
    }
  }

  if (segments.length + 4 > ARRANGEMENT_LIMIT) {
    throw new Error(
      `The 3×3 periodic arrangement needs ${segments.length + 4} segments, above the ${ARRANGEMENT_LIMIT}-segment safety limit. Increase simplification before rebuilding.`,
    );
  }

  progress('Building the 3×3 periodic drawing arrangement…');
  const frame = '#94a3b8';
  for (const x of [width, width * 2]) {
    segments.push({ a: { x, y: 0 }, b: { x, y: expandedHeight }, color: frame, family: 'frame' });
  }
  for (const y of [height, height * 2]) {
    segments.push({ a: { x: 0, y }, b: { x: expandedWidth, y }, color: frame, family: 'frame' });
  }

  return {
    format: 'conway-way-grid',
    version: 1,
    source: `${source.packet.source} · periodic 3×3 arrangement`,
    width: expandedWidth,
    height: expandedHeight,
    segments,
    coverage: 'layered-drawing',
    ...(polygons.length ? { polygons, ...(hasFills ? { polygonFills } : {}) } : {}),
    ...(source.packet.drawing ? { drawing: source.packet.drawing } : {}),
  };
}

function extractCenterTile(graph: Graph, width: number, height: number): GridPacket {
  const bounds = { minX: width, minY: height, maxX: width * 2, maxY: height * 2 };
  const tolerance = Math.max(width, height, 1) * 1e-8;
  const samePoint = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) <= tolerance;
  const clipPolygon = (input: Point[]): Point[] => {
    let points = input;
    const clips: Array<{
      inside: (point: Point) => boolean;
      intersect: (a: Point, b: Point) => Point;
    }> = [
      { inside: p => p.x >= bounds.minX - tolerance, intersect: (a, b) => {
        const t = (bounds.minX - a.x) / (b.x - a.x);
        return { x: bounds.minX, y: a.y + (b.y - a.y) * t };
      } },
      { inside: p => p.x <= bounds.maxX + tolerance, intersect: (a, b) => {
        const t = (bounds.maxX - a.x) / (b.x - a.x);
        return { x: bounds.maxX, y: a.y + (b.y - a.y) * t };
      } },
      { inside: p => p.y >= bounds.minY - tolerance, intersect: (a, b) => {
        const t = (bounds.minY - a.y) / (b.y - a.y);
        return { x: a.x + (b.x - a.x) * t, y: bounds.minY };
      } },
      { inside: p => p.y <= bounds.maxY + tolerance, intersect: (a, b) => {
        const t = (bounds.maxY - a.y) / (b.y - a.y);
        return { x: a.x + (b.x - a.x) * t, y: bounds.maxY };
      } },
    ];
    for (const clip of clips) {
      if (!points.length) break;
      const output: Point[] = [];
      let previous = points[points.length - 1];
      let previousInside = clip.inside(previous);
      for (const current of points) {
        const currentInside = clip.inside(current);
        if (currentInside !== previousInside) output.push(clip.intersect(previous, current));
        if (currentInside) output.push(current);
        previous = current;
        previousInside = currentInside;
      }
      points = output;
    }
    const unique = points.filter((point, index) =>
      index === 0 || !samePoint(point, points[index - 1]));
    if (unique.length > 2 && samePoint(unique[0], unique[unique.length - 1])) unique.pop();
    return unique;
  };
  const clipSegment = (a: Point, b: Point): [Point, Point] | null => {
    const dx = b.x - a.x, dy = b.y - a.y;
    let t0 = 0, t1 = 1;
    const clip = (p: number, q: number) => {
      if (Math.abs(p) <= 1e-15) return q >= -tolerance;
      const ratio = q / p;
      if (p < 0) t0 = Math.max(t0, ratio);
      else t1 = Math.min(t1, ratio);
      return t0 <= t1 + 1e-12;
    };
    if (!clip(-dx, a.x - bounds.minX) || !clip(dx, bounds.maxX - a.x) ||
        !clip(-dy, a.y - bounds.minY) || !clip(dy, bounds.maxY - a.y)) return null;
    return [
      { x: a.x + t0 * dx, y: a.y + t0 * dy },
      { x: a.x + t1 * dx, y: a.y + t1 * dy },
    ];
  };
  const local = (point: Point): Point => ({ x: point.x - bounds.minX, y: point.y - bounds.minY });
  const onClipBoundary = (a: Point, b: Point) =>
    (Math.abs(a.x - b.x) <= tolerance &&
      (Math.abs(a.x - bounds.minX) <= tolerance || Math.abs(a.x - bounds.maxX) <= tolerance)) ||
    (Math.abs(a.y - b.y) <= tolerance &&
      (Math.abs(a.y - bounds.minY) <= tolerance || Math.abs(a.y - bounds.maxY) <= tolerance));
  const geometryKey = (a: Point, b: Point) => {
    const ordered = [a, b].sort((p, q) => p.x - q.x || p.y - q.y);
    return `${ordered[0].x.toFixed(8)},${ordered[0].y.toFixed(8)}:${ordered[1].x.toFixed(8)},${ordered[1].y.toFixed(8)}`;
  };

  const polygons: Point[][] = [];
  const fills: (PolygonFill | null)[] = [];
  const polygonKeys = new Set<string>();
  for (let index = 0; index < graph.faces.length; index++) {
    const clipped = clipPolygon(graph.faces[index].map(id => graph.vertices[id]));
    if (clipped.length < 3) continue;
    const points = clipped.map(local);
    const keys = points.map(point => `${point.x.toFixed(8)},${point.y.toFixed(8)}`);
    const signature = keys.slice().sort().join('|');
    if (polygonKeys.has(signature)) continue;
    polygonKeys.add(signature);
    polygons.push(points);
    if (graph.sourceFills) fills.push(graph.sourceFills[index] ?? null);
  }

  const segments: Segment[] = [];
  const segmentSignatures = new Set<string>();
  const clippedSourceEdges = new Map<string, Graph['edges'][number][]>();
  const addSegment = (a: Point, b: Point, edge?: Graph['edges'][number]) => {
    if (samePoint(a, b)) return;
    const left = local(a), right = local(b);
    const geometry = geometryKey(left, right);
    const frameOnly = onClipBoundary(a, b) && (!edge || (!edge.sourceColors?.length && edge.kind === 'frame'));
    const families = edge?.sourceFamilies ?? [];
    const colorFamilies = frameOnly
      ? [{ color: '#94a3b8', family: 'frame' }]
      : families.length
      ? families
      : edge?.sourceColors?.length
        ? edge.sourceColors.map(color => ({ color, family: edge.family }))
        : edge && edge.kind !== 'frame'
          ? [{ color: edge.color, family: edge.family }]
          : frameOnly ? [{ color: '#94a3b8', family: 'frame' }] : [];
    for (const style of colorFamilies) {
      const key = `${geometry}|${style.family}|${style.color}`;
      if (segmentSignatures.has(key)) continue;
      segmentSignatures.add(key);
      segments.push({
        a: left, b: right,
        color: style.color ?? edge?.color ?? '#ffffff',
        family: frameOnly && !edge?.sourceColors?.length ? 'frame' : style.family ?? edge?.family ?? 'source',
        ...(edge?.opacity === undefined ? {} : { opacity: edge.opacity }),
      });
    }
  };

  for (const edge of graph.edges) {
    const clipped = clipSegment(graph.vertices[edge.a], graph.vertices[edge.b]);
    if (clipped) {
      addSegment(clipped[0], clipped[1], edge);
      const key = geometryKey(local(clipped[0]), local(clipped[1]));
      const matches = clippedSourceEdges.get(key) ?? [];
      matches.push(edge);
      clippedSourceEdges.set(key, matches);
    }
  }
  for (const polygon of polygons) {
    for (let index = 0; index < polygon.length; index++) {
      const a = polygon[index], b = polygon[(index + 1) % polygon.length];
      const originalA = { x: a.x + bounds.minX, y: a.y + bounds.minY };
      const originalB = { x: b.x + bounds.minX, y: b.y + bounds.minY };
      const sourceEdge = clippedSourceEdges.get(geometryKey(a, b))?.[0];
      addSegment(originalA, originalB, sourceEdge);
    }
  }

  return {
    format: 'conway-way-grid',
    version: 1,
    source: 'Chaotic Pendulums · periodic center tile',
    width,
    height,
    segments,
    coverage: 'layered-drawing',
    polygons,
    ...(graph.sourceFills ? { polygonFills: fills } : {}),
    drawing: { version: 1, sourcePoints: 0, workingPoints: 0, seams: [] },
  };
}

/** Arrange the retained drawing with periodic neighbors before extracting the center tile. */
export function preparePeriodicDrawing(
  document: DrawingDocument,
  settings: DrawingSettings,
  heavy = false,
  progress: (text: string) => void = () => {},
): PreparedDrawing {
  const source = prepareDrawing(document, settings, heavy, progress);
  const width = source.packet.width, height = source.packet.height;
  if (!source.packet.segments.length) return source;

  const expanded = buildGrid(periodicPacket(source, progress));
  progress('Extracting the full-size center tile and its seam identities…');
  const packet = extractCenterTile(expanded, width, height);
  const verified = buildGrid(packet);
  const filteredWarnings = source.warnings.filter(warning =>
    !/opposite edges are not periodic neighbors/i.test(warning));
  const seams = source.packet.drawing?.seams ?? [];

  return {
    ...source,
    packet: {
      ...packet,
      source: source.packet.source,
      drawing: {
        version: 1,
        sourcePoints: source.sourcePoints,
        workingPoints: source.workingPoints,
        seams,
      },
    },
    cells: verified.faces.length,
    warnings: [...new Set([
      ...filteredWarnings,
      'Built the drawing from a 3×3 periodic neighborhood; the preview stays on one full-size center tile.',
    ])],
    previewPartitions: verified.edges.filter(edge => edge.family === 'region-partition').map(edge => ({
      a: verified.vertices[edge.a], b: verified.vertices[edge.b],
    })),
  };
}
