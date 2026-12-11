import { mixLineColors } from '../line-colors';
import type { Segment } from '../geometry';
import { parseDrawingDocument, freshDrawingSettings, validateDrawingSettings } from './document';
import { splitPeriodicSegment } from './prepare';
import { ribbonCells } from './ribbon';
import type { DrawingDocument, RibbonSettings } from './types';

export type RailroadArtwork = {
  width: number; height: number; segments: Segment[]; warnings: string[]; sourcePoints: number;
};

const MAX_EDGES = 120_000;
const pointKey = (p: { x: number; y: number }) => `${Math.round(p.x * 1e7)},${Math.round(p.y * 1e7)}`;

/** Ribbon outlines and crossbars only: no intersections, face finding, or Conway operations. */
export function buildRailroadArtwork(input: DrawingDocument, ribbon: RibbonSettings): RailroadArtwork {
  const doc = parseDrawingDocument(JSON.stringify(input));
  const settings = validateDrawingSettings({ ...freshDrawingSettings(), ribbon }).ribbon;
  const edges = new Map<string, { segment: Segment; styles: Map<string, number> }>();
  const warnings = new Set<string>();
  for (const stroke of doc.strokes) {
    const result = ribbonCells(stroke, stroke, settings);
    result.warnings.forEach(w => warnings.add(w));
    for (const cell of result.cells) {
      for (let i = 0; i < cell.points.length; i++) {
        const { pieces } = splitPeriodicSegment(cell.points[i], cell.points[(i + 1) % cell.points.length], doc.width, doc.height);
        for (const piece of pieces) {
          const key = [pointKey(piece.a), pointKey(piece.b)].sort().join('|');
          const existing = edges.get(key);
          if (existing) existing.styles.set(cell.color, Math.max(existing.styles.get(cell.color) ?? 0, cell.opacity));
          else {
            if (edges.size >= MAX_EDGES) throw new Error(
              'Railroad artwork exceeds 120,000 visible edges. Use wider crossbar spacing or a less dense drawing. Original paths and the last completed picture are kept.');
            edges.set(key, { segment: { ...piece, color: cell.color, family: stroke.source },
              styles: new Map([[cell.color, cell.opacity]]) });
          }
        }
      }
    }
  }
  return { width: doc.width, height: doc.height,
    sourcePoints: doc.strokes.reduce((n, s) => n + s.points.length, 0),
    warnings: [...warnings],
    segments: [...edges.values()].map(({ segment, styles }) => ({
      ...segment, color: mixLineColors(styles.keys()),
      opacity: [...styles.values()].reduce((sum, v) => sum + v, 0) / styles.size,
    })) };
}

/** Shared by screen and export. The caller owns clearing; preserve its existing background. */
export function paintRailroadArtwork(ctx: CanvasRenderingContext2D, artwork: RailroadArtwork,
  options: { lineWidth: number; scale?: number; background?: string }) {
  const scale = options.scale ?? 1, { width, height } = artwork, lineWidth = options.lineWidth;
  if (!Number.isFinite(scale) || scale <= 0 || !Number.isFinite(lineWidth) || lineWidth <= 0)
    throw new Error('Railroad line width and export scale must be positive.');
  ctx.save();
  try {
    ctx.scale(scale, scale);
    ctx.beginPath(); ctx.rect(0, 0, width, height); ctx.clip();
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    if (options.background) { ctx.fillStyle = options.background; ctx.fillRect(0, 0, width, height); }
    ctx.lineWidth = lineWidth; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // One stroke per style avoids repeatedly darkening shared endpoints and crossbars.
    const groups = new Map<string, Segment[]>();
    for (const s of artwork.segments) {
      const key = `${s.color}|${s.opacity ?? 1}`;
      const group = groups.get(key);
      if (group) group.push(s); else groups.set(key, [s]);
    }
    const pad = lineWidth / 2;
    for (const segments of groups.values()) {
      ctx.strokeStyle = segments[0].color; ctx.globalAlpha = segments[0].opacity ?? 1; ctx.beginPath();
      for (const { a, b } of segments) {
        const xs = [0], ys = [0];
        if (Math.min(a.x, b.x) < pad) xs.push(width);
        if (Math.max(a.x, b.x) > width - pad) xs.push(-width);
        if (Math.min(a.y, b.y) < pad) ys.push(height);
        if (Math.max(a.y, b.y) > height - pad) ys.push(-height);
        for (const x of xs) for (const y of ys) {
          ctx.moveTo(a.x + x, a.y + y); ctx.lineTo(b.x + x, b.y + y);
        }
      }
      ctx.stroke();
    }
  } finally { ctx.restore(); }
}
