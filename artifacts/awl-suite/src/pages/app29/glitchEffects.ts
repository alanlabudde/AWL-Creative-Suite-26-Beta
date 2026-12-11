export interface ParamMeta {
  label: string;
  min: number;
  max: number;
  step: number;
  options?: { value: number; label: string }[];
}

export interface GlitchExtras {
  /** Previous complete frame (end of last render cycle) — used by Motion Trail */
  trailCanvas: HTMLCanvasElement | null;
  /** Current frame immediately after main tiled draw, before post-effects — used by RGB Split */
  midCanvas: HTMLCanvasElement | null;
  /** General-purpose scratch canvas for effects that need a temp buffer */
  scratchCanvas: HTMLCanvasElement | null;
  /** Absolute elapsed time in seconds (clock-time, not loop-relative) */
  t: number;
  /** Raw loop phase 0→1, before ping-pong transform — use this for seamless-loop timing */
  rawPhase: number;
  /** Loop duration in seconds — use with rawPhase for loop-relative frame indices */
  loopDuration: number;
}

export type GlitchImageSource = ImageBitmap | HTMLImageElement | HTMLCanvasElement;

export interface GlitchEffect {
  id: string;
  label: string;
  order: "pre" | "post";
  defaultParams: Record<string, number>;
  paramMeta: Record<string, ParamMeta>;
  apply(
    ctx: CanvasRenderingContext2D,
    canvas: HTMLCanvasElement,
    phase: number,
    params: Record<string, number>,
    source: GlitchImageSource | null,
    extras: GlitchExtras
  ): void;
}

// ─── Scan line pattern cache (keyed by spacing+opacity) ──────────────────────
const _scanCache = new Map<string, HTMLCanvasElement>();

function getScanPatternCanvas(spacing: number, opacity: number): HTMLCanvasElement {
  const key = `${spacing.toFixed(0)}_${opacity.toFixed(2)}`;
  if (_scanCache.has(key)) return _scanCache.get(key)!;
  const s = Math.max(1, Math.round(spacing));
  const pc = document.createElement("canvas");
  pc.width = 1;
  pc.height = s * 2;
  const pCtx = pc.getContext("2d")!;
  // First half: dark scanline
  pCtx.fillStyle = `rgba(0,0,0,${opacity})`;
  pCtx.fillRect(0, 0, 1, s);
  // Second half: transparent (no fill — default transparent)
  _scanCache.set(key, pc);
  return pc;
}

// ─── Seeded PRNG (deterministic, loop-repeatable) ────────────────────────────
// Simple 32-bit integer hash — same seed always gives same value in [0, 1).
function seededRand(seed: number): number {
  let x = seed ^ (seed >>> 16);
  x = Math.imul(x, 0x45d9f3b);
  x = x ^ (x >>> 16);
  x = Math.imul(x, 0x45d9f3b);
  x = x ^ (x >>> 16);
  return (x >>> 0) / 0x100000000;
}

// ─── Pre-draw effects ─────────────────────────────────────────────────────────

export const vibrateEffect: GlitchEffect = {
  id: "vibrate",
  label: "Vibrate",
  order: "pre",
  defaultParams: { radius: 6, subType: 0, angle: 0, freq: 3 },
  paramMeta: {
    subType: {
      label: "Type",
      min: 0,
      max: 2,
      step: 1,
      options: [
        { value: 0, label: "Uniform" },
        { value: 1, label: "Directional" },
        { value: 2, label: "Sine" },
      ],
    },
    radius: { label: "Radius (px)", min: 1, max: 40, step: 1 },
    angle: { label: "Angle (°)", min: 0, max: 360, step: 1 },
    // Integer Hz only — ensures sin(freq × rawPhase × 2π) = 0 at both endpoints
    freq: { label: "Frequency (Hz)", min: 1, max: 8, step: 1 },
  },
  apply(ctx, _canvas, _phase, params, _source, extras) {
    const { radius = 6, subType = 0, angle = 0, freq = 3 } = params;
    // Frame index within the loop — same seed each loop → identical "random" sequence
    const frameIdx = Math.floor(extras.rawPhase * 3600);
    let dx = 0;
    let dy = 0;

    if (subType < 0.5) {
      // Uniform — deterministic random inside circle (same sequence each loop)
      const theta = seededRand(frameIdx * 1000 + 1) * Math.PI * 2;
      const r = seededRand(frameIdx * 1000 + 2) * radius;
      dx = Math.cos(theta) * r;
      dy = Math.sin(theta) * r;
    } else if (subType < 1.5) {
      // Directional — deterministic random along fixed angle
      const rad = (angle * Math.PI) / 180;
      const r = (seededRand(frameIdx * 1000 + 3) - 0.5) * 2 * radius;
      dx = Math.cos(rad) * r;
      dy = Math.sin(rad) * r;
    } else {
      // Sine jitter — uses rawPhase so loop is always seamless
      // sin(integer_freq × rawPhase × 2π) = 0 at rawPhase=0 and rawPhase=1
      const rad = (angle * Math.PI) / 180;
      const sinVal = Math.sin(Math.round(freq) * extras.rawPhase * Math.PI * 2);
      dx = Math.cos(rad) * sinVal * radius;
      dy = Math.sin(rad) * sinVal * radius;
    }

    ctx.translate(dx, dy);
  },
};

// ─── ctx.filter feature detection (cached, runs once) ────────────────────────
// Checks ACTUAL pixel output — reliable on all browsers including old Safari
// where setting ctx.filter creates a JS property but never applies the filter.
let _ctxFilterOk: boolean | null = null;
function ctxFilterSupported(): boolean {
  if (_ctxFilterOk !== null) return _ctxFilterOk;
  try {
    const c = document.createElement("canvas");
    c.width = c.height = 1;
    const x = c.getContext("2d");
    if (!x) return (_ctxFilterOk = false);
    // Paint a red pixel, hue-rotate 90° (red → greenish), check if it changed
    x.fillStyle = "#f00";
    x.fillRect(0, 0, 1, 1);
    x.filter = "hue-rotate(90deg)";
    x.drawImage(c, 0, 0); // self-draw with filter
    x.filter = "none";
    // If filter actually ran, the red channel should have dropped significantly
    _ctxFilterOk = x.getImageData(0, 0, 1, 1).data[0] < 200;
  } catch {
    _ctxFilterOk = false;
  }
  return _ctxFilterOk;
}

// Hue-rotate pixel helper — older-Safari fallback only
function hue2rgb(p: number, q: number, t: number): number {
  if (t < 0) t += 1;
  if (t > 1) t -= 1;
  if (t < 1 / 6) return p + (q - p) * 6 * t;
  if (t < 1 / 2) return q;
  if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
  return p;
}

export const hueRotateEffect: GlitchEffect = {
  id: "hueRotate",
  label: "Hue Rotate",
  order: "post",
  // Oscillates hue between minHue and maxHue using a cosine wave.
  // Integer cycles → always returns to minHue at phase=1 → seamless loop.
  defaultParams: { minHue: 0, maxHue: 360, cycles: 1 },
  paramMeta: {
    minHue:  { label: "Min Hue (°)",   min: 0, max: 360, step: 1 },
    maxHue:  { label: "Max Hue (°)",   min: 0, max: 360, step: 1 },
    cycles:  { label: "Cycles / loop", min: 1, max: 8,   step: 1 },
  },
  apply(ctx, canvas, phase, params) {
    const minHue = params.minHue ?? 0;
    const maxHue = params.maxHue ?? 360;
    const cycles = Math.round(params.cycles ?? 1);
    const t = (1 - Math.cos(phase * 2 * Math.PI * cycles)) / 2;
    const hueDeg = minHue + (maxHue - minHue) * t;
    if (!hueDeg) return;

    // Fast path: GPU-accelerated ctx.filter with canvas self-draw
    // The spec guarantees the browser takes a snapshot before drawing, so
    // drawing the canvas onto itself with a filter correctly applies the filter.
    if (ctxFilterSupported()) {
      ctx.filter = `hue-rotate(${hueDeg}deg)`;
      ctx.drawImage(canvas, 0, 0);
      ctx.filter = "none";
      return;
    }

    // Pixel fallback (older Safari) — W3C hue-rotate colour matrix,
    // identical to the CSS filter result but ~3× faster than HSL conversion.
    const θ = (hueDeg * Math.PI) / 180;
    const cosA = Math.cos(θ);
    const sinA = Math.sin(θ);
    const a00 = 0.213 + cosA * 0.787 - sinA * 0.213;
    const a01 = 0.715 - cosA * 0.715 - sinA * 0.715;
    const a02 = 0.072 - cosA * 0.072 + sinA * 0.928;
    const a10 = 0.213 - cosA * 0.213 + sinA * 0.143;
    const a11 = 0.715 + cosA * 0.285 + sinA * 0.140;
    const a12 = 0.072 - cosA * 0.072 - sinA * 0.283;
    const a20 = 0.213 - cosA * 0.213 - sinA * 0.787;
    const a21 = 0.715 - cosA * 0.715 + sinA * 0.715;
    const a22 = 0.072 + cosA * 0.928 + sinA * 0.072;
    const w = canvas.width;
    const h = canvas.height;
    const imageData = ctx.getImageData(0, 0, w, h);
    const d = imageData.data;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      d[i]     = Math.max(0, Math.min(255, a00 * r + a01 * g + a02 * b));
      d[i + 1] = Math.max(0, Math.min(255, a10 * r + a11 * g + a12 * b));
      d[i + 2] = Math.max(0, Math.min(255, a20 * r + a21 * g + a22 * b));
    }
    ctx.putImageData(imageData, 0, 0);
  },
};

export const contrastRotateEffect: GlitchEffect = {
  id: "contrastRotate",
  label: "Contrast Rotate",
  order: "post",
  // Oscillates contrast between minContrast and maxContrast — same cosine
  // timing as Hue Rotate → seamless at start/end of every loop.
  defaultParams: { minContrast: 0.3, maxContrast: 2.5, cycles: 1 },
  paramMeta: {
    minContrast: { label: "Min Contrast",  min: 0,   max: 2, step: 0.05 },
    maxContrast: { label: "Max Contrast",  min: 0.5, max: 4, step: 0.05 },
    cycles:      { label: "Cycles / loop", min: 1,   max: 8, step: 1    },
  },
  apply(ctx, canvas, phase, params) {
    const minC   = params.minContrast ?? 0.3;
    const maxC   = params.maxContrast ?? 2.5;
    const cycles = Math.round(params.cycles ?? 1);
    const t = (1 - Math.cos(phase * 2 * Math.PI * cycles)) / 2;
    const contrast = minC + (maxC - minC) * t;
    if (Math.abs(contrast - 1) < 0.001) return;

    // Fast path: GPU-accelerated ctx.filter with canvas self-draw
    if (ctxFilterSupported()) {
      ctx.filter = `contrast(${contrast})`;
      ctx.drawImage(canvas, 0, 0);
      ctx.filter = "none";
      return;
    }

    // Pixel fallback (older Safari)
    const w = canvas.width;
    const h = canvas.height;
    const imageData = ctx.getImageData(0, 0, w, h);
    const d = imageData.data;
    const intercept = 128 * (1 - contrast);
    for (let i = 0; i < d.length; i += 4) {
      d[i]     = Math.max(0, Math.min(255, d[i]     * contrast + intercept));
      d[i + 1] = Math.max(0, Math.min(255, d[i + 1] * contrast + intercept));
      d[i + 2] = Math.max(0, Math.min(255, d[i + 2] * contrast + intercept));
    }
    ctx.putImageData(imageData, 0, 0);
  },
};

// ─── Post-draw effects ────────────────────────────────────────────────────────

export const motionTrailEffect: GlitchEffect = {
  id: "motionTrail",
  label: "Motion Trail",
  order: "post",
  defaultParams: { opacity: 0.6 },
  paramMeta: {
    opacity: { label: "Trail Opacity", min: 0.05, max: 0.95, step: 0.01 },
  },
  apply(ctx, canvas, _phase, params, _source, extras) {
    // trailCanvas = previous complete frame (updated at END of last cycle)
    const tc = extras.trailCanvas;
    if (!tc || tc.width === 0) return;
    ctx.save();
    ctx.globalAlpha = params.opacity ?? 0.3;
    // source-over: blends trail ON TOP of current frame to create ghostly smear
    ctx.globalCompositeOperation = "source-over";
    ctx.drawImage(tc, 0, 0, canvas.width, canvas.height);
    ctx.restore();
  },
};

export const flashEffect: GlitchEffect = {
  id: "flash",
  label: "Flash",
  order: "post",
  defaultParams: { interval: 2 },
  paramMeta: {
    interval: { label: "Interval (s)", min: 0.5, max: 5, step: 0.1 },
  },
  apply(ctx, canvas, _phase, params, source, extras) {
    if (!source) return;
    const interval = params.interval ?? 2;
    const flashFrames = 2;
    // Use loop-relative frame index so flashes fire at the same loop position each cycle
    const loopFrames = Math.round(extras.loopDuration * 30);
    const frameN = Math.floor(extras.rawPhase * loopFrames);
    const intervalFrames = Math.max(1, Math.round(interval * 30));
    if (frameN % intervalFrames < flashFrames) {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      const scale = Math.min(w / source.width, h / source.height);
      const sw = source.width * scale;
      const sh = source.height * scale;
      ctx.drawImage(source, (w - sw) / 2, (h - sh) / 2, sw, sh);
    }
  },
};

export const rgbSplitEffect: GlitchEffect = {
  id: "rgbSplit",
  label: "RGB Split",
  order: "post",
  defaultParams: { offsetX: 8, offsetY: 3 },
  paramMeta: {
    offsetX: { label: "Offset X (px)", min: 1, max: 30, step: 1 },
    offsetY: { label: "Offset Y (px)", min: 0, max: 20, step: 1 },
  },
  apply(ctx, canvas, _phase, params, _source, extras) {
    // Read from midCanvas (current frame just after main draw, before post-effects)
    const mc = extras.midCanvas;
    const sc = extras.scratchCanvas;
    if (!mc || !sc || mc.width === 0) return;

    const { offsetX = 8, offsetY = 3 } = params;
    const w = canvas.width;
    const h = canvas.height;
    const sCtx = sc.getContext("2d");
    if (!sCtx) return;

    // Ensure scratch is the right size
    if (sc.width !== w || sc.height !== h) { sc.width = w; sc.height = h; }

    // Proper channel isolation using multiply composite:
    // Multiply source by pure R/G/B → isolates that channel only.
    // Then screen-composite the three offset channel images together.
    ctx.clearRect(0, 0, w, h);

    const channels: [string, number, number][] = [
      ["rgb(255,0,0)", -offsetX, -offsetY],
      ["rgb(0,255,0)", 0,        0],
      ["rgb(0,0,255)",  offsetX,  offsetY],
    ];

    for (const [color, dx, dy] of channels) {
      // Build isolated channel on scratch canvas
      sCtx.clearRect(0, 0, w, h);
      sCtx.globalCompositeOperation = "source-over";
      sCtx.drawImage(mc, 0, 0, w, h);
      // Multiply by channel colour → zeroes out the other two channels
      sCtx.globalCompositeOperation = "multiply";
      sCtx.fillStyle = color;
      sCtx.fillRect(0, 0, w, h);

      // Screen-composite the isolated channel onto the main canvas at its offset
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      ctx.drawImage(sc, dx, dy, w, h);
      ctx.restore();
    }
  },
};

export const scanLinesEffect: GlitchEffect = {
  id: "scanLines",
  label: "Scan Lines",
  order: "post",
  defaultParams: { spacing: 3, opacity: 0.25 },
  paramMeta: {
    spacing: { label: "Spacing (px)", min: 1, max: 8, step: 1 },
    opacity: { label: "Opacity", min: 0.05, max: 0.6, step: 0.01 },
  },
  apply(ctx, canvas, _phase, params) {
    const { spacing = 3, opacity = 0.25 } = params;
    const w = canvas.width;
    const h = canvas.height;

    // Pre-built 1×(2*spacing) repeating canvas: top half dark, bottom half clear
    const patCanvas = getScanPatternCanvas(spacing, opacity);
    const pattern = ctx.createPattern(patCanvas, "repeat");
    if (!pattern) return;

    ctx.save();
    ctx.fillStyle = pattern;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  },
};

export const vignettePulseEffect: GlitchEffect = {
  id: "vignettePulse",
  label: "Vignette Pulse",
  order: "post",
  defaultParams: { strength: 0.6, pulseAmount: 0.2 },
  paramMeta: {
    strength: { label: "Strength", min: 0, max: 1, step: 0.01 },
    pulseAmount: { label: "Pulse Amount", min: 0, max: 0.4, step: 0.01 },
  },
  apply(ctx, canvas, phase, params) {
    const { strength = 0.6, pulseAmount = 0.2 } = params;
    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const pulse = Math.sin(phase * Math.PI * 2) * pulseAmount;
    const innerStop = Math.max(0, 0.35 - pulse);
    const outerStop = Math.min(1, 0.85 + pulse * 0.3);
    const radius = Math.max(w, h) * 0.75;
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    grad.addColorStop(innerStop, "rgba(0,0,0,0)");
    grad.addColorStop(outerStop, `rgba(0,0,0,${strength})`);
    ctx.save();
    ctx.fillStyle = grad;
    ctx.globalCompositeOperation = "source-over";
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  },
};

export const stutterEffect: GlitchEffect = {
  id: "stutter",
  label: "Stutter",
  order: "post",
  // probability: per-second chance of triggering a stutter hold (÷60 applied in render loop)
  defaultParams: { probability: 0.6, maxFrames: 12 },
  paramMeta: {
    probability: { label: "Probability (per sec)", min: 0, max: 2, step: 0.05 },
    maxFrames: { label: "Max Hold Frames", min: 1, max: 30, step: 1 },
  },
  // Stutter is handled specially in the main render loop (skip-draw logic).
  apply() {},
};

export const glitchRegistry: GlitchEffect[] = [
  vibrateEffect,
  hueRotateEffect,
  contrastRotateEffect,
  motionTrailEffect,
  flashEffect,
  rgbSplitEffect,
  scanLinesEffect,
  vignettePulseEffect,
  stutterEffect,
];
