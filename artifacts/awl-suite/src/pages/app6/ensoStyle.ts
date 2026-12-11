import type { EnsoPoint, EnsoStroke } from "./ensoBrush";
import { adjustColorBrightness, getComplementaryColor, getTertiaryColor, interpolateColor } from "./colorUtils";

export const ENSO_PALETTES = [
  { value: "solid", label: "Solid" },
  { value: "zebra", label: "Zebra" },
  { value: "random-zebra", label: "Random Zebra" },
  { value: "monochrome", label: "Monochromatic" },
  { value: "random-monochrome", label: "Random Monochromatic" },
  { value: "two-inks", label: "Two Inks" },
  { value: "ink-wash", label: "Ink Wash" },
  { value: "earthy", label: "Earthy" },
] as const;
export type EnsoPalette = typeof ENSO_PALETTES[number]["value"];

/** Snapshot of shared painting controls, not a separate set of Enso controls. */
export interface EnsoPaintStyle {
  alternatingColors?: boolean; alternatePixels?: number;
  grColorEnabled?: boolean; grColorScale?: number; grColorSpread?: number;
  tertiaryColors?: boolean; tertiaryDegrees?: number;
  colorGradation?: boolean; gradationColorA?: string; gradationColorB?: string; gradationDistance?: number;
  speedBrightness?: boolean; brightnessOffset?: number;
  jitterSize?: boolean; jitterSizeMin?: number; jitterSizeMax?: number;
  jitterDistance?: boolean; jitterDistanceMin?: number; jitterDistanceMax?: number;
  dashEnabled?: boolean; dashOnLength?: number; dashOffLength?: number; dashGREnabled?: boolean;
  rakeEnabled?: boolean; rakeNodes?: number; rakeSpacing?: number;
  randomColors?: string[];
  invert?: boolean;
  showArrows?: boolean; arrowSpacing?: number; arrowSize?: number;
}

const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export function ensoRandom(seed: number, index: number, salt = 0): number {
  let x = (seed | 0) ^ Math.imul(index + 1, 0x9e3779b9) ^ Math.imul(salt + 1, 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}
function noise(seed: number, distance: number, salt: number): number {
  const cell = Math.floor(distance / 8);
  const t = distance / 8 - cell;
  const smooth = t * t * (3 - 2 * t);
  return ensoRandom(seed, cell, salt) * (1 - smooth) + ensoRandom(seed, cell + 1, salt) * smooth;
}
function boundaries(total: number, seed: number, style: EnsoPaintStyle, dash: boolean): number[] {
  const result: number[] = [];
  let distance = 0, index = 0;
  while (distance < total) {
    const golden = dash ? style.dashGREnabled : style.grColorEnabled;
    const spread = Math.max(0, Math.round(style.grColorSpread ?? 0));
    const exponent = Math.floor(ensoRandom(seed, index, dash ? 71 : 43) * (2 * spread + 1)) - spread;
    const interval = golden
      ? Math.max(1, (style.grColorScale ?? 10) * Math.pow(1.6180339887, exponent))
      : dash
        ? index % 2 === 0 ? style.dashOnLength ?? 10 : style.dashOffLength ?? 10
        : style.alternatePixels ?? 10;
    distance += Math.max(0.25, interval);
    if (distance < total - 1e-8) result.push(distance);
    index++;
  }
  return result;
}
function upperBound(values: readonly number[], distance: number): number {
  let low = 0, high = values.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (values[mid] <= distance) low = mid + 1;
    else high = mid;
  }
  return low;
}
export function ensoPathDistances(points: readonly EnsoPoint[]): number[] {
  const distances = [0];
  for (let i = 1; i < points.length; i++) distances.push(distances[i - 1] +
    Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y));
  return distances;
}

export function createEnsoPaint(stroke: EnsoStroke) {
  const style = stroke.paintStyle ?? {};
  const distances = stroke.points.map(point => point.paintDistance);
  const pathDistances = distances.every(distance => distance !== undefined)
    ? distances as number[] : ensoPathDistances(stroke.points);
  const total = pathDistances[pathDistances.length - 1] ?? 0;
  const colorBounds = style.alternatingColors || (style.tertiaryColors && !style.colorGradation)
    ? boundaries(total, stroke.seed, style, false) : [];
  const dashBounds = style.dashEnabled ? boundaries(total, stroke.seed, style, true) : [];
  const randomColors = style.randomColors?.filter(color => /^#[0-9a-f]{6}$/i.test(color)) ?? [];
  const colorAt = (index: number, offset: number, distance = 0, speed = 0) => {
    let base = stroke.color;
    if (randomColors.length) base = randomColors[Math.floor(
      ensoRandom(stroke.seed, Math.floor(distance / 80), 99) * randomColors.length)];
    if (style.colorGradation) {
      const phase = (distance / Math.max(0.25, style.gradationDistance ?? 100)) % 2;
      base = interpolateColor(style.gradationColorA ?? stroke.color,
        style.gradationColorB ?? "#ffffff", phase <= 1 ? phase : 2 - phase);
    }
    const flipped = (upperBound(colorBounds, distance) & 1) === 1;
    const tertiaryFlip = flipped && style.tertiaryColors && !style.colorGradation;
    const pairFlip = flipped && !tertiaryFlip;
    const tinted = !!style.colorGradation || randomColors.length > 0;
    let color = base;
    switch (stroke.palette) {
      case "zebra":
      case "random-zebra": {
        const white = stroke.palette === "zebra" ? index % 2 === 1 :
          ensoRandom(stroke.seed, index, 17) > 0.5;
        color = white !== pairFlip ? "#ffffff" : "#000000";
        if (tinted) color = interpolateColor(color, base, 0.55);
        break;
      }
      case "two-inks":
        color = ((index % 2 === 1) !== pairFlip) ? stroke.secondaryColor ?? "#ffffff" : base;
        if (tinted && ((index % 2 === 1) !== pairFlip)) color = interpolateColor(color, base, 0.35);
        break;
      case "monochrome":
      case "random-monochrome": {
        const shade = stroke.palette === "monochrome" ? clamp((offset + 1) / 2) :
          ensoRandom(stroke.seed, index, 23);
        color = shade < 0.5
          ? interpolateColor(base, "#000000", (0.5 - shade) * 1.1)
          : interpolateColor(base, "#ffffff", (shade - 0.5) * 1.1);
        break;
      }
      case "earthy": {
        const earth = ["#31594c", "#8a9d67", "#d4a634", "#a3652b", "#594b38", "#c8b77a"];
        color = earth[index % earth.length];
        if (tinted) color = interpolateColor(color, base, 0.45);
        break;
      }
    }
    if (tertiaryFlip) color = getTertiaryColor(color, style.tertiaryDegrees ?? 120);
    else if (flipped && !["zebra", "random-zebra", "two-inks"].includes(stroke.palette ?? "")) {
      color = getComplementaryColor(color);
    }
    if (style.speedBrightness) color = adjustColorBrightness(color,
      clamp((speed - 0.1) / 1.4), style.brightnessOffset ?? 0);
    const outputColor = style.invert ? "#ffffff" : color;
    const tint = stroke.colorTint;
    return tint
      ? interpolateColor(outputColor, tint.color, clamp(tint.mix))
      : outputColor;
  };
  const colorBreaks = [...colorBounds];
  if (randomColors.length) for (let d = 80; d < total; d += 80) colorBreaks.push(d);
  colorBreaks.sort((a, b) => a - b);
  return {
    total, colorBounds, colorBreaks, dashBounds, colorAt,
    breaksBetween: (from: number, to: number) =>
      colorBreaks.slice(upperBound(colorBreaks, from), upperBound(colorBreaks, to)),
    alphaAt: (distance: number) => 1 - clamp(stroke.opacityFade ?? 0) * clamp(
      distance / Math.max(1e-9, stroke.progressDistance ??
        (stroke.streaming ? distance + 1200 : total)),
    ),
    dynamicColor: !!(colorBounds.length || style.colorGradation || style.speedBrightness ||
      randomColors.length || stroke.opacityFade),
    visibleAt: (distance: number) => !style.dashEnabled || (upperBound(dashBounds, distance) & 1) === 0,
    dashWindowAt: (distance: number) => {
      const index = upperBound(dashBounds, distance);
      return { from: index === 0 ? 0 : dashBounds[index - 1],
        to: index === dashBounds.length ? total : dashBounds[index] };
    },
  };
}
export type EnsoPaint = ReturnType<typeof createEnsoPaint>;

/** Insert exact style/dash boundaries before applying seeded, spatial jitter. */
export function prepareEnsoStroke(stroke: EnsoStroke): EnsoStroke {
  const style = stroke.paintStyle;
  if (!style || stroke.points.length < 2) return stroke;
  const active = style.dashEnabled || style.alternatingColors || style.tertiaryColors ||
    style.colorGradation || style.speedBrightness || style.jitterSize || style.jitterDistance ||
    style.rakeEnabled || style.showArrows || style.randomColors?.length;
  if (!active) return stroke;
  const source = stroke.points;
  const distances = ensoPathDistances(source);
  const paint = createEnsoPaint(stroke);
  const positions = [...distances, ...paint.colorBounds, ...paint.dashBounds];
  if (style.colorGradation) {
    const length = Math.max(0.25, style.gradationDistance ?? 100);
    for (let d = length; d < paint.total; d += length) positions.push(d);
  }
  if (style.randomColors?.length) for (let d = 80; d < paint.total; d += 80) positions.push(d);
  if (style.jitterDistance || style.jitterSize) for (let d = 4; d < paint.total; d += 4) positions.push(d);
  const sorted = positions.sort((a, b) => a - b).filter((d, i, all) => i === 0 || d - all[i - 1] > 1e-7);
  const hardCuts = new Set(paint.dashBounds.map(distance => distance.toFixed(6)));
  let cursor = 0;
  const sample = (distance: number): EnsoPoint => {
    while (cursor < source.length - 2 && distances[cursor + 1] < distance - 1e-8) cursor++;
    const a = source[cursor], b = source[cursor + 1];
    const t = clamp((distance - distances[cursor]) / Math.max(1e-9, distances[cursor + 1] - distances[cursor]));
    const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
    const jitterAmplitude = style.jitterDistance
      ? (style.jitterDistanceMin ?? 0) + noise(stroke.seed, distance, 7) *
        ((style.jitterDistanceMax ?? 0) - (style.jitterDistanceMin ?? 0)) : 0;
    const angle = noise(stroke.seed, distance, 11) * Math.PI * 4;
    const jitterWidth = (style.jitterSizeMin ?? 1) + noise(stroke.seed, distance, 13) *
      ((style.jitterSizeMax ?? 5) - (style.jitterSizeMin ?? 1));
    const referenceWidth = stroke.velocityWidth
      ? Math.max(stroke.velocityWidthMin, stroke.velocityWidthMax) : stroke.width;
    return {
      x: x + Math.cos(angle) * jitterAmplitude, y: y + Math.sin(angle) * jitterAmplitude,
      t: a.t + (b.t - a.t) * t,
      speed: a.speed + (b.speed - a.speed) * t,
      pointerSpeed: (a.pointerSpeed ?? 0) + ((b.pointerSpeed ?? 0) - (a.pointerSpeed ?? 0)) * t,
      paintSpeed: (a.paintSpeed ?? 0) + ((b.paintSpeed ?? 0) - (a.paintSpeed ?? 0)) * t,
      velocityWidth: a.velocityWidth === undefined || b.velocityWidth === undefined ? undefined :
        a.velocityWidth + (b.velocityWidth - a.velocityWidth) * t,
      visible: (t < 0.5 ? a.visible : b.visible) !== false,
      paintDistance: distance,
      widthJitter: style.jitterSize ? jitterWidth / Math.max(0.001, referenceWidth) : 1,
      hardCut: hardCuts.has(distance.toFixed(6)),
    };
  };
  const samples = sorted.map(sample);
  const points: EnsoPoint[] = [];
  let previousVisible: boolean | undefined;
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1], b = samples[i];
    const visible = paint.visibleAt((sorted[i - 1] + sorted[i]) / 2) && a.visible !== false;
    if (i === 1 || visible !== previousVisible) points.push({ ...a, visible });
    points.push({ ...b, visible });
    previousVisible = visible;
  }
  return { ...stroke, points };
}

export function ensoRakeStrokes(stroke: EnsoStroke): EnsoStroke[] {
  const style = stroke.paintStyle;
  const count = style?.rakeEnabled ? clamp(Math.round(style.rakeNodes ?? 1), 1, 20) : 1;
  if (count === 1) return [stroke];
  return Array.from({ length: count }, (_, tine) => ({
    ...stroke,
    points: stroke.points.map((point, i, points) => {
      const before = points[Math.max(0, i - 1)], after = points[Math.min(points.length - 1, i + 1)];
      const dx = after.x - before.x, dy = after.y - before.y;
      const length = Math.hypot(dx, dy) || 1;
      const offset = (tine - (count - 1) / 2) * (style?.rakeSpacing ?? 20);
      return { ...point, x: point.x - dy / length * offset, y: point.y + dx / length * offset };
    }),
  }));
}
