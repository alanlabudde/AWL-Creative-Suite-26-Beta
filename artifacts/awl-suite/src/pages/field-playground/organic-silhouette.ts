import type { CurvePoint, ShapeCurveSettings } from "./body-shape-curves";

const GRID = 112;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function outlineArea(points: readonly CurvePoint[]) {
  return points.reduce((a, p, i) => {
    const q = points[(i + 1) % points.length];
    return a + p.x * q.y - q.x * p.y;
  }, 0) / 2;
}

export function outlineCenter(points: readonly CurvePoint[]) {
  let x = 0, y = 0, area = 0;
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length], a = p.x * q.y - q.x * p.y;
    area += a; x += (p.x + q.x) * a; y += (p.y + q.y) * a;
  });
  return { x: x / (3 * area), y: y / (3 * area) };
}

function orient(a: CurvePoint, b: CurvePoint, c: CurvePoint) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

/** Bounded vertex count, preserving the boundary's simple topology and notches. */
export function simplifyOutline(source: readonly CurvePoint[], count: number): CurvePoint[] {
  const points = source.map(p => ({ ...p }));
  while (points.length > count) {
    let best = -1, cost = Infinity;
    for (let i = 0; i < points.length; i++) {
      const prev = (i + points.length - 1) % points.length, next = (i + 1) % points.length;
      const a = points[prev], b = points[i], c = points[next];
      const score = Math.abs(orient(a, b, c));
      if (score >= cost) continue;
      let valid = true;
      for (let j = 0; j < points.length; j++) {
        const k = (j + 1) % points.length;
        if ([prev, i, next].includes(j) || [prev, i, next].includes(k)) continue;
        if (orient(a, c, points[j]) * orient(a, c, points[k]) < 0
          && orient(points[j], points[k], a) * orient(points[j], points[k], c) < 0) {
          valid = false; break;
        }
      }
      if (valid) { best = i; cost = score; }
    }
    if (best < 0) break;
    points.splice(best, 1);
  }
  return points;
}

function inside(x: number, y: number, source: readonly CurvePoint[]) {
  let result = false;
  for (let i = 0, j = source.length - 1; i < source.length; j = i++) {
    const a = source[i], b = source[j];
    if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) result = !result;
  }
  return result;
}

function gaussian(field: Float32Array, sigma: number) {
  if (sigma < .3) return field;
  const radius = Math.ceil(sigma * 3), kernel = new Float32Array(radius * 2 + 1);
  let total = 0;
  for (let i = -radius; i <= radius; i++) { kernel[i + radius] = Math.exp(-i * i / (2 * sigma * sigma)); total += kernel[i + radius]; }
  for (let i = 0; i < kernel.length; i++) kernel[i] /= total;
  const temp = new Float32Array(field.length), output = new Float32Array(field.length);
  for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
    let sum = 0;
    for (let k = -radius; k <= radius; k++) {
      if (x + k >= 0 && x + k < GRID) sum += field[y * GRID + x + k] * kernel[k + radius];
    }
    temp[y * GRID + x] = sum;
  }
  for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
    let sum = 0;
    for (let k = -radius; k <= radius; k++) {
      if (y + k >= 0 && y + k < GRID) sum += temp[(y + k) * GRID + x] * kernel[k + radius];
    }
    output[y * GRID + x] = sum;
  }
  return output;
}

/** Marching triangles avoids ambiguous four-way saddle connections. */
function contour(field: Float32Array, level: number, origin: CurvePoint, step: number) {
  const points = new Map<string, CurvePoint>(), neighbors = new Map<string, string[]>();
  const edge = (a: number, b: number) => {
    const key = a < b ? `${a}:${b}` : `${b}:${a}`;
    if (!points.has(key)) {
      const t = (level - field[a]) / (field[b] - field[a]);
      points.set(key, {
        x: origin.x + ((a % GRID) + ((b % GRID) - (a % GRID)) * t) * step,
        y: origin.y + (Math.floor(a / GRID) + (Math.floor(b / GRID) - Math.floor(a / GRID)) * t) * step,
      });
    }
    return key;
  };
  const triangle = (ids: number[]) => {
    const crossings: string[] = [];
    for (let i = 0; i < 3; i++) {
      const a = ids[i], b = ids[(i + 1) % 3];
      if ((field[a] > level) !== (field[b] > level)) crossings.push(edge(a, b));
    }
    if (crossings.length === 2) {
      const [a, b] = crossings;
      neighbors.set(a, [...(neighbors.get(a) ?? []), b]);
      neighbors.set(b, [...(neighbors.get(b) ?? []), a]);
    }
  };
  for (let y = 0; y < GRID - 1; y++) for (let x = 0; x < GRID - 1; x++) {
    const a = y * GRID + x, b = a + 1, c = a + GRID, d = c + 1;
    triangle([a, b, d]); triangle([a, d, c]);
  }
  const visited = new Set<string>();
  let largest: CurvePoint[] = [], area = 0, components = 0;
  for (const start of Array.from(neighbors.keys())) {
    if (visited.has(start)) continue;
    let current = start, previous = "";
    const loop: CurvePoint[] = [];
    while (!visited.has(current)) {
      visited.add(current); loop.push(points.get(current)!);
      const next = neighbors.get(current)?.find(key => key !== previous);
      if (!next) break;
      previous = current; current = next;
    }
    if (current !== start || loop.length < 3) continue;
    const candidateArea = Math.abs(outlineArea(loop));
    if (candidateArea > step * step * 2) components++;
    if (candidateArea > area) { largest = loop; area = candidateArea; }
  }
  return { points: largest, components };
}

export type OrganicResult = { points: CurvePoint[]; thresholdLimited: boolean; components: number };

/**
 * A temporary scalar field, not a displayed bitmap. Only the resulting outline
 * survives compilation. Domain is fixed across slider settings for continuity.
 */
export function organicSilhouette(source: readonly CurvePoint[], settings: ShapeCurveSettings): OrganicResult {
  const minX = Math.min(...source.map(p => p.x)), maxX = Math.max(...source.map(p => p.x));
  const minY = Math.min(...source.map(p => p.y)), maxY = Math.max(...source.map(p => p.y));
  const extent = Math.max(maxX - minX, maxY - minY);
  const center = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
  const span = extent * 3.2, step = span / (GRID - 1);
  const origin = { x: center.x - span / 2, y: center.y - span / 2 };
  const amount = clamp(settings.variation, 0, 1000) / 1000;
  const seed = Math.trunc(settings.seed);
  const phase = [1.13, 2.71, 4.17, 5.93].map(k => Math.sin(seed * k + k) * Math.PI);
  const field = new Float32Array(GRID * GRID);
  for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
    const px = origin.x + x * step, py = origin.y + y * step;
    const u = (px - center.x) / extent, v = (py - center.y) / extent;
    // Coherent inverse warp: broad bends plus smaller lobes, rather than
    // independent tiny anchor jitter. Increasing amount keeps changing the shape.
    const dx = amount * extent * (.32 * Math.sin(v * 5 + phase[0]) + .13 * Math.sin(u * 8 + v * 7 + phase[1]));
    const dy = amount * extent * (.32 * Math.sin(u * 5 + phase[2]) + .13 * Math.sin(v * 8 - u * 7 + phase[3]));
    field[y * GRID + x] = inside(px + dx, py + dy, source) ? 1 : 0;
  }
  const sigma = clamp(settings.cornerRadius, 0, 400) / 400 * extent * .22 / step;
  const blurred = gaussian(field, sigma);
  const maximum = blurred.reduce((a, b) => Math.max(a, b), 0);
  // Brightness-style fullness. Peak-relative normalization prevents a heavily
  // blurred thin shape disappearing altogether at an ordinary threshold.
  const requested = clamp(settings.fullness ?? 0, -100, 100);
  let level = maximum * (.5 - requested * .0038);
  if (settings.preserveArea) {
    const desired = Math.abs(outlineArea(source)) / (step * step);
    let lo = 0, hi = maximum;
    for (let i = 0; i < 16; i++) {
      const mid = (lo + hi) / 2;
      let count = 0;
      for (let index = 0; index < blurred.length; index++) if (blurred[index] > mid) count++;
      if (count > desired) lo = mid; else hi = mid;
    }
    level = (lo + hi) / 2;
  }
  const result = contour(blurred, Math.max(1e-6, level), origin, step);
  if (result.points.length < 3) throw new Error("This silhouette is empty. Reduce leanness or smoothing.");
  return { ...result, thresholdLimited: false };
}
