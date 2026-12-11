/**
 * App 28 — Toroidal Voronoi Tiler
 *
 * Full-screen AWL app: seamless recursive Voronoi on a torus with golden-ratio
 * angle bias, optional fillet corners, optional node display, JPEG export.
 *
 * Coordinate system note:
 *   The canvas backing-store is sized in device pixels (canvas.width = css * dpr).
 *   The context is scaled by DPR (setTransform) so all drawing happens in CSS pixels.
 *   Voronoi is generated and rendered entirely in CSS pixel space (clientWidth/Height).
 *   This guarantees seam-free tiling at any DPR.
 *
 * Interaction:
 *   Single tap/click  → place seed (place mode) / remove seed (remove mode) / drag seed (normal mode)
 *   Double-tap        → toggle control panel (always)
 *   ESC               → close panel / exit modes / cancel drag
 *
 * Seed editing:
 *   "Add seed point"  → enter place-mode; each tap drops a new seed (stays active until Cancel)
 *                       first seed placement inherits the current auto layout seamlessly
 *   "Clear seed point"→ enter remove-mode; tap any numbered dot to delete it
 *   "Clear all seeds" → revert to auto-generated seeds
 *   Drag any dot      → reposition live; ESC cancels and snaps back
 */

import { useRef, useState, useEffect, useCallback } from 'react';
import { saveCanvasAs } from '@/lib/saveWithWatermark';
import { Link } from 'wouter';
import { Home, ChevronLeft, Share2, RefreshCw, Plus, Trash2, X, SlidersHorizontal } from 'lucide-react';
import {
  VoronoiStrategy, makePrng, buildRecursiveVoronoi, buildRecursiveVoronoiUnclipped,
  snapPolygons, orthogonalizePolygons,
  type Point, type BuildResult,
} from './app28/lattice';
import { renderVoronoi, shiftHueTowardComplement } from './app28/render';
import { computePolyFills } from './app28/colorize';

// ─── Settings ─────────────────────────────────────────────────────────────────
const DEFAULTS = {
  nSeeds:           20,
  depth:             2,
  subSeeds:          3,
  widthHeightRatio:  1.78,
  filletRadius:      5,
  strokeWidth:       1.2,
  biasStrength:      0.35,
  biasAngles:        [31.72] as number[],
  snapAngles:        [] as number[],
  snapRigidity:      [0, 0, 0, 0] as number[],
  snapPasses:        1,
  fillOpacity:       0,
  fillMode:          'uniform' as 'uniform' | 'depth' | 'graph',
  nColors:           5,
  graphColors:       ['#e05050', '#e08840', '#d4cc40', '#50c870', '#40b8d4', '#5068e0', '#9438d4', '#c84898'] as string[],
  showSeeds:         false,
  showVertices:      false,
  vertexSize:        3,
  vertexColor:       '#ffffff',
  showToroidEdges:          false,
  nodalDrawingMode:         false,
  hueShiftPerLevel:         18,
  strokeColor:              '#d97706',
  fillColor:         '#92400e',
  bgColor:           '#06040c',
  randomSeed:        42,
  customSeeds:       null as (Point[] | null),
  furtherConstraints: false,
};

const LS_KEY = 'awl-vt28-settings';
function loadSettings(): typeof DEFAULTS {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return { ...DEFAULTS };
    const parsed = JSON.parse(raw);
    const base = { ...DEFAULTS, ...parsed };
    // Migrate old snapConstraint enum → snapAngles number[]
    if (!parsed.snapAngles && parsed.snapConstraint) {
      if      (parsed.snapConstraint === 'square')     base.snapAngles = [0, 90];
      else if (parsed.snapConstraint === 'triangular') base.snapAngles = [0, 60, 120];
      else                                              base.snapAngles = [];
    }
    // Migrate old complementaryIncrement boolean → fillMode
    if (!parsed.fillMode && parsed.complementaryIncrement) {
      base.fillMode = 'depth';
    }
    return base;
  } catch { return { ...DEFAULTS }; }
}
function saveSettings(s: typeof DEFAULTS) {
  try { localStorage.setItem(LS_KEY, JSON.stringify(s)); } catch { /**/ }
}

// ─── Scale helpers ────────────────────────────────────────────────────────────
function scaleResult(result: BuildResult, yScale: number): BuildResult {
  if (Math.abs(yScale - 1) < 1e-6) return result;
  const scaleY = (poly: Point[]) => poly.map(([x, y]) => [x, y * yScale] as Point);
  return {
    polys:         result.polys.map(scaleY),
    seeds:         result.seeds.map(([x, y]) => [x, y * yScale] as Point),
    polyDepths:    result.polyDepths,
    allDepthPolys: result.allDepthPolys.map(level => level.map(scaleY)),
  };
}

// ─── Singleton strategy ───────────────────────────────────────────────────────
const strategy = new VoronoiStrategy();

// ─── Fillet polygon tracer — used by toroid wrap mode ─────────────────────────
// Mirrors the private traceFilletPoly in render.ts (render.ts is read-only).
// When filletR ≤ 0 the path degenerates to straight lineTo edges.
function traceFilletPolyLocal(
  ctx: CanvasRenderingContext2D,
  poly: Point[],
  filletR: number,
): void {
  const n = poly.length;
  if (n < 3) return;

  const lens: number[] = poly.map((p, i) => {
    const q = poly[(i + 1) % n];
    return Math.hypot(q[0] - p[0], q[1] - p[1]);
  });

  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const prev = poly[(i + n - 1) % n];
    const curr = poly[i];
    const next = poly[(i + 1) % n];
    const lenIn  = lens[(i + n - 1) % n];
    const lenOut = lens[i];

    const r = filletR > 0
      ? Math.min(filletR, lenIn * 0.45, lenOut * 0.45)
      : 0;

    const p1: Point = [
      curr[0] - (curr[0] - prev[0]) / Math.max(lenIn, 1e-9) * r,
      curr[1] - (curr[1] - prev[1]) / Math.max(lenIn, 1e-9) * r,
    ];
    const p2: Point = [
      curr[0] + (next[0] - curr[0]) / Math.max(lenOut, 1e-9) * r,
      curr[1] + (next[1] - curr[1]) / Math.max(lenOut, 1e-9) * r,
    ];

    if (i === 0) ctx.moveTo(p1[0], p1[1]);
    else         ctx.lineTo(p1[0], p1[1]);

    if (r > 0.3) ctx.quadraticCurveTo(curr[0], curr[1], p2[0], p2[1]);
    else         { ctx.lineTo(curr[0], curr[1]); ctx.lineTo(p2[0], p2[1]); }
  }
  ctx.closePath();
}

// ─── Component ────────────────────────────────────────────────────────────────
export default function App28() {
  const canvasRef    = useRef<HTMLCanvasElement>(null);
  const exportingRef = useRef(false);
  const yScaleRef    = useRef(1);
  const settingsRef  = useRef<typeof DEFAULTS>(loadSettings());
  const scaledSeedsRef = useRef<Point[]>([]);  // canvas-coord seeds, updated each compute

  // Drag-to-reposition state.
  // potentialDragRef: set on mousedown near a dot; cleared on mouseup or when movement threshold crossed.
  // dragStateRef: set when movement > 4px (actual drag started).
  const potentialDragRef = useRef<{
    seedIdx: number;
    startX: number;
    startY: number;
    originDomain: Point;
  } | null>(null);
  const dragStateRef = useRef<{
    seedIdx: number;
    originDomain: Point;
    tempDomainSeeds: Point[];
  } | null>(null);

  const [settings, setSettings] = useState<typeof DEFAULTS>(loadSettings);
  const [panelOpen,         setPanelOpen]         = useState(false);
  const [computing,         setComputing]          = useState(false);
  const [polyCount,         setPolyCount]          = useState(0);
  const [placeMode,         setPlaceMode]          = useState(false);
  const [removeMode,        setRemoveMode]          = useState(false);
  const [selectedSeedIndex, setSelectedSeedIndex]  = useState<number | null>(null);
  const [isDragging,        setIsDragging]         = useState(false);
  const [showPreview,       setShowPreview]        = useState(false);
  const [customAngleInput,  setCustomAngleInput]   = useState('');

  const previewCanvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => { settingsRef.current = settings; }, [settings]);

  const lastTapRef  = useRef(0);
  const tapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const s = settings;

  const updateSetting = useCallback(<K extends keyof typeof DEFAULTS>(
    key: K, val: (typeof DEFAULTS)[K],
  ) => {
    setSettings(prev => {
      const next = { ...prev, [key]: val };
      saveSettings(next);
      settingsRef.current = next;
      return next;
    });
  }, []);

  // ── Seed action helpers ────────────────────────────────────────────────────
  const removeSelectedSeed = useCallback(() => {
    const cfg = settingsRef.current;
    if (selectedSeedIndex === null || !cfg.customSeeds) return;
    // Guard: selectedSeedIndex must be within customSeeds (not auto-seed index space).
    if (selectedSeedIndex >= cfg.customSeeds.length) {
      setSelectedSeedIndex(null);
      return;
    }
    const next = cfg.customSeeds.filter((_, i) => i !== selectedSeedIndex);
    updateSetting('customSeeds', next.length >= 1 ? next : null);
    setSelectedSeedIndex(null);
  }, [selectedSeedIndex, updateSetting]);

  const clearAllSeeds = useCallback(() => {
    // Set to empty array (not null) so the canvas goes fully blank.
    // null means "use auto-generated seeds"; [] means "blank canvas, ready to add".
    updateSetting('customSeeds', [] as Point[]);
    setSelectedSeedIndex(null);
    setPlaceMode(false);
    setRemoveMode(false);
    // nodalDrawingMode stays ON — user can immediately tap Add Points to start fresh
  }, [updateSetting]);

  // ── compute + render ───────────────────────────────────────────────────────
  const compute = useCallback((
    cfg: typeof DEFAULTS,
    canvas: HTMLCanvasElement,
    selectedIdx: number | null,
    pm: boolean,
    rm: boolean,
    te: boolean,
  ) => {
    const ndm = cfg.nodalDrawingMode;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (w < 2 || h < 2) return;

    const domainW = w;
    const domainH = Math.max(10, w / cfg.widthHeightRatio);
    const yScale  = h / domainH;
    yScaleRef.current = yScale;

    // Blank canvas — user cleared all seeds; just fill background and stop.
    if (cfg.customSeeds !== null && cfg.customSeeds.length === 0) {
      const ctx = canvas.getContext('2d');
      if (ctx) { ctx.fillStyle = cfg.bgColor; ctx.fillRect(0, 0, w, h); }
      scaledSeedsRef.current = [];
      setPolyCount(0);
      return;
    }

    // Single seed — show just that dot, no Voronoi lines yet.
    // Without this, the builder falls back to auto-generated seeds → ghost lines.
    if (cfg.customSeeds !== null && cfg.customSeeds.length === 1) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = cfg.bgColor;
        ctx.fillRect(0, 0, w, h);
        const sx = cfg.customSeeds[0][0];
        const sy = cfg.customSeeds[0][1] * yScale;
        const dotR = Math.max(8, cfg.strokeWidth * 2.2 + 4);
        ctx.fillStyle = rm ? 'rgba(239,68,68,0.85)' : '#fbbf24';
        ctx.beginPath();
        ctx.arc(sx, sy, dotR, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = rm ? '#fff' : '#000';
        ctx.textAlign    = 'center';
        ctx.textBaseline = 'middle';
        ctx.font         = `bold ${Math.round(dotR * 1.1)}px sans-serif`;
        ctx.fillText('1', sx, sy);
        if (pm) {
          const mx = w / 2, my = h / 2;
          ctx.strokeStyle = 'rgba(251,191,36,0.25)';
          ctx.lineWidth   = 1;
          ctx.setLineDash([6, 6]);
          ctx.beginPath(); ctx.moveTo(mx, 0); ctx.lineTo(mx, h); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(0, my); ctx.lineTo(w, my); ctx.stroke();
          ctx.setLineDash([]);
        }
      }
      scaledSeedsRef.current = [[cfg.customSeeds[0][0], cfg.customSeeds[0][1] * yScale]];
      setPolyCount(0);
      return;
    }

    const rng = makePrng(cfg.randomSeed);
    const customSeedsArg = cfg.customSeeds && cfg.customSeeds.length >= 2 ? cfg.customSeeds : undefined;

    // In toroid mode: get unclipped leaf polys directly (correct seamless approach).
    // In normal mode: get clipped polys for the standard renderer.
    const raw = te
      ? buildRecursiveVoronoiUnclipped(
          strategy, domainW, domainH,
          cfg.nSeeds, cfg.depth, cfg.subSeeds,
          rng, cfg.biasStrength, cfg.biasAngles,
          cfg.snapAngles, cfg.snapRigidity, customSeedsArg,
        )
      : buildRecursiveVoronoi(
          strategy, domainW, domainH,
          cfg.nSeeds, cfg.depth, cfg.subSeeds,
          rng, cfg.biasStrength, cfg.biasAngles,
          cfg.snapAngles, cfg.snapRigidity, customSeedsArg,
        );

    // Scale seeds for display. In toroid mode we skip scaleResult entirely
    // because result.polys would be expensive dead work — unclippedPolys is
    // built directly from raw.polys inside the toroid branch instead.
    const scaledSeeds: Point[] = raw.seeds.map(([x, y]) => [x, y * yScale] as Point);

    // "Editable seeds" = the seeds the user places/selects/removes.
    // When customSeeds is non-null, always use THAT list (even if count < 2 and the
    // Voronoi fell back to auto generation). This guarantees selectedSeedIndex is
    // always indexed into customSeeds — never into auto-generated seed index space.
    const hasCustom = cfg.customSeeds !== null;
    const editableSeeds: Point[] = hasCustom
      ? cfg.customSeeds!.map(([x, y]) => [x, y * yScale] as Point)
      : scaledSeeds;
    scaledSeedsRef.current = editableSeeds;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // unclippedPolys: used by the toroid branch. Declared here so vertex-dots
    // rendering below and setPolyCount can reference it in both branches.
    let unclippedPolys: Point[][] = [];

    if (te) {
      // ── Toroid wrap rendering (correct seamless approach) ───────────────────
      // raw.polys are UNCLIPPED leaf polygons in domain coords [~−w/2, ~1.5w].
      // Scale y by yScale so canvas coords match [0,h]. x is already in px (domainW=w).
      // Pre-snap snapshot: adjacency must be computed here, before snap moves
      // each polygon's copy of shared vertices independently.
      const preSnapUnclipped = raw.polys.map(
        poly => poly.map(([px, py]) => [px, py * yScale] as Point),
      );
      unclippedPolys = preSnapUnclipped;
      if (cfg.snapPasses > 1 && cfg.snapAngles.length > 0)
        unclippedPolys = snapPolygons(unclippedPolys, cfg.snapAngles, 1.0, cfg.snapPasses - 1);
      if (cfg.furtherConstraints && cfg.snapAngles.length >= 2)
        unclippedPolys = orthogonalizePolygons(unclippedPolys, cfg.snapAngles);

      // Fill background once.
      ctx.fillStyle = cfg.bgColor;
      ctx.fillRect(0, 0, w, h);

      // Render center polys at all 9 offset positions.
      // Canvas [0,w]×[0,h] clips what's visible — cells naturally wrap around.
      const offsets: [number, number][] = [
        [-w, -h], [0, -h], [w, -h],
        [-w,  0], [0,  0], [w,  0],
        [-w,  h], [0,  h], [w,  h],
      ];

      const useDepthColors = cfg.fillMode === 'depth' && raw.allDepthPolys.length > 0;
      const graphFills = cfg.fillMode === 'graph' && cfg.fillOpacity > 0
        ? computePolyFills(preSnapUnclipped, cfg.nColors, cfg.graphColors)
        : null;

      // Pre-scale all depth levels once for the toroid offset loop.
      const scaledAllDepthPolys: Point[][][] = useDepthColors
        ? (Math.abs(yScale - 1) < 1e-6
            ? raw.allDepthPolys
            : raw.allDepthPolys.map(level =>
                level.map(poly => poly.map(([px, py]) => [px, py * yScale] as Point))))
        : [];

      if (cfg.fillOpacity > 0) {
        ctx.globalAlpha = cfg.fillOpacity;
        if (graphFills) {
          for (const [tx, ty] of offsets) {
            ctx.save(); ctx.translate(tx, ty);
            for (let pi = 0; pi < unclippedPolys.length; pi++) {
              ctx.fillStyle = graphFills[pi];
              traceFilletPolyLocal(ctx, unclippedPolys[pi], cfg.filletRadius);
              ctx.fill();
            }
            ctx.restore();
          }
        } else if (useDepthColors) {
          for (let d = scaledAllDepthPolys.length - 1; d >= 0; d--) {
            ctx.fillStyle = shiftHueTowardComplement(cfg.fillColor, d, cfg.hueShiftPerLevel);
            for (const [tx, ty] of offsets) {
              ctx.save(); ctx.translate(tx, ty);
              for (const poly of scaledAllDepthPolys[d]) { traceFilletPolyLocal(ctx, poly, cfg.filletRadius); ctx.fill(); }
              ctx.restore();
            }
          }
        } else {
          ctx.fillStyle = cfg.fillColor;
          for (const [tx, ty] of offsets) {
            ctx.save();
            ctx.translate(tx, ty);
            for (const poly of unclippedPolys) { traceFilletPolyLocal(ctx, poly, cfg.filletRadius); ctx.fill(); }
            ctx.restore();
          }
        }
        ctx.globalAlpha = 1;
      }

      if (cfg.strokeWidth > 0) {
        ctx.lineWidth = cfg.strokeWidth;
        ctx.lineJoin  = 'round';
        if (useDepthColors) {
          for (let d = scaledAllDepthPolys.length - 1; d >= 0; d--) {
            ctx.strokeStyle = shiftHueTowardComplement(cfg.strokeColor, d, cfg.hueShiftPerLevel);
            for (const [tx, ty] of offsets) {
              ctx.save(); ctx.translate(tx, ty);
              for (const poly of scaledAllDepthPolys[d]) { traceFilletPolyLocal(ctx, poly, cfg.filletRadius); ctx.stroke(); }
              ctx.restore();
            }
          }
        } else {
          ctx.strokeStyle = cfg.strokeColor;
          for (const [tx, ty] of offsets) {
            ctx.save();
            ctx.translate(tx, ty);
            for (const poly of unclippedPolys) { traceFilletPolyLocal(ctx, poly, cfg.filletRadius); ctx.stroke(); }
            ctx.restore();
          }
        }
      }

      // Auto-seed centroids — rendered when showSeeds is on, in place mode, or nodal drawing mode.
      // (mirrors renderVoronoi behaviour for the case where customSeeds is null).
      if (!hasCustom && (cfg.showSeeds || pm || ndm) && scaledSeeds.length > 0) {
        const sr = Math.max(2.5, cfg.strokeWidth * 2.2);
        ctx.fillStyle = '#fbbf24';
        for (const [sx, sy] of scaledSeeds) {
          ctx.beginPath();
          ctx.arc(sx, sy, sr, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Vertex dots — drawn at all 9 offsets so wrapped geometry shows dots
      // exactly where the polygon vertices appear on screen.
      if (cfg.showVertices && unclippedPolys.length > 0) {
        const vr = Math.max(0.5, cfg.vertexSize);
        ctx.fillStyle = cfg.vertexColor;
        for (const [tx, ty] of offsets) {
          ctx.save();
          ctx.translate(tx, ty);
          for (const poly of unclippedPolys) {
            for (const [px, py] of poly) {
              ctx.beginPath();
              ctx.arc(px, py, vr, 0, Math.PI * 2);
              ctx.fill();
            }
          }
          ctx.restore();
        }
      }

      setPolyCount(unclippedPolys.length);

    } else {
      // ── Normal (clipped) rendering ──────────────────────────────────────────
      // scaleResult is only called here (not in toroid mode) to avoid scaling
      // thousands of unneeded polygons when toroid wrap is on.
      const result = scaleResult(raw, yScale);
      const _snappedLive = cfg.snapPasses > 1 && cfg.snapAngles.length > 0
        ? snapPolygons(result.polys, cfg.snapAngles, 1.0, cfg.snapPasses - 1)
        : result.polys;
      const snappedPolys = cfg.furtherConstraints && cfg.snapAngles.length >= 2
        ? orthogonalizePolygons(_snappedLive, cfg.snapAngles) : _snappedLive;
      const snappedPolyFills = cfg.fillMode === 'graph' && cfg.fillOpacity > 0
        ? computePolyFills(result.polys, cfg.nColors, cfg.graphColors)
        : undefined;
      renderVoronoi(ctx, snappedPolys, w, h, {
        bgColor:                cfg.bgColor,
        strokeColor:            cfg.strokeColor,
        strokeWidth:            cfg.strokeWidth,
        fillColor:              cfg.fillColor,
        fillOpacity:            cfg.fillOpacity,
        filletRadius:           cfg.filletRadius,
        showSeeds:              !hasCustom && (cfg.showSeeds || pm || ndm),
        showVertices:           false,
        polyFills:              snappedPolyFills,
        seeds:                  scaledSeeds,
        complementaryIncrement: cfg.fillMode === 'depth',
        hueShiftPerLevel:       cfg.hueShiftPerLevel,
        polyDepths:             raw.polyDepths,
        allDepthPolys:          result.allDepthPolys,
      });
      // Draw vertices manually so we can use vertexSize / vertexColor.
      if (cfg.showVertices) {
        const vr = Math.max(0.5, cfg.vertexSize);
        ctx.fillStyle = cfg.vertexColor;
        for (const poly of snappedPolys) {
          for (const [px, py] of poly) {
            ctx.beginPath();
            ctx.arc(px, py, vr, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      setPolyCount(result.polys.length);
    }

    // Custom seed dots drawn manually — larger, numbered, colour-coded by mode.
    if (hasCustom && editableSeeds.length > 0) {
      // Use a touch-friendly radius regardless of stroke width.
      const dotR = Math.max(8, cfg.strokeWidth * 2.2 + 4);
      ctx.textAlign    = 'center';
      ctx.textBaseline = 'middle';
      ctx.font         = `bold ${Math.round(dotR * 1.1)}px sans-serif`;

      for (let i = 0; i < editableSeeds.length; i++) {
        const [sx, sy] = editableSeeds[i];
        // Red in remove mode, amber otherwise.
        ctx.fillStyle = rm ? 'rgba(239,68,68,0.85)' : '#fbbf24';
        ctx.beginPath();
        ctx.arc(sx, sy, dotR, 0, Math.PI * 2);
        ctx.fill();
        // Number label.
        ctx.fillStyle = rm ? '#fff' : '#000';
        ctx.fillText(String(i + 1), sx, sy);
      }

      // Selection ring (white halo around the last-tapped seed).
      if (!rm && selectedIdx !== null && editableSeeds[selectedIdx]) {
        const [sx, sy] = editableSeeds[selectedIdx];
        ctx.beginPath();
        ctx.arc(sx, sy, dotR + 4, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.lineWidth   = 2.5;
        ctx.stroke();
      }
    }

    // Place-mode crosshair guide at canvas centre.
    if (pm) {
      const mx = w / 2, my = h / 2;
      ctx.strokeStyle = 'rgba(251,191,36,0.25)';
      ctx.lineWidth   = 1;
      ctx.setLineDash([6, 6]);
      ctx.beginPath(); ctx.moveTo(mx, 0); ctx.lineTo(mx, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, my); ctx.lineTo(w, my); ctx.stroke();
      ctx.setLineDash([]);
    }

  }, []);

  // ── Clear selection only when auto-seed parameters change (no custom seeds) ─
  // IMPORTANT: do NOT include customSeeds in the key. When the user places a new
  // seed, updateSetting('customSeeds', next) triggers this effect; if customSeeds
  // were in the key we would call setSelectedSeedIndex(null) and immediately undo
  // the setSelectedSeedIndex(next.length - 1) set by the place-mode tap handler.
  const prevAutoSeedKeyRef = useRef('');
  useEffect(() => {
    if (settings.customSeeds !== null) return; // custom mode: selection managed by actions
    const key = `${settings.nSeeds}|${settings.randomSeed}`;
    if (key !== prevAutoSeedKeyRef.current) {
      prevAutoSeedKeyRef.current = key;
      setSelectedSeedIndex(null);
    }
  }, [settings]);

  // ── Recompute whenever relevant state changes ──────────────────────────────
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setComputing(true);
    const t = setTimeout(() => {
      compute(settings, canvas, selectedSeedIndex, placeMode, removeMode, settings.showToroidEdges);
      setComputing(false);
    }, 16);
    return () => clearTimeout(t);
  }, [settings, selectedSeedIndex, placeMode, removeMode, compute]);

  // ── Fit canvas to window ───────────────────────────────────────────────────
  useEffect(() => {
    const fit = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = window.devicePixelRatio || 1;
      const w = window.innerWidth, h = window.innerHeight;
      canvas.width  = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width  = `${w}px`;
      canvas.style.height = `${h}px`;
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      setSettings(prev => ({ ...prev }));
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  // ESC closes panel, exits place/remove mode, cancels drag.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Cancel drag-in-progress: restore original position.
      const drag = dragStateRef.current;
      if (drag) {
        const restored = drag.tempDomainSeeds.map((p, i) =>
          i === drag.seedIdx ? drag.originDomain : p,
        );
        dragStateRef.current = null;
        potentialDragRef.current = null;
        setIsDragging(false);
        updateSetting('customSeeds', restored);
        return;
      }
      potentialDragRef.current = null;
      setPanelOpen(false);
      setPlaceMode(false);
      setRemoveMode(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [updateSetting]);

  // ── Canvas interaction handlers ────────────────────────────────────────────
  const handleCanvasMouseDown = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if ((e.target as HTMLElement).closest('[data-panel]')) return;
    if (e.button !== 0) return;

    const now   = Date.now();
    const delta = now - lastTapRef.current;
    lastTapRef.current = now;

    if (delta < 350) {
      // Double-tap → toggle panel, cancel all modes.
      if (tapTimerRef.current) { clearTimeout(tapTimerRef.current); tapTimerRef.current = null; }
      potentialDragRef.current = null;
      dragStateRef.current     = null;
      setIsDragging(false);
      setPlaceMode(false);
      setRemoveMode(false);
      setPanelOpen(p => !p);
      return;
    }

    const rect = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect();
    const cx   = e.clientX - rect.left;
    const cy   = e.clientY - rect.top;

    if (placeMode) {
      // Schedule seed placement — stays in place mode after each tap.
      if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
      tapTimerRef.current = setTimeout(() => {
        tapTimerRef.current = null;
        const cfg = settingsRef.current;
        const ys  = yScaleRef.current;
        // On the very first custom seed, inherit the current auto layout so
        // the pattern doesn't dramatically change when switching to custom mode.
        let prev: Point[];
        if (cfg.customSeeds === null) {
          prev = scaledSeedsRef.current.map(([sx, sy]) => [sx, sy / ys] as Point);
        } else {
          prev = cfg.customSeeds;
        }
        const next = [...prev, [cx, cy / ys] as Point];
        updateSetting('customSeeds', next);
        // Do NOT exit place mode — let user keep tapping to add more seeds.
      }, 200);
      return;
    }

    if (removeMode) {
      // Tap nearest custom seed to remove it immediately, then exit remove mode.
      if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
      tapTimerRef.current = setTimeout(() => {
        tapTimerRef.current = null;
        const seeds = scaledSeedsRef.current;
        const cfg   = settingsRef.current;
        if (!cfg.customSeeds || seeds.length === 0) return;
        let minDist = Infinity, minIdx = -1;
        for (let i = 0; i < seeds.length; i++) {
          const d = Math.hypot(seeds[i][0] - cx, seeds[i][1] - cy);
          if (d < minDist) { minDist = d; minIdx = i; }
        }
        if (minDist <= 40 && minIdx < cfg.customSeeds.length) {
          const next = cfg.customSeeds.filter((_, i) => i !== minIdx);
          updateSetting('customSeeds', next.length >= 1 ? next : null);
          setSelectedSeedIndex(null);
          // Stay in remove mode so user can keep tapping to remove seeds.
          // Auto-exit only when no seeds remain.
          if (next.length === 0) setRemoveMode(false);
        }
      }, 200);
      return;
    }

    // Normal mode — check if pressing near a custom seed dot (drag target).
    const cfg = settingsRef.current;
    if (cfg.customSeeds && cfg.customSeeds.length > 0) {
      const seeds = scaledSeedsRef.current;
      let minDist = Infinity, minIdx = -1;
      for (let i = 0; i < seeds.length; i++) {
        const d = Math.hypot(seeds[i][0] - cx, seeds[i][1] - cy);
        if (d < minDist) { minDist = d; minIdx = i; }
      }
      if (minDist <= 20 && minIdx < cfg.customSeeds.length) {
        // Close enough to start a potential drag. Clear any pending tap timer.
        if (tapTimerRef.current) { clearTimeout(tapTimerRef.current); tapTimerRef.current = null; }
        potentialDragRef.current = {
          seedIdx:      minIdx,
          startX:       cx,
          startY:       cy,
          originDomain: [...cfg.customSeeds[minIdx]] as Point,
        };
        return;
      }
    }

    // Normal mode: tap elsewhere to select nearest visible seed (or deselect).
    const seedsVisible = cfg.showSeeds || cfg.customSeeds !== null;
    if (!seedsVisible) return;

    if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
    tapTimerRef.current = setTimeout(() => {
      tapTimerRef.current = null;
      const seeds = scaledSeedsRef.current;
      if (seeds.length === 0) return;
      let minDist = Infinity, minIdx = -1;
      for (let i = 0; i < seeds.length; i++) {
        const d = Math.hypot(seeds[i][0] - cx, seeds[i][1] - cy);
        if (d < minDist) { minDist = d; minIdx = i; }
      }
      if (minDist <= 32) {
        setSelectedSeedIndex(prev => (prev === minIdx ? null : minIdx));
      } else {
        setSelectedSeedIndex(null);
      }
    }, 200);
  }, [placeMode, removeMode, updateSetting]);

  const handleCanvasMouseMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;

    // Check if a potential drag should become a real drag.
    const pd = potentialDragRef.current;
    if (pd && !dragStateRef.current) {
      if (Math.hypot(cx - pd.startX, cy - pd.startY) > 4) {
        // Movement threshold crossed — start actual drag.
        const cfg = settingsRef.current;
        if (cfg.customSeeds) {
          dragStateRef.current = {
            seedIdx:       pd.seedIdx,
            originDomain:  pd.originDomain,
            tempDomainSeeds: cfg.customSeeds.map(p => [...p] as Point),
          };
          potentialDragRef.current = null;
          setIsDragging(true);
          setSelectedSeedIndex(pd.seedIdx);
        }
      }
    }

    // Live-update position during drag.
    const drag = dragStateRef.current;
    if (!drag) return;
    const ys = yScaleRef.current;
    drag.tempDomainSeeds = drag.tempDomainSeeds.map((p, i) =>
      i === drag.seedIdx ? [cx, cy / ys] as Point : p,
    );
    // Render directly (no setState) to avoid re-renders on every frame.
    const cfg = { ...settingsRef.current, customSeeds: drag.tempDomainSeeds };
    compute(cfg, canvas, drag.seedIdx, false, false, settingsRef.current.showToroidEdges);
  }, [compute]);

  const handleCanvasMouseUp = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;

    // Potential drag that never exceeded movement threshold → treat as tap-to-select.
    const pd = potentialDragRef.current;
    if (pd) {
      potentialDragRef.current = null;
      if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
      tapTimerRef.current = setTimeout(() => {
        tapTimerRef.current = null;
        setSelectedSeedIndex(prev => (prev === pd.seedIdx ? null : pd.seedIdx));
      }, 200);
      return;
    }

    // Actual drag committed — write to settings (triggers localStorage + re-render).
    const drag = dragStateRef.current;
    if (drag) {
      dragStateRef.current = null;
      setIsDragging(false);
      updateSetting('customSeeds', drag.tempDomainSeeds);
    }
  }, [updateSetting]);

  // Commit drag if cursor leaves the canvas.
  const handleCanvasMouseLeave = useCallback(() => {
    potentialDragRef.current = null;
    const drag = dragStateRef.current;
    if (drag) {
      dragStateRef.current = null;
      setIsDragging(false);
      updateSetting('customSeeds', drag.tempDomainSeeds);
    }
  }, [updateSetting]);

  // ── Export ─────────────────────────────────────────────────────────────────
  const handleExport = useCallback(async () => {
    if (exportingRef.current) return;
    exportingRef.current = true;
    try {
      const dpr     = Math.min(window.devicePixelRatio || 1, 3);
      const sw      = window.innerWidth  * dpr;
      const sh      = window.innerHeight * dpr;
      const maxPx   = 16_000_000;
      const maxSide = 16_384;
      const aScale  = Math.min(1, Math.sqrt(maxPx / (sw * sh)));
      const ew      = Math.min(maxSide, Math.round(sw * aScale));
      const eh      = Math.min(maxSide, Math.round(sh * aScale));

      const offscreen    = document.createElement('canvas');
      offscreen.width    = ew;
      offscreen.height   = eh;
      const ctx          = offscreen.getContext('2d')!;
      const domainW      = ew;
      const domainH      = Math.max(10, ew / s.widthHeightRatio);
      const yScale       = eh / domainH;
      const strokeScale  = ew / window.innerWidth;

      const rng = makePrng(s.randomSeed);
      const scaledCustomSeeds = s.customSeeds && s.customSeeds.length >= 2
        ? s.customSeeds.map(([x, y]) => [x * strokeScale, y * strokeScale] as Point)
        : undefined;

      if (s.showToroidEdges) {
        // ── Toroid export: mirrors compute()'s toroid rendering path exactly ──
        const raw = buildRecursiveVoronoiUnclipped(
          strategy, domainW, domainH,
          s.nSeeds, s.depth, s.subSeeds,
          rng, s.biasStrength, s.biasAngles,
          s.snapAngles, s.snapRigidity, scaledCustomSeeds,
        );
        // Scale y into canvas coords (x is already px since domainW = ew).
        const preSnapUnclippedExp = raw.polys.map(
          poly => poly.map(([px, py]) => [px, py * yScale] as Point),
        );
        let unclippedPolys = preSnapUnclippedExp;
        if (s.snapPasses > 1 && s.snapAngles.length > 0)
          unclippedPolys = snapPolygons(unclippedPolys, s.snapAngles, 1.0, s.snapPasses - 1);
        if (s.furtherConstraints && s.snapAngles.length >= 2)
          unclippedPolys = orthogonalizePolygons(unclippedPolys, s.snapAngles);
        const filletR    = s.filletRadius * strokeScale;
        const offsets: [number, number][] = [
          [-ew, -eh], [0, -eh], [ew, -eh],
          [-ew,   0], [0,   0], [ew,   0],
          [-ew,  eh], [0,  eh], [ew,  eh],
        ];

        ctx.fillStyle = s.bgColor;
        ctx.fillRect(0, 0, ew, eh);

        const useDepthColorsExport = s.fillMode === 'depth' && raw.allDepthPolys.length > 0;
        const graphFillsExport = s.fillMode === 'graph' && s.fillOpacity > 0
          ? computePolyFills(preSnapUnclippedExp, s.nColors, s.graphColors)
          : null;

        const scaledAllDepthPolysExport: Point[][][] = useDepthColorsExport
          ? (Math.abs(yScale - 1) < 1e-6
              ? raw.allDepthPolys
              : raw.allDepthPolys.map(level =>
                  level.map(poly => poly.map(([px, py]) => [px, py * yScale] as Point))))
          : [];

        if (s.fillOpacity > 0) {
          ctx.globalAlpha = s.fillOpacity;
          if (graphFillsExport) {
            for (const [tx, ty] of offsets) {
              ctx.save(); ctx.translate(tx, ty);
              for (let pi = 0; pi < unclippedPolys.length; pi++) {
                ctx.fillStyle = graphFillsExport[pi];
                traceFilletPolyLocal(ctx, unclippedPolys[pi], filletR);
                ctx.fill();
              }
              ctx.restore();
            }
          } else if (useDepthColorsExport) {
            for (let d = scaledAllDepthPolysExport.length - 1; d >= 0; d--) {
              ctx.fillStyle = shiftHueTowardComplement(s.fillColor, d, s.hueShiftPerLevel);
              for (const [tx, ty] of offsets) {
                ctx.save(); ctx.translate(tx, ty);
                for (const poly of scaledAllDepthPolysExport[d]) { traceFilletPolyLocal(ctx, poly, filletR); ctx.fill(); }
                ctx.restore();
              }
            }
          } else {
            ctx.fillStyle = s.fillColor;
            for (const [tx, ty] of offsets) {
              ctx.save();
              ctx.translate(tx, ty);
              for (const poly of unclippedPolys) { traceFilletPolyLocal(ctx, poly, filletR); ctx.fill(); }
              ctx.restore();
            }
          }
          ctx.globalAlpha = 1;
        }

        if (s.strokeWidth > 0) {
          ctx.lineWidth = s.strokeWidth * strokeScale;
          ctx.lineJoin  = 'round';
          if (useDepthColorsExport) {
            for (let d = scaledAllDepthPolysExport.length - 1; d >= 0; d--) {
              ctx.strokeStyle = shiftHueTowardComplement(s.strokeColor, d, s.hueShiftPerLevel);
              for (const [tx, ty] of offsets) {
                ctx.save(); ctx.translate(tx, ty);
                for (const poly of scaledAllDepthPolysExport[d]) { traceFilletPolyLocal(ctx, poly, filletR); ctx.stroke(); }
                ctx.restore();
              }
            }
          } else {
            ctx.strokeStyle = s.strokeColor;
            for (const [tx, ty] of offsets) {
              ctx.save();
              ctx.translate(tx, ty);
              for (const poly of unclippedPolys) { traceFilletPolyLocal(ctx, poly, filletR); ctx.stroke(); }
              ctx.restore();
            }
          }
        }

        // Vertex dots on export — scaled by strokeScale so they look the same
        // size as on the live canvas regardless of export resolution.
        if (s.showVertices && unclippedPolys.length > 0) {
          const vr = Math.max(0.5, s.vertexSize * strokeScale);
          ctx.fillStyle = s.vertexColor;
          for (const [tx, ty] of offsets) {
            ctx.save();
            ctx.translate(tx, ty);
            for (const poly of unclippedPolys) {
              for (const [px, py] of poly) {
                ctx.beginPath();
                ctx.arc(px, py, vr, 0, Math.PI * 2);
                ctx.fill();
              }
            }
            ctx.restore();
          }
        }
      } else {
        // ── Normal export: clipped polys via renderVoronoi ────────────────────
        const raw = buildRecursiveVoronoi(
          strategy, domainW, domainH,
          s.nSeeds, s.depth, s.subSeeds,
          rng, s.biasStrength, s.biasAngles,
          s.snapAngles, s.snapRigidity, scaledCustomSeeds,
        );
        const result = scaleResult(raw, yScale);
        const _snappedExp = s.snapPasses > 1 && s.snapAngles.length > 0
          ? snapPolygons(result.polys, s.snapAngles, 1.0, s.snapPasses - 1)
          : result.polys;
        const snappedPolysExp = s.furtherConstraints && s.snapAngles.length >= 2
          ? orthogonalizePolygons(_snappedExp, s.snapAngles) : _snappedExp;
        renderVoronoi(ctx, snappedPolysExp, ew, eh, {
          bgColor:                s.bgColor,
          strokeColor:            s.strokeColor,
          strokeWidth:            s.strokeWidth  * strokeScale,
          fillColor:              s.fillColor,
          fillOpacity:            s.fillOpacity,
          filletRadius:           s.filletRadius * strokeScale,
          showSeeds:              false,
          showVertices:           false,
          seeds:                  result.seeds,
          complementaryIncrement: s.fillMode === 'depth',
          hueShiftPerLevel:       s.hueShiftPerLevel,
          polyDepths:             raw.polyDepths,
          allDepthPolys:          result.allDepthPolys,
          polyFills:              s.fillMode === 'graph' && s.fillOpacity > 0
            ? computePolyFills(result.polys, s.nColors, s.graphColors)
            : undefined,
        });
        // Draw vertex dots manually so vertexSize / vertexColor are respected.
        if (s.showVertices) {
          const vr = Math.max(0.5, s.vertexSize * strokeScale);
          ctx.fillStyle = s.vertexColor;
          for (const poly of snappedPolysExp) {
            for (const [px, py] of poly) {
              ctx.beginPath();
              ctx.arc(px, py, vr, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
      }

      await saveCanvasAs(offscreen, 'Voronoi Tiler', `voronoi-tiler-${Date.now()}.jpg`);
    } finally {
      exportingRef.current = false;
    }
  }, [s]);

  // ── Toroid Preview export ─────────────────────────────────────────────────
  const handlePreviewExport = useCallback(async () => {
    const pc = previewCanvasRef.current;
    if (!pc) return;
    await saveCanvasAs(pc, 'Voronoi Tiler 3×3', `voronoi-tiled-3x3-${Date.now()}.jpg`);
  }, []);

  // ── Render 3×3 preview when overlay opens ────────────────────────────────
  useEffect(() => {
    if (!showPreview) return;
    const pc = previewCanvasRef.current;
    if (!pc) return;

    // Render the normal tile to an offscreen canvas at current settings.
    const sw = window.innerWidth;
    const sh = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const tw = Math.round(sw * dpr);
    const th = Math.round(sh * dpr);

    const tile = document.createElement('canvas');
    tile.width  = tw;
    tile.height = th;
    const tCtx = tile.getContext('2d')!;
    tCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const domainW = sw;
    const domainH = Math.max(10, sw / s.widthHeightRatio);
    const yScale  = sh / domainH;
    const rng = makePrng(s.randomSeed);
    const customSeedsArg = s.customSeeds && s.customSeeds.length >= 2 ? s.customSeeds : undefined;

    if (s.showToroidEdges) {
      // ── Toroid preview: mirrors the main canvas toroid rendering path ────────
      const raw = buildRecursiveVoronoiUnclipped(
        strategy, domainW, domainH,
        s.nSeeds, s.depth, s.subSeeds,
        rng, s.biasStrength, s.biasAngles,
        s.snapAngles, s.snapRigidity, customSeedsArg,
      );
      const preSnapUnclippedPrev = raw.polys.map(
        poly => poly.map(([px, py]) => [px, py * yScale] as Point),
      );
      let unclippedPolys = preSnapUnclippedPrev;
      if (s.snapPasses > 1 && s.snapAngles.length > 0)
        unclippedPolys = snapPolygons(unclippedPolys, s.snapAngles, 1.0, s.snapPasses - 1);
      if (s.furtherConstraints && s.snapAngles.length >= 2)
        unclippedPolys = orthogonalizePolygons(unclippedPolys, s.snapAngles);
      const offsets: [number, number][] = [
        [-sw, -sh], [0, -sh], [sw, -sh],
        [-sw,   0], [0,   0], [sw,   0],
        [-sw,  sh], [0,  sh], [sw,  sh],
      ];

      tCtx.fillStyle = s.bgColor;
      tCtx.fillRect(0, 0, sw, sh);

      const useDepthColorsPreview = s.fillMode === 'depth' && raw.allDepthPolys.length > 0;
      const graphFillsPreview = s.fillMode === 'graph' && s.fillOpacity > 0
        ? computePolyFills(preSnapUnclippedPrev, s.nColors, s.graphColors)
        : null;

      const scaledAllDepthPolysPreview: Point[][][] = useDepthColorsPreview
        ? (Math.abs(yScale - 1) < 1e-6
            ? raw.allDepthPolys
            : raw.allDepthPolys.map(level =>
                level.map(poly => poly.map(([px, py]) => [px, py * yScale] as Point))))
        : [];

      if (s.fillOpacity > 0) {
        tCtx.globalAlpha = s.fillOpacity;
        if (graphFillsPreview) {
          for (const [tx, ty] of offsets) {
            tCtx.save(); tCtx.translate(tx, ty);
            for (let pi = 0; pi < unclippedPolys.length; pi++) {
              tCtx.fillStyle = graphFillsPreview[pi];
              traceFilletPolyLocal(tCtx, unclippedPolys[pi], s.filletRadius);
              tCtx.fill();
            }
            tCtx.restore();
          }
        } else if (useDepthColorsPreview) {
          for (let d = scaledAllDepthPolysPreview.length - 1; d >= 0; d--) {
            tCtx.fillStyle = shiftHueTowardComplement(s.fillColor, d, s.hueShiftPerLevel);
            for (const [tx, ty] of offsets) {
              tCtx.save(); tCtx.translate(tx, ty);
              for (const poly of scaledAllDepthPolysPreview[d]) { traceFilletPolyLocal(tCtx, poly, s.filletRadius); tCtx.fill(); }
              tCtx.restore();
            }
          }
        } else {
          tCtx.fillStyle = s.fillColor;
          for (const [tx, ty] of offsets) {
            tCtx.save();
            tCtx.translate(tx, ty);
            for (const poly of unclippedPolys) { traceFilletPolyLocal(tCtx, poly, s.filletRadius); tCtx.fill(); }
            tCtx.restore();
          }
        }
        tCtx.globalAlpha = 1;
      }

      if (s.strokeWidth > 0) {
        tCtx.lineWidth = s.strokeWidth;
        tCtx.lineJoin  = 'round';
        if (useDepthColorsPreview) {
          for (let d = scaledAllDepthPolysPreview.length - 1; d >= 0; d--) {
            tCtx.strokeStyle = shiftHueTowardComplement(s.strokeColor, d, s.hueShiftPerLevel);
            for (const [tx, ty] of offsets) {
              tCtx.save(); tCtx.translate(tx, ty);
              for (const poly of scaledAllDepthPolysPreview[d]) { traceFilletPolyLocal(tCtx, poly, s.filletRadius); tCtx.stroke(); }
              tCtx.restore();
            }
          }
        } else {
          tCtx.strokeStyle = s.strokeColor;
          for (const [tx, ty] of offsets) {
            tCtx.save();
            tCtx.translate(tx, ty);
            for (const poly of unclippedPolys) { traceFilletPolyLocal(tCtx, poly, s.filletRadius); tCtx.stroke(); }
            tCtx.restore();
          }
        }
      }
    } else {
      // ── Normal preview: clipped polys via renderVoronoi ─────────────────────
      const raw = buildRecursiveVoronoi(
        strategy, domainW, domainH,
        s.nSeeds, s.depth, s.subSeeds,
        rng, s.biasStrength, s.biasAngles,
        s.snapAngles, s.snapRigidity, customSeedsArg,
      );
      const result = scaleResult(raw, yScale);
      const _snappedPrev = s.snapPasses > 1 && s.snapAngles.length > 0
        ? snapPolygons(result.polys, s.snapAngles, 1.0, s.snapPasses - 1)
        : result.polys;
      const snappedPolysPrev = s.furtherConstraints && s.snapAngles.length >= 2
        ? orthogonalizePolygons(_snappedPrev, s.snapAngles) : _snappedPrev;
      renderVoronoi(tCtx, snappedPolysPrev, sw, sh, {
        bgColor:                s.bgColor,
        strokeColor:            s.strokeColor,
        strokeWidth:            s.strokeWidth,
        fillColor:              s.fillColor,
        fillOpacity:            s.fillOpacity,
        filletRadius:           s.filletRadius,
        showSeeds:              false,
        showVertices:           false,
        seeds:                  result.seeds,
        complementaryIncrement: s.fillMode === 'depth',
        hueShiftPerLevel:       s.hueShiftPerLevel,
        polyDepths:             raw.polyDepths,
        allDepthPolys:          result.allDepthPolys,
        polyFills:              s.fillMode === 'graph' && s.fillOpacity > 0
          ? computePolyFills(result.polys, s.nColors, s.graphColors)
          : undefined,
      });
    }

    // Scale to fit 3×3 grid on screen.
    const scale  = Math.min(window.innerWidth / (3 * sw), window.innerHeight / (3 * sh));
    const cellW  = Math.round(sw * scale);
    const cellH  = Math.round(sh * scale);
    pc.width  = cellW * 3;
    pc.height = cellH * 3;
    const pCtx = pc.getContext('2d')!;

    // Draw tile 9 times.
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        pCtx.drawImage(tile, col * cellW, row * cellH, cellW, cellH);
      }
    }

    // Thin grid lines between tiles (1px at 25% opacity).
    pCtx.strokeStyle = s.strokeColor + '40'; // ~25% alpha
    pCtx.lineWidth   = 1;
    for (let i = 1; i < 3; i++) {
      pCtx.beginPath(); pCtx.moveTo(cellW * i, 0); pCtx.lineTo(cellW * i, cellH * 3); pCtx.stroke();
      pCtx.beginPath(); pCtx.moveTo(0, cellH * i); pCtx.lineTo(cellW * 3, cellH * i); pCtx.stroke();
    }
  }, [showPreview, s]);

  // ── UI helpers ────────────────────────────────────────────────────────────
  const Slider = ({
    label, value, min, max, step, display, testid, onChange,
  }: {
    label: string; value: number; min: number; max: number; step: number;
    display?: string | number; testid: string; onChange: (v: number) => void;
  }) => (
    <div style={{ marginBottom: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
        <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)' }}>{label}</span>
        <span style={{ fontSize: 11, fontFamily: 'monospace', color: 'rgba(255,220,120,0.85)' }}>
          {display ?? value}
        </span>
      </div>
      <input
        data-testid={testid}
        type="range" min={min} max={max} step={step} value={value}
        onChange={e => onChange(Number(e.target.value))}
        style={{ width: '100%', accentColor: '#d97706' }}
      />
    </div>
  );

  const Toggle = ({ label, value, testid, onChange }: {
    label: string; value: boolean; testid: string; onChange: (v: boolean) => void;
  }) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
      <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)' }}>{label}</span>
      <button
        data-testid={testid}
        onClick={() => onChange(!value)}
        style={{
          padding: '2px 12px', borderRadius: 10, border: 'none', cursor: 'pointer', fontSize: 11,
          background: value ? 'rgba(217,119,6,0.3)' : 'rgba(255,255,255,0.07)',
          color:      value ? '#fbbf24'              : 'rgba(255,255,255,0.35)',
        }}
      >
        {value ? 'ON' : 'OFF'}
      </button>
    </div>
  );

  const SecHead = ({ label }: { label: string }) => (
    <div style={{
      fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase',
      color: 'rgba(255,180,60,0.4)', marginBottom: 10, marginTop: 18,
    }}>
      {label}
    </div>
  );

  // Seed context for rendering decisions.
  const hasCustomSeeds  = s.customSeeds !== null;
  const customSeedCount = s.customSeeds ? s.customSeeds.length : 0;
  const seedsVisible    = s.showSeeds || hasCustomSeeds;
  const canRemove       = hasCustomSeeds;

  // Shared seed-action button style factory.
  const seedBtn = (active: boolean, disabled: boolean): React.CSSProperties => ({
    flex: 1, padding: '8px 6px', borderRadius: 6, border: 'none',
    cursor: disabled ? 'default' : 'pointer', fontSize: 11,
    background: active   ? 'rgba(217,119,6,0.3)'
               : disabled ? 'rgba(255,255,255,0.04)'
               :            'rgba(255,255,255,0.1)',
    color: active   ? '#fbbf24'
          : disabled ? 'rgba(255,255,255,0.2)'
          :            'rgba(255,255,255,0.6)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5,
  });

  // ─────────────────────────────────────────────────────────────────────────
  return (
    <div style={{ position: 'fixed', inset: 0, background: s.bgColor, overflow: 'hidden' }}>
      <canvas
        ref={canvasRef}
        data-testid="canvas-voronoi"
        onMouseDown={handleCanvasMouseDown}
        onMouseMove={handleCanvasMouseMove}
        onMouseUp={handleCanvasMouseUp}
        onMouseLeave={handleCanvasMouseLeave}
        style={{
          display: 'block', position: 'absolute', inset: 0,
          cursor: placeMode ? 'crosshair'
                : removeMode ? 'pointer'
                : isDragging ? 'grabbing'
                : s.nodalDrawingMode ? 'crosshair'
                : 'default',
        }}
      />

      {/* Top-left nav */}
      <div style={{ position: 'fixed', top: 12, left: 12, display: 'flex', gap: 8, zIndex: 20 }}>
        <Link href="/" onClick={e => e.stopPropagation()}>
          <button
            data-testid="button-home"
            style={{
              display: 'flex', alignItems: 'center', gap: 5,
              background: 'rgba(6,4,12,0.7)', border: '1px solid rgba(217,119,6,0.3)',
              borderRadius: 6, padding: '6px 10px', color: 'rgba(255,220,120,0.8)',
              fontSize: 12, cursor: 'pointer', backdropFilter: 'blur(8px)',
            }}
          >
            <Home size={13} /> Home
          </button>
        </Link>
      </div>

      {/* Top-right toolbar */}
      <div style={{ position: 'fixed', top: 12, right: 12, display: 'flex', gap: 8, zIndex: 20 }}>
        <button
          data-testid="button-regenerate"
          onClick={e => {
            e.stopPropagation();
            setSettings(prev => {
              const next = { ...prev, randomSeed: Math.floor(Math.random() * 999999) };
              saveSettings(next);
              return next;
            });
          }}
          title="Regenerate (new seed)"
          style={{
            display: 'flex', alignItems: 'center', gap: 5,
            background: 'rgba(6,4,12,0.7)', border: '1px solid rgba(217,119,6,0.3)',
            borderRadius: 6, padding: '6px 10px', color: 'rgba(255,220,120,0.8)',
            fontSize: 12, cursor: 'pointer', backdropFilter: 'blur(8px)',
          }}
        >
          <RefreshCw size={13} />
        </button>
        <button
          data-testid="button-open-panel"
          onClick={e => { e.stopPropagation(); setPanelOpen(p => !p); }}
          title="Controls"
          style={{
            display: 'flex', alignItems: 'center', gap: 5,
            background: panelOpen ? 'rgba(217,119,6,0.25)' : 'rgba(6,4,12,0.7)',
            border: `1px solid ${panelOpen ? 'rgba(217,119,6,0.6)' : 'rgba(217,119,6,0.3)'}`,
            borderRadius: 6, padding: '6px 10px', color: 'rgba(255,220,120,0.8)',
            fontSize: 12, cursor: 'pointer', backdropFilter: 'blur(8px)',
          }}
        >
          <SlidersHorizontal size={13} /> Controls
        </button>
        <button
          data-testid="button-export"
          onClick={e => { e.stopPropagation(); handleExport(); }}
          style={{
            display: 'flex', alignItems: 'center', gap: 5,
            background: 'rgba(6,4,12,0.7)', border: '1px solid rgba(217,119,6,0.3)',
            borderRadius: 6, padding: '6px 10px', color: 'rgba(255,220,120,0.8)',
            fontSize: 12, cursor: 'pointer', backdropFilter: 'blur(8px)',
          }}
        >
          <Share2 size={13} /> Save
        </button>
      </div>

      {/* Computing indicator */}
      {computing && (
        <div style={{
          position: 'fixed', bottom: 16, left: '50%', transform: 'translateX(-50%)',
          background: 'rgba(6,4,12,0.85)', border: '1px solid rgba(217,119,6,0.3)',
          borderRadius: 20, padding: '5px 16px',
          fontSize: 11, color: 'rgba(255,180,60,0.7)',
          backdropFilter: 'blur(8px)', zIndex: 15,
        }}>
          Computing…
        </div>
      )}

      {/* Seed action bar — always visible when panel is closed */}
      {!panelOpen && (
        <div
          data-testid="seed-action-bar"
          onClick={e => e.stopPropagation()}
          onMouseDown={e => e.stopPropagation()}
          style={{
            position: 'fixed', bottom: 20, left: '50%', transform: 'translateX(-50%)',
            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8,
            zIndex: 15,
          }}
        >
          {/* Nodal Drawing Mode toggle — always visible */}
          <button
            data-testid="button-nodal-drawing-mode"
            onClick={() => {
              const next = !s.nodalDrawingMode;
              updateSetting('nodalDrawingMode', next);
              // Exiting drawing mode: also exit any active sub-mode
              if (!next) { setPlaceMode(false); setRemoveMode(false); }
            }}
            style={{
              padding: '7px 18px', borderRadius: 20, border: 'none',
              cursor: 'pointer', fontSize: 12, fontWeight: 600, letterSpacing: '0.04em',
              background: s.nodalDrawingMode ? 'rgba(217,119,6,0.4)' : 'rgba(255,255,255,0.08)',
              color:      s.nodalDrawingMode ? '#fbbf24'            : 'rgba(255,255,255,0.45)',
              backdropFilter: 'blur(10px)',
              display: 'flex', alignItems: 'center', gap: 7,
            }}
          >
            <span style={{
              display: 'inline-block', width: 8, height: 8, borderRadius: '50%',
              background: s.nodalDrawingMode ? '#fbbf24' : 'rgba(255,255,255,0.25)',
            }} />
            Nodal Drawing Mode {s.nodalDrawingMode ? 'ON' : 'OFF'}
          </button>

          {/* Three action buttons — always rendered, disabled when drawing mode is off */}
          <div style={{ display: 'flex', gap: 8, backdropFilter: 'blur(10px)' }}>
            {/* Add Points */}
            <button
              data-testid="button-add-seed"
              disabled={!s.nodalDrawingMode}
              onClick={() => {
                if (!s.nodalDrawingMode) return;
                if (!placeMode) { setSelectedSeedIndex(null); setRemoveMode(false); }
                setPlaceMode(pm => !pm);
              }}
              style={seedBtn(placeMode && s.nodalDrawingMode, !s.nodalDrawingMode)}
            >
              {placeMode && s.nodalDrawingMode
                ? <><X size={12} /> Stop adding</>
                : <><Plus size={12} /> Add Points</>
              }
            </button>

            {/* Clear Point — sticky remove mode */}
            <button
              data-testid="button-remove-seed"
              disabled={!s.nodalDrawingMode || !canRemove}
              onClick={s.nodalDrawingMode && canRemove
                ? () => { setRemoveMode(rm => !rm); setPlaceMode(false); }
                : undefined}
              style={seedBtn(removeMode && s.nodalDrawingMode, !s.nodalDrawingMode || !canRemove)}
              title={!s.nodalDrawingMode ? 'Enable Nodal Drawing Mode first'
                    : canRemove ? 'Tap a seed dot on the canvas to remove it'
                    : 'No custom seeds to remove'}
            >
              {removeMode && s.nodalDrawingMode
                ? <><X size={12} /> Stop removing</>
                : <><X size={12} /> Clear Point</>}
            </button>

            {/* Clear All */}
            <button
              data-testid="button-clear-all-seeds"
              disabled={!s.nodalDrawingMode}
              onClick={s.nodalDrawingMode ? clearAllSeeds : undefined}
              style={seedBtn(false, !s.nodalDrawingMode)}
              title={!s.nodalDrawingMode ? 'Enable Nodal Drawing Mode first' : 'Clear canvas — remove all seeds and lines'}
            >
              <Trash2 size={12} /> Clear All
            </button>
          </div>

          {/* Context hint text */}
          <div style={{
            fontSize: 10, color: 'rgba(255,180,60,0.5)',
            background: 'rgba(6,4,12,0.5)', borderRadius: 10, padding: '2px 10px',
            pointerEvents: 'none', whiteSpace: 'nowrap',
          }}>
            {!s.nodalDrawingMode
              ? 'Turn on Nodal Drawing Mode to place or remove seeds'
              : placeMode
                ? `Tap canvas to place seeds · ${customSeedCount} placed`
                : removeMode
                  ? `Tap a numbered dot to remove it · ${customSeedCount} remaining`
                  : isDragging
                    ? 'Drag to reposition · release to commit · ESC to cancel'
                    : hasCustomSeeds
                      ? `${customSeedCount} custom seed${customSeedCount !== 1 ? 's' : ''} · drag a dot to move it`
                      : 'Choose Add Points, Clear Point, or Clear All'
            }
          </div>
        </div>
      )}

      {/* Toroid Preview overlay — full-screen 3×3 tiling */}
      {showPreview && (
        <div
          data-testid="toroid-preview-overlay"
          onClick={() => setShowPreview(false)}
          style={{
            position: 'fixed', inset: 0, zIndex: 100,
            background: 'rgba(6,4,12,0.95)',
            display: 'flex', flexDirection: 'column',
            alignItems: 'center', justifyContent: 'center',
            backdropFilter: 'blur(4px)',
          }}
        >
          {/* Canvas — clicks on it stop propagation so only the backdrop closes */}
          <canvas
            ref={previewCanvasRef}
            data-testid="canvas-toroid-preview"
            onClick={e => e.stopPropagation()}
            style={{
              display: 'block',
              maxWidth: '100%', maxHeight: 'calc(100vh - 64px)',
              border: '1px solid rgba(217,119,6,0.25)', borderRadius: 4,
            }}
          />

          {/* Toolbar */}
          <div
            onClick={e => e.stopPropagation()}
            style={{
              position: 'fixed', top: 12, right: 12,
              display: 'flex', gap: 8, zIndex: 101,
            }}
          >
            <button
              data-testid="button-preview-save"
              onClick={handlePreviewExport}
              style={{
                display: 'flex', alignItems: 'center', gap: 5,
                background: 'rgba(217,119,6,0.3)', border: '1px solid rgba(217,119,6,0.5)',
                borderRadius: 6, padding: '6px 12px', color: '#fde68a',
                fontSize: 12, fontWeight: 600, cursor: 'pointer', backdropFilter: 'blur(8px)',
              }}
            >
              <Share2 size={13} /> Save 3×3
            </button>
            <button
              data-testid="button-preview-close"
              onClick={() => setShowPreview(false)}
              style={{
                display: 'flex', alignItems: 'center', gap: 5,
                background: 'rgba(6,4,12,0.8)', border: '1px solid rgba(217,119,6,0.3)',
                borderRadius: 6, padding: '6px 10px', color: 'rgba(255,220,120,0.8)',
                fontSize: 12, cursor: 'pointer', backdropFilter: 'blur(8px)',
              }}
            >
              <X size={13} /> Close
            </button>
          </div>

          {/* Label */}
          <div style={{
            position: 'fixed', bottom: 16, left: '50%', transform: 'translateX(-50%)',
            fontSize: 10, color: 'rgba(255,180,60,0.4)', pointerEvents: 'none',
          }}>
            3×3 tiling preview · tap anywhere to close
          </div>
        </div>
      )}

      {/* Cell count hint — shown when not in seed mode */}
      {!computing && polyCount > 0 && !panelOpen && !seedsVisible && !placeMode && (
        <div style={{
          position: 'fixed', bottom: 16, left: '50%', transform: 'translateX(-50%)',
          background: 'rgba(6,4,12,0.6)', borderRadius: 20, padding: '4px 12px',
          fontSize: 10, color: 'rgba(255,180,60,0.35)',
          backdropFilter: 'blur(4px)', zIndex: 10, pointerEvents: 'none',
        }}>
          {polyCount.toLocaleString()} cells · double-tap for controls · refresh to regenerate
        </div>
      )}

      {/* Control panel */}
      {panelOpen && (
        <div
          data-panel="true"
          data-testid="control-panel"
          onClick={e => e.stopPropagation()}
          onMouseDown={e => e.stopPropagation()}
          style={{
            position: 'fixed', top: 0, right: 0, bottom: 0, width: 280,
            background: 'rgba(6,4,12,0.97)',
            borderLeft: '1px solid rgba(217,119,6,0.18)',
            overflowY: 'auto', zIndex: 50,
            padding: '16px 16px 40px', boxSizing: 'border-box',
          }}
        >
          {/* Header */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: '#fde68a', letterSpacing: '0.06em' }}>
              VORONOI TILER
            </div>
            <button
              data-testid="button-panel-close"
              onClick={() => setPanelOpen(false)}
              style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.4)', cursor: 'pointer', padding: 4 }}
            >
              <ChevronLeft size={18} />
            </button>
          </div>
          <div style={{ fontSize: 10, color: 'rgba(255,180,60,0.35)', marginBottom: 2 }}>
            {polyCount.toLocaleString()} cells
          </div>

          {/* ── Seeds section ── */}
          <SecHead label="Seed Points" />

          {/* Status line */}
          <div style={{ fontSize: 10, color: 'rgba(255,180,60,0.5)', marginBottom: 10 }}>
            {hasCustomSeeds
              ? <>
                  {customSeedCount} custom seed{customSeedCount !== 1 ? 's' : ''} placed
                  {customSeedCount < 2 && (
                    <span style={{ color: 'rgba(255,100,80,0.7)' }}> — add at least 2 to generate</span>
                  )}
                </>
              : 'Auto-generated seeds (use buttons to place custom seeds)'
            }
          </div>

          {/* Three seed action buttons in panel */}
          <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
            <button
              data-testid="button-add-seed-panel"
              onClick={() => {
                if (!placeMode) setSelectedSeedIndex(null);
                setRemoveMode(false);
                setPlaceMode(pm => !pm);
                setPanelOpen(false);
              }}
              style={seedBtn(placeMode, false)}
            >
              {placeMode ? <><X size={11} /> Cancel</> : <><Plus size={11} /> Add seed point</>}
            </button>

            <button
              data-testid="button-remove-seed-panel"
              onClick={canRemove ? () => { setRemoveMode(true); setPlaceMode(false); setPanelOpen(false); } : undefined}
              style={seedBtn(removeMode, !canRemove)}
              title={canRemove ? 'Tap a numbered dot to remove it' : 'No custom seeds to remove'}
            >
              <X size={11} /> Clear seed point
            </button>

            <button
              data-testid="button-clear-all-seeds-panel"
              onClick={hasCustomSeeds ? clearAllSeeds : undefined}
              style={seedBtn(false, !hasCustomSeeds)}
              title="Remove all custom seeds"
            >
              <Trash2 size={11} /> Clear all seeds
            </button>
          </div>

          {removeMode && (
            <div style={{ fontSize: 10, color: 'rgba(239,68,68,0.7)', marginBottom: 6 }}>
              Remove mode active — tap a numbered dot on the canvas
            </div>
          )}

          {/* ── Structure ── */}
          <SecHead label="Structure" />

          <Slider label="Seeds" value={s.nSeeds} min={1} max={200} step={1}
            testid="slider-seeds"
            onChange={v => {
              // If custom seeds are active they silently override nSeeds, so clear
              // them when the user drags this slider so it always takes effect.
              if (settingsRef.current.customSeeds !== null) {
                setSettings(prev => {
                  const next = { ...prev, nSeeds: v, customSeeds: null };
                  saveSettings(next);
                  settingsRef.current = next;
                  return next;
                });
                setSelectedSeedIndex(null);
                setPlaceMode(false);
              } else {
                updateSetting('nSeeds', v);
              }
            }} />

          <Slider label="Recursion depth" value={s.depth} min={1} max={7} step={1}
            testid="slider-depth" onChange={v => updateSetting('depth', v)} />

          <Slider label="Sub-seeds / cell" value={s.subSeeds} min={2} max={8} step={1}
            testid="slider-sub-seeds" onChange={v => updateSetting('subSeeds', v)} />

          {/* Fill mode selector */}
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)', marginBottom: 6 }}>Fill mode</div>
            <div style={{ display: 'flex', gap: 4 }}>
              {(['uniform', 'depth', 'graph'] as const).map(mode => {
                const active = s.fillMode === mode;
                const labels: Record<string, string> = { uniform: 'Uniform', depth: 'Depth', graph: 'Graph' };
                return (
                  <button
                    key={mode}
                    data-testid={`btn-fill-mode-${mode}`}
                    onClick={() => updateSetting('fillMode', mode)}
                    style={{
                      flex: 1, padding: '5px 0', borderRadius: 4, cursor: 'pointer',
                      fontSize: 10, fontWeight: 600, letterSpacing: 0.4, textTransform: 'uppercase',
                      background: active ? 'rgba(217,119,6,0.3)' : 'rgba(255,255,255,0.06)',
                      color: active ? '#fbbf24' : 'rgba(255,255,255,0.45)',
                      border: `1px solid ${active ? 'rgba(217,119,6,0.65)' : 'rgba(255,255,255,0.1)'}`,
                      transition: 'all 0.15s',
                    }}
                  >
                    {labels[mode]}
                  </button>
                );
              })}
            </div>
          </div>

          {s.fillMode === 'depth' && (
            <Slider label="Color shift per level" value={s.hueShiftPerLevel} min={0} max={90} step={1}
              display={`${s.hueShiftPerLevel}°`}
              testid="slider-hue-shift-per-level"
              onChange={v => updateSetting('hueShiftPerLevel', v)} />
          )}

          {s.fillMode === 'graph' && (
            <div style={{ marginBottom: 12 }}>
              <Slider label="Number of colors" value={s.nColors} min={4} max={8} step={1}
                display={`${s.nColors}`}
                testid="slider-n-colors"
                onChange={v => updateSetting('nColors', v)} />
              <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)', marginBottom: 6, marginTop: 4 }}>
                Graph palette
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4 }}>
                {s.graphColors.map((col, idx) => {
                  const active = idx < s.nColors;
                  return (
                    <div key={idx} style={{ position: 'relative', opacity: active ? 1 : 0.3 }}>
                      <input
                        data-testid={`input-graph-color-${idx}`}
                        type="color"
                        value={col}
                        disabled={!active}
                        onChange={e => {
                          const next = [...s.graphColors];
                          next[idx] = e.target.value;
                          updateSetting('graphColors', next);
                        }}
                        style={{
                          width: '100%', height: 30,
                          border: `1px solid ${active ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.08)'}`,
                          borderRadius: 4, cursor: active ? 'pointer' : 'not-allowed',
                          background: 'none',
                        }}
                      />
                      <span style={{
                        position: 'absolute', bottom: 2, right: 4,
                        fontSize: 9, color: 'rgba(255,255,255,0.5)',
                        pointerEvents: 'none', fontFamily: 'monospace',
                      }}>
                        {idx + 1}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <Slider label="Width / Height ratio" value={s.widthHeightRatio} min={0.25} max={4} step={0.01}
            display={s.widthHeightRatio.toFixed(2)}
            testid="slider-aspect-ratio" onChange={v => updateSetting('widthHeightRatio', v)} />

          {!hasCustomSeeds && (() => {
            const PRESETS: { label: string; angle: number }[] = [
              { label: 'Golden (~31.7°)',  angle: 31.72 },
              { label: 'Robinson (36°)',   angle: 36    },
              { label: 'Triangular (60°)', angle: 60    },
              { label: 'Silver (~67.5°)',  angle: 67.5  },
              { label: 'Square (90°)',     angle: 90    },
            ];
            const activeAngles = s.biasAngles;
            const presetAngles = PRESETS.map(p => p.angle);
            const customAngles = activeAngles.filter(a => !presetAngles.some(p => Math.abs(p - a) < 0.01));

            const togglePreset = (angle: number, on: boolean) => {
              const next = on
                ? [...activeAngles, angle]
                : activeAngles.filter(a => Math.abs(a - angle) >= 0.01);
              updateSetting('biasAngles', next);
            };

            const addCustomAngle = () => {
              const v = parseFloat(customAngleInput);
              if (!isNaN(v) && v >= 0 && v <= 180) {
                if (!activeAngles.some(a => Math.abs(a - v) < 0.01)) {
                  updateSetting('biasAngles', [...activeAngles, v]);
                }
                setCustomAngleInput('');
              }
            };

            const removeCustomAngle = (angle: number) => {
              updateSetting('biasAngles', activeAngles.filter(a => Math.abs(a - angle) >= 0.01));
            };

            return (
              <div style={{ marginBottom: 10 }}>
                <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.45)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>
                  Bias angles
                </div>
                {PRESETS.map(({ label, angle }) => {
                  const checked = activeAngles.some(a => Math.abs(a - angle) < 0.01);
                  return (
                    <label key={angle} data-testid={`toggle-bias-angle-${angle}`}
                      style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 4, cursor: 'pointer', fontSize: 11, color: 'rgba(255,255,255,0.75)' }}>
                      <input type="checkbox" checked={checked}
                        onChange={e => togglePreset(angle, e.target.checked)}
                        style={{ accentColor: '#d97706', width: 13, height: 13, cursor: 'pointer' }} />
                      {label}
                    </label>
                  );
                })}
                <div style={{ display: 'flex', gap: 4, marginTop: 6, alignItems: 'center' }}>
                  <input
                    type="number"
                    min={0} max={180} step={0.1}
                    value={customAngleInput}
                    placeholder="0–180°"
                    data-testid="input-custom-bias-angle"
                    onChange={e => setCustomAngleInput(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') addCustomAngle(); }}
                    style={{ width: 72, background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.18)', borderRadius: 4, color: '#fff', fontSize: 11, padding: '3px 6px', outline: 'none' }}
                  />
                  <button data-testid="button-add-custom-bias-angle" onClick={addCustomAngle}
                    style={{ fontSize: 11, padding: '3px 8px', background: 'rgba(217,119,6,0.25)', border: '1px solid rgba(217,119,6,0.5)', borderRadius: 4, color: '#fbbf24', cursor: 'pointer' }}>
                    Add
                  </button>
                </div>
                {customAngles.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 5 }}>
                    {customAngles.map(a => (
                      <span key={a} data-testid={`chip-custom-angle-${a}`}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 10, padding: '2px 6px', background: 'rgba(217,119,6,0.2)', border: '1px solid rgba(217,119,6,0.4)', borderRadius: 10, color: '#fbbf24' }}>
                        {a}°
                        <button onClick={() => removeCustomAngle(a)}
                          style={{ background: 'none', border: 'none', color: 'rgba(251,191,36,0.6)', cursor: 'pointer', fontSize: 11, lineHeight: 1, padding: 0 }}>×</button>
                      </span>
                    ))}
                  </div>
                )}
                <Slider label="Bias strength" value={s.biasStrength} min={0} max={1} step={0.01}
                  display={s.biasStrength.toFixed(2)}
                  testid="slider-bias" onChange={v => updateSetting('biasStrength', v)} />
              </div>
            );
          })()}

          {/* ── Lattice Snap ── */}
          <SecHead label="Lattice Snap" />

          {/* Preset shortcuts */}
          <div style={{ display: 'flex', gap: 4, marginBottom: 8 }}>
            {[
              { label: 'None', angles: [] as number[], testid: 'button-snap-preset-none' },
              { label: 'Square', angles: [0, 90], testid: 'button-snap-preset-square' },
              { label: 'Tri', angles: [0, 60, 120], testid: 'button-snap-preset-tri' },
            ].map(({ label, angles, testid }) => {
              const active = angles.length === s.snapAngles.length &&
                angles.every(a => s.snapAngles.includes(a));
              return (
                <button
                  key={label}
                  data-testid={testid}
                  onClick={() => updateSetting('snapAngles', angles)}
                  style={{
                    flex: 1, padding: '5px 4px', borderRadius: 4, border: 'none',
                    cursor: 'pointer', fontSize: 10,
                    background: active ? 'rgba(217,119,6,0.35)' : 'rgba(255,255,255,0.07)',
                    color: active ? '#fbbf24' : 'rgba(255,255,255,0.4)',
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {/* Individual angle toggles */}
          {(() => {
            const PALETTE: { deg: number; label: string }[] = [
              { deg: 0,     label: '0°'   },
              { deg: 30,    label: '30°'  },
              { deg: 45,    label: '45°'  },
              { deg: 60,    label: '60°'  },
              { deg: 90,    label: '90°'  },
              { deg: 120,   label: '120°' },
              { deg: 150,   label: '150°' },
              { deg: 36,    label: '36°'  },
              { deg: 72,    label: '72°'  },
              { deg: 31.72, label: 'φ'    },
            ];
            const toggleAngle = (deg: number) => {
              const cur = s.snapAngles;
              const next = cur.includes(deg)
                ? cur.filter(a => a !== deg)
                : [...cur, deg].sort((a, b) => a - b);
              updateSetting('snapAngles', next);
            };
            return (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 8 }}>
                {PALETTE.map(({ deg, label }) => {
                  const on = s.snapAngles.includes(deg);
                  return (
                    <button
                      key={deg}
                      data-testid={`button-snap-angle-${deg}`}
                      onClick={() => toggleAngle(deg)}
                      style={{
                        padding: '3px 7px', borderRadius: 4, fontSize: 10,
                        cursor: 'pointer',
                        border: `1px solid ${on ? 'rgba(217,119,6,0.7)' : 'rgba(255,255,255,0.13)'}`,
                        background: on ? 'rgba(217,119,6,0.25)' : 'rgba(255,255,255,0.05)',
                        color: on ? '#fbbf24' : 'rgba(255,255,255,0.45)',
                        fontFamily: deg === 31.72 ? 'serif' : 'inherit',
                        fontSize: deg === 31.72 ? 12 : 10,
                        transition: 'all 0.12s',
                      }}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            );
          })()}

          {s.snapAngles.length > 0 && (
            <div style={{ marginBottom: 10 }}>
              <div style={{ fontSize: 10, color: 'rgba(255,180,60,0.35)', marginBottom: 6, lineHeight: 1.5 }}>
                Edges pulled toward: {s.snapAngles.map(a => a === 31.72 ? 'φ(31.72°)' : `${a}°`).join(' · ')}
                {' '}— per-level rigidity
              </div>
              {Array.from({ length: s.depth }, (_, i) => (
                <Slider
                  key={i}
                  label={`Level ${i + 1} rigidity`}
                  value={Math.round((s.snapRigidity[i] ?? 0) * 100)}
                  min={0} max={100} step={1}
                  display={`${Math.round((s.snapRigidity[i] ?? 0) * 100)}%`}
                  testid={`slider-snap-rigidity-${i + 1}`}
                  onChange={v => {
                    const next = [...s.snapRigidity];
                    while (next.length <= i) next.push(0);
                    next[i] = v / 100;
                    updateSetting('snapRigidity', next);
                  }}
                />
              ))}

              {/* Convergence passes */}
              <div style={{ marginBottom: 8, marginTop: 4 }}>
                <div style={{ fontSize: 10, color: 'rgba(255,180,60,0.35)', marginBottom: 6, lineHeight: 1.5 }}>
                  Convergence passes push remaining odd angles further toward ideal — topological
                  conflicts stay glitchy regardless.
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                  <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)' }}>Convergence passes</span>
                  <input
                    data-testid="input-snap-passes"
                    type="number"
                    min={1} max={600} step={1}
                    value={s.snapPasses}
                    onChange={e => {
                      const v = parseInt(e.target.value, 10);
                      if (!isNaN(v) && v >= 1 && v <= 600) updateSetting('snapPasses', v);
                    }}
                    style={{
                      width: 52, background: 'rgba(255,255,255,0.07)',
                      border: '1px solid rgba(255,255,255,0.12)', borderRadius: 4,
                      color: 'rgba(255,220,120,0.9)', padding: '2px 5px',
                      fontSize: 11, fontFamily: 'monospace', textAlign: 'right',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>
                <input
                  data-testid="slider-snap-passes"
                  type="range" min={1} max={600} step={1} value={s.snapPasses}
                  onChange={e => updateSetting('snapPasses', Number(e.target.value))}
                  style={{ width: '100%', accentColor: '#d97706' }}
                />
              </div>

              {/* Further Constraints — bend-vertex insertion for any angle set */}
              {(() => {
                const available = s.snapAngles.length >= 2;
                return (
                  <div style={{ marginBottom: 8, marginTop: 4 }}>
                    <div style={{ fontSize: 10, color: 'rgba(255,180,60,0.35)', marginBottom: 6, lineHeight: 1.5 }}>
                      Inserts a bend vertex on every remaining diagonal edge, routing each segment
                      to exactly match the selected snap angles.
                    </div>
                    <button
                      data-testid="button-further-constraints"
                      disabled={!available}
                      onClick={() => updateSetting('furtherConstraints', !s.furtherConstraints)}
                      style={{
                        width: '100%',
                        padding: '5px 10px',
                        fontSize: 11,
                        borderRadius: 4,
                        cursor: available ? 'pointer' : 'not-allowed',
                        opacity: available ? 1 : 0.35,
                        border: `1px solid ${s.furtherConstraints && available ? 'rgba(217,119,6,0.8)' : 'rgba(255,255,255,0.18)'}`,
                        background: s.furtherConstraints && available ? 'rgba(217,119,6,0.25)' : 'rgba(255,255,255,0.06)',
                        color: s.furtherConstraints && available ? '#fbbf24' : 'rgba(255,255,255,0.7)',
                        transition: 'all 0.15s',
                      }}
                    >
                      {s.furtherConstraints && available ? 'Further Constraints: On' : 'Further Constraints'}
                    </button>
                  </div>
                );
              })()}
            </div>
          )}

          {/* ── Appearance ── */}
          <SecHead label="Appearance" />

          {/* Stroke width — slider + editable number input */}
          <div style={{ marginBottom: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)' }}>Stroke width</span>
              <input
                data-testid="input-stroke-width"
                type="number"
                min={0} max={111} step={0.1}
                value={s.strokeWidth}
                onChange={e => {
                  const v = parseFloat(e.target.value);
                  if (!isNaN(v) && v >= 0 && v <= 111) updateSetting('strokeWidth', v);
                }}
                style={{
                  width: 52, background: 'rgba(255,255,255,0.07)',
                  border: '1px solid rgba(255,255,255,0.12)', borderRadius: 4,
                  color: 'rgba(255,220,120,0.9)', padding: '2px 5px',
                  fontSize: 11, fontFamily: 'monospace', textAlign: 'right',
                  boxSizing: 'border-box',
                }}
              />
            </div>
            <input
              data-testid="slider-stroke-width"
              type="range" min={0} max={111} step={0.1} value={s.strokeWidth}
              onChange={e => updateSetting('strokeWidth', Number(e.target.value))}
              style={{ width: '100%', accentColor: '#d97706' }}
            />
          </div>

          <Slider label="Fillet radius" value={s.filletRadius} min={0} max={300} step={1}
            display={`${s.filletRadius}`}
            testid="slider-fillet" onChange={v => updateSetting('filletRadius', v)} />

          <Slider label="Fill opacity" value={s.fillOpacity} min={0} max={1} step={0.01}
            display={s.fillOpacity.toFixed(2)}
            testid="slider-fill-opacity" onChange={v => updateSetting('fillOpacity', v)} />

          {[
            { label: 'Stroke colour', key: 'strokeColor', testid: 'input-stroke-color', disabled: false },
            { label: 'Fill colour',   key: 'fillColor',   testid: 'input-fill-color',   disabled: s.fillMode === 'graph' },
            { label: 'Background',    key: 'bgColor',     testid: 'input-bg-color',     disabled: false },
          ].map(({ label, key, testid, disabled }) => (
            <div key={key} style={{ marginBottom: 12, opacity: disabled ? 0.35 : 1, pointerEvents: disabled ? 'none' : 'auto' }}>
              <div style={{ marginBottom: 5, fontSize: 11, color: 'rgba(255,255,255,0.5)' }}>
                {label}{disabled ? ' (graph palette active)' : ''}
              </div>
              <input
                data-testid={testid}
                type="color"
                value={(s as unknown as Record<string, string>)[key]}
                disabled={disabled}
                onChange={e => updateSetting(key as keyof typeof DEFAULTS, e.target.value)}
                style={{ width: '100%', height: 28, border: 'none', borderRadius: 4, cursor: disabled ? 'not-allowed' : 'pointer', background: 'none' }}
              />
            </div>
          ))}

          {/* ── Nodes ── */}
          <SecHead label="Nodes" />

          <Toggle label="Show seed points" value={s.showSeeds}
            testid="toggle-show-seeds" onChange={v => updateSetting('showSeeds', v)} />
          <Toggle label="Show vertices" value={s.showVertices}
            testid="toggle-show-vertices" onChange={v => updateSetting('showVertices', v)} />

          {s.showVertices && (
            <>
              {/* Vertex dot size — slider + editable number input */}
              <div style={{ marginBottom: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                  <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)' }}>Vertex size</span>
                  <input
                    data-testid="input-vertex-size"
                    type="number"
                    min={0.5} max={40} step={0.5}
                    value={s.vertexSize}
                    onChange={e => {
                      const v = parseFloat(e.target.value);
                      if (!isNaN(v) && v >= 0.5 && v <= 40) updateSetting('vertexSize', v);
                    }}
                    style={{
                      width: 52, background: 'rgba(255,255,255,0.07)',
                      border: '1px solid rgba(255,255,255,0.12)', borderRadius: 4,
                      color: 'rgba(255,220,120,0.9)', padding: '2px 5px',
                      fontSize: 11, fontFamily: 'monospace', textAlign: 'right',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>
                <input
                  data-testid="slider-vertex-size"
                  type="range" min={0.5} max={40} step={0.5} value={s.vertexSize}
                  onChange={e => updateSetting('vertexSize', Number(e.target.value))}
                  style={{ width: '100%', accentColor: '#d97706' }}
                />
              </div>

              {/* Vertex dot colour */}
              <div style={{ marginBottom: 12 }}>
                <div style={{ marginBottom: 5, fontSize: 11, color: 'rgba(255,255,255,0.5)' }}>Vertex colour</div>
                <input
                  data-testid="input-vertex-color"
                  type="color"
                  value={s.vertexColor}
                  onChange={e => updateSetting('vertexColor', e.target.value)}
                  style={{ width: '100%', height: 28, border: 'none', borderRadius: 4, cursor: 'pointer', background: 'none' }}
                />
              </div>
            </>
          )}

          {/* ── Randomness ── */}
          <SecHead label="Randomness" />

          <div style={{ marginBottom: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
              <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)' }}>Seed</span>
              <span style={{ fontSize: 11, fontFamily: 'monospace', color: 'rgba(255,220,120,0.85)' }}>{s.randomSeed}</span>
            </div>
            <input
              data-testid="input-random-seed"
              type="number" value={s.randomSeed} min={0} max={999999}
              onChange={e => updateSetting('randomSeed', Number(e.target.value) | 0)}
              style={{
                width: '100%', background: 'rgba(255,255,255,0.06)',
                border: '1px solid rgba(255,255,255,0.1)', borderRadius: 4,
                color: 'rgba(255,220,120,0.85)', padding: '5px 8px',
                fontSize: 12, fontFamily: 'monospace', boxSizing: 'border-box',
              }}
            />
          </div>

          <button
            data-testid="button-reseed"
            onClick={() => updateSetting('randomSeed', Math.floor(Math.random() * 999999))}
            style={{
              width: '100%', padding: '8px 0', borderRadius: 6, border: 'none',
              cursor: 'pointer', background: 'rgba(217,119,6,0.2)',
              color: '#fbbf24', fontSize: 12, marginBottom: 8,
            }}
          >
            Random seed
          </button>

          <button
            data-testid="button-reset-defaults"
            onClick={() => {
              const next = { ...DEFAULTS, randomSeed: Math.floor(Math.random() * 999999) };
              saveSettings(next);
              setSettings(next);
              setPlaceMode(false);
              setSelectedSeedIndex(null);
            }}
            style={{
              width: '100%', padding: '8px 0', borderRadius: 6, border: 'none',
              cursor: 'pointer', background: 'rgba(255,255,255,0.06)',
              color: 'rgba(255,255,255,0.4)', fontSize: 12,
            }}
          >
            Reset defaults
          </button>

          {/* ── Tiling ── */}
          <SecHead label="Tiling" />

          <Toggle label="Toroid wrap" value={s.showToroidEdges}
            testid="toggle-toroid-edges"
            onChange={v => updateSetting('showToroidEdges', v)} />
          <div style={{ fontSize: 10, color: 'rgba(255,180,60,0.35)', marginBottom: 10, lineHeight: 1.5 }}>
            {s.showToroidEdges
              ? 'Cells now wrap across all 4 edges — no clipping at boundary'
              : 'Normal: cells clipped at canvas boundary'
            }
          </div>

          <button
            data-testid="button-toroid-preview"
            onClick={() => { setShowPreview(true); setPanelOpen(false); }}
            style={{
              width: '100%', padding: '9px 0', borderRadius: 6, border: 'none',
              cursor: 'pointer', background: 'rgba(217,119,6,0.15)',
              color: '#fde68a', fontSize: 13, fontWeight: 600, marginBottom: 4,
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
            }}
          >
            Toroid Preview (3×3)
          </button>
          <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.25)', marginBottom: 8, textAlign: 'center' }}>
            See how the tile repeats in all directions
          </div>

          {/* ── Export ── */}
          <SecHead label="Export" />

          <button
            data-testid="button-export-panel"
            onClick={handleExport}
            style={{
              width: '100%', padding: '9px 0', borderRadius: 6, border: 'none',
              cursor: 'pointer', background: 'rgba(217,119,6,0.25)',
              color: '#fde68a', fontSize: 13, fontWeight: 600,
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
            }}
          >
            <Share2 size={14} /> Save to Camera Roll
          </button>
          <div style={{ marginTop: 8, fontSize: 10, color: 'rgba(255,255,255,0.25)', textAlign: 'center' }}>
            JPEG · 0.92 quality · ≤ 16 MP
          </div>
        </div>
      )}
    </div>
  );
}
