import { useEffect, useRef, useState, useCallback, useMemo } from "react";
import { saveCanvasAs } from "@/lib/saveWithWatermark";
import { Link } from "wouter";
import { Cell, LatticeType, DivisionConfig, SearchResult, Discovery, PresetShape, PackerRenderInstance } from "./app32/types";
import { PackerPanel } from "./app32/PackerPanel";
import {
  toScreen, fromScreen, getHexVertices,
  toScreenSquare, fromScreenSquare, getSquareVertices,
  toScreenTriangle, getTriangleVertices, fromScreenTriangle,
} from "./app32/projections";
import { computeTarget, getConfigsForLattice, DIVISION_CONFIGS, getUniqueOrientations } from "./app32/lattice";
import { buildFractal, FractalGroup, FractalResult } from "./app32/fractal";
import { WindowPackInstance, packVisibleViewport, packShapeTarget } from "./app32/windowPack";
import { repTileEngine } from "./app32/engine";
import { getCanonicalFingerprint, getCanonicalFingerprintGaussian, transformCell, transformCellGaussian, transformCellTriangle } from "./app32/canonicals";

const HOF_KEY = "awl-app32-hof";
const COLORS_D4 = ["#ef4444", "#3b82f6", "#22c55e", "#a855f7"];
const GRID_COLOR = "#1a2538";
const DEFAULT_BG = "#7a5800";

// 8-color palette — earthy monochrome: 4-color = black/grey/red/white; all 8 adds card-grey and ochre
const FRACTAL_PALETTE = [
  "#111111", // black
  "#6b7280", // grey
  "#7f1d1d", // deep rich red
  "#f5f5f4", // warm white
  "#374151", // card grey
  "#b45309", // yellow ochre
  "#292524", // near-black warm
  "#d6c9a5", // warm tan
];

// HSL hue families and lightness levels for the "gradient" mode
const HSL_HUES  = [0, 210, 130, 280];   // red / blue / green / purple families
const HSL_LIGHTS = [38, 50, 62, 72];    // darkest → lightest within each family

type FractalColorMode = "palette" | "xor" | "hsl";

interface FractalDisplayOpts {
  grid:      boolean;
  outline:   boolean;
  colorMode: FractalColorMode;
  numColors: number;   // 2–8, used by palette and xor modes
  ghosts:    Cell[][];  // full inflated targets that were only partially covered
}

function computeFractalColor(
  g: FractalGroup,
  opts: FractalDisplayOpts,
): { fill: string; stroke: string } {
  const { outline, grid, colorMode, numColors } = opts;
  // When grid is hidden in filled mode, use fill as stroke so cell borders vanish
  const mergeStroke = !outline && !grid;

  if (colorMode === "hsl") {
    const hue = HSL_HUES[g.topColor % 4];
    const L   = HSL_LIGHTS[g.leafColor % 4];
    if (outline) return { fill: "transparent", stroke: `hsl(${hue},75%,${L}%)` };
    const fillCol = `hsla(${hue},75%,${L}%,0.82)`;
    return {
      fill:   fillCol,
      stroke: mergeStroke ? fillCol : `hsl(${hue},75%,${Math.min(L + 14, 90)}%)`,
    };
  }

  const N   = Math.max(2, Math.min(8, numColors));
  const idx = colorMode === "xor"
    ? g.pathXor % N
    : g.leafColor % N;
  const col = FRACTAL_PALETTE[idx % FRACTAL_PALETTE.length];
  if (outline) return { fill: "transparent", stroke: col };
  const fillCol = col + "cc";
  return { fill: fillCol, stroke: mergeStroke ? fillCol : col };
}

// ★ = confirmed rep-4 tile; others are candidates for the engine to verify
const PRESETS: PresetShape[] = [
  // ── Square (Gaussian) ────────────────────────────────────────────────────────
  { id: "ltr",    name: "L-Tromino ★",       lattice: "gaussian",   cells: [{u:0,v:0},{u:1,v:0},{u:0,v:1}] },
  { id: "ltet",   name: "L-Tetromino ★",     lattice: "gaussian",   cells: [{u:0,v:0},{u:1,v:0},{u:0,v:1},{u:0,v:2}] },
  { id: "skew4",  name: "Skew 4",            lattice: "gaussian",   cells: [{u:0,v:0},{u:1,v:0},{u:1,v:1},{u:2,v:1}] },
  { id: "sq22",   name: "Square 2×2 ★",      lattice: "gaussian",   cells: [{u:0,v:0},{u:1,v:0},{u:0,v:1},{u:1,v:1}] },
  { id: "ppent",  name: "P-Pentomino ★",     lattice: "gaussian",   cells: [{u:0,v:0},{u:1,v:0},{u:0,v:1},{u:1,v:1},{u:0,v:2}] },
  { id: "ttet",   name: "T-Tetromino",       lattice: "gaussian",   cells: [{u:0,v:0},{u:1,v:0},{u:2,v:0},{u:1,v:1}] },
  { id: "skew5",  name: "Skew 5",            lattice: "gaussian",   cells: [{u:0,v:0},{u:1,v:0},{u:1,v:1},{u:2,v:1},{u:2,v:2}] },
  { id: "bar4",   name: "1×4 Bar ★",         lattice: "gaussian",   cells: [{u:0,v:0},{u:1,v:0},{u:2,v:0},{u:3,v:0}] },
  { id: "wpent",  name: "W-Pentomino",       lattice: "gaussian",   cells: [{u:0,v:0},{u:0,v:1},{u:1,v:1},{u:1,v:2},{u:2,v:2}] },
  { id: "fpent",  name: "F-Pentomino",       lattice: "gaussian",   cells: [{u:1,v:0},{u:2,v:0},{u:0,v:1},{u:1,v:1},{u:1,v:2}] },
  { id: "ypent",  name: "Y-Pentomino",       lattice: "gaussian",   cells: [{u:1,v:0},{u:0,v:1},{u:1,v:1},{u:1,v:2},{u:1,v:3}] },
  { id: "rect24", name: "2×4 Rectangle ★",   lattice: "gaussian",   cells: [{u:0,v:0},{u:1,v:0},{u:2,v:0},{u:3,v:0},{u:0,v:1},{u:1,v:1},{u:2,v:1},{u:3,v:1}] },
  // ── Hex (Eisenstein) ─────────────────────────────────────────────────────────
  { id: "hrho",   name: "Rhombus 2×2 ★",     lattice: "eisenstein", cells: [{u:0,v:0},{u:1,v:0},{u:0,v:1},{u:1,v:1}] },
  { id: "hstr4",  name: "Strip 4 ★",         lattice: "eisenstein", cells: [{u:0,v:0},{u:1,v:0},{u:2,v:0},{u:3,v:0}] },
  { id: "hL3",    name: "L-Hex 3",           lattice: "eisenstein", cells: [{u:0,v:0},{u:1,v:0},{u:0,v:1}] },
  { id: "hL4",    name: "L-Hex 4",           lattice: "eisenstein", cells: [{u:0,v:0},{u:1,v:0},{u:2,v:0},{u:0,v:1}] },
  { id: "ht4",    name: "T-Hex 4",           lattice: "eisenstein", cells: [{u:0,v:0},{u:1,v:0},{u:2,v:0},{u:1,v:1}] },
  { id: "hp5",    name: "P-Hex 5",           lattice: "eisenstein", cells: [{u:0,v:0},{u:1,v:0},{u:2,v:0},{u:0,v:1},{u:1,v:1}] },
  { id: "hsk4",   name: "S-Hex 4",           lattice: "eisenstein", cells: [{u:0,v:0},{u:1,v:0},{u:1,v:1},{u:2,v:1}] },
  { id: "hstr3",  name: "Strip 3",           lattice: "eisenstein", cells: [{u:0,v:0},{u:1,v:0},{u:2,v:0}] },
  { id: "hL5",    name: "L-Hex 5",           lattice: "eisenstein", cells: [{u:0,v:0},{u:1,v:0},{u:2,v:0},{u:3,v:0},{u:0,v:1}] },
  { id: "h23",    name: "Hex 2×3",           lattice: "eisenstein", cells: [{u:0,v:0},{u:1,v:0},{u:2,v:0},{u:0,v:1},{u:1,v:1},{u:2,v:1}] },
  { id: "h33",    name: "Hex 3×3",           lattice: "eisenstein", cells: [{u:0,v:0},{u:1,v:0},{u:2,v:0},{u:0,v:1},{u:1,v:1},{u:2,v:1},{u:0,v:2},{u:1,v:2},{u:2,v:2}] },
  { id: "hcross", name: "Hex Cross",         lattice: "eisenstein", cells: [{u:1,v:0},{u:0,v:1},{u:1,v:1},{u:2,v:1},{u:1,v:2}] },
  // ── Triangle (Polyiamond) ────────────────────────────────────────────────────
  { id: "sphinx", name: "Sphinx ★",          lattice: "triangle",   cells: [{u:0,v:0},{u:1,v:0},{u:2,v:0},{u:0,v:1},{u:1,v:1},{u:0,v:2}] },
  { id: "hook6",  name: "Hook 6",            lattice: "triangle",   cells: [{u:0,v:0},{u:1,v:0},{u:2,v:0},{u:3,v:0},{u:0,v:1},{u:1,v:1}] },
  { id: "tribar", name: "Triangle 4 ★",      lattice: "triangle",   cells: [{u:0,v:0},{u:1,v:0},{u:2,v:0},{u:1,v:1}] },
  { id: "tdiam",  name: "Diamond 2",         lattice: "triangle",   cells: [{u:0,v:0},{u:1,v:0}] },
  { id: "tbar3",  name: "Bar 3",             lattice: "triangle",   cells: [{u:0,v:0},{u:1,v:0},{u:2,v:0}] },
  { id: "tbar4",  name: "Bar 4",             lattice: "triangle",   cells: [{u:0,v:0},{u:1,v:0},{u:2,v:0},{u:3,v:0}] },
  { id: "tpar4",  name: "Parallelogram 4",   lattice: "triangle",   cells: [{u:0,v:0},{u:1,v:0},{u:0,v:1},{u:1,v:1}] },
  { id: "ttri4",  name: "Equil. Triangle ★", lattice: "triangle",   cells: [{u:0,v:0},{u:1,v:0},{u:2,v:0},{u:0,v:1}] },
  { id: "ttrap5", name: "Trapezoid 5",       lattice: "triangle",   cells: [{u:0,v:0},{u:1,v:0},{u:2,v:0},{u:0,v:1},{u:1,v:1}] },
  { id: "trect6", name: "Rect 2×3",          lattice: "triangle",   cells: [{u:0,v:0},{u:1,v:0},{u:2,v:0},{u:0,v:1},{u:1,v:1},{u:2,v:1}] },
  { id: "thook5", name: "L-Tri 5",           lattice: "triangle",   cells: [{u:0,v:0},{u:1,v:0},{u:2,v:0},{u:3,v:0},{u:0,v:1}] },
];

const cellKey = (c: Cell) => `${c.u},${c.v}`;
const parseKey = (k: string): Cell => { const [u, v] = k.split(",").map(Number); return { u, v }; };

// ── Fingerprint by lattice ─────────────────────────────────────────────────────
function getFingerprint(shape: Cell[], lattice: LatticeType): string {
  if (lattice === "gaussian") return getCanonicalFingerprintGaussian(shape);
  return getCanonicalFingerprint(shape); // works for both eisenstein and triangle
}

// ── Stable draw params — zoom only, no shape bbox ─────────────────────────────
// Used during drawing so the grid never jumps as cells are added/removed.
// cx/cy always at canvas centre; cellSize driven purely by the zoom slider.
const DRAW_BASE_SIZE = 58; // px per cell at zoom=1

function getDrawParams(W: number, H: number, zoom: number): { cx: number; cy: number; cellSize: number } {
  return { cx: W / 2, cy: H / 2, cellSize: DRAW_BASE_SIZE * zoom };
}

// ── Display parameters (auto-fit + zoom) ─ used for fractal result view ───────
function computeDisplayParams(
  cells: Cell[],
  W: number, H: number,
  lattice: LatticeType,
  zoom: number,
): { cx: number; cy: number; cellSize: number } {
  if (cells.length === 0) return { cx: W / 2, cy: H / 2, cellSize: DRAW_BASE_SIZE * zoom };

  // Each lattice has its own unit-scale projection (s=1).
  // At scale s=cellSize the screen coordinate is: screen = origin + cellSize * unit.
  const pts = cells.map(c =>
    lattice === "gaussian"
      ? toScreenSquare(c.u, c.v, 0, 0, 1)
      : lattice === "triangle"
        ? toScreenTriangle(c.u, c.v, 0, 0, 1)
        : toScreen(c.u, c.v, 0, 0, 1),
  );
  const xMin = Math.min(...pts.map(p => p.px));
  const xMax = Math.max(...pts.map(p => p.px));
  const yMin = Math.min(...pts.map(p => p.py));
  const yMax = Math.max(...pts.map(p => p.py));

  const pad = lattice === "gaussian" ? 1 : 2;
  const spanX = xMax - xMin + pad;
  const spanY = yMax - yMin + pad;

  const rawSize = Math.min((W * 0.72) / spanX, (H * 0.72) / spanY, 90);
  const cellSize = Math.max(rawSize, 10) * zoom;

  const midX = (xMin + xMax) / 2;
  const midY = (yMin + yMax) / 2;
  const cx = W / 2 - midX * cellSize;
  const cy = H / 2 - midY * cellSize;

  return { cx, cy, cellSize };
}

// ── Drawing helpers ────────────────────────────────────────────────────────────
function drawHex(ctx: CanvasRenderingContext2D, u: number, v: number,
  cx: number, cy: number, cs: number, fill: string, stroke: string) {
  const { px, py } = toScreen(u, v, cx, cy, cs);
  const verts = getHexVertices(px, py, cs);
  ctx.beginPath();
  ctx.moveTo(verts[0].px, verts[0].py);
  for (let i = 1; i < verts.length; i++) ctx.lineTo(verts[i].px, verts[i].py);
  ctx.closePath();
  ctx.fillStyle = fill; ctx.fill();
  ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke();
}

function drawSquare(ctx: CanvasRenderingContext2D, u: number, v: number,
  cx: number, cy: number, cs: number, fill: string, stroke: string) {
  const { px, py } = toScreenSquare(u, v, cx, cy, cs);
  const verts = getSquareVertices(px, py, cs);
  ctx.beginPath();
  ctx.moveTo(verts[0].px, verts[0].py);
  for (let i = 1; i < verts.length; i++) ctx.lineTo(verts[i].px, verts[i].py);
  ctx.closePath();
  ctx.fillStyle = fill; ctx.fill();
  ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke();
}

function drawTriangle(ctx: CanvasRenderingContext2D, u: number, v: number,
  cx: number, cy: number, cs: number, fill: string, stroke: string) {
  const verts = getTriangleVertices(u, v, cx, cy, cs);
  ctx.beginPath();
  ctx.moveTo(verts[0].px, verts[0].py);
  ctx.lineTo(verts[1].px, verts[1].py);
  ctx.lineTo(verts[2].px, verts[2].py);
  ctx.closePath();
  ctx.fillStyle = fill; ctx.fill();
  ctx.strokeStyle = stroke; ctx.lineWidth = 0.8; ctx.stroke();
}

function drawCell(ctx: CanvasRenderingContext2D, c: Cell,
  cx: number, cy: number, cs: number, lattice: LatticeType, fill: string, stroke: string) {
  if (lattice === "eisenstein") drawHex(ctx, c.u, c.v, cx, cy, cs, fill, stroke);
  else if (lattice === "gaussian") drawSquare(ctx, c.u, c.v, cx, cy, cs, fill, stroke);
  else drawTriangle(ctx, c.u, c.v, cx, cy, cs, fill, stroke);
}

/**
 * Draw only the outer perimeter of a FractalGroup — no internal cell borders.
 * Uses edge-counting: each cell contributes its polygon edges; edges shared by
 * two cells cancel out (internal), leaving only boundary edges to stroke.
 */
function drawGroupOutline(
  ctx: CanvasRenderingContext2D,
  group: FractalGroup,
  cx: number, cy: number, cs: number,
  lattice: LatticeType,
  strokeColor: string,
) {
  // Map: canonical edge key → [ptA, ptB] for boundary edges
  // First encounter: store edge; second encounter: remove (it's shared/internal)
  const boundary = new Map<string, [number, number, number, number]>();

  for (const cell of group.cells) {
    let verts: { px: number; py: number }[];
    if (lattice === "eisenstein") {
      const { px, py } = toScreen(cell.u, cell.v, cx, cy, cs);
      verts = getHexVertices(px, py, cs);
    } else if (lattice === "gaussian") {
      const { px, py } = toScreenSquare(cell.u, cell.v, cx, cy, cs);
      verts = getSquareVertices(px, py, cs);
    } else {
      verts = getTriangleVertices(cell.u, cell.v, cx, cy, cs);
    }

    const n = verts.length;
    for (let i = 0; i < n; i++) {
      const a = verts[i];
      const b = verts[(i + 1) % n];
      // Round to avoid floating-point mismatches between adjacent cells
      const ax = Math.round(a.px * 10);
      const ay = Math.round(a.py * 10);
      const bx = Math.round(b.px * 10);
      const by = Math.round(b.py * 10);
      // Canonical key: smaller endpoint first
      const key = (ax < bx || (ax === bx && ay <= by))
        ? `${ax},${ay}|${bx},${by}`
        : `${bx},${by}|${ax},${ay}`;

      if (boundary.has(key)) {
        boundary.delete(key);          // shared — remove
      } else {
        boundary.set(key, [a.px, a.py, b.px, b.py]);
      }
    }
  }

  // Draw all surviving (boundary) edges in a single path for efficiency
  ctx.beginPath();
  for (const [x1, y1, x2, y2] of boundary.values()) {
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
  }
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function drawGrid(ctx: CanvasRenderingContext2D, W: number, H: number,
  cx: number, cy: number, cs: number, lattice: LatticeType) {
  const mg = 3;
  if (lattice === "eisenstein") {
    const r = Math.ceil(W / cs) + mg;
    for (let u = -r; u <= r; u++) {
      for (let v = -r; v <= r; v++) {
        const { px, py } = toScreen(u, v, cx, cy, cs);
        if (px < -cs * 2 || px > W + cs * 2 || py < -cs * 2 || py > H + cs * 2) continue;
        drawHex(ctx, u, v, cx, cy, cs, "transparent", GRID_COLOR);
      }
    }
  } else if (lattice === "gaussian") {
    const ru = Math.ceil(W / cs) + mg;
    const rv = Math.ceil(H / cs) + mg;
    for (let u = -ru; u <= ru; u++) {
      for (let v = -rv; v <= rv; v++) {
        const { px, py } = toScreenSquare(u, v, cx, cy, cs);
        if (px < -cs * 2 || px > W + cs * 2 || py < -cs * 2 || py > H + cs * 2) continue;
        drawSquare(ctx, u, v, cx, cy, cs, "transparent", GRID_COLOR);
      }
    }
  } else {
    // Triangle — step s/2 in x (per u+v unit), s*√3/2 in y (per v row)
    const stepY = cs * 0.8660254037844386;
    const vMin = Math.floor((cy - H - cs) / stepY) - 1;
    const vMax = Math.ceil(cy / stepY) + 1;
    const uvMin = Math.floor(2 * (-cs - cx) / cs) - 2;
    const uvMax = Math.ceil(2 * (W + cs - cx) / cs) + 2;
    for (let v = vMin; v <= vMax; v++) {
      for (let u = uvMin - v; u <= uvMax - v; u++) {
        drawTriangle(ctx, u, v, cx, cy, cs, "transparent", GRID_COLOR);
      }
    }
  }
}

// ── Active cell color by lattice ───────────────────────────────────────────────
function activeColors(lattice: LatticeType): { fill: string; stroke: string } {
  if (lattice === "eisenstein") return { fill: "#34d399cc", stroke: "#059669" };
  if (lattice === "gaussian")   return { fill: "#fbbf24cc", stroke: "#d97706" };
  return                               { fill: "#a78bfacc", stroke: "#7c3aed" };
}

// ── Main render ────────────────────────────────────────────────────────────────
function render(
  canvas: HTMLCanvasElement,
  activeCells: Set<string>,
  lattice: LatticeType,
  result: SearchResult | null,
  showFractal: boolean,
  zoom: number,
  fractalGroups: FractalGroup[] | null,
  fractalOpts: FractalDisplayOpts,
  panOffset: { x: number; y: number } = { x: 0, y: 0 },
  bgColor: string = DEFAULT_BG,
  windowPackInstances: WindowPackInstance[] | null = null,
) {
  const ctx = canvas.getContext("2d")!;
  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, W, H);

  const shape = [...activeCells].map(parseKey);

  // ── Full-Window Fuzzy Pack mode ─────────────────────────────────────────────
  if (windowPackInstances && windowPackInstances.length > 0) {
    const { cx: baseCx, cy: baseCy, cellSize } = getDrawParams(W, H, zoom);
    const cx = baseCx + panOffset.x;
    const cy = baseCy + panOffset.y;
    const N = Math.max(2, Math.min(8, fractalOpts.numColors));
    if (fractalOpts.grid) drawGrid(ctx, W, H, cx, cy, cellSize, lattice);
    for (const inst of windowPackInstances) {
      const effCs = inst.scaleShift ? cellSize / Math.pow(2, inst.scaleShift) : cellSize;
      const col = FRACTAL_PALETTE[inst.colorIndex % N];
      const fill = col + "cc";
      const stroke = fractalOpts.outline ? col : (fractalOpts.grid ? col : fill);
      for (const c of inst.cells) {
        drawCell(ctx, c, cx, cy, effCs, lattice, fill, stroke);
      }
    }
    return;
  }

  if (showFractal && fractalGroups && fractalGroups.length > 0) {
    // Use only main (non-gap-fill) cells for bounding-box / display-param calculation
    // so that gap-fill cells (at finer coordinate scales) don't shrink the viewport.
    const mainCells = fractalGroups.filter(g => !(g.scaleShift ?? 0)).flatMap(g => g.cells);
    const bboxCells = mainCells.length > 0 ? mainCells : fractalGroups.flatMap(g => g.cells);
    const base = computeDisplayParams(bboxCells, W, H, lattice, zoom);
    // Apply pan offset on top of auto-fit centre
    const cx = base.cx + panOffset.x;
    const cy = base.cy + panOffset.y;
    const { cellSize } = base;

    // Helper: draw ghost outlines (dashed faint lines showing intended full targets)
    const drawGhosts = () => {
      if (fractalOpts.ghosts.length === 0) return;
      ctx.save();
      ctx.setLineDash([5, 6]);
      for (const ghostCells of fractalOpts.ghosts) {
        const mockGroup: FractalGroup = { topColor: 0, leafColor: 0, pathXor: 0, cells: ghostCells };
        drawGroupOutline(ctx, mockGroup, cx, cy, cellSize, lattice, "#2d4a6e");
      }
      ctx.restore(); // also resets setLineDash
    };

    /**
     * Compute the rendering origin (drawCx, drawCy) for gap-fill cells.
     *
     * childrenX2 uses corner-indexed coords: cell (u,v) covers [u,u+1]×[v,v+1].
     * The screen projections (toScreenSquare / toScreen) are centroid-indexed.
     * To reconcile, shift the rendering origin so that a corner-indexed cell at
     * coordinate (u,v) is drawn at the centroid of that corner-indexed box.
     *
     * For scaleShift=k, effCs = cellSize/2^k.  The corner-indexed fine-grid
     * origin sits at (cx − cellSize/2, cy + cellSize/2) in screen space (the
     * top-left physical corner of the whole fractal region).  Adding half a
     * fine cell in each direction converts corner → centroid indexing:
     *
     *   drawCx = (cx − cellSize/2) + effCs/2  =  cx − (cellSize−effCs)/2
     *   drawCy = (cy + cellSize/2) − effCs/2  =  cy + (cellSize−effCs)/2
     *
     * This collapses to (cx, cy) when scaleShift=0 (effCs=cellSize), and gives
     * the previously-used cx−effCs/2 only for scaleShift=1 (a coincidence that
     * made level-1 gap cells look right while level-2+ were shifted).
     *
     * Eisenstein (hex) uses the same childrenX2 but its coset geometry yields
     * a different x-factor (1/4 instead of 1/2) and y-factor (√3/4 ≈ 0.433).
     */
    const gapOrigin = (effCs: number): { drawCx: number; drawCy: number } => {
      const delta = cellSize - effCs;
      if (lattice === "gaussian") {
        return { drawCx: cx - delta / 2, drawCy: cy + delta / 2 };
      } else if (lattice === "eisenstein") {
        return { drawCx: cx - delta / 4, drawCy: cy + delta * 0.4330127018922193 }; // δ·√3/4
      } else {
        // Triangle uses inflateD4Triangle (parity-aware); keep previous
        // effCs/2 formula — a deeper fix can be applied separately.
        return { drawCx: cx - effCs / 2, drawCy: cy + effCs / 2 };
      }
    };

    if (fractalOpts.outline) {
      // Outline mode: draw ghosts first, then clean shape perimeters (no grid, no fill)
      drawGhosts();
      for (const g of fractalGroups) {
        const { stroke } = computeFractalColor(g, fractalOpts);
        const scaleShift = g.scaleShift ?? 0;
        const effCs = scaleShift ? cellSize / Math.pow(2, scaleShift) : cellSize;
        const { drawCx, drawCy } = scaleShift ? gapOrigin(effCs) : { drawCx: cx, drawCy: cy };
        drawGroupOutline(ctx, g, drawCx, drawCy, effCs, lattice, stroke);
      }
    } else {
      // Filled mode: optionally show grid, draw ghosts, then fill each cell
      if (fractalOpts.grid) drawGrid(ctx, W, H, cx, cy, cellSize, lattice);
      drawGhosts();
      for (const g of fractalGroups) {
        const { fill, stroke } = computeFractalColor(g, fractalOpts);
        const scaleShift = g.scaleShift ?? 0;
        const effCs = scaleShift ? cellSize / Math.pow(2, scaleShift) : cellSize;
        const { drawCx, drawCy } = scaleShift ? gapOrigin(effCs) : { drawCx: cx, drawCy: cy };
        for (const c of g.cells) {
          drawCell(ctx, c, drawCx, drawCy, effCs, lattice, fill, stroke);
        }
      }
    }

  } else if (showFractal && result && result.placements.length > 0) {
    // Fallback while fractalGroups are computing
    const allInflated = result.placements.flat();
    const { cx, cy, cellSize } = computeDisplayParams(allInflated, W, H, lattice, zoom);
    if (fractalOpts.outline) {
      // Outline mode: draw clean perimeters for each level-1 placement
      for (let i = 0; i < result.placements.length; i++) {
        const col = COLORS_D4[i % COLORS_D4.length];
        const mockGroup: FractalGroup = { topColor: i, leafColor: i, pathXor: i, cells: result.placements[i] };
        drawGroupOutline(ctx, mockGroup, cx, cy, cellSize, lattice, col);
      }
    } else {
      drawGrid(ctx, W, H, cx, cy, cellSize, lattice);
      for (let i = 0; i < result.placements.length; i++) {
        const col = COLORS_D4[i % COLORS_D4.length];
        for (const c of result.placements[i]) {
          drawCell(ctx, c, cx, cy, cellSize, lattice, col + "cc", col);
        }
      }
    }
  } else {
    // Drawing mode: stable params so the grid never jumps when adding cells.
    const { cx, cy, cellSize } = getDrawParams(W, H, zoom);
    if (fractalOpts.grid) drawGrid(ctx, W, H, cx, cy, cellSize, lattice);

    const { fill, stroke } = activeColors(lattice);
    for (const c of shape) {
      drawCell(ctx, c, cx, cy, cellSize, lattice, fill, stroke);
    }
  }
}

// ── Animation types & helpers ──────────────────────────────────────────────────
interface AnimFrame {
  target: Cell[];
  placed: Cell[][];
  trying: Cell[] | null;
  good: boolean;
  label: string;
}

function renderAnim(
  canvas: HTMLCanvasElement,
  frame: AnimFrame,
  lattice: LatticeType,
  zoom: number,
  bgColor: string = DEFAULT_BG,
) {
  const ctx = canvas.getContext("2d")!;
  const W = canvas.width; const H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = bgColor; ctx.fillRect(0, 0, W, H);

  const { cx, cy, cellSize } = computeDisplayParams(frame.target, W, H, lattice, zoom);
  drawGrid(ctx, W, H, cx, cy, cellSize, lattice);

  // Cells already locked-in by placed copies
  const coveredKeys = new Set(frame.placed.flat().map(c => `${c.u},${c.v}`));

  // Draw target: uncovered cells brighter than covered ones so the remaining space is obvious
  for (const c of frame.target) {
    const covered = coveredKeys.has(`${c.u},${c.v}`);
    drawCell(ctx, c, cx, cy, cellSize, lattice,
      covered ? "#ffffff04" : "#ffffff11",
      covered ? "#ffffff18" : "#ffffff50");
  }

  for (let i = 0; i < frame.placed.length; i++) {
    const col = COLORS_D4[i % COLORS_D4.length];
    for (const c of frame.placed[i])
      drawCell(ctx, c, cx, cy, cellSize, lattice, col + "bb", col);
  }

  if (frame.trying) {
    const col = frame.good ? "#fbbf24" : "#ef4444";
    for (const c of frame.trying)
      drawCell(ctx, c, cx, cy, cellSize, lattice, col + "99", col);
  }

  const lbg = frame.good ? "#052e16cc" : "#1a0a0acc";
  const lclr = frame.good ? "#4ade80" : "#f87171";
  ctx.fillStyle = lbg;
  ctx.fillRect(W / 2 - 220, 8, 440, 26);
  ctx.font = "bold 12px 'Inter', sans-serif";
  ctx.fillStyle = lclr;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(frame.label, W / 2, 21);
}

// Triangle lattice: odd du flips all ▲/▼ parities → disconnected garbage shapes.
// Only step by 2 (even du) to keep the shape coherent.
function smallestEvenGe(n: number): number {
  return n + (((n % 2) + 2) % 2 === 0 ? 0 : 1);
}

function generatePlacementsForAnim(orientations: Cell[][], targetSet: Set<string>, lattice: LatticeType): Cell[][] {
  const result: Cell[][] = [];
  const cells = [...targetSet].map(k => { const [u, v] = k.split(",").map(Number); return { u, v }; });
  if (cells.length === 0) return result;
  const tUMin = Math.min(...cells.map(c => c.u)); const tUMax = Math.max(...cells.map(c => c.u));
  const tVMin = Math.min(...cells.map(c => c.v)); const tVMax = Math.max(...cells.map(c => c.v));
  const duStep = lattice === "triangle" ? 2 : 1;
  for (const oriented of orientations) {
    const oUMin = Math.min(...oriented.map(c => c.u)); const oUMax = Math.max(...oriented.map(c => c.u));
    const oVMin = Math.min(...oriented.map(c => c.v)); const oVMax = Math.max(...oriented.map(c => c.v));
    const duRaw = tUMin - oUMin;
    const duStart = lattice === "triangle" ? smallestEvenGe(duRaw) : duRaw;
    for (let du = duStart; du <= tUMax - oUMax; du += duStep) {
      for (let dv = tVMin - oVMin; dv <= tVMax - oVMax; dv++) {
        const placed = oriented.map(c => ({ u: c.u + du, v: c.v + dv }));
        if (placed.every(c => targetSet.has(`${c.u},${c.v}`))) result.push(placed);
      }
    }
  }
  return result;
}

// ── Component ──────────────────────────────────────────────────────────────────
export default function App32() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [activeCells, setActiveCells] = useState<Set<string>>(new Set());
  const [lattice, setLattice] = useState<LatticeType>("gaussian");
  const [result, setResult] = useState<SearchResult | null>(null);
  const [showFractal, setShowFractal] = useState(false);
  const [searching, setSearching] = useState(false);
  const [zoom, setZoom] = useState(1.0);
  const [hofEntries, setHofEntries] = useState<Discovery[]>([]);
  const [showHof, setShowHof] = useState(false);
  const [statusMsg, setStatusMsg] = useState("Draw cells on the canvas, then press Search.");
  const drawModeRef = useRef<"add" | "remove" | null>(null);
  const [animating, setAnimating] = useState(false);
  const [animFrame, setAnimFrame] = useState<AnimFrame | null>(null);
  const [animSpeed, setAnimSpeed] = useState(16);
  const animStopRef    = useRef(false);
  // Live refs so the MC All Settings loop always reads the latest slider values
  const mcModeRef      = useRef<"strict"|"partial"|"fuzzy">("strict");
  const mcFuzzyRef     = useRef(0);
  const mcScaleRef     = useRef(0);
  const [fractalDepth, setFractalDepth] = useState(2);
  const [fractalGrid, setFractalGrid] = useState(true);
  const [fractalOutline, setFractalOutline] = useState(false);
  const [fractalColorMode, setFractalColorMode] = useState<FractalColorMode>("palette");
  const [fractalNumColors, setFractalNumColors] = useState(4);
  const [fractalMode,    setFractalMode]    = useState<"strict"|"partial"|"fuzzy">("strict");
  const [fractalShuffle,     setFractalShuffle]     = useState(false);
  const [fractalScaleDepth,  setFractalScaleDepth]  = useState(0);
  const [fractalSuperMC,     setFractalSuperMC]     = useState(false);
  const [fractalFuzzy,       setFractalFuzzy]       = useState(0);
  const [fuzzyCapLifted,     setFuzzyCapLifted]     = useState(false);
  const [shuffleSeed,        setShuffleSeed]        = useState(0);
  const [panOffset,          setPanOffset]          = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [windowPackMode,     setWindowPackMode]     = useState(false);
  const [windowPackSeed,     setWindowPackSeed]     = useState(0);
  const [windowPackInstances, setWindowPackInstances] = useState<WindowPackInstance[] | null>(null);
  const [mcAllInstances,     setMcAllInstances]     = useState<WindowPackInstance[] | null>(null);
  const [bgColor,            setBgColor]            = useState(DEFAULT_BG);
  const [packerShowGrid,     setPackerShowGrid]     = useState(true);
  const [sidebarOpen,        setSidebarOpen]        = useState(true);
  const [packerMode,         setPackerMode]         = useState(false);
  const [packerInstances,    setPackerInstances]    = useState<PackerRenderInstance[] | null>(null);
  const [packerDrawSlot,     setPackerDrawSlot]     = useState<number | null>(null);
  const [pendingPackerShape, setPendingPackerShape] = useState<{ cells: Cell[]; slotIndex: number } | null>(null);
  const [tileN,              setTileN]              = useState(0);
  const [packerIsAnimating,  setPackerIsAnimating]  = useState(false);
  const [searchNoticeVisible, setSearchNoticeVisible] = useState(false);
  const [searchElapsedSecs,   setSearchElapsedSecs]   = useState<number | null>(null);
  const tileOriginRef       = useRef<{ x: number; y: number } | null>(null);
  const searchIntervalRef   = useRef<ReturnType<typeof setInterval> | null>(null);
  const searchDismissedRef  = useRef(false);
  const isPanningRef  = useRef(false);
  const panStartRef   = useRef({ px: 0, py: 0, ox: 0, oy: 0 });
  // Saves the Rep-Tile active cells while in Packer draw mode so they can be restored on cancel/save.
  const savedRepTileCellsRef = useRef<Set<string> | null>(null);

  // ── Keep tileOriginRef in sync with pan/zoom/tileN ────────────────────────
  useEffect(() => {
    if (tileN <= 0) { tileOriginRef.current = null; return; }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const cs = DRAW_BASE_SIZE * zoom;
    const cx = canvas.offsetWidth  / 2 + panOffset.x;
    const cy = canvas.offsetHeight / 2 + panOffset.y;
    const halfN = Math.floor(tileN / 2);
    const vMax  = tileN - 1 - halfN;
    tileOriginRef.current = {
      x: cx - (halfN + 0.5) * cs,
      y: cy - (vMax  + 0.5) * cs,
    };
  }, [tileN, panOffset, zoom]);

  // ── Rep-Tile long-search notice: show after 8s of continuous search ────────
  // searchDismissedRef prevents the interval from re-opening a dismissed notice
  // until the NEXT search/animation run resets it.
  useEffect(() => {
    const isActive = searching || animating;
    if (isActive) {
      const startTime = Date.now();
      searchDismissedRef.current = false;
      setSearchNoticeVisible(false);
      setSearchElapsedSecs(null);
      if (searchIntervalRef.current) clearInterval(searchIntervalRef.current);
      searchIntervalRef.current = setInterval(() => {
        const secs = Math.round((Date.now() - startTime) / 1000);
        setSearchElapsedSecs(secs);
        if (secs >= 8 && !searchDismissedRef.current) setSearchNoticeVisible(true);
      }, 1000);
    } else {
      if (searchIntervalRef.current) clearInterval(searchIntervalRef.current);
      setSearchNoticeVisible(false);
      setSearchElapsedSecs(null);
    }
    return () => {
      if (searchIntervalRef.current) clearInterval(searchIntervalRef.current);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searching, animating]);

  const activeConfig: DivisionConfig = DIVISION_CONFIGS.find(c => c.lattice === lattice && c.mode === "x2")!;

  const fractalResult = useMemo<FractalResult | null>(() => {
    if (!result || result.placements.length === 0) return null;
    const isPartial = fractalMode !== "strict";
    const doShuffle = fractalMode === "fuzzy" || fractalShuffle;
    return buildFractal(
      lattice, result.placements, fractalDepth,
      isPartial, activeConfig.D, doShuffle, fractalScaleDepth, fractalSuperMC,
      fractalFuzzy,
    );
  // shuffleSeed intentionally included so "↺" / Fuzzy Packing re-press forces a new random draw
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result, lattice, fractalDepth, fractalMode, activeConfig.D, fractalShuffle, fractalScaleDepth, fractalSuperMC, fractalFuzzy, shuffleSeed]);

  const fractalGroups = fractalResult?.groups ?? null;
  const fractalGhosts = fractalResult?.ghosts ?? [];

  // Coverage: what % of the theoretical D^depth leaf-groups are actually filled.
  const maxGroups = Math.pow(activeConfig.D, Math.max(1, fractalDepth));
  const coveragePct = fractalGroups
    ? Math.min(999, Math.round(fractalGroups.length / maxGroups * 100))
    : null;

  useEffect(() => {
    try {
      const raw = localStorage.getItem(HOF_KEY);
      if (raw) setHofEntries(JSON.parse(raw));
    } catch (_) {}
  }, []);

  const saveHof = useCallback((entries: Discovery[]) => {
    setHofEntries(entries);
    try { localStorage.setItem(HOF_KEY, JSON.stringify(entries)); } catch (_) {}
  }, []);

  // Re-render whenever anything display-related changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const doRender = () => {
      canvas.width = canvas.offsetWidth;
      canvas.height = canvas.offsetHeight;
      // In Packer panel mode suppress Rep-Tile content; in Packer DRAW mode show activeCells normally.
      const inPackerPanel = packerMode && packerDrawSlot === null;
      const fractalOpts: FractalDisplayOpts = {
        grid:      inPackerPanel ? packerShowGrid : fractalGrid,
        outline:   fractalOutline,
        colorMode: fractalColorMode,
        numColors: fractalNumColors,
        ghosts:    fractalGhosts,
      };
      const displayInstances = inPackerPanel ? null : (mcAllInstances || windowPackInstances);
      if (animFrame) renderAnim(canvas, animFrame, lattice, zoom, bgColor);
      else render(canvas, inPackerPanel ? new Set<string>() : activeCells, lattice, inPackerPanel ? null : result, inPackerPanel ? false : showFractal, zoom, inPackerPanel ? null : fractalGroups, fractalOpts, panOffset, bgColor, displayInstances);

      // ── Packer render pass (suppressed during draw mode so drawing canvas is clean) ──
      if (packerMode && packerDrawSlot === null && packerInstances && packerInstances.length > 0 && !animFrame) {
        const ctx = canvas.getContext("2d")!;
        const W = canvas.width;
        const H = canvas.height;
        const { cx: baseCx, cy: baseCy, cellSize } = getDrawParams(W, H, zoom);
        const cx = baseCx + panOffset.x;
        const cy = baseCy + panOffset.y;
        // When grid is off, suppress per-cell strokes so shape boundaries are clean fills.
        if (!packerShowGrid) ctx.lineWidth = 0;
        for (const inst of packerInstances) {
          // Apply opacity once via globalAlpha only (not also via alpha suffix in color hex).
          ctx.globalAlpha = inst.opacity;
          for (const c of inst.worldCells) {
            drawCell(ctx, c, cx, cy, cellSize, lattice, inst.colorHex, inst.colorHex);
          }
        }
        ctx.lineWidth = 1;
        ctx.globalAlpha = 1;
      }
    };
    doRender();
    window.addEventListener("resize", doRender);
    return () => window.removeEventListener("resize", doRender);
  }, [activeCells, lattice, result, showFractal, zoom, animFrame, fractalGroups, fractalGhosts,
      fractalGrid, fractalOutline, fractalColorMode, fractalNumColors, panOffset, bgColor,
      windowPackInstances, mcAllInstances, packerInstances, packerMode, packerDrawSlot, packerShowGrid]);

  // ── Keep live-setting refs in sync ────────────────────────────────────────
  useEffect(() => { mcModeRef.current  = fractalMode;       }, [fractalMode]);
  useEffect(() => { mcFuzzyRef.current = fractalFuzzy;      }, [fractalFuzzy]);
  useEffect(() => { mcScaleRef.current = fractalScaleDepth; }, [fractalScaleDepth]);

  // ── Full-window fuzzy pack computation ────────────────────────────────────
  useEffect(() => {
    if (!windowPackMode) { setWindowPackInstances(null); return; }
    if (animating) return; // MC All Settings manages instances directly while running
    const canvas = canvasRef.current;
    if (!canvas) return;
    const W = canvas.offsetWidth;
    const H = canvas.offsetHeight;
    if (W === 0 || H === 0) return;
    const shape = [...activeCells].map(parseKey);
    const isFuzzy = fractalMode === "fuzzy";
    const instances = packVisibleViewport(
      shape, lattice, W, H, zoom, panOffset.x, panOffset.y,
      fractalMode === "strict" ? 0 : fractalFuzzy,
      windowPackSeed,
      fractalScaleDepth,
      isFuzzy,
    );
    setWindowPackInstances(instances);
  }, [windowPackMode, activeCells, lattice, zoom, panOffset, fractalFuzzy, windowPackSeed, fractalMode, fractalScaleDepth, animating]);

  // ── Canvas interaction ───────────────────────────────────────────────────────
  const getCellFromEvent = useCallback((e: React.MouseEvent<HTMLCanvasElement>): Cell => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    // Use stable draw params so the click target never shifts as cells are added.
    const { cx, cy, cellSize } = getDrawParams(canvas.width, canvas.height, zoom);
    if (lattice === "eisenstein") return fromScreen(px, py, cx, cy, cellSize);
    if (lattice === "gaussian")   return fromScreenSquare(px, py, cx, cy, cellSize);
    return fromScreenTriangle(px, py, cx, cy, cellSize);
  }, [lattice, zoom]);

  // ── Save canvas as JPEG (Web Share API → camera roll, or download fallback) ──
  const saveAsJpeg = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // Build an offscreen canvas at full physical pixel resolution
    const dpr = window.devicePixelRatio || 1;
    const physW = Math.round(canvas.offsetWidth  * dpr);
    const physH = Math.round(canvas.offsetHeight * dpr);
    const offscreen = document.createElement("canvas");
    offscreen.width  = physW;
    offscreen.height = physH;

    // Re-render at the higher resolution using the same drawing functions
    const inPackerPanel = packerMode && packerDrawSlot === null;
    const fractalOpts: FractalDisplayOpts = {
      grid:      inPackerPanel ? packerShowGrid : fractalGrid,
      outline:   fractalOutline,
      colorMode: fractalColorMode,
      numColors: fractalNumColors,
      ghosts:    fractalGhosts,
    };
    if (animFrame) {
      renderAnim(offscreen, animFrame, lattice, zoom, bgColor);
    } else {
      // In Packer panel mode suppress Rep-Tile content; in draw mode show cells normally.
      const exportDisplayInstances = inPackerPanel ? null : (mcAllInstances || windowPackInstances);
      render(offscreen, inPackerPanel ? new Set<string>() : activeCells, lattice, inPackerPanel ? null : result, inPackerPanel ? false : showFractal, zoom, inPackerPanel ? null : fractalGroups, fractalOpts, panOffset, bgColor, exportDisplayInstances);
    }

    // Packer render pass for JPEG export (suppressed during draw mode)
    if (packerMode && packerDrawSlot === null && packerInstances && packerInstances.length > 0 && !animFrame) {
      const ctx = offscreen.getContext("2d")!;
      const W = offscreen.width;
      const H = offscreen.height;
      const { cx: baseCx, cy: baseCy, cellSize } = getDrawParams(W, H, zoom);
      const cx = baseCx + panOffset.x;
      const cy = baseCy + panOffset.y;
      for (const inst of packerInstances) {
        // Apply opacity once via globalAlpha only (not also via alpha suffix in color hex).
        ctx.globalAlpha = inst.opacity;
        for (const c of inst.worldCells) {
          drawCell(ctx, c, cx, cy, cellSize, lattice, inst.colorHex, inst.colorHex);
        }
      }
      ctx.globalAlpha = 1;
    }

    await saveCanvasAs(offscreen, "Reptile Fractal", "reptile-fractal.jpg");
  }, [canvasRef, animFrame, lattice, zoom, bgColor, fractalGrid, fractalOutline,
      fractalColorMode, fractalNumColors, fractalGhosts, activeCells, result,
      showFractal, fractalGroups, panOffset, packerInstances, packerMode,
      mcAllInstances, windowPackInstances]);

  // ── Pan helpers (shared between mouse and touch) ───────────────────────────
  const startPan = useCallback((clientX: number, clientY: number) => {
    isPanningRef.current = true;
    panStartRef.current = { px: clientX, py: clientY, ox: panOffset.x, oy: panOffset.y };
  }, [panOffset]);

  const movePan = useCallback((clientX: number, clientY: number) => {
    if (!isPanningRef.current) return false;
    const dx = clientX - panStartRef.current.px;
    const dy = clientY - panStartRef.current.py;
    setPanOffset({ x: panStartRef.current.ox + dx, y: panStartRef.current.oy + dy });
    return true;
  }, []);

  const endPan = useCallback(() => { isPanningRef.current = false; }, []);

  const handleMouseDown = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    // In Packer panel mode (not draw) canvas clicks should only pan, never edit Rep-Tile state.
    if (showFractal || windowPackMode || !!mcAllInstances || (packerMode && packerDrawSlot === null)) {
      startPan(e.clientX, e.clientY); return;
    }
    const c = getCellFromEvent(e);
    const k = cellKey(c);
    const mode: "add" | "remove" = activeCells.has(k) ? "remove" : "add";
    drawModeRef.current = mode;
    setActiveCells(prev => {
      const next = new Set(prev);
      mode === "add" ? next.add(k) : next.delete(k);
      return next;
    });
    if (!packerMode) {
      setResult(null);
      setShowFractal(false);
      setStatusMsg("Draw cells, then press Search.");
    }
  }, [getCellFromEvent, activeCells, showFractal, startPan, packerMode, packerDrawSlot]);

  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (movePan(e.clientX, e.clientY)) return;
    if (e.buttons !== 1 || drawModeRef.current === null) return;
    const c = getCellFromEvent(e);
    const k = cellKey(c);
    setActiveCells(prev => {
      const next = new Set(prev);
      drawModeRef.current === "add" ? next.add(k) : next.delete(k);
      return next;
    });
  }, [getCellFromEvent, movePan]);

  const handleMouseUp = useCallback(() => {
    endPan();
    drawModeRef.current = null;
  }, [endPan]);

  // ── Touch handlers for iPad pan ────────────────────────────────────────────
  const handleTouchStart = useCallback((e: React.TouchEvent<HTMLCanvasElement>) => {
    // Mirror the mouse guard: pan when fractal/windowPack/mc is active, or when in Packer panel (not draw).
    const shouldPan = showFractal || windowPackMode || !!mcAllInstances || (packerMode && packerDrawSlot === null);
    if (!shouldPan || e.touches.length !== 1) return;
    e.preventDefault();
    startPan(e.touches[0].clientX, e.touches[0].clientY);
  }, [showFractal, windowPackMode, mcAllInstances, packerMode, packerDrawSlot, startPan]);

  const handleTouchMove = useCallback((e: React.TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length !== 1) return;
    e.preventDefault();
    movePan(e.touches[0].clientX, e.touches[0].clientY);
  }, [movePan]);

  const handleTouchEnd = useCallback(() => { endPan(); }, [endPan]);

  const handleWheel = useCallback((e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    setZoom(z => Math.max(0.3, Math.min(5, z * (e.deltaY < 0 ? 1.1 : 0.9))));
  }, []);

  // ── Actions ──────────────────────────────────────────────────────────────────
  const clearAll = useCallback(() => {
    animStopRef.current = true;   // interrupt any running animation
    setAnimating(false);          // force-reset even during victory pause
    setAnimFrame(null);           // clear whatever shapes are on the canvas
    setActiveCells(new Set());
    setResult(null);
    setShowFractal(false);
    setPanOffset({ x: 0, y: 0 });
    setStatusMsg("Draw cells on the canvas, then press Search.");
  }, []);

  const loadPreset = useCallback((preset: PresetShape) => {
    if (preset.lattice !== lattice) setLattice(preset.lattice);
    setActiveCells(new Set(preset.cells.map(cellKey)));
    setResult(null);
    setShowFractal(false);
    setZoom(1.0);
    setStatusMsg("Preset loaded — press Search to verify.");
  }, [lattice]);

  const runSearch = useCallback(async () => {
    const shape = [...activeCells].map(parseKey);
    if (shape.length < 2) { setStatusMsg("Draw at least 2 cells first."); return; }
    setSearching(true);
    setShowFractal(false);
    setResult(null);
    setPanOffset({ x: 0, y: 0 });
    setStatusMsg("Searching…");
    await new Promise(r => setTimeout(r, 40));

    const res = repTileEngine.search({ shape, divConfig: activeConfig, maxTimeMs: 8000 });
    setResult(res);
    setSearching(false);
    if (res.found) {
      setShowFractal(true);
      setStatusMsg(`Rep-tile found in ${res.timeMs}ms!`);
    } else if (res.placements.length > 0) {
      setShowFractal(true);
      setStatusMsg(res.message ?? "Partial placements found.");
    } else {
      setStatusMsg(res.message ?? "Not a rep-tile at D=4.");
    }
  }, [activeCells, activeConfig]);

  const stopAnim = useCallback(() => { animStopRef.current = true; }, []);

  const startOrientAnim = useCallback(async () => {
    const shape = [...activeCells].map(parseKey);
    if (shape.length < 2) { setStatusMsg("Draw at least 2 cells first."); return; }
    animStopRef.current = false;
    setAnimating(true); setResult(null); setShowFractal(false);

    const target = computeTarget(shape, lattice);
    const tUMid = (Math.min(...target.map(c => c.u)) + Math.max(...target.map(c => c.u))) / 2;
    const tVMid = (Math.min(...target.map(c => c.v)) + Math.max(...target.map(c => c.v))) / 2;
    const numOr = lattice === "gaussian" ? 8 : 12;
    const getTr = lattice === "gaussian" ? transformCellGaussian : lattice === "triangle" ? transformCellTriangle : transformCell;

    let o = 0;
    while (!animStopRef.current) {
      const oriented = shape.map(c => getTr(c, o));
      const uMid = (Math.min(...oriented.map(c => c.u)) + Math.max(...oriented.map(c => c.u))) / 2;
      const vMid = (Math.min(...oriented.map(c => c.v)) + Math.max(...oriented.map(c => c.v))) / 2;
      const duRaw = tUMid - uMid;
      // Triangle: odd du flips every ▲↔▼, producing Swiss-cheese shapes.
      // Snap to nearest even integer to keep parity intact.
      const du = lattice === "triangle"
        ? Math.round(duRaw / 2) * 2
        : Math.round(duRaw);
      const dv = Math.round(tVMid - vMid);
      const placed = oriented.map(c => ({ u: c.u + du, v: c.v + dv }));
      const deg = (o % 6) * (lattice === "gaussian" ? 90 : 60);
      const refl = o >= 6 ? " + reflected" : "";
      setAnimFrame({ target, placed: [], trying: placed, good: true, label: `Orientation ${o + 1}/${numOr}  ·  ${deg}°${refl}` });
      await new Promise(r => setTimeout(r, animSpeed));
      o = (o + 1) % numOr;
    }
    setAnimating(false); setAnimFrame(null);
  }, [activeCells, lattice, animSpeed]);

  const startSearchAnim = useCallback(async () => {
    const shape = [...activeCells].map(parseKey);
    if (shape.length < 2) { setStatusMsg("Draw at least 2 cells first."); return; }
    animStopRef.current = false;
    setAnimating(true); setResult(null); setShowFractal(false); setStatusMsg("Animating search…");

    const target = computeTarget(shape, lattice);
    const targetSet = new Set(target.map(cellKey));
    const orientations = getUniqueOrientations(shape, lattice);
    const placements = generatePlacementsForAnim(orientations, targetSet, lattice);

    setAnimFrame({ target, placed: [], trying: null, good: true, label: `${orientations.length} orientations · ${placements.length} candidate placements` });
    await new Promise(r => setTimeout(r, animSpeed));

    if (placements.length === 0) {
      setAnimFrame({ target, placed: [], trying: null, good: false, label: "No valid placements — inflated target may be wrong" });
      await new Promise(r => setTimeout(r, 2500));
      setAnimating(false); setAnimFrame(null); setStatusMsg("No valid placements found."); return;
    }

    const byCell = new Map<string, number[]>();
    for (let i = 0; i < placements.length; i++)
      for (const c of placements[i]) {
        const k = cellKey(c);
        if (!byCell.has(k)) byCell.set(k, []);
        byCell.get(k)!.push(i);
      }

    const D = activeConfig.D;

    // Full DFS animation: show every copy being tried at every depth.
    // Speed halves at each deeper level so deeper attempts run faster.
    // Minimum-candidates heuristic: anchor on the most constrained remaining cell
    // so the yellow shape hunts different parts of the target rather than always centering.
    async function dfs(remaining: Set<string>, left: number, chosen: Cell[][], depth: number): Promise<Cell[][] | null> {
      if (animStopRef.current) return null;
      if (remaining.size === 0 && left === 0) return chosen;
      if (left === 0 || remaining.size === 0) return null;

      // MRV with valid-placement counts: iterate every remaining cell, count how many
      // placements still fit (every cell still uncovered). If any cell has 0 valid
      // placements we have a dead-end — return null immediately without any animation.
      let anchorKey = remaining.values().next().value as string;
      let minValid = Infinity;
      for (const k of remaining) {
        const valid = (byCell.get(k) ?? []).filter(i => placements[i].every(c => remaining.has(cellKey(c)))).length;
        if (valid === 0) return null; // dead-end detected — prune branch immediately
        if (valid < minValid) { minValid = valid; anchorKey = k; }
      }

      const candidates = (byCell.get(anchorKey) ?? []).filter(i => placements[i].every(c => remaining.has(cellKey(c))));
      const copyNum = D - left + 1;
      const delay = Math.max(16, animSpeed >> depth);

      for (const idx of candidates) {
        if (animStopRef.current) return null;
        const pl = placements[idx];

        setAnimFrame({ target, placed: chosen, trying: pl, good: true,
          label: `Copy ${copyNum}/${D} — ${remaining.size} cells left · ${candidates.length} valid fits` });
        await new Promise(r => setTimeout(r, delay));
        if (animStopRef.current) return null;

        const next = new Set(remaining);
        for (const c of pl) next.delete(cellKey(c));
        const res = await dfs(next, left - 1, [...chosen, pl], depth + 1);
        if (res !== null) return res;

        if (!animStopRef.current) {
          setAnimFrame({ target, placed: chosen, trying: pl, good: false,
            label: `Copy ${copyNum}/${D} — dead end, backtracking…` });
          await new Promise(r => setTimeout(r, Math.max(12, delay / 3)));
        }
      }
      return null;
    }

    const found = await dfs(targetSet, D, [], 0);
    if (!animStopRef.current) {
      if (found) {
        setResult({ found: true, placements: found, timeMs: 0, nodesVisited: 0 });
        setAnimFrame({ target, placed: found, trying: null, good: true, label: "✓ Rep-tile confirmed!" });
        setStatusMsg("Rep-tile found!");
        await new Promise(r => setTimeout(r, 2000));
        setShowFractal(true);
      } else {
        setAnimFrame({ target, placed: [], trying: null, good: false, label: "✗ Not a rep-tile at D=4" });
        setStatusMsg("Not a rep-tile.");
        await new Promise(r => setTimeout(r, 2000));
      }
    }
    setAnimating(false); setAnimFrame(null);
  }, [activeCells, lattice, activeConfig, animSpeed]);

  // ── Monte Carlo search ────────────────────────────────────────────────────────
  // Randomly picks which placement to lock for each copy, avoiding DFS path lock-in.
  // Uses the same correct generatePlacements + byCell index (parity already handled).
  const startMonteCarloAnim = useCallback(async () => {
    const shape = [...activeCells].map(parseKey);
    if (shape.length < 2) { setStatusMsg("Draw at least 2 cells first."); return; }
    animStopRef.current = false;
    setAnimating(true); setResult(null); setShowFractal(false); setStatusMsg("Monte Carlo search…");

    const target = computeTarget(shape, lattice);
    const targetSet = new Set(target.map(cellKey));
    const orientations = getUniqueOrientations(shape, lattice);
    const placements = generatePlacementsForAnim(orientations, targetSet, lattice);

    const debug = typeof localStorage !== "undefined" && localStorage.getItem("REPTILE_DEBUG") === "true";
    if (debug) {
      console.log(`[REPTILE_DEBUG] Monte Carlo start · target=${targetSet.size} cells · orientations=${orientations.length} · placements=${placements.length}`);
    }

    setAnimFrame({ target, placed: [], trying: null, good: true,
      label: `Monte Carlo · ${placements.length} valid placements · ${orientations.length} orientations` });
    await new Promise(r => setTimeout(r, Math.max(animSpeed, 300)));

    if (placements.length === 0) {
      setAnimFrame({ target, placed: [], trying: null, good: false, label: "0 valid placements — shape cannot tile its inflation" });
      await new Promise(r => setTimeout(r, 2500));
      setAnimating(false); setAnimFrame(null); setStatusMsg("No valid placements."); return;
    }

    const D = activeConfig.D;

    let bestSoFar: Cell[][] = [];
    let lastSnapshot: { chosen: Cell[][], trying: Cell[] | null } = { chosen: [], trying: null };
    let lastYield = Date.now();
    let iter = 0;

    // No iteration cap — runs until the user presses Stop or a solution is found.
    while (!animStopRef.current) {
      iter++;

      // Yield every ~16 ms so the browser stays responsive and shows the latest attempt.
      const now = Date.now();
      if (now - lastYield >= 16) {
        await new Promise(r => setTimeout(r, 0));
        lastYield = Date.now();
        if (animStopRef.current) break;
        setAnimFrame({
          target,
          placed: lastSnapshot.chosen,
          trying: lastSnapshot.trying,
          good: true,
          label: `Monte Carlo · attempt ${iter.toLocaleString()} · best: ${bestSoFar.length}/${D} copies placed`,
        });
      }

      // ── One random packing attempt ────────────────────────────────────────────
      const remaining = new Set(targetSet);
      const chosen: Cell[][] = [];
      let success = true;

      for (let copy = 0; copy < D; copy++) {
        // Pick a random uncovered cell as spatial anchor → prevents centre-clumping
        const remainArr = [...remaining];
        const anchorKey = remainArr[Math.floor(Math.random() * remainArr.length)];

        // Placements that cover this anchor cell (forces spatial diversity)
        let validIdxs: number[] = [];
        for (let i = 0; i < placements.length; i++) {
          if (placements[i].some(c => cellKey(c) === anchorKey) &&
              placements[i].every(c => remaining.has(cellKey(c)))) {
            validIdxs.push(i);
          }
        }
        // Fall back to any valid placement if anchor has none
        if (validIdxs.length === 0) {
          for (let i = 0; i < placements.length; i++) {
            if (placements[i].every(c => remaining.has(cellKey(c)))) validIdxs.push(i);
          }
        }

        if (validIdxs.length === 0) { success = false; break; }

        const pl = placements[validIdxs[Math.floor(Math.random() * validIdxs.length)]];
        lastSnapshot = { chosen: [...chosen], trying: pl };
        chosen.push(pl);
        for (const c of pl) remaining.delete(cellKey(c));
      }

      if (chosen.length > bestSoFar.length) bestSoFar = chosen;

      if (success && remaining.size === 0 && chosen.length === D) {
        if (debug) console.log(`[REPTILE_DEBUG] Monte Carlo solved in ${iter} attempts`);
        setResult({ found: true, placements: chosen, timeMs: 0, nodesVisited: iter });
        setAnimFrame({ target, placed: chosen, trying: null, good: true,
          label: `✓ Rep-tile found via Monte Carlo in ${iter.toLocaleString()} attempts!` });
        setStatusMsg(`Rep-tile found! (${iter.toLocaleString()} attempts)`);
        await new Promise(r => setTimeout(r, 2500));
        setShowFractal(true);
        setAnimating(false); setAnimFrame(null);
        return;
      }
    }

    // Stopped by user — keep best result visible, don't blank the canvas.
    setAnimFrame({
      target,
      placed: bestSoFar,
      trying: null,
      good: bestSoFar.length === D,
      label: bestSoFar.length === D
        ? `✓ Best: ${D}/${D} — press Stop already found it!`
        : `Stopped at ${iter.toLocaleString()} attempts · best: ${bestSoFar.length}/${D} copies placed`,
    });
    setStatusMsg(
      bestSoFar.length > 0
        ? `Monte Carlo stopped · best partial: ${bestSoFar.length}/${D} copies`
        : "Monte Carlo stopped."
    );
    // Commit best partial as a result so fractal/outline/coloring controls appear.
    if (bestSoFar.length > 0) {
      setResult({ found: bestSoFar.length === D, placements: bestSoFar, timeMs: 0, nodesVisited: iter });
      setShowFractal(true);
      setAnimFrame(null); // clear so fractal renderer takes over the canvas
    }
    setAnimating(false);
  }, [activeCells, lattice, activeConfig, animSpeed]);

  // ── MC All Settings — multi-scale fuzzy target packing ───────────────────
  const startMCAllSettings = useCallback(async () => {
    const shape = [...activeCells].map(parseKey);
    if (shape.length < 2) { setStatusMsg("Draw at least 2 cells first."); return; }
    animStopRef.current = false;
    setAnimating(true);
    setResult(null);
    setShowFractal(false);
    setMcAllInstances(null);
    setStatusMsg("MC All Settings — attempt 1…");

    const target = computeTarget(shape, lattice);
    const targetSet = new Set(target.map(cellKey));

    let bestInstances: WindowPackInstance[] = [];
    let bestCoverage = 0;
    let attempt = 0;
    let lastYield = Date.now();
    // Snapshot of settings used for current best — reset best when any changes
    let snapMode  = mcModeRef.current;
    let snapFuzzy = mcFuzzyRef.current;
    let snapScale = mcScaleRef.current;

    while (!animStopRef.current) {
      attempt++;

      // Detect settings change → reset best so we search fresh with new params
      if (mcModeRef.current !== snapMode || mcFuzzyRef.current !== snapFuzzy || mcScaleRef.current !== snapScale) {
        snapMode  = mcModeRef.current;
        snapFuzzy = mcFuzzyRef.current;
        snapScale = mcScaleRef.current;
        bestCoverage = 0;
        bestInstances = [];
        attempt = 1;
      }

      const liveFuzzy    = snapMode === "strict" ? 0 : snapFuzzy;
      const liveForce    = snapMode === "fuzzy";
      const liveScale    = snapScale;

      const instances = packShapeTarget(
        shape, target, lattice,
        liveFuzzy, attempt + windowPackSeed * 997,
        liveScale, liveForce,
      );

      // Score: unique target cells covered by at least one instance
      const covered = new Set<string>();
      for (const inst of instances) {
        for (const c of inst.cells) {
          const k = cellKey(c);
          if (targetSet.has(k)) covered.add(k);
        }
      }
      const coverage = targetSet.size > 0 ? covered.size / targetSet.size : 0;

      if (coverage > bestCoverage) {
        bestCoverage = coverage;
        bestInstances = instances;
        setMcAllInstances(instances);
      }

      if (Date.now() - lastYield >= 50) {
        lastYield = Date.now();
        const pct = Math.round(bestCoverage * 100);
        setStatusMsg(`MC All Settings · attempt ${attempt.toLocaleString()} · best: ${pct}% coverage`);
        await new Promise(r => setTimeout(r, 0));
      }

      if (bestCoverage >= 1.0) break;
    }

    const pct = Math.round(bestCoverage * 100);
    setStatusMsg(
      bestCoverage >= 1.0
        ? `MC All Settings: 100% in ${attempt.toLocaleString()} attempts!`
        : `MC All Settings stopped · best: ${pct}% · ${attempt.toLocaleString()} attempts`,
    );
    if (bestInstances.length > 0) setMcAllInstances(bestInstances);
    setAnimating(false);
  }, [activeCells, lattice, fractalMode, fractalFuzzy, fractalScaleDepth, windowPackSeed]);

  // ── Packer draw mode helpers ──────────────────────────────────────────────
  const handleEnterPackerDrawMode = useCallback((slotIndex: number) => {
    // slotIndex === -1 is the special "draw gap shape" mode.
    // Save the current Rep-Tile activeCells so they can be restored on cancel/save.
    savedRepTileCellsRef.current = new Set(activeCells);
    setPackerDrawSlot(slotIndex);
    setActiveCells(new Set()); // clear for a fresh drawing canvas
    // result & showFractal are intentionally NOT cleared: the render path is
    // already gated by packerMode, so they are not visible and should be preserved.
  }, [activeCells]);

  // Save JPEG: collapse sidebar → wait for reflow → capture → reopen
  const saveJpegWithPanelCollapse = useCallback(() => {
    const wasOpen = sidebarOpen;
    if (wasOpen) setSidebarOpen(false);
    setTimeout(() => {
      saveAsJpeg();
      if (wasOpen) setSidebarOpen(true);
    }, 120);
  }, [sidebarOpen, saveAsJpeg]);

  const saveTileAsJpeg = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas || tileN <= 0 || !tileOriginRef.current) return;

    // Crop the tile region directly from the live canvas.
    // tileOriginRef stores the physical top-left of the tile in canvas pixels
    // (canvas.width = offsetWidth so canvas px = CSS px — no DPR factor needed).
    const { x: tileX, y: tileY } = tileOriginRef.current;
    const cellPhysicalPx = DRAW_BASE_SIZE * zoom;
    const size = Math.round(tileN * cellPhysicalPx);

    const offscreen = document.createElement("canvas");
    offscreen.width  = size;
    offscreen.height = size;
    const ctx = offscreen.getContext("2d");
    if (!ctx) return;

    // WYSIWYG crop: export exactly what is visible in the tile bounding box.
    ctx.drawImage(canvas, tileX, tileY, size, size, 0, 0, size, size);

    await saveCanvasAs(offscreen, "Reptile Tile", "reptile-tile.jpg");
  }, [tileN, zoom]);

  const handleSavePackerShape = useCallback(() => {
    if (packerDrawSlot === null) return;
    const cells = [...activeCells].map(parseKey);
    // Restore the Rep-Tile activeCells that were saved when entering draw mode.
    setActiveCells(savedRepTileCellsRef.current ?? new Set());
    savedRepTileCellsRef.current = null;
    setPackerDrawSlot(null);
    if (cells.length === 0) return;
    setPendingPackerShape({ cells, slotIndex: packerDrawSlot });
  }, [packerDrawSlot, activeCells]);

  const saveToHof = useCallback((partial = false) => {
    if (!result || result.placements.length === 0) return;
    const shape = [...activeCells].map(parseKey);
    const fp = getFingerprint(shape, lattice) + (partial ? "_partial" : "");
    if (hofEntries.some(e => e.fingerprint === fp)) { setStatusMsg("Already in Hall of Fame."); return; }
    const latticeLabel = lattice === "eisenstein" ? "Hex" : lattice === "gaussian" ? "Sq" : "Tri";
    const entry: Discovery = {
      id: crypto.randomUUID(), timestamp: Date.now(),
      label: `${partial ? "~" : ""}${latticeLabel} ${shape.length}-cell`,
      shape, divConfig: activeConfig, placements: result.placements, fingerprint: fp,
      partial,
    };
    saveHof([entry, ...hofEntries]);
    setStatusMsg(partial ? "Partial saved to Hall of Fame!" : "Saved to Hall of Fame!");
  }, [result, activeCells, lattice, activeConfig, hofEntries, saveHof]);

  const loadFromHof = useCallback((entry: Discovery) => {
    setLattice(entry.divConfig.lattice);
    setActiveCells(new Set(entry.shape.map(cellKey)));
    setResult({ found: !entry.partial, placements: entry.placements, timeMs: 0, nodesVisited: 0 });
    setShowFractal(true);
    setZoom(1.0);
    setStatusMsg(entry.partial ? "Loaded partial from Hall of Fame." : "Loaded from Hall of Fame.");
  }, []);

  const cellCount = activeCells.size;
  const zoomPct = Math.round(zoom * 100);
  const latticeName = lattice === "eisenstein" ? "hex" : lattice === "gaussian" ? "square" : "triangle";

  // ── Render ────────────────────────────────────────────────────────────────────
  return (
    <div className="flex w-screen overflow-hidden"
      style={{ height: "100dvh", background: bgColor, fontFamily: "Inter, sans-serif" }}>

      {/* ── LEFT PANEL ─────────────────────────────────────────── */}
      <div style={{ width: sidebarOpen ? 264 : 0, flexShrink: 0, overflow: "hidden",
                    transition: "width 0.25s ease", borderRight: sidebarOpen ? "1px solid #1a2538" : "none" }}>
      <div className="flex flex-col h-full overflow-y-auto"
        style={{ width: 264, minWidth: 264, background: "#0d1520", padding: "16px 14px" }}>

        <Link href="/">
          <span style={{ color: "#475569", fontSize: 11, cursor: "pointer", display: "block", marginBottom: 4 }}>← Home</span>
        </Link>
        <div style={{ color: "#f8fafc", fontSize: 15, fontWeight: 700, lineHeight: 1.2, marginBottom: 2 }}>Fuzzy-Wuzzy</div>
        <div style={{ color: "#22c55e", fontSize: 13, fontWeight: 600, letterSpacing: "0.04em", marginBottom: 10 }}>REPTILE HUNTER</div>

        {/* ── Mode Tabs: Rep-Tile | Packer ───────────────────────── */}
        <div style={{ display: "flex", gap: 4, marginBottom: 14 }}>
          <button
            data-testid="button-tab-reptile"
            onClick={() => {
              // Restore any Rep-Tile cells saved during Packer draw mode.
              if (savedRepTileCellsRef.current !== null) {
                setActiveCells(savedRepTileCellsRef.current);
                savedRepTileCellsRef.current = null;
              }
              setPackerMode(false); setPackerDrawSlot(null);
            }}
            style={{
              flex: 1, padding: "5px 4px", borderRadius: 5, fontSize: 11, fontWeight: 600, border: "1px solid",
              background: !packerMode ? "#0f2240" : "#0a1420",
              borderColor: !packerMode ? "#1e4d7b" : "#1a2538",
              color: !packerMode ? "#93c5fd" : "#475569",
              cursor: "pointer",
            }}>
            Rep-Tile
          </button>
          <button
            data-testid="button-tab-packer"
            onClick={() => {
              // If switching back to Packer panel from Packer draw mode, restore Rep-Tile cells.
              if (savedRepTileCellsRef.current !== null) {
                setActiveCells(savedRepTileCellsRef.current);
                savedRepTileCellsRef.current = null;
              }
              setPackerMode(true); setPackerDrawSlot(null);
            }}
            style={{
              flex: 1, padding: "5px 4px", borderRadius: 5, fontSize: 11, fontWeight: 600, border: "1px solid",
              background: packerMode ? "#0f2240" : "#0a1420",
              borderColor: packerMode ? "#1e4d7b" : "#1a2538",
              color: packerMode ? "#93c5fd" : "#475569",
              cursor: "pointer",
            }}>
            Packer
          </button>
        </div>

        {/* ── PACKER TAB ─────────────────────────────────────────── */}
        {packerMode && (
          <>
            {packerDrawSlot !== null ? (
              /* Drawing mode for packer slot (slot === -1 = gap shape) */
              <div>
                <div style={{
                  padding: "8px 10px", borderRadius: 6, marginBottom: 10,
                  background: "#0f1e35", border: "1px solid #1e4d7b",
                  color: "#93c5fd", fontSize: 11,
                }}>
                  {packerDrawSlot === -1
                    ? "Drawing gap shape."
                    : `Drawing shape for slot ${packerDrawSlot + 1}.`}
                  <br />
                  <span style={{ color: "#64748b", fontSize: 10 }}>
                    Click cells on the canvas to draw your shape, then press Save.
                  </span>
                </div>

                {/* Lattice selector — v1 Packer supports Square (gaussian) only.
                    Hex and Tri are shown but disabled so the layout stays stable. */}
                <label style={lbl}>Lattice</label>
                <div className="flex gap-1 mb-3">
                  {([
                    { id: "gaussian",   label: "Square", v1: true  },
                    { id: "eisenstein", label: "Hex",    v1: false },
                    { id: "triangle",   label: "Tri",    v1: false },
                  ] as const).map(lt => (
                    <button key={lt.id}
                      disabled={!lt.v1}
                      onClick={() => { if (lt.v1 && lattice !== lt.id) setLattice(lt.id); }}
                      data-testid={`button-packer-draw-lattice-${lt.id}`}
                      title={lt.v1 ? undefined : "Hex/Tri Packer support coming in a future version"}
                      style={{
                        flex: 1, padding: "5px 0", borderRadius: 6, fontSize: 11, fontWeight: 600, border: "1px solid",
                        background: lt.v1 && lattice === lt.id ? "#78350f" : "#0d1a2a",
                        borderColor: lt.v1 && lattice === lt.id ? "#fbbf24" : "#1e3a5f",
                        color: lt.v1 && lattice === lt.id ? "#fbbf24" : "#334155",
                        cursor: lt.v1 ? "pointer" : "not-allowed",
                        opacity: lt.v1 ? 1 : 0.4,
                      }}>
                      {lt.label}
                    </button>
                  ))}
                </div>

                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    onClick={handleSavePackerShape}
                    disabled={activeCells.size === 0}
                    data-testid="button-packer-save-shape"
                    style={{
                      flex: 1, padding: "6px 4px", borderRadius: 5, fontSize: 11, fontWeight: 600,
                      background: activeCells.size === 0 ? "#0a1420" : "#052e16",
                      border: `1px solid ${activeCells.size === 0 ? "#1a2538" : "#16a34a"}`,
                      color: activeCells.size === 0 ? "#334155" : "#22c55e",
                      cursor: activeCells.size === 0 ? "not-allowed" : "pointer",
                      opacity: activeCells.size === 0 ? 0.5 : 1,
                    }}>
                    Save Shape ({activeCells.size} cells)
                  </button>
                  <button
                    onClick={() => {
                      // Restore Rep-Tile activeCells saved when entering draw mode.
                      setActiveCells(savedRepTileCellsRef.current ?? new Set());
                      savedRepTileCellsRef.current = null;
                      setPackerDrawSlot(null);
                    }}
                    data-testid="button-packer-cancel-draw"
                    style={{
                      padding: "6px 10px", borderRadius: 5, fontSize: 11, fontWeight: 600,
                      background: "#0d1520", border: "1px solid #1a2538",
                      color: "#64748b", cursor: "pointer",
                    }}>
                    Cancel
                  </button>
                </div>

                <div style={{ color: "#334155", fontSize: 10, marginTop: 8, fontFamily: "Roboto Mono, monospace" }}>
                  {activeCells.size} cells · {lattice === "eisenstein" ? "hex" : lattice === "gaussian" ? "square" : "triangle"}
                </div>
              </div>
            ) : (
              /* Normal Packer panel */
              <PackerPanel
                zoom={zoom}
                onZoomChange={setZoom}
                lattice={lattice}
                getCanvasSize={() => ({
                  w: canvasRef.current?.width ?? canvasRef.current?.offsetWidth ?? 800,
                  h: canvasRef.current?.height ?? canvasRef.current?.offsetHeight ?? 600,
                })}
                panOffset={panOffset}
                onPackerInstancesChange={setPackerInstances}
                onEnterDrawMode={handleEnterPackerDrawMode}
                onSaveJpeg={saveJpegWithPanelCollapse}
                pendingShape={pendingPackerShape}
                onPendingShapeConsumed={() => setPendingPackerShape(null)}
                bgColor={bgColor}
                onBgColorChange={setBgColor}
                showGrid={packerShowGrid}
                onShowGridChange={setPackerShowGrid}
                onTileModeChange={setTileN}
                onSaveTile={saveTileAsJpeg}
                onPackingAnimatingChange={setPackerIsAnimating}
              />
            )}
          </>
        )}

        {/* ── REP-TILE TAB (existing content, hidden when in packer mode) ─ */}
        {!packerMode && (<>

        {/* Lattice selector */}
        <label style={lbl}>Lattice</label>
        <div className="flex gap-1 mb-3">
          {([
            { id: "gaussian",   label: "Square", activeColor: "#fbbf24", activeBg: "#78350f", activeBorder: "#fbbf24" },
            { id: "eisenstein", label: "Hex",    activeColor: "#34d399", activeBg: "#064e3b", activeBorder: "#34d399" },
            { id: "triangle",   label: "Tri",    activeColor: "#a78bfa", activeBg: "#3b1f6e", activeBorder: "#a78bfa" },
          ] as const).map(lt => (
            <button key={lt.id}
              onClick={() => { if (lattice !== lt.id) { setLattice(lt.id); clearAll(); } }}
              data-testid={`button-lattice-${lt.id}`}
              style={{
                flex: 1, padding: "5px 0", borderRadius: 6, fontSize: 11, fontWeight: 600, border: "1px solid",
                background: lattice === lt.id ? lt.activeBg : "#0d1a2a",
                borderColor: lattice === lt.id ? lt.activeBorder : "#1e3a5f",
                color: lattice === lt.id ? lt.activeColor : "#64748b",
                cursor: "pointer",
              }}>
              {lt.label}
            </button>
          ))}
        </div>

        {/* Division mode */}
        <label style={lbl}>Division</label>
        <div className="flex flex-col gap-1 mb-3">
          {getConfigsForLattice(lattice).map(cfg => (
            <button key={cfg.mode} data-testid={`button-div-${cfg.mode}`} disabled={!cfg.available}
              style={{
                padding: "4px 8px", borderRadius: 5, fontSize: 11, fontWeight: 600, textAlign: "left",
                cursor: cfg.available ? "pointer" : "not-allowed",
                background: cfg.available ? "#0f2240" : "#0a1520",
                border: `1px solid ${cfg.available ? "#1e4d7b" : "#111d2b"}`,
                color: cfg.available ? "#93c5fd" : "#1e3050",
              }}>
              {cfg.label}{!cfg.available ? " — Phase 3" : " ✓"}
            </button>
          ))}
        </div>

        {/* Zoom slider */}
        <label style={lbl}>Zoom — {zoomPct}%</label>
        <div className="flex items-center gap-2 mb-3">
          <input type="range" min="30" max="500" step="5" value={zoomPct}
            data-testid="slider-zoom"
            onChange={e => setZoom(Number(e.target.value) / 100)}
            style={{ flex: 1, accentColor: "#3b82f6", height: 4 }} />
          <button onClick={() => setZoom(1)} data-testid="button-zoom-reset"
            style={{ ...smBtn, padding: "2px 6px", fontSize: 10 }}>1×</button>
        </div>

        {/* Presets — unified dropdown across all lattice types */}
        <label style={lbl}>Presets</label>
        <select
          data-testid="select-preset"
          defaultValue=""
          onChange={e => {
            const p = PRESETS.find(x => x.id === e.target.value);
            if (p) loadPreset(p);
          }}
          style={{
            width: "100%", marginBottom: 12, padding: "5px 7px",
            borderRadius: 5, fontSize: 11, cursor: "pointer",
            background: "#0a1420", border: "1px solid #1e3a5f",
            color: "#93c5fd", outline: "none",
          }}>
          <option value="" disabled style={{ color: "#334155" }}>— choose preset —</option>
          <optgroup label="▢  Square Grid">
            {PRESETS.filter(p => p.lattice === "gaussian").map(p => (
              <option key={p.id} value={p.id}
                style={{ color: p.name.includes("★") ? "#86efac" : "#94a3b8" }}>
                {p.name}
              </option>
            ))}
          </optgroup>
          <optgroup label="⬡  Hex Grid">
            {PRESETS.filter(p => p.lattice === "eisenstein").map(p => (
              <option key={p.id} value={p.id}
                style={{ color: p.name.includes("★") ? "#86efac" : "#94a3b8" }}>
                {p.name}
              </option>
            ))}
          </optgroup>
          <optgroup label="△  Triangle Grid">
            {PRESETS.filter(p => p.lattice === "triangle").map(p => (
              <option key={p.id} value={p.id}
                style={{ color: p.name.includes("★") ? "#86efac" : "#94a3b8" }}>
                {p.name}
              </option>
            ))}
          </optgroup>
        </select>

        {/* Actions */}
        <div className="flex gap-2 mb-2">
          <button onClick={clearAll} data-testid="button-clear"
            style={{ ...btn("#1a1a2e", "#334155", "#64748b", 1) }}>Clear</button>
          <button onClick={runSearch} disabled={searching || animating || cellCount < 2} data-testid="button-search"
            style={{ ...btn("#052e16", "#16a34a", "#22c55e", 2), opacity: searching || animating || cellCount < 2 ? 0.45 : 1 }}>
            {searching ? "Searching…" : "SEARCH"}
          </button>
        </div>

        {/* Animation controls */}
        <label style={lbl}>Animate — {animSpeed}ms/step</label>
        <div className="flex items-center gap-2 mb-2">
          <input type="range" min="16" max="2000" step="16" value={animSpeed}
            disabled={animating} data-testid="slider-anim-speed"
            onChange={e => setAnimSpeed(Number(e.target.value))}
            style={{ flex: 1, accentColor: "#f59e0b", height: 4, opacity: animating ? 0.5 : 1 }} />
        </div>
        <div className="flex gap-2 mb-1">
          {animating ? (
            <button onClick={stopAnim} data-testid="button-anim-stop"
              style={{ ...btn("#3b0a0a", "#dc2626", "#f87171", 1), flex: 2 }}>■ STOP</button>
          ) : (
            <>
              <button onClick={startOrientAnim} disabled={cellCount < 2} data-testid="button-anim-orient"
                style={{ ...btn("#1a0f2e", "#7c3aed", "#c4b5fd", 1), opacity: cellCount < 2 ? 0.4 : 1, flex: 1 }}>
                Orientations
              </button>
              <button onClick={startSearchAnim} disabled={cellCount < 2} data-testid="button-anim-search"
                style={{ ...btn("#0f1f3a", "#f59e0b", "#fcd34d", 1), opacity: cellCount < 2 ? 0.4 : 1, flex: 1 }}>
                Animate DFS
              </button>
            </>
          )}
        </div>
        <div className="flex gap-2 mb-1">
          <button onClick={startMonteCarloAnim} disabled={animating || cellCount < 2} data-testid="button-anim-montecarlo"
            style={{ ...btn("#05201a", "#10b981", "#34d399", 1), opacity: (animating || cellCount < 2) ? 0.4 : 1, flex: 1 }}>
            Monte Carlo
          </button>
          <button onClick={startMCAllSettings} disabled={animating || cellCount < 2} data-testid="button-anim-mc-all"
            style={{ ...btn("#1a0f00", "#92400e", "#fbbf24", 1), opacity: (animating || cellCount < 2) ? 0.4 : 1, flex: 1 }}>
            MC All Settings
          </button>
        </div>
        <div style={{ display: "flex", gap: 6, marginBottom: 12, flexWrap: "wrap" }}>
          <span style={{ flex: 1, minWidth: 55, fontSize: 9, color: "#7c3aed", textAlign: "center", lineHeight: 1.3 }}>
            Preview rotations&nbsp;&amp; reflections
          </span>
          <span style={{ flex: 1, minWidth: 55, fontSize: 9, color: "#d97706", textAlign: "center", lineHeight: 1.3 }}>
            Step-by-step: place, backtrack
          </span>
          <span style={{ flex: 1, minWidth: 55, fontSize: 9, color: "#10b981", textAlign: "center", lineHeight: 1.3 }}>
            Random restarts: escapes dead-ends
          </span>
          <span style={{ flex: 1, minWidth: 55, fontSize: 9, color: "#f59e0b", textAlign: "center", lineHeight: 1.3 }}>
            Fuzzy + scale: best coverage, all settings
          </span>
        </div>

        {/* Status box */}
        <div style={{
          padding: "8px 10px", borderRadius: 6, marginBottom: searchNoticeVisible ? 6 : 10,
          background: result?.found ? "#052e16" : result?.found === false ? "#1a0a0a" : "#0d1520",
          border: `1px solid ${result?.found ? "#16a34a" : result?.found === false ? "#7f1d1d" : "#1a2538"}`,
          fontSize: 11, color: result?.found ? "#4ade80" : result?.found === false ? "#f87171" : "#64748b", minHeight: 40,
        }}>
          {statusMsg}
          {result && <div style={{ color: "#475569", marginTop: 2 }}>{result.nodesVisited} nodes · {result.timeMs}ms</div>}
        </div>

        {/* Long-search dismissible notice with elapsed time */}
        {searchNoticeVisible && (
          <div style={{
            marginBottom: 10, padding: "5px 8px", borderRadius: 5,
            background: "#1a1000", border: "1px solid #854d0e",
            color: "#fbbf24", fontSize: 10,
            fontFamily: "Roboto Mono, monospace",
            display: "flex", alignItems: "flex-start", gap: 6,
          }}>
            <span style={{ flex: 1 }}>
              Search running ({searchElapsedSecs ?? 0}s) — press Stop to keep current result.
            </span>
            <button
              onClick={() => { searchDismissedRef.current = true; setSearchNoticeVisible(false); }}
              style={{
                background: "none", border: "none", color: "#854d0e",
                cursor: "pointer", fontSize: 13, padding: 0, lineHeight: 1,
                flexShrink: 0,
              }}>
              ×
            </button>
          </div>
        )}

        {/* Full-window fuzzy pack — available as soon as any cells are drawn */}
        <div style={{ opacity: activeCells.size === 0 ? 0.35 : 1, pointerEvents: activeCells.size === 0 ? "none" : "auto", transition: "opacity 0.2s" }}>
          <div className="flex gap-2 mb-2" style={{ flexWrap: "wrap" }}>
            <button data-testid="button-window-pack"
              onClick={() => {
                if (windowPackMode) {
                  setWindowPackSeed(s => s + 1);
                } else {
                  setWindowPackMode(true);
                  setShowFractal(false);
                }
              }}
              title="Fill entire canvas with copies of your shape. Press again to re-roll a new random arrangement."
              style={btn(windowPackMode ? "#0f1a0a" : "#0d1520", windowPackMode ? "#166534" : "#1a2538", windowPackMode ? "#4ade80" : "#475569", 1)}>
              Full Window{windowPackMode ? " ↺" : ""}
            </button>
            {windowPackMode && (
              <button data-testid="button-window-pack-off"
                onClick={() => { setWindowPackMode(false); setWindowPackInstances(null); }}
                style={btn("#0d1520", "#1a2538", "#475569", 1)}>
                Off
              </button>
            )}
          </div>
        </div>

        {/* Mode row — Shape always live; Fractal + Save grey when no result */}
        <div>
          <div className="flex gap-2 mb-2" style={{ flexWrap: "wrap" }}>
            <button
              onClick={() => { setShowFractal(false); setWindowPackMode(false); setWindowPackInstances(null); setMcAllInstances(null); }}
              data-testid="button-view-shape"
              style={btn((!showFractal && !windowPackMode && !mcAllInstances) ? "#122212" : "#0d1520", (!showFractal && !windowPackMode && !mcAllInstances) ? "#22c55e" : "#1a2538", (!showFractal && !windowPackMode && !mcAllInstances) ? "#22c55e" : "#475569", 1)}>
              Shape
            </button>
            <button
              onClick={() => setShowFractal(true)}
              data-testid="button-view-fractal"
              disabled={!result || result.placements.length === 0}
              style={{ ...btn(showFractal ? "#122212" : "#0d1520", showFractal ? "#22c55e" : "#1a2538", showFractal ? "#22c55e" : "#475569", 1), opacity: (!result || result.placements.length === 0) ? 0.35 : 1 }}>
              Fractal
            </button>
            {result?.found
              ? <button onClick={() => saveToHof(false)} data-testid="button-save-hof"
                  style={btn("#1a0f2e", "#6d28d9", "#a78bfa", 1)}>Save</button>
              : <button onClick={() => saveToHof(true)} data-testid="button-save-partial"
                  disabled={!result}
                  style={{ ...btn("#1a1228", "#7c3aed", "#c4b5fd", 1), opacity: !result ? 0.35 : 1 }}>Save ~</button>
            }
          </div>
          {/* Fractal detail options — semi-graded when not in fractal/window mode, always interactive */}
          <div style={{ opacity: (!showFractal && !windowPackMode) ? 0.65 : 1, transition: "opacity 0.2s" }}>
            <div className="mb-3" style={{ display: "flex", flexDirection: "column", gap: 10 }}>

                {/* Depth */}
                <div>
                  <label style={lbl}>
                    Recursion depth — {fractalDepth}
                    <span style={{ color: "#475569", fontWeight: 400, marginLeft: 6, letterSpacing: 0 }}>
                      ({Math.pow(activeConfig.D, fractalDepth).toLocaleString()} max)
                    </span>
                    {coveragePct !== null && (
                      <span style={{
                        marginLeft: 8, fontFamily: "Roboto Mono, monospace",
                        color: coveragePct >= 100 ? "#22c55e" : coveragePct >= 75 ? "#eab308" : "#f97316",
                        fontWeight: 700, fontSize: 10,
                      }}>
                        {coveragePct}%
                      </span>
                    )}
                  </label>
                  <input type="range" min="1" max="5" step="1" value={fractalDepth}
                    data-testid="slider-fractal-depth"
                    onChange={e => setFractalDepth(Number(e.target.value))}
                    style={{ width: "100%", accentColor: "#22c55e", height: 4 }} />
                  <div style={{ display: "flex", justifyContent: "space-between", marginTop: 3 }}>
                    {[1,2,3,4,5].map(d => (
                      <span key={d}
                        style={{ fontSize: 9, color: d === fractalDepth ? "#22c55e" : "#334155", cursor: "pointer", fontFamily: "Roboto Mono, monospace" }}
                        onClick={() => setFractalDepth(d)}>{d}</span>
                    ))}
                  </div>
                </div>

                {/* Display toggles */}
                <div style={{ display: "flex", gap: 6 }}>
                  <button data-testid="button-fractal-grid"
                    onClick={() => setFractalGrid(v => !v)}
                    style={btn(fractalGrid ? "#0c1f18" : "#0d1520", fractalGrid ? "#166534" : "#1a2538", fractalGrid ? "#22c55e" : "#475569", 1)}>
                    Grid {fractalGrid ? "On" : "Off"}
                  </button>
                  <button data-testid="button-fractal-outline"
                    onClick={() => setFractalOutline(v => !v)}
                    style={btn(fractalOutline ? "#1a1228" : "#0d1520", fractalOutline ? "#6d28d9" : "#1a2538", fractalOutline ? "#a78bfa" : "#475569", 1)}>
                    Outline {fractalOutline ? "On" : "Off"}
                  </button>
                </div>

                {/* Recursion mode */}
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <button data-testid="button-fractal-strict"
                    onClick={() => setFractalMode("strict")}
                    style={btn(fractalMode==="strict" ? "#0c1f18" : "#0d1520", fractalMode==="strict" ? "#166534" : "#1a2538", fractalMode==="strict" ? "#22c55e" : "#475569", 1)}>
                    Strict
                  </button>
                  <button data-testid="button-fractal-partial"
                    onClick={() => setFractalMode("partial")}
                    style={btn(fractalMode==="partial" ? "#1a1228" : "#0d1520", fractalMode==="partial" ? "#6d28d9" : "#1a2538", fractalMode==="partial" ? "#a78bfa" : "#475569", 1)}>
                    Partial
                  </button>
                  <button data-testid="button-fractal-fuzzy-mode"
                    onClick={() => {
                      if (fractalMode === "fuzzy") {
                        setShuffleSeed(s => s + 1);
                      } else {
                        setFractalMode("fuzzy");
                      }
                    }}
                    title="Uses partial packing + shuffle. Press again to re-roll a new random attempt."
                    style={btn(fractalMode==="fuzzy" ? "#1a0f00" : "#0d1520", fractalMode==="fuzzy" ? "#92400e" : "#1a2538", fractalMode==="fuzzy" ? "#fbbf24" : "#475569", 1)}>
                    Fuzzy Packing{fractalMode==="fuzzy" ? " ↺" : ""}
                  </button>
                </div>

                {/* Packing options — Shuffle */}
                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <button data-testid="button-fractal-shuffle"
                    onClick={() => setFractalShuffle(v => !v)}
                    style={btn(fractalShuffle ? "#0c1822" : "#0d1520", fractalShuffle ? "#0e4f7a" : "#1a2538", fractalShuffle ? "#38bdf8" : "#475569", 1)}>
                    Shuffle {fractalShuffle ? "On" : "Off"}
                  </button>
                  {fractalShuffle && (
                    <button data-testid="button-fractal-reroll"
                      onClick={() => setShuffleSeed(s => s + 1)}
                      title="New random packing"
                      style={btn("#0c1822", "#0e4f7a", "#38bdf8", 1)}>
                      ↺
                    </button>
                  )}
                </div>

                {/* Scale depth — Off | 1 2 3 4 5 */}
                <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
                  <span style={{ color: "#475569", fontSize: 10, fontWeight: 600, marginRight: 2, flexShrink: 0 }}>Scale:</span>
                  {([0, 1, 2, 3, 4, 5] as const).map(d => {
                    const active = fractalScaleDepth === d;
                    return (
                      <button key={d} data-testid={`button-fractal-scale-${d}`}
                        onClick={() => setFractalScaleDepth(d)}
                        style={btn(
                          active ? (d === 0 ? "#0d1520" : "#1a1228") : "#0d1520",
                          active ? (d === 0 ? "#1a2538" : "#6d28d9") : "#1a2538",
                          active ? (d === 0 ? "#94a3b8" : "#a78bfa") : "#475569",
                          1,
                        )}>
                        {d === 0 ? "Off" : d}
                      </button>
                    );
                  })}
                </div>

                {/* Super MC — only meaningful when Scale > Off */}
                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <button data-testid="button-fractal-supermc"
                    onClick={() => setFractalSuperMC(v => !v)}
                    disabled={fractalScaleDepth === 0}
                    title={fractalScaleDepth === 0 ? "Set Scale depth first" : "Mix all scale levels in one random pass"}
                    style={btn(
                      fractalSuperMC && fractalScaleDepth > 0 ? "#1a1228" : "#0d1520",
                      fractalSuperMC && fractalScaleDepth > 0 ? "#6d28d9" : "#1a2538",
                      fractalScaleDepth === 0 ? "#2d3748" : (fractalSuperMC ? "#a78bfa" : "#475569"),
                      1,
                    )}>
                    Super MC {fractalSuperMC && fractalScaleDepth > 0 ? "On" : "Off"}
                  </button>
                  {fractalSuperMC && fractalScaleDepth > 0 && (
                    <span style={{ color: "#7c3aed", fontSize: 9, fontFamily: "Roboto Mono, monospace" }}>
                      mixed scales
                    </span>
                  )}
                </div>

                {/* Fuzzy overlap — spinner, cap 999 (confirm dialog to unlock) */}
                <div style={{ display: "flex", gap: 5, alignItems: "center", flexWrap: "wrap" }}>
                  <span style={{ color: "#475569", fontSize: 10, fontWeight: 600, flexShrink: 0 }}>
                    Fuzzy:
                  </span>
                  <div style={{ display: "flex", alignItems: "center", gap: 2 }}>
                    <button
                      data-testid="button-fractal-fuzzy-dec"
                      onClick={() => setFractalFuzzy(v => Math.max(0, v - 1))}
                      disabled={fractalMode==="strict" || fractalFuzzy <= 0}
                      title="Decrease"
                      style={{ ...smBtn, padding: "0 6px", fontSize: 11, lineHeight: "18px",
                               opacity: (fractalMode==="strict" || fractalFuzzy <= 0) ? 0.3 : 1 }}>
                      ▼
                    </button>
                    <input
                      data-testid="input-fractal-fuzzy"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      disabled={fractalMode === "strict"}
                      value={fractalFuzzy}
                      onChange={e => {
                        const raw = parseInt(e.target.value.replace(/\D/g, ""), 10);
                        if (isNaN(raw) || raw < 0) { setFractalFuzzy(0); return; }
                        if (fractalMode === "fuzzy") {
                          setFractalFuzzy(Math.min(raw, 9999));
                          return;
                        }
                        const cap = fuzzyCapLifted ? 9999 : 999;
                        if (raw > cap) {
                          if (!fuzzyCapLifted && window.confirm(
                            `Values above 999 can slow rendering significantly.\n\nAllow uncapped input (up to 9999) for this session?`
                          )) {
                            setFuzzyCapLifted(true);
                            setFractalFuzzy(Math.min(raw, 9999));
                          } else {
                            setFractalFuzzy(cap);
                          }
                          return;
                        }
                        setFractalFuzzy(raw);
                      }}
                      style={{
                        width: 48, textAlign: "center",
                        background: "#0a1020",
                        border: `1px solid ${fractalFuzzy > 0 && fractalMode !== "strict" ? "#7c2d12" : "#1a2538"}`,
                        borderRadius: 4,
                        color: fractalFuzzy > 0 && fractalMode !== "strict" ? "#fb923c" : "#64748b",
                        fontFamily: "Roboto Mono, monospace", fontSize: 12,
                        padding: "2px 4px", outline: "none",
                        opacity: fractalMode !== "strict" ? 1 : 0.4,
                      }}
                    />
                    <button
                      data-testid="button-fractal-fuzzy-inc"
                      onClick={() => {
                        const next = fractalFuzzy + 1;
                        if (fractalMode === "fuzzy") {
                          setFractalFuzzy(Math.min(next, 9999));
                          return;
                        }
                        const cap = fuzzyCapLifted ? 9999 : 999;
                        if (next > cap) {
                          if (!fuzzyCapLifted && window.confirm(
                            `Values above 999 can slow rendering significantly.\n\nAllow uncapped input (up to 9999) for this session?`
                          )) {
                            setFuzzyCapLifted(true);
                            setFractalFuzzy(next);
                          }
                          return;
                        }
                        setFractalFuzzy(next);
                      }}
                      disabled={fractalMode === "strict"}
                      title="Increase"
                      style={{ ...smBtn, padding: "0 6px", fontSize: 11, lineHeight: "18px",
                               opacity: fractalMode === "strict" ? 0.3 : 1 }}>
                      ▲
                    </button>
                  </div>
                  {fractalFuzzy > 0 && fractalMode !== "strict" && (
                    <span style={{ color: "#c2410c", fontSize: 9, fontFamily: "Roboto Mono, monospace" }}>
                      {fractalFuzzy === 1 ? "soft bleed"
                        : fractalFuzzy <= 3  ? "medium–heavy bleed"
                        : fractalFuzzy <= 10 ? "extreme bleed"
                        : fractalFuzzy <= 99 ? "glitch mode"
                        : "chaos mode"}
                    </span>
                  )}
                </div>

                {/* Color mode */}
                <div>
                  <label style={{ ...lbl, marginBottom: 5 }}>Color mode</label>
                  <div style={{ display: "flex", gap: 5 }}>
                    {(["palette","xor","hsl"] as FractalColorMode[]).map(mode => {
                      const labels: Record<FractalColorMode, string> = { palette: "Palette", xor: "Path-XOR", hsl: "HSL" };
                      const active = fractalColorMode === mode;
                      return (
                        <button key={mode} data-testid={`button-color-${mode}`}
                          onClick={() => setFractalColorMode(mode)}
                          style={btn(active ? "#0c1f18" : "#0d1520", active ? "#166534" : "#1a2538", active ? "#22c55e" : "#475569", 1)}>
                          {labels[mode]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Num colors — visible for palette and xor modes */}
                {fractalColorMode !== "hsl" && (
                  <div>
                    <label style={lbl}>
                      Colors — {fractalNumColors}
                      <span style={{ color: "#475569", fontWeight: 400, marginLeft: 6, letterSpacing: 0 }}>
                        {["","","2","3","4","5","6","7","8"][fractalNumColors] ?? fractalNumColors} distinct
                      </span>
                    </label>
                    <input type="range" min="2" max="8" step="1" value={fractalNumColors}
                      data-testid="slider-fractal-numcolors"
                      onChange={e => setFractalNumColors(Number(e.target.value))}
                      style={{ width: "100%", accentColor: "#22c55e", height: 4 }} />
                    <div style={{ display: "flex", justifyContent: "space-between", marginTop: 3 }}>
                      {[2,3,4,5,6,7,8].map(n => (
                        <span key={n}
                          style={{ fontSize: 9, color: n === fractalNumColors ? "#22c55e" : "#334155", cursor: "pointer", fontFamily: "Roboto Mono, monospace" }}
                          onClick={() => setFractalNumColors(n)}>{n}</span>
                      ))}
                    </div>
                    {/* Swatch preview */}
                    <div style={{ display: "flex", gap: 3, marginTop: 6 }}>
                      {FRACTAL_PALETTE.slice(0, fractalNumColors).map((col, i) => (
                        <div key={i} style={{ width: 14, height: 14, borderRadius: 3, background: col, border: "1px solid #1a2538" }} />
                      ))}
                    </div>
                  </div>
                )}

              </div>
            </div>
          </div>

        {/* Background color */}
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
          <label style={{ color: "#475569", fontSize: 10, fontWeight: 600, fontFamily: "Roboto Mono, monospace", flexShrink: 0 }}>
            BG
          </label>
          <input
            type="color"
            value={bgColor}
            data-testid="input-bg-color"
            onChange={e => setBgColor(e.target.value)}
            style={{ width: 32, height: 22, padding: 1, border: "1px solid #1a2538", borderRadius: 4, background: "none", cursor: "pointer" }}
          />
          <span style={{ color: "#334155", fontSize: 9, fontFamily: "Roboto Mono, monospace" }}>{bgColor}</span>
          <button
            onClick={() => setBgColor(DEFAULT_BG)}
            data-testid="button-bg-reset"
            title="Reset to default dark"
            style={{ marginLeft: "auto", fontSize: 9, color: "#475569", background: "none", border: "none", cursor: "pointer", padding: 0 }}>
            reset
          </button>
        </div>

        {/* Info */}
        <div style={{ color: "#334155", fontSize: 10, marginBottom: 10, fontFamily: "Roboto Mono, monospace" }}>
          {cellCount} cells · {latticeName} · scroll to zoom · drag to pan
        </div>

        {/* Hall of Fame */}
        <button onClick={() => setShowHof(v => !v)} data-testid="button-toggle-hof"
          style={{
            padding: "5px 8px", borderRadius: 6, marginBottom: 6,
            background: "#0f1e35", border: "1px solid #1e3a5f",
            color: "#60a5fa", fontSize: 11, fontWeight: 600, cursor: "pointer", textAlign: "left",
          }}>
          Hall of Fame ({hofEntries.length}) {showHof ? "▲" : "▼"}
        </button>

        {showHof && (
          <div className="flex flex-col gap-1" style={{ overflowY: "auto", maxHeight: 200 }}>
            {hofEntries.length === 0 && (
              <div style={{ color: "#334155", fontSize: 10, padding: "4px 2px" }}>No discoveries yet.</div>
            )}
            {hofEntries.map(e => (
              <div key={e.id} style={{
                display: "flex", gap: 4, alignItems: "center", padding: "4px 6px", borderRadius: 5,
                background: e.partial ? "#120a1e" : "#0a1520",
                border: `1px solid ${e.partial ? "#3b1d6e" : "#1a2e45"}`,
              }}>
                <button onClick={() => loadFromHof(e)} data-testid={`button-hof-load-${e.id}`}
                  style={{ flex: 1, textAlign: "left", background: "none", border: "none", cursor: "pointer", padding: 0 }}>
                  <span style={{ color: e.partial ? "#a78bfa" : "#94a3b8", fontSize: 10 }}>
                    {e.label} · D{e.divConfig.D}
                  </span>
                  {e.partial && (
                    <span style={{ marginLeft: 4, fontSize: 9, color: "#6d28d9", fontFamily: "Roboto Mono, monospace" }}>
                      ({e.placements.length}/{e.divConfig.D} partial)
                    </span>
                  )}
                </button>
                <button onClick={() => saveHof(hofEntries.filter(x => x.id !== e.id))}
                  data-testid={`button-hof-delete-${e.id}`}
                  style={{ background: "none", border: "none", color: "#374151", cursor: "pointer", fontSize: 12 }}>×</button>
              </div>
            ))}
          </div>
        )}
        </>)}{/* end !packerMode rep-tile block */}
      </div>{/* end sidebar inner content */}
      </div>{/* end sidebar transition wrapper */}

      {/* ── CANVAS ──────────────────────────────────────────────── */}
      <div className="flex-1 relative overflow-hidden">
        <canvas ref={canvasRef} className="w-full h-full block"
          data-testid="canvas-main"
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          onWheel={handleWheel}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          style={{ cursor: (searching || animating || packerIsAnimating) ? "wait" : showFractal ? "grab" : "crosshair", touchAction: showFractal ? "none" : "auto" }} />

        {/* Tile Mode bounding-box overlay */}
        {tileN > 0 && packerMode && packerDrawSlot === null && (() => {
          const canvas = canvasRef.current;
          if (!canvas) return null;
          const W = canvas.offsetWidth;
          const H = canvas.offsetHeight;
          const cs = DRAW_BASE_SIZE * zoom;
          const cx = W / 2 + panOffset.x;
          const cy = H / 2 + panOffset.y;
          const halfN = Math.floor(tileN / 2);
          const vMax = tileN - 1 - halfN;
          const left = cx - (halfN + 0.5) * cs;
          const top  = cy - (vMax  + 0.5) * cs;
          const size = tileN * cs;
          // ~3-cell semi-transparent margin strip on all 4 sides
          const m = Math.min(3 * cs, size * 0.25);
          return (
            <div key="tile-overlay" style={{
              position: "absolute",
              left: `${left}px`,
              top:  `${top}px`,
              width:  `${size}px`,
              height: `${size}px`,
              border: "1px solid rgba(45,212,191,0.7)",
              borderRadius: 2,
              pointerEvents: "none",
              zIndex: 15,
              overflow: "hidden",
            }}>
              {/* ~3-cell semi-transparent margin strips on all 4 sides */}
              <div style={{ position: "absolute", top: 0,    left: 0,  right: 0,  height: m, background: "rgba(45,212,191,0.07)", pointerEvents: "none" }} />
              <div style={{ position: "absolute", bottom: 0, left: 0,  right: 0,  height: m, background: "rgba(45,212,191,0.07)", pointerEvents: "none" }} />
              <div style={{ position: "absolute", top: m,    left: 0,  bottom: m, width:  m, background: "rgba(45,212,191,0.07)", pointerEvents: "none" }} />
              <div style={{ position: "absolute", top: m,    right: 0, bottom: m, width:  m, background: "rgba(45,212,191,0.07)", pointerEvents: "none" }} />
              {/* Corner label */}
              <div style={{
                position: "absolute",
                top: 3, left: 4,
                color: "rgba(45,212,191,0.9)",
                fontSize: 9,
                fontFamily: "Roboto Mono, monospace",
                fontWeight: 600,
                letterSpacing: "0.06em",
                lineHeight: 1,
                pointerEvents: "none",
                textShadow: "0 1px 3px rgba(0,0,0,0.9)",
              }}>
                {tileN}×{tileN} tile
              </div>
            </div>
          );
        })()}

        {/* Sidebar toggle — always visible */}
        <button
          onClick={() => setSidebarOpen(v => !v)}
          data-testid="button-sidebar-toggle"
          title={sidebarOpen ? "Collapse panel" : "Expand panel"}
          style={{
            position: "absolute", top: 12, left: 12, zIndex: 20,
            width: 30, height: 30, borderRadius: 7,
            background: "rgba(13,21,32,0.82)", border: "1px solid #1a2538",
            color: "#64748b", fontSize: 16, lineHeight: 1, cursor: "pointer",
            display: "flex", alignItems: "center", justifyContent: "center",
            backdropFilter: "blur(6px)",
          }}>
          {sidebarOpen ? "‹" : "›"}
        </button>

        {/* Save to camera roll / download — visible whenever fractal, full-window, or MC All result is shown */}
        {(showFractal || windowPackMode || !!mcAllInstances) && (
          <button
            onClick={saveAsJpeg}
            data-testid="button-save-jpeg"
            title="Save to camera roll (iOS) or download JPEG"
            style={{
              position: "absolute", top: 12, right: 12, zIndex: 20,
              padding: "6px 12px", borderRadius: 7,
              background: "rgba(13,21,32,0.82)", border: "1px solid #1a2538",
              color: "#94a3b8", fontSize: 11, fontWeight: 600, cursor: "pointer",
              backdropFilter: "blur(6px)", letterSpacing: "0.04em",
            }}>
            ↓ Save JPEG
          </button>
        )}

        {cellCount === 0 && !(packerMode && packerDrawSlot === null) && (
          <div style={{
            position: "absolute", inset: 0, pointerEvents: "none",
            display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8,
          }}>
            <div style={{ color: "#1e3a5f", fontSize: 18, fontWeight: 700 }}>Click to draw · Scroll to zoom</div>
            <div style={{ color: "#0f2240", fontSize: 13 }}>Try an ★ preset — those are confirmed rep-tiles</div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Style helpers ──────────────────────────────────────────────────────────────
const lbl: React.CSSProperties = {
  fontSize: 10, fontWeight: 600, color: "#334155",
  textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 5, display: "block",
};

const smBtn: React.CSSProperties = {
  background: "#0d1a2a", border: "1px solid #1e3a5f", color: "#475569",
  borderRadius: 5, cursor: "pointer",
};

function btn(bg: string, border: string, color: string, flex: number): React.CSSProperties {
  return { flex, padding: "5px 4px", borderRadius: 5, fontSize: 11, fontWeight: 600, background: bg, border: `1px solid ${border}`, color, cursor: "pointer" };
}
