/** Yield between expensive fixed steps instead of doing six catch-up steps in
 * one browser frame. Never enlarge dt: collision geometry/accuracy stays fixed.
 * Under overload simulation time intentionally runs slower than wall time.
 */
export const LIVE_FRAME_BUDGET_MS = 10;
export const LIVE_MAX_STEPS = 2;
export function canStepThisFrame(steps: number, elapsedMs: number) {
  return steps < LIVE_MAX_STEPS && (steps === 0 || elapsedMs < LIVE_FRAME_BUDGET_MS);
}

/** A dropped catch-up backlog must not trap the next frame in more catch-up. */
export function retainFrameRemainder(accumulator: number, stepMs: number) {
  return Math.max(0, accumulator % stepMs);
}
