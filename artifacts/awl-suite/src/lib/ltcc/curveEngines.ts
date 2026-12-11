import type { CurveEngine, CurveEngineKind, EdgeCurve, Vec3 } from './types';

const EPS = 1e-10;
const SHORT_EDGE = 1e-6;
// When the tangent is almost parallel to its chord, a mathematically valid
// arc can have an enormous radius and a nearly-zero sweep. Treat that case
// as straight instead of letting a tiny local edge create huge bounds.
const MAX_BIARC_RADIUS_RATIO = 24;
const MAX_ARC_RADIUS_RATIO = 80;
const Z_AXIS: Vec3 = { x: 0, y: 0, z: 1 };
const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const scale = (v: Vec3, n: number): Vec3 => ({ x: v.x * n, y: v.y * n, z: v.z * n });
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
const length = (v: Vec3) => Math.hypot(v.x, v.y, v.z);
const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => add(scale(a, 1 - t), scale(b, t));
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));

function normalize(v: Vec3, fallback: Vec3 = { x: 1, y: 0, z: 0 }): Vec3 {
  const size = length(v);
  return size > EPS ? scale(v, 1 / size) : fallback;
}

function effectiveT1(curve: EdgeCurve): Vec3 {
  if (!curve.inflect) return normalize(curve.t1, normalize(sub(curve.p1, curve.p0)));
  const chord = normalize(sub(curve.p1, curve.p0));
  return normalize(sub(scale(chord, 2 * dot(curve.t1, chord)), curve.t1), chord);
}

function sample(engine: CurveEngine, curve: EdgeCurve, segments: number): Vec3[] {
  const n = Math.max(1, Math.min(4096, Math.floor(segments) || 1));
  return Array.from({ length: n + 1 }, (_, i) => engine.eval(curve, i / n));
}

function normal(engine: CurveEngine, curve: EdgeCurve, t: number, faceNormal = Z_AXIS): Vec3 {
  return normalize(cross(normalize(faceNormal, Z_AXIS), engine.tangent(curve, t)));
}

export const StraightEngine: CurveEngine = {
  kind: 'straight',
  eval(curve, t) { return lerp(curve.p0, curve.p1, clamp01(t)); },
  tangent(curve) { return normalize(sub(curve.p1, curve.p0)); },
  normal(curve, t, faceNormal = Z_AXIS) { return normal(this, curve, t, faceNormal); },
  split(curve, t) {
    const u = clamp01(t), mid = this.eval(curve, u), dir = this.tangent(curve, u);
    return [
      { ...curve, p1: mid, t0: dir, t1: dir, inflect: false },
      { ...curve, p0: mid, t0: dir, t1: dir, inflect: false },
    ];
  },
  sample(curve) { return [curve.p0, curve.p1]; },
  toSvgSegment(curve) { return `L ${curve.p1.x} ${curve.p1.y}`; },
};

function bezierControls(curve: EdgeCurve): [Vec3, Vec3, Vec3, Vec3] {
  const chord = length(sub(curve.p1, curve.p0));
  if (!Number.isFinite(chord) || chord < SHORT_EDGE) return [curve.p0, curve.p0, curve.p1, curve.p1];
  const tension = Math.max(0, Math.min(2, Number.isFinite(curve.tension) ? curve.tension : 0.33));
  // For a 90° quarter-circle arc, the cubic Bézier handle length is
  // (4/3)*(sqrt(2)-1)*R ≈ 0.3905*chord, which matches tension 0.55 * 0.71.
  const handle = Math.min(1.1, tension * 0.71) * chord;
  return [
    curve.p0,
    add(curve.p0, scale(normalize(curve.t0), handle)),
    sub(curve.p1, scale(effectiveT1(curve), handle)),
    curve.p1,
  ];
}

function evalBezier(curve: EdgeCurve, t: number): Vec3 {
  const [p0, p1, p2, p3] = bezierControls(curve), u = 1 - clamp01(t);
  return add(add(scale(p0, u ** 3), scale(p1, 3 * u * u * t)),
    add(scale(p2, 3 * u * t * t), scale(p3, t ** 3)));
}

export const BezierEngine: CurveEngine = {
  kind: 'bezier',
  eval: evalBezier,
  tangent(curve, t) {
    const [p0, p1, p2, p3] = bezierControls(curve), u = 1 - clamp01(t);
    const d = add(add(scale(sub(p1, p0), 3 * u * u), scale(sub(p2, p1), 6 * u * t)),
      scale(sub(p3, p2), 3 * t * t));
    return normalize(d, normalize(sub(curve.p1, curve.p0)));
  },
  normal(curve, t, faceNormal = Z_AXIS) { return normal(this, curve, t, faceNormal); },
  split(curve, t) {
    const [p0, p1, p2, p3] = bezierControls(curve), u = clamp01(t);
    const q0 = lerp(p0, p1, u), q1 = lerp(p1, p2, u), q2 = lerp(p2, p3, u);
    const r0 = lerp(q0, q1, u), r1 = lerp(q1, q2, u), mid = lerp(r0, r1, u);
    const tangent = normalize(sub(r1, r0), this.tangent(curve, u));
    const left = length(sub(mid, p0)), right = length(sub(p3, mid));
    return [
      { p0, p1: mid, t0: normalize(curve.t0), t1: tangent,
        tension: left > EPS ? length(sub(q0, p0)) / left : curve.tension, inflect: false },
      { p0: mid, p1: p3, t0: tangent, t1: effectiveT1(curve),
        tension: right > EPS ? length(sub(p3, q2)) / right : curve.tension, inflect: false },
    ];
  },
  sample(curve, segments) { return sample(this, curve, segments); },
  toSvgSegment(curve) {
    const [, c1, c2, p1] = bezierControls(curve);
    return `C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${p1.x} ${p1.y}`;
  },
};

interface Arc {
  a: Vec3; b: Vec3; tangent: Vec3; center: Vec3;
  radius: number; sweep: number; normal: Vec3; line: boolean;
}

function buildArc(a: Vec3, b: Vec3, tangent: Vec3): Arc {
  const chord = sub(b, a), size = length(chord);
  if (!Number.isFinite(size) || size < SHORT_EDGE) {
    return { a, b, tangent, center: a, radius: 0, sweep: 0, normal: Z_AXIS, line: true };
  }
  const direction = scale(chord, 1 / size);
  const cosine = Math.max(-1, Math.min(1, dot(direction, tangent)));
  const perpendicular = sub(direction, scale(tangent, cosine));
  const sine = length(perpendicular);
  if (sine < 1e-8) return { a, b, tangent, center: a, radius: 0, sweep: 0, normal: Z_AXIS, line: true };
  const n = scale(perpendicular, 1 / sine);
  const radius = size / (2 * sine);
  if (!Number.isFinite(radius) || radius > size * MAX_BIARC_RADIUS_RATIO) {
    return { a, b, tangent, center: a, radius: 0, sweep: 0, normal: Z_AXIS, line: true };
  }
  return { a, b, tangent, center: add(a, scale(n, radius)),
    radius, sweep: 2 * Math.atan2(sine, cosine), normal: n, line: false };
}

function evalArc(arc: Arc, u: number): Vec3 {
  if (arc.line) return lerp(arc.a, arc.b, u);
  const phi = arc.sweep * u;
  return add(arc.center, add(scale(arc.normal, -arc.radius * Math.cos(phi)),
    scale(arc.tangent, arc.radius * Math.sin(phi))));
}

function tangentArc(arc: Arc, u: number): Vec3 {
  if (arc.line) return normalize(sub(arc.b, arc.a), arc.tangent);
  const phi = arc.sweep * u;
  return normalize(add(scale(arc.normal, Math.sin(phi)), scale(arc.tangent, Math.cos(phi))));
}

function solveBiarc(curve: EdgeCurve): [Arc, Arc] {
  const chord = sub(curve.p1, curve.p0), chordSq = dot(chord, chord);
  if (!Number.isFinite(chordSq) || chordSq < SHORT_EDGE * SHORT_EDGE) {
    const arc = buildArc(curve.p0, curve.p1, normalize(curve.t0));
    return [arc, arc];
  }
  const t0 = normalize(curve.t0), t1 = effectiveT1(curve), sum = add(t0, t1);
  const a = 2 * (1 - dot(t0, t1)), b = 2 * dot(chord, sum), c = -chordSq;
  let distance: number;
  if (Math.abs(a) < EPS) distance = Math.abs(b) < EPS ? Math.sqrt(chordSq) * 0.5 : -c / b;
  else distance = (-b + Math.sqrt(Math.max(0, b * b - 4 * a * c))) / (2 * a);
  const chordLength = Math.sqrt(chordSq);
  if (!Number.isFinite(distance) || distance <= EPS) distance = chordLength * 0.5;
  distance = Math.max(chordLength * 0.05, Math.min(chordLength * 2, distance));
  const c1 = add(curve.p0, scale(t0, distance)), c2 = sub(curve.p1, scale(t1, distance));
  const join = lerp(c1, c2, 0.5), joinTangent = normalize(sub(c2, c1), normalize(chord));
  return [buildArc(curve.p0, join, t0), buildArc(join, curve.p1, joinTangent)];
}

function arcSvg(arc: Arc): string {
  if (arc.line) return `L ${arc.b.x} ${arc.b.y}`;
  const large = Math.abs(arc.sweep) > Math.PI ? 1 : 0;
  const sweep = arc.tangent.x * arc.normal.y - arc.tangent.y * arc.normal.x >= 0 ? 1 : 0;
  return `A ${arc.radius} ${arc.radius} 0 ${large} ${sweep} ${arc.b.x} ${arc.b.y}`;
}

function solveSingleArc(curve: EdgeCurve): Arc {
  const chord = sub(curve.p1, curve.p0), size = length(chord);
  if (!Number.isFinite(size) || size < SHORT_EDGE) {
    return { a: curve.p0, b: curve.p1, tangent: normalize(curve.t0), center: curve.p0, radius: 0, sweep: 0, normal: Z_AXIS, line: true };
  }
  const dir = scale(chord, 1 / size);
  const leftNormal: Vec3 = { x: -dir.y, y: dir.x, z: 0 };
  const tension = Math.max(0.05, Math.min(2, Number.isFinite(curve.tension) ? curve.tension : 0.33));

  let sagitta: number;
  if (curve.bulge !== undefined && Number.isFinite(curve.bulge)) {
    const clampedRatio = Math.max(-0.49, Math.min(0.49, curve.bulge));
    sagitta = clampedRatio * size;
  } else {
    // Fallback for callers constructing an EdgeCurve without an explicit bulge:
    // infer bulge side from endpoint tangents relative to the left normal.
    const t0 = normalize(curve.t0, dir);
    const t1 = effectiveT1(curve);
    const side0 = dot(t0, leftNormal);
    const side1 = -dot(t1, leftNormal);
    const side = Math.abs(side0) >= Math.abs(side1) ? side0 : side1;
    if (Math.abs(side) < 1e-6) {
      return { a: curve.p0, b: curve.p1, tangent: dir, center: curve.p0, radius: 0, sweep: 0, normal: Z_AXIS, line: true };
    }
    const sign = side >= 0 ? 1 : -1;
    const ratio = Math.min(0.49, Math.max(0.0125, tension * 0.25));
    sagitta = sign * ratio * size;
  }

  const absH = Math.abs(sagitta);
  if (absH < Math.max(1e-7, size * 1e-5)) {
    return { a: curve.p0, b: curve.p1, tangent: dir, center: curve.p0, radius: 0, sweep: 0, normal: Z_AXIS, line: true };
  }

  // Exact circular arc from chord length L and absolute sagitta |h|:
  // R = L^2 / (8|h|) + |h| / 2, and center O sits on the opposite side of the
  // chord from the bulge: O = M - sign(h) * (R - |h|) * N.
  const radius = (size * size) / (8 * absH) + absH / 2;
  if (!Number.isFinite(radius) || radius > size * MAX_ARC_RADIUS_RATIO) {
    return { a: curve.p0, b: curve.p1, tangent: dir, center: curve.p0, radius: 0, sweep: 0, normal: Z_AXIS, line: true };
  }
  const sign = sagitta >= 0 ? 1 : -1;
  const midpoint = lerp(curve.p0, curve.p1, 0.5);
  const center = sub(midpoint, scale(leftNormal, sign * (radius - absH)));
  const radialToCenter = normalize(sub(center, curve.p0), scale(leftNormal, -sign));
  // Travel tangent at p0 is perpendicular to radialToCenter, oriented toward the bulge.
  const tangent: Vec3 = sign > 0
    ? normalize({ x: -radialToCenter.y, y: radialToCenter.x, z: 0 }, dir)
    : normalize({ x: radialToCenter.y, y: -radialToCenter.x, z: 0 }, dir);
  const sweep = 4 * Math.atan2(absH, size * 0.5);
  return { a: curve.p0, b: curve.p1, tangent, center, radius, sweep, normal: radialToCenter, line: false };
}

export const ArcEngine: CurveEngine = {
  kind: 'arc',
  eval(curve, t) { return evalArc(solveSingleArc(curve), clamp01(t)); },
  tangent(curve, t) { return tangentArc(solveSingleArc(curve), clamp01(t)); },
  normal(curve, t, faceNormal = Z_AXIS) { return normal(this, curve, t, faceNormal); },
  split(curve, t) {
    const u = clamp01(t), mid = this.eval(curve, u), tangent = this.tangent(curve, u);
    return [
      { ...curve, p1: mid, t1: tangent, inflect: false },
      { ...curve, p0: mid, t0: tangent, inflect: false },
    ];
  },
  sample(curve, segments) { return sample(this, curve, segments); },
  toSvgSegment(curve) { return arcSvg(solveSingleArc(curve)); },
};

export const BiarcEngine: CurveEngine = {
  kind: 'biarc',
  eval(curve, t) {
    const [first, second] = solveBiarc(curve), u = clamp01(t);
    return u <= 0.5 ? evalArc(first, u * 2) : evalArc(second, (u - 0.5) * 2);
  },
  tangent(curve, t) {
    const [first, second] = solveBiarc(curve), u = clamp01(t);
    return u <= 0.5 ? tangentArc(first, u * 2) : tangentArc(second, (u - 0.5) * 2);
  },
  normal(curve, t, faceNormal = Z_AXIS) { return normal(this, curve, t, faceNormal); },
  split(curve, t) {
    const u = clamp01(t), mid = this.eval(curve, u), tangent = this.tangent(curve, u);
    return [
      { ...curve, p1: mid, t1: tangent, inflect: false },
      { ...curve, p0: mid, t0: tangent, inflect: false },
    ];
  },
  sample(curve, segments) { return sample(this, curve, segments); },
  toSvgSegment(curve) { return solveBiarc(curve).map(arcSvg).join(''); },
};

export function createCurveEngine(kind: CurveEngineKind): CurveEngine {
  switch (kind) {
    case 'straight': return StraightEngine;
    case 'arc': return ArcEngine;
    case 'bezier': return BezierEngine;
    case 'biarc': return BiarcEngine;
  }
}
