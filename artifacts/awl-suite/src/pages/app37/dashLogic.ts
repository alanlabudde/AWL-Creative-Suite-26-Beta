/**
 * dashLogic.ts
 * Dash / gap arc-length accumulator with optional golden-ratio asymmetric growth.
 */

export const PHI = 1.6180339887;

export interface DashConfig {
  enabled: boolean;
  onLength: number;    // base dash-on length in pixels
  offLength: number;   // base dash-off length in pixels
  grEnabled: boolean;  // golden-ratio asymmetric mode (ON grows ×φ, OFF shrinks ÷φ)
}

export const DEFAULT_DASH_CONFIG: DashConfig = {
  enabled: false,
  onLength: 20,
  offLength: 10,
  grEnabled: false,
};

/**
 * Advance the dash accumulator by one segment length.
 * Returns updated state; does not mutate inputs.
 */
export function advanceDash(
  dashAccum: number,
  penDown: boolean,
  dashOnThresh: number,
  dashOffThresh: number,
  segmentLength: number,
  config: DashConfig
): {
  newAccum: number;
  newPenDown: boolean;
  newOnThresh: number;
  newOffThresh: number;
} {
  let accum = dashAccum + segmentLength;
  let pd = penDown;
  let onThresh = dashOnThresh;
  let offThresh = dashOffThresh;

  const thresh = pd ? onThresh : offThresh;
  if (accum >= thresh) {
    const wasDown = pd;
    pd = !pd;
    accum = 0;
    if (config.grEnabled) {
      if (wasDown) {
        // Dash just completed → grow next ON length
        onThresh = onThresh * PHI;
      } else {
        // Gap just completed → shrink next OFF length
        offThresh = offThresh / PHI;
      }
    }
  }

  return { newAccum: accum, newPenDown: pd, newOnThresh: onThresh, newOffThresh: offThresh };
}
