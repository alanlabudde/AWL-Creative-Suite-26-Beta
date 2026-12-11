/**
 * coupledHarmonograph.ts
 * True compound pendulum: Arm B swings from the fixed centre;
 * Arm A swings from Arm B's tip. Pen = posB + posA.
 */

import { Joint, evaluateCurve, evaluateCurveWrapped, evaluateJointPositions } from './harmonographMath';

export interface CouplingConfig {
  enabled: boolean;
}

export const COUPLING_OFF: CouplingConfig   = { enabled: false };
export const COUPLING_ON:  CouplingConfig   = { enabled: true  };

// Legacy exports kept for any import compatibility
export const PHI = 1.6180339887;
export const COUPLING_SUBTLE   = COUPLING_ON;
export const COUPLING_MODERATE = COUPLING_ON;
export const COUPLING_WILD     = COUPLING_ON;

/** Raw (uncentred) compound pen position at time t: posB + posA. */
export function evaluateCoupledCurveRaw(
  armA: Joint[], armB: Joint[], t: number, config: CouplingConfig
): { x: number; y: number } {
  const posA = evaluateCurve(armA, t);
  if (!config.enabled || armB.length === 0) return posA;
  const posB = evaluateCurve(armB, t);
  return { x: posA.x + posB.x, y: posA.y + posB.y };
}

/** Wrapped torus position of the compound pen at time t. */
export function evaluateCoupledCurve(
  armA: Joint[], armB: Joint[], t: number, config: CouplingConfig, torusSize: number
): { x: number; y: number } {
  if (!config.enabled || armB.length === 0) return evaluateCurveWrapped(armA, t, torusSize);
  const raw = evaluateCoupledCurveRaw(armA, armB, t, config);
  const half = torusSize / 2;
  const x = (((raw.x + half) % torusSize) + torusSize) % torusSize;
  const y = (((raw.y + half) % torusSize) + torusSize) % torusSize;
  return { x, y };
}

/**
 * Returns cumulative joint tip positions for both arms, for the overlay:
 *  - armBPositions: Arm B joints relative to fixed centre (0,0)
 *  - armAPositions: Arm A joints relative to Arm A's own pivot (0,0) — caller offsets by armBTip
 *  - armBTip: the end-point of Arm B (= pivot for Arm A display)
 */
export function evaluateCompoundPositions(
  armA: Joint[], armB: Joint[], t: number, config: CouplingConfig
): {
  armBPositions: { x: number; y: number }[];
  armAPositions: { x: number; y: number }[];
  armBTip: { x: number; y: number };
} {
  const armAPositions = evaluateJointPositions(armA, t);
  if (!config.enabled || armB.length === 0) {
    return { armBPositions: [], armAPositions, armBTip: { x: 0, y: 0 } };
  }
  const armBPositions = evaluateJointPositions(armB, t);
  const last = armBPositions[armBPositions.length - 1];
  const armBTip = last ?? { x: 0, y: 0 };
  return { armBPositions, armAPositions, armBTip };
}

// Legacy – kept so old callers don't break at import time
export function evaluateCoupledJointPositions(
  armA: Joint[], armB: Joint[], t: number, config: CouplingConfig
): { x: number; y: number }[] {
  const { armBTip, armAPositions } = evaluateCompoundPositions(armA, armB, t, config);
  // Return Arm A positions offset by Arm B tip (absolute display positions)
  return armAPositions.map(p => ({ x: p.x + armBTip.x, y: p.y + armBTip.y }));
}

export function computeReferenceAmplitude(joints: Joint[]): { refX: number; refY: number } {
  let refX = 0, refY = 0;
  for (const j of joints) { refX += Math.abs(j.ampX); refY += Math.abs(j.ampY); }
  return { refX: refX > 0 ? refX : 1, refY: refY > 0 ? refY : 1 };
}
