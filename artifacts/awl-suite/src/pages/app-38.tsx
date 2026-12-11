import React, { useState, useEffect, useRef, useCallback } from "react";
import { Delaunay } from "d3-delaunay";
import { Link } from "wouter";
import { ArrowLeft, Upload, Download, Sliders, RefreshCw, Grid as GridIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  Dialog, DialogContent, DialogHeader,
  DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { useInsider } from "@/hooks/useInsider";
import { useDelayware } from "@/hooks/useDelayware";

// ─── Box blur on 0-1 height values ───────────────────────────────────────────
function applyBoxBlur(heights: Float32Array, gridSize: number, radius: number): Float32Array {
  if (radius === 0) return heights;
  let src = new Float32Array(heights);
  for (let pass = 0; pass < radius; pass++) {
    const dst = new Float32Array(gridSize * gridSize);
    for (let gy = 0; gy < gridSize; gy++) {
      for (let gx = 0; gx < gridSize; gx++) {
        let sum = 0, count = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = gx + dx, ny = gy + dy;
            if (nx >= 0 && nx < gridSize && ny >= 0 && ny < gridSize) {
              sum += src[ny * gridSize + nx]; count++;
            }
          }
        }
        dst[gy * gridSize + gx] = sum / count;
      }
    }
    src = dst;
  }
  return src;
}

// ─── Anti-plateau: morphological erosion — softens cliff edges for drawing ────
// Runs AFTER lighting so normals are unaffected (no colour shift).
// Passes scale with gridSize/64 so shoulder width is resolution-independent.
function erodeHeights(heights: Float32Array, gridSize: number, strength: number): Float32Array {
  if (strength <= 0) return heights;
  const passes = Math.max(1, Math.round(gridSize / 64));
  let src = new Float32Array(heights);
  for (let p = 0; p < passes; p++) {
    const dst = new Float32Array(gridSize * gridSize);
    for (let gy = 0; gy < gridSize; gy++) {
      for (let gx = 0; gx < gridSize; gx++) {
        const i  = gy * gridSize + gx;
        const n  = gy > 0          ? src[(gy-1)*gridSize+gx] : src[i];
        const s  = gy < gridSize-1 ? src[(gy+1)*gridSize+gx] : src[i];
        const w  = gx > 0          ? src[gy*gridSize+(gx-1)] : src[i];
        const e  = gx < gridSize-1 ? src[gy*gridSize+(gx+1)] : src[i];
        // Include self so valley bottoms never rise
        const minN = Math.min(src[i], n, s, w, e);
        dst[i] = src[i] + (minN - src[i]) * strength;
      }
    }
    src = dst;
  }
  return src;
}

// ─── Coarse-smooth: downsample → 64×64 → bilinear upsample → lerp blend ──────
// Replicates the "max blur at grid=64" hill-rounding at any grid resolution.
// At GRID=64 the result is identical to the input (1:1 scale, no change).
function smoothHeightsCoarse(heights: Float32Array, gridSize: number): Float32Array {
  const COARSE = 64;
  // Downsample: box-average GRID×GRID → COARSE×COARSE
  const coarse = new Float32Array(COARSE * COARSE);
  const step = gridSize / COARSE;
  for (let cy = 0; cy < COARSE; cy++) {
    for (let cx = 0; cx < COARSE; cx++) {
      let sum = 0, count = 0;
      const y0 = Math.floor(cy * step), y1 = Math.min(gridSize, Math.ceil((cy + 1) * step));
      const x0 = Math.floor(cx * step), x1 = Math.min(gridSize, Math.ceil((cx + 1) * step));
      for (let gy = y0; gy < y1; gy++)
        for (let gx = x0; gx < x1; gx++) { sum += heights[gy * gridSize + gx]; count++; }
      coarse[cy * COARSE + cx] = count > 0 ? sum / count : 0;
    }
  }
  // Upsample: bilinear COARSE×COARSE → GRID×GRID
  const out = new Float32Array(gridSize * gridSize);
  for (let gy = 0; gy < gridSize; gy++) {
    for (let gx = 0; gx < gridSize; gx++) {
      const fx = (gx + 0.5) * COARSE / gridSize - 0.5;
      const fy = (gy + 0.5) * COARSE / gridSize - 0.5;
      const cx0 = Math.max(0, Math.floor(fx)), cx1 = Math.min(COARSE - 1, cx0 + 1);
      const cy0 = Math.max(0, Math.floor(fy)), cy1 = Math.min(COARSE - 1, cy0 + 1);
      const tx = fx - Math.floor(fx), ty = fy - Math.floor(fy);
      out[gy * gridSize + gx] =
        coarse[cy0 * COARSE + cx0] * (1 - tx) * (1 - ty) +
        coarse[cy0 * COARSE + cx1] *      tx  * (1 - ty) +
        coarse[cy1 * COARSE + cx0] * (1 - tx) *      ty  +
        coarse[cy1 * COARSE + cx1] *      tx  *      ty;
    }
  }
  return out;
}

// ─── Curved wireframe grid — silhouette-fill + painter's sort ────────────────
// Each cell: (1) fill its parallelogram slab with bgColor → occludes everything
// behind it, (2) draw the Catmull-Rom top-edge curve on top.
// Painter's sort (back→front by gx+gy) means front slabs bury back curves.
// Same technique as voxel mode — polygon fill is what provides real occlusion.
function drawCurvedGrid(
  offCtx: CanvasRenderingContext2D,
  drawH: Float32Array,
  GRID: number,
  tw: number,
  cosA: number,
  sinA: number,
  cx_off: number,
  cy_off: number,
  brightness: Float32Array,
  options: { lineWidth: number; baseColor: [number,number,number]; opacity: number; bgColor: string; depthCorrect: boolean; stride: number; colOn: boolean; colStride: number; colLineW: number; contour?: { on: boolean; drawH: Float32Array; maxPx: number; levels: number; lineWMult: number; getColor: (l:number,n:number)=>string; opacity: number } }
): void {
  offCtx.save();
  offCtx.globalAlpha = options.opacity;
  offCtx.lineWidth   = options.lineWidth;
  offCtx.lineCap     = 'round';
  offCtx.lineJoin    = 'round';

  // Project (gx, gy) → screen [sx, sy], clamped to valid height index
  const proj = (gx: number, gy: number): [number, number] => {
    const cgx = Math.min(Math.max(gx, 0), GRID);
    const cgy = Math.min(Math.max(gy, 0), GRID);
    const h   = drawH[Math.min(cgy, GRID-1)*GRID + Math.min(cgx, GRID-1)];
    return [cx_off + cgx*tw - cgy*tw*cosA, cy_off + cgy*tw*sinA - h];
  };

  // Build cell list: gy=0..GRID-1 get slab fill + curve; gy=GRID = bottom boundary curve only
  const cells: [number, number][] = [];
  for (let gy = 0; gy <= GRID; gy++)
    for (let gx = 0; gx < GRID; gx++)
      cells.push([gx, gy]);
  // Stable back-to-front sort
  cells.sort((a, b) => (a[0]+a[1]) - (b[0]+b[1]) || a[0] - b[0]);

  for (const [gx, gy] of cells) {
    // Catmull-Rom control points along the row
    const [px, py] = proj(gx-1, gy);
    const [x0, y0] = proj(gx,   gy);
    const [x1, y1] = proj(gx+1, gy);
    const [nx, ny] = proj(gx+2, gy);
    const cp1x = x0+(x1-px)/6, cp1y = y0+(y1-py)/6;
    const cp2x = x1-(nx-x0)/6, cp2y = y1-(ny-y0)/6;

    // ── Slab fill (occluder) — skipped when depth-correct is off (see-through) ─
    if (options.depthCorrect && gy < GRID) {
      const [blx, bly] = proj(gx,   gy+1);
      const [brx, bry] = proj(gx+1, gy+1);
      offCtx.beginPath();
      offCtx.moveTo(x0, y0);
      offCtx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, x1, y1); // curved top edge
      offCtx.lineTo(brx, bry);   // TR → BR
      offCtx.lineTo(blx, bly);   // BR → BL
      offCtx.closePath();        // BL → TL
      offCtx.fillStyle = options.bgColor;
      offCtx.fill();
    }

    // ── Curve stroke (visible line, respects row stride) ──────────────────
    if (gy % Math.max(1, options.stride) === 0) {
      const bright = brightness[Math.min(gy, GRID-1)*GRID + Math.min(gx, GRID-1)];
      const r = Math.round(options.baseColor[0]*bright);
      const g = Math.round(options.baseColor[1]*bright);
      const b = Math.round(options.baseColor[2]*bright);
      offCtx.strokeStyle = `rgb(${r},${g},${b})`;
      offCtx.beginPath();
      offCtx.moveTo(x0, y0);
      offCtx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, x1, y1);
      offCtx.stroke();
    }

    // ── Column curve (runs down-slope, gated by column stride) ────────────
    if (options.colOn && gy < GRID && gx % Math.max(1, options.colStride) === 0) {
      const [cpx]  = proj(gx, gy-1);
      const [,cpy] = proj(gx, gy-1);
      const [cx0, cy0] = proj(gx, gy);
      const [cx1, cy1] = proj(gx, gy+1);
      const [cnx, cny] = proj(gx, gy+2);
      const ccp1x = cx0+(cx1-cpx)/6, ccp1y = cy0+(cy1-cpy)/6;
      const ccp2x = cx1-(cnx-cx0)/6, ccp2y = cy1-(cny-cy0)/6;
      const bright = brightness[Math.min(gy, GRID-1)*GRID + Math.min(gx, GRID-1)];
      const cr = Math.round(options.baseColor[0]*bright);
      const cg = Math.round(options.baseColor[1]*bright);
      const cb = Math.round(options.baseColor[2]*bright);
      const prevLwC = offCtx.lineWidth;
      offCtx.lineWidth   = options.colLineW > 0 ? options.colLineW : options.lineWidth;
      offCtx.strokeStyle = `rgb(${cr},${cg},${cb})`;
      offCtx.beginPath();
      offCtx.moveTo(cx0, cy0);
      offCtx.bezierCurveTo(ccp1x, ccp1y, ccp2x, ccp2y, cx1, cy1);
      offCtx.stroke();
      offCtx.lineWidth = prevLwC;
    }

    // ── Per-cell depth-correct contour ───────────────────────────────────
    if (options.contour?.on && gy < GRID - 1 && gx < GRID - 1) {
      const co = options.contour;
      const step = co.maxPx / (co.levels + 1);
      const h00=co.drawH[gy*GRID+gx],     h10=co.drawH[gy*GRID+(gx+1)];
      const h01=co.drawH[(gy+1)*GRID+gx], h11=co.drawH[(gy+1)*GRID+(gx+1)];
      const prevAlpha = offCtx.globalAlpha;
      const prevLw    = offCtx.lineWidth;
      offCtx.globalAlpha = co.opacity;
      offCtx.lineWidth   = Math.max(0.5, tw * 0.04) * co.lineWMult;
      offCtx.lineCap     = 'round';
      const p1c={x:0,y:0}, p2c={x:0,y:0}, ph1c={val:0}, ph2c={val:0};
      for (let l = 1; l <= co.levels; l++) {
        const t = l * step;
        let ci = (h00>=t?1:0)|(h10>=t?2:0)|(h11>=t?4:0)|(h01>=t?8:0);
        if (ci===0||ci===15) continue;
        if (ci===5||ci===10){ const cM=(h00+h10+h01+h11)*0.25; ci=ci===5?(cM>=t?10:5):(cM>=t?5:10); }
        const edges = MS_TABLE[ci];
        if (!edges.length) continue;
        offCtx.strokeStyle = co.getColor(l, co.levels);
        offCtx.beginPath();
        for (let ei=0; ei<edges.length; ei+=2){
          msEdgePt(edges[ei],   gx,gy,h00,h10,h01,h11,t,p1c,ph1c);
          msEdgePt(edges[ei+1], gx,gy,h00,h10,h01,h11,t,p2c,ph2c);
          offCtx.moveTo(cx_off+p1c.x*tw-p1c.y*tw*cosA, cy_off+p1c.y*tw*sinA-ph1c.val);
          offCtx.lineTo(cx_off+p2c.x*tw-p2c.y*tw*cosA, cy_off+p2c.y*tw*sinA-ph2c.val);
        }
        offCtx.stroke();
      }
      offCtx.globalAlpha = prevAlpha;
      offCtx.lineWidth   = prevLw;
    }
  }
  offCtx.restore();
}

// ─── Contour palette: 5 algorithmic presets ──────────────────────────────────
type ContourPalette = 'grayscale' | 'primary' | 'organic' | 'rainbow' | 'random' | 'zebra';
function getContourColor(l: number, numLevels: number, palette: ContourPalette): string {
  const t = numLevels <= 1 ? 0 : (l - 1) / (numLevels - 1);
  switch (palette) {
    case 'grayscale': {
      const L = Math.round(15 + t * 75);
      return `hsl(0,0%,${L}%)`;
    }
    case 'primary': {
      const hues = [0, 50, 220, 360];
      const seg  = t * 3;
      const si   = Math.min(Math.floor(seg), 2);
      const h    = hues[si] + (hues[si+1] - hues[si]) * (seg - si);
      return `hsl(${Math.round(h)},85%,55%)`;
    }
    case 'organic': {
      const hues = [15, 45, 100, 210];
      const seg  = t * (hues.length - 1);
      const si   = Math.min(Math.floor(seg), hues.length - 2);
      const h    = hues[si] + (hues[si+1] - hues[si]) * (seg - si);
      const sat  = Math.round(40 + (1 - Math.abs(t - 0.5) * 2) * 20);
      const lit  = Math.round(50 + t * 22);
      return `hsl(${Math.round(h)},${sat}%,${lit}%)`;
    }
    case 'rainbow': {
      return `hsl(${Math.round(t * 300)},90%,60%)`;
    }
    case 'random': {
      const h = Math.abs(Math.sin(l * 127.1 + 311.7) * 43758.5453) % 1;
      const s = Math.abs(Math.sin(l * 311.7 + 127.1) * 43758.5453) % 1;
      return `hsl(${Math.round(h*360)},${Math.round(55+s*30)}%,60%)`;
    }
    case 'zebra': {
      return l % 2 === 1 ? '#000000' : '#ffffff';
    }
  }
}

// ─── Marching-squares edge interpolation (shared by contour + curved depth pass) ─
function msEdgePt(
  edge: number, gx: number, gy: number,
  h00: number, h10: number, h01: number, h11: number, t: number,
  oFg: {x:number;y:number}, oH: {val:number}
): void {
  let fx=gx,fy=gy,fx2=gx,fy2=gy,v1=0,v2=0;
  if      (edge===0){fx2=gx+1;v1=h00;v2=h10;}
  else if (edge===1){fx=gx+1;fx2=gx+1;fy2=gy+1;v1=h10;v2=h11;}
  else if (edge===2){fy=gy+1;fx2=gx+1;fy2=gy+1;v1=h01;v2=h11;}
  else              {fy2=gy+1;v1=h00;v2=h01;}
  const d=v2-v1;
  const k=Math.min(1,Math.max(0,Math.abs(d)>0.0001?(t-v1)/d:0.5));
  oFg.x=fx+(fx2-fx)*k; oFg.y=fy+(fy2-fy)*k; oH.val=v1+(v2-v1)*k;
}

// ─── Marching-squares contour lines ──────────────────────────────────────────
const MS_TABLE: number[][] = [
  [],       [3,0],    [0,1],    [3,1],
  [1,2],    [3,0,1,2],[0,2],    [3,2],
  [2,3],    [2,0],    [0,1,2,3],[2,1],
  [1,3],    [1,0],    [0,3],    []
];
function drawContourLines(
  offCtx: CanvasRenderingContext2D,
  drawH: Float32Array,
  GRID: number,
  tw: number,
  cosA: number,
  sinA: number,
  cx_off: number,
  cy_off: number,
  maxPx: number,
  options: { numLevels: number; lineWidth: number; getColor: (l:number,n:number)=>string; opacity: number }
): void {
  offCtx.save();
  offCtx.globalAlpha = options.opacity;
  offCtx.lineWidth   = options.lineWidth;
  offCtx.lineCap     = 'round';

  const numLevels = options.numLevels || 10;
  const step = maxPx / (numLevels + 1);

  const p1={x:0,y:0},p2={x:0,y:0},ph1={val:0},ph2={val:0};

  // One path per level so each gets its own colour
  for (let l = 1; l <= numLevels; l++) {
    const t = l * step;
    offCtx.strokeStyle = options.getColor(l, numLevels);
    offCtx.beginPath();
    for (let gy = 0; gy < GRID-1; gy++) {
      for (let gx = 0; gx < GRID-1; gx++) {
        const h00=drawH[gy*GRID+gx], h10=drawH[gy*GRID+(gx+1)];
        const h01=drawH[(gy+1)*GRID+gx], h11=drawH[(gy+1)*GRID+(gx+1)];
        let ci=(h00>=t?1:0)|(h10>=t?2:0)|(h11>=t?4:0)|(h01>=t?8:0);
        if (ci===0||ci===15) continue;
        if (ci===5||ci===10) {
          const cH=(h00+h10+h01+h11)*0.25;
          ci = ci===5 ? (cH>=t?10:5) : (cH>=t?5:10);
        }
        const edges=MS_TABLE[ci];
        for (let i=0;i<edges.length;i+=2){
          msEdgePt(edges[i],  gx,gy,h00,h10,h01,h11,t,p1,ph1);
          msEdgePt(edges[i+1],gx,gy,h00,h10,h01,h11,t,p2,ph2);
          offCtx.moveTo(cx_off+p1.x*tw-p1.y*tw*cosA,cy_off+p1.y*tw*sinA-ph1.val);
          offCtx.lineTo(cx_off+p2.x*tw-p2.y*tw*cosA,cy_off+p2.y*tw*sinA-ph2.val);
        }
      }
    }
    offCtx.stroke();
  }
  offCtx.restore();
}

// ─── Delaunay organic mesh (d3-delaunay) ─────────────────────────────────────
function drawDelaunayMesh(
  offCtx: CanvasRenderingContext2D,
  drawH: Float32Array,
  rArr: Uint8ClampedArray, gArr: Uint8ClampedArray, bArr: Uint8ClampedArray,
  GRID: number, tw: number, cosA: number, sinA: number, cx_off: number, cy_off: number,
  options: { showFill: boolean; showWire: boolean; lineWidth: number; opacity: number }
): void {
  offCtx.save();
  offCtx.globalAlpha = options.opacity;
  offCtx.lineWidth   = options.lineWidth;
  offCtx.lineJoin    = 'round';

  const n = GRID * GRID;
  const pts = new Float64Array(n * 2);
  for (let gy = 0; gy < GRID; gy++)
    for (let gx = 0; gx < GRID; gx++) {
      const i = gy * GRID + gx;
      pts[i*2]   = cx_off + gx*tw - gy*tw*cosA;
      pts[i*2+1] = cy_off + gy*tw*sinA - drawH[i];
    }

  // Use new Delaunay(flatArray) — the from({length},cb) form receives undefined elements
  const delaunay = new Delaunay(pts);
  const tris = delaunay.triangles;

  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t], b = tris[t+1], c = tris[t+2];
    offCtx.beginPath();
    offCtx.moveTo(pts[a*2], pts[a*2+1]);
    offCtx.lineTo(pts[b*2], pts[b*2+1]);
    offCtx.lineTo(pts[c*2], pts[c*2+1]);
    offCtx.closePath();
    if (options.showFill) {
      offCtx.fillStyle = `rgb(${rArr[a]},${gArr[a]},${bArr[a]})`;
      offCtx.fill();
    }
    if (options.showWire) {
      // Proportional darkening — avoids crushing near-black cells to pure black
      offCtx.strokeStyle = `rgb(${Math.round(rArr[a]*.55)},${Math.round(gArr[a]*.55)},${Math.round(bArr[a]*.55)})`;
      offCtx.stroke();
    }
  }
  offCtx.restore();
}

// ─── Voronoi cells (d3-delaunay) ─────────────────────────────────────────────
function drawVoronoiCells(
  offCtx: CanvasRenderingContext2D,
  drawH: Float32Array,
  rArr: Uint8ClampedArray, gArr: Uint8ClampedArray, bArr: Uint8ClampedArray,
  GRID: number, tw: number, cosA: number, sinA: number, cx_off: number, cy_off: number,
  offW: number, offH: number,
  options: { showFill: boolean; showWire: boolean; lineWidth: number; opacity: number }
): void {
  offCtx.save();
  offCtx.globalAlpha = options.opacity;
  offCtx.lineWidth   = options.lineWidth;
  offCtx.lineJoin    = 'round';

  const n = GRID * GRID;
  const pts = new Float64Array(n * 2);
  for (let gy = 0; gy < GRID; gy++)
    for (let gx = 0; gx < GRID; gx++) {
      const i = gy * GRID + gx;
      pts[i*2]   = cx_off + gx*tw - gy*tw*cosA;
      pts[i*2+1] = cy_off + gy*tw*sinA - drawH[i];
    }

  const delaunay = new Delaunay(pts);
  const voronoi  = delaunay.voronoi([0, 0, offW, offH]);

  for (let i = 0; i < n; i++) {
    const poly = voronoi.cellPolygon(i);
    if (!poly) continue;
    offCtx.beginPath();
    // cellPolygon returns [[x,y],[x,y],...] pairs — NOT a flat array
    for (let j = 0; j < poly.length; j++) {
      const pt = poly[j] as unknown as [number, number];
      j === 0 ? offCtx.moveTo(pt[0], pt[1]) : offCtx.lineTo(pt[0], pt[1]);
    }
    offCtx.closePath();
    if (options.showFill) {
      offCtx.fillStyle = `rgb(${rArr[i]},${gArr[i]},${bArr[i]})`;
      offCtx.fill();
    }
    if (options.showWire) {
      offCtx.strokeStyle = `rgb(${Math.max(0,rArr[i]-40)},${Math.max(0,gArr[i]-40)},${Math.max(0,bArr[i]-40)})`;
      offCtx.stroke();
    }
  }
  offCtx.restore();
}

// ─── Quantize heights to N discrete steps ────────────────────────────────────
function quantizeHeights(heights: Float32Array, levels: number): Float32Array {
  if (levels <= 1) return heights;
  const out = new Float32Array(heights.length);
  for (let i = 0; i < heights.length; i++)
    out[i] = Math.round(heights[i] * levels) / levels;
  return out;
}

// ─── Unsharp mask on an HTML canvas (modifies in-place) ──────────────────────
// amount: 0.5=light 1=medium 1.5=strong 2=ultra
function applyUnsharpMask(canvas: HTMLCanvasElement, amount: number): void {
  const ctx2 = canvas.getContext("2d")!;
  const W = canvas.width, H = canvas.height;
  const imgData = ctx2.getImageData(0, 0, W, H);
  const src = imgData.data;
  const tmp = new Uint8ClampedArray(src.length);   // horizontal blur pass
  const blr = new Uint8ClampedArray(src.length);   // vertical blur pass

  // Separable 3-tap box blur — O(n) per axis, GPU-like speed in JS
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let r = 0, g = 0, b = 0, cnt = 0;
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        if (nx >= 0 && nx < W) {
          const i = (y * W + nx) * 4;
          r += src[i]; g += src[i+1]; b += src[i+2]; cnt++;
        }
      }
      const i = (y * W + x) * 4;
      tmp[i] = r/cnt; tmp[i+1] = g/cnt; tmp[i+2] = b/cnt; tmp[i+3] = src[i+3];
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let r = 0, g = 0, b = 0, cnt = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny >= 0 && ny < H) {
          const i = (ny * W + x) * 4;
          r += tmp[i]; g += tmp[i+1]; b += tmp[i+2]; cnt++;
        }
      }
      const i = (y * W + x) * 4;
      blr[i] = r/cnt; blr[i+1] = g/cnt; blr[i+2] = b/cnt; blr[i+3] = src[i+3];
    }
  }

  // Unsharp mask: out = clamp(orig + amount × (orig − blurred))
  const out = new Uint8ClampedArray(src.length);
  for (let i = 0; i < src.length; i += 4) {
    out[i]   = Math.max(0, Math.min(255, src[i]   + amount * (src[i]   - blr[i])));
    out[i+1] = Math.max(0, Math.min(255, src[i+1] + amount * (src[i+1] - blr[i+1])));
    out[i+2] = Math.max(0, Math.min(255, src[i+2] + amount * (src[i+2] - blr[i+2])));
    out[i+3] = src[i+3];
  }
  ctx2.putImageData(new ImageData(out, W, H), 0, 0);
}

// ─── Compute tiling snap: smallest k where k×cosA ≈ integer ─────────────────
// maxK=2 (default): fast, k=1–2. maxK=7: fine-tune mode, better for 30°/45°.
// At 60° cosA=0.5 → k=2 exact. At 90° cosA=0 → k=1 exact.
function computeSnap(cosA: number, maxK = 2): { k: number; label: string } {
  let bestK = 1, bestErr = 1;
  for (let k = 1; k <= maxK; k++) {
    const prod = k * cosA;
    const frac = prod - Math.floor(prod);
    const err  = Math.min(frac, 1 - frac);
    if (err < bestErr) { bestErr = err; bestK = k; }
  }
  const pct = Math.round((1 - bestErr * 2) * 100);
  const label = pct >= 98
    ? `✓ perfect (${bestK} row${bestK > 1 ? "s" : ""})`
    : `~${pct}% (${bestK} row${bestK > 1 ? "s" : ""})`;
  return { k: bestK, label };
}

/**
 * Converts an oblique parallelogram canvas into a seamlessly tileable
 * rectangle. Wraps pixels +depthOffset horizontally (mod tileW) so the
 * left and right edges join seamlessly when the tile repeats.
 */
function convertToTile(
  sourceCanvas: HTMLCanvasElement,
  GRID: number,
  tileWidth: number,
  depthAngle: number,
  aspectRatio?: number
): HTMLCanvasElement {
  const rad = (depthAngle * Math.PI) / 180;
  const terrainWidth = GRID * tileWidth;
  let terrainHeight = Math.round(terrainWidth * Math.sin(rad));
  let depthOffset   = Math.round(terrainWidth * Math.cos(rad));
  let tileW = Math.round(terrainWidth);
  let tileH = Math.round(terrainHeight);

  if (aspectRatio && aspectRatio > 0) {
    const currentRatio = tileW / tileH;
    if (Math.abs(currentRatio - aspectRatio) > 0.001) {
      const area = tileW * tileH;
      tileH = Math.round(Math.sqrt(area / aspectRatio));
      tileW = Math.round(tileH * aspectRatio);
    }
  }

  const MAX_DIM = 4096;
  if (tileW > MAX_DIM || tileH > MAX_DIM) {
    console.warn(`Tile dimensions (${tileW}×${tileH}) exceeded 4096px. Clamping.`);
    tileW = Math.min(tileW, MAX_DIM);
    tileH = Math.min(tileH, MAX_DIM);
  }

  const outCanvas = document.createElement("canvas");
  outCanvas.width = tileW; outCanvas.height = tileH;
  const outCtx = outCanvas.getContext("2d");
  if (!outCtx) return outCanvas;
  const srcCtx = sourceCanvas.getContext("2d");
  if (!srcCtx) return outCanvas;

  const srcWidth = sourceCanvas.width, srcHeight = sourceCanvas.height;
  const imgData   = srcCtx.getImageData(0, 0, srcWidth, srcHeight);
  const srcPixels = imgData.data;
  const outImgData = outCtx.createImageData(tileW, tileH);
  const outPixels  = outImgData.data;
  const eff = ((depthOffset % tileW) + tileW) % tileW;

  for (let y = 0; y < tileH && y < srcHeight; y++) {
    for (let x = 0; x < tileW && x < srcWidth; x++) {
      const srcIdx  = (y * srcWidth + x) * 4;
      const destX   = (x + eff) % tileW;
      const destIdx = (y * tileW + destX) * 4;
      outPixels[destIdx]     = srcPixels[srcIdx];
      outPixels[destIdx + 1] = srcPixels[srcIdx + 1];
      outPixels[destIdx + 2] = srcPixels[srcIdx + 2];
      outPixels[destIdx + 3] = srcPixels[srcIdx + 3];
    }
  }
  outCtx.putImageData(outImgData, 0, 0);
  return outCanvas;
}

/**
 * Builds a cols×rows tiling preview from a single tile canvas.
 * Outlines the centre tile in white.
 */
function buildTilingPreview(tile: HTMLCanvasElement, cols: number, rows: number): HTMLCanvasElement {
  const out = document.createElement("canvas");
  out.width = tile.width * cols; out.height = tile.height * rows;
  const ctx = out.getContext("2d");
  if (!ctx) return out;
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      ctx.drawImage(tile, c * tile.width, r * tile.height);
  const cc = Math.floor(cols / 2), cr = Math.floor(rows / 2);
  ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2;
  ctx.strokeRect(cc * tile.width, cr * tile.height, tile.width, tile.height);
  return out;
}

// ── Pure lighting math (no React / DOM deps) ─────────────────────────────────
function computeLighting(
  heights: Float32Array,
  GRID: number,
  cellSize: number,
  azimuthDeg: number,
  elevationDeg: number,
  marchSteps: number
): { diffuse: Float32Array; shadow: Float32Array } {
  const size   = GRID * GRID;
  const diffuse = new Float32Array(size);
  const shadow  = new Float32Array(size);

  const azRad   = (azimuthDeg  * Math.PI) / 180;
  const elevRad = (elevationDeg * Math.PI) / 180;
  const lx = Math.cos(elevRad) * Math.cos(azRad);
  const ly = Math.cos(elevRad) * Math.sin(azRad);
  const lz = Math.sin(elevRad);
  const tanElev = Math.tan(elevRad);
  const nz = cellSize * 2.0;

  for (let gy = 0; gy < GRID; gy++) {
    for (let gx = 0; gx < GRID; gx++) {
      const idx = gy * GRID + gx;

      // Wrap-around neighbours — keeps normals seamlessly tileable
      const gxL = (gx - 1 + GRID) % GRID;
      const gxR = (gx + 1) % GRID;
      const gyU = (gy - 1 + GRID) % GRID;
      const gyD = (gy + 1) % GRID;

      const nx = heights[gy * GRID + gxL] - heights[gy * GRID + gxR];
      const ny = heights[gyU * GRID + gx]  - heights[gyD * GRID + gx];
      const len = Math.hypot(nx, ny, nz);

      // Lambertian diffuse
      diffuse[idx] = len > 0
        ? Math.max(0, Math.min(1, (nx * lx + ny * ly + nz * lz) / len))
        : 0;

      // Horizon-scan shadow: march toward light source
      const curH = heights[idx];
      let inShadow = 0.0;
      for (let s = 1; s <= marchSteps; s++) {
        const sx = ((gx + Math.round(s * lx)) % GRID + GRID) % GRID;
        const sy = ((gy + Math.round(s * ly)) % GRID + GRID) % GRID;
        if (heights[sy * GRID + sx] - curH > s * cellSize * tanElev) {
          inShadow = 1.0;
          break;
        }
      }
      shadow[idx] = inShadow;
    }
  }
  return { diffuse, shadow };
}

// ─────────────────────────────────────────────────────────────────────────────
export default function App38() {
  const { isInsider } = useInsider();
  const { registerInteraction } = useDelayware();

  const canvasRef    = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const offCanvasRef   = useRef<HTMLCanvasElement | null>(null);
  const cleanCanvasRef = useRef<HTMLCanvasElement | null>(null); // tessellation only, no overlays
  const twRef        = useRef<number>(12);
  const bitmapRef    = useRef<ImageBitmap | null>(null);
  // Orange tile-crop rectangle, written by render useEffect, read by handleConvertToTile
  const orangeRectRef = useRef<{
    cx0: number; cy0: number; terrainW: number; kTerrainH: number; dpr: number;
  } | null>(null);
  const [renderKey, setRenderKey] = useState(0);

  // Controls
  const [gridSize,      setGridSize]      = useState(128);
  const [zoom,          setZoom]          = useState(1.0);
  const [exaggeration,  setExaggeration]  = useState(3);
  const [depthAngle,    setDepthAngle]    = useState(60);
  const [heightSource,  setHeightSource]  = useState("Luma");
  const [showWalls,      setShowWalls]      = useState(true);
  const [shapeMode,      setShapeMode]      = useState<"voxel"|"pyramid"|"mesh"|"curved"|"delaunay"|"voronoi">("voxel");
  const [terrainOpacity,  setTerrainOpacity]  = useState(1.0);
  const [fineTuneTiling,  setFineTuneTiling]  = useState(false);
  const [fillScreen,      setFillScreen]      = useState(false);
  const [invertHeights,   setInvertHeights]   = useState(false);
  const [bgColor,       setBgColor]       = useState("#0a0a0a");
  const [blur,          setBlur]          = useState(0);
  const [heightSmooth,  setHeightSmooth]  = useState(0);   // 0=off, 1=full 64K-equivalent smoothing
  const [antiPlateau,   setAntiPlateau]   = useState(0);   // 0=off, 1=full cliff-edge erosion
  const [quantize,      setQuantize]      = useState(1);
  const [outlineWidth,  setOutlineWidth]  = useState(0);
  const [outlineColor,  setOutlineColor]  = useState("auto");   // "auto" = tinted-dark per face
  const [voxelRound,    setVoxelRound]    = useState(0);         // 0=flat top, 1=full pillow vignette
  const [sharpenAmount, setSharpenAmount] = useState(0);
  const [maxQuality,    setMaxQuality]    = useState(false);
  const [contourOn,      setContourOn]      = useState(false);
  const [contourLevels,  setContourLevels]  = useState(10);
  const [contourOpacity, setContourOpacity] = useState(0.6);
  const [contourLineWMult, setContourLineWMult] = useState(1);
  const [contourPalette, setContourPalette] = useState<ContourPalette>('rainbow');
  const [curvedLineW,    setCurvedLineW]    = useState(0.5);
  const [delaunayFill,   setDelaunayFill]   = useState(true);
  const [delaunayWire,   setDelaunayWire]   = useState(true);
  const [voronoiFill,    setVoronoiFill]    = useState(true);
  const [voronoiWire,    setVoronoiWire]    = useState(true);
  const [curvedDepthCorrect,  setCurvedDepthCorrect]  = useState(true);
  const [contourDepthCorrect, setContourDepthCorrect] = useState(true);
  const [showSourceColors,    setShowSourceColors]    = useState(true);
  const [imageRotation, setImageRotation] = useState<0|90|180|270>(0);
  const [tileInset,     setTileInset]     = useState(0);
  const [curvedStride,  setCurvedStride]  = useState(1);
  const [showColumnCurves, setShowColumnCurves] = useState(false);
  const [columnStride,     setColumnStride]     = useState(1);
  const [columnLineW,      setColumnLineW]      = useState(0);

  // Lighting
  const [lightingOn,        setLightingOn]        = useState(false);
  const [lightAzimuth,      setLightAzimuth]      = useState(225);
  const [lightElevation,    setLightElevation]    = useState(40);
  const [shadowStrength,    setShadowStrength]    = useState(0.6);
  const [highlightStrength, setHighlightStrength] = useState(0.7);
  const [highlightsOn,      setHighlightsOn]      = useState(true);
  const ambientLight = 0.25;
  const diffuseRef  = useRef<Float32Array | null>(null);
  const shadowRef   = useRef<Float32Array | null>(null);
  const lightKeyRef = useRef('');

  // Image data
  const [pixelData, setPixelData] = useState<{
    r: Uint8ClampedArray; g: Uint8ClampedArray; b: Uint8ClampedArray;
    lum: Float32Array; hue: Float32Array; grid: number;
  } | null>(null);
  const [hasImage, setHasImage] = useState(false);

  // Dialogs
  const [pendingGridSize,   setPendingGridSize]   = useState<number | null>(null);
  const [tilePreviewUrl,    setTilePreviewUrl]    = useState<string | null>(null);
  const [pendingTileCanvas, setPendingTileCanvas] = useState<HTMLCanvasElement | null>(null);
  const [showTilePreview,   setShowTilePreview]   = useState(false);
  const [tileInfo,          setTileInfo]          = useState<{ width: number; height: number; ratio: string } | null>(null);

  // ── Image processing ────────────────────────────────────────────────────
  const processImage = useCallback((bmp: ImageBitmap, gSize: number, rot: 0|90|180|270 = 0, ins: number = 0) => {
    const offC = document.createElement("canvas");
    offC.width = gSize; offC.height = gSize;
    const ctx = offC.getContext("2d")!;
    ctx.imageSmoothingEnabled = false;
    // Apply inset crop + rotation via canvas transform
    const sw = Math.max(1, bmp.width  - 2 * ins);
    const sh = Math.max(1, bmp.height - 2 * ins);
    ctx.save();
    ctx.translate(gSize / 2, gSize / 2);
    ctx.rotate(rot * Math.PI / 180);
    ctx.drawImage(bmp, ins, ins, sw, sh, -gSize / 2, -gSize / 2, gSize, gSize);
    ctx.restore();
    const data  = ctx.getImageData(0, 0, gSize, gSize).data;
    const total = gSize * gSize;
    const rArr = new Uint8ClampedArray(total), gArr = new Uint8ClampedArray(total);
    const bArr = new Uint8ClampedArray(total), lumArr = new Float32Array(total);
    const hueArr = new Float32Array(total);

    for (let i = 0; i < total; i++) {
      const idx = i * 4;
      const r = data[idx], g = data[idx+1], b = data[idx+2];
      rArr[i] = r; gArr[i] = g; bArr[i] = b;
      lumArr[i] = (0.299*r + 0.587*g + 0.114*b) / 255;
      // Integer max comparison avoids float-division precision drift
      const M = Math.max(r, g, b), m = Math.min(r, g, b), d = M - m;
      let h = 0;
      if (d !== 0) {
        if (M === r)      h = ((g - b) / d + 6) % 6;
        else if (M === g) h = (b - r) / d + 2;
        else              h = (r - g) / d + 4;
        h /= 6;
      }
      hueArr[i] = h;
    }
    setPixelData({ r: rArr, g: gArr, b: bArr, lum: lumArr, hue: hueArr, grid: gSize });
  }, []);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    registerInteraction();
    try {
      const bmp = await createImageBitmap(file);
      bitmapRef.current = bmp;
      setHasImage(true);
      processImage(bmp, gridSize, imageRotation, tileInset);
    } catch (err) { console.error(err); }
    e.target.value = "";
  };

  useEffect(() => {
    if (bitmapRef.current) processImage(bitmapRef.current, gridSize, imageRotation, tileInset);
  }, [gridSize, imageRotation, tileInset, processImage]);

  // Resize observer
  useEffect(() => {
    const obs = new ResizeObserver(() => setRenderKey(k => k + 1));
    if (containerRef.current) obs.observe(containerRef.current);
    return () => obs.disconnect();
  }, []);

  // ── Main render ─────────────────────────────────────────────────────────
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !containerRef.current) return;

    const dpr = window.devicePixelRatio || 1;
    const W = containerRef.current.clientWidth;
    const H = containerRef.current.clientHeight;
    canvas.width  = W * dpr; canvas.height = H * dpr;
    canvas.style.width  = `${W}px`; canvas.style.height = `${H}px`;

    const ctx = canvas.getContext("2d")!;
    ctx.scale(dpr, dpr);
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, W, H);

    if (!pixelData) {
      ctx.fillStyle = "#818cf8";
      ctx.font = "13px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Choose a photo to render the height map", W / 2, H / 2);
      return;
    }

    const { r: rArr0, g: gArr0, b: bArr0, lum: lumArr, hue: hueArr, grid: GRID } = pixelData;
    // Working copies — pre-bake must never mutate the source arrays stored in state
    // (mutating them causes progressive darkening to black on each re-render)
    const rArr = new Uint8ClampedArray(rArr0);
    const gArr = new Uint8ClampedArray(gArr0);
    const bArr = new Uint8ClampedArray(bArr0);
    const rad  = depthAngle * Math.PI / 180;
    const cosA = Math.cos(rad), sinA = Math.sin(rad);

    // How many rows are needed for a seamless top-bottom seam?
    const { k } = computeSnap(cosA, fineTuneTiling ? 7 : 2);

    // Auto-fit: k rows fill ~72% of canvas height; zoom is a multiplier on top
    const autoByW = (W * 0.75) / (GRID * (1 + cosA));
    const autoByH = (H * 0.72) / (k * GRID * sinA);
    const tw = Math.max(1, Math.min(autoByW, autoByH) * zoom);
    twRef.current = tw;

    const terrainW = GRID * tw;
    const terrainH = GRID * tw * sinA;
    const depthOff = GRID * tw * cosA;
    // exaggeration is % of terrainH: 100 = walls as tall as the rhombus is deep
    const maxPx    = (exaggeration / 100) * terrainH;

    // ── Offscreen canvas (one terrain copy) ──────────────────────────────
    const offW = Math.ceil(terrainW + depthOff);
    const offH = Math.ceil(terrainH + maxPx);
    const offC = document.createElement("canvas");
    offC.width = offW * dpr; offC.height = offH * dpr;
    const offCtx = offC.getContext("2d")!;
    offCtx.scale(dpr, dpr);
    // Transparent background — main canvas already filled with bgColor.
    // Opaque fill here would paint black corner triangles over neighbouring copies.

    // Terrain origin in offscreen canvas space
    const cx_off = depthOff;
    const cy_off = maxPx;

    // Build normalised heights [0,1]
    let heights = new Float32Array(GRID * GRID);
    for (let gy = 0; gy < GRID; gy++) {
      for (let gx = 0; gx < GRID; gx++) {
        const i = gy * GRID + gx;
        let val: number;
        switch (heightSource) {
          case "R":   val = rArr[i] / 255; break;
          case "G":   val = gArr[i] / 255; break;
          case "B":   val = bArr[i] / 255; break;
          case "Hue": val = hueArr[i];     break;
          default:    val = lumArr[i];
        }
        heights[i] = invertHeights ? 1 - val : val;
      }
    }

    // Blur then quantize (both operate on 0-1 range)
    if (blur > 0)     heights = applyBoxBlur(heights, GRID, blur);
    if (quantize > 1) heights = quantizeHeights(heights, quantize);

    // Height smooth: blend toward 64-grid-equivalent coarse shape
    // Rounds hills at high resolution the same way max-blur does at grid=64
    if (heightSmooth > 0) {
      const smooth = smoothHeightsCoarse(heights, GRID);
      for (let i = 0; i < heights.length; i++)
        heights[i] = (1 - heightSmooth) * heights[i] + heightSmooth * smooth[i];
    }

    // Scale to pixel heights
    for (let i = 0; i < heights.length; i++) heights[i] *= maxPx;

    // Hide source colors — replace with neutral gray before lighting bake
    if (!showSourceColors) { rArr.fill(180); gArr.fill(180); bArr.fill(180); }

    // brArr: per-cell brightness 0–1 for curved grid; default 1.0 (no lighting)
    const brArr = new Float32Array(GRID * GRID).fill(1);

    // ── Lighting pre-bake (modifies rArr/gArr/bArr in-place before drawing) ──
    if (lightingOn) {
      // Recompute geometry-dependent arrays only when heights or angle change
      const lightKey = `${lightAzimuth}|${lightElevation}|${GRID}|${exaggeration}|${blur}|${quantize}|${heightSmooth}|${invertHeights}|${heightSource}|${zoom}|${depthAngle}|${fillScreen ? 1 : 0}`;
      if (lightKeyRef.current !== lightKey || !diffuseRef.current || !shadowRef.current) {
        // Adaptive march depth: low sun = long shadows, need more steps
        const elevRad4M = lightElevation * Math.PI / 180;
        const adaptiveMarch = Math.min(32, Math.max(8, Math.ceil(8 / Math.max(0.087, Math.sin(elevRad4M)))));
        const computed = computeLighting(heights, GRID, tw, lightAzimuth, lightElevation, adaptiveMarch);
        diffuseRef.current  = computed.diffuse;
        shadowRef.current   = computed.shadow;
        lightKeyRef.current = lightKey;
      }
      // Inline brightness — avoids per-cell tuple allocation
      // Formula: lit cells stay at 1.0; highlights add, shadows subtract.
      // ambientLight is the shadow floor (how bright fully-shadowed cells get).
      const dArr     = diffuseRef.current!;
      const sArr     = shadowRef.current!;
      const shadowRange = 1.0 - ambientLight;   // 0.75 — how far shadows can darken
      for (let i = 0; i < GRID * GRID; i++) {
        // Highlights: cells facing away from light are darkened → creates edge-contrast line
        // Highlights off: all cells stay at 1.0, only shadows darken
        const hl        = highlightsOn ? highlightStrength : 0;
        const base      = 1.0 - shadowRange * hl * (1.0 - dArr[i]);
        const shadowDim = sArr[i] * shadowStrength * shadowRange;
        const br = Math.max(0, Math.min(1, base - shadowDim));
        brArr[i] = br;
        rArr[i] = Math.round(rArr[i] * br);
        gArr[i] = Math.round(gArr[i] * br);
        bArr[i] = Math.round(bArr[i] * br);
      }
    }

    // Anti-plateau: erode cliff edges for drawing only.
    // Lighting normals stay on original heights → zero colour shift.
    // Passes auto-scale with GRID/64 for resolution-independent shoulder width.
    const drawH = antiPlateau > 0 ? erodeHeights(heights, GRID, antiPlateau) : heights;

    if (shapeMode === "mesh") {
      // ── Mesh wire-frame render ──────────────────────────────────────────
      // Cache screen positions for all (GRID+1)² vertices
      const lineW  = outlineWidth > 0 ? outlineWidth : Math.max(0.5, tw * 0.06);
      const screenX = new Float32Array((GRID + 1) * (GRID + 1));
      const screenY = new Float32Array((GRID + 1) * (GRID + 1));
      for (let gy = 0; gy <= GRID; gy++) {
        for (let gx = 0; gx <= GRID; gx++) {
          const vIdx = gy * (GRID + 1) + gx;
          const hIdx = Math.min(gy, GRID - 1) * GRID + Math.min(gx, GRID - 1);
          screenX[vIdx] = cx_off + gx * tw - gy * tw * cosA;
          screenY[vIdx] = cy_off + gy * tw * sinA - drawH[hIdx];
        }
      }
      for (let gy = 0; gy < GRID; gy++) {
        for (let gx = 0; gx < GRID; gx++) {
          const tlIdx = gy       * (GRID + 1) + gx;
          const trIdx = gy       * (GRID + 1) + (gx + 1);
          const blIdx = (gy + 1) * (GRID + 1) + gx;
          const brIdx = (gy + 1) * (GRID + 1) + (gx + 1);
          const xTL = screenX[tlIdx], yTL = screenY[tlIdx];
          const xTR = screenX[trIdx], yTR = screenY[trIdx];
          const xBL = screenX[blIdx], yBL = screenY[blIdx];
          const xBR = screenX[brIdx], yBR = screenY[brIdx];
          const ci = gy * GRID + gx;
          const cr = rArr[ci], cg = gArr[ci], cb = bArr[ci];
          // showWalls = face fill in mesh mode
          // Fill as a single quad path (not two triangles) to avoid
          // anti-aliasing seam gaps that show as white squiggles.
          if (showWalls) {
            offCtx.fillStyle = `rgb(${cr},${cg},${cb})`;
            offCtx.beginPath();
            offCtx.moveTo(xTL, yTL); offCtx.lineTo(xTR, yTR);
            offCtx.lineTo(xBR, yBR); offCtx.lineTo(xBL, yBL);
            offCtx.closePath(); offCtx.fill();
          }
          offCtx.strokeStyle = outlineColor !== "auto"
            ? outlineColor
            : `rgb(${Math.floor(cr*.6)},${Math.floor(cg*.6)},${Math.floor(cb*.6)})`;
          offCtx.lineWidth = lineW;
          offCtx.beginPath();
          offCtx.moveTo(xTL, yTL); offCtx.lineTo(xTR, yTR);
          offCtx.lineTo(xBR, yBR); offCtx.lineTo(xBL, yBL);
          offCtx.closePath(); offCtx.stroke();
        }
      }
    } else if (shapeMode === "pyramid") {
      // ── Pyramid painter's sort ──────────────────────────────────────────
      // Each tile: flat base parallelogram at ground level + two visible
      // triangular faces (right oblique + front) tapering to an apex.
      const tiles: { gx: number; gy: number; sum: number }[] = [];
      for (let gy = 0; gy < GRID; gy++)
        for (let gx = 0; gx < GRID; gx++)
          tiles.push({ gx, gy, sum: gx + gy });
      tiles.sort((a, b) => a.sum !== b.sum ? a.sum - b.sum : a.gx - b.gx);

      for (const { gx, gy } of tiles) {
        const i  = gy * GRID + gx;
        const cr = rArr[i], cg = gArr[i], cb = bArr[i];
        const h_ = drawH[i];
        const originX = cx_off + gx * tw - gy * tw * cosA;
        const originY = cy_off + gy * tw * sinA - h_;
        // Top face corners (these become the apex region — collapsed to apex point)
        const tl = { x: originX,               y: originY            };
        const tr = { x: originX + tw,           y: originY            };
        const br = { x: originX + tw - tw*cosA, y: originY + tw*sinA  };
        const bl = { x: originX - tw*cosA,      y: originY + tw*sinA  };
        // Apex: centre of the top parallelogram
        const apex = { x: originX + tw * (1 - cosA) / 2, y: originY + tw * sinA / 2 };
        // Base vertices: same x, y shifted down by h_ (ground level)
        const bTL = { x: tl.x, y: tl.y + h_ };
        const bTR = { x: tr.x, y: tr.y + h_ };
        const bBR = { x: br.x, y: br.y + h_ };
        const bBL = { x: bl.x, y: bl.y + h_ };
        // Base parallelogram (ground-level tile, full colour)
        offCtx.beginPath();
        offCtx.moveTo(bTL.x, bTL.y); offCtx.lineTo(bTR.x, bTR.y);
        offCtx.lineTo(bBR.x, bBR.y); offCtx.lineTo(bBL.x, bBL.y);
        offCtx.closePath();
        offCtx.fillStyle = `rgb(${cr},${cg},${cb})`;
        offCtx.fill();
        if (h_ > 0.5) {
          // Right oblique triangle face
          offCtx.beginPath();
          offCtx.moveTo(bTR.x, bTR.y); offCtx.lineTo(bBR.x, bBR.y); offCtx.lineTo(apex.x, apex.y);
          offCtx.closePath();
          offCtx.fillStyle = `rgb(${Math.floor(cr*.72)},${Math.floor(cg*.72)},${Math.floor(cb*.72)})`;
          offCtx.fill();
          // Front triangle face
          offCtx.beginPath();
          offCtx.moveTo(bBL.x, bBL.y); offCtx.lineTo(bBR.x, bBR.y); offCtx.lineTo(apex.x, apex.y);
          offCtx.closePath();
          offCtx.fillStyle = `rgb(${Math.floor(cr*.85)},${Math.floor(cg*.85)},${Math.floor(cb*.85)})`;
          offCtx.fill();
        }
        if (outlineWidth > 0) {
          offCtx.strokeStyle = outlineColor !== "auto"
            ? outlineColor
            : `rgb(${Math.floor(cr*.3)},${Math.floor(cg*.3)},${Math.floor(cb*.3)})`;
          offCtx.lineWidth = outlineWidth;
          // Outline visible edges: base front/right edges + apex lines
          offCtx.beginPath();
          offCtx.moveTo(bBL.x, bBL.y); offCtx.lineTo(bBR.x, bBR.y);
          offCtx.lineTo(bTR.x, bTR.y); offCtx.lineTo(apex.x, apex.y);
          offCtx.lineTo(bBR.x, bBR.y); offCtx.moveTo(bBL.x, bBL.y);
          offCtx.lineTo(apex.x, apex.y);
          offCtx.stroke();
        }
      }
    } else if (shapeMode === "curved") {
      // ── Curved wireframe grid ──────────────────────────────────────────────
      const hexToRgb = (hex: string): [number,number,number] => [
        parseInt(hex.slice(1,3),16), parseInt(hex.slice(3,5),16), parseInt(hex.slice(5,7),16)
      ];
      const baseColor = outlineColor !== "auto" ? hexToRgb(outlineColor) : [200,220,255] as [number,number,number];
      const lw = curvedLineW > 0 ? curvedLineW : Math.max(0.4, tw * 0.04);
      drawCurvedGrid(offCtx, drawH, GRID, tw, cosA, sinA, cx_off, cy_off, brArr, {
        lineWidth: lw, baseColor, opacity: terrainOpacity, bgColor,
        depthCorrect: curvedDepthCorrect, stride: curvedStride,
        colOn: showColumnCurves, colStride: columnStride, colLineW: columnLineW,
        contour: (contourOn && contourDepthCorrect) ? {
          on: true, drawH, maxPx, levels: contourLevels, lineWMult: contourLineWMult,
          getColor: (l, n) => getContourColor(l, n, contourPalette), opacity: contourOpacity
        } : undefined
      });
    } else if (shapeMode === "delaunay") {
      // ── Delaunay organic mesh ──────────────────────────────────────────────
      drawDelaunayMesh(offCtx, drawH, rArr, gArr, bArr, GRID, tw, cosA, sinA, cx_off, cy_off, {
        showFill: showWalls, showWire: outlineWidth > 0 || !showWalls,
        lineWidth: outlineWidth > 0 ? outlineWidth : Math.max(0.4, tw*0.04),
        opacity: terrainOpacity
      });
    } else if (shapeMode === "voronoi") {
      // ── Voronoi cells ──────────────────────────────────────────────────────
      drawVoronoiCells(offCtx, drawH, rArr, gArr, bArr, GRID, tw, cosA, sinA, cx_off, cy_off, offW, offH, {
        showFill: showWalls, showWire: outlineWidth > 0 || !showWalls,
        lineWidth: outlineWidth > 0 ? outlineWidth : Math.max(0.4, tw*0.04),
        opacity: terrainOpacity
      });
    } else {
      // Pre-render vignette tile once — replaces per-cell save/clip/gradient/restore
      let vigTile: HTMLCanvasElement | null = null;
      if (voxelRound > 0) {
        const vw = Math.max(1, Math.ceil(tw)), vh = Math.max(1, Math.ceil(tw * sinA));
        vigTile = document.createElement("canvas");
        vigTile.width = vw; vigTile.height = vh;
        const vtx = vigTile.getContext("2d")!;
        const vg = vtx.createRadialGradient(vw/2, vh/2, 0, vw/2, vh/2, Math.max(vw, vh) * 0.65);
        vg.addColorStop(0,    "rgba(0,0,0,0)");
        vg.addColorStop(0.35, "rgba(0,0,0,0)");
        vg.addColorStop(1,    `rgba(0,0,0,${(voxelRound * 0.7).toFixed(3)})`);
        vtx.fillStyle = vg;
        vtx.fillRect(0, 0, vw, vh);
      }

      // ── Voxel painter's sort ────────────────────────────────────────────
      const tiles: { gx: number; gy: number; sum: number }[] = [];
      for (let gy = 0; gy < GRID; gy++)
        for (let gx = 0; gx < GRID; gx++)
          tiles.push({ gx, gy, sum: gx + gy });
      tiles.sort((a, b) => a.sum !== b.sum ? a.sum - b.sum : a.gx - b.gx);

      for (const { gx, gy } of tiles) {
        const i  = gy * GRID + gx;
        const cr = rArr[i], cg = gArr[i], cb = bArr[i];
        const h_ = drawH[i];
        const originX = cx_off + gx * tw - gy * tw * cosA;
        const originY = cy_off + gy * tw * sinA - h_;
        const tl = { x: originX,              y: originY           };
        const tr = { x: originX + tw,          y: originY           };
        const br = { x: originX + tw - tw*cosA, y: originY + tw*sinA };
        const bl = { x: originX - tw*cosA,      y: originY + tw*sinA };
        if (showWalls && h_ > 0.1) {
          // Right oblique face: tr→br dropping down (faces viewer in left-leaning oblique)
          offCtx.beginPath();
          offCtx.moveTo(tr.x, tr.y); offCtx.lineTo(br.x, br.y);
          offCtx.lineTo(br.x, br.y + h_); offCtx.lineTo(tr.x, tr.y + h_);
          offCtx.closePath();
          offCtx.fillStyle = `rgb(${Math.floor(cr*.72)},${Math.floor(cg*.72)},${Math.floor(cb*.72)})`;
          offCtx.fill();
          // Front face: bl→br dropping down (bottom of parallelogram, nearest to viewer)
          offCtx.beginPath();
          offCtx.moveTo(bl.x, bl.y); offCtx.lineTo(br.x, br.y);
          offCtx.lineTo(br.x, br.y + h_); offCtx.lineTo(bl.x, bl.y + h_);
          offCtx.closePath();
          offCtx.fillStyle = `rgb(${Math.floor(cr*.85)},${Math.floor(cg*.85)},${Math.floor(cb*.85)})`;
          offCtx.fill();
        }
        offCtx.beginPath();
        offCtx.moveTo(tl.x, tl.y); offCtx.lineTo(tr.x, tr.y);
        offCtx.lineTo(br.x, br.y); offCtx.lineTo(bl.x, bl.y);
        offCtx.closePath();
        offCtx.fillStyle = `rgb(${cr},${cg},${cb})`;
        offCtx.fill();
        // Pillow vignette: stamp pre-rendered tile (one drawImage vs 7 canvas state ops)
        if (vigTile) {
          offCtx.drawImage(vigTile, tl.x, tl.y, Math.ceil(tw), Math.ceil(tw * sinA));
        }
        if (outlineWidth > 0) {
          offCtx.strokeStyle = outlineColor !== "auto"
            ? outlineColor
            : `rgb(${Math.floor(cr*.3)},${Math.floor(cg*.3)},${Math.floor(cb*.3)})`;
          offCtx.lineWidth = outlineWidth;
          offCtx.stroke();
        }
      }
    }

    // ── Contour lines overlay (works on top of all shape modes) ──────────
    if (contourOn && !(shapeMode === "curved" && contourDepthCorrect)) {
      drawContourLines(offCtx, drawH, GRID, tw, cosA, sinA, cx_off, cy_off, maxPx, {
        numLevels: contourLevels,
        lineWidth: Math.max(0.5, tw * 0.04) * contourLineWMult,
        getColor: (l, n) => getContourColor(l, n, contourPalette),
        opacity: contourOpacity
      });
    }

    offCanvasRef.current = offC;

    // ── Anchors ───────────────────────────────────────────────────────────
    // Blue parallelogram centred on screen. cx0/cy0 = its TL corner.
    const cx0 = W / 2 - (terrainW - depthOff) / 2;
    const cy0 = H / 2 - terrainH / 2;

    // Orange box centred on the parallelogram centroid (W/2, H/2).
    // This guarantees equal neighbour coverage in all four directions.
    const kTerrainH = k * terrainH;
    const orangeX   = W / 2 - terrainW  / 2;   // = cx0 - depthOff/2
    const orangeY   = H / 2 - kTerrainH / 2;   // centred vertically on screen

    // ── Tessellation stamp ────────────────────────────────────────────────
    // fillScreen: cover entire canvas. Otherwise cover orange box only.
    const iRange = fillScreen ? Math.ceil(W / terrainW) + 3 : 3;
    const jRange = fillScreen ? Math.ceil(H / terrainH) + k + 3 : k + 3;
    const filterX0 = fillScreen ? 0        : orangeX;
    const filterY0 = fillScreen ? 0        : orangeY;
    const filterX1 = fillScreen ? W        : orangeX + terrainW;
    const filterY1 = fillScreen ? H        : orangeY + kTerrainH;

    const copies: { i: number; j: number }[] = [];
    for (let j = -jRange; j <= jRange; j++) {
      for (let i = -iRange; i <= iRange; i++) {
        // Parallelogram bounding box in main-canvas coords
        const pXMin = cx0 + i       * terrainW - (j + 1) * depthOff;
        const pXMax = cx0 + (i + 1) * terrainW -  j      * depthOff;
        const pYMin = cy0 + j       * terrainH - maxPx;
        const pYMax = cy0 + (j + 1) * terrainH;
        if (pXMin < filterX1 && pXMax > filterX0 &&
            pYMin < filterY1 && pYMax > filterY0) {
          copies.push({ i, j });
        }
      }
    }
    copies.sort((a, b) => (a.i + a.j) - (b.i + b.j) || a.i - b.i);

    for (const { i, j } of copies) {
      const drawX = cx0 - depthOff + i * terrainW - j * depthOff;
      const drawY = cy0 - maxPx    + j * terrainH;
      if (terrainOpacity < 1.0) ctx.globalAlpha = terrainOpacity;
      ctx.drawImage(offC, drawX, drawY, offW, offH);
      if (terrainOpacity < 1.0) ctx.globalAlpha = 1.0;
    }

    // ── Snapshot clean canvas (no overlays) for export ───────────────────
    {
      const cc = cleanCanvasRef.current ?? document.createElement("canvas");
      cc.width = canvas.width; cc.height = canvas.height;
      cc.getContext("2d")!.drawImage(canvas, 0, 0);
      cleanCanvasRef.current = cc;
    }

    // ── Sharpen pass — modifies cleanCanvas, then redraws to preview ──────
    if (sharpenAmount > 0) {
      applyUnsharpMask(cleanCanvasRef.current!, sharpenAmount);
      // Overwrite the main canvas with the sharpened version so preview matches export
      ctx.drawImage(cleanCanvasRef.current!, 0, 0, W, H);
    }

    // ── Blue parallelogram outline (one terrain unit) ─────────────────────
    const pTL = { x: cx0,                       y: cy0              };
    const pTR = { x: cx0 + terrainW,             y: cy0              };
    const pBR = { x: cx0 + terrainW - depthOff,  y: cy0 + terrainH   };
    const pBL = { x: cx0 - depthOff,             y: cy0 + terrainH   };
    ctx.save();
    ctx.strokeStyle = "#3b82f6";
    ctx.lineWidth = Math.max(1.5, tw * 0.08);
    ctx.setLineDash([Math.max(4, tw), Math.max(2, tw * 0.5)]);
    ctx.beginPath();
    ctx.moveTo(pTL.x, pTL.y);
    ctx.lineTo(pTR.x, pTR.y);
    ctx.lineTo(pBR.x, pBR.y);
    ctx.lineTo(pBL.x, pBL.y);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();

    // ── Orange rectangle overlay (the seamlessly-tiling crop region) ──────
    ctx.save();
    ctx.strokeStyle = "#f97316";
    ctx.lineWidth = Math.max(2, tw * 0.12);
    ctx.setLineDash([Math.max(8, tw * 2), Math.max(4, tw)]);
    ctx.strokeRect(orangeX, orangeY, terrainW, kTerrainH);
    ctx.restore();

    // Store crop coords — handleConvertToTile reads these
    orangeRectRef.current = { cx0: orangeX, cy0: orangeY, terrainW, kTerrainH, dpr };

  }, [pixelData, gridSize, zoom, exaggeration, depthAngle, heightSource,
      showWalls, shapeMode, terrainOpacity, fineTuneTiling, fillScreen, invertHeights, bgColor, blur, quantize, heightSmooth, antiPlateau, outlineWidth, outlineColor, sharpenAmount, voxelRound, renderKey,
      lightingOn, lightAzimuth, lightElevation, shadowStrength, highlightStrength, highlightsOn,
      contourOn, contourLevels, contourOpacity, contourLineWMult, contourPalette, contourDepthCorrect, curvedLineW, curvedDepthCorrect, curvedStride, showColumnCurves, columnStride, columnLineW,
      delaunayFill, delaunayWire, voronoiFill, voronoiWire, showSourceColors]);

  // ── Grid selection ────────────────────────────────────────────────────
  const handleGridSelect = (sz: number) => {
    registerInteraction();
    if (sz === 256 || sz === 512) { setPendingGridSize(sz); return; }
    setGridSize(sz);
  };

  // Drop to 128 when sliders move at 256/512
  const sliderChange = (setter: (v: number) => void) => ([v]: number[]) => {
    registerInteraction();
    if (gridSize >= 256) setGridSize(128);
    setter(v);
  };

  // ── JPEG share helper ─────────────────────────────────────────────────
  const shareJpeg = (c: HTMLCanvasElement, name: string) => {
    const quality = maxQuality ? 1.0 : 0.95;
    c.toBlob(blob => {
      if (!blob) return;
      const file = new File([blob], name, { type: "image/jpeg" });
      if (navigator.share && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], title: name }).catch(() => {});
      } else {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = name; a.click();
      }
    }, "image/jpeg", quality);
  };

  const saveImage = () => {
    registerInteraction();
    if (cleanCanvasRef.current) shareJpeg(cleanCanvasRef.current, "heightmap.jpg");
  };

  // ── Convert to Tile ───────────────────────────────────────────────────
  // Crops the orange rectangle from the clean canvas (no overlays).
  // Neighbours fill the parallelogram corners, so the crop tiles seamlessly
  // in all four directions when the source image is itself seamless.
  const handleConvertToTile = () => {
    registerInteraction();
    const r      = orangeRectRef.current;
    const canvas = cleanCanvasRef.current;
    if (!r || !canvas) return;

    const { cx0, cy0, terrainW, kTerrainH, dpr } = r;
    const outW = Math.round(terrainW  * dpr);
    const outH = Math.round(kTerrainH * dpr);
    if (outW < 1 || outH < 1) return;

    // Crop at full DPR resolution for crisp export
    const cropCanvas = document.createElement("canvas");
    cropCanvas.width = outW; cropCanvas.height = outH;
    const cropCtx = cropCanvas.getContext("2d")!;
    cropCtx.drawImage(
      canvas,
      Math.round(cx0 * dpr), Math.round(cy0 * dpr),   // source origin (canvas pixels)
      outW, outH,                                       // source size
      0, 0, outW, outH                                  // dest
    );

    const previewCanvas = buildTilingPreview(cropCanvas, 3, 3);
    setPendingTileCanvas(cropCanvas);
    setTilePreviewUrl(previewCanvas.toDataURL("image/jpeg", 0.9));
    setTileInfo({
      width:  outW,
      height: outH,
      ratio:  (outW / outH).toFixed(2),
    });
    setShowTilePreview(true);
  };

  const handleConfirmTileExport = () => {
    registerInteraction();
    if (!pendingTileCanvas) return;
    shareJpeg(pendingTileCanvas, "seamless-tile.jpg");
    setShowTilePreview(false);
  };

  // ── Live snap + dimension readout ────────────────────────────────────
  const rad_live    = depthAngle * Math.PI / 180;
  const liveCosA    = Math.cos(rad_live), liveSinA = Math.sin(rad_live);
  const { k: liveK, label: liveSnapLabel } = computeSnap(liveCosA, fineTuneTiling ? 7 : 2);
  const liveTileW   = Math.round(gridSize * twRef.current);
  const liveTileH   = Math.round(gridSize * twRef.current * liveSinA);
  const liveKTileH  = liveK * liveTileH;

  // ── Render ────────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col md:flex-row h-screen w-screen overflow-hidden bg-slate-950 text-slate-100 select-none">

      {/* Back */}
      <div className="absolute top-4 left-4 z-20">
        <Link href="/">
          <Button variant="ghost" size="icon"
            className="text-slate-400 hover:text-white bg-slate-900/60 border border-slate-800">
            <ArrowLeft className="w-5 h-5" />
          </Button>
        </Link>
      </div>

      {/* Canvas */}
      <div ref={containerRef} className="flex-1 relative overflow-hidden">
        <canvas ref={canvasRef} className="absolute inset-0 w-full h-full block" />
        {!hasImage && (
          <div className="absolute inset-0 flex items-center justify-center z-10">
            <div className="flex flex-col items-center gap-4 p-7 bg-slate-900/90 backdrop-blur
                            border border-indigo-900/60 rounded-2xl">
              <Upload className="w-10 h-10 text-indigo-400 animate-bounce" />
              <div className="text-center">
                <h2 className="text-lg font-bold">Welcome to the Heights</h2>
                <p className="text-xs text-slate-400 mt-1">Choose any photo from your camera roll</p>
              </div>
              <label className="cursor-pointer bg-indigo-600 hover:bg-indigo-500 text-white
                                px-6 py-2 rounded-lg text-sm font-semibold transition-colors">
                Choose Photo
                <input type="file" accept="image/*" className="hidden"
                  onChange={handleFileChange} data-testid="input-file" />
              </label>
            </div>
          </div>
        )}
      </div>

      {/* Controls panel */}
      <div className="w-full md:w-72 bg-slate-900 border-t md:border-t-0 md:border-l border-slate-800
                      flex flex-col md:h-full z-10 shrink-0">

        <div className="p-3 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-indigo-400" />
            <span className="font-semibold text-xs text-slate-200">Welcome to the Heights</span>
          </div>
          {hasImage && (
            <label className="cursor-pointer text-[10px] bg-slate-800 hover:bg-slate-700
                              text-indigo-300 px-2 py-1 rounded border border-slate-700
                              flex items-center gap-1">
              <RefreshCw className="w-3 h-3" /> Change
              <input type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
            </label>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-5 text-xs">

          {/* Grid resolution */}
          <div className="space-y-1.5">
            <Label className="text-slate-400 text-xs">Grid Resolution</Label>
            <div className="grid grid-cols-6 gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800">
              {[16, 32, 64, 128, 256, 512].map(sz => (
                <button key={sz} onClick={() => handleGridSelect(sz)}
                  className={`py-1 rounded font-medium text-[10px] transition-colors
                    ${gridSize === sz ? "bg-indigo-600 text-white" : "text-slate-400 hover:text-white"}`}>
                  {sz}
                </button>
              ))}
            </div>
            {gridSize >= 256 && (
              <p className="text-amber-500/80 text-[10px]">⚡ {gridSize} — sliders drop to 128</p>
            )}
          </div>

          {/* Image controls: rotate + tile crop */}
          {hasImage && (
            <div className="space-y-2 pt-1 border-t border-slate-800">
              <div className="flex items-center justify-between">
                <Label className="text-slate-400 text-xs">Rotate Image</Label>
                <div className="flex items-center gap-1">
                  <button onClick={() => { registerInteraction(); setImageRotation(r => ((r + 270) % 360) as 0|90|180|270); }}
                    className="text-base leading-none text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 px-2.5 py-1 rounded border border-slate-700">↺</button>
                  <span className="text-indigo-400 font-mono text-[10px] bg-slate-800 px-2 py-1 rounded border border-slate-700 min-w-[30px] text-center">{imageRotation}°</span>
                  <button onClick={() => { registerInteraction(); setImageRotation(r => ((r + 90) % 360) as 0|90|180|270); }}
                    className="text-base leading-none text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 px-2.5 py-1 rounded border border-slate-700">↻</button>
                </div>
              </div>
              <div className="flex justify-between items-center gap-2">
                <Label className="text-slate-400 text-xs shrink-0">Tile Crop</Label>
                <input type="number" min={0} max={16} step={1} value={tileInset}
                  onChange={e => { registerInteraction(); setTileInset(Math.max(0, Math.min(16, parseInt(e.target.value) || 0))); }}
                  className="w-12 text-right text-indigo-400 font-mono text-xs bg-slate-900 border border-slate-700 rounded px-1 py-0.5" />
              </div>
              <Slider value={[tileInset]} min={0} max={16} step={1}
                onValueChange={([v]) => { registerInteraction(); setTileInset(v); }} />
              <p className="text-slate-600 text-[10px]">trims each edge before sampling — removes JPEG seam artifacts</p>
            </div>
          )}

          {/* Zoom */}
          <div className="space-y-1.5">
            <div className="flex justify-between items-center">
              <Label className="text-slate-400 text-xs">Zoom</Label>
              <span className="text-indigo-400 font-mono">
                {zoom === 1.0 ? "1× (default)" : `${zoom.toFixed(2)}×`}
              </span>
            </div>
            <Slider value={[zoom]} min={0.25} max={3.0} step={0.05}
              onValueChange={([v]) => {
                registerInteraction();
                setZoom(Math.abs(v - 1.0) < 0.08 ? 1.0 : v);
              }} />
            <p className="text-slate-600 text-[10px]">snaps to 1× near centre · inspect then reset before export</p>
          </div>

          {/* Exaggeration */}
          <div className="space-y-1.5">
            <div className="flex justify-between items-center gap-2">
              <Label className="text-slate-400 text-xs shrink-0">Exaggeration</Label>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => { registerInteraction(); if (gridSize >= 256) setGridSize(128); setExaggeration(v => Math.max(0, v - 1)); }}
                  className="w-5 h-5 flex items-center justify-center rounded bg-slate-800 border border-slate-700
                             text-slate-400 hover:text-white hover:bg-slate-700 text-xs leading-none select-none">‹</button>
                <input
                  type="number"
                  value={exaggeration}
                  min={0} max={99999} step={1}
                  onChange={e => {
                    const v = Math.max(0, Number(e.target.value) || 0);
                    registerInteraction();
                    if (gridSize >= 256) setGridSize(128);
                    setExaggeration(v);
                  }}
                  className="w-14 text-right bg-slate-800 border border-slate-700 rounded
                             text-indigo-400 font-mono text-xs px-1 py-0.5
                             focus:outline-none focus:border-indigo-500"
                />
                <span className="text-slate-500 text-[10px]">%</span>
                <button
                  onClick={() => { registerInteraction(); if (gridSize >= 256) setGridSize(128); setExaggeration(v => v + 1); }}
                  className="w-5 h-5 flex items-center justify-center rounded bg-slate-800 border border-slate-700
                             text-slate-400 hover:text-white hover:bg-slate-700 text-xs leading-none select-none">›</button>
              </div>
            </div>
            <Slider value={[Math.min(exaggeration, 500)]} min={0} max={500} step={1}
              onValueChange={sliderChange(setExaggeration)} />
            <p className="text-slate-600 text-[10px]">% of rhombus depth · type to go over 500</p>
          </div>

          {/* Depth Angle */}
          <div className="space-y-1.5">
            <div className="flex justify-between items-center">
              <Label className="text-slate-400 text-xs">Depth Angle</Label>
              <span className="text-indigo-400 font-mono">
                {depthAngle}°{[30,45,60,90].includes(depthAngle) ? " ✓" : ""}
              </span>
            </div>
            {/* Preset angle buttons */}
            <div className="grid grid-cols-4 gap-1">
              {([30,45,60,90] as const).map(a => {
                const hard = a === 30 || a === 45;
                const active = depthAngle === a;
                return (
                  <button key={a}
                    onClick={() => { registerInteraction(); if (gridSize >= 256) setGridSize(128); setDepthAngle(a); }}
                    className={`py-1 rounded text-[10px] font-medium transition-colors border
                      ${active
                        ? hard
                          ? "bg-amber-600 border-amber-500 text-white"
                          : "bg-indigo-600 border-indigo-500 text-white"
                        : hard
                          ? "border-amber-800 text-amber-500 hover:bg-amber-900/40"
                          : "border-slate-700 text-slate-400 hover:bg-slate-800"
                      }`}>
                    {a}°
                  </button>
                );
              })}
            </div>
            <Slider value={[depthAngle]} min={20} max={90} step={1}
              onValueChange={([v]) => {
                registerInteraction();
                if (gridSize >= 256) setGridSize(128);
                const snapped = ([30,45,60,90] as number[]).find(a => Math.abs(v - a) <= 2) ?? v;
                setDepthAngle(snapped);
              }} />
            {/* Fine-tune tiling toggle */}
            <button
              onClick={() => { registerInteraction(); setFineTuneTiling(f => !f); }}
              className={`w-full py-1 rounded text-[10px] font-medium transition-colors border
                ${fineTuneTiling
                  ? "bg-emerald-700 border-emerald-600 text-white"
                  : "border-slate-700 text-slate-500 hover:text-slate-300 hover:border-slate-600"
                }`}>
              {fineTuneTiling ? "✓ fine-tune tiling on" : "fine-tune tiling for 30° / 45°"}
            </button>
            <p className="text-slate-600 text-[10px]">
              {fineTuneTiling
                ? "searching up to k=7 rows — taller tile, better top/bottom seam"
                : "amber = harder to tile · 60° and 90° always perfect"}
            </p>
          </div>

          {/* Height Source */}
          <div className="space-y-1.5">
            <Label className="text-slate-400 text-xs">Height Source</Label>
            <div className="grid grid-cols-5 gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800">
              {["Luma","R","G","B","Hue"].map(src => (
                <button key={src} onClick={() => { registerInteraction(); setHeightSource(src); }}
                  className={`py-1 rounded font-medium text-[10px] transition-colors
                    ${heightSource === src ? "bg-indigo-600 text-white" : "text-slate-400 hover:text-white"}`}>
                  {src}
                </button>
              ))}
            </div>
          </div>

          {/* Blur */}
          <div className="space-y-1.5">
            <div className="flex justify-between items-center">
              <Label className="text-slate-400 text-xs">Blur Heights</Label>
              <span className="text-indigo-400 font-mono">{blur}</span>
            </div>
            <Slider value={[blur]} min={0} max={8} step={1}
              onValueChange={sliderChange(setBlur)} />
            <p className="text-slate-600 text-[10px]">smooths spikes — good for attractor images</p>
          </div>

          {/* Height Smooth */}
          <div className="space-y-1.5">
            <div className="flex justify-between items-center">
              <Label className="text-slate-400 text-xs">Height Smooth</Label>
              <span className="text-indigo-400 font-mono text-xs">
                {heightSmooth === 0 ? "off" : `${Math.round(heightSmooth * 100)}%`}
              </span>
            </div>
            <Slider value={[heightSmooth]} min={0} max={1} step={0.05}
              onValueChange={sliderChange(setHeightSmooth)} />
            <p className="text-slate-600 text-[10px]">blends toward 64-grid shape · rounds hills at any resolution</p>
          </div>

          {/* Quantize */}
          <div className="space-y-1.5">
            <div className="flex justify-between items-center">
              <Label className="text-slate-400 text-xs">Quantize</Label>
              <span className="text-indigo-400 font-mono">{quantize === 1 ? "off" : `${quantize} levels`}</span>
            </div>
            <Slider value={[quantize]} min={1} max={16} step={1}
              onValueChange={sliderChange(setQuantize)} />
            <p className="text-slate-600 text-[10px]">stepped terraces — great with attractor images</p>
          </div>

          {/* Lighting & Shadows */}
          <div className="space-y-1.5 pt-2 border-t border-slate-800">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Label className="text-slate-400 text-xs">Lighting &amp; Shadows</Label>
                {lightingOn && (
                  <button
                    onClick={() => { registerInteraction(); lightKeyRef.current = ''; setRenderKey(k => k + 1); }}
                    title="Force redraw"
                    className="text-slate-500 hover:text-slate-300 transition-colors text-[11px] leading-none">
                    ↺
                  </button>
                )}
              </div>
              <Switch checked={lightingOn}
                onCheckedChange={v => { registerInteraction(); setLightingOn(v); }} />
            </div>
            {lightingOn && (
              <div className="space-y-3 pt-1 pl-2 border-l border-slate-700">
                <div className="space-y-1">
                  <div className="flex justify-between items-center">
                    <Label className="text-slate-400 text-xs">Light angle</Label>
                    <span className="text-indigo-400 font-mono text-xs">{lightAzimuth}°</span>
                  </div>
                  <Slider value={[lightAzimuth]} min={0} max={360} step={1}
                    onValueChange={([v]) => { registerInteraction(); setLightAzimuth(v); }} />
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between items-center">
                    <Label className="text-slate-400 text-xs">Sun height</Label>
                    <span className="text-indigo-400 font-mono text-xs">{lightElevation}°</span>
                  </div>
                  <Slider value={[lightElevation]} min={5} max={75} step={1}
                    onValueChange={([v]) => { registerInteraction(); setLightElevation(v); }} />
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between items-center">
                    <Label className="text-slate-400 text-xs">Shadow depth</Label>
                    <span className="text-indigo-400 font-mono text-xs">{Math.round(shadowStrength * 100)}</span>
                  </div>
                  <Slider value={[Math.round(shadowStrength * 100)]} min={0} max={100} step={1}
                    onValueChange={([v]) => { registerInteraction(); setShadowStrength(v / 100); }} />
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between items-center">
                    <div className="flex items-center gap-1.5">
                      <Label className="text-slate-400 text-xs">Highlight</Label>
                      <button
                        onClick={() => { registerInteraction(); setHighlightsOn(h => !h); }}
                        className={`text-[10px] px-1.5 py-0.5 rounded border transition-colors
                          ${highlightsOn
                            ? "border-indigo-600 text-indigo-400 hover:bg-indigo-900/40"
                            : "border-slate-700 text-slate-600 hover:text-slate-400"}`}>
                        {highlightsOn ? "on" : "off"}
                      </button>
                    </div>
                    <span className="text-indigo-400 font-mono text-xs">{Math.round(highlightStrength * 100)}</span>
                  </div>
                  <Slider value={[Math.round(highlightStrength * 100)]} min={0} max={100} step={1}
                    onValueChange={([v]) => { registerInteraction(); setHighlightStrength(v / 100); }} />
                </div>
                <p className="text-slate-600 text-[10px]">baked into tile · fully tileable · free at stamp time</p>
              </div>
            )}
          </div>

          {/* Shape mode */}
          <div className="space-y-1.5">
            <Label className="text-slate-400 text-xs">Shape Mode</Label>
            <div className="grid grid-cols-3 gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800">
              {(["voxel","pyramid","mesh","curved","delaunay","voronoi"] as const).map(m => (
                <button key={m} onClick={() => { registerInteraction(); setShapeMode(m); }}
                  className={`py-1 rounded font-medium text-[10px] capitalize transition-colors
                    ${shapeMode === m ? "bg-indigo-600 text-white" : "text-slate-400 hover:text-white"}`}>
                  {m}
                </button>
              ))}
            </div>
            {(shapeMode === "delaunay" || shapeMode === "voronoi") && gridSize > 128 && (
              <p className="text-amber-500 text-[10px]">⚠ slow at grid &gt;128 — triangulating {gridSize*gridSize} pts</p>
            )}
            {shapeMode === "curved" && (
              <div className="space-y-2 pt-1">
                <div className="flex justify-between items-center gap-2">
                  <Label className="text-slate-400 text-xs shrink-0">Line Stride</Label>
                  <input type="number" min={1} max={128} step={1} value={curvedStride}
                    onChange={e => { registerInteraction(); const v=Math.max(1,Math.min(128,parseInt(e.target.value)||1)); setCurvedStride(v); }}
                    className="w-14 text-right text-indigo-400 font-mono text-xs bg-slate-900 border border-slate-700 rounded px-1 py-0.5" />
                </div>
                <Slider value={[curvedStride]} min={1} max={16} step={1}
                  onValueChange={([v]) => { registerInteraction(); setCurvedStride(v); }} />
                <div className="flex justify-between items-center gap-2">
                  <Label className="text-slate-400 text-xs shrink-0">Line Width</Label>
                  <input type="number" min={0} max={50} step={0.5} value={curvedLineW}
                    onChange={e => { registerInteraction(); const v=Math.max(0,Math.min(50,parseFloat(e.target.value)||0)); setCurvedLineW(v); }}
                    className="w-14 text-right text-indigo-400 font-mono text-xs bg-slate-900 border border-slate-700 rounded px-1 py-0.5" />
                </div>
                <Slider value={[curvedLineW]} min={0} max={10} step={0.25}
                  onValueChange={([v]) => { registerInteraction(); setCurvedLineW(v); }} />
                <div className="flex items-center justify-between">
                  <Label className="text-slate-400 text-xs">Depth Correct</Label>
                  <Switch checked={curvedDepthCorrect}
                    onCheckedChange={c => { registerInteraction(); setCurvedDepthCorrect(c); }} />
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                  <Label className="text-slate-300 text-xs font-medium">Column Curves</Label>
                  <Switch checked={showColumnCurves}
                    onCheckedChange={c => { registerInteraction(); setShowColumnCurves(c); }} />
                </div>
                {showColumnCurves && (
                  <>
                    <div className="flex justify-between items-center gap-2">
                      <Label className="text-slate-400 text-xs shrink-0">Col Stride</Label>
                      <input type="number" min={1} max={128} step={1} value={columnStride}
                        onChange={e => { registerInteraction(); setColumnStride(Math.max(1,Math.min(128,parseInt(e.target.value)||1))); }}
                        className="w-14 text-right text-indigo-400 font-mono text-xs bg-slate-900 border border-slate-700 rounded px-1 py-0.5" />
                    </div>
                    <Slider value={[columnStride]} min={1} max={16} step={1}
                      onValueChange={([v]) => { registerInteraction(); setColumnStride(v); }} />
                    <div className="flex justify-between items-center gap-2">
                      <Label className="text-slate-400 text-xs shrink-0">Col Width</Label>
                      <input type="number" min={0} max={50} step={0.5} value={columnLineW}
                        onChange={e => { registerInteraction(); setColumnLineW(Math.max(0,Math.min(50,parseFloat(e.target.value)||0))); }}
                        className="w-14 text-right text-indigo-400 font-mono text-xs bg-slate-900 border border-slate-700 rounded px-1 py-0.5" />
                    </div>
                    <Slider value={[columnLineW]} min={0} max={10} step={0.25}
                      onValueChange={([v]) => { registerInteraction(); setColumnLineW(v); }} />
                    <p className="text-slate-600 text-[10px]">col width 0 = matches row line width</p>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Opacity */}
          <div className="space-y-1.5">
            <div className="flex justify-between items-center">
              <Label className="text-slate-400 text-xs">Opacity</Label>
              <span className="text-indigo-400 font-mono">
                {terrainOpacity === 1.0 ? "100%" : `${Math.round(terrainOpacity * 100)}%`}
              </span>
            </div>
            <Slider value={[terrainOpacity]} min={0.05} max={1.0} step={0.05}
              onValueChange={([v]) => { registerInteraction(); setTerrainOpacity(v); }} />
          </div>

          {/* Toggles */}
          <div className="space-y-3 pt-1">
            <div className="flex items-center justify-between">
              <Label className="text-slate-400 text-xs">
                {shapeMode === "mesh" ? "Face Fill" : "Show Walls"}
              </Label>
              <Switch checked={showWalls}
                onCheckedChange={c => { registerInteraction(); setShowWalls(c); }} />
            </div>
            <div className="flex items-center justify-between">
              <Label className="text-slate-400 text-xs">Invert Heights</Label>
              <Switch checked={invertHeights}
                onCheckedChange={c => { registerInteraction(); setInvertHeights(c); }} />
            </div>
            <div className="flex items-center justify-between">
              <Label className="text-slate-400 text-xs">Source Colors</Label>
              <Switch checked={showSourceColors}
                onCheckedChange={c => { registerInteraction(); setShowSourceColors(c); }} />
            </div>
          </div>

          {/* Outline width */}
          <div className="space-y-1.5 pt-2 border-t border-slate-800">
            <div className="flex justify-between items-center">
              <Label className="text-slate-400 text-xs">Outline</Label>
              <span className="text-indigo-400 font-mono">
                {outlineWidth === 0 ? "off" : outlineWidth === 0.5 ? "hairline" : `${outlineWidth}px`}
              </span>
            </div>
            <Slider value={[outlineWidth]} min={0} max={3} step={0.5}
              onValueChange={([v]) => { registerInteraction(); setOutlineWidth(v); }} />
            <p className="text-slate-600 text-[10px]">
              {shapeMode === "mesh" ? "wireframe width" : "top-face edge"} · hairline suits high grid sizes
            </p>
            {outlineWidth > 0 && (
              <div className="flex items-center gap-2 pt-0.5">
                <Label className="text-slate-500 text-[10px]">Colour</Label>
                <input type="color"
                  value={outlineColor === "auto" ? "#333333" : outlineColor}
                  onChange={e => { registerInteraction(); setOutlineColor(e.target.value); }}
                  className="w-7 h-5 bg-transparent border border-slate-700 rounded cursor-pointer" />
                {outlineColor !== "auto" && (
                  <button onClick={() => { registerInteraction(); setOutlineColor("auto"); }}
                    className="text-slate-500 hover:text-slate-300 text-[10px] underline">
                    auto
                  </button>
                )}
                {outlineColor === "auto" && (
                  <span className="text-slate-600 text-[10px]">auto (tinted per face)</span>
                )}
              </div>
            )}
          </div>

          {/* Anti-plateau */}
          <div className="space-y-1.5 pt-2 border-t border-slate-800">
            <div className="flex justify-between items-center">
              <Label className="text-slate-400 text-xs">Anti-Plateau</Label>
              <span className="text-indigo-400 font-mono text-xs">
                {antiPlateau === 0 ? "off" : `${Math.round(antiPlateau * 100)}%`}
              </span>
            </div>
            <Slider value={[antiPlateau]} min={0} max={1} step={0.05}
              onValueChange={sliderChange(setAntiPlateau)} />
            <p className="text-slate-600 text-[10px]">erodes cliff edges · rounds plateau shoulders · no colour shift</p>
          </div>

          {/* Contour lines overlay */}
          <div className="space-y-1.5 pt-2 border-t border-slate-800">
            <div className="flex items-center justify-between">
              <Label className="text-slate-400 text-xs">Contour Lines ⭐</Label>
              <Switch checked={contourOn}
                onCheckedChange={c => { registerInteraction(); setContourOn(c); }} />
            </div>
            {contourOn && (
              <div className="space-y-2 pt-1">
                {/* Palette picker */}
                <Label className="text-slate-500 text-[10px]">Palette</Label>
                <div className="grid grid-cols-3 gap-1">
                  {(["grayscale","primary","organic","rainbow","random","zebra"] as ContourPalette[]).map(p => (
                    <button key={p} onClick={() => { registerInteraction(); setContourPalette(p); }}
                      className={`py-0.5 rounded text-[9px] font-medium capitalize transition-colors
                        ${contourPalette === p ? "bg-indigo-600 text-white" : "bg-slate-800 text-slate-400 hover:text-white"}`}>
                      {p === 'grayscale' ? 'gray' : p === 'primary' ? 'RYB' : p}
                    </button>
                  ))}
                </div>
                {/* Palette preview swatches */}
                <div className="flex gap-0.5 h-3 rounded overflow-hidden">
                  {Array.from({length: 12}, (_, i) => (
                    <div key={i} className="flex-1"
                      style={{background: getContourColor(i+1, 12, contourPalette)}} />
                  ))}
                </div>
                {/* Levels — text input + slider */}
                <div className="flex justify-between items-center gap-2">
                  <Label className="text-slate-400 text-xs shrink-0">Levels</Label>
                  <input type="number" min={1} max={99} value={contourLevels}
                    onChange={e => { registerInteraction(); const v=Math.max(1,Math.min(99,parseInt(e.target.value)||1)); setContourLevels(v); }}
                    className="w-12 text-right text-indigo-400 font-mono text-xs bg-slate-900 border border-slate-700 rounded px-1 py-0.5" />
                </div>
                <Slider value={[contourLevels]} min={1} max={50} step={1}
                  onValueChange={([v]) => { registerInteraction(); setContourLevels(v); }} />
                {/* Line width */}
                <div className="flex justify-between items-center gap-2">
                  <Label className="text-slate-400 text-xs shrink-0">Line Width</Label>
                  <input type="number" min={0.5} max={222} step={0.5} value={contourLineWMult}
                    onChange={e => { registerInteraction(); const v=Math.max(0.5,Math.min(222,parseFloat(e.target.value)||0.5)); setContourLineWMult(v); }}
                    className="w-14 text-right text-indigo-400 font-mono text-xs bg-slate-900 border border-slate-700 rounded px-1 py-0.5" />
                </div>
                <Slider value={[contourLineWMult]} min={0.5} max={10} step={0.5}
                  onValueChange={([v]) => { registerInteraction(); setContourLineWMult(v); }} />
                {/* Opacity */}
                <div className="flex justify-between items-center">
                  <Label className="text-slate-400 text-xs">Opacity</Label>
                  <span className="text-indigo-400 font-mono text-xs">{Math.round(contourOpacity*100)}%</span>
                </div>
                <Slider value={[contourOpacity]} min={0.1} max={1} step={0.05}
                  onValueChange={([v]) => { registerInteraction(); setContourOpacity(v); }} />
                <div className="flex items-center justify-between">
                  <Label className="text-slate-400 text-xs">Depth Correct</Label>
                  <Switch checked={contourDepthCorrect}
                    onCheckedChange={c => { registerInteraction(); setContourDepthCorrect(c); }} />
                </div>
                <p className="text-slate-600 text-[10px]">curved mode: depth-correct when on · other modes: flat overlay</p>
              </div>
            )}
          </div>

          {/* Voxel rounding — pillow vignette on each top face */}
          {shapeMode === "voxel" && (
            <div className="space-y-1.5 pt-2 border-t border-slate-800">
              <div className="flex justify-between items-center">
                <Label className="text-slate-400 text-xs">Top Rounding</Label>
                <span className="text-indigo-400 font-mono text-xs">
                  {voxelRound === 0 ? "off" : `${Math.round(voxelRound * 100)}%`}
                </span>
              </div>
              <Slider value={[voxelRound]} min={0} max={1} step={0.05}
                onValueChange={([v]) => { registerInteraction(); setVoxelRound(v); }} />
              <p className="text-slate-600 text-[10px]">darkens voxel top edges · softens the flat-top look</p>
            </div>
          )}

          {/* Sharpen */}
          <div className="space-y-1.5 pt-2 border-t border-slate-800">
            <div className="flex justify-between items-center">
              <Label className="text-slate-400 text-xs">Sharpen</Label>
              <span className="text-indigo-400 font-mono text-xs">
                {['off','light','medium','strong','ultra'][Math.round(sharpenAmount * 2)]}
              </span>
            </div>
            <Slider value={[sharpenAmount]} min={0} max={2} step={0.5}
              onValueChange={([v]) => { registerInteraction(); setSharpenAmount(v); }} />
            <p className="text-slate-600 text-[10px]">crispens edges before export · preview updates live</p>
          </div>

          {/* Background */}
          <div className="flex items-center justify-between pt-2 border-t border-slate-800">
            <Label className="text-slate-400 text-xs">Background</Label>
            <input type="color" value={bgColor}
              onChange={e => { registerInteraction(); setBgColor(e.target.value); }}
              className="w-8 h-6 bg-transparent border border-slate-700 rounded cursor-pointer" />
          </div>

          {/* Tile snap info */}
          <div className="space-y-1.5 pt-2 border-t border-slate-800">
            <div className="flex justify-between items-center">
              <Label className="text-slate-400 text-xs">Tile Snap</Label>
              <span className={`font-mono text-[10px] ${
                liveSnapLabel.startsWith("✓") ? "text-green-400" : "text-amber-400"
              }`}>{liveSnapLabel}</span>
            </div>
            <p className="text-slate-600 text-[10px]">
              Orange box: {liveTileW}×{liveKTileH}px
            </p>
            <p className="text-slate-600 text-[10px]">
              60° = perfect 2-row snap · blue = 1 tile · orange = export crop
            </p>
          </div>
        </div>

        {/* Action buttons */}
        <div className="p-3 border-t border-slate-800 space-y-2 shrink-0">
          <Button onClick={handleConvertToTile} disabled={!hasImage}
            className="w-full bg-teal-800 hover:bg-teal-700 text-white font-semibold text-xs
                       flex items-center justify-center gap-2 disabled:opacity-40">
            <GridIcon className="w-3.5 h-3.5" /> Convert to Tile
          </Button>
          <div className="flex gap-2">
            <Button onClick={saveImage} disabled={!hasImage}
              className="flex-1 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs
                         flex items-center justify-center gap-2 disabled:opacity-40">
              <Download className="w-3.5 h-3.5" /> Save JPEG
            </Button>
            <button
              onClick={() => { registerInteraction(); setFillScreen(f => !f); }}
              title={fillScreen ? "Fill screen on — click to restore orange-box view" : "Fill entire screen with tiles"}
              className={`px-2.5 rounded text-[10px] font-medium border transition-colors
                ${fillScreen
                  ? "bg-violet-700 border-violet-500 text-white"
                  : "border-slate-700 text-slate-400 hover:text-white hover:border-slate-500"
                }`}>
              {fillScreen ? "⊞ filling" : "⊞ fill"}
            </button>
          </div>
          <p className="text-slate-600 text-[10px]">
            {fillScreen
              ? "whole screen tiled · Save JPEG captures without overlays"
              : "Save JPEG = full screen, no guides · Convert to Tile = orange crop"}
          </p>
          <div className="flex items-center justify-between pt-1">
            <div className="flex flex-col">
              <Label className="text-slate-400 text-xs cursor-pointer select-none">
                Max quality (1.0)
              </Label>
              <span className="text-slate-600 text-[10px]">warning: huge file size</span>
            </div>
            <Switch checked={maxQuality}
              onCheckedChange={v => { registerInteraction(); setMaxQuality(v); }} />
          </div>
        </div>
      </div>

      {/* ── High-res confirm dialog ──────────────────────────────────────── */}
      <Dialog open={pendingGridSize !== null} onOpenChange={open => !open && setPendingGridSize(null)}>
        <DialogContent className="max-w-sm bg-slate-900 border-slate-700 text-slate-100">
          <DialogHeader>
            <DialogTitle className="text-white">
              Render at {pendingGridSize}×{pendingGridSize}?
            </DialogTitle>
            <DialogDescription className="text-slate-400 text-sm leading-relaxed">
              {pendingGridSize}×{pendingGridSize} takes several seconds and the screen will
              briefly pause. Use 128 for live preview.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex gap-2 justify-end pt-1">
            <Button variant="ghost" onClick={() => setPendingGridSize(null)}
              className="text-slate-300 hover:text-white">Cancel</Button>
            <Button className="bg-indigo-600 hover:bg-indigo-500 text-white"
              onClick={() => { if (pendingGridSize) setGridSize(pendingGridSize); setPendingGridSize(null); }}>
              Proceed
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Tile preview dialog ──────────────────────────────────────────── */}
      <Dialog open={showTilePreview} onOpenChange={setShowTilePreview}>
        <DialogContent className="max-w-2xl bg-slate-900 border-slate-700 text-slate-100">
          <DialogHeader>
            <DialogTitle className="text-white">Tile Preview</DialogTitle>
            {tileInfo && (
              <DialogDescription className="text-slate-400 text-xs">
                {tileInfo.width} × {tileInfo.height} px · ratio {tileInfo.ratio}:1 · white outline = one tile
              </DialogDescription>
            )}
          </DialogHeader>
          <div className="my-3 bg-slate-950 rounded border border-slate-800 overflow-hidden
                          flex items-center justify-center p-2">
            {tilePreviewUrl && (
              <img src={tilePreviewUrl} alt="3×3 tiling preview"
                style={{ maxWidth: "100%", maxHeight: "60vh", objectFit: "contain" }}
                className="rounded" />
            )}
          </div>
          <DialogFooter className="flex gap-2 justify-end">
            <Button variant="ghost" onClick={() => setShowTilePreview(false)}
              className="text-slate-300 hover:text-white">Cancel</Button>
            <Button className="bg-indigo-600 hover:bg-indigo-500 text-white"
              onClick={handleConfirmTileExport}>
              Save Tile JPEG
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
