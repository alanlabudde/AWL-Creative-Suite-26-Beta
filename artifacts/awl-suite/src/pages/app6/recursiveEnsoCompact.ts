import type { EnsoPoint, EnsoStroke } from "./ensoBrush";
import type { RecursiveEnsoSlots } from "./recursiveEnsoLibrary";

/** Compact only working templates, never the saved source drawings. */
export function compactRecursiveStroke(stroke: EnsoStroke, strength = 1, regularLine = false): EnsoStroke {
  const points = stroke.points;
  if (points.length <= 3) return stroke;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  const factor = Math.max(1, Math.min(20, strength));
  const tolerance = Math.max(1e-8, Math.min(0.35 * factor, Math.hypot(maxX - minX, maxY - minY) * 0.0015 * factor));
  const widthTolerance = Math.max(0.1, Math.max(stroke.velocityWidthMin, stroke.velocityWidthMax, stroke.width) * 0.015 * factor);
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  // Never remove dash/visibility edges or explicitly inserted paint boundaries.
  for (let i = 1; i < points.length; i++) {
    if (points[i].visible !== points[i - 1].visible || points[i].hardCut || points[i - 1].hardCut) {
      keep[i] = keep[i - 1] = 1;
    }
  }
  const anchors = points.map((_, i) => i).filter(i => keep[i]);
  const stack: Array<[number, number]> = anchors.slice(1).map((end, i) => [anchors[i], end]);
  while (stack.length) {
    const [start, end] = stack.pop()!;
    const a = points[start], b = points[end];
    const dx = b.x - a.x, dy = b.y - a.y, length2 = dx * dx + dy * dy;
    let best = 1, selected = -1;
    for (let i = start + 1; i < end; i++) {
      const p = points[i];
      const f = length2 > 1e-16 ? Math.max(0, Math.min(1,
        ((p.x - a.x) * dx + (p.y - a.y) * dy) / length2)) : (i - start) / (end - start);
      let error = Math.hypot(p.x - a.x - f * dx, p.y - a.y - f * dy) / tolerance;
      const check = (key: "speed" | "pointerSpeed" | "velocityWidth" | "t", limit: number) => {
        const av = a[key], bv = b[key], pv = p[key];
        if (av !== undefined && bv !== undefined && pv !== undefined)
          error = Math.max(error, Math.abs(pv - av - f * (bv - av)) / limit);
      };
      if (!regularLine || stroke.paintStyle?.speedBrightness) {
        check("speed", 0.025 * factor); check("pointerSpeed", 0.025 * factor);
      }
      if (!regularLine || stroke.velocityWidth) check("velocityWidth", widthTolerance);
      if (!regularLine) check("t", 0.005 * factor);
      if (error > best) { best = error; selected = i; }
    }
    if (selected >= 0) {
      keep[selected] = 1;
      stack.push([start, selected], [selected, end]);
    }
  }
  const compact = points.filter((_, i) => keep[i]);
  if (compact.length === points.length) return stroke;
  return { ...stroke, points: compact, renderSampleCount: stroke.renderSampleCount ?? points.length };
}

export function compactRecursiveSlots(slots: RecursiveEnsoSlots, strength = 1, regularLine = false): RecursiveEnsoSlots {
  return slots.map(slot => slot && ({ ...slot, strokes: slot.strokes.map(stroke =>
    compactRecursiveStroke(stroke, strength, regularLine)) }));
}

/**
 * Enso bristles need smooth spatial sampling, but recursion need not store those
 * samples in every copy. Expand one temporary render stroke at a time.
 */
export function refineRecursiveStroke(stroke: EnsoStroke): EnsoStroke {
  if (!stroke.renderSampleCount || stroke.points.length < 2 || stroke.renderMode === "line") return stroke;
  const source = stroke.points;
  const lengths = source.slice(1).map((p, i) => Math.hypot(p.x - source[i].x, p.y - source[i].y));
  const total = lengths.reduce((sum, n) => sum + n, 0);
  if (total < 1e-9) return stroke;
  const count = Math.min(260, stroke.renderSampleCount, Math.max(12, Math.ceil(total / 2)));
  const points: EnsoPoint[] = [source[0]];
  for (let i = 1; i < source.length; i++) {
    const a = source[i - 1], b = source[i];
    const steps = Math.max(1, Math.ceil(count * lengths[i - 1] / total));
    for (let step = 1; step <= steps; step++) {
      if (step === steps) { points.push(b); continue; }
      const f = step / steps;
      const lerp = (key: "pointerSpeed" | "velocityWidth") =>
        a[key] === undefined || b[key] === undefined ? undefined : a[key]! + f * (b[key]! - a[key]!);
      points.push({ ...a, x: a.x + f * (b.x - a.x), y: a.y + f * (b.y - a.y),
        speed: a.speed + f * (b.speed - a.speed), t: a.t + f * (b.t - a.t),
        pointerSpeed: lerp("pointerSpeed"), velocityWidth: lerp("velocityWidth"), hardCut: false });
    }
  }
  return { ...stroke, points };
}
