// -----------------------------------------------------------------------------
// !! DO NOT TOUCH THIS FILE IN ANY MAIN-AGENT SESSION !!
// App 6 (Chaotic Pendulums) is ONLY modified by dedicated isolated task agents.
// Main agent: if any task or context leads you here, STOP and skip this file.
// -----------------------------------------------------------------------------
import { useRef, useState, useEffect, useLayoutEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'wouter';
import { saveCanvasAs, type SaveResult } from '@/lib/saveWithWatermark';
import { Button } from '@/components/ui/button';
import { Home, Download, Plus, Minus, Eye, EyeOff, Video, Square, Settings, Paintbrush, Tornado, Contrast, AlignJustify, GripHorizontal, ArrowLeftRight, Undo2, Redo2, Pipette } from 'lucide-react';
import { stopAllAudio } from '@/lib/separateAudioModule';
import { Slider } from '@/components/ui/slider';
import type { BrushShape, MipmapCanvas } from './app6/stampUtils';
import {
  MIPMAP_SIZES, GR_PHI, drawStampShape, applyColorToAlpha,
  generateImageStampMipmaps, selectImageMipmap, drawImageWhiteMask,
  computeRakeOffsets, pickGRInterval, boxBlurToroidal,
} from './app6/stampUtils';
import { getComplementaryColor, getTertiaryColor, adjustColorBrightness, interpolateColor } from './app6/colorUtils';
import { derivatives, derivativesCoupled, rk4Step } from './app6/pendulumPhysics';
import {
  simplexNoise, applyNoiseToImageData, applyBlurToImageData,
  applyInvertToImageData, applyContrastToImageData,
  applySelectiveBlurToImageData, applyBloomToImageData, applyPenumbraToImageData,
  applyInterlaceTextureToImageData,
} from './app6/canvasFilters';
import { createEdgePowderOverlay, compositeEdgePowderInPlace } from './app6/edgePowder';
import {
  createEnsoStrokePoints, drawEnsoBrush, drawEnsoGuide, getEnsoWidthForSpeed,
  getVelocityWidthForSegment, mergeEnsoPointerSamples,
  type EnsoRawPoint, type EnsoStroke,
} from './app6/ensoBrush';
import { ENSO_PALETTES, type EnsoPalette } from './app6/ensoStyle';
import {
  getCapturedMotifAnchors,
  type EnsoAnchor,
  type EnsoTargetMode,
} from './app6/recursiveEnsoGeometry';
import {
  RECURSIVE_ENSO_SLOT_COUNT, readBrowserRecursiveEnsoStorage, writeBrowserRecursiveEnsoStorage,
  parseRecursiveEnsoSequence, type RecursiveEnsoSlot, type RecursiveEnsoSlots,
} from './app6/recursiveEnsoLibrary';
import { getManualDrawRoute } from './app6/recursiveEnsoCaptureMode';
import { buildRecursiveEnsoBatch, checkRecursiveAbort, type RecursiveDetail, type RecursiveBatchResult } from './app6/recursiveEnsoBatch';
import { renderRecursiveEnsoBatch } from './app6/recursiveEnsoBatchRender';
import { useGravityPen } from './app6/useGravityPen';
import { createStreamingMotionStroke, type MotionSpeedRange } from './app6/motionEnso';
import {
  snapCoord as snapCoordPure,
  drawArrow as drawArrowPure,
  drawTorusLine as drawTorusLinePure,
  drawTorusArc as drawTorusArcPure,
  drawExportTorusArc as drawExportTorusArcPure,
  drawExportTorusLine as drawExportTorusLinePure,
  drawExportArrow as drawExportArrowPure,
  applyDrawCtx,
  resetDrawCtx,
} from './app6/torusDrawing';
import { getGhostOffsets, continuousTorusStep } from './app6/torusWrap';
import { simplifyLivePath, resolveDrawingWidth } from './app6/drawingControls';
import {
  createLiveSimplificationDocument, isLiveSimplificationSource, isVectorOverlaySource, LatestOnlyTaskQueue,
  paintLiveSimplificationLayer, resolveLiveSimplificationTarget,
} from './app6/liveSimplificationCanvas';
import LiveSimplificationOverlay, { type LiveVectorPreview } from './app6/LiveSimplificationOverlay';
import { moveVectorPoint } from './app6/vectorPointEditing';
import {
  findNearbyStrokeEndpoint, pointAtNearestTorusImage, screenRadiusToDrawingUnits,
} from './app6/endpointJoining';
import { simplifyDrawingDocumentAsync } from '@/lib/ltcc/drawing-simplification-client';
import type { PendulumState, GravNode, MoonObject } from './app6/types';
import { DrawingRecorder } from '@/lib/conway-way/drawing/document';
import type { DrawingPoint } from '@/lib/conway-way/drawing/types';
import { createEnsoPaint } from './app6/ensoStyle';
import type { DrawingDocument, RecordedStroke } from '@/lib/conway-way/drawing/types';
import { defaultDrawingSettings, type DrawingSettings, type RibbonSettings } from '@/lib/conway-way/drawing/types';
import { paintRailroadArtwork } from '@/lib/conway-way/drawing/railroad';
import { useRailroadView } from './app6/useRailroadView';
import DrawingWorkbench from '@/components/DrawingWorkbench';
import { FrameTopBar } from './app6/ui/FrameTopBar';
import { frameOffset } from './app6/ui/frameBarLayout';
import { ControlPanel } from './ControlPanel';
import { VideoLooperPanel } from './app6/panels/VideoLooperPanel';
import { ImageStampPanel } from './app6/panels/ImageStampPanel';
import { KolamPanel, type KolamPaintOptions } from './app6/kolam/KolamPanel';
import { kolamPaintFragments, kolamSmoothGrades } from './app6/kolam/paintPath';
import {
  buildKolamEnsoStroke,
  type KolamEnsoBrushSettings,
  type KolamEnsoSegment,
} from './app6/kolam/ensoAdapter';
import { drawKolamOutline, drawKolamOverpasses, kolamOverpasses } from './app6/kolam/weave';
import {
  jitterKolamLoop,
  kolamLoopSections,
  kolamStableRandom,
  kolamStraightRunScores,
  type KolamModel,
} from './app6/kolam/engine';
import {
  type VideoRecipe,
  type VLBrushShape,
  resolveEnvelope as resolveVLEnvelope,
  resolveBlendMode as resolveVLBlendMode,
  resolveBrushShape as resolveVLBrushShape,
  createVideoRecorder,
  createLivePreviewer,
  VideoRecorderHandle,
  type LivePreviewHandle,
  VIDEO_RESOLUTIONS,
  applyColorDepth,
} from './app6/videoLooper';

const GOLDEN_ANGLES = [0, 45, 90, 36, 72, 137, 223]; // Golden angles in degrees (including 45°)

// ── Export-canvas draw buffer ─────────────────────────────────────────────────
// During a freehand stroke we skip writing to the high-res export canvas (which
// can be 2×–4× the display size, multiplying pixel work by up to 16×).  Instead
// we accumulate lightweight op records here and replay them onto the export
// canvas in one batch when the stroke ends.
type ExportOp =
  | { kind: 'line'; x1: number; y1: number; x2: number; y2: number;
      strokeStyle: string; lineWidth: number; lineCap: CanvasLineCap;
      alpha: number; blendMode: GlobalCompositeOperation | 'invert' }
  | { kind: 'arc'; cx: number; cy: number; r: number; a0: number; a1: number;
      strokeStyle: string; lineWidth: number; lineCap: CanvasLineCap;
      alpha: number; blendMode: GlobalCompositeOperation | 'invert' }
  | { kind: 'fillCircle'; wx: number; wy: number; r: number;
      fillStyle: string; alpha: number; blendMode: GlobalCompositeOperation | 'invert' }
  | { kind: 'stamp'; wx: number; wy: number; size: number; angle: number; shape: string;
      fillStyle: string; alpha: number; blendMode: GlobalCompositeOperation | 'invert' }
  | { kind: 'img'; wx: number; wy: number; diam: number; angle: number;
      anchorAx: number; anchorAy: number; mipmaps: MipmapCanvas[];
      whiteMask: boolean; alpha: number; blendMode: GlobalCompositeOperation | 'invert' }
  | { kind: 'arrow'; x: number; y: number; angle: number; size: number;
      strokeStyle: string; lineWidth: number; lineCap: CanvasLineCap;
       alpha: number; blendMode: GlobalCompositeOperation | 'invert' }
   | { kind: 'enso'; stroke: EnsoStroke; lineCap: CanvasLineCap;
       blendMode: GlobalCompositeOperation | 'invert' };

function markSegmentOnBitmap(bitmap: Uint8Array, x0: number, y0: number, x1: number, y1: number, radius: number, torusSize: number, torusHeight: number = torusSize, value: 0 | 1 = 1): void {
  const r = Math.ceil(radius);
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.sqrt(dx * dx + dy * dy);
  const steps = Math.max(1, Math.ceil(len));
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const cx = Math.round(x0 + dx * t);
    const cy = Math.round(y0 + dy * t);
    for (let oy = -r; oy <= r; oy++) {
      for (let ox = -r; ox <= r; ox++) {
        if (ox * ox + oy * oy <= r * r) {
          const px = ((cx + ox) % torusSize + torusSize) % torusSize;
          const py = ((cy + oy) % torusHeight + torusHeight) % torusHeight;
          bitmap[py * torusSize + px] = value;
        }
      }
    }
  }
}

type FrameFormat = 'square' | 'hdtv';
const FRAME_FORMATS: Record<FrameFormat, { width: number; height: number; label: string }> = {
  square: { width: 600, height: 600, label: 'Square 600 x 600' },
  hdtv: { width: 1024, height: 576, label: 'HDTV 16:9 (1024 x 576)' },
};

export default function App6() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const liveSimplificationCanvasRef = useRef<HTMLCanvasElement>(null);
  const endpointJoinPreviewCanvasRef = useRef<HTMLCanvasElement>(null);
  // Structural vector record (centerlines only, never bristles or pixels).
  // Kept in a ref so physics samples never trigger React renders. The artwork
  // tile is the 600 x 600 square (TORUS_SIZE below).
  const recorderRef = useRef<DrawingRecorder | null>(null);
  if (!recorderRef.current) recorderRef.current = new DrawingRecorder(600, 600);
  const recordSourceRef = useRef<string | null>(null);
  /** Note raster-only content in the vector record (one history entry per distinct notice). */
  const markRaster = (what: string) => {
    const recorder = recorderRef.current;
    const message = `${what} is raster only and is not in the vector record.`;
    if (recorder && recorder.document.rasterNotice !== message) {
      try { recorder.markRaster(message); } catch { /* notice is advisory */ }
    }
  };
  const [showWorkbench, setShowWorkbench] = useState(false);
  const [workbenchInitialMode, setWorkbenchInitialMode] = useState<'classic' | 'ltcc'>('ltcc');
  const [workbenchAutoOpen, setWorkbenchAutoOpen] = useState(false);
  // Railroad view: rails from the retained structural paths on their own layer.
  // Shared with DrawingWorkbench so Conway ribbon export matches the live tracks.
  const [drawingSettings, setDrawingSettings] = useState<DrawingSettings>(() => ({
    ...defaultDrawingSettings, tolerance: 10,
    ribbon: { ...defaultDrawingSettings.ribbon },
  }));
  const [conwayVectorPenEnabled, setConwayVectorPenEnabled] = useState(true);
  const [vectorEditMode, setVectorEditMode] = useState(false);
  const [railroadView, setRailroadView] = useState(false);
  const [railLineWidth, setRailLineWidth] = useState(2);
  const railroadCanvasRef = useRef<HTMLCanvasElement>(null);
  const setRailRibbon = useCallback((patch: Partial<RibbonSettings>) =>
    setDrawingSettings(prev => ({ ...prev, ribbon: { ...prev.ribbon, ...patch } })), []);
  // Recorder failures (e.g. the 250,000-point source ceiling) must never throw inside
  // the animation loop: pause painting/recording and surface a visible alert instead.
  const [recordError, setRecordError] = useState('');
  const recordFailedRef = useRef<(message: string) => void>(() => {});
  const safeRecord = useCallback((fn: (recorder: DrawingRecorder) => void) => {
    const recorder = recorderRef.current;
    if (!recorder) return;
    try { fn(recorder); }
    catch (err) { recordFailedRef.current(err instanceof Error ? err.message : String(err)); }
  }, []);
  /** Full Enso centerline; style colors sampled along paintDistance when a paintStyle exists. */
  const ensoPoints = useCallback((stroke: EnsoStroke, from = 0): DrawingPoint[] => {
    const paint = stroke.paintStyle ? createEnsoPaint(stroke) : null;
    let distance = 0;
    return stroke.points.slice(from).map((p, i, arr) => {
      if (i) distance += Math.hypot(p.x - arr[i - 1].x, p.y - arr[i - 1].y);
      const d = p.paintDistance ?? distance;
      return { x: p.x, y: p.y, speed: p.pointerSpeed, ...(paint ? { color: paint.colorAt(0, 0, d, p.pointerSpeed ?? 0) } : {}) };
    });
  }, []);
  const ensoStrokeInput = useCallback((source: string, stroke: EnsoStroke) => ({
    source, color: stroke.color, width: stroke.width, opacity: stroke.opacity ?? 1,
    blendMode: stroke.paintBlendMode, closed: stroke.closedLoop || undefined,
    points: ensoPoints(stroke),
  }), [ensoPoints]);
  const recordEnsoStroke = useCallback((source: string, stroke: EnsoStroke) => {
    if (stroke.points.length < 2) return;
    safeRecord(r => r.recordStroke(ensoStrokeInput(source, stroke)));
  }, [safeRecord, ensoStrokeInput]);
  const recursiveEnsoPreviewCanvasRef = useRef<HTMLCanvasElement>(null);
  const kolamEnsoLayerRef = useRef<HTMLCanvasElement | null>(null);
  const kolamEnsoExportLayerRef = useRef<HTMLCanvasElement | null>(null);
  const clearCanvasRef = useRef<() => void>(() => {});
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);
  const edgePowderCanvasRef = useRef<HTMLCanvasElement>(null);
  const edgePowderTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scheduleEdgePowderRef = useRef<() => void>(() => {});
  const animationRef = useRef<number>(0);
  const kolamAnimationRef = useRef<(() => void) | null>(null);
  
  // Physics parameters
  const [gravity, setGravity] = useState(9.81);
  const [coupledPhysics, setCoupledPhysics] = useState(false);
  const coupledPhysicsRef = useRef(false);
  const [lineWidth, setLineWidth] = useState(2);
  const lineWidthRef = useRef(lineWidth);
  useEffect(() => { lineWidthRef.current = lineWidth; }, [lineWidth]);
  const [lineOpacity, setLineOpacity] = useState(1); // 0-1 opacity for all drawing
  const [fineOpacity, setFineOpacity] = useState(1.0); // 0.01-1.0 fine pre-multiplier on lineOpacity
  const fineOpacityDelayRef = useRef<ReturnType<typeof setTimeout> | null>(null);   // long-press initial delay
  const fineOpacityIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null); // long-press repeat interval
  const [fadeFactor, setFadeFactor] = useState(0.05);
  const [permanentTrail, setPermanentTrail] = useState(true);
  const [showPin, setShowPin] = useState(true);
  const [showControls, setShowControls] = useState(true);
  const [speed, setSpeed] = useState(1); // Speed multiplier 1x-10x
  const [connectTrails, setConnectTrails] = useState(true); // Dots vs connected lines (default: connected)
  const [showPendulumOverlay, setShowPendulumOverlay] = useState(false); // Show pendulum arms overlay (hidden by default)
  const [globalColorActive, setGlobalColorActive] = useState(false);
  const globalColorActiveRef = useRef(false);
  const [globalColor, setGlobalColor] = useState("#ffffff");
  const globalColorRef = useRef("#ffffff");
  const [edgePowderEnabled, setEdgePowderEnabled] = useState(false);
  const [edgePowderWidth, setEdgePowderWidth] = useState(4);
  const [edgePowderDensity, setEdgePowderDensity] = useState(42);
  const [edgePowderScatter, setEdgePowderScatter] = useState(6);
  const [edgePowderSoftness, setEdgePowderSoftness] = useState(45);
  const [edgePowderOrganic, setEdgePowderOrganic] = useState(false);
  const edgePowderOptionsRef = useRef({ width: 4, density: 42, scatter: 6, softness: 45, organic: false });
  edgePowderOptionsRef.current = {
    width: edgePowderWidth, density: edgePowderDensity, scatter: edgePowderScatter,
    softness: edgePowderSoftness, organic: edgePowderOrganic,
  };
  const [isDragging, setIsDragging] = useState(false); // Dragging first pendulum
  const [lineWidthText, setLineWidthText] = useState("2"); // Text input for line width
  const [bgColor, setBgColor] = useState("#4a4744"); // Background color - 70% warm gray
  const bgColorRef = useRef("#4a4744"); // always current; updated synchronously on every render
  bgColorRef.current = bgColor;
  const [bgTransparent, setBgTransparent] = useState(false); // Use transparent background
  const [isFrozen, setIsFrozen] = useState(true); // Freeze animation for exports (frozen by default)
  const [drawingPaused, setDrawingPaused] = useState(false); // Pen up — physics runs but no canvas marks
  const drawingPausedRef = useRef(false);
  const [alternatingColors, setAlternatingColors] = useState(false); // Toggle complementary color alternation
  const [tertiaryColors, setTertiaryColors] = useState(false); // Toggle tertiary color alternation
  const [tertiaryDegrees, setTertiaryDegrees] = useState(30); // Degrees of separation for tertiary colors
  const [tertiaryDegreesText, setTertiaryDegreesText] = useState("30"); // Text input for tertiary degrees
  const [alternatePixels, setAlternatePixels] = useState(22); // Pixels before color flips
  const [alternatePixelsText, setAlternatePixelsText] = useState("22"); // Text input for alternate pixels
  const [colorGradation, setColorGradation] = useState(false); // Toggle smooth color gradation
  const [gradationColorA, setGradationColorA] = useState("#d94600"); // Gradation color A
  const [gradationColorB, setGradationColorB] = useState("#0066ff"); // Gradation color B
  const [gradationDistance, setGradationDistance] = useState(200); // Distance in pixels for full gradation cycle (A→B or B→A)
  const [gradationDistanceText, setGradationDistanceText] = useState("200"); // Text input for gradation distance
  const [showArrows, setShowArrows] = useState(false); // Toggle directional arrow tips
  const [arrowSpacing, setArrowSpacing] = useState(50); // Pixels between arrows
  const [arrowSpacingText, setArrowSpacingText] = useState("50"); // Text input for arrow spacing
  const [arrowSize, setArrowSize] = useState(10); // Arrow size in pixels
  const [arrowSizeText, setArrowSizeText] = useState("10"); // Text input for arrow size
  const [speedBrightness, setSpeedBrightness] = useState(false); // Toggle speed-based brightness
  const [brightnessOffset, setBrightnessOffset] = useState(0); // -50 to +50 offset for brightness range
  const [velocityWidth, setVelocityWidth] = useState(false); // Base Line Width is active unless Speed → Width is explicitly enabled
  const [kolamActive, setKolamActive] = useState(false);
  const [velocityWidthMin, setVelocityWidthMin] = useState(7); // Minimum pen size
  const [velocityWidthMax, setVelocityWidthMax] = useState(47); // Maximum pen size
  const [velocityWidthReverse, setVelocityWidthReverse] = useState(false); // Reverse: fast=thick instead of fast=thin
  const [ensoBrushEnabled, setEnsoBrushEnabled] = useState(false);
  const [ensoTrailBrushEnabled, setEnsoTrailBrushEnabled] = useState(false);
  const [ensoGravityBrushEnabled, setEnsoGravityBrushEnabled] = useState(false);
  const ensoMotionRangesRef = useRef<Record<string, MotionSpeedRange>>({});
  const ensoMotionPrevRef = useRef<Record<string, { x: number; y: number }>>({});
  const ensoMotionBeforeRef = useRef<Record<string, { x: number; y: number }>>({});
  const ensoMotionRawPrevRef = useRef<Record<string, { x: number; y: number }>>({});
  const ensoMotionSpeedsRef = useRef<Record<string, number>>({});
  const ensoMotionBeforeSpeedsRef = useRef<Record<string, number>>({});
  const [ensoVelocitySensitive, setEnsoVelocitySensitive] = useState(true);
  const [ensoVelocityResponse, setEnsoVelocityResponse] = useState(200);
  const [ensoDryBrush, setEnsoDryBrush] = useState(50);
  const [ensoBristleSpread, setEnsoBristleSpread] = useState(1.5);
  const [ensoBristleDiameter, setEnsoBristleDiameter] = useState(1);
  const [ensoOuterBristlesThin, setEnsoOuterBristlesThin] = useState(false);
  const [ensoBristleCount, setEnsoBristleCount] = useState(24);
  const [ensoBristleOpacityVariation, setEnsoBristleOpacityVariation] = useState(35);
  const [ensoPalette, setEnsoPalette] = useState<EnsoPalette>("solid");
  const [ensoSecondaryColor, setEnsoSecondaryColor] = useState("#ffffff");
  const [ensoInkDepletion, setEnsoInkDepletion] = useState(false);
  const [ensoOpacityFade, setEnsoOpacityFade] = useState(0);
  const [recursiveEnsoEnabled, setRecursiveEnsoEnabled] = useState(false);
  const [recursiveEnsoRenderMode, setRecursiveEnsoRenderMode] = useState<"line" | "enso">("line");
  const [recursiveEnsoDetail, setRecursiveEnsoDetail] = useState<RecursiveDetail>("super");
  const [recursiveEnsoBudget, setRecursiveEnsoBudget] = useState(30000);
  const [recursiveEnsoWidthPercent, setRecursiveEnsoWidthPercent] = useState(100);
  const [recursiveEnsoOpacityPercent, setRecursiveEnsoOpacityPercent] = useState(100);
  const [recursiveEnsoBlendMode, setRecursiveEnsoBlendMode] = useState<GlobalCompositeOperation>("source-over");
  const [recursiveEnsoBusy, setRecursiveEnsoBusy] = useState(false);
  const [recursiveEnsoProgress, setRecursiveEnsoProgress] = useState("");
  const [recursiveEnsoStatus, setRecursiveEnsoStatus] = useState("Off");
  const [recursiveEnsoIsCapturing, setRecursiveEnsoIsCapturing] = useState(false);
  const [recursiveEnsoTarget, setRecursiveEnsoTarget] = useState<EnsoTargetMode>("self");
  const [recursiveEnsoUseRememberedSequence, setRecursiveEnsoUseRememberedSequence] = useState(false);
  const [recursiveEnsoLevel, setRecursiveEnsoLevel] = useState(0);
  const [recursiveEnsoError, setRecursiveEnsoError] = useState("");
  const [recursiveEnsoPick, setRecursiveEnsoPick] = useState<"a" | "b" | null>(null);
  const [recursiveEnsoAnchors, setRecursiveEnsoAnchors] = useState<{ a: EnsoAnchor | null; b: EnsoAnchor | null }>({ a: null, b: null });
  const [recursiveEnsoMotif, setRecursiveEnsoMotif] = useState<EnsoStroke[]>([]);
  const [recursiveEnsoSlots, setRecursiveEnsoSlots] = useState<RecursiveEnsoSlots>(() =>
    readBrowserRecursiveEnsoStorage().slots);
  const [recursiveEnsoSelectedSlot, setRecursiveEnsoSelectedSlot] = useState(() => {
    const index = readBrowserRecursiveEnsoStorage().slots.findIndex(slot => slot !== null);
    return index >= 0 ? index + 1 : 1;
  });
  const [recursiveEnsoBasisSlots, setRecursiveEnsoBasisSlots] = useState<RecursiveEnsoSlots>(() =>
    readBrowserRecursiveEnsoStorage().basisSlots);
  const [recursiveEnsoSelectedBasis, setRecursiveEnsoSelectedBasis] = useState(1);
  const [recursiveEnsoEditor, setRecursiveEnsoEditor] = useState<"motif" | "basis">("motif");
  const recursiveEnsoEditingSlot = recursiveEnsoEditor === "basis"
    ? recursiveEnsoBasisSlots[recursiveEnsoSelectedBasis - 1]
    : recursiveEnsoSlots[recursiveEnsoSelectedSlot - 1];
  const [recursiveEnsoSequenceDraft, setRecursiveEnsoSequenceDraft] = useState(() =>
    readBrowserRecursiveEnsoStorage().sequence);
  const [recursiveEnsoRememberedText, setRecursiveEnsoRememberedText] = useState(() =>
    readBrowserRecursiveEnsoStorage().sequence);
  const [recursiveEnsoVisibleLevels, setRecursiveEnsoVisibleLevels] = useState([true, true, false, false]);
  const [recursiveEnsoLevelTints, setRecursiveEnsoLevelTints] = useState(["#ffffff", "#e58b2c", "#000000", "#87ceeb"]);
  const [recursiveEnsoLevelMix, setRecursiveEnsoLevelMix] = useState([0, 50, 50, 50]);
  const [recursiveEnsoGuide, setRecursiveEnsoGuide] = useState<EnsoStroke[]>([]);
  const [recursiveEnsoCurrent, setRecursiveEnsoCurrent] = useState<EnsoStroke[]>([]);
  const [recursiveEnsoEditingPreview, setRecursiveEnsoEditingPreview] = useState(true);
  const [canvasViewport, setCanvasViewport] = useState(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
  }));
  const recursiveEnsoCaptureRef = useRef<"motif" | "guide" | null>(null);
  const recursiveEnsoAnchorsRef = useRef<{ a: EnsoAnchor | null; b: EnsoAnchor | null }>({ a: null, b: null });
  const recursiveEnsoPickRef = useRef<"a" | "b" | null>(null);
  const recursiveEnsoAnchorDragRef = useRef<"a" | "b" | null>(null);
  const recursiveEnsoRenderedRef = useRef(false);
  const recursiveEnsoJobRef = useRef<{ controller: AbortController; inputs: unknown[]; geometry: unknown[] } | null>(null);
  const recursiveEnsoCacheRef = useRef<{ key: unknown[]; result: RecursiveBatchResult } | null>(null);
  useEffect(() => () => { recursiveEnsoJobRef.current?.controller.abort(); }, []);

  useEffect(() => {
    const saved = writeBrowserRecursiveEnsoStorage(recursiveEnsoSlots, recursiveEnsoRememberedText, recursiveEnsoBasisSlots);
    if (!saved.ok) setRecursiveEnsoError(saved.message);
    else setRecursiveEnsoError(previous => previous.startsWith("Could not persist all Recursive Enso") ||
      previous.startsWith("Could not save Recursive Enso") ? "" : previous);
  }, [recursiveEnsoSlots, recursiveEnsoRememberedText, recursiveEnsoBasisSlots]);

  useEffect(() => {
    if (recursiveEnsoCaptureRef.current !== null) return;
    const slot = recursiveEnsoEditingSlot;
    if (recursiveEnsoEditor === "motif") setRecursiveEnsoMotif(slot?.strokes ?? []);
    else setRecursiveEnsoGuide(slot?.strokes ?? []);
    recursiveEnsoAnchorsRef.current = slot?.anchors ?? { a: null, b: null };
    setRecursiveEnsoAnchors(recursiveEnsoAnchorsRef.current);
  }, [recursiveEnsoEditingSlot, recursiveEnsoEditor]);
  useEffect(() => {
    if (!recursiveEnsoRememberedText.trim()) return;
    try {
      parseRecursiveEnsoSequence(recursiveEnsoRememberedText, recursiveEnsoSlots);
      setRecursiveEnsoError(previous => previous.startsWith("Invalid slot ID") || previous.startsWith("Slot ") ? "" : previous);
    } catch (error) {
      setRecursiveEnsoError(error instanceof Error ? error.message : "Remembered sequence contains an invalid slot.");
    }
  }, [recursiveEnsoRememberedText, recursiveEnsoSlots]);
  const [velocityWidthMinText, setVelocityWidthMinText] = useState("7");
  const [velocityWidthMaxText, setVelocityWidthMaxText] = useState("47");
  const [jitterSize, setJitterSize] = useState(false); // Toggle random size jitter
  const [jitterSizeMin, setJitterSizeMin] = useState(1);
  const [jitterSizeMax, setJitterSizeMax] = useState(5);
  const [jitterSizeMinText, setJitterSizeMinText] = useState("1");
  const [jitterSizeMaxText, setJitterSizeMaxText] = useState("5");
  const [jitterDistance, setJitterDistance] = useState(false); // Toggle random path deviation
  const [jitterDistanceMin, setJitterDistanceMin] = useState(0);
  const [jitterDistanceMax, setJitterDistanceMax] = useState(5);
  const [jitterDistanceMinText, setJitterDistanceMinText] = useState("0");
  const [jitterDistanceMaxText, setJitterDistanceMaxText] = useState("5");
  const [useCollision, setUseCollision] = useState(false); // Stop drawing near existing pixels
  const [exportMultiplier, setExportMultiplier] = useState(2); // Export resolution: 1x, 2x, 3x, 4x
  const [pendingShareFile, setPendingShareFile] = useState<File | null>(null);
  const [exportShareStatus, setExportShareStatus] = useState("");
  const [importResMult, setImportResMult] = useState(3); // Hi-res import resolution multiplier (default 3× = 1800px for iPad Pro)
  const [drawMode, setDrawMode] = useState(true); // Manual draw mode (when frozen)
  const [lineSegMode, setLineSegMode] = useState(false); // Line segment sub-mode
  const lineSegLastPointRef = useRef<{x: number; y: number} | null>(null);
  const [bezierMode, setBezierMode] = useState(false); // Bézier curve sub-mode
  const bezierModeRef = useRef(false);
  const bezierLastAnchorRef = useRef<{x: number; y: number; cpOut: {x: number; y: number}} | null>(null);
  const bezierDownPosRef = useRef<{x: number; y: number} | null>(null);
  const bezierCursorPosRef = useRef<{x: number; y: number} | null>(null);
  const bezierIsDraggingRef = useRef(false);
  const lastTapTimeRef = useRef(0);
  const lastTapPosRef = useRef({x: 0, y: 0});
  const tripleTapCountRef = useRef(0);
  const tripleTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tripleTapPosRef = useRef({ x: 0, y: 0 });
  const [collisionDistance, setCollisionDistance] = useState(5); // Collision detection distance in pixels
  const [collisionDistanceText, setCollisionDistanceText] = useState("5");
  const [isAutoDrawing, setIsAutoDrawing] = useState(false); // "Draws Me" auto-drawing active
  const isAutoDrawingRef = useRef(false);
  isAutoDrawingRef.current = isAutoDrawing;
  const [perpendicular, setPerpendicular] = useState(false); // Draw perpendicular line after each auto-drawn line
  const [perpendicular2, setPerpendicular2] = useState(false); // Draw centered cross (perpendicular through midpoint, same length)
  
  // Golden Ratio Color Interval settings
  const [grColorEnabled, setGrColorEnabled] = useState(false);
  const [grColorScale, setGrColorScale] = useState(50);
  const [grColorScaleText, setGrColorScaleText] = useState("50");
  const [grColorSpread, setGrColorSpread] = useState(2);

  // Dash / Intermittent drawing mode
  const [dashEnabled, setDashEnabled] = useState(false);
  const [dashOnLength, setDashOnLength] = useState(20);
  const [dashOnLengthText, setDashOnLengthText] = useState("20");
  const [dashOffLength, setDashOffLength] = useState(10);
  const [dashOffLengthText, setDashOffLengthText] = useState("10");
  const [dashGREnabled, setDashGREnabled] = useState(false);

  // Golden Branch Procedure settings
  const [goldenBranchEnabled, setGoldenBranchEnabled] = useState(false); // Toggle golden branch mode
  const [goldenBranchPlacement, setGoldenBranchPlacement] = useState<"single" | "multiple">("single"); // single = one branch at φ⁻¹, multiple = branches at L/φ, L/φ², etc.
  const [goldenBranchLengthMode, setGoldenBranchLengthMode] = useState<"shrink" | "random">("shrink"); // shrink = always ×0.618, random = ×0.618 or ×1.618
  const [goldenBranchAngle, setGoldenBranchAngle] = useState(97); // Base branch angle
  const [goldenBranchAngleText, setGoldenBranchAngleText] = useState("97");
  const [goldenBranchAngleVariance, setGoldenBranchAngleVariance] = useState(15); // Random variance ± degrees
  
  const [arcMode, setArcMode] = useState(false); // Draw arcs instead of straight lines
  const [arcStartDeg, setArcStartDeg] = useState(0); // Arc start angle in degrees
  const [arcEndDeg, setArcEndDeg] = useState(180); // Arc end angle in degrees
  const [arcStartText, setArcStartText] = useState("0");
  const [arcEndText, setArcEndText] = useState("180");
  const [randomTrailColor, setRandomTrailColor] = useState(false); // Pick random color from enabled pendulum trails
  const [lineCap, setLineCap] = useState<"round" | "square" | "butt">("round"); // Stylus/line cap style
  const [brushShape, setBrushShape] = useState<BrushShape>("Line"); // Stamp brush shape
  const [blendMode, setBlendMode] = useState<GlobalCompositeOperation | "invert">("source-over"); // Canvas composite blend mode
  const blendModeRef = useRef<GlobalCompositeOperation | "invert">(blendMode);
  blendModeRef.current = blendMode; // kept in sync every render — used by hot smear path
  const [stampSpacing, setStampSpacing] = useState(4); // Pixels between stamps
  const [stampSpacingText, setStampSpacingText] = useState("4");
  const [rotateToPath, setRotateToPath] = useState(false); // Align stamps to direction of travel
  // Image Stamp state
  const [imageStampEnabled, setImageStampEnabled] = useState(false);
  const [imageStampSrc, setImageStampSrc] = useState<string | null>(null);
  const [imageStampAnchorA, setImageStampAnchorA] = useState<{x: number; y: number}>({x: 0.1, y: 0.5});
  const [imageStampAnchorB, setImageStampAnchorB] = useState<{x: number; y: number}>({x: 0.9, y: 0.5});
  const [imageStampBgColor, setImageStampBgColor] = useState("#ffffff");
  const [imageStampBgTolerance, setImageStampBgTolerance] = useState(30);
  const [showImageStampPanel, setShowImageStampPanel] = useState(false);
  const [imageStampMipmapVersion, setImageStampMipmapVersion] = useState(0);
  const [stampCurveAdapt, setStampCurveAdapt] = useState(false);
  const [curveAdaptSegLen, setCurveAdaptSegLen] = useState(10); // min px between recorded path vertices
  const [curveAdaptMaxSegLen, setCurveAdaptMaxSegLen] = useState(120); // max AB segment length before subdivision
  const [curveAdaptMinSeg, setCurveAdaptMinSeg] = useState(20);      // min AB segment length (merge shorter)
  const [curveAdaptRdpTol, setCurveAdaptRdpTol] = useState(4);       // RDP simplification tolerance (px)
  const [curveAdaptDebug, setCurveAdaptDebug] = useState(false); // show AB-chain debug overlay
  const [curveAdaptInSession, setCurveAdaptInSession] = useState(false); // true while multi-stroke session is live
  const [antiAliasing, setAntiAliasing] = useState(true); // Anti-aliasing toggle (off = butt caps, pixel-aligned coords)
  const [pathSmoothing, setPathSmoothing] = useState(0); // 0-100% pointer-path smoothing; independent of ribbon geometry smoothing
  const [minSegmentLength, setMinSegmentLength] = useState(10); // Minimum length for auto-draw
  const [maxSegmentLength, setMaxSegmentLength] = useState(100); // Maximum length for auto-draw
  const [enabledAngles, setEnabledAngles] = useState<{[key: number]: boolean}>({
    0: true, 45: true, 90: true, 36: true, 72: true, 137: true, 223: true
  }); // Which golden angles are enabled for auto-draw
  
  // Custom user-defined angles (3 slots)
  const [customAngle1, setCustomAngle1] = useState<number | null>(null);
  const [customAngle1Text, setCustomAngle1Text] = useState("");
  const [customAngle1Enabled, setCustomAngle1Enabled] = useState(false);
  const [customAngle2, setCustomAngle2] = useState<number | null>(null);
  const [customAngle2Text, setCustomAngle2Text] = useState("");
  const [customAngle2Enabled, setCustomAngle2Enabled] = useState(false);
  const [customAngle3, setCustomAngle3] = useState<number | null>(null);
  const [customAngle3Text, setCustomAngle3Text] = useState("");
  const [customAngle3Enabled, setCustomAngle3Enabled] = useState(false);
  
  // Cyclic luminance mapping controls
  const [lumPhase, setLumPhase] = useState(0); // Phase shift in degrees (0-360)
  const [lumFrequency, setLumFrequency] = useState(1); // Cycles across luminance range
  const [lumAmplitude, setLumAmplitude] = useState(0.45); // 0-0.5
  const [lumBase, setLumBase] = useState(0.5); // Base luminance offset (0-1)
  const [lumKernelSize, setLumKernelSize] = useState(1); // Cyclic convolution kernel size (odd, 1-25)
  const [lumUseConvolution, setLumUseConvolution] = useState(false); // Apply cyclic convolution
  const [lumPreviewActive, setLumPreviewActive] = useState(false); // Is preview mode active?
  
  // Default luminance values for reset
  const LUM_DEFAULTS = { phase: 0, frequency: 1, amplitude: 0.45, base: 0.5, kernelSize: 1, useConvolution: false };
  
  // Refs for storing canvas snapshots during preview
  const lumPreviewBaseRef = useRef<ImageData | null>(null);
  const lumPreviewExportRef = useRef<ImageData | null>(null);
  const lumPreviewFrameRef = useRef<number>(0);
  
  // HSL filter controls
  const [hslHue, setHslHue] = useState(0); // Hue shift in degrees (-180 to 180)
  const [hslSaturation, setHslSaturation] = useState(1); // Saturation multiplier (0 to 2, 1 = no change)
  const [hslLightness, setHslLightness] = useState(0); // Lightness adjustment (-0.5 to 0.5)
  const [hslPreviewActive, setHslPreviewActive] = useState(false);
  
  // Default HSL values for reset
  const HSL_DEFAULTS = { hue: 0, saturation: 1, lightness: 0 };
  
  // Refs for HSL preview snapshots
  const hslPreviewBaseRef = useRef<ImageData | null>(null);
  const hslPreviewExportRef = useRef<ImageData | null>(null);
  const hslPreviewFrameRef = useRef<number>(0);
  
  // Image import ref
  const imageInputRef = useRef<HTMLInputElement>(null);
  
  // Video recording state and refs
  const [isRecording, setIsRecording] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<number>(0);
  const recordingStartTimeRef = useRef<number>(0);

  // Draw Static Video sub-app state
  const [showVideoLooper, setShowVideoLooper] = useState(false);
  const [videoRecordProgress, setVideoRecordProgress] = useState<{ frame: number; total: number } | null>(null);
  const [videoReadyBlob, setVideoReadyBlob] = useState<{ blob: Blob; fileName: string } | null>(null);
  const [videoPreviewMode, setVideoPreviewMode] = useState(false);
  const [videoMaximise, setVideoMaximise] = useState(false);
  const [isLivePreview, setIsLivePreview] = useState(false);

  // Per-frame override refs used by the video recorder engine
  // (stable refs — don't need to be deps of useCallbacks)
  const videoLWOverrideRef = useRef<number | null>(null);
  const videoBMOverrideRef = useRef<GlobalCompositeOperation | 'invert' | null>(null);
  const videoCDOverrideRef = useRef<number | null>(null);
  const videoRecorderRef = useRef<ReturnType<typeof createVideoRecorder> | null>(null);
  const livePreviewHandleRef = useRef<LivePreviewHandle | null>(null);
  // Draw-engine callback refs — populated after their declarations to avoid TDZ.
  interface VideoEngineCallbacks {
    findEmptyPoint: ((ctx: CanvasRenderingContext2D, offsetX: number, offsetY: number, maxAttempts?: number) => { x: number; y: number } | null) | undefined;
    canDrawAt: ((ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, distance: number, offsetX: number, offsetY: number) => number) | undefined;
    drawAutoLine: ((ctx: CanvasRenderingContext2D, exportCtx: CanvasRenderingContext2D | null, startX: number, startY: number, angle: number, distance: number, offsetX: number, offsetY: number, scale: number, skipCollision?: boolean) => void) | undefined;
    drawStampShape: ((ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, angle: number, shape: BrushShape) => void) | undefined;
  }
  const videoEngineRef = useRef<VideoEngineCallbacks>({
    findEmptyPoint: undefined, canDrawAt: undefined, drawAutoLine: undefined, drawStampShape: undefined,
  });
  
  // Track speed range for auto-scaling (running min/max)
  const speedRangeRef = useRef({ min: Infinity, max: 0, decay: 0.995 });
  
  // Effective line cap: when anti-aliasing is off, force "butt" to eliminate soft edges
  const effectiveLineCap = antiAliasing ? lineCap : "butt";
  const velocityWidthRangeRef = useRef({ min: Infinity, max: 0, decay: 0.995, totalDistance: 0 }); // For velocity-based width
  const autoDrawRef = useRef(false); // To control auto-drawing loop
  const autoDrawNoiseDistanceRef = useRef(0); // Accumulated distance for noise triggering during auto-draw
  const isDraggingRef = useRef(false); // Ref for animation loop to check drag state
  
  // Draw mode tracking refs
  const isDrawingRef = useRef(false);
  const ignoreDrawUntilPointerUpRef = useRef(false);
  // True once a snapshot has been saved for the current freehand stroke.
  // Reset on pointerUp. Prevents taps-with-no-movement (e.g. triple-tap) from
  // creating spurious undo entries that swamp the stack.
  const strokeSnapshotSavedRef = useRef(false);
  const lastDrawPosRef = useRef<{x: number, y: number} | null>(null);
  const smoothedPosRef = useRef<{x: number, y: number} | null>(null); // For path smoothing
  const liveSimplifyMasterRef = useRef<Array<{
    x: number; y: number; sampleIndex: number; speed?: number; time?: number;
    color?: string; width?: number; opacity?: number;
  }>>([]);
  const liveSimplifyPathRef = useRef<Array<{ x: number; y: number; sampleIndex: number }>>([]);
  const liveSimplifyRenderedIndexRef = useRef(0);
  const liveSimplifyStyleRef = useRef<Pick<RecordedStroke, 'color' | 'width' | 'opacity' | 'blendMode'>>({
    color: '#ffffff', width: 2, opacity: 1, blendMode: 'source-over',
  });
  const liveSimplifyStrokeRef = useRef(false);
  const liveSimplifyEpochRef = useRef(0);
  const liveSimplifyRequestRef = useRef(0);
  const liveSimplifyToleranceRef = useRef(drawingSettings.tolerance);
  liveSimplifyToleranceRef.current = drawingSettings.tolerance;
  const liveSimplifyJobRef = useRef<{ cancel: () => void } | null>(null);
  const liveSimplificationQueueRef = useRef<LatestOnlyTaskQueue | null>(null);
  if (!liveSimplificationQueueRef.current) liveSimplificationQueueRef.current = new LatestOnlyTaskQueue();
  const [liveSimplifyRevision, setLiveSimplifyRevision] = useState(0);
  const [liveVectorPreviews, setLiveVectorPreviews] = useState<LiveVectorPreview[]>([]);
  const [activeVectorStroke, setActiveVectorStroke] = useState<{
    points: { x: number; y: number }[];
    color: string;
    width: number;
    opacity: number;
  } | null>(null);
  const vectorViewOnly = conwayVectorPenEnabled && !showWorkbench && liveVectorPreviews.length > 0;

  const ensoStrokeRawRef = useRef<EnsoRawPoint[] | null>(null);
  const ensoStrokeStartRef = useRef<{ x: number; y: number } | null>(null);
  const ensoStrokeConfigRef = useRef<Omit<EnsoStroke, 'points' | 'color'> & { color: string } | null>(null);
  const ensoStrokeLineCapRef = useRef<CanvasLineCap>("round");
  const ensoStrokeBlendModeRef = useRef<GlobalCompositeOperation | "invert">("source-over");
  const ensoStrokeSeedRef = useRef(0);
  const ensoLastTimeRef = useRef(0);
  const ensoLastInputPosRef = useRef<{ x: number; y: number } | null>(null);
  const drawDistanceAccumRef = useRef(0);
  const drawColorFlippedRef = useRef(false);
  const drawGradationDistRef = useRef(0); // Track gradation distance for hand drawing
  const drawGradationAltAccumRef = useRef(0); // Track alternating distance within gradation for hand drawing
  const drawGradationAltFlippedRef = useRef(false); // Track complementary flip state for hand drawing
  const drawArrowDistanceRef = useRef(0);
  
  // High-resolution export canvas (hidden) - create immediately
  const exportCanvasRef = useRef<HTMLCanvasElement>(document.createElement("canvas"));
  const prevUnwrappedExportRef = useRef<{x: number, y: number}[]>([]);
  
  // Track if export canvas has been sized
  const exportCanvasSizedRef = useRef(false);

  // ── Freehand performance refs ─────────────────────────────────────────────
  // Buffer of deferred export-canvas ops (flushed at stroke end).
  const strokeExportOpsRef = useRef<ExportOp[]>([]);
  // rAF throttle: only process one draw-move per animation frame (~60 Hz).
  const drawRafRef = useRef<number | null>(null);
  const latestDrawEventRef = useRef<{ clientX: number; clientY: number; rect: DOMRect; timeStamp: number } | null>(null);
  const pendingEnsoDrawEventsRef = useRef<Array<{
    clientX: number; clientY: number; rect: DOMRect; timeStamp: number;
  }>>([]);
  const collisionBitmapRef = useRef<Uint8Array | null>(null);
  const strokeBitmapNeedsRebuildRef = useRef(true);
  
  // Collision layer canvas (separate from visual - for "base layer transparent" mode)
  const collisionCanvasRef = useRef<HTMLCanvasElement>(document.createElement("canvas"));
  const [collisionLayerMode, setCollisionLayerMode] = useState(false); // When ON, collision uses separate layer
  const collisionCanvasSizedRef = useRef(false);

  // Draw on Top — snapshot-based collision mask
  const [drawOnTop, setDrawOnTop] = useState(false);
  const drawOnTopRef = useRef(false);
  const drawOnTopMaskRef = useRef<Uint8Array | null>(null);

  // Bucket Fill — global select-by-color (only while frozen)
  const [bucketMode, setBucketMode] = useState(false);
  const bucketModeRef = useRef(false);
  const [bucketFillColor, setBucketFillColor] = useState("#ffffff");
  const [bucketTolerance, setBucketTolerance] = useState(30);
  const [bucketFillMode, setBucketFillMode] = useState<"flood" | "global">("flood");

  // Undo / Redo — canvas snapshot stacks (TORUS region only, max 10 each)
  interface CanvasSnapshot {
    displayData: Uint8ClampedArray; offsetX: number; offsetY: number;
    exportData: Uint8ClampedArray | null; exportSize: number;
    /** Frame the raster was captured in; older snapshots without it are the 600 square. */
    frameWidth?: number; frameHeight?: number;
    vector?: DrawingDocument;
  }
  const undoStackRef = useRef<CanvasSnapshot[]>([]);
  const redoStackRef = useRef<CanvasSnapshot[]>([]);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [undoFlash, setUndoFlash] = useState(false);
  const undoFlashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Grid overlay — CSS only, never touches canvas pixels
  const [showGrid, setShowGrid] = useState(false);
  const gridOverlayRef = useRef<HTMLDivElement>(null);

  // Sigmoid high-contrast filter
  const [showContrastControls, setShowContrastControls] = useState(false);
  const [contrastStrength, setContrastStrength] = useState(6);
  const [contrastMidpoint, setContrastMidpoint] = useState(128);

  // Selective blur by tonal zone
  const [showSelectBlur, setShowSelectBlur] = useState(false);
  const [selectBlurTolerance, setSelectBlurTolerance] = useState(64);
  const [selectBlurShadows, setSelectBlurShadows] = useState(0);
  const [selectBlurMids, setSelectBlurMids] = useState(100);
  const [selectBlurHighlights, setSelectBlurHighlights] = useState(0);
  const [selectBlurRadius, setSelectBlurRadius] = useState(10); // 1–111 px blur kernel radius
  const [selectBlurSharp, setSelectBlurSharp] = useState(false); // false=blur toward blurred, true=sharpen away from blurred
  const [selectBlurGlow, setSelectBlurGlow] = useState(false);  // true = zone gate uses blurred luminance → bright/dark zones bloom outward

  // Color-picker Bloom
  const [bloomColor, setBloomColor] = useState("#ffffff");          // hex color to bloom
  const [bloomTol, setBloomTol] = useState(80);                     // 0–255 color distance tolerance
  const [bloomStr, setBloomStr] = useState(50);                     // 0–100 bloom strength (lerp amount)
  const [penumbraSourceSize, setPenumbraSourceSize] = useState(10); // 1–50  light-source angular size
  const [penumbraDistance, setPenumbraDistance] = useState(30);     // 1–100 caster-to-surface distance
  // Canvas texture (interlace + GR noise + φ-speckles)
  const [canvasTexWaveShape, setCanvasTexWaveShape] = useState<'sine'|'square'|'zigzag'>('sine');
  const [canvasTexStripeWidth, setCanvasTexStripeWidth] = useState(4);
  const [canvasTexWaveFreq, setCanvasTexWaveFreq] = useState(8);
  const [canvasTexWaveAmplitude, setCanvasTexWaveAmplitude] = useState(40);
  const [canvasTexAngle, setCanvasTexAngle] = useState(0);
  const [canvasTexFiberFreq, setCanvasTexFiberFreq] = useState(15);
  const [canvasTexFiberStrength, setCanvasTexFiberStrength] = useState(30);
  const [canvasTexPhiScale, setCanvasTexPhiScale] = useState(1.0);
  const [canvasTexPhiDensity, setCanvasTexPhiDensity] = useState(40);
  const [canvasTexWhiteSpeckles, setCanvasTexWhiteSpeckles] = useState(20);
  const [canvasTexBlackSpeckles, setCanvasTexBlackSpeckles] = useState(20);
  const [canvasTexSpeckleSize, setCanvasTexSpeckleSize] = useState(2);
  const [canvasTexBandContrast, setCanvasTexBandContrast] = useState(35);
  const [canvasTexOpacity, setCanvasTexOpacity] = useState(60);
  const [bloomEyedropper, setBloomEyedropper] = useState(false);    // true = next canvas tap picks bloom color
  const bloomEyedropperRef = useRef(false);                         // ref copy for use inside event handlers

  // Distort Mode — velocity-field pixel warp
  const [distortMode, setDistortMode] = useState(false);
  const distortModeRef = useRef(false);
  // Distort grid resolution — power of two from 16 to 512 (default 64; diffusion pass skipped at 512 for perf)
  const snapGridSize = (n: number) => {
    const sizes = [16, 32, 64, 128, 256, 512];
    return sizes.reduce((a, b) => Math.abs(b - n) < Math.abs(a - n) ? b : a);
  };
  const [distortGridSize, setDistortGridSizeState] = useState<number>(() => {
    const saved = localStorage.getItem('awl-distort-grid');
    return saved ? snapGridSize(Number(saved)) : 64;
  });
  const distortGridSizeRef = useRef<number>(distortGridSize);
  const velGridSizeRef = useRef<number>(distortGridSize);
  const velXRef = useRef(new Float32Array(velGridSizeRef.current * velGridSizeRef.current));
  const velYRef = useRef(new Float32Array(velGridSizeRef.current * velGridSizeRef.current));
  // Pre-allocated diffusion scratch buffers (512×512 max, used when grid ≥ 128)
  const velDiffXRef = useRef(new Float32Array(512 * 512));
  const velDiffYRef = useRef(new Float32Array(512 * 512));
  const distortAnimRef = useRef(0);
  const distortLastPosRef = useRef<{ x: number; y: number } | null>(null);
  const distortScratchRef = useRef<Uint8ClampedArray | null>(null);

  const [distortVortex, setDistortVortex] = useState<number>(() => {
    const v = Number(localStorage.getItem('awl-distort-vortex'));
    return Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 0;
  }); // 0 = pure smear, 100 = pure spin
  const distortVortexRef = useRef(distortVortex);
  const [distortOpacity, setDistortOpacity] = useState(100); // 0 = full original, 100 = full warp
  const distortOpacityRef = useRef(100);
  const distortSnapshotRef = useRef<Uint8ClampedArray | null>(null);
  const hasDistortedRef = useRef(false); // true once any warp pixel has been written
  const [distortSpeed, setDistortSpeed] = useState<number>(() => {
    const v = Number(localStorage.getItem('awl-distort-speed'));
    return (Number.isFinite(v) && v >= 10 && v <= 300) ? v : 100;
  }); // 10–300, where 100 = normal
  const distortSpeedRef = useRef(distortSpeed / 100);
  const [distortDecay, setDistortDecay] = useState<number>(() => {
    const v = Number(localStorage.getItem('awl-distort-decay'));
    return (Number.isFinite(v) && v >= 0 && v <= 99) ? v : 92;
  }); // 0–99 mapped to DECAY 0.00–0.99 per frame
  const distortDecayRef = useRef(distortDecay / 100);
  type DistortMethod = 'smear' | 'pinch' | 'bloat' | 'twirl';
  const [distortMethod, setDistortMethod] = useState<DistortMethod>(() => {
    const saved = localStorage.getItem('awl-distort-method') as DistortMethod | null;
    return (['smear','pinch','bloat','twirl'] as const).includes(saved as DistortMethod) ? saved as DistortMethod : 'smear';
  });
  const distortMethodRef = useRef<DistortMethod>(distortMethod);
  const [distortRadius, setDistortRadiusState] = useState<number>(() => {
    const saved = localStorage.getItem('awl-distort-radius');
    const parsed = Number(saved);
    return (saved && Number.isFinite(parsed)) ? Math.max(1, Math.min(60, parsed)) : 8;
  });
  const distortRadiusRef = useRef<number>(distortRadius);
  useEffect(() => {
    distortRadiusRef.current = distortRadius;
    localStorage.setItem('awl-distort-radius', String(distortRadius));
  }, [distortRadius]);
  const setDistortRadius = useCallback((n: number) => {
    const clamped = Math.max(1, Math.min(60, Math.round(n)));
    setDistortRadiusState(clamped);
    distortRadiusRef.current = clamped;
  }, []);
  // Grid size setter — snaps to nearest power-of-two, re-allocates velocity arrays, persists
  const setDistortGridSize = useCallback((n: number) => {
    const sizes = [16, 32, 64, 128, 256, 512];
    const snapped = sizes.reduce((a, b) => Math.abs(b - n) < Math.abs(a - n) ? b : a);
    setDistortGridSizeState(snapped);
    distortGridSizeRef.current = snapped;
    if (velGridSizeRef.current !== snapped) {
      velGridSizeRef.current = snapped;
      velXRef.current = new Float32Array(snapped * snapped);
      velYRef.current = new Float32Array(snapped * snapped);
      // Grow diffusion scratch buffers if the new grid exceeds current allocation
      if (velDiffXRef.current.length < snapped * snapped) {
        velDiffXRef.current = new Float32Array(snapped * snapped);
        velDiffYRef.current = new Float32Array(snapped * snapped);
      }
    }
    localStorage.setItem('awl-distort-grid', String(snapped));
  }, []);
  // Distort Draw — brush strokes inject velocity into the distortion field
  const [distortDrawMode, setDistortDrawModeState] = useState<boolean>(() =>
    localStorage.getItem('awl-distort-draw-mode') === '1'
  );
  const distortDrawModeRef = useRef(distortDrawMode);
  const [distortDrawInk, setDistortDrawInkState] = useState<boolean>(() =>
    localStorage.getItem('awl-distort-draw-ink') !== '0'
  );
  const distortDrawInkRef = useRef(distortDrawInk);
  const setDistortDrawMode = useCallback((v: boolean) => {
    setDistortDrawModeState(v);
    distortDrawModeRef.current = v;
    localStorage.setItem('awl-distort-draw-mode', v ? '1' : '0');
  }, []);
  const setDistortDrawInk = useCallback((v: boolean) => {
    setDistortDrawInkState(v);
    distortDrawInkRef.current = v;
    localStorage.setItem('awl-distort-draw-ink', v ? '1' : '0');
  }, []);
  const [distortLockAlpha, setDistortLockAlphaState] = useState<boolean>(() =>
    localStorage.getItem('awl-distort-lock-alpha') !== '0'
  );
  const distortLockAlphaRef = useRef(distortLockAlpha);
  const setDistortLockAlpha = useCallback((v: boolean) => {
    setDistortLockAlphaState(v);
    distortLockAlphaRef.current = v;
    localStorage.setItem('awl-distort-lock-alpha', v ? '1' : '0');
  }, []);
  // Normalised torus coords of the current pointer while distort is held — used for
  // continuous pinch/bloat injection each warp frame.
  const distortIsDownRef = useRef(false);
  const distortPointerNormRef = useRef<{ nx: number; ny: number }[]>([{ nx: 0, ny: 0 }]);
  const [rakeEnabled, setRakeEnabled] = useState<boolean>(() =>
    localStorage.getItem('awl-rake-enabled') === '1'
  );
  const rakeEnabledRef = useRef(rakeEnabled);
  const [rakeNodes, setRakeNodes] = useState<number>(() => {
    const v = Number(localStorage.getItem('awl-rake-nodes'));
    return (Number.isFinite(v) && v >= 1 && v <= 20) ? v : 11;
  }); // 1–20 tines
  const rakeNodesRef = useRef(rakeNodes);
  const [rakeSpacing, setRakeSpacing] = useState<number>(() => {
    const v = Number(localStorage.getItem('awl-rake-spacing'));
    return (Number.isFinite(v) && v >= 4 && v <= 80) ? v : 20;
  }); // pixels between adjacent tines
  const rakeSpacingRef = useRef(rakeSpacing);
  // Persist distort & rake values whenever they change
  useEffect(() => { localStorage.setItem('awl-distort-vortex', String(distortVortex)); distortVortexRef.current = distortVortex; }, [distortVortex]);
  useEffect(() => { localStorage.setItem('awl-distort-speed', String(distortSpeed)); distortSpeedRef.current = distortSpeed / 100; }, [distortSpeed]);
  useEffect(() => { localStorage.setItem('awl-distort-decay', String(distortDecay)); distortDecayRef.current = distortDecay / 100; }, [distortDecay]);
  useEffect(() => { localStorage.setItem('awl-distort-method', distortMethod); distortMethodRef.current = distortMethod; }, [distortMethod]);
  useEffect(() => { localStorage.setItem('awl-rake-enabled', rakeEnabled ? '1' : '0'); rakeEnabledRef.current = rakeEnabled; }, [rakeEnabled]);
  useEffect(() => { localStorage.setItem('awl-rake-nodes', String(rakeNodes)); rakeNodesRef.current = rakeNodes; }, [rakeNodes]);
  useEffect(() => { localStorage.setItem('awl-rake-spacing', String(rakeSpacing)); rakeSpacingRef.current = rakeSpacing; }, [rakeSpacing]);

  // ── Smear Mode ───────────────────────────────────────────────────────────────
  const [smearMode, setSmearModeState] = useState<boolean>(() =>
    localStorage.getItem('awl-smear-mode') === '1'
  );
  const smearModeRef = useRef(smearMode);
  const [smearBgMix, setSmearBgMixState] = useState<number>(() => {
    const raw = localStorage.getItem('awl-smear-bg-mix');
    const v = raw !== null ? Number(raw) : NaN;
    return (Number.isFinite(v) && v >= 0 && v <= 100) ? v : 35;
  });
  const smearBgMixRef = useRef(smearBgMix);
  const [smearWiggle, setSmearWiggleState] = useState<number>(() => {
    const v = Number(localStorage.getItem('awl-smear-wiggle'));
    return (Number.isFinite(v) && v >= 0 && v <= 100) ? v : 0;
  });
  const smearWiggleRef = useRef(smearWiggle);
  const smearLastPosRef = useRef<{ x: number; y: number } | null>(null);
  const smearScratchRef = useRef<Uint8ClampedArray | null>(null);
  const smearTimeRef = useRef(0); // accumulates stroke distance for wiggle phase
  const setSmearMode = useCallback((v: boolean) => {
    setSmearModeState(v);
    smearModeRef.current = v;
    localStorage.setItem('awl-smear-mode', v ? '1' : '0');
    if (!v) {
      smearLastPosRef.current = null;
      smearTimeRef.current = 0;
    } else {
      // Mutual exclusion: mirror full Distort-off shutdown when Smear activates
      if (distortModeRef.current) {
        if (distortAnimRef.current) {
          cancelAnimationFrame(distortAnimRef.current);
          distortAnimRef.current = 0;
        }
        // Clear velocity fields so stale data doesn't affect next Distort activation
        velXRef.current.fill(0);
        velYRef.current.fill(0);
        distortSnapshotRef.current = null;
        distortLastPosRef.current = null;
        distortIsDownRef.current = false;
        distortModeRef.current = false;
        setDistortMode(false);
      }
    }
  }, []);
  const setSmearBgMix = useCallback((n: number) => {
    const c = Math.max(0, Math.min(100, Math.round(n)));
    setSmearBgMixState(c); smearBgMixRef.current = c;
    localStorage.setItem('awl-smear-bg-mix', String(c));
  }, []);
  const setSmearWiggle = useCallback((n: number) => {
    const c = Math.max(0, Math.min(100, Math.round(n)));
    setSmearWiggleState(c); smearWiggleRef.current = c;
    localStorage.setItem('awl-smear-wiggle', String(c));
  }, []);
  const [smearLength, setSmearLengthState] = useState<number>(() => {
    const v = Number(localStorage.getItem('awl-smear-length'));
    return (Number.isFinite(v) && v >= 1 && v <= 1024) ? v : 120;
  });
  const smearLengthRef = useRef(smearLength);
  const setSmearLength = useCallback((n: number) => {
    const c = Math.max(1, Math.min(1024, Math.round(n)));
    setSmearLengthState(c); smearLengthRef.current = c;
    localStorage.setItem('awl-smear-length', String(c));
  }, []);

  const [distortHint, setDistortHint] = useState<string | null>(null);
  const distortHintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showDistortHint = (label: string) => {
    setDistortHint(label);
    if (distortHintTimerRef.current) clearTimeout(distortHintTimerRef.current);
    distortHintTimerRef.current = setTimeout(() => setDistortHint(null), 2500);
  };
  
  // Noise zPraha filter settings
  const [noiseZPrahaEnabled, setNoiseZPrahaEnabled] = useState(false); // Toggle noise filter during drawing
  const [noiseZPrahaTrigger, setNoiseZPrahaTrigger] = useState(50); // 0-100% how often to trigger (100% = every ~10px, 0% = every ~1000px)
  const [noisePixelSize, setNoisePixelSize] = useState(1); // Size of noise blocks
  const [noisePercentage, setNoisePercentage] = useState(50); // 0-100% of pixels affected
  const [noiseOpacity, setNoiseOpacity] = useState(0.5); // 0-1 intensity
  const [noiseFrequencyVariation, setNoiseFrequencyVariation] = useState(0); // 0-100% variation in pixel block sizes
  const [noiseClumping, setNoiseClumping] = useState(0); // 0-100% cluster noise vs uniform
  const noiseDistanceAccumRef = useRef(0); // Track drawing distance for noise trigger
  const noiseProcessingRef = useRef(false); // Flag to prevent re-entrant noise calls
  const pendingNoiseRef = useRef(false); // Flag to queue one noise pass
  
  // Pendulum states
  const [pendulums, setPendulums] = useState<PendulumState[]>([
    { length: 120, mass: 1, color: "#ff0000", showTrail: true },
    { length: 100, mass: 1, color: "#0000ff", showTrail: true },
    { length: 80, mass: 1, color: "#d94600", showTrail: true },
    { length: 60, mass: 1, color: "#ffa500", showTrail: true },
  ]);
  
  // Physics state (angles and velocities) - stored in refs to avoid re-renders
  const anglesRef = useRef<number[]>([Math.PI/2, Math.PI/2, Math.PI/2, Math.PI/2]);
  const velocitiesRef = useRef<number[]>([0, 0, 0, 0]);
  
  // Torus frame formats. HDTV is exactly 16:9.
  const [frameFormat, setFrameFormat] = useState<FrameFormat>('square');
  // Torus frame. TORUS_SIZE is the horizontal period (width); TORUS_HEIGHT the vertical.
  // Square keeps the original 600 x 600; HDTV is a genuine 1024 x 576 torus, not a stretch.
  const TORUS_SIZE = FRAME_FORMATS[frameFormat].width;
  const TORUS_HEIGHT = FRAME_FORMATS[frameFormat].height;

  const repaintLiveSimplification = useCallback(() => {
    const canvas = liveSimplificationCanvasRef.current;
    const mainCanvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    const recorder = recorderRef.current;
    if (!canvas || !mainCanvas || !ctx || !recorder) return;
    const activePoints = isDrawingRef.current && liveSimplifyStrokeRef.current
      ? liveSimplifyMasterRef.current.map(({ x, y, time, speed, color, width, opacity }) =>
        ({ x, y, time, speed, color, width, opacity }))
      : [];
    const source = createLiveSimplificationDocument(
      recorder.document, activePoints, liveSimplifyStyleRef.current, true,
    );
    const epoch = liveSimplifyEpochRef.current;
    const tolerance = drawingSettings.tolerance;
    const requestId = ++liveSimplifyRequestRef.current;
    const previewStrokes = source.strokes.filter(stroke =>
      isVectorOverlaySource(stroke.source) && stroke.points.length >= 2);
    setLiveVectorPreviews(previous => requestId !== liveSimplifyRequestRef.current
      ? previous
      : previewStrokes.map(stroke => {
        const completed = previous.find(preview => preview.id === stroke.id);
        return {
          id: stroke.id,
          source: stroke.source,
          color: stroke.color,
          width: stroke.width,
          opacity: stroke.opacity,
          masterPoints: stroke.masterPoints ?? stroke.points,
          // Keep the last completed line visible until its replacement is ready.
          simplifiedPoints: completed?.simplifiedPoints ?? stroke.points,
          tolerance,
          pending: true,
          closed: stroke.closed,
        };
      }));
    liveSimplificationQueueRef.current?.enqueue(async () => {
      if (epoch !== liveSimplifyEpochRef.current ||
          requestId !== liveSimplifyRequestRef.current ||
          tolerance !== liveSimplifyToleranceRef.current) return;
      const job = simplifyDrawingDocumentAsync(source, tolerance);
      liveSimplifyJobRef.current = job;
      try {
        const document = await job.promise;
        if (epoch !== liveSimplifyEpochRef.current ||
            requestId !== liveSimplifyRequestRef.current ||
            tolerance !== liveSimplifyToleranceRef.current) return;
        setLiveVectorPreviews(previous => requestId !== liveSimplifyRequestRef.current
          ? previous
          : previous.map(preview => {
            const renderedStroke = document.strokes.find(stroke => stroke.id === preview.id);
            return renderedStroke
              ? { ...preview, simplifiedPoints: renderedStroke.points, pending: false }
              : preview;
          }));
        paintLiveSimplificationLayer(
          ctx, document, mainCanvas.width, mainCanvas.height, TORUS_SIZE, TORUS_HEIGHT,
          torusOffsetRef.current.x, torusOffsetRef.current.y, antiAliasing,
        );
      } catch (error) {
        if (epoch !== liveSimplifyEpochRef.current ||
            requestId !== liveSimplifyRequestRef.current ||
            tolerance !== liveSimplifyToleranceRef.current ||
            (error instanceof Error && /cancelled/i.test(error.message))) return;
        console.error('Live line simplification failed:', error);
      } finally {
        if (liveSimplifyJobRef.current === job) liveSimplifyJobRef.current = null;
      }
    });
  }, [drawingSettings.tolerance, TORUS_SIZE, TORUS_HEIGHT, antiAliasing]);

  useEffect(() => {
    const recorder = recorderRef.current;
    if (!recorder) return;
    let signature = recorder.document.strokes
      .filter(stroke => isVectorOverlaySource(stroke.source))
      .map(stroke => `${stroke.id}:${stroke.points.length}`).join('|');
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;
    const unsubscribe = recorder.subscribe(() => {
      const next = recorder.document.strokes
        .filter(stroke => isVectorOverlaySource(stroke.source))
        .map(stroke => `${stroke.id}:${stroke.points.length}`).join('|');
      if (next === signature) return;
      signature = next;
      if (refreshTimer) return;
      // Pendulum and gravity paths can append samples every animation frame.
      // Refresh at most every 800 ms to bound snapshot and worker churn.
      refreshTimer = setTimeout(() => {
        refreshTimer = null;
        setLiveSimplifyRevision(value => value + 1);
      }, 800);
    });
    const onResize = () => setLiveSimplifyRevision(value => value + 1);
    window.addEventListener('resize', onResize);
    return () => {
      unsubscribe();
      window.removeEventListener('resize', onResize);
      if (refreshTimer) clearTimeout(refreshTimer);
    };
  }, []);

  useEffect(() => {
    repaintLiveSimplification();
  }, [repaintLiveSimplification, liveSimplifyRevision]);

  useEffect(() => () => {
    liveSimplifyEpochRef.current++;
    liveSimplifyRequestRef.current++;
    liveSimplificationQueueRef.current?.clear();
    liveSimplifyJobRef.current?.cancel();
  }, []);
  const TORUS_DIMS = { width: TORUS_SIZE, height: TORUS_HEIGHT };
  const torusOffsetRef = useRef({ x: 0, y: 0 }); // Will be centered on screen
  const anchorOffsetRef = useRef({ x: 0, y: 0 }); // Extra offset for the pendulum root anchor (user-draggable while frozen)
  const isDraggingAnchorRef = useRef(false); // True while user drags the anchor pin

  // ── Gravity Pen mode ────────────────────────────────────────────────────────
  const [gravityPenMode, setGravityPenMode] = useState(false);
  const gravityPenModeRef = useRef(false);
  useEffect(() => {
    ensoMotionRangesRef.current = {};
    ensoMotionPrevRef.current = {};
    ensoMotionBeforeRef.current = {};
    ensoMotionRawPrevRef.current = {};
    ensoMotionSpeedsRef.current = {};
    ensoMotionBeforeSpeedsRef.current = {};
  }, [drawingPaused, isFrozen, gravityPenMode, connectTrails, brushShape]);
  useEffect(() => {
    for (const ref of [ensoMotionRangesRef, ensoMotionPrevRef, ensoMotionBeforeRef,
      ensoMotionRawPrevRef, ensoMotionSpeedsRef, ensoMotionBeforeSpeedsRef]) {
      for (const key of Object.keys(ref.current)) {
        if (key.startsWith("pendulum-")) delete ref.current[key];
      }
    }
  }, [ensoTrailBrushEnabled, pendulums]);
  useEffect(() => {
    for (const ref of [ensoMotionRangesRef, ensoMotionPrevRef, ensoMotionBeforeRef,
      ensoMotionRawPrevRef, ensoMotionSpeedsRef, ensoMotionBeforeSpeedsRef]) {
      for (const key of Object.keys(ref.current)) {
        if (key.startsWith("gravity-")) delete ref.current[key];
      }
    }
  }, [ensoGravityBrushEnabled]);
  // Physics sliders
  const [gravG, setGravG] = useState(3.0);
  const gravGRef = useRef(3.0);
  const GRAV_NODE_STRENGTH = 60000; // Internal constant — node treated as infinite mass per spec
  const [gravMaxSpeed, setGravMaxSpeed] = useState(400);
  const gravMaxSpeedRef = useRef(400);
  const [gravMinDist, setGravMinDist] = useState(20);
  const gravMinDistRef = useRef(20);
  const [gravEccentricity, setGravEccentricity] = useState(1.0);
  const gravEccentricityRef = useRef(1.0);
  // Global moon mass multiplier — stored as log10 so the slider feels proportional
  // log10=0 → mass=1 (default), log10=4.778 → mass=60,000 (≈ node mass)
  const [gravMoonMassLog, setGravMoonMassLog] = useState(0);
  const gravMoonMassLogRef = useRef(0);
  // Gravity nodes (multi-node system)

  const nextNodeIdRef = useRef(1);
  const gravNodesRef = useRef<GravNode[]>([{ id: 0, x: 300, y: 300, mass: 60000 }]);
  const [gravNodes, setGravNodes] = useState<GravNode[]>([{ id: 0, x: 300, y: 300, mass: 60000 }]);
  const [selectedNodeIdx, setSelectedNodeIdx] = useState<number | null>(null);
  const selectedNodeIdxRef = useRef<number | null>(null);
  const [selectedNodeMassText, setSelectedNodeMassText] = useState("60000");
  const isDraggingGravNodeRef = useRef<number | null>(null); // stores index of dragged node
  const draggingMoonIdxRef = useRef<number | null>(null);
  // Moon objects — all physics state lives here, never in React state

  const moonsRef = useRef<MoonObject[]>([]);
  const [moonCount, setMoonCount] = useState(0); // triggers UI re-render on add/remove
  const [selectedMoonIdx, setSelectedMoonIdx] = useState<number | null>(null);
  const selectedMoonIdxRef = useRef<number | null>(null);
  const [selectedMoonMass, setSelectedMoonMass] = useState(1.0);
  const [globalMoonMassActive, setGlobalMoonMassActive] = useState(false);
  const globalMoonMassActiveRef = useRef(false);
  const [globalMoonMassValue, setGlobalMoonMassValue] = useState(1.0);
  const globalMoonMassValueRef = useRef(1.0);
  const [globalMoonMassText, setGlobalMoonMassText] = useState("1.0");
  const [selectedMoonMassText, setSelectedMoonMassText] = useState("1.0");
  const [moonColorPicker, setMoonColorPicker] = useState<{idx: number, x: number, y: number} | null>(null);
  const moonColorInputRef = useRef<HTMLInputElement>(null);
  const lastMoonTapRef = useRef<{idx: number, time: number} | null>(null);

  // ── End Gravity Pen state ────────────────────────────────────────────────────
  
  // Previous positions for connected line mode (UNWRAPPED coordinates for proper torus drawing)
  const prevUnwrappedRef = useRef<{x: number, y: number}[]>([]);
  
  // Alternating color tracking per pendulum
  const distanceAccumRef = useRef<number[]>([0, 0, 0, 0]);
  const colorFlippedRef = useRef<boolean[]>([false, false, false, false]);
  const gradationDistAccumRef = useRef<number[]>([0, 0, 0, 0]); // Track gradation distance per pendulum for A↔B oscillation
  const gradationAltAccumRef = useRef<number[]>([0, 0, 0, 0]); // Track alternating distance within gradation per pendulum
  const gradationAltFlippedRef = useRef<boolean[]>([false, false, false, false]); // Track complementary flip state per pendulum
  
  // Arrow distance tracking per pendulum
  const arrowDistanceRef = useRef<number[]>([0, 0, 0, 0]);

  // Dash mode tracking per pendulum
  const dashDistAccumRef = useRef<number[]>([]);
  const dashPenDownRef = useRef<boolean[]>([]);
  const dashGROnThreshRef = useRef<number[]>([]);
  const dashGROffThreshRef = useRef<number[]>([]);

  // Stamp spacing accumulator — distance since last stamp, per pendulum and for draw tool
  const stampAccumRef = useRef<number[]>([]);
  const drawStampAccumRef = useRef<number>(0);
  // Dash tracking for freehand draw tool
  const drawDashAccumRef = useRef<number>(0);
  const drawDashPenDownRef = useRef<boolean>(true);
  // Image stamp
  const imageStampMipmapsRef = useRef<MipmapCanvas[]>([]);
  const imageStampAccumRef = useRef<number>(0);
  const imageStampLastBRef = useRef<{ x: number; y: number } | null>(null);
  // Curve-Adapt path recording
  const curveAdaptPathRef = useRef<{ x: number; y: number }[]>([]);
  const curveAdaptArcRef = useRef<number[]>([]);
  const curveAdaptStampedLenRef = useRef<number>(0);
  const curveAdaptFirstEventRef = useRef<boolean>(false);
  const curveAdaptDebugCanvasRef = useRef<HTMLCanvasElement>(null);
  const curveAdaptSimplifiedRef = useRef<{ x: number; y: number }[]>([]);
  const curveAdaptSimplifiedArcsRef = useRef<number[]>([]);
  // Session management for multi-stroke Curve Adapt
  type CurveAdaptSnap = { displayData: Uint8ClampedArray; offsetX: number; offsetY: number; exportData: Uint8ClampedArray | null; exportSize: number };
  const curveAdaptInSessionRef = useRef<boolean>(false);
  const curveAdaptSessionSnapshotRef = useRef<CurveAdaptSnap | null>(null);    // canvas before any session stroke
  const curveAdaptCompletedSnapshotRef = useRef<CurveAdaptSnap | null>(null);  // canvas before current in-progress stroke
  const curveAdaptSessionStrokesRef = useRef<{ x: number; y: number }[][]>([]); // completed stroke raw paths
  const curveAdaptCurrentStrokeRef = useRef<{ x: number; y: number }[]>([]);  // raw path for in-progress stroke
  // Image Stamp panel outside-click refs
  const stampPanelRef = useRef<HTMLDivElement>(null);
  const stampButtonRef = useRef<HTMLButtonElement>(null);
  const anchorCanvasRef = useRef<HTMLCanvasElement>(null);
  const anchorDraggingRef = useRef<'A' | 'B' | null>(null);
  const anchorEyedropperRef = useRef<boolean>(false);
  const [anchorEyedropperActive, setAnchorEyedropperActive] = useState(false);

  // Golden Ratio color interval thresholds (per pendulum + draw modes)
  const grPendulumThreshRef = useRef<number[]>([]);
  const grPendulumGradThreshRef = useRef<number[]>([]);
  const grDrawThreshRef = useRef<number>(50);
  const grDrawGradThreshRef = useRef<number>(50);





  // simplexNoise is imported from app6/canvasFilters

  // Apply noise filter to entire torus area
  const applyNoiseFilter = useCallback(() => {
    markRaster('Noise filter');
    if (noiseProcessingRef.current) { pendingNoiseRef.current = true; return; }
    noiseProcessingRef.current = true;
    const canvas = canvasRef.current;
    if (!canvas) { noiseProcessingRef.current = false; return; }
    const ctx = canvas.getContext("2d");
    if (!ctx) { noiseProcessingRef.current = false; return; }
    const offsetX = Math.round(torusOffsetRef.current.x);
    const offsetY = Math.round(torusOffsetRef.current.y);
    const imageData = ctx.getImageData(offsetX, offsetY, TORUS_SIZE, TORUS_HEIGHT);
    applyNoiseToImageData(imageData.data, TORUS_SIZE, TORUS_HEIGHT,
      Math.max(1, Math.round(noisePixelSize)), noisePercentage / 100,
      noiseClumping / 100, noiseOpacity, noiseFrequencyVariation);
    ctx.putImageData(imageData, offsetX, offsetY);
    scheduleEdgePowderRef.current();
    strokeBitmapNeedsRebuildRef.current = true;
    const exportCanvas = exportCanvasRef.current;
    if (exportCanvasSizedRef.current && exportCanvas) {
      const exportCtx = exportCanvas.getContext("2d");
      if (exportCtx) {
        const exportSize = TORUS_SIZE * exportMultiplier;
        const exportHeight = TORUS_HEIGHT * exportMultiplier;
        const exportImageData = exportCtx.getImageData(0, 0, exportSize, exportHeight);
        applyNoiseToImageData(exportImageData.data, exportSize, exportHeight,
          1, noisePercentage / 100, noiseClumping / 100, noiseOpacity, 0, exportMultiplier);
        exportCtx.putImageData(exportImageData, 0, 0);
      }
    }
    noiseProcessingRef.current = false;
    if (pendingNoiseRef.current) {
      pendingNoiseRef.current = false;
      setTimeout(() => applyNoiseFilter(), 50);
    }
  }, [noisePixelSize, noisePercentage, noiseOpacity, noiseFrequencyVariation, noiseClumping, exportMultiplier, TORUS_SIZE]);

  // Apply a single box-blur pass to the entire torus area
  const applyBlurFilter = useCallback(() => {
    markRaster('Blur filter');
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const offsetX = Math.round(torusOffsetRef.current.x);
    const offsetY = Math.round(torusOffsetRef.current.y);
    const imageData = ctx.getImageData(offsetX, offsetY, TORUS_SIZE, TORUS_HEIGHT);
    applyBlurToImageData(imageData.data, TORUS_SIZE, TORUS_HEIGHT);
    ctx.putImageData(imageData, offsetX, offsetY);
    scheduleEdgePowderRef.current();
    const exportCanvas = exportCanvasRef.current;
    if (exportCanvasSizedRef.current && exportCanvas) {
      const exportCtx = exportCanvas.getContext("2d");
      if (exportCtx) {
        const exportSize = TORUS_SIZE * exportMultiplier;
        const exportHeight = TORUS_HEIGHT * exportMultiplier;
        const exportImageData = exportCtx.getImageData(0, 0, exportSize, exportHeight);
        applyBlurToImageData(exportImageData.data, exportSize, exportHeight);
        exportCtx.putImageData(exportImageData, 0, 0);
      }
    }
  }, [TORUS_SIZE, exportMultiplier]);

  const applyInvertFilter = useCallback(() => {
    markRaster('Invert filter');
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const offsetX = Math.round(torusOffsetRef.current.x);
    const offsetY = Math.round(torusOffsetRef.current.y);
    const imageData = ctx.getImageData(offsetX, offsetY, TORUS_SIZE, TORUS_HEIGHT);
    applyInvertToImageData(imageData.data);
    ctx.putImageData(imageData, offsetX, offsetY);
    scheduleEdgePowderRef.current();
    hasDistortedRef.current = true;
    const exportCanvas = exportCanvasRef.current;
    if (exportCanvasSizedRef.current && exportCanvas) {
      const exportCtx = exportCanvas.getContext("2d");
      if (exportCtx) {
        const exportSize = TORUS_SIZE * exportMultiplier;
        const exportHeight = TORUS_HEIGHT * exportMultiplier;
        const exportImageData = exportCtx.getImageData(0, 0, exportSize, exportHeight);
        applyInvertToImageData(exportImageData.data);
        exportCtx.putImageData(exportImageData, 0, 0);
        hasDistortedRef.current = false;
      }
    }
  }, [TORUS_SIZE, exportMultiplier]);

  // Penumbra — disc-blur approximation of a non-point light source
  const applyPenumbraFilter = useCallback((sourceSize: number, distance: number) => {
    markRaster('Penumbra filter');
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const offsetX = Math.round(torusOffsetRef.current.x);
    const offsetY = Math.round(torusOffsetRef.current.y);
    const imageData = ctx.getImageData(offsetX, offsetY, TORUS_SIZE, TORUS_HEIGHT);
    applyPenumbraToImageData(imageData.data, TORUS_SIZE, TORUS_HEIGHT, sourceSize, distance);
    ctx.putImageData(imageData, offsetX, offsetY);
    scheduleEdgePowderRef.current();
    const exportCanvas = exportCanvasRef.current;
    if (exportCanvasSizedRef.current && exportCanvas) {
      const exportCtx = exportCanvas.getContext('2d');
      if (exportCtx) {
        const exportSize = TORUS_SIZE * exportMultiplier;
        const exportHeight = TORUS_HEIGHT * exportMultiplier;
        const exportImageData = exportCtx.getImageData(0, 0, exportSize, exportHeight);
        applyPenumbraToImageData(exportImageData.data, exportSize, exportHeight, sourceSize, distance);
        exportCtx.putImageData(exportImageData, 0, 0);
      }
    }
  }, [TORUS_SIZE, exportMultiplier]);

  // Canvas texture — interlaced GR noise + woven fiber + φ-spaced speckles
  const applyCanvasTexture = useCallback((
    waveShape: 'sine'|'square'|'zigzag', stripeWidthPx: number, waveFreq: number,
    waveAmplitude: number, angle: number, fiberFreq: number, fiberStrength: number,
    phiScale: number, phiDensity: number,
    whiteSpeckles: number, blackSpeckles: number, speckleSize: number,
    bandContrast: number, opacity: number
  ) => {
    markRaster('Canvas texture');
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const offsetX = Math.round(torusOffsetRef.current.x);
    const offsetY = Math.round(torusOffsetRef.current.y);
    const imageData = ctx.getImageData(offsetX, offsetY, TORUS_SIZE, TORUS_HEIGHT);
    applyInterlaceTextureToImageData(imageData.data, TORUS_SIZE, TORUS_HEIGHT,
      waveShape, stripeWidthPx, waveFreq, waveAmplitude, angle, fiberFreq, fiberStrength,
      phiScale, phiDensity, whiteSpeckles, blackSpeckles, speckleSize, bandContrast, opacity);
    ctx.putImageData(imageData, offsetX, offsetY);
    scheduleEdgePowderRef.current();
    const exportCanvas = exportCanvasRef.current;
    if (exportCanvasSizedRef.current && exportCanvas) {
      const exportCtx = exportCanvas.getContext('2d');
      if (exportCtx) {
        const exportSize = TORUS_SIZE * exportMultiplier;
        const exportHeight = TORUS_HEIGHT * exportMultiplier;
        const exportImageData = exportCtx.getImageData(0, 0, exportSize, exportHeight);
        applyInterlaceTextureToImageData(exportImageData.data, exportSize, exportHeight,
          waveShape, stripeWidthPx, waveFreq, waveAmplitude, angle, fiberFreq, fiberStrength,
          phiScale, phiDensity, whiteSpeckles, blackSpeckles, speckleSize, bandContrast, opacity);
        exportCtx.putImageData(exportImageData, 0, 0);
      }
    }
  }, [TORUS_SIZE, exportMultiplier]);

  // Sigmoid high-contrast — applied to luminance only (HSL), hue/saturation unchanged
  const applyContrastFilter = useCallback((strength: number, midpoint: number) => {
    markRaster('Contrast filter');
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const offsetX = Math.round(torusOffsetRef.current.x);
    const offsetY = Math.round(torusOffsetRef.current.y);
    const imageData = ctx.getImageData(offsetX, offsetY, TORUS_SIZE, TORUS_HEIGHT);
    applyContrastToImageData(imageData.data, strength, midpoint);
    ctx.putImageData(imageData, offsetX, offsetY);
    scheduleEdgePowderRef.current();
    const exportCanvas = exportCanvasRef.current;
    if (exportCanvasSizedRef.current && exportCanvas) {
      const exportCtx = exportCanvas.getContext("2d");
      if (exportCtx) {
        const exportSize = TORUS_SIZE * exportMultiplier;
        const exportHeight = TORUS_HEIGHT * exportMultiplier;
        const exportImageData = exportCtx.getImageData(0, 0, exportSize, exportHeight);
        applyContrastToImageData(exportImageData.data, strength, midpoint);
        exportCtx.putImageData(exportImageData, 0, 0);
      }
    }
  }, [TORUS_SIZE, exportMultiplier]);

  // Selective blur — tonal zone isolation with feathered boundaries
  const applySelectiveBlur = useCallback((
    tolerance: number, shadowStr: number, midStr: number, highlightStr: number,
    radius: number, sharp: boolean, glow: boolean
  ) => {
    markRaster('Selective blur');
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const offsetX = Math.round(torusOffsetRef.current.x);
    const offsetY = Math.round(torusOffsetRef.current.y);
    const imageData = ctx.getImageData(offsetX, offsetY, TORUS_SIZE, TORUS_HEIGHT);
    applySelectiveBlurToImageData(imageData.data, TORUS_SIZE, TORUS_HEIGHT,
      tolerance, shadowStr, midStr, highlightStr, radius, sharp, glow);
    ctx.putImageData(imageData, offsetX, offsetY);
    scheduleEdgePowderRef.current();
    const exportCanvas = exportCanvasRef.current;
    if (exportCanvasSizedRef.current && exportCanvas) {
      const exportCtx = exportCanvas.getContext("2d");
      if (exportCtx) {
        const exportSize = TORUS_SIZE * exportMultiplier;
        const exportHeight = TORUS_HEIGHT * exportMultiplier;
        const exportImageData = exportCtx.getImageData(0, 0, exportSize, exportHeight);
        applySelectiveBlurToImageData(exportImageData.data, exportSize, exportHeight,
          tolerance, shadowStr, midStr, highlightStr, radius,
          sharp, glow);
        exportCtx.putImageData(exportImageData, 0, 0);
      }
    }
  }, [TORUS_SIZE, exportMultiplier]);

  // Bloom — extract zone signal, blur it, add it back additively.
  // Bright/dark zones genuinely spread outward as a luminous halo into neighbouring pixels.
  const applyBloom = useCallback((
    color: string, tol: number, str: number, radius: number
  ) => {
    markRaster('Bloom');
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const offsetX = Math.round(torusOffsetRef.current.x);
    const offsetY = Math.round(torusOffsetRef.current.y);
    const imageData = ctx.getImageData(offsetX, offsetY, TORUS_SIZE, TORUS_HEIGHT);
    applyBloomToImageData(imageData.data, TORUS_SIZE, TORUS_HEIGHT, color, tol, str, radius);
    ctx.putImageData(imageData, offsetX, offsetY);
    scheduleEdgePowderRef.current();
    const exportCanvas = exportCanvasRef.current;
    if (exportCanvasSizedRef.current && exportCanvas) {
      const exportCtx = exportCanvas.getContext("2d");
      if (exportCtx) {
        const exportSize = TORUS_SIZE * exportMultiplier;
        const exportHeight = TORUS_HEIGHT * exportMultiplier;
        const exportImageData = exportCtx.getImageData(0, 0, exportSize, exportHeight);
        applyBloomToImageData(exportImageData.data, exportSize, exportHeight,
          color, tol, str, radius);
        exportCtx.putImageData(exportImageData, 0, 0);
      }
    }
  }, [TORUS_SIZE, exportMultiplier]);

  // Paint bucket — global select-by-color, only runs while frozen
  const applyBucketFill = useCallback((
    seedR: number, seedG: number, seedB: number,
    canvasX: number, canvasY: number
  ) => {
    markRaster('Bucket fill');
    const hexToRgb = (hex: string) => {
      const r = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
      return r
        ? { r: parseInt(r[1], 16), g: parseInt(r[2], 16), b: parseInt(r[3], 16) }
        : { r: 255, g: 255, b: 255 };
    };

    const fill = hexToRgb(bucketFillColor);
    const thresh = bucketTolerance;

    // Global mode — replace every pixel within tolerance regardless of connectivity
    const globalFill = (imageData: ImageData) => {
      const d = imageData.data;
      for (let i = 0; i < d.length; i += 4) {
        const dr = d[i]     - seedR;
        const dg = d[i + 1] - seedG;
        const db = d[i + 2] - seedB;
        if (Math.sqrt(dr * dr + dg * dg + db * db) <= thresh) {
          d[i]     = fill.r;
          d[i + 1] = fill.g;
          d[i + 2] = fill.b;
        }
      }
    };

    // Flood fill — BFS from click point, stops at colour boundaries
    const floodFill = (imageData: ImageData, W: number, H: number, startX: number, startY: number) => {
      if (startX < 0 || startX >= W || startY < 0 || startY >= H) return;
      const d = imageData.data;
      const visited = new Uint8Array(W * H);
      // Use an Int32Array as an efficient circular queue (avoids O(n²) from Array.shift)
      const queue = new Int32Array(W * H);
      let head = 0, tail = 0;
      const startPos = startY * W + startX;
      queue[tail++] = startPos;
      visited[startPos] = 1;

      while (head < tail) {
        const pos = queue[head++];
        const px = pos % W;
        const py = Math.floor(pos / W);
        const idx = pos * 4;
        d[idx]     = fill.r;
        d[idx + 1] = fill.g;
        d[idx + 2] = fill.b;

        // 4-connected neighbours
        const neighbours = [
          px > 0     ? pos - 1 : -1,
          px < W - 1 ? pos + 1 : -1,
          py > 0     ? pos - W : -1,
          py < H - 1 ? pos + W : -1,
        ];
        for (const nPos of neighbours) {
          if (nPos < 0 || visited[nPos]) continue;
          const nIdx = nPos * 4;
          const dr = d[nIdx]     - seedR;
          const dg = d[nIdx + 1] - seedG;
          const db = d[nIdx + 2] - seedB;
          if (Math.sqrt(dr * dr + dg * dg + db * db) <= thresh) {
            visited[nPos] = 1;
            queue[tail++] = nPos;
          }
        }
      }
    };

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const offsetX = Math.round(torusOffsetRef.current.x);
    const offsetY = Math.round(torusOffsetRef.current.y);
    const imageData = ctx.getImageData(offsetX, offsetY, TORUS_SIZE, TORUS_HEIGHT);

    if (bucketFillMode === "flood") {
      const tx = Math.round(canvasX - offsetX);
      const ty = Math.round(canvasY - offsetY);
      floodFill(imageData, TORUS_SIZE, TORUS_HEIGHT, tx, ty);
    } else {
      globalFill(imageData);
    }
    ctx.putImageData(imageData, offsetX, offsetY);
    scheduleEdgePowderRef.current();
    strokeBitmapNeedsRebuildRef.current = true;

    const exportCanvas = exportCanvasRef.current;
    if (exportCanvasSizedRef.current && exportCanvas) {
      const exportCtx = exportCanvas.getContext("2d");
      if (exportCtx) {
        const exportSize = TORUS_SIZE * exportMultiplier;
        const exportHeight = TORUS_HEIGHT * exportMultiplier;
        const exportImageData = exportCtx.getImageData(0, 0, exportSize, exportHeight);
        if (bucketFillMode === "flood") {
          const scale = exportMultiplier;
          const tx = Math.round((canvasX - offsetX) * scale);
          const ty = Math.round((canvasY - offsetY) * scale);
          floodFill(exportImageData, exportSize, exportHeight, tx, ty);
        } else {
          globalFill(exportImageData);
        }
        exportCtx.putImageData(exportImageData, 0, 0);
      }
    }
  }, [bucketFillColor, bucketTolerance, bucketFillMode, TORUS_SIZE, exportMultiplier]);

  // ── Undo / Redo helpers ──────────────────────────────────────────────────

  const captureSnapshot = useCallback((): CanvasSnapshot | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const ox = Math.round(torusOffsetRef.current.x);
    const oy = Math.round(torusOffsetRef.current.y);
    const displayData = ctx.getImageData(ox, oy, TORUS_SIZE, TORUS_HEIGHT).data.slice() as Uint8ClampedArray;
    const frameWidth = TORUS_SIZE, frameHeight = TORUS_HEIGHT;
    let exportData: Uint8ClampedArray | null = null;
    let exportSize = 0;
    const exportCanvas = exportCanvasRef.current;
    if (exportCanvasSizedRef.current && exportCanvas) {
      const exportCtx = exportCanvas.getContext("2d");
      if (exportCtx) {
        exportSize = exportCanvas.width;
        exportData = exportCtx.getImageData(0, 0, exportCanvas.width, exportCanvas.height).data.slice() as Uint8ClampedArray;
      }
    }
    // Vector record travels with the raster snapshot so canvas Undo/Redo keeps them in step.
    return { displayData, offsetX: ox, offsetY: oy, exportData, exportSize, frameWidth, frameHeight, vector: recorderRef.current?.document };
  }, [TORUS_SIZE, TORUS_HEIGHT, exportMultiplier]);

  // Frame-format changes are deferred: React must resize TORUS_SIZE/TORUS_HEIGHT before
  // pixels are placed. 'exact' = Undo/Redo restores the snapshot's own frame, pixels and
  // vector document together; 'center' = a user format change re-places the unscaled
  // original artwork centered in the new frame.
  const pendingFrameRestoreRef = useRef<{ mode: 'exact' | 'center'; snap: CanvasSnapshot } | null>(null);

  // Rebuild collision pixels from what is actually on the restored display canvas,
  // using the current frame stride (never the snapshot's possibly different stride).
  const rebuildCollisionFromCanvas = useCallback((fw: number, fh: number) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    const size = fw * fh;
    if (!collisionBitmapRef.current || collisionBitmapRef.current.length !== size) {
      collisionBitmapRef.current = new Uint8Array(size);
    } else {
      collisionBitmapRef.current.fill(0);
    }
    if (!ctx) return;
    const data = ctx.getImageData(Math.round(torusOffsetRef.current.x), Math.round(torusOffsetRef.current.y), fw, fh).data;
    const bitmap = collisionBitmapRef.current;
    const bg = bgColorRef.current.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
    const bgR = bg ? parseInt(bg[1], 16) : 0;
    const bgG = bg ? parseInt(bg[2], 16) : 0;
    const bgB = bg ? parseInt(bg[3], 16) : 0;
    for (let i = 0; i < size; i++) {
      const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2], a = data[i * 4 + 3];
      if (a > 10 && (Math.abs(r - bgR) > 10 || Math.abs(g - bgG) > 10 || Math.abs(b - bgB) > 10)) bitmap[i] = 1;
    }
  }, []);

  /** Paint snapshot pixels into the current frame. Equal dims: exact. Otherwise centered, unscaled, clipped. */
  const paintSnapshotPixels = useCallback((snap: CanvasSnapshot, fw: number, fh: number) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (ctx) {
      const sw = snap.frameWidth ?? 600, sh = snap.frameHeight ?? snap.displayData.length / 4 / sw;
      const id = new ImageData(new Uint8ClampedArray(snap.displayData), sw, sh);
      const ox = Math.round(torusOffsetRef.current.x), oy = Math.round(torusOffsetRef.current.y);
      if (sw === fw && sh === fh) {
        ctx.putImageData(id, ox, oy);
      } else {
        const dx = Math.round((fw - sw) / 2), dy = Math.round((fh - sh) / 2);
        const sx = Math.max(0, -dx), sy = Math.max(0, -dy);
        ctx.putImageData(id, ox + dx, oy + dy, sx, sy, Math.min(sw - sx, fw), Math.min(sh - sy, fh));
      }
    }
    const exportCanvas = exportCanvasRef.current;
    if (exportCanvasSizedRef.current && exportCanvas && snap.exportData && snap.exportSize > 0) {
      const exportCtx = exportCanvas.getContext("2d");
      if (exportCtx) {
        const ew = snap.exportSize, eh = snap.exportData.length / 4 / ew;
        const id = new ImageData(new Uint8ClampedArray(snap.exportData), ew, eh);
        if (ew === exportCanvas.width && eh === exportCanvas.height) {
          exportCtx.putImageData(id, 0, 0);
        } else {
          const dx = Math.round((exportCanvas.width - ew) / 2), dy = Math.round((exportCanvas.height - eh) / 2);
          const sx = Math.max(0, -dx), sy = Math.max(0, -dy);
          exportCtx.putImageData(id, dx, dy, sx, sy, Math.min(ew - sx, exportCanvas.width), Math.min(eh - sy, exportCanvas.height));
        }
      }
    }
  }, []);

  const resetMotionAfterRestore = useCallback(() => {
    strokeBitmapNeedsRebuildRef.current = false;
    ensoMotionRangesRef.current = {};
    ensoMotionPrevRef.current = {};
    ensoMotionBeforeRef.current = {};
    ensoMotionRawPrevRef.current = {};
    ensoMotionSpeedsRef.current = {};
    ensoMotionBeforeSpeedsRef.current = {};
    scheduleEdgePowderRef.current();
  }, []);

  const restoreSnapshot = useCallback((snap: CanvasSnapshot) => {
    const sw = snap.frameWidth ?? 600, sh = snap.frameHeight ?? snap.displayData.length / 4 / sw;
    if (sw !== TORUS_SIZE || sh !== TORUS_HEIGHT) {
      const target = (Object.keys(FRAME_FORMATS) as FrameFormat[])
        .find(k => FRAME_FORMATS[k].width === sw && FRAME_FORMATS[k].height === sh);
      if (target) {
        // Exact restore across a frame change: frame format, artwork and vector dims together.
        pendingFrameRestoreRef.current = { mode: 'exact', snap };
        setFrameFormat(target);
        return;
      }
      // Unknown legacy frame: fall through to centered, unscaled placement in this frame.
    }
    if (snap.vector) {
      try {
        recorderRef.current?.load(snap.vector);
        if (snap.vector.width !== TORUS_SIZE || snap.vector.height !== TORUS_HEIGHT) {
          recorderRef.current?.setFrame(TORUS_SIZE, TORUS_HEIGHT, 'center');
        }
        setLiveSimplifyRevision(value => value + 1);
      } catch (err) { setRecordError(err instanceof Error ? err.message : String(err)); }
    }
    paintSnapshotPixels(snap, TORUS_SIZE, TORUS_HEIGHT);
    rebuildCollisionFromCanvas(TORUS_SIZE, TORUS_HEIGHT);
    resetMotionAfterRestore();
  }, [TORUS_SIZE, TORUS_HEIGHT, paintSnapshotPixels, rebuildCollisionFromCanvas, resetMotionAfterRestore]);

  const saveSnapshot = useCallback(() => {
    const snap = captureSnapshot();
    if (!snap) return;
    undoStackRef.current.push(snap);
    if (undoStackRef.current.length > 10) undoStackRef.current.shift();
    redoStackRef.current = [];
    setCanUndo(true);
    setCanRedo(false);
  }, [captureSnapshot]);

  const performUndo = useCallback(() => {
    kolamAnimationRef.current = null;
    if (ensoStrokeRawRef.current !== null) {
      ensoStrokeRawRef.current = null;
      ensoStrokeConfigRef.current = null;
      ensoStrokeStartRef.current = null;
      strokeExportOpsRef.current = [];
      isDrawingRef.current = false;
      drawOverlay();
    }
    if (!undoStackRef.current.length) return;
    const currentSnap = captureSnapshot();
    if (currentSnap) {
      redoStackRef.current.push(currentSnap);
      if (redoStackRef.current.length > 10) redoStackRef.current.shift();
    }
    const snap = undoStackRef.current.pop()!;
    restoreSnapshot(snap);
    drawOverlay();
    setCanUndo(undoStackRef.current.length > 0);
    setCanRedo(true);
    setUndoFlash(true);
    if (undoFlashTimerRef.current) clearTimeout(undoFlashTimerRef.current);
    undoFlashTimerRef.current = setTimeout(() => setUndoFlash(false), 400);
  }, [captureSnapshot, restoreSnapshot]);

  useEffect(() => {
    if (ensoStrokeRawRef.current === null ||
        (isFrozen && drawMode && ensoBrushEnabled && brushShape === "Line")) return;
    ensoStrokeRawRef.current = null;
    ensoStrokeConfigRef.current = null;
    ensoStrokeStartRef.current = null;
    strokeExportOpsRef.current = [];
    isDrawingRef.current = false;
    drawOverlay();
  }, [isFrozen, drawMode, ensoBrushEnabled, brushShape]);

  // Triple-tap uses a "discard" undo — steps back without pushing to the redo stack.
  // This prevents the redo button from lighting up after the gesture, which confused
  // the user into thinking redo had fired instead of undo.
  const performUndoGesture = useCallback(() => {
    kolamAnimationRef.current = null;
    // Always flash so the user can see the gesture registered, even if stack is empty
    setUndoFlash(true);
    if (undoFlashTimerRef.current) clearTimeout(undoFlashTimerRef.current);
    undoFlashTimerRef.current = setTimeout(() => setUndoFlash(false), 400);
    if (!undoStackRef.current.length) return;
    const snap = undoStackRef.current.pop()!;
    restoreSnapshot(snap);
    setCanUndo(undoStackRef.current.length > 0);
    // Leave redo stack and canRedo untouched — gesture undo is a clean step-back
  }, [restoreSnapshot]);

  const performRedo = useCallback(() => {
    kolamAnimationRef.current = null;
    if (!redoStackRef.current.length) return;
    const currentSnap = captureSnapshot();
    if (currentSnap) {
      undoStackRef.current.push(currentSnap);
      if (undoStackRef.current.length > 10) undoStackRef.current.shift();
    }
    const snap = redoStackRef.current.pop()!;
    restoreSnapshot(snap);
    setCanRedo(redoStackRef.current.length > 0);
    setCanUndo(true);
  }, [captureSnapshot, restoreSnapshot]);

  const moveCapturedVectorVertex = useCallback((
    strokeId: string, pointIndex: number, x: number, y: number,
    influenceStart?: number, influenceEnd?: number,
  ) => {
    const recorder = recorderRef.current;
    if (!recorder) return;
    const result = moveVectorPoint(recorder.document, {
      strokeId, pointIndex, x, y, influenceStart, influenceEnd,
    }, 10);
    if (!result.moved) return;
    saveSnapshot();
    try {
      recorder.load(result.document);
      setLiveSimplifyRevision(value => value + 1);
    } catch (error) {
      setRecordError(error instanceof Error ? error.message : String(error));
    }
  }, [saveSnapshot]);

  // Re-stamp all session strokes with current slider values (called when sliders change mid-session)
  const replaySessionStrokes = useCallback(() => {
    if (!curveAdaptInSessionRef.current) return;
    const sessionSnap = curveAdaptSessionSnapshotRef.current;
    if (!sessionSnap) return;
    restoreSnapshot(sessionSnap);
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const offsetX = torusOffsetRef.current.x;
    const offsetY = torusOffsetRef.current.y;
    const normDist = Math.hypot(imageStampAnchorB.x - imageStampAnchorA.x, imageStampAnchorB.y - imageStampAnchorA.y);
    if (normDist <= 0.001) return;
    const aAngle = Math.atan2(imageStampAnchorB.y - imageStampAnchorA.y, imageStampAnchorB.x - imageStampAnchorA.x);

    const rdpFn = (p: {x:number;y:number}[], tol: number): {x:number;y:number}[] => {
      if (p.length < 3) return p;
      const s = p[0], e = p[p.length-1];
      const dx = e.x-s.x, dy = e.y-s.y, len = Math.hypot(dx, dy);
      let maxD = 0, idx = 0;
      for (let i = 1; i < p.length-1; i++) {
        const d = len > 0 ? Math.abs(dy*p[i].x - dx*p[i].y + e.x*s.y - e.y*s.x)/len : Math.hypot(p[i].x-s.x, p[i].y-s.y);
        if (d > maxD) { maxD = d; idx = i; }
      }
      if (maxD > tol) return [...rdpFn(p.slice(0, idx+1), tol).slice(0,-1), ...rdpFn(p.slice(idx), tol)];
      return [s, e];
    };

    const buildChain = (raw: {x:number;y:number}[]) => {
      let chain = rdpFn(raw, curveAdaptRdpTol);
      if (curveAdaptMinSeg > 0 && chain.length > 2) {
        const m = [chain[0]]; let last = chain[0];
        for (let i = 1; i < chain.length-1; i++) {
          if (Math.hypot(chain[i].x-last.x, chain[i].y-last.y) >= curveAdaptMinSeg) { m.push(chain[i]); last = chain[i]; }
        }
        m.push(chain[chain.length-1]); chain = m;
      }
      if (curveAdaptMaxSegLen > 0) {
        const sub: {x:number;y:number}[] = [chain[0]];
        for (let i = 1; i < chain.length; i++) {
          const sdx = chain[i].x-chain[i-1].x, sdy = chain[i].y-chain[i-1].y;
          const segD = Math.hypot(sdx, sdy);
          const steps = segD > curveAdaptMaxSegLen ? Math.ceil(segD/curveAdaptMaxSegLen) : 1;
          for (let ss = 1; ss <= steps; ss++) sub.push({ x: chain[i-1].x+sdx*ss/steps, y: chain[i-1].y+sdy*ss/steps });
        }
        chain = sub;
      }
      return chain;
    };

    const stampChain = (abPath: {x:number;y:number}[]) => {
      for (let si = 0; si < abPath.length-1; si++) {
        let sdx = abPath[si+1].x-abPath[si].x, sdy = abPath[si+1].y-abPath[si].y;
        if (sdx > TORUS_SIZE/2) sdx -= TORUS_SIZE; if (sdx < -TORUS_SIZE/2) sdx += TORUS_SIZE;
        if (sdy > TORUS_HEIGHT/2) sdy -= TORUS_HEIGHT; if (sdy < -TORUS_HEIGHT/2) sdy += TORUS_HEIGHT;
        const segLen = Math.hypot(sdx, sdy);
        if (segLen < 0.5) continue;
        const stampDiam = segLen / normDist;
        const stampAngle = Math.atan2(sdy, sdx) - aAngle;
        const stampX = ((abPath[si].x % TORUS_SIZE) + TORUS_SIZE) % TORUS_SIZE;
        const stampY = ((abPath[si].y % TORUS_HEIGHT) + TORUS_HEIGHT) % TORUS_HEIGHT;
        const mipmap = selectImageMipmap(imageStampMipmapsRef.current, stampDiam);
        for (const { dx: gx, dy: gy } of getGhostOffsets(stampX, stampY, stampDiam / 2, TORUS_SIZE, TORUS_HEIGHT)) {
          ctx.save();
          applyDrawCtx(ctx, null, blendMode, lineOpacity * fineOpacity);
          ctx.translate(offsetX + stampX + gx, offsetY + stampY + gy);
          ctx.rotate(stampAngle);
          ctx.drawImage(mipmap, -imageStampAnchorA.x * stampDiam, -imageStampAnchorA.y * stampDiam, stampDiam, stampDiam);
          ctx.restore();
        }
      }
    };

    for (const raw of curveAdaptSessionStrokesRef.current) {
      if (raw.length >= 2) stampChain(buildChain(raw));
    }
    // Also stamp the current in-progress stroke (if drawing is paused mid-stroke)
    const currentRaw = curveAdaptCurrentStrokeRef.current;
    if (currentRaw.length >= 2) stampChain(buildChain(currentRaw));
    // Update completed snapshot so next pen-down captures the new state
    const newSnap = captureSnapshot();
    if (newSnap) curveAdaptCompletedSnapshotRef.current = newSnap;
  }, [restoreSnapshot, captureSnapshot, imageStampAnchorA, imageStampAnchorB, lineOpacity,
      curveAdaptRdpTol, curveAdaptMinSeg, curveAdaptMaxSegLen]);

  // Redraw all session strokes when Curve Adapt sliders change
  useEffect(() => {
    replaySessionStrokes();
  }, [curveAdaptRdpTol, curveAdaptMinSeg, curveAdaptMaxSegLen]);

  // Helper: draw V-shaped arrow at position pointing in direction
  const drawArrow = useCallback((
    ctx: CanvasRenderingContext2D,
    x: number, y: number,
    angle: number,
    size: number,
    color: string,
    offsetX: number, offsetY: number
  ) => drawArrowPure(ctx, x, y, angle, size, color, offsetX, offsetY, TORUS_SIZE, effectiveLineCap, TORUS_HEIGHT),
  [TORUS_SIZE, effectiveLineCap]);

  // Sync coupledPhysics state → ref so animation loop can read it without stale closure
  useEffect(() => { coupledPhysicsRef.current = coupledPhysics; }, [coupledPhysics]);
  // Sync bezierMode state → ref so overlay drawing can read it without stale closure
  useEffect(() => { bezierModeRef.current = bezierMode; }, [bezierMode]);


  // Derivatives for Runge-Kutta integration — true coupled N-pendulum (Lagrangian)
  // Solves  M·α = F  where:
  //   M[i][j] = (N - max(i,j)) · L[i] · L[j] · cos(θ[i] - θ[j])
  //   F[i]    = -g·(N-i)·L[i]·sin(θ[i]) - Σ_{j≠i} (N-max(i,j))·L[i]·L[j]·ω[j]²·sin(θ[i]-θ[j])


  // Physics step — picks derivative function from ref to avoid stale closures
  const step = useCallback((dt: number = 0.02) => {
    const lengths = pendulums.map(p => p.length);
    
    // If dragging pendulum #1, preserve its manually-set angle
    const savedAngle0 = anglesRef.current[0];
    const savedVelocity0 = velocitiesRef.current[0];
    
    const derivFn = coupledPhysicsRef.current ? derivativesCoupled : derivatives;
    const state = anglesRef.current.concat(velocitiesRef.current);
    const newState = rk4Step(state, dt, lengths, gravity, derivFn);

    anglesRef.current = newState.slice(0, lengths.length);
    velocitiesRef.current = newState.slice(lengths.length);
    
    // When dragging, keep pendulum #1 at the manually-set position
    if (isDraggingRef.current) {
      anglesRef.current[0] = savedAngle0;
      velocitiesRef.current[0] = savedVelocity0;
    }
  }, [pendulums, gravity, derivatives, derivativesCoupled]);

  // Helper: snap coordinate to pixel grid when AA is off
  const snapCoord = useCallback((val: number): number => snapCoordPure(val, antiAliasing), [antiAliasing]);

  // Helper: draw a line segment with proper torus wrapping (seamless tiling)
  const drawTorusLine = useCallback((
    ctx: CanvasRenderingContext2D,
    x1: number, y1: number,
    x2: number, y2: number,
    offsetX: number, offsetY: number
  ) => {
    const source = recordSourceRef.current ?? (isAutoDrawingRef.current ? 'auto' : 'manual');
    const simpleVectorStyle = conwayVectorPenEnabled && brushShape === 'Line' && connectTrails &&
      !imageStampEnabled && !distortDrawModeRef.current && ensoStrokeRawRef.current === null &&
      !ensoTrailBrushEnabled && !dashEnabled && !jitterDistance && !useCollision &&
      !drawOnTopRef.current && !showArrows && blendMode === 'source-over' && !rakeEnabledRef.current;
    const isPointerSource = source === 'manual' && isDrawingRef.current;
    const isRecordedVectorSource = source !== 'manual' && source !== 'live-pointer-master' &&
      isLiveSimplificationSource(source);
    const eligibleForLiveLayer = ctx.canvas === canvasRef.current && simpleVectorStyle &&
      (isPointerSource || isRecordedVectorSource);
    const layerCtx = eligibleForLiveLayer
      ? liveSimplificationCanvasRef.current?.getContext('2d')
      : null;
    const targetCanvas = resolveLiveSimplificationTarget(
      ctx.canvas,
      layerCtx?.canvas ?? null,
      eligibleForLiveLayer,
      source === 'manual' ? liveSimplifyStrokeRef.current : conwayVectorPenEnabled,
    );
    const useLiveSimplificationLayer = targetCanvas !== ctx.canvas && !!layerCtx;
    const targetCtx = useLiveSimplificationLayer ? layerCtx! : ctx;
    if (layerCtx) {
      const mainCanvas = canvasRef.current;
      if (mainCanvas && layerCtx.canvas.width !== mainCanvas.width) {
        layerCtx.canvas.width = mainCanvas.width;
      }
      if (mainCanvas && layerCtx.canvas.height !== mainCanvas.height) {
        layerCtx.canvas.height = mainCanvas.height;
      }
      layerCtx.strokeStyle = ctx.strokeStyle;
      layerCtx.lineWidth = ctx.lineWidth;
      layerCtx.globalAlpha = ctx.globalAlpha;
      layerCtx.globalCompositeOperation = ctx.globalCompositeOperation;
      layerCtx.lineCap = ctx.lineCap;
      layerCtx.lineJoin = ctx.lineJoin;
      layerCtx.lineDashOffset = ctx.lineDashOffset;
      layerCtx.setLineDash(ctx.getLineDash());
    }
    drawTorusLinePure(targetCtx, x1, y1, x2, y2, offsetX, offsetY, TORUS_SIZE, antiAliasing,
      collisionLayerMode && collisionCanvasSizedRef.current ? collisionCanvasRef.current : null, TORUS_HEIGHT);
    // Record the structural centerline only for the visible artwork canvas.
    if (ctx.canvas === canvasRef.current) {
      const style = { color: typeof ctx.strokeStyle === 'string' ? ctx.strokeStyle : '#ffffff',
        width: ctx.lineWidth, opacity: ctx.globalAlpha, blendMode: ctx.globalCompositeOperation };
      // The complete pointer master is recorded once at pen-up. Recording the
      // currently simplified display segments here would permanently discard
      // the source detail needed by the live slider and LTCC transfer.
      const recordedAtPenUp = source === 'manual' && conwayVectorPenEnabled &&
        !imageStampEnabled && !distortDrawModeRef.current && ensoStrokeRawRef.current === null;
      if (!recordedAtPenUp && (!useLiveSimplificationLayer || source !== 'manual')) {
        safeRecord(r => r.recordLine(source, { x: x1, y: y1 }, { x: x2, y: y2 }, style));
      }
    }
  },
  [TORUS_SIZE, TORUS_HEIGHT, antiAliasing, collisionLayerMode, safeRecord, brushShape,
    connectTrails, imageStampEnabled, conwayVectorPenEnabled, ensoTrailBrushEnabled,
    dashEnabled, jitterDistance, useCollision, showArrows, blendMode]);
  const drawTorusLineGravity = useCallback((
    ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, offsetX: number, offsetY: number,
    source?: string,
  ) => {
    const previous = recordSourceRef.current;
    // Each moon keeps its own structural stroke identity (gravity-<moonId>).
    recordSourceRef.current = source ?? 'gravity';
    try { drawTorusLine(ctx, x1, y1, x2, y2, offsetX, offsetY); } finally { recordSourceRef.current = previous; }
  }, [drawTorusLine]);

  // Helper: draw an arc with proper torus wrapping (seamless tiling)
  const drawTorusArc = useCallback((
    ctx: CanvasRenderingContext2D,
    centerX: number, centerY: number,
    radius: number,
    startAngle: number, endAngle: number,
    offsetX: number, offsetY: number
  ) => {
    drawTorusArcPure(ctx, centerX, centerY, radius, startAngle, endAngle, offsetX, offsetY,
      TORUS_SIZE, antiAliasing,
      collisionLayerMode && collisionCanvasSizedRef.current ? collisionCanvasRef.current : null, TORUS_HEIGHT);
    if (ctx.canvas !== canvasRef.current || !(radius > 0)) return;
    // Arc sampled so the chord deviation from the true circle is <= 0.1 px.
    const sweep = endAngle - startAngle;
    const maxStep = 2 * Math.acos(Math.max(-1, 1 - 0.1 / radius));
    const n = Math.max(1, Math.min(4096, Math.ceil(Math.abs(sweep) / Math.max(1e-4, maxStep))));
    const source = recordSourceRef.current ?? (isAutoDrawingRef.current ? 'auto' : 'manual');
    const style = { color: typeof ctx.strokeStyle === 'string' ? ctx.strokeStyle : '#ffffff',
      width: ctx.lineWidth, opacity: ctx.globalAlpha, blendMode: ctx.globalCompositeOperation };
    safeRecord(r => {
      let prev = { x: centerX + radius * Math.cos(startAngle), y: centerY + radius * Math.sin(startAngle) };
      for (let k = 1; k <= n; k++) {
        const a = startAngle + (sweep * k) / n;
        const next = { x: centerX + radius * Math.cos(a), y: centerY + radius * Math.sin(a) };
        r.recordLine(source, prev, next, style); prev = next;
      }
    });
  },
  [TORUS_SIZE, TORUS_HEIGHT, antiAliasing, collisionLayerMode, safeRecord]);
  
  // Helper: draw arc to export canvas (scaled, with torus wrapping)
  const drawExportTorusArc = useCallback((
    ctx: CanvasRenderingContext2D,
    centerX: number, centerY: number,
    radius: number,
    startAngle: number, endAngle: number,
    scale: number,
    torusSize: number,
    torusHeight: number = torusSize
  ) => drawExportTorusArcPure(ctx, centerX, centerY, radius, startAngle, endAngle, scale, torusSize, antiAliasing, torusHeight),
  [antiAliasing]);

  // Helper: draw torus line to export canvas (scaled)
  const drawExportTorusLine = useCallback((
    ctx: CanvasRenderingContext2D,
    x1: number, y1: number,
    x2: number, y2: number,
    scale: number,
    torusSize: number,
    torusHeight: number = torusSize
  ) => drawExportTorusLinePure(ctx, x1, y1, x2, y2, scale, torusSize, antiAliasing, torusHeight),
  [antiAliasing]);

  const drawKolamPattern = useCallback((
    model: KolamModel,
    options: KolamPaintOptions,
    replaceCanvas = false,
  ) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const exportCanvas = exportCanvasRef.current;
    const exportScale = exportMultiplier;
    const exportSize = TORUS_SIZE * exportScale;
    const exportHeight = TORUS_HEIGHT * exportScale;
    const exportCtx =
      exportCanvasSizedRef.current && exportCanvas.width === exportSize
        ? exportCanvas.getContext("2d")
        : null;
    const { grid } = model;
    const toroidal = model.config.boundary === "toroidal";
    // Toroidal kolam grids fill each period exactly; bounded grids keep a uniform
    // scale (no stretching) and are centered in the rectangular frame.
    const scaleX = toroidal ? TORUS_SIZE / grid.W : Math.min(TORUS_SIZE / grid.W, TORUS_HEIGHT / grid.H);
    const scaleY = toroidal ? TORUS_HEIGHT / grid.H : scaleX;
    const originX = (TORUS_SIZE - grid.W * scaleX) / 2;
    const originY = (TORUS_HEIGHT - grid.H * scaleY) / 2;
    const offsetX = torusOffsetRef.current.x;
    const offsetY = torusOffsetRef.current.y;
    const unit = Math.min(scaleX, scaleY);
    const renderedWidth = options.lineWidth ?? lineWidth;
    const ensoKolamMode = options.ensoBrush && brushShape === "Line";
    const pixelRhythm = alternatingColors || tertiaryColors || colorGradation || dashEnabled ||
      brushShape !== "Line" || showArrows;
    const localWidth = Math.max(0.07, renderedWidth) / unit;
    const dotRadius = Math.max(0.25, options.dotSize) / unit;
    const paths = model.loops.map((sourceLoop) => {
      const geometrySections = kolamLoopSections(
        sourceLoop,
        options.roundness,
        toroidal,
        grid.W,
        grid.H,
        scaleX,
        scaleY,
      );
      const straightScores = kolamStraightRunScores(geometrySections, TORUS_SIZE * 0.18);
      const loop = jitterDistance
        ? jitterKolamLoop(
            sourceLoop,
            jitterDistanceMin,
            jitterDistanceMax,
            model.config.seed,
            toroidal,
            grid.W,
            grid.H,
            scaleX,
            scaleY,
          )
        : sourceLoop;
      const renderSections = jitterDistance
        ? kolamLoopSections(loop, options.roundness, toroidal, grid.W, grid.H, scaleX, scaleY)
        : geometrySections;
      // Keep the non-Enso fragment path exactly as before; Enso alone requires
      // bounded screen-space fragments even when no other pixel rhythm is active.
      const fragments = ensoKolamMode
        ? kolamPaintFragments(renderSections, scaleX, scaleY, 1.5)
        : pixelRhythm || velocityWidth || speedBrightness
        ? kolamPaintFragments(renderSections, scaleX, scaleY)
        : renderSections.map((section, sourceIndex) => ({ ...section, sourceIndex }));
      const smoothGrades = kolamSmoothGrades(fragments, straightScores);
      return {
        loop,
        bridges: options.weave ? kolamOverpasses(sourceLoop, renderSections, options.weaveSwapped) : [],
        sections: fragments.map((section, index) => ({
          ...section,
          path: new Path2D(section.d),
          straightScore: smoothGrades[index] ?? 0,
          sectionIndex: section.sourceIndex,
        })),
      };
    });
    const visibleTrailColors = pendulums.filter((item) => item.showTrail).map((item) => item.color);
    const loopPalette = visibleTrailColors.length
      ? visibleTrailColors
      : pendulums.map((item) => item.color);
    let drawnLoops = 0;
    const weavePasses: Array<(target: CanvasRenderingContext2D, isExport: boolean) => void> = [];

    saveSnapshot();
    if (replaceCanvas) clearCanvasRef.current();
    kolamAnimationRef.current = null;
    // Structural Kolam geometry: each loop's section curves are sampled through the
    // browser's exact SVG path math at <= 0.5 px spacing (chord error well under 0.1 px
    // for kolam radii). Centerlines only; bristles/fragments are never recorded.
    {
      const sampler = document.createElementNS("http://www.w3.org/2000/svg", "path");
      const step = 0.5 / Math.max(scaleX, scaleY, 1e-6);
      const kolamColor = globalColorActiveRef.current ? globalColorRef.current : pendulums[0]?.color ?? "#f5f5f5";
      const strokesIn = paths.flatMap((pathData, loopIndex) => {
        const d = pathData.sections.map((section) => section.d).join(" ");
        if (!d.trim()) return [];
        sampler.setAttribute("d", d);
        let total = 0;
        try { total = sampler.getTotalLength(); } catch { return []; }
        if (!(total > 0)) return [];
        const n = Math.min(20000, Math.ceil(total / step));
        const points: DrawingPoint[] = [];
        for (let k = 0; k <= n; k++) {
          const q = sampler.getPointAtLength((total * k) / n);
          points.push({ x: originX + q.x * scaleX, y: originY + q.y * scaleY });
        }
        return [{ source: `kolam-${loopIndex}`, color: kolamColor, width: renderedWidth, opacity: 1, points }];
      });
      safeRecord((recorder) => { recorder.finishStroke(); strokesIn.forEach((input) => recorder.recordStroke(input)); });
    }

    const drawOneLoop = (loopIndex: number) => {
      const pathData = paths[loopIndex];
      const loop = pathData?.loop;
      const sections = pathData?.sections;
      if (!loop || !sections?.length) return;
      const appBaseColor = globalColorActiveRef.current
        ? globalColorRef.current
        : pendulums[0]?.color ?? "#f5f5f5";
      let loopBaseColor = appBaseColor;

      if (options.customLoopColors) {
        loopBaseColor =
          pendulums[loopIndex % Math.max(1, pendulums.length)]?.color ?? appBaseColor;
      } else if (randomTrailColor && !globalColorActiveRef.current && loopPalette.length > 0) {
        const paletteIndex = Math.abs(model.config.seed + loopIndex * 7919) % loopPalette.length;
        loopBaseColor = loopPalette[paletteIndex] ?? appBaseColor;
      }

      let colorDistance = 0;
      let colorFlipped = false;
      let colorThreshold = grColorEnabled
        ? pickGRInterval(grColorScale, grColorSpread)
        : Math.max(1, alternatePixels);
      let gradientDistance = 0;
      let dashDistance = 0;
      let dashPenDown = true;
      let stampDistance = 0;
      let arrowDistance = 0;
      let dashOnThreshold =
        dashGREnabled ? pickGRInterval(grColorScale, grColorSpread) : dashOnLength;
      let dashOffThreshold =
        dashGREnabled ? pickGRInterval(grColorScale, grColorSpread) : dashOffLength;
      const styledSections = sections.map(({
        path,
        d,
        length,
        straightScore,
        sectionIndex,
        midX,
        midY,
        angle,
      }) => {
        let color = loopBaseColor;
        if (!options.customLoopColors) {
          if (colorGradation) {
            gradientDistance += length;
            const fullCycle = Math.max(1, gradationDistance) * 2;
            const position = gradientDistance % fullCycle;
            const progress =
              position < gradationDistance
                ? position / Math.max(1, gradationDistance)
                : 1 - (position - gradationDistance) / Math.max(1, gradationDistance);
            color = interpolateColor(gradationColorA, gradationColorB, progress);
          }
          if (alternatingColors || tertiaryColors) {
            if (colorFlipped) {
              color = tertiaryColors
                ? getTertiaryColor(color, tertiaryDegrees)
                : getComplementaryColor(color);
            }
            colorDistance += length;
            while (colorDistance >= Math.max(1, colorThreshold)) {
              colorDistance -= Math.max(1, colorThreshold);
              colorFlipped = !colorFlipped;
              if (grColorEnabled) colorThreshold = pickGRInterval(grColorScale, grColorSpread);
            }
          }
        }

        if (speedBrightness) {
          color = adjustColorBrightness(color, straightScore, brightnessOffset);
        }

        let sectionWidthPx = renderedWidth;
        if (velocityWidth) {
          const minWidth = Math.min(velocityWidthMin, velocityWidthMax);
          const maxWidth = Math.max(velocityWidthMin, velocityWidthMax);
          sectionWidthPx = velocityWidthReverse
            ? minWidth + straightScore * (maxWidth - minWidth)
            : maxWidth - straightScore * (maxWidth - minWidth);
        }
        if (jitterSize) {
          const minSize = Math.min(jitterSizeMin, jitterSizeMax);
          const maxSize = Math.max(jitterSizeMin, jitterSizeMax);
          const widthJitter = kolamStableRandom(
            model.config.seed,
            loopIndex,
            sectionIndex,
            0x9e3779b9,
          );
          sectionWidthPx =
            minSize + widthJitter * (maxSize - minSize);
        }

        let drawSection = true;
        if (dashEnabled) {
          drawSection = dashPenDown;
          dashDistance += length;
          while (dashDistance >= Math.max(1, dashPenDown ? dashOnThreshold : dashOffThreshold)) {
            dashDistance -= Math.max(1, dashPenDown ? dashOnThreshold : dashOffThreshold);
            dashPenDown = !dashPenDown;
            if (dashGREnabled) {
              if (dashPenDown) {
                dashOnThreshold = pickGRInterval(grColorScale, grColorSpread);
              } else {
                dashOffThreshold = pickGRInterval(grColorScale, grColorSpread);
              }
            }
          }
        }
        stampDistance += length;
        const drawStamp = brushShape !== "Line" && stampDistance >= Math.max(1, stampSpacing);
        if (drawStamp) stampDistance %= Math.max(1, stampSpacing);
        arrowDistance += length;
        const drawArrow = showArrows && arrowDistance >= Math.max(1, arrowSpacing);
        if (drawArrow) arrowDistance %= Math.max(1, arrowSpacing);
        return {
          path,
          d,
          strokePath: undefined as Path2D | undefined,
          color,
          drawSection,
          straightScore,
          widthPx: sectionWidthPx,
          drawStamp,
          drawArrow,
          midX,
          midY,
          angle,
          sectionIndex,
        };
      });
      const styledSectionsByIndex = ensoKolamMode
        ? styledSections.reduce((groups, section) => {
            const group = groups.get(section.sectionIndex) ?? [];
            group.push(section);
            groups.set(section.sectionIndex, group);
            return groups;
          }, new Map<number, typeof styledSections>())
        : null;
      const ensoSegments: KolamEnsoSegment[] = ensoKolamMode
        ? sections.map((section, index) => ({
            ...section,
            straightScore: styledSections[index].straightScore,
            widthPx: styledSections[index].widthPx,
          }))
        : [];
      const ensoBrushSettings: KolamEnsoBrushSettings = {
        color: loopBaseColor,
        opacity: 1,
        dryBrush: ensoDryBrush / 100,
        velocityResponse: ensoVelocityResponse,
        seed: model.config.seed + loopIndex,
        bristleSpread: ensoBristleSpread,
        bristleOpacityVariation: ensoBristleOpacityVariation / 100,
        bristleDiameter: ensoBristleDiameter,
        bristleCount: ensoBristleCount,
        outerBristlesThin: ensoOuterBristlesThin,
        palette: ensoPalette,
        secondaryColor: ensoSecondaryColor,
        inkDepletion: ensoInkDepletion,
        opacityFade: ensoOpacityFade / 100,
      };
      const ensoStroke = ensoKolamMode
        ? buildKolamEnsoStroke(
            ensoSegments,
            ensoBrushSettings,
            { originX, originY, scaleX, scaleY },
            {
              alternatingColors: options.customLoopColors ? false : alternatingColors,
              alternatePixels,
              grColorEnabled,
              grColorScale,
              grColorSpread,
              tertiaryColors: options.customLoopColors ? false : tertiaryColors,
              tertiaryDegrees,
              colorGradation: options.customLoopColors ? false : colorGradation,
              gradationColorA,
              gradationColorB,
              gradationDistance,
              speedBrightness,
              brightnessOffset,
              dashEnabled,
              dashOnLength,
              dashOffLength,
              dashGREnabled,
              rakeEnabled: rakeEnabledRef.current,
              rakeNodes: rakeNodesRef.current,
              rakeSpacing: rakeSpacingRef.current,
              showArrows,
              arrowSpacing,
              arrowSize,
              invert: blendMode === "invert",
              randomColors: randomTrailColor && !globalColorActiveRef.current && !options.customLoopColors
                ? loopPalette
                : undefined,
            },
          )
        : null;
      const renderEnsoLayer = (isExport: boolean) => {
        const layerRef = isExport ? kolamEnsoExportLayerRef : kolamEnsoLayerRef;
        const layerScale = isExport ? exportScale : 1;
        const size = Math.max(1, Math.round(TORUS_SIZE * layerScale));
        const sizeH = Math.max(1, Math.round(TORUS_HEIGHT * layerScale));
        let layer = layerRef.current;
        if (!layer) {
          layer = document.createElement("canvas");
          layerRef.current = layer;
        }
        if (layer.width !== size || layer.height !== sizeH) {
          layer.width = size;
          layer.height = sizeH;
        }
        const layerCtx = layer.getContext("2d");
        if (!layerCtx || !ensoStroke) return null;
        layerCtx.setTransform(1, 0, 0, 1, 0, 0);
        layerCtx.globalCompositeOperation = "source-over";
        layerCtx.globalAlpha = 1;
        layerCtx.clearRect(0, 0, size, size);
        drawEnsoBrush(layerCtx, ensoStroke, TORUS_DIMS, layerScale, 0, 0, lineCap);
        return layer;
      };
      const ensoScreenLayer = ensoStroke ? renderEnsoLayer(false) : null;
      const ensoExportLayer = ensoStroke && exportCtx ? renderEnsoLayer(true) : null;
      const compositeEnsoLayer = (
        target: CanvasRenderingContext2D,
        isExport: boolean,
        layer: HTMLCanvasElement,
      ) => {
        const ox = isExport ? 0 : offsetX;
        const oy = isExport ? 0 : offsetY;
        const size = isExport ? exportSize : TORUS_SIZE;
        const sizeH = isExport ? exportHeight : TORUS_HEIGHT;
        target.save();
        target.beginPath();
        target.rect(ox, oy, size, sizeH);
        target.clip();
        target.drawImage(layer, ox, oy);
        target.restore();
      };
      const maxWidthPx = Math.max(renderedWidth, velocityWidth ? velocityWidthMax : 0,
        jitterSize ? jitterSizeMax : 0);
      const rakeExtentPx = ensoStroke?.paintStyle?.rakeEnabled
        ? Math.max(0, ((ensoStroke.paintStyle.rakeNodes ?? 1) - 1) *
          (ensoStroke.paintStyle.rakeSpacing ?? 0) / 2)
        : 0;
      const crossingRadiusPx = (bridge: (typeof pathData.bridges)[number]) =>
        Math.min(
          bridge.length * 0.48,
          Math.max(maxWidthPx * 0.85, ensoBristleDiameter * ensoBristleSpread / 2) +
            rakeExtentPx + options.weaveOutline * 2 + 2,
        );
      // Join same-style fragments into continuous cubic paths. Stroking each subpixel
      // fragment separately creates antialias seams even when its neighbor is identical.
      let runStart = -1;
      let runCommands = "";
      const finishRun = () => {
        if (runStart >= 0) styledSections[runStart].strokePath = new Path2D(runCommands);
        runStart = -1;
      };
      for (let index = 0; index < styledSections.length; index++) {
        const section = styledSections[index];
        if (!section.drawSection) { finishRun(); continue; }
        const first = runStart >= 0 ? styledSections[runStart] : undefined;
        if (!first || first.color !== section.color || first.widthPx !== section.widthPx) {
          finishRun();
          runStart = index;
          runCommands = section.d;
        } else {
          runCommands += section.d.slice(section.d.search(/[LC]/));
        }
      }
      finishRun();

      ctx.save();
      exportCtx?.save();
      applyDrawCtx(ctx, exportCtx, blendMode, lineOpacity * fineOpacity);
      const drawInto = (
        target: CanvasRenderingContext2D,
        isExport: boolean,
        weavePass = false,
        ensoPass?: "outline" | "overlays",
      ) => {
        target.save();
        if (isExport) target.scale(exportScale, exportScale);
        const ox = isExport ? 0 : offsetX;
        const oy = isExport ? 0 : offsetY;
        target.beginPath();
        target.rect(ox, oy, TORUS_SIZE, TORUS_HEIGHT);
        target.clip();
        target.translate(ox + originX, oy + originY);
        target.scale(scaleX, scaleY);
        target.lineWidth = localWidth;
        // Round caps on every tiny color fragment would paint over adjacent colors/gaps.
        target.lineCap = pixelRhythm ? "butt" : lineCap;
        target.lineJoin = "round";
        target.fillStyle = loopBaseColor;

        const extents = loop.reduce(
          (bounds, point) => ({
            minX: Math.min(bounds.minX, point.x),
            maxX: Math.max(bounds.maxX, point.x),
            minY: Math.min(bounds.minY, point.y),
            maxY: Math.max(bounds.maxY, point.y),
          }),
          { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity },
        );
        const padding = Math.max(renderedWidth, velocityWidth ? velocityWidthMax : 0,
          jitterSize ? jitterSizeMax : 0, showArrows ? arrowSize : 0) / unit +
          (options.weave ? options.weaveOutline * 2 / unit : 0);
        const minTileX = toroidal ? Math.ceil((-extents.maxX - padding) / grid.W) : 0;
        const maxTileX = toroidal ? Math.floor((grid.W - extents.minX + padding) / grid.W) : 0;
        const minTileY = toroidal ? Math.ceil((-extents.maxY - padding) / grid.H) : 0;
        const maxTileY = toroidal ? Math.floor((grid.H - extents.minY + padding) / grid.H) : 0;

        for (let tileX = minTileX; tileX <= maxTileX; tileX++) {
          for (let tileY = minTileY; tileY <= maxTileY; tileY++) {
            target.save();
            target.translate(tileX * grid.W, tileY * grid.H);
            if (weavePass) {
              drawKolamOverpasses(target, pathData.bridges, styledSections, unit,
                options.weaveOutline, options.weaveOutlineColor,
                Math.max(renderedWidth, velocityWidth ? velocityWidthMax : 0, jitterSize ? jitterSizeMax : 0),
                options.texture ? options.textureStrength : 0);
              target.restore();
              continue;
            }
            if (ensoPass === "outline") {
              if (options.weave && brushShape === "Line") {
                drawKolamOutline(target, styledSections, unit, options.weaveOutline, options.weaveOutlineColor);
              }
              target.restore();
              continue;
            }
            if (ensoPass === "overlays") {
              for (const section of styledSections) {
                if (!section.drawSection) continue;
                const texturePath = section.strokePath;
                if (options.texture && options.textureStrength > 0 && texturePath) {
                  target.save();
                  target.globalAlpha *= Math.min(0.7, options.textureStrength / 100 * 0.7);
                  target.lineWidth = Math.max(0.4, section.widthPx / unit * 0.62);
                  target.setLineDash([0.5 / unit, 1.2 / unit]);
                  target.stroke(texturePath);
                  target.restore();
                }
              }
              if (options.showDots && loopIndex === 0) {
                target.fillStyle = appBaseColor;
                target.beginPath();
                for (let cell = 0; cell < grid.cells.length; cell++) {
                  if (!grid.cells[cell]) continue;
                  const x = (cell % grid.cw) * 2 + 1;
                  const y = Math.floor(cell / grid.cw) * 2 + 1;
                  target.moveTo(x + dotRadius, y);
                  target.arc(x, y, dotRadius, 0, Math.PI * 2);
                }
                target.fill();
              }
              target.restore();
              continue;
            }
            if (options.weave && brushShape === "Line") {
              drawKolamOutline(target, styledSections, unit, options.weaveOutline, options.weaveOutlineColor);
            }
            for (const section of styledSections) {
              if (!section.drawSection) continue;
              target.lineWidth = Math.max(0.07, section.widthPx) / unit;
              target.strokeStyle = section.color;
              target.setLineDash([]);
              // The false branch retains the existing Kolam stroke/stamp renderer verbatim.
              if (!ensoKolamMode) {
                if (brushShape === "Line" && section.strokePath) {
                  target.stroke(section.strokePath);
                } else if (section.drawStamp) {
                  target.fillStyle = section.color;
                  drawStampShape(
                    target,
                    section.midX,
                    section.midY,
                    Math.max(0.07, section.widthPx) / unit,
                    rotateToPath ? section.angle : 0,
                    brushShape,
                  );
                }
              }
              const texturePath = brushShape === "Line" ? section.strokePath : section.path;
              if (options.texture && options.textureStrength > 0 && texturePath) {
                target.save();
                target.globalAlpha *= Math.min(0.7, options.textureStrength / 100 * 0.7);
                target.lineWidth = Math.max(0.4, section.widthPx / unit * 0.62);
                target.setLineDash([0.5 / unit, 1.2 / unit]);
                target.stroke(texturePath);
                target.restore();
              }
              if (!ensoKolamMode && section.drawArrow) {
                const arrowLength = Math.max(1, arrowSize) / unit;
                target.save();
                target.translate(section.midX, section.midY);
                target.rotate(section.angle);
                target.strokeStyle = section.color;
                target.lineWidth = Math.max(0.5, section.widthPx * 0.45) / unit;
                target.lineCap = "round";
                target.beginPath();
                target.moveTo(-arrowLength * 0.55, -arrowLength * 0.45);
                target.lineTo(arrowLength * 0.45, 0);
                target.lineTo(-arrowLength * 0.55, arrowLength * 0.45);
                target.stroke();
                target.restore();
              }
            }
            if (options.showDots && loopIndex === 0) {
              target.fillStyle = appBaseColor;
              target.beginPath();
              for (let cell = 0; cell < grid.cells.length; cell++) {
                if (!grid.cells[cell]) continue;
                const x = (cell % grid.cw) * 2 + 1;
                const y = Math.floor(cell / grid.cw) * 2 + 1;
                target.moveTo(x + dotRadius, y);
                target.arc(x, y, dotRadius, 0, Math.PI * 2);
              }
              target.fill();
            }
            target.restore();
          }
        }
        target.restore();
      };

      const drawEnsoOverpasses = (target: CanvasRenderingContext2D, isExport: boolean) => {
        if (!ensoStroke) return;
        // The shared work canvas was reused for later loops after this callback
        // was queued, so render this captured loop once before its bridge crops.
        const ensoLayer = renderEnsoLayer(isExport);
        if (!ensoLayer || !pathData.bridges.length) return;
        const extents = loop.reduce(
          (bounds, point) => ({
            minX: Math.min(bounds.minX, point.x),
            maxX: Math.max(bounds.maxX, point.x),
            minY: Math.min(bounds.minY, point.y),
            maxY: Math.max(bounds.maxY, point.y),
          }),
          { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity },
        );
        const padding = Math.max(renderedWidth, velocityWidth ? velocityWidthMax : 0,
          jitterSize ? jitterSizeMax : 0, showArrows ? arrowSize : 0) / unit +
          options.weaveOutline * 2 / unit;
        const minTileX = toroidal ? Math.ceil((-extents.maxX - padding) / grid.W) : 0;
        const maxTileX = toroidal ? Math.floor((grid.W - extents.minX + padding) / grid.W) : 0;
        const minTileY = toroidal ? Math.ceil((-extents.maxY - padding) / grid.H) : 0;
        const maxTileY = toroidal ? Math.floor((grid.H - extents.minY + padding) / grid.H) : 0;

        // Paint only the existing outer Kolam outline beneath the Enso bridge replay.
        for (let tileX = minTileX; tileX <= maxTileX; tileX++) {
          for (let tileY = minTileY; tileY <= maxTileY; tileY++) {
            target.save();
            if (isExport) target.scale(exportScale, exportScale);
            const ox = isExport ? 0 : offsetX;
            const oy = isExport ? 0 : offsetY;
            target.beginPath();
            target.rect(ox, oy, TORUS_SIZE, TORUS_HEIGHT);
            target.clip();
            target.translate(ox + originX, oy + originY);
            target.scale(scaleX, scaleY);
            target.translate(tileX * grid.W, tileY * grid.H);
            target.globalCompositeOperation = "source-over";
            target.globalAlpha = 1;
            target.lineCap = "butt";
            target.lineJoin = "round";
            target.setLineDash([]);
            for (let bridgeIndex = 0; bridgeIndex < pathData.bridges.length; bridgeIndex++) {
              const bridge = pathData.bridges[bridgeIndex];
              const radiusPx = crossingRadiusPx(bridge);
              const group = styledSectionsByIndex?.get(bridge.sectionIndex);
              if (!group?.length) continue;
              target.save();
              target.beginPath();
              target.arc(bridge.x, bridge.y, radiusPx / unit, 0, Math.PI * 2);
              target.clip();
              if (options.weaveOutline > 0) {
                drawKolamOutline(target, group, unit, options.weaveOutline, options.weaveOutlineColor);
              }
              target.restore();
            }
            target.restore();
          }
        }

        const ox = isExport ? 0 : offsetX;
        const oy = isExport ? 0 : offsetY;
        const layerScale = isExport ? exportScale : 1;
        const shifts = toroidal ? [-1, 0, 1] : [0];
        target.save();
        if (isExport) target.scale(exportScale, exportScale);
        target.beginPath();
        target.rect(ox, oy, TORUS_SIZE, TORUS_HEIGHT);
        target.clip();
        target.globalCompositeOperation = "source-over";
        target.globalAlpha = 1;
        for (const bridge of pathData.bridges) {
          const radiusPx = crossingRadiusPx(bridge);
          let centerX = originX + bridge.x * scaleX;
          let centerY = originY + bridge.y * scaleY;
          if (toroidal) {
            centerX = ((centerX % TORUS_SIZE) + TORUS_SIZE) % TORUS_SIZE;
            centerY = ((centerY % TORUS_HEIGHT) + TORUS_HEIGHT) % TORUS_HEIGHT;
          }
          for (const shiftY of shifts) {
            for (const shiftX of shifts) {
              const copyX = centerX + shiftX * TORUS_SIZE;
              const copyY = centerY + shiftY * TORUS_HEIGHT;
              const left = Math.max(0, copyX - radiusPx);
              const top = Math.max(0, copyY - radiusPx);
              const right = Math.min(TORUS_SIZE, copyX + radiusPx);
              const bottom = Math.min(TORUS_HEIGHT, copyY + radiusPx);
              if (right <= left || bottom <= top) continue;
              target.save();
              target.beginPath();
              target.arc(copyX + ox, copyY + oy, radiusPx, 0, Math.PI * 2);
              target.clip();
              target.drawImage(
                ensoLayer,
                left * layerScale,
                top * layerScale,
                (right - left) * layerScale,
                (bottom - top) * layerScale,
                left + ox,
                top + oy,
                right - left,
                bottom - top,
              );
              target.restore();
            }
          }
        }
        target.restore();

        // Repaint the existing texture and dot overlays above the Enso replay.
        for (let tileX = minTileX; tileX <= maxTileX; tileX++) {
          for (let tileY = minTileY; tileY <= maxTileY; tileY++) {
            if ((options.texture && options.textureStrength > 0) ||
                (options.showDots && loopIndex === 0)) {
              target.save();
              if (isExport) target.scale(exportScale, exportScale);
              const ox = isExport ? 0 : offsetX;
              const oy = isExport ? 0 : offsetY;
              target.beginPath();
              target.rect(ox, oy, TORUS_SIZE, TORUS_HEIGHT);
              target.clip();
              target.translate(ox + originX, oy + originY);
              target.scale(scaleX, scaleY);
              target.translate(tileX * grid.W, tileY * grid.H);
              target.globalCompositeOperation = "source-over";
              target.globalAlpha = 1;
              for (const bridge of pathData.bridges) {
                const group = styledSectionsByIndex?.get(bridge.sectionIndex) ?? [];
                const radiusPx = crossingRadiusPx(bridge);
                target.save();
                target.beginPath();
                target.arc(bridge.x, bridge.y, radiusPx / unit, 0, Math.PI * 2);
                target.clip();
                if (options.texture && options.textureStrength > 0) {
                  target.globalAlpha = Math.min(0.7, options.textureStrength / 100 * 0.7);
                  target.setLineDash([0.5 / unit, 1.2 / unit]);
                  for (const section of group) {
                    if (!section.drawSection) continue;
                    target.strokeStyle = section.color;
                    target.lineWidth = Math.max(0.4, section.widthPx * 0.62) / unit;
                    target.stroke(section.path);
                  }
                }
                if (options.showDots && loopIndex === 0) {
                  target.globalAlpha = 1;
                  target.fillStyle = appBaseColor;
                  target.beginPath();
                  for (let cell = 0; cell < grid.cells.length; cell++) {
                    if (!grid.cells[cell]) continue;
                    const x = (cell % grid.cw) * 2 + 1;
                    const y = Math.floor(cell / grid.cw) * 2 + 1;
                    target.moveTo(x + dotRadius, y);
                    target.arc(x, y, dotRadius, 0, Math.PI * 2);
                  }
                  target.fill();
                }
                target.restore();
              }
              target.restore();
            }
          }
        }
      };

      if (ensoKolamMode) {
        // Enso needs a dedicated under/brush/overlay order; the ordinary drawInto
        // sequence below remains unchanged when Enso is disabled.
        drawInto(ctx, false, false, "outline");
        if (exportCtx) drawInto(exportCtx, true, false, "outline");
        if (ensoScreenLayer) compositeEnsoLayer(ctx, false, ensoScreenLayer);
        if (exportCtx && ensoExportLayer) compositeEnsoLayer(exportCtx, true, ensoExportLayer);
        drawInto(ctx, false, false, "overlays");
        if (exportCtx) drawInto(exportCtx, true, false, "overlays");
      } else {
        drawInto(ctx, false);
        if (exportCtx) drawInto(exportCtx, true);
      }
      if (options.weave && brushShape === "Line") {
        weavePasses.push(ensoKolamMode
          ? drawEnsoOverpasses
          : (target, isExport) => drawInto(target, isExport, true));
      }
      ctx.restore();
      exportCtx?.restore();
      drawnLoops++;
    };

    const finishDrawing = () => {
      // Resolve crossings only after every lower strand has been painted.
      for (const drawWeave of weavePasses) {
        drawWeave(ctx, false);
        if (exportCtx) drawWeave(exportCtx, true);
      }
      strokeBitmapNeedsRebuildRef.current = true;
      scheduleEdgePowderRef.current();
    };

    if (options.animate) {
      kolamAnimationRef.current = () => {
        const end = Math.min(model.loops.length, drawnLoops + Math.max(1, options.speed));
        while (drawnLoops < end) drawOneLoop(drawnLoops);
        if (drawnLoops >= model.loops.length) {
          kolamAnimationRef.current = null;
          finishDrawing();
        }
      };
    } else {
      while (drawnLoops < model.loops.length) drawOneLoop(drawnLoops);
      finishDrawing();
    }
  }, [
    TORUS_SIZE, exportMultiplier, lineWidth, dashEnabled, dashOnLength, dashOffLength,
    lineCap, saveSnapshot, pendulums, randomTrailColor, alternatingColors,
    getComplementaryColor, getTertiaryColor, tertiaryColors, tertiaryDegrees,
    alternatePixels, colorGradation, gradationColorA, gradationColorB, gradationDistance,
    interpolateColor, grColorEnabled, grColorScale, grColorSpread, dashGREnabled,
    speedBrightness, brightnessOffset, adjustColorBrightness,
    velocityWidth, velocityWidthMin, velocityWidthMax, velocityWidthReverse,
    jitterSize, jitterSizeMin, jitterSizeMax,
    jitterDistance, jitterDistanceMin, jitterDistanceMax,
    brushShape, stampSpacing, rotateToPath, showArrows, arrowSpacing, arrowSize,
    blendMode, lineOpacity, fineOpacity,
    ensoDryBrush, ensoVelocityResponse, ensoBristleSpread, ensoBristleOpacityVariation,
    ensoBristleDiameter, ensoBristleCount, ensoOuterBristlesThin, ensoPalette,
    ensoSecondaryColor, ensoInkDepletion, ensoOpacityFade,
  ]);

  // Helper: draw arrow to export canvas (scaled)
  const drawExportArrow = useCallback((
    ctx: CanvasRenderingContext2D,
    x: number, y: number,
    angle: number, size: number,
    scale: number, torusSize: number, torusHeight: number = torusSize
  ) => drawExportArrowPure(ctx, x, y, angle, size, scale, torusSize, torusHeight),
  []);

  // Draw function - draw dots or connected lines at pendulum tips within torus square
  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const offsetX = torusOffsetRef.current.x;
    const offsetY = torusOffsetRef.current.y;
    
    // Get export canvas context (only if it's been properly sized)
    const exportCanvas = exportCanvasRef.current;
    const scale = exportMultiplier;
    const exportSize = TORUS_SIZE * scale;
    const exportHeight = TORUS_HEIGHT * scale;
    const exportCtx = (exportCanvasSizedRef.current && exportCanvas.width === exportSize) 
      ? exportCanvas.getContext("2d") 
      : null;

    // Apply fade only within the torus square (only if not transparent)
    if (!permanentTrail && !bgTransparent) {
      // Parse bgColor to get RGB values for fade
      const r = parseInt(bgColor.slice(1, 3), 16);
      const g = parseInt(bgColor.slice(3, 5), 16);
      const b = parseInt(bgColor.slice(5, 7), 16);
      ctx.fillStyle = `rgba(${r},${g},${b},${fadeFactor})`;
      ctx.fillRect(offsetX, offsetY, TORUS_SIZE, TORUS_HEIGHT);
      
      // Also fade export canvas
      if (exportCtx) {
        exportCtx.fillStyle = `rgba(${r},${g},${b},${fadeFactor})`;
        exportCtx.fillRect(0, 0, TORUS_SIZE * scale, TORUS_HEIGHT * scale);
      }
    }

    // Apply blend mode + effective opacity once for all pendulum drawing this frame
    applyDrawCtx(ctx, exportCtx, blendMode, lineOpacity * fineOpacity);

    // Calculate pendulum positions in UNWRAPPED coordinates
    // Start from center of tile 0
    let x = TORUS_SIZE / 2 + anchorOffsetRef.current.x;
    let y = TORUS_HEIGHT / 2 + anchorOffsetRef.current.y;
    
    // Store current unwrapped positions for this frame
    const currentUnwrapped: {x: number, y: number}[] = [];

    for (let i = 0; i < anglesRef.current.length; i++) {
      // Calculate new position (unwrapped)
      const nx = x + pendulums[i].length * Math.sin(anglesRef.current[i]);
      const ny = y + pendulums[i].length * Math.cos(anglesRef.current[i]);
      
      currentUnwrapped.push({ x: nx, y: ny });

      // Wrapped position for dots
      const wrappedX = ((nx % TORUS_SIZE) + TORUS_SIZE) % TORUS_SIZE;
      const wrappedY = ((ny % TORUS_HEIGHT) + TORUS_HEIGHT) % TORUS_HEIGHT;

      // A hidden trail starts a fresh Enso sample history when re-enabled.
      if (!pendulums[i]?.showTrail) {
        delete ensoMotionPrevRef.current[`pendulum-${i}`];
        delete ensoMotionBeforeRef.current[`pendulum-${i}`];
        delete ensoMotionRangesRef.current[`pendulum-${i}`];
        delete ensoMotionSpeedsRef.current[`pendulum-${i}`];
        delete ensoMotionBeforeSpeedsRef.current[`pendulum-${i}`];
      }
      // Only draw if showTrail is enabled for this pendulum
      if (pendulums[i]?.showTrail) {
        const baseColor = globalColorActiveRef.current ? globalColorRef.current : (pendulums[i]?.color || "#fff");
        
        // Calculate segment length for various features
        let segmentLength = 0;
        if (prevUnwrappedRef.current[i]) {
          const prev = prevUnwrappedRef.current[i];
          segmentLength = Math.sqrt((nx - prev.x) ** 2 + (ny - prev.y) ** 2);
        }
        
        // Handle color determination - gradation takes priority, then alternating/tertiary
        let color = baseColor;
        
        if (colorGradation && prevUnwrappedRef.current[i]) {
          // Ensure gradation arrays are sized correctly
          while (gradationDistAccumRef.current.length <= i) gradationDistAccumRef.current.push(0);
          while (gradationAltAccumRef.current.length <= i) gradationAltAccumRef.current.push(0);
          while (gradationAltFlippedRef.current.length <= i) gradationAltFlippedRef.current.push(false);
          
          // Accumulate distance for this pendulum's gradation
          gradationDistAccumRef.current[i] += segmentLength;
          
          // Calculate oscillating progress: A→B→A→B... based on this pendulum's own distance
          const fullCycle = gradationDistance * 2;
          const posInCycle = gradationDistAccumRef.current[i] % fullCycle;
          let progress: number;
          if (posInCycle < gradationDistance) {
            // A → B phase
            progress = posInCycle / gradationDistance;
          } else {
            // B → A phase
            progress = 1 - ((posInCycle - gradationDistance) / gradationDistance);
          }
          
          // Get the gradient color based on this pendulum's progress
          color = interpolateColor(gradationColorA, gradationColorB, progress);
          
          // When alternatingColors is enabled, apply complementary shift at intervals
          if (alternatingColors) {
            gradationAltAccumRef.current[i] += segmentLength;
            const grGradThresh = grColorEnabled
              ? (grPendulumGradThreshRef.current[i] ?? grColorScale)
              : alternatePixels;
            if (gradationAltAccumRef.current[i] >= grGradThresh) {
              gradationAltFlippedRef.current[i] = !gradationAltFlippedRef.current[i];
              gradationAltAccumRef.current[i] = 0;
              if (grColorEnabled) grPendulumGradThreshRef.current[i] = pickGRInterval(grColorScale, grColorSpread);
            }
            if (gradationAltFlippedRef.current[i]) {
              color = getComplementaryColor(color);
            }
          }
        } else if ((alternatingColors || tertiaryColors) && prevUnwrappedRef.current[i]) {
          // Ensure arrays are sized correctly
          while (distanceAccumRef.current.length <= i) distanceAccumRef.current.push(0);
          while (colorFlippedRef.current.length <= i) colorFlippedRef.current.push(false);
          
          // Accumulate distance
          distanceAccumRef.current[i] += segmentLength;
          
          // Check if we should flip color
          const grNormThresh = grColorEnabled
            ? (grPendulumThreshRef.current[i] ?? grColorScale)
            : alternatePixels;
          if (distanceAccumRef.current[i] >= grNormThresh) {
            colorFlippedRef.current[i] = !colorFlippedRef.current[i];
            distanceAccumRef.current[i] = 0; // Reset accumulator
            if (grColorEnabled) grPendulumThreshRef.current[i] = pickGRInterval(grColorScale, grColorSpread);
          }
          
          // Use alternative color if flipped
          if (colorFlippedRef.current[i]) {
            if (tertiaryColors) {
              color = getTertiaryColor(baseColor, tertiaryDegrees);
            } else {
              color = getComplementaryColor(baseColor);
            }
          }
        }
        
        // Apply speed-based brightness if enabled
        if (speedBrightness && prevUnwrappedRef.current[i]) {
          // Update running speed range with decay (auto-scaling)
          const range = speedRangeRef.current;
          if (segmentLength < range.min) range.min = segmentLength;
          if (segmentLength > range.max) range.max = segmentLength;
          
          // Slowly decay the range back toward current values (prevents getting stuck on extreme outliers)
          range.min = range.min * range.decay + segmentLength * (1 - range.decay) * 0.1;
          range.max = range.max * range.decay + segmentLength * (1 - range.decay) * 0.1;
          
          // Ensure min/max have some spread
          const spread = Math.max(range.max - range.min, 0.5);
          
          // Normalize speed to 0-1 range
          const speedFactor = Math.min(1, Math.max(0, (segmentLength - range.min) / spread));
          
          // Adjust color brightness with offset
          color = adjustColorBrightness(color, speedFactor, brightnessOffset);
        }
        
        // Calculate velocity-based line width if enabled
        let effectiveLineWidth = lineWidth;
        if (velocityWidth && prevUnwrappedRef.current[i]) {
          const range = velocityWidthRangeRef.current;
          if (segmentLength < range.min) range.min = segmentLength;
          if (segmentLength > range.max) range.max = segmentLength;
          range.min = range.min * range.decay + segmentLength * (1 - range.decay) * 0.1;
          range.max = range.max * range.decay + segmentLength * (1 - range.decay) * 0.1;
          const spread = Math.max(range.max - range.min, 0.5);
          const speedFactor = Math.min(1, Math.max(0, (segmentLength - range.min) / spread));
          // Default: fast=thin (speedFactor high = thin), Reverse: fast=thick
          if (velocityWidthReverse) {
            effectiveLineWidth = velocityWidthMin + speedFactor * (velocityWidthMax - velocityWidthMin);
          } else {
            effectiveLineWidth = velocityWidthMax - speedFactor * (velocityWidthMax - velocityWidthMin);
          }
        }
        
        // Apply jitter size (random size variation, stacks with velocity width)
        if (jitterSize) {
          effectiveLineWidth = jitterSizeMin + Math.random() * (jitterSizeMax - jitterSizeMin);
        }
        
        // Apply jitter distance (random offset from path)
        let drawNx = nx;
        let drawNy = ny;
        if (jitterDistance) {
          const jitterAmount = jitterDistanceMin + Math.random() * (jitterDistanceMax - jitterDistanceMin);
          const jitterAngle = Math.random() * 2 * Math.PI;
          drawNx += Math.cos(jitterAngle) * jitterAmount;
          drawNy += Math.sin(jitterAngle) * jitterAmount;
        }
        
        // Check collision if enabled (skip drawing if near existing pixels)
        let shouldDraw = true;
        if (useCollision && prevUnwrappedRef.current[i]) {
          const prev = prevUnwrappedRef.current[i];
          const checkRadius = Math.ceil(effectiveLineWidth / 2 + collisionDistance);
          const lineDx = drawNx - prev.x;
          const lineDy = drawNy - prev.y;
          const lineLen = Math.sqrt(lineDx * lineDx + lineDy * lineDy);
          const steps = Math.max(1, Math.ceil(lineLen / 3));
          
          const isPixelDrawn = (px: number, py: number): boolean => {
            const wrappedPx = ((px % TORUS_SIZE) + TORUS_SIZE) % TORUS_SIZE;
            const wrappedPy = ((py % TORUS_HEIGHT) + TORUS_HEIGHT) % TORUS_HEIGHT;
            const bitmap = collisionBitmapRef.current;
            if (!bitmap) return false;
            const wx = Math.floor(wrappedPx);
            const wy = Math.floor(wrappedPy);
            if (drawOnTopRef.current && drawOnTopMaskRef.current) {
              if (drawOnTopMaskRef.current[wy * TORUS_SIZE + wx] === 1) return false;
            }
            return bitmap[wy * TORUS_SIZE + wx] === 1;
          };
          
          for (let s = 0; s <= steps && shouldDraw; s++) {
            const t = steps > 0 ? s / steps : 1;
            const checkCenterX = prev.x + lineDx * t;
            const checkCenterY = prev.y + lineDy * t;
            for (let dx = -checkRadius; dx <= checkRadius && shouldDraw; dx += Math.max(1, checkRadius / 2)) {
              for (let dy = -checkRadius; dy <= checkRadius && shouldDraw; dy += Math.max(1, checkRadius / 2)) {
                if (dx * dx + dy * dy <= checkRadius * checkRadius) {
                  if (isPixelDrawn(checkCenterX + dx, checkCenterY + dy)) {
                    shouldDraw = false;
                  }
                }
              }
            }
          }
        }
        
        // Dash mode: accumulate distance and toggle pen state per pendulum
        let dashDraw = true;
        if (dashEnabled && segmentLength > 0 && prevUnwrappedRef.current[i]) {
          while (dashDistAccumRef.current.length <= i) dashDistAccumRef.current.push(0);
          while (dashPenDownRef.current.length <= i) dashPenDownRef.current.push(true);
          while (dashGROnThreshRef.current.length <= i) dashGROnThreshRef.current.push(dashGREnabled ? pickGRInterval(grColorScale, grColorSpread) : dashOnLength);
          while (dashGROffThreshRef.current.length <= i) dashGROffThreshRef.current.push(dashGREnabled ? pickGRInterval(grColorScale, grColorSpread) : dashOffLength);
          dashDistAccumRef.current[i] += segmentLength;
          const penIsDown = dashPenDownRef.current[i];
          const threshold = penIsDown
            ? (dashGREnabled ? dashGROnThreshRef.current[i] : dashOnLength)
            : (dashGREnabled ? dashGROffThreshRef.current[i] : dashOffLength);
          if (dashDistAccumRef.current[i] >= threshold) {
            dashPenDownRef.current[i] = !penIsDown;
            dashDistAccumRef.current[i] = 0;
            if (dashGREnabled) {
              if (penIsDown) {
                dashGROffThreshRef.current[i] = pickGRInterval(grColorScale, grColorSpread);
              } else {
                dashGROnThreshRef.current[i] = pickGRInterval(grColorScale, grColorSpread);
              }
            }
          }
          dashDraw = dashPenDownRef.current[i];
        }
        if (ensoTrailBrushEnabled && (!dashDraw || !shouldDraw)) {
          delete ensoMotionPrevRef.current[`pendulum-${i}`];
          delete ensoMotionBeforeRef.current[`pendulum-${i}`];
          delete ensoMotionSpeedsRef.current[`pendulum-${i}`];
          delete ensoMotionBeforeSpeedsRef.current[`pendulum-${i}`];
        }

        if ((connectTrails || ensoTrailBrushEnabled) &&
            prevUnwrappedRef.current[i] && shouldDraw && dashDraw) {
          // Connected line mode - draw line with proper torus wrapping
          const prev = prevUnwrappedRef.current[i];
          if (ensoTrailBrushEnabled) {
            const trailKey = `pendulum-${i}`;
            const ensoPrev = ensoMotionPrevRef.current[trailKey] ?? prev;
            const ensoBefore = ensoMotionBeforeRef.current[trailKey];
            const motionDt = Math.max(1e-6, 0.02 * speedRef.current);
            const motionSpeed = segmentLength / motionDt;
            const fromSpeed = ensoMotionSpeedsRef.current[trailKey] ?? motionSpeed;
            const beforeSpeed = ensoMotionBeforeSpeedsRef.current[trailKey] ?? fromSpeed;
            ensoMotionPrevRef.current[trailKey] = { x: drawNx, y: drawNy };
            if (ensoPrev) {
              ensoMotionBeforeRef.current[trailKey] = ensoPrev;
              ensoMotionBeforeSpeedsRef.current[trailKey] = fromSpeed;
            }
            ensoMotionSpeedsRef.current[trailKey] = motionSpeed;
            if (segmentLength > 1e-6) {
              const range = ensoMotionRangesRef.current[trailKey] ??= { min: Infinity, max: 0 };
              const stroke = createStreamingMotionStroke(
                ensoPrev, { x: drawNx, y: drawNy }, motionSpeed, range,
                {
                  color, width: effectiveLineWidth, opacity: 1,
                  dryBrush: ensoDryBrush / 100,
                  velocitySensitive: ensoVelocitySensitive,
                  velocityResponse: ensoVelocityResponse,
                  seed: 9173 + i,
                  velocityWidth, velocityWidthMin, velocityWidthMax, velocityWidthReverse,
                  resolvedWidth: jitterSize ? effectiveLineWidth : undefined,
                  bristleSpread: ensoBristleSpread,
                  bristleOpacityVariation: ensoBristleOpacityVariation / 100,
                  bristleDiameter: ensoBristleDiameter,
                  bristleCount: ensoBristleCount,
                  outerBristlesThin: ensoOuterBristlesThin,
                  palette: ensoPalette, secondaryColor: ensoSecondaryColor,
                  inkDepletion: ensoInkDepletion, opacityFade: ensoOpacityFade / 100,
                },
                ensoBefore,
                fromSpeed,
                beforeSpeed,
              );
              drawEnsoBrush(ctx, stroke, TORUS_DIMS, 1, offsetX, offsetY, effectiveLineCap);
              if (exportCtx) drawEnsoBrush(exportCtx, stroke, TORUS_DIMS, scale, 0, 0, effectiveLineCap);
              // Record every newly painted sample (skip the tangent-only streaming prefix).
              const start = Math.max(0, (stroke.streaming ? (stroke.streamingStartIndex ?? 0) : 0) - 1);
              const sp = ensoPoints(stroke, start);
              if (sp.length >= 2) safeRecord(r => {
                for (let k = 1; k < sp.length; k++) r.recordLine(`pendulum-${i}`, sp[k - 1], sp[k],
                  { color: sp[k].color ?? color, width: effectiveLineWidth, opacity: 1, speed: sp[k].speed ?? motionSpeed });
              });
            }
          } else if (brushShape !== "Line") {
            markRaster('Stamped and smeared marks');
            // ── Stamp mode — accumulator-based (persists across frames per pendulum)
            while (stampAccumRef.current.length <= i) stampAccumRef.current.push(0);
            const sAccumBefore = stampAccumRef.current[i];
            stampAccumRef.current[i] = segmentLength > 0.001
              ? (sAccumBefore + segmentLength) % stampSpacing
              : sAccumBefore;
            if (segmentLength > 0.001) {
              const sdx = drawNx - prev.x, sdy = drawNy - prev.y;
              const sux = sdx / segmentLength, suy = sdy / segmentLength;
              const sAngle = rotateToPath ? Math.atan2(sdy, sdx) : 0;
              ctx.fillStyle = color;
              let sd = stampSpacing - sAccumBefore;
              if (sd <= 0) sd += stampSpacing;
              while (sd <= segmentLength) {
                const sx = prev.x + sux * sd;
                const sy = prev.y + suy * sd;
                const wx = ((sx % TORUS_SIZE) + TORUS_SIZE) % TORUS_SIZE;
                const wy = ((sy % TORUS_HEIGHT) + TORUS_HEIGHT) % TORUS_HEIGHT;
                for (const { dx: gx, dy: gy } of getGhostOffsets(wx, wy, effectiveLineWidth, TORUS_SIZE, TORUS_HEIGHT)) {
                  drawStampShape(ctx, offsetX + wx + gx, offsetY + wy + gy, effectiveLineWidth, sAngle, brushShape);
                }
                if (exportCtx) {
                  exportCtx.fillStyle = color;
                  const ewx = wx * scale, ewy = wy * scale;
                  for (const { dx: gx, dy: gy } of getGhostOffsets(ewx, ewy, effectiveLineWidth * scale, TORUS_SIZE * scale, TORUS_HEIGHT * scale)) {
                    drawStampShape(exportCtx, ewx + gx, ewy + gy, effectiveLineWidth * scale, sAngle, brushShape);
                  }
                }
                sd += stampSpacing;
              }
            }
          } else {
            // ── Line mode ───────────────────────────────────────────────────────
            ctx.strokeStyle = color;
            ctx.lineWidth = effectiveLineWidth;
            ctx.lineCap = effectiveLineCap;
            
            // Use helper to draw seamlessly across torus edges (use jittered end point)
            recordSourceRef.current = `pendulum-${i}`;
            drawTorusLine(ctx, prev.x, prev.y, drawNx, drawNy, offsetX, offsetY);
            recordSourceRef.current = null;
            
            // Also draw to export canvas (scaled, use jittered coordinates)
            if (exportCtx) {
              exportCtx.strokeStyle = color;
              exportCtx.lineWidth = effectiveLineWidth * scale;
              exportCtx.lineCap = effectiveLineCap;
              drawExportTorusLine(exportCtx, prev.x, prev.y, drawNx, drawNy, scale, TORUS_SIZE, TORUS_HEIGHT);
            }
          }
          
          // Draw directional arrows if enabled
          if (showArrows) {
            // Ensure arrow distance array is sized correctly
            while (arrowDistanceRef.current.length <= i) arrowDistanceRef.current.push(0);
            
            arrowDistanceRef.current[i] += segmentLength;
            
            // Check if we should draw an arrow
            if (arrowDistanceRef.current[i] >= arrowSpacing) {
              arrowDistanceRef.current[i] = 0; // Reset accumulator
              
              // Calculate direction of travel
              const angle = Math.atan2(drawNy - prev.y, drawNx - prev.x);
              
              // Draw arrow at current position with user-defined size (use jittered position)
              drawArrow(ctx, drawNx, drawNy, angle, arrowSize, color, offsetX, offsetY);
              
              // Also draw to export canvas
              if (exportCtx) {
                exportCtx.strokeStyle = color;
                exportCtx.lineWidth = effectiveLineWidth * scale;
                exportCtx.lineCap = effectiveLineCap;
                exportCtx.lineJoin = "round";
                drawExportArrow(exportCtx, drawNx, drawNy, angle, arrowSize, scale, TORUS_SIZE, TORUS_HEIGHT);
              }
            }
          }
        } else if (shouldDraw && dashDraw &&
            !(ensoTrailBrushEnabled && connectTrails && brushShape === "Line")) {
          // Dot mode - draw at jittered wrapped position
          const jitteredWrappedX = ((drawNx % TORUS_SIZE) + TORUS_SIZE) % TORUS_SIZE;
          const jitteredWrappedY = ((drawNy % TORUS_HEIGHT) + TORUS_HEIGHT) % TORUS_HEIGHT;
          ctx.fillStyle = color;
          if (brushShape !== "Line") {
            markRaster('Stamped and smeared marks');
            // ── Stamp dot mode ───────────────────────────────────────────────
            for (const { dx: gx, dy: gy } of getGhostOffsets(jitteredWrappedX, jitteredWrappedY, effectiveLineWidth, TORUS_SIZE, TORUS_HEIGHT)) {
              drawStampShape(ctx, offsetX + jitteredWrappedX + gx, offsetY + jitteredWrappedY + gy, effectiveLineWidth, 0, brushShape);
            }
            if (exportCtx) {
              exportCtx.fillStyle = color;
              const ejx = jitteredWrappedX * scale, ejy = jitteredWrappedY * scale;
              for (const { dx: gx, dy: gy } of getGhostOffsets(ejx, ejy, effectiveLineWidth * scale, TORUS_SIZE * scale, TORUS_HEIGHT * scale)) {
                drawStampShape(exportCtx, ejx + gx, ejy + gy, effectiveLineWidth * scale, 0, brushShape);
              }
            }
          } else {
            ctx.beginPath();
            ctx.arc(offsetX + jitteredWrappedX, offsetY + jitteredWrappedY, effectiveLineWidth, 0, 2 * Math.PI);
            ctx.fill();
            
            // Also draw to export canvas (scaled)
            if (exportCtx) {
              exportCtx.fillStyle = color;
              exportCtx.beginPath();
              exportCtx.arc(jitteredWrappedX * scale, jitteredWrappedY * scale, effectiveLineWidth * scale, 0, 2 * Math.PI);
              exportCtx.fill();
            }
          }
        }
      }

      // Next pendulum starts from this one's tip (unwrapped)
      x = nx;
      y = ny;
    }
    
    // Save current unwrapped positions for next frame
    prevUnwrappedRef.current = currentUnwrapped;
    resetDrawCtx(ctx, exportCtx);
  }, [pendulums, lineWidth, lineOpacity, permanentTrail, fadeFactor, TORUS_SIZE, connectTrails, bgColor, bgTransparent, drawTorusLine, alternatingColors, alternatePixels, getComplementaryColor, showArrows, arrowSpacing, arrowSize, drawArrow, speedBrightness, brightnessOffset, adjustColorBrightness, exportMultiplier, drawExportTorusLine, drawExportArrow, effectiveLineCap, velocityWidth, velocityWidthMin, velocityWidthMax, velocityWidthReverse, jitterSize, jitterSizeMin, jitterSizeMax, jitterDistance, jitterDistanceMin, jitterDistanceMax, useCollision, colorGradation, gradationColorA, gradationColorB, gradationDistance, interpolateColor, tertiaryColors, tertiaryDegrees, getTertiaryColor, grColorEnabled, grColorScale, grColorSpread, dashEnabled, dashOnLength, dashOffLength, dashGREnabled, brushShape, stampSpacing, rotateToPath, blendMode, fineOpacity, ensoTrailBrushEnabled, ensoDryBrush, ensoVelocitySensitive, ensoVelocityResponse, ensoBristleSpread, ensoBristleOpacityVariation, ensoBristleDiameter, ensoBristleCount, ensoOuterBristlesThin, ensoPalette, ensoSecondaryColor, ensoInkDepletion, ensoOpacityFade]);


  // ── Gravity Pen (step + draw) extracted to useGravityPen hook ───────────────
  const { gravityPenStep, gravityPenDraw } = useGravityPen(
    {
      moonsRef, gravNodesRef, gravGRef, gravMoonMassLogRef,
      globalMoonMassActiveRef, globalMoonMassValueRef,
      gravMaxSpeedRef, gravMinDistRef,
      canvasRef, exportCanvasRef, exportCanvasSizedRef, torusOffsetRef,
      globalColorActiveRef, globalColorRef,
      rakeEnabledRef, rakeNodesRef, rakeSpacingRef,
      ensoMotionRangesRef, ensoMotionPrevRef, ensoMotionBeforeRef, ensoMotionRawPrevRef,
      ensoMotionSpeedsRef, ensoMotionBeforeSpeedsRef,
    },
    {
      TORUS_SIZE, TORUS_HEIGHT, exportMultiplier, lineWidth, lineOpacity, effectiveLineCap,
      permanentTrail, bgTransparent, bgColor, fadeFactor, connectTrails,
      brushShape, stampSpacing, rotateToPath,
      alternatingColors, alternatePixels, tertiaryColors, tertiaryDegrees,
      colorGradation, gradationColorA, gradationColorB, gradationDistance,
      grColorEnabled, grColorScale, grColorSpread,
      speedBrightness, brightnessOffset,
      velocityWidth, velocityWidthMin, velocityWidthMax, velocityWidthReverse,
      jitterSize, jitterSizeMin, jitterSizeMax,
      jitterDistance, jitterDistanceMin, jitterDistanceMax,
      showArrows, arrowSize, arrowSpacing,
      dashEnabled, dashOnLength, dashOffLength, dashGREnabled,
      blendMode, fineOpacity,
      ensoTrailBrushEnabled: ensoGravityBrushEnabled, ensoDryBrush, ensoVelocitySensitive, ensoVelocityResponse,
      ensoBristleSpread, ensoBristleDiameter, ensoOuterBristlesThin, ensoBristleCount,
      ensoBristleOpacityVariation, ensoPalette, ensoSecondaryColor, ensoInkDepletion, ensoOpacityFade,
    },
    { drawArrow, drawExportArrow, drawTorusLine: drawTorusLineGravity, drawExportTorusLine,
      recordEnso: (stroke: EnsoStroke, source: string) => recordEnsoStroke(source, stroke) },
  );

  // Draw pendulum arms overlay (on separate canvas, not exported)
  const drawOverlay = useCallback(() => {
    const overlayCanvas = overlayCanvasRef.current;
    const ctx = overlayCanvas?.getContext("2d");
    if (overlayCanvas && ctx) {
      // Clear overlay
      ctx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
    }

    // Recursive Enso editing stays on its own non-export, non-undo canvas.
    const previewCanvas = recursiveEnsoPreviewCanvasRef.current;
    const previewCtx = previewCanvas?.getContext("2d");
    if (previewCanvas && previewCtx) {
      previewCtx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
      const captureMode = recursiveEnsoCaptureRef.current;
      const selectedSlot = recursiveEnsoEditingSlot;
      const showMotifPreview = recursiveEnsoEnabled &&
        (captureMode !== null || recursiveEnsoEditingPreview);
      const previewStrokes = recursiveEnsoEnabled
        ? captureMode === "motif"
          ? recursiveEnsoMotif
          : captureMode === "guide" ? recursiveEnsoGuide
          : recursiveEnsoEditingPreview ? (selectedSlot?.strokes ?? []) : []
        : [];
      if (showMotifPreview) {
        const offsetX = torusOffsetRef.current.x;
        const offsetY = torusOffsetRef.current.y;
        previewCtx.save();
        previewCtx.beginPath();
        previewCtx.rect(offsetX, offsetY, TORUS_SIZE, TORUS_HEIGHT);
        previewCtx.clip();
        // This non-export overlay replaces the visible tile while choosing a
        // motif, so old canvas artwork can never show through the preview.
        previewCtx.fillStyle = bgColor;
        previewCtx.fillRect(offsetX, offsetY, TORUS_SIZE, TORUS_HEIGHT);
        for (const stroke of previewStrokes) {
          applyDrawCtx(previewCtx, null, stroke.paintBlendMode ?? blendMode, 1);
          drawEnsoBrush(
            previewCtx, { ...stroke, renderMode: recursiveEnsoRenderMode }, TORUS_DIMS, 1,
            offsetX, offsetY, stroke.paintLineCap ?? effectiveLineCap,
          );
          resetDrawCtx(previewCtx, null);
        }
      }
      // During a motif capture, render the current stroke with the same Enso
      // renderer used for committed strokes; the guide remains an additional cue.
      if (showMotifPreview && captureMode !== null && ensoStrokeRawRef.current !== null) {
        const config = ensoStrokeConfigRef.current;
        const points = createEnsoStrokePoints(
          ensoStrokeRawRef.current,
          config?.velocitySensitive ?? ensoVelocitySensitive,
          0.01,
        );
        if (config && points.length > 1) {
          const liveStroke = {
            ...config,
            points,
            paintBlendMode: ensoStrokeBlendModeRef.current,
            paintLineCap: ensoStrokeLineCapRef.current,
          };
          applyDrawCtx(previewCtx, null, liveStroke.paintBlendMode ?? blendMode, 1);
          drawEnsoBrush(
            previewCtx, liveStroke, TORUS_DIMS, 1,
            torusOffsetRef.current.x, torusOffsetRef.current.y, liveStroke.paintLineCap ?? effectiveLineCap,
          );
          resetDrawCtx(previewCtx, null);
        }
      }
      if (showMotifPreview) previewCtx.restore();
    }
    if (!overlayCanvas || !ctx) return;

    if (showPendulumOverlay) {
    const offsetX = torusOffsetRef.current.x;
    const offsetY = torusOffsetRef.current.y;
    
    // Draw from center of torus + user-draggable anchor offset
    let x = offsetX + TORUS_SIZE / 2 + anchorOffsetRef.current.x;
    let y = offsetY + TORUS_HEIGHT / 2 + anchorOffsetRef.current.y;

    // Draw origin pin — always show gold drag ring when overlay is visible
    ctx.strokeStyle = "rgba(255,180,0,0.9)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 10, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.fillStyle = frozenRef.current ? "rgba(255,180,0,0.3)" : "rgba(255,180,0,0.1)";
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.8)";
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, 2 * Math.PI);
    ctx.fill();

    for (let i = 0; i < anglesRef.current.length; i++) {
      const nx = x + pendulums[i].length * Math.sin(anglesRef.current[i]);
      const ny = y + pendulums[i].length * Math.cos(anglesRef.current[i]);

      // Draw arm
      ctx.strokeStyle = "rgba(255,255,255,0.4)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(nx, ny);
      ctx.stroke();

      // Draw joint
      ctx.fillStyle = globalColorActiveRef.current ? globalColorRef.current : pendulums[i].color;
      ctx.beginPath();
      ctx.arc(nx, ny, 5, 0, 2 * Math.PI);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.6)";
      ctx.lineWidth = 1;
      ctx.stroke();

      x = nx;
      y = ny;
    }
    } // end if (showPendulumOverlay)

    // ── Gravity Pen overlay ────────────────────────────────────────────────
    if (gravityPenModeRef.current) {
      const offsetX = torusOffsetRef.current.x;
      const offsetY = torusOffsetRef.current.y;
      const selNodeIdx = selectedNodeIdxRef.current;

      // Draw all gravity nodes
      ctx.save();
      const gnodes = gravNodesRef.current;
      for (let ni = 0; ni < gnodes.length; ni++) {
        const nd = gnodes[ni];
        const nx = offsetX + nd.x;
        const ny = offsetY + nd.y;
        const absMass = Math.abs(nd.mass);
        const ringR = 12 + Math.log10(Math.max(1, absMass)) * 8;
        const isNeg = nd.mass < 0;

        ctx.beginPath();
        ctx.arc(nx, ny, ringR, 0, 2 * Math.PI);
        if (isNeg) {
          ctx.strokeStyle = "rgba(0,0,0,0.95)";
          ctx.lineWidth = 3;
          ctx.shadowColor = "rgba(0,0,0,0.8)";
          ctx.shadowBlur = 10;
          ctx.stroke();
          ctx.fillStyle = "rgba(0,0,0,0.25)";
        } else {
          ctx.strokeStyle = "rgba(255,200,60,0.95)";
          ctx.lineWidth = 2.5;
          ctx.shadowColor = "rgba(255,180,0,0.6)";
          ctx.shadowBlur = 8;
          ctx.stroke();
          ctx.fillStyle = "rgba(255,200,60,0.12)";
        }
        ctx.fill();
        ctx.shadowBlur = 0;

        // Inner dot
        ctx.beginPath();
        ctx.arc(nx, ny, 5, 0, 2 * Math.PI);
        ctx.fillStyle = isNeg ? "rgba(80,80,80,0.95)" : "rgba(255,240,100,0.95)";
        ctx.fill();

        // Selection highlight
        if (ni === selNodeIdx) {
          ctx.strokeStyle = "rgba(255,255,255,0.9)";
          ctx.lineWidth = 2;
          ctx.shadowBlur = 0;
          ctx.beginPath();
          ctx.arc(nx, ny, ringR + 5, 0, 2 * Math.PI);
          ctx.stroke();
        }
      }
      ctx.restore();

      // Draw moons
      const moons = moonsRef.current;
      const selIdx = selectedMoonIdxRef.current;
      for (let i = 0; i < moons.length; i++) {
        const m = moons[i];
        const mx = offsetX + m.x;
        const my = offsetY + m.y;
        const moonColor = globalColorActiveRef.current ? globalColorRef.current : m.color;
        // Dot
        ctx.fillStyle = moonColor;
        ctx.beginPath();
        ctx.arc(mx, my, 6, 0, 2 * Math.PI);
        ctx.fill();
        // Mass ring or crosshairs
        const moonAbsMass = Math.abs(m.mass);
        if (moonAbsMass > 1.05) {
          const moonRingR = 6 + Math.log10(Math.max(1, moonAbsMass)) * 6;
          ctx.strokeStyle = m.mass < 0 ? "rgba(0,0,0,0.9)" : moonColor;
          ctx.lineWidth = 1.5;
          ctx.globalAlpha = 0.55;
          ctx.beginPath();
          ctx.arc(mx, my, moonRingR, 0, 2 * Math.PI);
          ctx.stroke();
          ctx.globalAlpha = 1;
        } else {
          // Crosshairs for negligible mass
          const ch = 6;
          ctx.strokeStyle = moonColor;
          ctx.lineWidth = 1;
          ctx.globalAlpha = 0.5;
          ctx.beginPath();
          ctx.moveTo(mx - ch, my); ctx.lineTo(mx + ch, my);
          ctx.moveTo(mx, my - ch); ctx.lineTo(mx, my + ch);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        // Selection ring
        if (i === selIdx) {
          ctx.strokeStyle = "rgba(255,255,255,0.85)";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(mx, my, 10, 0, 2 * Math.PI);
          ctx.stroke();
        }
      }
    }

    // The Enso guide lives only on this overlay canvas, never on the artwork.
    if (ensoStrokeRawRef.current !== null) {
      const config = ensoStrokeConfigRef.current;
      const guidePoints = createEnsoStrokePoints(
        ensoStrokeRawRef.current,
        config?.velocitySensitive ?? ensoVelocitySensitive,
      );
      drawEnsoGuide(
        ctx,
        guidePoints,
        ensoStrokeStartRef.current,
        TORUS_DIMS,
        torusOffsetRef.current.x,
        torusOffsetRef.current.y,
        config?.velocitySensitive ?? ensoVelocitySensitive,
      );
    }

    // ── Bézier mode overlay ────────────────────────────────────────────────
    if (!bezierModeRef.current) return;

    const bezOffX = torusOffsetRef.current.x;
    const bezOffY = torusOffsetRef.current.y;
    const toScreen = (tx: number, ty: number) => ({ x: tx + bezOffX, y: ty + bezOffY });

    const lastAnchor = bezierLastAnchorRef.current;
    const downPos = bezierDownPosRef.current;
    const cursorPos = bezierCursorPosRef.current;
    const isDragging = bezierIsDraggingRef.current;

    // Draw last anchor + its outgoing handle
    if (lastAnchor) {
      const aScr = toScreen(lastAnchor.x, lastAnchor.y);
      const cpOutScr = toScreen(lastAnchor.cpOut.x, lastAnchor.cpOut.y);
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = "rgba(255,255,255,0.45)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(aScr.x, aScr.y);
      ctx.lineTo(cpOutScr.x, cpOutScr.y);
      ctx.stroke();
      ctx.setLineDash([]);
      // cpOut handle dot
      ctx.fillStyle = "rgba(255,200,80,0.9)";
      ctx.beginPath();
      ctx.arc(cpOutScr.x, cpOutScr.y, 4, 0, Math.PI * 2);
      ctx.fill();
      // Anchor circle
      ctx.fillStyle = "rgba(0,0,0,0.5)";
      ctx.strokeStyle = "rgba(255,255,255,0.9)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(aScr.x, aScr.y, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Live preview from last anchor to cursor / drag position
    if (lastAnchor && cursorPos) {
      const aScr = toScreen(lastAnchor.x, lastAnchor.y);
      const cpOutScr = toScreen(lastAnchor.cpOut.x, lastAnchor.cpOut.y);
      ctx.save();

      if (downPos && isDragging) {
        // Dragging to create handles — show symmetric handles + preview curve to downPos
        const dragX = cursorPos.x - downPos.x;
        const dragY = cursorPos.y - downPos.y;
        const cpInTorus = { x: downPos.x - dragX, y: downPos.y - dragY };
        const cpOutNewTorus = { x: downPos.x + dragX, y: downPos.y + dragY };
        const downScr = toScreen(downPos.x, downPos.y);
        const cpInScr = toScreen(cpInTorus.x, cpInTorus.y);
        const cpOutNewScr = toScreen(cpOutNewTorus.x, cpOutNewTorus.y);

        // Handle lines through the new anchor
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = "rgba(255,255,255,0.45)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cpInScr.x, cpInScr.y);
        ctx.lineTo(downScr.x, downScr.y);
        ctx.lineTo(cpOutNewScr.x, cpOutNewScr.y);
        ctx.stroke();
        ctx.setLineDash([]);

        // Tentative anchor
        ctx.fillStyle = "rgba(80,200,255,0.9)";
        ctx.beginPath();
        ctx.arc(downScr.x, downScr.y, 5, 0, Math.PI * 2);
        ctx.fill();

        // Handle endpoints
        ctx.fillStyle = "rgba(255,200,80,0.9)";
        ctx.beginPath();
        ctx.arc(cpInScr.x, cpInScr.y, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(cpOutNewScr.x, cpOutNewScr.y, 4, 0, Math.PI * 2);
        ctx.fill();

        // Preview curve (screen-space bezier, no torus wrapping needed for overlay preview)
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = "rgba(255,255,255,0.35)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(aScr.x, aScr.y);
        ctx.bezierCurveTo(cpOutScr.x, cpOutScr.y, cpInScr.x, cpInScr.y, downScr.x, downScr.y);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (downPos && !isDragging) {
        // Pressed but barely moved — show tentative corner anchor and straight preview
        const downScr = toScreen(downPos.x, downPos.y);
        ctx.setLineDash([4, 6]);
        ctx.strokeStyle = "rgba(255,255,255,0.3)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(aScr.x, aScr.y);
        ctx.bezierCurveTo(cpOutScr.x, cpOutScr.y, downScr.x, downScr.y, downScr.x, downScr.y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = "rgba(80,200,255,0.9)";
        ctx.beginPath();
        ctx.arc(downScr.x, downScr.y, 5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Hovering — dashed preview to cursor
        const curScr = toScreen(cursorPos.x, cursorPos.y);
        ctx.setLineDash([4, 6]);
        ctx.strokeStyle = "rgba(255,255,255,0.28)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(aScr.x, aScr.y);
        ctx.bezierCurveTo(cpOutScr.x, cpOutScr.y, curScr.x, curScr.y, curScr.x, curScr.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    }
  }, [
    pendulums, showPendulumOverlay, TORUS_SIZE, recursiveEnsoEnabled,
    recursiveEnsoIsCapturing, recursiveEnsoSelectedSlot, recursiveEnsoSlots,
    recursiveEnsoMotif, recursiveEnsoGuide, recursiveEnsoEditingSlot, recursiveEnsoEditingPreview, recursiveEnsoRenderMode, ensoVelocitySensitive,
    blendMode, effectiveLineCap, bgColor,
  ]);

  useLayoutEffect(() => {
    drawOverlay();
  }, [
    recursiveEnsoEnabled, recursiveEnsoIsCapturing, recursiveEnsoSelectedSlot,
    recursiveEnsoSlots, recursiveEnsoEditingSlot, recursiveEnsoMotif, recursiveEnsoGuide, recursiveEnsoEditingPreview, bgColor, drawOverlay,
  ]);

  // Track if canvas has been initialized
  const initializedRef = useRef(false);
  
  // Load settings from localStorage on mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem("app6-settings");
      if (saved) {
        const settings = JSON.parse(saved);
        
        // Physics parameters
        if (settings.gravity !== undefined) setGravity(settings.gravity);
        if (settings.coupledPhysics !== undefined) setCoupledPhysics(settings.coupledPhysics);
        if (settings.lineWidth !== undefined) {
          setLineWidth(settings.lineWidth);
          setLineWidthText(settings.lineWidth.toString());
        }
        if (settings.fadeFactor !== undefined) setFadeFactor(settings.fadeFactor);
        if (settings.permanentTrail !== undefined) setPermanentTrail(settings.permanentTrail);
        if (settings.showPin !== undefined) setShowPin(settings.showPin);
        if (settings.showControls !== undefined) setShowControls(settings.showControls);
        if (settings.speed !== undefined) setSpeed(settings.speed);
        if (settings.connectTrails !== undefined) setConnectTrails(settings.connectTrails);
        if (typeof settings.globalColor === "string" && /^#[0-9a-fA-F]{6}$/.test(settings.globalColor)) {
          setGlobalColor(settings.globalColor);
          globalColorRef.current = settings.globalColor;
        }
        if (typeof settings.globalColorActive === "boolean") {
          setGlobalColorActive(settings.globalColorActive);
          globalColorActiveRef.current = settings.globalColorActive;
        }
        // Don't restore showPendulumOverlay - always start with pendulums hidden
        // if (settings.showPendulumOverlay !== undefined) setShowPendulumOverlay(settings.showPendulumOverlay);
        
        // Visual settings
        if (settings.bgColor !== undefined) setBgColor(settings.bgColor);
        if (settings.bgTransparent !== undefined) setBgTransparent(settings.bgTransparent);
        if (settings.randomTrailColor !== undefined) setRandomTrailColor(settings.randomTrailColor);
        if (settings.alternatingColors !== undefined) setAlternatingColors(settings.alternatingColors);
        if (settings.tertiaryColors !== undefined) setTertiaryColors(settings.tertiaryColors);
        if (settings.tertiaryDegrees !== undefined) {
          setTertiaryDegrees(settings.tertiaryDegrees);
          setTertiaryDegreesText(settings.tertiaryDegrees.toString());
        }
        if (settings.alternatePixels !== undefined) {
          setAlternatePixels(settings.alternatePixels);
          setAlternatePixelsText(settings.alternatePixels.toString());
        }
        if (settings.showArrows !== undefined) setShowArrows(settings.showArrows);
        if (settings.arrowSpacing !== undefined) {
          setArrowSpacing(settings.arrowSpacing);
          setArrowSpacingText(settings.arrowSpacing.toString());
        }
        if (settings.arrowSize !== undefined) {
          setArrowSize(settings.arrowSize);
          setArrowSizeText(settings.arrowSize.toString());
        }
        if (settings.speedBrightness !== undefined) setSpeedBrightness(settings.speedBrightness);
        if (settings.brightnessOffset !== undefined) setBrightnessOffset(settings.brightnessOffset);
        if (settings.velocityWidthDefaultsVersion === 2) {
          if (settings.velocityWidth !== undefined) setVelocityWidth(settings.velocityWidth);
          if (settings.velocityWidthMin !== undefined) {
            setVelocityWidthMin(settings.velocityWidthMin);
            setVelocityWidthMinText(settings.velocityWidthMin.toString());
          }
          if (settings.velocityWidthMax !== undefined) {
            setVelocityWidthMax(settings.velocityWidthMax);
            setVelocityWidthMaxText(settings.velocityWidthMax.toString());
          }
        } else {
          // Migrate all earlier settings versions to the base-width default.
          // Only version 2+ settings may restore an explicit Speed → Width choice.
          setVelocityWidth(false);
          setVelocityWidthMin(7);
          setVelocityWidthMax(47);
          setVelocityWidthMinText("7");
          setVelocityWidthMaxText("47");
        }
        if (settings.velocityWidthReverse !== undefined) setVelocityWidthReverse(settings.velocityWidthReverse);
        if (settings.jitterSize !== undefined) setJitterSize(settings.jitterSize);
        if (settings.jitterSizeMin !== undefined) {
          setJitterSizeMin(settings.jitterSizeMin);
          setJitterSizeMinText(settings.jitterSizeMin.toString());
        }
        if (settings.jitterSizeMax !== undefined) {
          setJitterSizeMax(settings.jitterSizeMax);
          setJitterSizeMaxText(settings.jitterSizeMax.toString());
        }
        if (settings.jitterDistance !== undefined) setJitterDistance(settings.jitterDistance);
        if (settings.jitterDistanceMin !== undefined) {
          setJitterDistanceMin(settings.jitterDistanceMin);
          setJitterDistanceMinText(settings.jitterDistanceMin.toString());
        }
        if (settings.jitterDistanceMax !== undefined) {
          setJitterDistanceMax(settings.jitterDistanceMax);
          setJitterDistanceMaxText(settings.jitterDistanceMax.toString());
        }
        if (settings.useCollision !== undefined) setUseCollision(settings.useCollision);
        if (settings.exportMultiplier !== undefined) setExportMultiplier(settings.exportMultiplier);
        
        // Draw mode settings
        if (settings.ensoBrushEnabled !== undefined) {
          setEnsoBrushEnabled(settings.ensoBrushEnabled);
          if (settings.ensoBrushEnabled) setPathSmoothing(0);
        }
        if (typeof settings.ensoTrailBrushEnabled === "boolean") setEnsoTrailBrushEnabled(settings.ensoTrailBrushEnabled);
        if (typeof settings.ensoGravityBrushEnabled === "boolean") {
          setEnsoGravityBrushEnabled(settings.ensoGravityBrushEnabled);
        } else if (typeof settings.ensoTrailBrushEnabled === "boolean") {
          // Older settings used one checkbox for both motion sources.
          setEnsoGravityBrushEnabled(settings.ensoTrailBrushEnabled);
        }
        if (settings.ensoVelocityConfigVersion === 1) {
          if (settings.ensoVelocitySensitive !== undefined) setEnsoVelocitySensitive(settings.ensoVelocitySensitive);
          if (settings.ensoVelocityResponse !== undefined) setEnsoVelocityResponse(settings.ensoVelocityResponse);
        } else {
          // Prior App 6 builds defaulted the sole response slider to 100%;
          // migrate that implicit default to a visibly stronger 200% ramp.
          setEnsoVelocitySensitive(true);
          setEnsoVelocityResponse(200);
        }
        if (settings.ensoDryBrush !== undefined) setEnsoDryBrush(settings.ensoDryBrush);
        if (settings.ensoBristleSpread !== undefined) setEnsoBristleSpread(settings.ensoBristleSpread);
        if (typeof settings.ensoBristleDiameter === "number" && Number.isFinite(settings.ensoBristleDiameter)) {
          setEnsoBristleDiameter(Math.min(111, Math.max(0.1, settings.ensoBristleDiameter)));
        }
        if (typeof settings.ensoOuterBristlesThin === "boolean") {
          setEnsoOuterBristlesThin(settings.ensoOuterBristlesThin);
        }
        if (typeof settings.ensoBristleCount === "number" && Number.isFinite(settings.ensoBristleCount)) {
          setEnsoBristleCount(Math.min(46, Math.max(1, Math.round(settings.ensoBristleCount))));
        }
        if (settings.ensoBristleOpacityVariation !== undefined) setEnsoBristleOpacityVariation(settings.ensoBristleOpacityVariation);
        if (typeof settings.ensoPalette === "string" &&
          ENSO_PALETTES.some(palette => palette.value === settings.ensoPalette)) {
          setEnsoPalette(settings.ensoPalette as EnsoPalette);
        }
        if (typeof settings.ensoSecondaryColor === "string" &&
          /^#[0-9a-fA-F]{6}$/.test(settings.ensoSecondaryColor)) {
          setEnsoSecondaryColor(settings.ensoSecondaryColor);
        }
        if (typeof settings.ensoInkDepletion === "boolean") setEnsoInkDepletion(settings.ensoInkDepletion);
        if (typeof settings.ensoOpacityFade === "number" && Number.isFinite(settings.ensoOpacityFade)) {
          setEnsoOpacityFade(Math.min(100, Math.max(0, settings.ensoOpacityFade)));
        }
        if (settings.collisionDistance !== undefined) {
          setCollisionDistance(settings.collisionDistance);
          setCollisionDistanceText(settings.collisionDistance.toString());
        }
        if (settings.lineCap !== undefined) setLineCap(settings.lineCap);
        if (settings.brushShape !== undefined) setBrushShape(settings.brushShape);
        if (settings.blendMode !== undefined) setBlendMode(settings.blendMode);
        if (settings.stampSpacing !== undefined) {
          setStampSpacing(settings.stampSpacing);
          setStampSpacingText(settings.stampSpacing.toString());
        }
        if (settings.rotateToPath !== undefined) setRotateToPath(settings.rotateToPath);
        if (settings.fineOpacity !== undefined) setFineOpacity(Math.min(1, Math.max(0.01, settings.fineOpacity)));
        if (settings.imageStampEnabled !== undefined) setImageStampEnabled(settings.imageStampEnabled);
        if (settings.imageStampSrc !== undefined) setImageStampSrc(settings.imageStampSrc);
        if (settings.imageStampAnchorA !== undefined) setImageStampAnchorA(settings.imageStampAnchorA);
        if (settings.imageStampAnchorB !== undefined) setImageStampAnchorB(settings.imageStampAnchorB);
        if (settings.imageStampBgColor !== undefined) setImageStampBgColor(settings.imageStampBgColor);
        if (settings.imageStampBgTolerance !== undefined) setImageStampBgTolerance(settings.imageStampBgTolerance);
        if (settings.stampCurveAdapt !== undefined) setStampCurveAdapt(settings.stampCurveAdapt);
        if (settings.curveAdaptSegLen !== undefined) setCurveAdaptSegLen(settings.curveAdaptSegLen);
        if (settings.curveAdaptMaxSegLen !== undefined) setCurveAdaptMaxSegLen(settings.curveAdaptMaxSegLen);
        if (settings.curveAdaptMinSeg !== undefined) setCurveAdaptMinSeg(settings.curveAdaptMinSeg);
        if (settings.curveAdaptRdpTol !== undefined) setCurveAdaptRdpTol(settings.curveAdaptRdpTol);
        if (settings.antiAliasing !== undefined) setAntiAliasing(settings.antiAliasing);
        if (settings.minSegmentLength !== undefined) setMinSegmentLength(settings.minSegmentLength);
        if (settings.maxSegmentLength !== undefined) setMaxSegmentLength(settings.maxSegmentLength);
        if (settings.enabledAngles !== undefined) setEnabledAngles(settings.enabledAngles);
        
        // Custom angles
        if (settings.customAngle1 !== undefined) setCustomAngle1(settings.customAngle1);
        if (settings.customAngle1Text !== undefined) setCustomAngle1Text(settings.customAngle1Text);
        if (settings.customAngle1Enabled !== undefined) setCustomAngle1Enabled(settings.customAngle1Enabled);
        if (settings.customAngle2 !== undefined) setCustomAngle2(settings.customAngle2);
        if (settings.customAngle2Text !== undefined) setCustomAngle2Text(settings.customAngle2Text);
        if (settings.customAngle2Enabled !== undefined) setCustomAngle2Enabled(settings.customAngle2Enabled);
        if (settings.customAngle3 !== undefined) setCustomAngle3(settings.customAngle3);
        if (settings.customAngle3Text !== undefined) setCustomAngle3Text(settings.customAngle3Text);
        if (settings.customAngle3Enabled !== undefined) setCustomAngle3Enabled(settings.customAngle3Enabled);
        
        // Golden Ratio Color Interval
        if (settings.grColorEnabled !== undefined) setGrColorEnabled(settings.grColorEnabled);
        if (settings.grColorScale !== undefined) {
          setGrColorScale(settings.grColorScale);
          setGrColorScaleText(settings.grColorScale.toString());
        }
        if (settings.grColorSpread !== undefined) setGrColorSpread(settings.grColorSpread);
        
        // Dash mode
        if (settings.dashEnabled !== undefined) setDashEnabled(settings.dashEnabled);
        if (settings.dashOnLength !== undefined) {
          setDashOnLength(settings.dashOnLength);
          setDashOnLengthText(settings.dashOnLength.toString());
        }
        if (settings.dashOffLength !== undefined) {
          setDashOffLength(settings.dashOffLength);
          setDashOffLengthText(settings.dashOffLength.toString());
        }
        if (settings.dashGREnabled !== undefined) setDashGREnabled(settings.dashGREnabled);
        
        // Pendulums
        if (settings.pendulums !== undefined) setPendulums(settings.pendulums);
      }
    } catch (e) {
      console.error("Failed to load settings from localStorage:", e);
    }
  }, []); // Run only once on mount
  
  // Save settings to localStorage whenever they change
  useEffect(() => {
    try {
      const settings = {
        gravity, coupledPhysics, lineWidth, fadeFactor, permanentTrail, showPin, showControls, speed,
        connectTrails, showPendulumOverlay, globalColor, globalColorActive, bgColor, bgTransparent, alternatingColors, tertiaryColors,
        randomTrailColor,
        tertiaryDegrees, alternatePixels, showArrows, arrowSpacing, arrowSize, speedBrightness, brightnessOffset,
        velocityWidthDefaultsVersion: 2,
        velocityWidth, velocityWidthMin, velocityWidthMax, velocityWidthReverse, ensoBrushEnabled, ensoTrailBrushEnabled, ensoGravityBrushEnabled,
        ensoVelocityConfigVersion: 1, ensoVelocitySensitive, ensoVelocityResponse, ensoDryBrush,
        ensoBristleSpread, ensoBristleDiameter, ensoOuterBristlesThin, ensoBristleCount, ensoBristleOpacityVariation,
        ensoPalette, ensoSecondaryColor, ensoInkDepletion, ensoOpacityFade,
        jitterSize, jitterSizeMin, jitterSizeMax, jitterDistance, jitterDistanceMin, jitterDistanceMax, useCollision,
        exportMultiplier, drawMode, collisionDistance, lineCap, brushShape, blendMode, stampSpacing, rotateToPath, fineOpacity,
        imageStampEnabled, imageStampSrc, imageStampAnchorA, imageStampAnchorB, imageStampBgColor, imageStampBgTolerance,
        stampCurveAdapt, curveAdaptSegLen, curveAdaptMaxSegLen, curveAdaptMinSeg, curveAdaptRdpTol,
        antiAliasing, enabledAngles,
        minSegmentLength, maxSegmentLength,
        customAngle1, customAngle1Text, customAngle1Enabled,
        customAngle2, customAngle2Text, customAngle2Enabled,
        customAngle3, customAngle3Text, customAngle3Enabled,
        grColorEnabled, grColorScale, grColorSpread,
        dashEnabled, dashOnLength, dashOffLength, dashGREnabled,
        pendulums
      };
      localStorage.setItem("app6-settings", JSON.stringify(settings));
    } catch (e) {
      console.error("Failed to save settings to localStorage:", e);
    }
  }, [gravity, coupledPhysics, lineWidth, fadeFactor, permanentTrail, showPin, showControls, speed,
      connectTrails, showPendulumOverlay, globalColor, globalColorActive, bgColor, bgTransparent, alternatingColors, tertiaryColors,
      randomTrailColor,
      tertiaryDegrees, alternatePixels, showArrows, arrowSpacing, arrowSize, speedBrightness, brightnessOffset,
      velocityWidth, velocityWidthMin, velocityWidthMax, velocityWidthReverse, ensoBrushEnabled, ensoTrailBrushEnabled, ensoGravityBrushEnabled,
      ensoVelocitySensitive, ensoVelocityResponse, ensoDryBrush, ensoBristleSpread,
      ensoBristleDiameter, ensoOuterBristlesThin, ensoBristleCount, ensoBristleOpacityVariation,
      ensoPalette, ensoSecondaryColor, ensoInkDepletion, ensoOpacityFade,
      jitterSize, jitterSizeMin, jitterSizeMax, jitterDistance, jitterDistanceMin, jitterDistanceMax, useCollision,
      exportMultiplier, drawMode, collisionDistance, lineCap, brushShape, blendMode, stampSpacing, rotateToPath, fineOpacity,
      imageStampEnabled, imageStampSrc, imageStampAnchorA, imageStampAnchorB, imageStampBgColor, imageStampBgTolerance,
      stampCurveAdapt, curveAdaptSegLen, curveAdaptMaxSegLen, curveAdaptMinSeg, curveAdaptRdpTol,
      antiAliasing, enabledAngles,
      minSegmentLength, maxSegmentLength,
      customAngle1, customAngle1Text, customAngle1Enabled,
      customAngle2, customAngle2Text, customAngle2Enabled,
      customAngle3, customAngle3Text, customAngle3Enabled,
      grColorEnabled, grColorScale, grColorSpread,
      dashEnabled, dashOnLength, dashOffLength, dashGREnabled,
      pendulums]);
  
  // Redraw anchor editor canvas whenever image, anchors, or mipmaps change
  useEffect(() => {
    const canvas = anchorCanvasRef.current;
    if (!canvas) return;
    const ctx2 = canvas.getContext("2d");
    if (!ctx2) return;
    const W = canvas.width, H = canvas.height;
    ctx2.clearRect(0, 0, W, H);

    // Checkerboard background
    const sq = 10;
    for (let row = 0; row < H / sq; row++) {
      for (let col = 0; col < W / sq; col++) {
        ctx2.fillStyle = (row + col) % 2 === 0 ? "#555" : "#333";
        ctx2.fillRect(col * sq, row * sq, sq, sq);
      }
    }

    const drawDotsAndArrow = () => {
      const ax = imageStampAnchorA.x * W, ay = imageStampAnchorA.y * H;
      const bx = imageStampAnchorB.x * W, by = imageStampAnchorB.y * H;
      // Arrow line
      ctx2.strokeStyle = "rgba(255,255,255,0.8)";
      ctx2.lineWidth = 1.5;
      ctx2.beginPath();
      ctx2.moveTo(ax, ay);
      ctx2.lineTo(bx, by);
      ctx2.stroke();
      // Arrow head at B
      const ang = Math.atan2(by - ay, bx - ax);
      ctx2.fillStyle = "rgba(255,255,255,0.8)";
      ctx2.beginPath();
      ctx2.moveTo(bx, by);
      ctx2.lineTo(bx - 10 * Math.cos(ang - 0.4), by - 10 * Math.sin(ang - 0.4));
      ctx2.lineTo(bx - 10 * Math.cos(ang + 0.4), by - 10 * Math.sin(ang + 0.4));
      ctx2.closePath();
      ctx2.fill();
      // A dot (green)
      ctx2.beginPath();
      ctx2.arc(ax, ay, 7, 0, Math.PI * 2);
      ctx2.fillStyle = "#22c55e";
      ctx2.fill();
      ctx2.strokeStyle = "#fff";
      ctx2.lineWidth = 1.5;
      ctx2.stroke();
      ctx2.fillStyle = "#fff";
      ctx2.font = "bold 9px monospace";
      ctx2.textAlign = "center";
      ctx2.textBaseline = "middle";
      ctx2.fillText("A", ax, ay);
      // B dot (orange)
      ctx2.beginPath();
      ctx2.arc(bx, by, 7, 0, Math.PI * 2);
      ctx2.fillStyle = "#f97316";
      ctx2.fill();
      ctx2.strokeStyle = "#fff";
      ctx2.lineWidth = 1.5;
      ctx2.stroke();
      ctx2.fillStyle = "#fff";
      ctx2.fillText("B", bx, by);
    };

    if (imageStampSrc) {
      const img = new Image();
      img.onload = () => {
        if (imageStampMipmapsRef.current.length > 0) {
          // Draw processed (largest mipmap = most detail)
          ctx2.drawImage(imageStampMipmapsRef.current[0], 0, 0, W, H);
        } else {
          ctx2.drawImage(img, 0, 0, W, H);
        }
        drawDotsAndArrow();
      };
      img.src = imageStampSrc;
    } else {
      drawDotsAndArrow();
    }
  }, [imageStampSrc, imageStampAnchorA, imageStampAnchorB, imageStampMipmapVersion, showImageStampPanel]);

  // Close stamp panel when clicking outside it
  useEffect(() => {
    if (!showImageStampPanel) return;
    const handleOutside = (e: PointerEvent) => {
      if (
        stampPanelRef.current && !stampPanelRef.current.contains(e.target as Node) &&
        stampButtonRef.current && !stampButtonRef.current.contains(e.target as Node)
      ) {
        setShowImageStampPanel(false);
      }
    };
    document.addEventListener("pointerdown", handleOutside);
    return () => document.removeEventListener("pointerdown", handleOutside);
  }, [showImageStampPanel]);

  // Regenerate image stamp mipmaps whenever src, bg color, or tolerance changes
  useEffect(() => {
    if (!imageStampSrc) {
      imageStampMipmapsRef.current = [];
      return;
    }
    const bgMatch = imageStampBgColor.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
    const bgR = bgMatch ? parseInt(bgMatch[1], 16) : 255;
    const bgG = bgMatch ? parseInt(bgMatch[2], 16) : 255;
    const bgB = bgMatch ? parseInt(bgMatch[3], 16) : 255;
    generateImageStampMipmaps(imageStampSrc, bgR, bgG, bgB, imageStampBgTolerance)
      .then(mipmaps => {
        imageStampMipmapsRef.current = mipmaps;
        setImageStampMipmapVersion(v => v + 1);
      })
      .catch(() => {
        imageStampMipmapsRef.current = [];
        setImageStampMipmapVersion(v => v + 1);
      });
  }, [imageStampSrc, imageStampBgColor, imageStampBgTolerance]);

  // Store latest callbacks in refs so animation loop doesn't need to restart
  const stepRef = useRef(step);
  const drawRef = useRef(draw);
  const drawOverlayRef = useRef(drawOverlay);
  const speedRef = useRef(speed);
  const frozenRef = useRef(isFrozen);
  // Gravity pen refs
  const gravPenStepRef = useRef(gravityPenStep);
  const gravPenDrawRef = useRef(gravityPenDraw);
  const injectVelocityRef = useRef<(nx: number, ny: number, dvx: number, dvy: number) => void>(() => {});
  const runDistortLoopRef = useRef<() => void>(() => {});

  useEffect(() => { stepRef.current = step; }, [step]);
  useEffect(() => { drawRef.current = draw; }, [draw]);
  useEffect(() => { drawOverlayRef.current = drawOverlay; }, [drawOverlay]);
  useEffect(() => { speedRef.current = speed; }, [speed]);
  useEffect(() => { frozenRef.current = isFrozen; }, [isFrozen]);
  // Pen-up, freeze and auto-draw toggles end the current structural strokes.
  useEffect(() => { recorderRef.current?.finishStroke(); }, [isFrozen, drawingPaused, isAutoDrawing]);
  useEffect(() => { gravPenStepRef.current = gravityPenStep; }, [gravityPenStep]);
  useEffect(() => { gravPenDrawRef.current = gravityPenDraw; }, [gravityPenDraw]);
  // injectVelocityRef and runDistortLoopRef are assigned directly after their definitions below
  // Gravity pen param refs
  useEffect(() => { gravityPenModeRef.current = gravityPenMode; }, [gravityPenMode]);
  useEffect(() => { gravGRef.current = gravG; }, [gravG]);
  useEffect(() => { gravMaxSpeedRef.current = gravMaxSpeed; }, [gravMaxSpeed]);
  useEffect(() => { gravMinDistRef.current = gravMinDist; }, [gravMinDist]);
  useEffect(() => { gravEccentricityRef.current = gravEccentricity; }, [gravEccentricity]);
  useEffect(() => { gravMoonMassLogRef.current = gravMoonMassLog; }, [gravMoonMassLog]);
  useEffect(() => { selectedMoonIdxRef.current = selectedMoonIdx; }, [selectedMoonIdx]);

  // Sync individual moon mass text box when selection changes
  useEffect(() => {
    if (selectedMoonIdx !== null && moonsRef.current[selectedMoonIdx]) {
      setSelectedMoonMassText(moonsRef.current[selectedMoonIdx].mass.toFixed(1));
    }
  }, [selectedMoonIdx, selectedMoonMass]);
  useEffect(() => {
    if (moonColorPicker !== null) {
      const t = setTimeout(() => { moonColorInputRef.current?.click(); }, 50);
      return () => clearTimeout(t);
    }
  }, [moonColorPicker]);

  // Cleanup fine-opacity long-press timers on unmount
  useEffect(() => {
    return () => {
      clearTimeout(fineOpacityDelayRef.current!);
      clearInterval(fineOpacityIntervalRef.current!);
    };
  }, []);
  useEffect(() => {
    drawingPausedRef.current = drawingPaused;
    if (drawingPaused) {
      // Clear position history so resuming pen-down never connects to the old tip position
      prevUnwrappedRef.current = [];
      // Reset dash accumulators so pen-down resume starts fresh
      dashDistAccumRef.current = [];
      dashPenDownRef.current = [];
      dashGROnThreshRef.current = [];
      dashGROffThreshRef.current = [];
      stampAccumRef.current = [];
    }
  }, [drawingPaused]);
  useEffect(() => { bucketModeRef.current = bucketMode; }, [bucketMode]);
  useEffect(() => { isDraggingRef.current = isDragging; }, [isDragging]);

  // Keep grid overlay positioned over the torus square via a RAF loop so it
  // follows panning without any React re-renders
  useEffect(() => {
    if (!showGrid) return;
    let rafId: number;
    const sync = () => {
      const el = gridOverlayRef.current;
      if (el) {
        el.style.left = `${Math.round(torusOffsetRef.current.x)}px`;
        el.style.top  = `${Math.round(torusOffsetRef.current.y)}px`;
      }
      rafId = requestAnimationFrame(sync);
    };
    rafId = requestAnimationFrame(sync);
    return () => cancelAnimationFrame(rafId);
  }, [showGrid]);

  const refreshEdgePowder = useCallback(() => {
    const sourceCanvas = canvasRef.current;
    const effectCanvas = edgePowderCanvasRef.current;
    if (!sourceCanvas || !effectCanvas) return;
    const effectCtx = effectCanvas.getContext("2d");
    if (!effectCtx) return;
    const offsetX = Math.round(torusOffsetRef.current.x);
    const offsetY = Math.round(torusOffsetRef.current.y);
    effectCtx.clearRect(offsetX, offsetY, TORUS_SIZE, TORUS_HEIGHT);
    if (!edgePowderEnabled) return;
    const sourceCtx = sourceCanvas.getContext("2d");
    if (!sourceCtx) return;
    const source = sourceCtx.getImageData(offsetX, offsetY, TORUS_SIZE, TORUS_HEIGHT);
    const overlay = createEdgePowderOverlay(source.data, TORUS_SIZE, TORUS_HEIGHT, edgePowderOptionsRef.current);
    effectCtx.putImageData(new ImageData(overlay, TORUS_SIZE, TORUS_HEIGHT), offsetX, offsetY);
  }, [TORUS_SIZE, edgePowderEnabled]);

  const scheduleEdgePowderRefresh = useCallback(() => {
    if (edgePowderTimerRef.current) clearTimeout(edgePowderTimerRef.current);
    edgePowderTimerRef.current = setTimeout(() => {
      edgePowderTimerRef.current = null;
      refreshEdgePowder();
    }, 280);
  }, [refreshEdgePowder]);
  scheduleEdgePowderRef.current = scheduleEdgePowderRefresh;

  useEffect(() => {
    if (edgePowderEnabled) scheduleEdgePowderRefresh();
    else refreshEdgePowder();
    return () => {
      if (edgePowderTimerRef.current) clearTimeout(edgePowderTimerRef.current);
      edgePowderTimerRef.current = null;
    };
  }, [
    edgePowderEnabled, edgePowderWidth, edgePowderDensity, edgePowderScatter,
    edgePowderSoftness, edgePowderOrganic, refreshEdgePowder, scheduleEdgePowderRefresh,
  ]);

  // Canvas setup - runs once on mount
  useEffect(() => {
    const canvas = canvasRef.current;
    const overlayCanvas = overlayCanvasRef.current;
    if (!canvas) return;

    // Set up canvas size and center the torus
    const resize = () => {
      const prevWidth = canvas.width;
      const prevHeight = canvas.height;
      const prevOffsetX = torusOffsetRef.current.x;
      const prevOffsetY = torusOffsetRef.current.y;
      
      // Save current drawing before resize
      let savedImageData: ImageData | null = null;
      const ctx = canvas.getContext("2d");
      if (ctx && initializedRef.current) {
        savedImageData = ctx.getImageData(
          prevOffsetX, prevOffsetY, TORUS_SIZE, TORUS_HEIGHT
        );
      }
      
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      setCanvasViewport({ width: canvas.width, height: canvas.height });
      if (overlayCanvas) {
        overlayCanvas.width = window.innerWidth;
        overlayCanvas.height = window.innerHeight;
      }
      const recursivePreviewCanvas = recursiveEnsoPreviewCanvasRef.current;
      if (recursivePreviewCanvas) {
        recursivePreviewCanvas.width = window.innerWidth;
        recursivePreviewCanvas.height = window.innerHeight;
      }
      const edgeCanvas = edgePowderCanvasRef.current;
      if (edgeCanvas) {
        edgeCanvas.width = window.innerWidth;
        edgeCanvas.height = window.innerHeight;
      }
      const railCanvas = railroadCanvasRef.current;
      if (railCanvas) {
        railCanvas.width = window.innerWidth;
        railCanvas.height = window.innerHeight;
      }
      // Center the torus square on screen
      torusOffsetRef.current = frameOffset(canvas.width, canvas.height, TORUS_SIZE, TORUS_HEIGHT);
      
      // Refill background and restore saved drawing
      if (ctx) {
        ctx.fillStyle = "#111";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = "#000";
        ctx.fillRect(torusOffsetRef.current.x, torusOffsetRef.current.y, TORUS_SIZE, TORUS_HEIGHT);
        
        // Restore the saved torus content
        if (savedImageData) {
          ctx.putImageData(savedImageData, torusOffsetRef.current.x, torusOffsetRef.current.y);
        }
      }
      scheduleEdgePowderRef.current();
      drawOverlayRef.current();
    };
    resize();
    window.addEventListener("resize", resize);

    // Clear canvas on first mount (start with clean slate, frozen, pendulums hidden)
    if (!initializedRef.current) {
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#111";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        // Use default background color for clear canvas
        ctx.fillStyle = "#4a4744"; // Default warm gray
        ctx.fillRect(torusOffsetRef.current.x, torusOffsetRef.current.y, TORUS_SIZE, TORUS_HEIGHT);
      }
      
      // Also initialize export canvas with default multiplier (2x = 1200px)
      const exportCanvas = exportCanvasRef.current;
      const exportSize = TORUS_SIZE * 2;
      const exportHeight = TORUS_HEIGHT * 2; // Default 2x
      exportCanvas.width = exportSize;
      exportCanvas.height = exportHeight;
      const exportCtx = exportCanvas.getContext("2d");
      if (exportCtx) {
        exportCtx.fillStyle = "#4a4744"; // Default warm gray background
        exportCtx.fillRect(0, 0, exportSize, exportHeight);
      }
      exportCanvasSizedRef.current = true;
      
      // Initialize collision canvas (same size as torus)
      const collisionCanvas = collisionCanvasRef.current;
      collisionCanvas.width = TORUS_SIZE;
      collisionCanvas.height = TORUS_HEIGHT;
      const collisionCtx = collisionCanvas.getContext("2d");
      if (collisionCtx) {
        collisionCtx.clearRect(0, 0, TORUS_SIZE, TORUS_HEIGHT); // Start fully transparent
      }
      collisionCanvasSizedRef.current = true;
      
      initializedRef.current = true;
    }

    // Animation loop - uses refs so it never needs to restart
    // Run physics/draw when not frozen OR when dragging pendulum (so trails continue during drag)
    const loop = () => {
      if (gravityPenModeRef.current) {
        // Gravity pen mode: run its own physics (respects frozen)
        if (!frozenRef.current) {
          gravPenStepRef.current(0.02 * speedRef.current);
          if (distortModeRef.current) {
            // Moons act as distortion cursors — inject their displacement into the warp field
            const moons = moonsRef.current;
            const T = TORUS_SIZE;
            for (const m of moons) {
              if (!m.hasPrev) continue;
              // Minimum-image displacement so crossing frames don't inject ~TORUS_SIZE spikes
              const halfTorus = T / 2;
              let dvx = m.x - m.prevX;
              let dvy = m.y - m.prevY;
              if (dvx > halfTorus) dvx -= T;
              else if (dvx < -halfTorus) dvx += T;
              if (dvy > halfTorus) dvy -= T;
              else if (dvy < -halfTorus) dvy += T;
              dvx *= 1.8;
              dvy *= 1.8;
              injectVelocityRef.current(m.x / T, m.y / T, dvx, dvy);
            }
            if (!distortAnimRef.current) {
              distortAnimRef.current = requestAnimationFrame(runDistortLoopRef.current);
            }
          } else if (!drawingPausedRef.current) {
            gravPenDrawRef.current();
          }
        }
      } else if (!frozenRef.current || isDraggingRef.current) {
        stepRef.current(0.02 * speedRef.current);
        if (!drawingPausedRef.current) drawRef.current();
      }
      drawOverlayRef.current();
      kolamAnimationRef.current?.();
      if (!frozenRef.current || isDraggingRef.current || kolamAnimationRef.current) {
        scheduleEdgePowderRef.current();
      }
      animationRef.current = requestAnimationFrame(loop);
    };
    animationRef.current = requestAnimationFrame(loop);

    return () => {
      window.removeEventListener("resize", resize);
      cancelAnimationFrame(animationRef.current);
      cancelAnimationFrame(distortAnimRef.current);
    };
  }, [TORUS_SIZE, TORUS_HEIGHT]); // Frame dimensions (change together on format switch)

  // Initialize/update high-res export canvas when multiplier or background changes
  useEffect(() => {
    const exportSize = TORUS_SIZE * exportMultiplier;
    const exportHeight = TORUS_HEIGHT * exportMultiplier;
    const exportCanvas = exportCanvasRef.current;
    const needsResize = exportCanvas.width !== exportSize || exportCanvas.height !== exportHeight;
    
    if (needsResize || !exportCanvasSizedRef.current) {
      // Save current content if exists and canvas was previously sized
      let savedData: ImageData | null = null;
      const prevSize = exportCanvas.width;
      if (exportCanvasSizedRef.current && prevSize > 0) {
        const ctx = exportCanvas.getContext("2d");
        if (ctx) {
          try {
            savedData = ctx.getImageData(0, 0, prevSize, prevSize);
          } catch (e) {
            // Canvas might be empty
          }
        }
      }
      
      // Resize canvas
      exportCanvas.width = exportSize;
      exportCanvas.height = exportHeight;
      
      const ctx = exportCanvas.getContext("2d");
      if (ctx) {
        // Fill with background
        if (bgTransparent) {
          ctx.clearRect(0, 0, exportSize, exportHeight);
        } else {
          ctx.fillStyle = bgColor;
          ctx.fillRect(0, 0, exportSize, exportHeight);
        }
        
        // Scale and restore previous content if available
        if (savedData && prevSize > 0) {
          const tempCanvas = document.createElement("canvas");
          tempCanvas.width = prevSize;
          tempCanvas.height = prevSize;
          const tempCtx = tempCanvas.getContext("2d");
          if (tempCtx) {
            tempCtx.putImageData(savedData, 0, 0);
            ctx.drawImage(tempCanvas, 0, 0, prevSize, prevSize, 0, 0, exportSize, exportHeight);
          }
        }
      }
      
      exportCanvasSizedRef.current = true;
    }
  }, [exportMultiplier, TORUS_SIZE, bgColor, bgTransparent]);

  // Sync pendulum count with physics state
  useEffect(() => {
    const n = pendulums.length;
    if (anglesRef.current.length !== n) {
      // Adjust arrays
      while (anglesRef.current.length < n) {
        anglesRef.current.push(Math.PI / 2);
        velocitiesRef.current.push(0);
      }
      while (anglesRef.current.length > n) {
        anglesRef.current.pop();
        velocitiesRef.current.pop();
      }
    }
  }, [pendulums.length]);

  const addPendulum = () => {
    setPendulums([...pendulums, { length: 100, mass: 1, color: "#f5f0e6", showTrail: true }]); // Warm ivory default
  };

  const removePendulum = () => {
    if (pendulums.length > 1) {
      setPendulums(pendulums.slice(0, -1));
    }
  };

  const updatePendulum = (index: number, updates: Partial<PendulumState>) => {
    setPendulums(pendulums.map((p, i) => i === index ? { ...p, ...updates } : p));
  };

  const updateExportShareResult = (result: SaveResult) => {
    if (result.outcome === "shared") {
      setPendingShareFile(null);
      setExportShareStatus("Shared. In the iPad share sheet, choose Save Image to add it to Photos.");
    } else if (result.outcome === "cancelled") {
      setPendingShareFile(result.file ?? null);
      setExportShareStatus("Share cancelled. The image is ready; tap Retry Share to Camera Roll when you’re ready.");
    } else if (result.outcome === "share-unavailable") {
      setPendingShareFile(result.file ?? null);
      setExportShareStatus("File sharing is unavailable in this browser. No download was started.");
    } else if (result.outcome === "share-failed") {
      setPendingShareFile(result.file ?? null);
      setExportShareStatus("The share sheet did not open. The image is ready; tap Retry Share to Camera Roll.");
    } else if (result.outcome === "downloaded") {
      setPendingShareFile(null);
      setExportShareStatus("Download started.");
    } else {
      setPendingShareFile(null);
      setExportShareStatus("The image could not be prepared for sharing.");
    }
  };

  const retryExportShare = () => {
    const file = pendingShareFile;
    if (!file) return;
    if (!navigator.share) {
      updateExportShareResult({ outcome: "share-unavailable", file });
      return;
    }
    try {
      if (navigator.canShare && !navigator.canShare({ files: [file] })) {
        updateExportShareResult({ outcome: "share-unavailable", file });
        return;
      }
    } catch {
      updateExportShareResult({ outcome: "share-unavailable", file });
      return;
    }
    // Call Web Share directly in the tap handler before any awaits or processing.
    let shareAttempt: Promise<void>;
    try {
      shareAttempt = navigator.share({ files: [file], title: "Pendulum Chaos Texture" });
    } catch (error) {
      const outcome = error && typeof error === "object" &&
        "name" in error && (error as { name?: string }).name === "AbortError"
        ? "cancelled"
        : error && typeof error === "object" &&
          "name" in error &&
          ["TypeError", "NotSupportedError"].includes((error as { name?: string }).name ?? "")
          ? "share-unavailable"
        : "share-failed";
      updateExportShareResult({ outcome, file });
      return;
    }
    void shareAttempt.then(
      () => updateExportShareResult({ outcome: "shared", file }),
      (error: unknown) => {
        const outcome = error && typeof error === "object" &&
          "name" in error && (error as { name?: string }).name === "AbortError"
          ? "cancelled"
          : error && typeof error === "object" &&
            "name" in error &&
            ["TypeError", "NotSupportedError"].includes((error as { name?: string }).name ?? "")
            ? "share-unavailable"
          : "share-failed";
        updateExportShareResult({ outcome, file });
      },
    );
  };

  const railroad = useRailroadView({
    recorder: recorderRef.current, enabled: railroadView, ribbon: drawingSettings.ribbon,
    lineWidth: railLineWidth, background: bgColor, canvasRef: railroadCanvasRef, torusOffsetRef,
    frameWidth: TORUS_SIZE, frameHeight: TORUS_HEIGHT,
    viewportKey: `${canvasViewport.width}x${canvasViewport.height}`,
  });

  const exportTexture = () => { void exportImage(); };
  // Top-bar quick save: JPEG at exactly 0.95 quality, current rectangular frame (square or HDTV).
  const exportJpeg95 = () => { void exportImage({ mimeType: 'image/jpeg', quality: 0.95 }); };
  const exportImage = async (opts?: { mimeType: 'image/jpeg'; quality: number }) => {
    setPendingShareFile(null);
    setExportShareStatus("Preparing the image. On iPad, choose Save Image in the share sheet to save it to Photos.");
    // Use high-res export canvas if available, otherwise fall back to display canvas
    const hiResCanvas = exportCanvasRef.current;
    const exportSize = TORUS_SIZE * exportMultiplier;
    const exportHeight = TORUS_HEIGHT * exportMultiplier;
    
    // Determine which canvas to export from.
    // If distortion has been applied, the display canvas is the source of truth —
    // the high-res canvas does NOT receive warp pixel changes.
    let sourceCanvas: HTMLCanvasElement;
    let sourceX = 0, sourceY = 0, sourceWidth = exportSize, sourceHeight = exportHeight;
    
    const displayCanvas = canvasRef.current;
    if (!displayCanvas) return;

    if (!hasDistortedRef.current && hiResCanvas && hiResCanvas.width === exportSize) {
      // No distortion applied — use high-res canvas for best quality
      sourceCanvas = hiResCanvas;
    } else {
      // Distortion has been applied (or high-res canvas is wrong size) —
      // use display canvas which reflects the actual warped visual state
      sourceCanvas = displayCanvas;
      sourceX = torusOffsetRef.current.x;
      sourceY = torusOffsetRef.current.y;
      sourceWidth = TORUS_SIZE;
      sourceHeight = TORUS_HEIGHT;
    }
    
    // Create final export canvas
    const finalCanvas = document.createElement("canvas");
    finalCanvas.width = exportSize;
    finalCanvas.height = exportHeight;
    const finalCtx = finalCanvas.getContext("2d");
    if (!finalCtx) return;
    // JPEG has no alpha: flatten a transparent background onto the chosen colour.
    if (opts && bgTransparent) { finalCtx.fillStyle = bgColor; finalCtx.fillRect(0, 0, exportSize, exportHeight); }
    
    if (railroadView) {
      // Railroad view exports rails from the full current record (never a stale result).
      setExportShareStatus("Laying rails from the full current recorded paths...");
      let artwork;
      try { artwork = await railroad.getFreshArtwork(); }
      catch (err) { setExportShareStatus(`Rails not saved: ${err instanceof Error ? err.message : String(err)}`); return; }
      const keepAlpha = bgTransparent && !opts;
      paintRailroadArtwork(finalCtx, artwork, { lineWidth: railLineWidth, scale: exportMultiplier,
        background: keepAlpha ? undefined : bgColor });
      const railMime = opts ? opts.mimeType : (bgTransparent ? "image/png" : "image/jpeg");
      const railResult = await saveCanvasAs(
        finalCanvas, "Pendulum Chaos Railroad",
        `pendulum_railroad_${exportSize}x${exportHeight}px${opts ? '_q95' : ''}.${railMime === "image/png" ? "png" : "jpg"}`,
        railMime as 'image/jpeg' | 'image/png', opts ? opts.quality : 1.0, { iosShareOnly: true },
      );
      updateExportShareResult(railResult);
      return;
    }

    // Copy from source
    if (sourceCanvas === hiResCanvas) {
      finalCtx.drawImage(sourceCanvas, 0, 0);
    } else {
      finalCtx.drawImage(
        sourceCanvas,
        sourceX, sourceY, sourceWidth, sourceHeight,
        0, 0, exportSize, exportHeight
      );
    }

    // Manual live-simplified strokes live on a transparent layer so the slider
    // can redraw from the raw master; include that visible layer in raster saves.
    const liveLayer = liveSimplificationCanvasRef.current;
    if (liveLayer && recorderRef.current?.document.strokes.some(stroke => stroke.source === 'live-pointer-master')) {
      finalCtx.drawImage(
        liveLayer,
        torusOffsetRef.current.x, torusOffsetRef.current.y, TORUS_SIZE, TORUS_HEIGHT,
        0, 0, exportSize, exportHeight,
      );
    }

    if (edgePowderEnabled) {
      const base = finalCtx.getImageData(0, 0, exportSize, exportHeight);
      const settings = edgePowderOptionsRef.current;
      const overlay = createEdgePowderOverlay(base.data, exportSize, exportHeight, {
        ...settings,
        width: settings.width * exportMultiplier,
        scatter: settings.scatter * exportMultiplier,
      });
      compositeEdgePowderInPlace(base.data, overlay);
      finalCtx.putImageData(base, 0, 0);
    }
    
    // Use PNG for transparent backgrounds, JPEG for solid colors
    const mimeType = opts ? opts.mimeType : (bgTransparent ? "image/png" : "image/jpeg");
    const fileExt = mimeType === "image/png" ? "png" : "jpg";
    const fileName = `pendulum_chaos_${exportSize}x${exportHeight}px${opts ? '_q95' : ''}.${fileExt}`;
    
    const result = await saveCanvasAs(
      finalCanvas,
      "Pendulum Chaos Texture",
      fileName,
      mimeType as 'image/jpeg' | 'image/png',
      opts ? opts.quality : 1.0,
      { iosShareOnly: true },
    );
    updateExportShareResult(result);
  };

  // Video recording functions
  const startVideoRecording = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || isRecording) return;
    
    try {
      // Create a stream from the canvas at 30fps
      const stream = canvas.captureStream(30);
      
      // Determine best codec - prefer webm/vp9, fallback to webm/vp8
      let mimeType = 'video/webm;codecs=vp9';
      if (!MediaRecorder.isTypeSupported(mimeType)) {
        mimeType = 'video/webm;codecs=vp8';
        if (!MediaRecorder.isTypeSupported(mimeType)) {
          mimeType = 'video/webm';
          if (!MediaRecorder.isTypeSupported(mimeType)) {
            mimeType = 'video/mp4';
          }
        }
      }
      
      const mediaRecorder = new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: 8000000 // 8 Mbps for good quality
      });
      
      recordedChunksRef.current = [];
      
      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          recordedChunksRef.current.push(event.data);
        }
      };
      
      mediaRecorder.onstop = async () => {
        const blob = new Blob(recordedChunksRef.current, { type: mimeType });
        const fileName = `pendulum_chaos_${Date.now()}.webm`;
        const file = new File([blob], fileName, { type: mimeType });
        
        // Try Web Share API (iOS/iPadOS - saves to camera roll or Files)
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          try {
            await navigator.share({
              files: [file],
              title: "Pendulum Chaos Video"
            });
            return;
          } catch (err) {
            console.log("Share cancelled or failed:", err);
          }
        }
        
        // Fallback for desktop - standard download
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.download = fileName;
        link.href = url;
        link.click();
        URL.revokeObjectURL(url);
      };
      
      mediaRecorderRef.current = mediaRecorder;
      mediaRecorder.start(100); // Collect data every 100ms
      
      recordingStartTimeRef.current = Date.now();
      setIsRecording(true);
      setRecordingTime(0);
      
      // Update recording time display
      recordingTimerRef.current = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - recordingStartTimeRef.current) / 1000);
        setRecordingTime(elapsed);
      }, 1000);
      
    } catch (err) {
      console.error("Failed to start recording:", err);
      alert("Video recording is not supported on this device/browser");
    }
  }, [isRecording]);
  
  const stopVideoRecording = useCallback(() => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      
      if (recordingTimerRef.current) {
        clearInterval(recordingTimerRef.current);
        recordingTimerRef.current = 0;
      }
    }
  }, [isRecording]);

  // ── Draw Static Video ──────────────────────────────────────────────────────


  const exitVideoPreview = useCallback(() => {
    setVideoPreviewMode(false);
  }, []);

  const stopVideoRecord = useCallback(() => {
    videoRecorderRef.current?.stop();
  }, []);

  const stopLivePreview = useCallback(() => {
    livePreviewHandleRef.current?.stop();
    // state cleanup handled in startLivePreview's onDone closure
  }, []);

  // Cleanup: cancel any live preview rAF on component unmount
  useEffect(() => () => { livePreviewHandleRef.current?.stop(); }, []);

  const startLivePreview = useCallback((recipe: VideoRecipe) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const frozenBeforePreview = frozenRef.current;
    setIsFrozen(true);

    const TORUS_S = TORUS_SIZE;
    const TORUS_SH = TORUS_HEIGHT;
    const offsetX = Math.round(torusOffsetRef.current.x);
    const offsetY = Math.round(torusOffsetRef.current.y);

    // Snapshot current canvas so we can restore when preview stops
    const snapshot = ctx.getImageData(0, 0, canvas.width, canvas.height);

    // Enter preview UI (no fullscreen — canvas stays in place)
    setVideoPreviewMode(true);
    setIsLivePreview(true);

    // Per-frame draw callback — identical engine to startVideoRecord, no output canvas
    const onDrawFrame = (frameIdx: number, totalFrames: number) => {
      const lw = Math.max(0.5, resolveVLEnvelope(recipe.lineWidth, frameIdx, totalFrames));
      const cd = Math.max(0, resolveVLEnvelope(recipe.collisionDistance, frameIdx, totalFrames));
      const bm = resolveVLBlendMode(recipe);
      const spacing = Math.max(2, resolveVLEnvelope(recipe.lineSpacing, frameIdx, totalFrames));
      const brushShape = resolveVLBrushShape(recipe);

      videoLWOverrideRef.current = lw;
      videoCDOverrideRef.current = cd;
      videoBMOverrideRef.current = bm === 'invert' ? 'difference' : bm;

      if (!recipe.accumulate) {
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        if (bgTransparent) {
          ctx.clearRect(offsetX, offsetY, TORUS_S, TORUS_SH);
        } else {
          ctx.fillStyle = bgColor;
          ctx.fillRect(offsetX, offsetY, TORUS_S, TORUS_SH);
        }
      }

      const minLen = Math.max(5, minSegmentLength);
      const maxLen = Math.max(minLen, maxSegmentLength);

      const passes = Math.max(1, recipe.drawPassesPerFrame);
      for (let pass = 0; pass < passes; pass++) {
        switch (recipe.drawFunction) {
          case 'draws-me-lines': {
            for (let li = 0; li < recipe.linesPerFrame; li++) {
              const start = videoEngineRef.current.findEmptyPoint?.(ctx, offsetX, offsetY, 50) ?? null;
              if (!start) break;

              const baseAngles: number[] = [...GOLDEN_ANGLES.filter(a => enabledAngles[a])];
              if (customAngle1Enabled && customAngle1 !== null) baseAngles.push(customAngle1);
              if (customAngle2Enabled && customAngle2 !== null) baseAngles.push(customAngle2);
              if (customAngle3Enabled && customAngle3 !== null) baseAngles.push(customAngle3);
              let frameAngles = [...baseAngles];
              if (recipe.angleSetMode === 'random-subset' && frameAngles.length > 1) {
                for (let i = frameAngles.length - 1; i > 0; i--) {
                  const j = Math.floor(Math.random() * (i + 1));
                  [frameAngles[i], frameAngles[j]] = [frameAngles[j], frameAngles[i]];
                }
                frameAngles = frameAngles.slice(0, 1 + Math.floor(Math.random() * frameAngles.length));
              }
              if (frameAngles.length === 0) frameAngles = [0];

              const angleDeg = frameAngles[Math.floor(Math.random() * frameAngles.length)];
              const angle = angleDeg * Math.PI / 180;
              const targetDist = minLen + Math.random() * (maxLen - minLen);

              const safeDistance: number = videoEngineRef.current.canDrawAt?.(ctx, start.x, start.y, angle, targetDist, offsetX, offsetY) ?? targetDist;
              if (safeDistance < minLen) continue;

              if (brushShape === 'Line') {
                videoEngineRef.current.drawAutoLine?.(ctx, null, start.x, start.y, angle, safeDistance, offsetX, offsetY, 1);
              } else {
                const dx = Math.cos(angle);
                const dy = Math.sin(angle);
                let color = pendulums[Math.min(2, pendulums.length - 1)]?.color || '#ffffff';
                if (globalColorActiveRef.current) color = globalColorRef.current;
                const effectiveBM: GlobalCompositeOperation = bm === 'invert' ? 'difference' : bm;
                const stampColor = bm === 'invert' ? '#ffffff' : color;
                ctx.globalCompositeOperation = effectiveBM;
                ctx.globalAlpha = lineOpacity * fineOpacity;
                for (let dist = 0; dist <= safeDistance; dist += spacing) {
                  const sx = start.x + dx * dist;
                  const sy = start.y + dy * dist;
                  const wx = ((sx % TORUS_S) + TORUS_S) % TORUS_S;
                  const wy = ((sy % TORUS_SH) + TORUS_SH) % TORUS_SH;
                  ctx.fillStyle = stampColor;
                  ctx.strokeStyle = stampColor;
                  videoEngineRef.current.drawStampShape?.(ctx, offsetX + wx, offsetY + wy, lw, angle, brushShape as BrushShape);
                }
                ctx.globalCompositeOperation = 'source-over';
                ctx.globalAlpha = 1;
              }
            }
            break;
          }
          default:
            break;
        }
      }

      videoLWOverrideRef.current = null;
      videoCDOverrideRef.current = null;
      videoBMOverrideRef.current = null;
    };

    // Always start from a clean torus so the viewer sees a full dry-run
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    if (bgTransparent) {
      ctx.clearRect(offsetX, offsetY, TORUS_S, TORUS_SH);
    } else {
      ctx.fillStyle = bgColor;
      ctx.fillRect(offsetX, offsetY, TORUS_S, TORUS_SH);
    }

    const handle = createLivePreviewer({
      recipe,
      onDrawFrame,
      onDone: () => {
        ctx.putImageData(snapshot, 0, 0);
        setIsFrozen(frozenBeforePreview);
        setVideoPreviewMode(false);
        setIsLivePreview(false);
        livePreviewHandleRef.current = null;
      },
    });

    livePreviewHandleRef.current = handle;
    handle.start();
  }, [
    TORUS_SIZE, bgColor, bgTransparent,
    minSegmentLength, maxSegmentLength,
    enabledAngles,
    customAngle1, customAngle1Enabled, customAngle2, customAngle2Enabled, customAngle3, customAngle3Enabled,
    globalColorActiveRef, globalColorRef, lineOpacity, fineOpacity,
    pendulums, GOLDEN_ANGLES,
    setIsFrozen, frozenRef,
    videoEngineRef,
  ]);

  const startVideoRecord = useCallback((recipe: VideoRecipe) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Enforce static capture: freeze physics for the duration of recording.
    // Capture current freeze state so we can restore it on completion.
    const frozenBeforeRecord = frozenRef.current;
    setIsFrozen(true);

    const TORUS_S = TORUS_SIZE;
    const TORUS_SH = TORUS_HEIGHT;
    const offsetX = Math.round(torusOffsetRef.current.x);
    const offsetY = Math.round(torusOffsetRef.current.y);

    // Snapshot current state so we can restore it after recording
    const snapshot = ctx.getImageData(0, 0, canvas.width, canvas.height);

    // Resolve output resolution from recipe
    const resEntry = VIDEO_RESOLUTIONS.find(r => r.id === recipe.resolution) ?? VIDEO_RESOLUTIONS[0];
    const OUT_W = resEntry.w;
    const OUT_H = resEntry.h;

    // Create output canvas at selected resolution
    const outputCanvas = document.createElement('canvas');
    outputCanvas.width = OUT_W;
    outputCanvas.height = OUT_H;
    const outputCtx = outputCanvas.getContext('2d');
    if (!outputCtx) { setIsFrozen(frozenBeforeRecord); return; }

    // Letterbox torus → output canvas, then optionally apply colour depth reduction
    const compositeToOutput = () => {
      const scale = Math.min(OUT_W / TORUS_S, OUT_H / TORUS_SH);
      outputCtx.fillStyle = '#000';
      outputCtx.fillRect(0, 0, OUT_W, OUT_H);
      if (recipe.stretchToFit) {
        // Stretch torus to fill full output frame (no letterbox)
        outputCtx.drawImage(canvas, offsetX, offsetY, TORUS_S, TORUS_SH, 0, 0, OUT_W, OUT_H);
      } else {
        // Letterbox: preserve aspect ratio
        const destW = TORUS_S * scale;
        const destH = TORUS_SH * scale;
        outputCtx.drawImage(canvas, offsetX, offsetY, TORUS_S, TORUS_SH,
          (OUT_W - destW) / 2, (OUT_H - destH) / 2, destW, destH);
      }
      // Colour depth reduction (8-bit, 4-bit, 1-bit) + optional Bayer dither
      if (recipe.colorDepth < 32) {
        const id = outputCtx.getImageData(0, 0, OUT_W, OUT_H);
        applyColorDepth(id.data, OUT_W, OUT_H, recipe.colorDepth, recipe.dither);
        outputCtx.putImageData(id, 0, 0);
      }
    };

    // Per-frame draw callback — calls the REAL engine (findEmptyPoint + canDrawAt + drawAutoLine)
    const onDrawFrame = (frameIdx: number, totalFrames: number) => {
      // Resolve envelope values and load into override refs
      const lw = Math.max(0.5, resolveVLEnvelope(recipe.lineWidth, frameIdx, totalFrames));
      const cd = Math.max(0, resolveVLEnvelope(recipe.collisionDistance, frameIdx, totalFrames));
      const bm = resolveVLBlendMode(recipe);
      const spacing = Math.max(2, resolveVLEnvelope(recipe.lineSpacing, frameIdx, totalFrames));
      const brushShape = resolveVLBrushShape(recipe);

      videoLWOverrideRef.current = lw;
      videoCDOverrideRef.current = cd;
      videoBMOverrideRef.current = bm === 'invert' ? 'difference' : bm;

      // Optionally clear torus area each frame
      if (!recipe.accumulate) {
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        if (bgTransparent) {
          ctx.clearRect(offsetX, offsetY, TORUS_S, TORUS_SH);
        } else {
          ctx.fillStyle = bgColor;
          ctx.fillRect(offsetX, offsetY, TORUS_S, TORUS_SH);
        }
      }

      const minLen = Math.max(5, minSegmentLength);
      const maxLen = Math.max(minLen, maxSegmentLength);

      const passes = Math.max(1, recipe.drawPassesPerFrame);
      for (let pass = 0; pass < passes; pass++) {
        switch (recipe.drawFunction) {
          case 'draws-me-lines': {
            for (let li = 0; li < recipe.linesPerFrame; li++) {
              // Find an empty start point using the real engine (respects override refs)
              const start = videoEngineRef.current.findEmptyPoint?.(ctx, offsetX, offsetY, 50) ?? null;
              if (!start) break;

              // Build angle set for this frame (same logic as startAutoDrawing)
              const baseAngles: number[] = [...GOLDEN_ANGLES.filter(a => enabledAngles[a])];
              if (customAngle1Enabled && customAngle1 !== null) baseAngles.push(customAngle1);
              if (customAngle2Enabled && customAngle2 !== null) baseAngles.push(customAngle2);
              if (customAngle3Enabled && customAngle3 !== null) baseAngles.push(customAngle3);
              let frameAngles = [...baseAngles];
              if (recipe.angleSetMode === 'random-subset' && frameAngles.length > 1) {
                for (let i = frameAngles.length - 1; i > 0; i--) {
                  const j = Math.floor(Math.random() * (i + 1));
                  [frameAngles[i], frameAngles[j]] = [frameAngles[j], frameAngles[i]];
                }
                frameAngles = frameAngles.slice(0, 1 + Math.floor(Math.random() * frameAngles.length));
              }
              if (frameAngles.length === 0) frameAngles = [0];

              const angleDeg = frameAngles[Math.floor(Math.random() * frameAngles.length)];
              const angle = angleDeg * Math.PI / 180;
              const targetDist = minLen + Math.random() * (maxLen - minLen);

              // Collision check using the real canDrawAt (respects override refs)
              const safeDistance: number = videoEngineRef.current.canDrawAt?.(ctx, start.x, start.y, angle, targetDist, offsetX, offsetY) ?? targetDist;
              if (safeDistance < minLen) continue;

              if (brushShape === 'Line') {
                // Call the REAL drawAutoLine — handles jitter, color gradation, alternating colors, arrows, etc.
                videoEngineRef.current.drawAutoLine?.(ctx, null, start.x, start.y, angle, safeDistance, offsetX, offsetY, 1);
              } else {
                // Stamp mode: draw stamp shapes at lineSpacing intervals along the path
                const dx = Math.cos(angle);
                const dy = Math.sin(angle);
                let color = pendulums[Math.min(2, pendulums.length - 1)]?.color || '#ffffff';
                if (globalColorActiveRef.current) color = globalColorRef.current;
                const effectiveBM: GlobalCompositeOperation = bm === 'invert' ? 'difference' : bm;
                const stampColor = bm === 'invert' ? '#ffffff' : color;
                ctx.globalCompositeOperation = effectiveBM;
                ctx.globalAlpha = lineOpacity * fineOpacity;
                for (let dist = 0; dist <= safeDistance; dist += spacing) {
                  const sx = start.x + dx * dist;
                  const sy = start.y + dy * dist;
                  const wx = ((sx % TORUS_S) + TORUS_S) % TORUS_S;
                  const wy = ((sy % TORUS_SH) + TORUS_SH) % TORUS_SH;
                  ctx.fillStyle = stampColor;
                  ctx.strokeStyle = stampColor;
                  videoEngineRef.current.drawStampShape?.(ctx, offsetX + wx, offsetY + wy, lw, angle, brushShape as BrushShape);
                }
                ctx.globalCompositeOperation = 'source-over';
                ctx.globalAlpha = 1;
              }
            }
            break;
          }
          // Future draw functions slot in here (draws-me-cross, draws-me-arc, golden-branch, …)
          default:
            break;
        }
      }

      // Clear override refs so normal drawing is unaffected
      videoLWOverrideRef.current = null;
      videoCDOverrideRef.current = null;
      videoBMOverrideRef.current = null;
    };

    let rec: VideoRecorderHandle;
    try {
      rec = createVideoRecorder({
        recipe,
        outputCanvas,
        onDrawFrame,
        onComposite: compositeToOutput,
        onProgress: (frame, total) => setVideoRecordProgress({ frame, total }),
        onDone: (blob, fileName) => {
          ctx.putImageData(snapshot, 0, 0);
          setVideoRecordProgress(null);
          videoRecorderRef.current = null;
          setIsFrozen(frozenBeforeRecord);
          setVideoReadyBlob({ blob, fileName });
        },
      });
    } catch (err) {
      console.error('[VideoLooper] Failed to create recorder:', err);
      ctx.putImageData(snapshot, 0, 0);
      setVideoRecordProgress(null);
      setIsFrozen(frozenBeforeRecord);
      alert('Video recording is not supported in this browser. Try Chrome or Edge.');
      return;
    }

    videoRecorderRef.current = rec;
    try {
      rec.start();
    } catch (err) {
      console.error('[VideoLooper] Failed to start recorder:', err);
      rec.stop();
      ctx.putImageData(snapshot, 0, 0);
      setVideoRecordProgress(null);
      videoRecorderRef.current = null;
      setIsFrozen(frozenBeforeRecord);
      alert('Recording failed to start. Please try again.');
    }
  }, [
    TORUS_SIZE, bgColor, bgTransparent,
    minSegmentLength, maxSegmentLength,
    enabledAngles,
    customAngle1, customAngle1Enabled, customAngle2, customAngle2Enabled, customAngle3, customAngle3Enabled,
    globalColorActiveRef, globalColorRef, lineOpacity, fineOpacity,
    pendulums, GOLDEN_ANGLES,
    setIsFrozen, frozenRef,
    // drawAutoLine / canDrawAt / findEmptyPoint accessed via videoEngineRef to avoid TDZ
    videoEngineRef,
  ]);
  // ──────────────────────────────────────────────────────────────────────────

  // Cleanup recording on unmount
  useEffect(() => {
    return () => {
      if (recordingTimerRef.current) {
        clearInterval(recordingTimerRef.current);
      }
      if (mediaRecorderRef.current && isRecording) {
        mediaRecorderRef.current.stop();
      }
    };
  }, [isRecording]);

  const clearCanvas = () => {
    kolamAnimationRef.current = null;
    ignoreDrawUntilPointerUpRef.current = isDrawingRef.current;
    isDrawingRef.current = false;
    strokeSnapshotSavedRef.current = false;
    if (drawRafRef.current !== null) {
      cancelAnimationFrame(drawRafRef.current);
      drawRafRef.current = null;
    }
    pendingEnsoDrawEventsRef.current = [];
    latestDrawEventRef.current = null;
    lastDrawPosRef.current = null;
    smoothedPosRef.current = null;
    ensoStrokeRawRef.current = null;
    ensoStrokeConfigRef.current = null;
    ensoStrokeStartRef.current = null;
    liveSimplifyStrokeRef.current = false;
    liveSimplifyMasterRef.current = [];
    liveSimplifyPathRef.current = [];
    liveSimplifyRenderedIndexRef.current = 0;
    setLiveVectorPreviews([]);
    setActiveVectorStroke(null);
    strokeExportOpsRef.current = [];
    liveSimplifyEpochRef.current++;
    liveSimplifyRequestRef.current++;
    liveSimplificationQueueRef.current?.clear();
    liveSimplifyJobRef.current?.cancel();
    liveSimplifyJobRef.current = null;
    recorderRef.current?.clear();

    const liveCanvas = liveSimplificationCanvasRef.current;
    const liveCtx = liveCanvas?.getContext('2d');
    if (liveCanvas && liveCtx) liveCtx.clearRect(0, 0, liveCanvas.width, liveCanvas.height);
    setLiveSimplifyRevision(value => value + 1);
    drawOverlay();

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      // Reset globalAlpha to ensure full coverage when clearing
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#111";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      if (bgTransparent) {
        ctx.clearRect(torusOffsetRef.current.x, torusOffsetRef.current.y, TORUS_SIZE, TORUS_HEIGHT);
      } else {
        ctx.fillStyle = bgColor;
        ctx.fillRect(torusOffsetRef.current.x, torusOffsetRef.current.y, TORUS_SIZE, TORUS_HEIGHT);
      }
    }
    scheduleEdgePowderRef.current();
    
    // Also clear export canvas
    const exportCanvas = exportCanvasRef.current;
    if (exportCanvas) {
      const exportCtx = exportCanvas.getContext("2d");
      if (exportCtx) {
        // Reset globalAlpha to ensure full coverage when clearing
        exportCtx.globalAlpha = 1;
        if (bgTransparent) {
          exportCtx.clearRect(0, 0, exportCanvas.width, exportCanvas.height);
        } else {
          exportCtx.fillStyle = bgColor;
          exportCtx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
        }
      }
    }
    
    // Also clear collision canvas
    const collisionCanvas = collisionCanvasRef.current;
    if (collisionCanvas && collisionCanvasSizedRef.current) {
      const collisionCtx = collisionCanvas.getContext("2d");
      if (collisionCtx) {
        collisionCtx.clearRect(0, 0, TORUS_SIZE, TORUS_HEIGHT);
      }
    }

    // Zero out the CPU-side collision bitmap — canvas is now blank background.
    if (collisionBitmapRef.current) {
      collisionBitmapRef.current.fill(0);
    }
    strokeBitmapNeedsRebuildRef.current = false;

    // Deactivate Draw on Top when canvas is cleared
    if (drawOnTopRef.current) {
      drawOnTopRef.current = false;
      drawOnTopMaskRef.current = null;
      setDrawOnTop(false);
    }

    // Reset distort flag — canvas and export canvas are back in sync after clear
    hasDistortedRef.current = false;

    // Reset dash mode accumulators so drawing resumes from a clean pen-down state
    prevUnwrappedRef.current = [];
    ensoMotionRangesRef.current = {};
    ensoMotionPrevRef.current = {};
    ensoMotionBeforeRef.current = {};
    ensoMotionRawPrevRef.current = {};
    ensoMotionSpeedsRef.current = {};
    ensoMotionBeforeSpeedsRef.current = {};
    dashDistAccumRef.current = [];
    dashPenDownRef.current = [];
    dashGROnThreshRef.current = [];
    dashGROffThreshRef.current = [];
    stampAccumRef.current = [];
    // Reset per-moon dash + stamp state (including GR thresholds so rhythm starts fresh)
    for (const moon of moonsRef.current) {
      moon.dashAccum = 0;
      moon.dashPenDown = true;
      moon.dashGROnThresh = dashGREnabled ? pickGRInterval(grColorScale, grColorSpread) : dashOnLength;
      moon.dashGROffThresh = dashGREnabled ? pickGRInterval(grColorScale, grColorSpread) : dashOffLength;
      moon.stampAccum = 0;
    }
  };
  clearCanvasRef.current = clearCanvas;
  
  // Toggle collision layer mode - when ON, collision ignores base layer (imported images/previous draws)
  const toggleCollisionLayer = useCallback(() => {
    if (!collisionLayerMode) {
      // Turning ON - clear the collision canvas so it starts fresh
      const collisionCanvas = collisionCanvasRef.current;
      if (collisionCanvas && collisionCanvasSizedRef.current) {
        const collisionCtx = collisionCanvas.getContext("2d");
        if (collisionCtx) {
          collisionCtx.clearRect(0, 0, TORUS_SIZE, TORUS_HEIGHT);
        }
      }
    }
    setCollisionLayerMode(!collisionLayerMode);
  }, [collisionLayerMode, TORUS_SIZE]);

  // Draw on Top — snapshot the current canvas into a boolean mask, then treat those pixels as background
  const toggleDrawOnTop = useCallback(() => {
    if (drawOnTopRef.current) {
      // Turn OFF — discard mask
      drawOnTopRef.current = false;
      drawOnTopMaskRef.current = null;
      setDrawOnTop(false);
      return;
    }

    // Turn ON — build mask from current canvas state
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const offsetX = Math.round(torusOffsetRef.current.x);
    const offsetY = Math.round(torusOffsetRef.current.y);
    const imageData = ctx.getImageData(offsetX, offsetY, TORUS_SIZE, TORUS_HEIGHT);
    const pixels = imageData.data;

    const bgRgb = bgColor.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
    const bgR = bgRgb ? parseInt(bgRgb[1], 16) : 0;
    const bgG = bgRgb ? parseInt(bgRgb[2], 16) : 0;
    const bgB = bgRgb ? parseInt(bgRgb[3], 16) : 0;

    const mask = new Uint8Array(TORUS_SIZE * TORUS_HEIGHT);
    for (let i = 0; i < TORUS_SIZE * TORUS_HEIGHT; i++) {
      const r = pixels[i * 4], g = pixels[i * 4 + 1], b = pixels[i * 4 + 2], a = pixels[i * 4 + 3];
      if (a > 10) {
        if (bgTransparent) {
          mask[i] = 1; // any opaque pixel counts as "old drawn"
        } else if (bgRgb) {
          if (Math.abs(r - bgR) > 10 || Math.abs(g - bgG) > 10 || Math.abs(b - bgB) > 10) mask[i] = 1;
        } else {
          if (r !== 0 || g !== 0 || b !== 0) mask[i] = 1;
        }
      }
    }

    drawOnTopMaskRef.current = mask;
    drawOnTopRef.current = true;
    setDrawOnTop(true);
  }, [TORUS_SIZE, bgColor, bgTransparent]);

  // ── Distort Mode ────────────────────────────────────────────────────────────

  const toggleDistortMode = useCallback(() => {
    const next = !distortModeRef.current;
    distortModeRef.current = next;
    setDistortMode(next);
    if (next) {
      // Mutual exclusion: turn off smear when distort is activated
      if (smearModeRef.current) {
        smearModeRef.current = false;
        setSmearModeState(false);
        smearLastPosRef.current = null;
        smearTimeRef.current = 0;
        localStorage.setItem('awl-smear-mode', '0');
      }
      // Snapshot the current torus pixels so opacity blending has a fixed reference
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext("2d");
        if (ctx) {
          const tx = Math.round(torusOffsetRef.current.x);
          const ty = Math.round(torusOffsetRef.current.y);
          try {
            const imgData = ctx.getImageData(tx, ty, TORUS_SIZE, TORUS_HEIGHT);
            distortSnapshotRef.current = new Uint8ClampedArray(imgData.data);
          } catch { distortSnapshotRef.current = null; }
        }
      }
    } else {
      cancelAnimationFrame(distortAnimRef.current);
      distortAnimRef.current = 0;
      velXRef.current.fill(0);
      velYRef.current.fill(0);
      distortLastPosRef.current = null;
      distortSnapshotRef.current = null;
    }
  }, [TORUS_SIZE]);

  // Inject velocity at a normalised torus position (nx,ny in [0,1])
  // dvx/dvy are pixels of displacement per frame at the injection point.
  // Behaviour is controlled by distortMethodRef:
  //   smear — drag-direction push + optional vortex spin (original)
  //   pinch — radial inward pull toward cursor
  //   bloat  — radial outward push from cursor
  //   twirl  — pure tangential (CCW) spin around cursor
  const injectVelocity = useCallback((nx: number, ny: number, dvx: number, dvy: number) => {
    const G = velGridSizeRef.current;
    const cx = nx * G;
    const cy = ny * G;
    const radiusCells_raw = (distortRadiusRef.current / TORUS_SIZE) * G;
    const radiusCells = Math.max(1, radiusCells_raw);
    const injectionScale = Math.min(1, radiusCells_raw); // small radius injects at reduced strength
    const R2 = radiusCells * radiusCells;
    const velX = velXRef.current;
    const velY = velYRef.current;
    const method = distortMethodRef.current;
    const dragSpeed = Math.sqrt(dvx * dvx + dvy * dvy);
    // Single global rotation direction for twirl — rightward drag = CCW (+1),
    // leftward drag = CW (−1), defaults to CCW when stationary.
    // Constant across all grid cells so the field is a pure uniform spin.
    const twirlSign = dvx >= 0 ? 1 : -1;
    // Spatial clip: iterate only the bounding box around the injection point
    // instead of all G² cells. Keeps cost O((4R)²) regardless of grid size —
    // critical for smooth performance at G=512 with a small radius.
    const rCeil = Math.ceil(radiusCells * 2) + 1;
    const ixBase = Math.floor(cx);
    const iyBase = Math.floor(cy);
    for (let iy = iyBase - rCeil; iy <= iyBase + rCeil; iy++) {
      const gy = ((iy % G) + G) % G;
      const ddy = iy - cy;
      for (let ix = ixBase - rCeil; ix <= ixBase + rCeil; ix++) {
        const gx = ((ix % G) + G) % G;
        const ddx = ix - cx;
        const dist2 = ddx * ddx + ddy * ddy;
        if (dist2 < R2 * 4) {
          const falloff = Math.exp(-dist2 / R2);
          const i = gy * G + gx;
          if (method === 'smear') {
            // Translational component — push in drag direction
            const vortexT = distortVortexRef.current / 100;
            velX[i] += dvx * (1 - vortexT) * falloff * injectionScale;
            velY[i] += dvy * (1 - vortexT) * falloff * injectionScale;
            // Rotational (curl) component — spin around the injection point
            if (vortexT > 0) {
              const dist = Math.sqrt(dist2) + 0.001;
              velX[i] += (-ddy / dist) * dragSpeed * vortexT * falloff * injectionScale;
              velY[i] += (ddx / dist) * dragSpeed * vortexT * falloff * injectionScale;
            }
          } else if (method === 'pinch') {
            // Pull pixels toward cursor
            const dist = Math.sqrt(dist2) + 0.001;
            const strength = dragSpeed + 2;
            velX[i] += (-ddx / dist) * strength * falloff * injectionScale;
            velY[i] += (-ddy / dist) * strength * falloff * injectionScale;
          } else if (method === 'bloat') {
            // Push pixels away from cursor
            const dist = Math.sqrt(dist2) + 0.001;
            const strength = dragSpeed + 2;
            velX[i] += (ddx / dist) * strength * falloff * injectionScale;
            velY[i] += (ddy / dist) * strength * falloff * injectionScale;
          } else if (method === 'twirl') {
            // Uniform CCW or CW spin — all cells rotate the same direction.
            // twirlSign is constant across the grid (computed before the loop).
            const dist = Math.sqrt(dist2) + 0.001;
            velX[i] += twirlSign * (-ddy / dist) * (dragSpeed + 2) * falloff * injectionScale;
            velY[i] += twirlSign * ( ddx / dist) * (dragSpeed + 2) * falloff * injectionScale;
          }
        }
      }
    }
    // Grid 128–256: soft 3×3 averaging diffusion pass to blur injection boundary.
    // Skipped at G≥512 — cells are ~1px wide so smoothing adds no visible value
    // and the full-grid pass would cost ~2.4 M ops per injection (too slow for Rake).
    if (velGridSizeRef.current >= 128 && velGridSizeRef.current < 512) {
      const diffX = velDiffXRef.current;
      const diffY = velDiffYRef.current;
      for (let gy = 0; gy < G; gy++) {
        for (let gx = 0; gx < G; gx++) {
          let sx = 0, sy = 0;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              const ni = ((gy + dy + G) % G) * G + ((gx + dx + G) % G);
              sx += velX[ni];
              sy += velY[ni];
            }
          }
          diffX[gy * G + gx] = sx / 9;
          diffY[gy * G + gx] = sy / 9;
        }
      }
      velX.set(diffX.subarray(0, G * G));
      velY.set(diffY.subarray(0, G * G));
    }
  }, []);
  injectVelocityRef.current = injectVelocity;

  // ── Smear: direct pixel-drag operation (pastel-smear feel) ──────────────────
  // Pure buffer pass — no canvas access. Called once per sub-step per tine.
  // `lengthDecay` (0–1) attenuates blend strength along the smear length so the
  // trail fades naturally toward its far end. Returns false when speed < 0.01.
  const smearInPlace = useCallback((
    pix: Uint8ClampedArray,
    src: Uint8ClampedArray,   // frozen original canvas — used for forward pickup
    dragSrc: Uint8ClampedArray, // step 0 = src (frozen), steps 1+ = pix (carry colour forward)
    S: number,
    cx: number, cy: number,
    dx: number, dy: number,
    R: number, wiggle: number, t: number,
    blendOp: GlobalCompositeOperation | 'invert',
    lengthDecay: number,
    pullDist: number,         // computed by caller: legacy value for nSteps=1, step-spanning value for nSteps>1
    fwMix: number,            // 0 = no background pickup (pure drag), 0.5 = heavy background blend
  ): boolean => {
    const speed = Math.sqrt(dx * dx + dy * dy);
    if (speed < 0.01) return false;
    const R2 = R * R;
    const theta = Math.atan2(dy, dx);
    const cosTheta = Math.cos(theta);
    const sinTheta = Math.sin(theta);
    const lookAhead = R * 0.25;
    const x0 = Math.max(0, Math.floor(cx - R));
    const x1 = Math.min(S - 1, Math.ceil(cx + R));
    const y0 = Math.max(0, Math.floor(cy - R));
    const y1 = Math.min(S - 1, Math.ceil(cy + R));
    // Backward drag — reads from dragSrc (live pix for steps 1+, frozen src for step 0)
    const bilDrag = (ax: number, ay: number, ch: number): number => {
      const ax0 = ax | 0; const ay0 = ay | 0;
      const ax1 = Math.min(S - 1, ax0 + 1); const ay1 = Math.min(S - 1, ay0 + 1);
      const ffx = ax - ax0; const ffy = ay - ay0;
      const iA = (ay0*S+ax0)*4+ch, iB = (ay0*S+ax1)*4+ch;
      const iC = (ay1*S+ax0)*4+ch, iD = (ay1*S+ax1)*4+ch;
      return dragSrc[iA]*(1-ffx)*(1-ffy) + dragSrc[iB]*ffx*(1-ffy) + dragSrc[iC]*(1-ffx)*ffy + dragSrc[iD]*ffx*ffy;
    };
    // Forward pickup — always reads from frozen src so it reacts with original canvas colours
    const bilSrc = (ax: number, ay: number, ch: number): number => {
      const ax0 = ax | 0; const ay0 = ay | 0;
      const ax1 = Math.min(S - 1, ax0 + 1); const ay1 = Math.min(S - 1, ay0 + 1);
      const ffx = ax - ax0; const ffy = ay - ay0;
      const iA = (ay0*S+ax0)*4+ch, iB = (ay0*S+ax1)*4+ch;
      const iC = (ay1*S+ax0)*4+ch, iD = (ay1*S+ax1)*4+ch;
      return src[iA]*(1-ffx)*(1-ffy) + src[iB]*ffx*(1-ffy) + src[iC]*(1-ffx)*ffy + src[iD]*ffx*ffy;
    };
    for (let py = y0; py <= y1; py++) {
      for (let px = x0; px <= x1; px++) {
        const ddx = px - cx;
        const ddy = py - cy;
        const dist2 = ddx * ddx + ddy * ddy;
        if (dist2 > R2) continue;
        const dist = Math.sqrt(dist2);
        // Tight Gaussian falloff — strong at centre, fades to edge
        const falloff = Math.exp(-dist2 / (R2 * 0.45));
        // Wiggle: sinusoidal lateral rotation of the drag angle
        let phi = 0;
        if (wiggle > 0) {
          phi = Math.sin(t * 5 + dist * 0.35) * wiggle * Math.PI * 0.6;
          if (wiggle > 0.7) {
            const spiralT = (wiggle - 0.7) / 0.3;
            phi += spiralT * (dist / (R + 0.001)) * Math.PI * 0.5 * Math.sign(Math.sin(t * 3));
          }
        }
        const angle = theta + phi;
        const cosA = Math.cos(angle); const sinA = Math.sin(angle);
        // Backward sample: reads from dragSrc — carries deposited paint forward step by step
        const bx = Math.max(0, Math.min(S - 1.001, px - cosA * pullDist));
        const by = Math.max(0, Math.min(S - 1.001, py - sinA * pullDist));
        // Forward sample: reads from frozen src — reacts with what was originally ahead
        const fwx = Math.max(0, Math.min(S - 1.001, px + cosTheta * lookAhead));
        const fwy = Math.max(0, Math.min(S - 1.001, py + sinTheta * lookAhead));
        // bwMix + fwMix = 1; fwMix controlled by Background Mix slider (0 = pure drag, 0.5 = heavy blend)
        const bwMix = 1 - fwMix;
        const sr = bilDrag(bx,by,0)*bwMix + bilSrc(fwx,fwy,0)*fwMix;
        const sg = bilDrag(bx,by,1)*bwMix + bilSrc(fwx,fwy,1)*fwMix;
        const sb = bilDrag(bx,by,2)*bwMix + bilSrc(fwx,fwy,2)*fwMix;
        const sa = bilDrag(bx,by,3)*bwMix + bilSrc(fwx,fwy,3)*fwMix;
        const blend = falloff * 0.7 * lengthDecay;
        const iDst = (py * S + px) * 4;
        const dr = pix[iDst], dg = pix[iDst+1], db = pix[iDst+2], da = pix[iDst+3];
        // Software blend mode compositing
        let outr: number, outg: number, outb: number, outa: number;
        switch (blendOp as string) {
          case 'multiply':
            outr=(sr*dr)/255; outg=(sg*dg)/255; outb=(sb*db)/255; outa=sa; break;
          case 'screen':
            outr=255-((255-sr)*(255-dr))/255; outg=255-((255-sg)*(255-dg))/255;
            outb=255-((255-sb)*(255-db))/255; outa=sa; break;
          case 'overlay':
            outr=dr<128?(2*sr*dr)/255:255-(2*(255-sr)*(255-dr))/255;
            outg=dg<128?(2*sg*dg)/255:255-(2*(255-sg)*(255-dg))/255;
            outb=db<128?(2*sb*db)/255:255-(2*(255-sb)*(255-db))/255; outa=sa; break;
          case 'hard-light':
            outr=sr<128?(2*sr*dr)/255:255-(2*(255-sr)*(255-dr))/255;
            outg=sg<128?(2*sg*dg)/255:255-(2*(255-sg)*(255-dg))/255;
            outb=sb<128?(2*sb*db)/255:255-(2*(255-sb)*(255-db))/255; outa=sa; break;
          case 'soft-light': {
            const sl=(s:number,d:number)=>{const sn=s/255,dn=d/255;return 255*(sn<0.5?dn-(1-2*sn)*dn*(1-dn):dn+(2*sn-1)*(dn<0.25?((16*dn-12)*dn+4)*dn:Math.sqrt(dn)-dn));};
            outr=sl(sr,dr); outg=sl(sg,dg); outb=sl(sb,db); outa=sa; break;
          }
          case 'lighten':
            outr=Math.max(sr,dr); outg=Math.max(sg,dg); outb=Math.max(sb,db); outa=sa; break;
          case 'darken':
            outr=Math.min(sr,dr); outg=Math.min(sg,dg); outb=Math.min(sb,db); outa=sa; break;
          case 'difference':
            outr=Math.abs(sr-dr); outg=Math.abs(sg-dg); outb=Math.abs(sb-db); outa=sa; break;
          case 'exclusion':
            outr=sr+dr-(2*sr*dr)/255; outg=sg+dg-(2*sg*dg)/255; outb=sb+db-(2*sb*db)/255; outa=sa; break;
          case 'invert':
            outr=255-dr; outg=255-dg; outb=255-db; outa=da; break;
          default: // source-over and any unhandled op → simple lerp
            outr=sr; outg=sg; outb=sb; outa=sa;
        }
        pix[iDst]   = dr*(1-blend) + outr*blend;
        pix[iDst+1] = dg*(1-blend) + outg*blend;
        pix[iDst+2] = db*(1-blend) + outb*blend;
        pix[iDst+3] = da*(1-blend) + outa*blend;
      }
    }
    return true;
  }, []);
  const smearInPlaceRef = useRef(smearInPlace);
  smearInPlaceRef.current = smearInPlace;

  // applySmear: reads canvas ONCE, fans N sub-steps forward along the stroke
  // vector up to smearLength px, writes canvas ONCE — one getImageData/putImageData
  // total regardless of rake tine count or step count.
  const applySmear = useCallback((
    cx: number, cy: number,
    dx: number, dy: number,
    tines?: Array<{ px: number; py: number }>,
  ) => {
    markRaster('Smear');
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const tx = Math.round(torusOffsetRef.current.x);
    const ty = Math.round(torusOffsetRef.current.y);
    const S = TORUS_SIZE;
    const SH = TORUS_HEIGHT;
    let imgData: ImageData;
    try { imgData = ctx.getImageData(tx, ty, S, SH); } catch { return; }
    const pix = imgData.data;
    // Pre-allocate scratch buffer — frozen source snapshot read once
    if (!smearScratchRef.current || smearScratchRef.current.length !== pix.length) {
      smearScratchRef.current = new Uint8ClampedArray(pix.length);
    }
    smearScratchRef.current.set(pix);
    const src = smearScratchRef.current;
    const R = lineWidthRef.current;
    const wiggle = smearWiggleRef.current / 100;
    const maxLength = smearLengthRef.current;
    const blendOp = blendModeRef.current;
    // Piecewise: 0→0, 35→0.35 (exact shipped default), 100→0.5
    const _bgMix = smearBgMixRef.current;
    const fwMix = _bgMix <= 35
      ? _bgMix / 100                            // 0–35 → 0–0.35 (linear, slope=0.01)
      : 0.35 + (_bgMix - 35) / 65 * 0.15;      // 35–100 → 0.35–0.5 (linear, slope≈0.0023)
    const speed = Math.sqrt(dx * dx + dy * dy);
    if (speed < 0.01) return;
    const ux = dx / speed;
    const uy = dy / speed;
    // Sub-step spacing: half radius, minimum 1 px
    const stepSpacing = Math.max(1, R * 0.5);
    const nSteps = Math.max(1, Math.ceil(maxLength / stepSpacing));
    // Single-step path (Length=1): preserve the original tight local-wipe pull distance.
    // Multi-step path: pull distance must span a full step so each chain link reaches
    // the previous step's deposited paint.
    const pullDist = nSteps === 1
      ? Math.max(1.5, speed * 0.6)
      : Math.max(stepSpacing, speed * 0.6);
    const t = smearTimeRef.current;
    let didSmear = false;
    for (let i = 0; i < nSteps; i++) {
      const dist = i * stepSpacing;
      if (dist > maxLength) break;
      // Exponential decay: full strength near cursor, fades toward far end.
      // The lerp in smearInPlace naturally self-limits convergence — no external
      // per-step division needed, and each footprint remains visibly strong.
      const lengthDecay = Math.exp(-dist / (maxLength * 0.55 + 1));
      if (lengthDecay < 0.008) break;
      // Sub-step position: fan forward from cursor in stroke direction
      const scx = cx + ux * dist;
      const scy = cy + uy * dist;
      if (scx < 0 || scx >= S || scy < 0 || scy >= S) continue;
      // Step 0: dragSrc = frozen src (original single-pass behaviour, backward compat).
      // Steps 1+: dragSrc = pix (live buffer), so each step picks up what the previous
      // step deposited and carries it one step further — true wet-paint propagation.
      // Forward pickup always reads from frozen src regardless of step index.
      const dragSrc = i === 0 ? src : pix;
      if (tines && tines.length > 0) {
        for (const tine of tines) {
          const ok = smearInPlaceRef.current(pix, src, dragSrc, S, scx + tine.px, scy + tine.py, dx, dy, R, wiggle, t + i * 0.1, blendOp, lengthDecay, pullDist, fwMix);
          didSmear = didSmear || ok;
        }
      } else {
        const ok = smearInPlaceRef.current(pix, src, dragSrc, S, scx, scy, dx, dy, R, wiggle, t + i * 0.1, blendOp, lengthDecay, pullDist, fwMix);
        didSmear = didSmear || ok;
      }
    }
    if (!didSmear) return;
    ctx.putImageData(imgData, tx, ty);
    // Advance wiggle phase proportionally to stroke speed
    smearTimeRef.current += speed * 0.06;
  }, [TORUS_SIZE]);
  const applySmearRef = useRef(applySmear);
  applySmearRef.current = applySmear;

  // One warp frame: backward-advect torus pixels by the velocity field, then decay.
  const warpFrame = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const tx = Math.round(torusOffsetRef.current.x);
    const ty = Math.round(torusOffsetRef.current.y);
    const S = TORUS_SIZE;
    const SH = TORUS_HEIGHT;
    let imgData: ImageData;
    try { imgData = ctx.getImageData(tx, ty, S, SH); } catch { return; }
    const pix = imgData.data;

    // Ensure scratch buffer is allocated
    if (!distortScratchRef.current || distortScratchRef.current.length !== pix.length) {
      distortScratchRef.current = new Uint8ClampedArray(pix.length);
    }
    const src = distortScratchRef.current;
    src.set(pix); // copy source pixels

    const G = velGridSizeRef.current;
    const velX = velXRef.current;
    const velY = velYRef.current;
    const scale = G / S;
    const lockAlpha = distortLockAlphaRef.current;
    for (let py = 0; py < S; py++) {
      for (let px = 0; px < S; px++) {
        // Bilinear velocity sample
        const gxf = px * scale;
        const gyf = py * scale;
        const gx0 = Math.floor(gxf) & (G - 1);
        const gx1 = (gx0 + 1) & (G - 1);
        const gy0 = Math.floor(gyf) & (G - 1);
        const gy1 = (gy0 + 1) & (G - 1);
        const tx2 = gxf - Math.floor(gxf);
        const ty2 = gyf - Math.floor(gyf);
        const vx = velX[gy0 * G + gx0] * (1 - tx2) * (1 - ty2)
                 + velX[gy0 * G + gx1] * tx2 * (1 - ty2)
                 + velX[gy1 * G + gx0] * (1 - tx2) * ty2
                 + velX[gy1 * G + gx1] * tx2 * ty2;
        const vy = velY[gy0 * G + gx0] * (1 - tx2) * (1 - ty2)
                 + velY[gy0 * G + gx1] * tx2 * (1 - ty2)
                 + velY[gy1 * G + gx0] * (1 - tx2) * ty2
                 + velY[gy1 * G + gx1] * tx2 * ty2;

        const spd = distortSpeedRef.current;
        const di = (py * S + px) * 4;
        const snap = distortSnapshotRef.current;
        const opA = distortOpacityRef.current / 100;

        // Bilinear pixel source sampling — eliminates axis-aligned staircase artefacts
        const sxf = px - vx * spd;
        const syf = py - vy * spd;
        const sx0 = ((Math.floor(sxf) % S) + S) % S;
        const sx1 = (sx0 + 1) % S;
        const sy0 = ((Math.floor(syf) % S) + S) % S;
        const sy1 = (sy0 + 1) % S;
        const tfx = sxf - Math.floor(sxf);
        const tfy = syf - Math.floor(syf);
        const w00 = (1 - tfx) * (1 - tfy);
        const w01 =     tfx   * (1 - tfy);
        const w10 = (1 - tfx) *     tfy;
        const w11 =     tfx   *     tfy;
        const si00 = (sy0 * S + sx0) * 4;
        const si01 = (sy0 * S + sx1) * 4;
        const si10 = (sy1 * S + sx0) * 4;
        const si11 = (sy1 * S + sx1) * 4;
        if (snap && opA < 1.0) {
          const opB = 1.0 - opA;
          for (let ch = 0; ch < 4; ch++) {
            const w = src[si00+ch]*w00 + src[si01+ch]*w01 + src[si10+ch]*w10 + src[si11+ch]*w11;
            pix[di+ch] = (w * opA + snap[di+ch] * opB) | 0;
          }
        } else {
          for (let ch = 0; ch < 4; ch++) {
            pix[di+ch] = (src[si00+ch]*w00 + src[si01+ch]*w01 + src[si10+ch]*w10 + src[si11+ch]*w11) | 0;
          }
        }
        if (lockAlpha) pix[di + 3] = src[di + 3];
      }
    }

    ctx.putImageData(imgData, tx, ty);
    hasDistortedRef.current = true; // display canvas now differs from export canvas
    scheduleEdgePowderRef.current();

    // Decay velocity — rate controlled by distortDecayRef (0 = snap stop, 0.97 = long tail)
    const DECAY = distortDecayRef.current;
    for (let i = 0; i < velX.length; i++) {
      velX[i] *= DECAY;
      velY[i] *= DECAY;
    }
  }, [TORUS_SIZE]);

  // rAF loop — runs only while there is meaningful velocity
  const runDistortLoop = useCallback(() => {
    // Continuous pinch / bloat injection while pointer is held — each warp frame
    // re-injects so pixels keep flowing toward/away from the cursor when still.
    const method = distortMethodRef.current;
    if (distortIsDownRef.current && (method === 'pinch' || method === 'bloat')) {
      for (const { nx, ny } of distortPointerNormRef.current) {
        injectVelocityRef.current(nx, ny, 0, 0);
      }
    }
    const velX = velXRef.current;
    const velY = velYRef.current;
    let maxV = 0;
    for (let i = 0; i < velX.length; i++) {
      const v = Math.abs(velX[i]) + Math.abs(velY[i]);
      if (v > maxV) maxV = v;
    }
    // Keep loop alive only when pointer is down in a continuous-injection mode
    // (pinch/bloat).  Smear and Twirl are move-driven so they don't need the
    // loop running while the pointer is held still.
    const needsContinuous = distortIsDownRef.current && (method === 'pinch' || method === 'bloat');
    if (maxV < 0.08 && !needsContinuous) {
      distortAnimRef.current = 0;
      return;
    }
    warpFrame();
    distortAnimRef.current = requestAnimationFrame(runDistortLoop);
  }, [warpFrame]);
  runDistortLoopRef.current = runDistortLoop;

  // ── End Distort Mode ─────────────────────────────────────────────────────────

  // Import image as background (clears canvas, fits by longest dimension, centers)
  const importImage = useCallback((file: File) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = canvasRef.current;
        const exportCanvas = exportCanvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        
        const offsetX = torusOffsetRef.current.x;
        const offsetY = torusOffsetRef.current.y;
        
        // Clear canvas first (with background color)
        ctx.fillStyle = "#111";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        if (bgTransparent) {
          ctx.clearRect(offsetX, offsetY, TORUS_SIZE, TORUS_HEIGHT);
        } else {
          ctx.fillStyle = bgColor;
          ctx.fillRect(offsetX, offsetY, TORUS_SIZE, TORUS_HEIGHT);
        }
        
        // Calculate scaling: fit by longest dimension
        const imgW = img.width;
        const imgH = img.height;
        const scale = Math.min(TORUS_SIZE / imgW, TORUS_HEIGHT / imgH);
        const scaledW = imgW * scale;
        const scaledH = imgH * scale;
        
        // Center the image
        const drawX = offsetX + (TORUS_SIZE - scaledW) / 2;
        const drawY = offsetY + (TORUS_HEIGHT - scaledH) / 2;
        
        // Draw image to main canvas
        ctx.drawImage(img, drawX, drawY, scaledW, scaledH);
        markRaster('Imported image');
        scheduleEdgePowderRef.current();
        
        // Also draw to export canvas (scaled)
        if (exportCanvas && exportCanvasSizedRef.current) {
          const exportCtx = exportCanvas.getContext("2d");
          if (exportCtx) {
            const exportSize = exportCanvas.width;
            const exportHeight = exportCanvas.height;
            const exportScale = exportSize / TORUS_SIZE;
            
            // Clear export canvas
            if (bgTransparent) {
              exportCtx.clearRect(0, 0, exportSize, exportHeight);
            } else {
              exportCtx.fillStyle = bgColor;
              exportCtx.fillRect(0, 0, exportSize, exportHeight);
            }
            
            // Scale and center for export canvas
            const exportScaledW = scaledW * exportScale;
            const exportScaledH = scaledH * exportScale;
            const exportDrawX = (exportSize - exportScaledW) / 2;
            const exportDrawY = (exportHeight - exportScaledH) / 2;
            
            exportCtx.drawImage(img, exportDrawX, exportDrawY, exportScaledW, exportScaledH);
          }
        }
      };
      img.src = e.target?.result as string;
    };
    reader.readAsDataURL(file);
  }, [TORUS_SIZE, bgColor, bgTransparent]);
  
  // Handle file input change
  const handleImageImport = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && file.type.startsWith("image/")) {
      importImage(file);
    }
    // Reset input so same file can be re-selected
    e.target.value = "";
  }, [importImage]);

  // Force-initialise the export canvas at the given multiplier then open the file picker.
  // Does the resize synchronously so the canvas is ready before importImage() draws to it.
  const initAndImport = useCallback((mult: number) => {
    const exportCanvas = exportCanvasRef.current;
    const exportSize = TORUS_SIZE * mult;
    const exportHeight = TORUS_HEIGHT * mult;

    // Resize only if needed
    if (exportCanvas.width !== exportSize || exportCanvas.height !== exportHeight) {
      // Preserve current content
      let savedData: ImageData | null = null;
      const prevSize = exportCanvas.width;
      if (exportCanvasSizedRef.current && prevSize > 0) {
        const ctx = exportCanvas.getContext("2d");
        if (ctx) {
          try { savedData = ctx.getImageData(0, 0, prevSize, prevSize); } catch (_) {}
        }
      }

      exportCanvas.width = exportSize;
      exportCanvas.height = exportHeight;

      const ctx = exportCanvas.getContext("2d");
      if (ctx) {
        if (bgTransparent) {
          ctx.clearRect(0, 0, exportSize, exportHeight);
        } else {
          ctx.fillStyle = bgColor;
          ctx.fillRect(0, 0, exportSize, exportHeight);
        }
        // Scale-restore previous content so existing strokes aren't lost
        if (savedData && prevSize > 0) {
          const temp = document.createElement("canvas");
          temp.width = prevSize;
          temp.height = prevSize;
          const tCtx = temp.getContext("2d");
          if (tCtx) {
            tCtx.putImageData(savedData, 0, 0);
            ctx.drawImage(temp, 0, 0, prevSize, prevSize, 0, 0, exportSize, exportHeight);
          }
        }
      }
      exportCanvasSizedRef.current = true;
    }

    // Sync React state so subsequent export operations use the right multiplier
    setExportMultiplier(mult);
    setImportResMult(mult);

    // Open the native file / photo picker
    imageInputRef.current?.click();
  }, [TORUS_SIZE, bgColor, bgTransparent]);

  // Helper: Transform ImageData with cyclic luminance mapping
  const transformLuminance = useCallback((
    sourceData: Uint8ClampedArray,
    size: number,
    phase: number,
    frequency: number,
    amplitude: number,
    base: number,
    useConv: boolean,
    kernelSize: number
  ): Uint8ClampedArray => {
    const result = new Uint8ClampedArray(sourceData);
    const pixelCount = size * size;
    const luminances = new Float32Array(pixelCount);
    
    // Extract luminance for each pixel
    for (let i = 0; i < pixelCount; i++) {
      const idx = i * 4;
      const r = sourceData[idx] / 255;
      const g = sourceData[idx + 1] / 255;
      const b = sourceData[idx + 2] / 255;
      luminances[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }
    
    // Apply cyclic luminance transformation
    const phaseRad = (phase * Math.PI) / 180;
    const transformedLum = new Float32Array(pixelCount);
    
    for (let i = 0; i < pixelCount; i++) {
      const L = luminances[i];
      const theta = L * 2 * Math.PI * frequency + phaseRad;
      const newL = base + amplitude * Math.sin(theta);
      transformedLum[i] = Math.max(0, Math.min(1, newL));
    }
    
    // Apply cyclic convolution if enabled
    let finalLum = transformedLum;
    if (useConv && kernelSize > 1) {
      const kernel = kernelSize % 2 === 0 ? kernelSize + 1 : kernelSize;
      finalLum = new Float32Array(pixelCount);
      const radius = Math.floor(kernel / 2);
      const norm = 1 / (kernel * kernel);
      
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          let sum = 0;
          for (let ky = -radius; ky <= radius; ky++) {
            for (let kx = -radius; kx <= radius; kx++) {
              const nx = ((x + kx) % size + size) % size;
              const ny = ((y + ky) % size + size) % size;
              sum += transformedLum[ny * size + nx];
            }
          }
          finalLum[y * size + x] = sum * norm;
        }
      }
    }
    
    // Apply transformed luminance back to pixels
    for (let i = 0; i < pixelCount; i++) {
      const idx = i * 4;
      const r = sourceData[idx];
      const g = sourceData[idx + 1];
      const b = sourceData[idx + 2];
      const oldL = luminances[i];
      const newL = finalLum[i];
      
      if (oldL > 0.001) {
        const scale = newL / oldL;
        result[idx] = Math.min(255, Math.max(0, Math.round(r * scale)));
        result[idx + 1] = Math.min(255, Math.max(0, Math.round(g * scale)));
        result[idx + 2] = Math.min(255, Math.max(0, Math.round(b * scale)));
      } else {
        const gray = Math.round(newL * 255);
        result[idx] = gray;
        result[idx + 1] = gray;
        result[idx + 2] = gray;
      }
      result[idx + 3] = sourceData[idx + 3]; // Preserve alpha
    }
    
    return result;
  }, []);

  // Capture canvas snapshot for preview mode
  const capturePreviewSnapshot = useCallback(() => {
    if (lumPreviewBaseRef.current) return; // Already captured
    
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    
    const offsetX = torusOffsetRef.current.x;
    const offsetY = torusOffsetRef.current.y;
    lumPreviewBaseRef.current = ctx.getImageData(offsetX, offsetY, TORUS_SIZE, TORUS_HEIGHT);
    
    // Also capture export canvas
    const exportCanvas = exportCanvasRef.current;
    const scale = exportMultiplier;
    const exportSize = TORUS_SIZE * scale;
    const exportHeight = TORUS_HEIGHT * scale;
    if (exportCanvasSizedRef.current && exportCanvas.width === exportSize) {
      const exportCtx = exportCanvas.getContext("2d");
      if (exportCtx) {
        lumPreviewExportRef.current = exportCtx.getImageData(0, 0, exportSize, exportHeight);
      }
    }
    
    setLumPreviewActive(true);
  }, [TORUS_SIZE, exportMultiplier]);

  // Apply preview (restore snapshot, then transform) - ONLY main canvas for speed
  const applyPreview = useCallback(() => {
    markRaster('Luminance adjustment');
    if (!lumPreviewBaseRef.current) return;
    
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    
    const offsetX = torusOffsetRef.current.x;
    const offsetY = torusOffsetRef.current.y;
    
    // Transform from snapshot - only main canvas for live preview (export on commit)
    const transformedData = transformLuminance(
      lumPreviewBaseRef.current.data,
      TORUS_SIZE,
      lumPhase, lumFrequency, lumAmplitude, lumBase,
      lumUseConvolution, lumKernelSize
    );
    
    const newImageData = new ImageData(transformedData, TORUS_SIZE, TORUS_HEIGHT);
    ctx.putImageData(newImageData, offsetX, offsetY);
    scheduleEdgePowderRef.current();
  }, [TORUS_SIZE, lumPhase, lumFrequency, lumAmplitude, lumBase, lumUseConvolution, lumKernelSize, transformLuminance]);

  // Commit preview (make current state permanent) - also apply to export canvas
  const commitLuminance = useCallback(() => {
    // Push the pre-luminance original state onto the undo stack so Apply is undoable.
    // lumPreviewBaseRef holds the canvas before the preview was activated.
    if (lumPreviewBaseRef.current) {
      const ox = Math.round(torusOffsetRef.current.x);
      const oy = Math.round(torusOffsetRef.current.y);
      const snap = {
        displayData: lumPreviewBaseRef.current.data.slice() as Uint8ClampedArray,
        offsetX: ox,
        offsetY: oy,
        exportData: lumPreviewExportRef.current
          ? (lumPreviewExportRef.current.data.slice() as Uint8ClampedArray)
          : null,
        exportSize: lumPreviewExportRef.current ? lumPreviewExportRef.current.width : 0,
      };
      undoStackRef.current.push(snap);
      if (undoStackRef.current.length > 10) undoStackRef.current.shift();
      redoStackRef.current = [];
      setCanUndo(true);
      setCanRedo(false);
    }
    // Apply transform to export canvas (skipped during live preview for speed)
    if (lumPreviewExportRef.current) {
      const exportCanvas = exportCanvasRef.current;
      const scale = exportMultiplier;
      const exportSize = TORUS_SIZE * scale;
      const exportHeight = TORUS_HEIGHT * scale;
      if (exportCanvasSizedRef.current && exportCanvas.width === exportSize) {
        const exportCtx = exportCanvas.getContext("2d");
        if (exportCtx) {
          const exportTransformed = transformLuminance(
            lumPreviewExportRef.current.data,
            exportSize,
            lumPhase, lumFrequency, lumAmplitude, lumBase,
            lumUseConvolution, lumKernelSize
          );
          const newExportImageData = new ImageData(exportTransformed, exportSize, exportHeight);
          exportCtx.putImageData(newExportImageData, 0, 0);
        }
      }
    }
    
    // Clear snapshots - current canvas state becomes the new base
    lumPreviewBaseRef.current = null;
    lumPreviewExportRef.current = null;
    setLumPreviewActive(false);
    scheduleEdgePowderRef.current();
    if (lumPreviewFrameRef.current) {
      cancelAnimationFrame(lumPreviewFrameRef.current);
      lumPreviewFrameRef.current = 0;
    }
  }, [TORUS_SIZE, exportMultiplier, lumPhase, lumFrequency, lumAmplitude, lumBase, lumUseConvolution, lumKernelSize, transformLuminance]);

  // Reset luminance to defaults and restore canvas
  const resetLuminance = useCallback(() => {
    // Restore canvas from snapshot if available
    if (lumPreviewBaseRef.current) {
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext("2d");
        if (ctx) {
          const offsetX = torusOffsetRef.current.x;
          const offsetY = torusOffsetRef.current.y;
          ctx.putImageData(lumPreviewBaseRef.current, offsetX, offsetY);
        }
      }
    }
    
    if (lumPreviewExportRef.current) {
      const exportCanvas = exportCanvasRef.current;
      const scale = exportMultiplier;
      const exportSize = TORUS_SIZE * scale;
      const exportHeight = TORUS_HEIGHT * scale;
      if (exportCanvasSizedRef.current && exportCanvas.width === exportSize) {
        const exportCtx = exportCanvas.getContext("2d");
        if (exportCtx) {
          exportCtx.putImageData(lumPreviewExportRef.current, 0, 0);
        }
      }
    }
    
    // Clear snapshots
    lumPreviewBaseRef.current = null;
    lumPreviewExportRef.current = null;
    setLumPreviewActive(false);
    scheduleEdgePowderRef.current();
    if (lumPreviewFrameRef.current) {
      cancelAnimationFrame(lumPreviewFrameRef.current);
      lumPreviewFrameRef.current = 0;
    }
    
    // Reset sliders to defaults
    setLumPhase(LUM_DEFAULTS.phase);
    setLumFrequency(LUM_DEFAULTS.frequency);
    setLumAmplitude(LUM_DEFAULTS.amplitude);
    setLumBase(LUM_DEFAULTS.base);
    setLumKernelSize(LUM_DEFAULTS.kernelSize);
    setLumUseConvolution(LUM_DEFAULTS.useConvolution);
  }, [TORUS_SIZE, exportMultiplier]);

  // Real-time preview effect - triggers when sliders change during preview mode
  useEffect(() => {
    if (!lumPreviewActive || !lumPreviewBaseRef.current) return;
    
    // Cancel any pending frame
    if (lumPreviewFrameRef.current) {
      cancelAnimationFrame(lumPreviewFrameRef.current);
    }
    
    // Schedule preview update
    lumPreviewFrameRef.current = requestAnimationFrame(() => {
      applyPreview();
      lumPreviewFrameRef.current = 0;
    });
    
    return () => {
      if (lumPreviewFrameRef.current) {
        cancelAnimationFrame(lumPreviewFrameRef.current);
        lumPreviewFrameRef.current = 0;
      }
    };
  }, [lumPreviewActive, lumPhase, lumFrequency, lumAmplitude, lumBase, lumUseConvolution, lumKernelSize, applyPreview]);

  // Wrapper for slider changes - captures snapshot on first change
  const handleLumSliderChange = useCallback((setter: (v: number) => void, value: number) => {
    capturePreviewSnapshot();
    setter(value);
  }, [capturePreviewSnapshot]);

  const handleLumCheckboxChange = useCallback((setter: (v: boolean) => void, value: boolean) => {
    capturePreviewSnapshot();
    setter(value);
  }, [capturePreviewSnapshot]);

  // HSL transform function - converts RGB to HSL, adjusts, converts back
  const transformHSL = useCallback((
    sourceData: Uint8ClampedArray,
    size: number,
    hueShift: number,
    satMult: number,
    lightAdj: number
  ): Uint8ClampedArray => {
    const result = new Uint8ClampedArray(sourceData);
    const pixelCount = size * size;
    
    for (let i = 0; i < pixelCount; i++) {
      const idx = i * 4;
      const r = sourceData[idx] / 255;
      const g = sourceData[idx + 1] / 255;
      const b = sourceData[idx + 2] / 255;
      
      // RGB to HSL
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const l = (max + min) / 2;
      
      let h = 0, s = 0;
      if (max !== min) {
        const d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        switch (max) {
          case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
          case g: h = ((b - r) / d + 2) / 6; break;
          case b: h = ((r - g) / d + 4) / 6; break;
        }
      }
      
      // Apply adjustments
      let newH = (h + hueShift / 360 + 1) % 1;
      let newS = Math.max(0, Math.min(1, s * satMult));
      let newL = Math.max(0, Math.min(1, l + lightAdj));
      
      // HSL to RGB
      let newR, newG, newB;
      if (newS === 0) {
        newR = newG = newB = newL;
      } else {
        const hue2rgb = (p: number, q: number, t: number) => {
          if (t < 0) t += 1;
          if (t > 1) t -= 1;
          if (t < 1/6) return p + (q - p) * 6 * t;
          if (t < 1/2) return q;
          if (t < 2/3) return p + (q - p) * (2/3 - t) * 6;
          return p;
        };
        const q = newL < 0.5 ? newL * (1 + newS) : newL + newS - newL * newS;
        const p = 2 * newL - q;
        newR = hue2rgb(p, q, newH + 1/3);
        newG = hue2rgb(p, q, newH);
        newB = hue2rgb(p, q, newH - 1/3);
      }
      
      result[idx] = Math.round(newR * 255);
      result[idx + 1] = Math.round(newG * 255);
      result[idx + 2] = Math.round(newB * 255);
      result[idx + 3] = sourceData[idx + 3]; // Preserve alpha
    }
    
    return result;
  }, []);

  // Capture HSL preview snapshot
  const captureHslSnapshot = useCallback(() => {
    if (hslPreviewBaseRef.current) return;
    
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    
    const offsetX = torusOffsetRef.current.x;
    const offsetY = torusOffsetRef.current.y;
    hslPreviewBaseRef.current = ctx.getImageData(offsetX, offsetY, TORUS_SIZE, TORUS_HEIGHT);
    
    // Also capture export canvas
    const exportCanvas = exportCanvasRef.current;
    const scale = exportMultiplier;
    const exportSize = TORUS_SIZE * scale;
    const exportHeight = TORUS_HEIGHT * scale;
    if (exportCanvasSizedRef.current && exportCanvas.width === exportSize) {
      const exportCtx = exportCanvas.getContext("2d");
      if (exportCtx) {
        hslPreviewExportRef.current = exportCtx.getImageData(0, 0, exportSize, exportHeight);
      }
    }
    
    setHslPreviewActive(true);
  }, [TORUS_SIZE, exportMultiplier]);

  // Apply HSL preview - ONLY main canvas for speed
  const applyHslPreview = useCallback(() => {
    markRaster('HSL adjustment');
    if (!hslPreviewBaseRef.current) return;
    
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    
    const offsetX = torusOffsetRef.current.x;
    const offsetY = torusOffsetRef.current.y;
    
    const transformedData = transformHSL(
      hslPreviewBaseRef.current.data,
      TORUS_SIZE,
      hslHue, hslSaturation, hslLightness
    );
    
    const newImageData = new ImageData(transformedData, TORUS_SIZE, TORUS_HEIGHT);
    ctx.putImageData(newImageData, offsetX, offsetY);
    scheduleEdgePowderRef.current();
  }, [TORUS_SIZE, hslHue, hslSaturation, hslLightness, transformHSL]);

  // Commit HSL - apply to export canvas and finalize
  const commitHsl = useCallback(() => {
    // Push the pre-HSL original state onto the undo stack so Apply is undoable.
    if (hslPreviewBaseRef.current) {
      const ox = Math.round(torusOffsetRef.current.x);
      const oy = Math.round(torusOffsetRef.current.y);
      const snap = {
        displayData: hslPreviewBaseRef.current.data.slice() as Uint8ClampedArray,
        offsetX: ox,
        offsetY: oy,
        exportData: hslPreviewExportRef.current
          ? (hslPreviewExportRef.current.data.slice() as Uint8ClampedArray)
          : null,
        exportSize: hslPreviewExportRef.current ? hslPreviewExportRef.current.width : 0,
      };
      undoStackRef.current.push(snap);
      if (undoStackRef.current.length > 10) undoStackRef.current.shift();
      redoStackRef.current = [];
      setCanUndo(true);
      setCanRedo(false);
    }
    if (hslPreviewExportRef.current) {
      const exportCanvas = exportCanvasRef.current;
      const scale = exportMultiplier;
      const exportSize = TORUS_SIZE * scale;
      const exportHeight = TORUS_HEIGHT * scale;
      if (exportCanvasSizedRef.current && exportCanvas.width === exportSize) {
        const exportCtx = exportCanvas.getContext("2d");
        if (exportCtx) {
          const exportTransformed = transformHSL(
            hslPreviewExportRef.current.data,
            exportSize,
            hslHue, hslSaturation, hslLightness
          );
          const newExportImageData = new ImageData(exportTransformed, exportSize, exportHeight);
          exportCtx.putImageData(newExportImageData, 0, 0);
        }
      }
    }
    
    hslPreviewBaseRef.current = null;
    hslPreviewExportRef.current = null;
    setHslPreviewActive(false);
    scheduleEdgePowderRef.current();
    if (hslPreviewFrameRef.current) {
      cancelAnimationFrame(hslPreviewFrameRef.current);
      hslPreviewFrameRef.current = 0;
    }
  }, [TORUS_SIZE, exportMultiplier, hslHue, hslSaturation, hslLightness, transformHSL]);

  // Reset HSL to defaults and restore canvas
  const resetHsl = useCallback(() => {
    if (hslPreviewBaseRef.current) {
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext("2d");
        if (ctx) {
          const offsetX = torusOffsetRef.current.x;
          const offsetY = torusOffsetRef.current.y;
          ctx.putImageData(hslPreviewBaseRef.current, offsetX, offsetY);
        }
      }
    }
    
    if (hslPreviewExportRef.current) {
      const exportCanvas = exportCanvasRef.current;
      const scale = exportMultiplier;
      const exportSize = TORUS_SIZE * scale;
      const exportHeight = TORUS_HEIGHT * scale;
      if (exportCanvasSizedRef.current && exportCanvas.width === exportSize) {
        const exportCtx = exportCanvas.getContext("2d");
        if (exportCtx) {
          exportCtx.putImageData(hslPreviewExportRef.current, 0, 0);
        }
      }
    }
    
    hslPreviewBaseRef.current = null;
    hslPreviewExportRef.current = null;
    setHslPreviewActive(false);
    scheduleEdgePowderRef.current();
    if (hslPreviewFrameRef.current) {
      cancelAnimationFrame(hslPreviewFrameRef.current);
      hslPreviewFrameRef.current = 0;
    }
    
    setHslHue(HSL_DEFAULTS.hue);
    setHslSaturation(HSL_DEFAULTS.saturation);
    setHslLightness(HSL_DEFAULTS.lightness);
  }, [TORUS_SIZE, exportMultiplier]);

  // Real-time HSL preview effect
  useEffect(() => {
    if (!hslPreviewActive || !hslPreviewBaseRef.current) return;
    
    if (hslPreviewFrameRef.current) {
      cancelAnimationFrame(hslPreviewFrameRef.current);
    }
    
    hslPreviewFrameRef.current = requestAnimationFrame(() => {
      applyHslPreview();
      hslPreviewFrameRef.current = 0;
    });
    
    return () => {
      if (hslPreviewFrameRef.current) {
        cancelAnimationFrame(hslPreviewFrameRef.current);
        hslPreviewFrameRef.current = 0;
      }
    };
  }, [hslPreviewActive, hslHue, hslSaturation, hslLightness, applyHslPreview]);

  // HSL slider change handler
  const handleHslSliderChange = useCallback((setter: (v: number) => void, value: number) => {
    captureHslSnapshot();
    setter(value);
  }, [captureHslSnapshot]);

  // Calculate pin position (center of torus)
  const pinX = torusOffsetRef.current.x + TORUS_SIZE / 2;
  const pinY = torusOffsetRef.current.y + TORUS_HEIGHT / 2;

  // Drag handlers for first pendulum
  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    
    // Calculate first pendulum bob position
    const originX = torusOffsetRef.current.x + TORUS_SIZE / 2;
    const originY = torusOffsetRef.current.y + TORUS_HEIGHT / 2;
    const bobX = originX + pendulums[0].length * Math.sin(anglesRef.current[0]);
    const bobY = originY + pendulums[0].length * Math.cos(anglesRef.current[0]);
    
    // Check if click is near the first pendulum bob (within 20px)
    const dist = Math.sqrt((mx - bobX) ** 2 + (my - bobY) ** 2);
    if (dist < 20) {
      setIsDragging(true);
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDragging) return;
    
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    
    const originX = torusOffsetRef.current.x + TORUS_SIZE / 2;
    const originY = torusOffsetRef.current.y + TORUS_HEIGHT / 2;
    
    // Calculate angle from origin to mouse
    const dx = mx - originX;
    const dy = my - originY;
    const newAngle = Math.atan2(dx, dy);
    
    // Update first pendulum angle and reset velocity
    anglesRef.current[0] = newAngle;
    velocitiesRef.current[0] = 0;
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
    const touch = e.touches[0];
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = touch.clientX - rect.left;
    const my = touch.clientY - rect.top;
    
    const originX = torusOffsetRef.current.x + TORUS_SIZE / 2;
    const originY = torusOffsetRef.current.y + TORUS_HEIGHT / 2;
    const bobX = originX + pendulums[0].length * Math.sin(anglesRef.current[0]);
    const bobY = originY + pendulums[0].length * Math.cos(anglesRef.current[0]);
    
    const dist = Math.sqrt((mx - bobX) ** 2 + (my - bobY) ** 2);
    if (dist < 30) { // Larger touch target for touch devices
      setIsDragging(true);
      e.preventDefault();
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (!isDragging) return;
    e.preventDefault();
    
    const touch = e.touches[0];
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = touch.clientX - rect.left;
    const my = touch.clientY - rect.top;
    
    const originX = torusOffsetRef.current.x + TORUS_SIZE / 2;
    const originY = torusOffsetRef.current.y + TORUS_HEIGHT / 2;
    
    const dx = mx - originX;
    const dy = my - originY;
    const newAngle = Math.atan2(dx, dy);
    
    anglesRef.current[0] = newAngle;
    velocitiesRef.current[0] = 0;
  };

  const handleTouchEnd = () => {
    setIsDragging(false);
  };

  // Freehand draw mode handlers
  const clearEndpointJoinPreview = () => {
    const preview = endpointJoinPreviewCanvasRef.current;
    const ctx = preview?.getContext('2d');
    if (preview && ctx) ctx.clearRect(0, 0, preview.width, preview.height);
  };
  const findEndpointJoin = (point: { x: number; y: number }) => {
    if (drawingSettings.endpointJoinPercent <= 0) return null;
    const canvas = canvasRef.current;
    const bounds = canvas?.getBoundingClientRect();
    const radius = bounds?.width
      ? screenRadiusToDrawingUnits(10, TORUS_SIZE, bounds.width)
      : 0;
    if (!radius) return null;
    const torus = { width: TORUS_SIZE, height: TORUS_HEIGHT };
    const document = recorderRef.current?.document;
    return document ? findNearbyStrokeEndpoint(document, point, radius, torus) : null;
  };
  const updateEndpointJoinPreview = (candidate: { x: number; y: number } | null) => {
    const preview = endpointJoinPreviewCanvasRef.current;
    const main = canvasRef.current;
    const ctx = preview?.getContext('2d');
    if (!preview || !main || !ctx) return;
    if (preview.width !== main.width) preview.width = main.width;
    if (preview.height !== main.height) preview.height = main.height;
    ctx.clearRect(0, 0, preview.width, preview.height);
    if (!candidate) return;
    const bounds = main.getBoundingClientRect();
    const scaleX = bounds.width ? preview.width / bounds.width : 1;
    const scaleY = bounds.height ? preview.height / bounds.height : 1;
    const offset = torusOffsetRef.current;
    const x = (candidate.x + offset.x) * scaleX;
    const y = (candidate.y + offset.y) * scaleY;
    ctx.save();
    ctx.strokeStyle = '#ffe66d';
    ctx.fillStyle = 'rgba(255, 230, 109, 0.2)';
    ctx.lineWidth = 2 * Math.max(scaleX, scaleY);
    ctx.beginPath();
    ctx.arc(x, y, 7 * Math.max(scaleX, scaleY), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  };
  const canJoinEndpoints = () => liveSimplifyStrokeRef.current &&
    brushShape === 'Line' && connectTrails && !imageStampEnabled &&
    !distortDrawModeRef.current && ensoStrokeRawRef.current === null;

  const handleDrawStart = (clientX: number, clientY: number, rect: DOMRect, timeStamp = 0) => {
    if (!isFrozen || !drawMode) return;
    clearEndpointJoinPreview();
    ignoreDrawUntilPointerUpRef.current = false;
    pendingEnsoDrawEventsRef.current = [];
    latestDrawEventRef.current = null;
    
    const mx = clientX - rect.left;
    const my = clientY - rect.top;
    
    // Convert to continuous unwrapped torus coordinates (can start outside 0–TORUS_SIZE)
    const rawTorusX = mx - torusOffsetRef.current.x;
    const rawTorusY = my - torusOffsetRef.current.y;
    let torusX = rawTorusX;
    let torusY = rawTorusY;
    let startJoinPoint: { x: number; y: number } | null = null;
    const shouldSimplify = conwayVectorPenEnabled && brushShape === 'Line' && connectTrails &&
      !imageStampEnabled && !distortDrawModeRef.current && ensoStrokeRawRef.current === null &&
      !jitterDistance && !dashEnabled && !rakeEnabledRef.current && !useCollision &&
      !drawOnTopRef.current && !showArrows && blendMode === 'source-over';
    if (shouldSimplify) {
      const join = findEndpointJoin({ x: rawTorusX, y: rawTorusY });
      if (join) {
        startJoinPoint = join.point;
        torusX = join.point.x;
        torusY = join.point.y;
        updateEndpointJoinPreview(join.point);
      }
    }
    const wrappedX = ((torusX % TORUS_SIZE) + TORUS_SIZE) % TORUS_SIZE;
    const wrappedY = ((torusY % TORUS_HEIGHT) + TORUS_HEIGHT) % TORUS_HEIGHT;
    
    isDrawingRef.current = true;
    liveSimplifyStrokeRef.current = shouldSimplify;
    liveSimplifyStyleRef.current = {
      color: globalColorActiveRef.current ? globalColorRef.current :
        pendulums[Math.min(2, pendulums.length - 1)]?.color || '#ffffff',
      width: lineWidth,
      opacity: lineOpacity * fineOpacity,
      blendMode: blendModeRef.current,
    };
    lastDrawPosRef.current = { x: torusX, y: torusY };
    smoothedPosRef.current = { x: torusX, y: torusY }; // Initialize smoothed position
    liveSimplifyMasterRef.current = [{
      x: startJoinPoint?.x ?? rawTorusX, y: startJoinPoint?.y ?? rawTorusY,
      sampleIndex: 0, speed: 0, time: timeStamp,
      ...liveSimplifyStyleRef.current,
    }];
    const useEnsoBrush = (ensoBrushEnabled || recursiveEnsoCaptureRef.current !== null) && brushShape === "Line" &&
      !imageStampEnabled && !distortDrawModeRef.current;
    if (conwayVectorPenEnabled && !imageStampEnabled && !distortDrawModeRef.current && !useEnsoBrush) {
      setActiveVectorStroke({
        points: [{ x: startJoinPoint?.x ?? rawTorusX, y: startJoinPoint?.y ?? rawTorusY }],
        color: liveSimplifyStyleRef.current.color,
        width: liveSimplifyStyleRef.current.width,
        opacity: liveSimplifyStyleRef.current.opacity,
      });
    } else {
      setActiveVectorStroke(null);
    }
    liveSimplifyPathRef.current = [{ x: torusX, y: torusY, sampleIndex: 0 }];
    liveSimplifyRenderedIndexRef.current = 0;
    ensoStrokeRawRef.current = useEnsoBrush
      ? [{
          x: torusX, y: torusY, speed: 0,
          velocityWidth: velocityWidth ? velocityWidthMin : lineWidth,
          visible: true,
        }]
      : null;
    ensoStrokeStartRef.current = useEnsoBrush ? { x: torusX, y: torusY } : null;
    ensoStrokeSeedRef.current = Math.floor(Math.random() * 2_000_000_000) + 1;
    ensoStrokeConfigRef.current = useEnsoBrush ? {
      color: "#ffffff",
      renderMode: recursiveEnsoCaptureRef.current !== null ? recursiveEnsoRenderMode : undefined,
      width: lineWidth,
      opacity: lineOpacity * fineOpacity,
      dryBrush: ensoDryBrush / 100,
      bristleSpread: ensoBristleSpread,
      bristleDiameter: ensoBristleDiameter,
      outerBristlesThin: ensoOuterBristlesThin,
      bristleCount: ensoBristleCount,
      bristleOpacityVariation: ensoBristleOpacityVariation / 100,
      palette: ensoPalette,
      secondaryColor: ensoSecondaryColor,
      inkDepletion: ensoInkDepletion,
      opacityFade: ensoOpacityFade / 100,
      velocitySensitive: ensoVelocitySensitive,
      velocityResponse: ensoVelocityResponse,
      seed: ensoStrokeSeedRef.current,
      velocityWidth,
      velocityWidthMin,
      velocityWidthMax,
      velocityWidthReverse,
      paintStyle: {
        alternatingColors,
        alternatePixels,
        grColorEnabled,
        grColorScale,
        grColorSpread,
        tertiaryColors,
        tertiaryDegrees,
        colorGradation,
        gradationColorA,
        gradationColorB,
        gradationDistance,
        speedBrightness,
        brightnessOffset,
        jitterSize,
        jitterSizeMin,
        jitterSizeMax,
        jitterDistance,
        jitterDistanceMin,
        jitterDistanceMax,
        dashEnabled,
        dashOnLength,
        dashOffLength,
        dashGREnabled,
        rakeEnabled: rakeEnabledRef.current,
        rakeNodes: rakeNodesRef.current,
        rakeSpacing: rakeSpacingRef.current,
        showArrows,
        arrowSpacing,
        arrowSize,
        invert: blendMode === "invert",
        randomColors: randomTrailColor && !globalColorActiveRef.current
          ? pendulums.filter(p => p.showTrail).map(p => p.color)
          : undefined,
      },
    } : null;
    ensoStrokeLineCapRef.current = effectiveLineCap;
    ensoStrokeBlendModeRef.current = blendMode;
    ensoLastTimeRef.current = timeStamp;
    ensoLastInputPosRef.current = { x: torusX, y: torusY };
    if (useEnsoBrush) drawOverlay();
    // Reset accumulators for new stroke
    drawDistanceAccumRef.current = 0;
    drawColorFlippedRef.current = false;
    drawArrowDistanceRef.current = 0;
    drawGradationDistRef.current = 0;
    drawGradationAltAccumRef.current = 0;
    drawGradationAltFlippedRef.current = false;
    noiseDistanceAccumRef.current = 0; // Reset noise distance for new stroke
    drawStampAccumRef.current = 0;
    imageStampAccumRef.current = 0;
    // Seed chain-from-B at the pen-down position so the first stamp
    // appears immediately at the cursor, not after travelling one pitch.
    imageStampLastBRef.current = { x: wrappedX, y: wrappedY };
    // Init curve-adapt path buffer — first stamp fires at the very first move event
    curveAdaptPathRef.current = [{ x: wrappedX, y: wrappedY }];
    curveAdaptArcRef.current = [0];
    curveAdaptCurrentStrokeRef.current = [{ x: wrappedX, y: wrappedY }];
    curveAdaptFirstEventRef.current = true; // deferred init: set stampedLen on first move
    // Session management: snapshot before this stroke; first pen-down also captures session baseline
    if (imageStampEnabled && stampCurveAdapt) {
      const snap = captureSnapshot();
      if (!curveAdaptInSessionRef.current) {
        curveAdaptSessionSnapshotRef.current = snap;
        curveAdaptSessionStrokesRef.current = [];
        curveAdaptInSessionRef.current = true;
        setCurveAdaptInSession(true);
      }
      curveAdaptCompletedSnapshotRef.current = snap;
    }
    drawDashAccumRef.current = 0;
    drawDashPenDownRef.current = true;
    // Reset GR thresholds for new stroke
    grDrawThreshRef.current = grColorEnabled ? pickGRInterval(grColorScale, grColorSpread) : alternatePixels;
    grDrawGradThreshRef.current = grColorEnabled ? pickGRInterval(grColorScale, grColorSpread) : alternatePixels;
    // Reset velocity width range for new stroke - start fresh
    velocityWidthRangeRef.current = { min: Infinity, max: 0, decay: 0.995, totalDistance: 0 };
  };

  const handleDrawMove = (
    clientX: number, clientY: number, rect: DOMRect, timeStamp = performance.now(),
    redrawEnsoPreview = true,
    useRawPosition = false,
    forceSimplifyEndpoint = false,
    masterPosition?: { x: number; y: number },
  ) => {
    if (ignoreDrawUntilPointerUpRef.current) return;
    if (!isDrawingRef.current || !lastDrawPosRef.current) return;
    
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    
    const mx = clientX - rect.left;
    const my = clientY - rect.top;
    
    // Convert to continuous unwrapped torus coordinates (can be outside 0–TORUS_SIZE bounds)
    const torusX = mx - torusOffsetRef.current.x;
    const torusY = my - torusOffsetRef.current.y;

    // Apply path smoothing (rope in sand effect) directly in continuous unwrapped space
    // so strokes starting outside the border or spanning > TORUS_SIZE/2 never snap backwards.
    let targetX = torusX;
    let targetY = torusY;
    
    if (useRawPosition) {
      // Recursive capture must terminate at the actual pointer position. Keep
      // the configured smoothing for the path while dragging, then catch up
      // only the final endpoint so the saved geometry is not left behind.
      targetX = torusX;
      targetY = torusY;
      smoothedPosRef.current = { x: targetX, y: targetY };
    } else if (pathSmoothing > 0 && smoothedPosRef.current) {
      // smoothFactor: 1.0 = instant (no smoothing), 0.02 = very smooth (rope in sand)
      // Map 0-100% to 1.0-0.02
      const smoothFactor = 1.0 - (pathSmoothing / 100) * 0.98;
      const dxSmooth = torusX - smoothedPosRef.current.x;
      const dySmooth = torusY - smoothedPosRef.current.y;
      targetX = smoothedPosRef.current.x + dxSmooth * smoothFactor;
      targetY = smoothedPosRef.current.y + dySmooth * smoothFactor;
      smoothedPosRef.current = { x: targetX, y: targetY };
    }

    if (canJoinEndpoints()) {
      updateEndpointJoinPreview(findEndpointJoin({ x: torusX, y: torusY })?.point ?? null);
    } else {
      clearEndpointJoinPreview();
    }

    // With the vector pen on, every hand stroke keeps its full pointer path so it can
    // be shown and edited as a vector line, whatever brush paints its pixels.
    const collectPointerMaster = conwayVectorPenEnabled &&
      !imageStampEnabled && ensoStrokeRawRef.current === null && !distortDrawModeRef.current;
    const simplifyThisStroke = liveSimplifyStrokeRef.current;
    let masterSamples = liveSimplifyMasterRef.current;
    let livePath = liveSimplifyPathRef.current;
    let pathSample = { x: targetX, y: targetY, sampleIndex: livePath.length };
    if (collectPointerMaster) {
      const masterX = masterPosition?.x ?? torusX;
      const masterY = masterPosition?.y ?? torusY;
      const previousMaster = masterSamples[masterSamples.length - 1];
      const sampleSpeed = previousMaster
        ? Math.hypot(masterX - previousMaster.x, masterY - previousMaster.y) /
          Math.max(1, timeStamp - (previousMaster.time ?? timeStamp - 16))
        : 0;
      const sample = {
        x: masterX,
        y: masterY,
        sampleIndex: masterSamples.length,
        speed: sampleSpeed,
        time: timeStamp,
        ...liveSimplifyStyleRef.current,
      };
      if (!previousMaster || sample.x !== previousMaster.x || sample.y !== previousMaster.y) {
        masterSamples = [...masterSamples, sample];
        liveSimplifyMasterRef.current = masterSamples;
        setActiveVectorStroke({
          points: masterSamples.map(p => ({ x: p.x, y: p.y })),
          color: liveSimplifyStyleRef.current.color,
          width: liveSimplifyStyleRef.current.width,
          opacity: liveSimplifyStyleRef.current.opacity,
        });
      }
      if (simplifyThisStroke) {
        const previousPathPoint = livePath[livePath.length - 1];
        pathSample = {
          x: targetX,
          y: targetY,
          sampleIndex: livePath.length,
        };
        if (!previousPathPoint || pathSample.x !== previousPathPoint.x || pathSample.y !== previousPathPoint.y) {
          livePath = [...livePath, pathSample];
          liveSimplifyPathRef.current = livePath;
        }
      }
      if (simplifyThisStroke && drawingSettings.tolerance > 0 && !forceSimplifyEndpoint) {
        const reduced = simplifyLivePath(livePath, drawingSettings.tolerance);
        const newInterior = reduced.filter(point => point.sampleIndex > liveSimplifyRenderedIndexRef.current &&
          point.sampleIndex < livePath.length - 1);
        if (!newInterior.length) {
          const lastRendered = livePath.find(point => point.sampleIndex === liveSimplifyRenderedIndexRef.current);
          const straightRun = lastRendered && Math.hypot(pathSample.x - lastRendered.x, pathSample.y - lastRendered.y) >= drawingSettings.tolerance;
          if (straightRun) {
            targetX = pathSample.x;
            targetY = pathSample.y;
            liveSimplifyRenderedIndexRef.current = pathSample.sampleIndex;
          } else {
            // Retain all raw input while delaying the visible endpoint until the
            // path has enough shape to justify another live segment.
            ensoLastInputPosRef.current = { x: torusX, y: torusY };
            ensoLastTimeRef.current = timeStamp;
            return;
          }
        } else {
          const point = newInterior[0];
          targetX = point.x;
          targetY = point.y;
          liveSimplifyRenderedIndexRef.current = point.sampleIndex;
        }
      }
    }

    const prev = lastDrawPosRef.current;
    const dx = targetX - prev.x;
    const dy = targetY - prev.y;
    const unwrappedX = targetX;
    const unwrappedY = targetY;
    const wrappedX = ((targetX % TORUS_SIZE) + TORUS_SIZE) % TORUS_SIZE;
    const wrappedY = ((targetY % TORUS_HEIGHT) + TORUS_HEIGHT) % TORUS_HEIGHT;

    const segmentLength = Math.sqrt(dx * dx + dy * dy);
    const lastInputPos = ensoLastInputPosRef.current ?? prev;
    const inputDx = torusX - lastInputPos.x;
    const inputDy = torusY - lastInputPos.y;
    ensoLastInputPosRef.current = { x: torusX, y: torusY };
    const elapsedMs = ensoLastTimeRef.current > 0
      ? Math.max(1, timeStamp - ensoLastTimeRef.current)
      : 16;
    ensoLastTimeRef.current = timeStamp;
    // Path smoothing alters only the collected centerline, not the speed
    // measurement used by Enso's width and fast-skip response.
    const handSpeed = Math.hypot(inputDx, inputDy) / elapsedMs;
    const isEnsoStroke = ensoStrokeRawRef.current !== null;
    let ensoMaskVisible = true;

    // Dash / intermittent drawing for freehand tool
    if (dashEnabled && segmentLength > 0 && !isEnsoStroke) {
      drawDashAccumRef.current += segmentLength;
      const threshold = drawDashPenDownRef.current
        ? (dashGREnabled ? pickGRInterval(grColorScale, grColorSpread) : dashOnLength)
        : (dashGREnabled ? pickGRInterval(grColorScale, grColorSpread) : dashOffLength);
      if (drawDashAccumRef.current >= threshold) {
        const wasPenUp = !drawDashPenDownRef.current;
        drawDashPenDownRef.current = !drawDashPenDownRef.current;
        drawDashAccumRef.current = 0;
        // Reset image stamp accumulator on each pen-down burst start
        if (wasPenUp && drawDashPenDownRef.current) {
          imageStampAccumRef.current = 0;
          imageStampLastBRef.current = { x: wrappedX, y: wrappedY };
          drawStampAccumRef.current = 0;
        }
      }
      if (!drawDashPenDownRef.current) {
        ensoMaskVisible = false;
        if (!isEnsoStroke) {
          lastDrawPosRef.current = { x: targetX, y: targetY };
          return;
        }
      }
    }

    // Choose color
    let baseColor = "#ffffff";
    if (randomTrailColor) {
      const enabledColors = pendulums.filter(p => p.showTrail).map(p => p.color);
      if (enabledColors.length > 0) {
        baseColor = enabledColors[Math.floor(Math.random() * enabledColors.length)];
      } else {
        baseColor = pendulums[Math.min(2, pendulums.length - 1)]?.color || "#ffffff";
      }
    } else {
      // Use third pendulum's color (index 2), fallback to first if not enough pendulums
      const pendulumIndex = Math.min(2, pendulums.length - 1);
      baseColor = pendulums[pendulumIndex]?.color || "#ffffff";
    }
    if (globalColorActiveRef.current) baseColor = globalColorRef.current;
    let color = baseColor;
    
    // Handle color determination - gradation takes priority, then alternating/tertiary
    if (colorGradation) {
      // Accumulate distance for gradation
      drawGradationDistRef.current += segmentLength;
      
      // Calculate oscillating progress: A→B→A→B...
      const fullCycle = gradationDistance * 2;
      const posInCycle = drawGradationDistRef.current % fullCycle;
      let progress: number;
      if (posInCycle < gradationDistance) {
        // A → B phase
        progress = posInCycle / gradationDistance;
      } else {
        // B → A phase
        progress = 1 - ((posInCycle - gradationDistance) / gradationDistance);
      }
      
      // Get the gradient color
      color = interpolateColor(gradationColorA, gradationColorB, progress);
      
      // When alternatingColors is enabled, apply complementary shift at intervals
      if (alternatingColors) {
        drawGradationAltAccumRef.current += segmentLength;
        if (drawGradationAltAccumRef.current >= grDrawGradThreshRef.current) {
          drawGradationAltFlippedRef.current = !drawGradationAltFlippedRef.current;
          drawGradationAltAccumRef.current = 0;
          if (grColorEnabled) grDrawGradThreshRef.current = pickGRInterval(grColorScale, grColorSpread);
        }
        if (drawGradationAltFlippedRef.current) {
          color = getComplementaryColor(color);
        }
      }
    } else if (alternatingColors || tertiaryColors) {
      // Handle alternating colors without gradation
      drawDistanceAccumRef.current += segmentLength;
      if (drawDistanceAccumRef.current >= grDrawThreshRef.current) {
        drawColorFlippedRef.current = !drawColorFlippedRef.current;
        drawDistanceAccumRef.current = 0;
        if (grColorEnabled) grDrawThreshRef.current = pickGRInterval(grColorScale, grColorSpread);
      }
      if (drawColorFlippedRef.current) {
        if (tertiaryColors) {
          color = getTertiaryColor(baseColor, tertiaryDegrees);
        } else {
          color = getComplementaryColor(baseColor);
        }
      }
    }
    
    // Handle speed-based brightness (based on drawing speed)
    if (speedBrightness) {
      const range = speedRangeRef.current;
      if (segmentLength < range.min) range.min = segmentLength;
      if (segmentLength > range.max) range.max = segmentLength;
      range.min = range.min * range.decay + segmentLength * (1 - range.decay) * 0.1;
      range.max = range.max * range.decay + segmentLength * (1 - range.decay) * 0.1;
      const spread = Math.max(range.max - range.min, 0.5);
      const speedFactor = Math.min(1, Math.max(0, (segmentLength - range.min) / spread));
      color = adjustColorBrightness(color, speedFactor, brightnessOffset);
    }

    // Invert blend mode: force white so that difference compositing yields pixel inversion
    if (blendMode === "invert") color = "#ffffff";
    
    // Calculate velocity-based line width if enabled (for draw mode)
    let effectiveLineWidth = lineWidth;
    if (velocityWidth) {
      const range = velocityWidthRangeRef.current;
      effectiveLineWidth = isEnsoStroke
        ? getEnsoWidthForSpeed(handSpeed, velocityWidthMin, velocityWidthMax, velocityWidthReverse)
        : getVelocityWidthForSegment(
          segmentLength, range, velocityWidthMin, velocityWidthMax, velocityWidthReverse,
        );
    }
    effectiveLineWidth = resolveDrawingWidth(lineWidth, velocityWidth, effectiveLineWidth);
    
    // Apply jitter size (random size variation, stacks with velocity width)
    if (jitterSize && !isEnsoStroke) {
      effectiveLineWidth = jitterSizeMin + Math.random() * (jitterSizeMax - jitterSizeMin);
    }
    if (masterSamples.length) {
      masterSamples[masterSamples.length - 1] = {
        ...masterSamples[masterSamples.length - 1],
        color, width: effectiveLineWidth, opacity: lineOpacity * fineOpacity,
      };
      liveSimplifyMasterRef.current = masterSamples;
    }
    
    // Apply jitter distance (random offset from path)
    let drawX = unwrappedX;
    let drawY = unwrappedY;
    if (jitterDistance && !isEnsoStroke) {
      const jitterAmount = jitterDistanceMin + Math.random() * (jitterDistanceMax - jitterDistanceMin);
      const jitterAngle = Math.random() * 2 * Math.PI;
      drawX += Math.cos(jitterAngle) * jitterAmount;
      drawY += Math.sin(jitterAngle) * jitterAmount;
    }
    
    const offsetX = torusOffsetRef.current.x;
    const offsetY = torusOffsetRef.current.y;
    
    if (!collisionBitmapRef.current || collisionBitmapRef.current.length !== TORUS_SIZE * TORUS_HEIGHT) {
      collisionBitmapRef.current = new Uint8Array(TORUS_SIZE * TORUS_HEIGHT);
    }

    const isPixelDrawn = (px: number, py: number): boolean => {
      const bitmap = collisionBitmapRef.current;
      if (!bitmap) return false;
      const wx = ((Math.floor(px) % TORUS_SIZE) + TORUS_SIZE) % TORUS_SIZE;
      const wy = ((Math.floor(py) % TORUS_HEIGHT) + TORUS_HEIGHT) % TORUS_HEIGHT;
      if (drawOnTopRef.current && drawOnTopMaskRef.current) {
        if (drawOnTopMaskRef.current[wy * TORUS_SIZE + wx] === 1) return false;
      }
      return bitmap[wy * TORUS_SIZE + wx] === 1;
    };

    // Per-tine collision/draw-on-top gate — evaluates the segment from (fromX,fromY) to (toX,toY)
    const checkSegmentShouldDraw = (fromX: number, fromY: number, toX: number, toY: number): boolean => {
      if (!useCollision) return true;
      const checkRadius = Math.ceil(effectiveLineWidth / 2 + collisionDistance);
      const lineDx = toX - fromX;
      const lineDy = toY - fromY;
      const lineLen = Math.sqrt(lineDx * lineDx + lineDy * lineDy);
      const steps = Math.max(1, Math.ceil(lineLen / 3));
      for (let s = 0; s <= steps; s++) {
        const t = steps > 0 ? s / steps : 1;
        const checkCX = fromX + lineDx * t;
        const checkCY = fromY + lineDy * t;
        for (let dx = -checkRadius; dx <= checkRadius; dx += Math.max(1, checkRadius / 2)) {
          for (let dy = -checkRadius; dy <= checkRadius; dy += Math.max(1, checkRadius / 2)) {
            if (dx * dx + dy * dy <= checkRadius * checkRadius) {
              if (isPixelDrawn(checkCX + dx, checkCY + dy)) return false;
            }
          }
        }
      }
      return true;
    };

    // Compute rake tines using shared helper (collapses to single point when rake disabled)
    const rakeTines = isEnsoStroke
      ? [{ px: 0, py: 0 }]
      : rakeEnabledRef.current
      ? computeRakeOffsets(prev.x, prev.y, drawX, drawY, rakeNodesRef.current, rakeSpacingRef.current)
      : [{ px: 0, py: 0 }];
    const centreIdx = Math.floor(rakeTines.length / 2);

    // Export canvas is NOT written during the stroke — ops are buffered and
    // flushed to the export canvas in one batch when the stroke ends.
    const exportScale = exportMultiplier;

    // Distort Draw: inject velocity at the actual (jitter-applied) stroke position.
    // Runs here so it uses the real drawX/drawY (post-jitter) and the real isPixelDrawn
    // result for the 2.5× collision boost, matching the exact same positions the stroke uses.
    if (distortDrawModeRef.current && injectVelocityRef.current) {
      const collisionBoost = (useCollision && isPixelDrawn(drawX, drawY)) ? 2.5 : 1.0;
      // Normalise stroke direction and use a speed-independent minimum so even
      // slow careful drawing produces strong distortion. Scale by 8 base (vs the
      // drag path's 1.8) and floor the magnitude at 10 units so a stationary
      // brush still pushes pixels when using pinch/bloat/twirl methods.
      const strokeMag = Math.sqrt(dx * dx + dy * dy);
      const injMag = Math.max(strokeMag * 8, 10) * collisionBoost;
      const normDx = strokeMag > 0.01 ? dx / strokeMag : 0;
      const normDy = strokeMag > 0.01 ? dy / strokeMag : 0;
      // Inject at each rake tine — collapses to centre when rake is off
      for (const tine of rakeTines) {
        const txWrapped = (((drawX + tine.px) % TORUS_SIZE) + TORUS_SIZE) % TORUS_SIZE;
        const tyWrapped = (((drawY + tine.py) % TORUS_HEIGHT) + TORUS_HEIGHT) % TORUS_HEIGHT;
        injectVelocityRef.current(txWrapped / TORUS_SIZE, tyWrapped / TORUS_HEIGHT, normDx * injMag, normDy * injMag);
      }
      if (!distortAnimRef.current) {
        distortAnimRef.current = requestAnimationFrame(runDistortLoopRef.current);
      }
    }

    // Fine opacity pre-multiplier: effectiveOpacity = lineOpacity × fineOpacity
    // Allows precise tuning of low opacity values that are hard to dial with the main slider.
    const effectiveOpacity = lineOpacity * fineOpacity;
    // Distort Draw with Ink off: render at zero opacity so full stroke machinery runs
    // (collision, jitter, rake all fire) but nothing is painted onto the canvas.
    const suppressInk = distortDrawModeRef.current && !distortDrawInkRef.current;

    // Apply blend mode + effective opacity for all draw operations in this callback.
    // exportCtx is never passed here — export ops are buffered for end-of-stroke replay.
    applyDrawCtx(ctx, null, blendMode, suppressInk ? 0 : effectiveOpacity);

    if (ensoStrokeRawRef.current !== null) {
      // Only retain smoothed path data while down; the pigment and its whole
      // stroke ink depletion are committed as one operation on pointer-up.
      const rawPoints = ensoStrokeRawRef.current;
      const config = ensoStrokeConfigRef.current;
      // Match ordinary freehand collision gating before marking this segment.
      // The check runs before markSegmentOnBitmap, so a segment cannot reject itself.
      const ensoSegmentVisible = ensoMaskVisible && !suppressInk &&
        checkSegmentShouldDraw(prev.x, prev.y, unwrappedX, unwrappedY);
      if (config && rawPoints.length === 1) config.color = baseColor;
      const lastRaw = rawPoints[rawPoints.length - 1];
      if (rawPoints.length === 1) {
        rawPoints[0].speed = handSpeed;
        rawPoints[0].velocityWidth = effectiveLineWidth;
        rawPoints[0].visible = ensoSegmentVisible;
      }
      rawPoints.push({
        x: lastRaw.x + dx,
        y: lastRaw.y + dy,
        speed: handSpeed,
        velocityWidth: effectiveLineWidth,
        visible: ensoSegmentVisible,
      });
      if (collisionBitmapRef.current && ensoSegmentVisible && blendMode !== 'destination-out') {
        markSegmentOnBitmap(
          collisionBitmapRef.current, prev.x, prev.y, wrappedX, wrappedY,
          Math.ceil(lineWidth / 2), TORUS_SIZE, TORUS_HEIGHT,
        );
      }
      if (redrawEnsoPreview) drawOverlay();
    } else if (connectTrails) {
      const isImgStamp = imageStampEnabled && imageStampMipmapsRef.current.length > 0;
      if (brushShape !== "Line" || isImgStamp) {
        markRaster('Stamped and smeared marks');
        // ── Stamp mode — accumulator-based stamping along each tine segment ───
        ctx.fillStyle = color;
        const segDx = drawX - prev.x;
        const segDy = drawY - prev.y;
        const segLen = Math.hypot(segDx, segDy);

        // Image stamp computes pitch from anchor distance × brush diameter
        const brushDiameter = effectiveLineWidth * 2;
        let currentStampSpacing = stampSpacing;
        let anchorAngle = 0;
        if (isImgStamp) {
          const normDist = Math.hypot(
            imageStampAnchorB.x - imageStampAnchorA.x,
            imageStampAnchorB.y - imageStampAnchorA.y
          );
          currentStampSpacing = Math.max(1, normDist * brushDiameter);
          anchorAngle = Math.atan2(
            imageStampAnchorB.y - imageStampAnchorA.y,
            imageStampAnchorB.x - imageStampAnchorA.x
          );
        }

        // Shape stamps use arc-length accumulator; image stamps use chain-from-B
        const accumBefore = isImgStamp ? 0 : drawStampAccumRef.current;
        if (!isImgStamp && segLen > 0.001) {
          drawStampAccumRef.current = (accumBefore + segLen) % currentStampSpacing;
        }

        let centreTineDrawn = false;
        if (segLen > 0.001) {
          const pathAngle = Math.atan2(segDy, segDx);
          const sAngle = isImgStamp ? (pathAngle - anchorAngle) : (rotateToPath ? pathAngle : 0);
          const ux = segDx / segLen, uy = segDy / segLen;

          if (isImgStamp) {
            if (stampCurveAdapt) {
              // ── Curve-Adapt: polyline-walk stamping ───────────────────────────────
              // Records the drawn path as a downsampled polyline (min vertex spacing =
              // curveAdaptSegLen px). Stamps are placed at exact pitch intervals along
              // the polyline arc length. Each stamp is oriented to the local path tangent
              // at its arc-length position — not just the current raw pointer segment.
              // First stamp fires at the pen-down position on the very first move event.

              const wrappedDrawX = ((drawX % TORUS_SIZE) + TORUS_SIZE) % TORUS_SIZE;
              const wrappedDrawY = ((drawY % TORUS_HEIGHT) + TORUS_HEIGHT) % TORUS_HEIGHT;

              // ── Raw vertex recording ──────────────────────────────────────────────
              const path = curveAdaptPathRef.current;
              const arcs = curveAdaptArcRef.current;
              const lastVert = path[path.length - 1];
              // Compute delta using wrapped versions of both endpoints so the
              // difference is always a short torus displacement (< TORUS_SIZE/2),
              // regardless of how large the accumulated continuous coordinate has grown.
              const wrappedLastX = ((lastVert.x % TORUS_SIZE) + TORUS_SIZE) % TORUS_SIZE;
              const wrappedLastY = ((lastVert.y % TORUS_HEIGHT) + TORUS_HEIGHT) % TORUS_HEIGHT;
              let vdx = wrappedDrawX - wrappedLastX;
              let vdy = wrappedDrawY - wrappedLastY;
              if (vdx > TORUS_SIZE / 2) vdx -= TORUS_SIZE;
              if (vdx < -TORUS_SIZE / 2) vdx += TORUS_SIZE;
              if (vdy > TORUS_HEIGHT / 2) vdy -= TORUS_HEIGHT;
              if (vdy < -TORUS_HEIGHT / 2) vdy += TORUS_HEIGHT;
              const vDist = Math.hypot(vdx, vdy);
              if (vDist >= curveAdaptSegLen) {
                // Store CONTINUOUS (unwrapped) coordinates — accumulate from lastVert
                // using the torus-safe delta so the path never jumps at the torus boundary.
                // Stamp placement wraps back to [0, TORUS_SIZE] at draw time.
                const newPt = { x: lastVert.x + vdx, y: lastVert.y + vdy };
                path.push(newPt);
                arcs.push(arcs[arcs.length - 1] + vDist);
                curveAdaptCurrentStrokeRef.current.push(newPt);
              }

              // ── Build RDP-simplified AB chain ─────────────────────────────────────
              const rdpInline = (p: {x:number;y:number}[], tol: number): {x:number;y:number}[] => {
                if (p.length < 3) return p;
                const s = p[0], e = p[p.length-1];
                const dx = e.x-s.x, dy = e.y-s.y, len = Math.hypot(dx, dy);
                let maxD = 0, idx = 0;
                for (let i = 1; i < p.length-1; i++) {
                  const d = len > 0 ? Math.abs(dy*p[i].x - dx*p[i].y + e.x*s.y - e.y*s.x)/len : Math.hypot(p[i].x-s.x, p[i].y-s.y);
                  if (d > maxD) { maxD = d; idx = i; }
                }
                if (maxD > tol) return [...rdpInline(p.slice(0, idx+1), tol).slice(0,-1), ...rdpInline(p.slice(idx), tol)];
                return [s, e];
              };
              let abPath = rdpInline(path, curveAdaptRdpTol);
              // Merge short segments
              if (curveAdaptMinSeg > 0 && abPath.length > 2) {
                const merged = [abPath[0]]; let last = abPath[0];
                for (let i = 1; i < abPath.length-1; i++) {
                  if (Math.hypot(abPath[i].x-last.x, abPath[i].y-last.y) >= curveAdaptMinSeg) { merged.push(abPath[i]); last = abPath[i]; }
                }
                merged.push(abPath[abPath.length-1]);
                abPath = merged;
              }
              // Subdivide long segments
              if (curveAdaptMaxSegLen > 0) {
                const sub: {x:number;y:number}[] = [abPath[0]];
                for (let i = 1; i < abPath.length; i++) {
                  const sdx2 = abPath[i].x-abPath[i-1].x, sdy2 = abPath[i].y-abPath[i-1].y;
                  const segD = Math.hypot(sdx2, sdy2);
                  const steps = segD > curveAdaptMaxSegLen ? Math.ceil(segD/curveAdaptMaxSegLen) : 1;
                  for (let ss = 1; ss <= steps; ss++) sub.push({ x: abPath[i-1].x+sdx2*ss/steps, y: abPath[i-1].y+sdy2*ss/steps });
                }
                abPath = sub;
              }
              curveAdaptSimplifiedRef.current = abPath;

              // ── Restore completed-strokes snapshot, then re-stamp current stroke ───
              // This ensures the live RDP chain is always exactly what's on canvas.
              const completedSnap = curveAdaptCompletedSnapshotRef.current;
              if (completedSnap) {
                restoreSnapshot(completedSnap);
                // Export ops accumulated for the now-discarded curve-adapt intermediate
                // state are no longer valid — the restore rewinds the export canvas back
                // to the pre-stroke state, and the re-stamp below will re-accumulate
                // correct ops representing the final shape.
                strokeExportOpsRef.current = [];
              }

              // ── One stamp per AB segment, scaled so A lands on V[i] and B on V[i+1] ─
              const normDist = Math.hypot(imageStampAnchorB.x - imageStampAnchorA.x, imageStampAnchorB.y - imageStampAnchorA.y);
              if (normDist > 0.001 && abPath.length >= 2) {
                for (let si = 0; si < abPath.length - 1; si++) {
                  let sdx = abPath[si+1].x - abPath[si].x;
                  let sdy = abPath[si+1].y - abPath[si].y;
                  if (sdx > TORUS_SIZE/2) sdx -= TORUS_SIZE; if (sdx < -TORUS_SIZE/2) sdx += TORUS_SIZE;
                  if (sdy > TORUS_HEIGHT/2) sdy -= TORUS_HEIGHT; if (sdy < -TORUS_HEIGHT/2) sdy += TORUS_HEIGHT;
                  const segLen = Math.hypot(sdx, sdy);
                  if (segLen < 0.5) continue;
                  const stampDiam = segLen / normDist;
                  const stampAngle = Math.atan2(sdy, sdx) - anchorAngle;
                  const stampX = ((abPath[si].x % TORUS_SIZE) + TORUS_SIZE) % TORUS_SIZE;
                  const stampY = ((abPath[si].y % TORUS_HEIGHT) + TORUS_HEIGHT) % TORUS_HEIGHT;
                  const mipmap = selectImageMipmap(imageStampMipmapsRef.current, stampDiam);

                  for (let ti = 0; ti < rakeTines.length; ti++) {
                    const tine = rakeTines[ti];
                    const sx = stampX + tine.px;
                    const sy = stampY + tine.py;
                    if (!checkSegmentShouldDraw(sx-0.5, sy-0.5, sx+0.5, sy+0.5)) continue;
                    const wx = ((sx % TORUS_SIZE) + TORUS_SIZE) % TORUS_SIZE;
                    const wy = ((sy % TORUS_HEIGHT) + TORUS_HEIGHT) % TORUS_HEIGHT;
                    for (const { dx: gx, dy: gy } of getGhostOffsets(wx, wy, stampDiam / 2, TORUS_SIZE, TORUS_HEIGHT)) {
                      ctx.save();
                      applyDrawCtx(ctx, null, blendMode, suppressInk ? 0 : effectiveOpacity);
                      ctx.translate(offsetX + wx + gx, offsetY + wy + gy);
                      ctx.rotate(stampAngle);
                      if (blendMode === "invert") drawImageWhiteMask(ctx, mipmap, -imageStampAnchorA.x * stampDiam, -imageStampAnchorA.y * stampDiam, stampDiam, stampDiam);
                      else ctx.drawImage(mipmap, -imageStampAnchorA.x * stampDiam, -imageStampAnchorA.y * stampDiam, stampDiam, stampDiam);
                      ctx.restore();
                    }
                    if (collisionBitmapRef.current && !suppressInk && blendMode !== 'destination-out')
                      markSegmentOnBitmap(collisionBitmapRef.current, sx, sy, sx, sy, Math.ceil(stampDiam / 2), TORUS_SIZE, TORUS_HEIGHT);
                    strokeExportOpsRef.current.push({ kind: 'img', wx, wy, diam: stampDiam, angle: stampAngle, anchorAx: imageStampAnchorA.x, anchorAy: imageStampAnchorA.y, mipmaps: imageStampMipmapsRef.current, whiteMask: blendMode === 'invert', alpha: suppressInk ? 0 : effectiveOpacity, blendMode });
                    if (ti === centreIdx) centreTineDrawn = true;
                  }
                }
              }

              // ── Debug AB-chain overlay ────────────────────────────────────────────
              // Shows the RDP-simplified polygon: thick cyan edges + big white dots
              // at each vertex. This IS the AB chain the stamps follow — not the
              // raw cursor cloud. Gaps in the stamps will appear as gaps here too.
              if (curveAdaptDebug) {
                const dbgCv = curveAdaptDebugCanvasRef.current;
                const mainCv = canvasRef.current;
                if (dbgCv && mainCv) {
                  if (dbgCv.width !== mainCv.width || dbgCv.height !== mainCv.height) {
                    dbgCv.width = mainCv.width;
                    dbgCv.height = mainCv.height;
                  }
                  const dbg = dbgCv.getContext("2d");
                  if (dbg) {
                    dbg.clearRect(0, 0, dbgCv.width, dbgCv.height);
                    const ab = curveAdaptSimplifiedRef.current;
                    if (ab.length > 1) {
                      dbg.save();
                      // AB-chain edges — draw each segment individually, wrapping coordinates
                      dbg.strokeStyle = "rgba(0,220,255,0.9)";
                      dbg.lineWidth = 2.5;
                      dbg.lineJoin = "miter";
                      for (let i = 0; i < ab.length - 1; i++) {
                        const ax = offsetX + ((ab[i].x % TORUS_SIZE) + TORUS_SIZE) % TORUS_SIZE;
                        const ay = offsetY + ((ab[i].y % TORUS_HEIGHT) + TORUS_HEIGHT) % TORUS_HEIGHT;
                        const bx = offsetX + ((ab[i+1].x % TORUS_SIZE) + TORUS_SIZE) % TORUS_SIZE;
                        const by = offsetY + ((ab[i+1].y % TORUS_HEIGHT) + TORUS_HEIGHT) % TORUS_HEIGHT;
                        // Only draw segment if it doesn't jump across the torus (cross-boundary segs are pen-lift)
                        if (Math.abs(bx - ax) < TORUS_SIZE / 2 && Math.abs(by - ay) < TORUS_HEIGHT / 2) {
                          dbg.beginPath();
                          dbg.moveTo(ax, ay);
                          dbg.lineTo(bx, by);
                          dbg.stroke();
                        }
                      }
                      // AB-chain vertices — large white-outlined dots
                      for (let i = 0; i < ab.length; i++) {
                        const px = offsetX + ((ab[i].x % TORUS_SIZE) + TORUS_SIZE) % TORUS_SIZE;
                        const py = offsetY + ((ab[i].y % TORUS_HEIGHT) + TORUS_HEIGHT) % TORUS_HEIGHT;
                        // outer white ring
                        dbg.beginPath();
                        dbg.arc(px, py, 7, 0, Math.PI * 2);
                        dbg.fillStyle = "rgba(255,255,255,0.9)";
                        dbg.fill();
                        // inner colour: green for first, red for last, yellow for middle
                        dbg.beginPath();
                        dbg.arc(px, py, 4.5, 0, Math.PI * 2);
                        dbg.fillStyle = i === 0 ? "rgba(0,255,100,1)" : i === ab.length - 1 ? "rgba(255,60,60,1)" : "rgba(255,220,0,1)";
                        dbg.fill();
                      }
                      dbg.restore();
                    }
                  }
                }
              }
            } else {
            // ── Chain-from-B: place each tile's A exactly at the previous tile's B ──
            // This guarantees perfect A→B→A→B alignment regardless of path curvature.
            const lastB = imageStampLastBRef.current;
            let stampA: { x: number; y: number } | null = lastB;
            let d: number;

            if (lastB === null) {
              // First stamps of this stroke: use accumulator to find first placement
              const acc = imageStampAccumRef.current;
              d = currentStampSpacing - acc;
              if (d <= 0) d += currentStampSpacing;
            } else {
              // Project lastB onto this segment using minimum-image convention
              let bdx = lastB.x - prev.x;
              let bdy = lastB.y - prev.y;
              if (bdx > TORUS_SIZE / 2) bdx -= TORUS_SIZE;
              if (bdx < -TORUS_SIZE / 2) bdx += TORUS_SIZE;
              if (bdy > TORUS_HEIGHT / 2) bdy -= TORUS_HEIGHT;
              if (bdy < -TORUS_HEIGHT / 2) bdy += TORUS_HEIGHT;
              d = bdx * ux + bdy * uy;
            }

            let anyStampPlaced = false;
            while (d <= segLen) {
              // A of this stamp: exact B of previous stamp (or arc-length for first)
              let aX: number, aY: number;
              if (stampA !== null) {
                aX = stampA.x;
                aY = stampA.y;
              } else {
                aX = prev.x + ux * d;
                aY = prev.y + uy * d;
              }

              for (let ti = 0; ti < rakeTines.length; ti++) {
                const tine = rakeTines[ti];
                const sx = aX + tine.px;
                const sy = aY + tine.py;
                if (!checkSegmentShouldDraw(sx - 0.5, sy - 0.5, sx + 0.5, sy + 0.5)) continue;
                const wx = ((sx % TORUS_SIZE) + TORUS_SIZE) % TORUS_SIZE;
                const wy = ((sy % TORUS_HEIGHT) + TORUS_HEIGHT) % TORUS_HEIGHT;
                const mipmap = selectImageMipmap(imageStampMipmapsRef.current, brushDiameter);
                // Ghost-copy pattern: draw up to 4 copies when stamp straddles a torus edge
                for (const { dx: gx, dy: gy } of getGhostOffsets(wx, wy, brushDiameter / 2, TORUS_SIZE, TORUS_HEIGHT)) {
                  ctx.save();
                  applyDrawCtx(ctx, null, blendMode, suppressInk ? 0 : effectiveOpacity);
                  ctx.translate(offsetX + wx + gx, offsetY + wy + gy);
                  ctx.rotate(sAngle);
                  if (blendMode === "invert") drawImageWhiteMask(ctx, mipmap, -imageStampAnchorA.x * brushDiameter, -imageStampAnchorA.y * brushDiameter, brushDiameter, brushDiameter);
                  else ctx.drawImage(mipmap, -imageStampAnchorA.x * brushDiameter, -imageStampAnchorA.y * brushDiameter, brushDiameter, brushDiameter);
                  ctx.restore();
                }
                if (collisionBitmapRef.current && !suppressInk && blendMode !== 'destination-out')
                  markSegmentOnBitmap(collisionBitmapRef.current, sx, sy, sx, sy, Math.ceil(brushDiameter / 2), TORUS_SIZE, TORUS_HEIGHT);
                strokeExportOpsRef.current.push({ kind: 'img', wx, wy, diam: brushDiameter, angle: sAngle, anchorAx: imageStampAnchorA.x, anchorAy: imageStampAnchorA.y, mipmaps: imageStampMipmapsRef.current, whiteMask: blendMode === 'invert', alpha: suppressInk ? 0 : effectiveOpacity, blendMode });
                if (ti === centreIdx) centreTineDrawn = true;
              }

              // B of this stamp → A of next stamp (wrap to prevent unbounded growth)
              stampA = {
                x: ((aX + ux * currentStampSpacing) % TORUS_SIZE + TORUS_SIZE) % TORUS_SIZE,
                y: ((aY + uy * currentStampSpacing) % TORUS_HEIGHT + TORUS_HEIGHT) % TORUS_HEIGHT,
              };
              anyStampPlaced = true;
              d += currentStampSpacing;
            }

            if (anyStampPlaced) {
              imageStampLastBRef.current = stampA;
            } else if (lastB === null) {
              // No stamp yet this stroke: advance accumulator toward first stamp
              imageStampAccumRef.current = (imageStampAccumRef.current + segLen) % currentStampSpacing;
            }
            // If lastB was set but no stamp this segment: carry lastB forward unchanged
            } // end !stampCurveAdapt

          } else {
            // ── Shape stamp: arc-length accumulator ──────────────────────────────
            let d = currentStampSpacing - accumBefore;
            if (d <= 0) d += currentStampSpacing;
            while (d <= segLen) {
              for (let ti = 0; ti < rakeTines.length; ti++) {
                const tine = rakeTines[ti];
                const sx = prev.x + ux * d + tine.px;
                const sy = prev.y + uy * d + tine.py;
                if (!checkSegmentShouldDraw(sx - 0.5, sy - 0.5, sx + 0.5, sy + 0.5)) continue;
                const wx = ((sx % TORUS_SIZE) + TORUS_SIZE) % TORUS_SIZE;
                const wy = ((sy % TORUS_HEIGHT) + TORUS_HEIGHT) % TORUS_HEIGHT;
                for (const { dx: gx, dy: gy } of getGhostOffsets(wx, wy, effectiveLineWidth, TORUS_SIZE, TORUS_HEIGHT)) {
                  drawStampShape(ctx, offsetX + wx + gx, offsetY + wy + gy, effectiveLineWidth, sAngle, brushShape);
                }
                if (collisionBitmapRef.current && !suppressInk && blendMode !== 'destination-out')
                  markSegmentOnBitmap(collisionBitmapRef.current, sx, sy, sx, sy, Math.ceil(effectiveLineWidth), TORUS_SIZE, TORUS_HEIGHT);
                strokeExportOpsRef.current.push({ kind: 'stamp', wx, wy, size: effectiveLineWidth, angle: sAngle, shape: brushShape, fillStyle: color, alpha: suppressInk ? 0 : effectiveOpacity, blendMode });
                if (ti === centreIdx) centreTineDrawn = true;
              }
              d += currentStampSpacing;
            }
          }
        }
        // Draw arrows on centre tine only
        if (showArrows && centreTineDrawn) {
          drawArrowDistanceRef.current += segmentLength;
          if (drawArrowDistanceRef.current >= arrowSpacing) {
            drawArrowDistanceRef.current = 0;
            const angle = Math.atan2(drawY - prev.y, drawX - prev.x);
            const cx = drawX + rakeTines[centreIdx].px;
            const cy = drawY + rakeTines[centreIdx].py;
            drawArrow(ctx, cx, cy, angle, arrowSize, color, offsetX, offsetY);
          }
        }
      } else {
        // ── Line mode — evaluate shouldDraw and draw independently per tine ──
        ctx.strokeStyle = color;
        ctx.lineWidth = effectiveLineWidth;
        ctx.lineCap = effectiveLineCap;
        let centreTineDrawn = false;
        for (let ti = 0; ti < rakeTines.length; ti++) {
          const tine = rakeTines[ti];
          const tineFromX = prev.x + tine.px;
          const tineFromY = prev.y + tine.py;
          const tineToX   = drawX  + tine.px;
          const tineToY   = drawY  + tine.py;
          if (!checkSegmentShouldDraw(tineFromX, tineFromY, tineToX, tineToY)) continue;
          drawTorusLine(ctx, tineFromX, tineFromY, tineToX, tineToY, offsetX, offsetY);
          if (collisionBitmapRef.current && !suppressInk && blendMode !== 'destination-out')
            markSegmentOnBitmap(collisionBitmapRef.current, tineFromX, tineFromY, tineToX, tineToY, Math.ceil(effectiveLineWidth / 2), TORUS_SIZE, TORUS_HEIGHT);
          if (!liveSimplifyStrokeRef.current) {
            strokeExportOpsRef.current.push({ kind: 'line', x1: tineFromX, y1: tineFromY, x2: tineToX, y2: tineToY, strokeStyle: color, lineWidth: effectiveLineWidth, lineCap: effectiveLineCap, alpha: suppressInk ? 0 : effectiveOpacity, blendMode });
          }
          if (ti === centreIdx) centreTineDrawn = true;
        }
        // Draw arrows on centre tine only, and only when centre tine was drawn
        if (showArrows && centreTineDrawn) {
          drawArrowDistanceRef.current += segmentLength;
          if (drawArrowDistanceRef.current >= arrowSpacing) {
            drawArrowDistanceRef.current = 0;
            const angle = Math.atan2(drawY - prev.y, drawX - prev.x);
            const cx = drawX + rakeTines[centreIdx].px;
            const cy = drawY + rakeTines[centreIdx].py;
            drawArrow(ctx, cx, cy, angle, arrowSize, color, offsetX, offsetY);
            strokeExportOpsRef.current.push({ kind: 'arrow', x: cx, y: cy, angle, size: arrowSize, strokeStyle: color, lineWidth: effectiveLineWidth, lineCap: effectiveLineCap, alpha: suppressInk ? 0 : effectiveOpacity, blendMode });
          }
        }
      }
    } else {
      // Dot mode — evaluate shouldDraw per tine at the dot position
      ctx.fillStyle = color;
      const isImgStampDot = imageStampEnabled && imageStampMipmapsRef.current.length > 0;
      const brushDiamDot = effectiveLineWidth * 2;
      for (const tine of rakeTines) {
        const tineDotX = drawX + tine.px;
        const tineDotY = drawY + tine.py;
        if (useCollision && isPixelDrawn(tineDotX, tineDotY)) continue;
        const wrX = ((tineDotX % TORUS_SIZE) + TORUS_SIZE) % TORUS_SIZE;
        const wrY = ((tineDotY % TORUS_HEIGHT) + TORUS_HEIGHT) % TORUS_HEIGHT;
        if (isImgStampDot) {
          const mipmap = selectImageMipmap(imageStampMipmapsRef.current, brushDiamDot);
          const half = brushDiamDot / 2;
          for (const { dx: gx, dy: gy } of getGhostOffsets(wrX, wrY, half, TORUS_SIZE, TORUS_HEIGHT)) {
            ctx.save();
            applyDrawCtx(ctx, null, blendMode, suppressInk ? 0 : effectiveOpacity);
            if (blendMode === "invert") drawImageWhiteMask(ctx, mipmap, offsetX + wrX + gx - half, offsetY + wrY + gy - half, brushDiamDot, brushDiamDot);
            else ctx.drawImage(mipmap, offsetX + wrX + gx - half, offsetY + wrY + gy - half, brushDiamDot, brushDiamDot);
            ctx.restore();
          }
          if (collisionBitmapRef.current && !suppressInk && blendMode !== 'destination-out')
            markSegmentOnBitmap(collisionBitmapRef.current, tineDotX, tineDotY, tineDotX, tineDotY, Math.ceil(brushDiamDot / 2), TORUS_SIZE, TORUS_HEIGHT);
          strokeExportOpsRef.current.push({ kind: 'img', wx: wrX, wy: wrY, diam: brushDiamDot, angle: 0, anchorAx: 0.5, anchorAy: 0.5, mipmaps: imageStampMipmapsRef.current, whiteMask: blendMode === 'invert', alpha: suppressInk ? 0 : effectiveOpacity, blendMode });
        } else if (brushShape !== "Line") {
          markRaster('Stamped and smeared marks');
          for (const { dx: gx, dy: gy } of getGhostOffsets(wrX, wrY, effectiveLineWidth, TORUS_SIZE, TORUS_HEIGHT)) {
            drawStampShape(ctx, offsetX + wrX + gx, offsetY + wrY + gy, effectiveLineWidth, 0, brushShape);
          }
          if (collisionBitmapRef.current && !suppressInk && blendMode !== 'destination-out')
            markSegmentOnBitmap(collisionBitmapRef.current, tineDotX, tineDotY, tineDotX, tineDotY, Math.ceil(effectiveLineWidth), TORUS_SIZE, TORUS_HEIGHT);
          strokeExportOpsRef.current.push({ kind: 'stamp', wx: wrX, wy: wrY, size: effectiveLineWidth, angle: 0, shape: brushShape, fillStyle: color, alpha: suppressInk ? 0 : effectiveOpacity, blendMode });
        } else {
          for (const { dx: gx, dy: gy } of getGhostOffsets(wrX, wrY, effectiveLineWidth, TORUS_SIZE, TORUS_HEIGHT)) {
            ctx.beginPath();
            ctx.arc(offsetX + wrX + gx, offsetY + wrY + gy, effectiveLineWidth, 0, 2 * Math.PI);
            ctx.fill();
          }
          if (collisionBitmapRef.current && !suppressInk && blendMode !== 'destination-out')
            markSegmentOnBitmap(collisionBitmapRef.current, tineDotX, tineDotY, tineDotX, tineDotY, Math.ceil(effectiveLineWidth), TORUS_SIZE, TORUS_HEIGHT);
          strokeExportOpsRef.current.push({ kind: 'fillCircle', wx: wrX, wy: wrY, r: effectiveLineWidth, fillStyle: color, alpha: suppressInk ? 0 : effectiveOpacity, blendMode });
        }
      }
    }
    
    // Noise zPraha trigger - apply noise filter based on drawing distance
    if (noiseZPrahaEnabled && segmentLength > 0) {
      noiseDistanceAccumRef.current += segmentLength;
      // Noise will be applied when drawing ends (handleDrawEnd) to prevent freezing
      // We just accumulate distance here without blocking
    }
    
    // Reset blend mode + opacity after all draw operations
    resetDrawCtx(ctx, null);

    // Save centre-tine position in continuous unwrapped coordinates for next frame
    const centreTineOff = rakeTines[centreIdx];
    lastDrawPosRef.current = { x: targetX + centreTineOff.px, y: targetY + centreTineOff.py };

  };

  // ── Flush buffered export-canvas ops ─────────────────────────────────────
  // Called once at stroke-end. Replays all deferred ops onto the high-res
  // export canvas in a single synchronous batch so the main pointer-move
  // path stays free of heavyweight export-canvas writes.
  const flushExportOps = () => {
    const ops = strokeExportOpsRef.current;
    if (ops.length === 0) return;

    const exportCanvas = exportCanvasRef.current;
    const exportScale = exportMultiplier;
    const exportSize = TORUS_SIZE * exportScale;
    const exportHeight = TORUS_HEIGHT * exportScale;
    if (!exportCanvasSizedRef.current || exportCanvas.width !== exportSize) {
      strokeExportOpsRef.current = [];
      return;
    }
    const exportCtx = exportCanvas.getContext("2d");
    if (!exportCtx) { strokeExportOpsRef.current = []; return; }

    for (const op of ops) {
      const effectiveBM: GlobalCompositeOperation = op.blendMode === 'invert' ? 'difference' : op.blendMode;
      exportCtx.globalCompositeOperation = effectiveBM;
      exportCtx.globalAlpha = op.kind === 'enso' ? 1 : op.alpha;

      switch (op.kind) {
        case 'line': {
          exportCtx.strokeStyle = op.strokeStyle;
          exportCtx.lineWidth = op.lineWidth * exportScale;
          exportCtx.lineCap = op.lineCap;
          drawExportTorusLinePure(exportCtx, op.x1, op.y1, op.x2, op.y2, exportScale, TORUS_SIZE, antiAliasing, TORUS_HEIGHT);
          break;
        }
        case 'arc': {
          exportCtx.strokeStyle = op.strokeStyle;
          exportCtx.lineWidth = op.lineWidth * exportScale;
          exportCtx.lineCap = op.lineCap;
          drawExportTorusArcPure(exportCtx, op.cx, op.cy, op.r, op.a0, op.a1, exportScale, TORUS_SIZE, antiAliasing, TORUS_HEIGHT);
          break;
        }
        case 'arrow': {
          exportCtx.strokeStyle = op.strokeStyle;
          exportCtx.lineWidth = op.lineWidth * exportScale;
          exportCtx.lineCap = op.lineCap;
          exportCtx.lineJoin = 'round';
          drawExportArrowPure(exportCtx, op.x, op.y, op.angle, op.size, exportScale, TORUS_SIZE, TORUS_HEIGHT);
          break;
        }
        case 'enso': {
          drawEnsoBrush(exportCtx, op.stroke, TORUS_DIMS, exportScale, 0, 0, op.lineCap);
          break;
        }
        case 'fillCircle': {
          exportCtx.fillStyle = op.fillStyle;
          const ewx = op.wx * exportScale, ewy = op.wy * exportScale;
          const expR = op.r * exportScale;
          const expTorusSize = TORUS_SIZE * exportScale; const expTorusHeight = TORUS_HEIGHT * exportScale;
          for (const { dx: gx, dy: gy } of getGhostOffsets(ewx, ewy, expR, expTorusSize, expTorusHeight)) {
            exportCtx.beginPath();
            exportCtx.arc(ewx + gx, ewy + gy, expR, 0, 2 * Math.PI);
            exportCtx.fill();
          }
          break;
        }
        case 'stamp': {
          exportCtx.fillStyle = op.fillStyle;
          const ewx = op.wx * exportScale, ewy = op.wy * exportScale;
          const expSize = op.size * exportScale;
          const expTorusSize = TORUS_SIZE * exportScale; const expTorusHeight = TORUS_HEIGHT * exportScale;
          for (const { dx: gx, dy: gy } of getGhostOffsets(ewx, ewy, expSize, expTorusSize, expTorusHeight)) {
            drawStampShape(exportCtx, ewx + gx, ewy + gy, expSize, op.angle, op.shape as BrushShape);
          }
          break;
        }
        case 'img': {
          const ewx = op.wx * exportScale, ewy = op.wy * exportScale;
          const exportDiam = op.diam * exportScale;
          const exportTorusSize = TORUS_SIZE * exportScale; const exportTorusHeight = TORUS_HEIGHT * exportScale;
          const exportMip = selectImageMipmap(op.mipmaps, exportDiam);
          const offAx = -op.anchorAx * exportDiam;
          const offAy = -op.anchorAy * exportDiam;
          for (const { dx: gx, dy: gy } of getGhostOffsets(ewx, ewy, exportDiam / 2, exportTorusSize, exportTorusHeight)) {
            exportCtx.save();
            exportCtx.globalCompositeOperation = effectiveBM;
            exportCtx.globalAlpha = op.alpha;
            exportCtx.translate(ewx + gx, ewy + gy);
            exportCtx.rotate(op.angle);
            if (op.whiteMask) drawImageWhiteMask(exportCtx, exportMip, offAx, offAy, exportDiam, exportDiam);
            else exportCtx.drawImage(exportMip, offAx, offAy, exportDiam, exportDiam);
            exportCtx.restore();
          }
          break;
        }
      }
    }

    exportCtx.globalCompositeOperation = 'source-over';
    exportCtx.globalAlpha = 1;
    strokeExportOpsRef.current = [];
  };

  const handleDrawEnd = (finalPointerSample?: {
    clientX: number; clientY: number; rect: DOMRect; timeStamp: number;
  }) => {
    clearEndpointJoinPreview();
    // Cancel any pending rAF draw to avoid drawing after pointer-up.
    if (drawRafRef.current !== null) {
      cancelAnimationFrame(drawRafRef.current);
      drawRafRef.current = null;
    }
    if (ignoreDrawUntilPointerUpRef.current) {
      ignoreDrawUntilPointerUpRef.current = false;
      isDrawingRef.current = false;
      setActiveVectorStroke(null);
      strokeSnapshotSavedRef.current = false;
      lastDrawPosRef.current = null;
      smoothedPosRef.current = null;
      liveSimplifyStrokeRef.current = false;
      liveSimplifyMasterRef.current = [];
      liveSimplifyPathRef.current = [];
      liveSimplifyRenderedIndexRef.current = 0;
      pendingEnsoDrawEventsRef.current = [];
      latestDrawEventRef.current = null;
      return;
    }
    // Process all buffered Enso input samples before clearing the stroke.
    // Ordinary freehand retains its previous latest-event-only RAF behavior.
    flushPendingDrawEvents(finalPointerSample);
    let exactMasterEnd: { x: number; y: number } | null = null;
    let renderEndPoint: { x: number; y: number } | null = null;
    let closeCurrentStroke = false;
    if (finalPointerSample && liveSimplifyMasterRef.current.length > 0 &&
        brushShape === "Line" && connectTrails && !imageStampEnabled &&
        !distortDrawModeRef.current && ensoStrokeRawRef.current === null) {
      const { clientX, clientY, rect } = finalPointerSample;
      const rawX = clientX - rect.left - torusOffsetRef.current.x;
      const rawY = clientY - rect.top - torusOffsetRef.current.y;
      let endX = rawX, endY = rawY;
      if (pathSmoothing > 0 && smoothedPosRef.current) {
        const factor = 1 - (pathSmoothing / 100) * 0.98;
        endX = smoothedPosRef.current.x + (rawX - smoothedPosRef.current.x) * factor;
        endY = smoothedPosRef.current.y + (rawY - smoothedPosRef.current.y) * factor;
      }
      if (canJoinEndpoints()) {
        const retainedJoin = findEndpointJoin({ x: endX, y: endY });
        const masterPath = liveSimplifyMasterRef.current;
        const ownStart = masterPath[0];
        const torus = { width: TORUS_SIZE, height: TORUS_HEIGHT };
        const radius = screenRadiusToDrawingUnits(10, TORUS_SIZE, rect.width);
        const ownStartImage = ownStart
          ? pointAtNearestTorusImage(ownStart, { x: endX, y: endY }, torus)
          : null;
        const ownStartDistance = ownStartImage
          ? Math.hypot(endX - ownStartImage.x, endY - ownStartImage.y)
          : Infinity;
        const distinctPoints = new Set([
          ...masterPath.map(point => `${point.x},${point.y}`),
          `${rawX},${rawY}`,
        ]).size;
        const mayCloseToOwnStart = distinctPoints >= 3 &&
          ownStartImage !== null && ownStartDistance <= radius &&
          (!retainedJoin || ownStartDistance <= retainedJoin.distance);
        if (mayCloseToOwnStart) {
          exactMasterEnd = { x: ownStart.x, y: ownStart.y };
          renderEndPoint = ownStartImage;
          closeCurrentStroke = true;
        } else if (retainedJoin) {
          exactMasterEnd = retainedJoin.point;
          renderEndPoint = retainedJoin.point;
        }
        if (renderEndPoint) {
          endX = renderEndPoint.x;
          endY = renderEndPoint.y;
          smoothedPosRef.current = { x: endX, y: endY };
          updateEndpointJoinPreview(renderEndPoint);
        }
      }
      const last = lastDrawPosRef.current;
      if (!last || Math.hypot(endX - last.x, endY - last.y) > 1e-9) {
        // Flush a skipped sub-tolerance tail, but don't repaint an identical
        // translucent endpoint after the pending pointer events were processed.
        handleDrawMove(
          rect.left + endX + torusOffsetRef.current.x,
          rect.top + endY + torusOffsetRef.current.y,
          rect, finalPointerSample.timeStamp, true, true, true, exactMasterEnd ?? { x: rawX, y: rawY },
        );
      }
    }
    clearEndpointJoinPreview();

    const masterPath = liveSimplifyMasterRef.current;
    let masterLength = 0;
    for (let i = 1; i < masterPath.length; i++) {
      masterLength += Math.hypot(masterPath[i].x - masterPath[i - 1].x, masterPath[i].y - masterPath[i - 1].y);
    }
    if (masterPath.length > 1 && masterLength >= 4 && conwayVectorPenEnabled && !imageStampEnabled &&
        !distortDrawModeRef.current && ensoStrokeRawRef.current === null) {
      const color = globalColorActiveRef.current ? globalColorRef.current :
        pendulums[Math.min(2, pendulums.length - 1)]?.color || "#ffffff";
      safeRecord(recorder => recorder.recordStroke({
        source: liveSimplifyStrokeRef.current ? "live-pointer-master" : "pointer-master",
        color, width: lineWidth, opacity: lineOpacity * fineOpacity,
        blendMode: blendModeRef.current,
        closed: closeCurrentStroke || undefined,
        points: masterPath.map((point, index) => ({
          x: index === masterPath.length - 1 && exactMasterEnd ? exactMasterEnd.x : point.x,
          y: index === masterPath.length - 1 && exactMasterEnd ? exactMasterEnd.y : point.y,
          ...(point.time !== undefined ? { time: point.time } : {}),
          ...(point.speed !== undefined ? { speed: point.speed } : {}),
          ...(point.color !== undefined ? { color: point.color } : {}),
          ...(point.width !== undefined ? { width: point.width } : {}),
          ...(point.opacity !== undefined ? { opacity: point.opacity } : {}),
        })),
      }));
    }
    liveSimplifyStrokeRef.current = false;

    const ensoRawPoints = ensoStrokeRawRef.current;
    if (ensoRawPoints !== null) {
      const captureMode = recursiveEnsoCaptureRef.current;
      const strokeConfig = ensoStrokeConfigRef.current;
      const velocitySensitive = strokeConfig?.velocitySensitive ?? ensoVelocitySensitive;
      const points = createEnsoStrokePoints(
        ensoRawPoints,
        velocitySensitive,
        captureMode !== null ? 0.01 : undefined,
      );
      const stroke = strokeConfig && points.length > 1
        ? {
            ...strokeConfig, points,
            paintBlendMode: ensoStrokeBlendModeRef.current,
            paintLineCap: ensoStrokeLineCapRef.current,
          }
        : null;
      if (stroke && captureMode === "motif") {
        setRecursiveEnsoMotif(previous => [...previous, stroke]);
        setRecursiveEnsoStatus("Recording motif: stroke saved privately. Draw more strokes or stop the motif.");
      } else if (stroke && captureMode === "guide") {
        setRecursiveEnsoGuide(previous => [...previous, stroke]);
        setRecursiveEnsoStatus("Recording guide: stroke saved. Draw more guide segments or stop the guide.");
      }
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (ctx && stroke && captureMode === null) {
        const strokeBlend = ensoStrokeBlendModeRef.current;
        applyDrawCtx(ctx, null, strokeBlend, 1);
        drawEnsoBrush(
          ctx, stroke, TORUS_DIMS, 1,
          torusOffsetRef.current.x, torusOffsetRef.current.y, ensoStrokeLineCapRef.current,
        );
        resetDrawCtx(ctx, null);
        recordEnsoStroke('enso', stroke);
        strokeExportOpsRef.current.push({
          kind: 'enso',
          stroke,
          lineCap: ensoStrokeLineCapRef.current,
          blendMode: strokeBlend,
        });
      }
      ensoStrokeRawRef.current = null;
      ensoStrokeStartRef.current = null;
      ensoStrokeConfigRef.current = null;
      drawOverlay();
    }

    // Flush all buffered export-canvas ops in one batch.
    flushExportOps();

    isDrawingRef.current = false;

    if (collisionBitmapRef.current) {
      const endCanvas = canvasRef.current;
      const endCtx = endCanvas?.getContext("2d");
      if (endCtx) {
        const ofs = torusOffsetRef.current;
        const endData = endCtx.getImageData(ofs.x, ofs.y, TORUS_SIZE, TORUS_HEIGHT).data;
        const bg = bgColorRef.current.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
        const bgR = bg ? parseInt(bg[1], 16) : 0;
        const bgG = bg ? parseInt(bg[2], 16) : 0;
        const bgB = bg ? parseInt(bg[3], 16) : 0;
        const bm = collisionBitmapRef.current;
        for (let i = 0; i < TORUS_SIZE * TORUS_HEIGHT; i++) {
          const a = endData[i * 4 + 3];
          bm[i] = (a > 10 && (Math.abs(endData[i * 4] - bgR) > 10 || Math.abs(endData[i * 4 + 1] - bgG) > 10 || Math.abs(endData[i * 4 + 2] - bgB) > 10)) ? 1 : 0;
        }
        strokeBitmapNeedsRebuildRef.current = true;
      }
    }
    lastDrawPosRef.current = null;
    smoothedPosRef.current = null;
    liveSimplifyMasterRef.current = [];
    liveSimplifyPathRef.current = [];
    liveSimplifyRenderedIndexRef.current = 0;
    
    // Apply accumulated noise when drawing ends (prevents freeze during active drawing)
    if (noiseZPrahaEnabled && noiseDistanceAccumRef.current > 0) {
      const triggerDistance = 10 + (1 - noiseZPrahaTrigger / 100) * 990;
      // Apply noise for each trigger distance accumulated
      const noisePasses = Math.floor(noiseDistanceAccumRef.current / triggerDistance);
      if (noisePasses > 0) {
        // Apply noise passes with delays between them to not freeze UI
        let passesApplied = 0;
        const applyNextPass = () => {
          if (passesApplied < noisePasses) {
            applyNoiseFilter();
            passesApplied++;
            if (passesApplied < noisePasses) {
              // Small delay between passes to allow UI to breathe
              setTimeout(applyNextPass, 30);
            }
          }
        };
        applyNextPass();
      }
      noiseDistanceAccumRef.current = 0;
    }
    // Session: push completed stroke raw path into session store
    if (imageStampEnabled && stampCurveAdapt && curveAdaptInSessionRef.current) {
      const stroke = curveAdaptCurrentStrokeRef.current;
      if (stroke.length >= 2) {
        curveAdaptSessionStrokesRef.current.push([...stroke]);
      }
      curveAdaptCurrentStrokeRef.current = [];
    }
    setActiveVectorStroke(null);
  };

  const startRecursiveMotif = () => {
    setRecursiveEnsoEditor("motif");
    recursiveEnsoRenderedRef.current = false;
    const previewCtx = recursiveEnsoPreviewCanvasRef.current?.getContext("2d");
    if (previewCtx && recursiveEnsoPreviewCanvasRef.current) {
      previewCtx.clearRect(0, 0, recursiveEnsoPreviewCanvasRef.current.width, recursiveEnsoPreviewCanvasRef.current.height);
    }
    recursiveEnsoCaptureRef.current = "motif";
    setRecursiveEnsoIsCapturing(true);
    setRecursiveEnsoEditingPreview(false);
    setRecursiveEnsoEnabled(true);
    setIsFrozen(true);
    setDrawMode(true);
    setLineSegMode(false);
    setBezierMode(false);
    setRecursiveEnsoMotif([]);
    setRecursiveEnsoCurrent([]);
    setRecursiveEnsoLevel(0);
    setRecursiveEnsoError("");
    recursiveEnsoPickRef.current = null;
    setRecursiveEnsoPick(null);
    setBrushShape("Line");
    setImageStampEnabled(false);
    setDistortDrawMode(false);
    setRecursiveEnsoStatus(`Recording motif in slot ${recursiveEnsoSelectedSlot}: draw one or more Enso strokes, then stop. The motif is not painted on the artwork.`);
  };

  const stopRecursiveCapture = () => {
    const capture = recursiveEnsoCaptureRef.current;
    recursiveEnsoCaptureRef.current = null;
    setRecursiveEnsoIsCapturing(false);
    setDrawMode(false);
    if (capture === "motif") {
      if (!recursiveEnsoMotif.length) {
        setRecursiveEnsoEditingPreview(true);
        setRecursiveEnsoStatus("No motif strokes captured. Start again and draw with Enso.");
        return;
      }
      const slot: RecursiveEnsoSlot = {
        strokes: recursiveEnsoMotif,
        anchors: getCapturedMotifAnchors(recursiveEnsoMotif, TORUS_DIMS),
      };
      setRecursiveEnsoSlots(previous => previous.map((item, index) => index === recursiveEnsoSelectedSlot - 1 ? slot : item));
      setRecursiveEnsoCurrent(slot.strokes);
      setRecursiveEnsoEditingPreview(true);
      recursiveEnsoAnchorsRef.current = slot.anchors;
      setRecursiveEnsoAnchors(slot.anchors);
      setRecursiveEnsoStatus(`Saved ${slot.strokes.length} stroke(s) in slot ${recursiveEnsoSelectedSlot}; anchors A and B set automatically.`);
    } else if (capture === "guide") {
      if (recursiveEnsoGuide.length) {
        const slot = { strokes: recursiveEnsoGuide, anchors: getCapturedMotifAnchors(recursiveEnsoGuide, TORUS_DIMS) };
        setRecursiveEnsoBasisSlots(previous => previous.map((item, index) =>
          index === recursiveEnsoSelectedBasis - 1 ? slot : item));
        recursiveEnsoAnchorsRef.current = slot.anchors;
        setRecursiveEnsoAnchors(slot.anchors);
        setRecursiveEnsoStatus(`Drawing basis ${recursiveEnsoSelectedBasis} saved. Draw will use motif ${recursiveEnsoSelectedSlot} along these ${slot.strokes.length} stroke(s).`);
      } else setRecursiveEnsoStatus("No basis strokes captured. Record the basis again.");
      setRecursiveEnsoEditingPreview(true);
    }
  };

  const startRecursiveGuide = () => {
    setRecursiveEnsoEditor("basis");
    setRecursiveEnsoTarget("guide");
    recursiveEnsoRenderedRef.current = false;
    recursiveEnsoCaptureRef.current = "guide";
    setRecursiveEnsoIsCapturing(true);
    setRecursiveEnsoEditingPreview(false);
    setIsFrozen(true);
    setDrawMode(true);
    setLineSegMode(false);
    setBezierMode(false);
    setRecursiveEnsoGuide([]);
    setRecursiveEnsoError("");
    setBrushShape("Line");
    setImageStampEnabled(false);
    setDistortDrawMode(false);
    setRecursiveEnsoStatus(`Recording drawing basis ${recursiveEnsoSelectedBasis} on a blank working area. Draw one or more strokes, then Stop basis.`);
  };

  const pickRecursiveAnchor = (which: "a" | "b") => {
    if (!recursiveEnsoEditingSlot) {
      setRecursiveEnsoError("Record the selected slot before positioning its anchors.");
      return;
    }
    recursiveEnsoPickRef.current = which;
    setRecursiveEnsoPick(which);
    setRecursiveEnsoStatus(`Tap the canvas to set anchor ${which.toUpperCase()}.`);
  };

  const clearRecursiveMotif = () => {
    recursiveEnsoCaptureRef.current = null;
    setRecursiveEnsoIsCapturing(false);
    ensoStrokeRawRef.current = null;
    ensoStrokeConfigRef.current = null;
    ensoStrokeStartRef.current = null;
    isDrawingRef.current = false;
    recursiveEnsoPickRef.current = null;
    setRecursiveEnsoMotif([]);
    setRecursiveEnsoGuide([]);
    setRecursiveEnsoCurrent([]);
    setRecursiveEnsoEditingPreview(false);
    setRecursiveEnsoPick(null);
    setRecursiveEnsoLevel(0);
    setRecursiveEnsoError("");
    setRecursiveEnsoStatus("Capture/guide sequence cleared. Saved motif slots and remembered sequence are unchanged.");
  };

  const sameRecursiveInputs = (a: unknown[], b: unknown[]) =>
    a.length === b.length && a.every((value, index) => value === b[index]);
  const recursiveGeometryInputs = (detail = recursiveEnsoDetail, budget = recursiveEnsoBudget, mode = recursiveEnsoRenderMode) => [
    recursiveEnsoSlots, recursiveEnsoBasisSlots, recursiveEnsoSelectedSlot, recursiveEnsoSelectedBasis,
    recursiveEnsoTarget, recursiveEnsoUseRememberedSequence, recursiveEnsoRememberedText, detail, budget, mode,
  ];
  const recursiveRenderInputs = (geometry: unknown[]) => [...geometry, recursiveEnsoVisibleLevels,
    recursiveEnsoLevelTints, recursiveEnsoLevelMix, recursiveEnsoWidthPercent, recursiveEnsoOpacityPercent,
    recursiveEnsoBlendMode, bgColor, bgTransparent, exportMultiplier, blendMode, effectiveLineCap];
  const generateRecursiveEnsoLevel = async (recordUndo = true,
    override?: { detail: RecursiveDetail; budget: number; mode: "line" | "enso" }) => {
    recursiveEnsoJobRef.current?.controller.abort();
    const controller = new AbortController();
    const detail = override?.detail ?? recursiveEnsoDetail;
    const budget = override?.budget ?? recursiveEnsoBudget;
    const mode = override?.mode ?? recursiveEnsoRenderMode;
    const geometry = recursiveGeometryInputs(detail, budget, mode);
    const job = { controller, geometry, inputs: recursiveRenderInputs(geometry) };
    recursiveEnsoJobRef.current = job;
    setRecursiveEnsoBusy(true);
    setRecursiveEnsoError("");
    setRecursiveEnsoProgress("Preparing batched drawing…");
    let staged: Awaited<ReturnType<typeof renderRecursiveEnsoBatch>> | null = null;
    try {
      const selectedSlot = recursiveEnsoSlots[recursiveEnsoSelectedSlot - 1];
      const sequence = recursiveEnsoUseRememberedSequence
        ? parseRecursiveEnsoSequence(recursiveEnsoRememberedText, recursiveEnsoSlots)
        : (selectedSlot ? [recursiveEnsoSelectedSlot] : []);
      if (!sequence.length) throw new Error("Record or select an occupied slot, or remember a valid sequence.");
      const highest = recursiveEnsoVisibleLevels.reduce((found, visible, index) => visible ? index : found, -1);
      const baseStrokes = recursiveEnsoTarget === "guide"
        ? recursiveEnsoBasisSlots[recursiveEnsoSelectedBasis - 1]?.strokes ?? []
        : selectedSlot?.strokes ?? [];
      if (!baseStrokes.length) throw new Error("Record and stop a motif or drawing basis first.");
      const onProgress = (progress: { phase: string; level: number; paths: number; points: number; completed?: number; total?: number }) => {
        if (recursiveEnsoJobRef.current !== job || controller.signal.aborted) return;
        setRecursiveEnsoProgress(progress.phase === "render"
          ? `Painting preview + full-resolution image: ${(progress.completed ?? 0).toLocaleString()} / ${(progress.total ?? 0).toLocaleString()} strokes`
          : `Building recursion ${progress.level}: ${progress.paths.toLocaleString()} strokes · ${progress.points.toLocaleString()} points`);
      };
      const cached = recursiveEnsoCacheRef.current;
      const result = cached && sameRecursiveInputs(cached.key, geometry) && cached.result.levels.length > highest
        ? cached.result
        : await buildRecursiveEnsoBatch({ slots: recursiveEnsoSlots, sequence, base: baseStrokes,
          depth: Math.max(0, highest), torusSize: TORUS_DIMS, mode, detail, budget, signal: controller.signal, onProgress });
      checkRecursiveAbort(controller.signal);
      recursiveEnsoCacheRef.current = { key: geometry, result };
      const { levels } = result;
      // Tint and visibility reuse cached geometry; dragging a slider does not
      // rebuild its recursion. Both resolutions are painted in cancelable batches.
      staged = await renderRecursiveEnsoBatch({ levels, visible: recursiveEnsoVisibleLevels,
        widthPercent: recursiveEnsoWidthPercent,
        opacityPercent: recursiveEnsoOpacityPercent, universalBlendMode: recursiveEnsoBlendMode,
        tints: recursiveEnsoLevelTints, mix: recursiveEnsoLevelMix, mode, torusSize: TORUS_DIMS,
        exportScale: exportMultiplier, background: bgColor, transparent: bgTransparent,
        blendMode, lineCap: effectiveLineCap, signal: controller.signal, onProgress });
      checkRecursiveAbort(controller.signal);
      if (recursiveEnsoJobRef.current !== job) return;
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (!ctx) throw new Error("Canvas rendering is unavailable.");
      const exportCanvas = exportCanvasRef.current;
      const exportCtx = exportCanvas.getContext("2d");
      if (!exportCtx) throw new Error("Full-resolution canvas rendering is unavailable.");
      // Do not touch artwork or Undo until both resolutions completed.
      if (recordUndo) saveSnapshot();
      const previewCanvas = recursiveEnsoPreviewCanvasRef.current;
      const previewCtx = previewCanvas?.getContext("2d");
      if (previewCanvas && previewCtx) previewCtx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
      setRecursiveEnsoEditingPreview(false);
      const artworkX = Math.round(torusOffsetRef.current.x);
      const artworkY = Math.round(torusOffsetRef.current.y);
      // Recursive generation replaces artwork inside the tile only. Keep the
      // surrounding page backdrop untouched, and preserve transparent mode.
      // Stage every visible stroke and commit the vector record atomically BEFORE touching
      // pixels. replaceStrokes validates the whole document (including the 250,000-point
      // source ceiling) and leaves the previous complete record intact if it throws.
      const recorder = recorderRef.current;
      if (recorder) {
        const inputs = levels.flatMap((strokes, level) => recursiveEnsoVisibleLevels[level]
          ? strokes.filter(s => s.points.length >= 2).map(s => ensoStrokeInput(`recursive-${level}`, s)) : []);
        const total = inputs.reduce((n, s) => n + s.points.length, 0);
        if (total > 250_000) throw new Error(`Recursive output has ${total.toLocaleString()} centerline points, over the 250,000 retained-source limit. Artwork and vector record were kept unchanged; lower depth or hide levels.`);
        recorder.finishStroke();
        recorder.replaceStrokes(inputs);
      }
      ctx.clearRect(artworkX, artworkY, TORUS_SIZE, TORUS_HEIGHT);
      ctx.save(); ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 1;
      ctx.drawImage(staged.screen, artworkX, artworkY); ctx.restore();
      if (exportCanvas.width !== staged.full.width || exportCanvas.height !== staged.full.height) {
        exportCanvas.width = staged.full.width; exportCanvas.height = staged.full.height;
      }
      exportCtx.save(); exportCtx.globalCompositeOperation = "source-over"; exportCtx.globalAlpha = 1;
      exportCtx.clearRect(0, 0, exportCanvas.width, exportCanvas.height);
      exportCtx.drawImage(staged.full, 0, 0); exportCtx.restore();
      exportCanvasSizedRef.current = true;
      strokeExportOpsRef.current = [];
      const final = levels[levels.length - 1];
      setRecursiveEnsoCurrent(final);
      setRecursiveEnsoLevel(Math.max(0, highest));
      recursiveEnsoRenderedRef.current = true;
      setRecursiveEnsoError("");
      const source = recursiveEnsoUseRememberedSequence ? `sequence ${sequence.join(", ")}` : `motif ${recursiveEnsoSelectedSlot}`;
      const basis = recursiveEnsoTarget === "self" ? "itself" : `drawing basis ${recursiveEnsoSelectedBasis}`;
      setRecursiveEnsoStatus(`Drew ${source} using ${basis} · ${mode === "line" ? "Regular line" : "Enso brush"} · ${detail} simplification. ${levels.map((strokes, index) =>
        `${index === 0 ? "Original (0)" : `Recursion ${index}`}: ${strokes.length} strokes${recursiveEnsoVisibleLevels[index] ? " shown" : " hidden"}`).join(" · ")}. Working motif points: ${result.originalPoints} → ${result.compactPoints.join(" / ") || result.originalPoints} by level; saved originals unchanged.`);
      drawOverlay();
      if (previewCanvas && previewCtx) previewCtx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
    } catch (error) {
      if (recursiveEnsoJobRef.current === job) {
        if (controller.signal.aborted) setRecursiveEnsoStatus("Cancelled. Previous artwork and saved drawings are unchanged.");
        else setRecursiveEnsoError(error instanceof Error ? error.message : "Recursive Enso generation failed.");
      }
    } finally {
      if (staged) { staged.screen.width = staged.screen.height = staged.full.width = staged.full.height = 0; }
      if (recursiveEnsoJobRef.current === job) {
        recursiveEnsoJobRef.current = null; setRecursiveEnsoBusy(false); setRecursiveEnsoProgress("");
      }
    }
  };

  // Source changes invalidate jobs before they can commit an obsolete drawing.
  useEffect(() => {
    const geometry = recursiveGeometryInputs();
    const job = recursiveEnsoJobRef.current;
    if (job && (!recursiveEnsoEnabled || recursiveEnsoIsCapturing ||
        !sameRecursiveInputs(job.geometry, geometry))) job.controller.abort();
    if (recursiveEnsoCacheRef.current && !sameRecursiveInputs(recursiveEnsoCacheRef.current.key, geometry))
      recursiveEnsoCacheRef.current = null;
  }, [recursiveEnsoSlots, recursiveEnsoBasisSlots, recursiveEnsoSelectedSlot, recursiveEnsoSelectedBasis,
    recursiveEnsoTarget, recursiveEnsoUseRememberedSequence, recursiveEnsoRememberedText, recursiveEnsoDetail,
    recursiveEnsoBudget, recursiveEnsoRenderMode, recursiveEnsoEnabled, recursiveEnsoIsCapturing]);
  // Debounce touch sliders and reuse cached levels. Superseded renders cancel.
  useEffect(() => {
    const job = recursiveEnsoJobRef.current;
    if (job && sameRecursiveInputs(job.inputs, recursiveRenderInputs(recursiveGeometryInputs()))) return;
    if ((job || (recursiveEnsoRenderedRef.current && !recursiveEnsoEditingPreview)) &&
        !recursiveEnsoIsCapturing && recursiveEnsoEnabled) {
      job?.controller.abort();
      const timer = setTimeout(() => { void generateRecursiveEnsoLevel(false); }, 180);
      return () => clearTimeout(timer);
    }
  }, [recursiveEnsoVisibleLevels, recursiveEnsoLevelTints, recursiveEnsoLevelMix, recursiveEnsoRenderMode,
    recursiveEnsoWidthPercent, recursiveEnsoOpacityPercent, recursiveEnsoBlendMode,
    bgColor, bgTransparent, exportMultiplier, blendMode, effectiveLineCap]);

  const selectRecursiveSlot = (id: number) => {
    setRecursiveEnsoEditor("motif");
    recursiveEnsoRenderedRef.current = false;
    setRecursiveEnsoSelectedSlot(id);
    setRecursiveEnsoError("");
    recursiveEnsoPickRef.current = null;
    setRecursiveEnsoPick(null);
    const slot = recursiveEnsoSlots[id - 1];
    setRecursiveEnsoMotif(slot?.strokes ?? []);
    setRecursiveEnsoCurrent(slot?.strokes ?? []);
    setRecursiveEnsoEditingPreview(true);
    recursiveEnsoAnchorsRef.current = slot?.anchors ?? { a: null, b: null };
    setRecursiveEnsoAnchors(recursiveEnsoAnchorsRef.current);
    setRecursiveEnsoLevel(0);
    setRecursiveEnsoStatus(slot
      ? `Slot ${id} selected. Its saved motif and A/B anchors are active.`
      : `Slot ${id} is empty. Record a motif here to use it.`);
  };

  const selectRecursiveBasisSlot = (id: number) => {
    setRecursiveEnsoSelectedBasis(id);
    setRecursiveEnsoEditor("basis");
    setRecursiveEnsoTarget("guide");
    recursiveEnsoRenderedRef.current = false;
    setRecursiveEnsoEditingPreview(true);
    setRecursiveEnsoError("");
    recursiveEnsoPickRef.current = null;
    setRecursiveEnsoPick(null);
    const slot = recursiveEnsoBasisSlots[id - 1];
    setRecursiveEnsoGuide(slot?.strokes ?? []);
    recursiveEnsoAnchorsRef.current = slot?.anchors ?? { a: null, b: null };
    setRecursiveEnsoAnchors(recursiveEnsoAnchorsRef.current);
    setRecursiveEnsoStatus(slot ? `Drawing basis ${id} selected; motif ${recursiveEnsoSelectedSlot} will repeat along it.`
      : `Drawing basis ${id} is empty. Record its drawing, then stop.`);
  };

  const deleteRecursiveBasisSlot = () => {
    setRecursiveEnsoBasisSlots(previous => previous.map((slot, index) =>
      index === recursiveEnsoSelectedBasis - 1 ? null : slot));
    setRecursiveEnsoGuide([]);
    setRecursiveEnsoEditingPreview(true);
    recursiveEnsoRenderedRef.current = false;
    setRecursiveEnsoStatus(`Drawing basis ${recursiveEnsoSelectedBasis} deleted.`);
  };

  const updateRecursiveEditingAnchors = (next: { a: EnsoAnchor; b: EnsoAnchor }) => {
    const setter = recursiveEnsoEditor === "basis" ? setRecursiveEnsoBasisSlots : setRecursiveEnsoSlots;
    const id = recursiveEnsoEditor === "basis" ? recursiveEnsoSelectedBasis : recursiveEnsoSelectedSlot;
    setter(previous => previous.map((slot, index) => index === id - 1 && slot ? { ...slot, anchors: next } : slot));
    recursiveEnsoRenderedRef.current = false;
  };

  const deleteRecursiveSlot = () => {
    setRecursiveEnsoSlots(previous => previous.map((slot, index) => index === recursiveEnsoSelectedSlot - 1 ? null : slot));
    setRecursiveEnsoMotif([]);
    setRecursiveEnsoCurrent([]);
    setRecursiveEnsoEditingPreview(false);
    recursiveEnsoPickRef.current = null;
    setRecursiveEnsoPick(null);
    recursiveEnsoAnchorsRef.current = { a: null, b: null };
    setRecursiveEnsoAnchors(recursiveEnsoAnchorsRef.current);
    setRecursiveEnsoStatus(`Slot ${recursiveEnsoSelectedSlot} deleted.`);
  };

  const rememberRecursiveSequence = () => {
    try {
      const sequence = parseRecursiveEnsoSequence(recursiveEnsoSequenceDraft, recursiveEnsoSlots);
      if (!sequence.length) throw new Error("Enter one or more occupied slot numbers first.");
      setRecursiveEnsoRememberedText(recursiveEnsoSequenceDraft);
      setRecursiveEnsoStatus(`Remembered sequence ${sequence.join(", ")}.${recursiveEnsoUseRememberedSequence
        ? " It is active across target segments."
        : " It remains off; generation uses the selected slot until enabled."}`);
      setRecursiveEnsoError("");
    } catch (error) {
      setRecursiveEnsoError(error instanceof Error ? error.message : "Invalid motif sequence.");
    }
  };

  const clearRecursiveSequence = () => {
    setRecursiveEnsoSequenceDraft("");
    setRecursiveEnsoRememberedText("");
    setRecursiveEnsoUseRememberedSequence(false);
    setRecursiveEnsoError("");
    setRecursiveEnsoStatus("Remembered sequence cleared. Generation will use the selected occupied slot.");
  };

  // Line segment mode: click-to-click straight lines on the canvas
  // Walks the segment in small steps applying identical color logic to freehand drawing
  const handleLineSegClick = (clientX: number, clientY: number, rect: DOMRect) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const mx = clientX - rect.left;
    const my = clientY - rect.top;
    const torusX = mx - torusOffsetRef.current.x;
    const torusY = my - torusOffsetRef.current.y;

    const prev = lineSegLastPointRef.current;
    lineSegLastPointRef.current = { x: torusX, y: torusY };

    if (prev === null) return; // First click — anchor set, no line yet

    // Use the exact unwrapped delta so clicks outside the border or longer than
    // half a tile cross the torus in the direction the user actually clicked.
    const dx = torusX - prev.x;
    const dy = torusY - prev.y;

    const totalLen = Math.sqrt(dx * dx + dy * dy);
    if (totalLen < 0.5) return;

    // Seed GR threshold if this is the first drawing operation with GR enabled
    if (grColorEnabled && grDrawThreshRef.current === 50) {
      grDrawThreshRef.current = pickGRInterval(grColorScale, grColorSpread);
    }
    if (grColorEnabled && grDrawGradThreshRef.current === 50) {
      grDrawGradThreshRef.current = pickGRInterval(grColorScale, grColorSpread);
    }

    // Base color (same as freehand; pick once per segment for random trail)
    let baseColor = "#ffffff";
    if (randomTrailColor) {
      const enabledColors = pendulums.filter(p => p.showTrail).map(p => p.color);
      baseColor = enabledColors.length > 0
        ? enabledColors[Math.floor(Math.random() * enabledColors.length)]
        : pendulums[Math.min(2, pendulums.length - 1)]?.color || "#ffffff";
    } else {
      baseColor = pendulums[Math.min(2, pendulums.length - 1)]?.color || "#ffffff";
    }
    if (globalColorActiveRef.current) baseColor = globalColorRef.current;

    const offsetX = torusOffsetRef.current.x;
    const offsetY = torusOffsetRef.current.y;
    const exportCanvas = exportCanvasRef.current;
    const scale = exportMultiplier;
    const exportSize = TORUS_SIZE * scale;
    const exportHeight = TORUS_HEIGHT * scale;
    const exportCtx = exportCanvasSizedRef.current && exportCanvas?.width === exportSize
      ? exportCanvas.getContext("2d")
      : null;

    applyDrawCtx(ctx, exportCtx, blendMode, lineOpacity * fineOpacity);

    // Walk the segment in ~2px steps — same as pendulum animation sub-steps
    const STEP = 2;
    const steps = Math.max(1, Math.ceil(totalLen / STEP));
    const stepLen = totalLen / steps;

    for (let s = 0; s < steps; s++) {
      const t0 = s / steps;
      const t1 = (s + 1) / steps;
      const x0 = prev.x + dx * t0;
      const y0 = prev.y + dy * t0;
      const x1 = prev.x + dx * t1;
      const y1 = prev.y + dy * t1;

      // ── Color logic (exact mirror of handleDrawMove) ──────────────────────
      let color = baseColor;

      if (colorGradation) {
        drawGradationDistRef.current += stepLen;
        const fullCycle = gradationDistance * 2;
        const posInCycle = drawGradationDistRef.current % fullCycle;
        const progress = posInCycle < gradationDistance
          ? posInCycle / gradationDistance
          : 1 - ((posInCycle - gradationDistance) / gradationDistance);
        color = interpolateColor(gradationColorA, gradationColorB, progress);

        if (alternatingColors) {
          drawGradationAltAccumRef.current += stepLen;
          if (drawGradationAltAccumRef.current >= grDrawGradThreshRef.current) {
            drawGradationAltFlippedRef.current = !drawGradationAltFlippedRef.current;
            drawGradationAltAccumRef.current = 0;
            if (grColorEnabled) grDrawGradThreshRef.current = pickGRInterval(grColorScale, grColorSpread);
          }
          if (drawGradationAltFlippedRef.current) color = getComplementaryColor(color);
        }
      } else if (alternatingColors || tertiaryColors) {
        drawDistanceAccumRef.current += stepLen;
        if (drawDistanceAccumRef.current >= grDrawThreshRef.current) {
          drawColorFlippedRef.current = !drawColorFlippedRef.current;
          drawDistanceAccumRef.current = 0;
          if (grColorEnabled) grDrawThreshRef.current = pickGRInterval(grColorScale, grColorSpread);
        }
        if (drawColorFlippedRef.current) {
          color = tertiaryColors
            ? getTertiaryColor(baseColor, tertiaryDegrees)
            : getComplementaryColor(baseColor);
        }
      }
      // ─────────────────────────────────────────────────────────────────────

      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.lineCap = effectiveLineCap;
      drawTorusLine(ctx, x0, y0, x1, y1, offsetX, offsetY);

      if (exportCtx) {
        exportCtx.strokeStyle = color;
        exportCtx.lineWidth = lineWidth * scale;
        exportCtx.lineCap = effectiveLineCap;
        drawExportTorusLine(exportCtx, x0, y0, x1, y1, scale, TORUS_SIZE, TORUS_HEIGHT);
      }
    }
    resetDrawCtx(ctx, exportCtx);
  };

  // ── Bézier curve segment drawing ──────────────────────────────────────────
  // Draws a cubic Bézier from (p0x,p0y) → (p1x,p1y) with full color logic.
  // Uses same distance-accumulation refs as freehand + line segments so
  // alternating/GR/gradation colours flow continuously across all draw modes.
  const drawBezierSegment = (
    p0x: number, p0y: number, cp0x: number, cp0y: number,
    cp1x: number, cp1y: number, p1x: number, p1y: number
  ) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Sample the cubic Bézier at N sub-steps
    const N = 100;
    const pts: {x: number; y: number}[] = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const mt = 1 - t;
      pts.push({
        x: mt*mt*mt*p0x + 3*mt*mt*t*cp0x + 3*mt*t*t*cp1x + t*t*t*p1x,
        y: mt*mt*mt*p0y + 3*mt*mt*t*cp0y + 3*mt*t*t*cp1y + t*t*t*p1y,
      });
    }

    // Base color (same logic as line segments)
    let baseColor = "#ffffff";
    if (randomTrailColor) {
      const enabledColors = pendulums.filter(p => p.showTrail).map(p => p.color);
      baseColor = enabledColors.length > 0
        ? enabledColors[Math.floor(Math.random() * enabledColors.length)]
        : pendulums[Math.min(2, pendulums.length - 1)]?.color || "#ffffff";
    } else {
      baseColor = pendulums[Math.min(2, pendulums.length - 1)]?.color || "#ffffff";
    }
    if (globalColorActiveRef.current) baseColor = globalColorRef.current;

    const offsetX = torusOffsetRef.current.x;
    const offsetY = torusOffsetRef.current.y;
    const exportCanvas = exportCanvasRef.current;
    const scale = exportMultiplier;
    const exportSize = TORUS_SIZE * scale;
    const exportHeight = TORUS_HEIGHT * scale;
    const exportCtx = exportCanvasSizedRef.current && exportCanvas?.width === exportSize
      ? exportCanvas.getContext("2d")
      : null;

    applyDrawCtx(ctx, exportCtx, blendMode, lineOpacity * fineOpacity);

    // Seed GR threshold on first use (same guard as line segments)
    if (grColorEnabled && grDrawThreshRef.current === 50) {
      grDrawThreshRef.current = pickGRInterval(grColorScale, grColorSpread);
    }
    if (grColorEnabled && grDrawGradThreshRef.current === 50) {
      grDrawGradThreshRef.current = pickGRInterval(grColorScale, grColorSpread);
    }

    for (let s = 0; s < pts.length - 1; s++) {
      // Pass raw sample coords directly to drawTorusLine — it uses a tile-based
      // renderer that correctly handles coordinates crossing TORUS_SIZE boundaries.
      // Wrapping each sample first would collapse the tile span to a single tile,
      // producing a long glitch line across the canvas at boundary crossings.
      const x0 = pts[s].x, y0 = pts[s].y;
      const x1 = pts[s + 1].x, y1 = pts[s + 1].y;
      const stepLen = Math.sqrt((x1 - x0) ** 2 + (y1 - y0) ** 2);

      // ── Color logic (mirror of handleLineSegClick) ────────────────────────
      let color = baseColor;

      if (colorGradation) {
        drawGradationDistRef.current += stepLen;
        const fullCycle = gradationDistance * 2;
        const posInCycle = drawGradationDistRef.current % fullCycle;
        const progress = posInCycle < gradationDistance
          ? posInCycle / gradationDistance
          : 1 - ((posInCycle - gradationDistance) / gradationDistance);
        color = interpolateColor(gradationColorA, gradationColorB, progress);

        if (alternatingColors) {
          drawGradationAltAccumRef.current += stepLen;
          if (drawGradationAltAccumRef.current >= grDrawGradThreshRef.current) {
            drawGradationAltFlippedRef.current = !drawGradationAltFlippedRef.current;
            drawGradationAltAccumRef.current = 0;
            if (grColorEnabled) grDrawGradThreshRef.current = pickGRInterval(grColorScale, grColorSpread);
          }
          if (drawGradationAltFlippedRef.current) color = getComplementaryColor(color);
        }
      } else if (alternatingColors || tertiaryColors) {
        drawDistanceAccumRef.current += stepLen;
        if (drawDistanceAccumRef.current >= grDrawThreshRef.current) {
          drawColorFlippedRef.current = !drawColorFlippedRef.current;
          drawDistanceAccumRef.current = 0;
          if (grColorEnabled) grDrawThreshRef.current = pickGRInterval(grColorScale, grColorSpread);
        }
        if (drawColorFlippedRef.current) {
          color = tertiaryColors
            ? getTertiaryColor(baseColor, tertiaryDegrees)
            : getComplementaryColor(baseColor);
        }
      }

      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.lineCap = effectiveLineCap;
      drawTorusLine(ctx, x0, y0, x1, y1, offsetX, offsetY);

      if (exportCtx) {
        exportCtx.strokeStyle = color;
        exportCtx.lineWidth = lineWidth * scale;
        exportCtx.lineCap = effectiveLineCap;
        drawExportTorusLine(exportCtx, x0, y0, x1, y1, scale, TORUS_SIZE, TORUS_HEIGHT);
      }
    }
    resetDrawCtx(ctx, exportCtx);
  };

  // "Draws Me" auto-drawing feature
  
  // Check if a pixel is "empty" (background or transparent)
  // When collisionLayerMode is ON, checks the separate collision canvas instead
  const isPixelEmpty = useCallback((ctx: CanvasRenderingContext2D, x: number, y: number, offsetX: number, offsetY: number): boolean => {
    // Wrap coordinates to torus
    const wrappedX = ((x % TORUS_SIZE) + TORUS_SIZE) % TORUS_SIZE;
    const wrappedY = ((y % TORUS_HEIGHT) + TORUS_HEIGHT) % TORUS_HEIGHT;
    
    // If collision layer mode is ON, use the collision canvas (which ignores base layer)
    if (collisionLayerMode && collisionCanvasSizedRef.current) {
      const collisionCanvas = collisionCanvasRef.current;
      const collisionCtx = collisionCanvas.getContext("2d");
      if (collisionCtx) {
        try {
          const imageData = collisionCtx.getImageData(Math.floor(wrappedX), Math.floor(wrappedY), 1, 1);
          // Collision canvas uses alpha to track drawn areas (transparent = empty)
          return imageData.data[3] < 10;
        } catch {
          return true; // If error, treat as empty
        }
      }
    }
    
    // Default: check the main canvas
    const canvasX = Math.floor(offsetX + wrappedX);
    const canvasY = Math.floor(offsetY + wrappedY);
    
    try {
      const imageData = ctx.getImageData(canvasX, canvasY, 1, 1);
      const r = imageData.data[0];
      const g = imageData.data[1];
      const b = imageData.data[2];
      const a = imageData.data[3];
      
      // If transparent background mode, check alpha
      if (bgTransparent) {
        const empty = a < 10;
        // Draw on Top: a formerly-opaque pixel counts as empty too
        if (!empty && drawOnTopRef.current && drawOnTopMaskRef.current) {
          const maskIdx = Math.floor(wrappedY) * TORUS_SIZE + Math.floor(wrappedX);
          if (drawOnTopMaskRef.current[maskIdx] === 1) return true;
        }
        return empty;
      }
      
      // Otherwise check if it matches background color
      const bgR = parseInt(bgColor.slice(1, 3), 16);
      const bgG = parseInt(bgColor.slice(3, 5), 16);
      const bgB = parseInt(bgColor.slice(5, 7), 16);
      
      // Allow some tolerance for anti-aliasing
      const tolerance = 20;
      const empty = Math.abs(r - bgR) < tolerance && 
                    Math.abs(g - bgG) < tolerance && 
                    Math.abs(b - bgB) < tolerance;

      // Draw on Top: pixels from the snapshot mask count as empty
      if (!empty && drawOnTopRef.current && drawOnTopMaskRef.current) {
        const maskIdx = Math.floor(wrappedY) * TORUS_SIZE + Math.floor(wrappedX);
        if (drawOnTopMaskRef.current[maskIdx] === 1) return true;
      }
      return empty;
    } catch {
      return false; // If we can't read pixel, assume not empty
    }
  }, [bgTransparent, bgColor, TORUS_SIZE, collisionLayerMode]);
  
  // Check if we can draw at a point (collision detection ahead)
  const canDrawAt = useCallback((ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, distance: number, offsetX: number, offsetY: number): number => {
    // Check pixels along the path, return how far we can go before collision
    const stepSize = 2; // Check every 2 pixels for speed
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    
    // Calculate perpendicular direction for line width checking
    const perpX = -dy; // Perpendicular to direction
    const perpY = dx;
    
    // How many pixels to check perpendicular to the line (based on line width + collision distance)
    const _cdAt = videoCDOverrideRef.current ?? collisionDistance;
    const _lwAt = videoLWOverrideRef.current ?? lineWidth;
    const halfWidth = Math.ceil((_lwAt / 2) + _cdAt);
    
    for (let d = _cdAt; d <= distance; d += stepSize) {
      const centerX = x + dx * d;
      const centerY = y + dy * d;
      
      // Check multiple points perpendicular to the line direction
      for (let w = -halfWidth; w <= halfWidth; w += 2) {
        const checkX = centerX + perpX * w;
        const checkY = centerY + perpY * w;
        
        if (!isPixelEmpty(ctx, checkX, checkY, offsetX, offsetY)) {
          // Collision detected, return safe distance
          return Math.max(0, d - _cdAt);
        }
      }
    }
    
    return distance; // No collision, can draw full distance
  }, [isPixelEmpty, collisionDistance, lineWidth]);
  
  // Find a random empty starting point
  const findEmptyPoint = useCallback((ctx: CanvasRenderingContext2D, offsetX: number, offsetY: number, maxAttempts: number = 100): {x: number, y: number} | null => {
    // Check area based on line width + collision distance (respects video override refs)
    const _cdFP = videoCDOverrideRef.current ?? collisionDistance;
    const _lwFP = videoLWOverrideRef.current ?? lineWidth;
    const checkRadius = Math.ceil((_lwFP / 2) + _cdFP);
    
    for (let i = 0; i < maxAttempts; i++) {
      const x = Math.random() * TORUS_SIZE;
      const y = Math.random() * TORUS_HEIGHT;
      
      // Check an area around the point based on line width
      let allEmpty = true;
      for (let dx = -checkRadius; dx <= checkRadius && allEmpty; dx += 2) {
        for (let dy = -checkRadius; dy <= checkRadius && allEmpty; dy += 2) {
          if (!isPixelEmpty(ctx, x + dx, y + dy, offsetX, offsetY)) {
            allEmpty = false;
          }
        }
      }
      
      if (allEmpty) {
        return { x, y };
      }
    }
    return null; // Could not find empty spot
  }, [isPixelEmpty, TORUS_SIZE, lineWidth, collisionDistance]);
  
  // Draw a single auto-line segment with alternating colors support
  // Now supports jitter size, jitter distance, and optional collision detection
  // skipCollision parameter allows forcing no collision check (for cross patterns)
  const drawAutoLine = useCallback((ctx: CanvasRenderingContext2D, exportCtx: CanvasRenderingContext2D | null, 
    startX: number, startY: number, angle: number, distance: number, 
    offsetX: number, offsetY: number, scale: number, skipCollision: boolean = false) => {
    
    // Choose color
    let baseColor = "#ffffff";
    if (randomTrailColor) {
      const enabledColors = pendulums.filter(p => p.showTrail).map(p => p.color);
      if (enabledColors.length > 0) {
        baseColor = enabledColors[Math.floor(Math.random() * enabledColors.length)];
      } else {
        baseColor = pendulums[Math.min(2, pendulums.length - 1)]?.color || "#ffffff";
      }
    } else {
      // Use third pendulum's color (P3)
      const pendulumIndex = Math.min(2, pendulums.length - 1);
      baseColor = pendulums[pendulumIndex]?.color || "#ffffff";
    }
    if (globalColorActiveRef.current) baseColor = globalColorRef.current;

    // Override refs set by video recorder per-frame (null = use live state values)
    const _activeLW = videoLWOverrideRef.current ?? lineWidth;
    const _activeCd = videoCDOverrideRef.current ?? collisionDistance;
    const _activeBM = videoBMOverrideRef.current ?? blendMode;

    applyDrawCtx(ctx, exportCtx, _activeBM, lineOpacity * fineOpacity);
    
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    
    // Parse background color for collision detection
    const bgRgb = bgColor.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
    const bgR = bgRgb ? parseInt(bgRgb[1], 16) : 0;
    const bgG = bgRgb ? parseInt(bgRgb[2], 16) : 0;
    const bgB = bgRgb ? parseInt(bgRgb[3], 16) : 0;
    
    // Helper to check if a pixel is drawn (for collision)
    const isPixelDrawnAt = (px: number, py: number): boolean => {
      const wrappedPx = ((px % TORUS_SIZE) + TORUS_SIZE) % TORUS_SIZE;
      const wrappedPy = ((py % TORUS_HEIGHT) + TORUS_HEIGHT) % TORUS_HEIGHT;
      const canvasX = Math.floor(offsetX + wrappedPx);
      const canvasY = Math.floor(offsetY + wrappedPy);
      try {
        const imageData = ctx.getImageData(canvasX, canvasY, 1, 1);
        const r = imageData.data[0];
        const g = imageData.data[1];
        const b = imageData.data[2];
        const a = imageData.data[3];
        if (a > 10) {
          let drawn: boolean;
          if (bgRgb) {
            drawn = Math.abs(r - bgR) > 10 || Math.abs(g - bgG) > 10 || Math.abs(b - bgB) > 10;
          } else {
            drawn = r !== 0 || g !== 0 || b !== 0;
          }
          if (drawn && drawOnTopRef.current && drawOnTopMaskRef.current) {
            const maskIdx = Math.floor(wrappedPy) * TORUS_SIZE + Math.floor(wrappedPx);
            if (drawOnTopMaskRef.current[maskIdx] === 1) return false;
          }
          return drawn;
        }
      } catch (e) {}
      return false;
    };
    
    // Helper to draw a segment with jitter applied
    const drawSegmentWithJitter = (sx: number, sy: number, ex: number, ey: number, color: string, effectiveLineWidth: number) => {
      // Apply jitter distance
      let drawSx = sx, drawSy = sy, drawEx = ex, drawEy = ey;
      if (jitterDistance) {
        const jitterAmountStart = jitterDistanceMin + Math.random() * (jitterDistanceMax - jitterDistanceMin);
        const jitterAngleStart = Math.random() * 2 * Math.PI;
        drawSx += Math.cos(jitterAngleStart) * jitterAmountStart;
        drawSy += Math.sin(jitterAngleStart) * jitterAmountStart;
        
        const jitterAmountEnd = jitterDistanceMin + Math.random() * (jitterDistanceMax - jitterDistanceMin);
        const jitterAngleEnd = Math.random() * 2 * Math.PI;
        drawEx += Math.cos(jitterAngleEnd) * jitterAmountEnd;
        drawEy += Math.sin(jitterAngleEnd) * jitterAmountEnd;
      }
      
      // Collision check if useCollision is enabled (and not skipped for cross patterns)
      if (useCollision && !skipCollision) {
        const checkRadius = Math.ceil(effectiveLineWidth / 2 + _activeCd);
        const lineDx = drawEx - drawSx;
        const lineDy = drawEy - drawSy;
        const lineLen = Math.sqrt(lineDx * lineDx + lineDy * lineDy);
        const steps = Math.max(1, Math.ceil(lineLen / 5));
        
        for (let s = 0; s <= steps; s++) {
          const t = steps > 0 ? s / steps : 1;
          const checkCenterX = drawSx + lineDx * t;
          const checkCenterY = drawSy + lineDy * t;
          for (let cdx = -checkRadius; cdx <= checkRadius; cdx += Math.max(1, checkRadius / 2)) {
            for (let cdy = -checkRadius; cdy <= checkRadius; cdy += Math.max(1, checkRadius / 2)) {
              if (cdx * cdx + cdy * cdy <= checkRadius * checkRadius) {
                if (isPixelDrawnAt(checkCenterX + cdx, checkCenterY + cdy)) {
                  return; // Skip this segment due to collision
                }
              }
            }
          }
        }
      }
      
      ctx.strokeStyle = color;
      ctx.lineWidth = effectiveLineWidth;
      ctx.lineCap = effectiveLineCap;
      drawTorusLine(ctx, drawSx, drawSy, drawEx, drawEy, offsetX, offsetY);
      
      if (exportCtx) {
        exportCtx.strokeStyle = color;
        exportCtx.lineWidth = effectiveLineWidth * scale;
        exportCtx.lineCap = effectiveLineCap;
        drawExportTorusLine(exportCtx, drawSx, drawSy, drawEx, drawEy, scale, TORUS_SIZE, TORUS_HEIGHT);
      }
    };
    
    if (colorGradation) {
      // Draw in small segments with smooth color gradation
      // Oscillates: A→B over gradationDistance, then B→A, then A→B, etc.
      // When alternatingColors is ON: apply complementary shift at alternatePixels intervals
      const segLen = 4; // Small segments for smooth gradient
      let currentDist = 0;
      let distWithinAlternate = 0; // Track distance for alternating complementary
      let useComplement = false; // Whether to apply complementary shift
      let grAutoInterval = grColorEnabled ? pickGRInterval(grColorScale, grColorSpread) : alternatePixels;
      
      while (currentDist < distance) {
        const segmentLength = Math.min(segLen, distance - currentDist);
        const segStartX = startX + dx * currentDist;
        const segStartY = startY + dy * currentDist;
        const segEndX = startX + dx * (currentDist + segmentLength);
        const segEndY = startY + dy * (currentDist + segmentLength);
        
        // Calculate oscillating progress: A→B→A→B...
        // Full cycle = 2 * gradationDistance (A→B then B→A)
        const fullCycle = gradationDistance * 2;
        const posInCycle = currentDist % fullCycle;
        let progress: number;
        if (posInCycle < gradationDistance) {
          // A → B phase
          progress = posInCycle / gradationDistance;
        } else {
          // B → A phase
          progress = 1 - ((posInCycle - gradationDistance) / gradationDistance);
        }
        
        // Get the base gradient color
        let color = interpolateColor(gradationColorA, gradationColorB, progress);
        
        // When alternatingColors is enabled, apply complementary shift at intervals
        if (alternatingColors && useComplement) {
          color = getComplementaryColor(color);
        }
        
        // Apply jitter size
        let effectiveLineWidth = _activeLW;
        if (jitterSize) {
          effectiveLineWidth = jitterSizeMin + Math.random() * (jitterSizeMax - jitterSizeMin);
        }
        
        drawSegmentWithJitter(segStartX, segStartY, segEndX, segEndY, color, effectiveLineWidth);
        
        currentDist += segmentLength;
        
        // Track alternating pixel distance
        if (alternatingColors) {
          distWithinAlternate += segmentLength;
          if (distWithinAlternate >= grAutoInterval) {
            useComplement = !useComplement;
            distWithinAlternate = 0;
            if (grColorEnabled) grAutoInterval = pickGRInterval(grColorScale, grColorSpread);
          }
        }
      }
      
      // Draw arrow at end if enabled
      if (showArrows && connectTrails) {
        const endX = startX + dx * distance;
        const endY = startY + dy * distance;
        const fullCycle = gradationDistance * 2;
        const posInCycle = distance % fullCycle;
        let progress: number;
        if (posInCycle < gradationDistance) {
          progress = posInCycle / gradationDistance;
        } else {
          progress = 1 - ((posInCycle - gradationDistance) / gradationDistance);
        }
        let finalColor = interpolateColor(gradationColorA, gradationColorB, progress);
        if (alternatingColors && useComplement) {
          finalColor = getComplementaryColor(finalColor);
        }
        drawArrow(ctx, endX, endY, angle, arrowSize, finalColor, offsetX, offsetY);
        if (exportCtx) {
          drawExportArrow(exportCtx, endX, endY, angle, arrowSize, scale, TORUS_SIZE, TORUS_HEIGHT);
        }
      }
    } else if (alternatingColors || tertiaryColors) {
      // Draw in segments with alternating colors
      let currentDist = 0;
      let colorFlipped = false;
      let distWithinAlt = 0;
      let lastColorFlipped = false;
      let grAltInterval = grColorEnabled ? pickGRInterval(grColorScale, grColorSpread) : alternatePixels;
      
      while (currentDist < distance) {
        const tillFlip = grAltInterval - distWithinAlt;
        const segmentLength = Math.min(tillFlip, distance - currentDist);
        const segStartX = startX + dx * currentDist;
        const segStartY = startY + dy * currentDist;
        const segEndX = startX + dx * (currentDist + segmentLength);
        const segEndY = startY + dy * (currentDist + segmentLength);
        
        lastColorFlipped = colorFlipped;
        let color;
        if (colorFlipped) {
          if (tertiaryColors) {
            color = getTertiaryColor(baseColor, tertiaryDegrees);
          } else {
            color = getComplementaryColor(baseColor);
          }
        } else {
          color = baseColor;
        }
        
        // Apply jitter size
        let effectiveLineWidth = _activeLW;
        if (jitterSize) {
          effectiveLineWidth = jitterSizeMin + Math.random() * (jitterSizeMax - jitterSizeMin);
        }
        
        drawSegmentWithJitter(segStartX, segStartY, segEndX, segEndY, color, effectiveLineWidth);
        
        currentDist += segmentLength;
        distWithinAlt += segmentLength;
        if (distWithinAlt >= grAltInterval) {
          colorFlipped = !colorFlipped;
          distWithinAlt = 0;
          grAltInterval = grColorEnabled ? pickGRInterval(grColorScale, grColorSpread) : alternatePixels;
        }
      }
      
      // Draw arrow at end if enabled
      if (showArrows && connectTrails) {
        const endX = startX + dx * distance;
        const endY = startY + dy * distance;
        let finalColor;
        if (lastColorFlipped) {
          if (tertiaryColors) {
            finalColor = getTertiaryColor(baseColor, tertiaryDegrees);
          } else {
            finalColor = getComplementaryColor(baseColor);
          }
        } else {
          finalColor = baseColor;
        }
        drawArrow(ctx, endX, endY, angle, arrowSize, finalColor, offsetX, offsetY);
        if (exportCtx) {
          drawExportArrow(exportCtx, endX, endY, angle, arrowSize, scale, TORUS_SIZE, TORUS_HEIGHT);
        }
      }
    } else {
      // Single color line - but if jitter is enabled, draw in small segments
      if (jitterDistance || jitterSize) {
        // Break into small segments to apply jitter per segment
        const segLen = 8; // Draw in 8px segments for jitter variation
        let currentDist = 0;
        while (currentDist < distance) {
          const segmentLength = Math.min(segLen, distance - currentDist);
          const segStartX = startX + dx * currentDist;
          const segStartY = startY + dy * currentDist;
          const segEndX = startX + dx * (currentDist + segmentLength);
          const segEndY = startY + dy * (currentDist + segmentLength);
          
          let effectiveLineWidth = _activeLW;
          if (jitterSize) {
            effectiveLineWidth = jitterSizeMin + Math.random() * (jitterSizeMax - jitterSizeMin);
          }
          
          drawSegmentWithJitter(segStartX, segStartY, segEndX, segEndY, baseColor, effectiveLineWidth);
          currentDist += segmentLength;
        }
      } else {
        // No jitter, draw as single line (with optional collision)
        const endX = startX + dx * distance;
        const endY = startY + dy * distance;
        
        let shouldDraw = true;
        if (useCollision) {
          const checkRadius = Math.ceil(_activeLW / 2 + _activeCd);
          const lineDx = endX - startX;
          const lineDy = endY - startY;
          const lineLen = Math.sqrt(lineDx * lineDx + lineDy * lineDy);
          const steps = Math.max(1, Math.ceil(lineLen / 5));
          
          for (let s = 0; s <= steps && shouldDraw; s++) {
            const t = steps > 0 ? s / steps : 1;
            const checkCenterX = startX + lineDx * t;
            const checkCenterY = startY + lineDy * t;
            for (let cdx = -checkRadius; cdx <= checkRadius && shouldDraw; cdx += Math.max(1, checkRadius / 2)) {
              for (let cdy = -checkRadius; cdy <= checkRadius && shouldDraw; cdy += Math.max(1, checkRadius / 2)) {
                if (cdx * cdx + cdy * cdy <= checkRadius * checkRadius) {
                  if (isPixelDrawnAt(checkCenterX + cdx, checkCenterY + cdy)) {
                    shouldDraw = false;
                  }
                }
              }
            }
          }
        }
        
        if (shouldDraw) {
          ctx.strokeStyle = baseColor;
          ctx.lineWidth = _activeLW;
          ctx.lineCap = effectiveLineCap;
          drawTorusLine(ctx, startX, startY, endX, endY, offsetX, offsetY);
          
          if (exportCtx) {
            exportCtx.strokeStyle = baseColor;
            exportCtx.lineWidth = _activeLW * scale;
            exportCtx.lineCap = effectiveLineCap;
            drawExportTorusLine(exportCtx, startX, startY, endX, endY, scale, TORUS_SIZE, TORUS_HEIGHT);
          }
        }
      }
      
      // Draw arrows if enabled
      if (showArrows && connectTrails) {
        const endX = startX + dx * distance;
        const endY = startY + dy * distance;
        drawArrow(ctx, endX, endY, angle, arrowSize, baseColor, offsetX, offsetY);
        if (exportCtx) {
          drawExportArrow(exportCtx, endX, endY, angle, arrowSize, scale, TORUS_SIZE, TORUS_HEIGHT);
        }
      }
    }
    resetDrawCtx(ctx, exportCtx);
  }, [pendulums, lineWidth, lineOpacity, showArrows, connectTrails, arrowSize, drawTorusLine, drawExportTorusLine, drawArrow, drawExportArrow, TORUS_SIZE, alternatingColors, tertiaryColors, tertiaryDegrees, alternatePixels, getComplementaryColor, getTertiaryColor, effectiveLineCap, jitterSize, jitterSizeMin, jitterSizeMax, jitterDistance, jitterDistanceMin, jitterDistanceMax, useCollision, collisionDistance, bgColor, randomTrailColor, colorGradation, gradationColorA, gradationColorB, gradationDistance, interpolateColor, grColorEnabled, grColorScale, grColorSpread, blendMode, fineOpacity]);

  // Keep videoEngineRef current so startVideoRecord (declared earlier) always calls the latest versions.
  // This must be a direct assignment in render (not useEffect) so it updates before any frame callback runs.
  videoEngineRef.current.findEmptyPoint = findEmptyPoint;
  videoEngineRef.current.canDrawAt = canDrawAt;
  videoEngineRef.current.drawAutoLine = drawAutoLine;
  videoEngineRef.current.drawStampShape = drawStampShape;

  // Draw an arc with all color/jitter settings applied
  const drawAutoArc = useCallback((ctx: CanvasRenderingContext2D, exportCtx: CanvasRenderingContext2D | null, 
    centerX: number, centerY: number, radius: number, 
    startAngleRad: number, endAngleRad: number,
    offsetX: number, offsetY: number, scale: number) => {
    
    // Choose color (same logic as drawAutoLine)
    let baseColor = "#ffffff";
    if (randomTrailColor) {
      const enabledColors = pendulums.filter(p => p.showTrail).map(p => p.color);
      if (enabledColors.length > 0) {
        baseColor = enabledColors[Math.floor(Math.random() * enabledColors.length)];
      } else {
        baseColor = pendulums[Math.min(2, pendulums.length - 1)]?.color || "#ffffff";
      }
    } else {
      const pendulumIndex = Math.min(2, pendulums.length - 1);
      baseColor = pendulums[pendulumIndex]?.color || "#ffffff";
    }

    // Calculate arc length for segmentation (for alternating colors)
    const arcLength = Math.abs(endAngleRad - startAngleRad) * radius;
    let grArcInterval = (grColorEnabled ? pickGRInterval(grColorScale, grColorSpread) : alternatePixels) / radius; // Angle span for each color segment
    
    // Apply jitter size if enabled
    let effectiveLineWidth = lineWidth;
    if (jitterSize) {
      effectiveLineWidth = jitterSizeMin + Math.random() * (jitterSizeMax - jitterSizeMin);
    }
    
    // Apply jitter distance (offset center slightly)
    let drawCenterX = centerX, drawCenterY = centerY;
    if (jitterDistance) {
      const jitterAmount = jitterDistanceMin + Math.random() * (jitterDistanceMax - jitterDistanceMin);
      const jitterAngle = Math.random() * 2 * Math.PI;
      drawCenterX += Math.cos(jitterAngle) * jitterAmount;
      drawCenterY += Math.sin(jitterAngle) * jitterAmount;
    }
    
    // Wrap center coordinates for torus
    const wrappedCenterX = ((drawCenterX % TORUS_SIZE) + TORUS_SIZE) % TORUS_SIZE;
    const wrappedCenterY = ((drawCenterY % TORUS_HEIGHT) + TORUS_HEIGHT) % TORUS_HEIGHT;
    const canvasCenterX = offsetX + wrappedCenterX;
    const canvasCenterY = offsetY + wrappedCenterY;
    
    // Collision detection for arcs (only when useCollision is true and collisionDistance >= 0)
    // NOTE: applyDrawCtx is called AFTER this block so early returns here do not leave ctx in a dirty state.
    if (useCollision && collisionDistance >= 0) {
      // Parse background color for collision detection
      const bgRgb = bgColor.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
      const bgR = bgRgb ? parseInt(bgRgb[1], 16) : 0;
      const bgG = bgRgb ? parseInt(bgRgb[2], 16) : 0;
      const bgB = bgRgb ? parseInt(bgRgb[3], 16) : 0;
      
      // Helper to check if a pixel is drawn
      const isPixelDrawnAt = (px: number, py: number): boolean => {
        const wrappedPx = ((px % TORUS_SIZE) + TORUS_SIZE) % TORUS_SIZE;
        const wrappedPy = ((py % TORUS_HEIGHT) + TORUS_HEIGHT) % TORUS_HEIGHT;
        const canvasX = Math.floor(offsetX + wrappedPx);
        const canvasY = Math.floor(offsetY + wrappedPy);
        try {
          const imageData = ctx.getImageData(canvasX, canvasY, 1, 1);
          const r = imageData.data[0];
          const g = imageData.data[1];
          const b = imageData.data[2];
          const a = imageData.data[3];
          if (a > 10) {
            let drawn: boolean;
            if (bgRgb) {
              drawn = Math.abs(r - bgR) > 10 || Math.abs(g - bgG) > 10 || Math.abs(b - bgB) > 10;
            } else {
              drawn = r !== 0 || g !== 0 || b !== 0;
            }
            if (drawn && drawOnTopRef.current && drawOnTopMaskRef.current) {
              const maskIdx = Math.floor(wrappedPy) * TORUS_SIZE + Math.floor(wrappedPx);
              if (drawOnTopMaskRef.current[maskIdx] === 1) return false;
            }
            return drawn;
          }
        } catch (e) {}
        return false;
      };
      
      // Sample points along the arc path
      const checkRadius = Math.ceil(effectiveLineWidth / 2 + collisionDistance);
      const arcSpan = Math.abs(endAngleRad - startAngleRad);
      // Step size: target ~3px arc length increments
      const stepAngle = Math.max(0.01, 3 / radius);
      const steps = Math.max(1, Math.ceil(arcSpan / stepAngle));
      const direction = endAngleRad > startAngleRad ? 1 : -1;
      
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const angle = startAngleRad + direction * arcSpan * t;
        const checkX = drawCenterX + Math.cos(angle) * radius;
        const checkY = drawCenterY + Math.sin(angle) * radius;
        
        // Check in a small radius around the point
        for (let cdx = -checkRadius; cdx <= checkRadius; cdx += Math.max(1, checkRadius / 2)) {
          for (let cdy = -checkRadius; cdy <= checkRadius; cdy += Math.max(1, checkRadius / 2)) {
            if (cdx * cdx + cdy * cdy <= checkRadius * checkRadius) {
              if (isPixelDrawnAt(checkX + cdx, checkY + cdy)) {
                return; // Collision detected, skip drawing this arc
              }
            }
          }
        }
      }
    }

    // Apply blend mode + effective opacity — only after collision guard so early returns don't leak state.
    applyDrawCtx(ctx, exportCtx, blendMode, lineOpacity * fineOpacity);

    if (alternatingColors || tertiaryColors) {
      // Draw arc in segments with alternating colors (using torus wrapping)
      let currentAngle = startAngleRad;
      let colorFlipped = false;
      let distWithinAltArc = 0;
      const direction = endAngleRad > startAngleRad ? 1 : -1;
      
      while ((direction > 0 && currentAngle < endAngleRad) || (direction < 0 && currentAngle > endAngleRad)) {
        const remainingAngle = Math.abs(endAngleRad - currentAngle);
        const tillFlip = grArcInterval - distWithinAltArc;
        const thisSegmentAngle = Math.min(tillFlip, remainingAngle);
        const nextAngle = currentAngle + direction * thisSegmentAngle;
        
        let color;
        if (colorFlipped) {
          if (tertiaryColors) {
            color = getTertiaryColor(baseColor, tertiaryDegrees);
          } else {
            color = getComplementaryColor(baseColor);
          }
        } else {
          color = baseColor;
        }
        
        ctx.strokeStyle = color;
        ctx.lineWidth = effectiveLineWidth;
        ctx.lineCap = effectiveLineCap;
        // Use torus-aware arc drawing
        drawTorusArc(ctx, drawCenterX, drawCenterY, radius, currentAngle, nextAngle, offsetX, offsetY);
        
        if (exportCtx) {
          exportCtx.strokeStyle = color;
          exportCtx.lineWidth = effectiveLineWidth * scale;
          exportCtx.lineCap = effectiveLineCap;
          drawExportTorusArc(exportCtx, drawCenterX, drawCenterY, radius, currentAngle, nextAngle, scale, TORUS_SIZE, TORUS_HEIGHT);
        }
        
        currentAngle = nextAngle;
        distWithinAltArc += thisSegmentAngle;
        if (distWithinAltArc >= grArcInterval) {
          colorFlipped = !colorFlipped;
          distWithinAltArc = 0;
          grArcInterval = (grColorEnabled ? pickGRInterval(grColorScale, grColorSpread) : alternatePixels) / radius;
        }
      }
    } else {
      // Single color arc (using torus wrapping)
      ctx.strokeStyle = baseColor;
      ctx.lineWidth = effectiveLineWidth;
      ctx.lineCap = effectiveLineCap;
      drawTorusArc(ctx, drawCenterX, drawCenterY, radius, startAngleRad, endAngleRad, offsetX, offsetY);
      
      if (exportCtx) {
        exportCtx.strokeStyle = baseColor;
        exportCtx.lineWidth = effectiveLineWidth * scale;
        exportCtx.lineCap = effectiveLineCap;
        drawExportTorusArc(exportCtx, drawCenterX, drawCenterY, radius, startAngleRad, endAngleRad, scale, TORUS_SIZE, TORUS_HEIGHT);
      }
    }
    resetDrawCtx(ctx, exportCtx);
  }, [pendulums, lineWidth, lineOpacity, TORUS_SIZE, alternatingColors, tertiaryColors, tertiaryDegrees, alternatePixels, getComplementaryColor, getTertiaryColor, effectiveLineCap, jitterSize, jitterSizeMin, jitterSizeMax, jitterDistance, jitterDistanceMin, jitterDistanceMax, randomTrailColor, useCollision, collisionDistance, bgColor, drawTorusArc, drawExportTorusArc, grColorEnabled, grColorScale, grColorSpread, blendMode, fineOpacity]);
  
  // Start "Draws Me" auto-drawing
  const startAutoDrawing = useCallback(() => {
    if (!isFrozen || !drawMode) return;
    
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    
    const exportCanvas = exportCanvasRef.current;
    const scale = exportMultiplier;
    const exportSize = TORUS_SIZE * scale;
    const exportHeight = TORUS_HEIGHT * scale;
    const exportCtx = exportCanvasSizedRef.current && exportCanvas.width === exportSize 
      ? exportCanvas.getContext("2d") 
      : null;
    
    const offsetX = torusOffsetRef.current.x;
    const offsetY = torusOffsetRef.current.y;
    
    autoDrawRef.current = true;
    setIsAutoDrawing(true);
    
    let consecutiveFailures = 0;
    const maxFailures = 50; // Stop after this many failures to find empty space
    
    const drawStep = () => {
      if (!autoDrawRef.current) {
        setIsAutoDrawing(false);
        return;
      }
      
      // Find an empty starting point
      const start = findEmptyPoint(ctx, offsetX, offsetY, 20);
      
      if (!start) {
        consecutiveFailures++;
        if (consecutiveFailures >= maxFailures) {
          // Canvas is full, stop
          autoDrawRef.current = false;
          setIsAutoDrawing(false);
          return;
        }
        // Try again on next frame
        requestAnimationFrame(drawStep);
        return;
      }
      
      consecutiveFailures = 0;
      
      // Pick a random angle from enabled golden angles + enabled custom angles
      const availableAngles: number[] = GOLDEN_ANGLES.filter(a => enabledAngles[a]);
      // Add custom angles if enabled and valid
      if (customAngle1Enabled && customAngle1 !== null) availableAngles.push(customAngle1);
      if (customAngle2Enabled && customAngle2 !== null) availableAngles.push(customAngle2);
      if (customAngle3Enabled && customAngle3 !== null) availableAngles.push(customAngle3);
      
      if (availableAngles.length === 0) {
        // No angles enabled, stop
        autoDrawRef.current = false;
        setIsAutoDrawing(false);
        return;
      }
      const angleDeg = availableAngles[Math.floor(Math.random() * availableAngles.length)];
      const angle = (angleDeg * Math.PI) / 180;
      
      // Pick a random distance (respect user min/max)
      const minLen = Math.max(5, minSegmentLength);
      const maxLen = Math.max(minLen, maxSegmentLength);
      const targetDistance = minLen + Math.random() * (maxLen - minLen);
      
      // Check how far we can actually draw (collision detection)
      const safeDistance = canDrawAt(ctx, start.x, start.y, angle, targetDistance, offsetX, offsetY);
      
      // Only draw if the safe distance is at least the minimum length requested
      if (safeDistance >= minLen) {
        // Check if arc mode is enabled
        if (arcMode) {
          // Draw an arc instead of a line
          // Use start point as center, safeDistance as radius
          // The arc orientation is based on the random angle, plus user's start/end degrees
          const arcStartRad = angle + (arcStartDeg * Math.PI) / 180;
          const arcEndRad = angle + (arcEndDeg * Math.PI) / 180;
          
          // Check arc collision before drawing (when useCollision is enabled and distance >= 0)
          let canDrawArc = true;
          if (useCollision && collisionDistance >= 0) {
            // Sample points along the arc path to check for collisions
            const checkRadius = Math.ceil(lineWidth / 2 + collisionDistance);
            const arcSpan = Math.abs(arcEndRad - arcStartRad);
            const arcRadius = safeDistance;
            // Step size: target ~2px arc length increments for more precise detection
            const stepAngle = Math.max(0.005, 2 / arcRadius);
            const steps = Math.max(1, Math.ceil(arcSpan / stepAngle));
            const direction = arcEndRad > arcStartRad ? 1 : -1;
            
            // Parse background color for collision detection
            const bgRgb = bgColor.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
            const bgR = bgRgb ? parseInt(bgRgb[1], 16) : 0;
            const bgG = bgRgb ? parseInt(bgRgb[2], 16) : 0;
            const bgB = bgRgb ? parseInt(bgRgb[3], 16) : 0;
            
            // Helper to check if a pixel at torus-wrapped position is drawn
            const isPixelDrawnAtTorus = (x: number, y: number): boolean => {
              const wrappedX = ((x % TORUS_SIZE) + TORUS_SIZE) % TORUS_SIZE;
              const wrappedY = ((y % TORUS_HEIGHT) + TORUS_HEIGHT) % TORUS_HEIGHT;
              const canvasX = Math.floor(offsetX + wrappedX);
              const canvasY = Math.floor(offsetY + wrappedY);
              try {
                const imageData = ctx.getImageData(canvasX, canvasY, 1, 1);
                const r = imageData.data[0];
                const g = imageData.data[1];
                const b = imageData.data[2];
                const a = imageData.data[3];
                if (a > 10) {
                  let drawn: boolean;
                  if (bgRgb) {
                    drawn = Math.abs(r - bgR) > 10 || Math.abs(g - bgG) > 10 || Math.abs(b - bgB) > 10;
                  } else {
                    drawn = r !== 0 || g !== 0 || b !== 0;
                  }
                  if (drawn && drawOnTopRef.current && drawOnTopMaskRef.current) {
                    const maskIdx = Math.floor(wrappedY) * TORUS_SIZE + Math.floor(wrappedX);
                    if (drawOnTopMaskRef.current[maskIdx] === 1) return false;
                  }
                  return drawn;
                }
              } catch (e) {}
              return false;
            };
            
            for (let s = 0; s <= steps && canDrawArc; s++) {
              const t = s / steps;
              const checkAngle = arcStartRad + direction * arcSpan * t;
              const checkX = start.x + Math.cos(checkAngle) * arcRadius;
              const checkY = start.y + Math.sin(checkAngle) * arcRadius;
              
              // Check in a denser grid around the point (step of 1px for better coverage)
              const stepSize = Math.max(1, Math.floor(checkRadius / 3));
              for (let cdx = -checkRadius; cdx <= checkRadius && canDrawArc; cdx += stepSize) {
                for (let cdy = -checkRadius; cdy <= checkRadius && canDrawArc; cdy += stepSize) {
                  if (cdx * cdx + cdy * cdy <= checkRadius * checkRadius) {
                    if (isPixelDrawnAtTorus(checkX + cdx, checkY + cdy)) {
                      canDrawArc = false; // Collision detected
                    }
                  }
                }
              }
            }
          }
          
          if (canDrawArc) {
            drawAutoArc(ctx, exportCtx, start.x, start.y, safeDistance, arcStartRad, arcEndRad, offsetX, offsetY, scale);
          }
        } else {
          // Draw the main line
          drawAutoLine(ctx, exportCtx, start.x, start.y, angle, safeDistance, offsetX, offsetY, scale);
          
          // If perpendicular mode is on, draw a second line at 90° from the endpoint
          if (perpendicular) {
            // Calculate endpoint of the first line
            const endX = start.x + Math.cos(angle) * safeDistance;
            const endY = start.y + Math.sin(angle) * safeDistance;
            
            // Randomly choose +90° or -90° perpendicular direction
            const perpAngle = angle + (Math.random() < 0.5 ? Math.PI / 2 : -Math.PI / 2);
            
            // Pick a random distance for the perpendicular line
            const perpTargetDistance = minLen + Math.random() * (maxLen - minLen);
            
            // Check how far we can draw the perpendicular line (collision detection)
            const perpSafeDistance = canDrawAt(ctx, endX, endY, perpAngle, perpTargetDistance, offsetX, offsetY);
            
            // Only draw if perpendicular distance meets minimum
            if (perpSafeDistance >= minLen) {
              drawAutoLine(ctx, exportCtx, endX, endY, perpAngle, perpSafeDistance, offsetX, offsetY, scale);
            }
          }
          
          // If perpendicular2 mode is on, draw a centered cross (perpendicular through midpoint, same length)
          if (perpendicular2) {
            // Calculate midpoint of the first line
            const midX = start.x + Math.cos(angle) * (safeDistance / 2);
            const midY = start.y + Math.sin(angle) * (safeDistance / 2);
            
            // Perpendicular angle (always +90°, centered so direction doesn't matter visually)
            const perpAngle = angle + Math.PI / 2;
            
            // Half the length in each direction to match the first line's total length
            const halfLen = safeDistance / 2;
            
            // Calculate start point of perpendicular (offset back by half length)
            const perpStartX = midX - Math.cos(perpAngle) * halfLen;
            const perpStartY = midY - Math.sin(perpAngle) * halfLen;
            
            // Draw the perpendicular line with same length, skip collision detection for the cross strokes
            drawAutoLine(ctx, exportCtx, perpStartX, perpStartY, perpAngle, safeDistance, offsetX, offsetY, scale, true);
          }
        }
        
        // Noise filter integration for auto-drawing
        if (noiseZPrahaEnabled) {
          // Accumulate distance from this draw
          autoDrawNoiseDistanceRef.current += safeDistance;
          
          // Calculate trigger distance (100% = every 10px, 0% = every 1000px)
          const triggerDistance = 10 + (1 - noiseZPrahaTrigger / 100) * 990;
          
          // Apply noise if accumulated distance exceeds trigger
          // Use setTimeout to defer noise application so animation loop stays smooth
          if (autoDrawNoiseDistanceRef.current >= triggerDistance) {
            autoDrawNoiseDistanceRef.current = 0;
            setTimeout(() => applyNoiseFilter(), 0);
          }
        }
      }
      
      // Continue on next frame
      requestAnimationFrame(drawStep);
    };
    
    // Reset noise distance accumulator when starting auto-draw
    autoDrawNoiseDistanceRef.current = 0;
    
    // Start the drawing loop
    requestAnimationFrame(drawStep);
  }, [isFrozen, drawMode, exportMultiplier, findEmptyPoint, canDrawAt, drawAutoLine, drawAutoArc, TORUS_SIZE, enabledAngles, minSegmentLength, maxSegmentLength, customAngle1, customAngle1Enabled, customAngle2, customAngle2Enabled, customAngle3, customAngle3Enabled, perpendicular, perpendicular2, arcMode, arcStartDeg, arcEndDeg, useCollision, collisionDistance, lineWidth, lineOpacity, bgColor, noiseZPrahaEnabled, noiseZPrahaTrigger, applyNoiseFilter, blendMode, fineOpacity, effectiveLineCap, drawTorusLine, drawExportTorusLine]);
  
  // Stop auto-drawing
  const stopAutoDrawing = useCallback(() => {
    autoDrawRef.current = false;
    setIsAutoDrawing(false);
  }, []);

  // Golden Branch Procedure - recursive branching algorithm
  const runGoldenBranch = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    
    const offsetX = torusOffsetRef.current.x;
    const offsetY = torusOffsetRef.current.y;
    
    const exportCanvas = exportCanvasRef.current;
    const scale = exportMultiplier;
    const exportSize = TORUS_SIZE * scale;
    const exportHeight = TORUS_HEIGHT * scale;
    const exportCtx = exportCanvasSizedRef.current && exportCanvas.width === exportSize 
      ? exportCanvas.getContext("2d") 
      : null;
    
    // Golden ratio constant
    const PHI = 1.618033988749895;
    const PHI_INV = 0.618033988749895;
    
    // Parse background color for collision detection
    const bgRgb = bgColor.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
    const bgR = bgRgb ? parseInt(bgRgb[1], 16) : 0;
    const bgG = bgRgb ? parseInt(bgRgb[2], 16) : 0;
    const bgB = bgRgb ? parseInt(bgRgb[3], 16) : 0;
    
    // Helper to check if a pixel is drawn (for collision)
    // Uses higher thresholds to ignore anti-aliased seam pixels at torus edges
    const isPixelDrawnAt = (px: number, py: number): boolean => {
      const wrappedPx = ((px % TORUS_SIZE) + TORUS_SIZE) % TORUS_SIZE;
      const wrappedPy = ((py % TORUS_HEIGHT) + TORUS_HEIGHT) % TORUS_HEIGHT;
      const canvasX = Math.floor(offsetX + wrappedPx);
      const canvasY = Math.floor(offsetY + wrappedPy);
      try {
        const imageData = ctx.getImageData(canvasX, canvasY, 1, 1);
        const r = imageData.data[0];
        const g = imageData.data[1];
        const b = imageData.data[2];
        const a = imageData.data[3];
        // Require higher alpha (50+) to count as a collision
        // This ignores anti-aliased edge artifacts from clipping
        if (a > 50) {
          let drawn: boolean;
          if (bgRgb) {
            // Require significant color difference (30+) from background
            drawn = Math.abs(r - bgR) > 30 || Math.abs(g - bgG) > 30 || Math.abs(b - bgB) > 30;
          } else {
            drawn = r > 30 || g > 30 || b > 30;
          }
          if (drawn && drawOnTopRef.current && drawOnTopMaskRef.current) {
            const maskIdx = Math.floor(wrappedPy) * TORUS_SIZE + Math.floor(wrappedPx);
            if (drawOnTopMaskRef.current[maskIdx] === 1) return false;
          }
          return drawn;
        }
      } catch (e) {}
      return false;
    };
    
    // Check collision along a path, return max safe distance
    // Uses 1px skeleton for collision - ignores visual line width
    // skipDistance: how many pixels to skip at the start (to avoid detecting parent line at branch junction)
    const checkPathCollision = (startX: number, startY: number, angle: number, maxDistance: number, skipDistance: number = 0): number => {
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      // Use fixed 1px radius for skeleton-based collision (plus collision distance buffer)
      const checkRadius = Math.ceil(1 + collisionDistance);
      
      // Sample every 2 pixels, starting after skipDistance
      for (let dist = skipDistance; dist <= maxDistance; dist += 2) {
        const x = startX + dx * dist;
        const y = startY + dy * dist;
        
        // Check area around point
        for (let cdx = -checkRadius; cdx <= checkRadius; cdx += Math.max(1, checkRadius / 2)) {
          for (let cdy = -checkRadius; cdy <= checkRadius; cdy += Math.max(1, checkRadius / 2)) {
            if (cdx * cdx + cdy * cdy <= checkRadius * checkRadius) {
              if (isPixelDrawnAt(x + cdx, y + cdy)) {
                return Math.max(skipDistance, dist - 2);
              }
            }
          }
        }
      }
      return maxDistance;
    };
    
    // Draw a line segment on main and export canvases
    const drawBranchLine = (startX: number, startY: number, endX: number, endY: number, color: string, width: number) => {
      applyDrawCtx(ctx, exportCtx, blendMode, lineOpacity * fineOpacity);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = effectiveLineCap;
      drawTorusLine(ctx, startX, startY, endX, endY, offsetX, offsetY);
      
      if (exportCtx) {
        exportCtx.strokeStyle = color;
        exportCtx.lineWidth = width * scale;
        exportCtx.lineCap = effectiveLineCap;
        drawExportTorusLine(exportCtx, startX, startY, endX, endY, scale, TORUS_SIZE, TORUS_HEIGHT);
      }
      resetDrawCtx(ctx, exportCtx);
    };
    
    // Get available colors for alternating
    const enabledColors = pendulums.filter(p => p.showTrail).map(p => p.color);
    const defaultColor = pendulums[Math.min(2, pendulums.length - 1)]?.color || "#ffffff";
    
    // Get branch color - supports random and alternating modes
    let colorIndex = 0;
    const getBranchColor = (): string => {
      if (randomTrailColor) {
        // Pick random from enabled colors
        if (enabledColors.length > 0) {
          return enabledColors[Math.floor(Math.random() * enabledColors.length)];
        }
        return defaultColor;
      } else if (alternatingColors) {
        // Alternate through enabled colors
        if (enabledColors.length > 0) {
          const color = enabledColors[colorIndex % enabledColors.length];
          colorIndex++;
          return color;
        }
        // Alternate with complementary color
        const baseHex = defaultColor;
        if (colorIndex % 2 === 0) {
          colorIndex++;
          return baseHex;
        }
        colorIndex++;
        return getComplementaryColor(baseHex);
      }
      return defaultColor;
    };
    
    // Get jittered line width
    const getEffectiveLineWidth = (): number => {
      if (jitterSize) {
        return jitterSizeMin + Math.random() * (jitterSizeMax - jitterSizeMin);
      }
      return lineWidth;
    };
    
    // Get jittered length multiplier
    const getJitteredLength = (baseLength: number): number => {
      if (jitterDistance) {
        const factor = jitterDistanceMin + Math.random() * (jitterDistanceMax - jitterDistanceMin);
        return baseLength * factor;
      }
      return baseLength;
    };
    
    // Find random empty starting point
    const startPoint = findEmptyPoint(ctx, offsetX, offsetY, 100);
    if (!startPoint) return;
    
    // Random initial direction
    const initialAngle = Math.random() * 2 * Math.PI;
    
    // Random initial length
    const initialLength = minSegmentLength + Math.random() * (maxSegmentLength - minSegmentLength);
    
    // Calculate skip distance to clear parent skeleton line at branch junctions
    // Use minimal clearance since we're checking 1px skeleton, not full width
    const parentClearance = Math.ceil(1 + collisionDistance + 2);
    
    // Segment storage for two-phase rendering
    type BranchSegment = {
      startX: number;
      startY: number;
      endX: number;
      endY: number;
      color: string;
      width: number;
    };
    const segments: BranchSegment[] = [];
    
    // Draw a 1px skeleton line for collision detection purposes
    const drawSkeletonLine = (startX: number, startY: number, endX: number, endY: number) => {
      ctx.strokeStyle = "#ffffff"; // Any non-background color
      ctx.lineWidth = 1;
      ctx.lineCap = "round";
      drawTorusLine(ctx, startX, startY, endX, endY, offsetX, offsetY);
    };
    
    // Phase 1: Collect all branch segments using 1px skeleton collision detection
    // Draws 1px skeleton lines so subsequent branches can detect collisions
    const collectBranch = (
      startX: number, 
      startY: number, 
      angle: number, 
      targetLength: number, 
      depth: number,
      skipDist: number = 0
    ): void => {
      if (depth > 10) return; // Max recursion depth
      if (targetLength < 3) return; // Minimum branch length
      
      // Apply jitter to length
      const jitteredLength = getJitteredLength(targetLength);
      
      // Check collision using 1px skeleton (collision radius ignores visual line width)
      const safeLength = useCollision ? checkPathCollision(startX, startY, angle, jitteredLength, skipDist) : jitteredLength;
      if (safeLength < skipDist + 3) return; // Too short to draw after skipping parent
      
      // Calculate end point
      const endX = startX + Math.cos(angle) * safeLength;
      const endY = startY + Math.sin(angle) * safeLength;
      
      // Draw 1px skeleton for collision detection by subsequent branches
      drawSkeletonLine(startX, startY, endX, endY);
      
      // Store segment info for phase 2 rendering
      segments.push({
        startX, startY, endX, endY,
        color: getBranchColor(),
        width: getEffectiveLineWidth()
      });
      
      // Calculate branch points along this segment
      const branchPositions: number[] = [];
      if (goldenBranchPlacement === "single") {
        branchPositions.push(safeLength * PHI_INV);
      } else {
        let pos = safeLength * PHI_INV;
        while (pos > 3) {
          branchPositions.push(pos);
          pos *= PHI_INV;
        }
      }
      
      // Recursively collect child branches
      for (const branchPos of branchPositions) {
        const branchStartX = startX + Math.cos(angle) * branchPos;
        const branchStartY = startY + Math.sin(angle) * branchPos;
        
        let childLength: number;
        if (goldenBranchLengthMode === "shrink") {
          childLength = targetLength * PHI_INV;
        } else {
          childLength = Math.random() < 0.5 ? targetLength * PHI_INV : targetLength * PHI;
        }
        childLength = Math.min(childLength, maxSegmentLength);
        
        const variance = (Math.random() * 2 - 1) * goldenBranchAngleVariance;
        const branchAngleRad = (goldenBranchAngle + variance) * Math.PI / 180;
        
        // Collect left and right branches
        collectBranch(branchStartX, branchStartY, angle + branchAngleRad, childLength, depth + 1, parentClearance);
        collectBranch(branchStartX, branchStartY, angle - branchAngleRad, childLength, depth + 1, parentClearance);
      }
    };
    
    // Phase 1: Collect all segments (draws 1px skeleton for collision)
    collectBranch(startPoint.x, startPoint.y, initialAngle, initialLength, 0, 0);
    
    // Phase 2: Redraw all segments at full visual width
    // Track cumulative distance for gradation/alternating colors
    let cumulativeDistance = 0;
    let altFlipped = false;
    let altAccum = 0;
    let grAltThresh = grColorEnabled ? pickGRInterval(grColorScale, grColorSpread) : alternatePixels;
    
    for (const seg of segments) {
      const segDx = seg.endX - seg.startX;
      const segDy = seg.endY - seg.startY;
      const segLength = Math.sqrt(segDx * segDx + segDy * segDy);
      
      if (colorGradation || (alternatingColors && !randomTrailColor)) {
        // Subdivide segment into small chunks for color transitions
        const chunkSize = Math.max(2, alternatePixels / 2); // Small chunks for smooth gradation
        const numChunks = Math.max(1, Math.ceil(segLength / chunkSize));
        
        for (let i = 0; i < numChunks; i++) {
          const t0 = i / numChunks;
          const t1 = (i + 1) / numChunks;
          const chunkStartX = seg.startX + segDx * t0;
          const chunkStartY = seg.startY + segDy * t0;
          const chunkEndX = seg.startX + segDx * t1;
          const chunkEndY = seg.startY + segDy * t1;
          const chunkLen = segLength / numChunks;
          
          let chunkColor = seg.color;
          
          if (colorGradation) {
            // Calculate oscillating progress: A→B→A→B...
            const fullCycle = gradationDistance * 2;
            const posInCycle = cumulativeDistance % fullCycle;
            let progress: number;
            if (posInCycle < gradationDistance) {
              progress = posInCycle / gradationDistance;
            } else {
              progress = 1 - ((posInCycle - gradationDistance) / gradationDistance);
            }
            chunkColor = interpolateColor(gradationColorA, gradationColorB, progress);
            
            // Apply alternating on top of gradation
            if (alternatingColors) {
              altAccum += chunkLen;
              if (altAccum >= grAltThresh) {
                altFlipped = !altFlipped;
                altAccum = 0;
                if (grColorEnabled) grAltThresh = pickGRInterval(grColorScale, grColorSpread);
              }
              if (altFlipped) {
                chunkColor = getComplementaryColor(chunkColor);
              }
            }
          } else if (alternatingColors) {
            // Alternating without gradation
            altAccum += chunkLen;
            if (altAccum >= grAltThresh) {
              altFlipped = !altFlipped;
              altAccum = 0;
              if (grColorEnabled) grAltThresh = pickGRInterval(grColorScale, grColorSpread);
            }
            if (altFlipped) {
              if (tertiaryColors) {
                chunkColor = getTertiaryColor(seg.color, tertiaryDegrees);
              } else {
                chunkColor = getComplementaryColor(seg.color);
              }
            }
          }
          
          cumulativeDistance += chunkLen;
          drawBranchLine(chunkStartX, chunkStartY, chunkEndX, chunkEndY, chunkColor, seg.width);
        }
      } else {
        // No gradation or alternating - draw full segment
        drawBranchLine(seg.startX, seg.startY, seg.endX, seg.endY, seg.color, seg.width);
      }
    }
    scheduleEdgePowderRef.current();
  }, [TORUS_SIZE, exportMultiplier, bgColor, lineWidth, lineOpacity, fineOpacity, blendMode, collisionDistance, effectiveLineCap, randomTrailColor, alternatingColors, tertiaryColors, tertiaryDegrees, colorGradation, gradationDistance, gradationColorA, gradationColorB, alternatePixels, getComplementaryColor, getTertiaryColor, interpolateColor, pendulums, jitterSize, jitterSizeMin, jitterSizeMax, jitterDistance, jitterDistanceMin, jitterDistanceMax, minSegmentLength, maxSegmentLength, goldenBranchPlacement, goldenBranchLengthMode, goldenBranchAngle, goldenBranchAngleVariance, findEmptyPoint, drawTorusLine, drawExportTorusLine, useCollision, grColorEnabled, grColorScale, grColorSpread]);

  // Unified pointer handlers that switch between pendulum drag and draw mode
  const pointerToTorus = (clientX: number, clientY: number, rect: DOMRect) => {
    const canvas = canvasRef.current;
    const scaleX = canvas && rect.width > 0 ? canvas.width / rect.width : 1;
    const scaleY = canvas && rect.height > 0 ? canvas.height / rect.height : 1;
    return {
      x: (clientX - rect.left) * scaleX - torusOffsetRef.current.x,
      y: (clientY - rect.top) * scaleY - torusOffsetRef.current.y,
      scaleX,
      scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    // Bloom eyedropper — sample the clicked pixel colour and set it as the bloom source colour
    if (bloomEyedropperRef.current) {
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext("2d");
        if (ctx) {
          const rect = e.currentTarget.getBoundingClientRect();
          const px = Math.round(e.clientX - rect.left);
          const py = Math.round(e.clientY - rect.top);
          const pixel = ctx.getImageData(px, py, 1, 1).data;
          const hex = "#" + [pixel[0], pixel[1], pixel[2]].map(v => v.toString(16).padStart(2, "0")).join("");
          setBloomColor(hex);
        }
      }
      bloomEyedropperRef.current = false;
      setBloomEyedropper(false);
      return;
    }
    if (recursiveEnsoEnabled && !recursiveEnsoIsCapturing &&
        recursiveEnsoEditingPreview && recursiveEnsoEditingSlot && !recursiveEnsoPickRef.current) {
      const rect = e.currentTarget.getBoundingClientRect();
      const pointer = pointerToTorus(e.clientX, e.clientY, rect);
      const hit = (["a", "b"] as const).find(which => {
        const anchor = recursiveEnsoAnchorsRef.current[which];
        if (!anchor) return false;
        const dx = pointer.x - anchor.x, dy = pointer.y - anchor.y;
        // Hit only the one visible marker, not its toroidal ghost copies.
        return Math.hypot(dx / pointer.scaleX, dy / pointer.scaleY) <= 30;
      });
      if (hit) {
        recursiveEnsoAnchorDragRef.current = hit;
        e.currentTarget.setPointerCapture(e.pointerId);
        return;
      }
    }
    if (recursiveEnsoPickRef.current) {
      const rect = e.currentTarget.getBoundingClientRect();
      const pointer = pointerToTorus(e.clientX, e.clientY, rect);
      const point = { x: pointer.x, y: pointer.y };
      const which = recursiveEnsoPickRef.current;
      const next = { ...recursiveEnsoAnchorsRef.current, [which]: point };
      recursiveEnsoAnchorsRef.current = next;
      setRecursiveEnsoAnchors(next);
      updateRecursiveEditingAnchors(next as { a: EnsoAnchor; b: EnsoAnchor });
      recursiveEnsoPickRef.current = which === "a" ? "b" : null;
      setRecursiveEnsoPick(recursiveEnsoPickRef.current);
      setRecursiveEnsoStatus(which === "a" ? "Tap the canvas to set anchor B." : "Anchors set.");
      drawOverlay();
      return;
    }
    // Once capture is stopped, the Recursive Enso canvas is an editing surface,
    // not a freehand canvas. Only the explicit A/B pick and drag handlers above
    // may consume its pointer-down events.
    if (recursiveEnsoEnabled && !recursiveEnsoIsCapturing) return;
    // ── Gravity Pen mode interaction ──────────────────────────────────────────
    if (gravityPenModeRef.current) {
      const rect = e.currentTarget.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const offsetX = torusOffsetRef.current.x;
      const offsetY = torusOffsetRef.current.y;

      // Check if touching any gravity node (hit radius = ring size + 8px)
      const gnodes = gravNodesRef.current;
      for (let ni = 0; ni < gnodes.length; ni++) {
        const nd = gnodes[ni];
        const nodeScreenX = offsetX + nd.x;
        const nodeScreenY = offsetY + nd.y;
        const ringR = 12 + Math.log10(Math.max(1, Math.abs(nd.mass))) * 8;
        if (Math.hypot(mx - nodeScreenX, my - nodeScreenY) < ringR + 8) {
          setSelectedNodeIdx(ni);
          selectedNodeIdxRef.current = ni;
          setSelectedNodeMassText(String(nd.mass));
          setSelectedMoonIdx(null);
          isDraggingGravNodeRef.current = ni;
          e.currentTarget.setPointerCapture(e.pointerId);
          return;
        }
      }
      // Deselect node when not hitting one
      setSelectedNodeIdx(null);
      selectedNodeIdxRef.current = null;

      // Check if touching an existing moon (select + drag, works live and frozen)
      const moons = moonsRef.current;
      for (let i = 0; i < moons.length; i++) {
        const m = moons[i];
        const moonScreenX = offsetX + m.x;
        const moonScreenY = offsetY + m.y;
        if (Math.hypot(mx - moonScreenX, my - moonScreenY) < 20) {
          setSelectedMoonIdx(i);
          setSelectedMoonMass(m.mass);
          // Double-tap to open color picker (touch only; mouse uses onDoubleClick)
          if (e.pointerType === 'touch') {
            const now = Date.now();
            const last = lastMoonTapRef.current;
            if (last && last.idx === i && now - last.time < 400) {
              setMoonColorPicker({ idx: i, x: e.clientX, y: e.clientY });
              lastMoonTapRef.current = null;
            } else {
              lastMoonTapRef.current = { idx: i, time: now };
            }
          }
          draggingMoonIdxRef.current = i;
          e.currentTarget.setPointerCapture(e.pointerId);
          return;
        }
      }
      // Deselect when tapping empty space
      setSelectedMoonIdx(null);

      // Check tap is inside torus bounds
      const torusX = mx - offsetX;
      const torusY = my - offsetY;
      if (torusX < 0 || torusX >= TORUS_SIZE || torusY < 0 || torusY >= TORUS_HEIGHT) return;

      // Spawn a new moon — use closest positive-mass node for tangential direction
      // and net gravitational acceleration at spawn point for speed
      const T = TORUS_SIZE;
      let closestNode = gnodes.length > 0 ? gnodes[0] : null;
      let closestDist = Infinity;
      let netAcc = 0;
      for (const nd of gnodes) {
        let ddx = torusX - nd.x;
        let ddy = torusY - nd.y;
        if (ddx >  T / 2) ddx -= T;
        if (ddx < -T / 2) ddx += T;
        if (ddy >  T / 2) ddy -= T;
        if (ddy < -T / 2) ddy += T;
        const dr = Math.max(gravMinDistRef.current, Math.hypot(ddx, ddy));
        netAcc += gravGRef.current * nd.mass / (dr * dr);
        if (dr < closestDist) { closestDist = dr; closestNode = nd; }
      }
      let dx = 0, dy = 0, r = 1;
      if (closestNode) {
        dx = torusX - closestNode.x;
        dy = torusY - closestNode.y;
        if (dx >  T / 2) dx -= T;
        if (dx < -T / 2) dx += T;
        if (dy >  T / 2) dy -= T;
        if (dy < -T / 2) dy += T;
        r = Math.max(gravMinDistRef.current, Math.hypot(dx, dy));
      }
      const speed = Math.sqrt(Math.max(0, Math.abs(netAcc) * r)) * gravEccentricityRef.current;
      const tangX = -dy / r;
      const tangY = dx / r;
      const moonIdx = moons.length;
      const color = pendulums[moonIdx % pendulums.length]?.color ?? "#ffffff";

      moonsRef.current.push({
        x: torusX, y: torusY,
        prevX: torusX, prevY: torusY,
        vx: speed * tangX, vy: speed * tangY,
        mass: 1.0,
        color,
        hasPrev: false,
        crossedBoundary: false,
        distAccum: 0, colorFlipped: false, colorIdx: 0,
        gradDistAccum: 0, gradAltAccum: 0, gradAltFlipped: false,
        arrowDist: 0,
        speedRange: { min: 999, max: 0, decay: 0.99 },
        velWRange:  { min: 999, max: 0, decay: 0.99 },
        grThresh: grColorEnabled ? pickGRInterval(grColorScale, grColorSpread) : grColorScale,
        grGradThresh: grColorEnabled ? pickGRInterval(grColorScale, grColorSpread) : grColorScale,
        dashAccum: 0, dashPenDown: true,
        dashGROnThresh: dashGREnabled ? pickGRInterval(grColorScale, grColorSpread) : dashOnLength,
        dashGROffThresh: dashGREnabled ? pickGRInterval(grColorScale, grColorSpread) : dashOffLength,
        stampAccum: 0,
        relativeMass: 1.0,
        id: moonIdx,
      });
      setMoonCount(c => c + 1);
      return;
    }

    // Bucket fill — sample the clicked pixel and apply global color replacement
    if (bucketModeRef.current && isFrozen) {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const px = Math.round(e.clientX - rect.left);
      const py = Math.round(e.clientY - rect.top);
      const pixel = ctx.getImageData(px, py, 1, 1).data;
      saveSnapshot();
      applyBucketFill(pixel[0], pixel[1], pixel[2], px, py);
      return;
    }
    // Distort Draw: when Flow is active and canvas is frozen, bypass distort-drag and
    // fall through to the draw path; velocity injection happens inside handleDrawMove.
    if (smearModeRef.current) {
      saveSnapshot();
      const rect = e.currentTarget.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      smearLastPosRef.current = { x: mx, y: my };
      smearTimeRef.current = 0;
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }
    if (distortModeRef.current && !(distortDrawModeRef.current && isFrozen)) {
      saveSnapshot();
      const rect = e.currentTarget.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      distortLastPosRef.current = { x: mx, y: my };
      // Track down state + normalised position for continuous pinch/bloat
      distortIsDownRef.current = true;
      const torusOff = torusOffsetRef.current;
      // Compute tine positions for pinch/bloat continuous loop — rake-aware
      distortPointerNormRef.current = rakeEnabledRef.current
        ? computeRakeOffsets(mx, my, mx, my, rakeNodesRef.current, rakeSpacingRef.current)
            .map(t => ({ nx: (mx + t.px - torusOff.x) / TORUS_SIZE, ny: (my + t.py - torusOff.y) / TORUS_HEIGHT }))
        : [{ nx: (mx - torusOff.x) / TORUS_SIZE, ny: (my - torusOff.y) / TORUS_HEIGHT }];
      // Only auto-start the loop for hold-to-inject modes; smear/twirl start it
      // on the first pointer-move (via the existing handlePointerMove path).
      const m = distortMethodRef.current;
      if (!distortAnimRef.current && (m === 'pinch' || m === 'bloat')) {
        distortAnimRef.current = requestAnimationFrame(runDistortLoopRef.current);
      }
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const manualDrawRoute = getManualDrawRoute(
      recursiveEnsoCaptureRef.current, bezierMode, lineSegMode,
    );
    // Distort Draw acts as its own draw mode — allow draw-start when active even if drawMode is off
    if (isFrozen && (drawMode || distortDrawModeRef.current)) {
      if (manualDrawRoute === "bezier") {
        // Bezier: each anchor click is a meaningful committed action → snapshot now.
        saveSnapshot();
      } else if (manualDrawRoute === "line-segment") {
        // Line-segment: each click places a segment → snapshot now.
        saveSnapshot();
      }
      // Freehand (else): snapshot is deferred to the first pointer-move so that
      // zero-movement taps (e.g. the 1st/2nd taps of a triple-tap undo gesture)
      // never create spurious undo stack entries.
      strokeSnapshotSavedRef.current = false;
      if (strokeBitmapNeedsRebuildRef.current || !collisionBitmapRef.current || collisionBitmapRef.current.length !== TORUS_SIZE * TORUS_HEIGHT) {
        const bCanvas = canvasRef.current;
        const bCtx = bCanvas?.getContext("2d");
        if (bCtx) {
          const freshBitmap = new Uint8Array(TORUS_SIZE * TORUS_HEIGHT);
          const ofs = torusOffsetRef.current;
          const bData = bCtx.getImageData(Math.round(ofs.x), Math.round(ofs.y), TORUS_SIZE, TORUS_HEIGHT).data;
          const bgM = bgColorRef.current.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
          const bgR2 = bgM ? parseInt(bgM[1], 16) : 0;
          const bgG2 = bgM ? parseInt(bgM[2], 16) : 0;
          const bgB2 = bgM ? parseInt(bgM[3], 16) : 0;
          for (let i = 0; i < TORUS_SIZE * TORUS_HEIGHT; i++) {
            const a = bData[i * 4 + 3];
            if (a > 10 && (Math.abs(bData[i * 4] - bgR2) > 10 || Math.abs(bData[i * 4 + 1] - bgG2) > 10 || Math.abs(bData[i * 4 + 2] - bgB2) > 10))
              freshBitmap[i] = 1;
          }
          collisionBitmapRef.current = freshBitmap;
        }
        strokeBitmapNeedsRebuildRef.current = false;
      }

      if (manualDrawRoute === "bezier") {
        // ── Bézier anchor placement ──
        // Keep raw (unwrapped) torus coords so clicks outside the box preserve
        // directional intent. drawBezierSegment wraps each sample individually.
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        let rawX = mx - torusOffsetRef.current.x;
        let rawY = my - torusOffsetRef.current.y;

        // When the previous anchor was placed outside the torus box, snap any
        // new inside-box click to the nearest torus period so the segment takes
        // the short intended path rather than a long boundary-crossing detour.
        const prevSnap = bezierLastAnchorRef.current;
        if (prevSnap) {
          if ((prevSnap.x < 0 || prevSnap.x >= TORUS_SIZE) && rawX >= 0 && rawX < TORUS_SIZE) {
            rawX += Math.round((prevSnap.x - rawX) / TORUS_SIZE) * TORUS_SIZE;
          }
          if ((prevSnap.y < 0 || prevSnap.y >= TORUS_HEIGHT) && rawY >= 0 && rawY < TORUS_HEIGHT) {
            rawY += Math.round((prevSnap.y - rawY) / TORUS_HEIGHT) * TORUS_HEIGHT;
          }
        }

        // Double-tap detection (≤300ms, ≤20px apart in screen space)
        const now = Date.now();
        const dt = now - lastTapTimeRef.current;
        const tapDx = rawX - lastTapPosRef.current.x;
        const tapDy = rawY - lastTapPosRef.current.y;
        lastTapTimeRef.current = now;
        lastTapPosRef.current = { x: rawX, y: rawY };

        if (dt < 300 && Math.sqrt(tapDx * tapDx + tapDy * tapDy) < 20) {
          // Double-tap → end path
          bezierLastAnchorRef.current = null;
          bezierDownPosRef.current = null;
          bezierCursorPosRef.current = null;
          bezierIsDraggingRef.current = false;
          drawOverlay();
          return;
        }

        // Start a new anchor (raw coords, possibly snapped)
        bezierDownPosRef.current = { x: rawX, y: rawY };
        bezierCursorPosRef.current = { x: rawX, y: rawY };
        bezierIsDraggingRef.current = false;
        e.currentTarget.setPointerCapture(e.pointerId);
      } else if (manualDrawRoute === "line-segment") {
        handleLineSegClick(e.clientX, e.clientY, rect);
      } else {
        handleDrawStart(e.clientX, e.clientY, rect, e.timeStamp);
        e.currentTarget.setPointerCapture(e.pointerId);
      }
    } else {
      // Pendulum drag / anchor drag logic
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const originX = torusOffsetRef.current.x + TORUS_SIZE / 2 + anchorOffsetRef.current.x;
      const originY = torusOffsetRef.current.y + TORUS_HEIGHT / 2 + anchorOffsetRef.current.y;

      // When overlay visible: allow dragging the anchor pin (works frozen or live)
      if (showPendulumOverlay) {
        const anchorDist = Math.sqrt((mx - originX) ** 2 + (my - originY) ** 2);
        if (anchorDist < 30) {
          isDraggingAnchorRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          return;
        }
      }

      const bobX = originX + pendulums[0].length * Math.sin(anglesRef.current[0]);
      const bobY = originY + pendulums[0].length * Math.cos(anglesRef.current[0]);
      const dist = Math.sqrt((mx - bobX) ** 2 + (my - bobY) ** 2);
      if (dist < 30) {
        setIsDragging(true);
      }
    }
  };

  const flushPendingDrawEvents = (finalPointerSample?: {
    clientX: number; clientY: number; rect: DOMRect; timeStamp: number;
  }) => {
    if (!isDrawingRef.current) {
      pendingEnsoDrawEventsRef.current = [];
      latestDrawEventRef.current = null;
      return;
    }
    if (ensoStrokeRawRef.current !== null) {
      let events = pendingEnsoDrawEventsRef.current;
      pendingEnsoDrawEventsRef.current = [];
      let finalEndpointEvent: typeof finalPointerSample = undefined;
      // With high path smoothing, each pointer sample intentionally trails the
      // cursor. Recursive capture still needs the real endpoint, whether the
      // pointer-up position is already queued or only appears on pointer-up.
      if (finalPointerSample && recursiveEnsoCaptureRef.current !== null) {
        const lastQueued = events.at(-1);
        const sameAsLastQueued = !!lastQueued &&
          lastQueued.clientX === finalPointerSample.clientX &&
          lastQueued.clientY === finalPointerSample.clientY;
        if (sameAsLastQueued) {
          finalEndpointEvent = lastQueued;
        } else {
          finalEndpointEvent = finalPointerSample;
          events = mergeEnsoPointerSamples(events, [finalPointerSample]);
        }
      }
      for (const event of events) {
        handleDrawMove(
          event.clientX, event.clientY, event.rect, event.timeStamp, false,
          event === finalEndpointEvent,
        );
      }
      if (events.length > 0) drawOverlay();
      return;
    }
    const event = latestDrawEventRef.current;
    latestDrawEventRef.current = null;
    if (event) handleDrawMove(event.clientX, event.clientY, event.rect, event.timeStamp);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (recursiveEnsoAnchorDragRef.current) {
      const rect = e.currentTarget.getBoundingClientRect();
      const pointer = pointerToTorus(e.clientX, e.clientY, rect);
      const point = { x: pointer.x, y: pointer.y };
      const which = recursiveEnsoAnchorDragRef.current;
      const next = { ...recursiveEnsoAnchorsRef.current, [which]: point };
      recursiveEnsoAnchorsRef.current = next;
      setRecursiveEnsoAnchors(next);
      updateRecursiveEditingAnchors(next as { a: EnsoAnchor; b: EnsoAnchor });
      return;
    }
    if (recursiveEnsoEnabled && !recursiveEnsoIsCapturing) return;
    // Moon dragging (frozen only)
    if (draggingMoonIdxRef.current !== null) {
      const rect = e.currentTarget.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const newX = Math.max(0, Math.min(TORUS_SIZE - 1, mx - torusOffsetRef.current.x));
      const newY = Math.max(0, Math.min(TORUS_HEIGHT - 1, my - torusOffsetRef.current.y));
      const m = moonsRef.current[draggingMoonIdxRef.current];
      if (m) {
        m.x = newX; m.y = newY;
        m.prevX = newX; m.prevY = newY;
        m.hasPrev = false; // pen lift — no trail segment from old position
      }
      return;
    }
    // Gravity node dragging
    if (isDraggingGravNodeRef.current !== null) {
      const rect = e.currentTarget.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const ni = isDraggingGravNodeRef.current;
      if (gravNodesRef.current[ni]) {
        gravNodesRef.current[ni].x = Math.max(0, Math.min(TORUS_SIZE, mx - torusOffsetRef.current.x));
        gravNodesRef.current[ni].y = Math.max(0, Math.min(TORUS_HEIGHT, my - torusOffsetRef.current.y));
      }
      return;
    }
    if (isDraggingAnchorRef.current) {
      const rect = e.currentTarget.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const centerX = torusOffsetRef.current.x + TORUS_SIZE / 2;
      const centerY = torusOffsetRef.current.y + TORUS_HEIGHT / 2;
      anchorOffsetRef.current = { x: mx - centerX, y: my - centerY };
      return;
    }
    // Distort Draw: skip the drag-distort path when Flow is active and canvas is frozen
    if (distortModeRef.current && !(distortDrawModeRef.current && isFrozen && isDrawingRef.current)) {
      const last = distortLastPosRef.current;
      if (!last) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const dvx = (mx - last.x) * 1.8;
      const dvy = (my - last.y) * 1.8;
      distortLastPosRef.current = { x: mx, y: my };
      const torusOff = torusOffsetRef.current;
      // Keep tine positions up-to-date for continuous pinch/bloat loop — rake-aware
      distortPointerNormRef.current = rakeEnabledRef.current
        ? computeRakeOffsets(last.x, last.y, mx, my, rakeNodesRef.current, rakeSpacingRef.current)
            .map(t => ({ nx: (mx + t.px - torusOff.x) / TORUS_SIZE, ny: (my + t.py - torusOff.y) / TORUS_HEIGHT }))
        : [{ nx: (mx - torusOff.x) / TORUS_SIZE, ny: (my - torusOff.y) / TORUS_HEIGHT }];
      // Rake tines for distort — uses shared helper (collapses to single point when rake disabled)
      const distortTines = rakeEnabledRef.current
        ? computeRakeOffsets(last.x, last.y, mx, my, rakeNodesRef.current, rakeSpacingRef.current)
        : [{ px: 0, py: 0 }];
      for (const tine of distortTines) {
        const tineX = mx + tine.px;
        const tineY = my + tine.py;
        injectVelocity((tineX - torusOff.x) / TORUS_SIZE, (tineY - torusOff.y) / TORUS_HEIGHT, dvx, dvy);
      }
      if (!distortAnimRef.current) {
        distortAnimRef.current = requestAnimationFrame(runDistortLoop);
      }
      return;
    }
    // Smear pointer-move: batched getImageData/putImageData for all rake tines
    if (smearModeRef.current) {
      const last = smearLastPosRef.current;
      if (!last) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const dx = mx - last.x;
      const dy = my - last.y;
      smearLastPosRef.current = { x: mx, y: my };
      const torusOff = torusOffsetRef.current;
      if (rakeEnabledRef.current) {
        // Compute tine offsets then pass them into applySmear — one canvas read/write total
        const rawTines = computeRakeOffsets(last.x, last.y, mx, my, rakeNodesRef.current, rakeSpacingRef.current);
        const tines = rawTines.map(t => ({ px: t.px, py: t.py }));
        applySmearRef.current(mx - torusOff.x, my - torusOff.y, dx, dy, tines);
      } else {
        applySmearRef.current(mx - torusOff.x, my - torusOff.y, dx, dy);
      }
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const manualDrawRoute = getManualDrawRoute(
      recursiveEnsoCaptureRef.current, bezierMode, lineSegMode,
    );
    if (isFrozen && drawMode && manualDrawRoute === "bezier") {
      // Update cursor for live preview; detect drag threshold for handle creation.
      // Raw (unwrapped) coords preserve directional intent for out-of-box clicks.
      // Apply the same period-snapping as handlePointerDown so the preview line
      // and drag handle stay in the same coordinate space as the previous anchor.
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      let rawX = mx - torusOffsetRef.current.x;
      let rawY = my - torusOffsetRef.current.y;

      const prevSnapM = bezierLastAnchorRef.current;
      if (prevSnapM) {
        if ((prevSnapM.x < 0 || prevSnapM.x >= TORUS_SIZE) && rawX >= 0 && rawX < TORUS_SIZE) {
          rawX += Math.round((prevSnapM.x - rawX) / TORUS_SIZE) * TORUS_SIZE;
        }
        if ((prevSnapM.y < 0 || prevSnapM.y >= TORUS_HEIGHT) && rawY >= 0 && rawY < TORUS_HEIGHT) {
          rawY += Math.round((prevSnapM.y - rawY) / TORUS_HEIGHT) * TORUS_HEIGHT;
        }
      }

      bezierCursorPosRef.current = { x: rawX, y: rawY };

      if (bezierDownPosRef.current) {
        const ddx = rawX - bezierDownPosRef.current.x;
        const ddy = rawY - bezierDownPosRef.current.y;
        if (Math.sqrt(ddx * ddx + ddy * ddy) > 8) {
          bezierIsDraggingRef.current = true;
        }
      }
      drawOverlay();
    } else if (isFrozen && (drawMode || distortDrawModeRef.current) && isDrawingRef.current) {
      // Save snapshot on the first actual movement of a freehand stroke.
      // This ensures taps with zero movement (e.g. triple-tap undo gesture)
      // never pollute the undo stack.
      if (!strokeSnapshotSavedRef.current) {
        saveSnapshot();
        strokeSnapshotSavedRef.current = true;
      }
      if (ensoStrokeRawRef.current !== null) {
        const coalesced = e.nativeEvent.getCoalescedEvents?.() ?? [];
        const lastCoalesced = coalesced.at(-1);
        const includesCurrentEvent = lastCoalesced?.timeStamp === e.nativeEvent.timeStamp &&
          lastCoalesced.clientX === e.nativeEvent.clientX &&
          lastCoalesced.clientY === e.nativeEvent.clientY;
        const pointerSamples = coalesced.length === 0
          ? [e.nativeEvent]
          : includesCurrentEvent ? coalesced : [...coalesced, e.nativeEvent];
        const pending = pendingEnsoDrawEventsRef.current;
        const incoming = pointerSamples.map(sample => ({
          clientX: sample.clientX,
          clientY: sample.clientY,
          rect,
          timeStamp: sample.timeStamp,
        }));
        pending.splice(0, pending.length, ...mergeEnsoPointerSamples(pending, incoming));
      } else {
        latestDrawEventRef.current = {
          clientX: e.clientX, clientY: e.clientY, rect, timeStamp: e.timeStamp,
        };
      }
      if (drawRafRef.current === null) {
        drawRafRef.current = requestAnimationFrame(() => {
          drawRafRef.current = null;
          flushPendingDrawEvents();
        });
      }
    } else if (isDragging) {
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const originX = torusOffsetRef.current.x + TORUS_SIZE / 2 + anchorOffsetRef.current.x;
      const originY = torusOffsetRef.current.y + TORUS_HEIGHT / 2 + anchorOffsetRef.current.y;
      const dx = mx - originX;
      const dy = my - originY;
      const newAngle = Math.atan2(dx, dy);
      const oldAngle = anglesRef.current[0];
      anglesRef.current[0] = newAngle;
      velocitiesRef.current[0] = (newAngle - oldAngle) / 0.02;
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    recorderRef.current?.finishStroke();
    const manualDrawRoute = getManualDrawRoute(
      recursiveEnsoCaptureRef.current, bezierMode, lineSegMode,
    );
    if (recursiveEnsoAnchorDragRef.current) {
      recursiveEnsoAnchorDragRef.current = null;
      e.currentTarget.releasePointerCapture(e.pointerId);
      return;
    }
    // Moon drag end
    if (draggingMoonIdxRef.current !== null) {
      draggingMoonIdxRef.current = null;
      e.currentTarget.releasePointerCapture(e.pointerId);
      return;
    }
    // Gravity node drag end
    if (isDraggingGravNodeRef.current !== null) {
      isDraggingGravNodeRef.current = null;
      e.currentTarget.releasePointerCapture(e.pointerId);
      return;
    }
    if (isDraggingAnchorRef.current) {
      isDraggingAnchorRef.current = false;
      e.currentTarget.releasePointerCapture(e.pointerId);
      return;
    }
    if (smearModeRef.current) {
      smearLastPosRef.current = null;
      e.currentTarget.releasePointerCapture(e.pointerId);
      return;
    }
    if (distortModeRef.current) {
      distortLastPosRef.current = null;
      distortIsDownRef.current = false;
      e.currentTarget.releasePointerCapture(e.pointerId);
      return;
    }
    if (isFrozen && (drawMode || distortDrawModeRef.current)) {
      if (manualDrawRoute === "bezier") {
        e.currentTarget.releasePointerCapture(e.pointerId);
        const downPos = bezierDownPosRef.current;
        if (!downPos) return;

        const isDrag = bezierIsDraggingRef.current;
        const cursorPos = bezierCursorPosRef.current || downPos;
        const dragX = isDrag ? cursorPos.x - downPos.x : 0;
        const dragY = isDrag ? cursorPos.y - downPos.y : 0;

        const newAnchor = {
          x: downPos.x,
          y: downPos.y,
          cpIn:  { x: downPos.x - dragX, y: downPos.y - dragY },
          cpOut: { x: downPos.x + dragX, y: downPos.y + dragY },
        };

        // If there's a previous anchor, draw the committed segment now
        const prev = bezierLastAnchorRef.current;
        if (prev) {
          drawBezierSegment(
            prev.x, prev.y, prev.cpOut.x, prev.cpOut.y,
            newAnchor.cpIn.x, newAnchor.cpIn.y,
            newAnchor.x, newAnchor.y
          );
        }

        // Advance state
        bezierLastAnchorRef.current = { x: newAnchor.x, y: newAnchor.y, cpOut: newAnchor.cpOut };
        bezierDownPosRef.current = null;
        bezierIsDraggingRef.current = false;
        drawOverlay();
      } else if (manualDrawRoute !== "line-segment") {
        const rect = e.currentTarget.getBoundingClientRect();
        handleDrawEnd(e.type === "pointerup" ? {
          clientX: e.clientX, clientY: e.clientY, rect, timeStamp: e.timeStamp,
        } : undefined);
        strokeSnapshotSavedRef.current = false;
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      // In lineSegMode, pointer was never captured and nothing to end
    } else {
      setIsDragging(false);
    }
  };


  const handleMoonDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!gravityPenMode) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const offsetX = torusOffsetRef.current.x;
    const offsetY = torusOffsetRef.current.y;
    const moons = moonsRef.current;
    for (let i = 0; i < moons.length; i++) {
      const m = moons[i];
      if (Math.hypot(mx - (offsetX + m.x), my - (offsetY + m.y)) < 22) {
        setSelectedMoonIdx(i);
        setMoonColorPicker({ idx: i, x: e.clientX, y: e.clientY });
        return;
      }
    }
  };

  // ── Frame format switch (square <-> HDTV) ────────────────────────────────
  // Placement policy: the ORIGINAL artwork is re-placed centered and unscaled in the new
  // frame (clipped at the frame edge, never stretched). The full-size original is kept in
  // formatSourceRef and on the Undo stack, so toggling formats back and forth without
  // painting in between re-places the untouched original, not a cropped intermediate.
  const formatSourceRef = useRef<{ original: CanvasSnapshot; placed: Uint8ClampedArray } | null>(null);
  const changeFrameFormat = useCallback((next: FrameFormat) => {
    if (next === frameFormat) return;
    recorderRef.current?.finishStroke();
    const snap = captureSnapshot();
    if (!snap) { setFrameFormat(next); return; }
    undoStackRef.current.push(snap);
    if (undoStackRef.current.length > 10) undoStackRef.current.shift();
    redoStackRef.current = [];
    setCanUndo(true); setCanRedo(false);
    const prior = formatSourceRef.current;
    const untouched = !!prior && prior.placed.length === snap.displayData.length &&
      prior.placed.every((v, i) => v === snap.displayData[i]);
    const source = untouched && prior ? prior.original : snap;
    formatSourceRef.current = { original: source, placed: new Uint8ClampedArray(0) };
    pendingFrameRestoreRef.current = { mode: 'center', snap: source };
    setFrameFormat(next);
  }, [frameFormat, captureSnapshot]);
  useEffect(() => {
    const pending = pendingFrameRestoreRef.current;
    if (!pending) return;
    pendingFrameRestoreRef.current = null;
    const { mode, snap } = pending;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    torusOffsetRef.current = frameOffset(canvas.width, canvas.height, TORUS_SIZE, TORUS_HEIGHT);
    ctx.fillStyle = "#111";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = bgColor;
    if (bgTransparent) ctx.clearRect(torusOffsetRef.current.x, torusOffsetRef.current.y, TORUS_SIZE, TORUS_HEIGHT);
    else ctx.fillRect(torusOffsetRef.current.x, torusOffsetRef.current.y, TORUS_SIZE, TORUS_HEIGHT);
    const exportCanvas = exportCanvasRef.current;
    exportCanvas.width = TORUS_SIZE * exportMultiplier;
    exportCanvas.height = TORUS_HEIGHT * exportMultiplier;
    const exportCtx = exportCanvas.getContext("2d");
    if (exportCtx && !bgTransparent) { exportCtx.fillStyle = bgColor; exportCtx.fillRect(0, 0, exportCanvas.width, exportCanvas.height); }
    exportCanvasSizedRef.current = true;
    const collisionCanvas = collisionCanvasRef.current;
    collisionCanvas.width = TORUS_SIZE; collisionCanvas.height = TORUS_HEIGHT;
    strokeExportOpsRef.current = [];
    // Pixels: exact for Undo/Redo (dims now match), centered + unscaled for a format change.
    paintSnapshotPixels(snap, TORUS_SIZE, TORUS_HEIGHT);
    try {
      if (snap.vector) recorderRef.current?.load(snap.vector);
      // Vector document always ends in the actual frame; exact restore already matches.
      const doc = recorderRef.current?.document;
      if (doc && (doc.width !== TORUS_SIZE || doc.height !== TORUS_HEIGHT)) {
        recorderRef.current?.setFrame(TORUS_SIZE, TORUS_HEIGHT, 'center');
      }
    } catch (err) { setRecordError(err instanceof Error ? err.message : String(err)); }
    rebuildCollisionFromCanvas(TORUS_SIZE, TORUS_HEIGHT);
    resetMotionAfterRestore();
    if (mode === 'center' && formatSourceRef.current) {
      const ox = Math.round(torusOffsetRef.current.x), oy = Math.round(torusOffsetRef.current.y);
      formatSourceRef.current.placed = ctx.getImageData(ox, oy, TORUS_SIZE, TORUS_HEIGHT).data.slice();
    } else {
      formatSourceRef.current = null;
    }
    drawOverlay();
  }, [frameFormat]); // eslint-disable-line react-hooks/exhaustive-deps

  recordFailedRef.current = (message: string) => {
    // Pause instead of throwing inside the animation loop; nothing already recorded is lost.
    frozenRef.current = true; setIsFrozen(true);
    drawingPausedRef.current = true; setDrawingPaused(true);
    setRecordError(`${message} Painting and recording are paused. Save the drawing from Drawing to Conway, then Clear or Undo to continue.`);
  };

  const anchorCanvas = canvasRef.current;
  const anchorCanvasBounds = anchorCanvas?.getBoundingClientRect();
  const markerScale = Math.max(
    anchorCanvas && anchorCanvasBounds?.width ? anchorCanvas.width / anchorCanvasBounds.width : 1,
    anchorCanvas && anchorCanvasBounds?.height ? anchorCanvas.height / anchorCanvasBounds.height : 1,
  );

  return (
    <div
      className="fixed inset-0 bg-black overflow-hidden select-none"
      style={{WebkitTapHighlightColor: "transparent", touchAction: "manipulation"}}
      onPointerDownCapture={(e) => {
        // Capture phase fires before inner canvas handlers.
        // Triple-tap/click on canvas → undo; stopPropagation on the 3rd tap so
        // handlePointerDown never runs and no new stroke is started.
        if (!(e.target instanceof HTMLCanvasElement)) return;
        const dx = e.clientX - tripleTapPosRef.current.x;
        const dy = e.clientY - tripleTapPosRef.current.y;
        if (Math.sqrt(dx * dx + dy * dy) > 50) {
          tripleTapCountRef.current = 0;
          if (tripleTapTimerRef.current) clearTimeout(tripleTapTimerRef.current);
        }
        tripleTapPosRef.current = { x: e.clientX, y: e.clientY };
        tripleTapCountRef.current += 1;
        if (tripleTapTimerRef.current) clearTimeout(tripleTapTimerRef.current);
        tripleTapTimerRef.current = setTimeout(() => { tripleTapCountRef.current = 0; }, 500);
        if (tripleTapCountRef.current >= 3) {
          tripleTapCountRef.current = 0;
          if (tripleTapTimerRef.current) clearTimeout(tripleTapTimerRef.current);
          tripleTapTimerRef.current = null;
          e.stopPropagation(); // prevent canvas handlePointerDown from starting a new stroke
          performUndoGesture();
        }
      }}
    >
      <Link
        href="/"
        onClick={stopAllAudio}
        aria-label="Return to AWL Creative Suite home"
        title="AWL Creative Suite home"
        data-testid="button-awlcs-home"
        className="fixed z-[1000] inline-flex items-center gap-2 rounded-md border border-orange-200/70 bg-orange-500 px-3 py-2 text-sm font-bold text-white shadow-xl transition-colors hover:bg-orange-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        style={{
          top: 'max(8px, env(safe-area-inset-top))',
          left: 'max(8px, env(safe-area-inset-left))',
        }}
      >
        <Home className="h-4 w-4" aria-hidden="true" />
        AWLCS
      </Link>

      {/* Canvas wrapper — both canvases share this div so they stay in sync */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: TORUS_SIZE,
          height: TORUS_HEIGHT,
        }}
      >
        <canvas
          ref={canvasRef}
          className="absolute inset-0"
          style={{ opacity: vectorViewOnly ? 0 : 1 }}
        />

        <canvas
          ref={liveSimplificationCanvasRef}
          className="absolute inset-0"
          aria-hidden="true"
          data-testid="canvas-live-simplification"
          style={{ pointerEvents: "none", zIndex: 4, opacity: vectorViewOnly ? 0 : 1 }}
        />

        <LiveSimplificationOverlay
          previews={liveVectorPreviews}
          width={TORUS_SIZE}
          height={TORUS_HEIGHT}
          offsetX={torusOffsetRef.current.x}
          offsetY={torusOffsetRef.current.y}
          reduction={drawingSettings.tolerance / 20 * 1000}
          showVectorPreview={conwayVectorPenEnabled && !showWorkbench}
          vectorModeBackground={vectorViewOnly ? bgColor : undefined}
          activeStroke={activeVectorStroke}
          editing={conwayVectorPenEnabled && vectorEditMode && !showWorkbench}
          canvasRef={canvasRef}
          onMoveVertex={moveCapturedVectorVertex}
        />

        <canvas
          ref={recursiveEnsoPreviewCanvasRef}
          className="absolute inset-0"
          aria-hidden="true"
          style={{ pointerEvents: "none", zIndex: 14 }}
        />

        <canvas
          ref={endpointJoinPreviewCanvasRef}
          className="absolute inset-0"
          aria-hidden="true"
          style={{ pointerEvents: "none", zIndex: 16 }}
        />

        <canvas
          ref={edgePowderCanvasRef}
          className="absolute inset-0"
          aria-hidden="true"
          style={{ pointerEvents: "none", zIndex: 2 }}
        />

        {railroadView && (
          <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-30 rounded-full px-3 py-1 text-[11px] font-semibold"
            style={{ pointerEvents: "none", background: "rgba(20,17,14,0.82)", color: "#f6e7c8", border: "1px solid #e8b04a" }}
            data-testid="status-railroad-view">
            Railroad view: rails from recorded paths. Raster-only effects stay in Original view.{railroad.isStale ? " Refining..." : ""}
          </div>
        )}
        {/* Railroad view layer: rails from recorded paths, covers the frame; painting bytes untouched. */}
        <canvas
          ref={railroadCanvasRef}
          className="absolute inset-0"
          aria-hidden="true"
          data-testid="canvas-railroad"
          style={{ pointerEvents: "none", zIndex: 3, display: railroadView ? "block" : "none" }}
        />

        {/* Curve Adapt debug polyline overlay — transparent canvas, pointerEvents: none */}
        <canvas
          ref={curveAdaptDebugCanvasRef}
          className="absolute inset-0"
          style={{ display: curveAdaptDebug && stampCurveAdapt && showControls ? "block" : "none", pointerEvents: "none" }}
        />

        {/* Pendulum overlay canvas (separate layer, not exported) - accepts drag/draw events */}
        <canvas 
          ref={overlayCanvasRef} 
          className="absolute inset-0"
          style={{ 
            display: gravityPenMode || bloomEyedropper || showPendulumOverlay || (isFrozen && drawMode) ||
              (isFrozen && bucketMode) || (recursiveEnsoEnabled && !recursiveEnsoIsCapturing && !!recursiveEnsoEditingSlot)
              ? "block" : "none",
            cursor: bloomEyedropper ? "crosshair" : gravityPenMode ? "crosshair" : isFrozen && bucketMode ? "cell" : isFrozen && drawMode ? "crosshair" : isFrozen && showPendulumOverlay ? "move" : isDragging ? "grabbing" : "grab",
            touchAction: gravityPenMode || showPendulumOverlay || (isFrozen && (drawMode || bucketMode)) ||
              (recursiveEnsoEnabled && !recursiveEnsoIsCapturing && !!recursiveEnsoEditingSlot)
              ? "none" : "auto",
            zIndex: 15,
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={(event) => { handlePointerUp(event); scheduleEdgePowderRef.current(); }}
          onPointerLeave={(event) => {
            // Leaving the canvas is not a pen lift. The pointer is captured on
            // pointer-down, so keep the stroke alive until pointer-up/cancel.
            if (!isDrawingRef.current && !recursiveEnsoAnchorDragRef.current) handlePointerUp(event);
            scheduleEdgePowderRef.current();
          }}
          onPointerCancel={(event) => { handlePointerUp(event); scheduleEdgePowderRef.current(); }}
          onDoubleClick={handleMoonDoubleClick}
        />
        {recursiveEnsoEnabled && recursiveEnsoEditingPreview && !recursiveEnsoIsCapturing &&
          recursiveEnsoEditingSlot &&
          recursiveEnsoAnchors.a && recursiveEnsoAnchors.b && (
          createPortal(<svg
            aria-label={`${recursiveEnsoEditor === "basis" ? "Drawing basis" : "Motif slot"} ${recursiveEnsoEditor === "basis" ? recursiveEnsoSelectedBasis : recursiveEnsoSelectedSlot} anchor baseline. Drag A or B to reposition.`}
            style={{
              position: "fixed",
              left: 0,
              top: 0,
              width: `${canvasViewport.width}px`,
              height: `${canvasViewport.height}px`,
              zIndex: 16,
              pointerEvents: "none",
            }}
            viewBox={`0 0 ${canvasViewport.width} ${canvasViewport.height}`}
            preserveAspectRatio="none"
          >
            <line
              x1={torusOffsetRef.current.x + recursiveEnsoAnchors.a.x}
              y1={torusOffsetRef.current.y + recursiveEnsoAnchors.a.y}
              x2={torusOffsetRef.current.x + recursiveEnsoAnchors.b.x}
              y2={torusOffsetRef.current.y + recursiveEnsoAnchors.b.y}
              stroke="#22d3ee"
              strokeOpacity="0.95"
              strokeWidth={3 * markerScale}
              strokeLinecap="round"
            />
            {(["a", "b"] as const).map(which => {
              const anchor = recursiveEnsoAnchors[which];
              if (!anchor) return null;
              const x = torusOffsetRef.current.x + anchor.x;
              const y = torusOffsetRef.current.y + anchor.y;
              return (
                <g key={which}>
                  <circle cx={x} cy={y} r={26 * markerScale} fill="#050505" fillOpacity="0.96"
                    stroke="#ffffff" strokeWidth={(which === "a" ? 5 : 4) * markerScale} />
                  <circle cx={x} cy={y} r={19 * markerScale} fill={which === "a" ? "#be123c" : "#0369a1"}
                    stroke={which === "a" ? "#fda4af" : "#7dd3fc"} strokeWidth={3 * markerScale} />
                  <text x={x} y={y + 7 * markerScale} textAnchor="middle" fill="white" fontSize={18 * markerScale}
                    fontWeight="900" stroke="#111827" strokeWidth={1 * markerScale} paintOrder="stroke">
                    {which.toUpperCase()}
                  </text>
                  <title>Drag anchor {which.toUpperCase()} to reposition</title>
                </g>
              );
            })}
          </svg>, document.body)
        )}

      </div>

      {/* Moon color picker — hidden input triggered on double-click/double-tap of a moon */}
      {moonColorPicker !== null && !videoPreviewMode && (
        <input
          key={moonColorPicker.idx}
          ref={moonColorInputRef}
          type="color"
          defaultValue={moonsRef.current[moonColorPicker.idx]?.color ?? '#ffffff'}
          onChange={e => {
            const m = moonsRef.current[moonColorPicker.idx];
            if (m) m.color = e.target.value;
          }}
          onBlur={() => setMoonColorPicker(null)}
          style={{
            position: 'fixed',
            left: moonColorPicker.x,
            top: moonColorPicker.y,
            width: 1,
            height: 1,
            opacity: 0.01,
            border: 'none',
            padding: 0,
            zIndex: 300,
            cursor: 'pointer',
          }}
        />
      )}

      {/* Draftsman grid overlay — pure CSS, never touches canvas pixels, invisible to export */}
      {showGrid && !videoPreviewMode && (
        <div
          ref={gridOverlayRef}
          className="absolute pointer-events-none"
          style={{
            width: TORUS_SIZE,
            height: TORUS_HEIGHT,
            backgroundImage: [
              `repeating-linear-gradient(to right,  rgba(0,195,210,0.6) 0, rgba(0,195,210,0.6) 1px, transparent 1px, transparent ${TORUS_SIZE / 6}px)`,
              `repeating-linear-gradient(to bottom, rgba(0,195,210,0.6) 0, rgba(0,195,210,0.6) 1px, transparent 1px, transparent ${TORUS_HEIGHT / 6}px)`,
            ].join(', '),
            outline: '1px solid rgba(0,195,210,0.6)',
            zIndex: 8,
          }}
        />
      )}
      
      {/* Hidden file input for image import */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        onChange={handleImageImport}
        className="hidden"
        data-testid="input-image-import"
      />
      
      {/* Pin indicator at center of torus - hidden when pendulum arms are hidden */}
      {showPin && showPendulumOverlay && !videoPreviewMode && (
        <div 
          className="absolute w-3 h-3 bg-white rounded-full pointer-events-none"
          style={{ 
            left: pinX, 
            top: pinY,
            transform: "translate(-50%, -50%)"
          }}
        />
      )}

      {/* Distort parameter hint — pops up center-screen when a distort control changes */}
      {distortHint && !videoPreviewMode && (
        <div
          className="fixed top-4 right-4 z-50 px-5 py-2 rounded-full text-sm font-semibold text-white pointer-events-none select-none"
          style={{ background: "rgba(0,0,0,0.72)", backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)", border: "1px solid rgba(255,255,255,0.18)" }}
        >
          {distortHint}
        </div>
      )}

      {/* Image Stamp Editor Panel */}
      {showImageStampPanel && !videoPreviewMode && (
        <ImageStampPanel
          stampPanelRef={stampPanelRef}
          imageStampEnabled={imageStampEnabled}
          setImageStampEnabled={setImageStampEnabled}
          setShowImageStampPanel={setShowImageStampPanel}
          imageStampSrc={imageStampSrc}
          setImageStampSrc={setImageStampSrc}
          imageStampBgColor={imageStampBgColor}
          setImageStampBgColor={setImageStampBgColor}
          anchorEyedropperRef={anchorEyedropperRef}
          anchorEyedropperActive={anchorEyedropperActive}
          setAnchorEyedropperActive={setAnchorEyedropperActive}
          imageStampBgTolerance={imageStampBgTolerance}
          setImageStampBgTolerance={setImageStampBgTolerance}
          stampCurveAdapt={stampCurveAdapt}
          setStampCurveAdapt={setStampCurveAdapt}
          curveAdaptRdpTol={curveAdaptRdpTol}
          setCurveAdaptRdpTol={setCurveAdaptRdpTol}
          curveAdaptMinSeg={curveAdaptMinSeg}
          setCurveAdaptMinSeg={setCurveAdaptMinSeg}
          curveAdaptMaxSegLen={curveAdaptMaxSegLen}
          setCurveAdaptMaxSegLen={setCurveAdaptMaxSegLen}
          curveAdaptSegLen={curveAdaptSegLen}
          setCurveAdaptSegLen={setCurveAdaptSegLen}
          curveAdaptDebug={curveAdaptDebug}
          setCurveAdaptDebug={setCurveAdaptDebug}
          curveAdaptInSession={curveAdaptInSession}
          setCurveAdaptInSession={setCurveAdaptInSession}
          curveAdaptInSessionRef={curveAdaptInSessionRef}
          curveAdaptSessionSnapshotRef={curveAdaptSessionSnapshotRef}
          curveAdaptCompletedSnapshotRef={curveAdaptCompletedSnapshotRef}
          curveAdaptSessionStrokesRef={curveAdaptSessionStrokesRef}
          curveAdaptCurrentStrokeRef={curveAdaptCurrentStrokeRef}
          curveAdaptPathRef={curveAdaptPathRef}
          curveAdaptArcRef={curveAdaptArcRef}
          curveAdaptSimplifiedRef={curveAdaptSimplifiedRef}
          curveAdaptDebugCanvasRef={curveAdaptDebugCanvasRef}
          restoreSnapshot={restoreSnapshot}
          saveSnapshot={saveSnapshot}
          anchorCanvasRef={anchorCanvasRef}
          imageStampMipmapsRef={imageStampMipmapsRef}
          imageStampAnchorA={imageStampAnchorA}
          setImageStampAnchorA={setImageStampAnchorA}
          imageStampAnchorB={imageStampAnchorB}
          setImageStampAnchorB={setImageStampAnchorB}
          anchorDraggingRef={anchorDraggingRef}
          lineWidth={lineWidth}
        />
      )}

      {/* Draw-mode-off hint — shown when frozen but draw mode is off, so the user knows why drawing isn't working */}
      {isFrozen && !drawMode && !gravityPenMode && !bloomEyedropper && !bucketMode && !showControls && !videoPreviewMode && (
        <div
          className="fixed bottom-16 right-4 z-30 pointer-events-none"
          style={{
            background: "rgba(0,0,0,0.6)",
            backdropFilter: "blur(6px)",
            WebkitBackdropFilter: "blur(6px)",
            border: "1px solid rgba(255,255,255,0.18)",
            borderRadius: "8px",
            padding: "5px 10px",
            color: "rgba(255,200,80,0.9)",
            fontSize: "11px",
            fontFamily: "monospace",
            whiteSpace: "nowrap",
          }}
        >
          Draw Mode is off — enable in settings ↓
        </div>
      )}

      {/* Draw Static Video button — just above the Settings button */}
      {!videoPreviewMode && <button
        className="fixed z-30 w-11 h-11 rounded-full flex items-center justify-center text-white"
        style={{
          bottom: "64px", right: "4px",
          background: showVideoLooper
            ? "rgba(139,92,246,0.45)"
            : (videoRecordProgress ? "rgba(239,68,68,0.45)" : "rgba(0,0,0,0.55)"),
          backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)",
          border: showVideoLooper
            ? "1px solid rgba(139,92,246,0.7)"
            : (videoRecordProgress ? "1px solid rgba(239,68,68,0.7)" : "1px solid rgba(255,255,255,0.15)"),
        }}
        onClick={() => setShowVideoLooper(v => !v)}
        data-testid="button-toggle-video-looper"
        aria-label="Draw Static Video"
        title="Draw Static Video"
      >
        <Video className="w-5 h-5" />
      </button>}

      {/* Toggle controls button — fixed bottom-right, guaranteed outside the 600px torus area */}
      {!videoPreviewMode && <button
        className="fixed bottom-4 right-4 z-30 w-11 h-11 rounded-full flex items-center justify-center text-white"
        style={{ background: "rgba(0,0,0,0.55)", backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)", border: "1px solid rgba(255,255,255,0.15)" }}
        onClick={() => {
          const next = !showControls;
          setShowControls(next);
          if (!next) setShowImageStampPanel(false);
        }}
        data-testid="button-toggle-controls"
        aria-label={showControls ? "Hide controls" : "Show controls"}
      >
        <Settings className="w-5 h-5" />
      </button>}

      {/* Video preview mode — stop/exit pill (shown instead of all normal UI) */}
      {videoPreviewMode && (
        <button
          onClick={isLivePreview ? stopLivePreview : exitVideoPreview}
          data-testid="btn-exit-video-preview"
          style={{
            position: 'fixed',
            bottom: '18px',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 60,
            background: isLivePreview ? 'rgba(239,68,68,0.35)' : 'rgba(0,0,0,0.55)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            border: isLivePreview ? '1px solid rgba(239,68,68,0.6)' : '1px solid rgba(255,255,255,0.22)',
            borderRadius: '999px',
            color: '#e2e8f0',
            fontFamily: 'monospace',
            fontSize: '12px',
            padding: '6px 18px',
            cursor: 'pointer',
            letterSpacing: '0.04em',
          }}
        >
          {isLivePreview ? 'Stop Preview' : 'Exit Preview'}
        </button>
      )}

      {/* Video Looper Panel */}
      {showVideoLooper && !videoPreviewMode && (
        <VideoLooperPanel
          onStartRecord={(recipe) => { setVideoReadyBlob(null); startVideoRecord(recipe); }}
          onStopRecord={stopVideoRecord}
          onClose={() => setShowVideoLooper(false)}
          progress={videoRecordProgress}
          readyVideo={videoReadyBlob}
          onClearReadyVideo={() => setVideoReadyBlob(null)}
          onStartLivePreview={startLivePreview}
          videoMaximise={videoMaximise}
          onToggleMaximise={() => setVideoMaximise(v => !v)}
        />
      )}

      {!videoPreviewMode && (
        <KolamPanel
          edgePowderEnabled={edgePowderEnabled}
          setEdgePowderEnabled={setEdgePowderEnabled}
          onOpenChange={setKolamActive}
          onWidthStyleChange={(change) => {
            if (change.method) {
              setVelocityWidth(change.method === "curve");
              setJitterSize(change.method === "jitter");
            }
            if (change.lineWidth !== undefined) {
              setLineWidth(change.lineWidth);
              setLineWidthText(String(change.lineWidth));
            }
            if (change.min !== undefined) {
              setVelocityWidthMin(change.min);
              setVelocityWidthMinText(String(change.min));
            }
            if (change.max !== undefined) {
              setVelocityWidthMax(change.max);
              setVelocityWidthMaxText(String(change.max));
            }
          }}
          onDraw={drawKolamPattern}
          appLineWidth={lineWidth}
          style={{
            lineWidth,
            alternatingColors,
            alternatePixels,
            grColorEnabled,
            grColorScale,
            dashEnabled,
            dashGREnabled,
            dashOnLength,
            dashOffLength,
            jitterSize,
            jitterSizeMin,
            jitterSizeMax,
            jitterDistance,
            jitterDistanceMin,
            jitterDistanceMax,
            speedBrightness,
            velocityWidth,
            velocityWidthMin,
            velocityWidthMax,
            velocityWidthReverse,
            brushShape,
            stampSpacing,
            rotateToPath,
            showArrows,
            arrowSpacing,
            arrowSize,
          }}
        />
      )}

      {/* Control Panel */}
      {showControls && !videoPreviewMode && (
        <ControlPanel
          kolamActive={kolamActive}
          TORUS_SIZE={TORUS_SIZE} TORUS_HEIGHT={TORUS_HEIGHT}
          frameFormat={frameFormat} onFrameFormat={changeFrameFormat}
          exportJpeg95={exportJpeg95}
          simplify={{
            tolerance: drawingSettings.tolerance,
            setTolerance: (v: number) => setDrawingSettings(prev => ({ ...prev, tolerance: v })),
            vectorPenEnabled: conwayVectorPenEnabled,
            setVectorPenEnabled: (enabled: boolean) => {
              setConwayVectorPenEnabled(enabled);
              if (!enabled) setVectorEditMode(false);
            },
            editDots: vectorEditMode,
            setEditDots: setVectorEditMode,
            openWorkbench: () => { setWorkbenchInitialMode('ltcc'); setWorkbenchAutoOpen(false); setShowWorkbench(true); },
          }}
          railroad={{
            on: railroadView,
            setOn: (on: boolean) => {
              setRailroadView(on);
              // First Conway export should match the visible rails; Lines stays selectable afterward.
              if (on) setDrawingSettings(prev => prev.interpretation === 'ribbons' ? prev : { ...prev, interpretation: 'ribbons' });
            },
            ribbon: drawingSettings.ribbon, setRibbon: setRailRibbon,
            lineWidth: railLineWidth, setLineWidth: setRailLineWidth,
            status: railroad.status, refining: railroad.isStale,
          }}
          addPendulum={addPendulum}
          alternatePixels={alternatePixels}
          alternatePixelsText={alternatePixelsText}
          alternatingColors={alternatingColors}
          anchorOffsetRef={anchorOffsetRef}
          antiAliasing={antiAliasing}
          applyBloom={applyBloom}
          applyBlurFilter={applyBlurFilter}
          applyContrastFilter={applyContrastFilter}
          applyInvertFilter={applyInvertFilter}
          applyNoiseFilter={applyNoiseFilter}
          applySelectiveBlur={applySelectiveBlur}
          penumbraSourceSize={penumbraSourceSize} setPenumbraSourceSize={setPenumbraSourceSize}
          penumbraDistance={penumbraDistance} setPenumbraDistance={setPenumbraDistance}
          applyPenumbraFilter={applyPenumbraFilter}
          canvasTexWaveShape={canvasTexWaveShape} setCanvasTexWaveShape={setCanvasTexWaveShape}
          canvasTexStripeWidth={canvasTexStripeWidth} setCanvasTexStripeWidth={setCanvasTexStripeWidth}
          canvasTexWaveFreq={canvasTexWaveFreq} setCanvasTexWaveFreq={setCanvasTexWaveFreq}
          canvasTexWaveAmplitude={canvasTexWaveAmplitude} setCanvasTexWaveAmplitude={setCanvasTexWaveAmplitude}
          canvasTexAngle={canvasTexAngle} setCanvasTexAngle={setCanvasTexAngle}
          canvasTexFiberFreq={canvasTexFiberFreq} setCanvasTexFiberFreq={setCanvasTexFiberFreq}
          canvasTexFiberStrength={canvasTexFiberStrength} setCanvasTexFiberStrength={setCanvasTexFiberStrength}
          canvasTexPhiScale={canvasTexPhiScale} setCanvasTexPhiScale={setCanvasTexPhiScale}
          canvasTexPhiDensity={canvasTexPhiDensity} setCanvasTexPhiDensity={setCanvasTexPhiDensity}
          canvasTexWhiteSpeckles={canvasTexWhiteSpeckles} setCanvasTexWhiteSpeckles={setCanvasTexWhiteSpeckles}
          canvasTexBlackSpeckles={canvasTexBlackSpeckles} setCanvasTexBlackSpeckles={setCanvasTexBlackSpeckles}
          canvasTexSpeckleSize={canvasTexSpeckleSize} setCanvasTexSpeckleSize={setCanvasTexSpeckleSize}
          canvasTexBandContrast={canvasTexBandContrast} setCanvasTexBandContrast={setCanvasTexBandContrast}
          canvasTexOpacity={canvasTexOpacity} setCanvasTexOpacity={setCanvasTexOpacity}
          applyCanvasTexture={applyCanvasTexture}
          arcEndDeg={arcEndDeg}
          arcEndText={arcEndText}
          arcMode={arcMode}
          arcStartDeg={arcStartDeg}
          arcStartText={arcStartText}
          arrowSize={arrowSize}
          arrowSizeText={arrowSizeText}
          arrowSpacing={arrowSpacing}
          arrowSpacingText={arrowSpacingText}
          bezierDownPosRef={bezierDownPosRef}
          bezierLastAnchorRef={bezierLastAnchorRef}
          bezierMode={bezierMode}
          bgColor={bgColor}
          bgTransparent={bgTransparent}
          blendMode={blendMode}
          bloomColor={bloomColor}
          bloomEyedropper={bloomEyedropper}
          bloomEyedropperRef={bloomEyedropperRef}
          bloomStr={bloomStr}
          bloomTol={bloomTol}
          brightnessOffset={brightnessOffset}
          brushShape={brushShape}
          ensoBrushEnabled={ensoBrushEnabled}
          setEnsoBrushEnabled={setEnsoBrushEnabled}
          recursiveEnsoEnabled={recursiveEnsoEnabled}
          recursiveEnsoRenderMode={recursiveEnsoRenderMode}
          recursiveEnsoBatch={{
            busy: recursiveEnsoBusy, progress: recursiveEnsoProgress, detail: recursiveEnsoDetail, budget: recursiveEnsoBudget,
            widthPercent: recursiveEnsoWidthPercent, setWidthPercent: setRecursiveEnsoWidthPercent,
            opacityPercent: recursiveEnsoOpacityPercent, setOpacityPercent: setRecursiveEnsoOpacityPercent,
            universalBlendMode: recursiveEnsoBlendMode, setUniversalBlendMode: setRecursiveEnsoBlendMode,
            setDetail: setRecursiveEnsoDetail, setBudget: setRecursiveEnsoBudget,
            cancel: () => { recursiveEnsoJobRef.current?.controller.abort(); },
            attempt: () => {
              const detail = recursiveEnsoDetail === "super" ? "super" : "strong";
              const budget = Math.max(12000, recursiveEnsoBudget);
              setRecursiveEnsoDetail(detail); setRecursiveEnsoBudget(budget); setRecursiveEnsoRenderMode("line");
              void generateRecursiveEnsoLevel(true, { detail, budget, mode: "line" });
            },
          }}
          setRecursiveEnsoRenderMode={setRecursiveEnsoRenderMode}
          setRecursiveEnsoEnabled={(enabled) => {
            setRecursiveEnsoEnabled(enabled);
            if (!enabled) {
              recursiveEnsoCaptureRef.current = null;
              setRecursiveEnsoIsCapturing(false);
              ensoStrokeRawRef.current = null;
              ensoStrokeConfigRef.current = null;
              ensoStrokeStartRef.current = null;
              isDrawingRef.current = false;
              recursiveEnsoPickRef.current = null;
              setRecursiveEnsoPick(null);
              setRecursiveEnsoStatus("Off");
            }
          }}
          recursiveEnsoStatus={recursiveEnsoStatus}
          recursiveEnsoIsCapturing={recursiveEnsoIsCapturing}
          recursiveEnsoTarget={recursiveEnsoTarget}
          recursiveEnsoUseRememberedSequence={recursiveEnsoUseRememberedSequence}
          setRecursiveEnsoUseRememberedSequence={setRecursiveEnsoUseRememberedSequence}
          setRecursiveEnsoTarget={(nextTarget) => {
            const target = typeof nextTarget === "function"
              ? nextTarget(recursiveEnsoTarget)
              : nextTarget;
            setRecursiveEnsoTarget(target);
            setRecursiveEnsoEditor(target === "guide" ? "basis" : "motif");
            recursiveEnsoRenderedRef.current = false;
            setRecursiveEnsoEditingPreview(true);
          }}
          recursiveEnsoLevel={recursiveEnsoLevel}
          recursiveEnsoError={recursiveEnsoError}
          recursiveEnsoAnchors={recursiveEnsoAnchors}
          recursiveEnsoMotifCount={recursiveEnsoMotif.length}
          recursiveEnsoGuideCount={recursiveEnsoGuide.length}
          recursiveEnsoSlots={recursiveEnsoSlots}
          recursiveEnsoSelectedSlot={recursiveEnsoSelectedSlot}
          recursiveEnsoBasisSlots={recursiveEnsoBasisSlots}
          recursiveEnsoSelectedBasis={recursiveEnsoSelectedBasis}
          recursiveEnsoEditor={recursiveEnsoEditor}
          selectRecursiveBasisSlot={selectRecursiveBasisSlot}
          deleteRecursiveBasisSlot={deleteRecursiveBasisSlot}
          selectRecursiveSlot={selectRecursiveSlot}
          deleteRecursiveSlot={deleteRecursiveSlot}
          recursiveEnsoSequenceDraft={recursiveEnsoSequenceDraft}
          setRecursiveEnsoSequenceDraft={setRecursiveEnsoSequenceDraft}
          rememberRecursiveSequence={rememberRecursiveSequence}
          clearRecursiveSequence={clearRecursiveSequence}
          recursiveEnsoVisibleLevels={recursiveEnsoVisibleLevels}
          setRecursiveEnsoVisibleLevels={setRecursiveEnsoVisibleLevels}
          recursiveEnsoLevelTints={recursiveEnsoLevelTints}
          setRecursiveEnsoLevelTints={setRecursiveEnsoLevelTints}
          recursiveEnsoLevelMix={recursiveEnsoLevelMix}
          setRecursiveEnsoLevelMix={setRecursiveEnsoLevelMix}
          startRecursiveMotif={startRecursiveMotif}
          stopRecursiveCapture={stopRecursiveCapture}
          startRecursiveGuide={startRecursiveGuide}
          clearRecursiveMotif={clearRecursiveMotif}
          pickRecursiveAnchor={pickRecursiveAnchor}
          generateRecursiveEnsoLevel={() => generateRecursiveEnsoLevel()}
          ensoTrailBrushEnabled={ensoTrailBrushEnabled}
          ensoGravityBrushEnabled={ensoGravityBrushEnabled}
          setEnsoGravityBrushEnabled={(enabled) => { saveSnapshot(); setEnsoGravityBrushEnabled(enabled); }}
          setEnsoTrailBrushEnabled={(enabled) => { saveSnapshot(); setEnsoTrailBrushEnabled(enabled); }}
          ensoVelocityResponse={ensoVelocityResponse}
          setEnsoVelocityResponse={setEnsoVelocityResponse}
          ensoVelocitySensitive={ensoVelocitySensitive}
          setEnsoVelocitySensitive={setEnsoVelocitySensitive}
          ensoDryBrush={ensoDryBrush}
          setEnsoDryBrush={setEnsoDryBrush}
          ensoBristleSpread={ensoBristleSpread}
          setEnsoBristleSpread={setEnsoBristleSpread}
          ensoBristleDiameter={ensoBristleDiameter}
          setEnsoBristleDiameter={setEnsoBristleDiameter}
          ensoOuterBristlesThin={ensoOuterBristlesThin}
          setEnsoOuterBristlesThin={setEnsoOuterBristlesThin}
          ensoBristleCount={ensoBristleCount}
          setEnsoBristleCount={setEnsoBristleCount}
          ensoBristleOpacityVariation={ensoBristleOpacityVariation}
          setEnsoBristleOpacityVariation={setEnsoBristleOpacityVariation}
          ensoPalette={ensoPalette}
          setEnsoPalette={setEnsoPalette}
          ensoSecondaryColor={ensoSecondaryColor}
          setEnsoSecondaryColor={setEnsoSecondaryColor}
          ensoInkDepletion={ensoInkDepletion}
          setEnsoInkDepletion={setEnsoInkDepletion}
          ensoOpacityFade={ensoOpacityFade}
          setEnsoOpacityFade={setEnsoOpacityFade}
          bucketFillColor={bucketFillColor}
          bucketFillMode={bucketFillMode}
          bucketMode={bucketMode}
          bucketTolerance={bucketTolerance}
          canRedo={canRedo}
          canUndo={canUndo}
          clearCanvas={clearCanvas}
          collisionDistance={collisionDistance}
          collisionDistanceText={collisionDistanceText}
          collisionLayerMode={collisionLayerMode}
          colorGradation={colorGradation}
          commitHsl={commitHsl}
          commitLuminance={commitLuminance}
          connectTrails={connectTrails}
          contrastMidpoint={contrastMidpoint}
          contrastStrength={contrastStrength}
          coupledPhysics={coupledPhysics}
          customAngle1={customAngle1}
          customAngle1Enabled={customAngle1Enabled}
          customAngle1Text={customAngle1Text}
          customAngle2={customAngle2}
          customAngle2Enabled={customAngle2Enabled}
          customAngle2Text={customAngle2Text}
          customAngle3={customAngle3}
          customAngle3Enabled={customAngle3Enabled}
          customAngle3Text={customAngle3Text}
          dashEnabled={dashEnabled}
          dashGREnabled={dashGREnabled}
          dashOffLength={dashOffLength}
          dashOffLengthText={dashOffLengthText}
          dashOnLength={dashOnLength}
          dashOnLengthText={dashOnLengthText}
          distortDecay={distortDecay}
          distortDecayRef={distortDecayRef}
          distortMethod={distortMethod}
          setDistortMethod={(m) => { setDistortMethod(m); distortMethodRef.current = m; }}
          distortGridSize={distortGridSize}
          setDistortGridSize={setDistortGridSize}
          distortRadius={distortRadius}
          setDistortRadius={setDistortRadius}
          distortDrawMode={distortDrawMode}
          setDistortDrawMode={setDistortDrawMode}
          distortDrawInk={distortDrawInk}
          setDistortDrawInk={setDistortDrawInk}
          distortLockAlpha={distortLockAlpha}
          setDistortLockAlpha={setDistortLockAlpha}
          distortMode={distortMode}
          distortOpacity={distortOpacity}
          distortOpacityRef={distortOpacityRef}
          distortSpeed={distortSpeed}
          distortSpeedRef={distortSpeedRef}
          distortVortex={distortVortex}
          distortVortexRef={distortVortexRef}
          draw={draw}
          drawMode={drawMode}
          drawOnTop={drawOnTop}
          drawingPaused={drawingPaused}
          enabledAngles={enabledAngles}
          exportMultiplier={exportMultiplier}
          exportTexture={exportTexture}
          pendingShareFile={pendingShareFile}
          exportShareStatus={exportShareStatus}
          retryExportShare={retryExportShare}
          edgePowderEnabled={edgePowderEnabled}
          setEdgePowderEnabled={setEdgePowderEnabled}
          edgePowderWidth={edgePowderWidth}
          setEdgePowderWidth={setEdgePowderWidth}
          edgePowderDensity={edgePowderDensity}
          setEdgePowderDensity={setEdgePowderDensity}
          edgePowderScatter={edgePowderScatter}
          setEdgePowderScatter={setEdgePowderScatter}
          edgePowderSoftness={edgePowderSoftness}
          setEdgePowderSoftness={setEdgePowderSoftness}
          edgePowderOrganic={edgePowderOrganic}
          setEdgePowderOrganic={setEdgePowderOrganic}
          reapplyEdgePowder={refreshEdgePowder}
          fadeFactor={fadeFactor}
          fineOpacity={fineOpacity}
          fineOpacityDelayRef={fineOpacityDelayRef}
          fineOpacityIntervalRef={fineOpacityIntervalRef}
          globalColor={globalColor}
          globalColorActive={globalColorActive}
          globalColorActiveRef={globalColorActiveRef}
          globalColorRef={globalColorRef}
          globalMoonMassActive={globalMoonMassActive}
          globalMoonMassActiveRef={globalMoonMassActiveRef}
          globalMoonMassText={globalMoonMassText}
          globalMoonMassValue={globalMoonMassValue}
          globalMoonMassValueRef={globalMoonMassValueRef}
          goldenBranchAngle={goldenBranchAngle}
          goldenBranchAngleText={goldenBranchAngleText}
          goldenBranchAngleVariance={goldenBranchAngleVariance}
          goldenBranchEnabled={goldenBranchEnabled}
          goldenBranchLengthMode={goldenBranchLengthMode}
          goldenBranchPlacement={goldenBranchPlacement}
          grColorEnabled={grColorEnabled}
          grColorScale={grColorScale}
          grColorScaleText={grColorScaleText}
          grColorSpread={grColorSpread}
          gradationColorA={gradationColorA}
          gradationColorB={gradationColorB}
          gradationDistance={gradationDistance}
          gradationDistanceText={gradationDistanceText}
          gravEccentricity={gravEccentricity}
          gravG={gravG}
          gravMaxSpeed={gravMaxSpeed}
          gravMinDist={gravMinDist}
          gravMoonMassLog={gravMoonMassLog}
          gravMoonMassLogRef={gravMoonMassLogRef}
          gravNodes={gravNodes}
          gravNodesRef={gravNodesRef}
          gravity={gravity}
          gravityPenMode={gravityPenMode}
          handleHslSliderChange={handleHslSliderChange}
          handleLumCheckboxChange={handleLumCheckboxChange}
          handleLumSliderChange={handleLumSliderChange}
          hslHue={hslHue}
          hslLightness={hslLightness}
          hslPreviewActive={hslPreviewActive}
          hslSaturation={hslSaturation}
          imageStampEnabled={imageStampEnabled}
          imageStampSrc={imageStampSrc}
          importResMult={importResMult}
          initAndImport={initAndImport}
          isAutoDrawing={isAutoDrawing}
          isFrozen={isFrozen}
          isRecording={isRecording}
          jitterDistance={jitterDistance}
          jitterDistanceMax={jitterDistanceMax}
          jitterDistanceMaxText={jitterDistanceMaxText}
          jitterDistanceMin={jitterDistanceMin}
          jitterDistanceMinText={jitterDistanceMinText}
          jitterSize={jitterSize}
          jitterSizeMax={jitterSizeMax}
          jitterSizeMaxText={jitterSizeMaxText}
          jitterSizeMin={jitterSizeMin}
          jitterSizeMinText={jitterSizeMinText}
          lineCap={lineCap}
          lineOpacity={lineOpacity}
          lineSegLastPointRef={lineSegLastPointRef}
          lineSegMode={lineSegMode}
          lineWidth={lineWidth}
          lineWidthText={lineWidthText}
          lumAmplitude={lumAmplitude}
          lumBase={lumBase}
          lumFrequency={lumFrequency}
          lumKernelSize={lumKernelSize}
          lumPhase={lumPhase}
          lumPreviewActive={lumPreviewActive}
          lumUseConvolution={lumUseConvolution}
          maxSegmentLength={maxSegmentLength}
          minSegmentLength={minSegmentLength}
          moonCount={moonCount}
          moonsRef={moonsRef}
          nextNodeIdRef={nextNodeIdRef}
          noiseClumping={noiseClumping}
          noiseFrequencyVariation={noiseFrequencyVariation}
          noiseOpacity={noiseOpacity}
          noisePercentage={noisePercentage}
          noisePixelSize={noisePixelSize}
          noiseZPrahaEnabled={noiseZPrahaEnabled}
          noiseZPrahaTrigger={noiseZPrahaTrigger}
          pathSmoothing={pathSmoothing}
          pendulums={pendulums}
          performRedo={performRedo}
          performUndo={performUndo}
          permanentTrail={permanentTrail}
          perpendicular={perpendicular}
          perpendicular2={perpendicular2}
          rakeEnabled={rakeEnabled}
          rakeEnabledRef={rakeEnabledRef}
          rakeNodes={rakeNodes}
          rakeNodesRef={rakeNodesRef}
          rakeSpacing={rakeSpacing}
          rakeSpacingRef={rakeSpacingRef}
          smearMode={smearMode}
          setSmearMode={setSmearMode}
          smearBgMix={smearBgMix}
          setSmearBgMix={setSmearBgMix}
          smearWiggle={smearWiggle}
          setSmearWiggle={setSmearWiggle}
          smearLength={smearLength}
          setSmearLength={setSmearLength}
          randomTrailColor={randomTrailColor}
          recordingTime={recordingTime}
          removePendulum={removePendulum}
          resetHsl={resetHsl}
          resetLuminance={resetLuminance}
          rotateToPath={rotateToPath}
          runGoldenBranch={runGoldenBranch}
          saveSnapshot={saveSnapshot}
          selectBlurGlow={selectBlurGlow}
          selectBlurHighlights={selectBlurHighlights}
          selectBlurMids={selectBlurMids}
          selectBlurRadius={selectBlurRadius}
          selectBlurShadows={selectBlurShadows}
          selectBlurSharp={selectBlurSharp}
          selectBlurTolerance={selectBlurTolerance}
          selectedMoonIdx={selectedMoonIdx}
          selectedMoonMass={selectedMoonMass}
          selectedMoonMassText={selectedMoonMassText}
          selectedNodeIdx={selectedNodeIdx}
          selectedNodeIdxRef={selectedNodeIdxRef}
          selectedNodeMassText={selectedNodeMassText}
          setAlternatePixels={setAlternatePixels}
          setAlternatePixelsText={setAlternatePixelsText}
          setAlternatingColors={setAlternatingColors}
          setAntiAliasing={setAntiAliasing}
          setArcEndDeg={setArcEndDeg}
          setArcEndText={setArcEndText}
          setArcMode={setArcMode}
          setArcStartDeg={setArcStartDeg}
          setArcStartText={setArcStartText}
          setArrowSize={setArrowSize}
          setArrowSizeText={setArrowSizeText}
          setArrowSpacing={setArrowSpacing}
          setArrowSpacingText={setArrowSpacingText}
          setBezierMode={setBezierMode}
          setBgColor={setBgColor}
          setBgTransparent={setBgTransparent}
          setBlendMode={setBlendMode}
          setBloomColor={setBloomColor}
          setBloomEyedropper={setBloomEyedropper}
          setBloomStr={setBloomStr}
          setBloomTol={setBloomTol}
          setBrightnessOffset={setBrightnessOffset}
          setBrushShape={setBrushShape}
          setBucketFillColor={setBucketFillColor}
          setBucketFillMode={setBucketFillMode}
          setBucketMode={setBucketMode}
          setBucketTolerance={setBucketTolerance}
          setCollisionDistance={setCollisionDistance}
          setCollisionDistanceText={setCollisionDistanceText}
          setColorGradation={setColorGradation}
          setConnectTrails={setConnectTrails}
          setContrastMidpoint={setContrastMidpoint}
          setContrastStrength={setContrastStrength}
          setCoupledPhysics={setCoupledPhysics}
          setCustomAngle1={setCustomAngle1}
          setCustomAngle1Enabled={setCustomAngle1Enabled}
          setCustomAngle1Text={setCustomAngle1Text}
          setCustomAngle2={setCustomAngle2}
          setCustomAngle2Enabled={setCustomAngle2Enabled}
          setCustomAngle2Text={setCustomAngle2Text}
          setCustomAngle3={setCustomAngle3}
          setCustomAngle3Enabled={setCustomAngle3Enabled}
          setCustomAngle3Text={setCustomAngle3Text}
          setDashEnabled={setDashEnabled}
          setDashGREnabled={setDashGREnabled}
          setDashOffLength={setDashOffLength}
          setDashOffLengthText={setDashOffLengthText}
          setDashOnLength={setDashOnLength}
          setDashOnLengthText={setDashOnLengthText}
          setDistortDecay={setDistortDecay}
          setDistortOpacity={setDistortOpacity}
          setDistortSpeed={setDistortSpeed}
          setDistortVortex={setDistortVortex}
          setDrawMode={setDrawMode}
          setDrawingPaused={setDrawingPaused}
          setEnabledAngles={setEnabledAngles}
          setExportMultiplier={setExportMultiplier}
          setFadeFactor={setFadeFactor}
          setFineOpacity={setFineOpacity}
          setGlobalColor={setGlobalColor}
          setGlobalColorActive={setGlobalColorActive}
          setGlobalMoonMassActive={setGlobalMoonMassActive}
          setGlobalMoonMassText={setGlobalMoonMassText}
          setGlobalMoonMassValue={setGlobalMoonMassValue}
          setGoldenBranchAngle={setGoldenBranchAngle}
          setGoldenBranchAngleText={setGoldenBranchAngleText}
          setGoldenBranchAngleVariance={setGoldenBranchAngleVariance}
          setGoldenBranchEnabled={setGoldenBranchEnabled}
          setGoldenBranchLengthMode={setGoldenBranchLengthMode}
          setGoldenBranchPlacement={setGoldenBranchPlacement}
          setGrColorEnabled={setGrColorEnabled}
          setGrColorScale={setGrColorScale}
          setGrColorScaleText={setGrColorScaleText}
          setGrColorSpread={setGrColorSpread}
          setGradationColorA={setGradationColorA}
          setGradationColorB={setGradationColorB}
          setGradationDistance={setGradationDistance}
          setGradationDistanceText={setGradationDistanceText}
          setGravEccentricity={setGravEccentricity}
          setGravG={setGravG}
          setGravMaxSpeed={setGravMaxSpeed}
          setGravMinDist={setGravMinDist}
          setGravMoonMassLog={setGravMoonMassLog}
          setGravNodes={setGravNodes}
          setGravity={setGravity}
          setGravityPenMode={setGravityPenMode}
          setHslHue={setHslHue}
          setHslLightness={setHslLightness}
          setHslSaturation={setHslSaturation}
          setImageStampEnabled={setImageStampEnabled}
          setImportResMult={setImportResMult}
          setIsFrozen={setIsFrozen}
          setJitterDistance={setJitterDistance}
          setJitterDistanceMax={setJitterDistanceMax}
          setJitterDistanceMaxText={setJitterDistanceMaxText}
          setJitterDistanceMin={setJitterDistanceMin}
          setJitterDistanceMinText={setJitterDistanceMinText}
          setJitterSize={setJitterSize}
          setJitterSizeMax={setJitterSizeMax}
          setJitterSizeMaxText={setJitterSizeMaxText}
          setJitterSizeMin={setJitterSizeMin}
          setJitterSizeMinText={setJitterSizeMinText}
          setLineCap={setLineCap}
          setLineOpacity={setLineOpacity}
          setLineSegMode={setLineSegMode}
          setLineWidth={setLineWidth}
          setLineWidthText={setLineWidthText}
          setLumAmplitude={setLumAmplitude}
          setLumBase={setLumBase}
          setLumFrequency={setLumFrequency}
          setLumKernelSize={setLumKernelSize}
          setLumPhase={setLumPhase}
          setLumUseConvolution={setLumUseConvolution}
          setMaxSegmentLength={setMaxSegmentLength}
          setMinSegmentLength={setMinSegmentLength}
          setMoonCount={setMoonCount}
          setNoiseClumping={setNoiseClumping}
          setNoiseFrequencyVariation={setNoiseFrequencyVariation}
          setNoiseOpacity={setNoiseOpacity}
          setNoisePercentage={setNoisePercentage}
          setNoisePixelSize={setNoisePixelSize}
          setNoiseZPrahaEnabled={setNoiseZPrahaEnabled}
          setNoiseZPrahaTrigger={setNoiseZPrahaTrigger}
          setPathSmoothing={setPathSmoothing}
          setPermanentTrail={setPermanentTrail}
          setPerpendicular={setPerpendicular}
          setPerpendicular2={setPerpendicular2}
          setRakeEnabled={setRakeEnabled}
          setRakeNodes={setRakeNodes}
          setRakeSpacing={setRakeSpacing}
          setRandomTrailColor={setRandomTrailColor}
          setRotateToPath={setRotateToPath}
          setSelectBlurGlow={setSelectBlurGlow}
          setSelectBlurHighlights={setSelectBlurHighlights}
          setSelectBlurMids={setSelectBlurMids}
          setSelectBlurRadius={setSelectBlurRadius}
          setSelectBlurShadows={setSelectBlurShadows}
          setSelectBlurSharp={setSelectBlurSharp}
          setSelectBlurTolerance={setSelectBlurTolerance}
          setSelectedMoonIdx={setSelectedMoonIdx}
          setSelectedMoonMass={setSelectedMoonMass}
          setSelectedMoonMassText={setSelectedMoonMassText}
          setSelectedNodeIdx={setSelectedNodeIdx}
          setSelectedNodeMassText={setSelectedNodeMassText}
          setShowArrows={setShowArrows}
          setShowContrastControls={setShowContrastControls}
          setShowGrid={setShowGrid}
          setShowImageStampPanel={setShowImageStampPanel}
          setShowPendulumOverlay={setShowPendulumOverlay}
          setShowPin={setShowPin}
          setSpeed={setSpeed}
          setSpeedBrightness={setSpeedBrightness}
          setStampSpacing={setStampSpacing}
          setStampSpacingText={setStampSpacingText}
          setTertiaryColors={setTertiaryColors}
          setTertiaryDegrees={setTertiaryDegrees}
          setTertiaryDegreesText={setTertiaryDegreesText}
          setUseCollision={setUseCollision}
          setVelocityWidth={setVelocityWidth}
          setVelocityWidthMax={setVelocityWidthMax}
          setVelocityWidthMaxText={setVelocityWidthMaxText}
          setVelocityWidthMin={setVelocityWidthMin}
          setVelocityWidthMinText={setVelocityWidthMinText}
          setVelocityWidthReverse={setVelocityWidthReverse}
          showArrows={showArrows}
          showContrastControls={showContrastControls}
          showControls={showControls}
          showDistortHint={showDistortHint}
          showGrid={showGrid}
          showPendulumOverlay={showPendulumOverlay}
          showPin={showPin}
          speed={speed}
          speedBrightness={speedBrightness}
          speedRangeRef={speedRangeRef}
          stampButtonRef={stampButtonRef}
          stampSpacing={stampSpacing}
          stampSpacingText={stampSpacingText}
          startAutoDrawing={startAutoDrawing}
          startVideoRecording={startVideoRecording}
          step={step}
          stopAutoDrawing={stopAutoDrawing}
          stopVideoRecording={stopVideoRecording}
          tertiaryColors={tertiaryColors}
          tertiaryDegrees={tertiaryDegrees}
          tertiaryDegreesText={tertiaryDegreesText}
          toggleCollisionLayer={toggleCollisionLayer}
          toggleDistortMode={toggleDistortMode}
          toggleDrawOnTop={toggleDrawOnTop}
          updatePendulum={updatePendulum}
          useCollision={useCollision}
          velocityWidth={velocityWidth}
          velocityWidthMax={velocityWidthMax}
          velocityWidthMaxText={velocityWidthMaxText}
          velocityWidthMin={velocityWidthMin}
          velocityWidthMinText={velocityWidthMinText}
          velocityWidthRangeRef={velocityWidthRangeRef}
          velocityWidthReverse={velocityWidthReverse}
          GOLDEN_ANGLES={GOLDEN_ANGLES}
        />
      )}

      {!videoPreviewMode && (
        <FrameTopBar canvasRef={canvasRef} torusOffsetRef={torusOffsetRef}
          frameWidth={TORUS_SIZE} frameHeight={TORUS_HEIGHT}
          frameFormat={frameFormat} onFrameFormat={changeFrameFormat}
          onJpeg95={exportJpeg95}
          onClear={() => { saveSnapshot(); clearCanvas(); }}
          onUndo={performUndo} canUndo={canUndo}
          onOpenWorkbench={(mode, autoOpen = false) => {
            setWorkbenchInitialMode(mode);
            setWorkbenchAutoOpen(autoOpen);
            setShowWorkbench(true);
          }} />
      )}
      {recordError && (
        <div role="alert" data-testid="alert-record-error" style={{ position: 'fixed', left: 12, bottom: 12, zIndex: 70, maxWidth: 420,
          background: '#3a1f1a', color: '#f6e7c8', border: '1px solid #e8b04a', borderRadius: 8, padding: '8px 10px', fontSize: 12 }}>
          {recordError}{' '}
          <button type="button" onClick={() => setRecordError('')} style={{ textDecoration: 'underline' }}>Dismiss</button>
        </div>
      )}
      {showWorkbench && recorderRef.current && (
        <DrawingWorkbench recorder={recorderRef.current} onClose={() => setShowWorkbench(false)}
          initialMode={workbenchInitialMode} autoOpenConway={workbenchAutoOpen}
          initialSettings={drawingSettings} onSettingsChange={setDrawingSettings} />
      )}
    </div>
  );
}
