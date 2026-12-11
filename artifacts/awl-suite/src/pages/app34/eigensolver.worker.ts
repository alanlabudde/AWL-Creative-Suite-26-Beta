type WallMode = 'bright' | 'dark' | 'midtone';
type ColorMode = 'chladni' | 'source' | 'spectral' | 'rgb';

interface SolveMsg {
  type: 'SOLVE';
  r: Float32Array; g: Float32Array; b: Float32Array;
  w: number; h: number;
  k2: number; delta: number; iterations: number;
  wallMode: WallMode; wallThreshold: number;
  midtoneLow: number; midtoneHigh: number;
  colorMode: ColorMode;
}

function buildLum(r: Float32Array, g: Float32Array, b: Float32Array): Float32Array {
  const n = r.length;
  const lum = new Float32Array(n);
  for (let i = 0; i < n; i++) lum[i] = 0.299 * r[i] + 0.587 * g[i] + 0.114 * b[i];
  return lum;
}

function buildStiffness(
  lum: Float32Array, wallMode: WallMode,
  threshold: number, midLow: number, midHigh: number,
): Float32Array {
  const s = new Float32Array(lum.length);
  for (let i = 0; i < lum.length; i++) {
    const l = lum[i];
    if (wallMode === 'bright')      s[i] = l > threshold ? 0 : 1;
    else if (wallMode === 'dark')   s[i] = l < threshold ? 0 : 1;
    else                            s[i] = (l >= midLow && l <= midHigh) ? 0 : 1;
  }
  return s;
}

function solveChannel(
  stiffness: Float32Array, W: number, H: number,
  k2: number, iterations: number,
  onProgress: (f: number) => void,
): Float32Array {
  const n = W * H;
  const pressure = new Float32Array(n);
  const next     = new Float32Array(n);
  const every = Math.max(1, Math.floor(iterations / 10));

  for (let i = 0; i < n; i++)
    pressure[i] = stiffness[i] > 0 ? (Math.random() - 0.5) * 0.1 : 0;

  for (let iter = 0; iter < iterations; iter++) {
    let maxVal = 1e-8;

    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const idx = y * W + x;
        if (stiffness[idx] === 0) { next[idx] = 0; continue; }

        const up    = ((y - 1 + H) % H) * W + x;
        const down  = ((y + 1)     % H) * W + x;
        const left  = y * W + ((x - 1 + W) % W);
        const right = y * W + ((x + 1)     % W);

        const avg = (pressure[up] + pressure[down] + pressure[left] + pressure[right]) * 0.25;
        const v   = pressure[idx] + 0.1 * ((avg - pressure[idx]) + k2 * stiffness[idx] * pressure[idx]);
        next[idx] = v;
        const abs = v < 0 ? -v : v;
        if (abs > maxVal) maxVal = abs;
      }
    }

    const inv = 1 / maxVal;
    for (let i = 0; i < n; i++) pressure[i] = next[i] * inv;

    if (iter % every === 0) onProgress(iter / iterations);
  }

  // Final [0,1] rescale over non-wall pixels
  let mn = Infinity, mx = -Infinity;
  for (let i = 0; i < n; i++) {
    if (stiffness[i] > 0) {
      if (pressure[i] < mn) mn = pressure[i];
      if (pressure[i] > mx) mx = pressure[i];
    }
  }
  const rng = (mx - mn) || 1;
  const result = new Float32Array(n);
  for (let i = 0; i < n; i++)
    result[i] = stiffness[i] > 0 ? (pressure[i] - mn) / rng : 0;
  return result;
}

(self as unknown as Worker).onmessage = (e: MessageEvent) => {
  const msg = e.data as SolveMsg;
  if (msg.type !== 'SOLVE') return;

  const { r, g, b, w, h, k2, delta, iterations, wallMode, wallThreshold, midtoneLow, midtoneHigh, colorMode } = msg;
  const post = (pct: number) => (self as unknown as Worker).postMessage({ type: 'PROGRESS', percent: Math.round(pct * 100) });

  let outR: Float32Array, outG: Float32Array, outB: Float32Array;

  if (colorMode === 'chladni' || colorMode === 'source') {
    const stiffness = buildStiffness(buildLum(r, g, b), wallMode, wallThreshold, midtoneLow, midtoneHigh);
    const p = solveChannel(stiffness, w, h, k2, iterations, f => post(f));
    outR = p; outG = new Float32Array(p); outB = new Float32Array(p);
    post(1);
  } else if (colorMode === 'spectral') {
    const stiffness = buildStiffness(buildLum(r, g, b), wallMode, wallThreshold, midtoneLow, midtoneHigh);
    outR = solveChannel(stiffness, w, h, k2,             iterations, f => post(f * 0.33));
    outG = solveChannel(stiffness, w, h, k2 + delta,     iterations, f => post(0.33 + f * 0.33));
    outB = solveChannel(stiffness, w, h, k2 + 2 * delta, iterations, f => post(0.66 + f * 0.34));
    post(1);
  } else {
    const sR = buildStiffness(r, wallMode, wallThreshold, midtoneLow, midtoneHigh);
    const sG = buildStiffness(g, wallMode, wallThreshold, midtoneLow, midtoneHigh);
    const sB = buildStiffness(b, wallMode, wallThreshold, midtoneLow, midtoneHigh);
    outR = solveChannel(sR, w, h, k2, iterations, f => post(f * 0.33));
    outG = solveChannel(sG, w, h, k2, iterations, f => post(0.33 + f * 0.33));
    outB = solveChannel(sB, w, h, k2, iterations, f => post(0.66 + f * 0.34));
    post(1);
  }

  (self as unknown as Worker).postMessage(
    { type: 'RESULT', r: outR, g: outG, b: outB },
    [outR.buffer, outG.buffer, outB.buffer],
  );
};
