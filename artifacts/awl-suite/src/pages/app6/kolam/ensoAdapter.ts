import type { EnsoStroke } from "../ensoBrush";
import type { EnsoPaintStyle } from "../ensoStyle";
import type { KolamPathSection } from "./engine";

/**
 * A small, true-arclength Kolam path segment with the geometry grade and width
 * already calculated by the existing Kolam paint-style pipeline.
 */
export interface KolamEnsoSegment extends KolamPathSection {
  straightScore: number;
  widthPx: number;
}

export type KolamEnsoBrushSettings = Pick<EnsoStroke,
  | "color" | "opacity" | "dryBrush" | "velocityResponse" | "seed"
  | "bristleSpread" | "bristleOpacityVariation" | "bristleDiameter" | "bristleCount"
  | "outerBristlesThin" | "palette" | "secondaryColor" | "inkDepletion" | "opacityFade"
>;

export interface KolamEnsoTransform {
  originX: number;
  originY: number;
  scaleX: number;
  scaleY: number;
}

/**
 * Convert one closed Kolam loop to one Enso stroke. Widths, curve/straight
 * grades, and jitter have already been resolved by Kolam; all dimensions are
 * in screen-space pixels before this adapter runs.
 */
export function buildKolamEnsoStroke(
  segments: readonly KolamEnsoSegment[],
  brush: KolamEnsoBrushSettings,
  transform: KolamEnsoTransform,
  paintStyle: EnsoPaintStyle,
): EnsoStroke | null {
  if (segments.length < 2) return null;
  const drawable = segments.filter((segment) => segment.length > 1e-6);
  if (drawable.length < 2) return null;
  const total = drawable.reduce((sum, segment) => sum + segment.length, 0);
  if (total <= 1e-6) return null;

  const points: EnsoStroke["points"] = [];
  const smoothstep = (t: number) => t * t * (3 - 2 * t);
  let distance = 0;
  for (let i = 0; i < drawable.length; i++) {
    const segment = drawable[i];
    const previous = drawable[(i + drawable.length - 1) % drawable.length];
    const fraction = previous.length / Math.max(1e-9, previous.length + segment.length);
    const blend = smoothstep(fraction);
    const grade = previous.straightScore + (segment.straightScore - previous.straightScore) * blend;
    const widthPx = previous.widthPx + (segment.widthPx - previous.widthPx) * blend;
    const paintDistance = distance;
    points.push({
      x: transform.originX + segment.startX * transform.scaleX,
      y: transform.originY + segment.startY * transform.scaleY,
      t: paintDistance / total,
      speed: 0.35,
      pointerSpeed: 0,
      // Geometry grade can drive color brightness and dry side fibers, but
      // is intentionally separate from actual pointer-speed width.
      paintSpeed: 0.1 + Math.max(0, Math.min(1, grade)) * 1.4,
      velocityWidth: Math.max(0.07, widthPx),
      visible: true,
      paintDistance,
    });
    distance += segment.length;
  }

  const firstPoint = points[0];
  points.push({
    ...firstPoint,
    x: firstPoint.x + transform.scaleX * (drawable[drawable.length - 1].endX - drawable[0].startX),
    y: firstPoint.y + transform.scaleY * (drawable[drawable.length - 1].endY - drawable[0].startY),
    t: 1,
    paintDistance: total,
  });

  const envelope = Math.max(0.07, ...drawable.map((segment) => segment.widthPx));
  return {
    ...brush,
    points,
    width: envelope,
    // Per-point width is the existing Kolam curve/straight/jitter result.
    // Never substitute generated-path progress or stylus speed for it.
    velocitySensitive: false,
    velocityWidth: true,
    velocityWidthMin: envelope,
    velocityWidthMax: envelope,
    velocityWidthReverse: false,
    // Shared Kolam already perturbs its source path and grades width by section.
    // Applying Enso's freehand noise again would double both effects.
    paintStyle: { ...paintStyle, jitterDistance: false, jitterSize: false },
    closedLoop: true,
    loopWindingX: points[points.length - 1].x - points[0].x,
    loopWindingY: points[points.length - 1].y - points[0].y,
  };
}
