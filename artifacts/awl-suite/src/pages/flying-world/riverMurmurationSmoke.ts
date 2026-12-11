import {
  MURMURATION_MAX_TRAIL_DOT_SIZE,
} from "./riverMurmuration";
import type { MurmurationTrailSample } from "./riverMurmuration";

export const MURMURATION_DEFAULT_SMOKE_OPACITY = 80;
export const MURMURATION_MIN_SMOKE_OPACITY = 0;
export const MURMURATION_MAX_SMOKE_OPACITY = 80;
export const MURMURATION_DEFAULT_SMOKE_COLOR = "#c8d5df";
export const MURMURATION_DEFAULT_SMOKE_SIZE_JITTER = 50;
export const MURMURATION_DEFAULT_SMOKE_POSITION_JITTER = 50;
export const MURMURATION_DEFAULT_SMOKE_SPACING_JITTER = 0;
export const MURMURATION_DEFAULT_SMOKE_COLOR_JITTER = 0;
export const MURMURATION_SHIP_LENGTH_UNITS = 6.3;
export const MURMURATION_SMOKE_GROWTH_DISTANCE = MURMURATION_SHIP_LENGTH_UNITS * 2;
export const MURMURATION_SMOKE_GROWTH_AGE_SECONDS = 2.4;
export const MURMURATION_SMOKE_REFERENCE_SPEED = 22;

export interface MurmurationSmokeVariation {
  sizeNoise: number;
  opacity: number;
  spacingNoise: number;
  hueNoise: number;
  saturationNoise: number;
  lightnessNoise: number;
  phaseX: number;
  phaseY: number;
  phaseZ: number;
  rateX: number;
  rateY: number;
  rateZ: number;
}

export interface MurmurationSmokePuff {
  size: number;
  opacity: number;
  offsetX: number;
  offsetY: number;
  offsetZ: number;
}

function hashSample(sample: MurmurationTrailSample): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < 4; index += 1) {
    const component = index === 0
      ? Math.round(sample.time * 1_000)
      : Math.round((index === 1 ? sample.x : index === 2 ? sample.y : sample.z) * 100);
    hash ^= component;
    hash = Math.imul(hash, 0x01000193);
    hash ^= hash >>> 13;
  }
  return hash >>> 0;
}

function stableUnit(seed: number, salt: number): number {
  let value = (seed ^ salt) >>> 0;
  value = Math.imul(value ^ (value >>> 16), 0x7feb352d);
  value = Math.imul(value ^ (value >>> 15), 0x846ca68b);
  return ((value ^ (value >>> 16)) >>> 0) / 0xffffffff;
}

function smoothStep01(value: number): number {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
}

export function getMurmurationSmokeVariation(sample: MurmurationTrailSample): MurmurationSmokeVariation {
  const seed = hashSample(sample);
  const tau = Math.PI * 2;
  return {
    sizeNoise: stableUnit(seed, 0x3a51) * 2 - 1,
    opacity: 0.62 + stableUnit(seed, 0x5e21) * 0.38,
    spacingNoise: stableUnit(seed, 0x84a9) * 2 - 1,
    hueNoise: stableUnit(seed, 0x178f) * 2 - 1,
    saturationNoise: stableUnit(seed, 0x5cb3) * 2 - 1,
    lightnessNoise: stableUnit(seed, 0x927d) * 2 - 1,
    phaseX: stableUnit(seed, 0x6c19) * tau,
    phaseY: stableUnit(seed, 0x9f73) * tau,
    phaseZ: stableUnit(seed, 0xc2b7) * tau,
    rateX: 0.72 + stableUnit(seed, 0x146d) * 0.28,
    rateY: 0.68 + stableUnit(seed, 0x27e3) * 0.32,
    rateZ: 0.74 + stableUnit(seed, 0x4bd1) * 0.26,
  };
}

export function evaluateMurmurationSmokePuff(
  sample: MurmurationTrailSample,
  distanceBehindShip: number,
  ageSeconds: number,
  trailDurationSeconds: number,
  selectedSize: number,
  sizeJitter = MURMURATION_DEFAULT_SMOKE_SIZE_JITTER,
  positionJitter = MURMURATION_DEFAULT_SMOKE_POSITION_JITTER,
  seededVariation?: MurmurationSmokeVariation,
): MurmurationSmokePuff {
  const variation = seededVariation ?? getMurmurationSmokeVariation(sample);
  const safeAge = Math.max(0, Number.isFinite(ageSeconds) ? ageSeconds : 0);
  const safeDistance = Math.max(0, Number.isFinite(distanceBehindShip) ? distanceBehindShip : 0);
  const safeDuration = Math.max(0.001, Number.isFinite(trailDurationSeconds) ? trailDurationSeconds : 0.001);
  const safeSize = Math.min(
    MURMURATION_MAX_TRAIL_DOT_SIZE,
    Math.max(0.2, Number.isFinite(selectedSize) ? selectedSize : 0.85),
  );

  const distanceGrowth = smoothStep01(safeDistance / MURMURATION_SMOKE_GROWTH_DISTANCE);
  const ageGrowth = smoothStep01(safeAge / MURMURATION_SMOKE_GROWTH_AGE_SECONDS);
  const growth = Math.max(distanceGrowth, ageGrowth);
  const safeSizeJitter = Math.min(100, Math.max(0, Number.isFinite(sizeJitter) ? sizeJitter : 0)) / 100;
  const sizeVariation = 1 + variation.sizeNoise * 0.56 * safeSizeJitter;
  const size = Math.min(
    MURMURATION_MAX_TRAIL_DOT_SIZE,
    safeSize * sizeVariation * (0.12 + growth * 0.88),
  );
  const ageFade = Math.pow(Math.max(0, 1 - safeAge / safeDuration), 1.05);
  const driftIn = smoothStep01(safeAge / 0.65);
  const safePositionJitter = Math.min(100, Math.max(0, Number.isFinite(positionJitter) ? positionJitter : 0)) / 50;
  const driftAmplitude = Math.min(0.9, Math.max(0.18, safeSize * 0.42)) * driftIn * safePositionJitter;
  const offsetX = safePositionJitter === 0 ? 0 : (
    Math.sin(safeAge * variation.rateX + variation.phaseX)
      + Math.sin(safeAge * 0.37 + variation.phaseY) * 0.35
  ) * driftAmplitude * 0.55;
  const offsetY = safePositionJitter === 0 ? 0 : (
    Math.sin(safeAge * variation.rateY + variation.phaseY)
      + Math.sin(safeAge * 0.31 + variation.phaseZ) * 0.35
  ) * driftAmplitude * 0.55;
  const offsetZ = safePositionJitter === 0 ? 0 : (
    Math.sin(safeAge * variation.rateZ + variation.phaseZ)
      + Math.sin(safeAge * 0.29 + variation.phaseX) * 0.35
  ) * driftAmplitude * 0.55;

  return {
    size,
    opacity: variation.opacity * ageFade,
    offsetX,
    offsetY,
    offsetZ,
  };
}

export function fillMurmurationSmokeDistancesBehind(
  samples: readonly MurmurationTrailSample[],
  distances: Float32Array,
): void {
  const count = Math.min(samples.length, distances.length);
  let distance = 0;
  for (let index = count - 1; index >= 0; index -= 1) {
    if (index < count - 1) {
      const current = samples[index];
      const next = samples[index + 1];
      distance += Math.hypot(next.x - current.x, next.y - current.y, next.z - current.z);
    }
    distances[index] = distance;
  }
}

export function getMurmurationSmokeSpacingOffset(
  sample: MurmurationTrailSample,
  localSpacing: number,
  spacingJitter: number,
  variation?: MurmurationSmokeVariation,
): number {
  if (!Number.isFinite(localSpacing) || localSpacing <= 0) return 0;
  const jitter = Math.min(100, Math.max(0, Number.isFinite(spacingJitter) ? spacingJitter : 0)) / 100;
  if (jitter === 0) return 0;
  const spacingNoise = variation?.spacingNoise ?? getMurmurationSmokeVariation(sample).spacingNoise;
  return spacingNoise * jitter * localSpacing * 0.18;
}

export function clampMurmurationSmokeOpacity(value: number): number {
  if (!Number.isFinite(value)) return MURMURATION_DEFAULT_SMOKE_OPACITY;
  return Math.round(Math.min(MURMURATION_MAX_SMOKE_OPACITY, Math.max(MURMURATION_MIN_SMOKE_OPACITY, value)));
}

