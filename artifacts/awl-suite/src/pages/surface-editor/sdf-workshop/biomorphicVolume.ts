import { evaluateBiomorphicSDF, hasActiveBiomorphicEffects, type BiomorphicConfig } from './biomorphicWarp';
import type { SdfVolume } from './types';

/** Trilinear lookup in the workshop's existing (i - n/2) * 2*extent/n grid. */
export function volumeSampler(volume: SdfVolume) {
  const { values, resolution: n, extent } = volume;
  const scale = n / (2 * extent);
  return (x: number, y: number, z: number): number => {
    const gx = Math.max(0, Math.min(n - 1, x * scale + n / 2));
    const gy = Math.max(0, Math.min(n - 1, y * scale + n / 2));
    const gz = Math.max(0, Math.min(n - 1, z * scale + n / 2));
    const ix = Math.floor(gx), iy = Math.floor(gy), iz = Math.floor(gz);
    const fx = gx - ix, fy = gy - iy, fz = gz - iz;
    const x1 = Math.min(ix + 1, n - 1), y1 = Math.min(iy + 1, n - 1), z1 = Math.min(iz + 1, n - 1);
    const a = values[ix + iy * n + iz * n * n] * (1 - fx) + values[x1 + iy * n + iz * n * n] * fx;
    const b = values[ix + y1 * n + iz * n * n] * (1 - fx) + values[x1 + y1 * n + iz * n * n] * fx;
    const c = values[ix + iy * n + z1 * n * n] * (1 - fx) + values[x1 + iy * n + z1 * n * n] * fx;
    const d = values[ix + y1 * n + z1 * n * n] * (1 - fx) + values[x1 + y1 * n + z1 * n * n] * fx;
    return (a * (1 - fy) + b * fy) * (1 - fz) + (c * (1 - fy) + d * fy) * fz;
  };
}

/** Keep source caches immutable; yield by slice so newer requests can cancel. */
export async function applyBiomorphicVolume(
  volume: SdfVolume,
  config: BiomorphicConfig | undefined,
  cancelled: () => boolean,
  progress: (message: string) => void,
): Promise<SdfVolume> {
  if (!config || !hasActiveBiomorphicEffects(config)) return volume;
  const n = volume.resolution;
  const values = new Float32Array(volume.values.length);
  const baseSdf = volumeSampler(volume);
  const step = 2 * volume.extent / n;
  for (let z = 0; z < n; z++) {
    if (cancelled()) throw Object.assign(new Error('Calculation superseded.'), { name: 'AbortError' });
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const d = evaluateBiomorphicSDF((x - n / 2) * step, (y - n / 2) * step, (z - n / 2) * step, baseSdf, config);
      if (!Number.isFinite(d)) throw new Error('Biomorphic settings produced a non-finite field value.');
      values[x + y * n + z * n * n] = d;
    }
    if (z % 8 === 0) progress(`Biomorphic Warp · ${Math.round((z + 1) / n * 100)}%`);
    await new Promise<void>(resolve => setTimeout(resolve, 0));
  }
  if (cancelled()) throw Object.assign(new Error('Calculation superseded.'), { name: 'AbortError' });
  return { ...volume, values };
}
