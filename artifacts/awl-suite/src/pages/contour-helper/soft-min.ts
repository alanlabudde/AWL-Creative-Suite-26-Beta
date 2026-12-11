import { aspectScale, periodicDelta, type FieldAspect, type FieldBoundary, type FieldSource } from "../field-playground/field-model";

export type SoftMinSettings = {
  blendRadius: number;
  boundary: FieldBoundary;
  aspect: FieldAspect;
};

/**
 * Smoothly blends distances to a set of point sources. Distances are measured
 * in logical pixels with the short artwork edge treated as 700px, making the
 * blend radius and contour spacing stable across square and 16:9 artwork.
 */
export function sampleSoftMinDistance(
  x: number,
  y: number,
  sources: readonly Pick<FieldSource, "x" | "y">[],
  settings: SoftMinSettings,
): number {
  if (!sources.length) return 0;
  const logicalScale = 700;
  const ratio = aspectScale(settings.aspect);
  let minimum = Infinity;

  for (const source of sources) {
    const dx = periodicDelta(x, source.x, settings.boundary) * ratio * logicalScale;
    const dy = periodicDelta(y, source.y, settings.boundary) * logicalScale;
    minimum = Math.min(minimum, Math.hypot(dx, dy));
  }

  // The minimum subtraction keeps the exponentials in a safe numeric range
  // without changing the soft-min value.
  const k = 1 / Math.max(1, settings.blendRadius);
  let weightSum = 0;
  for (const source of sources) {
    const dx = periodicDelta(x, source.x, settings.boundary) * ratio * logicalScale;
    const dy = periodicDelta(y, source.y, settings.boundary) * logicalScale;
    weightSum += Math.exp(-k * (Math.hypot(dx, dy) - minimum));
  }
  return minimum - Math.log(weightSum) / k;
}

/**
 * Finite-support quadratic smooth-min. The nearest vertex keeps pure radial
 * distance; only competitors within blendRadius of that nearest distance
 * contribute, so isolated contours remain exact circles.
 */
export function sampleQuadraticSmoothMinDistance(
  x: number,
  y: number,
  sources: readonly Pick<FieldSource, "x" | "y">[],
  settings: SoftMinSettings,
): number {
  if (!sources.length) return 0;
  const logicalScale = 700;
  const ratio = aspectScale(settings.aspect);
  let minimum = Infinity;
  let minimumIndex = -1;

  for (let index = 0; index < sources.length; index++) {
    const source = sources[index];
    const dx = periodicDelta(x, source.x, settings.boundary) * ratio * logicalScale;
    const dy = periodicDelta(y, source.y, settings.boundary) * logicalScale;
    const distance = Math.hypot(dx, dy);
    if (distance < minimum) {
      minimum = distance;
      minimumIndex = index;
    }
  }
  const blendRadius = settings.blendRadius;
  if (blendRadius <= 1e-6) return minimum;

  let blend = 0;
  const cutoff = minimum + blendRadius;
  for (let index = 0; index < sources.length; index++) {
    if (index === minimumIndex) continue;
    const source = sources[index];
    const dx = periodicDelta(x, source.x, settings.boundary) * ratio * logicalScale;
    const dy = periodicDelta(y, source.y, settings.boundary) * logicalScale;
    const distance = Math.hypot(dx, dy);
    if (distance < cutoff) {
      const weight = 1 - (distance - minimum) / blendRadius;
      blend += weight * weight;
    }
  }
  return minimum - .25 * blendRadius * blend;
}

/** Regular, pixel-spaced levels for the soft-min distance field. */
export function softMinContourLevels(values: Float32Array, spacing: number): number[] {
  let minimum = Infinity;
  let maximum = -Infinity;
  for (let index = 0; index < values.length; index++) {
    const value = values[index];
    minimum = Math.min(minimum, value);
    maximum = Math.max(maximum, value);
  }
  if (!Number.isFinite(minimum) || maximum - minimum < 1e-7) return [];

  const interval = Math.max(1, spacing);
  const first = Math.ceil((minimum - 1e-7) / interval) * interval;
  const last = Math.floor((maximum + 1e-7) / interval) * interval;
  const count = Math.max(0, Math.min(444, Math.floor((last - first) / interval) + 1));
  return Array.from({ length: count }, (_, index) => first + index * interval);
}
