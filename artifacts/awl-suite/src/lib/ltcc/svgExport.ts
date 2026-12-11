import type { CurveEngine, HalfEdge, HalfEdgeMesh, TorusDomain, Vec3 } from './types';

export interface SvgExportOptions {
  padding?: number;
  strokeWidth?: number;
  strokeColor?: string;
  opacity?: number;
  blur?: number;
  defaultStroke?: string;
  background?: string | null;
  showFills?: boolean;
  segmentsPerCurve?: number;
  torusDomain?: TorusDomain;
  repeat3x3?: boolean;
}

export type SvgGeometryBounds = { minX: number; minY: number; maxX: number; maxY: number };
export type SvgFacePath = { id: number; d: string; color: string; opacity: number };
export type SvgStrokePath = { id: string; d: string; color: string; sourceColors?: string[] };
export type SvgLayerGeometry = {
  bounds: SvgGeometryBounds;
  faces: SvgFacePath[];
  /** Fill for the torus area outside all closed face paths; not an operator face. */
  negativeSpace?: { color: string; opacity: number; holes: string[] };
  strokes: SvgStrokePath[];
};

export interface SvgLayerGeometryOptions {
  segmentsPerCurve?: number;
  strokeColor?: string;
  defaultStroke?: string;
  torusDomain?: TorusDomain;
  repeat3x3?: boolean;
  /** Open lines that bound no face, drawn as plain polylines (wrapped across the torus). */
  strands?: readonly { points: readonly { x: number; y: number }[]; color: string }[];
}

/** Clip one segment to a box (Liang–Barsky); null when it lies outside. */
function clipSegment(ax: number, ay: number, bx: number, by: number, box: SvgGeometryBounds):
  [number, number, number, number] | null {
  let t0 = 0, t1 = 1;
  const dx = bx - ax, dy = by - ay;
  for (const [p, q] of [[-dx, ax - box.minX], [dx, box.maxX - ax], [-dy, ay - box.minY], [dy, box.maxY - ay]]) {
    if (Math.abs(p) < 1e-12) { if (q < 0) return null; continue; }
    const r = q / p;
    if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r; }
    else { if (r < t0) return null; if (r < t1) t1 = r; }
  }
  return [ax + dx * t0, ay + dy * t0, ax + dx * t1, ay + dy * t1];
}

function strandPath(
  points: readonly { x: number; y: number }[],
  ox: number,
  oy: number,
  box: SvgGeometryBounds | null,
  domain?: TorusDomain,
): string {
  const parts: string[] = [];
  let penX = NaN, penY = NaN;
  for (let index = 1; index < points.length; index++) {
    const a = points[index - 1];
    let bx = points[index].x, by = points[index].y;
    if (domain) {
      bx = nearestImage(bx, a.x, domain.width);
      by = nearestImage(by, a.y, domain.height);
    }
    const clipped = box ? clipSegment(a.x + ox, a.y + oy, bx + ox, by + oy, box)
      : [a.x + ox, a.y + oy, bx + ox, by + oy] as [number, number, number, number];
    if (!clipped) continue;
    const [x0, y0, x1, y1] = clipped;
    if (Math.abs(x0 - penX) > 1e-6 || Math.abs(y0 - penY) > 1e-6) parts.push(`M ${x0} ${y0}`);
    parts.push(`L ${x1} ${y1}`);
    penX = x1; penY = y1;
  }
  return parts.join(' ');
}

function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
  })[ch]!);
}

function faceEdges(mesh: HalfEdgeMesh, faceId: number): HalfEdge[] {
  const face = mesh.faces.get(faceId);
  if (!face) throw new Error(`Missing face ${faceId}.`);
  const edges: HalfEdge[] = [];
  let current = face.halfEdgeId, guard = 0;
  do {
    const edge = mesh.halfEdges.get(current);
    if (!edge) throw new Error(`Face ${faceId} has a broken boundary.`);
    edges.push(edge);
    current = edge.nextId;
    if (++guard > mesh.halfEdges.size) throw new Error(`Face ${faceId} boundary did not close.`);
  } while (current !== face.halfEdgeId);
  return edges;
}

function sampledSegment(engine: CurveEngine, curve: HalfEdge['curve'], segments: number): string {
  const points = engine.sample(curve, segments);
  return points.slice(1).map(point => `L ${point.x} ${point.y}`).join(' ');
}

function segmentPath(engine: CurveEngine, curve: HalfEdge['curve'], segments: number): string {
  return engine.toSvgSegment?.(curve) ?? sampledSegment(engine, curve, segments);
}

function translateCurve(curve: HalfEdge['curve'], x: number, y: number): HalfEdge['curve'] {
  return {
    ...curve,
    p0: { ...curve.p0, x: curve.p0.x + x, y: curve.p0.y + y },
    p1: { ...curve.p1, x: curve.p1.x + x, y: curve.p1.y + y },
  };
}

function nearestImage(value: number, target: number, period: number): number {
  return value + Math.round((target - value) / period) * period;
}

function facePath(
  mesh: HalfEdgeMesh,
  faceId: number,
  engine: CurveEngine,
  segments: number,
  offset: Vec3,
  torusDomain?: TorusDomain,
): string {
  const edges = faceEdges(mesh, faceId);
  const first = edges[0].curve.p0;
  let x = 0, y = 0;
  let previousEnd: Vec3 | undefined;
  const parts: string[] = [];
  for (const edge of edges) {
    if (torusDomain && previousEnd) {
      x = nearestImage(edge.curve.p0.x, previousEnd.x, torusDomain.width) - edge.curve.p0.x;
      y = nearestImage(edge.curve.p0.y, previousEnd.y, torusDomain.height) - edge.curve.p0.y;
    }
    const translated = translateCurve(edge.curve, x + offset.x, y + offset.y);
    parts.push(segmentPath(engine, translated, segments));
    previousEnd = translated.p1;
  }
  const startX = first.x + offset.x;
  const startY = first.y + offset.y;
  const closesLocally = !previousEnd ||
    Math.hypot(previousEnd.x - startX, previousEnd.y - startY) < 1e-2;
  return `M ${startX} ${startY} ${parts.join(' ')}${closesLocally ? ' Z' : ''}`;
}

function bounds(mesh: HalfEdgeMesh, engine: CurveEngine, segments: number): SvgGeometryBounds {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const he of mesh.halfEdges.values()) for (const point of engine.sample(he.curve, segments)) {
    minX = Math.min(minX, point.x); minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x); maxY = Math.max(maxY, point.y);
  }
  if (!Number.isFinite(minX)) throw new Error('Cannot export an empty LTCC mesh.');
  return { minX, minY, maxX, maxY };
}

function overlapsBox(a: SvgGeometryBounds, ox: number, oy: number, box: SvgGeometryBounds): boolean {
  return a.maxX + ox >= box.minX - 1e-6 && a.minX + ox <= box.maxX + 1e-6 &&
    a.maxY + oy >= box.minY - 1e-6 && a.minY + oy <= box.maxY + 1e-6;
}

function pointsBounds(points: readonly Vec3[]): SvgGeometryBounds {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const point of points) {
    if (point.x < minX) minX = point.x;
    if (point.x > maxX) maxX = point.x;
    if (point.y < minY) minY = point.y;
    if (point.y > maxY) maxY = point.y;
  }
  return { minX, minY, maxX, maxY };
}

function faceLoopBounds(
  mesh: HalfEdgeMesh,
  faceId: number,
  engine: CurveEngine,
  segments: number,
  torusDomain?: TorusDomain,
): SvgGeometryBounds {
  const edges = faceEdges(mesh, faceId);
  let x = 0, y = 0;
  let previousEnd: Vec3 | undefined;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const edge of edges) {
    if (torusDomain && previousEnd) {
      x = nearestImage(edge.curve.p0.x, previousEnd.x, torusDomain.width) - edge.curve.p0.x;
      y = nearestImage(edge.curve.p0.y, previousEnd.y, torusDomain.height) - edge.curve.p0.y;
    }
    const translated = translateCurve(edge.curve, x, y);
    for (const point of engine.sample(translated, segments)) {
      if (point.x < minX) minX = point.x;
      if (point.x > maxX) maxX = point.x;
      if (point.y < minY) minY = point.y;
      if (point.y > maxY) maxY = point.y;
    }
    previousEnd = translated.p1;
  }
  return { minX, minY, maxX, maxY };
}

/** Shared curved geometry paths for the inline preview and standalone SVG export. */
export function buildSvgLayerGeometry(
  mesh: HalfEdgeMesh,
  engine: CurveEngine,
  options: SvgLayerGeometryOptions = {},
): SvgLayerGeometry {
  if (mesh.dimension !== '2d') throw new Error('LTCC SVG supports 2D meshes only.');
  if (!mesh.faces.size || !mesh.halfEdges.size) throw new Error('Cannot render an empty LTCC mesh.');
  const segments = Math.max(2, Math.min(128, Math.floor(options.segmentsPerCurve ?? 16)));
  const domain = options.torusDomain;
  const reach = domain ? (options.repeat3x3 ? 2 : 1) : 0;
  const tileOffsets: Vec3[] = [];
  if (domain) {
    for (let ty = -reach; ty <= reach; ty++) {
      for (let tx = -reach; tx <= reach; tx++) {
        tileOffsets.push({ x: tx * domain.width, y: ty * domain.height, z: 0 });
      }
    }
  } else {
    tileOffsets.push({ x: 0, y: 0, z: 0 });
  }
  const geometryBounds = domain
    ? {
      minX: -domain.width * (options.repeat3x3 ? 1.5 : 0.5),
      maxX: domain.width * (options.repeat3x3 ? 1.5 : 0.5),
      minY: -domain.height * (options.repeat3x3 ? 1.5 : 0.5),
      maxY: domain.height * (options.repeat3x3 ? 1.5 : 0.5),
    }
    : bounds(mesh, engine, segments);

  const faces: SvgFacePath[] = [];
  for (const face of mesh.faces.values()) {
    if (!face.fill?.color || face.fill.opacity <= 0) continue;
    const faceBox = domain ? faceLoopBounds(mesh, face.id, engine, segments, domain) : null;
    for (const offset of tileOffsets) {
      if (faceBox && !overlapsBox(faceBox, offset.x, offset.y, geometryBounds)) continue;
      faces.push({
        id: face.id,
        d: facePath(mesh, face.id, engine, segments, offset, domain),
        color: face.fill.color,
        opacity: Math.max(0, Math.min(1, face.fill.opacity)),
      });
    }
  }
  const seen = new Set<string>();
  const strokes: SvgStrokePath[] = [];
  for (const he of mesh.halfEdges.values()) {
    if (he.stroke === false) continue;
    const dest = mesh.halfEdges.get(he.nextId)?.originId;
    if (dest === undefined) throw new Error(`Half-edge ${he.id} has a missing destination.`);
    const key = he.originId < dest ? `${he.originId}:${dest}` : `${dest}:${he.originId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const curveBox = domain ? pointsBounds(engine.sample(he.curve, segments)) : null;
    for (const offset of tileOffsets) {
      if (curveBox && !overlapsBox(curveBox, offset.x, offset.y, geometryBounds)) continue;
      const curve = translateCurve(he.curve, offset.x, offset.y);
      strokes.push({
        id: `${key}:${offset.x}:${offset.y}`,
        d: `M ${curve.p0.x} ${curve.p0.y} ${segmentPath(engine, curve, segments)}`,
        color: options.strokeColor ?? he.color ?? options.defaultStroke ?? '#1f2937',
        sourceColors: he.sourceColors,
      });
    }
  }
  (options.strands ?? []).forEach((strand, index) => {
    if (strand.points.length < 2) return;
    // On the torus a line can extend past the tile after operators move it: draw every
    // nearby tile image clipped to the visible tiles, so it wraps instead of spilling out.
    for (let ty = -reach; ty <= reach; ty++) for (let tx = -reach; tx <= reach; tx++) {
      const d = strandPath(
        strand.points,
        domain ? tx * domain.width : 0,
        domain ? ty * domain.height : 0,
        domain ? geometryBounds : null,
        domain,
      );
      if (d) strokes.push({ id: `strand:${index}:${tx}:${ty}`, d,
        color: options.strokeColor ?? strand.color ?? options.defaultStroke ?? '#1f2937' });
    }
  });
  return { bounds: geometryBounds, faces, strokes };
}

/** Export separate fill faces and one stroke per undirected edge. */
export function meshToSvg(
  mesh: HalfEdgeMesh,
  engine: CurveEngine,
  options: SvgExportOptions = {},
): string {
  if (mesh.dimension !== '2d') throw new Error('LTCC SVG export supports 2D meshes only.');
  if (!mesh.faces.size || !mesh.halfEdges.size) throw new Error('Cannot export an empty LTCC mesh.');
  const padding = options.padding ?? 16;
  const strokeWidth = options.strokeWidth ?? 1.5;
  const strokeColor = options.strokeColor;
  const requestedOpacity = options.opacity ?? 1;
  const opacity = Math.max(0, Math.min(1, requestedOpacity));
  const blur = Math.max(0, options.blur ?? 0);
  const defaultStroke = options.defaultStroke ?? '#1f2937';
  const segments = Math.max(2, Math.min(128, Math.floor(options.segmentsPerCurve ?? 16)));
  if (![padding, strokeWidth, requestedOpacity, blur].every(Number.isFinite) ||
    padding < 0 || strokeWidth < 0 || blur < 0) {
    throw new Error('SVG padding, stroke width, opacity, and blur must be finite and non-negative.');
  }
  const geometry = buildSvgLayerGeometry(mesh, engine, {
    segmentsPerCurve: segments,
    strokeColor,
    defaultStroke,
    torusDomain: options.torusDomain,
    repeat3x3: options.repeat3x3,
  });
  const box = geometry.bounds;
  const width = Math.max(box.maxX - box.minX, 1e-6) + padding * 2;
  const height = Math.max(box.maxY - box.minY, 1e-6) + padding * 2;
  const viewX = box.minX - padding, viewY = box.minY - padding;

  const fragments: string[] = [];
  const defs: string[] = [];
  const filterId = 'ltcc-line-blur';
  const clipId = 'ltcc-torus-clip';
  if (blur > 0) {
    const worldBlur = blur * Math.max(width, height) / 2048;
    defs.push(`<filter id="${filterId}" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="${worldBlur}"/></filter>`);
  }
  if (options.torusDomain) {
    defs.push(`<clipPath id="${clipId}"><rect x="${box.minX}" y="${box.minY}" width="${box.maxX - box.minX}" height="${box.maxY - box.minY}"/></clipPath>`);
  }
  if (defs.length) fragments.push(`<defs>${defs.join('')}</defs>`);
  if (options.background) {
    fragments.push(`<rect x="${viewX}" y="${viewY}" width="${width}" height="${height}" fill="${escapeXml(options.background)}"/>`);
  }
  const content: string[] = [];
  if (options.showFills !== false) {
    for (const face of geometry.faces) {
      content.push(`<path d="${face.d}" fill="${escapeXml(face.color)}" fill-opacity="${face.opacity}" fill-rule="evenodd"/>`);
    }
  }
  for (const edge of geometry.strokes) if (strokeWidth > 0) {
    content.push(`<path d="${edge.d}" fill="none" stroke="${escapeXml(edge.color)}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round"${edge.sourceColors?.length ? ` data-source-colors="${escapeXml(edge.sourceColors.join(','))}"` : ''}/>`);
  }
  fragments.push(`<g opacity="${opacity}"${blur > 0 ? ` filter="url(#${filterId})"` : ''}${options.torusDomain ? ` clip-path="url(#${clipId})"` : ''}>${content.join('')}</g>`);

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${viewX} ${viewY} ${width} ${height}" role="img" aria-label="LTCC geometry">`,
    ...fragments,
    '</svg>',
  ].join('\n');
}

export const exportSvg = meshToSvg;
