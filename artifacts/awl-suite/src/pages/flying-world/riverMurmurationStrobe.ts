export type MurmurationStrobeState = "black" | "white" | "base";

export const MURMURATION_STROBE_PERIOD_SECONDS = 1.2;
export const MURMURATION_SLOW_STROBE_SECONDS = 2.4;
export const MURMURATION_FAST_STROBE_SECONDS = 0.8;
const BLACK_FLASH_SECONDS = 0.07;
const WHITE_FLASH_START_SECONDS = 0.17;
const WHITE_FLASH_END_SECONDS = 0.24;

/** At most 1.25 black/white cycles per second, including at contact distance. */
export function getMurmurationStrobePeriod(shipProximity: number): number {
  const proximity = Number.isFinite(shipProximity) ? Math.min(1, Math.max(0, shipProximity)) : 0;
  return MURMURATION_SLOW_STROBE_SECONDS
    + (MURMURATION_FAST_STROBE_SECONDS - MURMURATION_SLOW_STROBE_SECONDS) * proximity;
}

/**
 * Black/white/base states in a reference cycle. The renderer advances each
 * parent's phase at its own proximity-dependent rate before querying this.
 */
export function getMurmurationStrobeState(timeSeconds: number): MurmurationStrobeState {
  const safeTime = Number.isFinite(timeSeconds) ? Math.max(0, timeSeconds) : 0;
  const phase = safeTime % MURMURATION_STROBE_PERIOD_SECONDS;
  if (phase < BLACK_FLASH_SECONDS) return "black";
  if (phase >= WHITE_FLASH_START_SECONDS && phase < WHITE_FLASH_END_SECONDS) return "white";
  return "base";
}
