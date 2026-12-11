/** Coarse image analysis, deliberately separate from final texture pixels. */
export interface ImageGuidance {
  width: number;
  height: number;
  qx: Float32Array;
  qy: Float32Array;
  tone: Float32Array;
  edge: Float32Array;
  mean: number;
  palette: number[][];
}

function blur(input: Float32Array, w: number, h: number, radius: number): Float32Array {
  const tmp = new Float32Array(input.length);
  const out = new Float32Array(input.length);
  const n = radius * 2 + 1;
  for (let y = 0; y < h; y++) {
    let sum = 0;
    for (let k = -radius; k <= radius; k++) sum += input[y * w + Math.max(0, Math.min(w - 1, k))];
    for (let x = 0; x < w; x++) {
      tmp[y * w + x] = sum / n;
      sum += input[y * w + Math.min(w - 1, x + radius + 1)] -
        input[y * w + Math.max(0, x - radius)];
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let k = -radius; k <= radius; k++) sum += tmp[Math.max(0, Math.min(h - 1, k)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = sum / n;
      sum += tmp[Math.min(h - 1, y + radius + 1) * w + x] -
        tmp[Math.max(0, y - radius) * w + x];
    }
  }
  return out;
}

function extractPalette(data: Uint8ClampedArray): number[][] {
  const bins = new Map<number, { rgb: number[]; count: number }>();
  for (let i = 0; i < data.length; i += 4) {
    const rgb = [data[i], data[i + 1], data[i + 2]];
    const key = (rgb[0] >> 5) * 64 + (rgb[1] >> 5) * 8 + (rgb[2] >> 5);
    const bin = bins.get(key);
    if (bin) {
      bin.count++;
      for (let c = 0; c < 3; c++) bin.rgb[c] += rgb[c];
    } else bins.set(key, { rgb, count: 1 });
  }
  const samples = Array.from(bins.values()).map(b => ({
    rgb: b.rgb.map(v => v / b.count), count: b.count,
  })).sort((a, b) => b.count - a.count);
  if (!samples.length) return [[128, 128, 128]];
  const distance = (a: number[], b: number[]) => a.reduce((s, v, c) => s + (v - b[c]) ** 2, 0);
  const centers = [samples[0].rgb.slice()];
  while (centers.length < Math.min(8, samples.length)) {
    let score = 0;
    let choice: number[] | null = null;
    for (const s of samples) {
      const d = Math.min(...centers.map(c => distance(s.rgb, c))) * Math.sqrt(s.count);
      if (d > score) { score = d; choice = s.rgb; }
    }
    if (!choice || score < 1) break;
    centers.push(choice.slice());
  }
  for (let iteration = 0; iteration < 7; iteration++) {
    const sums = centers.map(() => [0, 0, 0, 0]);
    for (const s of samples) {
      let best = 0;
      let bestDistance = Infinity;
      centers.forEach((c, i) => {
        const d = distance(s.rgb, c);
        if (d < bestDistance) { best = i; bestDistance = d; }
      });
      for (let c = 0; c < 3; c++) sums[best][c] += s.rgb[c] * s.count;
      sums[best][3] += s.count;
    }
    centers.forEach((center, i) => {
      if (sums[i][3]) for (let c = 0; c < 3; c++) center[c] = sums[i][c] / sums[i][3];
    });
  }
  const luminance = (c: number[]) => c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114;
  return centers.sort((a, b) => luminance(a) - luminance(b));
}

export function buildImageGuidance(
  data: Uint8ClampedArray, width: number, height: number, smoothing: number,
): ImageGuidance {
  const n = width * height;
  const tone = new Float32Array(n);
  const xx = new Float32Array(n);
  const yy = new Float32Array(n);
  const xy = new Float32Array(n);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      tone[i] = (data[i * 4] * 0.299 + data[i * 4 + 1] * 0.587 + data[i * 4 + 2] * 0.114) / 255;
      const left = (y * width + Math.max(0, x - 1)) * 4;
      const right = (y * width + Math.min(width - 1, x + 1)) * 4;
      const up = (Math.max(0, y - 1) * width + x) * 4;
      const down = (Math.min(height - 1, y + 1) * width + x) * 4;
      for (let c = 0; c < 3; c++) {
        const gx = (data[right + c] - data[left + c]) / 510;
        const gy = (data[down + c] - data[up + c]) / 510;
        xx[i] += gx * gx; yy[i] += gy * gy; xy[i] += gx * gy;
      }
    }
  }
  const jxx = blur(xx, width, height, 3);
  const jyy = blur(yy, width, height, 3);
  const jxy = blur(xy, width, height, 3);
  const ax = new Float32Array(n), ay = new Float32Array(n);
  const anchor = new Float32Array(n), edge = new Float32Array(n);
  let qx = new Float32Array(n), qy = new Float32Array(n);
  let nextX = new Float32Array(n), nextY = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const trace = jxx[i] + jyy[i];
    const gap = Math.hypot(jxx[i] - jyy[i], 2 * jxy[i]);
    edge[i] = Math.min(1, Math.sqrt(trace) * 5);
    anchor[i] = edge[i] * gap / Math.max(1e-8, trace);
    // Doubled tangent orientation: invariant to reversing an image edge.
    ax[i] = (jyy[i] - jxx[i]) / Math.max(1e-8, gap);
    ay[i] = -2 * jxy[i] / Math.max(1e-8, gap);
    qx[i] = ax[i] * anchor[i]; qy[i] = ay[i] * anchor[i];
  }
  // Initialize the whole region from its closest reliable source orientation,
  // not just a narrow edge band. Jump flooding reaches large flat interiors
  // in logarithmic passes; the diffusion below then smooths the transitions.
  let nearest = new Int32Array(n).fill(-1);
  let nextNearest = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) if (anchor[i] > 0.06) nearest[i] = i;
  let jump = 1;
  while (jump < Math.max(width, height)) jump *= 2;
  for (jump = Math.max(1, jump / 2); jump >= 1; jump = Math.floor(jump / 2)) {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        let best = nearest[i], bestDistance = Infinity;
        if (best >= 0) bestDistance = (x - best % width) ** 2 + (y - Math.floor(best / width)) ** 2;
        for (let dy = -jump; dy <= jump; dy += jump) {
          for (let dx = -jump; dx <= jump; dx += jump) {
            const nx = x + dx, ny = y + dy;
            if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
            const candidate = nearest[ny * width + nx];
            if (candidate < 0) continue;
            const distance = (x - candidate % width) ** 2 + (y - Math.floor(candidate / width)) ** 2;
            if (distance < bestDistance) { best = candidate; bestDistance = distance; }
          }
        }
        nextNearest[i] = best;
      }
    }
    [nearest, nextNearest] = [nextNearest, nearest];
  }
  for (let i = 0; i < n; i++) {
    const seed = nearest[i];
    if (seed >= 0) { qx[i] = ax[seed]; qy[i] = ay[seed]; }
  }
  // Diffuse edge orientations into surrounding regions while preserving
  // strong source anchors. No source RGB pixels become final texture pixels.
  for (let iteration = 0; iteration < 64; iteration++) {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const l = y * width + Math.max(0, x - 1), r = y * width + Math.min(width - 1, x + 1);
        const u = Math.max(0, y - 1) * width + x, d = Math.min(height - 1, y + 1) * width + x;
        const a = anchor[i];
        nextX[i] = ax[i] * a + (qx[l] + qx[r] + qx[u] + qx[d]) * (1 - a) * 0.25;
        nextY[i] = ay[i] * a + (qy[l] + qy[r] + qy[u] + qy[d]) * (1 - a) * 0.25;
      }
    }
    [qx, nextX] = [nextX, qx]; [qy, nextY] = [nextY, qy];
  }
  const smoothTone = blur(tone, width, height, Math.max(3, Math.min(18, Math.round(smoothing))));
  let mean = 0;
  for (let i = 0; i < smoothTone.length; i++) mean += smoothTone[i];
  return { width, height, qx, qy, edge, tone: smoothTone, mean: mean / n, palette: extractPalette(data) };
}

export function sampleGuidance(field: ImageGuidance, x: number, y: number): [number, number, number, number] {
  const px = Math.max(0, Math.min(field.width - 1, x * field.width - 0.5));
  const py = Math.max(0, Math.min(field.height - 1, y * field.height - 0.5));
  const x0 = Math.floor(px), y0 = Math.floor(py);
  const x1 = Math.min(field.width - 1, x0 + 1), y1 = Math.min(field.height - 1, y0 + 1);
  const fx = px - x0, fy = py - y0;
  const sample = (a: Float32Array) => (a[y0 * field.width + x0] * (1 - fx) + a[y0 * field.width + x1] * fx) * (1 - fy) +
    (a[y1 * field.width + x0] * (1 - fx) + a[y1 * field.width + x1] * fx) * fy;
  return [sample(field.qx), sample(field.qy), sample(field.tone), sample(field.edge)];
}
