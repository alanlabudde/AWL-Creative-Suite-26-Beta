/**
 * harmonographStepper.ts
 * Incremental curve stepper supporting coupled arms, speed calculation,
 * curvature estimation, and dash management.
 */

import { Joint } from './harmonographMath';
import { DashConfig, advanceDash } from './dashLogic';
import { CouplingConfig, evaluateCoupledCurve } from './coupledHarmonograph';
import { continuousTorusStep } from '../app6/torusWrap';

export interface StepperState {
  t: number;
  unwrappedPos: { x: number; y: number };
  wrappedPos: { x: number; y: number };
  dashAccum: number;
  penDown: boolean;
  dashOnThresh: number;
  dashOffThresh: number;
  /** Direction of the last drawn segment, for curvature estimation. */
  prevDirX: number;
  prevDirY: number;
  /** Speed of the previous segment — used to compute acceleration. */
  prevSpeed: number;
}

export interface DrawnSegment {
  x0: number; y0: number;
  x1: number; y1: number;
  penDown: boolean;
  /** speed = segmentLength / dt — high near fast arcs, low near turning nodes */
  speed: number;
  /** accel = |Δspeed| / dt — high when the pen is accelerating or braking */
  accel: number;
  /**
   * curvature = angle change (radians) between this segment and the previous one.
   * 0 = dead straight, π = full reversal at a node.
   * High near Lissajous turning-points; low on long sweeping arcs.
   */
  curvature: number;
}

/** Creates initial stepper state, optionally starting at a given t offset. */
export function createStepperState(
  torusSize: number,
  armA: Joint[],
  armB: Joint[],
  couplingConfig: CouplingConfig,
  dashConfig?: DashConfig,
  t0 = 0
): StepperState {
  const dc = dashConfig ?? { enabled: false, onLength: 20, offLength: 10, grEnabled: false };
  const initialWrapped = evaluateCoupledCurve(armA, armB, t0, couplingConfig, torusSize);
  return {
    t: t0,
    unwrappedPos: { x: initialWrapped.x, y: initialWrapped.y },
    wrappedPos: initialWrapped,
    dashAccum: 0,
    penDown: true,
    dashOnThresh: dc.onLength,
    dashOffThresh: dc.offLength,
    prevDirX: 1,
    prevDirY: 0,
    prevSpeed: 0,
  };
}

/** Advances the stepper by nSteps, returns updated state + produced segments. */
export function advanceSteps(
  state: StepperState,
  armA: Joint[],
  armB: Joint[],
  couplingConfig: CouplingConfig,
  dt: number,
  nSteps: number,
  dashConfig: DashConfig,
  torusSize: number
): StepperState & { segments: DrawnSegment[] } {
  let { t, unwrappedPos, wrappedPos, dashAccum, penDown, dashOnThresh, dashOffThresh,
        prevDirX, prevDirY, prevSpeed } = state;
  const segments: DrawnSegment[] = [];

  for (let i = 0; i < nSteps; i++) {
    t += dt;
    const nextWrapped = evaluateCoupledCurve(armA, armB, t, couplingConfig, torusSize);

    // Use minimum-image convention to keep the unwrapped path continuous
    const step = continuousTorusStep(
      unwrappedPos.x, unwrappedPos.y,
      nextWrapped.x, nextWrapped.y,
      torusSize
    );
    const nextUnwrapped = { x: step.unwrappedX, y: step.unwrappedY };

    const dx = nextUnwrapped.x - unwrappedPos.x;
    const dy = nextUnwrapped.y - unwrappedPos.y;
    const segmentLength = Math.sqrt(dx * dx + dy * dy);
    const speed = dt > 0 ? segmentLength / dt : 0;
    const accel = dt > 0 ? Math.abs(speed - prevSpeed) / dt : 0;

    // Guard: if min-image convention picked the wrong direction (can happen when
    // combined arm amplitude causes the position to move > TORUS_SIZE/2 in one step),
    // the resulting segment would streak across the canvas. Lift the pen instead.
    const CROSSOVER_THRESHOLD = torusSize * 0.45;
    const isCrossover = Math.abs(dx) > CROSSOVER_THRESHOLD || Math.abs(dy) > CROSSOVER_THRESHOLD;

    // Curvature: angle change between this segment and the previous direction.
    // Ranges 0 (straight) to π (full reversal at a node).
    let curvature = 0;
    if (segmentLength > 0.001) {
      const curDirX = dx / segmentLength;
      const curDirY = dy / segmentLength;
      // dot product → cos(angle); clamp for floating-point safety
      const dot = Math.max(-1, Math.min(1, prevDirX * curDirX + prevDirY * curDirY));
      curvature = Math.acos(dot);
      prevDirX = curDirX;
      prevDirY = curDirY;
    }

    // Save pen state BEFORE potential dash toggle (this segment uses the pre-toggle state)
    const prePenDown = penDown;

    if (dashConfig.enabled && segmentLength > 0) {
      const dr = advanceDash(dashAccum, penDown, dashOnThresh, dashOffThresh, segmentLength, dashConfig);
      dashAccum = dr.newAccum;
      penDown = dr.newPenDown;
      dashOnThresh = dr.newOnThresh;
      dashOffThresh = dr.newOffThresh;
    }

    segments.push({
      x0: unwrappedPos.x,
      y0: unwrappedPos.y,
      x1: nextUnwrapped.x,
      y1: nextUnwrapped.y,
      penDown: prePenDown && !isCrossover,
      speed,
      accel,
      curvature,
    });

    prevSpeed = speed;
    unwrappedPos = nextUnwrapped;
    wrappedPos = nextWrapped;
  }

  return {
    t, unwrappedPos, wrappedPos,
    dashAccum, penDown, dashOnThresh, dashOffThresh,
    prevDirX, prevDirY, prevSpeed,
    segments,
  };
}
