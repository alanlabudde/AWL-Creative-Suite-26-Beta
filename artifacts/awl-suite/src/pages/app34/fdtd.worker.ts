type WallMode  = 'bright' | 'dark' | 'midtone';
type ColorMode = 'chladni' | 'source' | 'spectral' | 'rgb' | 'ripple' | 'schlieren';
type SourceMode = 'center' | 'edge';

interface FDTDMsg {
  type: 'SOLVE';
  r: Float32Array; g: Float32Array; b: Float32Array;
  w: number; h: number;
  omega: number;
  steps: number;
  toroidal: boolean;
  phaseShift: number;
  sourceMode: SourceMode;
  posterize: boolean;
  posterizeLevels: number;
  wallMode: WallMode; wallThreshold: number;
  midtoneLow: number; midtoneHigh: number;
  colorMode: ColorMode;
  delta: number;
}

function buildLum(r: Float32Array, g: Float32Array, b: Float32Array): Float32Array {
  const lum = new Float32Array(r.length);
  for (let i = 0; i < r.length; i++) lum[i] = 0.299 * r[i] + 0.587 * g[i] + 0.114 * b[i];
  return lum;
}

function buildStiffness(
  lum: Float32Array, wallMode: WallMode,
  threshold: number, midLow: number, midHigh: number,
): Float32Array {
  const s = new Float32Array(lum.length);
  for (let i = 0; i < lum.length; i++) {
    const l = lum[i];
    if (wallMode === 'bright')    s[i] = l > threshold ? 0 : 1;
    else if (wallMode === 'dark') s[i] = l < threshold ? 0 : 1;
    else                          s[i] = (l >= midLow && l <= midHigh) ? 0 : 1;
  }
  return s;
}

// Find open pixels that border at least one wall — used as edge sources.
function findEdgePixels(stiffness: Float32Array, W: number, H: number): number[] {
  const edges: number[] = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = y * W + x;
      if (stiffness[idx] === 0) continue; // it's a wall
      if ((y > 0   && stiffness[(y - 1) * W + x] === 0) ||
          (y < H-1 && stiffness[(y + 1) * W + x] === 0) ||
          (x > 0   && stiffness[y * W + (x - 1)] === 0) ||
          (x < W-1 && stiffness[y * W + (x + 1)] === 0)) {
        edges.push(idx);
      }
    }
  }
  return edges;
}

// Find a non-wall pixel near the center for a single center source.
function findCenter(stiffness: Float32Array, W: number, H: number): number {
  const cx = Math.floor(W / 2), cy = Math.floor(H / 2);
  const ci = cy * W + cx;
  if (stiffness[ci] > 0) return ci;
  for (let r = 1; r < Math.max(W, H); r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
        const nx = cx + dx, ny = cy + dy;
        if (nx >= 0 && nx < W && ny >= 0 && ny < H) {
          const ni = ny * W + nx;
          if (stiffness[ni] > 0) return ni;
        }
      }
    }
  }
  return ci;
}

interface FDTDResult { amp: Float32Array; snap: Float32Array; }

// srcPixels: indices of source pixels. srcAmp: injection amplitude per pixel per step.
function runFDTD(
  stiffness: Float32Array,
  W: number, H: number,
  omega: number, steps: number,
  toroidal: boolean,
  srcPixels: number[],
  srcAmp: number,
  phaseShift: number,
  onProgress: (f: number) => void,
): FDTDResult {
  const n = W * H;
  let psi     = new Float32Array(n);
  let prevPsi = new Float32Array(n);
  let nextPsi = new Float32Array(n);
  const amp   = new Float32Array(n);
  const S2    = 0.25;
  const warmup      = Math.floor(steps * 0.5);
  const reportEvery = Math.max(1, Math.floor(steps / 10));

  for (let t = 0; t < steps; t++) {
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const idx = y * W + x;
        if (stiffness[idx] === 0) { nextPsi[idx] = 0; continue; }

        let pUp: number, pDown: number, pLeft: number, pRight: number;
        if (toroidal) {
          pUp    = psi[((y - 1 + H) % H) * W + x];
          pDown  = psi[((y + 1)     % H) * W + x];
          pLeft  = psi[y * W + ((x - 1 + W) % W)];
          pRight = psi[y * W + ((x + 1)     % W)];
        } else {
          pUp    = y > 0     ? psi[(y - 1) * W + x] : 0;
          pDown  = y < H - 1 ? psi[(y + 1) * W + x] : 0;
          pLeft  = x > 0     ? psi[y * W + (x - 1)] : 0;
          pRight = x < W - 1 ? psi[y * W + (x + 1)] : 0;
        }

        const lap = pUp + pDown + pLeft + pRight - 4 * psi[idx];
        nextPsi[idx] = 2 * psi[idx] - prevPsi[idx] + S2 * lap;
      }
    }

    // Inject all source pixels
    const drive = Math.sin(omega * t + phaseShift) * srcAmp;
    for (let si = 0; si < srcPixels.length; si++) {
      nextPsi[srcPixels[si]] += drive;
    }

    const tmp = prevPsi; prevPsi = psi; psi = nextPsi; nextPsi = tmp;

    if (t >= warmup) {
      for (let i = 0; i < n; i++) {
        const v = psi[i];
        amp[i] += v < 0 ? -v : v;
      }
    }

    if (t % reportEvery === 0) onProgress(t / steps);
  }

  // Normalise amplitude
  let maxA = 1e-8;
  for (let i = 0; i < n; i++) if (amp[i] > maxA) maxA = amp[i];
  for (let i = 0; i < n; i++) amp[i] /= maxA;

  // Normalise snapshot (psi at final step) using RMS to avoid source-point clipping
  let sumSq = 0, cnt = 0;
  for (let i = 0; i < n; i++) { if (stiffness[i] > 0) { sumSq += psi[i] * psi[i]; cnt++; } }
  const rms = cnt > 0 ? Math.sqrt(sumSq / cnt) : 1;
  const snapMax = Math.max(rms * 3, 1e-8);
  const snap = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    snap[i] = stiffness[i] > 0
      ? Math.max(0, Math.min(1, psi[i] / snapMax * 0.5 + 0.5))
      : 0.5;
  }

  return { amp, snap };
}

// Posterize: split luminance into `levels` bands, run a separate FDTD per band.
// Each band uses a ω scaled by the band index so lower tones get longer wavelengths.
function runPosterize(
  lum: Float32Array, r: Float32Array, g: Float32Array, b: Float32Array,
  W: number, H: number,
  omegaBase: number, steps: number,
  toroidal: boolean, sourceMode: SourceMode,
  levels: number, colorMode: ColorMode,
  wallMode: WallMode, wallThreshold: number, midLow: number, midHigh: number,
  phaseShift: number,
  onProgress: (f: number) => void,
): { outR: Float32Array; outG: Float32Array; outB: Float32Array } {
  const n = W * H;
  const outR = new Float32Array(n);
  const outG = new Float32Array(n);
  const outB = new Float32Array(n);

  // Which channel array to use for stiffness per level (rgb mode uses per-channel, otherwise lum)
  const useRGB = colorMode === 'rgb';
  const channels: [Float32Array, Float32Array, Float32Array] = useRGB ? [r, g, b] : [lum, lum, lum];

  for (let lv = 0; lv < levels; lv++) {
    const lo = lv / levels;
    const hi = (lv + 1) / levels;

    // Build a stiffness mask: open only for pixels whose luminance falls in [lo, hi)
    const levelStiffness = new Float32Array(n);
    let hasPixels = false;
    for (let i = 0; i < n; i++) {
      if (lum[i] >= lo && lum[i] < hi) { levelStiffness[i] = 1; hasPixels = true; }
    }
    // Last level catches == 1.0 exactly
    if (lv === levels - 1) {
      for (let i = 0; i < n; i++) {
        if (lum[i] >= lo && lum[i] <= 1.0) { levelStiffness[i] = 1; hasPixels = true; }
      }
    }
    if (!hasPixels) { onProgress((lv + 1) / levels); continue; }

    // ω increases with level: darker zones → lower frequency (simpler pattern)
    const levelOmega = omegaBase * (0.5 + lv * (1.5 / Math.max(1, levels - 1)));

    const srcPixels = sourceMode === 'edge'
      ? findEdgePixels(levelStiffness, W, H)
      : [findCenter(levelStiffness, W, H)];
    if (srcPixels.length === 0) { onProgress((lv + 1) / levels); continue; }
    const srcAmp = 1 / Math.sqrt(srcPixels.length);

    const { amp, snap } = runFDTD(
      levelStiffness, W, H,
      levelOmega, steps, toroidal,
      srcPixels, srcAmp, phaseShift,
      f => onProgress((lv + f) / levels),
    );

    const isSnapshot = colorMode === 'ripple' || colorMode === 'schlieren';
    const data = isSnapshot ? snap : amp;

    for (let i = 0; i < n; i++) {
      if (levelStiffness[i] > 0) {
        outR[i] = data[i];
        outG[i] = data[i];
        outB[i] = data[i];
      }
    }
  }

  onProgress(1);
  return { outR, outG, outB };
}

// ─── message handler ────────────────────────────────────────────────────────

(self as unknown as Worker).onmessage = (e: MessageEvent) => {
  const msg = e.data as FDTDMsg;
  if (msg.type !== 'SOLVE') return;

  const {
    r, g, b, w, h, omega, steps, toroidal,
    phaseShift = 0,
    sourceMode, posterize, posterizeLevels,
    wallMode, wallThreshold, midtoneLow, midtoneHigh,
    colorMode, delta,
  } = msg;

  const post = (pct: number) =>
    (self as unknown as Worker).postMessage({ type: 'PROGRESS', percent: Math.round(pct * 100) });

  let outR: Float32Array, outG: Float32Array, outB: Float32Array;
  const lum = buildLum(r, g, b);

  // ── Posterize path ────────────────────────────────────────────────────────
  if (posterize) {
    const levels = Math.max(2, Math.min(8, posterizeLevels || 4));
    const { outR: pR, outG: pG, outB: pB } = runPosterize(
      lum, r, g, b, w, h,
      omega, steps, toroidal, sourceMode,
      levels, colorMode,
      wallMode, wallThreshold, midtoneLow, midtoneHigh,
      phaseShift,
      post,
    );
    outR = pR; outG = pG; outB = pB;

  // ── Single-run paths ──────────────────────────────────────────────────────
  } else {
    const stiffness = buildStiffness(lum, wallMode, wallThreshold, midtoneLow, midtoneHigh);

    const srcPixels = sourceMode === 'edge'
      ? findEdgePixels(stiffness, w, h)
      : [findCenter(stiffness, w, h)];
    const srcAmp = 1 / Math.sqrt(Math.max(1, srcPixels.length));

    if (colorMode === 'ripple' || colorMode === 'schlieren' || colorMode === 'chladni' || colorMode === 'source') {
      const isSnapshot = colorMode === 'ripple' || colorMode === 'schlieren';
      const { amp, snap } = runFDTD(stiffness, w, h, omega, steps, toroidal, srcPixels, srcAmp, phaseShift, post);
      const data = isSnapshot ? snap : amp;
      outR = data; outG = new Float32Array(data); outB = new Float32Array(data);
      post(1);

    } else if (colorMode === 'spectral') {
      const sp0 = findCenter(stiffness, w, h);
      const srcC = [sp0]; const ampC = 1;
      outR = runFDTD(stiffness, w, h, omega,             steps, toroidal, srcPixels, srcAmp, phaseShift, f => post(f * 0.33)).amp;
      outG = runFDTD(stiffness, w, h, omega + delta,     steps, toroidal, srcPixels, srcAmp, phaseShift, f => post(0.33 + f * 0.33)).amp;
      outB = runFDTD(stiffness, w, h, omega + 2 * delta, steps, toroidal, srcPixels, srcAmp, phaseShift, f => post(0.66 + f * 0.34)).amp;
      post(1);

    } else {
      // rgb — separate stiffness per channel
      const sR = buildStiffness(r, wallMode, wallThreshold, midtoneLow, midtoneHigh);
      const sG = buildStiffness(g, wallMode, wallThreshold, midtoneLow, midtoneHigh);
      const sB = buildStiffness(b, wallMode, wallThreshold, midtoneLow, midtoneHigh);
      const spR = sourceMode === 'edge' ? findEdgePixels(sR, w, h) : [findCenter(sR, w, h)];
      const spG = sourceMode === 'edge' ? findEdgePixels(sG, w, h) : [findCenter(sG, w, h)];
      const spB = sourceMode === 'edge' ? findEdgePixels(sB, w, h) : [findCenter(sB, w, h)];
      outR = runFDTD(sR, w, h, omega, steps, toroidal, spR, 1/Math.sqrt(Math.max(1,spR.length)), phaseShift, f => post(f*0.33)).amp;
      outG = runFDTD(sG, w, h, omega, steps, toroidal, spG, 1/Math.sqrt(Math.max(1,spG.length)), phaseShift, f => post(0.33+f*0.33)).amp;
      outB = runFDTD(sB, w, h, omega, steps, toroidal, spB, 1/Math.sqrt(Math.max(1,spB.length)), phaseShift, f => post(0.66+f*0.34)).amp;
      post(1);
    }
  }

  (self as unknown as Worker).postMessage(
    { type: 'RESULT', r: outR!, g: outG!, b: outB! },
    [outR!.buffer, outG!.buffer, outB!.buffer],
  );
};
