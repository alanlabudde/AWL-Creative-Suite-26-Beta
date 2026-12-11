import type { StagedPolyhedron } from './objectSelection';

export interface SceneVolume {
  width: number;
  height: number;
  depth: number;
}

export interface BodySizeSettings {
  overallPercent: number;
  variationPercent: number;
  minimumPercent: number;
  maximumPercent: number;
  seed: number;
}

export const GOLDEN_RATIO = (1 + Math.sqrt(5)) / 2;
export const SCENE_BASE_HEIGHT = 5.2;
export const MAX_SCENE_SPEED = 3.2;
export const MAX_SCENE_OBJECT_SIZE_PERCENT = 1600;
export const MAX_SCENE_BODY_SIZE_FACTOR = 16;
export const MIN_COLLISION_FOOTPRINT_PERCENT = 5;
export const MAX_COLLISION_FOOTPRINT_PERCENT = 400;

export function getSceneVolume(aspect: number, height = SCENE_BASE_HEIGHT): SceneVolume {
  const safeHeight = Math.max(0.1, Number.isFinite(height) ? height : SCENE_BASE_HEIGHT);
  const safeAspect = Math.max(0.1, Math.min(4, Number.isFinite(aspect) ? aspect : 16 / 9));
  return { width: safeHeight * safeAspect, height: safeHeight, depth: safeHeight * GOLDEN_RATIO };
}

export function wrapCoordinate(value: number, extent: number): number {
  const half = Math.max(1e-6, extent * 0.5);
  return ((((value + half) % (2 * half)) + 2 * half) % (2 * half)) - half;
}

export function minimumImageDelta(delta: number, extent: number): number {
  const period = Math.max(1e-6, extent);
  return delta - Math.round(delta / period) * period;
}

/** Keep the middle of the gravity slider gentle; reserve full strength for its ends. */
export function gravityFromPercent(percent: number): number {
  const normalized = Math.max(-100, Math.min(100, percent)) / 100;
  return Math.sign(normalized) * normalized * normalized * 9.81;
}

/** Reduce near-field force sharply so the slider has useful fine control. */
export function interactionForceMagnitude(percent: number, distanceSquared: number): number {
  const normalized = Math.max(-100, Math.min(100, percent)) / 100;
  const softStrength = normalized * Math.abs(normalized);
  return Math.min(0.42, Math.abs(softStrength) * 0.3 / (Math.max(0, distanceSquared) + 0.4));
}

function hashUnit(seed: number, recipe: string, instance: number): number {
  let hash = (seed ^ (instance * 0x9e3779b9)) >>> 0;
  for (let index = 0; index < recipe.length; index++) {
    hash = Math.imul(hash ^ recipe.charCodeAt(index), 16777619) >>> 0;
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x7feb352d) >>> 0;
  hash ^= hash >>> 15;
  hash = Math.imul(hash, 0x846ca68b) >>> 0;
  hash ^= hash >>> 16;
  return (hash >>> 0) / 0xffffffff;
}

/** Stable per-body size factors; rerolling changes the seed, not frame-to-frame sizes. */
export function makeBodySizeFactors(
  selection: StagedPolyhedron[],
  settings: BodySizeSettings,
): number[] {
  const min = Math.max(10, Math.min(300, Math.min(settings.minimumPercent, settings.maximumPercent))) / 100;
  const max = Math.max(10, Math.min(400, Math.max(settings.minimumPercent, settings.maximumPercent))) / 100;
  const variation = Math.max(0, Math.min(100, settings.variationPercent)) / 100;
  const overall = Math.max(10, Math.min(MAX_SCENE_OBJECT_SIZE_PERCENT, settings.overallPercent)) / 100;
  const factors: number[] = [];
  for (const item of selection) {
    const count = Math.max(0, Math.min(200, Math.round(item.count)));
    for (let instance = 0; instance < count; instance++) {
      const randomScale = min + (max - min) * hashUnit(settings.seed, item.recipe, instance);
      factors.push(Math.max(
        0.01,
        Math.min(MAX_SCENE_BODY_SIZE_FACTOR, overall * (1 + (randomScale - 1) * variation)),
      ));
    }
  }
  return factors;
}
