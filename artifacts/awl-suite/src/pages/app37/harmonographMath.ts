/**
 * harmonographMath.ts
 * Core pendulum joint definitions and curve evaluation mathematics.
 */

export interface Joint {
  freqX: number;   // oscillation frequency for X (radians/sec)
  freqY: number;   // oscillation frequency for Y (radians/sec)
  ampX: number;    // amplitude for X (canvas pixels)
  ampY: number;    // amplitude for Y (canvas pixels)
  phaseX: number;  // phase offset for X (radians)
  phaseY: number;  // phase offset for Y (radians)
  dampX: number;   // exponential damping: >0 = decay, <0 = expand, 0 = stable
  dampY: number;
  loop?: boolean;        // when true, amplitude breathes using loopSpeed / loopFloor / loopCeiling
  loopFloor?: number;    // 0–1: minimum amplitude fraction (default 0)
  loopCeiling?: number;  // ≥1: maximum amplitude fraction (default 1.0 = no expansion)
  loopSpeed?: number;    // breathe cycle speed in radians/sec (overrides |damp| when set)
  draws?: boolean;       // when true this joint's tip position is an active drawing pen
}

/**
 * Amplitude envelope at time t for one axis of a joint.
 *   loop=false: exp(-damp * t)  — positive damp = decay, negative = expand
 *   loop=true:  floor + (ceiling - floor) * (1 + cos(speed * t)) / 2
 *     where floor   = loopFloor   ?? 0    (minimum fraction, contracts inward)
 *           ceiling = loopCeiling ?? 1    (maximum fraction, >1 expands beyond nominal amp)
 *           speed   = loopSpeed   ?? |damp|
 */
export function dampEnv(
  damp: number,
  loop: boolean,
  t: number,
  loopFloor?: number,
  loopCeiling?: number,
  loopSpeed?: number,
): number {
  if (loop) {
    const floor   = loopFloor   ?? 0;
    const ceiling = loopCeiling ?? 1;
    const speed   = loopSpeed   ?? Math.abs(damp);
    return floor + (ceiling - floor) * (1 + Math.cos(speed * t)) / 2;
  }
  return Math.exp(-damp * t);
}

/**
 * Evaluates the raw (uncentred, unwrapped) curve position at time t.
 */
export function evaluateCurve(joints: Joint[], t: number): { x: number; y: number } {
  let x = 0, y = 0;
  for (let i = 0; i < joints.length; i++) {
    const j = joints[i];
    const loop = !!j.loop;
    x += j.ampX * dampEnv(j.dampX, loop, t, j.loopFloor, j.loopCeiling, j.loopSpeed) * Math.sin(j.freqX * t + j.phaseX);
    y += j.ampY * dampEnv(j.dampY, loop, t, j.loopFloor, j.loopCeiling, j.loopSpeed) * Math.sin(j.freqY * t + j.phaseY);
  }
  return { x, y };
}

/**
 * Evaluates the curve position at time t, centred on the torus and wrapped to [0, torusSize).
 */
export function evaluateCurveWrapped(
  joints: Joint[],
  t: number,
  torusSize: number,
): { x: number; y: number } {
  const raw = evaluateCurve(joints, t);
  const half = torusSize / 2;
  const x = (((raw.x + half) % torusSize) + torusSize) % torusSize;
  const y = (((raw.y + half) % torusSize) + torusSize) % torusSize;
  return { x, y };
}

/**
 * Evaluates cumulative tip positions for each joint, for animating the arm overlay.
 */
export function evaluateJointPositions(joints: Joint[], t: number): { x: number; y: number }[] {
  const positions: { x: number; y: number }[] = [];
  let cx = 0, cy = 0;
  for (let i = 0; i < joints.length; i++) {
    const j = joints[i];
    const loop = !!j.loop;
    cx += j.ampX * dampEnv(j.dampX, loop, t, j.loopFloor, j.loopCeiling, j.loopSpeed) * Math.sin(j.freqX * t + j.phaseX);
    cy += j.ampY * dampEnv(j.dampY, loop, t, j.loopFloor, j.loopCeiling, j.loopSpeed) * Math.sin(j.freqY * t + j.phaseY);
    positions.push({ x: cx, y: cy });
  }
  return positions;
}
