import { periodX, periodY, type TorusDims } from './torusDims';
/**
 * Enso Maker brush adaptation.
 * Upstream: evoluteur/enso-maker, js/enso.js, Copyright (c) 2026 Olivier
 * Giulieri, MIT License. Brush equations, RNG/noise, ink loading/depletion,
 * edge drying, skip rules and press/lift/speed profiles follow upstream.
 *
 * Canvas deviations: SVG strokes become continuous variable-width ribbons;
 * shared app styles are applied as a separately masked color/alpha coating.
 * The SVG feTurbulence/feDisplacementMap bleed filter is not
 * available in Canvas 2D and is intentionally not approximated with jitter.
 * App coordinates, torus copies and high-resolution scaling are integration
 * adaptations. Hand input uses the upstream distance resampling and speed
 * normalization, with app path smoothing applied before collection.
 */
import { createEnsoPaint, ensoRandom, ensoRakeStrokes, prepareEnsoStroke } from "./ensoStyle";
import type { EnsoPaint, EnsoPaintStyle, EnsoPalette } from "./ensoStyle";
import { createEnsoColorLayer, paintEnsoColoredRibbon } from "./ensoRibbonPaint";
import type { EnsoColorLayer } from "./ensoRibbonPaint";
import { interpolateColor } from "./colorUtils";
import { regularLineRuns, regularLineWidths } from "./ensoLine";
import { refineRecursiveStroke } from "./recursiveEnsoCompact";

export const ENSO_BRISTLE_COUNT = 46;
/** Pointer-speed range in CSS pixels per millisecond mapped onto Enso's 0..1 speed profile. */
export const ENSO_SPEED_REFERENCE_MIN = 0.1;
export const ENSO_SPEED_REFERENCE_MAX = 1.5;

export interface EnsoPoint {
  x: number;
  y: number;
  /** Absolute-speed profile mapped onto Enso's fixed 0.35..1 range. */
  speed: number;
  t: number;
  /** Actual pointer speed in CSS px/ms, independent of response shaping. */
  pointerSpeed?: number;
  /** Optional geometry-derived visual input; never used as finger-speed width. */
  paintSpeed?: number;
  /** Shared Speed → Width value captured at the corresponding raw input sample. */
  velocityWidth?: number;
  /** False points advance geometry and depletion but are masked by app dashes. */
  visible?: boolean;
  /** Original unjittered arclength; keeps color/dash timing stable. */
  paintDistance?: number;
  widthJitter?: number;
  /** Exact dash cuts do not grow round caps into the gap. */
  hardCut?: boolean;
  /** Bristle geometry references nonuniform refined source samples exactly. */
  sourceIndex?: number;
}

export interface EnsoRawPoint {
  x: number;
  y: number;
  /** Actual CSS-pixel distance/time per millisecond. */
  speed: number;
  /** Effective per-move width from the app's shared Speed → Width mapping. */
  velocityWidth?: number;
  visible?: boolean;
}

export interface VelocityWidthRange {
  min: number;
  max: number;
  decay: number;
  totalDistance: number;
}

/**
 * Shared with ordinary freehand: update the running speed range, apply its
 * Fast=Thin/Fast=Thick mapping, and retain the ordinary 20px ramp-up unless
 * a caller supplies a different ramp-up distance.
 */
export function getVelocityWidthForSegment(
  segmentLength: number,
  range: VelocityWidthRange,
  minWidth: number,
  maxWidth: number,
  reverse: boolean,
  rampUpDistance = 20,
): number {
  range.totalDistance += segmentLength;
  if (segmentLength < range.min) range.min = segmentLength;
  if (segmentLength > range.max) range.max = segmentLength;
  range.min = range.min * range.decay + segmentLength * (1 - range.decay) * 0.1;
  range.max = range.max * range.decay + segmentLength * (1 - range.decay) * 0.1;
  const spread = Math.max(range.max - range.min, 0.5);
  const speedFactor = Math.min(1, Math.max(0, (segmentLength - range.min) / spread));
  const mappedWidth = reverse
    ? minWidth + speedFactor * (maxWidth - minWidth)
    : maxWidth - speedFactor * (maxWidth - minWidth);
  return range.totalDistance < rampUpDistance ? minWidth : mappedWidth;
}

/** Maps absolute pointer speed to the Enso Speed → Width control range. */
export function getEnsoWidthForSpeed(
  pointerSpeed: number,
  minWidth: number,
  maxWidth: number,
  reverse: boolean,
): number {
  const speedFactor = Math.max(0, Math.min(
    1,
    (pointerSpeed - ENSO_SPEED_REFERENCE_MIN) /
      (ENSO_SPEED_REFERENCE_MAX - ENSO_SPEED_REFERENCE_MIN),
  ));
  return reverse
    ? minWidth + speedFactor * (maxWidth - minWidth)
    : maxWidth - speedFactor * (maxWidth - minWidth);
}

/** Keeps browser-coalesced pointer samples in timestamp order for speed history. */
export function orderEnsoPointerSamples<T extends { timeStamp: number }>(
  samples: readonly T[],
): T[] {
  return samples.map((sample, index) => ({ sample, index }))
    .sort((a, b) => a.sample.timeStamp - b.sample.timeStamp || a.index - b.index)
    .map(({ sample }) => sample);
}

/** Merges a new input batch into a pending queue without dropping history. */
export function mergeEnsoPointerSamples<T extends { timeStamp: number }>(
  pending: readonly T[],
  incoming: readonly T[],
): T[] {
  return orderEnsoPointerSamples([...pending, ...incoming]);
}

export interface EnsoStroke {
  points: EnsoPoint[];
  /** Recursive output skin; omitted retains the original Enso brush behavior. */
  renderMode?: "line" | "enso";
  /** Original sample count for temporary, per-copy Enso render refinement. */
  renderSampleCount?: number;
  color: string;
  /** Captured per-stroke drawing composites used when replaying recursive motifs. */
  paintBlendMode?: GlobalCompositeOperation | "invert";
  paintLineCap?: CanvasLineCap;
  /** Optional post-palette color mix used only for Recursive Enso level tinting. */
  colorTint?: { color: string; mix: number };
  width: number;
  opacity: number;
  dryBrush: number;
  velocitySensitive: boolean;
  velocityResponse: number;
  seed: number;
  velocityWidth: boolean;
  velocityWidthMin: number;
  velocityWidthMax: number;
  velocityWidthReverse: boolean;
  /** Multiplies bristle spacing/offset without thickening each bristle. */
  bristleSpread?: number;
  /** Cumulative geometric child scale; normalizes the dimensionless spread multiplier at paint time. */
  brushGeometryScale?: number;
  /** 0..1 stable per-bristle opacity variation. */
  bristleOpacityVariation?: number;
  /** Individual strand diameter in CSS px at full brush width. */
  bristleDiameter?: number;
  /** Captured per stroke; omitted legacy strokes retain 46 hairs. */
  bristleCount?: number;
  /** Fixed across each hair: center 60% full size, outermost hairs 70% thinner. */
  outerBristlesThin?: boolean;
  /** Generated closed curves omit the freehand press/lift width taper. */
  closedLoop?: boolean;
  /** Incremental motion segment: keep local speed but never apply lift/terminal effects. */
  streaming?: boolean;
  /** Physical distance for progressive fade on an open-ended motion trail. */
  progressDistance?: number;
  /** First point to paint; earlier samples only provide stable open-path normals. */
  streamingStartIndex?: number;
  /** Signed period offset for a Kolam loop that winds around the torus. */
  loopWindingX?: number;
  loopWindingY?: number;
  palette?: EnsoPalette;
  secondaryColor?: string;
  inkDepletion?: boolean;
  /** 0 = constant opacity, 1 = completely transparent at stroke end. */
  opacityFade?: number;
  paintStyle?: EnsoPaintStyle;
}

export interface EnsoBristle {
  index: number;
  offset: number;
  /** Independent pigment assignment; currently all bristles inherit stroke.color. */
  color: string;
  /** Stable per-bristle alpha multiplier, separate from ink depletion. */
  opacity: number;
  load: number;
  edgeDry: number;
  thickness: number;
  usedInk: number[];
  inkRemaining: number[];
  visible: boolean[];
  runs: EnsoPoint[][];
  /** Broken, path-following outer hairs; separate from the velocity silhouette. */
  sideRuns: EnsoPoint[][];
}

export interface EnsoTileOffset {
  x: number;
  y: number;
}

function rng(seed: number): () => number {
  let s = seed % 2147483647 || 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** Literal smooth 1D noise from Enso Maker. */
function noise1(rand: () => number, n = 64): (x: number) => number {
  const values = Array.from({ length: n + 1 }, rand);
  return (x: number) => {
    const xi = Math.floor(x) % n;
    const f = x - Math.floor(x);
    const t = f * f * (3 - 2 * f);
    return values[xi] * (1 - t) + values[xi + 1] * t;
  };
}

/**
 * Whole-stroke distance resampling from Enso Maker, with real pointer speed
 * samples (CSS px/ms) and the same two-pass in-place smoothing.
 */
export function resampleEnsoStroke(
  raw: readonly EnsoRawPoint[],
  velocitySensitive = true,
  minimumLength = 20,
): EnsoPoint[] {
  if (raw.length < 2) return [];
  let total = 0;
  for (let k = 1; k < raw.length; k++) {
    total += Math.hypot(raw[k].x - raw[k - 1].x, raw[k].y - raw[k - 1].y);
  }
  if (total < minimumLength) return [];
  const count = Math.max(40, Math.min(260, Math.round(total / 5)));
  const output: EnsoPoint[] = [];
  let k = 0;
  let accumulated = 0;
  for (let j = 0; j <= count; j++) {
    const target = (total * j) / count;
    while (k < raw.length - 2) {
      const segmentLength = Math.hypot(raw[k + 1].x - raw[k].x, raw[k + 1].y - raw[k].y);
      if (accumulated + segmentLength >= target) break;
      accumulated += segmentLength;
      k++;
    }
    const segmentLength = Math.hypot(raw[k + 1].x - raw[k].x, raw[k + 1].y - raw[k].y) || 1;
    const fraction = Math.min(1, (target - accumulated) / segmentLength);
    output.push({
      x: raw[k].x + (raw[k + 1].x - raw[k].x) * fraction,
      y: raw[k].y + (raw[k + 1].y - raw[k].y) * fraction,
      speed: raw[k].speed * (1 - fraction) + raw[k + 1].speed * fraction,
      pointerSpeed: raw[k].speed * (1 - fraction) + raw[k + 1].speed * fraction,
      velocityWidth: raw[k].velocityWidth === undefined || raw[k + 1].velocityWidth === undefined
        ? undefined
        : raw[k].velocityWidth! * (1 - fraction) + raw[k + 1].velocityWidth! * fraction,
      t: j / count,
      visible: (fraction < 0.5 ? raw[k].visible : raw[k + 1].visible) !== false,
    });
  }
  for (let pass = 0; pass < 2; pass++) {
    for (let j = 1; j < output.length - 1; j++) {
      output[j].x = (output[j - 1].x + 2 * output[j].x + output[j + 1].x) / 4;
      output[j].y = (output[j - 1].y + 2 * output[j].y + output[j + 1].y) / 4;
      output[j].speed = (output[j - 1].speed + 2 * output[j].speed + output[j + 1].speed) / 4;
      output[j].pointerSpeed = (
        (output[j - 1].pointerSpeed ?? 0) +
        2 * (output[j].pointerSpeed ?? 0) +
        (output[j + 1].pointerSpeed ?? 0)
      ) / 4;
      if (
        output[j - 1].velocityWidth !== undefined &&
        output[j].velocityWidth !== undefined &&
        output[j + 1].velocityWidth !== undefined
      ) {
        output[j].velocityWidth = (
          output[j - 1].velocityWidth! +
          2 * output[j].velocityWidth! +
          output[j + 1].velocityWidth!
        ) / 4;
      }
    }
  }
  for (const point of output) {
    // Use a fixed physical speed range, not a per-stroke maximum: otherwise
    // two constant-speed strokes would normalize to the same profile.
    const speedFactor = Math.max(0, Math.min(
      1,
      (point.speed - ENSO_SPEED_REFERENCE_MIN) /
        (ENSO_SPEED_REFERENCE_MAX - ENSO_SPEED_REFERENCE_MIN),
    ));
    const normalized = 0.35 + 0.65 * speedFactor;
    point.speed = velocitySensitive ? normalized : 0.35;
  }
  return output;
}

/** Shared point builder used verbatim by the live guide and committed render. */
export function createEnsoStrokePoints(
  raw: readonly EnsoRawPoint[],
  velocitySensitive: boolean,
  minimumLength = 20,
): EnsoPoint[] {
  return resampleEnsoStroke(raw, velocitySensitive, minimumLength);
}

/** Sparse preview-only markers: slow movement stays close, fast movement opens gaps. */
export function createEnsoSpeedDots(points: readonly EnsoPoint[]): EnsoPoint[] {
  if (points.length < 2) return [...points];
  const spacingAt = (point: EnsoPoint) => {
    const speedFactor = Math.max(0, Math.min(
      1,
      ((point.pointerSpeed ?? ENSO_SPEED_REFERENCE_MIN) - ENSO_SPEED_REFERENCE_MIN) /
        (ENSO_SPEED_REFERENCE_MAX - ENSO_SPEED_REFERENCE_MIN),
    ));
    return 3 + speedFactor * 12;
  };

  const dots: EnsoPoint[] = [{ ...points[0] }];
  let distanceToNext = spacingAt(points[0]);
  for (let index = 0; index < points.length - 1; index++) {
    const from = points[index];
    const to = points[index + 1];
    const segmentLength = Math.hypot(to.x - from.x, to.y - from.y);
    if (segmentLength <= 1e-8) continue;
    let traveled = 0;
    while (segmentLength - traveled >= distanceToNext - 1e-8) {
      traveled += distanceToNext;
      const fraction = Math.min(1, traveled / segmentLength);
      const dot: EnsoPoint = {
        x: from.x + (to.x - from.x) * fraction,
        y: from.y + (to.y - from.y) * fraction,
        speed: from.speed + (to.speed - from.speed) * fraction,
        pointerSpeed: (from.pointerSpeed ?? 0) +
          ((to.pointerSpeed ?? 0) - (from.pointerSpeed ?? 0)) * fraction,
        velocityWidth: from.velocityWidth === undefined || to.velocityWidth === undefined
          ? undefined
          : from.velocityWidth + (to.velocityWidth - from.velocityWidth) * fraction,
        t: from.t + (to.t - from.t) * fraction,
        visible: fraction < 0.5 ? from.visible : to.visible,
      };
      dots.push(dot);
      distanceToNext = spacingAt(dot);
    }
    distanceToNext -= segmentLength - traveled;
  }

  const last = points[points.length - 1];
  const lastDot = dots[dots.length - 1];
  if (Math.hypot(last.x - lastDot.x, last.y - lastDot.y) > 0.8) {
    dots.push({ ...last });
  }
  return dots;
}

/** Only the first/last 5% are shaped; the middle 90% retains local velocity. */
export function getEnsoEndpointFactor(t: number): number {
  const smooth = (value: number) => {
    const x = Math.max(0, Math.min(1, value));
    return x * x * (3 - 2 * x);
  };
  if (t < 0.05) return 0.3 + 0.7 * smooth(t / 0.05);
  if (t > 0.95) return 1 - 0.94 * smooth((t - 0.95) / 0.05);
  return 1;
}

export function getEnsoBrushWidths(stroke: EnsoStroke): number[] {
  return stroke.points.map(point => {
    const endpointFactor = (stroke.closedLoop || stroke.streaming ? 1 : getEnsoEndpointFactor(point.t)) *
      (point.widthJitter ?? 1);
    if (stroke.velocityWidth) {
      // Shared mapping takes precedence over native sensitivity and is based
      // on actual physical speed, not distance resampled by the render path.
      return endpointFactor * (point.velocityWidth ?? getEnsoWidthForSpeed(
        point.pointerSpeed ?? 0,
        stroke.velocityWidthMin,
        stroke.velocityWidthMax,
        stroke.velocityWidthReverse,
      ));
    }

    const response = Math.max(0, Math.min(200, stroke.velocityResponse)) / 100;
    if (stroke.velocitySensitive) {
      const speedFactor = Math.max(0, Math.min(
        1,
        ((point.pointerSpeed ?? 0) - ENSO_SPEED_REFERENCE_MIN) /
          (ENSO_SPEED_REFERENCE_MAX - ENSO_SPEED_REFERENCE_MIN),
      ));
      // Use the full fan-width range rather than the upstream decorative
      // ~20% modulation, which was too weak to show local finger-speed changes.
      // Zero response is constant width; higher response reaches thin sooner.
      const responsiveSpeed = Math.min(1, speedFactor * response);
      return stroke.width * (1 - 0.88 * responsiveSpeed) * endpointFactor;
    }

    return stroke.width * (1.15 - 0.3 * 0.35) * endpointFactor;
  });
}

/** Scale a strand against the brush envelope, never the unrelated Line Width. */
export function getEnsoBristleWidth(
  stroke: EnsoStroke, thickness: number, localBrushWidth: number,
): number {
  const referenceWidth = Math.max(0.001, stroke.velocityWidth
    ? Math.max(stroke.velocityWidthMin, stroke.velocityWidthMax)
    : stroke.width);
  return thickness * localBrushWidth / referenceWidth;
}

export function getEnsoSpreadMultiplier(stroke: EnsoStroke): number {
  return Math.max(0.5, Math.min(3,
    (stroke.bristleSpread ?? 1) / Math.max(1e-9, stroke.brushGeometryScale ?? 1),
  ));
}

/** Symmetric smooth edge weighting, independent of speed and stroke progress. */
export function getEnsoOuterBristleFactor(position: number): number {
  const edge = Math.max(0, Math.min(1, (Math.abs(position) - 0.6) / 0.4));
  return 1 - 0.7 * edge * edge * (3 - 2 * edge);
}

/**
 * Generates per-bristle geometry/load/used-ink data from one stable stroke
 * seed. RNG consumption order and upstream equations are preserved so each
 * bristle owns its identity and depletion over the complete path.
 */
export function createEnsoBristles(
  stroke: EnsoStroke,
  colorForBristle?: (index: number, offset: number) => string,
): EnsoBristle[] {
  const { points } = stroke;
  if (points.length < 2) return [];
  const rand = rng(stroke.seed * 7919 + 13);
  const paint = createEnsoPaint(stroke);
  const dry = Math.max(0, Math.min(1, stroke.dryBrush));
  const count = Number.isFinite(stroke.bristleCount)
    ? Math.max(1, Math.min(ENSO_BRISTLE_COUNT, Math.round(stroke.bristleCount!)))
    : ENSO_BRISTLE_COUNT;
  const widths = getEnsoBrushWidths(stroke);
  const lastIndex = points.length - 1;
  const hasLoopEndpoint = stroke.closedLoop && lastIndex > 1;
  const windingX = stroke.loopWindingX ?? (points[lastIndex].x - points[0].x);
  const windingY = stroke.loopWindingY ?? (points[lastIndex].y - points[0].y);
  const normals = points.map((point, index) => {
    const isFirst = hasLoopEndpoint && index === 0;
    const isLast = hasLoopEndpoint && index === lastIndex;
    const a = isFirst
      ? { x: points[lastIndex - 1].x - windingX, y: points[lastIndex - 1].y - windingY }
      : points[Math.max(0, index - 1)];
    const b = isLast
      ? { x: points[1].x + windingX, y: points[1].y + windingY }
      : points[Math.min(points.length - 1, index + 1)];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy) || 1;
    return { x: -dy / length, y: dx / length };
  });
  return Array.from({ length: count }, (_, index) => {
    const irregularity = (rand() - 0.5) * 0.04;
    const position = count === 1 ? 0 : (index / (count - 1)) * 2 - 1;
    const offset = count === 1 ? 0 : position + irregularity;
    const noise = noise1(rand);
    const load = 0.75 + rand() * 0.5;
    const edgeDry = 0.6 + 0.8 * Math.abs(offset);
      const diameter = Number.isFinite(stroke.bristleDiameter)
        ? Math.max(0.1, Math.min(111, stroke.bristleDiameter!))
        : stroke.width / ENSO_BRISTLE_COUNT;
      const thickness = Math.max(stroke.bristleDiameter === undefined ? 0.25 : 0.05,
        diameter * (0.65 + rand() * 0.45)) *
        (stroke.outerBristlesThin ? getEnsoOuterBristleFactor(position) : 1);
      const opacityRand = rng(
        (stroke.seed % 2147483647) + (index + 1) * 32452843 + 97,
      )();
      const opacityVariation = Math.max(0, Math.min(1, stroke.bristleOpacityVariation ?? 0));
      const bristleOpacity = (1 - opacityVariation * 0.65 * (1 - opacityRand)) *
        (stroke.palette === "ink-wash" ? 0.15 + 0.85 * ensoRandom(stroke.seed, index, 31) : 1);
    const usedInk: number[] = [];
    const inkRemaining: number[] = [];
    const visible: boolean[] = [];
    const runs: EnsoPoint[][] = [];
    const sideRuns: EnsoPoint[][] = [];
    let run: EnsoPoint[] = [];
    let sideRun: EnsoPoint[] = [];
    const flush = () => {
      if (run.length > 1) runs.push(run);
      run = [];
    };
    const flushSide = () => {
      if (sideRun.length > 1) sideRuns.push(sideRun);
      sideRun = [];
    };
    for (let k = 0; k < points.length; k++) {
      const point = points[k];
      const used = stroke.inkDepletion === false ? 0 : point.t * (0.55 + dry * 1.25) * edgeDry *
        (0.7 + 0.6 * noise(point.t * 14 + index));
      const remaining = load - used;
      const hasInk = remaining > 0.18 + 0.25 * noise(point.t * 40 + index * 3.1) * dry;
      const speed = stroke.velocitySensitive ? point.speed : 0.35;
      const skip = speed > 0.8 && noise(point.t * 60 + index) < 0.2 * dry;
      // Preserve geometry and express depletion as opacity for shared mapped
      // widths and native speed-responsive widths, so bristle dropout cannot
      // erase the local speed silhouette.
      const preserveConnectedSilhouette = stroke.velocityWidth || stroke.velocitySensitive;
      const liftProgress = stroke.closedLoop || stroke.streaming ? 0 : Math.max(0, (point.t - 0.95) / 0.05);
      // Each hair skips independently during lift, not the whole fan at once.
      const liftSkip = !stroke.closedLoop && !stroke.streaming && liftProgress > 0 && dry > 0 &&
        noise(point.t * 115 + index * 3.7) > 1 - liftProgress * dry * 0.96;
      const isVisible = point.visible !== false &&
        !liftSkip && (preserveConnectedSilhouette || (hasInk && !skip));
      usedInk.push(used);
      inkRemaining.push(remaining);
      visible.push(isVisible);
      if (stroke.streaming && k < (stroke.streamingStartIndex ?? points.length - 1)) continue;
      if (isVisible) {
        const spread = getEnsoSpreadMultiplier(stroke);
        const halfStrandWidth = getEnsoBristleWidth(stroke, thickness, widths[k]) / 2;
        const centerOffset = Math.max(-1, Math.min(1, offset)) *
          Math.max(0, widths[k] * spread / 2 - halfStrandWidth);
        run.push({
          ...point,
          sourceIndex: k,
          x: point.x + normals[k].x * centerOffset,
          y: point.y + normals[k].y * centerOffset,
        });
      } else {
        flush();
      }
      // Reuse the upstream bristle identity, ink budget and noise-based paper
      // skipping for detached hairs, rather than painting random sideways ticks.
      const physicalSpeed = Math.max(0, Math.min(1,
        ((point.paintSpeed ?? point.pointerSpeed ?? 0) - ENSO_SPEED_REFERENCE_MIN) /
          (ENSO_SPEED_REFERENCE_MAX - ENSO_SPEED_REFERENCE_MIN)));
      const sideActive = dry > 0 && Math.abs(offset) > 0.62 &&
        physicalSpeed > 0.18 && point.visible !== false && liftProgress < 0.8 &&
        !skip && noise(point.t * 24 + index * 2.3) < 0.3 + 0.55 * dry * physicalSpeed;
      if (sideActive) {
        const edgeRank = Math.min(1, (Math.abs(offset) - 0.62) / 0.38);
        const edgeGap = (stroke.closedLoop || stroke.streaming ? 1 : getEnsoEndpointFactor(point.t)) *
          (0.8 + edgeRank * (1 + stroke.width * 0.14 * dry * physicalSpeed));
        const sideOffset = Math.sign(offset) *
          (widths[k] * getEnsoSpreadMultiplier(stroke) / 2 + edgeGap);
        sideRun.push({
          ...point,
          sourceIndex: k,
          x: point.x + normals[k].x * sideOffset,
          y: point.y + normals[k].y * sideOffset,
        });
      } else {
        flushSide();
      }
    }
    flush();
    flushSide();
    return {
      index, offset, color: colorForBristle ? colorForBristle(index, offset) :
        paint.colorAt(index, offset), opacity: bristleOpacity, load, edgeDry,
      thickness, usedInk, inkRemaining, visible, runs, sideRuns,
    };
  });
}

/** Tile copies whose stroke bounds intersect the toroidal canvas. */
export function getEnsoTileOffsets(
  x1: number, y1: number, x2: number, y2: number,
  margin: number, torusSize: TorusDims,
): EnsoTileOffset[] {
  const pw = periodX(torusSize), ph = periodY(torusSize);
  const minTileX = Math.floor((Math.min(x1, x2) - margin) / pw);
  const maxTileX = Math.floor((Math.max(x1, x2) + margin) / pw);
  const minTileY = Math.floor((Math.min(y1, y2) - margin) / ph);
  const maxTileY = Math.floor((Math.max(y1, y2) + margin) / ph);
  const offsets: EnsoTileOffset[] = [];
  for (let tileX = minTileX; tileX <= maxTileX; tileX++) {
    for (let tileY = minTileY; tileY <= maxTileY; tileY++) {
      offsets.push({ x: -tileX * pw, y: -tileY * ph });
    }
  }
  return offsets;
}

/** Adds deterministic, sparse side flecks without stamping the full bristle fan. */
function drawEnsoDryBrushDetails(
  ctx: CanvasRenderingContext2D,
  stroke: EnsoStroke,
  widths: readonly number[],
  torusSize: TorusDims,
  scale: number,
  offsetX: number,
  offsetY: number,
  baseAlpha: number,
  paint: EnsoPaint,
): void {
  const dry = Math.max(0, Math.min(1, stroke.dryBrush));
  const { points } = stroke;
  if (dry <= 0 || points.length < 3) return;

  const rand = rng(stroke.seed * 104729 + 31);
  const maxWidth = Math.max(...widths);
  const minWidth = Math.min(...widths);
  const widthRange = Math.max(0.5, maxWidth - minWidth);
  const stride = Math.max(1, Math.floor(points.length / 52));
  const detailColor = stroke.colorTint
    ? interpolateColor(stroke.color, stroke.colorTint.color, stroke.colorTint.mix)
    : stroke.color;
  ctx.fillStyle = detailColor;
  ctx.strokeStyle = detailColor;
  ctx.lineCap = "round";

  for (let index = stride; index < points.length - 1; index += stride) {
    const point = points[index];
    if (point.visible === false) continue;
    const before = points[index - 1];
    const after = points[index + 1];
    const dx = after.x - before.x;
    const dy = after.y - before.y;
    const tangentLength = Math.hypot(dx, dy) || 1;
    const tangent = { x: dx / tangentLength, y: dy / tangentLength };
    const normal = { x: -tangent.y, y: tangent.x };
    const speed = stroke.velocitySensitive
      ? Math.max(0, Math.min(1,
        ((point.paintSpeed ?? point.pointerSpeed ?? 0) - ENSO_SPEED_REFERENCE_MIN) /
          (ENSO_SPEED_REFERENCE_MAX - ENSO_SPEED_REFERENCE_MIN),
      ))
      : 0;
    const thinning = Math.max(0, Math.min(1, (maxWidth - widths[index]) / widthRange));
    const tail = stroke.closedLoop || stroke.streaming
      ? 0
      : point.t > 0.95 ? (point.t - 0.95) / 0.05 : 0;
    const chance = Math.min(1, dry * (0.15 + 0.55 * speed + 0.28 * thinning + 0.65 * tail));
    if (rand() > chance) continue;

    const markCount = (tail > 0.5 || speed > 0.6) && rand() < 0.6 ? 2 : 1;
    for (let mark = 0; mark < markCount; mark++) {
      const side = rand() < 0.5 ? -1 : 1;
      const outward = widths[index] * getEnsoSpreadMultiplier(stroke) / 2 + 1.4 + rand() * 3.5;
      const along = (rand() - 0.5) * (2 + speed * 5);
      const x = point.x + normal.x * side * outward + tangent.x * along;
      const y = point.y + normal.y * side * outward + tangent.y * along;
      const alpha = baseAlpha * dry * paint.alphaAt(point.paintDistance ?? point.t * paint.total) *
        (0.24 + 0.28 * speed + 0.2 * thinning + 0.18 * tail) *
        (0.75 + 0.25 * rand());
      const radius = 0.65 + rand() * 1.0;
      const shortStroke = rand() > 0.56;
      const length = 2.5 + rand() * 4.5;
      const angle = Math.atan2(tangent.y, tangent.x) + (rand() - 0.5) * 0.6;
      const margin = shortStroke ? length * 0.6 + 1 : radius + 1;
      const tiles = getEnsoTileOffsets(x, y, x, y, margin, torusSize);
      const color = paint.colorAt(side < 0 ? 0 : (stroke.bristleCount ?? ENSO_BRISTLE_COUNT) - 1,
        side, point.paintDistance ?? point.t * paint.total, point.paintSpeed ?? point.pointerSpeed);
      ctx.fillStyle = color; ctx.strokeStyle = color;
      ctx.globalAlpha = alpha;
      for (const tile of tiles) {
        const clipped = clipEnsoGrain(ctx, stroke, paint, point, tangent, tile, scale, offsetX, offsetY, torusSize);
        const px = offsetX + (x + tile.x) * scale;
        const py = offsetY + (y + tile.y) * scale;
        if (shortStroke) {
          ctx.lineWidth = (0.35 + rand() * 0.35) * scale;
          ctx.beginPath();
          ctx.moveTo(
            px - Math.cos(angle) * length * scale * 0.5,
            py - Math.sin(angle) * length * scale * 0.5,
          );
          ctx.lineTo(
            px + Math.cos(angle) * length * scale * 0.5,
            py + Math.sin(angle) * length * scale * 0.5,
          );
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(px, py, radius * scale, 0, Math.PI * 2);
          ctx.fill();
        }
        if (clipped) ctx.restore();
      }
    }
  }

  if (stroke.closedLoop || stroke.streaming) {
    ctx.globalAlpha = baseAlpha;
    return;
  }
  // A small deterministic scatter at the point of lift restores the dry,
  // stippled lift inside the final 5% of the path.
  const lastIndex = points.length - 1;
  const last = points[lastIndex];
  if (last.visible === false) return;
  const previous = points[lastIndex - 1];
  const lastDx = last.x - previous.x;
  const lastDy = last.y - previous.y;
  const lastLength = Math.hypot(lastDx, lastDy) || 1;
  const lastTangent = { x: lastDx / lastLength, y: lastDy / lastLength };
  const lastNormal = { x: -lastTangent.y, y: lastTangent.x };
  const pathLength = points.slice(1).reduce((length, point, index) =>
    length + Math.hypot(point.x - points[index].x, point.y - points[index].y), 0);
  const tailDistance = Math.min(7.5, pathLength * 0.05);
  const tailMarkCount = Math.round(2 + 6 * dry);
  for (let index = 0; index < tailMarkCount; index++) {
    const side = rand() < 0.5 ? -1 : 1;
    const back = rand() * tailDistance;
    const outward = widths[lastIndex] * getEnsoSpreadMultiplier(stroke) / 2 + 0.7 + rand() * 3;
    const x = last.x - lastTangent.x * back + lastNormal.x * side * outward;
    const y = last.y - lastTangent.y * back + lastNormal.y * side * outward;
    const alpha = baseAlpha * dry * (0.28 + rand() * 0.24) * paint.alphaAt(
      last.paintDistance ?? last.t * paint.total);
    ctx.fillStyle = paint.colorAt(side < 0 ? 0 : (stroke.bristleCount ?? ENSO_BRISTLE_COUNT) - 1,
      side, last.paintDistance ?? last.t * paint.total, last.paintSpeed ?? last.pointerSpeed);
    const radius = 0.65 + rand() * 0.9;
    for (const tile of getEnsoTileOffsets(x, y, x, y, radius + 1, torusSize)) {
      const clipped = clipEnsoGrain(ctx, stroke, paint, last, lastTangent, tile, scale, offsetX, offsetY, torusSize);
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(
        offsetX + (x + tile.x) * scale,
        offsetY + (y + tile.y) * scale,
        radius * scale,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      if (clipped) ctx.restore();
    }
  }
  ctx.globalAlpha = baseAlpha;
}

/** Keep dry flecks within exact dash windows, including tiny off intervals. */
function clipEnsoGrain(
  ctx: CanvasRenderingContext2D, stroke: EnsoStroke, paint: EnsoPaint,
  point: EnsoPoint, tangent: { x: number; y: number }, tile: EnsoTileOffset,
  scale: number, offsetX: number, offsetY: number, torusSize: TorusDims,
): boolean {
  if (!stroke.paintStyle?.dashEnabled) return false;
  const d = point.paintDistance ?? point.t * paint.total;
  const window = paint.dashWindowAt(d + (point.hardCut ? -1e-7 : 0));
  const x = offsetX + (point.x + tile.x) * scale, y = offsetY + (point.y + tile.y) * scale;
  const normal = { x: -tangent.y, y: tangent.x };
  const reach = Math.max(periodX(torusSize), periodY(torusSize)) * scale * 2;
  ctx.save(); ctx.beginPath();
  [
    [window.from - d, -1], [window.to - d, -1], [window.to - d, 1], [window.from - d, 1],
  ].forEach(([along, side], i) => {
    const px = x + tangent.x * along * scale + normal.x * side * reach;
    const py = y + tangent.y * along * scale + normal.y * side * reach;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  });
  ctx.closePath(); ctx.clip();
  return true;
}

function drawEnsoArrows(
  ctx: CanvasRenderingContext2D, stroke: EnsoStroke, paint: EnsoPaint,
  torusSize: TorusDims, scale: number, offsetX: number, offsetY: number, alpha: number,
): void {
  if (!stroke.paintStyle?.showArrows) return;
  const spacing = Math.max(1, stroke.paintStyle.arrowSpacing ?? 50);
  const size = Math.max(0.5, stroke.paintStyle.arrowSize ?? 10);
  const points = stroke.points;
  let index = 0;
  for (let d = spacing; d < paint.total; d += spacing) {
    while (index < points.length - 2 && (points[index + 1].paintDistance ?? 0) < d) index++;
    const a = points[index], b = points[index + 1];
    if (!paint.visibleAt(d) || a.visible === false) continue;
    const f = (d - (a.paintDistance ?? 0)) /
      Math.max(1e-9, (b.paintDistance ?? 0) - (a.paintDistance ?? 0));
    const x = a.x + (b.x - a.x) * f, y = a.y + (b.y - a.y) * f;
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const tx = (b.x - a.x) / length, ty = (b.y - a.y) / length;
    ctx.fillStyle = paint.colorAt(0, 0, d, a.paintSpeed ?? a.pointerSpeed);
    ctx.globalAlpha = alpha * paint.alphaAt(d);
    for (const tile of getEnsoTileOffsets(x, y, x, y, size + 1, torusSize)) {
      const px = offsetX + (x + tile.x) * scale, py = offsetY + (y + tile.y) * scale;
      ctx.beginPath(); ctx.moveTo(px, py);
      ctx.lineTo(px - (tx + ty * 0.5) * size * scale, py - (ty - tx * 0.5) * size * scale);
      ctx.lineTo(px - (tx - ty * 0.5) * size * scale, py - (ty + tx * 0.5) * size * scale);
      ctx.closePath(); ctx.fill();
    }
  }
}

/**
 * One filled ribbon per run, with no internal caps or translucent segment
 * overlaps. Ink cores use the same continuous outline with varying width.
 */
function drawEnsoRibbon(
  ctx: CanvasRenderingContext2D,
  run: readonly EnsoPoint[],
  halfWidths: readonly number[],
  tile: EnsoTileOffset,
  scale: number,
  offsetX: number,
  offsetY: number,
  capStyle: CanvasLineCap = "round",
): void {
  if (run.length < 2 || !halfWidths.some(width => width > 1e-5)) return;
  const normals = run.map((point, index) => {
    const before = run[Math.max(0, index - 1)];
    const after = run[Math.min(run.length - 1, index + 1)];
    let dx = after.x - before.x;
    let dy = after.y - before.y;
    if (Math.hypot(dx, dy) < 1e-6) {
      dx = point.x - before.x || 1;
      dy = point.y - before.y;
    }
    const length = Math.hypot(dx, dy);
    return { x: -dy / length, y: dx / length };
  });
  const pointAt = (index: number, side: number) => {
    const extension = capStyle === "square" && !run[index].hardCut
      ? (index === 0 ? -halfWidths[index] : index === run.length - 1 ? halfWidths[index] : 0)
      : 0;
    return {
      x: offsetX + (run[index].x + tile.x +
        normals[index].x * halfWidths[index] * side + normals[index].y * extension) * scale,
      y: offsetY + (run[index].y + tile.y +
        normals[index].y * halfWidths[index] * side - normals[index].x * extension) * scale,
    };
  };
  ctx.beginPath();
  const start = pointAt(0, 1);
  ctx.moveTo(start.x, start.y);
  for (let index = 1; index < run.length; index++) {
    const point = pointAt(index, 1);
    ctx.lineTo(point.x, point.y);
  }
  const last = run.length - 1;
  const endAngle = Math.atan2(normals[last].y, normals[last].x);
  if (capStyle === "round" && !run[last].hardCut && halfWidths[last] > 1e-5) {
    ctx.arc(offsetX + (run[last].x + tile.x) * scale,
      offsetY + (run[last].y + tile.y) * scale,
      halfWidths[last] * scale, endAngle, endAngle - Math.PI, true);
  }
  for (let index = last; index >= 0; index--) {
    const point = pointAt(index, -1);
    ctx.lineTo(point.x, point.y);
  }
  const startAngle = Math.atan2(normals[0].y, normals[0].x);
  if (capStyle === "round" && !run[0].hardCut && halfWidths[0] > 1e-5) {
    ctx.arc(offsetX + (run[0].x + tile.x) * scale,
      offsetY + (run[0].y + tile.y) * scale,
      halfWidths[0] * scale, startAngle + Math.PI, startAngle, true);
  }
  ctx.closePath();
  ctx.fill();
}

function drawEnsoStrokeLayer(
  ctx: CanvasRenderingContext2D,
  stroke: EnsoStroke,
  torusSize: TorusDims,
  scale: number,
  offsetX: number,
  offsetY: number,
  lineCap: CanvasLineCap,
  paint: EnsoPaint,
  colorLayer: EnsoColorLayer | null,
): void {
  if (stroke.points.length < 2) return;
  ctx.save();
  const inheritedAlpha = ctx.globalAlpha;
  ctx.beginPath();
  ctx.rect(offsetX, offsetY, periodX(torusSize) * scale, periodY(torusSize) * scale);
  ctx.clip();
  ctx.lineCap = lineCap;
  ctx.lineJoin = "round";
  ctx.globalAlpha = inheritedAlpha * stroke.opacity * 0.9;
  const brushAlpha = ctx.globalAlpha;

  const bristles = createEnsoBristles(stroke);
  const xs = stroke.points.map(point => point.x);
  const ys = stroke.points.map(point => point.y);
  const brushWidths = getEnsoBrushWidths(stroke);
  const bristleSpread = getEnsoSpreadMultiplier(stroke);
  const maxBrushWidth = Math.max(...brushWidths);
  const maxHalfStrand = Math.max(...bristles.map(bristle =>
    getEnsoBristleWidth(stroke, bristle.thickness, maxBrushWidth) / 2));
  const halfWidth = Math.max(maxBrushWidth * bristleSpread / 2, maxHalfStrand);
  const tileOffsets = getEnsoTileOffsets(
    Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys),
    halfWidth + maxHalfStrand * 0.55 + stroke.width * 0.16 + 3, torusSize,
  );
  for (const bristle of bristles) {
    ctx.fillStyle = bristle.color;
    const bristleAlpha = brushAlpha * bristle.opacity;
    for (const run of bristle.runs) {
      const indices = run.map(point => point.sourceIndex ?? Math.min(brushWidths.length - 1,
        Math.max(0, Math.round(point.t * (brushWidths.length - 1)))));
      const halfWidths = indices.map(index =>
        getEnsoBristleWidth(stroke, bristle.thickness, brushWidths[index]) / 2);
      const responsive = stroke.inkDepletion !== false && (stroke.velocityWidth || stroke.velocitySensitive);
      const inkWidths = responsive ? indices.map((index, runIndex) =>
        halfWidths[runIndex] * Math.max(0, Math.min(1,
          bristle.inkRemaining[index] / Math.max(0.001, bristle.load)))) : halfWidths;
      // A light continuous body plus an ink-filled core expresses depletion
      // without repeatedly layering translucent caps at every sample.
      const bodyAlpha = responsive ? bristleAlpha * 0.18 : bristleAlpha;
      for (const tile of tileOffsets) {
        if (colorLayer) {
          paintEnsoColoredRibbon(ctx, colorLayer, paint, bristle, run, halfWidths,
            tile, scale, torusSize, offsetX, offsetY, bodyAlpha,
            responsive ? (bristleAlpha - bodyAlpha) / Math.max(0.001, 1 - bodyAlpha) : null,
            (maskCtx, core) => drawEnsoRibbon(maskCtx, run, core ? inkWidths : halfWidths,
              tile, scale, 0, 0, lineCap));
          continue;
        }
        ctx.globalAlpha = bodyAlpha;
        drawEnsoRibbon(ctx, run, halfWidths, tile, scale, offsetX, offsetY, lineCap);
        if (responsive) {
          ctx.globalAlpha = (bristleAlpha - bodyAlpha) / Math.max(0.001, 1 - bodyAlpha);
          drawEnsoRibbon(ctx, run, inkWidths, tile, scale, offsetX, offsetY, lineCap);
        }
      }
    }
    // These fine broken paths follow the same centerline and normals as the
    // real bristles. They remain distinct from dot/stipple decorations.
    for (const run of bristle.sideRuns) {
      const ink = run.reduce((sum, point) => {
        const index = point.sourceIndex ?? Math.min(bristle.inkRemaining.length - 1,
          Math.round(point.t * (bristle.inkRemaining.length - 1)));
        return sum + Math.max(0.2, Math.min(1,
          bristle.inkRemaining[index] / Math.max(0.001, bristle.load)));
      }, 0) / run.length;
        const halfWidths = run.map(point =>
          bristle.thickness * 0.55 * (stroke.closedLoop || stroke.streaming ? 1 : getEnsoEndpointFactor(point.t)) / 2);
      for (const tile of tileOffsets) {
        if (colorLayer) {
          paintEnsoColoredRibbon(ctx, colorLayer, paint, bristle, run, halfWidths,
            tile, scale, torusSize, offsetX, offsetY,
            bristleAlpha * stroke.dryBrush * (0.35 + 0.4 * ink), null,
            maskCtx => drawEnsoRibbon(maskCtx, run, halfWidths, tile, scale, 0, 0, lineCap));
          continue;
        }
        ctx.globalAlpha = bristleAlpha * stroke.dryBrush * (0.35 + 0.4 * ink);
        drawEnsoRibbon(ctx, run, halfWidths, tile, scale, offsetX, offsetY, lineCap);
      }
    }
  }

  drawEnsoDryBrushDetails(
    ctx, stroke, brushWidths, torusSize, scale, offsetX, offsetY, brushAlpha, paint,
  );
  drawEnsoArrows(ctx, stroke, paint, torusSize, scale, offsetX, offsetY, brushAlpha);

  ctx.restore();
}

/** The same captured style/geometry pipeline is used for preview and export. */
export function drawEnsoBrush(
  ctx: CanvasRenderingContext2D,
  stroke: EnsoStroke,
  torusSize: TorusDims,
  scale = 1,
  offsetX = 0,
  offsetY = 0,
  lineCap: CanvasLineCap = "round",
): void {
  if (stroke.points.length < 2) return;
  const regular = stroke.renderMode === "line";
  const prepared = prepareEnsoStroke(regular
    ? { ...stroke, palette: "solid", opacityFade: 0 }
    : refineRecursiveStroke(stroke));
  const paint = createEnsoPaint(prepared);
  const colorLayer = !regular && paint.dynamicColor ? createEnsoColorLayer(torusSize, scale) : null;
  // Ghost copies and large outer hairs must stay inside the artwork square.
  // The screen canvas has margins; export and Undo only contain this square.
  ctx.save();
  ctx.beginPath();
  ctx.rect(offsetX, offsetY, periodX(torusSize) * scale, periodY(torusSize) * scale);
  ctx.clip();
  for (const rakeStroke of ensoRakeStrokes(prepared)) {
    if (regular) {
      const widths = regularLineWidths(rakeStroke, point => getEnsoWidthForSpeed(
        point.pointerSpeed ?? 0, rakeStroke.velocityWidthMin,
        rakeStroke.velocityWidthMax, rakeStroke.velocityWidthReverse));
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, margin = 0;
      for (let i = 0; i < rakeStroke.points.length; i++) {
        const p = rakeStroke.points[i];
        minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
        minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
        margin = Math.max(margin, widths[i] / 2);
      }
      ctx.save();
      ctx.globalAlpha *= rakeStroke.opacity;
      const tiles = getEnsoTileOffsets(minX, minY, maxX, maxY, margin + 1, torusSize);
      for (const run of regularLineRuns(rakeStroke, paint, widths)) {
        ctx.fillStyle = run.color;
        for (const tile of tiles) drawEnsoRibbon(ctx, run.points, run.halfWidths,
          tile, scale, offsetX, offsetY, lineCap);
      }
      drawEnsoArrows(ctx, rakeStroke, paint, torusSize, scale, offsetX, offsetY, ctx.globalAlpha);
      ctx.restore();
      continue;
    }
    drawEnsoStrokeLayer(ctx, rakeStroke, torusSize, scale, offsetX, offsetY, lineCap, paint, colorLayer);
  }
  ctx.restore();
}

/** Draws a light, non-destructive path guide on the separate overlay canvas. */
export function drawEnsoGuide(
  ctx: CanvasRenderingContext2D,
  points: readonly EnsoPoint[],
  start: { x: number; y: number } | null,
  torusSize: TorusDims,
  offsetX = 0,
  offsetY = 0,
  showSpeedDots = true,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(offsetX, offsetY, periodX(torusSize), periodY(torusSize));
  ctx.clip();
  ctx.strokeStyle = "rgba(255,255,255,0.48)";
  ctx.fillStyle = "rgba(255,255,255,0.58)";
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const guides = points.length > 1 ? points : start ? [start] : [];
  if (showSpeedDots && points.length > 0) {
    for (const point of createEnsoSpeedDots(points)) {
      for (const tile of getEnsoTileOffsets(point.x, point.y, point.x, point.y, 1.5, torusSize)) {
        ctx.beginPath();
        ctx.arc(offsetX + point.x + tile.x, offsetY + point.y + tile.y, 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (guides.length > 1) {
    const minX = Math.min(...guides.map(point => point.x));
    const minY = Math.min(...guides.map(point => point.y));
    const maxX = Math.max(...guides.map(point => point.x));
    const maxY = Math.max(...guides.map(point => point.y));
    for (const tile of getEnsoTileOffsets(minX, minY, maxX, maxY, 2, torusSize)) {
      ctx.beginPath();
      ctx.moveTo(offsetX + guides[0].x + tile.x, offsetY + guides[0].y + tile.y);
      for (let index = 1; index < guides.length; index++) {
        ctx.lineTo(offsetX + guides[index].x + tile.x, offsetY + guides[index].y + tile.y);
      }
      ctx.stroke();
    }
  } else if (start) {
    for (const tile of getEnsoTileOffsets(start.x, start.y, start.x, start.y, 3, torusSize)) {
      ctx.beginPath();
      ctx.arc(offsetX + start.x + tile.x, offsetY + start.y + tile.y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}
