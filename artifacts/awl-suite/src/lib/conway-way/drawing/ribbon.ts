import type { Point } from '../geometry';
import type { DrawingPoint, RecordedStroke, RibbonSettings } from './types';

export type RibbonCell = { points: Point[]; color: string; opacity: number; source: string };
export function seededRandom(seed: number) {
  let s = (Math.trunc(seed) >>> 0) || 1;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}
export function pathDistances(points: readonly Point[]): number[] {
  const d = [0];
  for (let i = 1; i < points.length; i++) d.push(d[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y));
  return d;
}
function clamp(v: number, a: number, b: number) { return Math.max(a, Math.min(b, v)); }
export function crossbarDistances(total: number, r: RibbonSettings, strokeSeed: number): number[] {
  const random = seededRandom(r.seed + strokeSeed), result = [0];
  for (let d = 0; d < total - 1e-8;) {
    const exponent = Math.floor(random() * (2 * r.goldenSpread + 1)) - r.goldenSpread;
    const gap = clamp(r.spacing * (r.spacingMode === 'golden' ? Math.pow((1 + Math.sqrt(5)) / 2, exponent) : 1), r.minGap, r.maxGap);
    d = Math.min(total, d + gap); result.push(d);
    if (result.length > 12_000) throw new Error('Ribbon divisions exceed 12,000 crossbars. Increase spacing; no source paths were discarded.');
  }
  // A short terminal cell is unavoidable unless the previous gap can absorb it.
  if (result.length > 2 && total - result[result.length - 2] < r.minGap) {
    const before = result[result.length - 3];
    if (total - before <= r.maxGap) result.splice(result.length - 2, 1);
    else {
      const middle = (before + total) / 2;
      if (middle - before >= r.minGap && total - middle <= r.maxGap) result[result.length - 2] = middle;
    }
  }
  return result;
}

/** Source arc distance drives widths and tie positions, not simplified sampling. */
export function ribbonCells(master: RecordedStroke, working: RecordedStroke, r: RibbonSettings): { cells: RibbonCell[]; warnings: string[] } {
  const points = master.closed && Math.hypot(master.points[0].x - master.points.at(-1)!.x, master.points[0].y - master.points.at(-1)!.y) > 1e-8
    ? [...master.points, master.points[0]] : master.points;
  const distances = pathDistances(points), total = distances.at(-1)!;
  if (total < 1e-8) return { cells: [], warnings: [] };
  const warnings: string[] = [], h = Math.min(total / 8, Math.max(1, r.maxWidth / 4));
  const at = (distance: number): DrawingPoint => {
    let d = distance;
    if (master.closed) d = ((d % total) + total) % total;
    else d = clamp(d, 0, total);
    let lo = 0, hi = distances.length - 1;
    while (lo + 1 < hi) { const mid = (lo + hi) >> 1; if (distances[mid] <= d) lo = mid; else hi = mid; }
    const a = points[lo], b = points[hi], t = (d - distances[lo]) / Math.max(1e-12, distances[hi] - distances[lo]);
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, color: a.color ?? master.color,
      opacity: a.opacity ?? master.opacity,
      ...(a.speed !== undefined && b.speed !== undefined ? { speed: a.speed + (b.speed - a.speed) * t } : {}) };
  };
  const speeds = points.flatMap(p => p.speed !== undefined ? [p.speed] : []);
  let minSpeed = Infinity, maxSpeed = -Infinity;
  speeds.forEach(s => { minSpeed = Math.min(minSpeed, s); maxSpeed = Math.max(maxSpeed, s); });
  const velocityAvailable = speeds.length === points.length;
  if (r.widthMode === 'velocity' && !velocityAvailable)
    warnings.push(`${master.source}: no complete recorded speed profile; ribbon uses the explicit constant width instead.`);
  const driver = (d: number) => {
    if (r.widthMode === 'velocity' && velocityAvailable) return maxSpeed > minSpeed ? clamp((at(d).speed! - minSpeed) / (maxSpeed - minSpeed), 0, 1) : .5;
    if (r.widthMode === 'curvature') {
      const a = at(d - h), b = at(d), c = at(d + h);
      const ux = b.x - a.x, uy = b.y - a.y, vx = c.x - b.x, vy = c.y - b.y;
      const scale = Math.hypot(ux, uy) * Math.hypot(vx, vy);
      return scale < 1e-12 ? 0 : clamp(Math.acos(clamp((ux * vx + uy * vy) / scale, -1, 1)) / Math.PI, 0, 1);
    }
    return 0;
  };
  const crossSection = (d: number): [Point, Point] => {
    let width = r.width;
    if (r.widthMode !== 'constant' && (r.widthMode !== 'velocity' || velocityAvailable)) {
      let value = driver(d);
      if (r.smoothing) value = value * (1 - r.smoothing) +
        (driver(d - h) + 2 * value + driver(d + h)) / 4 * r.smoothing;
      if (r.reverse) value = 1 - value;
      width = r.minWidth + (r.maxWidth - r.minWidth) * value;
    }
    if (r.taperTips && !master.closed) width *= Math.min(1, d / Math.max(1, r.maxWidth), (total - d) / Math.max(1, r.maxWidth));
    let center = at(d);
    const a = at(d - h * .1), b = at(d + h * .1);
    let dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
    if (length < 1e-9) {
      const before = at(Math.max(0, d - h)), after = at(Math.min(total, d + h));
      dx = after.x - before.x; dy = after.y - before.y; length = Math.hypot(dx, dy);
    }
    if (length < 1e-9) {
      // At a perfect reversal the symmetric tangent cancels. Use a real incident
      // source segment instead of rejecting an otherwise ordinary scribble.
      let nearest = Infinity;
      for (let i = 1; i < points.length; i++) {
        const sx = points[i].x - points[i - 1].x, sy = points[i].y - points[i - 1].y;
        const sl = Math.hypot(sx, sy), away = Math.abs((distances[i] + distances[i - 1]) / 2 - d);
        if (sl > 1e-9 && away < nearest) { dx = sx; dy = sy; length = sl; nearest = away; }
      }
      if (length < 1e-9) return [{ ...center }, { ...center }];
    }
    dx /= length; dy /= length;
    if (r.cap === 'square' && !master.closed && !r.taperTips) {
      if (d === 0) center = { x: center.x - dx * width / 2, y: center.y - dy * width / 2 };
      if (d === total) center = { x: center.x + dx * width / 2, y: center.y + dy * width / 2 };
    }
    return [{ x: center.x - dy * width / 2, y: center.y + dx * width / 2 },
      { x: center.x + dy * width / 2, y: center.y - dx * width / 2 }];
  };
  const ties = [...new Set([...crossbarDistances(total, r, master.seed),
    ...distances.filter((_, i) => i > 0 && i < points.length - 1 &&
      ((points[i - 1].color ?? master.color) !== (points[i].color ?? master.color) ||
       (points[i - 1].opacity ?? master.opacity) !== (points[i].opacity ?? master.opacity)))])].sort((a, b) => a - b);
  if (total < r.minGap || ties.some((d, i) => i && d - ties[i - 1] < r.minGap - 1e-6))
    warnings.push('A short cell remains because a path end or protected color transition cannot satisfy the selected gap bounds exactly.');
  const selected = new Set(working.points);
  const sampleDistances = distances.filter((_, i) => selected.has(points[i]));
  const cells: RibbonCell[] = [];
  let sampleCursor = 0;
  for (let i = 1; i < ties.length; i++) {
    const ds = [ties[i - 1]];
    while (sampleCursor < sampleDistances.length && sampleDistances[sampleCursor] < ties[i] - 1e-8) {
      const d = sampleDistances[sampleCursor++];
      if (d > ties[i - 1] + 1e-8) ds.push(d);
    }
    ds.push(ties[i]);
    const sections = ds.map(crossSection);
    const ring = [...sections.map(s => s[0]), ...sections.map(s => s[1]).reverse()];
    const clean = ring.filter((p, j) => Math.hypot(p.x - ring[(j + ring.length - 1) % ring.length].x, p.y - ring[(j + ring.length - 1) % ring.length].y) > 1e-8);
    const style = at((ties[i - 1] + ties[i]) / 2);
    if (clean.length >= 3) cells.push({ points: clean, color: style.color ?? master.color, opacity: style.opacity ?? master.opacity, source: master.source });
  }
  return { cells, warnings };
}
