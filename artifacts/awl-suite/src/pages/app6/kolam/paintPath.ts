import type { KolamPathSection } from "./engine";

export interface KolamPaintFragment extends KolamPathSection {
  sourceIndex: number;
}

/** Smooth interpolation between section-center grades, including the loop seam. */
export function kolamSmoothGrades(
  fragments: KolamPaintFragment[],
  sourceGrades: number[],
): number[] {
  if (!fragments.length || !sourceGrades.length) return [];
  const lengths = sourceGrades.map(() => 0);
  for (const fragment of fragments) lengths[fragment.sourceIndex] += fragment.length;
  let total = 0;
  const centers = lengths.map((length) => {
    const center = total + length / 2;
    total += length;
    return center;
  });
  let distance = 0;
  let left = -1;
  return fragments.map((fragment) => {
    const position = distance + fragment.length / 2;
    distance += fragment.length;
    while (left + 1 < centers.length && centers[left + 1] <= position) left++;
    const aIndex = left < 0 ? centers.length - 1 : left;
    const bIndex = (aIndex + 1) % centers.length;
    const a = left < 0 ? centers[aIndex] - total : centers[aIndex];
    const b = left < 0 ? centers[0] : bIndex === 0 ? centers[0] + total : centers[bIndex];
    const t = Math.max(0, Math.min(1, (position - a) / Math.max(1e-9, b - a)));
    const smooth = t * t * (3 - 2 * t);
    return sourceGrades[aIndex] + (sourceGrades[bIndex] - sourceGrades[aIndex]) * smooth;
  });
}

/** Exact cubic subcurves with a screen-space length bound for pixel paint rhythms. */
export function kolamPaintFragments(
  sections: KolamPathSection[],
  scaleX: number,
  scaleY: number,
  maxPixels = 0.75,
): KolamPaintFragment[] {
  return sections.flatMap((section, sourceIndex) => {
    const { startX: ax, startY: ay, endX: bx, endY: by } = section;
    const controls = section.controls;
    const point = (t: number) => {
      if (!controls) return { x: ax + (bx - ax) * t, y: ay + (by - ay) * t };
      const [cx, cy, dx, dy] = controls;
      const u = 1 - t;
      return {
        x: u ** 3 * ax + 3 * u * u * t * cx + 3 * u * t * t * dx + t ** 3 * bx,
        y: u ** 3 * ay + 3 * u * u * t * cy + 3 * u * t * t * dy + t ** 3 * by,
      };
    };
    const tangent = (t: number) => {
      if (!controls) return { x: bx - ax, y: by - ay };
      const [cx, cy, dx, dy] = controls;
      const u = 1 - t;
      return {
        x: 3 * (u * u * (cx - ax) + 2 * u * t * (dx - cx) + t * t * (bx - dx)),
        y: 3 * (u * u * (cy - ay) + 2 * u * t * (dy - cy) + t * t * (by - dy)),
      };
    };
    const physicalLength = (x: number, y: number) => Math.hypot(x * scaleX, y * scaleY);
    const derivativeBound = controls
      ? 3 * Math.max(
          physicalLength(controls[0] - ax, controls[1] - ay),
          physicalLength(controls[2] - controls[0], controls[3] - controls[1]),
          physicalLength(bx - controls[2], by - controls[3]),
        )
      : physicalLength(bx - ax, by - ay);
    const count = Math.max(1, Math.ceil(derivativeBound / Math.max(0.1, maxPixels)));
    return Array.from({ length: count }, (_, index) => {
      const t0 = index / count;
      const t1 = (index + 1) / count;
      const a = point(t0), b = point(t1), mid = point((t0 + t1) / 2);
      const ta = tangent(t0), tb = tangent(t1), tm = tangent((t0 + t1) / 2);
      const dt = (t1 - t0) / 3;
      const subControls: [number, number, number, number] | undefined = controls
        ? [a.x + ta.x * dt, a.y + ta.y * dt, b.x - tb.x * dt, b.y - tb.y * dt]
        : undefined;
      return {
        ...section,
        sourceIndex,
        startX: a.x, startY: a.y, endX: b.x, endY: b.y,
        midX: mid.x, midY: mid.y, angle: Math.atan2(tm.y, tm.x),
        controls: subControls,
        length: physicalLength(mid.x - a.x, mid.y - a.y) + physicalLength(b.x - mid.x, b.y - mid.y),
        d: subControls
          ? `M${a.x} ${a.y}C${subControls.join(" ")} ${b.x} ${b.y}`
          : `M${a.x} ${a.y}L${b.x} ${b.y}`,
      };
    });
  });
}
