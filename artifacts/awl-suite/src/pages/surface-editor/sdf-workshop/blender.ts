import type { SdfBlender, SdfVolume } from './types';

export const defaultBlender: SdfBlender = {
  name: 'Weighted SDF average',
  blend(grids, weights) {
    if (!grids.length || grids.length !== weights.length) throw new Error('Select at least one cage node.');
    const size = grids[0].length;
    const total = weights.reduce((sum, weight) => sum + Math.max(0, weight), 0);
    if (!Number.isFinite(total) || total <= 0) throw new Error('At least one shape needs a positive weight.');
    const result = new Float32Array(size);
    grids.forEach((grid, index) => {
      if (grid.length !== size) throw new Error('SDF grids must share the same sampling domain.');
      const weight = Math.max(0, weights[index]) / total;
      for (let i = 0; i < size; i++) result[i] += grid[i] * weight;
    });
    return result;
  },
};

/** Separate field smoothing, not a smooth-union substituted for morphing. */
export function smoothVolume(volume: SdfVolume, amount: number): SdfVolume {
  const n = volume.resolution;
  const strength = Math.max(0, Math.min(2, amount));
  if (!strength) return volume;
  let source = volume.values;
  const passes = Math.ceil(strength * 6);
  for (let pass = 0; pass < passes; pass++) {
    const next = source.slice();
    const alpha = Math.min(1, strength * 6 - pass);
    for (let z = 1; z < n - 1; z++) for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) {
      const i = x + y * n + z * n * n;
      const average = (source[i - 1] + source[i + 1] + source[i - n] + source[i + n]
        + source[i - n * n] + source[i + n * n]) / 6;
      next[i] = source[i] * (1 - alpha) + average * alpha;
    }
    source = next;
  }
  return { ...volume, values: source };
}
