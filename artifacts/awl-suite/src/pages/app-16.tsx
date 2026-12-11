import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Home, RotateCcw, RotateCw, Download, X, Trash2 } from "lucide-react";
import { saveCanvasAs } from "@/lib/saveWithWatermark";
import { useRef, useEffect, useState, useCallback, useMemo, useLayoutEffect } from "react";
import { Slider } from "@/components/ui/slider";
import { HomeButton } from "@/components/home-button";
import { useToast } from "@/hooks/use-toast";
import { trackEvent } from "@/lib/analytics";
import { AlertDialog, AlertDialogAction, AlertDialogContent, AlertDialogDescription, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { clearHeavyCache, formatBytes } from "@/lib/utils";
import { buildSubtreeBoundTable, padViewportBounds } from "./app16/bounds";
import { expandSegmentsBreadthFirst, SEGMENT_STRIDE } from "./app16/bfsExpander";
import {
  DEFAULT_SPLAT_PATTERN_PALETTE,
  getSplatLevelColorT,
  normalizeSplatDepth,
  SplatBrushEngine,
  type SplatBrushMode,
  type SplatColorMode,
} from "../shared/splatBrushEngine";

interface Stroke {
  points: { x: number; y: number }[];
  rawPoints: { x: number; y: number }[];
  width: number;
  opacity: number;
  color: string;
  isErasing: boolean;
  recursionLevel: number; // 0 = newest, 1+ = previous recursion levels
}

interface Pattern {
  id: string;
  strokes: Stroke[];
  lineWidth: number;
  lineColor: string;
  lineOpacity: number;
  simplificationLevel: number;
  backgroundColor?: string;
}

interface OSR {
  id: string;
  name: string;
  strokes: Stroke[];
  type: "INI" | "SEC" | "TER";
  createdAt: number;
}

const PATTERN_IDS = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N", "O", "P", "Q"] as const;

// ---------------------------------------------------------------------------
// ZOOM MODE — helpers (pure, module-level so they're stable refs in callbacks)
// ---------------------------------------------------------------------------

/** Linearly interpolate color between two hex strings; t in [0,1]. Modular — swap this
 *  function later for a 4-stop piecewise, stripe, or palette-shift variant. */
function getDepthColor(t: number, cA: string, cB: string): string {
  const p = (h: string, o: number) => parseInt(h.slice(o, o + 2), 16);
  const r = Math.round(p(cA, 1) + (p(cB, 1) - p(cA, 1)) * t);
  const g = Math.round(p(cA, 3) + (p(cB, 3) - p(cA, 3)) * t);
  const b = Math.round(p(cA, 5) + (p(cB, 5) - p(cA, 5)) * t);
  return `rgb(${r},${g},${b})`;
}

/** Interpolate line width between thick (t=0, shallow) and thin (t=1, deep). */
function getDepthWidth(t: number, thick: number, thin: number): number {
  return thin + (thick - thin) * (1 - t);
}

type RenderCapReason = "none" | "seg_cap" | "depth_cap" | "bounds_cap";

interface RenderPerfMetrics {
  renderMs: number;
  visibleChunks: number;
  totalChunks: number;
  renderedSegments: number;
  maxDepthReached: number;
  adaptiveMaxDepth: number;
  capReason: RenderCapReason;
  cullingBypassed: boolean;
}

// ---------------------------------------------------------------------------
// SNAP-TO-GRID helpers
// ---------------------------------------------------------------------------
const SNAP_SIZES = [20, 40, 80, 160, 320]; // canvas-pixel grid steps (doubles each stop)

function snapToSquare(x: number, y: number, step: number) {
  return { x: Math.round(x / step) * step, y: Math.round(y / step) * step };
}

function snapToTriangle(x: number, y: number, step: number) {
  // Triangular lattice: basis a = (step, 0), b = (step/2, step·√3/2)
  const h = step * Math.sqrt(3) / 2;
  const t = y / h;
  const s = x / step - t * 0.5;
  // Check all 4 floor/ceil combos to find the nearest vertex
  let bestD = Infinity, bx = 0, by = 0;
  for (const sr of [Math.floor(s), Math.ceil(s)]) {
    for (const tr of [Math.floor(t), Math.ceil(t)]) {
      const cx = sr * step + tr * step * 0.5;
      const cy = tr * h;
      const d = (cx - x) ** 2 + (cy - y) ** 2;
      if (d < bestD) { bestD = d; bx = cx; by = cy; }
    }
  }
  return { x: bx, y: by };
}

function applySnapGrid(x: number, y: number, type: 'square' | 'triangle', step: number) {
  return type === 'square' ? snapToSquare(x, y, step) : snapToTriangle(x, y, step);
}

// Diagonal-aware snap: constrains direction from last committed point to
// nearest 45° (square) or 60° (triangle) multiple, then steps along that
// direction. Eliminates stair-steps when drawing at oblique angles.
function snapSquareDiag(rx: number, ry: number, step: number, last: { x: number; y: number }) {
  const dx = rx - last.x, dy = ry - last.y;
  const dist = Math.hypot(dx, dy);
  if (dist < step * 0.1) return last;
  const angle = Math.atan2(dy, dx);
  const snappedAngle = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
  const sx = Math.round(Math.cos(snappedAngle)); // -1, 0, or 1
  const sy = Math.round(Math.sin(snappedAngle)); // -1, 0, or 1
  // Diagonal step distance is step*√2; H/V step distance is step
  const gridStep = sx !== 0 && sy !== 0 ? step * Math.SQRT2 : step;
  const n = Math.max(1, Math.round(dist / gridStep));
  return { x: last.x + sx * n * step, y: last.y + sy * n * step };
}

function snapTriDiag(rx: number, ry: number, step: number, last: { x: number; y: number }) {
  const dx = rx - last.x, dy = ry - last.y;
  const dist = Math.hypot(dx, dy);
  if (dist < step * 0.1) return last;
  const angle = Math.atan2(dy, dx);
  // Triangular lattice has 6 directions every 60°
  const snappedAngle = Math.round(angle / (Math.PI / 3)) * (Math.PI / 3);
  const n = Math.max(1, Math.round(dist / step));
  const cx = last.x + Math.cos(snappedAngle) * n * step;
  const cy = last.y + Math.sin(snappedAngle) * n * step;
  // Re-snap to the nearest lattice vertex to remove floating-point drift
  return snapToTriangle(cx, cy, step);
}

function applySnapDiag(rx: number, ry: number, type: 'square' | 'triangle', step: number, last: { x: number; y: number }) {
  return type === 'square' ? snapSquareDiag(rx, ry, step, last) : snapTriDiag(rx, ry, step, last);
}

// ---------------------------------------------------------------------------
// Accumulate-mode helpers (module-level, pure)
// ---------------------------------------------------------------------------
const BLEND_MODES: GlobalCompositeOperation[] = [
  'source-over', 'multiply', 'screen', 'overlay', 'lighter', 'difference', 'exclusion', 'hue',
];

function goldenLayerColor(n: number): string {
  const hue = (45 + n * 137.508) % 360; // offset so layer 0 = deep gold (~45°)
  return `hsl(${Math.round(hue)},88%,55%)`;
}

function patternSlot(patternId: string | null | undefined): number {
  const index = PATTERN_IDS.indexOf(patternId as typeof PATTERN_IDS[number]);
  return index >= 0 ? index : 0;
}

// ---------------------------------------------------------------------------
// ZOOM MODE — infinite substitution fractal renderer
// ---------------------------------------------------------------------------
function ZoomCanvas({ basePath, ruleSequence, seqDraftIds, basePatternId, rulePatternIds, onExit }: {
  basePath: { x: number; y: number }[][];         // array of strokes; never connect across stroke boundaries
  ruleSequence: { x: number; y: number }[][][];   // array of rules; each rule = array of strokes
  seqDraftIds: string[];
  basePatternId: number;
  rulePatternIds: number[];
  onExit: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const backCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const splatCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const splatEngineRef = useRef<SplatBrushEngine | null>(null);
  const { toast } = useToast();
  const [zoom, setZoom] = useState(1.0);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [stats, setStats] = useState({ depth: 0, segments: 0 });
  const [perfOpen, setPerfOpen] = useState(false);
  const [bypassCulling, setBypassCulling] = useState(false);
  const [perfMetrics, setPerfMetrics] = useState<RenderPerfMetrics>({
    renderMs: 0,
    visibleChunks: 0,
    totalChunks: 0,
    renderedSegments: 0,
    maxDepthReached: 0,
    adaptiveMaxDepth: 0,
    capReason: "none",
    cullingBypassed: false,
  });
  const bypassCullingRef = useRef(false);
  const [renderStatus, setRenderStatus] = useState<'idle' | 'rendering' | 'done'>('idle');
  const [renderProgress, setRenderProgress] = useState({ current: 0, total: 0 });
  const [pinchAnchor, setPinchAnchor] = useState<{ x: number; y: number; scale: number } | null>(null);
  const [rendererMode, setRendererMode] = useState<'canvas' | 'splat'>('canvas');
  const [splatError, setSplatError] = useState<string | null>(null);
  const [brushMode, setBrushMode] = useState<SplatBrushMode>('ink');
  const [strokeColorMode, setStrokeColorMode] = useState<SplatColorMode>('depth');
  const doneTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [sliderDepth, setSliderDepth] = useState(1);
  const [sliderMode, setSliderMode] = useState<'abs' | 'rel'>('abs');
  const [moreDetail, setMoreDetail] = useState(false);

  const zoomRef = useRef(1.0);
  const panRef = useRef({ x: 0, y: 0 });
  const snapshotViewRef = useRef({ zoom: 1, pan: { x: 0, y: 0 } });
  const rendererModeRef = useRef(rendererMode);
  const brushModeRef = useRef(brushMode);
  const strokeColorModeRef = useRef(strokeColorMode);
  rendererModeRef.current = rendererMode;
  brushModeRef.current = brushMode;
  strokeColorModeRef.current = strokeColorMode;
  const rafRef = useRef<number | null>(null);
  const panZoomDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const renderGenRef = useRef(0); // bumped on every new render; batch loops check this to cancel
  const sliderDepthRef = useRef(6);
  const sliderModeRef = useRef<'abs' | 'rel'>('abs');
  const moreDetailRef = useRef(false);
  const isDraggingRef = useRef(false);
  const dragStartRef = useRef({ x: 0, y: 0 });
  const touchRef = useRef<{
    lastDist: number | null;
    lastCenter: { x: number; y: number } | null;
    initialDist: number | null;
  }>({ lastDist: null, lastCenter: null, initialDist: null });
  zoomRef.current = zoom;
  panRef.current = pan;
  isDraggingRef.current = isDragging;
  sliderDepthRef.current = sliderDepth;
  sliderModeRef.current = sliderMode;
  moreDetailRef.current = moreDetail;

  const applySnapshotTransform = useCallback((nextZoom: number, nextPan: { x: number; y: number }) => {
    const canvas = canvasRef.current;
    const viewport = viewportRef.current;
    if (!canvas || !viewport) return;
    const base = snapshotViewRef.current;
    const scale = Math.max(0.0001, nextZoom / Math.max(base.zoom, 0.0001));
    const centerX = viewport.clientWidth / 2;
    const centerY = viewport.clientHeight / 2;
    const translateX = centerX + nextPan.x - scale * (centerX + base.pan.x);
    const translateY = centerY + nextPan.y - scale * (centerY + base.pan.y);
    canvas.style.transformOrigin = "0 0";
    canvas.style.transform = `translate(${translateX}px, ${translateY}px) scale(${scale})`;
  }, []);

  useLayoutEffect(() => {
    applySnapshotTransform(zoom, pan);
  }, [zoom, pan, applySnapshotTransform]);

  // Taper + color controls
  const [taperThick, setTaperThick] = useState(2.0);
  const [taperThin, setTaperThin] = useState(0.4);
  const [colorA, setColorA] = useState('#ffffff');
  const [colorB, setColorB] = useState('#3366ff');
  const taperThickRef = useRef(2.0);
  const taperThinRef = useRef(0.4);
  const colorARef = useRef('#ffffff');
  const colorBRef = useRef('#3366ff');
  taperThickRef.current = taperThick;
  taperThinRef.current = taperThin;
  colorARef.current = colorA;
  colorBRef.current = colorB;

  // Raise-cap toggle + dot mode
  const [capHigh, setCapHigh] = useState(false);
  const [dotMode, setDotMode] = useState(false);
  const [dotSpacing, setDotSpacing] = useState(3.0);
  const capHighRef = useRef(false);
  const dotModeRef = useRef(false);
  const dotSpacingRef = useRef(3.0);
  capHighRef.current = capHigh;
  dotModeRef.current = dotMode;
  dotSpacingRef.current = dotSpacing;

  // Color cycling: frequency (how many near→far cycles across depth range) + phase offset
  const [colorCycle, setColorCycle] = useState(1.0);
  const [colorPhase, setColorPhase] = useState(0.0);
  const colorCycleRef = useRef(1.0);
  const colorPhaseRef = useRef(0.0);
  colorCycleRef.current = colorCycle;
  colorPhaseRef.current = colorPhase;

  // Discrete palette steps: 1 = continuous gradient, 2-8 = N distinct lerp stops cycling by depth
  const [colorSteps, setColorSteps] = useState(1);
  const colorStepsRef = useRef(1);
  colorStepsRef.current = colorSteps;

  // Debug + step-through controls
  const [showDebug, setShowDebug] = useState(false);
  const [renderDelay, setRenderDelay] = useState(0);      // ms between batches; 0 = instant
  const renderDelayRef = useRef(0);
  renderDelayRef.current = renderDelay;
  const [isPaused, setIsPaused] = useState(false);
  const isPausedRef = useRef(false);
  isPausedRef.current = isPaused;
  const stepBatchRef = useRef<(() => void) | null>(null); // set by renderBatch when paused (legacy batch-step)

  // Depth-step mode: watch the substitution unfold one level at a time
  const [stepActive, setStepActive] = useState(false);
  const stepActiveRef = useRef(false);
  stepActiveRef.current = stepActive;
  const [stepDepth, setStepDepth] = useState(0);
  const stepDepthRef = useRef(0);
  stepDepthRef.current = stepDepth;
  const [autoPlay, setAutoPlay] = useState(false);

  // Accumulate mode — additive per-layer rendering with distinct golden-angle colours
  const [accumulate, setAccumulate] = useState(false);
  const accumulateRef = useRef(false);
  accumulateRef.current = accumulate;
  const layerColorsRef = useRef<string[]>([]);
  const filterDepthRef = useRef<number | null>(null);
  const skipClearRef = useRef(false);
  const overrideColorRef = useRef<string | null>(null);
  const onRenderCompleteRef = useRef<(() => void) | null>(null);
  // Set to true immediately before each accumulate-chain render so renderSubstitution
  // can distinguish accumulate renders from stray renders (slider effects, pan/zoom, etc.).
  const accumulateRenderActiveRef = useRef(false);
  // Stores the effectiveMaxDepth computed by the last renderSubstitution call so standalone
  // accumulate (no step mode) knows how deep to run its auto-replay chain.
  const lastEffectiveMaxDepthRef = useRef(4);

  const [blendModeIdx, setBlendModeIdx] = useState(0);
  const blendModeRef = useRef<GlobalCompositeOperation>('source-over');
  blendModeRef.current = BLEND_MODES[blendModeIdx % BLEND_MODES.length];

  const [debugInfo, setDebugInfo] = useState<{
    clampedK: number; normMin: number; normRange: number; effectiveMaxDepth: number;
    depthCounts: Record<number, number>; batchNum: number; totalBatches: number;
    tLinearMin: number; tLinearMax: number;
  } | null>(null);

  const [rotation, setRotation] = useState(0);
  const rotationRef = useRef(0);
  rotationRef.current = rotation;

  const [bgColor, setBgColor] = useState('#0a0a0c');
  const bgColorRef = useRef('#0a0a0c');
  bgColorRef.current = bgColor;

  // Whether a HUD slider is being actively dragged (pointer held down).
  // Draft mode caps render depth at 3 for instant feedback; full render on release.
  const isDraggingSlider = useRef(false);

  // ── Crash-recovery snapshot ─────────────────────────────────────────────
  // Written to localStorage on every JPEG save.  On next launch with the
  // same sequence, a banner offers to restore zoom/pan/settings.
  const SNAP_KEY = 'awl-app16-zoom-snapshot';
  interface ZoomSnap {
    timestamp: number; seqIds: string[];
    zoom: number; pan: { x: number; y: number }; rotation: number;
    sliderDepth: number; sliderMode: 'abs' | 'rel'; moreDetail: boolean;
    taperThick: number; taperThin: number; colorA: string; colorB: string;
    capHigh: boolean; dotMode: boolean; dotSpacing: number;
  }
  const [pendingSnap, setPendingSnap] = useState<ZoomSnap | null>(null);
  const [snapDismissed, setSnapDismissed] = useState(false);

  // Read snapshot once on mount; only offer restore if sequence letters match
  useEffect(() => {
    try {
      const raw = localStorage.getItem(SNAP_KEY);
      if (!raw) return;
      const snap: ZoomSnap = JSON.parse(raw);
      if (JSON.stringify(snap.seqIds) === JSON.stringify(seqDraftIds)) {
        setPendingSnap(snap);
      }
    } catch { /* ignore corrupt data */ }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-dismiss restore banner after 10 seconds
  useEffect(() => {
    if (!pendingSnap || snapDismissed) return;
    const t = setTimeout(() => setSnapDismissed(true), 10000);
    return () => clearTimeout(t);
  }, [pendingSnap, snapDismissed]);

  const applySnapshot = (snap: ZoomSnap) => {
    // Update refs immediately so the first render uses fresh values
    zoomRef.current = snap.zoom; panRef.current = snap.pan;
    setZoom(snap.zoom); setPan(snap.pan); setRotation(snap.rotation);
    setSliderDepth(snap.sliderDepth); setSliderMode(snap.sliderMode);
    setMoreDetail(snap.moreDetail);
    setTaperThick(snap.taperThick); setTaperThin(snap.taperThin);
    setColorA(snap.colorA); setColorB(snap.colorB);
    setCapHigh(snap.capHigh); setDotMode(snap.dotMode); setDotSpacing(snap.dotSpacing);
    setSnapDismissed(true);
  };

  const writeSnapshot = () => {
    try {
      const snap: ZoomSnap = {
        timestamp: Date.now(), seqIds: seqDraftIds,
        zoom: zoomRef.current, pan: panRef.current,
        rotation: rotationRef.current,
        sliderDepth: sliderDepthRef.current, sliderMode: sliderModeRef.current,
        moreDetail: moreDetailRef.current,
        taperThick: taperThickRef.current, taperThin: taperThinRef.current,
        colorA: colorARef.current, colorB: colorBRef.current,
        capHigh: capHighRef.current, dotMode: dotModeRef.current,
        dotSpacing: dotSpacingRef.current,
      };
      localStorage.setItem(SNAP_KEY, JSON.stringify(snap));
    } catch { /* storage full or unavailable */ }
  };
  // ────────────────────────────────────────────────────────────────────────

  const renderSubstitution = useCallback(() => {
    const gen = ++renderGenRef.current;
    stepBatchRef.current = null;
    const canvas = canvasRef.current;
    if (!canvas || basePath.length === 0 || ruleSequence.length === 0 || ruleSequence[0].length === 0) return;
    const renderCanvas = backCanvasRef.current ?? document.createElement('canvas');
    backCanvasRef.current = renderCanvas;
    const renderStartedAt = performance.now();

    // Safety reset: if this render was NOT triggered by the accumulate chain, any stale
    // filterDepth/skipClear/overrideColor refs from an aborted accumulate render would cause
    // either a black canvas (filter matches nothing) or a corrupted overlay.  Reset them so
    // every "stray" render is always a safe full render.
    const isAccumulateRender = accumulateRenderActiveRef.current;
    accumulateRenderActiveRef.current = false; // consume the flag — one-shot per render
    if (!isAccumulateRender) {
      filterDepthRef.current = null;
      skipClearRef.current = false;
      overrideColorRef.current = null;
      onRenderCompleteRef.current = null;
    }

    // Reset any pending "Done" blink and mark as rendering
    if (doneTimeoutRef.current) { clearTimeout(doneTimeoutRef.current); doneTimeoutRef.current = null; }
    setRenderStatus('rendering');

    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const targetWidth = Math.max(1, Math.round(w * dpr));
    const targetHeight = Math.max(1, Math.round(h * dpr));
    if (renderCanvas.width !== targetWidth || renderCanvas.height !== targetHeight) {
      renderCanvas.width = targetWidth;
      renderCanvas.height = targetHeight;
    }
    const ctx = renderCanvas.getContext('2d');
    if (!ctx) return;

    // Capture view params once — used identically by every batch so the scene
    // doesn't shift if the user pans/zooms before the last batch fires.
    const capZoom  = zoomRef.current;
    const capPanX  = panRef.current.x;
    const capPanY  = panRef.current.y;
    const capRot   = rotationRef.current;

    // ── Depth cap ────────────────────────────────────────────────────────
    const ruleSegs = Math.max(2, ...ruleSequence.map(r =>
      r.reduce((n, s) => n + Math.max(0, s.length - 1), 0)));
    const depthFor3px = Math.ceil(Math.log(Math.max(2, 200 * capZoom / 3)) / Math.log(ruleSegs));
    const extra = moreDetailRef.current ? 2 : 0;
    const adaptiveMaxDepth = sliderModeRef.current === 'abs'
      ? Math.min(16, Math.max(1, sliderDepthRef.current + extra))
      : Math.min(16, Math.max(1, depthFor3px + sliderDepthRef.current + extra));
    const effectiveMaxDepth = isDraggingSlider.current ? Math.min(adaptiveMaxDepth, 3)
      : stepActiveRef.current ? Math.max(0, Math.min(adaptiveMaxDepth, stepDepthRef.current))
      : adaptiveMaxDepth;
    // Record the real (non-drag-clamped) depth so standalone accumulate always
    // replays to the full requested depth, not the draft cap of 3.
    lastEffectiveMaxDepthRef.current = adaptiveMaxDepth;

    // ── Viewport in world space, expanded for rotation ───────────────────
    // Expanding by |cos R|·vHW + |sin R|·vHH ensures the axis-aligned test
    // never clips anything that the rotated canvas makes visible.
    const vHW_base = (w / 2) / capZoom;
    const vHH_base = (h / 2) / capZoom;
    const R    = Math.abs(capRot * Math.PI / 180);
    const cosR = Math.cos(R), sinR = Math.sin(R);
    const vHW  = vHW_base * cosR + vHH_base * sinR;
    const vHH  = vHH_base * cosR + vHW_base * sinR;
    const vcx  = -capPanX / capZoom;
    const vcy  = -capPanY / capZoom;
    const rawVMinX = vcx - vHW, rawVMaxX = vcx + vHW;
    const rawVMinY = vcy - vHH, rawVMaxY = vcy + vHH;
    const maxStrokeWidthPx = Math.max(taperThickRef.current, taperThinRef.current);
    const viewport = padViewportBounds(
      rawVMinX,
      rawVMaxX,
      rawVMinY,
      rawVMaxY,
      (maxStrokeWidthPx * 0.5) / capZoom,
    );
    const { vMinX, vMaxX, vMinY, vMaxY } = viewport;

    // ── Rule geometry ─────────────────────────────────────────────────────
    const ruleMaxRadius = Math.max(1, ...ruleSequence.flatMap(rule =>
      rule.flatMap(stroke => stroke.map(pt => Math.sqrt(pt.x * pt.x + pt.y * pt.y)))
    ));
    // Longest normalised rule segment — needed for the correct subtree buffer.
    const ruleMaxSegLen = Math.max(0, ...ruleSequence.flatMap(rule =>
      rule.flatMap(stroke => {
        const lens: number[] = [];
        for (let i = 0; i < stroke.length - 1; i++) {
          const dx = stroke[i + 1].x - stroke[i].x, dy = stroke[i + 1].y - stroke[i].y;
          lens.push(Math.sqrt(dx * dx + dy * dy));
        }
        return lens;
      })
    ));
    // Use the effective depth for this render (drag/step modes may be shallower
    // than the adaptive target). Oversized bounds become Infinity and bypass culling.
    // The final forced-leaf level is one deeper than the selected depth.
    const subtreeBounds = buildSubtreeBoundTable(ruleMaxRadius, ruleMaxSegLen, effectiveMaxDepth + 1);
    const bypassCullingForRender = bypassCullingRef.current;
    const isOutsidePaddedViewport = (
      ax: number,
      ay: number,
      bx: number,
      by: number,
      currentDepth: number,
    ) => {
      if (bypassCullingForRender) return false;
      const remainingDepth = Math.max(
        0,
        Math.min(effectiveMaxDepth + 1, effectiveMaxDepth - currentDepth + 1),
      );
      const boundMul = subtreeBounds.table[remainingDepth];
      if (!Number.isFinite(boundMul)) return false;
      const wLen = Math.hypot(bx - ax, by - ay);
      const buffer = boundMul * wLen;
      return (
        Math.max(ax, bx) + buffer < vMinX ||
        Math.min(ax, bx) - buffer > vMaxX ||
        Math.max(ay, by) + buffer < vMinY ||
        Math.min(ay, by) - buffer > vMaxY
      );
    };

    // Keep the old depth-based colour normalization while expanding from the
    // root segments instead of the former depth-first chunk frontier.
    const K = isDraggingSlider.current ? 0
      : Math.min(6, Math.max(2, Math.ceil(Math.log(64) / Math.log(ruleSegs))));
    // Clamp K so chunks never land past the render depth — otherwise every chunk
    // is a forced leaf (depth > effectiveMaxDepth) and all get t=0 (colorA only).
    const clampedK = Math.min(K, Math.max(0, effectiveMaxDepth - 1));

    const SEG_CAP = capHighRef.current ? 1200000 : 300000;
    let totalChunks = 0;
    let visibleChunks = 0;
    for (const stroke of basePath) {
      for (let i = 0; i < stroke.length - 1; i++) {
        totalChunks++;
        if (!isOutsidePaddedViewport(stroke[i].x, stroke[i].y, stroke[i + 1].x, stroke[i + 1].y, 0)) {
          visibleChunks++;
        }
      }
    }

    // ── Prepare the back buffer; keep the last completed frame visible. ───
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (!skipClearRef.current) {
      ctx.clearRect(0, 0, targetWidth, targetHeight);
      ctx.fillStyle = bgColorRef.current;
      ctx.fillRect(0, 0, targetWidth, targetHeight);
    } else {
      ctx.clearRect(0, 0, targetWidth, targetHeight);
      ctx.drawImage(canvas, 0, 0, targetWidth, targetHeight);
    }

    let normMin = 0;
    let normRange = 0;
    const MAX_D = 17; // selected depth can emit one extra forced-leaf level

    let totalSegs = 0;
    let maxDepthSeen = 0;
    let segmentCapHit = false;
    let depthCapHit = false;
    let activeRenderMs = performance.now() - renderStartedAt;

    const currentCapReason = (): RenderCapReason => {
      if (segmentCapHit) return "seg_cap";
      if (depthCapHit) return "depth_cap";
      if (subtreeBounds.boundCapped && !bypassCullingForRender) return "bounds_cap";
      return "none";
    };
    const publishPerfMetrics = () => setPerfMetrics({
      renderMs: activeRenderMs,
      visibleChunks,
      totalChunks,
      renderedSegments: totalSegs,
      maxDepthReached: maxDepthSeen,
      adaptiveMaxDepth,
      capReason: currentCapReason(),
      cullingBypassed: bypassCullingForRender,
    });
    publishPerfMetrics();
    setRenderProgress({ current: 0, total: effectiveMaxDepth + 2 });

    const isCancelled = () => renderGenRef.current !== gen;
    const yieldToFrame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    const commitCompletedFrame = () => requestAnimationFrame(() => {
      if (isCancelled()) return;
      if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
        canvas.width = targetWidth;
        canvas.height = targetHeight;
      }
      const visibleContext = canvas.getContext('2d');
      if (!visibleContext) return;
      visibleContext.setTransform(1, 0, 0, 1, 0, 0);
      visibleContext.clearRect(0, 0, targetWidth, targetHeight);
      visibleContext.drawImage(renderCanvas, 0, 0, targetWidth, targetHeight);
      snapshotViewRef.current = { zoom: capZoom, pan: { x: capPanX, y: capPanY } };
      canvas.style.transformOrigin = '0 0';
      canvas.style.transform = 'none';
      setPinchAnchor(null);
      setStats({ depth: maxDepthSeen, segments: totalSegs });
      setRenderStatus('done');
      publishPerfMetrics();
      stepBatchRef.current = null;
      doneTimeoutRef.current = setTimeout(() => setRenderStatus('idle'), 1800);
      if (onRenderCompleteRef.current) {
        const callback = onRenderCompleteRef.current;
        onRenderCompleteRef.current = null;
        callback();
      }
    });
    const runRender = async () => {
      try {
        const expanded = await expandSegmentsBreadthFirst({
          basePath,
          ruleSequence,
          basePatternId,
          rulePatternIds,
          maxDepth: effectiveMaxDepth,
          zoom: capZoom,
          segmentCap: SEG_CAP,
          isOutsideViewport: isOutsidePaddedViewport,
          isCancelled,
          onProgress: (current, total) => setRenderProgress({ current: current + 1, total }),
        });
        if (expanded.cancelled || isCancelled()) return;

        totalSegs = expanded.count;
        maxDepthSeen = expanded.maxDepthReached;
        segmentCapHit = expanded.capReason === "seg_cap";
        depthCapHit = expanded.capReason === "depth_cap";
        activeRenderMs += expanded.activeMs;

        let minRenderedDepth = Infinity;
        let maxRenderedDepth = -Infinity;
        for (let segmentIndex = 0; segmentIndex < expanded.count; segmentIndex++) {
          const depth = Math.max(
            0,
            Math.min(MAX_D, Math.trunc(expanded.segments[segmentIndex * SEGMENT_STRIDE + 4])),
          );
          minRenderedDepth = Math.min(minRenderedDepth, depth);
          maxRenderedDepth = Math.max(maxRenderedDepth, depth);
        }
        normMin = Number.isFinite(minRenderedDepth) ? minRenderedDepth : 0;
        const normMax = Number.isFinite(maxRenderedDepth) ? maxRenderedDepth : normMin;
        normRange = Math.max(0, normMax - normMin);

        if (rendererModeRef.current === 'splat') {
          const engine = splatEngineRef.current;
          const splatCanvas = splatCanvasRef.current;
          if (!engine || !splatCanvas) throw new Error("The Splat SDF renderer is not ready.");
          const splatStartedAt = performance.now();
          engine.resize(w, h, dpr);
          engine.uploadSegments(expanded.segments, expanded.count);
          engine.render({
            width: w,
            height: h,
            devicePixelRatio: dpr,
            zoom: capZoom,
            panX: capPanX,
            panY: capPanY,
            rotation: capRot,
          }, {
            mode: brushModeRef.current,
            colorMode: strokeColorModeRef.current,
            colorA: colorARef.current,
            colorB: colorBRef.current,
            backgroundColor: bgColorRef.current,
            minDepth: normMin,
            maxDepth: normMin + normRange,
            taperThick: taperThickRef.current,
            taperThin: taperThinRef.current,
            colorCycle: colorCycleRef.current,
            colorPhase: colorPhaseRef.current,
            colorSteps: colorStepsRef.current,
            dotMode: dotModeRef.current,
            dotSpacing: dotSpacingRef.current,
            patternPalette: DEFAULT_SPLAT_PATTERN_PALETTE,
          });
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.clearRect(0, 0, targetWidth, targetHeight);
          ctx.fillStyle = bgColorRef.current;
          ctx.fillRect(0, 0, targetWidth, targetHeight);
          ctx.globalCompositeOperation = blendModeRef.current;
          ctx.drawImage(splatCanvas, 0, 0, targetWidth, targetHeight);
          ctx.globalCompositeOperation = 'source-over';
          activeRenderMs += performance.now() - splatStartedAt;
          setRenderProgress({ current: effectiveMaxDepth + 2, total: effectiveMaxDepth + 2 });
          publishPerfMetrics();
          commitCompletedFrame();
          return;
        }

        const patternColoring = strokeColorModeRef.current === 'pattern';
        const depthPaths = patternColoring
          ? null
          : Array.from({ length: MAX_D + 1 }, () => new Path2D());
        const depthPatternPaths = patternColoring
          ? Array.from({ length: MAX_D + 1 }, () =>
            Array.from({ length: DEFAULT_SPLAT_PATTERN_PALETTE.length }, () => new Path2D()))
          : null;
        const depthPatternCounts = patternColoring
          ? Array.from({ length: MAX_D + 1 }, () => new Uint32Array(DEFAULT_SPLAT_PATTERN_PALETTE.length))
          : null;
        const allDepthCounts: Record<number, number> = {};
        let pathBuildStartedAt = performance.now();
        for (let segmentIndex = 0; segmentIndex < expanded.count; segmentIndex++) {
          const offset = segmentIndex * SEGMENT_STRIDE;
          const ax = expanded.segments[offset];
          const ay = expanded.segments[offset + 1];
          const bx = expanded.segments[offset + 2];
          const by = expanded.segments[offset + 3];
          const depth = Math.max(0, Math.min(MAX_D, Math.trunc(expanded.segments[offset + 4])));
          if (depthPaths) {
            depthPaths[depth].moveTo(ax, ay);
            depthPaths[depth].lineTo(bx, by);
          } else if (depthPatternPaths && depthPatternCounts) {
            const patternId = Math.max(
              0,
              Math.min(DEFAULT_SPLAT_PATTERN_PALETTE.length - 1, Math.trunc(expanded.segments[offset + 5])),
            );
            const path = depthPatternPaths[depth][patternId];
            path.moveTo(ax, ay);
            path.lineTo(bx, by);
            depthPatternCounts[depth][patternId]++;
          }
          allDepthCounts[depth] = (allDepthCounts[depth] || 0) + 1;

          if ((segmentIndex & 1023) === 1023) {
            if (isCancelled()) return;
            if (performance.now() - pathBuildStartedAt >= 10) {
              activeRenderMs += performance.now() - pathBuildStartedAt;
              await yieldToFrame();
              if (isCancelled()) return;
              pathBuildStartedAt = performance.now();
            }
          }
        }
        activeRenderMs += performance.now() - pathBuildStartedAt;
        if (isCancelled()) return;

        const depths = Array.from({ length: MAX_D + 1 }, (_, depth) => depth);
        const depthBatchSize = isDraggingSlider.current || stepActiveRef.current || accumulateRef.current
          ? depths.length
          : renderDelayRef.current > 0 || isPausedRef.current ? 1 : 8;
        let tLinearMin = 1, tLinearMax = 0;

        const renderDepthBatch = (batchStart: number) => {
          if (isCancelled()) return;
          const batchStartedAt = performance.now();
          const batchEnd = Math.min(batchStart + depthBatchSize, depths.length);
          const ctx2 = ctx;

          ctx2.save();
          ctx2.scale(dpr, dpr);
          ctx2.translate(w / 2 + capPanX, h / 2 + capPanY);
          ctx2.scale(capZoom, capZoom);
          if (capRot !== 0) ctx2.rotate(capRot * Math.PI / 180);
          ctx2.lineCap = 'round';
          ctx2.lineJoin = 'round';
          ctx2.globalAlpha = 1.0;
          ctx2.globalCompositeOperation = blendModeRef.current;

          const useDots = dotModeRef.current;
          const dotSpc = dotSpacingRef.current;

          for (let depthIndex = batchStart; depthIndex < batchEnd; depthIndex++) {
            const depth = depths[depthIndex];
            if (filterDepthRef.current !== null && depth !== filterDepthRef.current) continue;
            if (!allDepthCounts[depth]) continue;
            const tLinear = normalizeSplatDepth(depth, normMin, normMin + normRange);
            if (tLinear < tLinearMin) tLinearMin = tLinear;
            if (tLinear > tLinearMax) tLinearMax = tLinear;
            const tColor = getSplatLevelColorT(
              tLinear,
              colorCycleRef.current,
              colorPhaseRef.current,
              colorStepsRef.current,
            );
            const strokeColor = overrideColorRef.current
              ?? getDepthColor(tColor, colorARef.current, colorBRef.current);
            const lineWidth = getDepthWidth(tLinear, taperThickRef.current, taperThinRef.current) / capZoom;
            ctx2.lineWidth = lineWidth;
            ctx2.setLineDash(useDots ? [0.01, lineWidth * dotSpc] : []);
            if (patternColoring && depthPatternPaths && depthPatternCounts) {
              for (let patternId = 0; patternId < DEFAULT_SPLAT_PATTERN_PALETTE.length; patternId++) {
                if (depthPatternCounts[depth][patternId] === 0) continue;
                ctx2.strokeStyle = overrideColorRef.current
                  ?? DEFAULT_SPLAT_PATTERN_PALETTE[patternId];
                ctx2.stroke(depthPatternPaths[depth][patternId]);
              }
            } else if (depthPaths) {
              ctx2.strokeStyle = strokeColor;
              ctx2.stroke(depthPaths[depth]);
            }
          }
          ctx2.restore();
          activeRenderMs += performance.now() - batchStartedAt;

          setRenderProgress({ current: batchEnd, total: depths.length });
          const batchNum = Math.ceil(batchEnd / Math.max(depthBatchSize, 1));
          const totalBatches = Math.ceil(depths.length / Math.max(depthBatchSize, 1));
          setDebugInfo({
            clampedK, normMin, normRange, effectiveMaxDepth,
            depthCounts: { ...allDepthCounts },
            batchNum, totalBatches,
            tLinearMin: tLinearMin > tLinearMax ? 0 : tLinearMin,
            tLinearMax: tLinearMin > tLinearMax ? 0 : tLinearMax,
          });
          publishPerfMetrics();

          if (batchEnd < depths.length) {
            const advance = () => requestAnimationFrame(() => renderDepthBatch(batchEnd));
            if (isPausedRef.current) {
              stepBatchRef.current = advance;
            } else if (renderDelayRef.current > 0) {
              setTimeout(advance, renderDelayRef.current);
            } else {
              advance();
            }
            return;
          }

          commitCompletedFrame();
        };

        renderDepthBatch(0);
      } catch (error) {
        if (isCancelled()) return;
        console.error("Substitute Teacher breadth-first render failed:", error);
        setRenderStatus('idle');
        if (rendererModeRef.current === 'splat') {
          const message = error instanceof Error ? error.message : "WebGL2 could not complete this render.";
          setSplatError(message);
          setRendererMode('canvas');
          toast({
            title: "Splat SDF fell back to Canvas 2D",
            description: message,
            variant: "destructive",
          });
          return;
        }
        toast({
          title: "Fractal render failed",
          description: error instanceof Error ? error.message : "An unexpected rendering error occurred.",
          variant: "destructive",
        });
      }
    };
    void runRender();
  }, [basePath, ruleSequence, basePatternId, rulePatternIds, toast]);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Keep a stable ref so interval/callback closures never go stale.
  const renderSubstitutionRef = useRef(renderSubstitution);
  renderSubstitutionRef.current = renderSubstitution;

  useEffect(() => {
    if (rendererMode !== 'splat') {
      splatEngineRef.current?.dispose();
      splatEngineRef.current = null;
      return;
    }
    const canvas = splatCanvasRef.current;
    if (!canvas) return;
    try {
      const engine = new SplatBrushEngine(canvas);
      splatEngineRef.current = engine;
      setSplatError(null);
      return () => {
        if (splatEngineRef.current === engine) splatEngineRef.current = null;
        engine.dispose();
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Canvas 2D remains available as the fallback.";
      console.error("Could not initialize Substitute Teacher Splat SDF:", message);
      setSplatError(message);
      setRendererMode('canvas');
      toast({
        title: "Splat SDF could not start",
        description: message,
        variant: "destructive",
      });
      return undefined;
    }
  }, [rendererMode, toast]);

  useEffect(() => () => {
    renderGenRef.current++;
    if (doneTimeoutRef.current) clearTimeout(doneTimeoutRef.current);
    if (panZoomDebounceRef.current) clearTimeout(panZoomDebounceRef.current);
  }, []);

  // Replay all accumulated layers 0..upTo from scratch (used after zoom/pan or ◀ step).
  // Uses onRenderCompleteRef callback chaining so layers render strictly in sequence.
  const replayAccumulateLayers = useCallback((upTo: number) => {
    if (upTo < 0) {
      // Just clear the canvas to the background colour.
      const canvas = canvasRef.current; if (!canvas) return;
      const ctx = canvas.getContext('2d'); if (!ctx) return;
      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = bgColorRef.current;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      return;
    }
    let layer = 0;
    const renderLayer = () => {
      if (!layerColorsRef.current[layer]) layerColorsRef.current[layer] = goldenLayerColor(layer);
      stepDepthRef.current = layer; // keep ref in sync so effectiveMaxDepth uses the right cap
      filterDepthRef.current = layer;
      skipClearRef.current = layer > 0;
      overrideColorRef.current = layerColorsRef.current[layer];
      onRenderCompleteRef.current = () => {
        filterDepthRef.current = null; skipClearRef.current = false; overrideColorRef.current = null;
        layer++;
        if (layer <= upTo) { renderLayer(); }
      };
      accumulateRenderActiveRef.current = true; // mark as accumulate render before firing
      renderSubstitutionRef.current();
    };
    renderLayer();
  }, []); // no deps — accesses everything through refs

  // Keep the last completed frame under a live CSS transform while the gesture settles.
  useEffect(() => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    if (panZoomDebounceRef.current !== null) clearTimeout(panZoomDebounceRef.current);
    panZoomDebounceRef.current = setTimeout(() => {
      panZoomDebounceRef.current = null;
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        if (accumulateRef.current) {
          // Replay all layers so accumulated blend state is correct after pan/zoom.
          const upTo = stepActiveRef.current ? stepDepthRef.current : lastEffectiveMaxDepthRef.current;
          layerColorsRef.current = [];
          filterDepthRef.current = null; skipClearRef.current = false; overrideColorRef.current = null;
          replayAccumulateLayers(upTo);
        } else {
          renderSubstitution();
        }
      });
    }, 120);
    return () => {
      if (panZoomDebounceRef.current !== null) { clearTimeout(panZoomDebounceRef.current); panZoomDebounceRef.current = null; }
      if (rafRef.current !== null) { cancelAnimationFrame(rafRef.current); rafRef.current = null; }
    };
  }, [zoom, pan, rendererMode, brushMode, strokeColorMode, renderSubstitution, replayAccumulateLayers]);

  // Step mode: re-render when depth changes.  Accumulate mode handles its own
  // renders from button click handlers; this effect only fires in replace mode.
  useEffect(() => {
    if (!stepActive || accumulate) return;
    renderSubstitution();
  }, [stepDepth, stepActive, accumulate, renderSubstitution]);

  // Auto-play: advance one depth level on each tick.
  useEffect(() => {
    if (!autoPlay || !stepActive) return;
    const delay = Math.max(150, renderDelay || 600);
    const timer = setInterval(() => {
      if (accumulateRef.current) {
        // Additive mode: paint the next layer without going through the step-depth effect.
        const nextDepth = stepDepthRef.current + 1;
        if (nextDepth > 16) { setAutoPlay(false); return; }
        if (!layerColorsRef.current[nextDepth]) layerColorsRef.current[nextDepth] = goldenLayerColor(nextDepth);
        stepDepthRef.current = nextDepth;
        filterDepthRef.current = nextDepth;
        skipClearRef.current = true;
        overrideColorRef.current = layerColorsRef.current[nextDepth];
        onRenderCompleteRef.current = () => { filterDepthRef.current = null; skipClearRef.current = false; overrideColorRef.current = null; };
        setStepDepth(nextDepth);
        renderSubstitutionRef.current();
      } else {
        setStepDepth(d => {
          if (d >= 16) { setAutoPlay(false); return d; }
          return d + 1;
        });
      }
    }, delay);
    return () => clearInterval(timer);
  }, [autoPlay, stepActive, renderDelay, accumulate]);

  // Sliders and toggles:
  // • While dragging (isDraggingSlider=true): render immediately at draft depth (cap=3).
  // • Otherwise: debounce 80ms so rapid releases wait for you to pause.
  useEffect(() => {
    if (isDraggingSlider.current) {
      // Immediate draft render — cancel any pending debounce first
      if (debounceRef.current !== null) { clearTimeout(debounceRef.current); debounceRef.current = null; }
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(() => { rafRef.current = null; renderSubstitution(); });
      return;
    }
    if (debounceRef.current !== null) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      debounceRef.current = null;
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        // After slider release, if standalone accumulate is active, replay all layers at
        // the new depth so the accumulated image is rebuilt — not a plain palette render.
        if (accumulateRef.current && !stepActiveRef.current) {
          layerColorsRef.current = [];
          filterDepthRef.current = null; skipClearRef.current = false;
          overrideColorRef.current = null; onRenderCompleteRef.current = null;
          replayAccumulateLayers(lastEffectiveMaxDepthRef.current);
        } else {
          renderSubstitution();
        }
      });
    }, 80);
    return () => { if (debounceRef.current !== null) { clearTimeout(debounceRef.current); debounceRef.current = null; } };
  }, [sliderDepth, sliderMode, moreDetail, taperThick, taperThin, colorA, colorB, bgColor, capHigh, dotMode, dotSpacing, rotation, colorCycle, colorPhase, colorSteps, renderSubstitution]);

  // Auto-fit: on first mount, set zoom so the ~200-unit basePath fills ~85% of the
  // shorter canvas dimension instead of showing as a tiny square at zoom=1.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const short = Math.min(canvas.clientWidth, canvas.clientHeight);
    const fitZoom = (short / 200) * 0.85;
    setZoom(fitZoom > 1 ? fitZoom : 1);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // run once on mount only

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const nextZoom = Math.max(0.01, Math.min(1e6, zoomRef.current * (e.deltaY < 0 ? 1.15 : 0.87)));
    zoomRef.current = nextZoom;
    setZoom(nextZoom);
    applySnapshotTransform(nextZoom, panRef.current);
  };
  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    setIsDragging(true);
    isDraggingRef.current = true;
    dragStartRef.current = { x: e.clientX - panRef.current.x, y: e.clientY - panRef.current.y };
  };
  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return;
    const nextPan = { x: e.clientX - dragStartRef.current.x, y: e.clientY - dragStartRef.current.y };
    panRef.current = nextPan;
    setPan(nextPan);
    applySnapshotTransform(zoomRef.current, nextPan);
  };
  const handleMouseUp = () => { setIsDragging(false); isDraggingRef.current = false; };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    e.preventDefault();
    const viewport = viewportRef.current;
    if (!viewport) return;
    const rect = viewport.getBoundingClientRect();
    if (e.touches.length === 1) {
      const t = e.touches[0];
      setIsDragging(true); isDraggingRef.current = true;
      dragStartRef.current = { x: t.clientX - panRef.current.x, y: t.clientY - panRef.current.y };
      touchRef.current = { lastDist: null, lastCenter: null, initialDist: null };
      setPinchAnchor(null);
    } else if (e.touches.length === 2) {
      setIsDragging(false); isDraggingRef.current = false;
      const t1 = e.touches[0], t2 = e.touches[1];
      const dist = Math.max(0.01, Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY));
      const center = { x: (t1.clientX + t2.clientX) / 2 - rect.left, y: (t1.clientY + t2.clientY) / 2 - rect.top };
      touchRef.current = {
        lastDist: dist,
        lastCenter: center,
        initialDist: Math.max(dist, 0.01),
      };
      setPinchAnchor({ ...center, scale: 1 });
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    e.preventDefault();
    const viewport = viewportRef.current;
    if (!viewport) return;
    const rect = viewport.getBoundingClientRect();
    if (e.touches.length === 1 && isDraggingRef.current) {
      const t = e.touches[0];
      const nextPan = { x: t.clientX - dragStartRef.current.x, y: t.clientY - dragStartRef.current.y };
      panRef.current = nextPan;
      setPan(nextPan);
      applySnapshotTransform(zoomRef.current, nextPan);
    } else if (e.touches.length === 2 && touchRef.current.lastDist !== null && touchRef.current.lastCenter !== null) {
      const t1 = e.touches[0], t2 = e.touches[1];
      const dist = Math.max(0.01, Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY));
      const center = { x: (t1.clientX + t2.clientX) / 2 - rect.left, y: (t1.clientY + t2.clientY) / 2 - rect.top };
      const factor = dist / touchRef.current.lastDist!;
      const newZoom = Math.max(0.01, Math.min(1e6, zoomRef.current * factor));
      const cCx = rect.width / 2, cCy = rect.height / 2;
      const previousX = touchRef.current.lastCenter.x - cCx;
      const previousY = touchRef.current.lastCenter.y - cCy;
      const currentX = center.x - cCx;
      const currentY = center.y - cCy;
      const wx = (previousX - panRef.current.x) / zoomRef.current;
      const wy = (previousY - panRef.current.y) / zoomRef.current;
      // Update refs immediately so the next touchmove frame (which arrives before
      // React re-renders) reads fresh values instead of lagging one render behind.
      const newPan = { x: currentX - wx * newZoom, y: currentY - wy * newZoom };
      zoomRef.current = newZoom;
      panRef.current = newPan;
      setZoom(newZoom);
      setPan(newPan);
      applySnapshotTransform(newZoom, newPan);
      const initialDist = touchRef.current.initialDist ?? dist;
      const gestureScale = Math.max(0.8, Math.min(1.35, 1 + (dist / initialDist - 1) * 0.16));
      setPinchAnchor({ ...center, scale: gestureScale });
      touchRef.current = { lastDist: dist, lastCenter: center, initialDist };
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (e.touches.length < 2) {
      touchRef.current = { lastDist: null, lastCenter: null, initialDist: null };
      setPinchAnchor(null);
    }
    if (e.touches.length === 1) {
      // panRef.current is fresh (updated immediately in handleTouchMove above),
      // so dragStartRef is computed from the correct current pan.
      const t = e.touches[0];
      setIsDragging(true); isDraggingRef.current = true;
      dragStartRef.current = { x: t.clientX - panRef.current.x, y: t.clientY - panRef.current.y };
    } else {
      setIsDragging(false); isDraggingRef.current = false;
    }
  };

  // iOS fires touchcancel when its system gesture recognizer wins (long-press context menu,
  // drag-to-select, etc.). Without this handler the drag/pinch refs stay stuck at stale
  // values and the next touch jumps to a wrong position.
  const handleTouchCancel = () => {
    setIsDragging(false);
    isDraggingRef.current = false;
    touchRef.current = { lastDist: null, lastCenter: null, initialDist: null };
    setPinchAnchor(null);
  };

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 100, background: '#0a0a0c' }}>
      <div
        ref={viewportRef}
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={() => { if (isDraggingRef.current) handleMouseUp(); }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchCancel}
        style={{
          position: 'absolute', inset: 0, overflow: 'hidden',
          cursor: isDragging ? 'grabbing' : 'grab', touchAction: 'none',
        }}
      >
        <canvas
          ref={canvasRef}
          style={{
            position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block',
            pointerEvents: 'none', transform: 'none', transformOrigin: '0 0',
          }}
        />
        {pinchAnchor && (
          <svg
            aria-hidden="true"
            viewBox="0 0 48 48"
            style={{
              position: 'absolute', left: pinchAnchor.x, top: pinchAnchor.y,
              width: 48, height: 48, marginLeft: -24, marginTop: -24,
              transform: `scale(${pinchAnchor.scale})`, transformOrigin: 'center',
              pointerEvents: 'none', opacity: 0.78, zIndex: 1,
              filter: 'drop-shadow(0 1px 4px rgba(0,0,0,0.8))',
            }}
          >
            <circle cx="24" cy="24" r="17" fill="rgba(10,18,30,0.28)" stroke="rgba(190,225,255,0.86)" strokeWidth="1.5" />
            <circle cx="24" cy="24" r="3" fill="rgba(215,240,255,0.92)" />
            <path d="M24 2v10M24 36v10M2 24h10M36 24h10" stroke="rgba(190,225,255,0.82)" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        )}
      </div>
      <canvas
        ref={splatCanvasRef}
        aria-hidden="true"
        style={{
          position: 'fixed', left: -10000, top: -10000, width: 1, height: 1,
          opacity: 0, pointerEvents: 'none',
        }}
      />

      {/* Render progress / done overlay */}
      <style>{`
        @keyframes awl16-blink { 0%,100%{opacity:1} 50%{opacity:0} }
        .awl16-done { animation: awl16-blink 0.32s step-end 5 forwards; }
      `}</style>
      {(renderStatus === 'rendering' || renderStatus === 'done') && (
        <div style={{
          position: 'absolute', bottom: 54, right: 16, pointerEvents: 'none', userSelect: 'none',
          fontFamily: 'monospace', fontSize: '11px', fontWeight: 600, letterSpacing: '0.3px',
          background: 'rgba(0,0,0,0.72)', border: '1px solid #333', borderRadius: 6, padding: '4px 10px',
        }}>
          {renderStatus === 'rendering' && renderProgress.total > 0 && (
            <span style={{ color: '#7799cc' }}>
              Rendering {renderProgress.current} / {renderProgress.total}
            </span>
          )}
          {renderStatus === 'done' && (
            <span className="awl16-done" style={{ color: '#55cc88' }}>Done</span>
          )}
        </div>
      )}

      {/* Compact performance and quality-cap diagnostics. */}
      <div style={{
        position: 'absolute', left: 12, bottom: 12, zIndex: 110, pointerEvents: 'auto',
        maxWidth: 'min(360px, calc(100vw - 24px))',
        color: '#d6d6d6', fontFamily: 'monospace', fontSize: 11,
        background: 'rgba(0,0,0,0.84)', border: '1px solid #383838', borderRadius: 7,
        padding: 7, boxShadow: '0 2px 12px rgba(0,0,0,0.35)',
      }}>
        <button
          type="button"
          onClick={() => setPerfOpen(open => !open)}
          aria-expanded={perfOpen}
          style={{
            display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: 2,
            color: '#c8c8c8', background: 'transparent', border: 0, cursor: 'pointer',
            font: 'inherit', textAlign: 'left',
          }}
        >
          <span>{perfOpen ? '▾' : '▸'} Perf / Cap</span>
          {perfMetrics.capReason === 'seg_cap' || perfMetrics.capReason === 'depth_cap'
            ? <span style={{ color: '#ffb36b' }}>Quality cap: {perfMetrics.capReason}</span>
            : perfMetrics.capReason === 'bounds_cap'
              ? <span style={{ color: '#e4ca78' }}>Culling disabled: large bound</span>
              : null}
        </button>
        {perfOpen && (
          <div style={{ display: 'grid', gap: 5, marginTop: 7, minWidth: 250 }}>
            {perfMetrics.capReason === 'seg_cap' || perfMetrics.capReason === 'depth_cap'
              ? <strong style={{ color: '#ffb36b' }}>Quality cap reached ({perfMetrics.capReason})</strong>
              : perfMetrics.capReason === 'bounds_cap'
                ? <strong style={{ color: '#e4ca78' }}>Culling disabled for a large subtree bound</strong>
                : <span style={{ color: '#81d49a' }}>No quality cap reached</span>}
            <span>Render: {perfMetrics.renderMs.toFixed(1)} ms active</span>
            <span>Visible starting segments: {perfMetrics.visibleChunks} / {perfMetrics.totalChunks}</span>
            <span>Main segments: {perfMetrics.renderedSegments} / {capHigh ? '1,200,000' : '300,000'}</span>
            <span>Depth reached: {perfMetrics.maxDepthReached} / {perfMetrics.adaptiveMaxDepth}</span>
            <label style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer', paddingTop: 3 }}>
              <input
                type="checkbox"
                checked={bypassCulling}
                onChange={event => {
                  const next = event.currentTarget.checked;
                  bypassCullingRef.current = next;
                  setBypassCulling(next);
                  renderSubstitution();
                }}
              />
              Bypass Culling (Ref)
            </label>
            {perfMetrics.cullingBypassed && (
              <span style={{ color: '#a9b8d0' }}>Reference is conclusive only if no other caps are reached.</span>
            )}
          </div>
        )}
      </div>

      {/* Recursion depth slider + ABS/REL toggle */}
      <div style={{ position: 'absolute', top: 12, left: '50%', transform: 'translateX(-50%)', display: 'flex', alignItems: 'center', gap: 10, background: 'rgba(0,0,0,0.80)', border: '1px solid #333', borderRadius: 8, padding: '6px 14px', pointerEvents: 'all' }}>
        <button
          onClick={() => setSliderMode(m => m === 'abs' ? 'rel' : 'abs')}
          style={{ fontFamily: 'monospace', fontSize: '11px', fontWeight: 700, padding: '3px 8px', borderRadius: 4, border: 'none', cursor: 'pointer', minWidth: 36,
            background: sliderMode === 'abs' ? '#2255CC' : '#7722CC',
            color: '#fff', letterSpacing: '0.5px' }}
        >
          {sliderMode === 'abs' ? 'ABS' : 'REL'}
        </button>
        <span style={{ fontFamily: 'monospace', fontSize: '11px', color: '#888', whiteSpace: 'nowrap' }}>depth</span>
        <input
          type="range" min={sliderMode === 'abs' ? 1 : 0} max={sliderMode === 'abs' ? 12 : 8} step={1}
          value={sliderDepth}
          onChange={e => setSliderDepth(Number(e.target.value))}
          onPointerDown={() => { isDraggingSlider.current = true; }}
          onPointerUp={() => { isDraggingSlider.current = false; renderSubstitution(); }}
          style={{ width: 120, accentColor: sliderMode === 'abs' ? '#2255CC' : '#7722CC', cursor: 'pointer' }}
        />
        <span style={{ fontFamily: 'monospace', fontSize: '13px', fontWeight: 700, color: sliderMode === 'abs' ? '#4488FF' : '#AA55FF', minWidth: 32 }}>
          {sliderMode === 'abs' ? sliderDepth : `+${sliderDepth}`}
        </span>
        <div style={{ width: 1, height: 20, background: '#444', margin: '0 2px' }} />
        <button
          onClick={() => setMoreDetail(m => !m)}
          title="Add +2 depth levels on top of slider"
          style={{ fontFamily: 'monospace', fontSize: '11px', fontWeight: 700, padding: '3px 8px', borderRadius: 4, border: 'none', cursor: 'pointer',
            background: moreDetail ? '#CC5500' : 'rgba(255,255,255,0.08)',
            color: moreDetail ? '#fff' : '#888', letterSpacing: '0.5px', whiteSpace: 'nowrap' }}
        >
          {moreDetail ? '⊕ +2 on' : '⊕ +2'}
        </button>
        <div style={{ width: 1, height: 20, background: '#444', margin: '0 2px' }} />
        <button
          onClick={() => setCapHigh(c => !c)}
          title="Raise segment cap from 300k to 1.2M — more detail at high zoom, no skeleton"
          style={{ fontFamily: 'monospace', fontSize: '11px', fontWeight: 700, padding: '3px 8px', borderRadius: 4, border: 'none', cursor: 'pointer',
            background: capHigh ? '#7a1a1a' : 'rgba(255,255,255,0.08)',
            color: capHigh ? '#ff9999' : '#888', letterSpacing: '0.5px', whiteSpace: 'nowrap' }}
        >
          {capHigh ? 'Cap ↑ on' : 'Cap ↑'}
        </button>
      </div>

      {/* Stroke width, canvas background, and line texture controls */}
      <div style={{
        position: 'absolute', top: 54, left: '50%', transform: 'translateX(-50%)',
        display: 'flex', alignItems: 'center', gap: 9, maxWidth: 'calc(100vw - 20px)',
        overflowX: 'auto', touchAction: 'pan-x', background: 'rgba(0,0,0,0.80)',
        border: '1px solid #333', borderRadius: 8, padding: '6px 14px',
        pointerEvents: 'all', whiteSpace: 'nowrap',
      }}>
        <span style={{ fontFamily: 'monospace', fontSize: '10px', fontWeight: 700, color: '#aaa' }}>Stroke Width</span>
        <span title="Line width at the shallowest drawn recursion level" style={{ fontFamily: 'monospace', fontSize: '11px', color: '#888' }}>Start</span>
        <input
          type="range" min={0.09} max={6} step={0.01}
          aria-label="Start width"
          data-testid="input-start-width"
          value={taperThick}
          onChange={e => setTaperThick(Number(e.target.value))}
          onPointerDown={() => { isDraggingSlider.current = true; }}
          onPointerUp={() => { isDraggingSlider.current = false; renderSubstitution(); }}
          title="Start width: shallowest drawn recursion level"
          style={{ width: 80, accentColor: '#FF8C00', cursor: 'pointer' }}
        />
        <span style={{ fontFamily: 'monospace', fontSize: '12px', fontWeight: 700, color: '#FF8C00', minWidth: 28 }}>{taperThick.toFixed(1)}</span>
        <div style={{ width: 1, height: 20, background: '#333' }} />
        <span title="Line width at the deepest drawn recursion level" style={{ fontFamily: 'monospace', fontSize: '11px', color: '#888' }}>Deep</span>
        <input
          type="range" min={0.05} max={2} step={0.05}
          aria-label="Deep width"
          data-testid="input-deep-width"
          value={taperThin}
          onChange={e => setTaperThin(Number(e.target.value))}
          onPointerDown={() => { isDraggingSlider.current = true; }}
          onPointerUp={() => { isDraggingSlider.current = false; renderSubstitution(); }}
          title="Deep width: deepest drawn recursion level"
          style={{ width: 70, accentColor: '#FF8C00', cursor: 'pointer' }}
        />
        <span style={{ fontFamily: 'monospace', fontSize: '12px', fontWeight: 700, color: '#FF8C00', minWidth: 28 }}>{taperThin.toFixed(2)}</span>
        <div style={{ width: 1, height: 20, background: '#333' }} />
        <span style={{ fontFamily: 'monospace', fontSize: '10px', fontWeight: 700, color: '#aaa' }}>Canvas</span>
        <span style={{ fontFamily: 'monospace', fontSize: '11px', color: '#888' }}>Background</span>
        <input
          type="color"
          aria-label="Canvas background"
          data-testid="input-canvas-background"
          value={bgColor}
          onChange={e => setBgColor(e.target.value)}
          style={{ width: 28, height: 22, border: 'none', borderRadius: 4, cursor: 'pointer', background: 'none', padding: 0 }}
          title="Canvas background only"
        />
        <div style={{ width: 1, height: 20, background: '#333' }} />
        <span style={{ fontFamily: 'monospace', fontSize: '10px', fontWeight: 700, color: '#aaa' }}>Stroke</span>
        <button
          onClick={() => setDotMode(m => !m)}
          aria-label="Toggle dotted strokes"
          data-testid="button-dot-mode"
          title="Break strokes into dots"
          style={{ fontFamily: 'monospace', fontSize: '11px', fontWeight: 700, padding: '3px 8px', borderRadius: 4, border: 'none', cursor: 'pointer',
            background: dotMode ? '#1a4a1a' : 'rgba(255,255,255,0.08)',
            color: dotMode ? '#88ee88' : '#888', letterSpacing: '0.5px', whiteSpace: 'nowrap' }}
        >
          {dotMode ? 'dots on' : 'dots'}
        </button>
        <span style={{ fontFamily: 'monospace', fontSize: '11px', color: dotMode ? '#888' : '#444' }}>gap</span>
        <input
          type="range" min={1.0} max={8.0} step={0.1}
          aria-label="Dot gap"
          data-testid="input-dot-gap"
          value={dotSpacing}
          onChange={e => setDotSpacing(Number(e.target.value))}
          onPointerDown={() => { isDraggingSlider.current = true; }}
          onPointerUp={() => { isDraggingSlider.current = false; renderSubstitution(); }}
          disabled={!dotMode}
          style={{ width: 60, accentColor: '#88ee88', cursor: dotMode ? 'pointer' : 'default', opacity: dotMode ? 1 : 0.35 }}
        />
        <span style={{ fontFamily: 'monospace', fontSize: '12px', fontWeight: 700, color: dotMode ? '#88ee88' : '#444', minWidth: 28 }}>{dotSpacing.toFixed(1)}×</span>
      </div>

      {/* Stroke color mode and level-gradient controls */}
      <div style={{
        position: 'absolute', top: 100, left: '50%', transform: 'translateX(-50%)',
        display: 'flex', alignItems: 'center', gap: 8, maxWidth: 'calc(100vw - 20px)',
        overflowX: 'auto', touchAction: 'pan-x', background: 'rgba(0,0,0,0.80)',
        border: '1px solid #333', borderRadius: 8, padding: '6px 12px',
        pointerEvents: 'all', whiteSpace: 'nowrap',
      }}>
        <span style={{ fontFamily: 'monospace', fontSize: '10px', fontWeight: 700, color: '#aaa' }}>Stroke Color</span>
        <select
          value={strokeColorMode}
          onChange={event => setStrokeColorMode(event.currentTarget.value as SplatColorMode)}
          aria-label="Stroke color mode"
          data-testid="select-stroke-color-mode"
          title="Choose depth-level colors or the shared A–Q pattern palette"
          style={{
            padding: '4px 6px', borderRadius: 5, border: '1px solid #444',
            background: '#17191f', color: '#ddd', font: '11px monospace',
          }}
        >
          <option value="depth">By Level</option>
          <option value="pattern">By Pattern (A–Q)</option>
        </select>
        <span style={{ width: 1, height: 20, background: '#333' }} />
        <span style={{ fontFamily: 'monospace', fontSize: '11px', color: strokeColorMode === 'depth' ? '#888' : '#444' }}>Start</span>
        <input
          type="color"
          aria-label="Start color"
          data-testid="input-start-color"
          value={colorA}
          onChange={e => setColorA(e.target.value)}
          disabled={strokeColorMode === 'pattern'}
          title="Start color at the shallowest drawn level"
          style={{ width: 28, height: 22, border: 'none', borderRadius: 4, cursor: strokeColorMode === 'depth' ? 'pointer' : 'default',
            background: 'none', padding: 0, opacity: strokeColorMode === 'depth' ? 1 : 0.35 }}
        />
        <span style={{ fontFamily: 'monospace', fontSize: '11px', color: strokeColorMode === 'depth' ? '#888' : '#444' }}>End</span>
        <input
          type="color"
          aria-label="End color"
          data-testid="input-end-color"
          value={colorB}
          onChange={e => setColorB(e.target.value)}
          disabled={strokeColorMode === 'pattern'}
          title="End color at the deepest drawn level"
          style={{ width: 28, height: 22, border: 'none', borderRadius: 4, cursor: strokeColorMode === 'depth' ? 'pointer' : 'default',
            background: 'none', padding: 0, opacity: strokeColorMode === 'depth' ? 1 : 0.35 }}
        />
        <div style={{ width: 1, height: 20, background: '#333' }} />
        <span title="Number of Start-to-End color repeats across the drawn levels"
          style={{ fontFamily: 'monospace', fontSize: '11px', color: strokeColorMode === 'depth' ? '#888' : '#444' }}>Repeat</span>
        <input
          type="range" min={1} max={8} step={0.1}
          aria-label="Color repeat"
          data-testid="input-color-repeat"
          value={colorCycle}
          onChange={e => setColorCycle(Number(e.target.value))}
          onPointerDown={() => { isDraggingSlider.current = true; }}
          onPointerUp={() => { isDraggingSlider.current = false; renderSubstitution(); }}
          disabled={strokeColorMode === 'pattern'}
          title="Repeats the Start-to-End gradient; each cycle intentionally resets"
          style={{ width: 72, accentColor: '#cc88ff', cursor: strokeColorMode === 'depth' ? 'pointer' : 'default',
            opacity: strokeColorMode === 'depth' ? 1 : 0.35 }}
        />
        <span style={{ fontFamily: 'monospace', fontSize: '12px', fontWeight: 700,
          color: strokeColorMode === 'depth' ? '#cc88ff' : '#444', minWidth: 28 }}>
          {colorCycle.toFixed(1)}×
        </span>
        <div style={{ width: 1, height: 20, background: '#333' }} />
        <span title="Wrapping offset: 0 and 1 are equivalent"
          style={{ fontFamily: 'monospace', fontSize: '11px', color: strokeColorMode === 'depth' ? '#888' : '#444' }}>Shift</span>
        <input
          type="range" min={0} max={1} step={0.01}
          aria-label="Color shift"
          data-testid="input-color-shift"
          value={colorPhase}
          onChange={e => setColorPhase(Number(e.target.value))}
          onPointerDown={() => { isDraggingSlider.current = true; }}
          onPointerUp={() => { isDraggingSlider.current = false; renderSubstitution(); }}
          disabled={strokeColorMode === 'pattern'}
          title="Wrapping offset from 0 to 1; 0 and 1 are equivalent"
          style={{ width: 72, accentColor: '#cc88ff', cursor: strokeColorMode === 'depth' ? 'pointer' : 'default',
            opacity: strokeColorMode === 'depth' ? 1 : 0.35 }}
        />
        <span style={{ fontFamily: 'monospace', fontSize: '12px', fontWeight: 700,
          color: strokeColorMode === 'depth' ? '#cc88ff' : '#444', minWidth: 32 }}>
          {colorPhase.toFixed(2)}
        </span>
        <div style={{ width: 1, height: 20, background: '#333' }} />
        <span title="Smooth uses a continuous gradient; larger values create exactly that many flat bands"
          style={{ fontFamily: 'monospace', fontSize: '11px', color: strokeColorMode === 'depth' ? '#888' : '#444' }}>Bands</span>
        <input
          type="range" min={1} max={8} step={1}
          aria-label="Color bands"
          data-testid="input-color-bands"
          value={colorSteps}
          onChange={e => setColorSteps(Number(e.target.value))}
          onPointerDown={() => { isDraggingSlider.current = true; }}
          onPointerUp={() => { isDraggingSlider.current = false; renderSubstitution(); }}
          disabled={strokeColorMode === 'pattern'}
          title="1 is Smooth; 2 or more creates that exact number of evenly spaced bands"
          style={{ width: 58, accentColor: '#ff88cc', cursor: strokeColorMode === 'depth' ? 'pointer' : 'default',
            opacity: strokeColorMode === 'depth' ? 1 : 0.35 }}
        />
        <span style={{ fontFamily: 'monospace', fontSize: '11px', fontWeight: 700,
          color: strokeColorMode !== 'depth' ? '#444' : colorSteps > 1 ? '#ff88cc' : '#777', minWidth: 32 }}>
          {colorSteps === 1 ? 'Smooth' : colorSteps}
        </span>
      </div>

      {/* Rotation + bg row */}
      <div style={{ position: 'absolute', top: 146, left: '50%', transform: 'translateX(-50%)', display: 'flex', alignItems: 'center', gap: 10, background: 'rgba(0,0,0,0.80)', border: '1px solid #333', borderRadius: 8, padding: '6px 14px', pointerEvents: 'all', whiteSpace: 'nowrap' }}>
        <span style={{ fontFamily: 'monospace', fontSize: '11px', color: '#888' }}>rotate</span>
        <input
          type="range" min={-180} max={180} step={1}
          value={rotation}
          onChange={e => setRotation(Number(e.target.value))}
          onPointerDown={() => { isDraggingSlider.current = true; }}
          onPointerUp={() => { isDraggingSlider.current = false; renderSubstitution(); }}
          style={{ width: 140, accentColor: '#aa88ff', cursor: 'pointer' }}
        />
        <span style={{ fontFamily: 'monospace', fontSize: '12px', fontWeight: 700, color: '#aa88ff', minWidth: 40 }}>{rotation}°</span>
        <button
          onClick={() => setRotation(0)}
          disabled={rotation === 0}
          style={{ fontFamily: 'monospace', fontSize: '11px', fontWeight: 700, padding: '3px 8px', borderRadius: 4, border: 'none',
            cursor: rotation === 0 ? 'default' : 'pointer',
            background: 'rgba(255,255,255,0.08)',
            color: rotation === 0 ? '#444' : '#aa88ff', letterSpacing: '0.5px' }}
        >
          reset
        </button>
      </div>

      {/* Optional WebGL2 capsule renderer; Canvas 2D remains the default and fallback. */}
      <div style={{
        position: 'absolute', top: 192, left: '50%', transform: 'translateX(-50%)',
        display: 'flex', alignItems: 'center', gap: 6, maxWidth: 'calc(100vw - 20px)',
        overflowX: 'auto', background: 'rgba(0,0,0,0.84)', border: '1px solid #333',
        borderRadius: 8, padding: '5px 8px', pointerEvents: 'all', whiteSpace: 'nowrap',
      }}>
        <span style={{ fontFamily: 'monospace', fontSize: 10, color: '#888' }}>Renderer</span>
        <button
          type="button"
          onClick={() => setRendererMode('canvas')}
          aria-pressed={rendererMode === 'canvas'}
          style={{
            padding: '4px 8px', borderRadius: 5, border: '1px solid #444', cursor: 'pointer',
            background: rendererMode === 'canvas' ? '#204b83' : '#17191f',
            color: rendererMode === 'canvas' ? '#e5f1ff' : '#888', font: '11px monospace',
          }}
        >
          Canvas 2D
        </button>
        <button
          type="button"
          onClick={() => {
            renderGenRef.current++;
            setSplatError(null);
            setRendererMode('splat');
          }}
          aria-pressed={rendererMode === 'splat'}
          style={{
            padding: '4px 8px', borderRadius: 5, border: '1px solid #444', cursor: 'pointer',
            background: rendererMode === 'splat' ? '#137a47' : '#17191f',
            boxShadow: rendererMode === 'splat' ? '0 0 9px #49e89a88, inset 0 0 0 1px #78ffb6' : 'none',
            color: rendererMode === 'splat' ? '#ffffff' : '#888', font: '11px monospace',
          }}
        >
          {rendererMode === 'splat' ? '● Splat SDF' : '○ Splat SDF'}
        </button>
        <select
          value={brushMode}
          onChange={event => setBrushMode(event.currentTarget.value as SplatBrushMode)}
          aria-label="Splat brush"
          title="Splat brush mode"
          style={{
            padding: '4px 6px', borderRadius: 5, border: '1px solid #444',
            background: '#17191f', color: rendererMode === 'splat' ? '#ddd' : '#777',
            font: '11px monospace', opacity: rendererMode === 'splat' ? 1 : 0.65,
          }}
        >
          <option value="ink">Ink</option>
          <option value="dry">Dry Brush</option>
          <option value="fur">Fur</option>
        </select>
      </div>
      {splatError && (
        <div role="alert" style={{
          position: 'absolute', top: 238, left: '50%', transform: 'translateX(-50%)',
          width: 'min(540px, calc(100vw - 24px))', maxHeight: 100, overflowY: 'auto',
          padding: '7px 10px', borderRadius: 6, border: '1px solid #b96b40',
          background: 'rgba(35,16,8,0.94)', color: '#ffd5b5', font: '11px monospace',
          overflowWrap: 'anywhere',
        }}>
          Splat SDF could not start. Canvas 2D is active. {splatError}
        </div>
      )}

      {/* Big school-bus orange zoom readout + segs inline */}
      <div style={{ position: 'absolute', bottom: 24, left: '50%', transform: 'translateX(-50%)', pointerEvents: 'none', textAlign: 'center' }}>
        <div style={{ fontFamily: 'monospace', fontWeight: 900, fontSize: '64px', lineHeight: 1, color: '#FF8C00', textShadow: '0 0 20px #FF8C00, 0 2px 8px #000', letterSpacing: '-2px' }}>
          {zoom >= 1000 ? `${(zoom / 1000).toFixed(2)}k` : zoom.toFixed(1)}×
        </div>
        <div style={{ fontFamily: 'monospace', fontSize: '12px', color: '#5599FF', marginTop: 4, letterSpacing: '0.5px' }}>
          {stats.segments.toLocaleString()} segs &nbsp;·&nbsp; depth {stats.depth}
        </div>
      </div>
      {/* Save button in zoom overlay */}
      <button
        onClick={() => { if (canvasRef.current) { saveCanvasAs(canvasRef.current, 'Substitute Teacher Zoom', `sub-teacher-zoom-${Date.now()}.jpg`); writeSnapshot(); } }}
        style={{ position: 'absolute', bottom: 28, right: 16, background: 'rgba(0,0,0,0.75)', color: '#5599FF', border: '1px solid #5599FF55', borderRadius: 6, padding: '7px 14px', fontSize: '12px', cursor: 'pointer', fontFamily: 'monospace', display: 'flex', alignItems: 'center', gap: 6 }}
      >
        ↓ Save JPEG
      </button>
      {/* Crash-recovery restore banner — appears when saved sequence matches */}
      {pendingSnap && !snapDismissed && (
        <div style={{ position: 'absolute', bottom: 72, left: 16, display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(0,0,0,0.90)', border: '1px solid #5599FF44', borderRadius: 8, padding: '8px 12px', pointerEvents: 'all', zIndex: 10 }}>
          <span style={{ fontFamily: 'monospace', fontSize: '11px', color: '#aaa' }}>
            ↺ [{pendingSnap.seqIds.join('→')}] · {Math.round((Date.now() - pendingSnap.timestamp) / 60000)}m ago
          </span>
          <button
            onClick={() => applySnapshot(pendingSnap)}
            style={{ fontFamily: 'monospace', fontSize: '11px', fontWeight: 700, padding: '3px 10px', borderRadius: 4, border: 'none', cursor: 'pointer', background: '#1a3a6a', color: '#5599FF' }}
          >
            Restore
          </button>
          <button
            onClick={() => setSnapDismissed(true)}
            style={{ fontFamily: 'monospace', fontSize: '11px', padding: '3px 6px', borderRadius: 4, border: 'none', cursor: 'pointer', background: 'rgba(255,255,255,0.08)', color: '#666' }}
          >
            ✕
          </button>
        </div>
      )}
      <button
        onClick={onExit}
        style={{ position: 'absolute', top: 12, left: 12, background: 'rgba(0,0,0,0.75)', color: '#fff', border: '1px solid #555', borderRadius: 6, padding: '6px 14px', fontSize: '13px', cursor: 'pointer', fontFamily: 'monospace' }}
      >
        ← BACK
      </button>

      {/* Depth-step row — bottom centre, above zoom readout */}
      <div style={{ position: 'absolute', bottom: 110, left: '50%', transform: 'translateX(-50%)', display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(0,0,0,0.85)', border: `1px solid ${stepActive ? '#ffaa0066' : '#333'}`, borderRadius: 8, padding: '6px 14px', pointerEvents: 'all', whiteSpace: 'nowrap' }}>
        {/* Debug toggle — lives here so it's always findable */}
        <button
          onClick={() => setShowDebug(d => !d)}
          style={{ fontFamily: 'monospace', fontSize: '11px', fontWeight: 700, padding: '3px 10px', borderRadius: 4, border: 'none', cursor: 'pointer', background: showDebug ? 'rgba(255,200,0,0.2)' : 'rgba(255,255,255,0.08)', color: showDebug ? '#ffcc00' : '#666', letterSpacing: '0.5px' }}
        >
          {showDebug ? 'debug ✓' : 'debug'}
        </button>
        <div style={{ width: 1, height: 20, background: '#333' }} />
        {/* Toggle step mode on/off */}
        <button
          onClick={() => {
            const next = !stepActive;
            setStepActive(next);
            setAutoPlay(false);
            if (next) {
              setStepDepth(0);
              stepDepthRef.current = 0;
              if (accumulateRef.current) { layerColorsRef.current = []; replayAccumulateLayers(0); }
            } else {
              filterDepthRef.current = null; skipClearRef.current = false;
              overrideColorRef.current = null; onRenderCompleteRef.current = null;
              // If accum is still on, rebuild the layered image at full depth rather
              // than showing a plain palette render that wipes the accumulated colours.
              if (accumulateRef.current) {
                layerColorsRef.current = [];
                replayAccumulateLayers(lastEffectiveMaxDepthRef.current);
              } else {
                renderSubstitution();
              }
            }
          }}
          style={{ fontFamily: 'monospace', fontSize: '11px', fontWeight: 700, padding: '3px 10px', borderRadius: 4, border: 'none', cursor: 'pointer', background: stepActive ? 'rgba(255,170,0,0.25)' : 'rgba(255,255,255,0.08)', color: stepActive ? '#ffaa00' : '#666', letterSpacing: '0.5px' }}
        >
          step mode
        </button>
        <div style={{ width: 1, height: 20, background: '#333' }} />
        {/* Depth display — shows layer colour swatch in accumulate mode */}
        <span style={{
          fontFamily: 'monospace', fontSize: '13px', fontWeight: 900, minWidth: 52, textAlign: 'center', letterSpacing: '-0.5px',
          color: stepActive ? (accumulate && layerColorsRef.current[stepDepth] ? layerColorsRef.current[stepDepth] : '#ffaa00') : '#444',
        }}>
          {stepActive ? `d = ${stepDepth}` : '——'}
        </span>
        <div style={{ width: 1, height: 20, background: '#333' }} />
        {/* Back ◀ — in accumulate: full replay to newDepth; in replace: setStepDepth */}
        <button
          onClick={() => {
            setAutoPlay(false);
            const newD = Math.max(0, stepDepth - 1);
            setStepDepth(newD);
            stepDepthRef.current = newD;
            if (accumulate) { replayAccumulateLayers(newD); }
          }}
          disabled={!stepActive || stepDepth === 0}
          style={{ fontFamily: 'monospace', fontSize: '13px', fontWeight: 700, padding: '3px 8px', borderRadius: 4, border: 'none', cursor: stepActive && stepDepth > 0 ? 'pointer' : 'default', background: 'rgba(255,255,255,0.08)', color: stepActive && stepDepth > 0 ? '#fff' : '#333' }}
        >◀</button>
        {/* Forward ▶ — additive layer paint in accumulate mode, replace otherwise */}
        <button
          onClick={() => {
            setAutoPlay(false);
            const nextD = Math.min(16, stepDepth + 1);
            setStepDepth(nextD);
            stepDepthRef.current = nextD;
            if (accumulate) {
              if (!layerColorsRef.current[nextD]) layerColorsRef.current[nextD] = goldenLayerColor(nextD);
              filterDepthRef.current = nextD;
              skipClearRef.current = true;
              overrideColorRef.current = layerColorsRef.current[nextD];
              onRenderCompleteRef.current = () => { filterDepthRef.current = null; skipClearRef.current = false; overrideColorRef.current = null; };
              renderSubstitution();
              // replace-mode step-depth effect is skipped when accumulate=true
            }
            // replace: setStepDepth triggers the step-depth effect → renderSubstitution
          }}
          disabled={!stepActive || stepDepth >= 16}
          style={{ fontFamily: 'monospace', fontSize: '13px', fontWeight: 700, padding: '3px 8px', borderRadius: 4, border: 'none', cursor: stepActive && stepDepth < 16 ? 'pointer' : 'default', background: 'rgba(255,255,255,0.08)', color: stepActive && stepDepth < 16 ? '#fff' : '#333' }}
        >▶</button>
        {/* Reset ⏮ — replay layer 0 in accumulate mode, or re-render depth 0 in replace */}
        <button
          onClick={() => {
            setAutoPlay(false);
            setStepDepth(0);
            stepDepthRef.current = 0;
            if (accumulate) { layerColorsRef.current = []; replayAccumulateLayers(0); }
          }}
          disabled={!stepActive}
          style={{ fontFamily: 'monospace', fontSize: '11px', fontWeight: 700, padding: '3px 8px', borderRadius: 4, border: 'none', cursor: stepActive ? 'pointer' : 'default', background: 'rgba(255,255,255,0.08)', color: stepActive ? '#aaa' : '#333', letterSpacing: '0.5px' }}
        >⏮ reset</button>
        <div style={{ width: 1, height: 20, background: '#333' }} />
        {/* Auto-play + speed */}
        <button
          onClick={() => setAutoPlay(a => !a)}
          disabled={!stepActive}
          style={{ fontFamily: 'monospace', fontSize: '11px', fontWeight: 700, padding: '3px 10px', borderRadius: 4, border: 'none', cursor: stepActive ? 'pointer' : 'default', background: autoPlay ? 'rgba(100,255,100,0.15)' : 'rgba(255,255,255,0.08)', color: autoPlay ? '#88ff88' : stepActive ? '#aaa' : '#333', letterSpacing: '0.5px' }}
        >
          {autoPlay ? '⏸ stop' : '▶▶ auto'}
        </button>
        <input
          type="range" min={150} max={2000} step={50}
          value={renderDelay || 600}
          onChange={e => setRenderDelay(Number(e.target.value))}
          disabled={!stepActive}
          style={{ width: 70, accentColor: '#88ff88', cursor: stepActive ? 'pointer' : 'default', opacity: stepActive ? 1 : 0.3 }}
        />
        <span style={{ fontFamily: 'monospace', fontSize: '11px', color: stepActive ? '#88ff88' : '#333', minWidth: 36 }}>
          {Math.round((renderDelay || 600) / 100) / 10}s
        </span>
        <div style={{ width: 1, height: 20, background: '#333' }} />
        {/* Paint button — visible when accum is on; forces a fresh replay at current depth */}
        {accumulate && (
          <button
            onClick={() => {
              layerColorsRef.current = [];
              filterDepthRef.current = null; skipClearRef.current = false;
              overrideColorRef.current = null; onRenderCompleteRef.current = null;
              if (stepActiveRef.current) {
                replayAccumulateLayers(stepDepthRef.current);
              } else {
                replayAccumulateLayers(lastEffectiveMaxDepthRef.current);
              }
            }}
            title="Repaint accumulated layers at current depth"
            style={{ fontFamily: 'monospace', fontSize: '11px', fontWeight: 700, padding: '3px 10px', borderRadius: 4, border: 'none', cursor: 'pointer', background: 'rgba(255,180,0,0.18)', color: '#ffcc44', letterSpacing: '0.5px' }}
          >
            paint
          </button>
        )}
        {/* Accumulate toggle — golden-angle per-depth colours + blend mode */}
        <button
          onClick={() => {
            const next = !accumulate;
            setAccumulate(next);
            setAutoPlay(false);
            filterDepthRef.current = null; skipClearRef.current = false;
            overrideColorRef.current = null; onRenderCompleteRef.current = null;
            layerColorsRef.current = []; // fresh colours each time we enter accum
            if (next) {
              if (stepActiveRef.current) {
                // Step+accumulate: replay from layer 0 with manual control.
                setStepDepth(0); stepDepthRef.current = 0;
                replayAccumulateLayers(0);
              } else {
                // Standalone accumulate: lastEffectiveMaxDepthRef is written every render,
                // so it's already current from whatever the user was looking at.  Just replay.
                replayAccumulateLayers(lastEffectiveMaxDepthRef.current);
              }
            } else {
              // Leaving accumulate: full normal render at current depth.
              renderSubstitution();
            }
          }}
          style={{ fontFamily: 'monospace', fontSize: '11px', fontWeight: 700, padding: '3px 10px', borderRadius: 4, border: 'none', cursor: 'pointer', background: accumulate ? 'rgba(153,102,255,0.25)' : 'rgba(255,255,255,0.08)', color: accumulate ? '#aa88ff' : '#888', letterSpacing: '0.5px' }}
        >
          {accumulate ? 'accum ✓' : 'accum'}
        </button>
        {/* Blend mode cycle — tap to cycle through 8 canvas composite modes */}
        <button
          onClick={() => {
            const nextIdx = (blendModeIdx + 1) % BLEND_MODES.length;
            setBlendModeIdx(nextIdx);
            // Update ref immediately so the replay uses the new mode.
            blendModeRef.current = BLEND_MODES[nextIdx];
            if (accumulateRef.current) {
              // Both step+accumulate and standalone accumulate need a full replay so every
              // layer is recomposited under the new blend mode.
              const upTo = stepActiveRef.current ? stepDepthRef.current : lastEffectiveMaxDepthRef.current;
              layerColorsRef.current = [];
              filterDepthRef.current = null; skipClearRef.current = false; overrideColorRef.current = null;
              replayAccumulateLayers(upTo);
            } else {
              renderSubstitution();
            }
          }}
          title="Cycle blend mode: source-over → multiply → screen → overlay → lighter → difference → exclusion → hue"
          style={{ fontFamily: 'monospace', fontSize: '10px', fontWeight: 700, padding: '3px 8px', borderRadius: 4, border: 'none', cursor: 'pointer', background: 'rgba(255,255,255,0.08)', color: '#cc99ff', letterSpacing: '0.3px', minWidth: 80 }}
        >
          {BLEND_MODES[blendModeIdx % BLEND_MODES.length]}
        </button>
      </div>

      {/* Debug overlay — bottom-left, only when showDebug */}
      {showDebug && debugInfo && (
        <div style={{ position: 'absolute', bottom: 110, left: 16, background: 'rgba(0,0,0,0.92)', border: '1px solid #ffcc0044', borderRadius: 8, padding: '10px 14px', pointerEvents: 'none', fontFamily: 'monospace', fontSize: '11px', lineHeight: 1.7, color: '#aaa', minWidth: 220 }}>
          <div style={{ color: '#ffcc00', fontWeight: 700, marginBottom: 4 }}>colour pipeline</div>
          <div>effectiveMaxDepth <span style={{ color: '#fff' }}>{debugInfo.effectiveMaxDepth}</span></div>
          <div>clampedK &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; <span style={{ color: '#fff' }}>{debugInfo.clampedK}</span></div>
          <div>normMin &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; <span style={{ color: '#fff' }}>{debugInfo.normMin}</span></div>
          <div>normRange &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; <span style={{ color: '#fff' }}>{debugInfo.normRange}</span></div>
          <div>tLinear range &nbsp;&nbsp; <span style={{ color: debugInfo.tLinearMax - debugInfo.tLinearMin < 0.05 ? '#ff6666' : '#88ff88' }}>[{debugInfo.tLinearMin.toFixed(2)} → {debugInfo.tLinearMax.toFixed(2)}]</span></div>
          <div style={{ marginTop: 6, color: '#ffcc00', fontWeight: 700 }}>batch {debugInfo.batchNum} / {debugInfo.totalBatches}</div>
          <div style={{ marginTop: 4, color: '#888' }}>depth → leaf count</div>
          {Object.entries(debugInfo.depthCounts).sort((a,b) => Number(a[0])-Number(b[0])).map(([d, n]) => {
            const effectiveD = Math.min(Number(d), debugInfo.effectiveMaxDepth);
            const t = normalizeSplatDepth(effectiveD, debugInfo.normMin, debugInfo.normMin + debugInfo.normRange);
            return (
              <div key={d} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <span style={{ minWidth: 60 }}>d={d} → {n.toLocaleString()}</span>
                <span style={{ color: '#5599ff' }}>t={t.toFixed(2)}</span>
                <div style={{ width: Math.round(t * 40), height: 6, background: `hsl(${Math.round(t*200+200)},80%,55%)`, borderRadius: 2 }} />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tiny canvas preview for a single pattern — used inside the sequence builder
// ---------------------------------------------------------------------------
// ─── A/B axis editor ────────────────────────────────────────────────────────
// Shown inside the Sequence Builder preview pane. Lets the user drag the A
// (green) and B (red) endpoints — or the midpoint of the axis line to translate
// both together — to control how the substitution rule is oriented/scaled.
function AbEditor({
  pattern,
  pointA,
  pointB,
  onABChange,
  size = 280,
}: {
  pattern: Pattern;
  pointA: { x: number; y: number };
  pointB: { x: number; y: number };
  onABChange: (a: { x: number; y: number }, b: { x: number; y: number }) => void;
  size?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const SIZE = size;
  const PAD = Math.round(SIZE * 24 / 280);

  // Compute scale + offset so pattern fits in the canvas — identical to SeqMiniPreview.
  const { sc, ox, oy } = useMemo(() => {
    const allPts: { x: number; y: number }[] = [];
    pattern.strokes.forEach(s => s.points.forEach(p => allPts.push(p)));
    if (allPts.length < 2) return { sc: 1, ox: SIZE / 2, oy: SIZE / 2 };
    const minX = Math.min(...allPts.map(p => p.x));
    const maxX = Math.max(...allPts.map(p => p.x));
    const minY = Math.min(...allPts.map(p => p.y));
    const maxY = Math.max(...allPts.map(p => p.y));
    const s = Math.min((SIZE - PAD * 2) / Math.max(maxX - minX, 1), (SIZE - PAD * 2) / Math.max(maxY - minY, 1));
    return { sc: s, ox: (SIZE - (maxX - minX) * s) / 2 - minX * s, oy: (SIZE - (maxY - minY) * s) / 2 - minY * s };
  }, [pattern]);

  // Draw strokes on the backing canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#0a0a10';
    ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    pattern.strokes.forEach(stroke => {
      if (stroke.points.length < 2) return;
      ctx.beginPath();
      ctx.moveTo(stroke.points[0].x * sc + ox, stroke.points[0].y * sc + oy);
      stroke.points.slice(1).forEach(p => ctx.lineTo(p.x * sc + ox, p.y * sc + oy));
      ctx.stroke();
    });
  }, [pattern, sc, ox, oy]);

  // Screen-space positions of the two handles and their midpoint
  const ax = pointA.x * sc + ox, ay = pointA.y * sc + oy;
  const bx = pointB.x * sc + ox, by = pointB.y * sc + oy;
  const mx = (ax + bx) / 2,     my = (ay + by) / 2;

  // Drag bookkeeping — stored in a ref so moves don't re-render the canvas
  const dragRef = useRef<null | {
    type: 'a' | 'b' | 'mid';
    startPx: number; startPy: number;
    startA: { x: number; y: number };
    startB: { x: number; y: number };
  }>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const getSvgXY = (e: React.PointerEvent) => {
    const rect = svgRef.current!.getBoundingClientRect();
    return { px: e.clientX - rect.left, py: e.clientY - rect.top };
  };

  const onHandleDown = (type: 'a' | 'b' | 'mid') => (e: React.PointerEvent) => {
    e.stopPropagation();
    svgRef.current!.setPointerCapture(e.pointerId);
    const { px, py } = getSvgXY(e);
    dragRef.current = { type, startPx: px, startPy: py, startA: { ...pointA }, startB: { ...pointB } };
  };

  const onMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const { px, py } = getSvgXY(e);
    const dx = (px - d.startPx) / sc;
    const dy = (py - d.startPy) / sc;
    if (d.type === 'a')
      onABChange({ x: d.startA.x + dx, y: d.startA.y + dy }, d.startB);
    else if (d.type === 'b')
      onABChange(d.startA, { x: d.startB.x + dx, y: d.startB.y + dy });
    else
      onABChange({ x: d.startA.x + dx, y: d.startA.y + dy },
                 { x: d.startB.x + dx, y: d.startB.y + dy });
  };

  const onUp = () => { dragRef.current = null; };

  return (
    <div style={{ position: 'relative', width: SIZE, height: SIZE }}>
      <canvas ref={canvasRef} width={SIZE} height={SIZE}
        style={{ border: '1px solid #2a2a4a', borderRadius: 8, background: '#0a0a10', display: 'block' }} />
      <svg ref={svgRef}
        style={{ position: 'absolute', top: 0, left: 0, width: SIZE, height: SIZE, overflow: 'visible', touchAction: 'none' }}
        onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
        <defs>
          <marker id="abe-arrow" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto">
            <path d="M0,0 L0,6 L7,3 z" fill="#888" />
          </marker>
        </defs>
        {/* Dashed axis line */}
        <line x1={ax} y1={ay} x2={bx} y2={by} stroke="#555" strokeWidth={1.5} strokeDasharray="4 3" />
        {/* Solid line with arrowhead showing A→B direction */}
        <line x1={ax} y1={ay} x2={bx} y2={by} stroke="#888" strokeWidth={1} markerEnd="url(#abe-arrow)" />
        {/* Midpoint — drags whole axis */}
        <circle cx={mx} cy={my} r={6} fill="#222" stroke="#888" strokeWidth={1.5}
          style={{ cursor: 'move' }} onPointerDown={onHandleDown('mid')} />
        {/* A handle */}
        <circle cx={ax} cy={ay} r={10} fill="#00993399" stroke="#00ff66" strokeWidth={2}
          style={{ cursor: 'grab' }} onPointerDown={onHandleDown('a')} />
        <text x={ax} y={ay - 14} textAnchor="middle" fill="#00ff66" fontSize={11}
          fontFamily="monospace" fontWeight="bold" style={{ pointerEvents: 'none', userSelect: 'none' }}>A</text>
        {/* B handle */}
        <circle cx={bx} cy={by} r={10} fill="#cc220099" stroke="#ff4422" strokeWidth={2}
          style={{ cursor: 'grab' }} onPointerDown={onHandleDown('b')} />
        <text x={bx} y={by - 14} textAnchor="middle" fill="#ff4422" fontSize={11}
          fontFamily="monospace" fontWeight="bold" style={{ pointerEvents: 'none', userSelect: 'none' }}>B</text>
      </svg>
    </div>
  );
}

function SeqMiniPreview({ pattern }: { pattern: Pattern }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !pattern) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const W = canvas.width, H = canvas.height;
    ctx.fillStyle = '#0a0a10';
    ctx.fillRect(0, 0, W, H);

    const allPts: { x: number; y: number }[] = [];
    pattern.strokes.forEach(s => s.points.forEach(p => allPts.push(p)));
    if (allPts.length < 2) return;

    const minX = Math.min(...allPts.map(p => p.x));
    const maxX = Math.max(...allPts.map(p => p.x));
    const minY = Math.min(...allPts.map(p => p.y));
    const maxY = Math.max(...allPts.map(p => p.y));
    const pad = 24;
    const sc = Math.min((W - pad * 2) / Math.max(maxX - minX, 1), (H - pad * 2) / Math.max(maxY - minY, 1));
    const ox = (W - (maxX - minX) * sc) / 2 - minX * sc;
    const oy = (H - (maxY - minY) * sc) / 2 - minY * sc;

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    pattern.strokes.forEach(stroke => {
      if (stroke.points.length < 2) return;
      ctx.beginPath();
      ctx.moveTo(stroke.points[0].x * sc + ox, stroke.points[0].y * sc + oy);
      stroke.points.slice(1).forEach(p => ctx.lineTo(p.x * sc + ox, p.y * sc + oy));
      ctx.stroke();
    });
  }, [pattern]);

  return (
    <canvas
      ref={ref}
      width={280}
      height={280}
      style={{ border: '1px solid #2a2a4a', borderRadius: 8, background: '#0a0a10', display: 'block' }}
    />
  );
}

export default function App16() {
  const { toast } = useToast();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const currentStrokeRef = useRef<Stroke | null>(null);
  const rawPointsRef = useRef<{ x: number; y: number }[]>([]);
  // Snap-to-grid state
  const [snapActive, setSnapActive] = useState(false);
  const [snapGridType, setSnapGridType] = useState<'square' | 'triangle'>('square');
  const [snapSizeIdx, setSnapSizeIdx] = useState(4); // default 320 px (rightmost)
  const [snapDiag, setSnapDiag] = useState(false); // allow 45°/60° diagonals, no stair-steps
  const snapCursorRef = useRef<HTMLDivElement>(null);

  const [patterns, setPatterns] = useState<Pattern[]>(() => {
    try {
      const saved = localStorage.getItem("substitute_teacher_patterns");
      if (saved) {
        const loaded = JSON.parse(saved);
        // Map all PATTERN_IDS, using loaded data if available, otherwise create new
        return PATTERN_IDS.map(id => {
          const existing = loaded.find((p: Pattern) => p.id === id);
          if (!existing) {
            return { id, strokes: [], lineWidth: 2, lineColor: "#FFFFFF", lineOpacity: 1, simplificationLevel: 21, backgroundColor: "#000000" };
          }
          return {
            ...existing,
            lineWidth: existing.lineWidth || 2,
            simplificationLevel: existing.simplificationLevel || 21,
            backgroundColor: existing.backgroundColor || "#000000"
          };
        });
      }
    } catch (e) {
      console.log("Could not load patterns:", e);
    }
    return PATTERN_IDS.map(id => ({
      id,
      strokes: [],
      lineWidth: 2,
      lineColor: "#FFFFFF",
      lineOpacity: 1,
      simplificationLevel: 21,
      backgroundColor: "#000000",
    }));
  });

  const [selectedPattern, setSelectedPattern] = useState<string>("A");
  const [lineWidth, setLineWidth] = useState(2);
  const [lineColor, setLineColor] = useState("#FFFFFF");
  const [oldLinesColor, setOldLinesColor] = useState("#888888");
  const [lineOpacity, setLineOpacity] = useState(1);
  const [drawOver, setDrawOver] = useState(true);
  const [simplificationLevel, setSimplificationLevel] = useState(21);
  const [backgroundColor, setBackgroundColor] = useState("#000000");
  const [zoom, setZoom] = useState(100);
  const [objectScale, setObjectScale] = useState(100);
  const [showAB, setShowAB] = useState(false);
  const abDragRef = useRef<null | 'a' | 'b'>(null);
  const abLiveRef = useRef<Record<string, { a: { x: number; y: number }; b: { x: number; y: number } }>>({});
  const [undoHistory, setUndoHistory] = useState<Stroke[][]>([]);
  const [undoIndex, setUndoIndex] = useState(-1);
  const [showControlPanel, setShowControlPanel] = useState(true);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [showWriteToDialog, setShowWriteToDialog] = useState(false);
  const [initialShape, setInitialShape] = useState<string | null>(null);
  const [secondaryShape, setSecondaryShape] = useState<string | null>(null);
  const [selectionMode, setSelectionMode] = useState<"initial" | "secondary" | "rand" | null>(null);
  const [randPool, setRandPool] = useState<Record<string, number>>({});
  const [randDistribution, setRandDistribution] = useState<"random" | "weighted" | "sequential">("random");
  const sequentialIndexRef = useRef(0);
  const [printToScreenMode, setPrintToScreenMode] = useState(false);
  const [previewSubstitution, setPreviewSubstitution] = useState<Stroke[] | null>(null);
  const [hideInitialInPreview, setHideInitialInPreview] = useState(false);
  const [showOsrDialog, setShowOsrDialog] = useState(false);
  const [osrDialogStep, setOsrDialogStep] = useState<"type" | "letter">("type");
  const [selectedOsrType, setSelectedOsrType] = useState<"INI" | "SEC" | "TER" | null>(null);
  const [complexityWarning, setComplexityWarning] = useState<{ show: boolean; points: number; segments: number; warning: string } | null>(null);
  const [isDragMode, setIsDragMode] = useState(false);
  const [errorDialog, setErrorDialog] = useState<{ title: string; description: string } | null>(null);
  const [storageUsagePercent, setStorageUsagePercent] = useState(0);
  const [showQuotaExceededDialog, setShowQuotaExceededDialog] = useState(false);
  const [quotaCacheResult, setQuotaCacheResult] = useState<{ keysCleared: number; bytesFreed: number } | null>(null);
  const [showThicknessDialog, setShowThicknessDialog] = useState(false);
  const [thicknessIncreaseInput, setThicknessIncreaseInput] = useState("2");
  const [pendingPatternId, setPendingPatternId] = useState<string | null>(null);
  const [showDrawOnTopDialog, setShowDrawOnTopDialog] = useState(false);
  const [currentThicknessIncrease, setCurrentThicknessIncrease] = useState(2);
  const [zoomMode, setZoomMode] = useState<boolean>(() => {
    try { return !!localStorage.getItem('awl-app16-zoom-state'); } catch { return false; }
  });
  const [zoomBasePath, setZoomBasePath] = useState<{ x: number; y: number }[][]>(() => {
    try { const s = localStorage.getItem('awl-app16-zoom-state'); return s ? (JSON.parse(s).basePath ?? []) : []; } catch { return []; }
  });
  const [zoomRuleSequence, setZoomRuleSequence] = useState<{ x: number; y: number }[][][]>(() => {
    try { const s = localStorage.getItem('awl-app16-zoom-state'); return s ? (JSON.parse(s).ruleSequence ?? []) : []; } catch { return []; }
  });
  const [zoomBasePatternId, setZoomBasePatternId] = useState(0);
  const [zoomRulePatternIds, setZoomRulePatternIds] = useState<number[]>([]);
  const [seqBuilderOpen, setSeqBuilderOpen] = useState(false);
  const [seqDraftIds, setSeqDraftIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('awl-app16-zoom-seq');
      if (saved) return JSON.parse(saved) as string[];
    } catch { /* ignore */ }
    return [];
  });
  const [seqPreviewId, setSeqPreviewId] = useState<string | null>(null);
  // A/B axis overrides: keyed by pattern ID, stored in raw pattern coordinates.
  // Auto-initialised from stroke endpoints when a pattern is first previewed.
  // Persists for the session; cleared when the builder is cancelled/relaunched.
  const [abOverrides, setAbOverrides] = useState<Record<string, { a: { x: number; y: number }; b: { x: number; y: number } }>>({});
  const [osrs, setOsrs] = useState<OSR[]>(() => {
    try {
      const saved = localStorage.getItem("substitute_teacher_osrs");
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      console.log("Could not load OSRs:", e);
      return [];
    }
  });
  const clickTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const renderTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const timeoutIdsRef = useRef<NodeJS.Timeout[]>([]);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const dragOffsetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const currentPatternIdx = patterns.findIndex(p => p.id === selectedPattern);
  const currentPattern = patterns[currentPatternIdx];
  const strokes = currentPattern?.strokes || [];

  // Calculate localStorage usage
  const calculateStorageUsage = () => {
    let totalBytes = 0;
    const quota = 5 * 1024 * 1024; // 5MB typical limit
    for (let key in localStorage) {
      if (localStorage.hasOwnProperty(key)) {
        totalBytes += localStorage.getItem(key)?.length || 0;
      }
    }
    return Math.min(100, (totalBytes / quota) * 100);
  };

  useEffect(() => {
    setStorageUsagePercent(calculateStorageUsage());
  }, [patterns, osrs]);

  useEffect(() => {
    try {
      localStorage.setItem("substitute_teacher_patterns", JSON.stringify(patterns));
    } catch (e) {
      if (e instanceof Error && e.message.includes("quota")) {
        setShowQuotaExceededDialog(true);
      }
      console.log("Could not save patterns:", e);
    }
  }, [patterns]);

  useEffect(() => {
    try {
      localStorage.setItem("substitute_teacher_osrs", JSON.stringify(osrs));
    } catch (e) {
      if (e instanceof Error && e.message.includes("quota")) {
        setShowQuotaExceededDialog(true);
      }
      console.log("Could not save OSRs:", e);
    }
  }, [osrs]);

  useEffect(() => {
    if (currentPattern) {
      setLineWidth(currentPattern.lineWidth);
      setLineColor(currentPattern.lineColor);
      setLineOpacity(currentPattern.lineOpacity);
      setSimplificationLevel(currentPattern.simplificationLevel);
      setBackgroundColor(currentPattern.backgroundColor || "#000000");
      setUndoHistory([]);
      setUndoIndex(-1);
    }
    fillBackgroundAndRedraw();
  }, [selectedPattern, patterns]);

  // Redraw when snap grid changes (dots appear/disappear/resize)
  useEffect(() => {
    redrawCanvas();
    // Hide cursor whenever snap turns off
    if (!snapActive && snapCursorRef.current) snapCursorRef.current.style.display = 'none';
  }, [snapActive, snapGridType, snapSizeIdx]);

  // Live redraw when line settings change (only strokes, no background repaint)
  useEffect(() => {
    redrawCanvas();
  }, [lineWidth, lineColor, lineOpacity, simplificationLevel, objectScale, drawOver, oldLinesColor, showAB, abOverrides, selectedPattern]);
  
  // Keep abLiveRef in sync with abOverrides state (so auto-init flows into the live ref)
  useEffect(() => { abLiveRef.current = abOverrides; }, [abOverrides]);

  // Auto-init A/B for selectedPattern when showAB is toggled on
  useEffect(() => {
    if (!showAB) return;
    if (abOverrides[selectedPattern]) return;
    const pat = patterns.find(p => p.id === selectedPattern);
    if (!pat) return;
    const first = pat.strokes.find(s => s.points.length >= 2);
    if (!first) return;
    const pts = first.points;
    setAbOverrides(prev => ({
      ...prev,
      [selectedPattern]: { a: { ...pts[0] }, b: { ...pts[pts.length - 1] } },
    }));
  }, [showAB, selectedPattern]);

  // Full redraw with background when backgroundColor changes
  useEffect(() => {
    fillBackgroundAndRedraw();
  }, [backgroundColor]);

  // Redraw when preview substitution is set
  useEffect(() => {
    redrawCanvas();
  }, [previewSubstitution]);

  // EXACT Douglas-Peucker from app-11
  const simplifyPath = (points: { x: number; y: number }[], tolerance: number): { x: number; y: number }[] => {
    if (points.length < 3) return points;

    const rdp = (pts: { x: number; y: number }[], tol: number): { x: number; y: number }[] => {
      if (pts.length < 3) return pts;
      
      let maxDist = 0, idx = 0;
      const start = pts[0], end = pts[pts.length - 1];
      
      for (let i = 1; i < pts.length - 1; i++) {
        const dist = Math.abs((end.y - start.y) * pts[i].x - (end.x - start.x) * pts[i].y + end.x * start.y - end.y * start.x) / 
                     Math.sqrt((end.y - start.y) ** 2 + (end.x - start.x) ** 2);
        if (dist > maxDist) {
          maxDist = dist;
          idx = i;
        }
      }
      
      if (maxDist > tol) {
        return [...rdp(pts.slice(0, idx + 1), tol).slice(0, -1), ...rdp(pts.slice(idx), tol)];
      } else {
        return [start, end];
      }
    };
    
    let simplified = rdp(points, tolerance);
    
    // At 0% simplification (high tolerance ~50), cap to 5 points max (4 lines)
    if (tolerance > 40 && simplified.length > 5) {
      const step = Math.ceil((simplified.length - 2) / 3);
      simplified = [simplified[0], ...simplified.slice(1, -1).filter((_, i) => i % step === 0), simplified[simplified.length - 1]];
    }
    
    return simplified;
  };

  // Smoother simplification curve with better intermediate steps
  const calculateTolerance = (level: number) => {
    // Quadratic curve: starts at 50, smoothly descends to 0.1
    // Provides finer intermediate gradations across the 0-100 range
    const normalized = (100 - level) / 100; // 1 at level 0, 0 at level 100
    return 0.1 + (normalized * normalized) * 50;
  };

  const drawPreviewAnimated = () => {
    if (!previewSubstitution) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Clear pending timeouts
    timeoutIdsRef.current.forEach(id => clearTimeout(id));
    timeoutIdsRef.current = [];

    // Clear canvas
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Draw preview strokes one by one with delay (white only, no cyan)
    previewSubstitution.forEach((stroke, idx) => {
      const timeoutId = setTimeout(() => {
        if (stroke.points.length === 0) return;
        
        const r = parseInt(lineColor.slice(1, 3), 16);
        const g = parseInt(lineColor.slice(3, 5), 16);
        const b = parseInt(lineColor.slice(5, 7), 16);
        ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${lineOpacity})`;
        ctx.lineWidth = lineWidth * 2;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        
        ctx.beginPath();
        ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
        stroke.points.slice(1).forEach(pt => {
          ctx.lineTo(pt.x, pt.y);
        });
        ctx.stroke();
      }, idx * 1); // 1ms delay - fastest possible animation
      timeoutIdsRef.current.push(timeoutId);
    });
  };

  const scalePoint = (pt: { x: number; y: number }, scale: number) => {
    const centerX = 1024;
    const centerY = 1024;
    return {
      x: centerX + (pt.x - centerX) * (scale / 100),
      y: centerY + (pt.y - centerY) * (scale / 100)
    };
  };

  const unscalePoint = (pt: { x: number; y: number }, scale: number) => {
    if (scale === 0) return pt;
    return {
      x: 1024 + (pt.x - 1024) * (100 / scale),
      y: 1024 + (pt.y - 1024) * (100 / scale),
    };
  };

  const fillBackgroundAndRedraw = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    
    ctx.fillStyle = backgroundColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    redrawCanvas();
  };

  // Quantize point coordinates to integers for storage efficiency (40-50% compression)
  const quantizePoint = (pt: { x: number; y: number }): { x: number; y: number } => ({
    x: Math.round(pt.x),
    y: Math.round(pt.y)
  });

  const redrawCanvas = () => {
    if (previewSubstitution) {
      drawPreviewAnimated();
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Draw snap-grid dots when snap is active (before strokes so dots sit behind)
    if (snapActive) {
      const step = SNAP_SIZES[snapSizeIdx];
      ctx.fillStyle = 'rgba(80, 140, 255, 0.32)';
      if (snapGridType === 'square') {
        for (let gy = 0; gy <= canvas.height; gy += step) {
          for (let gx = 0; gx <= canvas.width; gx += step) {
            ctx.beginPath();
            ctx.arc(gx, gy, 3.5, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else {
        // Triangular lattice: basis a = (step, 0), b = (step/2, step·√3/2)
        const h = step * Math.sqrt(3) / 2;
        const tMax = Math.ceil(canvas.height / h) + 2;
        for (let tr = -1; tr <= tMax; tr++) {
          const sMin = Math.floor(-tr * 0.5) - 2;
          const sMax = Math.ceil(canvas.width / step - tr * 0.5) + 2;
          for (let sr = sMin; sr <= sMax; sr++) {
            const gx = sr * step + tr * step * 0.5;
            const gy = tr * h;
            if (gx >= -step && gx <= canvas.width + step && gy >= -step && gy <= canvas.height + step) {
              ctx.beginPath();
              ctx.arc(gx, gy, 3.5, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
      }
    }
    
    // Draw strokes only, no background repainting
    strokes.forEach(stroke => {
      if (stroke.points.length === 0) return;
      
      // Skip old strokes if drawOver is disabled
      if (stroke.recursionLevel > 0 && !drawOver) return;
      
      if (stroke.isErasing) {
        stroke.points.forEach((pt, i) => {
          if (i === 0) return;
          const prev = scalePoint(stroke.points[i - 1], objectScale);
          const curr = scalePoint(pt, objectScale);
          ctx.globalCompositeOperation = "destination-out";
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(curr.x, curr.y);
          ctx.lineWidth = lineWidth * 2;
          ctx.lineCap = "round";
          ctx.stroke();
          ctx.globalCompositeOperation = "source-over";
        });
      } else {
        // Get base color based on recursion level
        let baseColor = stroke.recursionLevel === 0 ? lineColor : oldLinesColor;
        let r = parseInt(baseColor.slice(1, 3), 16);
        let g = parseInt(baseColor.slice(3, 5), 16);
        let b = parseInt(baseColor.slice(5, 7), 16);
        
        // For recursion levels 3+, create color variations
        if (stroke.recursionLevel >= 3) {
          const variation = (stroke.recursionLevel - 3) * 15; // Shift by 15 per level
          r = Math.max(0, Math.min(255, r + variation));
          g = Math.max(0, Math.min(255, g - variation));
          b = Math.max(0, Math.min(255, b + variation));
        }
        
        // Reduce opacity for older strokes (0.7 for level 1, even lower for deeper)
        const opacity = stroke.recursionLevel === 0 ? lineOpacity : Math.max(0.3, lineOpacity * (1 - stroke.recursionLevel * 0.15));
        ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${opacity})`;
        
        // Increase width for old strokes based on recursion level
        let strokeWidth = lineWidth * 2;
        if (stroke.recursionLevel > 0) {
          strokeWidth += currentThicknessIncrease * stroke.recursionLevel;
        }
        ctx.lineWidth = strokeWidth;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        
        // If rawPoints exist, re-simplify with current slider for live preview
        // If rawPoints is empty, use locked points
        let pointsToRender = stroke.points;
        if (stroke.rawPoints && stroke.rawPoints.length > 0) {
          const tolerance = calculateTolerance(simplificationLevel);
          pointsToRender = simplifyPath(stroke.rawPoints, tolerance);
        }
        
        ctx.beginPath();
        const firstPoint = scalePoint(pointsToRender[0], objectScale);
        ctx.moveTo(firstPoint.x, firstPoint.y);
        pointsToRender.slice(1).forEach(pt => {
          const scaledPt = scalePoint(pt, objectScale);
          ctx.lineTo(scaledPt.x, scaledPt.y);
        });
        ctx.stroke();
      }
    });

    // Draw A/B handles on canvas when showAB is active
    if (showAB) {
      const ab = abLiveRef.current[selectedPattern];
      if (ab) {
        const A = scalePoint(ab.a, objectScale);
        const B = scalePoint(ab.b, objectScale);
        const R = 72;
        ctx.save();
        ctx.setLineDash([16, 10]);
        ctx.strokeStyle = 'rgba(180,180,255,0.35)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(A.x, A.y);
        ctx.lineTo(B.x, B.y);
        ctx.stroke();
        ctx.setLineDash([]);
        // A handle — green
        ctx.beginPath();
        ctx.arc(A.x, A.y, R, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0,200,80,0.35)';
        ctx.fill();
        ctx.strokeStyle = '#00ee66';
        ctx.lineWidth = 5;
        ctx.stroke();
        ctx.fillStyle = '#00ff88';
        ctx.font = 'bold 64px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('A', A.x, A.y);
        // B handle — red
        ctx.beginPath();
        ctx.arc(B.x, B.y, R, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(220,50,0,0.35)';
        ctx.fill();
        ctx.strokeStyle = '#ff5533';
        ctx.lineWidth = 5;
        ctx.stroke();
        ctx.fillStyle = '#ff6644';
        ctx.fillText('B', B.x, B.y);
        ctx.restore();
      }
    }
  };

  const getCoordinates = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>): { x: number; y: number } | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;

    const rect = canvas.getBoundingClientRect();
    let clientX = 0, clientY = 0;

    if ("touches" in e) {
      if (e.touches.length === 0) return null;
      clientX = e.touches[0].clientX;
      clientY = e.touches[0].clientY;
    } else {
      clientX = (e as React.MouseEvent).clientX;
      clientY = (e as React.MouseEvent).clientY;
    }

    return {
      x: (clientX - rect.left) * (canvas.width / rect.width),
      y: (clientY - rect.top) * (canvas.height / rect.height),
    };
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    // Only toggle if it's a pure click (not part of drawing)
    if (e.detail === 1) {
      setShowControlPanel(!showControlPanel);
    }
  };

  const startDrawing = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (clickTimeoutRef.current) {
      clearTimeout(clickTimeoutRef.current);
      clickTimeoutRef.current = null;
    }
    
    e.preventDefault();
    const coords = getCoordinates(e);
    if (!coords) return;

    if (isDragMode) {
      dragStartRef.current = coords;
      dragOffsetRef.current = { x: 0, y: 0 };
      return;
    }

    // A/B handle drag intercept
    if (showAB && abOverrides[selectedPattern]) {
      const ab = abOverrides[selectedPattern];
      const A = scalePoint(ab.a, objectScale);
      const B = scalePoint(ab.b, objectScale);
      const HIT = 110;
      if (Math.hypot(coords.x - A.x, coords.y - A.y) < HIT) {
        abDragRef.current = 'a';
        return;
      }
      if (Math.hypot(coords.x - B.x, coords.y - B.y) < HIT) {
        abDragRef.current = 'b';
        return;
      }
    }

    const pt = snapActive
      ? applySnapGrid(coords.x, coords.y, snapGridType, SNAP_SIZES[snapSizeIdx])
      : coords;
    rawPointsRef.current = [pt];
    currentStrokeRef.current = {
      points: [pt],
      rawPoints: [pt],
      width: lineWidth,
      opacity: lineOpacity,
      color: lineColor,
      isErasing: false,
      recursionLevel: 0,
    };
  };

  const drawStroke = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    // A/B drag
    if (abDragRef.current) {
      const coords = getCoordinates(e);
      if (!coords) return;
      const which = abDragRef.current;
      const cur = abLiveRef.current[selectedPattern] || { a: { x: 1024, y: 512 }, b: { x: 1024, y: 1512 } };
      abLiveRef.current = { ...abLiveRef.current, [selectedPattern]: { ...cur, [which]: unscalePoint(coords, objectScale) } };
      redrawCanvas();
      return;
    }
    if (isDragMode && dragStartRef.current) {
      const coords = getCoordinates(e);
      if (!coords) return;
      
      dragOffsetRef.current = {
        x: coords.x - dragStartRef.current.x,
        y: coords.y - dragStartRef.current.y,
      };
      redrawCanvas();
      
      // Draw preview of dragged strokes
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      
      strokes.forEach(stroke => {
        const r = parseInt(stroke.color.slice(1, 3), 16);
        const g = parseInt(stroke.color.slice(3, 5), 16);
        const b = parseInt(stroke.color.slice(5, 7), 16);
        ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${stroke.opacity * 0.5})`;
        ctx.lineWidth = stroke.width * 2;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        
        for (let i = 0; i < stroke.points.length - 1; i++) {
          const prev = stroke.points[i];
          const curr = stroke.points[i + 1];
          ctx.beginPath();
          ctx.moveTo(prev.x + dragOffsetRef.current.x, prev.y + dragOffsetRef.current.y);
          ctx.lineTo(curr.x + dragOffsetRef.current.x, curr.y + dragOffsetRef.current.y);
          ctx.stroke();
        }
      });
      return;
    }

    // Get cursor position even when not drawing, so snap cursor tracks hover
    const coords = getCoordinates(e);
    if (!coords) return;

    // Update the snap cursor indicator on every move (hover or drawing)
    if (snapActive) {
      const step = SNAP_SIZES[snapSizeIdx];
      const last = rawPointsRef.current.length > 0 ? rawPointsRef.current[rawPointsRef.current.length - 1] : null;
      const snapped = (snapDiag && last)
        ? applySnapDiag(coords.x, coords.y, snapGridType, step, last)
        : applySnapGrid(coords.x, coords.y, snapGridType, step);
      const canvas0 = canvasRef.current;
      if (canvas0 && snapCursorRef.current) {
        const rect = canvas0.getBoundingClientRect();
        snapCursorRef.current.style.left = `${rect.left + snapped.x * (rect.width / canvas0.width)}px`;
        snapCursorRef.current.style.top  = `${rect.top  + snapped.y * (rect.height / canvas0.height)}px`;
        snapCursorRef.current.style.display = 'block';
      }
    }

    if (!currentStrokeRef.current) return;

    // Apply snap to the recorded point.
    // In diagonal mode, snap relative to the last committed point so the
    // direction is locked to 45° (square) or 60° (triangle) multiples.
    const step = SNAP_SIZES[snapSizeIdx];
    const lastPt = rawPointsRef.current.length > 0 ? rawPointsRef.current[rawPointsRef.current.length - 1] : null;
    const pt = snapActive
      ? (snapDiag && lastPt
          ? applySnapDiag(coords.x, coords.y, snapGridType, step, lastPt)
          : applySnapGrid(coords.x, coords.y, snapGridType, step))
      : coords;

    rawPointsRef.current.push(pt);
    
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    
    const r = parseInt(lineColor.slice(1, 3), 16);
    const g = parseInt(lineColor.slice(3, 5), 16);
    const b = parseInt(lineColor.slice(5, 7), 16);
    ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${lineOpacity})`;
    ctx.lineWidth = lineWidth * 2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    
    const prev = rawPointsRef.current[rawPointsRef.current.length - 2];
    const curr = rawPointsRef.current[rawPointsRef.current.length - 1];
    
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(curr.x, curr.y);
    ctx.stroke();
  };

  const stopDrawing = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    e.preventDefault();

    // End A/B drag — commit live ref to React state
    if (abDragRef.current) {
      abDragRef.current = null;
      setAbOverrides({ ...abLiveRef.current });
      return;
    }

    if (isDragMode && dragStartRef.current) {
      if (dragOffsetRef.current.x !== 0 || dragOffsetRef.current.y !== 0) {
        const newStrokes = strokes.map(stroke => ({
          ...stroke,
          points: stroke.points.map(p => ({
            x: p.x + dragOffsetRef.current.x,
            y: p.y + dragOffsetRef.current.y,
          })),
          rawPoints: stroke.rawPoints.map(p => ({
            x: p.x + dragOffsetRef.current.x,
            y: p.y + dragOffsetRef.current.y,
          })),
        }));
        
        const newPatterns = [...patterns];
        newPatterns[currentPatternIdx].strokes = newStrokes;
        setPatterns(newPatterns);
        
        const newHistory = undoHistory.slice(0, undoIndex + 1);
        newHistory.push(newStrokes);
        if (newHistory.length > 20) newHistory.shift();
        else setUndoIndex(newHistory.length - 1);
        setUndoHistory(newHistory);
      }
      dragStartRef.current = null;
      dragOffsetRef.current = { x: 0, y: 0 };
      redrawCanvas();
      return;
    }
    
    if (currentStrokeRef.current && rawPointsRef.current.length > 1) {
      const tolerance = calculateTolerance(simplificationLevel);
      // Quantize points to integers for storage efficiency (40-50% compression)
      currentStrokeRef.current.rawPoints = rawPointsRef.current.map(quantizePoint);
      currentStrokeRef.current.points = simplifyPath(rawPointsRef.current, tolerance).map(quantizePoint);
      
      const newStrokes = [...strokes, currentStrokeRef.current];
      const newPatterns = [...patterns];
      newPatterns[currentPatternIdx].strokes = newStrokes;
      setPatterns(newPatterns);

      const newHistory = undoHistory.slice(0, undoIndex + 1);
      newHistory.push(newStrokes);
      if (newHistory.length > 20) newHistory.shift();
      else setUndoIndex(newHistory.length - 1);
      setUndoHistory(newHistory);
    }
    currentStrokeRef.current = null;
    rawPointsRef.current = [];
    setShowControlPanel(false);
  };

  const undo = () => {
    if (undoIndex <= 0) return;
    const newIndex = undoIndex - 1;
    const newPatterns = [...patterns];
    newPatterns[currentPatternIdx].strokes = undoHistory[newIndex];
    setPatterns(newPatterns);
    setUndoIndex(newIndex);
  };

  const redo = () => {
    if (undoIndex >= undoHistory.length - 1) return;
    const newIndex = undoIndex + 1;
    const newPatterns = [...patterns];
    newPatterns[currentPatternIdx].strokes = undoHistory[newIndex];
    setPatterns(newPatterns);
    setUndoIndex(newIndex);
  };

  const clearPattern = () => {
    setShowClearConfirm(true);
  };

  const confirmClear = () => {
    const newPatterns = [...patterns];
    newPatterns[currentPatternIdx].strokes = [];
    setPatterns(newPatterns);
    setUndoHistory([]);
    setUndoIndex(-1);
    redrawCanvas();
    setShowClearConfirm(false);
  };

  const kansasClear = () => {
    // Stop all pending animations first
    timeoutIdsRef.current.forEach(id => clearTimeout(id));
    timeoutIdsRef.current = [];
    if (renderTimeoutRef.current) clearTimeout(renderTimeoutRef.current);
    renderTimeoutRef.current = null;
    
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setPreviewSubstitution(null);
    
    toast({
      title: "Canvas cleared",
      description: "Display blanked. Data preserved.",
      duration: 1500,
    });
  };

  const panicStop = () => {
    // Clear ALL pending timeouts - both array and single ref
    timeoutIdsRef.current.forEach(id => clearTimeout(id));
    timeoutIdsRef.current = [];
    if (renderTimeoutRef.current) clearTimeout(renderTimeoutRef.current);
    renderTimeoutRef.current = null;
    
    setPreviewSubstitution(null);
    
    // Force clear canvas to stop any visual rendering
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    }
    
    toast({
      title: "PANIC STOP",
      description: "All animations stopped.",
      duration: 1500,
    });
  };

  const discardRawPoints = () => {
    const tolerance = calculateTolerance(simplificationLevel);
    const newPatterns = [...patterns];
    const newStrokes = newPatterns[currentPatternIdx].strokes.map(stroke => {
      // If stroke has rawPoints, apply current simplification and lock it in
      if (stroke.rawPoints && stroke.rawPoints.length > 0) {
        const simplifiedPoints = simplifyPath(stroke.rawPoints, tolerance);
        return {
          ...stroke,
          points: simplifiedPoints, // Replace points with newly simplified version
          rawPoints: simplifiedPoints, // Keep simplified as new rawPoints for future adjustments
        };
      }
      // Already locked, leave as-is
      return stroke;
    });
    newPatterns[currentPatternIdx].strokes = newStrokes;
    setPatterns(newPatterns);
    toast({
      title: "Simplification applied",
      description: "All strokes locked at current simplification level.",
      duration: 2000,
    });
  };

  const printPatternToScreen = (patternId: string) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const patternIdx = patterns.findIndex(p => p.id === patternId);
    if (patternIdx === -1) return;
    
    const patternStrokes = patterns[patternIdx].strokes;
    if (patternStrokes.length === 0) {
      toast({
        title: "Empty pattern",
        description: `Pattern ${patternId} has no strokes to print`,
        duration: 1500,
      });
      return;
    }

    // Get bounding box of the pattern
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    patternStrokes.forEach(stroke => {
      stroke.points.forEach(pt => {
        minX = Math.min(minX, pt.x);
        minY = Math.min(minY, pt.y);
        maxX = Math.max(maxX, pt.x);
        maxY = Math.max(maxY, pt.y);
      });
    });

    const patternWidth = maxX - minX;
    const patternHeight = maxY - minY;
    
    // Scale to fit nicely in canvas (use 80% of canvas size as target)
    // Scale around the pattern's centroid to preserve relative positioning
    const canvasSize = 2048;
    const targetSize = canvasSize * 0.8;
    const scale = Math.min(targetSize / patternWidth, targetSize / patternHeight, 1);
    
    // Calculate centroid of the pattern
    const centroidX = (minX + maxX) / 2;
    const centroidY = (minY + maxY) / 2;

    // Draw strokes without clearing canvas (layer on top)
    // Scale around centroid to preserve original positioning
    patternStrokes.forEach(stroke => {
      if (stroke.points.length === 0) return;
      if (stroke.isErasing) return; // Skip eraser strokes
      
      const r = parseInt(stroke.color.slice(1, 3), 16);
      const g = parseInt(stroke.color.slice(3, 5), 16);
      const b = parseInt(stroke.color.slice(5, 7), 16);
      ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${stroke.opacity})`;
      ctx.lineWidth = stroke.width * 2 * scale;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      
      ctx.beginPath();
      const firstPt = stroke.points[0];
      // Scale around centroid: translate to origin, scale, translate back
      const scaledFirstX = (firstPt.x - centroidX) * scale + centroidX;
      const scaledFirstY = (firstPt.y - centroidY) * scale + centroidY;
      ctx.moveTo(scaledFirstX, scaledFirstY);
      stroke.points.slice(1).forEach(pt => {
        const scaledX = (pt.x - centroidX) * scale + centroidX;
        const scaledY = (pt.y - centroidY) * scale + centroidY;
        ctx.lineTo(scaledX, scaledY);
      });
      ctx.stroke();
    });

    toast({
      title: `Printed ${patternId}`,
      description: "Pattern layered on canvas",
      duration: 1000,
    });
  };

  const switchPattern = (patternId: string) => {
    if (previewSubstitution) {
      toast({
        title: "Preview active",
        description: "Accept or Cancel preview first",
        duration: 1500,
      });
      return;
    }

    // Print to screen mode - print pattern and stay in mode
    if (printToScreenMode) {
      printPatternToScreen(patternId);
      return;
    }

    if (selectionMode === "initial") {
      setInitialShape(patternId);
      setSelectionMode(null);
      return;
    }
    if (selectionMode === "secondary") {
      setSecondaryShape(patternId);
      setSelectionMode(null);
      // Auto-init A/B from stroke endpoints when a secondary shape is first picked
      setAbOverrides(prev => {
        if (prev[patternId]) return prev;
        const prepared = getPreparedStrokes(patternId);
        if (!prepared) return prev;
        return { ...prev, [patternId]: { a: prepared.pointA, b: prepared.pointB } };
      });
      return;
    }
    if (selectionMode === "rand") {
      setRandPool(prev => {
        const currentWeight = prev[patternId] || 0;
        if (currentWeight === 0) {
          return { ...prev, [patternId]: 1 };
        } else {
          return { ...prev, [patternId]: currentWeight + 1 };
        }
      });
      return;
    }

    const newPatterns = [...patterns];
    newPatterns[currentPatternIdx].lineWidth = lineWidth;
    newPatterns[currentPatternIdx].lineColor = lineColor;
    newPatterns[currentPatternIdx].lineOpacity = lineOpacity;
    newPatterns[currentPatternIdx].simplificationLevel = simplificationLevel;
    setPatterns(newPatterns);
    
    setSelectedPattern(patternId);
  };

  // Get bounding box of all strokes
  const getBoundingBox = (strokes: Stroke[]) => {
    if (strokes.length === 0) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    strokes.forEach(stroke => {
      stroke.points.forEach(pt => {
        minX = Math.min(minX, pt.x);
        minY = Math.min(minY, pt.y);
        maxX = Math.max(maxX, pt.x);
        maxY = Math.max(maxY, pt.y);
      });
    });
    return { minX, minY, maxX, maxY };
  };

  // Get all line segments from strokes
  const extractLineSegments = (strokes: Stroke[]): Array<{ start: { x: number; y: number }; end: { x: number; y: number } }> => {
    const segments: Array<{ start: { x: number; y: number }; end: { x: number; y: number } }> = [];
    strokes.forEach(stroke => {
      for (let i = 0; i < stroke.points.length - 1; i++) {
        segments.push({
          start: stroke.points[i],
          end: stroke.points[i + 1],
        });
      }
    });
    return segments;
  };

  // Normalize shape (center to origin)
  const normalizePoints = (points: { x: number; y: number }[]) => {
    const bbox = getBoundingBox([{ points, rawPoints: [], width: 0, opacity: 0, color: "", isErasing: false, recursionLevel: 0 }]);
    const centerX = (bbox.minX + bbox.maxX) / 2;
    const centerY = (bbox.minY + bbox.maxY) / 2;
    return points.map(pt => ({ x: pt.x - centerX, y: pt.y - centerY }));
  };

  // Transform points by rotation, scale, and translation
  const transformPoints = (
    points: { x: number; y: number }[],
    angle: number,
    scale: number,
    translateX: number,
    translateY: number
  ): { x: number; y: number }[] => {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    return points.map(pt => ({
      x: (pt.x * cos - pt.y * sin) * scale + translateX,
      y: (pt.x * sin + pt.y * cos) * scale + translateY,
    }));
  };

  // Get all points from strokes in order
  const getAllPoints = (strokes: Stroke[]): { x: number; y: number }[] => {
    const allPoints: { x: number; y: number }[] = [];
    strokes.forEach(stroke => {
      stroke.points.forEach(pt => allPoints.push(pt));
    });
    return allPoints;
  };

  // Count total points in strokes
  const countPoints = (strokes: Stroke[]): number => {
    return strokes.reduce((total, stroke) => total + stroke.points.length, 0);
  };

  // Count line segments
  const countSegments = (strokes: Stroke[]): number => {
    return strokes.reduce((total, stroke) => total + Math.max(0, stroke.points.length - 1), 0);
  };

  // Predict complexity of substitution
  const predictSubstitutionComplexity = (initialIdx: number, secondaryIdx: number): { predictedPoints: number; segments: number; secondaryPoints: number } => {
    const initialStrokes = patterns[initialIdx].strokes;
    const secondaryStrokes = patterns[secondaryIdx].strokes;
    const segments = countSegments(initialStrokes);
    const secondaryPoints = countPoints(secondaryStrokes);
    const predictedPoints = segments * secondaryPoints;
    return { predictedPoints, segments, secondaryPoints };
  };

  // Build expanded pool list for weighted/sequential modes
  const buildExpandedPool = (): string[] => {
    const expanded: string[] = [];
    for (const [id, weight] of Object.entries(randPool)) {
      for (let i = 0; i < weight; i++) {
        expanded.push(id);
      }
    }
    return expanded;
  };

  // Pick a shape from the random pool based on distribution mode
  const pickFromRandPool = (): string | null => {
    const poolKeys = Object.keys(randPool);
    if (poolKeys.length === 0) return null;

    if (randDistribution === "random") {
      return poolKeys[Math.floor(Math.random() * poolKeys.length)];
    }
    
    if (randDistribution === "weighted") {
      const totalWeight = Object.values(randPool).reduce((sum, w) => sum + w, 0);
      let random = Math.random() * totalWeight;
      for (const [id, weight] of Object.entries(randPool)) {
        random -= weight;
        if (random <= 0) return id;
      }
      return poolKeys[0];
    }
    
    if (randDistribution === "sequential") {
      const expanded = buildExpandedPool();
      if (expanded.length === 0) return null;
      const currentIdx = sequentialIndexRef.current % expanded.length;
      sequentialIndexRef.current += 1;
      return expanded[currentIdx];
    }
    
    return poolKeys[0];
  };

  // Get prepared strokes for a shape (normalized left-to-right)
  const getPreparedStrokes = (
    shapeId: string,
    abOverride?: { a: { x: number; y: number }; b: { x: number; y: number } }
  ): { strokes: Stroke[], pointA: { x: number; y: number }, pointB: { x: number; y: number } } | null => {
    const idx = patterns.findIndex(p => p.id === shapeId);
    if (idx === -1) return null;
    
    const shapeStrokes = patterns[idx].strokes;
    if (shapeStrokes.length === 0) return null;

    // User-set A/B override: skip auto-detect, use raw strokes as drawn.
    if (abOverride) {
      return { strokes: shapeStrokes, pointA: abOverride.a, pointB: abOverride.b };
    }
    
    let shapePoints = getAllPoints(shapeStrokes);
    if (shapePoints.length < 2) return null;
    
    let pointA = shapePoints[0];
    let pointB = shapePoints[shapePoints.length - 1];
    
    let strokesForSubstitution = shapeStrokes;
    if (pointA.x > pointB.x) {
      strokesForSubstitution = shapeStrokes.map(stroke => ({
        ...stroke,
        points: [...stroke.points].reverse(),
        rawPoints: stroke.rawPoints && stroke.rawPoints.length > 0 
          ? [...stroke.rawPoints].reverse() 
          : [...stroke.points].reverse(),
      }));
      shapePoints = getAllPoints(strokesForSubstitution);
      pointA = shapePoints[0];
      pointB = shapePoints[shapePoints.length - 1];
    }
    
    return { strokes: strokesForSubstitution, pointA, pointB };
  };

  // Enter Zoom Mode — normalise basePath & rulePath then open the fractal renderer
  const enterZoomMode = () => {
    if (!initialShape || !secondaryShape) return;

    // --- basePath: per-stroke, scaled to ~200 world units from shared bounding box ---
    const initialIdx = patterns.findIndex(p => p.id === initialShape);
    if (initialIdx === -1) return;
    const baseStrokes0 = patterns[initialIdx].strokes.filter(s => s.points.length >= 2);
    if (baseStrokes0.length === 0) return;
    const allBasePts0 = baseStrokes0.flatMap(s => s.points);

    const bMinX = Math.min(...allBasePts0.map(p => p.x));
    const bMaxX = Math.max(...allBasePts0.map(p => p.x));
    const bMinY = Math.min(...allBasePts0.map(p => p.y));
    const bMaxY = Math.max(...allBasePts0.map(p => p.y));
    const bcx = (bMinX + bMaxX) / 2;
    const bcy = (bMinY + bMaxY) / 2;
    const bExtent = Math.max(bMaxX - bMinX, bMaxY - bMinY, 1);
    const bScale = 200 / bExtent;
    const basePath = baseStrokes0.map(s =>
      s.points.map(p => ({ x: (p.x - bcx) * bScale, y: (p.y - bcy) * bScale }))
    );

    // --- rulePath: per-stroke, normalised so first point→(0,0), last point→(1,0) ---
    const prepared = getPreparedStrokes(secondaryShape, abOverrides[secondaryShape]);
    if (!prepared) return;
    const { strokes: secStrokes, pointA, pointB } = prepared;
    const rdx = pointB.x - pointA.x;
    const rdy = pointB.y - pointA.y;
    const rLen2 = rdx * rdx + rdy * rdy;
    if (rLen2 < 1e-10) return;

    const rulePath = secStrokes
      .filter(s => s.points.length >= 2)
      .map(s => s.points.map(p => {
        const rx = p.x - pointA.x, ry = p.y - pointA.y;
        return { x: (rx * rdx + ry * rdy) / rLen2, y: (ry * rdx - rx * rdy) / rLen2 };
      }));
    if (rulePath.length === 0) return;

    setZoomBasePath(basePath);
    setZoomRuleSequence([rulePath]);
    setZoomBasePatternId(patternSlot(initialShape));
    setZoomRulePatternIds([patternSlot(secondaryShape)]);
    setShowControlPanel(false);
    try { localStorage.setItem('awl-app16-zoom-state', JSON.stringify({ basePath, ruleSequence: [rulePath] })); } catch { /* storage full */ }
    setZoomMode(true);
  };

  // Sequence Zoom — builds an N-drawing sequence; first = base seed, rest = cycling rules
  const enterSequenceZoomMode = () => {
    if (seqDraftIds.length < 2) return;

    // First drawing → basePath, per-stroke, scaled from shared bounding box
    const firstIdx = patterns.findIndex(p => p.id === seqDraftIds[0]);
    if (firstIdx === -1) return;
    const baseStrokes = patterns[firstIdx].strokes.filter(s => s.points.length >= 2);
    if (baseStrokes.length === 0) return;
    const allBasePts = baseStrokes.flatMap(s => s.points);
    if (allBasePts.length < 2) return;

    const bMinX = Math.min(...allBasePts.map(p => p.x));
    const bMaxX = Math.max(...allBasePts.map(p => p.x));
    const bMinY = Math.min(...allBasePts.map(p => p.y));
    const bMaxY = Math.max(...allBasePts.map(p => p.y));
    const bcx = (bMinX + bMaxX) / 2;
    const bcy = (bMinY + bMaxY) / 2;
    const bExtent = Math.max(bMaxX - bMinX, bMaxY - bMinY, 1);
    const bScale = 200 / bExtent;
    const seqBase = baseStrokes.map(s =>
      s.points.map(p => ({ x: (p.x - bcx) * bScale, y: (p.y - bcy) * bScale }))
    );

    // Remaining drawings → rule sequence; each rule is an array of strokes (no inter-stroke connectors)
    const ruleSeq: { x: number; y: number }[][][] = [];
    const rulePatternIds: number[] = [];
    for (let i = 1; i < seqDraftIds.length; i++) {
      const prepared = getPreparedStrokes(seqDraftIds[i], abOverrides[seqDraftIds[i]]);
      if (!prepared) continue;
      const { strokes, pointA, pointB } = prepared;
      const rdx = pointB.x - pointA.x;
      const rdy = pointB.y - pointA.y;
      const rLen2 = rdx * rdx + rdy * rdy;
      if (rLen2 < 1e-10) continue;
      const strokePts = strokes
        .filter(s => s.points.length >= 2)
        .map(s => s.points.map(p => {
          const rx = p.x - pointA.x, ry = p.y - pointA.y;
          return { x: (rx * rdx + ry * rdy) / rLen2, y: (ry * rdx - rx * rdy) / rLen2 };
        }));
      if (strokePts.length > 0) {
        ruleSeq.push(strokePts);
        rulePatternIds.push(patternSlot(seqDraftIds[i]));
      }
    }

    if (ruleSeq.length === 0) return;

    setZoomBasePath(seqBase);
    setZoomRuleSequence(ruleSeq);
    setZoomBasePatternId(patternSlot(seqDraftIds[0]));
    setZoomRulePatternIds(rulePatternIds);
    setSeqBuilderOpen(false);
    setShowControlPanel(false);
    try { localStorage.setItem('awl-app16-zoom-state', JSON.stringify({ basePath: seqBase, ruleSequence: ruleSeq })); } catch { /* storage full */ }
    setZoomMode(true);
    trackEvent('sequence_zoom_launched', {
      sequence_length: seqDraftIds.length,
      rule_count: ruleSeq.length,
    });
  };

  // Random substitution - uses pool of shapes
  const performRandSubstitution = () => {
    if (!initialShape || Object.keys(randPool).length === 0) return;

    const initialIdx = patterns.findIndex(p => p.id === initialShape);
    if (initialIdx === -1) return;

    const initialStrokes = patterns[initialIdx].strokes;
    if (initialStrokes.length === 0) {
      toast({
        title: "Empty initial pattern",
        description: "Initial shape must have content",
        variant: "destructive",
        duration: 1500,
      });
      return;
    }

    const segments = extractLineSegments(initialStrokes);
    if (segments.length === 0) return;

    const resultStrokes: Stroke[] = [];

    segments.forEach(segment => {
      const pickedShapeId = pickFromRandPool();
      if (!pickedShapeId) return;
      
      const prepared = getPreparedStrokes(pickedShapeId);
      if (!prepared) return;
      
      const { strokes: strokesForSubstitution, pointA, pointB } = prepared;
      
      const currentAB = { x: pointB.x - pointA.x, y: pointB.y - pointA.y };
      const targetAB = { x: segment.end.x - segment.start.x, y: segment.end.y - segment.start.y };
      
      const currentLength = Math.sqrt(currentAB.x * currentAB.x + currentAB.y * currentAB.y);
      const targetLength = Math.sqrt(targetAB.x * targetAB.x + targetAB.y * targetAB.y);
      const scale = targetLength / Math.max(currentLength, 1);
      
      const currentAngle = Math.atan2(currentAB.y, currentAB.x);
      const targetAngle = Math.atan2(targetAB.y, targetAB.x);
      let angle = targetAngle - currentAngle;
      
      while (angle > Math.PI) angle -= 2 * Math.PI;
      while (angle < -Math.PI) angle += 2 * Math.PI;

      strokesForSubstitution.forEach(secondaryStroke => {
        const pointsToTransform = (secondaryStroke.rawPoints && secondaryStroke.rawPoints.length > 0) 
          ? secondaryStroke.rawPoints 
          : secondaryStroke.points;
        
        const transformed = transformPoints(
          pointsToTransform,
          angle,
          scale,
          segment.start.x - (pointA.x * Math.cos(angle) - pointA.y * Math.sin(angle)) * scale,
          segment.start.y - (pointA.x * Math.sin(angle) + pointA.y * Math.cos(angle)) * scale
        );

        resultStrokes.push({
          points: transformed,
          rawPoints: transformed,
          width: secondaryStroke.width,
          opacity: secondaryStroke.opacity,
          color: secondaryStroke.color,
          isErasing: false,
          recursionLevel: 0,
        });
      });
    });

    setPreviewSubstitution(resultStrokes);
    setSelectedPattern(initialShape);

    toast({
      title: "Random substitution ready",
      description: `Hit WRITE to choose which pattern to save to`,
      duration: 1500,
    });
  };

  // Main substitution algorithm - NEW METHODOLOGY
  const performSubstitution = () => {
    if (!initialShape || !secondaryShape) return;

    const initialIdx = patterns.findIndex(p => p.id === initialShape);
    const secondaryIdx = patterns.findIndex(p => p.id === secondaryShape);
    if (initialIdx === -1 || secondaryIdx === -1) return;

    const initialStrokes = patterns[initialIdx].strokes;
    const secondaryStrokes = patterns[secondaryIdx].strokes;

    if (initialStrokes.length === 0 || secondaryStrokes.length === 0) {
      toast({
        title: "Empty pattern",
        description: "Both initial and secondary shapes must have content",
        variant: "destructive",
        duration: 1500,
      });
      return;
    }

    // Check complexity BEFORE substitution
    const { predictedPoints, segments: estimatedSegments, secondaryPoints: secondaryPointsCount } = predictSubstitutionComplexity(initialIdx, secondaryIdx);
    
    if (predictedPoints > 100000) {
      setComplexityWarning({
        show: true,
        points: predictedPoints,
        segments: estimatedSegments,
        warning: "BLOCKED: Too complex (100k+ points). Simplify patterns first."
      });
      return;
    }
    
    if (predictedPoints > 15000) {
      setComplexityWarning({
        show: true,
        points: predictedPoints,
        segments: estimatedSegments,
        warning: "Warning: Complex pattern (15k+ points). May be slow. Hit PROCEED to continue."
      });
      return;
    }

    // Get all points from secondary pattern (Point A = first, Point B = last)
    let secondaryPoints = getAllPoints(secondaryStrokes);
    if (secondaryPoints.length < 2) return;

    let pointA = secondaryPoints[0];
    let pointB = secondaryPoints[secondaryPoints.length - 1];
    
    // NORMALIZE: Always draw left-to-right (Point A on left, Point B on right)
    let strokesForSubstitution = secondaryStrokes;
    if (pointA.x > pointB.x) {
      // Reverse the direction: Point B becomes first, Point A becomes last
      // Reverse all strokes in secondary (preserve rawPoints for fidelity)
      strokesForSubstitution = secondaryStrokes.map(stroke => ({
        ...stroke,
        points: [...stroke.points].reverse(),
        rawPoints: stroke.rawPoints && stroke.rawPoints.length > 0 
          ? [...stroke.rawPoints].reverse() 
          : [...stroke.points].reverse(),
      }));
      
      // Update points after reversal
      secondaryPoints = getAllPoints(strokesForSubstitution);
      pointA = secondaryPoints[0];
      pointB = secondaryPoints[secondaryPoints.length - 1];
    }

    // Get line segments from initial shape
    const segments = extractLineSegments(initialStrokes);
    if (segments.length === 0) return;

    // Generate substituted strokes - for each segment, transform entire secondary as one object
    const resultStrokes: Stroke[] = [];

    segments.forEach(segment => {
      // Current A→B vector of secondary
      const currentAB = {
        x: pointB.x - pointA.x,
        y: pointB.y - pointA.y,
      };
      
      // Target A→B vector (segment)
      const targetAB = {
        x: segment.end.x - segment.start.x,
        y: segment.end.y - segment.start.y,
      };
      
      // Scale factor
      const currentLength = Math.sqrt(currentAB.x * currentAB.x + currentAB.y * currentAB.y);
      const targetLength = Math.sqrt(targetAB.x * targetAB.x + targetAB.y * targetAB.y);
      const scale = targetLength / Math.max(currentLength, 1);
      
      // Angle to rotate from current AB to target AB
      const currentAngle = Math.atan2(currentAB.y, currentAB.x);
      const targetAngle = Math.atan2(targetAB.y, targetAB.x);
      let angle = targetAngle - currentAngle;
      
      // Normalize angle to [-π, π] range
      while (angle > Math.PI) angle -= 2 * Math.PI;
      while (angle < -Math.PI) angle += 2 * Math.PI;

      // Transform ALL secondary strokes as one unified object
      // Point A will end up at segment.start, Point B at segment.end
      strokesForSubstitution.forEach(secondaryStroke => {
        // Translate to origin, rotate, scale, then translate to segment.start
        // Transform rawPoints (highest fidelity) to preserve detail across recursion levels
        const pointsToTransform = (secondaryStroke.rawPoints && secondaryStroke.rawPoints.length > 0) 
          ? secondaryStroke.rawPoints 
          : secondaryStroke.points;
        
        const transformed = transformPoints(
          pointsToTransform,
          angle,
          scale,
          segment.start.x - (pointA.x * Math.cos(angle) - pointA.y * Math.sin(angle)) * scale,
          segment.start.y - (pointA.x * Math.sin(angle) + pointA.y * Math.cos(angle)) * scale
        );

        resultStrokes.push({
          points: transformed,
          rawPoints: transformed,
          width: secondaryStroke.width,
          opacity: secondaryStroke.opacity,
          color: secondaryStroke.color,
          isErasing: false,
          recursionLevel: 0,
        });
      });
    });

    // Directly apply substitution result to canvas
    setPreviewSubstitution(resultStrokes);
    setSelectedPattern(initialShape);

    toast({
      title: "Substitution ready",
      description: `Hit WRITE to choose which pattern to save to`,
      duration: 1500,
    });
  };

  const confirmWriteToPattern = () => {
    if (!pendingPatternId) return;
    
    const thickness = parseInt(thicknessIncreaseInput) || 2;
    setCurrentThicknessIncrease(thickness);
    setShowThicknessDialog(false);
    setShowDrawOnTopDialog(true);
  };

  const proceedWithWrite = () => {
    if (!pendingPatternId) return;
    setShowDrawOnTopDialog(false);
    executeWriteToPattern(pendingPatternId);
    setPendingPatternId(null);
  };

  const executeWriteToPattern = (patternId: string) => {
    const targetPattern = patternId;

    if (!previewSubstitution && strokes.length === 0) {
      setErrorDialog({
        title: "Nothing to write",
        description: "Draw something or create a substitution first"
      });
      return;
    }

    const newPatterns = [...patterns];
    const patternIdx = newPatterns.findIndex(p => p.id === patternId.trim());
    
    if (patternIdx === -1) {
      console.error("Pattern lookup failed. Patterns:", newPatterns.map(p => ({ id: p.id, type: typeof p.id })), "Target:", patternId, "Type:", typeof patternId);
      setErrorDialog({
        title: "Pattern not found",
        description: `Could not find pattern "${patternId}". Available: ${newPatterns.length > 0 ? newPatterns.map(p => p.id).join(", ") : "None loaded"}`
      });
      return;
    }
    
    // Increment recursion level for existing strokes
    const updatedStrokes = newPatterns[patternIdx].strokes.map(s => ({ ...s, recursionLevel: (s.recursionLevel || 0) + 1 }));
    
    // Write preview if it exists, otherwise write current strokes
    let strokesToWrite = previewSubstitution || strokes;
    
    // Validate and clean strokes before saving
    strokesToWrite = strokesToWrite.filter(stroke => {
      // Check if points are valid (not NaN, not empty, within canvas bounds)
      const validPoints = stroke.points.filter(p => 
        typeof p.x === 'number' && 
        typeof p.y === 'number' && 
        !isNaN(p.x) && 
        !isNaN(p.y) &&
        p.x >= 0 && p.x <= 2048 &&
        p.y >= 0 && p.y <= 2048
      );
      return validPoints.length >= 2;
    }).map(stroke => ({
      ...stroke,
      points: stroke.points.filter(p => 
        typeof p.x === 'number' && 
        typeof p.y === 'number' && 
        !isNaN(p.x) && 
        !isNaN(p.y) &&
        p.x >= 0 && p.x <= 2048 &&
        p.y >= 0 && p.y <= 2048
      ),
    }));

    if (strokesToWrite.length === 0) {
      setErrorDialog({
        title: "Invalid strokes",
        description: "No valid strokes to save. Try drawing or scaling differently."
      });
      return;
    }
    
    // Apply simplification at save time to control complexity across recursion levels
    const tolerance = calculateTolerance(simplificationLevel);
    strokesToWrite = strokesToWrite.map(stroke => ({
      ...stroke,
      points: simplifyPath(stroke.points, tolerance),
      rawPoints: simplifyPath(stroke.points, tolerance), // Bake in simplification
      recursionLevel: 0, // New strokes are at level 0
    }));
    
    newPatterns[patternIdx].strokes = [...updatedStrokes, ...strokesToWrite];
    setPatterns(newPatterns);
    
    try {
      localStorage.setItem("substitute_teacher_patterns", JSON.stringify(newPatterns));
    } catch (e) {
      if (e instanceof Error && e.name === "QuotaExceededError") {
        setQuotaCacheResult(null);
        setShowQuotaExceededDialog(true);
        return;
      }
      throw e;
    }
    
    setPreviewSubstitution(null);
    setHideInitialInPreview(false);
    setUndoHistory([]);
    setUndoIndex(-1);
    setShowWriteToDialog(false);
    setSelectedPattern(patternId);
    redrawCanvas();
    
    toast({
      title: "Written to pattern",
      description: `Substitution saved to pattern ${targetPattern} (simplified at level ${simplificationLevel})`,
      duration: 1500,
    });
  };

  const cancelSubstitution = () => {
    setPreviewSubstitution(null);
    setHideInitialInPreview(false);
    setInitialShape(null);
    setSecondaryShape(null);
    setComplexityWarning(null);
    redrawCanvas();
    toast({
      title: "Substitution cancelled",
      duration: 1500,
    });
  };

  // Force perform substitution (used after complexity warning)
  const forcePerformSubstitution = () => {
    if (!initialShape || !secondaryShape) return;

    const initialIdx = patterns.findIndex(p => p.id === initialShape);
    const secondaryIdx = patterns.findIndex(p => p.id === secondaryShape);
    if (initialIdx === -1 || secondaryIdx === -1) return;

    const initialStrokes = patterns[initialIdx].strokes;
    const secondaryStrokes = patterns[secondaryIdx].strokes;
    if (initialStrokes.length === 0 || secondaryStrokes.length === 0) return;

    // Get all points from secondary pattern (Point A = first, Point B = last)
    let secondaryPoints = getAllPoints(secondaryStrokes);
    if (secondaryPoints.length < 2) return;

    let pointA = secondaryPoints[0];
    let pointB = secondaryPoints[secondaryPoints.length - 1];
    
    // NORMALIZE: Always draw left-to-right (Point A on left, Point B on right)
    let strokesForSubstitution = secondaryStrokes;
    if (pointA.x > pointB.x) {
      strokesForSubstitution = secondaryStrokes.map(stroke => ({
        ...stroke,
        points: [...stroke.points].reverse(),
        rawPoints: stroke.rawPoints && stroke.rawPoints.length > 0 
          ? [...stroke.rawPoints].reverse() 
          : [...stroke.points].reverse(),
      }));
      
      secondaryPoints = getAllPoints(strokesForSubstitution);
      pointA = secondaryPoints[0];
      pointB = secondaryPoints[secondaryPoints.length - 1];
    }

    // Get line segments from initial shape
    const segments = extractLineSegments(initialStrokes);
    if (segments.length === 0) return;

    // Generate substituted strokes
    const resultStrokes: Stroke[] = [];

    segments.forEach(segment => {
      const currentAB = {
        x: pointB.x - pointA.x,
        y: pointB.y - pointA.y,
      };
      
      const targetAB = {
        x: segment.end.x - segment.start.x,
        y: segment.end.y - segment.start.y,
      };
      
      const currentLength = Math.sqrt(currentAB.x * currentAB.x + currentAB.y * currentAB.y);
      const targetLength = Math.sqrt(targetAB.x * targetAB.x + targetAB.y * targetAB.y);
      const scale = targetLength / Math.max(currentLength, 1);
      
      const currentAngle = Math.atan2(currentAB.y, currentAB.x);
      const targetAngle = Math.atan2(targetAB.y, targetAB.x);
      let angle = targetAngle - currentAngle;
      
      while (angle > Math.PI) angle -= 2 * Math.PI;
      while (angle < -Math.PI) angle += 2 * Math.PI;

      strokesForSubstitution.forEach(secondaryStroke => {
        const pointsToTransform = (secondaryStroke.rawPoints && secondaryStroke.rawPoints.length > 0) 
          ? secondaryStroke.rawPoints 
          : secondaryStroke.points;
        
        const transformed = transformPoints(
          pointsToTransform,
          angle,
          scale,
          segment.start.x - (pointA.x * Math.cos(angle) - pointA.y * Math.sin(angle)) * scale,
          segment.start.y - (pointA.x * Math.sin(angle) + pointA.y * Math.cos(angle)) * scale
        );

        resultStrokes.push({
          points: transformed,
          rawPoints: transformed,
          width: secondaryStroke.width,
          opacity: secondaryStroke.opacity,
          color: secondaryStroke.color,
          isErasing: false,
          recursionLevel: 0,
        });
      });
    });

    setPreviewSubstitution(resultStrokes);
    setSelectedPattern(initialShape);
    setComplexityWarning(null);
    toast({
      title: "Substitution ready",
      description: `${resultStrokes.length} strokes, hit WRITE to save`,
      duration: 1500,
    });
  };

  const saveAsOSR = (patternLetter: string, osrType: "INI" | "SEC" | "TER") => {
    if (!previewSubstitution) {
      toast({
        title: "No preview",
        description: "Create a substitution preview first",
        variant: "destructive",
        duration: 1500,
      });
      return;
    }

    const osrName = `${initialShape} into ${secondaryShape}`;
    
    // Apply simplification at save time to control complexity across recursion levels
    const tolerance = calculateTolerance(simplificationLevel);
    const simplifiedStrokes = previewSubstitution.map(stroke => ({
      ...stroke,
      points: simplifyPath(stroke.points, tolerance),
      rawPoints: simplifyPath(stroke.points, tolerance), // Bake in simplification
    }));
    
    const newOSR: OSR = {
      id: Date.now().toString(),
      name: osrName,
      strokes: simplifiedStrokes,
      type: osrType,
      createdAt: Date.now(),
    };

    setOsrs([...osrs, newOSR]);
    
    // Also save to the selected pattern
    const newPatterns = [...patterns];
    const patternIdx = patterns.findIndex(p => p.id === patternLetter);
    newPatterns[patternIdx].strokes = simplifiedStrokes;
    setPatterns(newPatterns);
    
    setPreviewSubstitution(null);
    setHideInitialInPreview(false);
    setShowOsrDialog(false);
    setOsrDialogStep("type");
    setSelectedOsrType(null);
    redrawCanvas();

    toast({
      title: "OSR saved",
      description: `Saved as "${osrName}" (${osrType}) to pattern ${patternLetter} (simplified at level ${simplificationLevel})`,
      duration: 1500,
    });
  };

  const loadOSR = (osr: OSR) => {
    const newPatterns = [...patterns];
    const patternIdx = patterns.findIndex(p => p.id === "A");
    newPatterns[patternIdx].strokes = osr.strokes;
    setPatterns(newPatterns);
    setSelectedPattern("A");

    toast({
      title: "OSR loaded",
      description: `Loaded "${osr.name}" to pattern A`,
      duration: 1500,
    });
  };

  const deleteOSR = (osrId: string) => {
    setOsrs(osrs.filter(o => o.id !== osrId));
    toast({
      title: "OSR deleted",
      duration: 1000,
    });
  };

  const handleSaveImage = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    await saveCanvasAs(canvas, `Pattern ${selectedPattern}`, `pattern-${selectedPattern}.jpg`);
    toast({ title: "Pattern exported", description: `Pattern ${selectedPattern} saved as JPEG`, duration: 1500 });
  };

  return (
    <div className="relative w-full h-screen bg-slate-900 overflow-hidden flex flex-col">
      <HomeButton />

      {/* Top bar */}
      <div className="bg-slate-800 border-b border-slate-700 p-3 flex flex-wrap gap-2 items-center justify-between overflow-x-auto">
        <div className="flex gap-1">
          <Button
            onClick={undo}
            disabled={undoIndex <= 0}
            size="icon"
            className="h-10 w-10 bg-slate-600 hover:bg-slate-700 disabled:opacity-50"
            data-testid="button-undo"
          >
            <RotateCcw className="w-4 h-4" />
          </Button>
          <Button
            onClick={redo}
            disabled={undoIndex >= undoHistory.length - 1}
            size="icon"
            className="h-10 w-10 bg-slate-600 hover:bg-slate-700 disabled:opacity-50"
            data-testid="button-redo"
          >
            <RotateCw className="w-4 h-4" />
          </Button>
        </div>

        <div className="flex gap-1 ml-auto flex-wrap items-center">
          {PATTERN_IDS.map(id => {
            const randWeight = randPool[id] || 0;
            const isInRandPool = randWeight > 0;
            return (
              <Button
                key={id}
                onClick={() => switchPattern(id)}
                className={`min-w-10 h-10 font-bold text-sm relative ${
                  printToScreenMode
                    ? "bg-emerald-500 hover:bg-emerald-600 text-black"
                    : selectionMode === "rand"
                    ? isInRandPool
                      ? "bg-cyan-500 hover:bg-cyan-600 text-black"
                      : "bg-slate-500 hover:bg-slate-600 text-white"
                    : selectionMode
                    ? "bg-amber-500 hover:bg-amber-600 text-black"
                    : selectedPattern === id
                    ? "bg-cyan-500 hover:bg-cyan-600 text-black"
                    : "bg-slate-600 hover:bg-slate-700 text-white"
                }`}
                data-testid={`button-pattern-${id}`}
              >
                {id}
                {selectionMode === "rand" && randWeight > 0 && (
                  <span className="absolute -top-1 -right-1 bg-red-500 text-white text-[10px] w-4 h-4 rounded-full flex items-center justify-center">
                    {randWeight}
                  </span>
                )}
              </Button>
            );
          })}
          <Button
            onClick={panicStop}
            className="bg-red-900 hover:bg-red-950 text-white text-xs h-10 px-3 font-bold"
            data-testid="button-panic-stop"
          >
            PANIC STOP
          </Button>
          <Button
            onClick={() => {
              setThicknessIncreaseInput("2");
              setPendingPatternId(selectedPattern);
              setShowThicknessDialog(true);
            }}
            className="bg-purple-700 hover:bg-purple-600 text-white text-xs h-10 px-3 font-bold"
            data-testid="button-write"
          >
            WRITE
          </Button>
          <Button
            onClick={clearPattern}
            className="bg-red-700 hover:bg-red-600 text-xs h-10 px-2"
            data-testid="button-clear"
          >
            Clear
          </Button>
          <Button
            onClick={kansasClear}
            className="bg-orange-700 hover:bg-orange-600 text-xs h-10 px-2"
            data-testid="button-kansas-clear"
          >
            Kansas clear
          </Button>
          <Button
            onClick={handleSaveImage}
            className="bg-blue-700 hover:bg-blue-600 text-xs h-10 px-2"
            data-testid="button-export"
          >
            <Download className="w-3 h-3 mr-1" />
            Save JPEG
          </Button>
          <Button
            onClick={() => {
              setSeqDraftIds([]);
              setSeqPreviewId(null);
              setSeqBuilderOpen(true);
              trackEvent('sequence_zoom_builder_opened');
            }}
            disabled={patterns.filter(p => p.strokes.length > 0).length < 2}
            className="bg-emerald-700 hover:bg-emerald-600 text-xs h-10 px-3 font-bold disabled:opacity-40"
            data-testid="button-zoom-mode"
          >
            SEQ ZOOM
          </Button>
          <Link href="/">
            <Button
              className="bg-slate-600 hover:bg-slate-700 text-xs h-10 px-2"
              data-testid="button-home"
            >
              <Home className="w-3 h-3" />
            </Button>
          </Link>
        </div>
      </div>

      {/* Zoom Mode overlay */}
      {seqBuilderOpen && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 200, background: 'rgba(0,0,0,0.97)', display: 'flex', flexDirection: 'column', fontFamily: 'monospace' }}>
          {/* Header */}
          <div style={{ padding: '14px 20px', borderBottom: '1px solid #2a2a2a', display: 'flex', alignItems: 'center', gap: 14 }}>
            <span style={{ color: '#fff', fontSize: 15, fontWeight: 700, letterSpacing: 1 }}>ZOOM SEQUENCE BUILDER</span>
            <span style={{ color: '#555', fontSize: 11 }}>First slot = base shape · rest = substitution rules · sequence loops</span>
          </div>

          {/* Current sequence strip */}
          <div style={{ padding: '10px 20px', borderBottom: '1px solid #1a1a1a', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minHeight: 52 }}>
            {seqDraftIds.length === 0
              ? <span style={{ color: '#444', fontSize: 12 }}>No drawings selected yet — click a name on the left to preview, then confirm</span>
              : seqDraftIds.map((id, i) => (
                <div key={`${id}-${i}`} style={{
                  display: 'flex', alignItems: 'center', gap: 5,
                  background: i === 0 ? '#0d2a0d' : '#0d0d2a',
                  border: `1px solid ${i === 0 ? '#1f5c1f' : '#1f1f5c'}`,
                  borderRadius: 6, padding: '3px 8px 3px 10px',
                }}>
                  <span style={{ color: '#555', fontSize: 9, marginRight: 2 }}>{i + 1}</span>
                  <span style={{ color: i === 0 ? '#55ee55' : '#6688ff', fontSize: 15, fontWeight: 700 }}>{id}</span>
                  <button
                    onClick={() => setSeqDraftIds(prev => prev.filter((_, j) => j !== i))}
                    style={{ background: 'none', border: 'none', color: '#883333', cursor: 'pointer', fontSize: 13, padding: '0 0 0 6px', lineHeight: 1 }}
                  >✕</button>
                </div>
              ))
            }
            {seqDraftIds.length >= 2 && (
              <span style={{ color: '#333', fontSize: 11, marginLeft: 4 }}>→ loops back to start</span>
            )}
          </div>

          {/* Main area: name list + preview */}
          <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
            {/* Pattern name list */}
            <div style={{ width: 110, borderRight: '1px solid #1a1a1a', overflowY: 'auto', padding: '8px 0' }}>
              {patterns.filter(p => p.strokes.length > 0).map(p => (
                <button
                  key={p.id}
                  onClick={() => {
                    setSeqPreviewId(p.id);
                    // Auto-init A/B from stroke endpoints if not yet set for this pattern
                    setAbOverrides(prev => {
                      if (prev[p.id]) return prev;
                      const prepared = getPreparedStrokes(p.id);
                      if (!prepared) return prev;
                      return { ...prev, [p.id]: { a: prepared.pointA, b: prepared.pointB } };
                    });
                  }}
                  style={{
                    display: 'block', width: '100%', textAlign: 'left',
                    padding: '9px 18px',
                    background: seqPreviewId === p.id ? '#16163a' : 'transparent',
                    border: 'none',
                    borderLeft: seqPreviewId === p.id ? '3px solid #4455cc' : '3px solid transparent',
                    color: seqPreviewId === p.id ? '#8899ff' : '#aaa',
                    fontFamily: 'monospace', fontSize: 16, fontWeight: 700, cursor: 'pointer',
                  }}
                  data-testid={`button-seq-pick-${p.id}`}
                >
                  {p.id}
                </button>
              ))}
            </div>

            {/* Preview pane */}
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 20 }}>
              {seqPreviewId ? (() => {
                const pat = patterns.find(p => p.id === seqPreviewId);
                return pat ? (
                  <>
                    {abOverrides[seqPreviewId] ? (
                      <AbEditor
                        pattern={pat}
                        pointA={abOverrides[seqPreviewId].a}
                        pointB={abOverrides[seqPreviewId].b}
                        onABChange={(a, b) => setAbOverrides(prev => ({ ...prev, [seqPreviewId]: { a, b } }))}
                      />
                    ) : (
                      <SeqMiniPreview pattern={pat} />
                    )}
                    <div style={{ fontFamily: 'monospace', fontSize: 11, color: '#555', textAlign: 'center', lineHeight: 1.5 }}>
                      <span style={{ color: '#00cc44' }}>A</span> drag start &nbsp;·&nbsp; <span style={{ color: '#ff4422' }}>B</span> drag end &nbsp;·&nbsp; ● drag line to move axis
                    </div>
                    <button
                      onClick={() => setSeqDraftIds(prev => [...prev, seqPreviewId])}
                      style={{
                        background: '#1a4a8a', color: '#aacfff', border: '1px solid #2255aa',
                        borderRadius: 6, padding: '10px 30px',
                        fontFamily: 'monospace', fontSize: 14, fontWeight: 700, cursor: 'pointer',
                      }}
                      data-testid="button-seq-confirm"
                    >
                      + Add "{seqPreviewId}" to sequence
                    </button>
                  </>
                ) : null;
              })() : (
                <span style={{ color: '#333', fontSize: 14 }}>← Click a drawing name to preview it</span>
              )}
            </div>
          </div>

          {/* Footer */}
          <div style={{ padding: '12px 20px', borderTop: '1px solid #1a1a1a', display: 'flex', gap: 12, alignItems: 'center' }}>
            <button
              onClick={() => { setSeqBuilderOpen(false); setSeqDraftIds([]); setSeqPreviewId(null); }}
              style={{ background: '#1c1c1c', color: '#888', border: '1px solid #333', borderRadius: 6, padding: '8px 20px', fontFamily: 'monospace', fontSize: 13, cursor: 'pointer' }}
              data-testid="button-seq-cancel"
            >
              Cancel
            </button>
            <div style={{ flex: 1, color: '#444', fontSize: 12 }}>
              {seqDraftIds.length >= 2
                ? `Sequence: ${seqDraftIds.join(' → ')} → ${seqDraftIds[0]} …`
                : seqDraftIds.length === 1
                  ? 'Add at least one more drawing (the substitution rule)'
                  : ''}
            </div>
            <button
              onClick={enterSequenceZoomMode}
              disabled={seqDraftIds.length < 2}
              style={{
                background: seqDraftIds.length >= 2 ? '#145214' : '#111',
                color: seqDraftIds.length >= 2 ? '#77ee77' : '#333',
                border: `1px solid ${seqDraftIds.length >= 2 ? '#1e7a1e' : '#222'}`,
                borderRadius: 6, padding: '8px 28px',
                fontFamily: 'monospace', fontSize: 14, fontWeight: 700,
                cursor: seqDraftIds.length >= 2 ? 'pointer' : 'not-allowed',
              }}
              data-testid="button-seq-launch"
            >
              {seqDraftIds.length >= 2 ? `Launch [${seqDraftIds.join('')}]` : 'Launch (need ≥ 2 drawings)'}
            </button>
          </div>
        </div>
      )}

      {zoomMode && (
        <ZoomCanvas
          basePath={zoomBasePath}
          ruleSequence={zoomRuleSequence}
          seqDraftIds={seqDraftIds}
          basePatternId={zoomBasePatternId}
          rulePatternIds={zoomRulePatternIds}
          onExit={() => { try { localStorage.removeItem('awl-app16-zoom-state'); } catch { /* ignore */ } setZoomMode(false); }}
        />
      )}

      {/* Storage Quota Exceeded Dialog */}
      <AlertDialog open={showQuotaExceededDialog} onOpenChange={(open) => {
        setShowQuotaExceededDialog(open);
        if (!open) setQuotaCacheResult(null);
      }}>
        <AlertDialogContent className="bg-slate-800 border border-orange-500 text-slate-100">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-orange-300 text-lg">
              {quotaCacheResult ? "Cache Cleared!" : "Can't Save - Storage Full"}
            </AlertDialogTitle>
            {!quotaCacheResult && (
              <AlertDialogDescription className="text-slate-300 text-sm mt-2">
                Your work is safe in memory, but you'll need to free up space before saving.
              </AlertDialogDescription>
            )}
          </AlertDialogHeader>
          {!quotaCacheResult ? (
            <>
              <div className="bg-slate-700 p-3 rounded border border-slate-600 text-xs text-slate-200 mt-2">
                <p>You can delete unused OSRs or patterns manually to make room, or clear all app data.</p>
              </div>
              <div className="flex gap-2 mt-4">
                <Button 
                  className="flex-1 bg-slate-600 hover:bg-slate-500 text-white"
                  onClick={() => {
                    setShowQuotaExceededDialog(false);
                    toast({
                      title: "Storage Full",
                      description: "Delete unused OSRs or patterns to free up space.",
                      duration: 5000,
                    });
                  }}
                  data-testid="button-quota-cancel"
                >
                  OK, I'll Handle It
                </Button>
                <Button 
                  className="flex-1 bg-red-600 hover:bg-red-700 text-white font-bold"
                  onClick={() => {
                    const result = clearHeavyCache();
                    setQuotaCacheResult(result);
                    calculateStorageUsage();
                  }}
                  data-testid="button-quota-clear-cache"
                >
                  <Trash2 className="w-4 h-4 mr-1" />
                  Clear All
                </Button>
              </div>
            </>
          ) : (
            <>
              {quotaCacheResult.keysCleared > 0 ? (
                <>
                  <p className="text-green-300 text-lg mt-2">
                    Freed ~{formatBytes(quotaCacheResult.bytesFreed)} ({quotaCacheResult.keysCleared} items)
                  </p>
                  <p className="text-slate-300 text-sm mt-2">
                    Click reload to apply changes.
                  </p>
                </>
              ) : (
                <>
                  <p className="text-yellow-300 text-lg mt-2">
                    No cache data found
                  </p>
                  <p className="text-slate-300 text-sm mt-2">
                    Try deleting OSRs manually.
                  </p>
                </>
              )}
              <Button 
                className={`${quotaCacheResult.keysCleared > 0 ? 'bg-green-600 hover:bg-green-700' : 'bg-slate-600 hover:bg-slate-700'} text-white font-bold mt-4 w-full`}
                onClick={() => {
                  if (quotaCacheResult.keysCleared > 0) {
                    window.location.reload();
                  } else {
                    setShowQuotaExceededDialog(false);
                    setQuotaCacheResult(null);
                  }
                }}
              >
                {quotaCacheResult.keysCleared > 0 ? "Reload" : "Done"}
              </Button>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>

      {/* Storage Usage Meter - Top Right */}
      <div className="fixed top-3 right-3 z-[9998] flex items-center gap-2 bg-slate-800 px-3 py-2 rounded border border-slate-600">
        <div className="w-32 h-4 bg-slate-700 rounded border border-slate-600 overflow-hidden">
          <div
            className={`h-full transition-all ${
              storageUsagePercent > 90
                ? "bg-red-600"
                : storageUsagePercent > 70
                ? "bg-orange-500"
                : "bg-green-600"
            }`}
            style={{ width: `${Math.min(100, storageUsagePercent)}%` }}
          />
        </div>
        <span className="text-xs text-slate-300 font-mono w-10 text-right">{Math.round(storageUsagePercent)}%</span>
      </div>

      {/* Complexity Warning Dialog */}
      {complexityWarning?.show && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[10001]">
          <div className="bg-slate-800 border-2 border-orange-500 rounded-lg p-6 max-w-md">
            <p className="text-orange-400 text-sm font-bold mb-4">{complexityWarning.warning}</p>
            <div className="text-slate-300 text-xs mb-4 space-y-1">
              <p>Segments: {complexityWarning.segments}</p>
              <p>Predicted points: {complexityWarning.points.toLocaleString()}</p>
            </div>
            {complexityWarning.points <= 100000 ? (
              <div className="flex gap-2">
                <Button
                  onClick={() => {
                    setComplexityWarning(null);
                    forcePerformSubstitution();
                  }}
                  className="flex-1 bg-orange-700 hover:bg-orange-600 text-xs h-8 font-bold"
                  data-testid="button-proceed-complexity"
                >
                  PROCEED ANYWAY
                </Button>
                <Button
                  onClick={() => {
                    setComplexityWarning(null);
                    cancelSubstitution();
                  }}
                  className="flex-1 bg-slate-600 hover:bg-slate-700 text-xs h-8"
                  data-testid="button-cancel-complexity"
                >
                  Cancel
                </Button>
              </div>
            ) : (
              <Button
                onClick={() => {
                  setComplexityWarning(null);
                  cancelSubstitution();
                }}
                className="w-full bg-red-700 hover:bg-red-600 text-xs h-8"
                data-testid="button-blocked-complexity"
              >
                Too Complex - Dismissed
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Control panel toggle button - ALWAYS VISIBLE */}
      <div className="fixed top-3 right-3 z-[10000]">
        <Button
          onClick={() => setShowControlPanel(!showControlPanel)}
          className="bg-cyan-600 hover:bg-cyan-700 text-white font-bold text-xs px-2 py-1"
          data-testid="button-toggle-panel"
        >
          {showControlPanel ? "⊟ Panel" : "⊞ Panel"}
        </Button>
      </div>

      {/* Main content - Full screen canvas */}
      <div className="flex flex-1 overflow-hidden relative w-full h-full items-center justify-center">
        <canvas
          ref={canvasRef}
          width={2048}
          height={2048}
          className={`bg-black block ${snapActive ? 'cursor-none' : 'cursor-crosshair'}`}
          style={{ imageRendering: "crisp-edges", touchAction: "none", transform: `scale(${zoom / 100})`, transformOrigin: "center", maxWidth: "100%", maxHeight: "100%", aspectRatio: "1" }}
          onClick={handleCanvasClick}
          onMouseDown={startDrawing}
          onMouseMove={drawStroke}
          onMouseUp={stopDrawing}
          onMouseLeave={(e) => { stopDrawing(e); if (snapCursorRef.current) snapCursorRef.current.style.display = 'none'; }}
          onTouchStart={startDrawing}
          onTouchMove={drawStroke}
          onTouchEnd={(e) => { stopDrawing(e); if (snapCursorRef.current) snapCursorRef.current.style.display = 'none'; }}
          data-testid="canvas-drawing"
        />
      

        {/* Snap cursor indicator — fixed, positioned via direct DOM update in drawStroke */}
        <div
          ref={snapCursorRef}
          style={{ display: 'none', position: 'fixed', width: 20, height: 20, marginLeft: -10, marginTop: -10, pointerEvents: 'none', zIndex: 99999 }}
        >
          <div style={{ position: 'absolute', inset: 0, border: '2px solid #5599FF', borderRadius: '50%', boxShadow: '0 0 5px #5599FF88' }} />
          <div style={{ position: 'absolute', left: -10, top: 8, width: 40, height: 2, background: 'rgba(85,153,255,0.7)' }} />
          <div style={{ position: 'absolute', top: -10, left: 8, width: 2, height: 40, background: 'rgba(85,153,255,0.7)' }} />
        </div>

        {/* Snap-to-Grid HUD — bottom-centre strip */}
        <div style={{
          position: 'fixed', bottom: 16, left: '50%', transform: 'translateX(-50%)',
          display: 'flex', alignItems: 'center', gap: 8,
          background: 'rgba(0,0,0,0.88)',
          border: `1px solid ${snapActive ? '#2255cc' : '#2a2a2a'}`,
          borderRadius: 8, padding: '5px 12px', pointerEvents: 'all',
          whiteSpace: 'nowrap', zIndex: 9994, transition: 'border-color 0.2s',
        }}>
          {/* Snap toggle */}
          <button
            onClick={() => setSnapActive(v => !v)}
            style={{
              fontFamily: 'monospace', fontSize: '11px', fontWeight: 700,
              padding: '3px 9px', borderRadius: 5, border: 'none', cursor: 'pointer',
              background: snapActive ? '#1a3a8a' : 'rgba(255,255,255,0.07)',
              color: snapActive ? '#5599FF' : '#555',
            }}
            data-testid="button-snap-toggle"
          >
            {snapActive ? '⊕ SNAP ON' : '⊕ SNAP'}
          </button>

          {/* Grid type */}
          {(['square', 'triangle'] as const).map(type => (
            <button
              key={type}
              onClick={() => { setSnapGridType(type); }}
              disabled={!snapActive}
              style={{
                fontFamily: 'monospace', fontSize: '11px', fontWeight: 700,
                padding: '3px 8px', borderRadius: 5, border: 'none',
                cursor: snapActive ? 'pointer' : 'default',
                background: snapActive && snapGridType === type ? '#152e60' : 'rgba(255,255,255,0.04)',
                color: !snapActive ? '#2a2a2a' : snapGridType === type ? '#5599FF' : '#555',
                opacity: snapActive ? 1 : 0.4,
              }}
              data-testid={`button-snap-${type}`}
            >
              {type === 'square' ? '▦ Square' : '△ Tri'}
            </button>
          ))}

          {/* Diagonal mode toggle */}
          <button
            onClick={() => setSnapDiag(v => !v)}
            disabled={!snapActive}
            title="Allow diagonal strokes (45° / 60°) — eliminates stair-steps"
            style={{
              fontFamily: 'monospace', fontSize: '11px', fontWeight: 700,
              padding: '3px 8px', borderRadius: 5, border: 'none',
              cursor: snapActive ? 'pointer' : 'default',
              background: snapActive && snapDiag ? '#152e60' : 'rgba(255,255,255,0.04)',
              color: !snapActive ? '#2a2a2a' : snapDiag ? '#5599FF' : '#555',
              opacity: snapActive ? 1 : 0.4,
            }}
            data-testid="button-snap-diag"
          >
            ◇ Diag
          </button>

          {/* Size slider — discrete doubling steps */}
          <span style={{ fontFamily: 'monospace', fontSize: '10px', color: snapActive ? '#666' : '#333', marginLeft: 2 }}>size</span>
          <input
            type="range" min={0} max={4} step={1}
            value={snapSizeIdx}
            onChange={e => setSnapSizeIdx(Number(e.target.value))}
            disabled={!snapActive}
            style={{ width: 80, accentColor: '#5599FF', cursor: snapActive ? 'pointer' : 'default', opacity: snapActive ? 1 : 0.28 }}
            data-testid="slider-snap-size"
          />
          <span style={{ fontFamily: 'monospace', fontSize: '12px', fontWeight: 700, color: snapActive ? '#5599FF' : '#333', minWidth: 26 }}>
            {SNAP_SIZES[snapSizeIdx]}
          </span>

          {/* A/B divider */}
          <div style={{ width: 1, height: 20, background: '#333', margin: '0 2px' }} />

          {/* A/B toggle */}
          <button
            onClick={() => setShowAB(v => !v)}
            style={{
              fontFamily: 'monospace', fontSize: '11px', fontWeight: 700,
              padding: '3px 9px', borderRadius: 5, border: 'none', cursor: 'pointer',
              background: showAB ? '#2a1a4a' : 'rgba(255,255,255,0.07)',
              color: showAB ? '#cc99ff' : '#555',
            }}
            data-testid="button-ab-toggle"
          >
            {showAB ? '◎ A/B ON' : '◉ A/B'}
          </button>

          {/* Reset A/B */}
          <button
            onClick={() => {
              setAbOverrides(prev => {
                const next = { ...prev };
                delete next[selectedPattern];
                return next;
              });
            }}
            disabled={!showAB || !abOverrides[selectedPattern]}
            title="Reset A/B to stroke endpoints"
            style={{
              fontFamily: 'monospace', fontSize: '11px', fontWeight: 700,
              padding: '3px 8px', borderRadius: 5, border: 'none',
              cursor: (showAB && abOverrides[selectedPattern]) ? 'pointer' : 'default',
              background: 'rgba(255,255,255,0.04)',
              color: (showAB && abOverrides[selectedPattern]) ? '#cc99ff' : '#333',
              opacity: (showAB && abOverrides[selectedPattern]) ? 1 : 0.4,
            }}
            data-testid="button-ab-reset"
          >
            ↺ reset
          </button>
        </div>

        {/* Clear confirmation dialog */}
        {showClearConfirm && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[10001]">
            <div className="bg-slate-800 border-2 border-slate-500 rounded-lg p-6 max-w-xs">
              <p className="text-slate-300 text-sm mb-4">Are you sure? This will delete all strokes in pattern {selectedPattern}. You can't undo this.</p>
              <div className="flex gap-3">
                <Button
                  onClick={() => setShowClearConfirm(false)}
                  className="flex-1 bg-slate-600 hover:bg-slate-700 text-xs h-9"
                  data-testid="button-cancel-clear"
                >
                  Cancel
                </Button>
                <Button
                  onClick={confirmClear}
                  className="flex-1 bg-red-700 hover:bg-red-600 text-xs h-9"
                  data-testid="button-confirm-clear"
                >
                  Clear All
                </Button>
              </div>
            </div>
          </div>
        )}

        {showWriteToDialog && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[10002]">
            <div className="bg-slate-800 border-2 border-slate-500 rounded-lg p-6 max-w-md max-h-96 flex flex-col">
              <div className="flex items-center justify-between mb-3">
                <p className="text-slate-300 font-bold">Choose where to save:</p>
                <Button
                  onClick={() => setShowWriteToDialog(false)}
                  size="icon"
                  className="h-6 w-6 bg-slate-700 hover:bg-slate-600"
                  data-testid="button-close-write-dialog"
                >
                  <X className="w-3 h-3" />
                </Button>
              </div>
              <div className="flex-1 overflow-y-auto">
                <div className="grid grid-cols-6 gap-2 mb-4">
                  {PATTERN_IDS.map(letter => {
                    const isEmpty = patterns.find(p => p.id === letter)?.strokes.length === 0;
                    return (
                      <Button
                        key={letter}
                        onClick={() => {
                          setThicknessIncreaseInput("2");
                          setPendingPatternId(letter);
                          setShowWriteToDialog(false);
                          setShowThicknessDialog(true);
                        }}
                        disabled={!isEmpty}
                        className={`h-9 font-bold ${isEmpty ? "bg-cyan-600 hover:bg-cyan-700 text-black" : "bg-slate-600 text-slate-400 cursor-not-allowed opacity-50"}`}
                        data-testid={`button-write-to-${letter}`}
                      >
                        {letter}
                      </Button>
                    );
                  })}
                </div>
              </div>
              <Button
                onClick={() => setShowWriteToDialog(false)}
                className="w-full bg-slate-600 hover:bg-slate-700 text-xs h-8 mt-3"
                data-testid="button-cancel-write-dialog"
              >
                Cancel
              </Button>
            </div>
          </div>
        )}

        {/* Thickness Increase Dialog */}
        {showThicknessDialog && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 pointer-events-auto">
            <div className="bg-slate-800 border-2 border-purple-600 rounded-lg p-6 max-w-sm" role="dialog" aria-labelledby="thickness-dialog-title">
              <h3 id="thickness-dialog-title" className="text-purple-300 font-bold text-lg mb-3">Widening old drawing OK?</h3>
              <p className="text-slate-300 text-sm mb-4">Old recursion layers will be thickened by this amount per level (pixels):</p>
              <input
                type="number"
                min="0"
                max="20"
                value={thicknessIncreaseInput}
                onChange={(e) => setThicknessIncreaseInput(e.target.value)}
                className="w-full px-3 py-2 bg-slate-700 border border-slate-600 rounded text-white text-sm mb-3"
                data-testid="input-thickness-increase"
              />
              <div className="text-slate-400 text-xs mb-4">Preview: Level 1 will be +{thicknessIncreaseInput}px, Level 2 will be +{Number(thicknessIncreaseInput) * 2}px, etc.</div>
              <div className="flex gap-2">
                <Button
                  onClick={() => setShowThicknessDialog(false)}
                  className="flex-1 bg-slate-700 hover:bg-slate-600 text-xs h-8"
                  data-testid="button-cancel-thickness"
                >
                  Cancel
                </Button>
                <Button
                  onClick={confirmWriteToPattern}
                  className="flex-1 bg-purple-700 hover:bg-purple-600 text-xs h-8 font-bold"
                  data-testid="button-confirm-thickness"
                >
                  OK
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Draw On Top Dialog */}
        {showDrawOnTopDialog && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 pointer-events-auto">
            <div className="bg-slate-800 border-2 border-blue-600 rounded-lg p-6 max-w-sm" role="dialog" aria-labelledby="draw-on-top-dialog-title">
              <h3 id="draw-on-top-dialog-title" className="text-blue-300 font-bold text-lg mb-3">Now drawing on top of the old drawing</h3>
              <p className="text-slate-300 text-sm mb-4">With more detailed recursion, new strokes will layer on top of the thickened old drawing.</p>
              <p className="text-slate-400 text-xs mb-4">Ready to finalize and save?</p>
              <div className="flex gap-2">
                <Button
                  onClick={() => setShowDrawOnTopDialog(false)}
                  className="flex-1 bg-slate-700 hover:bg-slate-600 text-xs h-8"
                  data-testid="button-cancel-draw-on-top"
                >
                  Cancel
                </Button>
                <Button
                  onClick={proceedWithWrite}
                  className="flex-1 bg-blue-700 hover:bg-blue-600 text-xs h-8 font-bold"
                  data-testid="button-confirm-draw-on-top"
                >
                  OK
                </Button>
              </div>
            </div>
          </div>
        )}

        {errorDialog && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[10003]">
            <div className="bg-red-900 border-2 border-red-600 rounded-lg p-6 max-w-md" role="dialog" aria-labelledby="error-dialog-title">
              <div className="flex items-center justify-between mb-3">
                <p id="error-dialog-title" className="text-red-100 font-bold">{errorDialog.title}</p>
                <Button
                  onClick={() => setErrorDialog(null)}
                  size="icon"
                  className="h-6 w-6 bg-red-800 hover:bg-red-700"
                  data-testid="button-close-error"
                >
                  <X className="w-3 h-3" />
                </Button>
              </div>
              <p className="text-red-50 text-sm mb-4">{errorDialog.description}</p>
              <Button
                onClick={() => setErrorDialog(null)}
                className="w-full bg-red-700 hover:bg-red-600 text-xs h-8"
                data-testid="button-close-error-dialog"
              >
                Close
              </Button>
            </div>
          </div>
        )}

        {showOsrDialog && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[10002]">
            <div className="bg-slate-800 border-2 border-slate-500 rounded-lg p-6 max-w-md max-h-96 flex flex-col" role="dialog" aria-labelledby="osr-dialog-title">
              <div className="flex items-center justify-between mb-3">
                <p id="osr-dialog-title" className="text-slate-200 font-bold">{osrDialogStep === "type" ? "Choose OSR type:" : "Choose pattern letter:"}</p>
                <Button
                  onClick={() => {
                    setShowOsrDialog(false);
                    setOsrDialogStep("type");
                    setSelectedOsrType(null);
                  }}
                  size="icon"
                  className="h-6 w-6 bg-slate-700 hover:bg-slate-600"
                  data-testid="button-close-osr-dialog"
                >
                  <X className="w-3 h-3" />
                </Button>
              </div>
              <div className="flex-1 overflow-y-auto">
                {osrDialogStep === "type" ? (
                  <div className="space-y-1">
                    <Button
                      onClick={() => {
                        setSelectedOsrType("INI");
                        setOsrDialogStep("letter");
                      }}
                      className="w-full bg-cyan-700 hover:bg-cyan-600 text-xs h-8"
                      data-testid="button-osr-type-ini"
                    >
                      INI (Initial)
                    </Button>
                    <Button
                      onClick={() => {
                        setSelectedOsrType("SEC");
                        setOsrDialogStep("letter");
                      }}
                      className="w-full bg-amber-700 hover:bg-amber-600 text-xs h-8"
                      data-testid="button-osr-type-sec"
                    >
                      SEC (Secondary)
                    </Button>
                    <Button
                      onClick={() => {
                        setSelectedOsrType("TER");
                        setOsrDialogStep("letter");
                      }}
                      className="w-full bg-purple-700 hover:bg-purple-600 text-xs h-8"
                      data-testid="button-osr-type-ter"
                    >
                      TER (Tertiary)
                    </Button>
                  </div>
                ) : (
                  <div className="grid grid-cols-4 gap-1">
                    {PATTERN_IDS.map(letter => (
                      <Button
                        key={letter}
                        onClick={() => saveAsOSR(letter, selectedOsrType!)}
                        className="bg-slate-700 hover:bg-slate-600 text-xs h-8"
                        data-testid={`button-osr-save-to-${letter}`}
                      >
                        {letter}
                      </Button>
                    ))}
                  </div>
                )}
              </div>
              <div className="flex gap-2 mt-3">
                {osrDialogStep === "letter" && (
                  <Button
                    onClick={() => {
                      setOsrDialogStep("type");
                      setSelectedOsrType(null);
                    }}
                    className="flex-1 bg-slate-600 hover:bg-slate-700 text-xs h-8"
                    data-testid="button-osr-back"
                  >
                    Back
                  </Button>
                )}
                <Button
                  onClick={() => {
                    setShowOsrDialog(false);
                    setOsrDialogStep("type");
                    setSelectedOsrType(null);
                  }}
                  className={`${osrDialogStep === "letter" ? "flex-1" : "w-full"} bg-slate-600 hover:bg-slate-700 text-xs h-8`}
                  data-testid="button-osr-cancel"
                >
                  Cancel
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Popup control panel - fixed, always on top */}
        {showControlPanel && (
          <div className="fixed top-32 left-6 w-56 bg-slate-800 border-2 border-slate-500 rounded-lg shadow-2xl z-[9999] flex flex-col" style={{height: "calc(100vh - 140px)", maxHeight: "600px"}}>
            <div className="flex items-center justify-between p-3 border-b border-slate-500 bg-slate-900 flex-shrink-0">
              <label className="text-slate-300 text-xs font-bold select-none">Controls</label>
              <Button
                onClick={() => setShowControlPanel(false)}
                size="icon"
                className="h-6 w-6 bg-slate-700 hover:bg-slate-600"
                data-testid="button-close-panel"
              >
                <X className="w-3 h-3" />
              </Button>
            </div>

            <div 
              className="control-panel flex-1 overflow-y-auto"
              style={{padding: "12px"}}
            >
              {/* Draw section */}
              <div>
                <label className="text-slate-300 text-xs font-medium block mb-1">
                  Simplify: {simplificationLevel}%
                </label>
                <Slider
                  min={0}
                  max={100}
                  step={1}
                  value={[simplificationLevel]}
                  onValueChange={([v]) => {
                    setSimplificationLevel(v);
                    const newPatterns = [...patterns];
                    newPatterns[currentPatternIdx].simplificationLevel = v;
                    setPatterns(newPatterns);
                  }}
                  data-testid="slider-simplification"
                />
                <Button
                  onClick={discardRawPoints}
                  className="w-full text-xs h-8 bg-green-700 hover:bg-green-600 mt-1"
                  data-testid="button-discard-raw-points"
                >
                  this is good. Discard raw points now.
                </Button>
              </div>

              <div>
                <label className="text-slate-300 text-xs font-medium block mb-1">
                  Width: {lineWidth.toFixed(1)}
                </label>
                <div className="flex items-center gap-2">
                  <Button
                    size="icon"
                    className="h-6 w-6 bg-slate-700 hover:bg-slate-600 flex-shrink-0"
                    onClick={() => {
                      const newVal = Math.max(1, lineWidth - 0.1);
                      setLineWidth(newVal);
                      const newPatterns = [...patterns];
                      newPatterns[currentPatternIdx].lineWidth = newVal;
                      setPatterns(newPatterns);
                    }}
                    data-testid="button-width-decrease"
                  >
                    <span className="text-xs">←</span>
                  </Button>
                  <Slider
                    min={1}
                    max={100}
                    step={0.5}
                    value={[lineWidth]}
                    onValueChange={([v]) => {
                      setLineWidth(v);
                      const newPatterns = [...patterns];
                      newPatterns[currentPatternIdx].lineWidth = v;
                      setPatterns(newPatterns);
                    }}
                    className="flex-1"
                    data-testid="slider-line-width"
                  />
                  <Button
                    size="icon"
                    className="h-6 w-6 bg-slate-700 hover:bg-slate-600 flex-shrink-0"
                    onClick={() => {
                      const newVal = Math.min(100, lineWidth + 0.1);
                      setLineWidth(newVal);
                      const newPatterns = [...patterns];
                      newPatterns[currentPatternIdx].lineWidth = newVal;
                      setPatterns(newPatterns);
                    }}
                    data-testid="button-width-increase"
                  >
                    <span className="text-xs">→</span>
                  </Button>
                </div>
              </div>

              <div>
                <label className="text-slate-300 text-xs font-medium block mb-1">
                  Opacity: {Math.round(lineOpacity * 100)}%
                </label>
                <Slider
                  min={0}
                  max={1}
                  step={0.1}
                  value={[lineOpacity]}
                  onValueChange={([v]) => {
                    setLineOpacity(v);
                    const newPatterns = [...patterns];
                    newPatterns[currentPatternIdx].lineOpacity = v;
                    setPatterns(newPatterns);
                  }}
                  data-testid="slider-opacity"
                />
              </div>

              <div>
                <label className="text-slate-300 text-xs font-medium block mb-1">Color</label>
                <input
                  type="color"
                  value={lineColor}
                  onChange={(e) => {
                    setLineColor(e.target.value);
                    const newPatterns = [...patterns];
                    newPatterns[currentPatternIdx].lineColor = e.target.value;
                    setPatterns(newPatterns);
                  }}
                  className="w-full h-8 rounded cursor-pointer"
                  data-testid="input-color"
                />
              </div>

              <div>
                <label className="text-slate-300 text-xs font-medium block mb-1">Old Lines Color</label>
                <input
                  type="color"
                  value={oldLinesColor}
                  onChange={(e) => setOldLinesColor(e.target.value)}
                  className="w-full h-8 rounded cursor-pointer"
                  data-testid="input-old-lines-color"
                />
              </div>

              <Button
                onClick={() => setDrawOver(!drawOver)}
                className={`w-full text-xs h-8 ${
                  drawOver
                    ? "bg-blue-700 hover:bg-blue-600 font-bold"
                    : "bg-slate-600 hover:bg-slate-700"
                }`}
                data-testid="button-draw-over"
              >
                {drawOver ? "Draw Over: ON" : "Draw Over: OFF"}
              </Button>

              <Button
                onClick={() => {
                  setPrintToScreenMode(!printToScreenMode);
                  if (!printToScreenMode) {
                    setSelectionMode(null);
                  }
                }}
                className={`w-full text-xs h-8 ${
                  printToScreenMode
                    ? "bg-emerald-600 hover:bg-emerald-700 font-bold"
                    : "bg-slate-600 hover:bg-slate-700"
                }`}
                data-testid="button-print-to-screen"
              >
                {printToScreenMode ? "Print to Screen: ON" : "Print to Screen"}
              </Button>

              <div>
                <label className="text-slate-300 text-xs font-medium block mb-1">Background</label>
                <input
                  type="color"
                  value={backgroundColor}
                  onChange={(e) => {
                    setBackgroundColor(e.target.value);
                    const newPatterns = [...patterns];
                    newPatterns[currentPatternIdx].backgroundColor = e.target.value;
                    setPatterns(newPatterns);
                  }}
                  className="w-full h-8 rounded cursor-pointer"
                  data-testid="input-background-color"
                />
              </div>

              <div>
                <label className="text-slate-300 text-xs font-medium block mb-1">Zoom: {zoom}%</label>
                <Slider
                  min={50}
                  max={200}
                  step={5}
                  value={[zoom]}
                  onValueChange={([v]) => setZoom(v)}
                  data-testid="slider-zoom"
                />
              </div>

              <div>
                <label className="text-slate-300 text-xs font-medium block mb-1">Object Size: {objectScale}%</label>
                <Slider
                  min={25}
                  max={600}
                  step={5}
                  value={[objectScale]}
                  onValueChange={([v]) => setObjectScale(v)}
                  data-testid="slider-object-scale"
                />
              </div>

              <Button
                onClick={() => setIsDragMode(!isDragMode)}
                className={`w-full text-xs h-8 ${
                  isDragMode
                    ? "bg-purple-700 hover:bg-purple-600 font-bold"
                    : "bg-slate-600 hover:bg-slate-700"
                }`}
                data-testid="button-drag-mode"
              >
                {isDragMode ? "🔒 DRAG MODE (click to turn off)" : "Drag Recursive Object"}
              </Button>

              {/* Divider */}
              <div className="border-t border-slate-600 my-2"></div>

              {/* Put section */}
              <label className="text-slate-300 text-xs font-bold">put</label>

              <Button
                onClick={() => setSelectionMode(selectionMode === "initial" ? null : "initial")}
                className={`w-full text-xs h-8 ${
                  selectionMode === "initial"
                    ? "bg-amber-600 hover:bg-amber-700"
                    : "bg-slate-600 hover:bg-slate-700"
                }`}
                data-testid="button-choose-initial-shape"
              >
                choose initial shape{initialShape ? `: ${initialShape}` : ""}
              </Button>

              <Button
                onClick={() => setSelectionMode(selectionMode === "secondary" ? null : "secondary")}
                className={`w-full text-xs h-8 ${
                  selectionMode === "secondary"
                    ? "bg-amber-600 hover:bg-amber-700"
                    : "bg-slate-600 hover:bg-slate-700"
                }`}
                data-testid="button-choose-secondary-shape"
              >
                choose secondary shape{secondaryShape ? `: ${secondaryShape}` : ""}
              </Button>

              {/* A/B axis editor — shown inline when a secondary shape is selected */}
              {secondaryShape && abOverrides[secondaryShape] && (() => {
                const pat = patterns.find(p => p.id === secondaryShape);
                if (!pat) return null;
                return (
                  <div style={{ marginTop: 4 }}>
                    <div style={{ fontSize: 10, color: '#555', fontFamily: 'monospace', marginBottom: 3, textAlign: 'center' }}>
                      <span style={{ color: '#00cc44' }}>A</span> = start &nbsp;·&nbsp; <span style={{ color: '#ff4422' }}>B</span> = end &nbsp;·&nbsp; ● move axis
                    </div>
                    <AbEditor
                      pattern={pat}
                      pointA={abOverrides[secondaryShape].a}
                      pointB={abOverrides[secondaryShape].b}
                      size={200}
                      onABChange={(a, b) => setAbOverrides(prev => ({ ...prev, [secondaryShape]: { a, b } }))}
                    />
                    <button
                      onClick={() => {
                        const prepared = getPreparedStrokes(secondaryShape);
                        if (!prepared) return;
                        setAbOverrides(prev => ({ ...prev, [secondaryShape]: { a: prepared.pointA, b: prepared.pointB } }));
                      }}
                      style={{ marginTop: 4, width: '100%', fontFamily: 'monospace', fontSize: 10, color: '#555', background: 'none', border: '1px solid #333', borderRadius: 4, padding: '2px 0', cursor: 'pointer' }}
                    >
                      reset A/B to auto
                    </button>
                  </div>
                );
              })()}

              {/* RAND Mode Section */}
              <Button
                onClick={() => setSelectionMode(selectionMode === "rand" ? null : "rand")}
                className={`w-full text-xs h-8 ${
                  selectionMode === "rand"
                    ? "bg-cyan-600 hover:bg-cyan-700"
                    : "bg-slate-600 hover:bg-slate-700"
                }`}
                data-testid="button-choose-rand"
              >
                Choose any RAND.
                {Object.keys(randPool).length > 0 ? ` (${Object.keys(randPool).length})` : ""}
              </Button>

              {selectionMode === "rand" && (
                <div className="space-y-1 p-2 bg-slate-800 rounded">
                  <div className="text-xs text-cyan-400 mb-1">
                    Pool: {Object.entries(randPool).map(([id, w]) => `${id}${w > 1 ? `×${w}` : ""}`).join(", ") || "none"}
                  </div>
                  <div className="flex gap-1 flex-wrap">
                    <label className="flex items-center gap-1 text-xs text-slate-300">
                      <input
                        type="radio"
                        name="randDistribution"
                        checked={randDistribution === "random"}
                        onChange={() => setRandDistribution("random")}
                        data-testid="radio-rand-random"
                      />
                      Random
                    </label>
                    <label className="flex items-center gap-1 text-xs text-slate-300">
                      <input
                        type="radio"
                        name="randDistribution"
                        checked={randDistribution === "weighted"}
                        onChange={() => setRandDistribution("weighted")}
                        data-testid="radio-rand-weighted"
                      />
                      Weighted
                    </label>
                    <label className="flex items-center gap-1 text-xs text-slate-300">
                      <input
                        type="radio"
                        name="randDistribution"
                        checked={randDistribution === "sequential"}
                        onChange={() => setRandDistribution("sequential")}
                        data-testid="radio-rand-sequential"
                      />
                      Sequential
                    </label>
                  </div>
                  <Button
                    onClick={() => {
                      setRandPool({});
                      sequentialIndexRef.current = 0;
                    }}
                    className="w-full bg-red-700 hover:bg-red-600 text-xs h-6"
                    data-testid="button-deselect-all-rand"
                  >
                    Deselect All
                  </Button>
                </div>
              )}

              {!previewSubstitution ? (
                <>
                  <Button
                    onClick={performSubstitution}
                    disabled={!initialShape || !secondaryShape}
                    className="w-full bg-blue-700 hover:bg-blue-600 text-xs h-8 disabled:opacity-50"
                    data-testid="button-put-secondary-into-initial"
                  >
                    {initialShape && secondaryShape ? `put ${secondaryShape} into ${initialShape}` : "put SEC into INI"}
                  </Button>
                  <Button
                    onClick={performRandSubstitution}
                    disabled={!initialShape || Object.keys(randPool).length === 0}
                    className="w-full bg-cyan-700 hover:bg-cyan-600 text-xs h-8 disabled:opacity-50"
                    data-testid="button-put-rand-into-initial"
                  >
                    {initialShape && Object.keys(randPool).length > 0 
                      ? `put RAND into ${initialShape}` 
                      : "put RAND into INI"}
                  </Button>
                </>
              ) : null}

              {/* Divider */}
              <div className="border-t border-slate-600 my-2"></div>

              {/* Recursion section */}
              <label className="text-slate-300 text-xs font-bold">recursion level one</label>

              {previewSubstitution && initialShape && (secondaryShape || Object.keys(randPool).length > 0) && (
                <>
                  <Button
                    onClick={() => {
                      setThicknessIncreaseInput("2");
                      setPendingPatternId(initialShape);
                      setShowThicknessDialog(true);
                    }}
                    className="w-full bg-green-700 hover:bg-green-600 text-xs h-8 font-bold"
                    data-testid="button-write-to-pattern"
                  >
                    WRITE: {initialShape} → {secondaryShape || "RAND"}
                  </Button>
                  
                  <Button
                    onClick={() => setShowOsrDialog(true)}
                    className="w-full bg-indigo-700 hover:bg-indigo-600 text-xs h-8 mt-2"
                    data-testid="button-save-osr"
                  >
                    Save as OSR
                  </Button>
                </>
              )}

              {previewSubstitution && (
                <Button
                  onClick={cancelSubstitution}
                  className="w-full bg-red-700 hover:bg-red-600 text-xs h-8"
                  data-testid="button-cancel-substitution"
                >
                  Cancel Substitution
                </Button>
              )}

              <div className="space-y-1">
                <label className="text-slate-400 text-xs font-medium block">Saved OSRs: ({osrs.length})</label>
                {osrs.length === 0 ? (
                  <p className="text-slate-500 text-xs italic">No OSRs saved yet. Create one with WRITE button.</p>
                ) : (
                  osrs.map(osr => (
                    <div key={osr.id} className="flex gap-1">
                      <Button
                        onClick={() => loadOSR(osr)}
                        className="flex-1 bg-slate-700 hover:bg-slate-600 text-xs h-7 text-left px-2 truncate"
                        data-testid={`button-load-osr-${osr.id}`}
                      >
                        {osr.name}
                      </Button>
                      <Button
                        onClick={() => deleteOSR(osr.id)}
                        className="bg-red-800 hover:bg-red-700 text-xs h-7 w-7 p-0"
                        data-testid={`button-delete-osr-${osr.id}`}
                      >
                        ✕
                      </Button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
