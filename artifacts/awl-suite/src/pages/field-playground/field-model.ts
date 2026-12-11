export type FieldSource = {
  id: number;
  x: number;
  y: number;
  strength: number;
  radius: number;
};

export type FieldBoundary = "toroidal" | "walls";
export type FieldAspect = "square" | "widescreen";

export const INITIAL_SOURCES: FieldSource[] = [
  { id: 1, x: 0.31, y: 0.39, strength: 0.78, radius: 0.25 },
  { id: 2, x: 0.72, y: 0.64, strength: -0.68, radius: 0.28 },
];

export function createRandomSources(random: () => number = Math.random): FieldSource[] {
  const attractorCount = 1 + Math.floor(random() * 8);
  const repellerCount = 1 + Math.floor(random() * 6);
  return [
    ...Array.from({ length: attractorCount }, () => 0.65),
    ...Array.from({ length: repellerCount }, () => -0.65),
  ].map((strength, index) => ({
    id: index + 1,
    x: 0.08 + random() * 0.84,
    y: 0.08 + random() * 0.84,
    strength,
    radius: 0.24,
  }));
}

export const wrap01 = (value: number) => ((value % 1) + 1) % 1;
export const aspectScale = (aspect: FieldAspect) => aspect === "widescreen" ? 16 / 9 : 1;

export function periodicDelta(a: number, b: number, boundary: FieldBoundary): number {
  const delta = a - b;
  if (boundary === "walls") return delta;
  return delta - Math.round(delta);
}

/**
 * Smooth, long-range source kernel. Toroidal distance uses a periodic sine
 * metric, so the potential and its gradient repeat smoothly across the seam.
 * Radius controls the falloff scale instead of cutting the field off sharply.
 */
export function sourcePotential(
  x: number,
  y: number,
  source: FieldSource,
  boundary: FieldBoundary = "toroidal",
  aspect: FieldAspect = "square",
  fieldSensitivity = 0,
  sourceCount = 1,
): number {
  if (source.strength === 0 || source.radius <= 0) return 0;
  const rawDx = periodicDelta(x, source.x, boundary);
  const rawDy = periodicDelta(y, source.y, boundary);
  const dx = (boundary === "toroidal" ? Math.sin(Math.PI * rawDx) / Math.PI : rawDx) * aspectScale(aspect);
  const dy = boundary === "toroidal" ? Math.sin(Math.PI * rawDy) / Math.PI : rawDy;
  const q = Math.hypot(dx, dy) / source.radius;
  // Positive source strength is an attractive well (negative potential);
  // negative strength is a repulsive hill (positive potential). The soft
  // Gaussian tail keeps a real direction available throughout the field.
  // At higher sensitivity, source-centered radial ripples add nested wells
  // and ridges to the same potential that drives both contours and motion.
  const envelope = Math.exp(-0.5 * q * q);
  const detail = Math.max(0, Math.min(200, fieldSensitivity)) / 200;
  const sourceCountScale = 1 / Math.sqrt(Math.max(1, sourceCount));
  const ripple = Math.sin(Math.PI * 5 * q);
  return -source.strength * envelope * (1 + 0.32 * detail * sourceCountScale * ripple);
}

export function samplePotential(
  x: number,
  y: number,
  sources: readonly FieldSource[],
  boundary: FieldBoundary = "toroidal",
  aspect: FieldAspect = "square",
  fieldSensitivity = 0,
  detailSourceCount?: number,
): number {
  let total = 0;
  const sourceCount = detailSourceCount ?? sources.filter(source => Math.abs(source.strength) > 1e-6).length;
  for (const source of sources) {
    total += sourcePotential(x, y, source, boundary, aspect, fieldSensitivity, sourceCount);
  }
  return total;
}

/** Returns the gradient of potential (the field's direction of increase). */
export function sampleGradient(
  x: number,
  y: number,
  sources: readonly FieldSource[],
  boundary: FieldBoundary = "toroidal",
  aspect: FieldAspect = "square",
  epsilon = 0.002,
  fieldSensitivity = 0,
  detailSourceCount?: number,
): { x: number; y: number } {
  const aspectRatio = aspectScale(aspect);
  const epsilonX = epsilon / aspectRatio;
  const dx =
    (samplePotential(x + epsilonX, y, sources, boundary, aspect, fieldSensitivity, detailSourceCount) -
      samplePotential(x - epsilonX, y, sources, boundary, aspect, fieldSensitivity, detailSourceCount)) /
    (2 * epsilon);
  const dy =
    (samplePotential(x, y + epsilon, sources, boundary, aspect, fieldSensitivity, detailSourceCount) -
      samplePotential(x, y - epsilon, sources, boundary, aspect, fieldSensitivity, detailSourceCount)) /
    (2 * epsilon);
  return { x: dx, y: dy };
}

/** Sparse source layouts receive a stronger, but still bounded, local-detail gain. */
export function sourceDetailWeight(sourceCount: number) {
  if (sourceCount <= 0) return 0;
  return Math.min(1.5, Math.sqrt(8 / sourceCount));
}

export function adaptiveFieldSteps(baseSteps: number, sensitivity: number, sourceCount: number) {
  const detail = Math.max(0, Math.min(200, sensitivity)) / 200;
  if (!detail || sourceCount <= 0) return baseSteps;
  const scale = 1 + detail * sourceDetailWeight(sourceCount) * 0.75;
  return Math.ceil(baseSteps * scale / 4) * 4;
}

export function potentialRange(sources: readonly FieldSource[]) {
  const magnitude = sources.reduce((sum, source) => sum + Math.abs(source.strength), 0);
  return Math.max(0.3, magnitude);
}
