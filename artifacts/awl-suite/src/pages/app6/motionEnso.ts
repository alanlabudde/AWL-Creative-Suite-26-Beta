import { ENSO_SPEED_REFERENCE_MAX, ENSO_SPEED_REFERENCE_MIN, getEnsoWidthForSpeed } from "./ensoBrush";
import type { EnsoStroke } from "./ensoBrush";
import type { EnsoPalette } from "./ensoStyle";

export interface MotionSpeedRange {
  min: number;
  max: number;
  totalDistance?: number;
  previousSample?: EnsoStroke["points"][number];
}

/** Open-ended progress scalar: stable for a sample across successive streamed segments. */
export function getMotionTrailProgress(distance: number): number {
  const safeDistance = Math.max(0, Number.isFinite(distance) ? distance : 0);
  return safeDistance / (safeDistance + 1200);
}

/** Maps a wrapped coordinate to the periodic image nearest an unwrapped reference. */
export function unwrapMotionCoordinate(value: number, reference: number, torusSize: number): number {
  return value + Math.round((reference - value) / torusSize) * torusSize;
}

export interface MotionEnsoSettings {
  color: string;
  width: number;
  opacity: number;
  dryBrush: number;
  velocitySensitive: boolean;
  velocityResponse: number;
  seed: number;
  velocityWidth: boolean;
  velocityWidthMin: number;
  velocityWidthMax: number;
  velocityWidthReverse: boolean;
  bristleSpread: number;
  bristleOpacityVariation: number;
  bristleDiameter: number;
  bristleCount: number;
  outerBristlesThin: boolean;
  palette: EnsoPalette;
  secondaryColor: string;
  inkDepletion: boolean;
  opacityFade: number;
  /** The shared pipeline may override speed width, e.g. Size Jitter. */
  resolvedWidth?: number;
}

/** Maps real physics speed to Enso's shared fixed speed domain using this trail's observed range. */
export function normalizeMotionSpeed(speed: number, range: MotionSpeedRange): number {
  const safeSpeed = Number.isFinite(speed) ? Math.max(0, speed) : 0;
  range.min = Math.min(range.min, safeSpeed);
  range.max = Math.max(range.max, safeSpeed);
  const span = range.max - range.min;
  const normalized = span > 1e-8 ? (safeSpeed - range.min) / span : 0;
  return ENSO_SPEED_REFERENCE_MIN +
    Math.max(0, Math.min(1, normalized)) *
      (ENSO_SPEED_REFERENCE_MAX - ENSO_SPEED_REFERENCE_MIN);
}

/** Creates one bounded motion leg with an optional preceding tangent sample. */
export function createStreamingMotionStroke(
  from: { x: number; y: number },
  to: { x: number; y: number },
  actualSpeed: number,
  range: MotionSpeedRange,
  settings: MotionEnsoSettings,
  before?: { x: number; y: number },
  fromSpeed = actualSpeed,
  beforeSpeed = fromSpeed,
): EnsoStroke {
  const pointFor = (point: { x: number; y: number }, physicalSpeed: number, distance: number,
    paintDistance: number) => {
    const pointerSpeed = normalizeMotionSpeed(physicalSpeed, range);
    const speedFactor = (pointerSpeed - ENSO_SPEED_REFERENCE_MIN) /
      (ENSO_SPEED_REFERENCE_MAX - ENSO_SPEED_REFERENCE_MIN);
    const speed = settings.velocitySensitive ? 0.35 + 0.65 * speedFactor : 0.35;
    const velocityWidth = settings.resolvedWidth ?? (settings.velocityWidth
      ? getEnsoWidthForSpeed(pointerSpeed, settings.velocityWidthMin, settings.velocityWidthMax,
        settings.velocityWidthReverse)
      : undefined);
    return { ...point, speed, pointerSpeed, velocityWidth,
      t: getMotionTrailProgress(distance), paintDistance };
  };
  const legDistance = Math.hypot(to.x - from.x, to.y - from.y);
  const distanceBefore = range.totalDistance ?? 0;
  range.totalDistance = distanceBefore + legDistance;
  const beforeDistance = before
    ? Math.max(0, distanceBefore - Math.hypot(from.x - before.x, from.y - before.y))
    : distanceBefore;
  const points = before
    ? [
        pointFor(before, beforeSpeed, beforeDistance, beforeDistance),
        { ...pointFor(from, fromSpeed, distanceBefore, distanceBefore),
          ...range.previousSample, ...from, hardCut: true },
        pointFor(to, actualSpeed, range.totalDistance, range.totalDistance),
      ]
    : [
        { ...pointFor(from, fromSpeed, distanceBefore, distanceBefore),
          ...range.previousSample, ...from, hardCut: true },
        pointFor(to, actualSpeed, range.totalDistance, range.totalDistance),
      ];
  // Carry the rendered width/ink sample as well as the incoming tangent context.
  range.previousSample = points[points.length - 1];
  return {
    points,
    ...settings,
    velocityWidth: settings.velocityWidth || settings.resolvedWidth !== undefined,
    opacity: settings.opacity,
    streaming: true,
    streamingStartIndex: before ? 1 : 0,
  };
}
