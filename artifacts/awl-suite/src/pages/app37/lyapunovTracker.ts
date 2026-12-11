/**
 * lyapunovTracker.ts
 * Self-contained TypeScript module for computing Finite-Time Lyapunov Exponents (FTLE)
 * using a parallel shadow trajectory.
 *
 * Based on Gemini's design; Math.random() removed — re-injection always uses the
 * existing separation vector rescaled to epsilon (deterministic, flicker-free).
 */

export interface LyapunovConfig {
  /** Initial shadow separation. Range 1e-7–1e-3. Default 1e-5.
   *  Too small → float underflow; too large → leaves the linear regime. */
  epsilon?: number;
  /** Steps between forced re-injections. Range 10–200. Default 50.
   *  Lower = more frequent reset → smoother but less history per sample. */
  reinjectionInterval?: number;
  /** Steps averaged per FTLE window. Range 5–100. Default 20.
   *  Higher = smoother shading; lower = more instantaneous / noisy. */
  windowSteps?: number;
  /** Output contrast multiplier. Range 0.1–5. Default 1.
   *  Higher = wider colour separation between stable and chaotic zones. */
  gain?: number;
  /** Colour midpoint shift. Range -1–1. Default 0.
   *  Positive = push colours toward the "high" end of the gradient. */
  bias?: number;
}

export interface LyapunovState {
  shadowX: number;
  shadowY: number;
  logSum: number;
  windowCount: number;
  stepCount: number;
  lastFtle: number; // cached so warm-up frames reuse the previous window value
}

const EPSILON_DEFAULT          = 1e-5;
const REINJECT_DEFAULT         = 50;
const WINDOW_DEFAULT           = 20;
const GAIN_DEFAULT             = 1.0;
const BIAS_DEFAULT             = 0.0;

export function createLyapunovState(initX = 0.1, initY = 0.1, cfg: LyapunovConfig = {}): LyapunovState {
  const eps = cfg.epsilon ?? EPSILON_DEFAULT;
  return {
    shadowX: initX + eps,
    shadowY: initY,
    logSum: 0,
    windowCount: 0,
    stepCount: 0,
    lastFtle: 0.5,
  };
}

/**
 * Advance one step.
 * Returns updated state and a normalised FTLE value in [0, 1].
 */
export function lyapunovStep(
  state: LyapunovState,
  mainX: number,
  mainY: number,
  nextMainX: number,
  nextMainY: number,
  stepFn: (x: number, y: number) => { x: number; y: number },
  cfg: LyapunovConfig = {},
): { state: LyapunovState; ftle: number } {
  const eps         = cfg.epsilon             ?? EPSILON_DEFAULT;
  const rejectInt   = cfg.reinjectionInterval ?? REINJECT_DEFAULT;
  const window      = cfg.windowSteps         ?? WINDOW_DEFAULT;
  const gain        = cfg.gain                ?? GAIN_DEFAULT;
  const bias        = cfg.bias                ?? BIAS_DEFAULT;

  // Advance shadow through the same map
  const { x: nsx, y: nsy } = stepFn(state.shadowX, state.shadowY);

  // Separation vector from main to shadow (post-step)
  const dx   = nsx - nextMainX;
  const dy   = nsy - nextMainY;
  const dist = Math.hypot(dx, dy);

  const safeDist = Math.max(dist, 1e-12);
  const safeEps  = Math.max(eps, 1e-12);

  // Accumulate log-growth ratio
  const localGrowth = Math.log(safeDist / safeEps);
  const newLogSum   = state.logSum + (isFinite(localGrowth) ? localGrowth : 0);
  const newWinCount = state.windowCount + 1;
  const newStep     = state.stepCount + 1;

  // Compute FTLE when window is full
  let ftle      = state.lastFtle;
  let resetWin  = false;
  if (newWinCount >= window) {
    const avg = newLogSum / newWinCount;
    ftle      = 1 / (1 + Math.exp(-(avg * gain + bias)));
    ftle      = Math.max(0, Math.min(1, ftle));
    resetWin  = true;
  }

  // Re-inject shadow: always rescale along the current separation vector.
  // If separation is degenerate, offset along X axis.
  let rsx: number, rsy: number;
  if (newStep >= rejectInt || dist < 1e-12 || dist > 2.0) {
    // Reset with a clean epsilon offset perpendicular to last motion direction
    if (dist > 1e-12) {
      rsx = nextMainX + (dx / dist) * eps;
      rsy = nextMainY + (dy / dist) * eps;
    } else {
      rsx = nextMainX + eps;
      rsy = nextMainY;
    }
  } else {
    // Rescale to epsilon to keep shadow in tangent space
    const scale = eps / safeDist;
    rsx = nextMainX + dx * scale;
    rsy = nextMainY + dy * scale;
  }

  const shouldReinject = newStep >= rejectInt || dist < 1e-12 || dist > 2.0;

  return {
    ftle,
    state: {
      shadowX:     rsx,
      shadowY:     rsy,
      logSum:      resetWin ? 0 : newLogSum,
      windowCount: resetWin ? 0 : newWinCount,
      stepCount:   shouldReinject ? 0 : newStep,
      lastFtle:    ftle,
    },
  };
}
