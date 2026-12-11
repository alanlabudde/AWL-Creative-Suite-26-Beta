import { aspectScale, type FieldAspect } from "../field-playground/field-model";
import { Delaunay } from "d3-delaunay";
import { reconstructPolylines } from "./arc-spline";
import type { TriangleArcGuide } from "./triangle-arc-guides";

export type Point = { x: number; y: number };
export type CompassArc = {
  a: Point; b: Point; center: Point; radius: number; start: number; sweep: number;
};
type Candidate = { end: number; arcs: CompassArc[]; error: number };
type Profile = { level: number; points: Point[]; closed: boolean };
export type CleanFitOptions = {
  tolerance: number;
  minimumRadius: number;
  triangleGuides?: TriangleArcGuide[];
  maximumRadiusScale?: number;
};
export type CleanFitResult = {
  commands: Float64Array; fittedPaths: number; omittedPaths: number; arcCount: number;
  unfitPaths: number; conflictPaths: number; triangleGuideCount: number;
};

const TAU = Math.PI * 2;
const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;
const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
const add = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y });
const scale = (a: Point, s: number): Point => ({ x: a.x * s, y: a.y * s });
const length = (a: Point) => Math.hypot(a.x, a.y);
const unit = (a: Point): Point => scale(a, 1 / Math.max(1e-12, length(a)));
const cross = (a: Point, b: Point) => a.x * b.y - a.y * b.x;
const positive = (a: number) => ((a % TAU) + TAU) % TAU;

/** Construct an arc with a given starting tangent, not an arbitrary three-point circle. */
function tangentArc(a: Point, b: Point, tangent: Point): CompassArc | null {
  const chord = sub(b, a);
  const normal = { x: -tangent.y, y: tangent.x };
  const denominator = 2 * dot(chord, normal);
  if (Math.abs(denominator) < 1e-9 * Math.max(1, length(chord))) {
    return null;
  }
  const signedRadius = dot(chord, chord) / denominator;
  const center = add(a, scale(normal, signedRadius));
  const start = Math.atan2(a.y - center.y, a.x - center.x);
  const end = Math.atan2(b.y - center.y, b.x - center.x);
  // Canvas uses increasing angles for anticlockwise=false, even with screen Y down.
  const sweep = signedRadius > 0 ? positive(end - start) : -positive(start - end);
  if (Math.abs(sweep) > Math.PI + 1e-7 || Math.abs(sweep) < 1e-10) return null;
  return { a, b, center, radius: Math.abs(signedRadius), start, sweep };
}

/** Equal-distance Hermite biarc: two circular arcs with a shared tangent. */
export function makeBiarc(a: Point, b: Point, t0: Point, t1: Point, allowShallowArcs = true): CompassArc[] | null {
  const v = sub(b, a);
  if (length(v) < 1e-7) return null;
  const coefficient = 2 * (1 - dot(t0, t1));
  const projection = dot(v, add(t0, t1));
  let distance: number;
  if (Math.abs(coefficient) < 1e-9) {
    if (projection <= 1e-10) return null;
    distance = dot(v, v) / (2 * projection);
  } else {
    const root = Math.sqrt(projection * projection + coefficient * dot(v, v));
    distance = projection >= 0
      ? dot(v, v) / (root + projection)
      : (root - projection) / coefficient;
  }
  if (!Number.isFinite(distance) || distance <= 0) return null;
  const joint = scale(add(add(a, b), scale(sub(t0, t1), distance)), .5);
  const first = tangentArc(a, joint, t0);
  const reverse = tangentArc(b, joint, scale(t1, -1));
  if (!first || !reverse) {
    if (!allowShallowArcs) return null;
    // A truly straight run cannot be a finite-radius circle. Approximate it with
    // four very shallow, tangent-connected arcs, never an infinite-radius line.
    // The displacement is 0.01–0.05 logical pixels, well below the fit tolerance.
    const chord = unit(v);
    const normal = { x: -chord.y, y: chord.x };
    const offset = Math.min(.05, Math.max(.01, length(v) * .0001));
    const middle = add(scale(add(a, b), .5), scale(normal, offset));
    const left = makeBiarc(a, middle, t0, chord, false);
    const right = makeBiarc(middle, b, chord, t1, false);
    return left && right ? [...left, ...right] : null;
  }
  const second: CompassArc = {
    ...reverse, a: joint, b,
    start: reverse.start + reverse.sweep,
    sweep: -reverse.sweep,
  };
  return [first, second];
}

export function arcPoint(arc: CompassArc, t: number): Point {
  const angle = arc.start + arc.sweep * t;
  return { x: arc.center.x + Math.cos(angle) * arc.radius, y: arc.center.y + Math.sin(angle) * arc.radius };
}

export function arcTangent(arc: CompassArc, t: number): Point {
  const angle = arc.start + arc.sweep * t;
  const direction = Math.sign(arc.sweep);
  return { x: -Math.sin(angle) * direction, y: Math.cos(angle) * direction };
}

function distanceToSegment(p: Point, a: Point, b: Point): number {
  const v = sub(b, a);
  const t = Math.max(0, Math.min(1, dot(sub(p, a), v) / Math.max(1e-20, dot(v, v))));
  return length(sub(p, add(a, scale(v, t))));
}

function distanceToArc(point: Point, arc: CompassArc): number {
  const angle = Math.atan2(point.y - arc.center.y, point.x - arc.center.x);
  const delta = arc.sweep > 0 ? positive(angle - arc.start) : positive(arc.start - angle);
  if (delta <= Math.abs(arc.sweep) + 1e-8) return Math.abs(length(sub(point, arc.center)) - arc.radius);
  return Math.min(length(sub(point, arc.a)), length(sub(point, arc.b)));
}

function distances(points: Point[]): number[] {
  const result = [0];
  for (let i = 1; i < points.length; i++) result.push(result[i - 1] + length(sub(points[i], points[i - 1])));
  return result;
}

/** Even physical spacing makes tangent estimation independent of marching-square density. */
function resample(points: Point[], closed: boolean, spacing: number): Point[] {
  const source = points.slice();
  if (closed && source.length > 1
    && length(sub(source[0], source[source.length - 1])) > 1e-8) {
    source.push(source[0]);
  }
  const cumulative = distances(source);
  const total = cumulative[cumulative.length - 1];
  if (total < .01) return source;
  const count = Math.min(1200, Math.max(closed ? 12 : 4, Math.ceil(total / spacing)));
  let segment = 1;
  return Array.from({ length: count + 1 }, (_, i) => {
    const d = total * i / count;
    while (segment < source.length - 1 && cumulative[segment] < d) segment++;
    const t = (d - cumulative[segment - 1]) / Math.max(1e-12, cumulative[segment] - cumulative[segment - 1]);
    return add(source[segment - 1], scale(sub(source[segment], source[segment - 1]), t));
  });
}

function tangentAt(points: Point[], index: number, closed: boolean, reach: number): Point {
  const n = closed ? points.length - 1 : points.length;
  const at = (i: number) => points[closed ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i))];
  return unit(sub(at(index + reach), at(index - reach)));
}

/** Prefer a single common circle before considering a chain of different circles. */
function wholeCircle(points: Point[], tolerance: number, minimumRadius: number): CompassArc[] | null {
  const samples = points.slice(0, -1);
  if (samples.length < 6) return null;
  const mean = scale(samples.reduce((sum, p) => add(sum, p), { x: 0, y: 0 }), 1 / samples.length);
  let xx = 0, xy = 0, yy = 0, xr = 0, yr = 0;
  for (const p of samples) {
    const x = p.x - mean.x, y = p.y - mean.y, r2 = x * x + y * y;
    xx += x * x; xy += x * y; yy += y * y; xr += x * r2; yr += y * r2;
  }
  const determinant = xx * yy - xy * xy;
  if (Math.abs(determinant) < 1e-8) return null;
  const center = add(mean, {
    x: (xr * yy - yr * xy) / (2 * determinant),
    y: (yr * xx - xr * xy) / (2 * determinant),
  });
  const radius = samples.reduce((sum, p) => sum + length(sub(p, center)), 0) / samples.length;
  if (radius < minimumRadius) return null;
  if (samples.some(p => Math.abs(length(sub(p, center)) - radius) > tolerance * .7)) return null;
  let angleSum = 0, previous = Math.atan2(points[0].y - center.y, points[0].x - center.x);
  for (let i = 1; i < points.length; i++) {
    const angle = Math.atan2(points[i].y - center.y, points[i].x - center.x);
    const delta = Math.atan2(Math.sin(angle - previous), Math.cos(angle - previous));
    if (Math.abs(delta) > Math.PI / 2) return null;
    angleSum += delta;
    previous = angle;
  }
  if (Math.abs(Math.abs(angleSum) - TAU) > .01) return null;
  const start = Math.atan2(points[0].y - center.y, points[0].x - center.x);
  const direction = Math.sign(angleSum);
  const a = add(center, { x: Math.cos(start) * radius, y: Math.sin(start) * radius });
  const b = sub(scale(center, 2), a);
  // Two semicircle records are one exact common circle, not independent fitted arcs.
  return [
    { a, b, center, radius, start, sweep: direction * Math.PI },
    { a: b, b: a, center, radius, start: start + direction * Math.PI, sweep: direction * Math.PI },
  ];
}

function candidateError(arcs: CompassArc[], points: Point[], start: number, end: number, tolerance: number): number {
  let error = 0;
  // Both directions, including interiors of long input chords: not just vertex-to-circle radial error.
  for (let i = start; i <= end; i++) {
    const test = (p: Point) => Math.min(...arcs.map(arc => distanceToArc(p, arc)));
    error = Math.max(error, test(points[i]));
    if (i > start) error = Math.max(error, test(scale(add(points[i - 1], points[i]), .5)));
    if (error > tolerance) return error;
  }
  for (const arc of arcs) {
    const arcLength = Math.abs(arc.sweep) * arc.radius;
    const count = Math.max(4, Math.ceil(arcLength / Math.max(.5, tolerance)));
    for (let i = 0; i <= count; i++) {
      const point = arcPoint(arc, i / count);
      let nearest = Infinity;
      for (let j = start; j < end; j++) nearest = Math.min(nearest, distanceToSegment(point, points[j], points[j + 1]));
      error = Math.max(error, nearest);
      if (error > tolerance) return error;
    }
  }
  return error;
}

/** Last-resort fine chain: preserve each short sampled span as tangent-connected circles. */
function fitFineArcChain(
  profile: Profile,
  tolerance: number,
  minimumRadius: number,
  maximumRadiusAt?: (point: Point) => number,
): CompassArc[] | null {
  const points = resample(profile.points, profile.closed, Math.max(.25, Math.min(.75, tolerance * .2)));
  if (points.length < 3) return null;
  for (const reach of [1, 2, 4, 8, 16]) {
    const tangents = points.map((_, i) => tangentAt(points, i, profile.closed, reach));
    const output: CompassArc[] = [];
    let valid = true;
    for (let i = 0; i < points.length - 1; i++) {
      const arcs = makeBiarc(points[i], points[i + 1], tangents[i], tangents[i + 1]);
      if (!arcs
        || arcs.some(arc => !Number.isFinite(arc.radius) || arc.radius < minimumRadius)
        || arcs.some(arc => arc.radius > (maximumRadiusAt?.(arcPoint(arc, .5)) ?? Infinity))
        || candidateError(arcs, points, i, i + 1, tolerance) > tolerance) {
        valid = false;
        break;
      }
      output.push(...arcs);
    }
    if (valid && output.length) return output;
  }
  return null;
}

function fitProfile(
  profile: Profile,
  tolerance: number,
  minimumRadius: number,
  fineRetry = false,
  maximumRadiusAt?: (point: Point) => number,
): CompassArc[] | null {
  const original = profile.points;
  const points = resample(original, profile.closed, fineRetry
    ? Math.max(.25, Math.min(.75, minimumRadius * .5))
    : Math.max(1.5, tolerance));
  if (profile.closed) {
    const circle = wholeCircle(points, tolerance, minimumRadius);
    if (circle
      && circle.every(arc => arc.radius <= (maximumRadiusAt?.(arcPoint(arc, .5)) ?? Infinity))
      && candidateError(circle, original, 0, original.length - 1, tolerance) <= tolerance) return circle;
  }
  const totalLength = distances(points).at(-1) ?? 0;
  const step = totalLength / Math.max(1, points.length - 1);
  const reach = fineRetry ? 1 : Math.min(8, Math.max(1, Math.round(Math.max(tolerance * 2, minimumRadius * .3) / Math.max(.1, step))));
  const tangents = points.map((_, i) => tangentAt(points, i, profile.closed, reach));
  // Dynamic programming penalizes every added primitive, rather than greedily following tiny wiggles.
  const cost = new Float64Array(points.length).fill(Infinity);
  const choices = new Map<number, Candidate>();
  cost[points.length - 1] = 0;
  for (let start = points.length - 2; start >= 0; start--) {
    const minimumSpan = fineRetry ? 1 : Math.max(1, Math.floor(Math.min(minimumRadius * .35, tolerance * 2) / Math.max(.1, step)));
    const maximumSpan = Math.min(points.length - 1 - start, 160);
    for (let span = maximumSpan; span >= minimumSpan; span--) {
      // Limit candidate count on long paths; retain every short candidate for connectivity.
      if (span > 20 && span % 4 !== 0) continue;
      const end = start + span;
      if (!Number.isFinite(cost[end])) continue;
      if (cost[end] + 2 >= cost[start]) continue;
      const arcs = makeBiarc(points[start], points[end], tangents[start], tangents[end]);
      if (!arcs || arcs.some(arc => !Number.isFinite(arc.radius) || arc.radius < minimumRadius
        || arc.radius > (maximumRadiusAt?.(arcPoint(arc, .5)) ?? Infinity))) continue;
      const minimumLength = fineRetry ? .0001 : Math.min(tolerance, minimumRadius * .15);
      if (arcs.some(arc => Math.abs(arc.sweep) * arc.radius < minimumLength)) continue;
      const error = candidateError(arcs, points, start, end, tolerance * .7);
      if (error > tolerance * .7) continue;
      const candidateCost = cost[end] + arcs.length + .1 * error / tolerance;
      if (candidateCost < cost[start]) {
        cost[start] = candidateCost;
        choices.set(start, { end, arcs, error });
      }
    }
  }
  if (!choices.has(0)) return fineRetry ? fitFineArcChain(profile, tolerance, minimumRadius, maximumRadiusAt) : null;
  const output: CompassArc[] = [];
  for (let i = 0; i < points.length - 1;) {
    const choice = choices.get(i);
    if (!choice) return fineRetry ? fitFineArcChain(profile, tolerance, minimumRadius, maximumRadiusAt) : null;
    output.push(...choice.arcs);
    i = choice.end;
  }
  // Check against the unsimplified input, not only the resampled working curve.
  if (candidateError(output, original, 0, original.length - 1, tolerance) > tolerance) {
    return fineRetry ? fitFineArcChain(profile, tolerance, minimumRadius, maximumRadiusAt) : null;
  }
  return output;
}

type Chord = { a: Point; b: Point; path: number; index: number; count: number; closed: boolean };

function flatten(arcs: CompassArc[]): Point[] {
  if (!arcs.length) return [];
  const output = [arcs[0].a];
  for (const arc of arcs) {
    const extent = Math.abs(arc.sweep) * arc.radius;
    const count = Math.max(1, Math.ceil(extent / 2), Math.ceil(Math.abs(arc.sweep) / .08));
    for (let i = 1; i <= count; i++) output.push(arcPoint(arc, i / count));
  }
  return output;
}

function crossing(a: Chord, b: Chord): boolean {
  const ab = sub(a.b, a.a), cd = sub(b.b, b.a);
  const denominator = cross(ab, cd);
  if (Math.abs(denominator) < 1e-10) return false;
  const delta = sub(b.a, a.a);
  const t = cross(delta, cd) / denominator, u = cross(delta, ab) / denominator;
  return t > 1e-5 && t < 1 - 1e-5 && u > 1e-5 && u < 1 - 1e-5;
}

/** Broad-phase grid checks all fitted curves together, not each contour in isolation. */
function conflictingPaths(profiles: Profile[], fits: (CompassArc[] | null)[], toroidal: boolean, ratio: number): Set<number> {
  const buckets = new Map<string, Chord[]>();
  const conflicts = new Set<number>();
  for (let path = 0; path < profiles.length; path++) {
    if (!fits[path]) continue;
    const points = flatten(fits[path]!);
    const count = points.length - 1;
    const offsets = toroidal ? [-1, 0, 1].flatMap(x => [-1, 0, 1].map(y => ({ x: x * ratio * 700, y: y * 700 }))) : [{ x: 0, y: 0 }];
    for (const offset of offsets) for (let index = 0; index < count; index++) {
      const chord: Chord = { a: add(points[index], offset), b: add(points[index + 1], offset), path, index, count, closed: profiles[path].closed };
      const x0 = Math.floor(Math.min(chord.a.x, chord.b.x) / 12), x1 = Math.floor(Math.max(chord.a.x, chord.b.x) / 12);
      const y0 = Math.floor(Math.min(chord.a.y, chord.b.y) / 12), y1 = Math.floor(Math.max(chord.a.y, chord.b.y) / 12);
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
        const key = `${x},${y}`;
        const bucket = buckets.get(key) ?? [];
        for (const other of bucket) {
          if (path === other.path && (Math.abs(index - other.index) <= 1
            || (chord.closed && Math.abs(index - other.index) === count - 1))) continue;
          if (!fits[path] && !fits[other.path]) continue;
          if (crossing(chord, other)) {
            if (fits[path]) conflicts.add(path);
            if (fits[other.path]) conflicts.add(other.path);
          }
        }
        bucket.push(chord);
        buckets.set(key, bucket);
      }
    }
  }
  return conflicts;
}

export function fitCleanContours(
  segments: Float32Array, levelCount: number, aspect: FieldAspect, toroidal: boolean, options: CleanFitOptions,
): CleanFitResult {
  const ratio = aspectScale(aspect);
  const profiles: Profile[] = [];
  for (const [level, lines] of Array.from(reconstructPolylines(segments, levelCount, toroidal))) {
    for (const line of lines) if (line.points.length >= 2) profiles.push({
      level, closed: line.closed,
      points: line.points.map(p => ({ x: p.x * ratio * 700, y: p.y * 700 })),
    });
  }
  const tolerance = Math.max(.5, Math.min(15, options.tolerance));
  const minimumRadius = Math.max(.01, options.minimumRadius);
  const guides = options.triangleGuides ?? [];
  const guidePoints: [number, number][] = guides.map(guide => [guide.x, guide.y]);
  const guideDelaunay = guides.length
    ? Delaunay.from(guidePoints)
    : null;
  const maximumRadiusAt = guideDelaunay && guides.length
    ? (point: Point) => guides[guideDelaunay.find(point.x, point.y)].edgeLength * Math.max(.25, options.maximumRadiusScale ?? 2)
    : undefined;
  const fits = profiles.map(profile =>
    fitProfile(profile, tolerance, minimumRadius, false, maximumRadiusAt)
      ?? fitProfile(profile, tolerance, minimumRadius, true, maximumRadiusAt));
  const unfitPaths = fits.filter(fit => !fit).length;
  // Reject conflicting fitted paths. Never replace them with sampled line geometry.
  const conflicts = conflictingPaths(profiles, fits, toroidal, ratio);
  for (const path of Array.from(conflicts)) fits[path] = null;
  const commands: number[] = [];
  let fittedPaths = 0, omittedPaths = 0, arcCount = 0;
  profiles.forEach((profile, index) => {
    const fit = fits[index];
    if (fit) {
      fittedPaths++;
      fit.forEach((arc, i) => {
        arcCount++;
        commands.push(profile.level, 1,
          arc.a.x / 700, arc.a.y / 700,
          arc.center.x / 700, arc.center.y / 700, arc.radius / 700,
          arc.start, arc.start + arc.sweep, arc.sweep < 0 ? 1 : 0,
          arc.b.x / 700, arc.b.y / 700, 1);
      });
    } else {
      omittedPaths++;
    }
  });
  return {
    commands: Float64Array.from(commands), fittedPaths, omittedPaths, arcCount,
    unfitPaths, conflictPaths: conflicts.size, triangleGuideCount: guides.length,
  };
}
