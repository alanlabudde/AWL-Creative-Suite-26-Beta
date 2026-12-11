import type { BodyKind } from "./body-shape-catalog";
import { getBodyShapePolygon } from "./body-shape-catalog";
import { organicSilhouette, outlineCenter, simplifyOutline } from "./organic-silhouette";

export type ShapeCurveSettings = {
  cornerRadius: number;
  variation: number;
  seed: number;
  polygonized: boolean;
  sourceOutline?: CurvePoint[];
  /** Missing version denotes an existing saved legacy curve. */
  fieldVersion?: 2;
  fullness?: number;
  detail?: number;
  preserveArea?: boolean;
};

export const DEFAULT_SWISS_CROSS_CURVE: ShapeCurveSettings = {
  cornerRadius: 28,
  variation: 0,
  seed: 1,
  polygonized: false,
  fieldVersion: 2,
  fullness: 0,
  detail: 40,
  preserveArea: false,
};

export type CurvePoint = { x: number; y: number };
export type BodySelection = BodyKind | `bezier:${string}`;
export type BezierShapeVariant = {
  id: string;
  name: string;
  kind: BodyKind;
  curve: ShapeCurveSettings;
};

const bezierVariants = new Map<string, BezierShapeVariant>();

export function registerBezierShapeVariants(variants: readonly BezierShapeVariant[]) {
  bezierVariants.clear();
  for (const variant of variants) bezierVariants.set(variant.id, variant);
}

export function getBezierShapeVariant(selection: BodySelection) {
  if (!selection.startsWith("bezier:")) return null;
  return bezierVariants.get(selection.slice("bezier:".length)) ?? null;
}

export function bezierShapeSelection(id: string): BodySelection {
  return `bezier:${id}`;
}

export function resolveBodySelection(selection: BodySelection) {
  const variant = getBezierShapeVariant(selection);
  return variant
    ? { kind: variant.kind, curveSettings: variant.curve, selectionKind: selection }
    : { kind: selection as BodyKind, curveSettings: null, selectionKind: selection };
}

function seededValue(seed: number, index: number, salt: number) {
  let value = (Math.trunc(seed) ^ Math.imul(index + 1, 0x45d9f3b) ^ Math.imul(salt + 3, 0x27d4eb2d)) >>> 0;
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b);
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b);
  value = (value ^ (value >>> 16)) >>> 0;
  return value / 0x1_0000_0000;
}

function distance(a: CurvePoint, b: CurvePoint) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function signedArea(points: readonly CurvePoint[]) {
  return points.reduce((sum, point, index) => {
    const next = points[(index + 1) % points.length];
    return sum + point.x * next.y - next.x * point.y;
  }, 0) / 2;
}

function normalizeOutline(points: readonly CurvePoint[]) {
  const area = signedArea(points);
  if (!Number.isFinite(area) || Math.abs(area) < 1e-10) return [];
  let cx = 0, cy = 0;
  points.forEach((point, index) => {
    const next = points[(index + 1) % points.length];
    const cross = point.x * next.y - next.x * point.y;
    cx += (point.x + next.x) * cross;
    cy += (point.y + next.y) * cross;
  });
  cx /= 6 * area;
  cy /= 6 * area;
  const scale = 1 / Math.sqrt(Math.abs(area));
  return points.map(point => ({ x: (point.x - cx) * scale, y: (point.y - cy) * scale }));
}

function cleanOutline(points: readonly CurvePoint[]) {
  const cleaned = points.filter((point, index) =>
    distance(point, points[(index + points.length - 1) % points.length]) > 1e-8);
  if (cleaned.length > 2 && distance(cleaned[0], cleaned[cleaned.length - 1]) < 1e-8) cleaned.pop();
  return cleaned;
}

function regularPolygon(sides: number): CurvePoint[] {
  const count = Math.max(3, Math.min(32, Math.round(sides)));
  return Array.from({ length: count }, (_, index) => {
    const angle = -Math.PI / 2 + index * Math.PI * 2 / count;
    return { x: Math.cos(angle), y: Math.sin(angle) };
  });
}

function roundedRectangle(width: number, height: number, radius: number, steps = 5) {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  if (r < 1e-6) return [
    { x: -width / 2, y: -height / 2 }, { x: width / 2, y: -height / 2 },
    { x: width / 2, y: height / 2 }, { x: -width / 2, y: height / 2 },
  ];
  const corners = [
    { x: width / 2 - r, y: -height / 2 + r, start: -Math.PI / 2 },
    { x: width / 2 - r, y: height / 2 - r, start: 0 },
    { x: -width / 2 + r, y: height / 2 - r, start: Math.PI / 2 },
    { x: -width / 2 + r, y: -height / 2 + r, start: Math.PI },
  ];
  const points = corners.flatMap(corner => Array.from({ length: steps }, (_, index) => {
    const angle = corner.start + (Math.PI / 2) * index / (steps - 1);
    return { x: corner.x + r * Math.cos(angle), y: corner.y + r * Math.sin(angle) };
  }));
  return points.filter((point, index) => distance(point, points[(index + points.length - 1) % points.length]) > 1e-7);
}

/**
 * Returns a centered, unit-area outline for every selectable body kind.
 * Family tiles use their actual defining polygon; basic forms use a faithful
 * polygonal outline so the same Bézier pipeline can curve circles and primitives.
 */
export function getBezierSourceOutline(
  kind: BodyKind,
  polygonSides = 7,
  chamferRatio = 0.08,
): CurvePoint[] {
  const familyOutline = getBodyShapePolygon(kind);
  if (familyOutline) {
    const cleaned = cleanOutline(familyOutline);
    if (cleaned.length >= 3 && isSimpleOutline(cleaned)) return cleaned;
  }

  let points: CurvePoint[];
  if (kind === "circle") {
    points = regularPolygon(16);
  } else if (kind === "ellipse") {
    points = regularPolygon(16).map(point => ({ x: point.x, y: point.y * 0.6 }));
  } else if (kind === "box") {
    points = [{ x: -.5, y: -.36 }, { x: .5, y: -.36 }, { x: .5, y: .36 }, { x: -.5, y: .36 }];
  } else if (kind === "square") {
    points = [{ x: -.5, y: -.5 }, { x: .5, y: -.5 }, { x: .5, y: .5 }, { x: -.5, y: .5 }];
  } else if (kind === "triangle") {
    points = regularPolygon(3);
  } else if (kind === "pentagon") {
    points = regularPolygon(5);
  } else if (kind === "hexagon") {
    points = regularPolygon(6);
  } else if (kind === "octagon") {
    points = regularPolygon(8);
  } else if (kind === "polygon") {
    points = regularPolygon(polygonSides);
  } else if (kind === "trapezoid") {
    points = [{ x: -.5, y: -.325 }, { x: -.27, y: .325 }, { x: .27, y: .325 }, { x: .5, y: -.325 }];
  } else if (kind === "capsule") {
    points = roundedRectangle(1, .45, .225, 7);
  } else if (kind === "chamfer") {
    points = roundedRectangle(1, .72, Math.min(.3, Math.max(0, chamferRatio)), 5);
  } else if (kind === "star" || kind === "star6") {
    const tips = kind === "star6" ? 6 : 5;
    points = Array.from({ length: tips * 2 }, (_, index) => {
      const angle = -Math.PI / 2 + index * Math.PI / tips;
      const radius = index % 2 ? .46 : 1;
      return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
    });
  } else if (kind === "arrow") {
    points = [[0, .3], [.55, .3], [.55, 0], [1, .5], [.55, 1], [.55, .7], [0, .7]]
      .map(([x, y]) => ({ x: x - .5, y: y - .5 }));
  } else if (kind === "chevron") {
    points = [[0, 0], [.4, 0], [1, .5], [.4, 1], [0, 1], [.6, .5]]
      .map(([x, y]) => ({ x: x - .5, y: y - .5 }));
  } else if (kind === "concave") {
    points = [[0, 0], [1, 0], [1, .3], [.3, .3], [.3, 1], [0, 1]]
      .map(([x, y]) => ({ x: x - .5, y: y - .5 }));
  } else if (kind === "ushape") {
    points = [[0, 0], [.25, 0], [.25, .7], [.75, .7], [.75, 0], [1, 0], [1, 1], [0, 1]]
      .map(([x, y]) => ({ x: x - .5, y: y - .5 }));
  } else {
    throw new Error(`No Bézier source outline is available for "${kind}".`);
  }

  const normalized = normalizeOutline(points);
  if (normalized.length < 3 || !isSimpleOutline(normalized)) {
    throw new Error(`The Bézier source outline for "${kind}" is invalid.`);
  }
  return normalized;
}

function cross(a: CurvePoint, b: CurvePoint, c: CurvePoint) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function segmentsIntersect(a: CurvePoint, b: CurvePoint, c: CurvePoint, d: CurvePoint) {
  const abC = cross(a, b, c), abD = cross(a, b, d);
  const cdA = cross(c, d, a), cdB = cross(c, d, b);
  return abC * abD < -1e-12 && cdA * cdB < -1e-12;
}

export function isSimpleOutline(points: readonly CurvePoint[]) {
  if (points.length < 3) return false;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    if (distance(a, b) < 1e-7) return false;
    for (let j = i + 1; j < points.length; j++) {
      if (j === i || j === (i + 1) % points.length || (j + 1) % points.length === i) continue;
      if (segmentsIntersect(a, b, points[j], points[(j + 1) % points.length])) return false;
    }
  }
  return true;
}

function variedAnchors(points: readonly CurvePoint[], settings: ShapeCurveSettings, amountScale: number) {
  const center = points.reduce((sum, point) => ({ x: sum.x + point.x / points.length, y: sum.y + point.y / points.length }), { x: 0, y: 0 });
  return points.map((point, index) => {
    const previous = points[(index + points.length - 1) % points.length];
    const next = points[(index + 1) % points.length];
    const localEdge = Math.min(distance(point, previous), distance(point, next));
    const radialLength = Math.hypot(point.x - center.x, point.y - center.y) || 1;
    const radial = { x: (point.x - center.x) / radialLength, y: (point.y - center.y) / radialLength };
    const tangent = { x: -radial.y, y: radial.x };
    const maxOffset = localEdge * 0.055 * (settings.variation / 100) * amountScale;
    const radialShift = (seededValue(settings.seed, index, 0) * 2 - 1) * maxOffset;
    const tangentShift = (seededValue(settings.seed, index, 1) * 2 - 1) * maxOffset * 0.45;
    return {
      x: point.x + radial.x * radialShift + tangent.x * tangentShift,
      y: point.y + radial.y * radialShift + tangent.y * tangentShift,
    };
  });
}

/** Makes a rounded, optionally organic polygon from sampled cubic Bezier corners. */
function buildLegacyCurveOutline(
  _kind: BodyKind,
  source: readonly CurvePoint[],
  settings: ShapeCurveSettings,
): CurvePoint[] {
  if (source.length < 3) return source.map(point => ({ ...point }));
  const radius = Math.max(0, Math.min(100, settings.cornerRadius)) / 100;
  const variation = Math.max(0, Math.min(100, settings.variation));
  const safeSeed = Number.isFinite(settings.seed) ? Math.trunc(settings.seed) : 1;

  // If a strong variation approaches a notch, reduce only the random offset
  // until the outline is simple; the saved slider values remain unchanged.
  let anchors = source.map(point => ({ ...point }));
  for (const amountScale of [1, .75, .5, .25, 0]) {
    const candidate = variedAnchors(anchors, { ...settings, seed: safeSeed, variation }, amountScale);
    if (isSimpleOutline(candidate)) { anchors = candidate; break; }
  }
  // Extreme rounding progressively smooths the complete silhouette. This is
  // separate from corner trimming, whose cuts cannot exceed adjoining edges.
  const organic = Math.max(0, Math.min(3, (settings.cornerRadius - 100) / 100));
  for (let pass = 0; pass < Math.ceil(organic); pass++) {
    const weight = .25 * Math.min(1, organic - pass);
    const softened = anchors.flatMap((point, index) => {
      const next = anchors[(index + 1) % anchors.length];
      return [
        { x: point.x * (1 - weight) + next.x * weight, y: point.y * (1 - weight) + next.y * weight },
        { x: point.x * weight + next.x * (1 - weight), y: point.y * weight + next.y * (1 - weight) },
      ];
    });
    const bounded = softened.length > 64
      ? Array.from({ length: 64 }, (_, index) => softened[Math.floor(index * softened.length / 64)])
      : softened;
    if (isSimpleOutline(bounded)) anchors = bounded;
  }
  if (radius < 1e-6) return anchors;

  const rounded: CurvePoint[] = [];
  for (let index = 0; index < anchors.length; index++) {
    const vertex = anchors[index];
    const previous = anchors[(index + anchors.length - 1) % anchors.length];
    const next = anchors[(index + 1) % anchors.length];
    const previousLength = distance(vertex, previous);
    const nextLength = distance(vertex, next);
    const maxCut = Math.min(previousLength, nextLength) * 0.42;
    const localVariation = 0.78 + seededValue(safeSeed, index, 2) * 0.44 * variation / 100;
    const cut = Math.min(maxCut, maxCut * radius * localVariation);
    if (cut < 1e-8) {
      rounded.push(vertex);
      continue;
    }
    const start = {
      x: vertex.x + (previous.x - vertex.x) * cut / previousLength,
      y: vertex.y + (previous.y - vertex.y) * cut / previousLength,
    };
    const end = {
      x: vertex.x + (next.x - vertex.x) * cut / nextLength,
      y: vertex.y + (next.y - vertex.y) * cut / nextLength,
    };
    const incoming = { x: (vertex.x - previous.x) / previousLength, y: (vertex.y - previous.y) / previousLength };
    const outgoing = { x: (next.x - vertex.x) / nextLength, y: (next.y - vertex.y) / nextLength };
    const handleLength = cut * 0.55;
    const handleVariation = (variation / 100) * 0.18 * handleLength;
    const inJitter = (seededValue(safeSeed, index, 3) * 2 - 1) * handleVariation;
    const outJitter = (seededValue(safeSeed, index, 4) * 2 - 1) * handleVariation;
    const control1 = {
      x: start.x + incoming.x * handleLength - incoming.y * inJitter,
      y: start.y + incoming.y * handleLength + incoming.x * inJitter,
    };
    const control2 = {
      x: end.x - outgoing.x * handleLength - outgoing.y * outJitter,
      y: end.y - outgoing.y * handleLength + outgoing.x * outJitter,
    };
    rounded.push(start);
    // Both handles begin tangent to their adjoining edges; the variation slider
    // makes small, repeatable handle-length and handle-angle changes.
    // Keep high-detail source outlines (for example the 45-point aperiodic
    // tiles) from exploding into hundreds of collision vertices. Simple
    // polygons get more samples per corner; dense outlines need fewer.
    const smoothSegments = Math.max(2, Math.min(10, Math.floor(48 / anchors.length)));
    const segmentCount = settings.polygonized ? 1 : smoothSegments;
    for (let step = 1; step <= segmentCount; step++) {
      const t = step / segmentCount, inverse = 1 - t;
      rounded.push({
        x: inverse ** 3 * start.x + 3 * inverse ** 2 * t * control1.x
          + 3 * inverse * t ** 2 * control2.x + t ** 3 * end.x,
        y: inverse ** 3 * start.y + 3 * inverse ** 2 * t * control1.y
          + 3 * inverse * t ** 2 * control2.y + t ** 3 * end.y,
      });
    }
  }
  return isSimpleOutline(rounded) ? rounded : source.map(point => ({ ...point }));
}

export type CurveGeometry = {
  outline: CurvePoint[];
  collision: CurvePoint[];
  path: string;
  components: number;
};

const geometryCache = new Map<string, CurveGeometry>();
// Live settings retain their geometry even if many distinct shapes exceed the
// bounded recent-edit cache. An old moving shape must never rebuild its field.
const liveGeometry = new WeakMap<ShapeCurveSettings, { key: string; geometry: CurveGeometry }>();
const keyCache = new WeakMap<readonly CurvePoint[], string>();
function sourceKey(source: readonly CurvePoint[]) {
  let key = keyCache.get(source);
  if (!key) { key = JSON.stringify(source); keyCache.set(source, key); }
  return key;
}

/** A genuine cubic display path; polygon mode deliberately omits all curves. */
export function curvePath(points: readonly CurvePoint[], polygonized: boolean) {
  if (!points.length) return "";
  let path = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length; i++) {
    const a = points[(i + points.length - 1) % points.length], b = points[i];
    const c = points[(i + 1) % points.length], d = points[(i + 2) % points.length];
    if (polygonized) path += ` L ${c.x} ${c.y}`;
    else path += ` C ${b.x + (c.x - a.x) / 6} ${b.y + (c.y - a.y) / 6} ${c.x - (d.x - b.x) / 6} ${c.y - (d.y - b.y) / 6} ${c.x} ${c.y}`;
  }
  return path + " Z";
}

export function traceCurve(
  ctx: CanvasRenderingContext2D, points: readonly CurvePoint[], polygonized: boolean,
  transform: (point: CurvePoint) => CurvePoint = point => point,
) {
  ctx.beginPath();
  if (!points.length) return;
  const first = transform(points[0]);
  ctx.moveTo(first.x, first.y);
  for (let i = 0; i < points.length; i++) {
    const a = points[(i + points.length - 1) % points.length], b = points[i];
    const c = points[(i + 1) % points.length], d = points[(i + 2) % points.length];
    const end = transform(c);
    if (polygonized) ctx.lineTo(end.x, end.y);
    else {
      const c1 = transform({ x: b.x + (c.x - a.x) / 6, y: b.y + (c.y - a.y) / 6 });
      const c2 = transform({ x: c.x - (d.x - b.x) / 6, y: c.y - (d.y - b.y) / 6 });
      ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, end.x, end.y);
    }
  }
  ctx.closePath();
}

/** Shared by preview, drawing and collider creation. No field work per frame. */
export function getCurveGeometry(kind: BodyKind, source: readonly CurvePoint[], settings: ShapeCurveSettings): CurveGeometry {
  const key = `${sourceKey(source)}|${settings.fieldVersion ?? 1}|${settings.cornerRadius}|${settings.variation}|${settings.seed}|${settings.fullness ?? 0}|${settings.detail ?? 40}|${!!settings.preserveArea}|${settings.polygonized}`;
  const live = liveGeometry.get(settings);
  if (live?.key === key) return live.geometry;
  const cached = geometryCache.get(key);
  if (cached) { liveGeometry.set(settings, { key, geometry: cached }); return cached; }
  const generated = settings.fieldVersion === 2
    ? organicSilhouette(source, settings)
    : { points: buildLegacyCurveOutline(kind, source, settings), components: 1 };
  const detail = Math.max(12, Math.min(64, Math.round(settings.detail ?? 40)));
  const display = simplifyOutline(generated.points, settings.polygonized ? detail : Math.min(80, detail * 2));
  const collision = simplifyOutline(display, detail);
  // Matter recenters the collider at its area centroid. Use that same offset
  // for artwork, rather than drifting when a lobe changes the center of mass.
  const center = outlineCenter(collision);
  const shift = (p: CurvePoint) => ({ x: p.x - center.x, y: p.y - center.y });
  const outline = (settings.polygonized ? collision : display).map(shift);
  const geometry = { outline, collision: collision.map(shift), path: curvePath(outline, settings.polygonized), components: generated.components };
  if (geometryCache.size >= 80) geometryCache.delete(geometryCache.keys().next().value!);
  geometryCache.set(key, geometry);
  liveGeometry.set(settings, { key, geometry });
  return geometry;
}

export function buildCurveOutline(kind: BodyKind, source: readonly CurvePoint[], settings: ShapeCurveSettings) {
  return getCurveGeometry(kind, source, settings).outline;
}
