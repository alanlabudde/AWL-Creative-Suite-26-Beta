import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createSqrtChiTrianglePatch,
  sqrtChiTileCount,
  validateSqrtChiSubstitution,
} from './sqrt-chi-triangle-geometry';

type Point = { x: number; y: number };
const area = (vertices: readonly Point[]) => Math.abs(vertices.reduce((sum, point, index) => {
  const next = vertices[(index + 1) % vertices.length];
  return sum + point.x * next.y - next.x * point.y;
}, 0)) / 2;

function bounds(vertices: readonly Point[]) {
  return {
    minX: Math.min(...vertices.map(point => point.x)),
    maxX: Math.max(...vertices.map(point => point.x)),
    minY: Math.min(...vertices.map(point => point.y)),
    maxY: Math.max(...vertices.map(point => point.y)),
  };
}

function interiorsOverlap(first: readonly Point[], second: readonly Point[]) {
  for (const polygon of [first, second]) {
    for (let index = 0; index < polygon.length; index += 1) {
      const a = polygon[index];
      const b = polygon[(index + 1) % polygon.length];
      const nx = -(b.y - a.y);
      const ny = b.x - a.x;
      const firstProjection = first.map(point => point.x * nx + point.y * ny);
      const secondProjection = second.map(point => point.x * nx + point.y * ny);
      const overlap = Math.min(Math.max(...firstProjection), Math.max(...secondProjection))
        - Math.max(Math.min(...firstProjection), Math.min(...secondProjection));
      if (overlap <= 1e-10 * Math.hypot(nx, ny)) return false;
    }
  }
  return true;
}

function containsTriangle(outer: readonly Point[], point: Point) {
  let sign = 0;
  for (let index = 0; index < outer.length; index += 1) {
    const a = outer[index];
    const b = outer[(index + 1) % outer.length];
    const cross = (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x);
    if (Math.abs(cross) < 1e-9) continue;
    if (sign && Math.sign(cross) !== sign) return false;
    sign = Math.sign(cross);
  }
  return true;
}

test('published √χ coordinates define eight similar triangles that cover the root', () => {
  const validation = validateSqrtChiSubstitution();
  assert.equal(validation.ok, true);
  assert.ok(Math.abs(validation.parentArea - validation.childArea) < 1e-8);
  assert.equal(validation.childSideRatiosMatch, true);

  const firstStep = createSqrtChiTrianglePatch(1);
  const parent = [
    { x: 4.100139295061985, y: 0 },
    { x: 0.3707089417258405, y: 4.0833463139239 },
    { x: -5.005220790506547, y: 0 },
  ];
  assert.equal(firstStep.length, 8);
  for (const tile of firstStep) {
    for (const point of tile.vertices) assert.equal(containsTriangle(parent, point), true);
  }
  for (let first = 0; first < firstStep.length; first += 1) {
    for (let second = first + 1; second < firstStep.length; second += 1) {
      assert.equal(interiorsOverlap(firstStep[first].vertices, firstStep[second].vertices), false);
    }
  }
});

test('largest-area substitution follows source step counts and conserves the triangular patch', () => {
  assert.equal(sqrtChiTileCount(1), 8);
  assert.equal(sqrtChiTileCount(2), 15);
  assert.equal(sqrtChiTileCount(12), 127);
  assert.equal(sqrtChiTileCount(18), 316);
  assert.equal(sqrtChiTileCount(36), 1471);
  assert.equal(sqrtChiTileCount(42), 2591);

  for (const step of [1, 2, 6, 18, 42]) {
    const tiles = createSqrtChiTrianglePatch(step);
    const totalArea = tiles.reduce((sum, tile) => sum + area(tile.vertices), 0);
    assert.ok(Math.abs(totalArea - 18.590169271178034) < 1e-7, `area at step ${step}`);
    const boxes = tiles.map(tile => bounds(tile.vertices));
    for (let first = 0; first < tiles.length; first += 1) {
      for (const point of tiles[first].vertices) {
        assert.equal(containsTriangle([
          { x: 4.100139295061985, y: 0 },
          { x: 0.3707089417258405, y: 4.0833463139239 },
          { x: -5.005220790506547, y: 0 },
        ], point), true);
      }
      for (let second = first + 1; second < tiles.length; second += 1) {
        const a = boxes[first];
        const b = boxes[second];
        if (Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX) <= 1e-10
          || Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY) <= 1e-10) continue;
        assert.equal(interiorsOverlap(tiles[first].vertices, tiles[second].vertices), false,
          `overlap at step ${step}: ${tiles[first].id} / ${tiles[second].id}`);
      }
    }
  }
});
