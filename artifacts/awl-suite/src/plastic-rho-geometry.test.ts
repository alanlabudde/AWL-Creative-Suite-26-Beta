import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createPlasticRhoPatch,
  plasticRhoTileCount,
  validatePlasticRhoReplacement,
  PLASTIC_RHO_SUBSTITUTION_LEVELS,
  PLASTIC_RHO_VIEW_BOUNDS,
} from './plastic-rho-geometry';

type Point = { x: number; y: number };
const rho = 1.324717957244746;
const area = (vertices: readonly Point[]) => Math.abs(vertices.reduce((sum, p, i) => {
  const q = vertices[(i + 1) % vertices.length];
  return sum + p.x * q.y - q.x * p.y;
}, 0)) / 2;
const near = (actual: number, expected: number, tolerance = 1e-10) =>
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`);

function bounds(vertices: readonly Point[]) {
  return {
    minX: Math.min(...vertices.map(p => p.x)),
    maxX: Math.max(...vertices.map(p => p.x)),
    minY: Math.min(...vertices.map(p => p.y)),
    maxY: Math.max(...vertices.map(p => p.y)),
  };
}

function interiorsOverlap(a: readonly Point[], b: readonly Point[]) {
  for (const polygon of [a, b]) {
    for (let i = 0; i < polygon.length; i += 1) {
      const p = polygon[i];
      const q = polygon[(i + 1) % polygon.length];
      const nx = -(q.y - p.y);
      const ny = q.x - p.x;
      const pa = a.map(v => v.x * nx + v.y * ny);
      const pb = b.map(v => v.x * nx + v.y * ny);
      const overlap = Math.min(Math.max(...pa), Math.max(...pb))
        - Math.max(Math.min(...pa), Math.min(...pb));
      if (overlap <= 1e-10 * Math.hypot(nx, ny)) return false;
    }
  }
  return true;
}

test('published signed-square coordinates give sqrt(rho):1:rho:rho² sides', () => {
  const root = createPlasticRhoPatch(0)[0].vertices;
  [Math.sqrt(rho), 1, rho, rho * rho].forEach((length, i) => {
    const a = root[i];
    const b = root[(i + 1) % 4];
    near(Math.hypot(b.x - a.x, b.y - a.y), length);
  });
});

test('three-state substitution uses A→BC, B→A, C→B', () => {
  assert.deepEqual(createPlasticRhoPatch(1).map(t => t.kind), ['rho-B', 'rho-C']);
  assert.deepEqual(createPlasticRhoPatch(2).map(t => t.kind), ['rho-A', 'rho-B']);
  assert.deepEqual(createPlasticRhoPatch(3).map(t => t.kind), ['rho-B', 'rho-C', 'rho-A']);
  assert.deepEqual(
    PLASTIC_RHO_SUBSTITUTION_LEVELS.map(plasticRhoTileCount),
    [37, 114, 351, 1081, 3329],
  );
  for (const depth of PLASTIC_RHO_SUBSTITUTION_LEVELS) {
    assert.equal(createPlasticRhoPatch(depth).length, plasticRhoTileCount(depth));
  }
});

test('the two child areas are rho⁻² and rho⁻³ of the parent', () => {
  const rootArea = area(createPlasticRhoPatch(0)[0].vertices);
  const children = createPlasticRhoPatch(1);
  near(area(children[0].vertices) / rootArea, rho ** -2);
  near(area(children[1].vertices) / rootArea, rho ** -3);
  assert.ok(validatePlasticRhoReplacement().ok);
});

test('square and HDTV interior windows are fully covered without gaps', () => {
  const view = PLASTIC_RHO_VIEW_BOUNDS;
  const cx = (view.minX + view.maxX) / 2;
  const cy = (view.minY + view.maxY) / 2;
  // Include a margin outside the nominal view for projection/fit rounding.
  const height = (view.maxY - view.minY) * 1.1;
  for (const depth of PLASTIC_RHO_SUBSTITUTION_LEVELS) {
  const tiles = createPlasticRhoPatch(depth);
  const boxes = tiles.map(tile => bounds(tile.vertices));
  for (const aspect of [1, 16 / 9]) {
    const width = height * aspect;
    for (let row = 0; row < 24; row += 1) {
      for (let column = 0; column < 40; column += 1) {
        const p = {
          x: cx - width / 2 + (column + 0.381966) * width / 40,
          y: cy - height / 2 + (row + 0.618034) * height / 24,
        };
        let owners = 0;
        tiles.forEach((tile, index) => {
          const box = boxes[index];
          if (p.x < box.minX || p.x > box.maxX || p.y < box.minY || p.y > box.maxY) return;
          let sign = 0;
          for (let i = 0; i < tile.vertices.length; i += 1) {
            const a = tile.vertices[i];
            const b = tile.vertices[(i + 1) % tile.vertices.length];
            const cross = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
            if (Math.abs(cross) < 1e-13) continue;
            if (sign && Math.sign(cross) !== sign) return;
            sign = Math.sign(cross);
          }
          owners += 1;
        });
        assert.equal(owners, 1, `depth ${depth}, aspect ${aspect}, sample ${p.x},${p.y}`);
      }
    }
  }
  }
});

test('deep substitution conserves area and never overlaps', () => {
  const root = createPlasticRhoPatch(0)[0].vertices;
  const tiles = createPlasticRhoPatch(28);
  near(tiles.reduce((sum, tile) => sum + area(tile.vertices), 0), area(root), 1e-9);
  // This is a boundary-changing substitution, not a nested dissection.
  // Replacements conserve area but need not stay inside the original quad.
  const boxes = tiles.map(tile => bounds(tile.vertices));
  for (let i = 0; i < tiles.length; i += 1) {
    for (let j = i + 1; j < tiles.length; j += 1) {
      const a = boxes[i];
      const b = boxes[j];
      if (Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX) <= 1e-10
        || Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY) <= 1e-10) continue;
      assert.equal(interiorsOverlap(tiles[i].vertices, tiles[j].vertices), false,
        `overlap: ${tiles[i].id} / ${tiles[j].id}`);
    }
  }
});
