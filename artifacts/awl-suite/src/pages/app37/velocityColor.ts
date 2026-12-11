/**
 * velocityColor.ts
 * Modular per-point colour function for the strange attractor renderer.
 *
 * Two normalisation modes:
 *   'max'        — divide by running maximum (fast but skewed: one outlier crushes everything)
 *   'percentile' — map the 5th→95th percentile of recent samples to 0→1; full gradient always used
 *
 * Adding a new visual mode = one case in colorPoint() + one chip in the UI. Nothing else changes.
 */

export type VelColorMode   = 'off' | 'vel' | 'accel' | 'angular' | 'lyapunov';
export type VelNormalise   = 'max' | 'percentile';

export type { EnhancedPoint } from './attractorMath';
import type { EnhancedPoint } from './attractorMath';

// ── Sample buffer ─────────────────────────────────────────────────────────────
const BUF_SIZE = 2000; // circular sample buffer per channel

interface PercentileCache {
  lo: number; // p5
  hi: number; // p95
}

function computePercentile(buf: Float32Array, count: number): PercentileCache {
  if (count < 10) return { lo: 0, hi: 1 };
  const slice = buf.slice(0, count).sort();
  const lo = slice[Math.floor(count * 0.05)];
  const hi = slice[Math.floor(count * 0.95)];
  return { lo, hi: hi > lo ? hi : lo + 1e-9 };
}

// ── Config ────────────────────────────────────────────────────────────────────
export interface VelColorConfig {
  mode:      VelColorMode;
  normalise: VelNormalise;
  bands:     number;
  stops:     readonly string[];

  // Running maxima (used in 'max' mode)
  maxVel:     number;
  maxAccel:   number;
  maxAngular: number;

  // Lyapunov display tweaks
  lyapGain: number;
  lyapBias: number;

  // Sample buffers (percentile mode) — internal, mutated in place
  _bVel:     Float32Array;
  _bAccel:   Float32Array;
  _bAngular: Float32Array;
  _bLyap:    Float32Array;
  _bIdx:     number;
  _bCount:   number;   // samples written so far (capped at BUF_SIZE)
  _frame:    number;   // frame counter for periodic recompute

  // Cached percentile ranges (recomputed every 60 frames)
  _pVel:     PercentileCache;
  _pAccel:   PercentileCache;
  _pAngular: PercentileCache;
  _pLyap:    PercentileCache;
}

const NEUTRAL: PercentileCache = { lo: 0, hi: 1 };

export function makeVelColorConfig(overrides: Partial<Omit<VelColorConfig, '_bVel'|'_bAccel'|'_bAngular'|'_bLyap'|'_bIdx'|'_bCount'|'_frame'|'_pVel'|'_pAccel'|'_pAngular'|'_pLyap'>> = {}): VelColorConfig {
  return {
    mode:      'off',
    normalise: 'max',
    bands:     1,
    stops:     ['#ffffff', '#00aaff', '#ff6600', '#ffff00'],
    maxVel:    0.001,
    maxAccel:  0.001,
    maxAngular:0.001,
    lyapGain:  1.0,
    lyapBias:  0.0,
    _bVel:     new Float32Array(BUF_SIZE),
    _bAccel:   new Float32Array(BUF_SIZE),
    _bAngular: new Float32Array(BUF_SIZE),
    _bLyap:    new Float32Array(BUF_SIZE),
    _bIdx:     0,
    _bCount:   0,
    _frame:    0,
    _pVel:     { ...NEUTRAL },
    _pAccel:   { ...NEUTRAL },
    _pAngular: { ...NEUTRAL },
    _pLyap:    { ...NEUTRAL },
    ...overrides,
  };
}

// ── Update ────────────────────────────────────────────────────────────────────

/** Call once per frame with the latest batch of points. */
export function updateMaxima(cfg: VelColorConfig, pts: readonly EnhancedPoint[]): void {
  cfg._frame++;

  for (const pt of pts) {
    // Max tracking (always — used by 'max' mode and as fallback)
    if (pt.vel     > cfg.maxVel)     cfg.maxVel     = pt.vel;
    if (pt.accel   > cfg.maxAccel)   cfg.maxAccel   = pt.accel;
    if (pt.angular > cfg.maxAngular) cfg.maxAngular  = pt.angular;

    // Sample every other point into the circular buffer (keeps cost low)
    if (cfg._frame % 2 === 0) {
      const i = cfg._bIdx;
      cfg._bVel[i]     = pt.vel;
      cfg._bAccel[i]   = pt.accel;
      cfg._bAngular[i] = pt.angular;
      cfg._bLyap[i]    = pt.lyapunov;
      cfg._bIdx        = (i + 1) % BUF_SIZE;
      cfg._bCount      = Math.min(cfg._bCount + 1, BUF_SIZE);
    }
  }

  // Recompute percentile caches every 60 frames (~1 s at 60 fps)
  if (cfg.normalise === 'percentile' && cfg._frame % 60 === 0 && cfg._bCount >= 50) {
    const n = cfg._bCount;
    cfg._pVel     = computePercentile(cfg._bVel,     n);
    cfg._pAccel   = computePercentile(cfg._bAccel,   n);
    cfg._pAngular = computePercentile(cfg._bAngular, n);
    cfg._pLyap    = computePercentile(cfg._bLyap,    n);
  }
}

/** Reset all tracked state (call on Erase / Randomize / mode change). */
export function resetMaxima(cfg: VelColorConfig): void {
  cfg.maxVel = cfg.maxAccel = cfg.maxAngular = 0.001;
  cfg._bIdx = 0; cfg._bCount = 0; cfg._frame = 0;
  cfg._pVel = cfg._pAccel = cfg._pAngular = cfg._pLyap = { ...NEUTRAL };
}

// ── Colour ────────────────────────────────────────────────────────────────────

/** Linear-interpolate through a multi-stop hex gradient. */
export function lerpGradient(stops: readonly string[], t: number): string {
  t = Math.max(0, Math.min(1, t));
  const n = stops.length;
  if (n === 1) return stops[0];
  const seg = t * (n - 1);
  const i   = Math.min(Math.floor(seg), n - 2);
  const f   = seg - i;
  const parse = (h: string) => {
    const c = h.replace('#', '').padStart(6, '0');
    return [parseInt(c.slice(0, 2), 16), parseInt(c.slice(2, 4), 16), parseInt(c.slice(4, 6), 16)] as const;
  };
  const [r1, g1, b1] = parse(stops[i]);
  const [r2, g2, b2] = parse(stops[i + 1]);
  return `rgb(${Math.round(r1+(r2-r1)*f)},${Math.round(g1+(g2-g1)*f)},${Math.round(b1+(b2-b1)*f)})`;
}

function band(t: number, bands: number): number {
  return bands <= 1 ? t : ((t * bands) % 1.0 + 1.0) % 1.0;
}

function normMax(val: number, max: number): number {
  return Math.max(0, Math.min(1, val / Math.max(max, 1e-9)));
}

function normPct(val: number, p: PercentileCache): number {
  return Math.max(0, Math.min(1, (val - p.lo) / Math.max(p.hi - p.lo, 1e-9)));
}

/** Returns the CSS colour string for one point under the current mode. */
export function colorPoint(cfg: VelColorConfig, pt: EnhancedPoint): string {
  if (cfg.mode === 'off') return cfg.stops[0] as string;

  const pct = cfg.normalise === 'percentile';
  let t = 0;

  switch (cfg.mode) {
    case 'vel':
      t = pct ? normPct(pt.vel,     cfg._pVel)     : normMax(pt.vel,     cfg.maxVel);
      break;
    case 'accel':
      t = pct ? normPct(pt.accel,   cfg._pAccel)   : normMax(pt.accel,   cfg.maxAccel);
      break;
    case 'angular':
      t = pct ? normPct(pt.angular, cfg._pAngular) : normMax(pt.angular, cfg.maxAngular);
      break;
    case 'lyapunov': {
      // FTLE is already [0,1] from sigmoid; apply visual gain+bias then optionally percentile-stretch
      const raw = (pt.lyapunov - 0.5) * cfg.lyapGain + 0.5 + cfg.lyapBias;
      const clamped = Math.max(0, Math.min(1, raw));
      t = pct ? normPct(clamped, cfg._pLyap) : clamped;
      break;
    }
  }

  return lerpGradient(cfg.stops, band(t, cfg.bands));
}

/** Human-readable axis label for the colour-stop row. */
export function velColorLabel(mode: VelColorMode): string {
  switch (mode) {
    case 'vel':      return 'SLOW ←————————————→ FAST';
    case 'accel':    return 'STEADY ←—————————→ SURGING';
    case 'angular':  return 'STRAIGHT ←————————→ TURNING';
    case 'lyapunov': return 'STABLE ←—————————→ CHAOTIC';
    default:         return '';
  }
}

// ── Harmonograph segment colour ───────────────────────────────────────────────
// Mirrors the attractor velocity system but operates on DrawnSegment-like data.
// No Lyapunov mode (harmonograph is quasiperiodic — Lyapunov exponents near zero).

export interface HarmoSegmentData {
  speed: number;
  accel: number;
  curvature: number;
}

/**
 * Call once per frame with the latest batch of segments.
 * Reuses the same VelColorConfig buffers (vel=speed, accel=accel, angular=curvature).
 */
export function updateHarmoMaxima(cfg: VelColorConfig, segs: readonly HarmoSegmentData[]): void {
  cfg._frame++;

  for (const s of segs) {
    if (s.speed     > cfg.maxVel)     cfg.maxVel     = s.speed;
    if (s.accel     > cfg.maxAccel)   cfg.maxAccel   = s.accel;
    if (s.curvature > cfg.maxAngular) cfg.maxAngular = s.curvature;

    if (cfg._frame % 2 === 0) {
      const i = cfg._bIdx;
      cfg._bVel[i]     = s.speed;
      cfg._bAccel[i]   = s.accel;
      cfg._bAngular[i] = s.curvature;
      cfg._bIdx        = (i + 1) % BUF_SIZE;
      cfg._bCount      = Math.min(cfg._bCount + 1, BUF_SIZE);
    }
  }

  if (cfg.normalise === 'percentile' && cfg._frame % 60 === 0 && cfg._bCount >= 50) {
    const n = cfg._bCount;
    cfg._pVel     = computePercentile(cfg._bVel,     n);
    cfg._pAccel   = computePercentile(cfg._bAccel,   n);
    cfg._pAngular = computePercentile(cfg._bAngular, n);
  }
}

/**
 * Returns the CSS colour string for one harmonograph segment.
 * Maps speed→vel, accel→accel, curvature→angular.
 */
export function colorSegment(cfg: VelColorConfig, seg: HarmoSegmentData): string {
  if (cfg.mode === 'off') return cfg.stops[0] as string;

  const pct = cfg.normalise === 'percentile';
  let t = 0;

  switch (cfg.mode) {
    case 'vel':
      t = pct ? normPct(seg.speed,     cfg._pVel)     : normMax(seg.speed,     cfg.maxVel);
      break;
    case 'accel':
      t = pct ? normPct(seg.accel,     cfg._pAccel)   : normMax(seg.accel,     cfg.maxAccel);
      break;
    case 'angular':
      t = pct ? normPct(seg.curvature, cfg._pAngular) : normMax(seg.curvature, cfg.maxAngular);
      break;
    default:
      t = 0;
  }

  return lerpGradient(cfg.stops, band(t, cfg.bands));
}
