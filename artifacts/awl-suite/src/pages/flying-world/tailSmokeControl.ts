import { MURMURATION_MAX_TRAIL_DOT_SIZE, MURMURATION_MIN_TRAIL_DOT_SIZE } from "./riverMurmuration";

/** Ignite only on entry, so extinguishing during an active boost stays respected. */
export function shouldIgniteTailSmoke(
  wasNuclear: boolean, nuclear: boolean, wasVerticalBoost: boolean, verticalBoost: boolean,
): boolean {
  return (!wasNuclear && nuclear) || (!wasVerticalBoost && verticalBoost);
}

/** Temporary visual size: never write the automatic boost back to the user's slider. */
export function getNuclearSmokeSize(selectedSize: number, forwardY: number, nuclear: boolean): number {
  const base = Math.min(MURMURATION_MAX_TRAIL_DOT_SIZE,
    Math.max(MURMURATION_MIN_TRAIL_DOT_SIZE, Number.isFinite(selectedSize) ? selectedSize : 0.85));
  if (!nuclear) return base;
  const climb = Math.min(1, Math.max(0, Number.isFinite(forwardY) ? forwardY / 0.98 : 0));
  const blend = climb * climb * (3 - 2 * climb);
  return base + (MURMURATION_MAX_TRAIL_DOT_SIZE - base) * blend;
}
