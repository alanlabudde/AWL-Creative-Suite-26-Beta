import { aspectScale, type FieldAspect } from "./field-model";

/** Visual displacement only; never changes the physical force or source positions. */
export function meshDisplacement(
  gradient: { x: number; y: number }, aspect: FieldAspect, percent: number,
) {
  const magnitude = Math.hypot(gradient.x, gradient.y);
  if (magnitude < 1e-10) return { x: 0, y: 0 };
  // 100% permits 6% of the field height. Scale after saturation so the
  // 3000% experiment range remains effective even in strong fields.
  const amount = Math.min(.06, magnitude * .012) * Math.max(0, Math.min(3000, percent)) / 100;
  return { x: -gradient.x / magnitude * amount / aspectScale(aspect), y: -gradient.y / magnitude * amount };
}

/** Normalized grid lines at the same pixel spacing as the straight reference grid. */
export function gridLinePositions(length: number, spacing: number, toroidal: boolean) {
  if (!(length > 0) || !(spacing > 0)) return [];
  const positions: number[] = [];
  for (let pixel = 0; pixel <= length; pixel += spacing) {
    if (toroidal && pixel >= length - 1e-9) break;
    positions.push(pixel / length);
  }
  return positions;
}
