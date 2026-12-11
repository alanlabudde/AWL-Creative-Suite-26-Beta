import { clipSegment, parsePacket, type GridPacket, type Point, type Segment, type PolygonFill } from './geometry';

export type ProjectedPolygon = { vertices: readonly Point[]; color?: string; fill?: PolygonFill };
export type ProjectedPath = ProjectedPolygon & { closed?: boolean };
export type Projection = (point: Point) => Point & { visible: boolean };

/** Canvas painters use both hex and CSS rgb(); packets use canonical hex only. */
export function normalizeExportColor(input: string): string {
  const color = input.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(color)) return color;
  if (/^#[0-9a-f]{3}$/.test(color)) return '#' + [...color.slice(1)].map(c => c + c).join('');
  const rgb = color.match(/^rgb\(([^)]+)\)$/);
  if (rgb) {
    const parts = rgb[1].trim().split(/[\s,]+/);
    if (parts.length === 3 && parts.every(p => /^\d+(?:\.\d+)?%?$/.test(p))) {
      const channels = parts.map(p => Number.parseFloat(p) * (p.endsWith('%') ? 255 / 100 : 1));
      if (channels.every(c => Number.isFinite(c) && c >= 0 && c <= 255))
        return '#' + channels.map(c => Math.round(c).toString(16).padStart(2, '0')).join('');
    }
  }
  throw new Error(`Cannot export the drawing color “${input}”. Use a hexadecimal or RGB color.`);
}

/** Export the live camera's vector geometry, never pixels or triangulated fill surfaces. */
export function projectedGridPacket(
  source: string, polygons: readonly ProjectedPolygon[], project: Projection,
  width: number, height: number, lineColor: string, paths?: readonly ProjectedPath[],
): GridPacket {
  const segments: Segment[] = [], cells: Point[][] = [], fills: (PolygonFill | null)[] = [];
  const seen = new Set<string>();
  const color = normalizeExportColor(lineColor);
  for (const polygon of polygons) {
    const points = polygon.vertices.map(project);
    // Do not join through the near plane: that invents enormous spurious edges.
    if (points.some(p => !p.visible || !Number.isFinite(p.x) || !Number.isFinite(p.y))) continue;
    const clipped = clipPolygon(points, width, height);
    if (clipped.length < 3) continue;
    cells.push(clipped);
    fills.push(polygon.fill ? { ...polygon.fill, color: normalizeExportColor(polygon.fill.color) } : null);
    if (cells.length > 6000) throw new Error('Too many visible cells for this export. Zoom in or reduce the generation; no cells were discarded.');
  }
  for (const path of paths ?? polygons.map(polygon => ({ ...polygon, closed: true }))) {
    const points = path.vertices.map(project);
    if (points.some(p => !p.visible || !Number.isFinite(p.x) || !Number.isFinite(p.y))) continue;
    const stroke = normalizeExportColor(path.color ?? color);
    points.forEach((a, i) => {
      if (i === points.length - 1 && !path.closed) return;
      const b = points[(i + 1) % points.length];
      const segment = clipSegment({ a, b, color: stroke, family: 'tile edges' }, width, height);
      if (!segment || Math.hypot(segment.a.x - segment.b.x, segment.a.y - segment.b.y) < 1e-7) return;
      const keyPoint = (p: Point) => `${Math.round(p.x * 1e6)},${Math.round(p.y * 1e6)}`;
      const key = [keyPoint(segment.a), keyPoint(segment.b)].sort().join('|') + segment.color;
      if (!seen.has(key)) { seen.add(key); segments.push(segment); }
    });
    if (segments.length > 6000 || cells.length > 6000)
      throw new Error('Too much geometry for one export (maximum 6,000 segments). Zoom in or reduce the generation, then export again. No geometry was dropped.');
  }
  if (!cells.length && !segments.length) throw new Error('No visible polygon edges to export. Move back toward the tiling or change the viewing angle.');
  return parsePacket(JSON.stringify({
    format: 'conway-way-grid', version: 1, source: `Heisenberg · ${source}`.slice(0, 200),
    width, height, segments, polygons: cells,
    ...(fills.some(fill => fill !== null) ? { polygonFills: fills } : {}),
  }));
}

/** Sutherland–Hodgman against the artwork rectangle, retaining new boundary vertices. */
export function clipPolygon(input: readonly Point[], width: number, height: number): Point[] {
  let points = [...input];
  for (const [axis, limit, sign] of [
    ['x', 0, 1], ['x', width, -1], ['y', 0, 1], ['y', height, -1],
  ] as const) {
    const output: Point[] = [];
    points.forEach((b, i) => {
      const a = points[(i + points.length - 1) % points.length];
      const insideA = (a[axis] - limit) * sign >= 0, insideB = (b[axis] - limit) * sign >= 0;
      if (insideA !== insideB) {
        const t = (limit - a[axis]) / (b[axis] - a[axis]);
        output.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
      }
      if (insideB) output.push({ x: b.x, y: b.y });
    });
    points = output;
  }
  return points;
}
