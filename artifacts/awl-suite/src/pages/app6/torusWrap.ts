/**
 * torusWrap.ts — Torus coordinate and edge-ghosting utilities
 *
 * Two complementary concerns:
 *
 * 1. **Ghost offsets** — `getGhostOffsets` / `getGhostOffsetsRect`
 *    Return the canvas offsets needed to draw a shape at up to 4 positions
 *    so it appears to wrap seamlessly across torus edges.
 *
 * 2. **Continuous coordinate tracking** — `torusDelta` / `torusDelta2D` /
 *    `continuousTorusStep`
 *    Compute the shortest-path (minimum-image convention) delta between two
 *    torus positions so that strokes continue smoothly across boundaries
 *    without snapping to the opposite side.
 */

// ────────────────────────────────────────────────────────────────────────────
// Types
// ────────────────────────────────────────────────────────────────────────────

export interface GhostOffset {
  dx: number;
  dy: number;
}

// ────────────────────────────────────────────────────────────────────────────
// Ghost-copy helpers
// ────────────────────────────────────────────────────────────────────────────

/**
 * Returns all (dx, dy) offsets needed to ghost a circular shape of
 * `radius` centred at torus coordinates (wx, wy) within a torus of
 * `torusSize × torusSize`.
 *
 * The first entry is always {dx:0, dy:0} (primary draw position).
 * Additional entries represent wrapped copies at torus boundaries.
 *
 * @param wx        Torus-wrapped x coordinate (0 … torusSize)
 * @param wy        Torus-wrapped y coordinate (0 … torusSize)
 * @param radius    Half-size of the shape in canvas pixels
 * @param torusSize Width/height of the torus canvas
 */
export function getGhostOffsets(
  wx: number,
  wy: number,
  radius: number,
  torusSize: number,
  torusHeight: number = torusSize
): GhostOffset[] {
  const xs: number[] = [0];
  if (wx < radius) xs.push(torusSize);
  if (wx > torusSize - radius) xs.push(-torusSize);

  const ys: number[] = [0];
  if (wy < radius) ys.push(torusHeight);
  if (wy > torusHeight - radius) ys.push(-torusHeight);

  const offsets: GhostOffset[] = [];
  for (const dx of xs) {
    for (const dy of ys) {
      offsets.push({ dx, dy });
    }
  }
  return offsets;
}

/**
 * Returns ghost offsets for a rectangular shape given separate half-extents.
 *
 * @param wx        Torus-wrapped x coordinate
 * @param wy        Torus-wrapped y coordinate
 * @param halfW     Half-width of the shape
 * @param halfH     Half-height of the shape
 * @param torusSize Width/height of the torus canvas
 */
export function getGhostOffsetsRect(
  wx: number,
  wy: number,
  halfW: number,
  halfH: number,
  torusSize: number,
  torusHeight: number = torusSize
): GhostOffset[] {
  const xs: number[] = [0];
  if (wx < halfW) xs.push(torusSize);
  if (wx > torusSize - halfW) xs.push(-torusSize);

  const ys: number[] = [0];
  if (wy < halfH) ys.push(torusHeight);
  if (wy > torusHeight - halfH) ys.push(-torusHeight);

  const offsets: GhostOffset[] = [];
  for (const dx of xs) {
    for (const dy of ys) {
      offsets.push({ dx, dy });
    }
  }
  return offsets;
}

// ────────────────────────────────────────────────────────────────────────────
// Continuous coordinate tracking (minimum-image convention)
// ────────────────────────────────────────────────────────────────────────────

/**
 * Returns the shortest-path signed delta from `a` to `b` on a 1-D torus of
 * circumference `torusSize`.
 *
 * The result lies in (-torusSize/2, +torusSize/2].
 *
 * Example: on a 700-unit torus, from a=690 to b=10 returns +20 (i.e. 10 units
 * forward across the wrap boundary) rather than -680 (the long way round).
 *
 * @param a         Previous torus coordinate (wrapped, 0 … torusSize)
 * @param b         New torus coordinate (wrapped, 0 … torusSize)
 * @param torusSize Circumference / size of the torus
 */
export function torusDelta(a: number, b: number, torusSize: number): number {
  let d = b - a;
  if (d > torusSize / 2) d -= torusSize;
  if (d < -torusSize / 2) d += torusSize;
  return d;
}

/**
 * Returns the 2-D minimum-image delta vector from (ax, ay) to (bx, by).
 *
 * Each component is independently wrapped to the shortest path, so the
 * result correctly handles wrap-arounds on either or both axes.
 *
 * @param ax        Previous x (wrapped, 0 … torusSize)
 * @param ay        Previous y (wrapped, 0 … torusSize)
 * @param bx        New x (wrapped, 0 … torusSize)
 * @param by        New y (wrapped, 0 … torusSize)
 * @param torusSize Width/height of the torus
 */
export function torusDelta2D(
  ax: number, ay: number,
  bx: number, by: number,
  torusSize: number,
  torusHeight: number = torusSize
): { dx: number; dy: number } {
  return {
    dx: torusDelta(ax, bx, torusSize),
    dy: torusDelta(ay, by, torusHeight),
  };
}

/**
 * Compute the unwrapped end-point for a single stroke step.
 *
 * Given a previous wrapped position `prev` and the new wrapped position
 * `next`, returns:
 *   - `dx`, `dy`: shortest-path delta (minimum-image convention)
 *   - `unwrappedX`, `unwrappedY`: `prev + delta`, suitable for passing to
 *     drawing helpers that operate in unwrapped continuous coordinates
 *
 * This is the canonical way to advance a torus stroke without snapping.
 *
 * @param prevX     Previous wrapped x (0 … torusSize)
 * @param prevY     Previous wrapped y (0 … torusSize)
 * @param nextX     New wrapped x (0 … torusSize)
 * @param nextY     New wrapped y (0 … torusSize)
 * @param torusSize Width/height of the torus
 */
export function continuousTorusStep(
  prevX: number, prevY: number,
  nextX: number, nextY: number,
  torusSize: number,
  torusHeight: number = torusSize
): { dx: number; dy: number; unwrappedX: number; unwrappedY: number } {
  const dx = torusDelta(prevX, nextX, torusSize);
  const dy = torusDelta(prevY, nextY, torusHeight);
  return { dx, dy, unwrappedX: prevX + dx, unwrappedY: prevY + dy };
}
