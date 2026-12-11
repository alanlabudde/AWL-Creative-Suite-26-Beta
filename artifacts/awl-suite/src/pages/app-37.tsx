import { useRef, useState, useEffect, useCallback } from 'react';
import { Link } from 'wouter';
import { Home, Download, Play, Pause, RotateCcw, Layers, Plus, Minus, Upload } from 'lucide-react';
import { Slider } from '@/components/ui/slider';
import type { Joint } from './app37/harmonographMath';
import {
  scalePresetAmplitudes,
  PRESET_CIRCLE, PRESET_WIDE_ELLIPSE, PRESET_FIGURE_EIGHT, PRESET_TREFOIL,
  PRESET_CLASSIC_BASKET, PRESET_STAR_3_4, PRESET_BEATING_ELLIPSE, PRESET_IRRATIONAL_FILL,
  PRESET_LISSAJOUS_3_2, PRESET_ROSE_5_4, PRESET_DOUBLE_BEATING,
  PRESET_TRIPLE_COMPOUND, PRESET_TRIPLE_BREATHING, PRESET_OPEN_SPIRAL,
} from './app37/harmonographPresets';
import type { StepperState } from './app37/harmonographStepper';
import { createStepperState, advanceSteps } from './app37/harmonographStepper';
import type { DashConfig } from './app37/dashLogic';
import { DEFAULT_DASH_CONFIG } from './app37/dashLogic';
import type { CouplingConfig } from './app37/coupledHarmonograph';
import { evaluateCompoundPositions, COUPLING_OFF, COUPLING_ON } from './app37/coupledHarmonograph';
import type { DrawStyle } from './app37/drawStyle';
import {
  DEFAULT_DRAW_STYLE, MULTIPLY_STYLE, SCREEN_STYLE, DIFFERENCE_STYLE,
  applySegmentStyle,
} from './app37/drawStyle';
import { drawArm } from './app37/armAnimator';
import type { AxisShaper } from './app37/waveShaper';
import { DEFAULT_AXIS_SHAPER, applyWaveShapers, isShaperActive } from './app37/waveShaper';
import type { RegionFillConfig } from './app37/regionFill';
import { fillRegions } from './app37/regionFill';
import type { AttractorState, AttractorParams, AttractorType, BioMode } from './app37/attractorMath';
import { createAttractorState, advanceAttractor, randomizeAttractor, morphStep, BIO_MODE_DEFAULTS } from './app37/attractorMath';
import type { VelColorMode, VelNormalise, HarmoSegmentData } from './app37/velocityColor';
import { makeVelColorConfig, updateMaxima, updateHarmoMaxima, resetMaxima, colorPoint, colorSegment, velColorLabel } from './app37/velocityColor';
import { drawTorusLine } from './app6/torusDrawing';
import type { PhysarumAngleMode, PhysarumBrushMode, PhysarumConfig, PhysarumLook, PhysarumMetric, PhysarumQuality, PhysarumSeedMode, PhysarumVelocityPalette, PhysarumVelocityPaletteId } from './app37/physarum';
import {
  alignPhysarumAgents,
  clearPhysarumState,
  clearPhysarumSource,
  copyPhysarumAccumulation,
  copyPhysarumImage,
  copyPhysarumSource,
  createPhysarumState,
  buildPhysarumImageFieldFromPixels,
  clearPhysarumImage as clearPhysarumImageField,
  formatPhysarumAngles,
  parsePhysarumAngles,
  PHYSARUM_ANGLE_PRESETS,
  PHYSARUM_VELOCITY_PALETTES,
  physarumAgentCountForSeedMode,
  renderPhysarum,
  resamplePhysarumState,
  seedPhysarumAgentsFromSource,
  seedPhysarumAgentsFromImage,
  stampPhysarumSource,
  stepPhysarum,
} from './app37/physarum';
import type { LaplacianConfig, LaplacianState } from './app37/laplacian';
import {
  createLaplacianState,
  renderLaplacian,
  seedLaplacianFromCanvas,
  stepLaplacian,
} from './app37/laplacian';
import { saveCanvasAs } from '@/lib/saveWithWatermark';
import introPlate from '@assets/IMG_2272_1787140000983.png';

// ── Constants ────────────────────────────────────────────────────────────────
const TORUS_SIZE = 1200;  // offscreen torus canvas (also display size)
const MAX_AMP    = TORUS_SIZE / 2;  // 600px — max joint amplitude
const MAX_ZOOM   = 11;    // shared max for both harmonograph and attractor zoom sliders
const MAX_SPEED  = 11000; // shared max for both harmonograph steps/frame and attractor pts/frame
const PHYSARUM_DRAFT_SIZE = 240;
const PHYSARUM_SIZE = 360; // standard simulation resolution; rendered to the 1200px torus canvas
const PHYSARUM_HIGH_SIZE = 512;
const LAPLACIAN_SIZE = 240;
const FINAL_EXPORT_SIZES = [1200, 1800, 2400, 3200] as const;
const DEFAULT_EXPORT_SIZE = 2400;
const PHYSARUM_TRAIL_WIDTH_PER_BRUSH_PIXEL = 1 / 6;

function physarumSizeForQuality(quality: PhysarumQuality): number {
  if (quality === 'draft') return PHYSARUM_DRAFT_SIZE;
  if (quality === 'high') return PHYSARUM_HIGH_SIZE;
  return PHYSARUM_SIZE;
}

const DEFAULT_PHYSARUM_CONFIG: PhysarumConfig = {
  width: PHYSARUM_DRAFT_SIZE,
  height: PHYSARUM_DRAFT_SIZE,
  agentCount: 1800,
  seedMode: 'uniform',
  randomSeed: 42,
  quality: 'draft',
  stepsPerFrame: 2,
  speed: 3,
  sensorDistance: 7,
  sensorAngle: Math.PI / 5,
  angleMode: 'free',
  angleSet: [],
  turnStrength: 0.72,
  deposit: 0.12,
  trailWidth: 2,
  diffusion: 0.18,
  diffusionEnabled: false,
  collisionEnabled: false,
  bounceSensitivity: 0.5,
  decay: 0.01,
  maxTrail: 1.5,
  initialDeposit: 0.18,
  sourceInfluence: 1.15,
  imageInfluence: 1.1,
  imageContrast: 1,
  imageInvert: false,
  imageEdgeEnabled: false,
  imageEdgeInfluence: 0.8,
  look: 'velocity',
  metric: 'angular',
  baseColor: '#55d6c2',
  backgroundColor: '#000000',
  opacity: 0.95,
  contrast: 16,
  inkThreshold: 0.24,
  velocityMix: 0.85,
  velocityPaletteId: 'teal-current',
  velocityStops: ['#061b1d', '#0f625d', '#35c9af', '#c5f6d7'],
  accumulate: false,
};

const DEFAULT_LAPLACIAN_CONFIG: LaplacianConfig = {
  width: 480,
  height: 480,
  smoothingStrength: 0.2,
  stepsPerSecond: 2.5,
  maxSteps: 1024,
  opacity: 0.82,
};

function physarumPalettePreview(palette: PhysarumVelocityPalette): string {
  const bandCount = Math.max(1, Math.floor(palette.bands ?? palette.stops.length));
  if (palette.kind === 'smooth') {
    return `linear-gradient(90deg, ${palette.stops.join(', ')})`;
  }
  const segments: string[] = [];
  for (let index = 0; index < bandCount; index++) {
    const start = (index / bandCount) * 100;
    const end = ((index + 1) / bandCount) * 100;
    const color = palette.stops[index % palette.stops.length];
    segments.push(`${color} ${start}%, ${color} ${end}%`);
  }
  return `linear-gradient(90deg, ${segments.join(', ')})`;
}

const HARMONO_INK_SPEED_SAMPLES = 720;
const GOLDEN_RATIO = (1 + Math.sqrt(5)) / 2;
const GOLDEN_ANGLE = (Math.PI * 2) / GOLDEN_RATIO;

interface HarmonoInkSpeedStats {
  samples: Float32Array;
  index: number;
  count: number;
  low: number;
  high: number;
}

function createHarmonoInkSpeedStats(): HarmonoInkSpeedStats {
  return {
    samples: new Float32Array(HARMONO_INK_SPEED_SAMPLES),
    index: 0,
    count: 0,
    low: 0,
    high: 1,
  };
}

function resetHarmonoInkSpeedStats(stats: HarmonoInkSpeedStats): void {
  stats.samples.fill(0);
  stats.index = 0;
  stats.count = 0;
  stats.low = 0;
  stats.high = 1;
}

function updateHarmonoInkSpeedStats(
  stats: HarmonoInkSpeedStats,
  segments: readonly { speed: number }[],
): void {
  for (const segment of segments) {
    if (!Number.isFinite(segment.speed) || segment.speed < 0) continue;
    stats.samples[stats.index] = segment.speed;
    stats.index = (stats.index + 1) % HARMONO_INK_SPEED_SAMPLES;
    stats.count = Math.min(stats.count + 1, HARMONO_INK_SPEED_SAMPLES);
  }
  if (stats.count < 24) return;

  const sorted: number[] = [];
  for (let index = 0; index < stats.count; index++) sorted.push(stats.samples[index]);
  sorted.sort((a, b) => a - b);
  const low = sorted[Math.floor((stats.count - 1) * 0.05)];
  const high = sorted[Math.floor((stats.count - 1) * 0.95)];
  if (Number.isFinite(low) && Number.isFinite(high) && high > low + 1e-6) {
    stats.low = low;
    stats.high = high;
  }
}

function velocityInkMapping(
  style: DrawStyle,
  speed: number,
  stats: HarmonoInkSpeedStats,
): { width: number; speedT: number } {
  const minWidth = Math.max(-12, Math.min(37, style.velocityInkMinWidth ?? 1));
  const maxWidth = Math.max(-12, Math.min(37, style.velocityInkMaxWidth ?? 6));
  const low = Math.min(minWidth, maxWidth);
  const high = Math.max(minWidth, maxWidth);
  const speedSpan = stats.high - stats.low;
  const rawSpeedT = stats.count < 24 || speedSpan <= 1e-6
    ? 0.5
    : Math.max(0, Math.min(1, (speed - stats.low) / speedSpan));
  const speedT = style.velocityInkInverse ? 1 - rawSpeedT : rawSpeedT;
  return { width: low + (high - low) * speedT, speedT: rawSpeedT };
}

function blendStrokeColors(first: string, second: string, amount: number): string {
  const parse = (value: string): [number, number, number] | null => {
    const hex = value.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (hex) {
      const raw = hex[1].length === 3
        ? hex[1].split('').map(char => char + char).join('')
        : hex[1];
      return [parseInt(raw.slice(0, 2), 16), parseInt(raw.slice(2, 4), 16), parseInt(raw.slice(4, 6), 16)];
    }
    const rgb = value.match(/^rgb\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*\)$/i);
    return rgb ? [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])] : null;
  };
  const a = parse(first);
  const b = parse(second);
  if (!a || !b) return second;
  const t = Math.max(0, Math.min(1, amount));
  return `rgb(${Math.round(a[0] + (b[0] - a[0]) * t)},${Math.round(a[1] + (b[1] - a[1]) * t)},${Math.round(a[2] + (b[2] - a[2]) * t)})`;
}

function stableInkRandom(seed: number): number {
  const value = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return value - Math.floor(value);
}

function drawHarmonoTorusCircle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  torusSize: number,
): void {
  const minTileX = Math.floor((x - radius) / torusSize);
  const maxTileX = Math.floor((x + radius) / torusSize);
  const minTileY = Math.floor((y - radius) / torusSize);
  const maxTileY = Math.floor((y + radius) / torusSize);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, torusSize, torusSize);
  ctx.clip();
  for (let tx = minTileX; tx <= maxTileX; tx++) {
    for (let ty = minTileY; ty <= maxTileY; ty++) {
      ctx.beginPath();
      ctx.arc(x - tx * torusSize, y - ty * torusSize, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawHarmonoNegativeSegment(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  negativeWidth: number,
  torusSize: number,
): void {
  const length = Math.hypot(x1 - x0, y1 - y0);
  const dotRadius = Math.max(0.45, Math.min(2.4, 0.5 + Math.abs(negativeWidth) * 0.14));
  const negativeSpace = 2.5 + Math.abs(negativeWidth) * 2.2;
  const spacing = dotRadius * 2 + negativeSpace;
  const count = Math.max(1, Math.ceil(length / spacing));
  ctx.save();
  ctx.fillStyle = ctx.strokeStyle;
  for (let index = 0; index < count; index++) {
    const t = count === 1 ? 0.5 : (index + 0.5) / count;
    drawHarmonoTorusCircle(
      ctx,
      x0 + (x1 - x0) * t,
      y0 + (y1 - y0) * t,
      dotRadius,
      torusSize,
    );
  }
  ctx.restore();
}

function updateHarmonoPool(
  pool: Float32Array,
  x: number,
  y: number,
  curvature: number,
  speedT: number,
  torusSize: number,
): number {
  const px = ((Math.floor(x) % torusSize) + torusSize) % torusSize;
  const py = ((Math.floor(y) % torusSize) + torusSize) % torusSize;
  const index = py * torusSize + px;
  const previous = pool[index];
  const visitDeposit = 0.006 + curvature * 0.018 + (1 - speedT) * 0.008;
  pool[index] = Math.min(1, previous * 0.997 + visitDeposit);
  let neighbourhood = previous;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const nx = (px + dx + torusSize) % torusSize;
      const ny = (py + dy + torusSize) % torusSize;
      neighbourhood = Math.max(neighbourhood, pool[ny * torusSize + nx]);
    }
  }
  return Math.max(0, Math.min(1, neighbourhood));
}

function drawHarmonoSpeckles(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  amount: number,
  poolSignal: number,
  curvature: number,
  minWidth: number,
  maxWidth: number,
  seed: number,
  torusSize: number,
): void {
  const normalizedAmount = Math.max(0, Math.min(1, amount / 100));
  const expected = normalizedAmount * (3 + poolSignal * 3);
  const count = Math.floor(expected)
    + (stableInkRandom(seed + 0.31) < expected % 1 ? 1 : 0);
  if (count <= 0) return;
  const dx = x1 - x0;
  const dy = y1 - y0;
  const length = Math.max(0.001, Math.hypot(dx, dy));
  const normalX = -dy / length;
  const normalY = dx / length;
  const speckleMinWidth = Math.max(0.45, Math.min(37, minWidth < 0 ? 0.45 : minWidth));
  const speckleMaxWidth = Math.max(speckleMinWidth, Math.min(37, maxWidth));
  const sizeRange = speckleMaxWidth - speckleMinWidth;
  ctx.save();
  ctx.fillStyle = ctx.strokeStyle;
  for (let index = 0; index < count; index++) {
    const randomA = stableInkRandom(seed + index * 1.71);
    const randomB = stableInkRandom(seed + index * 2.43 + 9.1);
    const randomC = stableInkRandom(seed + index * 3.19 + 21.7);
    const goldenT = ((index + 1) * GOLDEN_RATIO + randomA * 0.32) % 1;
    const goldenAngle = index * GOLDEN_ANGLE + stableInkRandom(seed + 41.3) * Math.PI * 2;
    const jitterRadius = (0.35 + Math.sqrt(randomB) * 0.65)
      * Math.min(14, 1.2 + maxWidth * 0.12 + curvature * 6 + poolSignal * 10);
    const alongJitter = (randomC - 0.5) * Math.min(length * 0.18, 10);
    const t = 0.1 + goldenT * 0.8;
    const centerX = x0 + dx * t + (dx / length) * alongJitter;
    const centerY = y0 + dy * t + (dy / length) * alongJitter;
    const dotX = centerX + Math.cos(goldenAngle) * jitterRadius;
    const dotY = centerY + Math.sin(goldenAngle) * jitterRadius;
    const sizeT = ((index + 1) * GOLDEN_RATIO + randomC * 0.22) % 1;
    const speckleWidth = speckleMinWidth + sizeRange * sizeT;
    const radius = Math.max(0.225, speckleWidth * 0.5);
    ctx.globalAlpha = Math.max(0.08, Math.min(0.65, 0.16 + normalizedAmount * 0.3 + poolSignal * 0.22));
    drawHarmonoTorusCircle(ctx, dotX, dotY, radius, torusSize);
  }
  ctx.restore();
}

function trailWidthForBrushRadius(radius: number): number {
  return Math.max(0.5, Math.min(8, radius * PHYSARUM_TRAIL_WIDTH_PER_BRUSH_PIXEL));
}

function brushRadiusForTrailWidth(width: number): number {
  return Math.max(2, Math.min(42, width / PHYSARUM_TRAIL_WIDTH_PER_BRUSH_PIXEL));
}

type PhysarumRecipeValues = Pick<
  PhysarumConfig,
  'agentCount' | 'speed' | 'sensorDistance' | 'sensorAngle'
  | 'turnStrength' | 'deposit' | 'diffusion' | 'decay'
>;

interface PhysarumRecipe {
  id: string;
  label: string;
  description: string;
  values: PhysarumRecipeValues;
}

const physarumDegrees = (degrees: number): number => degrees * Math.PI / 180;

const PHYSARUM_RECIPES: readonly PhysarumRecipe[] = [
  {
    id: 'fine-whisper',
    label: 'Fine Whisper',
    description: 'Sparse, delicate lines with long sensors and gentle decay.',
    values: { agentCount: 450, speed: 0.45, sensorDistance: 12, sensorAngle: physarumDegrees(35), turnStrength: 0.25, deposit: 0.06, diffusion: 0.08, decay: 0.045 },
  },
  {
    id: 'delicate-lace',
    label: 'Delicate Lace',
    description: 'Light, closely woven trails with restrained movement.',
    values: { agentCount: 900, speed: 0.65, sensorDistance: 6, sensorAngle: physarumDegrees(25), turnStrength: 0.55, deposit: 0.08, diffusion: 0.12, decay: 0.025 },
  },
  {
    id: 'balanced-organic',
    label: 'Balanced Organic',
    description: 'The middle-ground organic starting point.',
    values: { agentCount: 1800, speed: 1.15, sensorDistance: 7, sensorAngle: physarumDegrees(36), turnStrength: 0.72, deposit: 0.12, diffusion: 0.18, decay: 0.018 },
  },
  {
    id: 'fast-filaments',
    label: 'Fast Filaments',
    description: 'Quicker, longer-reaching agents that sketch energetic threads.',
    values: { agentCount: 1200, speed: 2.2, sensorDistance: 10, sensorAngle: physarumDegrees(30), turnStrength: 0.45, deposit: 0.08, diffusion: 0.10, decay: 0.035 },
  },
  {
    id: 'dense-bloom',
    label: 'Dense Bloom',
    description: 'A crowded, richly fed field that fills quickly.',
    values: { agentCount: 3000, speed: 1.0, sensorDistance: 5, sensorAngle: physarumDegrees(55), turnStrength: 0.80, deposit: 0.18, diffusion: 0.30, decay: 0.012 },
  },
  {
    id: 'long-veins',
    label: 'Long Veins',
    description: 'Far-sensing agents favor persistent elongated routes.',
    values: { agentCount: 1400, speed: 0.8, sensorDistance: 18, sensorAngle: physarumDegrees(45), turnStrength: 0.60, deposit: 0.10, diffusion: 0.25, decay: 0.012 },
  },
  {
    id: 'nervous-fray',
    label: 'Nervous Fray',
    description: 'Short-sensing, lightly committed motion with visible breakup.',
    values: { agentCount: 900, speed: 1.8, sensorDistance: 3, sensorAngle: physarumDegrees(75), turnStrength: 0.20, deposit: 0.16, diffusion: 0.04, decay: 0.055 },
  },
  {
    id: 'soft-cloud',
    label: 'Soft Cloud',
    description: 'Slow agents and high diffusion create a broad atmospheric field.',
    values: { agentCount: 2400, speed: 0.55, sensorDistance: 9, sensorAngle: physarumDegrees(90), turnStrength: 0.90, deposit: 0.07, diffusion: 0.45, decay: 0.008 },
  },
  {
    id: 'fine-lattice',
    label: 'Fine Lattice',
    description: 'Moderate population with firm turns and low spread.',
    values: { agentCount: 700, speed: 1.4, sensorDistance: 4, sensorAngle: physarumDegrees(20), turnStrength: 0.85, deposit: 0.15, diffusion: 0.06, decay: 0.030 },
  },
  {
    id: 'slow-rivers',
    label: 'Slow Rivers',
    description: 'Very slow, long-sensing flow with calm persistence.',
    values: { agentCount: 1600, speed: 0.3, sensorDistance: 20, sensorAngle: physarumDegrees(60), turnStrength: 0.65, deposit: 0.05, diffusion: 0.36, decay: 0.010 },
  },
];

// ── Arm A presets ─────────────────────────────────────────────────────────────
const PRESET_WIDE_SINGLE: Joint[] = [
  { freqX: 3.0, freqY: 2.0, ampX: 440, ampY: 440, phaseX: 0, phaseY: Math.PI / 2, dampX: 0, dampY: 0 },
];

// Basic: classic single-joint Lissajous / harmonic shapes — good starting point
const ARM_A_BASIC: { label: string; joints: Joint[] }[] = [
  { label: 'Circle',    joints: PRESET_CIRCLE },
  { label: 'Ellipse',   joints: PRESET_WIDE_ELLIPSE },
  { label: 'Figure-8',  joints: PRESET_FIGURE_EIGHT },
  { label: 'Trefoil',   joints: PRESET_TREFOIL },
  { label: 'Basket',    joints: PRESET_CLASSIC_BASKET },
  { label: 'Star 3:4',  joints: PRESET_STAR_3_4 },
  { label: 'Beating',   joints: PRESET_BEATING_ELLIPSE },
  { label: 'Fill',      joints: PRESET_IRRATIONAL_FILL },
];

// Compound: multi-joint shapes that combine oscillations
const ARM_A_COMPOUND: { label: string; joints: Joint[] }[] = [
  { label: 'Wide',      joints: PRESET_WIDE_SINGLE },
  { label: 'Lissajous', joints: PRESET_LISSAJOUS_3_2 },
  { label: 'Rose',      joints: PRESET_ROSE_5_4 },
  { label: 'Double',    joints: PRESET_DOUBLE_BEATING },
  { label: 'Triple',    joints: PRESET_TRIPLE_COMPOUND },
  { label: 'Breathing', joints: PRESET_TRIPLE_BREATHING },
  { label: 'Spiral',    joints: PRESET_OPEN_SPIRAL },
];

// ── Arm B presets ─────────────────────────────────────────────────────────────
const ARM_B_PRESETS: { label: string; joints: Joint[] }[] = [
  { label: 'Off',      joints: [] },
  { label: 'Slow',     joints: [{ freqX: 0.7, freqY: 1.1, ampX: 150, ampY: 150, phaseX: 0, phaseY: 0.5, dampX: 0, dampY: 0 }] },
  { label: 'Medium',   joints: [{ freqX: 3.1, freqY: 2.3, ampX: 150, ampY: 150, phaseX: 0, phaseY: 1.2, dampX: 0, dampY: 0 }] },
  { label: 'Fast',     joints: [{ freqX: 7.3, freqY: 4.9, ampX: 150, ampY: 150, phaseX: 0, phaseY: 0,   dampX: 0, dampY: 0 }] },
  { label: 'Scribble', joints: [
    { freqX: 7.3, freqY: 4.9, ampX: 150, ampY: 90, phaseX: 0,   phaseY: 0,   dampX: 0, dampY: 0 },
    { freqX: 4.1, freqY: 2.7, ampX: 90,  ampY: 120, phaseX: 1.5, phaseY: 2.1, dampX: 0, dampY: 0 },
  ]},
];

// ── Style presets ─────────────────────────────────────────────────────────────
const STYLE_PRESETS: { label: string; style: DrawStyle }[] = [
  { label: 'Default',    style: DEFAULT_DRAW_STYLE },
  { label: 'Multiply',   style: MULTIPLY_STYLE },
  { label: 'Screen',     style: SCREEN_STYLE },
  { label: 'Difference', style: DIFFERENCE_STYLE },
];

const BLEND_MODES = [
  'source-over','multiply','screen','overlay','difference',
  'soft-light','hard-light','color-dodge','color-burn','lighter','exclusion',
] as const;

const SPEED_MODES = ['off','brightness','saturation','hue','lineWidth'] as const;
const FILL_MODES  = ['opArtBW','random','primary','fourColor'] as const;

// ── Preset save / load ────────────────────────────────────────────────────────
interface App37Preset {
  id: string;
  name: string;
  savedAt: number;
  armAJoints: Joint[];
  armBJoints: Joint[];
  coupling: CouplingConfig;
  drawStyle: DrawStyle;
  dashConfig: DashConfig;
  tableRotEnabled: boolean;
  tableRotSpeed: number;
  dt: number;
  stepsPerFrame: number;
  randomStart: boolean;
  // Physarum angle lock (optional — old presets omit these)
  physarumAngleMode?: PhysarumAngleMode;
  physarumAngleSet?: number[];
  physarumDiffusionEnabled?: boolean;
  physarumCollisionEnabled?: boolean;
  physarumBounceSensitivity?: number;
  physarumBaseColor?: string;
  physarumBackgroundColor?: string;
  physarumContrast?: number;
  physarumVelocityMix?: number;
  physarumVelocityPaletteId?: PhysarumVelocityPaletteId;
  physarumTrailWidth?: number;
  // attractor fields (optional — old presets omit these)
  attractorMode?: boolean;
  attractorType?: AttractorType;
  attractorParams?: AttractorParams;
  attractorIter?: number;
  attractorZoom?: number;
  attractorStretchX?: number;
  attractorStretchY?: number;
  // wave shaper fields (optional — old presets omit these)
  shaperX?: AxisShaper;
  shaperY?: AxisShaper;
  // harmonograph zoom / stretch (optional — old presets omit these)
  harmonoZoom?: number;
  harmonoStretchX?: number;
  harmonoStretchY?: number;
  // attractor velocity colour (optional — old presets omit these)
  velColorMode?: VelColorMode;
  velNormalise?: VelNormalise;
  velStops?: [string,string,string,string];
  velBands?: number;
  lyapGain?: number;
  lyapBias?: number;
  // harmonograph velocity colour (optional — old presets omit these)
  harVelMode?: VelColorMode;
  harVelNormalise?: VelNormalise;
  harVelStops?: [string,string,string,string];
  harVelBands?: number;
  // harmonograph speed (optional — old presets fall back to stepsPerFrame)
  harmonoSteps?: number;
  crazyMode?: boolean;
  crazySteps?: number;
}

const PRESET_LS_KEY = 'app37_presets_v1';

function lsLoadPresets(): App37Preset[] {
  try { return JSON.parse(localStorage.getItem(PRESET_LS_KEY) || '[]'); }
  catch { return []; }
}
function lsSavePresets(list: App37Preset[]) {
  try { localStorage.setItem(PRESET_LS_KEY, JSON.stringify(list)); }
  catch { alert('Storage full — delete some presets first.'); }
}

// ── Bio-mode quick-style presets ──────────────────────────────────────────────
const BIO_QUICKSETS: { label: string; color: string; type: AttractorType; params: Partial<AttractorParams> }[] = [
  {
    label: '🫧 Soap Bubbles',
    color: '#1a3a5a',
    type: 'clifford',
    // absfold folds sin() lobes to |sin()|, creating bright seam lines at every
    // zero-crossing — the lines form a cellular grid that reads as bubble walls.
    // blend=1.0 so the seams are as bright as possible; dense Clifford params
    // fill the space so the cells are all visible.
    params: { a: -1.4, b: 1.6, c: 1.0, d: 0.7, bioMode: 'absfold', bioBlend: 1.0, bioP1: 0, bioP2: 0, tanhWeight: 1.0 },
  },
  {
    label: '🪶 FM Feather',
    color: '#1a3a2a',
    type: 'dejong',
    params: { a: -2.24, b: 0.43, c: -0.65, d: -2.43, bioMode: 'fm', bioBlend: 0.72, bioP1: 3, bioP2: 1, tanhWeight: 0.72 },
  },
  {
    label: '🧫 Cell Membrane',
    color: '#2a1a3a',
    type: 'clifford',
    params: { a: 1.5, b: -1.8, c: 1.6, d: 0.9, bioMode: 'absfold', bioBlend: 0.85, bioP1: 1, bioP2: 1, tanhWeight: 0.85 },
  },
  {
    label: '🎼 Silk Stripes',
    color: '#2a2a1a',
    type: 'clifford',
    params: { a: 1.7, b: 1.7, c: 0.6, d: 1.2, bioMode: 'harmonic', bioBlend: 0.75, bioP1: 0.15, bioP2: 8, tanhWeight: 0.75 },
  },
];

// ── Helpers ───────────────────────────────────────────────────────────────────
function bgIsLight(hex: string): boolean {
  const c = hex.replace('#','');
  const n = parseInt(c.length === 3 ? c.split('').map(x=>x+x).join('') : c, 16) || 0;
  const r = (n>>16)&255, g = (n>>8)&255, b = n&255;
  return (r*0.299 + g*0.587 + b*0.114) > 128;
}

function clamp(v: number, lo: number, hi: number) { return Math.max(lo, Math.min(hi, v)); }

function yieldToBrowser(): Promise<void> {
  return new Promise(resolve => window.setTimeout(resolve, 0));
}

/**
 * Convert the retained full-resolution bitmap into a square toroidal source
 * field. Preview calls use the active simulation size; export calls use the
 * requested output size so the bitmap is never permanently downsampled.
 */
function buildPhysarumImageField(
  bitmap: ImageBitmap,
  width: number,
  height: number,
  invert: boolean,
  contrast: number,
  edgeEnabled: boolean,
  edgeInfluence: number,
): Float32Array {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new Float32Array(width * height);
  const scale = Math.max(width / bitmap.width, height / bitmap.height);
  const drawWidth = bitmap.width * scale;
  const drawHeight = bitmap.height * scale;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(bitmap, (width - drawWidth) * 0.5, (height - drawHeight) * 0.5, drawWidth, drawHeight);
  return buildPhysarumImageFieldFromPixels(
    ctx.getImageData(0, 0, width, height).data,
    width,
    height,
    invert,
    contrast,
    edgeEnabled,
    edgeInfluence,
  );
}

/** Interpolate across N hex colour stops at position t ∈ [0,1]. */
function lerpGradient(stops: readonly string[], t: number): string {
  t = Math.max(0, Math.min(1, t));
  const n = stops.length;
  if (n === 1) return stops[0];
  const seg = t * (n - 1);
  const i   = Math.min(Math.floor(seg), n - 2);
  const f   = seg - i;
  const parse = (h: string) => {
    const c = h.replace('#', '').padStart(6, '0');
    return [parseInt(c.slice(0,2),16), parseInt(c.slice(2,4),16), parseInt(c.slice(4,6),16)] as const;
  };
  const [r1,g1,b1] = parse(stops[i]);
  const [r2,g2,b2] = parse(stops[i+1]);
  const r = Math.round(r1 + (r2-r1)*f);
  const g = Math.round(g1 + (g2-g1)*f);
  const b = Math.round(b1 + (b2-b1)*f);
  return `rgb(${r},${g},${b})`;
}

function defaultJoint(): Joint {
  return { freqX: 2.0, freqY: 3.0, ampX: 200, ampY: 200, phaseX: 0, phaseY: 0, dampX: 0, dampY: 0,
           loop: true, loopCeiling: 2.0 };
}

// ── Shared styles ─────────────────────────────────────────────────────────────
const SEC  = { borderTop: '1px solid #1e2035', paddingTop: 10, marginTop: 10 } as const;
const LROW = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 } as const;
const LBL  = { fontSize: 11, color: '#7080a0', letterSpacing: '0.06em', textTransform: 'uppercase' as const };
const VAL  = { fontSize: 11, color: '#a0b0cc' };

// ── JointEditor ───────────────────────────────────────────────────────────────
interface JointEditorProps {
  index: number;
  joint: Joint;
  canRemove: boolean;
  onChange: (i: number, j: Joint) => void;
  onRemove: (i: number) => void;
  btnSel: React.CSSProperties;
  btnUnsel: React.CSSProperties;
}

function JointEditor({ index, joint, canRemove, onChange, onRemove, btnSel, btnUnsel }: JointEditorProps) {
  const patch = (p: Partial<Joint>) => onChange(index, { ...joint, ...p });
  const draws = joint.draws !== false; // default true

  return (
    <div style={{ marginBottom: 10, padding: '6px 8px', background: '#0a0f1f', borderRadius: 5, border: `1px solid ${draws ? '#1a3a2a' : '#1a2240'}` }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: 10, color: '#5070a0', fontWeight: 700, letterSpacing: '0.08em' }}>
            JOINT {index + 1}
          </span>
          {/* Draw toggle — pen icon */}
          <button
            onClick={() => patch({ draws: !draws })}
            title={draws ? 'Click to stop drawing at this joint' : 'Click to draw at this joint'}
            style={{
              padding: '1px 6px', fontSize: 10, borderRadius: 3, cursor: 'pointer', border: 'none',
              background: draws ? '#0d2a1a' : '#1a1a2a',
              color: draws ? '#40d080' : '#3a4060',
            }}
          >✏ {draws ? 'draws' : 'off'}</button>
        </div>
        {canRemove && (
          <button
            onClick={() => onRemove(index)}
            title="Remove this joint"
            style={{
              padding: '3px 8px', fontSize: 11, borderRadius: 4, cursor: 'pointer', border: '1px solid #5a2020',
              background: '#2a0e0e', color: '#ff6060', fontWeight: 700,
            }}
          >✕</button>
        )}
      </div>

      {/* freqX */}
      <div style={LROW}>
        <span style={LBL}>Freq X</span>
        <span style={VAL}>{joint.freqX.toFixed(2)}</span>
      </div>
      <Slider min={0.1} max={10} step={0.05}
        value={[joint.freqX]}
        onValueChange={([v]) => patch({ freqX: v })}
        className="mb-2"
      />

      {/* freqY */}
      <div style={LROW}>
        <span style={LBL}>Freq Y</span>
        <span style={VAL}>{joint.freqY.toFixed(2)}</span>
      </div>
      <Slider min={0.1} max={10} step={0.05}
        value={[joint.freqY]}
        onValueChange={([v]) => patch({ freqY: v })}
        className="mb-2"
      />

      {/* Amplitude (linked X=Y) */}
      <div style={LROW}>
        <span style={LBL}>Amplitude</span>
        <span style={VAL}>{Math.round(joint.ampX)}px</span>
      </div>
      <Slider min={5} max={MAX_AMP} step={5}
        value={[joint.ampX]}
        onValueChange={([v]) => patch({ ampX: v, ampY: v })}
        className="mb-2"
      />

      {/* Phase X */}
      <div style={LROW}>
        <span style={LBL}>Phase X</span>
        <span style={VAL}>{joint.phaseX.toFixed(2)}</span>
      </div>
      <Slider min={0} max={Math.PI * 2} step={0.05}
        value={[joint.phaseX]}
        onValueChange={([v]) => patch({ phaseX: v })}
        className="mb-2"
      />

      {/* Phase Y */}
      <div style={LROW}>
        <span style={LBL}>Phase Y</span>
        <span style={VAL}>{joint.phaseY.toFixed(2)}</span>
      </div>
      <Slider min={0} max={Math.PI * 2} step={0.05}
        value={[joint.phaseY]}
        onValueChange={([v]) => patch({ phaseY: v })}
        className="mb-2"
      />

      {/* Damp — negative = expand, zero = stable, positive = decay */}
      <div style={LROW}>
        <span style={LBL}>Damp</span>
        <span style={{ fontSize: 11, color: joint.dampX < 0 ? '#60d080' : joint.dampX > 0 ? '#c07050' : '#a0b0cc' }}>
          {joint.dampX < -0.00005 ? '▲ expand' : joint.dampX > 0.00005 ? '▼ decay' : '● stable'}&nbsp;{Math.abs(joint.dampX).toFixed(4)}
        </span>
      </div>
      <Slider min={-0.02} max={0.02} step={0.0002}
        value={[joint.dampX]}
        onValueChange={([v]) => patch({ dampX: v, dampY: v })}
        className="mb-2"
      />

      {/* Loop */}
      <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', marginTop: 2, marginBottom: joint.loop ? 6 : 0 }}>
        <input
          type="checkbox"
          checked={!!joint.loop}
          onChange={e => patch({ loop: e.target.checked })}
        />
        <span style={{ fontSize: 10, color: joint.loop ? '#6ae0d0' : '#6080a0' }}>
          Loop (breathes amplitude)
        </span>
      </label>

      {joint.loop && (
        <>
          {/* Loop Floor — minimum amplitude */}
          <div style={LROW}>
            <span style={LBL}>Floor (min amp)</span>
            <span style={VAL}>{Math.round((joint.loopFloor ?? 0) * 100)}%</span>
          </div>
          <div style={{ fontSize: 10, color: '#3a5060', marginBottom: 4 }}>0% = collapses to point · 50% = stays half-full</div>
          <Slider min={0} max={0.95} step={0.01}
            value={[joint.loopFloor ?? 0]}
            onValueChange={([v]) => patch({ loopFloor: v })}
            className="mb-2"
          />

          {/* Loop Ceiling — maximum amplitude (>100% expands beyond torus boundary) */}
          <div style={LROW}>
            <span style={LBL}>Ceiling (max amp)</span>
            <span style={VAL}>{Math.round((joint.loopCeiling ?? 1) * 100)}%</span>
          </div>
          <div style={{ fontSize: 10, color: '#3a5060', marginBottom: 4 }}>100% = stays inside box · above 100% = expands outside</div>
          <Slider min={1} max={3} step={0.05}
            value={[joint.loopCeiling ?? 1]}
            onValueChange={([v]) => patch({ loopCeiling: v })}
            className="mb-2"
          />
        </>
      )}

      {/* Ring Gap — always visible; controls spacing between successive loop passes */}
      {(() => {
        const floor    = joint.loopFloor ?? 0;
        const denom    = (1 - floor) * Math.PI * Math.max(1, joint.ampX) / Math.max(0.01, joint.freqX);
        const curSpeed = joint.loopSpeed ?? Math.max(0.001, Math.abs(joint.dampX));
        const gapPx    = Math.round(curSpeed * denom);
        return (
          <>
            <div style={LROW}>
              <span style={LBL}>Ring Gap</span>
              <span style={VAL}>≈ {Math.max(1, gapPx)} px</span>
            </div>
            <div style={{ fontSize: 10, color: '#3a5060', marginBottom: 4 }}>
              {joint.loop ? 'space between successive loop passes' : 'active when Loop is on'}
            </div>
            <Slider min={1} max={200} step={1}
              value={[Math.min(200, Math.max(1, gapPx))]}
              onValueChange={([g]) => {
                const newSpeed = denom > 0 ? g / denom : 0.01;
                patch({ loopSpeed: Math.min(0.5, Math.max(0.0001, newSpeed)) });
              }}
              className="mb-2"
            />
          </>
        );
      })()}
    </div>
  );
}

// ── Component ─────────────────────────────────────────────────────────────────
export default function App37() {
  const [showIntroPlate, setShowIntroPlate] = useState(true);

  // Canvas refs
  const torusCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const torusCtxRef    = useRef<CanvasRenderingContext2D | null>(null);
  const physarumCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const physarumStateRef  = useRef<ReturnType<typeof createPhysarumState> | null>(null);
  const physarumRenderFrameRef = useRef(0);
  const physarumRenderQueuedRef = useRef(false);
  const physarumDrawingRef = useRef(false);
  const physarumDrawEnabledRef = useRef(false);
  const physarumBrushModeRef = useRef<PhysarumBrushMode>('paint');
  const physarumBrushRadiusRef = useRef(12);
  const physarumBrushStrengthRef = useRef(0.72);
  const physarumLastPointRef = useRef<{ x: number; y: number } | null>(null);
  const physarumLastProceduralSeedRef = useRef<Exclude<PhysarumSeedMode, 'drawing' | 'image'>>('uniform');
  const physarumLastNonImageSeedRef = useRef<Exclude<PhysarumSeedMode, 'image'>>('uniform');
  const physarumHasDrawingRef = useRef(false);
  const physarumImageBitmapRef = useRef<ImageBitmap | null>(null);
  const physarumImageInputRef = useRef<HTMLInputElement | null>(null);
  const laplacianImageInputRef = useRef<HTMLInputElement | null>(null);
  const physarumImageNameRef = useRef('');
  const displayRef     = useRef<HTMLCanvasElement | null>(null);
  const overlayRef     = useRef<HTMLCanvasElement | null>(null);
  const laplacianCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const laplacianStateRef = useRef<LaplacianState | null>(null);
  const laplacianActiveRef = useRef(false);
  const laplacianRafRef = useRef(0);
  const laplacianLastTimeRef = useRef<number | null>(null);

  // Mutable loop refs
  const stepperRef  = useRef<StepperState | null>(null);
  const playingRef  = useRef(true);
  const rafRef      = useRef(0);
  const armARef     = useRef<Joint[]>([]);
  const armBRef     = useRef<Joint[]>([]);
  const couplingRef = useRef<CouplingConfig>(COUPLING_OFF);
  const styleRef    = useRef<DrawStyle>(DEFAULT_DRAW_STYLE);
  const dashRef     = useRef<DashConfig>(DEFAULT_DASH_CONFIG);
  const dtRef       = useRef(0.015);
  const stepsRef    = useRef(3);
  const stepAccumRef = useRef(0);
  const showArmRef  = useRef(true);
  const altAccumRef    = useRef(0);
  const altPhaseRef    = useRef(false);
  const harmonoInkPoolRef = useRef(new Float32Array(TORUS_SIZE * TORUS_SIZE));
  const harmonoInkSpeedRef = useRef<HarmonoInkSpeedStats>(createHarmonoInkSpeedStats());
  const randomStartRef = useRef(true);
  // Live meter — updated every tick, read by interval
  const speedCurrentRef  = useRef(0);
  const speedPeakRef     = useRef(0);
  const curvCurrentRef   = useRef(0);
  const curvPeakRef      = useRef(0);
  // Table rotation — canvas rotates while drawing
  const tableRotSpeedRef = useRef(0);
  // Secondary pen previous positions: key = "A0","A1","B0",… value = {x,y} unwrapped
  const secPenPrevRef = useRef<Record<string, { x: number; y: number }>>({});

  // React state (UI only)
  const [playing,       setPlaying]       = useState(true);
  const [armAPreset,    setArmAPreset]    = useState<string | null>('Triple');
  const [armAJoints,    setArmAJoints]    = useState<Joint[]>(() =>
    scalePresetAmplitudes(PRESET_TRIPLE_COMPOUND, TORUS_SIZE)
  );
  const [armBJoints,    setArmBJoints]    = useState<Joint[]>([]);
  const [armBPreset,    setArmBPreset]    = useState('Off');
  const [stylePreset,   setStylePreset]   = useState('Default');
  const [drawStyle,     setDrawStyle]     = useState<DrawStyle>(DEFAULT_DRAW_STYLE);
  const [dashConfig,    setDashConfig]    = useState<DashConfig>(DEFAULT_DASH_CONFIG);
  const [coupling,      setCoupling]      = useState<CouplingConfig>(COUPLING_OFF);
  const [dt,            setDt]            = useState(0.015);
  const [stepsPerFrame, setStepsPerFrame] = useState(3);
  const [showArm,       setShowArm]       = useState(true);
  const [fillConfig,    setFillConfig]    = useState<RegionFillConfig>({
    mode: 'opArtBW', lineThreshold: 128, opacity: 0.8, seed: 42, sealGaps: true,
  });
  const [fourColors, setFourColors] = useState<[string,string,string,string]>(
    ['#e63946', '#457b9d', '#2d6a4f', '#e9c46a']
  );
  const [fillBusy,      setFillBusy]      = useState(false);
  const originOffsetRef   = useRef({ x: 0, y: 0 }); // draggable canvas centre (torus coords, relative to TORUS_SIZE/2)
  const isDraggingOriginRef = useRef(false);
  // ── Attractor mode ─────────────────────────────────────────────────────────
  const attractorModeRef    = useRef(false);
  const physarumModeRef     = useRef(false);
  const physarumShowBaseRef = useRef(false);
  const attractorStateRef   = useRef<AttractorState | null>(null);
  const morphEnabledRef     = useRef(false);
  const attractorIterRef    = useRef(800);
  const morphSyncCountRef   = useRef(0);
  const [attractorMode,    setAttractorMode]    = useState(false);
  const [attractorQuality,  setAttractorQuality] = useState<PhysarumQuality>('draft');
  const attractorQualityRef = useRef<PhysarumQuality>('draft');
  const [physarumMode,     setPhysarumMode]     = useState(false);
  const [physarumShowBase, setPhysarumShowBase] = useState(false);
  const [physarumDrawEnabled, setPhysarumDrawEnabled] = useState(false);
  const [physarumBrushMode, setPhysarumBrushMode] = useState<PhysarumBrushMode>('paint');
  const [physarumBrushRadius, setPhysarumBrushRadius] = useState(12);
  const [physarumBrushStrength, setPhysarumBrushStrength] = useState(0.72);
  const [physarumHasDrawing, setPhysarumHasDrawing] = useState(false);
  const [physarumDrawStatus, setPhysarumDrawStatus] = useState<string | null>(null);
  const [physarumHasImage, setPhysarumHasImage] = useState(false);
  const [physarumImageInfo, setPhysarumImageInfo] = useState<{ name: string; width: number; height: number } | null>(null);
  const [physarumImageStatus, setPhysarumImageStatus] = useState<string | null>(null);
  const [physarumAngleText, setPhysarumAngleText] = useState('0, 90');
  const [physarumAngleStatus, setPhysarumAngleStatus] = useState<string | null>(null);
  const [physarumRecipeId, setPhysarumRecipeId] = useState('custom');
  const [physarumConfig,   setPhysarumConfig]   = useState<PhysarumConfig>(DEFAULT_PHYSARUM_CONFIG);
  const physarumConfigRef = useRef<PhysarumConfig>(DEFAULT_PHYSARUM_CONFIG);
  const [physarumQualityBusy, setPhysarumQualityBusy] = useState(false);
  const [physarumQualityStatus, setPhysarumQualityStatus] = useState<string | null>(null);
  const [laplacianActive, setLaplacianActive] = useState(false);
  const [laplacianConfig, setLaplacianConfig] = useState<LaplacianConfig>(DEFAULT_LAPLACIAN_CONFIG);
  const laplacianConfigRef = useRef<LaplacianConfig>(DEFAULT_LAPLACIAN_CONFIG);
  const [laplacianRunning, setLaplacianRunning] = useState(false);
  const [laplacianComputing, setLaplacianComputing] = useState(false);
  const laplacianComputingRef = useRef(false);
  const [laplacianProgress, setLaplacianProgress] = useState(0);
  const laplacianProgressRef = useRef(-1);
  const [laplacianTarget, setLaplacianTarget] = useState(0);
  const laplacianTargetRef = useRef(0);
  const laplacianSeekRafRef = useRef(0);
  const laplacianSeekTokenRef = useRef(0);
  const [laplacianStatus, setLaplacianStatus] = useState<string | null>(null);
  const [exportSize,       setExportSize]       = useState(DEFAULT_EXPORT_SIZE);
  const [exportBusy,       setExportBusy]       = useState(false);
  const [exportStatus,     setExportStatus]     = useState<string | null>(null);
  const [attractorType,    setAttractorType]    = useState<AttractorType>('clifford');
  const [attractorParams,  setAttractorParams]  = useState<AttractorParams>(() => randomizeAttractor('clifford', 42));
  const [morphEnabled,     setMorphEnabled]     = useState(false);
  const [attractorIter,    setAttractorIter]    = useState(800);
  const attractorZoomRef     = useRef(1);
  const attractorStretchXRef = useRef(1);
  const attractorStretchYRef = useRef(1);
  const [attractorZoom,     setAttractorZoom]     = useState(1);
  const [attractorStretchX, setAttractorStretchX] = useState(1);
  const [attractorStretchY, setAttractorStretchY] = useState(1);
  const velColorModeRef  = useRef<VelColorMode>('off');
  const velNormaliseRef  = useRef<VelNormalise>('max');
  const velCfgRef        = useRef(makeVelColorConfig());
  const [velColorMode,   setVelColorMode]   = useState<VelColorMode>('off');
  const [velNormalise,   setVelNormalise]   = useState<VelNormalise>('max');
  const [velBands,       setVelBands]       = useState(1);
  const [velStops,       setVelStops]       = useState<[string,string,string,string]>(['#ffffff','#00aaff','#ff6600','#ffff00']);
  const [lyapGain,       setLyapGain]       = useState(1.0);
  const [lyapBias,       setLyapBias]       = useState(0.0);
  // ── Harmonograph velocity colour ───────────────────────────────────────────
  const harVelCfgRef       = useRef(makeVelColorConfig());
  const harVelColorModeRef = useRef<VelColorMode>('off');
  const harVelNormaliseRef = useRef<VelNormalise>('max');
  const [harVelMode,      setHarVelMode]      = useState<VelColorMode>('off');
  const [harVelNormalise, setHarVelNormalise] = useState<VelNormalise>('max');
  const [harVelBands,     setHarVelBands]     = useState(1);
  const [harVelStops,     setHarVelStops]     = useState<[string,string,string,string]>(['#ffffff','#00aaff','#ff6600','#ffff00']);
  // ── Harmonograph-specific speed (separate from attractor iter) ───────────
  const harmonoStepsRef = useRef(3);
  const crazyModeRef    = useRef(false);
  const crazyStepsRef   = useRef(1000);
  const [harmonoSteps,  setHarmonoSteps]  = useState(3);
  const [crazyMode,     setCrazyMode]     = useState(false);
  const [crazySteps,    setCrazySteps]    = useState(1000);

  const [randomStart,   setRandomStart]   = useState(true);
  const [speedReadout,  setSpeedReadout]  = useState({ current: 0, peak: 0 });
  const [curvReadout,   setCurvReadout]   = useState({ current: 0, peak: 0 });
  const [pendingBg,     setPendingBg]     = useState<string | null>(null);
  const [tableRotSpeed,   setTableRotSpeed]   = useState(0);
  const [tableRotEnabled, setTableRotEnabled] = useState(false);
  const tableRotLastRef = useRef(0.01); // remembers last non-zero speed
  // Preset popup
  const [showPresets,    setShowPresets]    = useState(false);
  const [presetName,     setPresetName]     = useState('');
  const [savedPresets,   setSavedPresets]   = useState<App37Preset[]>(() => lsLoadPresets());
  const [noEraseOnLoad,  setNoEraseOnLoad]  = useState(false);

  // ── Harmonograph zoom / stretch ───────────────────────────────────────────
  const harmonoZoomRef     = useRef(1);
  const harmonoStretchXRef = useRef(1);
  const harmonoStretchYRef = useRef(1);
  const [harmonoZoom,     setHarmonoZoom]     = useState(1);
  const [harmonoStretchX, setHarmonoStretchX] = useState(1);
  const [harmonoStretchY, setHarmonoStretchY] = useState(1);

  // ── Wave Shaper ────────────────────────────────────────────────────────────
  const shaperXRef = useRef<AxisShaper>(DEFAULT_AXIS_SHAPER);
  const shaperYRef = useRef<AxisShaper>(DEFAULT_AXIS_SHAPER);
  const [shaperX,        setShaperX]        = useState<AxisShaper>(DEFAULT_AXIS_SHAPER);
  const [shaperY,        setShaperY]        = useState<AxisShaper>(DEFAULT_AXIS_SHAPER);
  const [linkShaperXY,   setLinkShaperXY]   = useState(false);
  const [showWaveShaper, setShowWaveShaper] = useState(false);

  // ── renderDisplay — 1:1 copy of torus canvas ──────────────────────────────
  const renderDisplay = useCallback(() => {
    const dc = displayRef.current;
    const tc = torusCanvasRef.current;
    const pc = physarumCanvasRef.current;
    if (!dc || !tc) return;
    const dCtx = dc.getContext('2d');
    if (!dCtx) return;
    dCtx.clearRect(0, 0, TORUS_SIZE, TORUS_SIZE);
    const laplacianReady = (
      laplacianActiveRef.current
      && laplacianCanvasRef.current
      && laplacianStateRef.current?.seeded
    );
    if (laplacianReady) {
      const laplacianCanvas = laplacianCanvasRef.current;
      dCtx.fillStyle = physarumModeRef.current
        ? physarumConfigRef.current.backgroundColor
        : styleRef.current.background;
      dCtx.fillRect(0, 0, TORUS_SIZE, TORUS_SIZE);
      if (laplacianCanvas) {
        dCtx.drawImage(laplacianCanvas, 0, 0, TORUS_SIZE, TORUS_SIZE);
      }
      return;
    }
    if (physarumModeRef.current && pc && !physarumShowBaseRef.current) {
      dCtx.fillStyle = physarumConfigRef.current.backgroundColor;
      dCtx.fillRect(0, 0, TORUS_SIZE, TORUS_SIZE);
      dCtx.drawImage(pc, 0, 0, TORUS_SIZE, TORUS_SIZE);
    } else {
      dCtx.drawImage(tc, 0, 0);
      if (physarumModeRef.current && pc) {
        dCtx.drawImage(pc, 0, 0, TORUS_SIZE, TORUS_SIZE);
      }
    }
  }, []);

  const stopLaplacian = useCallback((status: string | null = null) => {
    laplacianSeekTokenRef.current += 1;
    cancelAnimationFrame(laplacianSeekRafRef.current);
    laplacianSeekRafRef.current = 0;
    laplacianComputingRef.current = false;
    setLaplacianComputing(false);
    laplacianActiveRef.current = false;
    cancelAnimationFrame(laplacianRafRef.current);
    laplacianRafRef.current = 0;
    laplacianLastTimeRef.current = null;
    laplacianStateRef.current = null;
    setLaplacianActive(false);
    setLaplacianRunning(false);
    setLaplacianProgress(0);
    laplacianProgressRef.current = -1;
    setLaplacianStatus(status);
    const canvas = laplacianCanvasRef.current;
    canvas?.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
    renderDisplay();
  }, [renderDisplay]);

  const seedFromVisibleCanvas = useCallback((state: LaplacianState, config: LaplacianConfig) => {
    const sourceCanvas = displayRef.current;
    if (sourceCanvas) seedLaplacianFromCanvas(state, sourceCanvas, config);
    return Boolean(sourceCanvas);
  }, []);

  const startLaplacian = useCallback((requestedConfig: LaplacianConfig = laplacianConfig) => {
    laplacianSeekTokenRef.current += 1;
    cancelAnimationFrame(laplacianSeekRafRef.current);
    laplacianSeekRafRef.current = 0;
    cancelAnimationFrame(laplacianRafRef.current);
    laplacianRafRef.current = 0;
    laplacianComputingRef.current = false;
    setLaplacianComputing(false);
    const config = { ...requestedConfig };
    laplacianConfigRef.current = config;
    const state = createLaplacianState(config);
    if (!seedFromVisibleCanvas(state, config)) {
      setLaplacianStatus('No source is available yet.');
      return;
    }
    setLaplacianStatus('Current visible canvas captured as the Laplacian seed.');

    laplacianStateRef.current = state;
    laplacianActiveRef.current = true;
    laplacianLastTimeRef.current = null;
    laplacianProgressRef.current = Math.round(state.scale * 100);
    setLaplacianProgress(laplacianProgressRef.current);
    state.running = false;
    setLaplacianRunning(false);
    setLaplacianActive(true);
    const canvas = laplacianCanvasRef.current;
    if (canvas) renderLaplacian(canvas, state, config.opacity);
    renderDisplay();
  }, [laplacianConfig, renderDisplay, seedFromVisibleCanvas]);

  const startLaplacianAnimation = useCallback(() => {
    const state = laplacianStateRef.current;
    if (!laplacianActiveRef.current || !state) return;
    laplacianSeekTokenRef.current += 1;
    cancelAnimationFrame(laplacianSeekRafRef.current);
    laplacianSeekRafRef.current = 0;
    laplacianComputingRef.current = false;
    setLaplacianComputing(false);
    state.running = true;
    setLaplacianRunning(true);
    setLaplacianStatus('Animation running. Apply remains available to restart from the visible canvas.');
    laplacianLastTimeRef.current = null;
    cancelAnimationFrame(laplacianRafRef.current);
    const frame = (time: number) => {
      if (!laplacianActiveRef.current) return;
      const current = laplacianStateRef.current;
      if (!current) return;
      const previousTime = laplacianLastTimeRef.current ?? time;
      const deltaSeconds = Math.min(0.1, Math.max(0, (time - previousTime) / 1000));
      laplacianLastTimeRef.current = time;
      current.animationAccumulator += deltaSeconds;
      const interval = 1 / Math.max(0.25, laplacianConfigRef.current.stepsPerSecond);
      let changed = false;
      while (current.animationAccumulator >= interval && current.step < laplacianConfigRef.current.maxSteps) {
        current.animationAccumulator -= interval;
        changed = stepLaplacian(current, laplacianConfigRef.current, 1) || changed;
      }
      if (changed) {
        const progress = Math.round(current.scale * 100);
        laplacianProgressRef.current = progress;
        setLaplacianProgress(progress);
        if (laplacianCanvasRef.current) {
          renderLaplacian(laplacianCanvasRef.current, current, laplacianConfigRef.current.opacity);
        }
        renderDisplay();
      }
      if (current.step < laplacianConfigRef.current.maxSteps && current.running) {
        laplacianRafRef.current = requestAnimationFrame(frame);
      } else {
        current.running = false;
        setLaplacianRunning(false);
        setLaplacianStatus('Reached the largest blob scale. Use Previous Step to move back.');
      }
    };
    laplacianRafRef.current = requestAnimationFrame(frame);
  }, [renderDisplay]);

  const stopLaplacianAnimation = useCallback(() => {
    const state = laplacianStateRef.current;
    if (!laplacianActiveRef.current || !state) return;
    laplacianSeekTokenRef.current += 1;
    cancelAnimationFrame(laplacianSeekRafRef.current);
    laplacianSeekRafRef.current = 0;
    state.running = false;
    cancelAnimationFrame(laplacianRafRef.current);
    laplacianRafRef.current = 0;
    setLaplacianRunning(false);
    laplacianComputingRef.current = false;
    setLaplacianComputing(false);
    setLaplacianStatus(`Animation stopped at step ${state.step}.`);
  }, []);

  const stepLaplacianOnce = useCallback((direction: -1 | 1) => {
    const state = laplacianStateRef.current;
    if (!laplacianActiveRef.current || !state) return;
    stopLaplacianAnimation();
    if (!stepLaplacian(state, laplacianConfigRef.current, direction)) return;
    const progress = Math.round(state.scale * 100);
    laplacianProgressRef.current = progress;
    setLaplacianProgress(progress);
    if (laplacianCanvasRef.current) {
      renderLaplacian(laplacianCanvasRef.current, state, laplacianConfigRef.current.opacity);
    }
    setLaplacianStatus(`Step ${state.step} of ${laplacianConfigRef.current.maxSteps}.`);
    renderDisplay();
  }, [renderDisplay, stopLaplacianAnimation]);

  const seekLaplacian = useCallback((target: number) => {
    const state = laplacianStateRef.current;
    if (!laplacianActiveRef.current || !state) return;
    stopLaplacianAnimation();
    const wanted = Math.max(0, Math.min(
      Math.floor(laplacianConfigRef.current.maxSteps),
      Math.round(target * laplacianConfigRef.current.maxSteps),
    ));
    const token = ++laplacianSeekTokenRef.current;
    laplacianComputingRef.current = true;
    setLaplacianComputing(true);
    const startingStep = state.step;
    const totalSteps = Math.abs(wanted - startingStep);
    const startedAt = performance.now();
    let completed = 0;

    const finish = () => {
      laplacianSeekRafRef.current = 0;
      laplacianComputingRef.current = false;
      setLaplacianComputing(false);
      setLaplacianProgress(Math.round(state.scale * 100));
      setLaplacianStatus(
        `Still ready at Step ${state.step} of ${laplacianConfigRef.current.maxSteps} · computed in ${Math.max(0.01, (performance.now() - startedAt) / 1000).toFixed(2)}s.`,
      );
      renderDisplay();
    };

    const computeChunk = () => {
      if (token !== laplacianSeekTokenRef.current || !laplacianActiveRef.current) return;
      const chunkStartedAt = performance.now();
      while (state.step !== wanted && performance.now() - chunkStartedAt < 12) {
        const direction: -1 | 1 = state.step < wanted ? 1 : -1;
        if (!stepLaplacian(state, laplacianConfigRef.current, direction)) break;
        completed += 1;
      }
      const elapsed = Math.max(0.001, performance.now() - startedAt);
      const remaining = Math.abs(wanted - state.step);
      const rate = completed / elapsed;
      const eta = remaining > 0 && rate > 0 ? ` · about ${(remaining / rate / 1000).toFixed(1)}s left` : '';
      setLaplacianProgress(Math.round(state.scale * 100));
      setLaplacianStatus(`Computing still · Step ${state.step}/${wanted} · ${Math.round((completed / Math.max(1, totalSteps)) * 100)}%${eta}`);
      if (laplacianCanvasRef.current) {
        renderLaplacian(laplacianCanvasRef.current, state, laplacianConfigRef.current.opacity);
      }
      renderDisplay();
      if (state.step === wanted || remaining === 0) {
        finish();
      } else {
        laplacianSeekRafRef.current = requestAnimationFrame(computeChunk);
      }
    };

    setLaplacianStatus(totalSteps > 0 ? `Computing still · Step ${state.step}/${wanted} · estimating…` : `Still already at Step ${wanted}.`);
    if (totalSteps === 0) {
      finish();
    } else {
      laplacianSeekRafRef.current = requestAnimationFrame(computeChunk);
    }
  }, [renderDisplay, stopLaplacianAnimation]);

  const stopLaplacianComputation = useCallback(() => {
    const state = laplacianStateRef.current;
    if (!laplacianComputingRef.current) return;
    laplacianSeekTokenRef.current += 1;
    cancelAnimationFrame(laplacianSeekRafRef.current);
    laplacianSeekRafRef.current = 0;
    laplacianComputingRef.current = false;
    setLaplacianComputing(false);
    if (state) state.running = false;
    setLaplacianStatus(
      `Still computation stopped at Step ${state?.step ?? 0}. Press Apply to start over.`,
    );
  }, []);

  const toggleLaplacianAnimation = useCallback(() => {
    if (laplacianRunning) {
      stopLaplacianAnimation();
    } else {
      startLaplacianAnimation();
    }
  }, [laplacianRunning, startLaplacianAnimation, stopLaplacianAnimation]);

  const toggleLaplacian = useCallback(() => {
    if (laplacianActiveRef.current) {
      stopLaplacian();
    } else {
      startLaplacian(laplacianConfig);
    }
  }, [laplacianConfig, startLaplacian, stopLaplacian]);

  const patchLaplacian = useCallback((patch: Partial<LaplacianConfig>) => {
    setLaplacianConfig(previous => ({ ...previous, ...patch }));
    if (laplacianActiveRef.current) {
      setLaplacianStatus('Slider changes are ready. Press Apply Changes · Render Still.');
    }
  }, []);

  const applyLaplacian = useCallback(() => {
    setLaplacianStatus('Capturing the current visible canvas as the seed…');
    startLaplacian(laplacianConfig);
    if (laplacianStateRef.current?.seeded) {
      laplacianConfigRef.current = { ...laplacianConfig };
      seekLaplacian(laplacianTargetRef.current);
    }
  }, [laplacianConfig, seekLaplacian, startLaplacian]);

  const schedulePhysarumRender = useCallback(() => {
    if (physarumRenderQueuedRef.current) return;
    physarumRenderQueuedRef.current = true;
    requestAnimationFrame(() => {
      physarumRenderQueuedRef.current = false;
      const canvas = physarumCanvasRef.current;
      const state = physarumStateRef.current;
      if (canvas && state) renderPhysarum(canvas, state, physarumConfigRef.current);
      renderDisplay();
    });
  }, [renderDisplay]);

  // ── renderOverlay — Arm B (orange) from origin, Arm A (blue) from Arm B tip ──
  const renderOverlay = useCallback(() => {
    const oc = overlayRef.current;
    if (!oc || !stepperRef.current) return;
    const oCtx = oc.getContext('2d');
    if (!oCtx) return;
    oCtx.clearRect(0, 0, TORUS_SIZE, TORUS_SIZE);
    if (physarumModeRef.current && !physarumShowBaseRef.current) return;
    const ox = originOffsetRef.current.x, oy = originOffsetRef.current.y;
    const cx = TORUS_SIZE / 2 + ox, cy = TORUS_SIZE / 2 + oy;
    const t = stepperRef.current.t;

    if (showArmRef.current) {
      const { armBPositions, armAPositions, armBTip } = evaluateCompoundPositions(
        armARef.current, armBRef.current, t, couplingRef.current
      );
      if (armBPositions.length > 0) drawArm(oCtx, armBPositions, 1, cx, cy, 'orange');
      drawArm(oCtx, armAPositions, 1, cx + armBTip.x, cy + armBTip.y, 'blue');
    }

    // Draw origin icon when arm overlay is visible
    if (!showArmRef.current) return;
    const r = 10;
    oCtx.save();
    oCtx.beginPath();
    oCtx.arc(cx, cy, r, 0, Math.PI * 2);
    oCtx.strokeStyle = '#00e5ff';
    oCtx.lineWidth = 2;
    oCtx.stroke();
    oCtx.beginPath();
    oCtx.moveTo(cx - r * 1.6, cy); oCtx.lineTo(cx + r * 1.6, cy);
    oCtx.moveTo(cx, cy - r * 1.6); oCtx.lineTo(cx, cy + r * 1.6);
    oCtx.strokeStyle = '#00e5ff';
    oCtx.lineWidth = 1.5;
    oCtx.stroke();
    oCtx.restore();
  }, []);

  const patchPhysarum = useCallback((
    patch: Partial<PhysarumConfig>,
    preserveRecipeSelection = false,
  ) => {
    const next = { ...physarumConfigRef.current, ...patch };
    physarumConfigRef.current = next;
    setPhysarumConfig(next);
    if ('trailWidth' in patch) {
      const linkedBrushRadius = brushRadiusForTrailWidth(next.trailWidth);
      physarumBrushRadiusRef.current = linkedBrushRadius;
      setPhysarumBrushRadius(linkedBrushRadius);
    }
    if (!preserveRecipeSelection) setPhysarumRecipeId('custom');
    const state = physarumStateRef.current;
    if (state && ('angleMode' in patch || 'angleSet' in patch)) {
      alignPhysarumAgents(state, next);
    }
    schedulePhysarumRender();
  }, [schedulePhysarumRender]);

  const applyPhysarumCustomAngles = useCallback(() => {
    const angles = parsePhysarumAngles(physarumAngleText);
    if (angles.length === 0) {
      setPhysarumAngleStatus('Enter at least one angle from 0° to 180°.');
      return;
    }
    setPhysarumAngleStatus(null);
    patchPhysarum({ angleMode: 'custom', angleSet: angles });
    setPhysarumAngleText(formatPhysarumAngles(angles));
  }, [patchPhysarum, physarumAngleText]);

  const patchPhysarumImage = useCallback((patch: Partial<Pick<PhysarumConfig, 'imageInfluence' | 'imageContrast' | 'imageInvert' | 'imageEdgeEnabled' | 'imageEdgeInfluence'>>) => {
    const next = { ...physarumConfigRef.current, ...patch };
    physarumConfigRef.current = next;
    setPhysarumConfig(next);
    const state = physarumStateRef.current;
    const bitmap = physarumImageBitmapRef.current;
    if (state && bitmap) {
      state.imageField.set(buildPhysarumImageField(
        bitmap,
        state.width,
        state.height,
        next.imageInvert,
        next.imageContrast,
        next.imageEdgeEnabled,
        next.imageEdgeInfluence,
      ));
    }
    schedulePhysarumRender();
  }, [schedulePhysarumRender]);

  const handlePhysarumImageChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const bitmap = await createImageBitmap(file);
      physarumImageBitmapRef.current?.close();
      physarumImageBitmapRef.current = bitmap;
      physarumImageNameRef.current = file.name;
      setPhysarumHasImage(true);
      setPhysarumImageInfo({ name: file.name, width: bitmap.width, height: bitmap.height });
      const state = physarumStateRef.current;
      if (state) {
        state.imageField.set(buildPhysarumImageField(
          bitmap,
          state.width,
          state.height,
          physarumConfigRef.current.imageInvert,
          physarumConfigRef.current.imageContrast,
          physarumConfigRef.current.imageEdgeEnabled,
          physarumConfigRef.current.imageEdgeInfluence,
        ));
        if (physarumCanvasRef.current) {
          renderPhysarum(physarumCanvasRef.current, state, physarumConfigRef.current);
        }
      }
      const laplacianState = laplacianStateRef.current;
      if (laplacianActiveRef.current && laplacianState) {
        seedFromVisibleCanvas(laplacianState, laplacianConfigRef.current);
        laplacianState.running = false;
        setLaplacianRunning(false);
        laplacianProgressRef.current = Math.round(laplacianState.scale * 100);
        setLaplacianProgress(laplacianProgressRef.current);
        if (laplacianCanvasRef.current) {
          renderLaplacian(laplacianCanvasRef.current, laplacianState, laplacianConfigRef.current.opacity);
        }
        setLaplacianStatus('Image updated the visible canvas and was captured as the Laplacian seed.');
        renderDisplay();
      }
      setPhysarumImageStatus(`${file.name} loaded as a toroidal source.`);
      schedulePhysarumRender();
    } catch (error) {
      console.error('Physarum image import failed', error);
      setPhysarumImageStatus('Could not read that image on this device.');
    } finally {
      e.target.value = '';
    }
  }, [renderDisplay, schedulePhysarumRender, seedFromVisibleCanvas]);

  const handleLaplacianImageChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    try {
      const image = await new Promise<HTMLImageElement>((resolve, reject) => {
        const element = new Image();
        element.onload = () => resolve(element);
        element.onerror = () => reject(new Error('Image could not be decoded.'));
        element.src = url;
      });
      const display = displayRef.current;
      const state = laplacianStateRef.current;
      if (!display || !state) {
        setLaplacianStatus('Turn Laplacian on before importing a seed image.');
        return;
      }
      const ctx = display.getContext('2d');
      if (!ctx) return;
      laplacianActiveRef.current = false;
      renderDisplay();
      ctx.clearRect(0, 0, TORUS_SIZE, TORUS_SIZE);
      ctx.drawImage(image, 0, 0, TORUS_SIZE, TORUS_SIZE);
      seedLaplacianFromCanvas(state, display, laplacianConfigRef.current);
      laplacianActiveRef.current = true;
      state.running = false;
      setLaplacianRunning(false);
      setLaplacianProgress(0);
      if (laplacianCanvasRef.current) {
        renderLaplacian(laplacianCanvasRef.current, state, laplacianConfigRef.current.opacity);
      }
      setLaplacianStatus(`Imported ${file.name}; visible image captured as Laplacian seed.`);
      renderDisplay();
    } catch (error) {
      console.error('Laplacian image import failed', error);
      setLaplacianStatus('Could not read that image on this device.');
    } finally {
      URL.revokeObjectURL(url);
      e.target.value = '';
    }
  }, [renderDisplay]);

  const clearPhysarumImage = useCallback(() => {
    const state = physarumStateRef.current;
    if (!state) return;
    clearPhysarumImageField(state);
    physarumImageBitmapRef.current?.close();
    physarumImageBitmapRef.current = null;
    physarumImageNameRef.current = '';
    setPhysarumHasImage(false);
    setPhysarumImageInfo(null);
    setPhysarumImageStatus('Image cleared; drawing and trails were kept.');
    const laplacianState = laplacianStateRef.current;
    if (physarumCanvasRef.current) {
      renderPhysarum(physarumCanvasRef.current, state, physarumConfigRef.current);
    }
    if (laplacianActiveRef.current && laplacianState) {
      seedFromVisibleCanvas(laplacianState, laplacianConfigRef.current);
      laplacianState.running = false;
      setLaplacianRunning(false);
      laplacianProgressRef.current = Math.round(laplacianState.scale * 100);
      setLaplacianProgress(laplacianProgressRef.current);
      if (laplacianCanvasRef.current) {
        renderLaplacian(laplacianCanvasRef.current, laplacianState, laplacianConfigRef.current.opacity);
      }
      setLaplacianStatus('Image cleared. The current visible canvas is now the displayed source.');
    }
    schedulePhysarumRender();
  }, [renderLaplacian, schedulePhysarumRender, seedFromVisibleCanvas]);

  const reseedPhysarum = useCallback((
    requestedSeedMode: PhysarumSeedMode,
    keepDrawingSelection = false,
    advanceRandomSeed = true,
  ) => {
    const config = physarumConfigRef.current;
    const nextSeed = advanceRandomSeed
      ? ((Math.floor(config.randomSeed) >>> 0) + 1) >>> 0 || 1
      : Math.max(1, Math.floor(config.randomSeed));
    const proceduralSeed = requestedSeedMode === 'drawing' || requestedSeedMode === 'image'
      ? physarumLastProceduralSeedRef.current
      : requestedSeedMode;
    const nextConfig = {
      ...config,
      randomSeed: nextSeed,
      seedMode: keepDrawingSelection ? config.seedMode : requestedSeedMode,
    };
    const previous = physarumStateRef.current;
    const nextState = createPhysarumState({ ...nextConfig, seedMode: proceduralSeed });
    if (previous) {
      copyPhysarumAccumulation(previous, nextState);
      copyPhysarumSource(previous, nextState);
      copyPhysarumImage(previous, nextState);
    }
    if (requestedSeedMode === 'drawing') {
      const seededFromDrawing = seedPhysarumAgentsFromSource(nextState, { ...nextConfig, seedMode: proceduralSeed });
      if (!seededFromDrawing) {
        setPhysarumDrawStatus('Draw a source first, then reseed from it.');
      } else {
        setPhysarumDrawStatus('Agents reseeded from your drawing.');
      }
    } else if (requestedSeedMode === 'image') {
      const seededFromImage = seedPhysarumAgentsFromImage(nextState, { ...nextConfig, seedMode: proceduralSeed });
      if (!seededFromImage) {
        setPhysarumImageStatus('Import an image first, then reseed from it.');
      } else {
        setPhysarumImageStatus('Agents reseeded from the image.');
      }
    } else {
      setPhysarumDrawStatus(`Agents reseeded from ${requestedSeedMode}.`);
    }
    physarumConfigRef.current = nextConfig;
    physarumStateRef.current = nextState;
    setPhysarumConfig(nextConfig);
    physarumRenderFrameRef.current = 0;
    if (physarumCanvasRef.current) renderPhysarum(physarumCanvasRef.current, nextState, nextConfig);
    renderDisplay();
  }, [renderDisplay]);

  const reseedPhysarumFromDrawing = useCallback(() => {
    reseedPhysarum('drawing');
  }, [reseedPhysarum]);

  const reseedPhysarumWithoutDrawing = useCallback(() => {
    reseedPhysarum(
      physarumLastProceduralSeedRef.current,
      physarumConfigRef.current.seedMode === 'drawing',
    );
  }, [reseedPhysarum]);

  const reseedPhysarumFromImage = useCallback(() => {
    reseedPhysarum('image');
  }, [reseedPhysarum]);

  const reseedPhysarumWithoutImage = useCallback(() => {
    reseedPhysarum(
      physarumLastNonImageSeedRef.current,
      physarumConfigRef.current.seedMode === 'image',
    );
  }, [reseedPhysarum]);

  const applyPhysarumRecipe = useCallback((recipeId: string) => {
    if (recipeId === 'custom') {
      setPhysarumRecipeId('custom');
      return;
    }
    const recipe = PHYSARUM_RECIPES.find(candidate => candidate.id === recipeId);
    if (!recipe) return;

    patchPhysarum(recipe.values, true);
    setPhysarumRecipeId(recipe.id);
    // Reuse the visible random seed so recipe comparisons are repeatable.
    reseedPhysarum(physarumConfigRef.current.seedMode, false, false);
  }, [patchPhysarum, reseedPhysarum]);

  const changePhysarumQuality = useCallback(async (quality: PhysarumQuality) => {
    if (physarumQualityBusy || quality === physarumConfigRef.current.quality) return;
    const wasPlaying = playingRef.current;
    if (wasPlaying) {
      playingRef.current = false;
      cancelAnimationFrame(rafRef.current);
      setPlaying(false);
    }
    setPhysarumQualityBusy(true);
    setPhysarumQualityStatus(
      quality === 'high' ? 'Rebuilding current artwork at 512px…' : 'Changing preview quality…',
    );
    try {
      await yieldToBrowser();

      const config = physarumConfigRef.current;
      const nextConfig = {
        ...config,
        quality,
        width: physarumSizeForQuality(quality),
        height: physarumSizeForQuality(quality),
      };
      const previous = physarumStateRef.current;
      const nextState = previous
        ? resamplePhysarumState(previous, nextConfig)
        : createPhysarumState(nextConfig);
      if (physarumImageBitmapRef.current) {
        nextState.imageField.set(buildPhysarumImageField(
          physarumImageBitmapRef.current,
          nextConfig.width,
          nextConfig.height,
          nextConfig.imageInvert,
          nextConfig.imageContrast,
          nextConfig.imageEdgeEnabled,
          nextConfig.imageEdgeInfluence,
        ));
      }
      if (quality === 'high' && previous && previous.width < nextConfig.width) {
        // Continue the preserved composition at the finer simulation grid long
        // enough to replace enlarged low-resolution edges with genuine detail.
        await yieldToBrowser();
        stepPhysarum(nextState, nextConfig, 32);
      }
      physarumConfigRef.current = nextConfig;
      physarumStateRef.current = nextState;
      setPhysarumConfig(nextConfig);
      physarumRenderFrameRef.current = 0;
      if (physarumCanvasRef.current) renderPhysarum(physarumCanvasRef.current, nextState, nextConfig);
      renderDisplay();
      setPhysarumQualityStatus(
        quality === 'high' ? '512px detail rebuild complete.' : `${nextConfig.width}px preview ready.`,
      );
    } catch (error) {
      console.error('Physarum quality rebuild failed', error);
      setPhysarumQualityStatus('Quality rebuild failed; current preview kept.');
    } finally {
      setPhysarumQualityBusy(false);
      if (wasPlaying) {
        playingRef.current = true;
        setPlaying(true);
        rafRef.current = requestAnimationFrame(tick);
      }
    }
  }, [physarumQualityBusy, renderDisplay]);

  const clearPhysarum = useCallback(() => {
    if (!physarumStateRef.current) return;
    clearPhysarumState(physarumStateRef.current);
    physarumRenderFrameRef.current = 0;
    if (physarumCanvasRef.current) {
      renderPhysarum(physarumCanvasRef.current, physarumStateRef.current, physarumConfigRef.current);
    }
    renderDisplay();
  }, [renderDisplay]);

  const restoreInitialPhysarum = useCallback(() => {
    const initialConfig: PhysarumConfig = {
      ...DEFAULT_PHYSARUM_CONFIG,
      angleSet: [...DEFAULT_PHYSARUM_CONFIG.angleSet],
      velocityStops: [...DEFAULT_PHYSARUM_CONFIG.velocityStops],
    };
    const initialState = createPhysarumState(initialConfig);

    physarumConfigRef.current = initialConfig;
    physarumStateRef.current = initialState;
    physarumRenderFrameRef.current = 0;
    physarumDrawingRef.current = false;
    physarumLastPointRef.current = null;
    physarumBrushRadiusRef.current = 12;
    setPhysarumBrushRadius(12);
    const initialSeedMode = initialConfig.seedMode === 'drawing' || initialConfig.seedMode === 'image'
      ? 'uniform'
      : initialConfig.seedMode;
    physarumLastProceduralSeedRef.current = initialSeedMode;
    physarumLastNonImageSeedRef.current = initialSeedMode;
    physarumHasDrawingRef.current = false;
    physarumImageBitmapRef.current?.close();
    physarumImageBitmapRef.current = null;
    physarumImageNameRef.current = '';

    setPhysarumConfig(initialConfig);
    setPhysarumAngleText(formatPhysarumAngles(initialConfig.angleSet));
    setPhysarumAngleStatus(null);
    setPhysarumHasDrawing(false);
    setPhysarumHasImage(false);
    setPhysarumImageStatus(null);
    setPhysarumDrawStatus(null);
    setPhysarumRecipeId('custom');

    if (physarumCanvasRef.current) {
      renderPhysarum(physarumCanvasRef.current, initialState, initialConfig);
    }
    renderDisplay();
  }, [renderDisplay]);

  const clearPhysarumDrawing = useCallback(() => {
    if (!physarumStateRef.current) return;
    clearPhysarumSource(physarumStateRef.current);
    physarumHasDrawingRef.current = false;
    setPhysarumHasDrawing(false);
    setPhysarumDrawStatus('Drawing cleared; trails were kept.');
    schedulePhysarumRender();
  }, [schedulePhysarumRender]);

  // ── reset ────────────────────────────────────────────────────────────────
  const reset = useCallback(() => {
    if (laplacianActiveRef.current) stopLaplacian();
    if (physarumModeRef.current) {
      clearPhysarum();
      return;
    }
    const tc  = torusCanvasRef.current;
    const ctx = torusCtxRef.current;
    if (!tc || !ctx) return;
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = styleRef.current.background;
    ctx.fillRect(0, 0, TORUS_SIZE, TORUS_SIZE);
    const t0 = randomStartRef.current ? Math.random() * 300 : 0;
    stepperRef.current = createStepperState(
      TORUS_SIZE, armARef.current, armBRef.current, couplingRef.current, dashRef.current, t0
    );
    altAccumRef.current = 0;
    altPhaseRef.current = false;
    harmonoInkPoolRef.current.fill(0);
    resetHarmonoInkSpeedStats(harmonoInkSpeedRef.current);
    speedPeakRef.current = 0;
    curvPeakRef.current  = 0;
    secPenPrevRef.current = {};
    originOffsetRef.current = { x: 0, y: 0 };
    resetMaxima(harVelCfgRef.current);
    renderDisplay();
    renderOverlay();
  }, [clearPhysarum, renderDisplay, renderOverlay, stopLaplacian]);

  // ── Origin drag — pointer handlers on the display canvas ─────────────────
  const handleOriginPointerDown = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const scale = TORUS_SIZE / rect.width;
    const cx = (e.clientX - rect.left) * scale;
    const cy = (e.clientY - rect.top)  * scale;
    const ox = TORUS_SIZE / 2 + originOffsetRef.current.x;
    const oy = TORUS_SIZE / 2 + originOffsetRef.current.y;
    if (Math.hypot(cx - ox, cy - oy) < 30) {
      isDraggingOriginRef.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  }, []);

  const handleOriginPointerMove = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDraggingOriginRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const scale = TORUS_SIZE / rect.width;
    const cx = (e.clientX - rect.left) * scale;
    const cy = (e.clientY - rect.top)  * scale;
    originOffsetRef.current = { x: cx - TORUS_SIZE / 2, y: cy - TORUS_SIZE / 2 };
    renderOverlay();
  }, [renderOverlay]);

  const handleOriginPointerUp = useCallback(() => {
    isDraggingOriginRef.current = false;
  }, []);

  const pointFromPointer = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const state = physarumStateRef.current;
    if (!state) return null;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: Math.max(0, Math.min(state.width - 0.001, (e.clientX - rect.left) * state.width / rect.width)),
      y: Math.max(0, Math.min(state.height - 0.001, (e.clientY - rect.top) * state.height / rect.height)),
    };
  }, []);

  const paintPhysarumSegment = useCallback((
    from: { x: number; y: number },
    to: { x: number; y: number },
  ) => {
    const state = physarumStateRef.current;
    if (!state) return;
    const shortestDelta = (delta: number, size: number) => {
      if (delta > size / 2) return delta - size;
      if (delta < -size / 2) return delta + size;
      return delta;
    };
    const dx = shortestDelta(to.x - from.x, state.width);
    const dy = shortestDelta(to.y - from.y, state.height);
    const distance = Math.hypot(dx, dy);
    const spacing = Math.max(1.2, physarumBrushRadiusRef.current * 0.42);
    const samples = Math.max(1, Math.ceil(distance / spacing));
    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      stampPhysarumSource(
        state,
        ((from.x + dx * t) % state.width + state.width) % state.width,
        ((from.y + dy * t) % state.height + state.height) % state.height,
        physarumBrushRadiusRef.current,
        physarumBrushStrengthRef.current,
        physarumBrushModeRef.current,
      );
    }
    if (physarumBrushModeRef.current === 'paint' && !physarumHasDrawingRef.current) {
      physarumHasDrawingRef.current = true;
      setPhysarumHasDrawing(true);
      setPhysarumDrawStatus('Drawing source ready.');
    }
    schedulePhysarumRender();
  }, [schedulePhysarumRender]);

  const handleDisplayPointerDown = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (physarumModeRef.current && physarumDrawEnabledRef.current) {
      const point = pointFromPointer(e);
      if (!point) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      physarumDrawingRef.current = true;
      physarumLastPointRef.current = point;
      paintPhysarumSegment(point, point);
      return;
    }
    handleOriginPointerDown(e);
  }, [handleOriginPointerDown, paintPhysarumSegment, pointFromPointer]);

  const handleDisplayPointerMove = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (physarumDrawingRef.current) {
      const point = pointFromPointer(e);
      const previous = physarumLastPointRef.current;
      if (!point || !previous) return;
      e.preventDefault();
      paintPhysarumSegment(previous, point);
      physarumLastPointRef.current = point;
      return;
    }
    handleOriginPointerMove(e);
  }, [handleOriginPointerMove, paintPhysarumSegment, pointFromPointer]);

  const handleDisplayPointerUp = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (physarumDrawingRef.current) {
      e.preventDefault();
      physarumDrawingRef.current = false;
      physarumLastPointRef.current = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      return;
    }
    handleOriginPointerUp();
  }, [handleOriginPointerUp]);

  // ── rAF tick ──────────────────────────────────────────────────────────────
  const tick = useCallback(() => {
    if (!torusCtxRef.current) return;

    // ── Standalone Physarum branch ──────────────────────────────────────────
    if (physarumModeRef.current) {
      const state = physarumStateRef.current;
      const canvas = physarumCanvasRef.current;
      if (state && canvas) {
        const config = physarumConfigRef.current;
        stepPhysarum(state, config, config.stepsPerFrame);
        physarumRenderFrameRef.current++;
        const renderEvery = config.quality === 'draft' ? 2 : 1;
        if (physarumRenderFrameRef.current % renderEvery === 0) {
          renderPhysarum(canvas, state, config);
          renderDisplay();
        }
      }
      if (playingRef.current) rafRef.current = requestAnimationFrame(tick);
      return;
    }

    // ── Attractor branch ──────────────────────────────────────────────────
    if (attractorModeRef.current) {
      const ctx = torusCtxRef.current;
      let st = attractorStateRef.current;
      if (!st) { if (playingRef.current) rafRef.current = requestAnimationFrame(tick); return; }

      if (morphEnabledRef.current) {
        if (!st.morphTarget) {
          st = { ...st, morphTarget: randomizeAttractor(st.params.type, Date.now() & 0xffff) };
        }
        st = morphStep(st);
        attractorStateRef.current = st;
        // Sync sliders every 30 frames so they track the drift without hammering React
        morphSyncCountRef.current++;
        if (morphSyncCountRef.current >= 30) {
          morphSyncCountRef.current = 0;
          setAttractorParams({ ...st.params });
        }
      }

      const interactiveAttractorIter = attractorQualityRef.current === 'draft'
        ? Math.min(attractorIterRef.current, 1200)
        : attractorIterRef.current;
      const { state: nextSt, points } = advanceAttractor(
        st, interactiveAttractorIter, TORUS_SIZE,
        originOffsetRef.current.x, originOffsetRef.current.y,
        attractorZoomRef.current, attractorStretchXRef.current, attractorStretchYRef.current,
      );
      attractorStateRef.current = nextSt;

      const style = styleRef.current;
      ctx.globalCompositeOperation = (style.blendMode as GlobalCompositeOperation) ?? 'source-over';
      ctx.globalAlpha = style.opacity ?? 1;
      const dotSize = Math.max(1, Math.round(style.lineWidth ?? 1));

      const attrShaperActive = isShaperActive(shaperXRef.current, shaperYRef.current);
      // Origin offset used by advanceAttractor — subtract before shaping so the
      // shaper operates in the mathematical domain (centred on the torus), then
      // re-add after.  Without this, the shaper input shifts with origin drag,
      // causing the boundary seam to wander rather than sit at the torus edges.
      const attrOx = originOffsetRef.current.x, attrOy = originOffsetRef.current.y;

      /** Shape one attractor point and return a wrapped canvas pixel coordinate. */
      const shapeAttrPt = (rawX: number, rawY: number) => {
        // Attractor points are individual dots (fillRect), not line segments.
        // Wrap to [0, TORUS_SIZE] BEFORE shaping so the shaper always receives
        // an in-range value regardless of zoom level.  Modular tile-offset
        // preservation is only needed for harmonograph line segments that go to
        // drawTorusLine — using it here caused outer zoomed points to fold
        // inward, creating a black margin inside the torus box.
        const wx = ((rawX - attrOx) % TORUS_SIZE + TORUS_SIZE) % TORUS_SIZE;
        const wy = ((rawY - attrOy) % TORUS_SIZE + TORUS_SIZE) % TORUS_SIZE;
        if (attrShaperActive) {
          const { canvasX, canvasY } = applyWaveShapers(
            wx, wy, TORUS_SIZE, shaperXRef.current, shaperYRef.current
          );
          return {
            px: ((canvasX + attrOx) % TORUS_SIZE + TORUS_SIZE) % TORUS_SIZE,
            py: ((canvasY + attrOy) % TORUS_SIZE + TORUS_SIZE) % TORUS_SIZE,
          };
        }
        return {
          px: ((wx + attrOx) % TORUS_SIZE + TORUS_SIZE) % TORUS_SIZE,
          py: ((wy + attrOy) % TORUS_SIZE + TORUS_SIZE) % TORUS_SIZE,
        };
      };

      if (velColorModeRef.current !== 'off') {
        const cfg = velCfgRef.current;
        updateMaxima(cfg, points);
        for (const pt of points) {
          ctx.fillStyle = colorPoint(cfg, pt);
          const { px, py } = shapeAttrPt(pt.x, pt.y);
          ctx.fillRect(px, py, dotSize, dotSize);
        }
      } else {
        ctx.fillStyle = style.foreground;
        for (const pt of points) {
          const { px, py } = shapeAttrPt(pt.x, pt.y);
          ctx.fillRect(px, py, dotSize, dotSize);
        }
      }

      renderDisplay();
      renderOverlay();
      if (playingRef.current) rafRef.current = requestAnimationFrame(tick);
      return;
    }

    if (!stepperRef.current) return;

    const effectiveSteps = crazyModeRef.current ? crazyStepsRef.current : harmonoStepsRef.current;
    stepAccumRef.current += effectiveSteps;
    const nSteps = Math.floor(stepAccumRef.current);
    if (nSteps < 1) {
      if (showArmRef.current) renderOverlay();
      if (playingRef.current) rafRef.current = requestAnimationFrame(tick);
      return;
    }
    stepAccumRef.current -= nSteps;

    const result = advanceSteps(
      stepperRef.current,
      armARef.current, armBRef.current, couplingRef.current,
      dtRef.current, nSteps, dashRef.current, TORUS_SIZE
    );
    stepperRef.current = result;

    const ctx = torusCtxRef.current;

    // Table rotation — rotate all pen positions around the canvas centre
    const tableAngle = tableRotSpeedRef.current * result.t;
    const cosA = Math.cos(tableAngle), sinA = Math.sin(tableAngle);
    const half = TORUS_SIZE / 2;
    const rotX = (x: number, y: number) => half + (x - half) * cosA - (y - half) * sinA;
    const rotY = (x: number, y: number) => half + (x - half) * sinA + (y - half) * cosA;
    const hasRot = tableRotSpeedRef.current !== 0;

    // Origin offset — user-draggable canvas centre
    const ox = originOffsetRef.current.x, oy = originOffsetRef.current.y;

    // Main pen respects the draws flag on the final ArmA joint
    const mainPenDraws = armARef.current[armARef.current.length - 1]?.draws !== false;

    // Harmonograph velocity statistics — colour and ink each use their own
    // mapping, but both can share this inexpensive per-batch update.
    if (harVelColorModeRef.current !== 'off' || styleRef.current.velocityInkEnabled) {
      updateHarmoMaxima(harVelCfgRef.current, result.segments as HarmoSegmentData[]);
    }
    if (styleRef.current.velocityInkEnabled) {
      updateHarmonoInkSpeedStats(harmonoInkSpeedRef.current, result.segments);
    }

    for (let segIndex = 0; segIndex < result.segments.length; segIndex++) {
      const seg = result.segments[segIndex];
      if (!seg.penDown || !mainPenDraws) continue;
      const style = styleRef.current;

      // Alternating dual-color: track path length and flip phase at each interval
      if (style.altColorEnabled) {
        const segLen = Math.sqrt((seg.x1 - seg.x0) ** 2 + (seg.y1 - seg.y0) ** 2);
        altAccumRef.current += segLen;
        if (altAccumRef.current >= style.altSegmentLength) {
          altAccumRef.current = 0;
          altPhaseRef.current = !altPhaseRef.current;
        }
        ctx.strokeStyle = altPhaseRef.current ? style.altColor : style.foreground;
      }

      applySegmentStyle(ctx, style, seg.speed, seg.curvature);
      // Velocity colour modifies the active alternating colour instead of
      // replacing it, so both systems remain visible together.
      if (harVelColorModeRef.current !== 'off') {
        const velocityStroke = colorSegment(harVelCfgRef.current, seg);
        const alternatingStroke = style.altColorEnabled
          ? (altPhaseRef.current ? style.altColor : style.foreground)
          : null;
        ctx.strokeStyle = alternatingStroke
          ? blendStrokeColors(alternatingStroke, velocityStroke, 0.58)
          : velocityStroke;
      }

      // Unwrap x1/y1 to be continuous with x0/y0.
      // evaluateCurveAtT pre-wraps coords to [0, TORUS_SIZE).  A boundary-crossing
      // step (e.g. x going from 1198 → 1202) is stored as x0=1198, x1=2.  Without
      // unwrapping, drawTorusLine only iterates tile 0 and draws a full-width
      // diagonal slash instead of two short edge-touching strokes.  Unwrapping
      // restores x1=1202 so the tile loop sees an out-of-bounds value and splits
      // the segment at the boundary correctly.
      const ux1 = seg.x1 - (seg.x1 - seg.x0 >  half ? TORUS_SIZE
                           : seg.x0 - seg.x1 >  half ? -TORUS_SIZE : 0);
      const uy1 = seg.y1 - (seg.y1 - seg.y0 >  half ? TORUS_SIZE
                           : seg.y0 - seg.y1 >  half ? -TORUS_SIZE : 0);

      // Harmonograph zoom + stretch — scale the figure geometry around the canvas
      // centre (half), then add the origin-drag offset independently so the drag
      // delta is never multiplied by zoom (which would cause drift as you zoom).
      const hz = harmonoZoomRef.current, hsx = harmonoStretchXRef.current, hsy = harmonoStretchYRef.current;
      const zx0 = (seg.x0 - half) * hz * hsx + half + ox;
      const zy0 = (seg.y0 - half) * hz * hsy + half + oy;
      const zx1 = (ux1    - half) * hz * hsx + half + ox;
      const zy1 = (uy1    - half) * hz * hsy + half + oy;
      const { canvasX: wx0, canvasY: wy0 } = isShaperActive(shaperXRef.current, shaperYRef.current)
        ? applyWaveShapers(zx0, zy0, TORUS_SIZE, shaperXRef.current, shaperYRef.current)
        : { canvasX: zx0, canvasY: zy0 };
      const { canvasX: wx1, canvasY: wy1 } = isShaperActive(shaperXRef.current, shaperYRef.current)
        ? applyWaveShapers(zx1, zy1, TORUS_SIZE, shaperXRef.current, shaperYRef.current)
        : { canvasX: zx1, canvasY: zy1 };
      const drawX0 = hasRot ? rotX(wx0, wy0) : wx0;
      const drawY0 = hasRot ? rotY(wx0, wy0) : wy0;
      const drawX1 = hasRot ? rotX(wx1, wy1) : wx1;
      const drawY1 = hasRot ? rotY(wx1, wy1) : wy1;

      if (style.velocityInkEnabled) {
        const ink = velocityInkMapping(style, seg.speed, harmonoInkSpeedRef.current);
        const poolSignal = updateHarmonoPool(
          harmonoInkPoolRef.current,
          (drawX0 + drawX1) * 0.5,
          (drawY0 + drawY1) * 0.5,
          seg.curvature,
          ink.speedT,
          TORUS_SIZE,
        );
        const maxWidth = Math.max(0.5, Math.min(37, style.velocityInkMaxWidth ?? 6));
        const baseWidth = Math.max(0.25, ink.width);
        const poolPull = Math.min(1, poolSignal * (0.22 + seg.curvature * 0.55));
        const finalWidth = Math.min(maxWidth, baseWidth + (maxWidth - baseWidth) * poolPull);

        if (ink.width <= 0) {
          drawHarmonoNegativeSegment(ctx, drawX0, drawY0, drawX1, drawY1, ink.width, TORUS_SIZE);
        } else {
          ctx.lineWidth = finalWidth;
          drawTorusLine(ctx, drawX0, drawY0, drawX1, drawY1, 0, 0, TORUS_SIZE, true, null);
        }

        // Repeated visits and tight turns leave a capped liquid pool. The
        // radius is deliberately limited so a turn never becomes a giant blob.
        if (poolSignal > 0.2) {
          const poolRadius = Math.min(
            18.5,
            Math.max(0.7, maxWidth * 0.18 + poolSignal * maxWidth * (0.22 + seg.curvature * 0.7)),
          );
          ctx.save();
          ctx.fillStyle = ctx.strokeStyle;
          ctx.globalAlpha *= Math.min(0.55, 0.08 + poolSignal * (0.18 + seg.curvature * 0.22));
          drawHarmonoTorusCircle(
            ctx,
            (drawX0 + drawX1) * 0.5,
            (drawY0 + drawY1) * 0.5,
            poolRadius,
            TORUS_SIZE,
          );
          ctx.restore();
        }

        drawHarmonoSpeckles(
          ctx,
          drawX0,
          drawY0,
          drawX1,
          drawY1,
          style.velocityInkSpeckles ?? 0,
          poolSignal,
          seg.curvature,
          style.velocityInkMinWidth ?? 1,
          style.velocityInkMaxWidth ?? 6,
          result.t * 1000 + segIndex * 17.31,
          TORUS_SIZE,
        );
      } else {
        drawTorusLine(ctx, drawX0, drawY0, drawX1, drawY1, 0, 0, TORUS_SIZE, true, null);
      }

      // Live meter tracking
      speedCurrentRef.current = seg.speed;
      if (seg.speed > speedPeakRef.current) speedPeakRef.current = seg.speed;
      curvCurrentRef.current = seg.curvature;
      if (seg.curvature > curvPeakRef.current) curvPeakRef.current = seg.curvature;
    }

    // ── Secondary pens — joints with draws=true (excluding final ArmA = main pen) ──
    const hasSecB = armBRef.current.some(j => j.draws === true);
    const hasSecA = armARef.current.some((j, i) => j.draws === true && i < armARef.current.length - 1);
    if (hasSecB || hasSecA) {
      const { armBPositions, armAPositions, armBTip } = evaluateCompoundPositions(
        armARef.current, armBRef.current, result.t, couplingRef.current
      );
      const wrap = (v: number) => ((v % TORUS_SIZE) + TORUS_SIZE) % TORUS_SIZE;
      const CROSS = TORUS_SIZE * 0.45;

      const drawSecSeg = (key: string, ax: number, ay: number) => {
        const cx = wrap(ax), cy = wrap(ay);
        const prev = secPenPrevRef.current[key];
        if (prev && Math.abs(cx - prev.x) <= CROSS && Math.abs(cy - prev.y) <= CROSS) {
          applySegmentStyle(ctx, styleRef.current, 0, 0);
          if (hasRot) {
            drawTorusLine(ctx,
              rotX(prev.x, prev.y), rotY(prev.x, prev.y),
              rotX(cx, cy), rotY(cx, cy),
              0, 0, TORUS_SIZE, true, null);
          } else {
            drawTorusLine(ctx, prev.x, prev.y, cx, cy, 0, 0, TORUS_SIZE, true, null);
          }
        }
        secPenPrevRef.current[key] = { x: cx, y: cy };
      };

      if (hasSecB) {
        armBRef.current.forEach((joint, i) => {
          if (!joint.draws) return;
          drawSecSeg(`B${i}`, half + ox + armBPositions[i].x, half + oy + armBPositions[i].y);
        });
      }
      if (hasSecA) {
        armARef.current.forEach((joint, i) => {
          if (!joint.draws || i === armARef.current.length - 1) return;
          drawSecSeg(`A${i}`, half + ox + armBTip.x + armAPositions[i].x, half + oy + armBTip.y + armAPositions[i].y);
        });
      }
    }

    renderDisplay();
    renderOverlay();

    if (playingRef.current) rafRef.current = requestAnimationFrame(tick);
  }, [renderDisplay, renderOverlay]);

  const enterPhysarum = useCallback(() => {
    physarumModeRef.current = true;
    setPhysarumMode(true);
    attractorModeRef.current = false;
    setAttractorMode(false);
    if (!physarumStateRef.current) {
      physarumStateRef.current = createPhysarumState(physarumConfigRef.current);
      if (physarumCanvasRef.current && physarumStateRef.current) {
        renderPhysarum(physarumCanvasRef.current, physarumStateRef.current, physarumConfigRef.current);
      }
    }
    renderDisplay();
    renderOverlay();
    if (playingRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(tick);
    }
  }, [renderDisplay, renderOverlay, tick]);

  // ── Live meter — poll refs at 4 Hz into React state ──────────────────────
  useEffect(() => {
    const id = setInterval(() => {
      setSpeedReadout({ current: Math.round(speedCurrentRef.current), peak: Math.round(speedPeakRef.current) });
      setCurvReadout({ current: parseFloat(curvCurrentRef.current.toFixed(2)), peak: parseFloat(curvPeakRef.current.toFixed(2)) });
    }, 250);
    return () => clearInterval(id);
  }, []);

  // Brief archival plate splash on entry.
  useEffect(() => {
    const id = window.setTimeout(() => setShowIntroPlate(false), 2500);
    return () => window.clearTimeout(id);
  }, []);

  useEffect(() => {
    return () => {
      physarumImageBitmapRef.current?.close();
      physarumImageBitmapRef.current = null;
    };
  }, []);

  // ── Init ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    const tc = document.createElement('canvas');
    tc.width  = TORUS_SIZE;
    tc.height = TORUS_SIZE;
    torusCanvasRef.current = tc;
    const ctx = tc.getContext('2d')!;
    torusCtxRef.current = ctx;

    const pc = document.createElement('canvas');
    pc.width = physarumConfigRef.current.width;
    pc.height = physarumConfigRef.current.height;
    physarumCanvasRef.current = pc;
    physarumStateRef.current = createPhysarumState(physarumConfigRef.current);
    renderPhysarum(pc, physarumStateRef.current, physarumConfigRef.current);

    const lc = document.createElement('canvas');
    lc.width = DEFAULT_LAPLACIAN_CONFIG.width;
    lc.height = DEFAULT_LAPLACIAN_CONFIG.height;
    laplacianCanvasRef.current = lc;

    const initJoints = scalePresetAmplitudes(PRESET_TRIPLE_COMPOUND, TORUS_SIZE);
    armARef.current = initJoints;
    armBRef.current = [];

    ctx.fillStyle = DEFAULT_DRAW_STYLE.background;
    ctx.fillRect(0, 0, TORUS_SIZE, TORUS_SIZE);

    stepperRef.current = createStepperState(
      TORUS_SIZE, initJoints, [], COUPLING_OFF, DEFAULT_DASH_CONFIG
    );

    playingRef.current = true;
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafRef.current);
      cancelAnimationFrame(laplacianRafRef.current);
    };
  }, [tick]);

  // ── Play / pause ──────────────────────────────────────────────────────────
  const togglePlay = () => {
    const next = !playingRef.current;
    playingRef.current = next;
    setPlaying(next);
    if (next) {
      rafRef.current = requestAnimationFrame(tick);
    } else {
      // Hide the arm overlay when paused: clear it then re-composite the display
      overlayRef.current?.getContext('2d')?.clearRect(0, 0, TORUS_SIZE, TORUS_SIZE);
      renderDisplay();
    }
  };

  // ── Preset save / load / delete ──────────────────────────────────────────
  const savePreset = () => {
    const name = presetName.trim() || `Preset ${savedPresets.length + 1}`;
    const preset: App37Preset = {
      id: Date.now().toString(),
      name,
      savedAt: Date.now(),
      armAJoints,
      armBJoints,
      coupling,
      drawStyle,
      dashConfig,
      tableRotEnabled,
      tableRotSpeed,
      dt,
      stepsPerFrame,
      randomStart,
      physarumAngleMode: physarumConfig.angleMode,
      physarumAngleSet: [...physarumConfig.angleSet],
      physarumDiffusionEnabled: physarumConfig.diffusionEnabled,
      physarumCollisionEnabled: physarumConfig.collisionEnabled,
      physarumBounceSensitivity: physarumConfig.bounceSensitivity,
      physarumBaseColor: physarumConfig.baseColor,
      physarumBackgroundColor: physarumConfig.backgroundColor,
      physarumContrast: physarumConfig.contrast,
      physarumVelocityMix: physarumConfig.velocityMix,
      physarumVelocityPaletteId: physarumConfig.velocityPaletteId,
      physarumTrailWidth: physarumConfig.trailWidth,
      ...(attractorMode && {
        attractorMode: true,
        attractorType,
        attractorParams,
        attractorIter,
        attractorZoom,
        attractorStretchX,
        attractorStretchY,
      }),
      shaperX,
      shaperY,
      harmonoZoom,
      harmonoStretchX,
      harmonoStretchY,
      // attractor velocity colour
      velColorMode,
      velNormalise,
      velStops,
      velBands,
      lyapGain,
      lyapBias,
      // harmonograph velocity colour
      harVelMode,
      harVelNormalise,
      harVelStops,
      harVelBands,
      // harmonograph speed
      harmonoSteps,
      crazyMode,
      crazySteps,
    };
    const next = [...savedPresets, preset];
    setSavedPresets(next);
    lsSavePresets(next);
    setPresetName('');
  };

  const loadPreset = (p: App37Preset) => {
    // ── Draw style + shared params ────────────────────────────────────────
    setDrawStyle(p.drawStyle);     styleRef.current = p.drawStyle;
    setDashConfig(p.dashConfig);   dashRef.current = p.dashConfig;
    setTableRotEnabled(p.tableRotEnabled);
    setTableRotSpeed(p.tableRotSpeed);  tableRotSpeedRef.current = p.tableRotSpeed;
    if (p.tableRotSpeed !== 0) tableRotLastRef.current = p.tableRotSpeed;

    const tc  = torusCanvasRef.current;
    const ctx = torusCtxRef.current;

    if (p.attractorMode && p.attractorParams) {
      // ── Restore attractor preset ────────────────────────────────────────
      const type   = p.attractorType ?? 'clifford';
      const params = p.attractorParams;
      const iter  = p.attractorIter   ?? 800;
      const zoom  = p.attractorZoom   ?? 1;
      const strX  = p.attractorStretchX ?? 1;
      const strY  = p.attractorStretchY ?? 1;
      setAttractorType(type);
      setAttractorParams(params);
      setAttractorIter(iter);           attractorIterRef.current = iter;
      setAttractorZoom(zoom);           attractorZoomRef.current = zoom;
      setAttractorStretchX(strX);       attractorStretchXRef.current = strX;
      setAttractorStretchY(strY);       attractorStretchYRef.current = strY;
      setAttractorMode(true);           attractorModeRef.current = true;
      attractorStateRef.current = createAttractorState(params);
      morphEnabledRef.current = false;
      setMorphEnabled(false);
      if (tc && ctx && !noEraseOnLoad) {
        ctx.fillStyle = p.drawStyle.background;
        ctx.fillRect(0, 0, TORUS_SIZE, TORUS_SIZE);
      }
    } else {
      // ── Restore harmonograph preset ─────────────────────────────────────
      setAttractorMode(false);       attractorModeRef.current = false;
      setArmAJoints(p.armAJoints);  armARef.current = p.armAJoints;
      setArmBJoints(p.armBJoints);  armBRef.current = p.armBJoints;
      setCoupling(p.coupling);       couplingRef.current = p.coupling;
      setDt(p.dt);                   dtRef.current = p.dt;
      setStepsPerFrame(p.stepsPerFrame); stepsRef.current = p.stepsPerFrame;
      setRandomStart(p.randomStart); randomStartRef.current = p.randomStart;

      if (tc && ctx) {
        const t0 = p.randomStart ? Math.random() * 300 : 0;
        if (!noEraseOnLoad) {
          ctx.fillStyle = p.drawStyle.background;
          ctx.fillRect(0, 0, TORUS_SIZE, TORUS_SIZE);
        }
        stepperRef.current = createStepperState(
          TORUS_SIZE, p.armAJoints, p.armBJoints, p.coupling, p.dashConfig, t0
        );
        altAccumRef.current  = 0;
        altPhaseRef.current  = false;
        speedPeakRef.current = 0;
        curvPeakRef.current  = 0;
        secPenPrevRef.current = {};
      }
    }

    // ── Restore wave shaper ────────────────────────────────────────────────
    const sx = p.shaperX ?? DEFAULT_AXIS_SHAPER;
    const sy = p.shaperY ?? DEFAULT_AXIS_SHAPER;
    shaperXRef.current = sx; setShaperX(sx);
    shaperYRef.current = sy; setShaperY(sy);

    // ── Restore harmonograph zoom / stretch ────────────────────────────────
    const hz  = p.harmonoZoom     ?? 1;
    const hsx = p.harmonoStretchX ?? 1;
    const hsy = p.harmonoStretchY ?? 1;
    harmonoZoomRef.current = hz;     setHarmonoZoom(hz);
    harmonoStretchXRef.current = hsx; setHarmonoStretchX(hsx);
    harmonoStretchYRef.current = hsy; setHarmonoStretchY(hsy);

    // ── Restore attractor velocity colour ──────────────────────────────────
    if (p.velColorMode !== undefined) {
      const vm = p.velColorMode; velColorModeRef.current = vm; setVelColorMode(vm);
      velCfgRef.current.mode = vm;
    }
    if (p.velNormalise !== undefined) {
      const vn = p.velNormalise; velNormaliseRef.current = vn; setVelNormalise(vn);
      velCfgRef.current.normalise = vn;
    }
    if (p.velStops) { setVelStops(p.velStops); velCfgRef.current.stops = p.velStops; }
    if (p.velBands !== undefined) { setVelBands(p.velBands); velCfgRef.current.bands = p.velBands; }
    if (p.lyapGain !== undefined) { setLyapGain(p.lyapGain); velCfgRef.current.lyapGain = p.lyapGain; }
    if (p.lyapBias !== undefined) { setLyapBias(p.lyapBias); velCfgRef.current.lyapBias = p.lyapBias; }
    resetMaxima(velCfgRef.current);

    // ── Restore harmonograph velocity colour ───────────────────────────────
    if (p.harVelMode !== undefined) {
      harVelColorModeRef.current = p.harVelMode; setHarVelMode(p.harVelMode);
      harVelCfgRef.current.mode = p.harVelMode;
    }
    if (p.harVelNormalise !== undefined) {
      harVelNormaliseRef.current = p.harVelNormalise; setHarVelNormalise(p.harVelNormalise);
      harVelCfgRef.current.normalise = p.harVelNormalise;
    }
    if (p.harVelStops) { setHarVelStops(p.harVelStops); harVelCfgRef.current.stops = p.harVelStops; }
    if (p.harVelBands !== undefined) { setHarVelBands(p.harVelBands); harVelCfgRef.current.bands = p.harVelBands; }
    resetMaxima(harVelCfgRef.current);
    resetHarmonoInkSpeedStats(harmonoInkSpeedRef.current);

    // ── Restore harmonograph speed ─────────────────────────────────────────
    const hs = p.harmonoSteps ?? Math.min(p.stepsPerFrame ?? 3, 100);
    harmonoStepsRef.current = hs; setHarmonoSteps(hs);
    const cm = p.crazyMode ?? false;
    crazyModeRef.current = cm; setCrazyMode(cm);
    const cs = p.crazySteps ?? 1000;
    crazyStepsRef.current = cs; setCrazySteps(cs);

    if (
      p.physarumAngleMode !== undefined
      || p.physarumAngleSet !== undefined
      || p.physarumDiffusionEnabled !== undefined
      || p.physarumCollisionEnabled !== undefined
      || p.physarumBounceSensitivity !== undefined
      || p.physarumBaseColor !== undefined
      || p.physarumBackgroundColor !== undefined
      || p.physarumContrast !== undefined
      || p.physarumVelocityMix !== undefined
        || p.physarumVelocityPaletteId !== undefined
      || p.physarumTrailWidth !== undefined
    ) {
      const angleMode = p.physarumAngleMode ?? physarumConfigRef.current.angleMode;
      const angleSet = p.physarumAngleSet ?? physarumConfigRef.current.angleSet;
      const diffusionEnabled = p.physarumDiffusionEnabled ?? physarumConfigRef.current.diffusionEnabled;
      const collisionEnabled = p.physarumCollisionEnabled ?? physarumConfigRef.current.collisionEnabled;
      const bounceSensitivity = p.physarumBounceSensitivity ?? physarumConfigRef.current.bounceSensitivity;
      const baseColor = p.physarumBaseColor ?? physarumConfigRef.current.baseColor;
      const backgroundColor = p.physarumBackgroundColor ?? physarumConfigRef.current.backgroundColor;
      const contrast = p.physarumContrast ?? physarumConfigRef.current.contrast;
      const velocityMix = p.physarumVelocityMix ?? physarumConfigRef.current.velocityMix;
      const velocityPaletteId = p.physarumVelocityPaletteId ?? physarumConfigRef.current.velocityPaletteId;
      const velocityPalette = PHYSARUM_VELOCITY_PALETTES.find(palette => palette.id === velocityPaletteId);
      const trailWidth = p.physarumTrailWidth ?? physarumConfigRef.current.trailWidth;
      patchPhysarum({
        angleMode,
        angleSet,
        diffusionEnabled,
        collisionEnabled,
        bounceSensitivity,
        baseColor,
        backgroundColor,
        contrast,
        velocityMix,
        velocityPaletteId,
        ...(velocityPalette && { velocityStops: [...velocityPalette.stops] }),
        trailWidth,
      });
      setPhysarumAngleText(formatPhysarumAngles(angleSet));
      setPhysarumAngleStatus(null);
    }

    if (tc && ctx) {
      renderDisplay();
      overlayRef.current?.getContext('2d')?.clearRect(0, 0, TORUS_SIZE, TORUS_SIZE);
    }
    setShowPresets(false);
  };

  const deletePreset = (id: string) => {
    const next = savedPresets.filter(p => p.id !== id);
    setSavedPresets(next);
    lsSavePresets(next);
  };

  // ── Export ────────────────────────────────────────────────────────────────
  const renderAttractorExport = useCallback((canvas: HTMLCanvasElement, size: number) => {
    const current = attractorStateRef.current;
    if (!current) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    canvas.width = size;
    canvas.height = size;
    ctx.fillStyle = styleRef.current.background;
    ctx.fillRect(0, 0, size, size);

    const style = styleRef.current;
    ctx.globalCompositeOperation = (style.blendMode as GlobalCompositeOperation) ?? 'source-over';
    ctx.globalAlpha = style.opacity ?? 1;
    const dotSize = Math.max(1, Math.round(style.lineWidth ?? 1));
    const attrOx = originOffsetRef.current.x * size / TORUS_SIZE;
    const attrOy = originOffsetRef.current.y * size / TORUS_SIZE;
    const shaperX = shaperXRef.current;
    const shaperY = shaperYRef.current;
    const shaperActive = isShaperActive(shaperX, shaperY);
    const outputVelCfg = makeVelColorConfig({
      mode: velColorModeRef.current,
      normalise: velNormaliseRef.current,
      bands: velCfgRef.current.bands,
      stops: [...velCfgRef.current.stops],
      lyapGain: velCfgRef.current.lyapGain,
      lyapBias: velCfgRef.current.lyapBias,
    });
    let state: AttractorState = {
      ...current,
      params: { ...current.params },
      morphTarget: null,
    };
    const iterations = Math.min(
      120000,
      Math.max(12000, Math.round(attractorIterRef.current * (size / TORUS_SIZE) * 8)),
    );
    let remaining = iterations;

    const shapePoint = (rawX: number, rawY: number) => {
      const wx = ((rawX - attrOx) % size + size) % size;
      const wy = ((rawY - attrOy) % size + size) % size;
      if (shaperActive) {
        const shaped = applyWaveShapers(wx, wy, size, shaperX, shaperY);
        return {
          px: ((shaped.canvasX + attrOx) % size + size) % size,
          py: ((shaped.canvasY + attrOy) % size + size) % size,
        };
      }
      return {
        px: ((wx + attrOx) % size + size) % size,
        py: ((wy + attrOy) % size + size) % size,
      };
    };

    while (remaining > 0) {
      const batch = Math.min(5000, remaining);
      const result = advanceAttractor(
        state,
        batch,
        size,
        attrOx,
        attrOy,
        attractorZoomRef.current,
        attractorStretchXRef.current,
        attractorStretchYRef.current,
      );
      state = result.state;
      if (velColorModeRef.current !== 'off') {
        updateMaxima(outputVelCfg, result.points);
        for (const point of result.points) {
          ctx.fillStyle = colorPoint(outputVelCfg, point);
          const { px, py } = shapePoint(point.x, point.y);
          ctx.fillRect(px, py, dotSize, dotSize);
        }
      } else {
        ctx.fillStyle = style.foreground;
        for (const point of result.points) {
          const { px, py } = shapePoint(point.x, point.y);
          ctx.fillRect(px, py, dotSize, dotSize);
        }
      }
      remaining -= batch;
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }, []);

  const exportJpeg = async () => {
    const tc = torusCanvasRef.current;
    if (!tc || exportBusy) return;
    const wasPlaying = playingRef.current;
    if (wasPlaying) {
      playingRef.current = false;
      cancelAnimationFrame(rafRef.current);
      setPlaying(false);
    }
    setExportBusy(true);
    setExportStatus('Preparing export…');
    // Physarum export is intentionally an immediate capture of the live
    // simulation. The old size-based path only enlarged/resampled the field
    // and then ran a few extra steps, so its 1800–3200 labels overstated the
    // actual detail. Preview quality is now the source of simulation detail.
    if (physarumModeRef.current && displayRef.current) {
      const snapshot = document.createElement('canvas');
      snapshot.width = TORUS_SIZE;
      snapshot.height = TORUS_SIZE;
      const snapshotCtx = snapshot.getContext('2d');
      if (!snapshotCtx) {
        setExportBusy(false);
        if (wasPlaying) {
          playingRef.current = true;
          setPlaying(true);
          rafRef.current = requestAnimationFrame(tick);
        }
        return;
      }
      snapshotCtx.drawImage(displayRef.current, 0, 0);
      if (overlayRef.current) snapshotCtx.drawImage(overlayRef.current, 0, 0);
      try {
        setExportStatus('Saving current Physarum frame…');
        await yieldToBrowser();
        await saveCanvasAs(snapshot, 'App 37 Physarum', `physarum-${TORUS_SIZE}px-${Date.now()}.jpg`);
        setExportStatus(`Saved current ${TORUS_SIZE}px Physarum frame`);
      } catch (error) {
        console.error('App 37 Physarum frame export failed', error);
        setExportStatus('Export failed on this device; try again.');
      } finally {
        setExportBusy(false);
        if (wasPlaying) {
          playingRef.current = true;
          setPlaying(true);
          rafRef.current = requestAnimationFrame(tick);
        }
      }
      return;
    }
    // When paused, the displayed torus is already the finished image. Save
    // that exact composed frame instead of rebuilding a larger simulation.
    if (!wasPlaying && displayRef.current) {
      setExportStatus('Saving paused frame…');
      await yieldToBrowser();
      const snapshot = document.createElement('canvas');
      snapshot.width = TORUS_SIZE;
      snapshot.height = TORUS_SIZE;
      const snapshotCtx = snapshot.getContext('2d');
      if (!snapshotCtx) {
        setExportBusy(false);
        return;
      }
      snapshotCtx.drawImage(displayRef.current, 0, 0);
      if (overlayRef.current) snapshotCtx.drawImage(overlayRef.current, 0, 0);
      try {
        await saveCanvasAs(snapshot, 'App 37 paused frame', `physarum-paused-${Date.now()}.jpg`);
        setExportStatus(`Saved current ${TORUS_SIZE}px paused frame`);
      } catch (error) {
        console.error('App 37 paused-frame export failed', error);
        setExportStatus('Export failed on this device; try again.');
      } finally {
        setExportBusy(false);
      }
      return;
    }
    // Strange Attractor is already a completed, accumulated image on the
    // visible canvas. Save that exact composed frame whether the animation
    // was playing or paused. Rebuilding or rescaling it through the generic
    // final-render path can make the saved JPEG look much fainter than the
    // frame the user is seeing.
    if (attractorModeRef.current && displayRef.current) {
      setExportStatus('Saving complete attractor frame…');
      await yieldToBrowser();
      try {
        const snapshot = document.createElement('canvas');
        snapshot.width = TORUS_SIZE;
        snapshot.height = TORUS_SIZE;
        const snapshotCtx = snapshot.getContext('2d');
        if (!snapshotCtx) throw new Error('Could not create attractor export canvas');
        snapshotCtx.globalCompositeOperation = 'source-over';
        snapshotCtx.globalAlpha = 1;
        snapshotCtx.fillStyle = styleRef.current.background;
        snapshotCtx.fillRect(0, 0, TORUS_SIZE, TORUS_SIZE);
        snapshotCtx.drawImage(displayRef.current, 0, 0);
        if (overlayRef.current) snapshotCtx.drawImage(overlayRef.current, 0, 0);
        await saveCanvasAs(
          snapshot,
          'App 37 Strange Attractor',
          `strange-attractor-${TORUS_SIZE}px-${Date.now()}.jpg`,
        );
        setExportStatus(`Saved complete ${TORUS_SIZE}px attractor frame`);
      } catch (error) {
        console.error('App 37 attractor frame export failed', error);
        setExportStatus('Export failed on this device; try again.');
      } finally {
        setExportBusy(false);
        if (wasPlaying) {
          playingRef.current = true;
          setPlaying(true);
          rafRef.current = requestAnimationFrame(tick);
        }
      }
      return;
    }
    // A timer gives React and the browser a paint opportunity. A promise
    // resolved inside requestAnimationFrame can resume before that paint.
    await yieldToBrowser();
    try {
      const requestedSize = Math.max(1200, Math.min(FINAL_EXPORT_SIZES[FINAL_EXPORT_SIZES.length - 1], exportSize));
      // iPad/Safari has a lower practical canvas-memory ceiling than desktop
      // Safari/Chrome. Keep the selectable sizes high-res, but cap the one-off
      // render before it can allocate an unreliable multi-canvas workload.
      const deviceSafeMax = navigator.maxTouchPoints > 0 ? 2400 : 3200;
      const size = Math.min(requestedSize, deviceSafeMax);
      if (size !== requestedSize) {
        setExportStatus(`Touch device safety cap: rendered at ${size}px`);
      }
      const out = document.createElement('canvas');
      out.width = size;
      out.height = size;
      const ctx = out.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = styleRef.current.background;
      ctx.fillRect(0, 0, size, size);

      if (physarumModeRef.current && physarumStateRef.current) {
        setExportStatus('Preparing high-resolution Physarum state…');
        await yieldToBrowser();
        const current = physarumStateRef.current;
        const config = physarumConfigRef.current;
        const finalConfig: PhysarumConfig = {
          ...config,
          quality: 'standard',
          width: size,
          height: size,
        };
        if (!physarumShowBaseRef.current) {
          ctx.fillStyle = finalConfig.backgroundColor;
          ctx.fillRect(0, 0, size, size);
        }
        const finalState = resamplePhysarumState(current, finalConfig);
        if (physarumImageBitmapRef.current) {
          setExportStatus('Rebuilding image source…');
          await yieldToBrowser();
          finalState.imageField.set(buildPhysarumImageField(
            physarumImageBitmapRef.current,
            size,
            size,
            finalConfig.imageInvert,
            finalConfig.imageContrast,
            finalConfig.imageEdgeEnabled,
            finalConfig.imageEdgeInfluence,
          ));
        }
        setExportStatus('Rendering export…');
        await yieldToBrowser();
        const finalSteps = Math.max(4, Math.round(12 * TORUS_SIZE / size));
        stepPhysarum(finalState, finalConfig, finalSteps);
        const rendered = document.createElement('canvas');
        renderPhysarum(rendered, finalState, finalConfig);
        if (physarumShowBaseRef.current) ctx.drawImage(tc, 0, 0, size, size);
        ctx.drawImage(rendered, 0, 0, size, size);
        if (laplacianActiveRef.current && laplacianCanvasRef.current) {
          ctx.drawImage(laplacianCanvasRef.current, 0, 0, size, size);
        }
        if (physarumShowBaseRef.current && overlayRef.current) {
          ctx.drawImage(overlayRef.current, 0, 0, size, size);
        }
      } else if (attractorModeRef.current) {
        // The attractor is an accumulated drawing: every animation tick adds
        // points to the torus canvas. Re-running only a bounded export batch
        // here loses nearly all of the completed trail and produces a sparse
        // camera-roll image. Preserve the finished artwork and scale it to
        // the requested output size instead.
        ctx.drawImage(tc, 0, 0, size, size);
        if (overlayRef.current) ctx.drawImage(overlayRef.current, 0, 0, size, size);
      } else {
        ctx.drawImage(tc, 0, 0, size, size);
        if (laplacianActiveRef.current && laplacianCanvasRef.current) {
          ctx.drawImage(laplacianCanvasRef.current, 0, 0, size, size);
        }
        if (overlayRef.current) ctx.drawImage(overlayRef.current, 0, 0, size, size);
      }

      setExportStatus('Encoding JPEG…');
      await yieldToBrowser();
      const modeName = physarumModeRef.current ? 'physarum'
        : attractorModeRef.current ? 'strange-attractor' : 'harmonograph';
      await saveCanvasAs(out, `App 37 ${modeName}`, `${modeName}-${size}px-${Date.now()}.jpg`);
      if (size === requestedSize) setExportStatus(`Saved ${size}px ${modeName} render`);
    } catch (error) {
      console.error('App 37 export failed', error);
      setExportStatus('Export failed on this device; try a smaller size.');
    } finally {
      setExportBusy(false);
      if (wasPlaying) {
        playingRef.current = true;
        setPlaying(true);
        rafRef.current = requestAnimationFrame(tick);
      }
    }
  };

  // ── Region fill ───────────────────────────────────────────────────────────
  const applyFill = () => {
    const tc  = torusCanvasRef.current;
    const ctx = torusCtxRef.current;
    if (!tc || !ctx || fillBusy) return;
    setFillBusy(true);
    setTimeout(() => {
      try {
        const off = document.createElement('canvas');
        off.width  = TORUS_SIZE;
        off.height = TORUS_SIZE;
        const offCtx = off.getContext('2d')!;
        const invertThreshold = !bgIsLight(styleRef.current.background);
        fillRegions(tc, offCtx, { ...fillConfig, opacity: 1, invertThreshold, palette: fourColors });
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = fillConfig.opacity;
        ctx.drawImage(off, 0, 0);
        ctx.restore();
        renderDisplay();
      } finally {
        setFillBusy(false);
      }
    }, 0);
  };

  // ── Arm A joint handlers ──────────────────────────────────────────────────
  const updateArmAJoint = useCallback((i: number, j: Joint) => {
    setArmAPreset(null);   // clear preset highlight when manually editing
    setArmAJoints(prev => {
      const next = prev.map((jj, idx) => idx === i ? j : jj);
      armARef.current = next;
      if (stepperRef.current) {
        stepperRef.current = createStepperState(
          TORUS_SIZE, next, armBRef.current, couplingRef.current, dashRef.current
        );
        resetHarmonoInkSpeedStats(harmonoInkSpeedRef.current);
      }
      return next;
    });
  }, []);

  const addJoint = useCallback(() => {
    setArmAJoints(prev => {
      if (prev.length >= 3) return prev;
      const next = [...prev, defaultJoint()];
      armARef.current = next;
      return next;
    });
  }, []);

  const removeJoint = useCallback((i: number) => {
    setArmAJoints(prev => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((_, idx) => idx !== i);
      armARef.current = next;
      if (stepperRef.current) {
        stepperRef.current = createStepperState(
          TORUS_SIZE, next, armBRef.current, couplingRef.current, dashRef.current
        );
        resetHarmonoInkSpeedStats(harmonoInkSpeedRef.current);
      }
      return next;
    });
  }, []);

  const loadArmAPreset = useCallback((label: string, joints: Joint[]) => {
    const scaled = scalePresetAmplitudes(joints, TORUS_SIZE);
    armARef.current = scaled;
    setArmAJoints(scaled);
    setArmAPreset(label);
    reset();
  }, [reset]);

  // ── Arm B handlers ────────────────────────────────────────────────────────
  const selectArmB = useCallback((label: string, joints: Joint[]) => {
    setArmBPreset(label);
    setArmBJoints(joints);
    armBRef.current = joints;
    const next: CouplingConfig = joints.length > 0 ? COUPLING_ON : COUPLING_OFF;
    couplingRef.current = next;
    setCoupling(next);
    reset();
  }, [reset]);

  const updateArmBJoint = useCallback((i: number, j: Joint) => {
    setArmBPreset(null as unknown as string);
    setArmBJoints(prev => {
      const next = prev.map((jj, idx) => idx === i ? j : jj);
      armBRef.current = next;
      if (stepperRef.current) {
        stepperRef.current = createStepperState(
          TORUS_SIZE, armARef.current, next, couplingRef.current, dashRef.current
        );
        resetHarmonoInkSpeedStats(harmonoInkSpeedRef.current);
      }
      return next;
    });
  }, []);

  const addBJoint = useCallback(() => {
    setArmBJoints(prev => {
      if (prev.length >= 3) return prev;
      const next = [...prev, defaultJoint()];
      armBRef.current = next;
      const nc: CouplingConfig = COUPLING_ON;
      couplingRef.current = nc;
      setCoupling(nc);
      return next;
    });
  }, []);

  const removeBJoint = useCallback((i: number) => {
    setArmBJoints(prev => {
      if (prev.length <= 0) return prev;
      const next = prev.filter((_, idx) => idx !== i);
      armBRef.current = next;
      const nc: CouplingConfig = next.length > 0 ? COUPLING_ON : COUPLING_OFF;
      couplingRef.current = nc;
      setCoupling(nc);
      if (stepperRef.current) {
        stepperRef.current = createStepperState(
          TORUS_SIZE, armARef.current, next, nc, dashRef.current
        );
        resetHarmonoInkSpeedStats(harmonoInkSpeedRef.current);
      }
      return next;
    });
  }, []);

  // ── Draw style ────────────────────────────────────────────────────────────
  const applyStyle = useCallback((s: DrawStyle) => {
    styleRef.current = s;
    setDrawStyle(s);
    const tc  = torusCanvasRef.current;
    const ctx = torusCtxRef.current;
    if (tc && ctx) {
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.fillStyle = s.background;
      ctx.fillRect(0, 0, TORUS_SIZE, TORUS_SIZE);
      renderDisplay();
    }
  }, [renderDisplay]);

  const updateStyle = useCallback((patch: Partial<DrawStyle>) => {
    const next = { ...styleRef.current, ...patch };
    styleRef.current = next;
    setDrawStyle(next);
    setStylePreset('Custom');
    // Force a draw on the very next rAF frame so slow-stepping sessions
    // show the new style immediately instead of waiting for the next segment.
    const _eff = crazyModeRef.current ? crazyStepsRef.current : harmonoStepsRef.current;
    stepAccumRef.current = Math.max(stepAccumRef.current, _eff);
    if (patch.background) {
      // Don't fill immediately — ask for confirmation first
      setPendingBg(patch.background);
    }
  }, [renderDisplay]);

  const commitBg = useCallback(() => {
    if (!pendingBg) return;
    const tc  = torusCanvasRef.current;
    const ctx = torusCtxRef.current;
    if (tc && ctx) {
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.fillStyle = pendingBg;
      ctx.fillRect(0, 0, TORUS_SIZE, TORUS_SIZE);
      renderDisplay();
    }
    setPendingBg(null);
  }, [pendingBg, renderDisplay]);

  // ── Render ────────────────────────────────────────────────────────────────
  const panelStyle: React.CSSProperties = {
    width: 276, minWidth: 276, height: '100%', overflowY: 'auto',
    background: '#080c18', borderLeft: '1px solid #141830',
    padding: '10px 12px', boxSizing: 'border-box', flexShrink: 0,
    fontFamily: 'Inter, system-ui, sans-serif',
  };
  const selectedPhysarumVelocityPalette = PHYSARUM_VELOCITY_PALETTES.find(
    palette => palette.id === physarumConfig.velocityPaletteId,
  ) ?? PHYSARUM_VELOCITY_PALETTES[0];

  const btnSel: React.CSSProperties = {
    padding: '3px 8px', fontSize: 11, borderRadius: 4, cursor: 'pointer', border: 'none',
    background: '#2a3a5e', color: '#7ab4ff', fontWeight: 600,
  };
  const btnUnsel: React.CSSProperties = {
    padding: '3px 8px', fontSize: 11, borderRadius: 4, cursor: 'pointer', border: 'none',
    background: '#121828', color: '#4a6080',
  };
  const selectStyle: React.CSSProperties = {
    width: '100%', background: '#0e1628', color: '#8aa8cc', border: '1px solid #1e2a40',
    borderRadius: 4, padding: '3px 6px', fontSize: 11, cursor: 'pointer',
  };

  return (
    <>
    {showIntroPlate && (
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 100,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#050508',
          pointerEvents: 'auto',
        }}
      >
        <img
          src={introPlate}
          alt=""
          draggable={false}
          style={{
            display: 'block',
            width: 'min(48vw, 480px)',
            height: 'auto',
            maxHeight: '48vh',
            objectFit: 'contain',
          }}
        />
      </div>
    )}
    <div style={{ position: 'fixed', inset: 0, display: 'flex', flexDirection: 'row', background: '#050508' }}>

      {/* ── Home button — fixed top-left, clears iPad Pro status bar ── */}
      <Link href="/">
        <button
          data-testid="button-home"
          style={{
            position: 'fixed',
            top: 'max(10px, calc(env(safe-area-inset-top, 0px) + 6px))',
            left: 'max(10px, env(safe-area-inset-left, 10px))',
            zIndex: 50,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: '6px', background: '#1a0e00cc', color: '#c09040',
            border: '1px solid #4a3010', borderRadius: 6, cursor: 'pointer',
          }}
        >
          <Home size={16} />
        </button>
      </Link>

      {/* ── Canvas-edge quick controls — Play/Pause + Erase, no scrolling needed ── */}
      <div style={{
        position: 'fixed',
        right: 284,
        top: '50%',
        transform: 'translateY(-50%)',
        zIndex: 40,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}>
        <button
          onClick={() => { showArmRef.current = !showArmRef.current; setShowArm(s => !s); renderOverlay(); }}
          title={showArm ? 'Hide pendulum' : 'Show pendulum'}
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            width: 40, height: 40, borderRadius: 8, cursor: 'pointer',
            border: `2px solid ${showArm ? '#2a6a8a' : '#1a3040'}`,
            background: showArm ? '#0a2535' : '#080f18',
            color: showArm ? '#4ab0e0' : '#2a5060',
            boxShadow: '0 2px 8px rgba(0,0,0,0.5)',
            fontSize: 18, fontWeight: 700, lineHeight: 1,
          }}
        >
          ⟳
        </button>
        <button
          onClick={togglePlay}
          title={playing ? 'Pause' : 'Play'}
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            width: 40, height: 40, borderRadius: 8, cursor: 'pointer', border: 'none',
            background: playing ? '#1a2a1a' : '#2a1a1a',
            color: playing ? '#60c060' : '#c06060',
            boxShadow: '0 2px 8px rgba(0,0,0,0.5)',
          }}
        >
          {playing ? <Pause size={18} /> : <Play size={18} />}
        </button>
        <button
          onClick={reset}
          title="Erase"
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            width: 40, height: 40, borderRadius: 8, cursor: 'pointer', border: 'none',
            background: '#1a1010', color: '#c07070',
            boxShadow: '0 2px 8px rgba(0,0,0,0.5)',
          }}
        >
          <RotateCcw size={16} />
        </button>
      </div>

      {/* ── Canvas area — single tile fills available space ── */}
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        <div style={{ position: 'relative', width: 'calc(100vh - 200px)', height: 'calc(100vh - 200px)', maxWidth: 'calc(100% - 80px)', aspectRatio: '1 / 1', border: '3px solid #2a8080', boxShadow: '0 0 0 3px #0a2a2a, 0 0 32px 4px rgba(42,128,128,0.18)' }}>
          <canvas
            ref={displayRef}
            width={TORUS_SIZE}
            height={TORUS_SIZE}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', cursor: 'crosshair', touchAction: 'none' }}
            onPointerDown={handleDisplayPointerDown}
            onPointerMove={handleDisplayPointerMove}
            onPointerUp={handleDisplayPointerUp}
            onPointerCancel={handleDisplayPointerUp}
          />
          <canvas
            ref={overlayRef}
            width={TORUS_SIZE}
            height={TORUS_SIZE}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
          />
        </div>
      </div>

      {/* ── Control panel ── */}
      <div style={panelStyle}>

        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
          <div>
            <div style={{ fontSize: 10, fontWeight: 700, color: '#6ae0d0', letterSpacing: '0.06em' }}>
              COUPLED COMPOUND HARMONOGRAPH
            </div>
          </div>
        </div>
        {/* Mode toggle — own row */}
        <div style={{ display: 'flex', gap: 5, marginBottom: 8 }}>
          <button onClick={() => {
            if (laplacianActiveRef.current) stopLaplacian();
            attractorModeRef.current = false;
            physarumModeRef.current = false;
            setAttractorMode(false);
            setPhysarumMode(false);
            renderDisplay();
            renderOverlay();
          }}
            style={{ ...(!attractorMode && !physarumMode ? btnSel : btnUnsel), flex: 1, fontSize: 11, padding: '5px 0', fontWeight: 700 }}>
            HARMONOGRAPH
          </button>
          <button onClick={() => {
            if (laplacianActiveRef.current) stopLaplacian();
            attractorModeRef.current = true;
            physarumModeRef.current = false;
            setAttractorMode(true);
            setPhysarumMode(false);
            if (!attractorStateRef.current) {
              attractorStateRef.current = createAttractorState(attractorParams);
            }
            renderDisplay();
            renderOverlay();
          }} style={{ ...(attractorMode ? { ...btnSel, background: '#1a0a30', color: '#a060ff', border: '1px solid #6040c0' } : btnUnsel), flex: 1, fontSize: 11, padding: '5px 0', fontWeight: 700 }}>
            ATTRACTOR
          </button>
          <button onClick={enterPhysarum}
            style={{ ...(physarumMode ? { ...btnSel, background: '#062a2a', color: '#55d6c2', border: '1px solid #2a9080' } : btnUnsel), flex: 1, fontSize: 11, padding: '5px 0', fontWeight: 700 }}>
            PHYSARUM
          </button>
        </div>

        {/* Action row */}
        <div style={{ display: 'flex', gap: 5, marginBottom: 8, flexWrap: 'wrap' }}>
          <button
            onClick={togglePlay}
            disabled={exportBusy}
            style={{
              ...btnSel, background: playing ? '#1a2a1a' : '#2a1a1a',
              color: playing ? '#60c060' : '#c06060', padding: '4px 10px',
              opacity: exportBusy ? 0.55 : 1, cursor: exportBusy ? 'wait' : 'pointer',
            }}
          >
            {playing ? <Pause size={12} /> : <Play size={12} />}
          </button>
          <button onClick={reset} style={{
            ...btnUnsel, padding: '6px 14px',
            display: 'flex', alignItems: 'center', gap: 5,
            color: '#c07070', fontSize: 12, fontWeight: 600,
          }}>
            <RotateCcw size={13} /> Erase
          </button>
          <button
            onClick={() => {
              const next = !randomStartRef.current;
              randomStartRef.current = next;
              setRandomStart(next);
            }}
            title="Random start position"
            style={{ ...randomStart ? btnSel : btnUnsel, padding: '4px 8px', fontSize: 13 }}
          >
            🎲
          </button>
          <button
            onClick={applyFill}
            disabled={fillBusy}
            style={{ ...btnUnsel, padding: '4px 10px', color: fillBusy ? '#333' : '#4a80c0' }}
          >
            <Layers size={12} />
          </button>
          <button
            onClick={() => setShowPresets(true)}
            style={{
              ...btnUnsel, padding: '4px 10px', fontSize: 11, fontWeight: 700,
              color: '#60d0a0', border: '1px solid #1a4030',
              background: savedPresets.length > 0 ? '#0a1f16' : undefined,
            }}
          >
            ★ {savedPresets.length > 0 ? savedPresets.length : 'Presets'}
          </button>
        </div>

        {/* Final export quality. Physarum saves the actual live frame instead
            of presenting an enlarged field as higher simulation detail. */}
        {!physarumMode && (
          <div style={{ ...LROW, marginBottom: 5 }}>
            <span style={LBL}>Final export</span>
            <select
              value={exportSize}
              onChange={e => {
                setExportSize(Number(e.target.value));
                setExportStatus(null);
              }}
              style={{ ...selectStyle, width: 112 }}
            >
              {FINAL_EXPORT_SIZES.map(size => <option key={size} value={size}>{size}px</option>)}
            </select>
          </div>
        )}
        <div style={{ fontSize: 10, color: '#3a5060', marginBottom: 6 }}>
          {physarumMode
            ? `Physarum saves the current ${TORUS_SIZE}px frame immediately`
            : playing ? 'export reruns at the selected size' : `paused: save the current ${TORUS_SIZE}px frame immediately`}
        </div>
        {exportStatus && (
          <div style={{ fontSize: 10, color: exportStatus.startsWith('Export failed') ? '#d98080' : '#72bcae', marginBottom: 6 }}>
            {exportStatus}
          </div>
        )}

        {/* Save JPEG */}
        <button
          onClick={exportJpeg}
          disabled={exportBusy || physarumQualityBusy}
          style={{
            width: '100%', padding: '10px 0', borderRadius: 6, border: 'none',
            background: 'linear-gradient(135deg, #6b21a8, #9333ea)',
            color: '#f3e8ff', fontSize: 13, fontWeight: 700,
            cursor: exportBusy || physarumQualityBusy ? 'wait' : 'pointer', letterSpacing: '0.05em',
            opacity: exportBusy || physarumQualityBusy ? 0.65 : 1,
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7,
            marginBottom: 2,
          }}
        >
          <Download size={14} /> {exportBusy
            ? 'Saving…'
            : physarumMode
              ? `Save current frame · ${TORUS_SIZE}px`
              : playing ? `Save JPEG · ${exportSize}px` : `Save paused frame · ${TORUS_SIZE}px`}
        </button>

        {/* ── TOROIDAL LAPLACIAN ───────────────────────────────────────────── */}
        {(
          <div style={{ ...SEC, borderTopColor: '#28506a' }}>
            <button
              data-testid="button-laplacian"
              onClick={toggleLaplacian}
              style={{
                width: '100%', padding: '8px 0', borderRadius: 5, cursor: 'pointer',
                border: `1px solid ${laplacianActive ? '#3a91b8' : '#1c3548'}`,
                background: laplacianActive ? '#0b3042' : '#08131d',
                color: laplacianActive ? '#79d8f5' : '#54748a',
                fontSize: 12, fontWeight: 700, letterSpacing: '0.08em',
              }}
            >
              Laplacian {laplacianActive ? 'SEEDED' : 'SEED CURRENT CANVAS'}
            </button>
            {laplacianActive && (
              <div style={{ marginTop: 8 }}>
                <div style={{ fontSize: 10, color: '#4f89a4', lineHeight: 1.35, marginBottom: 8 }}>
                  Toroidal diffusion layer · animation is manual
                </div>

                <div style={{ border: '1px solid #20465b', borderRadius: 5, padding: 7, marginBottom: 9, background: '#081923' }}>
                  <input
                    ref={laplacianImageInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleLaplacianImageChange}
                    style={{ display: 'none' }}
                    data-testid="input-laplacian-image"
                  />
                  <div style={{ ...LROW, marginBottom: 6 }}>
                    <span style={{ ...LBL, color: '#79d8f5' }}>Seed source</span>
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button
                        data-testid="button-laplacian-import"
                        onClick={() => laplacianImageInputRef.current?.click()}
                        style={{ ...btnSel, padding: '4px 7px', fontSize: 10, color: '#8de5fa', background: '#12384a' }}
                      >
                        <Upload size={11} /> IMPORT IMAGE
                      </button>
                      <button
                        onClick={clearPhysarumImage}
                        disabled={!physarumHasImage}
                        style={{ ...btnUnsel, padding: '4px 7px', fontSize: 10, color: '#d89b9b', opacity: physarumHasImage ? 1 : 0.45 }}
                      >
                        CLEAR
                      </button>
                    </div>
                  </div>
                  <div style={{ fontSize: 9, color: physarumImageInfo ? '#79b8c9' : '#3d6578', lineHeight: 1.35, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {physarumImageInfo
                      ? `${physarumImageInfo.name} · ${physarumImageInfo.width}×${physarumImageInfo.height}`
                      : 'No image selected · uses the current visible canvas'}
                  </div>
                  <div style={{ fontSize: 9, color: '#3d6578', lineHeight: 1.35, marginTop: 3 }}>
                    The Laplacian captures the visible canvas, whatever mode is showing.
                  </div>
                </div>

                <div style={{ ...LROW, marginBottom: 7 }}>
                  <span style={LBL}>Animation</span>
                  <span style={{ ...VAL, color: laplacianRunning ? '#76d6a1' : '#f0bb79' }}>
                    {laplacianRunning ? 'RUNNING' : 'STOPPED'} · STEP {laplacianStateRef.current?.step ?? 0}/{laplacianConfig.maxSteps}
                  </span>
                </div>

                <div style={LROW}>
                  <span style={LBL}>Target blob scale</span>
                  <span style={{ ...VAL, color: '#79d8f5' }}>
                    {Math.round(laplacianTarget * laplacianConfig.maxSteps)} steps
                  </span>
                </div>
                <Slider
                  min={0} max={1} step={0.01}
                  value={[laplacianTarget]}
                  onValueChange={([v]) => { laplacianTargetRef.current = v; setLaplacianTarget(v); }}
                  className="mb-2"
                />
                <div style={{ fontSize: 9, color: '#3d6578', marginTop: -1, marginBottom: 7 }}>
                  Choose the still you want, then press Apply below.
                </div>

                <div style={LROW}>
                  <span style={LBL}>Smoothing strength</span>
                  <span style={VAL}>{Math.round(laplacianConfig.smoothingStrength * 100)}%</span>
                </div>
                <Slider
                  min={0.02} max={1} step={0.01}
                  value={[laplacianConfig.smoothingStrength]}
                  onValueChange={([v]) => patchLaplacian({ smoothingStrength: v })}
                  className="mb-2"
                />

                <div style={LROW}>
                  <span style={LBL}>Scale growth</span>
                  <span style={VAL}>{laplacianConfig.stepsPerSecond.toFixed(1)} steps/s</span>
                </div>
                <Slider
                  min={0.25} max={24} step={0.25}
                  value={[laplacianConfig.stepsPerSecond]}
                  onValueChange={([v]) => patchLaplacian({ stepsPerSecond: v })}
                  className="mb-2"
                />

                <div style={LROW}>
                  <span style={LBL}>Layer opacity</span>
                  <span style={VAL}>{Math.round(laplacianConfig.opacity * 100)}%</span>
                </div>
                <Slider
                  min={0.05} max={1} step={0.01}
                  value={[laplacianConfig.opacity]}
                  onValueChange={([v]) => patchLaplacian({ opacity: v })}
                  className="mb-1"
                />

                <button
                  data-testid="button-laplacian-apply"
                  onClick={applyLaplacian}
                  style={{
                    width: '100%', padding: '8px 0', borderRadius: 5, cursor: 'pointer',
                    border: '1px solid #2e7894', background: '#103a4d', color: '#9ce8fa',
                    fontSize: 11, fontWeight: 700, letterSpacing: '0.04em', marginTop: 7,
                  }}
                >
                  {laplacianComputing ? 'Restart Apply · Render Still' : 'Apply Changes · Render Still'}
                </button>
                <button
                  data-testid="button-laplacian-stop-apply"
                  onClick={stopLaplacianComputation}
                  disabled={!laplacianComputing}
                  style={{
                    width: '100%', padding: '6px 0', borderRadius: 5, cursor: laplacianComputing ? 'pointer' : 'default',
                    border: '1px solid #754357', background: '#2b1724', color: '#efa4b9',
                    fontSize: 10, fontWeight: 700, letterSpacing: '0.04em', marginTop: 5,
                    opacity: laplacianComputing ? 1 : 0.45,
                  }}
                >
                  Stop Still Computation
                </button>
                <div style={{ display: 'flex', gap: 5, marginTop: 5 }}>
                  <button
                    data-testid="button-laplacian-previous"
                    onClick={() => stepLaplacianOnce(-1)}
                    disabled={!laplacianStateRef.current?.step}
                    style={{ ...btnUnsel, flex: 1, padding: '7px 0', opacity: laplacianStateRef.current?.step ? 1 : 0.45 }}
                  >
                    ← Previous Step
                  </button>
                  <button
                    data-testid="button-laplacian-next"
                    onClick={() => stepLaplacianOnce(1)}
                    disabled={!laplacianStateRef.current?.seeded || (laplacianStateRef.current?.step ?? 0) >= laplacianConfig.maxSteps}
                    style={{ ...btnSel, flex: 1, padding: '7px 0', opacity: laplacianStateRef.current?.seeded ? 1 : 0.45 }}
                  >
                    Next Step →
                  </button>
                </div>
                <button
                  data-testid="button-laplacian-animation"
                  onClick={toggleLaplacianAnimation}
                  disabled={!laplacianStateRef.current?.seeded}
                  style={{
                    width: '100%', padding: '8px 0', borderRadius: 5, cursor: 'pointer',
                    border: `1px solid ${laplacianRunning ? '#884d63' : '#2e946d'}`,
                    background: laplacianRunning ? '#3b1d2b' : '#123b2d',
                    color: laplacianRunning ? '#f0a2b8' : '#91e8bb',
                    fontSize: 11, fontWeight: 700, letterSpacing: '0.04em', marginTop: 5,
                    opacity: laplacianStateRef.current?.seeded ? 1 : 0.5,
                  }}
                >
                  {laplacianRunning ? 'Stop Animation' : 'Start Animation'}
                </button>

                {laplacianStatus && (
                  <div style={{ fontSize: 10, color: '#72b8cd', lineHeight: 1.35, marginTop: 6 }}>
                    {laplacianStatus}
                  </div>
                )}
                <div style={{ fontSize: 9, color: '#3d6578', lineHeight: 1.35, marginTop: 6 }}>
                  Apply renders a still at the selected scale. Animation is optional and never starts from Apply.
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── HARMONOGRAPH VELOCITY INK ─────────────────────────────────────── */}
        {!physarumMode && !attractorMode && (
          <div style={{ ...SEC, borderTopColor: '#3a245c' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 5 }}>
              <span style={{ ...LBL, color: '#c090ff' }}>Velocity Ink</span>
              <label style={{ display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={drawStyle.velocityInkEnabled ?? false}
                  onChange={e => {
                    if (e.target.checked) resetHarmonoInkSpeedStats(harmonoInkSpeedRef.current);
                    updateStyle({ velocityInkEnabled: e.target.checked });
                  }}
                />
                <span style={{ fontSize: 10, color: '#8060a0' }}>Enable</span>
              </label>
            </div>
            {drawStyle.velocityInkEnabled && (
              <>
                <div style={LROW}>
                  <span style={LBL}>Minimum width</span>
                  <span style={{ ...VAL, color: (drawStyle.velocityInkMinWidth ?? 1) < 0 ? '#e0a0d0' : undefined }}>
                    {(drawStyle.velocityInkMinWidth ?? 1).toFixed(1)}px
                  </span>
                </div>
                <Slider
                  min={-12} max={37} step={0.5}
                  value={[drawStyle.velocityInkMinWidth ?? 1]}
                  onValueChange={([v]) => updateStyle({ velocityInkMinWidth: Math.min(v, drawStyle.velocityInkMaxWidth ?? 6) })}
                  className="mb-2"
                />
                <div style={LROW}>
                  <span style={LBL}>Maximum width</span>
                  <span style={VAL}>{(drawStyle.velocityInkMaxWidth ?? 6).toFixed(1)}px</span>
                </div>
                <Slider
                  min={0.5} max={37} step={0.5}
                  value={[drawStyle.velocityInkMaxWidth ?? 6]}
                  onValueChange={([v]) => updateStyle({ velocityInkMaxWidth: Math.max(v, drawStyle.velocityInkMinWidth ?? 1) })}
                  className="mb-2"
                />
                <label style={{ display: 'flex', alignItems: 'center', gap: 7, margin: '3px 0 8px', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={drawStyle.velocityInkInverse ?? false}
                    onChange={e => updateStyle({ velocityInkInverse: e.target.checked })}
                  />
                  <span style={{ ...LBL, color: '#9b7db8' }}>Inverse: slow ↔ fast</span>
                </label>
                <div style={LROW}>
                  <span style={LBL}>Speckles</span>
                  <span style={VAL}>{Math.round(drawStyle.velocityInkSpeckles ?? 0)}%</span>
                </div>
                <Slider
                  min={0} max={100} step={1}
                  value={[drawStyle.velocityInkSpeckles ?? 0]}
                  onValueChange={([v]) => updateStyle({ velocityInkSpeckles: v })}
                  className="mb-1"
                />
                <div style={{ fontSize: 9, lineHeight: 1.35, color: '#5b4770' }}>
                  Width adapts to the central 90% of actual recent speeds.
                  Negative width becomes separated dots; more negative means more negative space.
                  Speckles use golden-ratio jitter; slow revisits and tight turns leave capped liquid pools.
                </div>
              </>
            )}
          </div>
        )}

        {/* ── PHYSARUM CONTROLS ───────────────────────────────────────────── */}
        {physarumMode && (
          <div style={{ ...SEC, borderTopColor: '#1b5a55' }}>
            <div style={{ ...LBL, color: '#55d6c2', marginBottom: 3 }}>The Physarum</div>
            <div style={{ fontSize: 10, color: '#3a8078', marginBottom: 9 }}>
              standalone toroidal trail process
            </div>

            <div style={{ ...LROW, marginBottom: 5 }}>
              <span style={LBL}>Preview quality</span>
              <select
                value={physarumConfig.quality}
                onChange={e => changePhysarumQuality(e.target.value as PhysarumQuality)}
                disabled={physarumQualityBusy}
                style={{ ...selectStyle, width: 132 }}
              >
                <option value="draft">Draft · 240px</option>
                <option value="standard">Standard · 360px</option>
                <option value="high">High · 512px</option>
              </select>
            </div>
            <div style={{ fontSize: 10, color: '#3a5060', marginBottom: 7 }}>
              {physarumQualityStatus ?? 'draft skips alternate display frames; high rebuilds fine detail'}
            </div>

            <div style={{ borderTop: '1px solid #123a38', paddingTop: 8, marginBottom: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 5 }}>
                <span style={{ ...LBL, color: '#55d6c2' }}>Draw input</span>
                <div style={{ display: 'flex', gap: 4 }}>
                  <button
                    onClick={() => {
                      const next = !physarumDrawEnabledRef.current;
                      physarumDrawEnabledRef.current = next;
                      if (!next) {
                        physarumDrawingRef.current = false;
                        physarumLastPointRef.current = null;
                      }
                      setPhysarumDrawEnabled(next);
                    }}
                    style={{
                      ...(physarumDrawEnabled ? btnSel : btnUnsel),
                      padding: '4px 8px', fontSize: 10, color: physarumDrawEnabled ? '#8ff4e2' : '#5f958e',
                    }}
                  >
                    {physarumDrawEnabled ? 'DRAW ON' : 'DRAW OFF'}
                  </button>
                  <button
                    onClick={clearPhysarumDrawing}
                    disabled={!physarumHasDrawing}
                    style={{
                      ...btnUnsel, padding: '4px 8px', fontSize: 10, color: '#d89b9b',
                      opacity: physarumHasDrawing ? 1 : 0.45,
                    }}
                  >
                    CLEAR DRAWING
                  </button>
                </div>
              </div>
              {physarumDrawEnabled && (
                <>
                  <div style={{ display: 'flex', gap: 5, marginBottom: 5 }}>
                    {(['paint', 'erase'] as PhysarumBrushMode[]).map(mode => (
                      <button
                        key={mode}
                        onClick={() => {
                          physarumBrushModeRef.current = mode;
                          setPhysarumBrushMode(mode);
                        }}
                        style={{
                          ...(physarumBrushMode === mode ? btnSel : btnUnsel),
                          flex: 1, padding: '4px 0', fontSize: 10,
                          color: mode === 'erase' ? '#d89b9b' : '#8ff4e2',
                        }}
                      >
                        {mode === 'paint' ? 'Paint source' : 'Erase source'}
                      </button>
                    ))}
                  </div>
                  <div style={LROW}><span style={LBL}>Brush size</span><span style={VAL}>{Math.round(physarumBrushRadius)} px</span></div>
                  <Slider
                    min={2} max={42} step={1} value={[physarumBrushRadius]}
                    onValueChange={([v]) => {
                      physarumBrushRadiusRef.current = v;
                      setPhysarumBrushRadius(v);
                       patchPhysarum({ trailWidth: trailWidthForBrushRadius(v) });
                    }}
                    className="mb-2"
                  />
                   <div style={{ fontSize: 10, color: '#3a8078', lineHeight: 1.35, marginTop: -1 }}>
                     linked to generated trail width at a 6:1 source-brush ratio
                   </div>
                  <div style={LROW}><span style={LBL}>Brush strength</span><span style={VAL}>{Math.round(physarumBrushStrength * 100)}%</span></div>
                  <Slider
                    min={0.1} max={1} step={0.05} value={[physarumBrushStrength]}
                    onValueChange={([v]) => {
                      physarumBrushStrengthRef.current = v;
                      setPhysarumBrushStrength(v);
                    }}
                    className="mb-1"
                  />
                  <div style={{ fontSize: 10, color: '#3a8078', lineHeight: 1.35 }}>
                    Drawings wrap left/right and top/bottom as one continuous torus.
                  </div>
                </>
              )}
              {physarumDrawStatus && (
                <div style={{ fontSize: 10, color: '#72bcae', marginTop: 5, lineHeight: 1.3 }}>
                  {physarumDrawStatus}
                </div>
              )}
            </div>

            <div style={{ borderTop: '1px solid #123a38', paddingTop: 8, marginBottom: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 5 }}>
                <span style={{ ...LBL, color: '#e4a85f' }}>Image input</span>
                <div style={{ display: 'flex', gap: 4 }}>
                  <input
                    ref={physarumImageInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handlePhysarumImageChange}
                    style={{ display: 'none' }}
                    data-testid="input-physarum-image"
                  />
                  <button
                    onClick={() => physarumImageInputRef.current?.click()}
                    style={{ ...btnSel, padding: '4px 8px', fontSize: 10, color: '#f0c17d', background: '#302313' }}
                  >
                    <Upload size={11} /> IMPORT IMAGE
                  </button>
                  <button
                    onClick={clearPhysarumImage}
                    disabled={!physarumHasImage}
                    style={{ ...btnUnsel, padding: '4px 8px', fontSize: 10, color: '#d89b9b', opacity: physarumHasImage ? 1 : 0.45 }}
                  >
                    CLEAR IMAGE
                  </button>
                </div>
              </div>
              {physarumImageInfo ? (
                <div style={{ fontSize: 10, color: '#bd9b68', marginBottom: 6, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {physarumImageInfo.name} · {physarumImageInfo.width}×{physarumImageInfo.height}
                </div>
              ) : (
                <div style={{ fontSize: 10, color: '#3a5060', marginBottom: 6 }}>
                  photo luminance becomes an amber chemical source
                </div>
              )}
              <div style={LROW}><span style={LBL}>Image influence</span><span style={VAL}>{Math.round(physarumConfig.imageInfluence * 100)}%</span></div>
              <Slider
                min={0} max={2} step={0.05} value={[physarumConfig.imageInfluence]}
                onValueChange={([v]) => patchPhysarum({ imageInfluence: v })}
                className="mb-2"
              />
              <div style={LROW}><span style={LBL}>Image contrast</span><span style={VAL}>{physarumConfig.imageContrast.toFixed(2)}</span></div>
              <Slider
                min={0.25} max={3} step={0.05} value={[physarumConfig.imageContrast]}
                onValueChange={([v]) => patchPhysarumImage({ imageContrast: v })}
                className="mb-2"
              />
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#d4a66e', fontSize: 10, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={physarumConfig.imageEdgeEnabled}
                  onChange={e => patchPhysarumImage({ imageEdgeEnabled: e.target.checked })}
                />
                Edge / Sobel sensing
              </label>
              <div style={{ ...LROW, marginTop: 6 }}>
                <span style={LBL}>Edge strength</span>
                <span style={VAL}>{Math.round(physarumConfig.imageEdgeInfluence * 100)}%</span>
              </div>
              <Slider
                min={0} max={2} step={0.05} value={[physarumConfig.imageEdgeInfluence]}
                onValueChange={([v]) => patchPhysarumImage({ imageEdgeInfluence: v })}
                disabled={!physarumConfig.imageEdgeEnabled}
                className="mb-2"
              />
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#8f7958', fontSize: 10, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={physarumConfig.imageInvert}
                  onChange={e => patchPhysarumImage({ imageInvert: e.target.checked })}
                />
                Invert image attraction
              </label>
              {physarumImageStatus && (
                <div style={{ fontSize: 10, color: '#c39a60', marginTop: 5, lineHeight: 1.3 }}>
                  {physarumImageStatus}
                </div>
              )}
            </div>

            <div style={{ borderTop: '1px solid #123a38', paddingTop: 8, marginBottom: 8 }}>
              <div style={{ ...LROW, marginBottom: 5 }}>
                <span style={{ ...LBL, color: '#c99be8' }}>Directional growth</span>
                <select
                  value={physarumConfig.angleMode}
                  onChange={e => {
                    const mode = e.target.value as PhysarumAngleMode;
                    if (mode === 'custom') {
                      setPhysarumAngleStatus(null);
                      const angles = parsePhysarumAngles(physarumAngleText);
                      if (angles.length > 0) {
                        patchPhysarum({ angleMode: mode, angleSet: angles });
                      } else {
                        patchPhysarum({ angleMode: mode, angleSet: [0] });
                      }
                    } else {
                      const angles = PHYSARUM_ANGLE_PRESETS[mode];
                      patchPhysarum({ angleMode: mode, angleSet: angles });
                      setPhysarumAngleText(formatPhysarumAngles(angles));
                      setPhysarumAngleStatus(null);
                    }
                  }}
                  style={{ ...selectStyle, width: 170 }}
                >
                  <option value="free">Free / organic</option>
                  <option value="orthogonal">0° / 90°</option>
                  <option value="hexagonal">0° / 60° / 120°</option>
                  <option value="fivefold">Five-fold · 36°</option>
                  <option value="eightfold">Eight-fold · 22.5°</option>
                  <option value="custom">Custom angles</option>
                </select>
              </div>
              {physarumConfig.angleMode === 'custom' && (
                <>
                  <div style={{ ...LROW, marginBottom: 4 }}>
                    <span style={LBL}>Angles in degrees</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={physarumAngleText}
                      onChange={e => {
                        setPhysarumAngleText(e.target.value);
                        setPhysarumAngleStatus(null);
                      }}
                      onBlur={applyPhysarumCustomAngles}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.currentTarget.blur();
                        }
                      }}
                      placeholder="0, 90, 135"
                      style={{ width: 170, background: '#0a1520', border: '1px solid #49375a', color: '#d7b7ee', borderRadius: 4, padding: '4px 6px', fontSize: 11 }}
                    />
                  </div>
                  {physarumAngleStatus && (
                    <div style={{ fontSize: 10, color: '#d89bcb', marginBottom: 4 }}>
                      {physarumAngleStatus}
                    </div>
                  )}
                </>
              )}
              {physarumConfig.angleMode === 'free' ? (
                <div style={{ fontSize: 10, color: '#3a8078', lineHeight: 1.35 }}>
                  agents steer continuously using the sensor angle
                </div>
              ) : (
                <div style={{ fontSize: 10, color: '#8f6ea5', lineHeight: 1.35 }}>
                  faint lines persist; repeated use brightens, unused memory fades
                </div>
              )}
              <button
                type="button"
                aria-pressed={physarumConfig.collisionEnabled}
                disabled={physarumConfig.angleMode === 'free'}
                onClick={() => patchPhysarum({ collisionEnabled: !physarumConfig.collisionEnabled })}
                style={{
                  width: '100%', marginTop: 7, padding: '6px 0', borderRadius: 5,
                  border: `1px solid ${physarumConfig.collisionEnabled ? '#d7a85d' : '#5a4528'}`,
                  background: physarumConfig.collisionEnabled ? '#342612' : '#17130d',
                  color: physarumConfig.angleMode === 'free'
                    ? '#5f5b4e'
                    : physarumConfig.collisionEnabled ? '#f0ce8b' : '#a1824d',
                  fontSize: 10, fontWeight: 700, letterSpacing: '0.06em',
                  cursor: physarumConfig.angleMode === 'free' ? 'not-allowed' : 'pointer',
                  opacity: physarumConfig.angleMode === 'free' ? 0.65 : 1,
                }}
              >
                {physarumConfig.collisionEnabled ? 'COLLISION · ON' : 'COLLISION · OFF'}
              </button>
              {physarumConfig.angleMode === 'free' && (
                <div style={{ fontSize: 10, color: '#756b55', marginTop: 3, lineHeight: 1.35 }}>
                  choose a constrained angle mode to enable bounce detection
                </div>
              )}
              {physarumConfig.collisionEnabled && physarumConfig.angleMode !== 'free' && (
                <>
                  <div style={LROW}>
                    <span style={LBL}>Bounce sensitivity</span>
                    <span style={VAL}>{Math.round(physarumConfig.bounceSensitivity * 100)}%</span>
                  </div>
                  <Slider
                    min={0}
                    max={1}
                    step={0.05}
                    value={[physarumConfig.bounceSensitivity]}
                    onValueChange={([v]) => patchPhysarum({ bounceSensitivity: v })}
                    className="mb-2"
                  />
                </>
              )}
            </div>

            <div style={{ ...LROW, marginBottom: 5 }}>
              <span style={LBL}>Seed</span>
              <select
                value={physarumConfig.seedMode}
                onChange={e => {
                  const nextSeed = e.target.value as PhysarumSeedMode;
                  if (nextSeed !== 'drawing' && nextSeed !== 'image') {
                    physarumLastProceduralSeedRef.current = nextSeed;
                    physarumLastNonImageSeedRef.current = nextSeed;
                  } else if (nextSeed === 'drawing') {
                    physarumLastNonImageSeedRef.current = nextSeed;
                  }
                  patchPhysarum({ seedMode: nextSeed });
                }}
                style={selectStyle}
              >
                 <option value="sparse-uniform">Sparse uniform field</option>
                <option value="uniform">Uniform field</option>
                <option value="center">Center cluster</option>
                <option value="clusters">Four clusters</option>
                <option value="ring">Toroidal ring</option>
                <option value="drawing">Use drawing</option>
                <option value="image">Use image</option>
              </select>
            </div>
             {physarumConfig.seedMode === 'sparse-uniform' && (
               <div style={{ fontSize: 10, color: '#8f6ea5', marginTop: -2, marginBottom: 5, lineHeight: 1.35 }}>
                 25% sparse field · {physarumAgentCountForSeedMode(physarumConfig.agentCount, physarumConfig.seedMode).toLocaleString()} active agents after reseed
               </div>
             )}

            <div style={{ ...LROW, marginTop: 7 }}>
              <span style={LBL}>Random seed</span>
              <input
                type="number"
                value={physarumConfig.randomSeed}
                onChange={e => patchPhysarum({ randomSeed: Number(e.target.value) || 1 })}
                style={{ width: 78, background: '#0a1520', border: '1px solid #1e403e', color: '#8adfd0', borderRadius: 4, padding: '3px 5px', fontSize: 11 }}
              />
            </div>
             <div style={{ ...LROW, marginTop: 7, marginBottom: 5 }}>
               <span style={LBL}>Physarum preset</span>
               <select
                 value={physarumRecipeId}
                 onChange={e => applyPhysarumRecipe(e.target.value)}
                 style={selectStyle}
               >
                 <option value="custom">Manual / custom</option>
                 {PHYSARUM_RECIPES.map(recipe => (
                   <option key={recipe.id} value={recipe.id}>{recipe.label}</option>
                 ))}
               </select>
             </div>
             {physarumRecipeId !== 'custom' && (
               <div style={{ fontSize: 10, color: '#6e9a92', marginTop: -1, marginBottom: 5, lineHeight: 1.35 }}>
                 {PHYSARUM_RECIPES.find(recipe => recipe.id === physarumRecipeId)?.description}
               </div>
             )}

            <div style={LROW}><span style={LBL}>Agents</span><span style={VAL}>{physarumConfig.agentCount.toLocaleString()}</span></div>
            <Slider min={8} max={5000} step={1} value={[physarumConfig.agentCount]}
              onValueChange={([v]) => patchPhysarum({ agentCount: v })} className="mb-2" />

            <div style={LROW}><span style={LBL}>Speed</span><span style={VAL}>{physarumConfig.speed.toFixed(2)}</span></div>
            <Slider min={0.2} max={3.5} step={0.05} value={[physarumConfig.speed]}
              onValueChange={([v]) => patchPhysarum({ speed: v })} className="mb-2" />

            <div style={LROW}><span style={LBL}>Sensor distance</span><span style={VAL}>{physarumConfig.sensorDistance.toFixed(1)}</span></div>
            <Slider min={1} max={24} step={1} value={[physarumConfig.sensorDistance]}
              onValueChange={([v]) => patchPhysarum({ sensorDistance: v })} className="mb-2" />

            {physarumConfig.angleMode === 'free' && (
              <>
                <div style={LROW}><span style={LBL}>Sensor angle</span><span style={VAL}>{Math.round(physarumConfig.sensorAngle * 180 / Math.PI)}°</span></div>
                <Slider min={5} max={150} step={5} value={[physarumConfig.sensorAngle * 180 / Math.PI]}
                  onValueChange={([v]) => patchPhysarum({ sensorAngle: v * Math.PI / 180 })} className="mb-2" />
              </>
            )}

            <div style={LROW}><span style={LBL}>Turn strength</span><span style={VAL}>{Math.round(physarumConfig.turnStrength * 100)}%</span></div>
            <Slider min={0} max={1} step={0.05} value={[physarumConfig.turnStrength]}
              onValueChange={([v]) => patchPhysarum({ turnStrength: v })} className="mb-2" />

            <div style={LROW}><span style={LBL}>Deposit</span><span style={VAL}>{physarumConfig.deposit.toFixed(2)}</span></div>
            <Slider min={0.02} max={0.35} step={0.01} value={[physarumConfig.deposit]}
              onValueChange={([v]) => patchPhysarum({ deposit: v })} className="mb-2" />

            <div style={LROW}>
              <span style={LBL}>Trail width</span>
              <span style={VAL}>{physarumConfig.trailWidth.toFixed(1)} px</span>
            </div>
            <Slider
              min={0.5} max={8} step={0.25} value={[physarumConfig.trailWidth]}
              onValueChange={([v]) => {
                const linkedBrushRadius = brushRadiusForTrailWidth(v);
                physarumBrushRadiusRef.current = linkedBrushRadius;
                setPhysarumBrushRadius(linkedBrushRadius);
                patchPhysarum({ trailWidth: v });
              }} className="mb-2"
            />
            <div style={{ fontSize: 10, color: '#3a8078', lineHeight: 1.35, marginTop: -1, marginBottom: 5 }}>
              shared chemical, ink, and collision width · linked to the drawing brush
            </div>

            <div style={LROW}><span style={LBL}>Diffusion</span><span style={VAL}>{Math.round(physarumConfig.diffusion * 100)}%</span></div>
            <Slider min={0} max={0.8} step={0.02} value={[physarumConfig.diffusion]}
              onValueChange={([v]) => patchPhysarum({ diffusion: v })} className="mb-2" />
            <button
              type="button"
              aria-pressed={physarumConfig.diffusionEnabled}
              onClick={() => patchPhysarum({ diffusionEnabled: !physarumConfig.diffusionEnabled })}
              style={{
                width: '100%', marginTop: 1, padding: '6px 0', borderRadius: 5,
                border: `1px solid ${physarumConfig.diffusionEnabled ? '#55d6c2' : '#24504b'}`,
                background: physarumConfig.diffusionEnabled ? '#0b302d' : '#0a181a',
                color: physarumConfig.diffusionEnabled ? '#8ff4e2' : '#4a827b',
                fontSize: 10, fontWeight: 700, letterSpacing: '0.06em', cursor: 'pointer',
                boxShadow: physarumConfig.diffusionEnabled ? '0 0 10px rgba(85,214,194,0.18)' : 'none',
              }}
            >
              {physarumConfig.diffusionEnabled ? 'DIFFUSION · ON' : 'DIFFUSION · OFF'}
            </button>

            <div style={LROW}><span style={LBL}>Decay</span><span style={VAL}>{Math.round(physarumConfig.decay * 100)}%</span></div>
            <Slider min={0} max={0.08} step={0.002} value={[physarumConfig.decay]}
              onValueChange={([v]) => patchPhysarum({ decay: v })} className="mb-2" />

            <div style={{ borderTop: '1px solid #123a38', paddingTop: 8, marginTop: 3 }}>
              <div style={{ ...LBL, color: '#3a8078', marginBottom: 5 }}>Physarum Look</div>
              <select
                value={physarumConfig.look}
                onChange={e => patchPhysarum({ look: e.target.value as PhysarumLook })}
                style={{ ...selectStyle, marginBottom: 7 }}
              >
                <option value="field">Chemical field</option>
                <option value="ink">Ink threshold</option>
                <option value="glow">Soft glow</option>
                <option value="velocity">Velocity color</option>
              </select>

              {physarumConfig.look === 'velocity' && (
                <>
                  <div style={LROW}><span style={LBL}>Velocity metric</span></div>
                  <select
                    value={physarumConfig.metric}
                    onChange={e => patchPhysarum({ metric: e.target.value as PhysarumMetric })}
                    style={{ ...selectStyle, marginBottom: 7 }}
                  >
                    <option value="speed">Speed</option>
                    <option value="accel">Acceleration</option>
                    <option value="angular">Turning</option>
                    <option value="sensitivity">Sensitivity</option>
                  </select>
                  <div style={LROW}><span style={LBL}>Velocity palette</span></div>
                  <select
                    value={selectedPhysarumVelocityPalette.id}
                    onChange={e => {
                      const palette = PHYSARUM_VELOCITY_PALETTES.find(item => item.id === e.target.value);
                      if (palette) {
                        patchPhysarum({
                          velocityPaletteId: palette.id,
                          velocityStops: [...palette.stops],
                        });
                      }
                    }}
                    style={{ ...selectStyle, marginBottom: 5 }}
                  >
                    {PHYSARUM_VELOCITY_PALETTES.map(palette => (
                      <option key={palette.id} value={palette.id}>{palette.label}</option>
                    ))}
                  </select>
                  <div style={LROW}><span style={LBL}>Velocity blend</span><span style={VAL}>{Math.round(physarumConfig.velocityMix * 100)}%</span></div>
                  <div style={{
                    height: 9, borderRadius: 3, margin: '1px 0 4px',
                    background: physarumPalettePreview(selectedPhysarumVelocityPalette),
                    border: '1px solid #25434a',
                  }} title="selected velocity palette from low to high metric" />
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: '#3a6863', fontSize: 9, marginBottom: 2 }}>
                    <span>low velocity</span><span>high velocity</span>
                  </div>
                  <div style={{ fontSize: 9, color: '#486d70', marginBottom: 2 }}>
                    {selectedPhysarumVelocityPalette.kind === 'zebra'
                      ? `${selectedPhysarumVelocityPalette.bands ?? 10} hard alternating bands`
                      : selectedPhysarumVelocityPalette.kind === 'bands'
                        ? 'stepped bands · no color interpolation'
                        : 'smooth color interpolation'}
                  </div>
                  <Slider min={0} max={1} step={0.05} value={[physarumConfig.velocityMix]}
                    onValueChange={([v]) => patchPhysarum({ velocityMix: v })} className="mb-2" />
                </>
              )}

              <div style={{ display: 'flex', gap: 7, alignItems: 'center', marginTop: 4 }}>
                <span style={{ ...LBL, flex: 1 }}>Trail color</span>
                <input type="color" value={physarumConfig.baseColor}
                  onChange={e => patchPhysarum({ baseColor: e.target.value })}
                  style={{ width: 48, height: 24, border: 'none', borderRadius: 3, padding: 0, cursor: 'pointer' }} />
              </div>
              <div style={{ display: 'flex', gap: 7, alignItems: 'center', marginTop: 5 }}>
                <span style={{ ...LBL, flex: 1 }}>Physarum background</span>
                <input type="color" value={physarumConfig.backgroundColor}
                  onChange={e => patchPhysarum({ backgroundColor: e.target.value })}
                  style={{ width: 48, height: 24, border: 'none', borderRadius: 3, padding: 0, cursor: 'pointer' }} />
              </div>
              <div style={LROW}><span style={LBL}>Opacity</span><span style={VAL}>{Math.round(physarumConfig.opacity * 100)}%</span></div>
              <Slider min={0.1} max={1} step={0.05} value={[physarumConfig.opacity]}
                onValueChange={([v]) => patchPhysarum({ opacity: v })} className="mb-2" />
              <div style={LROW}><span style={LBL}>Trail contrast</span><span style={VAL}>{physarumConfig.contrast.toFixed(1)}</span></div>
              <Slider min={0.5} max={22} step={0.1} value={[physarumConfig.contrast]}
                onValueChange={([v]) => patchPhysarum({ contrast: v })} className="mb-2" />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5, marginTop: 5 }}>
              <button
                onClick={reseedPhysarumFromDrawing}
                disabled={!physarumHasDrawing}
                style={{
                  ...btnSel, color: '#55d6c2', background: '#0b302d',
                  opacity: physarumHasDrawing ? 1 : 0.45,
                }}
              >
                ↻ RESEED FROM DRAWING
              </button>
              <button
                onClick={reseedPhysarumFromImage}
                disabled={!physarumHasImage}
                style={{ ...btnSel, color: '#f0c17d', background: '#302313', opacity: physarumHasImage ? 1 : 0.45 }}
              >
                ↻ RESEED FROM IMAGE
              </button>
              <button
                onClick={reseedPhysarumWithoutDrawing}
                style={{ ...btnUnsel, color: '#8adfd0' }}
              >
                ↻ RESEED WITHOUT DRAWING
              </button>
              <button
                onClick={reseedPhysarumWithoutImage}
                style={{ ...btnUnsel, color: '#d3a768' }}
              >
                ↻ RESEED WITHOUT IMAGE
              </button>
              <button onClick={clearPhysarum} style={{ ...btnUnsel, gridColumn: '1 / -1', color: '#c07070' }}>CLEAR TRAILS</button>
              <button
                onClick={restoreInitialPhysarum}
                style={{ ...btnUnsel, gridColumn: '1 / -1', color: '#e0b978', borderColor: '#795d32' }}
              >
                ↺ RESTORE INITIAL STATE
              </button>
            </div>
            <button
              onClick={() => patchPhysarum({ accumulate: !physarumConfig.accumulate })}
              style={{
                width: '100%', marginTop: 7, padding: '7px 0', borderRadius: 5,
                border: `1px solid ${physarumConfig.accumulate ? '#55d6c2' : '#24504b'}`,
                background: physarumConfig.accumulate ? '#0b302d' : '#0a181a',
                color: physarumConfig.accumulate ? '#8ff4e2' : '#4a827b',
                fontSize: 11, fontWeight: 700, letterSpacing: '0.06em', cursor: 'pointer',
                boxShadow: physarumConfig.accumulate ? '0 0 10px rgba(85,214,194,0.18)' : 'none',
              }}
            >
              {physarumConfig.accumulate ? 'ACCUMULATE · ON' : 'ACCUMULATE · OFF'}
            </button>
            <div style={{ fontSize: 10, color: '#3a6863', marginTop: 4, lineHeight: 1.35 }}>
              permanent visual history; live trails still decay
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8, color: '#5f958e', fontSize: 10, cursor: 'pointer' }}>
              <input type="checkbox" checked={physarumShowBase}
                onChange={e => {
                  physarumShowBaseRef.current = e.target.checked;
                  setPhysarumShowBase(e.target.checked);
                  renderDisplay();
                  renderOverlay();
                }} />
              Show underlying App 37 canvas
            </label>
            <div style={{ marginTop: 9, paddingTop: 8, borderTop: '1px solid #123a38' }}>
              <button disabled style={{ width: '100%', padding: '7px 0', borderRadius: 5, border: '1px dashed #24504b', background: '#0a181a', color: '#3a6863', fontSize: 10, cursor: 'not-allowed' }}>
                Import Photo / Tile — Phase 2
              </button>
            </div>
          </div>
        )}

        {/* ── ATTRACTOR CONTROLS ───────────────────────────────────── */}
        {attractorMode && (
          <div style={SEC}>
            <div style={{ ...LBL, marginBottom: 6 }}>Strange Attractor</div>
            <div style={{ ...LROW, marginBottom: 5 }}>
              <span style={LBL}>Preview quality</span>
              <select
                value={attractorQuality}
                onChange={e => {
                  const next = e.target.value as PhysarumQuality;
                  attractorQualityRef.current = next;
                  setAttractorQuality(next);
                }}
                style={{ ...selectStyle, width: 132 }}
              >
                <option value="draft">Draft · capped points</option>
                <option value="standard">Standard · full points</option>
              </select>
            </div>
            <div style={{ fontSize: 10, color: '#3a5060', marginBottom: 7 }}>
              final export reruns the attractor at the selected size
            </div>

            {/* Bio-mode quick styles */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, marginBottom: 10 }}>
              {BIO_QUICKSETS.map(({ label, color, type, params }) => (
                <button key={label} onClick={() => {
                  const base = randomizeAttractor(type, Date.now() & 0xffff);
                  const next: AttractorParams = { ...base, ...params };
                  setAttractorType(type);
                  setAttractorParams(next);
                  attractorStateRef.current = createAttractorState(next);
                }} style={{
                  background: color, border: '1px solid #2a4060', borderRadius: 5,
                  color: '#b0cce8', fontSize: 9.5, fontWeight: 600, padding: '5px 4px',
                  cursor: 'pointer', textAlign: 'center', letterSpacing: '0.02em',
                  whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                }}>
                  {label}
                </button>
              ))}
            </div>

            {/* Type */}
            <div style={{ display: 'flex', gap: 5, marginBottom: 8 }}>
              {(['clifford','dejong'] as AttractorType[]).map(t => (
                <button key={t} onClick={() => {
                  const p = randomizeAttractor(t, Date.now() & 0xffff);
                  setAttractorType(t);
                  setAttractorParams(p);
                  attractorStateRef.current = createAttractorState(p);
                }} style={{ ...(attractorType === t ? btnSel : btnUnsel), flex: 1, textTransform: 'uppercase', fontSize: 10 }}>
                  {t === 'clifford' ? 'Clifford' : 'De Jong'}
                </button>
              ))}
            </div>
            {/* a b c d sliders */}
            {(['a','b','c','d'] as const).map(k => (
              <div key={k}>
                <div style={LROW}>
                  <span style={LBL}>{k}</span>
                  <span style={VAL}>{attractorParams[k].toFixed(3)}</span>
                </div>
                <Slider min={-3.2} max={3.2} step={0.01}
                  value={[attractorParams[k]]}
                  onValueChange={([v]) => {
                    const next = { ...attractorParams, [k]: v };
                    setAttractorParams(next);
                    if (attractorStateRef.current) {
                      attractorStateRef.current = { ...attractorStateRef.current, params: next, x: 0.1, y: 0.1 };
                    }
                  }}
                  disabled={morphEnabled}
                  className="mb-2" />
              </div>
            ))}
            {/* Formula mode — biomorphic / feathering */}
            <div style={{ borderTop: '1px solid #1a2a40', paddingTop: 8, marginBottom: 2 }}>
              <div style={LROW}>
                <span style={LBL}>Formula Mode</span>
                <span style={{ fontSize: 10, color: '#3a6080' }}>sin() replacement</span>
              </div>
              <select
                value={attractorParams.bioMode ?? 'off'}
                onChange={e => {
                  const mode = e.target.value as BioMode;
                  const def  = BIO_MODE_DEFAULTS[mode];
                  const next = { ...attractorParams, bioMode: mode, bioP1: def.bioP1, bioP2: def.bioP2 };
                  setAttractorParams(next);
                  if (attractorStateRef.current)
                    attractorStateRef.current = { ...attractorStateRef.current, params: next };
                }}
                disabled={morphEnabled}
                style={{ width: '100%', marginBottom: 6, padding: '4px 6px', background: '#0a1a2e', color: '#a0b8d0', border: '1px solid #1a3a50', borderRadius: 4, fontSize: 11 }}>
                <option value="off">Off — standard sin/cos</option>
                <option value="absfold">|sin| fold — Pickover biomorph cells</option>
                <option value="tanh">tanh — soft flat walls</option>
                <option value="sin2">sin² — pinched density nodes</option>
                <option value="itersin">iter-sin — double sin, finer texture</option>
                <option value="cot">cot — needle spines at poles</option>
                <option value="gumowski">Gumowski — soap-bubble compartments</option>
                <option value="fm">FM feather — phase-mod filaments</option>
                <option value="harmonic">Harmonic feather — striation fringes</option>
              </select>

              {/* Blend slider — always shown when mode is not off */}
              {(attractorParams.bioMode ?? 'off') !== 'off' && (<>
                <div style={LROW}>
                  <span style={{ fontSize: 10, color: '#5a7090' }}>Blend</span>
                  <span style={VAL}>{(attractorParams.bioBlend ?? 0).toFixed(2)}</span>
                </div>
                <div style={{ fontSize: 10, color: '#3a5060', marginBottom: 4 }}>0 = standard · 1 = full mode</div>
                <Slider min={0} max={1} step={0.01}
                  value={[attractorParams.bioBlend ?? 0]}
                  onValueChange={([v]) => {
                    const next = { ...attractorParams, bioBlend: v, tanhWeight: v };
                    setAttractorParams(next);
                    if (attractorStateRef.current)
                      attractorStateRef.current = { ...attractorStateRef.current, params: next };
                  }}
                  disabled={morphEnabled}
                  className="mb-2" />
              </>)}

              {/* cot — clamp strength */}
              {(attractorParams.bioMode === 'cot') && (<>
                <div style={LROW}>
                  <span style={{ fontSize: 10, color: '#5a7090' }}>Clamp C</span>
                  <span style={VAL}>{(attractorParams.bioP1 ?? 3).toFixed(1)}</span>
                </div>
                <div style={{ fontSize: 10, color: '#3a5060', marginBottom: 4 }}>lower = sharper spines</div>
                <Slider min={0.5} max={5} step={0.1}
                  value={[attractorParams.bioP1 ?? 3]}
                  onValueChange={([v]) => {
                    const next = { ...attractorParams, bioP1: v };
                    setAttractorParams(next);
                    if (attractorStateRef.current)
                      attractorStateRef.current = { ...attractorStateRef.current, params: next };
                  }}
                  disabled={morphEnabled} className="mb-2" />
              </>)}

              {/* gumowski — α */}
              {(attractorParams.bioMode === 'gumowski') && (<>
                <div style={LROW}>
                  <span style={{ fontSize: 10, color: '#5a7090' }}>α</span>
                  <span style={VAL}>{(attractorParams.bioP1 ?? 0).toFixed(2)}</span>
                </div>
                <div style={{ fontSize: 10, color: '#3a5060', marginBottom: 4 }}>−1→1 · 0 = pure bubble</div>
                <Slider min={-1} max={1} step={0.02}
                  value={[attractorParams.bioP1 ?? 0]}
                  onValueChange={([v]) => {
                    const next = { ...attractorParams, bioP1: v };
                    setAttractorParams(next);
                    if (attractorStateRef.current)
                      attractorStateRef.current = { ...attractorStateRef.current, params: next };
                  }}
                  disabled={morphEnabled} className="mb-2" />
              </>)}

              {/* fm — frequency */}
              {(attractorParams.bioMode === 'fm') && (<>
                <div style={LROW}>
                  <span style={{ fontSize: 10, color: '#5a7090' }}>Frequency f</span>
                  <span style={VAL}>{Math.round(attractorParams.bioP1 ?? 2)}</span>
                </div>
                <div style={{ fontSize: 10, color: '#3a5060', marginBottom: 4 }}>higher = denser feathering</div>
                <Slider min={1} max={8} step={1}
                  value={[attractorParams.bioP1 ?? 2]}
                  onValueChange={([v]) => {
                    const next = { ...attractorParams, bioP1: v };
                    setAttractorParams(next);
                    if (attractorStateRef.current)
                      attractorStateRef.current = { ...attractorStateRef.current, params: next };
                  }}
                  disabled={morphEnabled} className="mb-2" />
              </>)}

              {/* harmonic — ε depth + n order */}
              {(attractorParams.bioMode === 'harmonic') && (<>
                <div style={LROW}>
                  <span style={{ fontSize: 10, color: '#5a7090' }}>Depth ε</span>
                  <span style={VAL}>{(attractorParams.bioP1 ?? 0.1).toFixed(2)}</span>
                </div>
                <Slider min={0} max={0.3} step={0.01}
                  value={[attractorParams.bioP1 ?? 0.1]}
                  onValueChange={([v]) => {
                    const next = { ...attractorParams, bioP1: v };
                    setAttractorParams(next);
                    if (attractorStateRef.current)
                      attractorStateRef.current = { ...attractorStateRef.current, params: next };
                  }}
                  disabled={morphEnabled} className="mb-2" />
                <div style={LROW}>
                  <span style={{ fontSize: 10, color: '#5a7090' }}>Order n</span>
                  <span style={VAL}>{Math.round(attractorParams.bioP2 ?? 6)}</span>
                </div>
                <div style={{ fontSize: 10, color: '#3a5060', marginBottom: 4 }}>higher = finer striations</div>
                <Slider min={2} max={16} step={1}
                  value={[attractorParams.bioP2 ?? 6]}
                  onValueChange={([v]) => {
                    const next = { ...attractorParams, bioP2: v };
                    setAttractorParams(next);
                    if (attractorStateRef.current)
                      attractorStateRef.current = { ...attractorStateRef.current, params: next };
                  }}
                  disabled={morphEnabled} className="mb-2" />
              </>)}
            </div>
            {/* Dot size ± */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
              <span style={{ ...LBL, flex: 1 }}>Dot size</span>
              <button onClick={() => {
                const next = Math.max(1, drawStyle.lineWidth - 1);
                const s = { ...drawStyle, lineWidth: next };
                setDrawStyle(s); styleRef.current = s;
              }} style={{ ...btnUnsel, padding: '2px 9px', fontSize: 14, lineHeight: 1 }}>‹</button>
              <span style={{ ...VAL, minWidth: 28, textAlign: 'center' }}>{Math.round(drawStyle.lineWidth)}px</span>
              <button onClick={() => {
                const next = Math.min(20, drawStyle.lineWidth + 1);
                const s = { ...drawStyle, lineWidth: next };
                setDrawStyle(s); styleRef.current = s;
              }} style={{ ...btnUnsel, padding: '2px 9px', fontSize: 14, lineHeight: 1 }}>›</button>
            </div>
            {/* Zoom + Stretch */}
            <div style={LROW}>
              <span style={LBL}>Zoom</span>
              <span style={VAL}>{attractorZoom.toFixed(2)}× <span style={{color:'#2a4a60',fontWeight:400}}>/ {MAX_ZOOM}</span></span>
            </div>
            <Slider min={0.5} max={MAX_ZOOM} step={0.05}
              value={[attractorZoom]}
              onValueChange={([v]) => { attractorZoomRef.current = v; setAttractorZoom(v); harmonoZoomRef.current = v; setHarmonoZoom(v); }}
              className="mb-2" />
            <div style={LROW}>
              <span style={LBL}>Stretch X</span>
              <span style={VAL}>{attractorStretchX.toFixed(2)}×</span>
            </div>
            <Slider min={0.25} max={3} step={0.05}
              value={[attractorStretchX]}
              onValueChange={([v]) => { attractorStretchXRef.current = v; setAttractorStretchX(v); }}
              className="mb-2" />
            <div style={LROW}>
              <span style={LBL}>Stretch Y</span>
              <span style={VAL}>{attractorStretchY.toFixed(2)}×</span>
            </div>
            <Slider min={0.25} max={3} step={0.05}
              value={[attractorStretchY]}
              onValueChange={([v]) => { attractorStretchYRef.current = v; setAttractorStretchY(v); }}
              className="mb-3" />
            {/* Speed */}
            <div style={LROW}>
              <span style={LBL}>Speed</span>
              <span style={VAL}>{attractorIter} <span style={{color:'#2a4a60',fontWeight:400}}>/ {MAX_SPEED}</span> pts/frame</span>
            </div>
            <Slider min={100} max={MAX_SPEED} step={100}
              value={[attractorIter]}
              onValueChange={([v]) => { attractorIterRef.current = v; setAttractorIter(v); }}
              className="mb-3" />
            {/* Randomize */}
            <button onClick={() => {
              const p = randomizeAttractor(attractorType, Date.now() & 0xffff);
              setAttractorParams(p);
              attractorStateRef.current = createAttractorState(p);
              resetMaxima(velCfgRef.current);
              // reset zoom/stretch so new shape starts fitted
              setAttractorZoom(1);      attractorZoomRef.current = 1;
              setAttractorStretchX(1);  attractorStretchXRef.current = 1;
              setAttractorStretchY(1);  attractorStretchYRef.current = 1;
            }} style={{ width: '100%', padding: '5px 0', marginBottom: 6, borderRadius: 4, border: '1px solid #2a4060', background: '#0a1a30', color: '#4ab0e0', fontSize: 11, fontWeight: 700, cursor: 'pointer', letterSpacing: '0.05em' }}>
              ✦ RANDOMIZE
            </button>
            {/* Auto-morph */}
            <button onClick={() => {
              const next = !morphEnabled;
              morphEnabledRef.current = next;
              setMorphEnabled(next);
              if (next && attractorStateRef.current) {
                const target = randomizeAttractor(attractorStateRef.current.params.type, Date.now() & 0xffff);
                attractorStateRef.current = { ...attractorStateRef.current, morphTarget: target, morphSpeed: 0.008 };
              } else if (!next && attractorStateRef.current) {
                attractorStateRef.current = { ...attractorStateRef.current, morphTarget: null };
              }
            }} style={{
              width: '100%', padding: '5px 0', borderRadius: 4,
              border: `1px solid ${morphEnabled ? '#6040c0' : '#1a3050'}`,
              background: morphEnabled ? '#1a0a30' : '#0a1a28',
              color: morphEnabled ? '#a060ff' : '#3a6070',
              fontSize: 11, fontWeight: 600, cursor: 'pointer', letterSpacing: '0.04em',
            }}>
              {morphEnabled ? '⬤ AUTO-MORPH ON' : '○ AUTO-MORPH OFF'}
            </button>

            {/* ── Velocity colour ── */}
            <div style={{ marginTop: 8, borderTop: '1px solid #1a2a3a', paddingTop: 8 }}>
              <div style={{ fontSize: 9, color: '#3a6070', marginBottom: 5, letterSpacing: '0.06em', textTransform: 'uppercase' }}>Velocity Colour</div>
              {/* Mode chips */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 3, marginBottom: 7 }}>
                {(['off','vel','accel','angular','lyapunov'] as VelColorMode[]).map(m => (
                  <button key={m} onClick={() => {
                    velColorModeRef.current = m;
                    velCfgRef.current.mode = m;
                    resetMaxima(velCfgRef.current);
                    setVelColorMode(m);
                  }} style={{
                    padding: '4px 3px', borderRadius: 4, fontSize: 9, fontWeight: 700,
                    cursor: 'pointer', letterSpacing: '0.04em', textAlign: 'center',
                    border: `1px solid ${velColorMode === m ? '#00aaff' : '#1a3050'}`,
                    background: velColorMode === m ? '#001a2a' : '#0a1a28',
                    color: velColorMode === m ? '#00ddff' : '#3a5060',
                    gridColumn: m === 'lyapunov' ? 'span 2' : undefined,
                  }}>
                    {m === 'off' ? 'Off' : m === 'vel' ? 'Speed' : m === 'accel' ? 'Accel' : m === 'angular' ? 'Turn' : '⟁ Lyapunov'}
                  </button>
                ))}
              </div>

              {velColorMode !== 'off' && (<>
                {/* Colour stops */}
                <div style={{ fontSize: 9, color: '#3a6070', marginBottom: 4, letterSpacing: '0.04em' }}>
                  {velColorLabel(velColorMode)}
                </div>
                <div style={{ display: 'flex', gap: 5, marginBottom: 8 }}>
                  {velStops.map((col, i) => (
                    <div key={i} style={{ flex: 1 }}>
                      <input type="color" value={col}
                        onChange={e => {
                          const next = [...velStops] as [string,string,string,string];
                          next[i] = e.target.value;
                          setVelStops(next);
                          velCfgRef.current.stops = next;
                        }}
                        style={{ width: '100%', height: 26, border: 'none', borderRadius: 3, cursor: 'pointer', background: 'none', padding: 0 }} />
                    </div>
                  ))}
                </div>

                {/* Normalise toggle */}
                <div style={{ display: 'flex', gap: 4, marginBottom: 7 }}>
                  {(['max', 'percentile'] as VelNormalise[]).map(n => (
                    <button key={n} onClick={() => {
                      velNormaliseRef.current = n;
                      velCfgRef.current.normalise = n;
                      resetMaxima(velCfgRef.current);
                      setVelNormalise(n);
                    }} style={{
                      flex: 1, padding: '4px 0', borderRadius: 4, fontSize: 9, fontWeight: 700,
                      cursor: 'pointer', letterSpacing: '0.04em', textAlign: 'center',
                      border: `1px solid ${velNormalise === n ? '#a060ff' : '#1a3050'}`,
                      background: velNormalise === n ? '#1a0a30' : '#0a1a28',
                      color: velNormalise === n ? '#c090ff' : '#3a5060',
                    }}>
                      {n === 'max' ? '⌶ Raw Max' : '≋ Adaptive'}
                    </button>
                  ))}
                </div>
                {velNormalise === 'percentile' && (
                  <div style={{ fontSize: 9, color: '#5a4080', marginBottom: 6 }}>
                    maps p5→p95 of recent samples · full gradient always visible
                  </div>
                )}

                {/* Bands */}
                <div style={LROW}>
                  <span style={LBL}>Bands</span>
                  <span style={VAL}>{velBands === 1 ? 'smooth' : `×${velBands}`}</span>
                </div>
                <Slider min={1} max={12} step={1} value={[velBands]}
                  onValueChange={([v]) => { velCfgRef.current.bands = v; setVelBands(v); }}
                  className="mb-2" />

                {/* Lyapunov-only: gain + bias */}
                {velColorMode === 'lyapunov' && (<>
                  <div style={LROW}>
                    <span style={LBL}>Contrast</span>
                    <span style={VAL}>{lyapGain.toFixed(1)}×</span>
                  </div>
                  <div style={{ fontSize: 9, color: '#3a5060', marginBottom: 3 }}>higher = stronger stable/chaotic split</div>
                  <Slider min={0.2} max={5} step={0.1} value={[lyapGain]}
                    onValueChange={([v]) => { velCfgRef.current.lyapGain = v; setLyapGain(v); }}
                    className="mb-2" />
                  <div style={LROW}>
                    <span style={LBL}>Midpoint</span>
                    <span style={VAL}>{lyapBias > 0 ? '+' : ''}{lyapBias.toFixed(2)}</span>
                  </div>
                  <div style={{ fontSize: 9, color: '#3a5060', marginBottom: 3 }}>shifts which regions appear mid-gradient</div>
                  <Slider min={-0.5} max={0.5} step={0.02} value={[lyapBias]}
                    onValueChange={([v]) => { velCfgRef.current.lyapBias = v; setLyapBias(v); }}
                    className="mb-1" />
                </>)}
              </>)}
              {/* Background colour — quick access near velocity settings */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8, borderTop: '1px solid #0f1a28', paddingTop: 6 }}>
                <span style={{ ...LBL, flex: 1 }}>Background</span>
                <input type="color" value={drawStyle.background}
                  onChange={e => updateStyle({ background: e.target.value })}
                  style={{ width: 40, height: 22, border: 'none', cursor: 'pointer', borderRadius: 3, padding: 0 }} />
              </div>
            </div>
          </div>
        )}

        {/* ── ARM A ─────────────────────────────────────────────────── */}
        <div style={SEC}>
          <div style={{ ...LBL, marginBottom: 4 }}>Arm A — Basic</div>
          <div style={{ fontSize: 10, color: '#3a5060', marginBottom: 5 }}>single-joint classic shapes</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 8 }}>
            {ARM_A_BASIC.map(({ label, joints }) => (
              <button key={label} onClick={() => loadArmAPreset(label, joints)}
                style={armAPreset === label ? btnSel : btnUnsel}>{label}</button>
            ))}
          </div>
          <div style={{ ...LBL, marginBottom: 4 }}>Arm A — Compound</div>
          <div style={{ fontSize: 10, color: '#3a5060', marginBottom: 5 }}>multi-joint combinations</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 8 }}>
            {ARM_A_COMPOUND.map(({ label, joints }) => (
              <button key={label} onClick={() => loadArmAPreset(label, joints)}
                style={armAPreset === label ? btnSel : btnUnsel}>{label}</button>
            ))}
          </div>

          {/* Per-joint editors */}
          {armAJoints.map((j, i) => (
            <JointEditor
              key={i}
              index={i}
              joint={j}
              canRemove={armAJoints.length > 1}
              onChange={updateArmAJoint}
              onRemove={removeJoint}
              btnSel={btnSel}
              btnUnsel={btnUnsel}
            />
          ))}

          {armAJoints.length < 3 && (
            <button
              onClick={addJoint}
              style={{ ...btnUnsel, width: '100%', padding: '5px 0', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5, marginTop: 2 }}
            >
              <Plus size={10} /> Add Joint
            </button>
          )}
        </div>

        {/* ── DRAW STYLE ────────────────────────────────────────────── */}
        <div style={SEC}>
          <div style={{ ...LBL, marginBottom: 6 }}>Draw Style</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 8 }}>
            {STYLE_PRESETS.map(({ label, style }) => (
              <button
                key={label}
                onClick={() => { applyStyle(style); setStylePreset(label); reset(); }}
                style={stylePreset === label ? btnSel : btnUnsel}
              >
                {label}
              </button>
            ))}
          </div>

          <div style={LROW}><span style={LBL}>Blend</span></div>
          <select
            value={drawStyle.blendMode}
            onChange={e => updateStyle({ blendMode: e.target.value as DrawStyle['blendMode'] })}
            style={{ ...selectStyle, marginBottom: 6 }}
          >
            {BLEND_MODES.map(m => <option key={m} value={m}>{m}</option>)}
          </select>

          <div style={{ display: 'flex', gap: 8, marginBottom: 6, alignItems: 'center' }}>
            <div style={{ flex: 1 }}>
              <div style={{ ...LBL, marginBottom: 3 }}>Foreground</div>
              <input type="color" value={drawStyle.foreground}
                onChange={e => updateStyle({ foreground: e.target.value })}
                style={{ width: '100%', height: 24, border: 'none', cursor: 'pointer', borderRadius: 3 }}
              />
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ ...LBL, marginBottom: 3 }}>Background</div>
              <input type="color" value={drawStyle.background}
                onChange={e => updateStyle({ background: e.target.value })}
                style={{ width: '100%', height: 24, border: 'none', cursor: 'pointer', borderRadius: 3 }}
              />
            </div>
          </div>
          {pendingBg && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6, padding: '6px 8px', background: '#1a1010', borderRadius: 5, border: '1px solid #5a2020' }}>
              <div style={{ width: 18, height: 18, borderRadius: 3, background: pendingBg, border: '1px solid #444', flexShrink: 0 }} />
              <span style={{ fontSize: 10, color: '#c07070', flex: 1 }}>This will erase the canvas.</span>
              <button onClick={commitBg} style={{ padding: '3px 10px', fontSize: 11, fontWeight: 700, background: '#5a1010', color: '#ff8080', border: '1px solid #802020', borderRadius: 4, cursor: 'pointer' }}>OK</button>
              <button onClick={() => setPendingBg(null)} style={{ padding: '3px 8px', fontSize: 11, background: 'none', color: '#5a4040', border: 'none', cursor: 'pointer' }}>✕</button>
            </div>
          )}

          <div style={LROW}>
            <span style={LBL}>Line Width</span>
            <span style={VAL}>{drawStyle.lineWidth.toFixed(1)}px</span>
          </div>
          <Slider min={0.3} max={111} step={0.5} value={[drawStyle.lineWidth]}
            onValueChange={([v]) => updateStyle({ lineWidth: v })} className="mb-2" />

          <div style={LROW}>
            <span style={LBL}>Opacity</span>
            <span style={VAL}>{Math.round(drawStyle.opacity * 100)}%</span>
          </div>
          <Slider min={0.05} max={1} step={0.05} value={[drawStyle.opacity]}
            onValueChange={([v]) => updateStyle({ opacity: v })} className="mb-2" />

          <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', marginTop: 2 }}>
            <input
              type="checkbox"
              checked={drawStyle.lineCap === 'round'}
              onChange={e => updateStyle({ lineCap: e.target.checked ? 'round' : 'butt' })}
            />
            <span style={{ fontSize: 10, color: drawStyle.lineCap === 'round' ? '#6ae0d0' : '#6080a0' }}>
              Segment dots (round joins)
            </span>
          </label>
        </div>

        {/* ── SPEED EFFECTS ─────────────────────────────────────────── */}
        <div style={SEC}>
          <div style={{ ...LBL, marginBottom: 4 }}>Speed Effects</div>
          {/* Live meter */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
            <span style={{ fontSize: 10, color: '#3a5060' }}>
              now <span style={{ color: '#7ab4ff' }}>{speedReadout.current.toLocaleString()}</span>
              &nbsp;· peak <span style={{ color: '#a0d080' }}>{speedReadout.peak.toLocaleString()}</span>
            </span>
            <button
              onClick={() => updateStyle({ speedMin: 0, speedMax: Math.max(100, speedPeakRef.current) })}
              style={{ ...btnUnsel, padding: '2px 7px', fontSize: 10, color: '#60a0d0' }}
            >Auto-fit</button>
          </div>
          <div style={{ fontSize: 10, color: '#3a5060', marginBottom: 4 }}>slow = max effect · fast = min effect</div>
          <select
            value={drawStyle.speedColorMode}
            onChange={e => updateStyle({ speedColorMode: e.target.value as DrawStyle['speedColorMode'] })}
            style={{ ...selectStyle, marginBottom: 6 }}
          >
            {SPEED_MODES.map(m => (
              <option key={m} value={m}>{m === 'off' ? 'Off' : m === 'lineWidth' ? 'Line Width' : m === 'hue' ? 'Hue (warm→cool)' : m.charAt(0).toUpperCase() + m.slice(1)}</option>
            ))}
          </select>
          {drawStyle.speedColorMode !== 'off' && (
            <>
              <div style={LROW}><span style={LBL}>Speed Min</span><span style={VAL}>{drawStyle.speedMin.toFixed(0)}</span></div>
              <Slider min={0} max={15000} step={100} value={[drawStyle.speedMin]}
                onValueChange={([v]) => updateStyle({ speedMin: v })} className="mb-2" />
              <div style={LROW}><span style={LBL}>Speed Max</span><span style={VAL}>{drawStyle.speedMax.toFixed(0)}</span></div>
              <Slider min={100} max={15000} step={100} value={[drawStyle.speedMax]}
                onValueChange={([v]) => updateStyle({ speedMax: v })} className="mb-2" />
            </>
          )}
        </div>

        {/* ── CURVATURE EFFECTS ─────────────────────────────────────── */}
        <div style={SEC}>
          <div style={{ ...LBL, marginBottom: 4 }}>Curvature Effects</div>
          {/* Live meter */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
            <span style={{ fontSize: 10, color: '#3a5060' }}>
              now <span style={{ color: '#7ab4ff' }}>{curvReadout.current.toFixed(2)}</span> rad
              &nbsp;· peak <span style={{ color: '#a0d080' }}>{curvReadout.peak.toFixed(2)}</span>
            </span>
            <button
              onClick={() => updateStyle({ curvatureMin: 0, curvatureMax: Math.max(0.01, curvPeakRef.current) })}
              style={{ ...btnUnsel, padding: '2px 7px', fontSize: 10, color: '#60a0d0' }}
            >Auto-fit</button>
          </div>
          <div style={{ fontSize: 10, color: '#3a5060', marginBottom: 4 }}>
            {drawStyle.curvatureMode === 'lineWidth'
              ? 'straight = full width · sharp turns = thin'
              : 'high curvature (sharp turns) = max effect'}
          </div>
          <select
            value={drawStyle.curvatureMode}
            onChange={e => updateStyle({ curvatureMode: e.target.value as DrawStyle['curvatureMode'] })}
            style={{ ...selectStyle, marginBottom: 6 }}
          >
            {SPEED_MODES.map(m => (
              <option key={m} value={m}>{m === 'off' ? 'Off' : m === 'lineWidth' ? 'Line Width' : m === 'hue' ? 'Hue (warm→cool)' : m.charAt(0).toUpperCase() + m.slice(1)}</option>
            ))}
          </select>
          {drawStyle.curvatureMode !== 'off' && (
            <>
              <div style={LROW}>
                <span style={LBL}>{drawStyle.curvatureMode === 'lineWidth' ? 'Fade starts (rad)' : 'Curve Min (rad)'}</span>
                <span style={VAL}>{drawStyle.curvatureMin.toFixed(2)}</span>
              </div>
              <Slider min={0} max={3.14} step={0.01} value={[drawStyle.curvatureMin]}
                onValueChange={([v]) => updateStyle({ curvatureMin: v })} className="mb-2" />
              <div style={LROW}>
                <span style={LBL}>{drawStyle.curvatureMode === 'lineWidth' ? 'Fully thin at (rad)' : 'Curve Max (rad)'}</span>
                <span style={VAL}>{drawStyle.curvatureMax.toFixed(2)}</span>
              </div>
              <Slider min={0.01} max={3.14} step={0.01} value={[drawStyle.curvatureMax]}
                onValueChange={([v]) => updateStyle({ curvatureMax: v })} className="mb-2" />
            </>
          )}
        </div>

        {/* ── HARMONOGRAPH VELOCITY COLOUR ──────────────────────────── */}
        <div style={SEC}>
          <div style={{ fontSize: 9, color: '#3a6070', marginBottom: 5, letterSpacing: '0.06em', textTransform: 'uppercase' }}>Velocity Colour</div>
          {/* Mode chips — Off / Speed / Accel / Turn (no Lyapunov on harmonograph) */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 3, marginBottom: 7 }}>
            {(['off','vel','accel','angular'] as VelColorMode[]).map(m => (
              <button key={m} onClick={() => {
                harVelColorModeRef.current = m;
                harVelCfgRef.current.mode = m;
                resetMaxima(harVelCfgRef.current);
                setHarVelMode(m);
              }} style={{
                padding: '4px 3px', borderRadius: 4, fontSize: 9, fontWeight: 700,
                cursor: 'pointer', letterSpacing: '0.04em', textAlign: 'center',
                border: `1px solid ${harVelMode === m ? '#00aaff' : '#1a3050'}`,
                background: harVelMode === m ? '#001a2a' : '#0a1a28',
                color: harVelMode === m ? '#00ddff' : '#3a5060',
              }}>
                {m === 'off' ? 'Off' : m === 'vel' ? 'Speed' : m === 'accel' ? 'Accel' : 'Turn'}
              </button>
            ))}
          </div>

          {harVelMode !== 'off' && (<>
            {/* Colour stops */}
            <div style={{ fontSize: 9, color: '#3a6070', marginBottom: 4, letterSpacing: '0.04em' }}>
              {velColorLabel(harVelMode)}
            </div>
            <div style={{ display: 'flex', gap: 5, marginBottom: 8 }}>
              {harVelStops.map((col, i) => (
                <div key={i} style={{ flex: 1 }}>
                  <input type="color" value={col}
                    onChange={e => {
                      const next = [...harVelStops] as [string,string,string,string];
                      next[i] = e.target.value;
                      setHarVelStops(next);
                      harVelCfgRef.current.stops = next;
                    }}
                    style={{ width: '100%', height: 26, border: 'none', borderRadius: 3, cursor: 'pointer', background: 'none', padding: 0 }} />
                </div>
              ))}
            </div>

            {/* Normalise toggle */}
            <div style={{ display: 'flex', gap: 4, marginBottom: 7 }}>
              {(['max', 'percentile'] as VelNormalise[]).map(n => (
                <button key={n} onClick={() => {
                  harVelNormaliseRef.current = n;
                  harVelCfgRef.current.normalise = n;
                  resetMaxima(harVelCfgRef.current);
                  setHarVelNormalise(n);
                }} style={{
                  flex: 1, padding: '4px 0', borderRadius: 4, fontSize: 9, fontWeight: 700,
                  cursor: 'pointer', letterSpacing: '0.04em', textAlign: 'center',
                  border: `1px solid ${harVelNormalise === n ? '#a060ff' : '#1a3050'}`,
                  background: harVelNormalise === n ? '#1a0a30' : '#0a1a28',
                  color: harVelNormalise === n ? '#c090ff' : '#3a5060',
                }}>
                  {n === 'max' ? '⌶ Raw Max' : '≋ Adaptive'}
                </button>
              ))}
            </div>
            {harVelNormalise === 'percentile' && (
              <div style={{ fontSize: 9, color: '#5a4080', marginBottom: 6 }}>
                maps p5→p95 of recent samples · full gradient always visible
              </div>
            )}

            {/* Bands */}
            <div style={LROW}>
              <span style={LBL}>Bands</span>
              <span style={VAL}>{harVelBands === 1 ? 'smooth' : `×${harVelBands}`}</span>
            </div>
            <Slider min={1} max={12} step={1} value={[harVelBands]}
              onValueChange={([v]) => { harVelCfgRef.current.bands = v; setHarVelBands(v); }}
              className="mb-2" />
          </>)}

          {/* Background colour — quick access near velocity settings */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8, borderTop: '1px solid #0f1a28', paddingTop: 6 }}>
            <span style={{ ...LBL, flex: 1 }}>Background</span>
            <input type="color" value={drawStyle.background}
              onChange={e => updateStyle({ background: e.target.value })}
              style={{ width: 40, height: 22, border: 'none', cursor: 'pointer', borderRadius: 3, padding: 0 }} />
          </div>
        </div>

        {/* ── ALT COLOR ─────────────────────────────────────────────── */}
        <div style={SEC}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
            <span style={LBL}>Alternating Color</span>
            <label style={{ display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
              <input type="checkbox" checked={drawStyle.altColorEnabled}
                onChange={e => updateStyle({ altColorEnabled: e.target.checked })} />
              <span style={{ fontSize: 10, color: '#6080a0' }}>Enable</span>
            </label>
          </div>
          {drawStyle.altColorEnabled && (
            <>
              <div style={{ display: 'flex', gap: 8, marginBottom: 6, alignItems: 'center' }}>
                <div style={{ flex: 1 }}>
                  <div style={{ ...LBL, marginBottom: 3 }}>Color A</div>
                  <input type="color" value={drawStyle.foreground}
                    onChange={e => updateStyle({ foreground: e.target.value })}
                    style={{ width: '100%', height: 24, border: 'none', cursor: 'pointer', borderRadius: 3 }}
                  />
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ ...LBL, marginBottom: 3 }}>Color B</div>
                  <input type="color" value={drawStyle.altColor}
                    onChange={e => updateStyle({ altColor: e.target.value })}
                    style={{ width: '100%', height: 24, border: 'none', cursor: 'pointer', borderRadius: 3 }}
                  />
                </div>
              </div>
              <div style={LROW}><span style={LBL}>Segment Length</span><span style={VAL}>{drawStyle.altSegmentLength}px</span></div>
              <div style={{ fontSize: 10, color: '#3a5060', marginBottom: 4 }}>canvas pixels drawn in each colour before switching</div>
              <Slider min={5} max={600} step={5} value={[drawStyle.altSegmentLength]}
                onValueChange={([v]) => updateStyle({ altSegmentLength: v })} className="mb-2" />
            </>
          )}
        </div>

        {/* ── ARM B ─────────────────────────────────────────────────── */}
        <div style={SEC}>
          <div style={{ ...LBL, marginBottom: 6 }}>Arm B — Load Preset</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 8 }}>
            {ARM_B_PRESETS.map(({ label, joints }) => (
              <button key={label} onClick={() => selectArmB(label, joints)}
                style={armBPreset === label ? btnSel : btnUnsel}>{label}</button>
            ))}
          </div>

          {armBJoints.map((j, i) => (
            <JointEditor
              key={i}
              index={i}
              joint={j}
              canRemove={armBJoints.length > 1}
              onChange={updateArmBJoint}
              onRemove={removeBJoint}
              btnSel={btnSel}
              btnUnsel={btnUnsel}
            />
          ))}

          {armBJoints.length === 0 && (
            <div style={{ fontSize: 10, color: '#3a5060', marginBottom: 6 }}>
              Pick a preset above or add a joint to enable Arm B
            </div>
          )}

          <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
            {armBJoints.length < 3 && (
              <button onClick={addBJoint} style={{ ...btnUnsel, display: 'flex', alignItems: 'center', gap: 4 }}>
                <Plus size={10} /> Add joint
              </button>
            )}
            {armBJoints.length > 0 && (
              <button onClick={() => selectArmB('Off', [])} style={{ ...btnUnsel, color: '#804040' }}>
                Clear (Off)
              </button>
            )}
          </div>
        </div>

        {/* ── DASH ──────────────────────────────────────────────────── */}
        <div style={SEC}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
            <span style={LBL}>Dash Mode</span>
            <label style={{ display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
              <input type="checkbox" checked={dashConfig.enabled}
                onChange={e => {
                  const next = { ...dashConfig, enabled: e.target.checked };
                  dashRef.current = next; setDashConfig(next);
                  stepperRef.current = createStepperState(TORUS_SIZE, armARef.current, armBRef.current, couplingRef.current, next);
                   resetHarmonoInkSpeedStats(harmonoInkSpeedRef.current);
                }}
              />
              <span style={{ fontSize: 10, color: '#6080a0' }}>Enable</span>
            </label>
          </div>
          {dashConfig.enabled && (
            <>
              <div style={LROW}><span style={LBL}>On Length</span><span style={VAL}>{dashConfig.onLength}px</span></div>
              <Slider min={4} max={80} step={1} value={[dashConfig.onLength]}
                onValueChange={([v]) => { const n = { ...dashConfig, onLength: v }; dashRef.current = n; setDashConfig(n); }} className="mb-2" />
              <div style={LROW}><span style={LBL}>Off Length</span><span style={VAL}>{dashConfig.offLength}px</span></div>
              <Slider min={2} max={60} step={1} value={[dashConfig.offLength]}
                onValueChange={([v]) => { const n = { ...dashConfig, offLength: v }; dashRef.current = n; setDashConfig(n); }} className="mb-2" />
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <input type="checkbox" checked={dashConfig.grEnabled}
                  onChange={e => { const n = { ...dashConfig, grEnabled: e.target.checked }; dashRef.current = n; setDashConfig(n); }} />
                <span style={{ fontSize: 10, color: '#6080a0' }}>Golden ratio growth</span>
              </label>
            </>
          )}
        </div>

        {/* ── ANIMATION ─────────────────────────────────────────────── */}
        <div style={SEC}>
          <div style={{ ...LBL, marginBottom: 6 }}>Animation</div>
          <div style={LROW}>
            <span style={LBL}>Curve Smoothness</span>
            <span style={VAL}>{dt.toFixed(3)}</span>
          </div>
          <div style={{ fontSize: 10, color: '#3a5060', marginBottom: 4 }}>keep left — pushing right causes jagged curves</div>
          <Slider min={0.002} max={0.022} step={0.001} value={[dt]}
            onValueChange={([v]) => { dtRef.current = v; setDt(v); }} className="mb-2" />
          <div style={LROW}>
            <span style={LBL}>Steps / Frame</span>
            <span style={VAL}>{crazyMode ? `⚡ ${crazySteps}` : harmonoSteps}</span>
          </div>
          <div style={{ fontSize: 10, color: '#3a5060', marginBottom: 4 }}>← slow · 1 step every few frames · · · brisk →</div>
          <Slider min={1} max={100} step={1} value={[harmonoSteps]}
            disabled={crazyMode}
            onValueChange={([v]) => { harmonoStepsRef.current = v; setHarmonoSteps(v); }}
            className="mb-3"
            style={{ opacity: crazyMode ? 0.35 : 1 }}
          />
          {/* Crazy mode — user-typeable turbo step count */}
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 2 }}>
            <button onClick={() => {
              const next = !crazyMode;
              crazyModeRef.current = next;
              setCrazyMode(next);
            }} style={{
              flex: '0 0 auto', padding: '4px 10px', borderRadius: 4, fontSize: 10, fontWeight: 700,
              cursor: 'pointer', letterSpacing: '0.05em',
              border: `1px solid ${crazyMode ? '#ff6600' : '#2a3a50'}`,
              background: crazyMode ? '#2a0e00' : '#0a1a28',
              color: crazyMode ? '#ff8833' : '#3a5060',
            }}>
              {crazyMode ? '⚡ CRAZY ON' : '⚡ CRAZY'}
            </button>
            <input
              type="number"
              min={101} max={99999} step={100}
              value={crazySteps}
              onChange={e => {
                const v = Math.max(101, Math.min(99999, parseInt(e.target.value) || 1000));
                crazyStepsRef.current = v;
                setCrazySteps(v);
              }}
              style={{
                flex: 1, background: '#0a1220', border: `1px solid ${crazyMode ? '#ff4400' : '#1a2a3a'}`,
                color: crazyMode ? '#ff8833' : '#4a6080', borderRadius: 4,
                padding: '4px 6px', fontSize: 11, fontWeight: 600, textAlign: 'right',
              }}
            />
            <span style={{ fontSize: 9, color: '#2a4060', whiteSpace: 'nowrap' }}>steps/fr</span>
          </div>

          {/* Zoom + Stretch — harmonograph only */}
          {!attractorMode && (
            <div style={{ borderTop: '1px solid #1a2a40', paddingTop: 8, marginTop: 4 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                <span style={LBL}>Zoom &amp; Stretch</span>
                {(harmonoZoom !== 1 || harmonoStretchX !== 1 || harmonoStretchY !== 1) && (
                  <button onClick={() => {
                    harmonoZoomRef.current = 1;     setHarmonoZoom(1);
                    harmonoStretchXRef.current = 1; setHarmonoStretchX(1);
                    harmonoStretchYRef.current = 1; setHarmonoStretchY(1);
                  }} style={{ ...btnUnsel, padding: '2px 7px', fontSize: 10, color: '#806040' }}>
                    Reset
                  </button>
                )}
              </div>
              <div style={LROW}>
                <span style={{ fontSize: 10, color: '#5a7090' }}>Zoom</span>
                <span style={VAL}>{harmonoZoom.toFixed(2)}× <span style={{color:'#2a4a60',fontWeight:400}}>/ {MAX_ZOOM}</span></span>
              </div>
              <Slider min={0.25} max={MAX_ZOOM} step={0.05} value={[harmonoZoom]}
                onValueChange={([v]) => { harmonoZoomRef.current = v; setHarmonoZoom(v); attractorZoomRef.current = v; setAttractorZoom(v); }} className="mb-2" />
              <div style={LROW}>
                <span style={{ fontSize: 10, color: '#5a7090' }}>Stretch X</span>
                <span style={VAL}>{harmonoStretchX.toFixed(2)}×</span>
              </div>
              <Slider min={0.25} max={3} step={0.05} value={[harmonoStretchX]}
                onValueChange={([v]) => { harmonoStretchXRef.current = v; setHarmonoStretchX(v); }} className="mb-2" />
              <div style={LROW}>
                <span style={{ fontSize: 10, color: '#5a7090' }}>Stretch Y</span>
                <span style={VAL}>{harmonoStretchY.toFixed(2)}×</span>
              </div>
              <Slider min={0.25} max={3} step={0.05} value={[harmonoStretchY]}
                onValueChange={([v]) => { harmonoStretchYRef.current = v; setHarmonoStretchY(v); }} className="mb-2" />
            </div>
          )}

          {/* Table rotation — dotted neon blue border, glows when active */}
          <div style={{
            border: `2px dotted ${tableRotEnabled ? '#00e5ff' : '#1a3a50'}`,
            borderRadius: 8,
            padding: '8px 8px 4px',
            marginTop: 6,
            boxShadow: tableRotEnabled ? '0 0 14px #00e5ff44, inset 0 0 8px #00e5ff11' : 'none',
            transition: 'all 0.2s',
          }}>
            <button
              onClick={() => {
                const next = !tableRotEnabled;
                setTableRotEnabled(next);
                const speed = next ? tableRotLastRef.current : 0;
                tableRotSpeedRef.current = speed;
                setTableRotSpeed(speed);
              }}
              style={{
                width: '100%', padding: '7px 0', marginBottom: 6,
                borderRadius: 6, border: 'none',
                background: tableRotEnabled ? '#001a2a' : 'transparent',
                color: tableRotEnabled ? '#00e5ff' : '#2a6080',
                fontSize: 12, fontWeight: 700, letterSpacing: '0.06em',
                cursor: 'pointer', display: 'flex', alignItems: 'center',
                justifyContent: 'center', gap: 7,
                transition: 'all 0.15s',
              }}
            >
              <span style={{
                width: 9, height: 9, borderRadius: '50%',
                background: tableRotEnabled ? '#00e5ff' : '#1a3a50',
                boxShadow: tableRotEnabled ? '0 0 8px #00e5ff' : 'none',
                display: 'inline-block', flexShrink: 0,
                transition: 'all 0.2s',
              }} />
              TABLE ROTATE {tableRotEnabled ? 'ON' : 'OFF'}
            </button>
            {tableRotEnabled && (
              <>
                <div style={LROW}>
                  <span style={LBL}>Speed</span>
                  <span style={{ fontSize: 11, color: '#00e5ff' }}>
                    {tableRotSpeed > 0 ? '+' : ''}{tableRotSpeed.toFixed(3)} rad/s
                  </span>
                </div>
                <div style={{ fontSize: 10, color: '#3a5060', marginBottom: 4 }}>
                  ← slow CCW · · · centre = stopped · · · fast CW →
                </div>
                <Slider min={-0.05} max={0.05} step={0.001} value={[tableRotSpeed]}
                  onValueChange={([v]) => {
                    const snapped = Math.abs(v) < 0.0005 ? 0 : v;
                    if (snapped !== 0) tableRotLastRef.current = snapped;
                    tableRotSpeedRef.current = snapped;
                    setTableRotSpeed(snapped);
                  }} className="mb-2" />
              </>
            )}
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', marginTop: 4 }}>
            <input type="checkbox" checked={showArm}
              onChange={e => { showArmRef.current = e.target.checked; setShowArm(e.target.checked); }} />
            <span style={{ fontSize: 10, color: '#6080a0' }}>Show arm overlay</span>
          </label>
        </div>

        {/* ── REGION FILL ───────────────────────────────────────────── */}
        <div style={SEC}>
          <div style={{ ...LBL, marginBottom: 6 }}>Region Fill</div>
          <select value={fillConfig.mode}
            onChange={e => setFillConfig(p => ({ ...p, mode: e.target.value as RegionFillConfig['mode'] }))}
            style={{ ...selectStyle, marginBottom: 6 }}>
            {FILL_MODES.map(m => (
              <option key={m} value={m}>
                {m === 'opArtBW' ? 'Op Art B&W' : m === 'fourColor' ? '4-Color Map' : m.charAt(0).toUpperCase() + m.slice(1)}
              </option>
            ))}
          </select>
          <button onClick={() => setFillConfig(p => ({ ...p, sealGaps: !p.sealGaps }))} style={{
            width: '100%', padding: '5px 0', borderRadius: 4, marginBottom: 6,
            border: `1px solid ${fillConfig.sealGaps ? '#4ab0e0' : '#1a3050'}`,
            background: fillConfig.sealGaps ? '#0a2840' : '#0a1a28',
            color: fillConfig.sealGaps ? '#4ab0e0' : '#3a6070',
            fontSize: 11, fontWeight: 600, cursor: 'pointer', letterSpacing: '0.04em',
          }}>
            {fillConfig.sealGaps ? '⬤ SEAL GAPS ON' : '○ SEAL GAPS OFF'}
          </button>
          {fillConfig.mode === 'fourColor' && (
            <div style={{ marginBottom: 8 }}>
              <div style={{ ...LBL, marginBottom: 5 }}>4-Color Palette</div>
              <div style={{ display: 'flex', gap: 6 }}>
                {fourColors.map((col, i) => (
                  <label key={i} style={{ flex: 1, cursor: 'pointer', position: 'relative' }}>
                    <div style={{
                      width: '100%', height: 32, borderRadius: 4, background: col,
                      border: '2px solid #1a3a50', boxSizing: 'border-box',
                    }} />
                    <input type="color" value={col}
                      onChange={e => setFourColors(prev => {
                        const next = [...prev] as [string,string,string,string];
                        next[i] = e.target.value;
                        return next;
                      })}
                      style={{ position: 'absolute', opacity: 0, width: '100%', height: '100%', top: 0, left: 0, cursor: 'pointer' }} />
                  </label>
                ))}
              </div>
            </div>
          )}
          <div style={LROW}><span style={LBL}>Line Threshold</span><span style={VAL}>{fillConfig.lineThreshold}</span></div>
          <Slider min={20} max={235} step={5} value={[fillConfig.lineThreshold]}
            onValueChange={([v]) => setFillConfig(p => ({ ...p, lineThreshold: v }))} className="mb-2" />
          <div style={LROW}><span style={LBL}>Fill Opacity</span><span style={VAL}>{Math.round(fillConfig.opacity * 100)}%</span></div>
          <Slider min={0.1} max={1} step={0.05} value={[fillConfig.opacity]}
            onValueChange={([v]) => setFillConfig(p => ({ ...p, opacity: v }))} className="mb-2" />
          <button onClick={applyFill} disabled={fillBusy} style={{
            width: '100%', padding: '6px 0', borderRadius: 4, border: 'none',
            background: fillBusy ? '#111' : '#0a2040',
            color: fillBusy ? '#333' : '#4ab0e0',
            fontSize: 11, fontWeight: 600, cursor: fillBusy ? 'default' : 'pointer', marginTop: 4,
          }}>
            {fillBusy ? 'Processing…' : 'Apply Region Fill'}
          </button>
        </div>

        {/* ── WAVE SHAPER ──────────────────────────────────────────── */}
        <div style={SEC}>
          <button
            onClick={() => setShowWaveShaper(v => !v)}
            style={{
              width: '100%', padding: '5px 0', borderRadius: 4,
              border: `1px solid ${showWaveShaper ? '#a060e0' : '#1a2a40'}`,
              background: showWaveShaper ? '#180a28' : '#0a1020',
              color: showWaveShaper ? '#c080ff' : isShaperActive(shaperX, shaperY) ? '#9050d0' : '#3a5070',
              fontSize: 11, fontWeight: 700, cursor: 'pointer', letterSpacing: '0.06em',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
            }}
          >
            <span style={{ fontSize: 13 }}>〜</span>
            WAVE SHAPER
            {isShaperActive(shaperX, shaperY) && <span style={{ color: '#c080ff', fontSize: 9 }}>●</span>}
            <span style={{ marginLeft: 'auto', fontSize: 10 }}>{showWaveShaper ? '▲' : '▼'}</span>
          </button>

          {showWaveShaper && (() => {
            const SHAPER_TYPES: { value: string; label: string }[] = [
              { value: 'off',         label: 'Off' },
              { value: 'triangle',    label: 'Triangle' },
              { value: 'soft-square', label: 'Soft Sq' },
              { value: 'hard-square', label: 'Hard Sq' },
              { value: 'sawtooth',    label: 'Sawtooth' },
              { value: 'pd-saw',      label: 'PD Saw' },
              { value: 'pd-resonant', label: 'PD Resonant' },
            ];

            const needsK = (t: string) => t === 'soft-square' || t === 'sawtooth';
            const needsN = (t: string) => t === 'pd-resonant';

            const updateShaperX = (next: AxisShaper) => {
              shaperXRef.current = next; setShaperX(next);
              if (linkShaperXY) { shaperYRef.current = next; setShaperY(next); }
            };
            const updateShaperY = (next: AxisShaper) => {
              shaperYRef.current = next; setShaperY(next);
            };

            const renderSlot = (
              label: string,
              axis: AxisShaper,
              slotKey: 'slotA' | 'slotB',
              update: (a: AxisShaper) => void,
            ) => {
              const slot = axis[slotKey];
              return (
                <div style={{ marginBottom: 8 }}>
                  <div style={{ ...LBL, marginBottom: 3 }}>{label}</div>
                  <select
                    value={slot.type}
                    onChange={e => update({ ...axis, [slotKey]: { ...slot, type: e.target.value } })}
                    style={{ ...selectStyle, marginBottom: needsK(slot.type) || needsN(slot.type) ? 4 : 0 }}
                  >
                    {SHAPER_TYPES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                  </select>
                  {needsK(slot.type) && (<>
                    <div style={LROW}>
                      <span style={{ fontSize: 10, color: '#5a7090' }}>
                        {slot.type === 'soft-square' ? 'Hardness' : 'Harmonics'}
                      </span>
                      <span style={VAL}>{slot.k.toFixed(2)}</span>
                    </div>
                    <Slider min={0} max={1} step={0.01}
                      value={[slot.k]}
                      onValueChange={([v]) => update({ ...axis, [slotKey]: { ...slot, k: v } })}
                      className="mb-1" />
                  </>)}
                  {needsN(slot.type) && (<>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
                      <span style={{ fontSize: 10, color: '#5a7090', flex: 1 }}>Lobes</span>
                      <button onClick={() => update({ ...axis, [slotKey]: { ...slot, n: Math.max(1, slot.n - 1) } })}
                        style={{ ...btnUnsel, padding: '2px 8px', fontSize: 13 }}>‹</button>
                      <span style={{ ...VAL, minWidth: 20, textAlign: 'center' }}>{slot.n}</span>
                      <button onClick={() => update({ ...axis, [slotKey]: { ...slot, n: Math.min(8, slot.n + 1) } })}
                        style={{ ...btnUnsel, padding: '2px 8px', fontSize: 13 }}>›</button>
                    </div>
                  </>)}
                </div>
              );
            };

            const renderAxis = (
              axisLabel: string,
              axis: AxisShaper,
              update: (a: AxisShaper) => void,
            ) => (
              <div style={{ marginBottom: 10, padding: '8px', background: '#070d1c', borderRadius: 5, border: '1px solid #141e35' }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: '#7090b0', letterSpacing: '0.08em', marginBottom: 6 }}>
                  {axisLabel}
                </div>
                {renderSlot('Slot A', axis, 'slotA', update)}
                {renderSlot('Slot B (chains after A)', axis, 'slotB', update)}
                <div style={LROW}>
                  <span style={{ fontSize: 10, color: '#5a7090' }}>Blend</span>
                  <span style={VAL}>{Math.round(axis.blend * 100)}%</span>
                </div>
                <Slider min={0} max={1} step={0.01}
                  value={[axis.blend]}
                  onValueChange={([v]) => update({ ...axis, blend: v })}
                  className="mb-1" />
              </div>
            );

            return (
              <div style={{ marginTop: 8 }}>
                {/* Link X=Y toggle */}
                <button
                  onClick={() => {
                    const next = !linkShaperXY;
                    setLinkShaperXY(next);
                    if (next) { shaperYRef.current = shaperX; setShaperY(shaperX); }
                  }}
                  style={{
                    width: '100%', padding: '4px 0', marginBottom: 8, borderRadius: 4,
                    border: `1px solid ${linkShaperXY ? '#4ab0e0' : '#1a2a40'}`,
                    background: linkShaperXY ? '#051826' : '#0a1020',
                    color: linkShaperXY ? '#4ab0e0' : '#2a4060',
                    fontSize: 10, fontWeight: 700, cursor: 'pointer', letterSpacing: '0.06em',
                  }}
                >
                  {linkShaperXY ? '⬤ X = Y (linked)' : '○ X = Y (unlinked)'}
                </button>

                {renderAxis('X AXIS', shaperX, updateShaperX)}
                {!linkShaperXY && renderAxis('Y AXIS', shaperY, updateShaperY)}

                {/* Reset both axes */}
                <button
                  onClick={() => {
                    shaperXRef.current = DEFAULT_AXIS_SHAPER; setShaperX(DEFAULT_AXIS_SHAPER);
                    shaperYRef.current = DEFAULT_AXIS_SHAPER; setShaperY(DEFAULT_AXIS_SHAPER);
                  }}
                  style={{
                    width: '100%', padding: '4px 0', borderRadius: 4,
                    border: '1px solid #2a1a1a', background: '#120808',
                    color: '#804040', fontSize: 10, fontWeight: 600, cursor: 'pointer',
                    letterSpacing: '0.05em',
                  }}
                >
                  Reset Shaper
                </button>
              </div>
            );
          })()}
        </div>

        <div style={{ height: 24 }} />
      </div>
    </div>

    {/* ── PRESET POPUP ──────────────────────────────────────────────────── */}
    {showPresets && (
      <div
        onClick={() => setShowPresets(false)}
        style={{
          position: 'fixed', inset: 0, zIndex: 200,
          background: 'rgba(0,0,0,0.7)',
          display: 'flex', alignItems: 'flex-start', justifyContent: 'center',
          paddingTop: 40, paddingBottom: 20,
          overflowY: 'auto',
        }}
      >
        <div
          onClick={e => e.stopPropagation()}
          style={{
            width: 340, maxWidth: '95vw',
            background: '#080e1c',
            border: '1px solid #1a3a50',
            borderRadius: 10,
            padding: 16,
            boxShadow: '0 8px 40px rgba(0,0,0,0.8)',
            display: 'flex', flexDirection: 'column', gap: 14,
          }}
        >
          {/* Title */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: '#60d0a0', letterSpacing: '0.06em' }}>
              ★ PRESETS
            </span>
            <button onClick={() => setShowPresets(false)}
              style={{ background: 'none', border: 'none', color: '#4a6080', fontSize: 18, cursor: 'pointer', lineHeight: 1 }}>
              ✕
            </button>
          </div>

          {/* Don't Erase toggle */}
          <button
            onClick={() => setNoEraseOnLoad(v => !v)}
            style={{
              width: '100%', padding: '7px 0',
              borderRadius: 6, border: `1px solid ${noEraseOnLoad ? '#d0a020' : '#1a2a18'}`,
              background: noEraseOnLoad ? '#1a1200' : '#080e08',
              color: noEraseOnLoad ? '#f0c030' : '#3a6030',
              fontSize: 12, fontWeight: 700, letterSpacing: '0.06em',
              cursor: 'pointer', display: 'flex', alignItems: 'center',
              justifyContent: 'center', gap: 7,
              boxShadow: noEraseOnLoad ? '0 0 10px #80600020' : 'none',
              transition: 'all 0.15s',
            }}
          >
            <span style={{
              width: 8, height: 8, borderRadius: '50%', flexShrink: 0,
              background: noEraseOnLoad ? '#f0c030' : '#1a3018',
              boxShadow: noEraseOnLoad ? '0 0 6px #f0c030' : 'none',
              display: 'inline-block',
            }} />
            {noEraseOnLoad ? "DON'T ERASE ON LOAD — ON" : "DON'T ERASE ON LOAD — OFF"}
          </button>

          {/* ── CURRENT SETTINGS — screenshot this ── */}
          <div style={{ background: '#040810', border: '1px solid #0a2030', borderRadius: 7, padding: 10 }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: '#4a8080', letterSpacing: '0.08em', marginBottom: 8 }}>
              CURRENT SETTINGS — screenshot to keep a permanent record
            </div>
            <div style={{ fontFamily: 'monospace', fontSize: 10, color: '#8ab0c0', lineHeight: 1.7 }}>
              {/* Arm A */}
              <div style={{ color: '#60a0ff', fontWeight: 700, marginBottom: 2 }}>ARM A ({armAJoints.length} joint{armAJoints.length !== 1 ? 's' : ''})</div>
              {armAJoints.map((j, i) => (
                <div key={i} style={{ paddingLeft: 8, marginBottom: 4, borderLeft: '2px solid #1a3060' }}>
                  <div>J{i+1}  fX:{j.freqX.toFixed(3)}  fY:{j.freqY.toFixed(3)}</div>
                  <div>    aX:{Math.round(j.ampX)}   aY:{Math.round(j.ampY)}</div>
                  <div>    φX:{j.phaseX.toFixed(3)}  φY:{j.phaseY.toFixed(3)}</div>
                  <div>    dX:{j.dampX.toFixed(4)}  dY:{j.dampY.toFixed(4)}{j.draws ? '  ✏draws' : ''}</div>
                </div>
              ))}
              {/* Arm B */}
              {armBJoints.length > 0 && (<>
                <div style={{ color: '#ffa040', fontWeight: 700, marginTop: 4, marginBottom: 2 }}>ARM B ({armBJoints.length} joint{armBJoints.length !== 1 ? 's' : ''})</div>
                {armBJoints.map((j, i) => (
                  <div key={i} style={{ paddingLeft: 8, marginBottom: 4, borderLeft: '2px solid #402010' }}>
                    <div>J{i+1}  fX:{j.freqX.toFixed(3)}  fY:{j.freqY.toFixed(3)}</div>
                    <div>    aX:{Math.round(j.ampX)}   aY:{Math.round(j.ampY)}</div>
                    <div>    φX:{j.phaseX.toFixed(3)}  φY:{j.phaseY.toFixed(3)}</div>
                    <div>    dX:{j.dampX.toFixed(4)}  dY:{j.dampY.toFixed(4)}{j.draws ? '  ✏draws' : ''}</div>
                  </div>
                ))}
              </>)}
              {armBJoints.length === 0 && <div style={{ color: '#3a5060', marginBottom: 4 }}>ARM B  off</div>}
              {/* Coupling */}
              <div style={{ color: '#c0a060', fontWeight: 700, marginTop: 4 }}>COUPLING</div>
              <div style={{ paddingLeft: 8 }}>{coupling.enabled ? 'on' : 'off'}</div>
              {/* Draw style */}
              <div style={{ color: '#c060c0', fontWeight: 700, marginTop: 4 }}>DRAW STYLE</div>
              <div style={{ paddingLeft: 8 }}>
                <div>fg:{drawStyle.foreground}  bg:{drawStyle.background}</div>
                <div>blend:{drawStyle.blendMode}  opacity:{drawStyle.opacity.toFixed(2)}</div>
                <div>lineW:{drawStyle.lineWidth.toFixed(1)}  cap:{drawStyle.lineCap}</div>
                <div>speedFx:{drawStyle.speedColorMode}{drawStyle.speedColorMode !== 'off' ? `  [${drawStyle.speedMin}–${drawStyle.speedMax}]` : ''}</div>
                <div>curvFx:{drawStyle.curvatureMode}{drawStyle.curvatureMode !== 'off' ? `  [${drawStyle.curvatureMin.toFixed(2)}–${drawStyle.curvatureMax.toFixed(2)}]` : ''}</div>
                {drawStyle.altColorEnabled && <div>altColor:{drawStyle.altColor}  seg:{drawStyle.altSegmentLength}px</div>}
              </div>
              {/* Animation */}
              <div style={{ color: '#60c0a0', fontWeight: 700, marginTop: 4 }}>ANIMATION</div>
              <div style={{ paddingLeft: 8 }}>
                <div>steps/frame:{stepsPerFrame}  smooth:{dt.toFixed(3)}</div>
                <div>randomStart:{randomStart ? 'on' : 'off'}</div>
                <div>tableRot:{tableRotEnabled ? `on  ${tableRotSpeed.toFixed(3)} rad/s` : 'off'}</div>
              </div>
            </div>
          </div>

          {/* ── SAVE CURRENT ── */}
          <div>
            <div style={{ fontSize: 10, fontWeight: 700, color: '#4a8060', letterSpacing: '0.08em', marginBottom: 6 }}>
              SAVE CURRENT
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                value={presetName}
                onChange={e => setPresetName(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') savePreset(); }}
                placeholder="Give it a name…"
                style={{
                  flex: 1, padding: '6px 10px', borderRadius: 5,
                  border: '1px solid #1a3040', background: '#0a1520',
                  color: '#a0c0d0', fontSize: 12, outline: 'none',
                }}
              />
              <button
                onClick={savePreset}
                style={{
                  padding: '6px 14px', borderRadius: 5, border: 'none',
                  background: '#0d3a22', color: '#40d080',
                  fontSize: 12, fontWeight: 700, cursor: 'pointer',
                }}
              >
                Save
              </button>
            </div>
          </div>

          {/* ── SAVED PRESETS LIST ── */}
          <div>
            <div style={{ fontSize: 10, fontWeight: 700, color: '#4a8060', letterSpacing: '0.08em', marginBottom: 6 }}>
              SAVED PRESETS {savedPresets.length > 0 ? `(${savedPresets.length})` : ''}
            </div>
            {savedPresets.length === 0 && (
              <div style={{ fontSize: 11, color: '#2a4050', textAlign: 'center', padding: '12px 0' }}>
                No presets saved yet
              </div>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {[...savedPresets].reverse().map(p => (
                <div key={p.id} style={{
                  background: '#0a1825', border: '1px solid #1a3040',
                  borderRadius: 6, padding: '8px 10px',
                  display: 'flex', alignItems: 'center', gap: 8,
                }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 12, color: '#80b0c0', fontWeight: 600,
                      overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {p.name}
                    </div>
                    <div style={{ fontSize: 10, color: '#2a4050', marginTop: 1 }}>
                      {new Date(p.savedAt).toLocaleDateString()} · {p.armAJoints.length}A {p.armBJoints.length > 0 ? `${p.armBJoints.length}B` : ''} joint{p.armAJoints.length !== 1 ? 's' : ''}
                    </div>
                  </div>
                  <button
                    onClick={() => loadPreset(p)}
                    style={{
                      padding: '4px 10px', borderRadius: 4, border: 'none',
                      background: '#0a2a40', color: '#40a0d0',
                      fontSize: 11, fontWeight: 700, cursor: 'pointer', flexShrink: 0,
                    }}
                  >
                    Load
                  </button>
                  <button
                    onClick={() => deletePreset(p.id)}
                    style={{
                      padding: '4px 7px', borderRadius: 4, border: '1px solid #2a1010',
                      background: '#180808', color: '#804040',
                      fontSize: 11, cursor: 'pointer', flexShrink: 0,
                    }}
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          </div>

        </div>
      </div>
    )}
    </>
  );
}
