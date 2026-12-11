// Ratio Hunter — Paper.js geometry module (main thread only).
//
// The Web Worker produces candidate polygons as plain vertex arrays.
// This module uses Paper.js to:
//   1. Convert vertex arrays → Paper.js Path objects for boolean ops
//   2. Verify the rep-tile property with exact area checks
//   3. Score candidates more precisely than the worker's heuristic
//   4. Render polygons to a CanvasRenderingContext2D
//
// All functions that create Paper.js objects must be called AFTER
// initGeometry() has been called (once, on the main thread).

import paper from 'paper';
const { PaperScope } = paper;

export interface Vertex { x: number; y: number; }

// ---------------------------------------------------------------------------
// Typed shim for Paper.js PathItem-like objects returned by boolean ops.
// Paper.js boolean methods return PathItem which may be Path or CompoundPath.
// We only need .area, .remove(), and the boolean-op methods themselves.
// ---------------------------------------------------------------------------
interface PaperItem {
  readonly area: number;
  remove(): void;
  intersect(other: PaperItem, opts: { insert: boolean }): PaperItem;
  unite(other: PaperItem, opts: { insert: boolean }): PaperItem;
}

// Segment shape used when extracting vertices from a Path
interface PaperSegment {
  point: { x: number; y: number };
}

// ---------------------------------------------------------------------------
// Module-level Paper.js scope — one per app, lazily initialised
// ---------------------------------------------------------------------------
type PaperScopeInstance = InstanceType<typeof PaperScope>;
let _scope: PaperScopeInstance | null = null;
let _offscreen: HTMLCanvasElement | null = null;

/**
 * Initialise Paper.js with a tiny off-screen canvas.
 * Must be called once before any other function in this module.
 * Safe to call multiple times — subsequent calls are no-ops.
 */
export function initGeometry(): void {
  if (_scope) return;
  _offscreen = document.createElement('canvas');
  _offscreen.width = 2;
  _offscreen.height = 2;
  _scope = new PaperScope();
  _scope.setup(_offscreen);
}

/** Return the active PaperScope (throws if initGeometry not called). */
function scope(): PaperScopeInstance {
  if (!_scope) throw new Error('initGeometry() must be called first');
  return _scope;
}

// ---------------------------------------------------------------------------
// Conversion helpers
// ---------------------------------------------------------------------------

/** Convert a Vertex[] to a closed Paper.js Path, returned as PaperItem. */
function vertsToPaperItem(verts: Vertex[]): PaperItem {
  const s = scope();
  s.activate();
  const path = new s.Path();
  for (const v of verts) path.add(new s.Point(v.x, v.y));
  path.closePath();
  return path as unknown as PaperItem;
}

/** Extract Vertex[] from an object that has a `segments` array (i.e. Paper.js Path). */
function paperItemToVerts(item: PaperItem): Vertex[] {
  const segs = (item as unknown as { segments: PaperSegment[] }).segments;
  if (!segs) return [];
  return segs.map(seg => ({ x: seg.point.x, y: seg.point.y }));
}

// Re-export for callers that need the raw Paper path → verts conversion
export function paperPathToVerts(item: PaperItem): Vertex[] {
  return paperItemToVerts(item);
}

// ---------------------------------------------------------------------------
// Polygon transforms (return new Vertex[])
// ---------------------------------------------------------------------------

function centroid(verts: Vertex[]): Vertex {
  let sx = 0, sy = 0;
  for (const v of verts) { sx += v.x; sy += v.y; }
  return { x: sx / verts.length, y: sy / verts.length };
}

export function translatePoly(verts: Vertex[], dx: number, dy: number): Vertex[] {
  return verts.map(v => ({ x: v.x + dx, y: v.y + dy }));
}

export function scalePoly(verts: Vertex[], factor: number, about?: Vertex): Vertex[] {
  const c = about ?? centroid(verts);
  return verts.map(v => ({
    x: c.x + (v.x - c.x) * factor,
    y: c.y + (v.y - c.y) * factor,
  }));
}

export function rotatePoly(verts: Vertex[], angleDeg: number, about?: Vertex): Vertex[] {
  const c = about ?? centroid(verts);
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return verts.map(v => {
    const dx = v.x - c.x;
    const dy = v.y - c.y;
    return { x: c.x + dx * cos - dy * sin, y: c.y + dx * sin + dy * cos };
  });
}

// ---------------------------------------------------------------------------
// Boolean area helpers
// ---------------------------------------------------------------------------

/** Area of intersection of two Vertex[] polygons (via Paper.js). */
export function intersectionArea(a: Vertex[], b: Vertex[]): number {
  const pa = vertsToPaperItem(a);
  const pb = vertsToPaperItem(b);
  const inter = pa.intersect(pb, { insert: false });
  const area = Math.abs(inter.area);
  pa.remove(); pb.remove(); inter.remove();
  return area;
}

/** Area of union of two Vertex[] polygons (via Paper.js). */
export function unionArea(a: Vertex[], b: Vertex[]): number {
  const pa = vertsToPaperItem(a);
  const pb = vertsToPaperItem(b);
  const u = pa.unite(pb, { insert: false });
  const area = Math.abs(u.area);
  pa.remove(); pb.remove(); u.remove();
  return area;
}

/** Shoelace area of Vertex[] (no Paper.js needed). */
export function polyArea(verts: Vertex[]): number {
  let a = 0;
  const n = verts.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    a += verts[i].x * verts[j].y - verts[j].x * verts[i].y;
  }
  return Math.abs(a) * 0.5;
}

// ---------------------------------------------------------------------------
// Rep-tile verification
// ---------------------------------------------------------------------------

export interface RepTileResult {
  /** 0–1: how well the children cover the parent without overlap */
  coverScore: number;
  /** 0–1: how little the children overlap each other */
  overlapScore: number;
  /** Combined fitness 0–1 */
  fitness: number;
  /** Was the shape valid (non-degenerate, non-self-intersecting)? */
  valid: boolean;
}

/**
 * Test whether `parent` can be tiled by `n` copies of itself scaled by
 * `childScale`, each placed at one of the `placements` (rotation, translation).
 *
 * Returns a RepTileResult with scores in [0, 1].
 */
export function verifyRepTile(
  parent: Vertex[],
  childScale: number,
  placements: Array<{ angleDeg: number; dx: number; dy: number }>,
): RepTileResult {
  const parentArea = polyArea(parent);
  if (parentArea < 1e-6) return { coverScore: 0, overlapScore: 0, fitness: 0, valid: false };

  const children: Vertex[][] = placements.map(p => {
    let child = scalePoly(parent, childScale);
    child = rotatePoly(child, p.angleDeg);
    child = translatePoly(child, p.dx, p.dy);
    return child;
  });

  let unionPath = vertsToPaperItem(children[0]);
  for (let i = 1; i < children.length; i++) {
    const next = vertsToPaperItem(children[i]);
    const u = unionPath.unite(next, { insert: false });
    unionPath.remove();
    next.remove();
    unionPath = u;
  }
  const childrenUnionArea = Math.abs(unionPath.area);

  const parentPath = vertsToPaperItem(parent);
  const covered = parentPath.intersect(unionPath, { insert: false });
  const coveredArea = Math.abs(covered.area);

  unionPath.remove();
  parentPath.remove();
  covered.remove();

  const coverScore = Math.min(1, coveredArea / parentArea);
  const expectedUnion = parentArea;
  const overlapPenalty = Math.max(0, childrenUnionArea - expectedUnion) / expectedUnion;
  const overlapScore = Math.max(0, 1 - overlapPenalty);
  const fitness = coverScore * 0.6 + overlapScore * 0.4;
  return { coverScore, overlapScore, fitness, valid: true };
}

/**
 * Authoritative main-thread fitness score using Paper.js boolean ops.
 * Computes how well the supplied children cover the parent without overlap.
 * Used as the discovery gate — only called when worker heuristic passes.
 * Returns combined fitness 0–1 (cover×0.6 + overlapScore×0.4).
 */
export function computeBooleanFitness(parent: Vertex[], children: Vertex[][]): number {
  if (children.length === 0) return 0;
  const parentArea = polyArea(parent);
  if (parentArea < 1) return 0;

  try {
    let unionPath = vertsToPaperItem(children[0]);
    for (let i = 1; i < children.length; i++) {
      const next = vertsToPaperItem(children[i]);
      const u = unionPath.unite(next, { insert: false });
      unionPath.remove(); next.remove();
      unionPath = u;
    }
    const childrenUnionArea = Math.abs(unionPath.area);

    const parentPath = vertsToPaperItem(parent);
    const covered = parentPath.intersect(unionPath, { insert: false });
    const coveredArea = Math.abs(covered.area);
    unionPath.remove(); parentPath.remove(); covered.remove();

    const coverScore = Math.min(1, coveredArea / parentArea);
    const overlapPenalty = Math.max(0, childrenUnionArea - parentArea) / parentArea;
    const overlapScore = Math.max(0, 1 - overlapPenalty);
    return coverScore * 0.6 + overlapScore * 0.4;
  } catch {
    return 0;
  }
}

/**
 * Quick approximation: attempt 4-copy rep-tile using shape's own geometry.
 * Kept for backwards compatibility; prefer computeBooleanFitness with
 * actual childrenVerts from the worker trial when available.
 */
export function quickRepScore(parent: Vertex[]): number {
  const c = centroid(parent);
  const a = polyArea(parent);
  if (a < 1) return 0;
  const r = Math.sqrt(a / Math.PI) * 0.5;
  const offsets = [
    { dx: -r * 0.5, dy: -r * 0.5 },
    { dx:  r * 0.5, dy: -r * 0.5 },
    { dx: -r * 0.5, dy:  r * 0.5 },
    { dx:  r * 0.5, dy:  r * 0.5 },
  ];
  const placements = offsets.map((o, i) => ({
    angleDeg: i % 2 === 1 ? 180 : 0,
    dx: c.x + o.dx - c.x,
    dy: c.y + o.dy - c.y,
  }));
  try {
    return verifyRepTile(parent, 0.5, placements).fitness;
  } catch {
    return 0;
  }
}

// ---------------------------------------------------------------------------
// Canvas rendering
// ---------------------------------------------------------------------------

export interface RenderOptions {
  fillColor?: string;
  strokeColor?: string;
  strokeWidth?: number;
  alpha?: number;
}

/** Draw a Vertex[] polygon onto a CanvasRenderingContext2D (no Paper.js). */
export function renderPoly(
  ctx: CanvasRenderingContext2D,
  verts: Vertex[],
  opts: RenderOptions = {},
): void {
  if (verts.length < 3) return;
  const {
    fillColor = 'rgba(99,102,241,0.25)',
    strokeColor = 'rgba(165,180,252,0.8)',
    strokeWidth = 1.5,
    alpha = 1,
  } = opts;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.moveTo(verts[0].x, verts[0].y);
  for (let i = 1; i < verts.length; i++) ctx.lineTo(verts[i].x, verts[i].y);
  ctx.closePath();
  if (fillColor) { ctx.fillStyle = fillColor; ctx.fill(); }
  if (strokeColor) { ctx.strokeStyle = strokeColor; ctx.lineWidth = strokeWidth; ctx.stroke(); }
  ctx.restore();
}

/**
 * Render a shape scaled + centred into a given rectangle on a canvas.
 * Used for Hall of Fame thumbnail cards.
 */
export function renderPolyThumbnail(
  ctx: CanvasRenderingContext2D,
  verts: Vertex[],
  x: number, y: number, w: number, h: number,
  opts: RenderOptions = {},
): void {
  if (verts.length < 3) return;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const v of verts) {
    if (v.x < minX) minX = v.x; if (v.x > maxX) maxX = v.x;
    if (v.y < minY) minY = v.y; if (v.y > maxY) maxY = v.y;
  }
  const bw = maxX - minX, bh = maxY - minY;
  const pad = 8;
  const scale = Math.min((w - pad * 2) / (bw || 1), (h - pad * 2) / (bh || 1));
  const cx = x + w / 2 - (minX + bw / 2) * scale;
  const cy = y + h / 2 - (minY + bh / 2) * scale;
  const mapped: Vertex[] = verts.map(v => ({ x: cx + v.x * scale, y: cy + v.y * scale }));
  renderPoly(ctx, mapped, opts);
}

/**
 * Compute approximate child placements for a parent polygon.
 * Positions `n` scaled copies of the parent to approximate a rep-tile tiling.
 * Used for rendering the recursive parent+children visualisation.
 */
export function computeApproxChildren(parent: Vertex[], n = 4): Vertex[][] {
  const c = centroid(parent);
  const a = polyArea(parent);
  if (a < 1 || parent.length < 3) return [];
  const r = Math.sqrt(a / Math.PI) * 0.5;
  const childScale = 1 / Math.sqrt(n);
  const offsets = [
    { dx: -r * 0.5, dy: -r * 0.5 },
    { dx:  r * 0.5, dy: -r * 0.5 },
    { dx: -r * 0.5, dy:  r * 0.5 },
    { dx:  r * 0.5, dy:  r * 0.5 },
  ];
  return offsets.map((o, i) => {
    let child = scalePoly(parent, childScale);
    if (i % 2 === 1) child = rotatePoly(child, 180);
    const cc = centroid(child);
    return translatePoly(child, c.x + o.dx - cc.x, c.y + o.dy - cc.y);
  });
}

/**
 * Render a shape + its approximate recursive children at depth-based luminosity.
 * depth 0 = parent (full brightness), depth 1 = children (dimmer), depth 2 = grandchildren.
 */
export function renderRecursive(
  ctx: CanvasRenderingContext2D,
  parent: Vertex[],
  alpha: number,
  hue: number,
  maxDepth = 2,
): void {
  function draw(verts: Vertex[], depth: number, a: number): void {
    if (depth > maxDepth || verts.length < 3 || a < 0.01) return;
    const lightness = 55 + depth * 5;
    renderPoly(ctx, verts, {
      fillColor: `hsla(${hue},65%,${lightness}%,${(a * (depth === 0 ? 0.18 : 0.08)).toFixed(2)})`,
      strokeColor: `hsla(${hue},85%,${lightness + 15}%,${(a * (1 - depth * 0.3)).toFixed(2)})`,
      strokeWidth: Math.max(0.5, 1.5 - depth * 0.4),
      alpha: 1,
    });
    if (depth < maxDepth) {
      const children = computeApproxChildren(verts);
      for (const child of children) draw(child, depth + 1, a * 0.7);
    }
  }
  draw(parent, 0, alpha);
}

/** Dispose the Paper.js scope and off-screen canvas. Call on component unmount. */
export function disposeGeometry(): void {
  if (_scope) {
    try {
      // Remove all Paper.js project items to release memory
      for (const proj of _scope.projects) {
        try { proj.remove(); } catch { /* ignore */ }
      }
    } catch { /* ignore */ }
    _scope = null;
  }
  _offscreen = null;
}

/** Draw multiple polygons with fading alpha. Used by the flash viewport. */
export function renderFlash(
  ctx: CanvasRenderingContext2D,
  shapes: Array<{ verts: Vertex[]; score: number; age: number }>,
  maxAge: number,
): void {
  for (const s of shapes) {
    const alpha = Math.max(0, 1 - s.age / maxAge) * (0.3 + s.score * 0.7);
    const hue = Math.round(220 + s.score * 60);
    renderPoly(ctx, s.verts, {
      fillColor: `hsla(${hue},70%,60%,${(alpha * 0.3).toFixed(2)})`,
      strokeColor: `hsla(${hue},90%,75%,${alpha.toFixed(2)})`,
      strokeWidth: 1 + s.score * 1.5,
      alpha: 1,
    });
  }
}
