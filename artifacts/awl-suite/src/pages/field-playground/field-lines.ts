import { aspectScale, sourceDetailWeight, wrap01, type FieldAspect, type FieldBoundary, type FieldSource } from "./field-model";

/** Sensitivity adds contour levels, with more detail reserved for sparse fields. */
export function effectiveContourCount(baseCount: number, sensitivity: number, sourceCount: number) {
  const base = Math.max(2, Math.min(444, Math.round(baseCount)));
  if (sourceCount <= 0) return base;
  const response = Math.max(0, Math.min(200, sensitivity)) / 100;
  return Math.max(2, Math.min(444, Math.round(base * (1 + response * sourceDetailWeight(sourceCount)))));
}

/** Use the measured potential, not a theoretical sum that grows with source count. */
export function contourLevels(values: Float32Array, count: number, sensitivity = 0): number[] {
  let min = Infinity, max = -Infinity;
  for (let i = 0; i < values.length; i++) { min = Math.min(min, values[i]); max = Math.max(max, values[i]); }
  if (!Number.isFinite(min) || max - min < 1e-7) return [];
  const amount = Math.max(0, Math.min(100, sensitivity)) / 100;
  if (amount === 0) {
    return Array.from({ length: count }, (_, i) => min + (max - min) * (i + 1) / (count + 1));
  }

  // Histogram equalization concentrates contour levels where the measured
  // combined field has detail, revealing weaker transitions between sources.
  const binCount = 256;
  const bins = new Uint32Array(binCount);
  const range = max - min;
  for (let i = 0; i < values.length; i++) {
    const bin = Math.min(binCount - 1, Math.floor((values[i] - min) / range * binCount));
    bins[bin]++;
  }
  const total = values.length;
  const result: number[] = [];
  for (let i = 0; i < count; i++) {
    const percentile = (i + 1) / (count + 1);
    const target = percentile * (total - 1);
    let cumulative = 0;
    let bin = 0;
    for (; bin < binCount - 1; bin++) {
      if (cumulative + bins[bin] > target) break;
      cumulative += bins[bin];
    }
    const withinBin = bins[bin] > 0 ? (target - cumulative) / bins[bin] : 0.5;
    const quantile = min + (bin + Math.max(0, Math.min(1, withinBin))) / binCount * range;
    const uniform = min + percentile * range;
    const level = uniform + (quantile - uniform) * amount;
    if (!result.length || level > result[result.length - 1] + range * 1e-7) result.push(level);
  }
  return result;
}

type Point = { x: number; y: number };

/** Bounded streamline integration on the same sampled potential used by the rings. */
export function traceFlowLines(
  values: Float32Array, steps: number, sources: readonly FieldSource[],
  boundary: FieldBoundary, aspect: FieldAspect, count: number, length: number,
): Point[][] {
  if (!sources.some(source => Math.abs(source.strength) > 1e-6)) return [];
  const ratio = aspectScale(aspect);
  const toroidal = boundary === "toroidal";
  const sample = (x: number, y: number) => {
    x = (toroidal ? wrap01(x) : Math.max(0, Math.min(1, x))) * steps;
    y = (toroidal ? wrap01(y) : Math.max(0, Math.min(1, y))) * steps;
    const ix = Math.min(steps - 1, Math.floor(x)), iy = Math.min(steps - 1, Math.floor(y));
    const fx = x - ix, fy = y - iy, i = iy * (steps + 1) + ix;
    return values[i] * (1 - fx) * (1 - fy) + values[i + 1] * fx * (1 - fy)
      + values[i + steps + 1] * (1 - fx) * fy + values[i + steps + 2] * fx * fy;
  };
  const direction = (point: Point): Point | null => {
    const epsilon = 1 / steps;
    const x = -(sample(point.x + epsilon / ratio, point.y) - sample(point.x - epsilon / ratio, point.y));
    const y = -(sample(point.x, point.y + epsilon) - sample(point.x, point.y - epsilon));
    const magnitude = Math.hypot(x, y);
    return magnitude < 1e-8 ? null : { x: x / magnitude / ratio, y: y / magnitude };
  };
  const active = sources.filter(source => Math.abs(source.strength) > 1e-6);
  const seeds: Point[] = [];
  const perSource = Math.max(4, Math.ceil(count / Math.max(1, active.length)));
  for (let i = 0; i < count; i++) {
    // Alternate source-local seeds with whole-field seeds to show both local and global structure.
    if (i % 3 !== 2) {
      const source = active[Math.floor(i / perSource) % active.length];
      const angle = i * 2.399963229728653;
      seeds.push({ x: source.x + Math.cos(angle) * .025 / ratio, y: source.y + Math.sin(angle) * .025 });
    } else {
      seeds.push({ x: wrap01(i * .61803398875), y: wrap01(i * .41421356237) });
    }
  }
  const step = .004;
  const maxSteps = Math.min(750, Math.ceil(length / step));
  return seeds.map(seed => {
    const integrate = (sign: number) => {
      const points: Point[] = [];
      let point = seed;
      for (let i = 0; i < maxSteps; i++) {
        const first = direction(point);
        if (!first) break;
        const middle = direction({ x: point.x + first.x * step * sign / 2, y: point.y + first.y * step * sign / 2 });
        if (!middle) break;
        const next = { x: point.x + middle.x * step * sign, y: point.y + middle.y * step * sign };
        if (!toroidal && (next.x < 0 || next.x > 1 || next.y < 0 || next.y > 1)) break;
        // Stop at a critical point instead of oscillating back and forth across it.
        const end = direction(next);
        if (end && end.x * middle.x * ratio * ratio + end.y * middle.y < 0) break;
        points.push(next);
        point = next;
      }
      return points;
    };
    return [...integrate(-1).reverse(), seed, ...integrate(1)];
  });
}
