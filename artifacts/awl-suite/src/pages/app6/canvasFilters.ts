// Standalone canvas image-processing filters — pure functions with no React dependencies.
// All refs and canvas access are resolved by the thin useCallback wrappers in app-6.tsx.
import { boxBlurToroidal } from './stampUtils';

export function simplexNoise(x: number, y: number): number {
  const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return n - Math.floor(n);
}

export function applyNoiseToImageData(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  basePixelSize: number,
  noiseThreshold: number,
  clumpingIntensity: number,
  opacity: number,
  freqVariation: number,
  coordinateScale: number = 1
): void {
  // Apply pixelated noise with optional clumping
  for (let i = 0; i < data.length; i += 4) {
    const pixelIdx = i / 4;
    const pixelX = pixelIdx % w;
    const pixelY = Math.floor(pixelIdx / w);

    let shouldApplyNoise = Math.random() < noiseThreshold;
    if (clumpingIntensity > 0) {
      const clumpNoise = simplexNoise(
        pixelX * 0.01 * (1 + clumpingIntensity) / coordinateScale,
        pixelY * 0.01 * (1 + clumpingIntensity) / coordinateScale
      );
      const clumpThreshold = clumpingIntensity * 0.5 + 0.25;
      shouldApplyNoise = clumpNoise > (1 - noiseThreshold) && clumpNoise > clumpThreshold;
    }

    if (shouldApplyNoise) {
      const noise = Math.random() > 0.5 ? 255 : 0;
      data[i]     = Math.round(Math.max(0, Math.min(255, data[i]     + (noise - 128) * opacity)));
      data[i + 1] = Math.round(Math.max(0, Math.min(255, data[i + 1] + (noise - 128) * opacity)));
      data[i + 2] = Math.round(Math.max(0, Math.min(255, data[i + 2] + (noise - 128) * opacity)));
    }
  }

  // Apply pixelation / frequency-variation effect
  if (basePixelSize > 1 || freqVariation > 0) {
    const tempData = new Uint8ClampedArray(data);
    const freqVar = freqVariation / 100;

    for (let y = 0; y < h; y += basePixelSize) {
      for (let x = 0; x < w; x += basePixelSize) {
        let pixelSize = basePixelSize;
        if (freqVar > 0) {
          const varNoise = simplexNoise(x * 0.02, y * 0.02);
          const sizeMultiplier = 1 + (varNoise - 0.5) * freqVar;
          pixelSize = Math.max(1, Math.round(basePixelSize * sizeMultiplier));
        }

        let r = 0, g = 0, b = 0, a = 0, count = 0;
        for (let py = 0; py < pixelSize && y + py < h; py++) {
          for (let px = 0; px < pixelSize && x + px < w; px++) {
            const idx = ((y + py) * w + (x + px)) * 4;
            r += tempData[idx]; g += tempData[idx + 1];
            b += tempData[idx + 2]; a += tempData[idx + 3];
            count++;
          }
        }

        if (count > 0) {
          const avgR = r / count, avgG = g / count, avgB = b / count, avgA = a / count;
          for (let py = 0; py < pixelSize && y + py < h; py++) {
            for (let px = 0; px < pixelSize && x + px < w; px++) {
              const idx = ((y + py) * w + (x + px)) * 4;
              data[idx] = avgR; data[idx + 1] = avgG;
              data[idx + 2] = avgB; data[idx + 3] = avgA;
            }
          }
        }
      }
    }
  }
}

export function applyBlurToImageData(data: Uint8ClampedArray, w: number, h: number): void {
  const src = new Uint8ClampedArray(data);
  const r = 2; // 5×5 box blur
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let rv = 0, gv = 0, bv = 0, av = 0, cnt = 0;
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          const ny = y + dy, nx = x + dx;
          if (ny >= 0 && ny < h && nx >= 0 && nx < w) {
            const idx = (ny * w + nx) * 4;
            rv += src[idx]; gv += src[idx + 1]; bv += src[idx + 2]; av += src[idx + 3];
            cnt++;
          }
        }
      }
      const idx = (y * w + x) * 4;
      data[idx] = rv / cnt; data[idx + 1] = gv / cnt;
      data[idx + 2] = bv / cnt; data[idx + 3] = av / cnt;
    }
  }
}

export function applyInvertToImageData(data: Uint8ClampedArray): void {
  for (let i = 0; i < data.length; i += 4) {
    data[i]     = 255 - data[i];
    data[i + 1] = 255 - data[i + 1];
    data[i + 2] = 255 - data[i + 2];
    // alpha unchanged
  }
}

export function applyContrastToImageData(data: Uint8ClampedArray, strength: number, midpoint: number): void {
  const midNorm = midpoint / 255;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] / 255, g = data[i + 1] / 255, b = data[i + 2] / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const l = (max + min) / 2;
    const t = strength * (l - midNorm);
    const lNew = 1 / (1 + Math.exp(-t));

    if (max === min) {
      const v = Math.round(lNew * 255);
      data[i] = v; data[i + 1] = v; data[i + 2] = v;
    } else {
      const delta = max - min;
      const s = delta / (l > 0.5 ? 2 - max - min : max + min);
      let h: number;
      if (max === r)      h = ((g - b) / delta + 6) % 6;
      else if (max === g) h = (b - r) / delta + 2;
      else                h = (r - g) / delta + 4;
      h /= 6;

      const c  = (1 - Math.abs(2 * lNew - 1)) * s;
      const x  = c * (1 - Math.abs((h * 6) % 2 - 1));
      const m0 = lNew - c / 2;
      let r2 = 0, g2 = 0, b2 = 0;
      const h6 = h * 6;
      if      (h6 < 1) { r2 = c; g2 = x; }
      else if (h6 < 2) { r2 = x; g2 = c; }
      else if (h6 < 3) { g2 = c; b2 = x; }
      else if (h6 < 4) { g2 = x; b2 = c; }
      else if (h6 < 5) { r2 = x; b2 = c; }
      else              { r2 = c; b2 = x; }
      data[i]     = Math.round((r2 + m0) * 255);
      data[i + 1] = Math.round((g2 + m0) * 255);
      data[i + 2] = Math.round((b2 + m0) * 255);
    }
  }
}

// Selective blur — tonal zone isolation with feathered boundaries
export function applySelectiveBlurToImageData(
  data: Uint8ClampedArray,
  w: number, h: number,
  tolerance: number,
  shadowStr: number,
  midStr: number,
  highlightStr: number,
  radius: number,
  sharp: boolean,
  glow: boolean
): void {
  const FEATHER = 20;
  const blurred = boxBlurToroidal(data, w, h, radius);
  const shadowCeil = tolerance;
  const shadowFade = tolerance + FEATHER;
  const highFloor  = 255 - tolerance;
  const highFade   = 255 - tolerance - FEATHER;
  const sStr = shadowStr    / 100;
  const mStr = midStr       / 100;
  const hStr = highlightStr / 100;

  for (let i = 0; i < data.length; i += 4) {
    const R = data[i], G = data[i + 1], B = data[i + 2];
    const bR = blurred[i], bG = blurred[i + 1], bB = blurred[i + 2];
    const L = glow
      ? 0.299 * bR + 0.587 * bG + 0.114 * bB
      : 0.299 * R  + 0.587 * G  + 0.114 * B;

    let Ws: number;
    if      (L <= shadowCeil) Ws = 1;
    else if (L <= shadowFade) Ws = (shadowFade - L) / FEATHER;
    else                      Ws = 0;

    let Wh: number;
    if      (L >= highFloor) Wh = 1;
    else if (L >= highFade)  Wh = (L - highFade) / FEATHER;
    else                     Wh = 0;

    const Wm = Math.max(0, 1 - Ws - Wh);
    const blend = Math.min(1, Ws * sStr + Wm * mStr + Wh * hStr);

    if (sharp) {
      data[i]     = Math.max(0, Math.min(255, Math.round(R + (R - bR) * blend)));
      data[i + 1] = Math.max(0, Math.min(255, Math.round(G + (G - bG) * blend)));
      data[i + 2] = Math.max(0, Math.min(255, Math.round(B + (B - bB) * blend)));
    } else {
      data[i]     = Math.round(R + (bR - R) * blend);
      data[i + 1] = Math.round(G + (bG - G) * blend);
      data[i + 2] = Math.round(B + (bB - B) * blend);
    }
  }
}

const PHI = 1.6180339887498948;

// Canvas Texture — interlaced golden-ratio noise + woven fiber + φ-spaced speckles.
// Two interleaved bands, each with its own GR noise pattern. Band boundary shape
// is sine / square / zigzag, rotatable to any angle.
export function applyInterlaceTextureToImageData(
  data: Uint8ClampedArray,
  w: number, h: number,
  waveShape: 'sine' | 'square' | 'zigzag',
  stripeWidthPx: number,  // 1-200: stripe width in pixels (direct)
  waveFreq: number,       // 1-20: boundary wave oscillations across canvas
  waveAmplitude: number,  // 0-100: boundary waviness
  angle: number,          // 0-360 degrees
  fiberFreq: number,      // 1-50: canvas fiber cycles
  fiberStrength: number,  // 0-100
  phiScale: number,       // 0.1-3.0: GR noise spatial scale
  phiDensity: number,     // 0-100: GR noise intensity
  whiteSpeckles: number,  // 0-100: φ-grid white speckle density
  blackSpeckles: number,  // 0-100: φ-grid black speckle density
  speckleSize: number,    // 1-8: speckle radius px
  bandContrast: number,   // 0-100: DC brightness offset between band A (+) and band B (-)
  opacity: number,        // 0-100
): void {
  const rad    = (angle * Math.PI) / 180;
  const cosA   = Math.cos(rad);
  const sinA   = Math.sin(rad);

  const maxDim = Math.max(w, h);
  const stripeWidth  = Math.max(1, stripeWidthPx);
  const ampPx        = (waveAmplitude / 100) * stripeWidth * 0.8;
  const waveLongFreq = (2 * Math.PI * waveFreq) / maxDim;
  const fiberScale   = (fiberFreq * Math.PI * 2) / maxDim;
  const fStr  = fiberStrength / 100;
  const phiDen = phiDensity / 100;
  const wSpeck = whiteSpeckles / 100;
  const bSpeck = blackSpeckles / 100;
  const opc   = opacity / 100;

  // φ-spaced speckle grid cell size
  const speckGrid = PHI * speckleSize * 3.5;
  const speckR2   = speckleSize * speckleSize;

  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      const i    = (py * w + px) * 4;
      const origR = data[i], origG = data[i + 1], origB = data[i + 2];

      // Rotate coordinates so stripes run at `angle`
      const rx = px * cosA + py * sinA;
      const ry = -px * sinA + py * cosA;

      // Wave boundary offset along the cross-stripe axis
      let waveOffset: number;
      const waveArg = rx * waveLongFreq;
      if (waveShape === 'sine') {
        waveOffset = Math.sin(waveArg) * ampPx;
      } else if (waveShape === 'square') {
        waveOffset = (Math.sin(waveArg) >= 0 ? 1 : -1) * ampPx;
      } else { // zigzag
        const t = ((waveArg / (Math.PI * 2)) % 1 + 1) % 1;
        waveOffset = (t < 0.5 ? t * 2 : 2 - t * 2) * ampPx * 2 - ampPx;
      }

      // Band index: even = A, odd = B
      const modRy   = ry + waveOffset;
      const stripeIdx = Math.floor(modRy / stripeWidth);
      const bandA   = ((stripeIdx % 2) + 2) % 2 === 0;

      // GR noise — distinct formula per band
      const nx = px * phiScale, ny = py * phiScale;
      let noiseVal: number;
      if (bandA) {
        const n = Math.sin(nx * PHI * 12.9898 + ny * 78.233) * 43758.5453;
        noiseVal = n - Math.floor(n);
      } else {
        const n = Math.sin(nx / PHI * 12.9898 + ny * PHI * 78.233) * 43758.5453;
        noiseVal = n - Math.floor(n);
      }

      // Canvas fiber: warp (horizontal) × weft (vertical) at PHI-offset frequencies
      const warp  = Math.sin(py * fiberScale) * Math.sin(px * fiberScale * PHI);
      const weft  = Math.sin(px * fiberScale) * Math.sin(py * fiberScale / PHI);
      const fiber = (warp + weft) * 0.5; // -1..+1

      // Band contrast: Band A is systematically lifted, Band B is pushed down —
      // this is what makes stripes visible and wave-shape boundaries perceptible
      const bandLift = (bandA ? 1 : -1) * (bandContrast / 100) * 110;
      const totalDelta = (bandLift + (noiseVal * 2 - 1) * phiDen * 80 + fiber * fStr * 80) * opc;

      // φ-spaced white speckles
      let speckApplied = false;
      if (wSpeck > 0) {
        const cx = Math.round(px / speckGrid) * speckGrid;
        const cy = Math.round(py / speckGrid) * speckGrid
          + (Math.round(px / speckGrid) & 1) * speckGrid * 0.5;
        const d2 = (px - cx) * (px - cx) + (py - cy) * (py - cy);
        if (d2 < speckR2) {
          const cxI = Math.round(px / speckGrid), cyI = Math.round(py / speckGrid);
          const cr  = Math.sin(cxI * 127.1 + cyI * 311.7) * 43758.5453;
          if ((cr - Math.floor(cr)) < wSpeck) {
            data[i]   = Math.round(origR + (255 - origR) * opc);
            data[i+1] = Math.round(origG + (255 - origG) * opc);
            data[i+2] = Math.round(origB + (255 - origB) * opc);
            speckApplied = true;
          }
        }
      }

      // φ-spaced black speckles (offset by half-grid so they interleave)
      if (!speckApplied && bSpeck > 0) {
        const opx = px + speckGrid * 0.5, opy = py + speckGrid * 0.5;
        const cx  = Math.round(opx / speckGrid) * speckGrid - speckGrid * 0.5;
        const cy  = Math.round(opy / speckGrid) * speckGrid - speckGrid * 0.5
          + (Math.round(opx / speckGrid) & 1) * speckGrid * 0.5;
        const d2  = (px - cx) * (px - cx) + (py - cy) * (py - cy);
        if (d2 < speckR2) {
          const cxI = Math.round(opx / speckGrid), cyI = Math.round(opy / speckGrid);
          const cr  = Math.sin(cxI * 269.5 + cyI * 183.3) * 43758.5453;
          if ((cr - Math.floor(cr)) < bSpeck) {
            data[i]   = Math.round(origR * (1 - opc));
            data[i+1] = Math.round(origG * (1 - opc));
            data[i+2] = Math.round(origB * (1 - opc));
            speckApplied = true;
          }
        }
      }

      if (!speckApplied) {
        data[i]   = Math.min(255, Math.max(0, Math.round(origR + totalDelta)));
        data[i+1] = Math.min(255, Math.max(0, Math.round(origG + totalDelta)));
        data[i+2] = Math.min(255, Math.max(0, Math.round(origB + totalDelta)));
      }
    }
  }
}

// Penumbra — simulate a non-point light source by approximating a disc blur.
// Three passes of box blur converge toward a disc kernel, physically matching
// how shadow edges soften with distance and light-source size.
// blurRadius = sourceSize * distance / 20  (both sliders multiply, like physics)
export function applyPenumbraToImageData(
  data: Uint8ClampedArray,
  w: number, h: number,
  sourceSize: number,  // 1–50  (angular size of light source)
  distance: number,    // 1–100 (caster-to-surface distance factor)
): void {
  const radius = Math.max(1, Math.round(sourceSize * distance / 20));
  // Three box-blur passes approximate a disc (flat-top) kernel
  let buf = boxBlurToroidal(data, w, h, radius);
  buf = boxBlurToroidal(buf, w, h, radius);
  buf = boxBlurToroidal(buf, w, h, radius);
  data.set(buf);
}

// Bloom — spread a chosen colour outward as a luminous halo
export function applyBloomToImageData(
  data: Uint8ClampedArray,
  w: number, h: number,
  color: string,
  tol: number,
  str: number,
  radius: number
): void {
  const cr = parseInt(color.slice(1, 3), 16);
  const cg = parseInt(color.slice(3, 5), 16);
  const cb = parseInt(color.slice(5, 7), 16);
  const threshold = Math.max(1, tol * 1.732);

  const mask = new Uint8ClampedArray(data.length);
  for (let i = 0; i < data.length; i += 4) {
    const R = data[i], G = data[i + 1], B = data[i + 2];
    const dist = Math.sqrt((R - cr) ** 2 + (G - cg) ** 2 + (B - cb) ** 2);
    const alpha = Math.max(0, 1 - dist / threshold);
    const a8 = Math.round(alpha * 255);
    mask[i] = a8; mask[i + 1] = a8; mask[i + 2] = a8; mask[i + 3] = 255;
  }

  const blurred = boxBlurToroidal(mask, w, h, radius);
  const blendStr = str / 100;
  for (let i = 0; i < data.length; i += 4) {
    const blendAmt = (blurred[i] / 255) * blendStr;
    data[i]     = Math.round(data[i]     + (cr - data[i])     * blendAmt);
    data[i + 1] = Math.round(data[i + 1] + (cg - data[i + 1]) * blendAmt);
    data[i + 2] = Math.round(data[i + 2] + (cb - data[i + 2]) * blendAmt);
  }
}
