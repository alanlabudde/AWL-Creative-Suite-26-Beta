/**
 * waveShaper.ts
 * Standalone coordinate waveshaper module for post-processing harmonograph / Lissajous coordinates.
 * Pure TypeScript functions only — no side effects, no React, no DOM dependencies.
 *
 * Footnotes:
 * [1] Triangle Shaper: Uses arcsine of sine to fold smooth sinusoidal cycles into linear triangular
 *     ramps, transforming smooth elliptical orbits into faceted, geometric star polygons and crisp
 *     diamond nodes.
 * [2] Soft-Square Shaper: Utilises a scaled hyperbolic tangent (tanh) to smoothly compress peaks,
 *     squaring off curves into pillowed rectangular frames and organic cardioid boundaries.
 * [3] Hard-Square Shaper: Applies a pure signum function to instantly snap coordinate trajectories
 *     to alternating plateaus, converting smooth harmonographs into rigid orthogonal box structures.
 * [4] Sawtooth Shaper: Evaluates a truncated Fourier sine sum based on arcsine phase, introducing
 *     harmonic overtones that slice diagonal facets across circular and elliptical envelopes.
 * [5] Phase Distortion Sawtooth (pd-saw): Casio-style phase distortion — accelerates phase through
 *     the first half of the cycle then holds at peak, generating sweeping asymmetric velocity warps.
 * [6] Phase Distortion Resonant (pd-resonant): Packs n resonant harmonic oscillations into the
 *     positive half-cycle, producing intricate multi-petal floral rosettes and dense structural lacework.
 */

export type ShaperType =
  | 'off'
  | 'triangle'
  | 'soft-square'
  | 'hard-square'
  | 'sawtooth'
  | 'pd-saw'
  | 'pd-resonant';

export interface ShaperSlot {
  type: ShaperType;
  k: number;   // hardness/amount parameter, range 0–1 (internally scaled per shaper)
  n: number;   // resonance count for pd-resonant only, integer 1–8
}

export interface AxisShaper {
  slotA: ShaperSlot;
  slotB: ShaperSlot;  // applied after slotA; type 'off' means bypass
  blend: number;      // 0 = raw signal, 1 = fully shaped
}

export const DEFAULT_SHAPER_SLOT: ShaperSlot = { type: 'off', k: 0.5, n: 2 };

export const DEFAULT_AXIS_SHAPER: AxisShaper = {
  slotA: { type: 'off', k: 0.5, n: 2 },
  slotB: { type: 'off', k: 0.5, n: 2 },
  blend: 1.0,
};

// ── Internal helpers ──────────────────────────────────────────────────────────

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/** [1] Triangle: linearises the sine curve via inverse-sine mapping, turning smooth
 *  ellipses into diamonds and harmonograph curves into faceted angular paths. */
function shapeTriangle(x: number): number {
  const cx = clamp(x, -1, 1);
  const res = (2 / Math.PI) * Math.asin(cx);
  return isNaN(res) ? cx : clamp(res, -1, 1);
}

/** [2] Soft-square: tanh compression, k maps 0–1 → k_scaled 0.5–12. */
function shapeSoftSquare(x: number, k: number): number {
  const cx = clamp(x, -1, 1);
  const kScaled = 0.5 + clamp(k, 0, 1) * 11.5;
  const maxVal = Math.tanh(kScaled);
  if (Math.abs(maxVal) < 1e-6) return cx;
  const shaped = Math.tanh(kScaled * cx) / maxVal;
  return isNaN(shaped) ? cx : clamp(shaped, -1, 1);
}

/** [3] Hard-square: sign snap to ±1. */
function shapeHardSquare(x: number): number {
  const cx = clamp(x, -1, 1);
  return cx === 0 ? 0 : cx > 0 ? 1 : -1;
}

/** [4] Sawtooth: truncated Fourier sum based on arcsin phase. k maps 0–1 → 1–6 harmonics. */
function shapeSawtooth(x: number, k: number): number {
  const cx = clamp(x, -1, 1);
  const numHarmonics = Math.round(1 + clamp(k, 0, 1) * 5);
  const theta = Math.asin(cx);
  if (isNaN(theta)) return cx;
  let sum = 0;
  let maxPossible = 0;
  for (let i = 1; i <= numHarmonics; i++) {
    sum += Math.sin(i * theta) / i;
    maxPossible += 1 / i;
  }
  const res = maxPossible > 0 ? sum / maxPossible : cx;
  return isNaN(res) ? cx : clamp(res, -1, 1);
}

/** [5] Casio pd-saw: negative-input half sweeps −1→+1 at double speed (fast ramp),
 *  positive-input half is held at +1 (flat wall). Produces sharp asymmetric figures
 *  with one vertical edge and one normally-traced side. */
function shapePdSaw(x: number): number {
  const cx = clamp(x, -1, 1);
  const p   = (cx + 1) / 2;              // 0→1
  const pdP = p < 0.5 ? 2 * p : 1.0;    // double-speed first half, hold at 1
  return pdP * 2 - 1;                    // map 0→1 back to −1→+1
}

/** [6] Casio pd-resonant: n oscillations in positive half, silence in negative half. */
function shapePdResonant(x: number, n: number): number {
  const cx = clamp(x, -1, 1);
  if (cx < 0) return 0;
  const harmonicCount = Math.round(clamp(n, 1, 8));
  const p = (cx + 1) / 2;           // 0→1
  const res = Math.sin(harmonicCount * Math.PI * p);
  return isNaN(res) ? 0 : clamp(res, -1, 1);
}

function applySlot(x: number, slot: ShaperSlot): number {
  switch (slot.type) {
    case 'off':          return x;
    case 'triangle':     return shapeTriangle(x);
    case 'soft-square':  return shapeSoftSquare(x, slot.k);
    case 'hard-square':  return shapeHardSquare(x);
    case 'sawtooth':     return shapeSawtooth(x, slot.k);
    case 'pd-saw':       return shapePdSaw(x);
    case 'pd-resonant':  return shapePdResonant(x, slot.n);
    default:             return x;
  }
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Applies chained slotA → slotB waveshapers to a normalised axis value in [-1,1],
 * then blends the result with the original signal.
 */
export function applyAxisShaper(x: number, axis: AxisShaper): number {
  const original = clamp(x, -1, 1);
  let current = original;
  if (axis.slotA.type !== 'off') current = applySlot(current, axis.slotA);
  if (axis.slotB.type !== 'off') current = applySlot(current, axis.slotB);
  const blend   = clamp(axis.blend, 0, 1);
  const result  = original + (current - original) * blend;
  return isNaN(result) ? original : clamp(result, -1, 1);
}

/**
 * Normalises raw canvas coordinates to [-1,1], applies X and Y axis shapers
 * independently, then scales back to canvas space.
 *
 * Pass the full canvas size (e.g. TORUS_SIZE = 1200). The centre is canvasSize/2.
 */
export function applyWaveShapers(
  rawX: number,
  rawY: number,
  canvasSize: number,
  shaperX: AxisShaper,
  shaperY: AxisShaper,
): { canvasX: number; canvasY: number } {
  const safeSize = canvasSize > 0 ? canvasSize : 600;
  const half     = safeSize / 2;

  // Modular normalisation — preserve the integer tile offset so drawTorusLine
  // can still wrap correctly, but shape based on the fractional position within
  // the tile.  Plain clamping would pin out-of-bounds coords to ±1, destroying
  // torus wrapping and breaking zoom > 1× (where coords legitimately exceed
  // [0, canvasSize] and rely on drawTorusLine's tile loop to wrap them back).
  const fracX   = ((rawX % safeSize) + safeSize) % safeSize;
  const fracY   = ((rawY % safeSize) + safeSize) % safeSize;
  const tileX   = rawX - fracX;   // integer-tile offset, preserved in output
  const tileY   = rawY - fracY;

  const normX   = (fracX - half) / half;  // guaranteed in [-1, 1]
  const normY   = (fracY - half) / half;

  const shapedX = applyAxisShaper(normX, shaperX);
  const shapedY = applyAxisShaper(normY, shaperY);

  const outX = shapedX * half + half + tileX;
  const outY = shapedY * half + half + tileY;

  return {
    canvasX: isNaN(outX) ? rawX : outX,
    canvasY: isNaN(outY) ? rawY : outY,
  };
}

/** Returns true if either axis has any active shaping (fast bail-out check). */
export function isShaperActive(shaperX: AxisShaper, shaperY: AxisShaper): boolean {
  return (
    shaperX.slotA.type !== 'off' || shaperX.slotB.type !== 'off' ||
    shaperY.slotA.type !== 'off' || shaperY.slotB.type !== 'off'
  );
}
