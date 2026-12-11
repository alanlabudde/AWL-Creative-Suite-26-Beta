/**
 * render.ts — Canvas 2D renderer for the Toroidal Voronoi Tiler.
 *
 * Key feature: filleted (rounded) polygon corners drawn with quadratic
 * Bézier arcs.  The fillet radius is automatically clamped per-vertex
 * so it never exceeds 45% of the shorter adjacent edge — guaranteeing the
 * arcs from neighbouring vertices never collide regardless of cell size.
 */

import type { Point, VoroPoly } from './lattice';

// ─── HSL ↔ hex color utilities ───────────────────────────────────────────────
function hexToHsl(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16);
  const r = ((n >> 16) & 0xff) / 255;
  const g = ((n >> 8)  & 0xff) / 255;
  const b = ( n        & 0xff) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if      (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (max === g) h = ((b - r) / d + 2) / 6;
  else                h = ((r - g) / d + 4) / 6;
  return [h * 360, s, l];
}

function hue2rgb(p: number, q: number, t: number): number {
  if (t < 0) t += 1; if (t > 1) t -= 1;
  if (t < 1/6) return p + (q - p) * 6 * t;
  if (t < 1/2) return q;
  if (t < 2/3) return p + (q - p) * (2/3 - t) * 6;
  return p;
}

function hslToHex(h: number, s: number, l: number): string {
  h = ((h % 360) + 360) % 360;
  const hN = h / 360;
  let r: number, g: number, b: number;
  if (s === 0) {
    r = g = b = l;
  } else {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue2rgb(p, q, hN + 1/3);
    g = hue2rgb(p, q, hN);
    b = hue2rgb(p, q, hN - 1/3);
  }
  const toHex = (v: number) => Math.round(v * 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Shift `hex` hue toward its complement by `depthIdx` steps of `shiftDeg`° each.
 * depthIdx is 0-based (level-1 polys → 0 shift, level-2 → shiftDeg°, etc.)
 * shiftDeg defaults to 18 (10% of 180°) to preserve legacy behaviour.
 */
export function shiftHueTowardComplement(hex: string, depthIdx: number, shiftDeg = 18): string {
  if (depthIdx === 0 || shiftDeg === 0) return hex;
  const [h, s, l] = hexToHsl(hex);
  return hslToHex(h + depthIdx * shiftDeg, s, l);
}

// ─── Public options ───────────────────────────────────────────────────────────
export interface RenderOptions {
  bgColor:                string;
  strokeColor:            string;
  strokeWidth:            number;
  fillColor:              string;
  fillOpacity:            number;   // 0 = transparent, 1 = opaque
  filletRadius:           number;   // 0 = sharp corners
  showSeeds:              boolean;  // draw level-1 seed centroids
  showVertices:           boolean;  // draw polygon corner points
  seeds:                  Point[];
  complementaryIncrement: boolean;  // shift hue per recursion level
  hueShiftPerLevel:       number;   // degrees to shift hue per depth step (default 18)
  polyDepths:             number[]; // parallel to polys[] — 1-based depth index (legacy fallback)
  allDepthPolys?:         VoroPoly[][];  // [d] = polys at depth d+1; when provided takes priority
  polyFills?:             string[];      // per-polygon fill hex colors (graph color mode)
}

// ─── Fillet polygon ───────────────────────────────────────────────────────────
/**
 * Trace a rounded-corner polygon path into `ctx`.
 *
 * Algorithm per vertex v[i]:
 *   – Incoming edge: prev → v[i], length lenIn.
 *   – Outgoing edge: v[i] → next, length lenOut.
 *   – Effective radius: min(filletR, lenIn*0.45, lenOut*0.45).
 *   – p1: point on incoming edge at distance r before v[i].
 *   – p2: point on outgoing edge at distance r after v[i].
 *   – Arc: quadraticCurveTo(v[i], p2) from p1.
 */
function traceFilletPoly(
  ctx: CanvasRenderingContext2D,
  poly: VoroPoly,
  filletR: number,
): void {
  const n = poly.length;
  if (n < 3) return;

  // Pre-compute edge lengths.
  const lens: number[] = poly.map((p, i) => {
    const q = poly[(i + 1) % n];
    return Math.hypot(q[0] - p[0], q[1] - p[1]);
  });

  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const prev = poly[(i + n - 1) % n];
    const curr = poly[i];
    const next = poly[(i + 1) % n];
    const lenIn  = lens[(i + n - 1) % n]; // length of edge prev→curr
    const lenOut = lens[i];                // length of edge curr→next

    const r = (filletR > 0)
      ? Math.min(filletR, lenIn * 0.45, lenOut * 0.45)
      : 0;

    // p1: on incoming edge, distance r from curr.
    const p1: Point = [
      curr[0] - (curr[0] - prev[0]) / Math.max(lenIn, 1e-9) * r,
      curr[1] - (curr[1] - prev[1]) / Math.max(lenIn, 1e-9) * r,
    ];
    // p2: on outgoing edge, distance r from curr.
    const p2: Point = [
      curr[0] + (next[0] - curr[0]) / Math.max(lenOut, 1e-9) * r,
      curr[1] + (next[1] - curr[1]) / Math.max(lenOut, 1e-9) * r,
    ];

    if (i === 0) ctx.moveTo(p1[0], p1[1]);
    else         ctx.lineTo(p1[0], p1[1]);

    if (r > 0.3) {
      ctx.quadraticCurveTo(curr[0], curr[1], p2[0], p2[1]);
    } else {
      ctx.lineTo(curr[0], curr[1]);
      ctx.lineTo(p2[0], p2[1]);
    }
  }
  ctx.closePath();
}

// ─── Main render entry point ──────────────────────────────────────────────────
export function renderVoronoi(
  ctx: CanvasRenderingContext2D,
  polys: VoroPoly[],
  w: number,
  h: number,
  opts: RenderOptions,
): void {
  // Background.
  ctx.fillStyle = opts.bgColor;
  ctx.fillRect(0, 0, w, h);

  // When allDepthPolys is provided use it (correct multi-level rendering).
  // Fall back to legacy polyDepths grouping if allDepthPolys is absent.
  const useAllDepths   = opts.complementaryIncrement && !!opts.allDepthPolys?.length;
  const useDepthGroups = opts.complementaryIncrement && !useAllDepths && opts.polyDepths.length === polys.length;

  // Cell fills (if any).
  if (opts.fillOpacity > 0) {
    ctx.globalAlpha = opts.fillOpacity;
    if (opts.polyFills && opts.polyFills.length === polys.length) {
      // Graph-color mode: each polygon gets its own fill color.
      for (let i = 0; i < polys.length; i++) {
        if (polys[i].length < 3) continue;
        ctx.fillStyle = opts.polyFills[i];
        traceFilletPoly(ctx, polys[i], opts.filletRadius);
        ctx.fill();
      }
    } else if (useAllDepths) {
      for (let d = opts.allDepthPolys!.length - 1; d >= 0; d--) {
        ctx.fillStyle = shiftHueTowardComplement(opts.fillColor, d, opts.hueShiftPerLevel);
        for (const poly of opts.allDepthPolys![d]) {
          if (poly.length < 3) continue;
          traceFilletPoly(ctx, poly, opts.filletRadius);
          ctx.fill();
        }
      }
    } else if (useDepthGroups) {
      const groups = new Map<number, number[]>();
      opts.polyDepths.forEach((d, i) => { if (!groups.has(d)) groups.set(d, []); groups.get(d)!.push(i); });
      groups.forEach((idxs, d) => {
        ctx.fillStyle = shiftHueTowardComplement(opts.fillColor, d - 1, opts.hueShiftPerLevel);
        for (const i of idxs) {
          if (polys[i].length < 3) continue;
          traceFilletPoly(ctx, polys[i], opts.filletRadius);
          ctx.fill();
        }
      });
    } else {
      ctx.fillStyle = opts.fillColor;
      for (const poly of polys) {
        if (poly.length < 3) continue;
        traceFilletPoly(ctx, poly, opts.filletRadius);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  // Cell strokes.
  if (opts.strokeWidth > 0) {
    ctx.lineWidth = opts.strokeWidth;
    ctx.lineJoin  = 'round';
    if (useAllDepths) {
      for (let d = opts.allDepthPolys!.length - 1; d >= 0; d--) {
        ctx.strokeStyle = shiftHueTowardComplement(opts.strokeColor, d, opts.hueShiftPerLevel);
        for (const poly of opts.allDepthPolys![d]) {
          if (poly.length < 3) continue;
          traceFilletPoly(ctx, poly, opts.filletRadius);
          ctx.stroke();
        }
      }
    } else if (useDepthGroups) {
      const groups = new Map<number, number[]>();
      opts.polyDepths.forEach((d, i) => { if (!groups.has(d)) groups.set(d, []); groups.get(d)!.push(i); });
      groups.forEach((idxs, d) => {
        ctx.strokeStyle = shiftHueTowardComplement(opts.strokeColor, d - 1, opts.hueShiftPerLevel);
        for (const i of idxs) {
          if (polys[i].length < 3) continue;
          traceFilletPoly(ctx, polys[i], opts.filletRadius);
          ctx.stroke();
        }
      });
    } else {
      ctx.strokeStyle = opts.strokeColor;
      for (const poly of polys) {
        if (poly.length < 3) continue;
        traceFilletPoly(ctx, poly, opts.filletRadius);
        ctx.stroke();
      }
    }
  }

  // Optional: seed centroids (amber dots).
  if (opts.showSeeds && opts.seeds.length > 0) {
    const sr = Math.max(2.5, opts.strokeWidth * 2.2);
    ctx.fillStyle = '#fbbf24';
    for (const [x, y] of opts.seeds) {
      ctx.beginPath();
      ctx.arc(x, y, sr, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Optional: polygon vertices (faint white dots).
  if (opts.showVertices) {
    const vr = Math.max(1.2, opts.strokeWidth * 1.4);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    for (const poly of polys) {
      for (const [x, y] of poly) {
        ctx.beginPath();
        ctx.arc(x, y, vr, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}
