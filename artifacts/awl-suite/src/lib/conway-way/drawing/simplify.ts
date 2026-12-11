import type { DrawingDocument, DrawingPoint, DrawingSettings, RecordedStroke } from './types';

type Edge = { a: DrawingPoint; b: DrawingPoint; stroke: number; index: number };
const bounds = (a: DrawingPoint, b: DrawingPoint) =>
  [Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y)];

/** Conservative broad-phase guards: nearby foreign edges veto a replacement. */
class EdgeIndex {
  private cells = new Map<string, number[]>();
  private broad: number[] = [];
  readonly edges: Edge[] = [];
  constructor(strokes: readonly RecordedStroke[], private size: number) {
    strokes.forEach((s, stroke) => {
      for (let index = 0; index < s.points.length - 1; index++) {
        const e = { a: s.points[index], b: s.points[index + 1], stroke, index };
        const id = this.edges.push(e) - 1, [x0, y0, x1, y1] = this.range(bounds(e.a, e.b));
        if ((x1 - x0 + 1) * (y1 - y0 + 1) > 256) { this.broad.push(id); continue; }
        for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
          const key = `${x}:${y}`, list = this.cells.get(key) ?? [];
          list.push(id); this.cells.set(key, list);
        }
      }
    });
  }
  private range(box: number[]) { return box.map(n => Math.floor(n / this.size)); }
  query(box: number[]): number[] {
    const [x0, y0, x1, y1] = this.range(box), ids = new Set(this.broad);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 4096) return this.edges.map((_, i) => i);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++)
      for (const id of this.cells.get(`${x}:${y}`) ?? []) ids.add(id);
    return [...ids];
  }
}

export function simplifyDrawing(doc: DrawingDocument, settings: DrawingSettings): { strokes: RecordedStroke[]; warnings: string[] } {
  const warnings: string[] = [], tolerance = settings.tolerance;
  let omitted = 0, guarded = 0;
  const index = tolerance > 0 ? new EdgeIndex(doc.strokes, Math.max(1, Math.max(doc.width, doc.height) / 64)) : null;
  const strokes = doc.strokes.flatMap((stroke, si) => {
    const p = stroke.points;
    const box = p.reduce((b, q) => [Math.min(b[0], q.x), Math.min(b[1], q.y), Math.max(b[2], q.x), Math.max(b[3], q.y)],
      [Infinity, Infinity, -Infinity, -Infinity]);
    const span = Math.hypot(box[2] - box[0], box[3] - box[1]);
    const closed = !!stroke.closed || Math.hypot(p[0].x - p[p.length - 1].x, p[0].y - p[p.length - 1].y) < 1e-6;
    if (settings.minimumFeature > 0 && span < settings.minimumFeature && (!closed || settings.removeTinyLoops)) {
      omitted++; return [];
    }
    if (!tolerance || p.length <= 2) return [stroke];
    const keep = new Set([0, p.length - 1]);
    // Preserve style transitions and torus seams exactly. Geometric corners
    // are handled by RDP below: anchoring every sharp sampled turn would also
    // anchor high-frequency pointer jitter and make Simplify appear ineffective.
    for (let i = 1; i < p.length - 1; i++) {
      const a = p[i - 1], b = p[i], c = p[i + 1];
      if (a.color !== b.color || b.color !== c.color || a.opacity !== b.opacity || b.opacity !== c.opacity) keep.add(i);
      if (Math.floor(a.x / doc.width) !== Math.floor(c.x / doc.width) ||
          Math.floor(a.y / doc.height) !== Math.floor(c.y / doc.height)) keep.add(i);
    }
    const anchors = [...keep].sort((a, b) => a - b);
    const stack: [number, number][] = anchors.slice(1).map((b, i) => [anchors[i], b]);
    while (stack.length) {
      const [start, end] = stack.pop()!;
      if (end <= start + 1) continue;
      const a = p[start], b = p[end], dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy;
      let farthest = -1, distance = 0;
      let box = bounds(a, b);
      for (let i = start + 1; i < end; i++) {
        const q = p[i], t = d2 ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / d2)) : 0;
        const d = Math.hypot(q.x - a.x - t * dx, q.y - a.y - t * dy);
        if (d > distance) { distance = d; farthest = i; }
        box = [Math.min(box[0], q.x), Math.min(box[1], q.y), Math.max(box[2], q.x), Math.max(box[3], q.y)];
      }
      let split = farthest;
      if (distance <= tolerance && d2 > 1e-12) {
        const interferes = index!.query(box).some(id => {
          const e = index!.edges[id];
          if (e.stroke === si && e.index >= start - 1 && e.index <= end) return false;
          const eb = bounds(e.a, e.b), eps = 1e-9;
          return eb[2] > box[0] + eps && eb[0] < box[2] - eps &&
            eb[3] > box[1] + eps && eb[1] < box[3] - eps;
        });
        if (!interferes) continue;
        guarded++; split = Math.floor((start + end) / 2);
      }
      if (split <= start || split >= end) split = Math.floor((start + end) / 2);
      keep.add(split); stack.push([start, split], [split, end]);
    }
    return [{ ...stroke, points: [...keep].sort((a, b) => a - b).map(i => p[i]) }];
  });
  if (guarded) warnings.push('Some points were retained to protect nearby paths, intersections, or loops. Lower point counts are not always topology-safe.');
  if (omitted) warnings.push(`${omitted} paths were omitted by your explicit minimum-feature setting. The retained master is unchanged.`);
  return { strokes, warnings };
}
