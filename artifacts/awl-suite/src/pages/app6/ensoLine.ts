import type { EnsoPoint, EnsoStroke } from "./ensoBrush";
import type { EnsoPaint } from "./ensoStyle";

export interface RegularLineRun {
  points: EnsoPoint[];
  halfWidths: number[];
  color: string;
}

/** Plain centerline geometry: no Enso bristle spread, depletion or end taper. */
export function regularLineWidths(stroke: EnsoStroke, speedWidth?: (point: EnsoPoint) => number): number[] {
  return stroke.points.map(point => Math.max(0,
    (stroke.velocityWidth ? point.velocityWidth ?? speedWidth?.(point) ?? stroke.width : stroke.width) * (point.widthJitter ?? 1)));
}

export function regularLineRuns(stroke: EnsoStroke, paint: EnsoPaint, widths: number[]): RegularLineRun[] {
  const runs: RegularLineRun[] = [];
  const distances = [0];
  for (let i = 1; i < stroke.points.length; i++) {
    const a = stroke.points[i - 1], b = stroke.points[i];
    distances.push(distances[i - 1] + Math.hypot(b.x - a.x, b.y - a.y));
  }
  let active: RegularLineRun | null = null;
  for (let i = 1; i < stroke.points.length; i++) {
    const a = stroke.points[i - 1], b = stroke.points[i];
    if (distances[i] - distances[i - 1] < 1e-9) continue;
    const distance = ((a.paintDistance ?? distances[i - 1]) + (b.paintDistance ?? distances[i])) / 2;
    if (a.visible === false || !paint.visibleAt(distance)) { active = null; continue; }
    const color = paint.colorAt(0, 0, distance, ((a.pointerSpeed ?? 0) + (b.pointerSpeed ?? 0)) / 2);
    if (active && active.color === color && active.points[active.points.length - 1] === a) {
      active.points.push(b); active.halfWidths.push(widths[i] / 2);
    } else {
      active = { points: [a, b], halfWidths: [widths[i - 1] / 2, widths[i] / 2], color };
      runs.push(active);
    }
  }
  return runs;
}
