/**
 * attractorMath.ts
 * Clifford and De Jong strange attractor math, evaluation, validation, and auto-morphing engine.
 * Includes 9-mode biomorphic formula system (off / absfold / tanh / sin2 / itersin / cot / gumowski / fm / harmonic).
 * Each emitted point carries vel + accel + angular + lyapunov for the velocity-colour layer.
 */
import { type LyapunovState, createLyapunovState, lyapunovStep } from './lyapunovTracker';

export type AttractorType = 'clifford' | 'dejong';

/**
 * Biomorphic formula mode applied to the sin() terms of the attractor.
 * At bioBlend=0 every mode is identical to the standard attractor.
 * At bioBlend=1 the sin() terms are fully replaced by the selected function.
 *
 *  off       — no modification (standard sin/cos)
 *  absfold   — |sin(v)|          classic Pickover biomorph: folds negative lobes → dense seams
 *  tanh      — tanh(v)           soft flat walls at ±1
 *  sin2      — sgn(sin)·sin²     pinched density nodes at zero crossings
 *  itersin   — sin(sin(v))       double-applied sin: compressed range, finer texture
 *  cot       — clamp(cot(v),±C)  bright needle spines at pole locations; C=bioP1
 *  gumowski  — Gumowski-Mira f   soap-bubble compartments; α=bioP1 ∈[-1,1]
 *  fm        — sin(v+sin(v·f))   FM synthesis feathering; f=round(bioP1) ∈[1,8]
 *  harmonic  — sin(v)+ε·sin(n·v) fine-striation feathering; ε=bioP1, n=round(bioP2)
 */
export type BioMode = 'off' | 'absfold' | 'tanh' | 'sin2' | 'itersin' | 'cot' | 'gumowski' | 'fm' | 'harmonic';

export interface AttractorParams {
  type: AttractorType;
  a: number;
  b: number;
  c: number;
  d: number;
  /** Legacy alias — kept for old preset compatibility. Equal to bioBlend when bioMode='tanh'. */
  tanhWeight: number;
  /** Which biomorphic mode to apply to sin() terms. Default 'off'. */
  bioMode: BioMode;
  /** Blend 0→standard sin, 1→full selected mode. Default 0. */
  bioBlend: number;
  /**
   * Mode-specific param 1:
   *   cot      → clamp strength C (0.5–5,  default 3)
   *   gumowski → α             (-1–1,  default 0)
   *   fm       → frequency f   (1–8,   default 2)
   *   harmonic → depth ε       (0–0.3, default 0.1)
   */
  bioP1: number;
  /**
   * Mode-specific param 2:
   *   harmonic → harmonic order n (2–16, default 6)
   *   all other modes: unused
   */
  bioP2: number;
}

/** One rendered point with all four velocity-colour channels. */
export interface EnhancedPoint {
  x: number;
  y: number;
  vel: number;       // step distance in attractor space
  accel: number;     // |vel − prevVel|
  angular: number;   // |sin(turning angle)| ∈ [0, 1]
  lyapunov: number;  // FTLE normalised to [0, 1] via sigmoid
}

export interface AttractorState {
  params: AttractorParams;
  x: number;
  y: number;
  morphTarget: AttractorParams | null;
  morphSpeed: number;
  seed?: number;
  // Velocity-enhancement state (all optional; initialised on first advanceAttractor call)
  _prevVel?: number;
  _prevDx?: number;
  _prevDy?: number;
  _lyap?: LyapunovState;
}

/** Default extra-param values for each mode (used when switching modes in UI). */
export const BIO_MODE_DEFAULTS: Record<BioMode, { bioP1: number; bioP2: number }> = {
  off:      { bioP1: 0,   bioP2: 0  },
  absfold:  { bioP1: 0,   bioP2: 0  },
  tanh:     { bioP1: 0,   bioP2: 0  },
  sin2:     { bioP1: 0,   bioP2: 0  },
  itersin:  { bioP1: 0,   bioP2: 0  },
  cot:      { bioP1: 3,   bioP2: 0  },
  gumowski: { bioP1: 0,   bioP2: 0  },
  fm:       { bioP1: 2,   bioP2: 0  },
  harmonic: { bioP1: 0.1, bioP2: 6  },
};

const DEFAULT_PARAMS: Pick<AttractorParams, 'tanhWeight' | 'bioMode' | 'bioBlend' | 'bioP1' | 'bioP2'> = {
  tanhWeight: 0,
  bioMode:    'off',
  bioBlend:   0,
  bioP1:      0,
  bioP2:      0,
};

// ── Simple LCG ────────────────────────────────────────────────────────────────

function createLcg(seed: number) {
  let s = seed >>> 0;
  return {
    next(): number {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    }
  };
}

// ── Biomorphic formula engine ─────────────────────────────────────────────────

/**
 * Apply a biomorphic formula mode to a sin() argument.
 *
 * All returned values are bounded to [-1, 1] — divergence is impossible regardless
 * of parameter values.  t=0 always returns the standard Math.sin(v).
 *
 * @param v    The raw argument (e.g. a*currY)
 * @param mode The selected BioMode
 * @param p1   Mode-specific param 1
 * @param p2   Mode-specific param 2
 * @param t    Blend factor 0→1 (0 = pure sin, 1 = full mode)
 */
function applyBioMode(v: number, mode: BioMode, p1: number, p2: number, t: number): number {
  if (t === 0 || mode === 'off') return Math.sin(v);

  let target: number;

  switch (mode) {

    case 'absfold':
      // |sin(v)| — folds negative lobes to positive.
      // Creates dense bright seams at every zero crossing (classic Pickover biomorph).
      // Range [0, 1]; blend with standard sin gives [−(1−t), 1].
      target = Math.abs(Math.sin(v));
      break;

    case 'tanh':
      // tanh(v) — soft saturation wall. Range (-1, 1).
      target = Math.tanh(v);
      break;

    case 'sin2':
      // sign(sin(v))·sin²(v) — squashes amplitude near ±1, concentrates density at crossings.
      // Range [-1, 1].
      { const s = Math.sin(v); target = Math.sign(s) * s * s; }
      break;

    case 'itersin':
      // sin(sin(v)) — double application. Outer sin compresses ±0.841 output of inner sin
      // to ±sin(0.841)≈±0.746, creating finer texture near the boundary.
      target = Math.sin(Math.sin(v));
      break;

    case 'cot': {
      // clamp(cos(v)/sin(v), ±C) normalized to [-1, 1].
      // Poles at multiples of π become bright needle spines in the attractor cloud.
      // p1 = C (clamp strength, default 3).
      const C = Math.max(0.5, p1 || 3);
      const sinV = Math.sin(v);
      const raw = sinV !== 0 ? Math.cos(v) / sinV : C;
      target = Math.max(-1, Math.min(1, raw / C));
      break;
    }

    case 'gumowski': {
      // Signed Gumowski-Mira: F(u) = α·u + 2(1−α)·u·|u| / (1+u²)
      // Using u = sin(v) keeps the domain in [−1,1] and the formula antisymmetric
      // (F(−u) = −F(u)) so the attractor stays symmetric and doesn't collapse.
      // At α=0: F(u) = 2u·|u|/(1+u²) — a smooth S-curve with bubble-like flatness near ±1.
      // p1 = α ∈ [−1, 1] (default 0).
      const alpha = Math.max(-1, Math.min(1, p1));
      const u = Math.sin(v);
      const gum = alpha * u + 2 * (1 - alpha) * u * Math.abs(u) / (1 + u * u);
      target = Math.max(-1, Math.min(1, gum));
      break;
    }

    case 'fm': {
      // FM synthesis: sin(v + sin(v·f))
      // Phase-modulated sin — inner oscillator sin(v·f) shifts the phase of the outer sin.
      // Higher f = more sidebands = denser feathery filaments on attractor edges.
      // p1 = f, integer 1–8 (default 2).
      const f = Math.max(1, Math.round(p1 || 2));
      target = Math.sin(v + Math.sin(v * f));
      // Output is a sin of a real number → already in [-1,1].
      break;
    }

    case 'harmonic': {
      // sin(v) + ε·sin(n·v) — additive harmonic perturbation.
      // The high-frequency sin(n·v) ripple creates fine striations (feather barbs) on the attractor.
      // p1 = ε ∈ [0, 0.3] depth, p2 = n ∈ [2, 16] harmonic order.
      const eps = Math.max(0, Math.min(0.5, p1 || 0.1));
      const n   = Math.max(2, Math.round(p2 || 6));
      const raw = Math.sin(v) + eps * Math.sin(n * v);
      // Normalize: amplitude can reach 1+eps; clamp back to [-1,1].
      target = Math.max(-1, Math.min(1, raw / (1 + eps)));
      break;
    }

    default:
      return Math.sin(v);
  }

  return Math.sin(v) * (1 - t) + target * t;
}

// ── Public API ────────────────────────────────────────────────────────────────

export function createAttractorState(params: AttractorParams, seed?: number): AttractorState {
  return {
    params: { ...params },
    x: 0.1,
    y: 0.1,
    morphTarget: null,
    morphSpeed: 0.005,
    seed: seed !== undefined ? seed : 1337,
  };
}

/**
 * Advance the attractor by nIter steps.
 * Returns updated state + canvas-space EnhancedPoints (vel / accel / angular / lyapunov).
 */
export function advanceAttractor(
  state: AttractorState,
  nIter: number,
  canvasSize: number,
  originX: number,
  originY: number,
  zoom: number = 1,
  stretchX: number = 1,
  stretchY: number = 1,
): { state: AttractorState; points: EnhancedPoint[] } {
  let currX = state.x;
  let currY = state.y;
  const { type, a, b, c, d } = state.params;
  const points: EnhancedPoint[] = [];

  const halfCanvas = canvasSize / 2;
  const baseScale  = canvasSize * 0.40 * zoom;
  const normFactor = type === 'clifford' ? 2.5 : 2.0;
  const scaleX = baseScale * stretchX / normFactor;
  const scaleY = baseScale * stretchY / normFactor;

  const mode  = state.params.bioMode  ?? 'off';
  const blend = Math.min(1, Math.max(0, state.params.bioBlend ?? 0));
  const p1    = state.params.bioP1 ?? 0;
  const p2    = state.params.bioP2 ?? 0;

  // One-step math function used by the Lyapunov shadow tracker
  const stepMath = (x: number, y: number) => {
    let nx: number, ny: number;
    if (type === 'clifford') {
      nx = applyBioMode(a * y, mode, p1, p2, blend) + c * Math.cos(a * x);
      ny = applyBioMode(b * x, mode, p1, p2, blend) + d * Math.cos(b * y);
    } else {
      nx = applyBioMode(a * y, mode, p1, p2, blend) - Math.cos(b * x);
      ny = applyBioMode(c * x, mode, p1, p2, blend) - Math.cos(d * y);
    }
    return { x: nx, y: ny };
  };

  // Velocity-enhancement persistent state (initialised once, then carried in state)
  let prevVel  = state._prevVel ?? 0;
  let prevDx   = state._prevDx  ?? 0;
  let prevDy   = state._prevDy  ?? 0;
  let lyap     = state._lyap    ?? createLyapunovState(currX, currY);

  for (let i = 0; i < nIter; i++) {
    const { x: nextX, y: nextY } = stepMath(currX, currY);

    const dx  = nextX - currX;
    const dy  = nextY - currY;
    const vel = Math.hypot(dx, dy);

    // Acceleration: absolute rate-of-change of speed
    const accel = Math.abs(vel - prevVel);

    // Angular velocity: |sin(turning angle)| via 2-D cross product
    const prevMag = Math.hypot(prevDx, prevDy);
    const curMag  = Math.hypot(dx, dy);
    const angular = (prevMag > 1e-9 && curMag > 1e-9)
      ? Math.abs(prevDx * dy - prevDy * dx) / (prevMag * curMag)
      : 0;

    // Lyapunov FTLE via shadow trajectory
    const { state: nextLyap, ftle } = lyapunovStep(
      lyap, currX, currY, nextX, nextY, stepMath,
    );
    lyap    = nextLyap;
    prevVel = vel;
    prevDx  = dx;
    prevDy  = dy;
    currX   = nextX;
    currY   = nextY;

    if (isNaN(currX) || isNaN(currY) || Math.abs(currX) > 10 || Math.abs(currY) > 10) {
      currX = 0.1; currY = 0.1;
      lyap = createLyapunovState(0.1, 0.1);
    }

    const canvasX = originX + halfCanvas + currX * scaleX;
    const canvasY = originY + halfCanvas + currY * scaleY;
    points.push({ x: canvasX, y: canvasY, vel, accel, angular, lyapunov: ftle });
  }

  return {
    state: { ...state, x: currX, y: currY, _prevVel: prevVel, _prevDx: prevDx, _prevDy: prevDy, _lyap: lyap },
    points,
  };
}

/**
 * Find a visually interesting random parameter set for the given attractor type.
 * Runs warmup + sample iterations, rejecting boring or divergent sets.
 */
export function randomizeAttractor(type: AttractorType, seed?: number): AttractorParams {
  const lcg = createLcg(seed !== undefined ? seed : Math.floor(Math.random() * 1000000));
  const maxAttempts = 200;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    let a: number, b: number, c: number, d: number;

    if (type === 'clifford') {
      a = (lcg.next() * 6.0) - 3.0;
      b = (lcg.next() * 6.0) - 3.0;
      c = (lcg.next() * 6.0) - 3.0;
      d = (lcg.next() * 6.0) - 3.0;
    } else {
      a = (lcg.next() * 2.0 * Math.PI) - Math.PI;
      b = (lcg.next() * 2.0 * Math.PI) - Math.PI;
      c = (lcg.next() * 2.0 * Math.PI) - Math.PI;
      d = (lcg.next() * 2.0 * Math.PI) - Math.PI;
    }

    let rx = 0.1, ry = 0.1, diverged = false;
    const samplesX: number[] = [], samplesY: number[] = [];

    for (let i = 0; i < 500; i++) {
      const nx = type === 'clifford'
        ? Math.sin(a * ry) + c * Math.cos(a * rx)
        : Math.sin(a * ry) - Math.cos(b * rx);
      const ny = type === 'clifford'
        ? Math.sin(b * rx) + d * Math.cos(b * ry)
        : Math.sin(c * rx) - Math.cos(d * ry);
      rx = nx; ry = ny;
      if (isNaN(rx) || isNaN(ry) || Math.abs(rx) > 8 || Math.abs(ry) > 8) { diverged = true; break; }
    }
    if (diverged) continue;

    for (let i = 0; i < 3000; i++) {
      const nx = type === 'clifford'
        ? Math.sin(a * ry) + c * Math.cos(a * rx)
        : Math.sin(a * ry) - Math.cos(b * rx);
      const ny = type === 'clifford'
        ? Math.sin(b * rx) + d * Math.cos(b * ry)
        : Math.sin(c * rx) - Math.cos(d * ry);
      rx = nx; ry = ny;
      if (isNaN(rx) || isNaN(ry) || Math.abs(rx) > 8 || Math.abs(ry) > 8) { diverged = true; break; }
      samplesX.push(rx); samplesY.push(ry);
    }
    if (diverged) continue;

    const meanX = samplesX.reduce((s, v) => s + v, 0) / samplesX.length;
    const meanY = samplesY.reduce((s, v) => s + v, 0) / samplesY.length;
    const stdX  = Math.sqrt(samplesX.reduce((s, v) => s + (v - meanX) ** 2, 0) / samplesX.length);
    const stdY  = Math.sqrt(samplesY.reduce((s, v) => s + (v - meanY) ** 2, 0) / samplesY.length);
    const boxW  = Math.max(...samplesX) - Math.min(...samplesX);
    const boxH  = Math.max(...samplesY) - Math.min(...samplesY);

    if (stdX < 0.15 || stdY < 0.15 || boxW < 0.5 || boxH < 0.5) continue;

    return { type, a, b, c, d, ...DEFAULT_PARAMS };
  }

  if (type === 'clifford') return { type: 'clifford', a: -1.4, b: 1.6,   c:  1.0,  d:  0.7,  ...DEFAULT_PARAMS };
  else                     return { type: 'dejong',   a: -2.24, b: 0.43, c: -0.65, d: -2.43, ...DEFAULT_PARAMS };
}

/**
 * Nudge params one step toward morphTarget.
 * Automatically picks a new random target when reached.
 */
export function morphStep(state: AttractorState): AttractorState {
  if (!state.morphTarget || state.morphSpeed <= 0) return state;

  const target = state.morphTarget;
  const speed  = state.morphSpeed;
  const current = { ...state.params };
  if (current.type !== target.type) current.type = target.type;

  let reached = true;
  const nudge = (curr: number, tgt: number): number => {
    const diff = tgt - curr;
    if (Math.abs(diff) <= speed) return tgt;
    reached = false;
    return curr + Math.sign(diff) * speed;
  };

  current.a          = nudge(current.a,          target.a);
  current.b          = nudge(current.b,          target.b);
  current.c          = nudge(current.c,          target.c);
  current.d          = nudge(current.d,          target.d);
  current.bioBlend   = nudge(current.bioBlend   ?? 0, target.bioBlend   ?? 0);
  current.bioP1      = nudge(current.bioP1      ?? 0, target.bioP1      ?? 0);
  current.bioP2      = nudge(current.bioP2      ?? 0, target.bioP2      ?? 0);
  // tanhWeight kept in sync with bioBlend for preset compat
  current.tanhWeight = current.bioBlend;

  if (reached) {
    const newTarget = randomizeAttractor(current.type, state.seed ? state.seed + 1 : undefined);
    return { ...state, params: current, morphTarget: newTarget, x: 0.1, y: 0.1, seed: state.seed ? state.seed + 1 : undefined };
  }

  return { ...state, params: current };
}
