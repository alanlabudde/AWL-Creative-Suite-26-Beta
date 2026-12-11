import type { KrinklePoint } from './krinkle-tiling-core';

function cross(a: KrinklePoint, b: KrinklePoint, c: KrinklePoint) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function pointInTriangle(point: KrinklePoint, a: KrinklePoint, b: KrinklePoint, c: KrinklePoint, epsilon: number) {
  return cross(a, b, point) >= -epsilon
    && cross(b, c, point) >= -epsilon
    && cross(c, a, point) >= -epsilon;
}

/** Ear-clips a simple counterclockwise outline into non-overlapping triangles. */
export function triangulateKrinkleOutline(outline: readonly KrinklePoint[]) {
  if (outline.length < 3) throw new Error('A tile outline needs at least three corners.');
  const points = [...outline];
  const signedArea = points.reduce((sum, point, index) => {
    const next = points[(index + 1) % points.length];
    return sum + point.x * next.y - next.x * point.y;
  }, 0) / 2;
  if (Math.abs(signedArea) < 1e-12) throw new Error('Krinkle tile outline has zero area.');
  if (signedArea < 0) points.reverse();

  const extent = Math.max(
    1,
    ...points.map(point => Math.max(Math.abs(point.x), Math.abs(point.y))),
  );
  const epsilon = extent * extent * 1e-11;
  const remaining = points.map((_, index) => index);
  const triangles: Array<[number, number, number]> = [];
  let attempts = 0;
  const maxAttempts = points.length * points.length * 4;

  while (remaining.length > 3 && attempts < maxAttempts) {
    let clipped = false;
    for (let cursor = 0; cursor < remaining.length; cursor += 1) {
      const prev = remaining[(cursor + remaining.length - 1) % remaining.length];
      const current = remaining[cursor];
      const next = remaining[(cursor + 1) % remaining.length];
      const a = points[prev], b = points[current], c = points[next];
      const turn = cross(a, b, c);

      // Straight vertices are safe to remove from the fill mesh; the original
      // outline is still retained for the tile's edge rendering.
      if (Math.abs(turn) <= epsilon) {
        remaining.splice(cursor, 1);
        clipped = true;
        break;
      }
      if (turn < 0) continue;

      let containsVertex = false;
      for (const candidate of remaining) {
        if (candidate === prev || candidate === current || candidate === next) continue;
        if (pointInTriangle(points[candidate], a, b, c, epsilon)) {
          containsVertex = true;
          break;
        }
      }
      if (containsVertex) continue;
      triangles.push([prev, current, next]);
      remaining.splice(cursor, 1);
      clipped = true;
      break;
    }
    if (!clipped) throw new Error('Krinkle tile outline is not a simple polygon.');
    attempts += 1;
  }

  if (remaining.length === 3) triangles.push([remaining[0], remaining[1], remaining[2]]);
  if (triangles.length < 1) throw new Error('Krinkle tile could not be triangulated.');
  const triangleArea = triangles.reduce((sum, [a, b, c]) =>
    sum + Math.abs(cross(points[a], points[b], points[c])) / 2, 0);
  if (Math.abs(triangleArea - Math.abs(signedArea)) > Math.max(1e-7, Math.abs(signedArea) * 1e-7)) {
    throw new Error('Krinkle fill triangulation did not preserve tile area.');
  }
  return { points, triangles };
}
