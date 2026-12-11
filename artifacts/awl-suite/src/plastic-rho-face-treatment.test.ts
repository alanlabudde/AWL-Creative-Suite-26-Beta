import assert from 'node:assert/strict';
import test from 'node:test';
import { createPlasticRhoPatch } from './plastic-rho-geometry';
import {
  plasticRhoDiagonal,
  plasticRhoFaceColor,
} from './plastic-rho-face-treatment';

test('the selected diagonal is stable for a tile lineage', () => {
  const id = 'rho.0.1.0.1';
  assert.equal(plasticRhoDiagonal(id), plasticRhoDiagonal(id));
  assert.ok([0, 1].includes(plasticRhoDiagonal(id)));
});

test('first face keeps the ancestor color and zero variation keeps both faces equal', () => {
  const palette = ['#126b85', '#dd982c', '#783b93'];
  assert.equal(plasticRhoFaceColor('rho.0.1', 0, '#126b85', palette, 0.8), '#126b85');
  assert.equal(plasticRhoFaceColor('rho.0.1', 1, '#126b85', palette, 0), '#126b85');
});

test('secondary face color is deterministic and responds to the selected palette', () => {
  const id = 'rho.0.1.1';
  const base = '#126b85';
  const palette = ['#126b85', '#dd982c', '#783b93', '#bd365e'];
  const first = plasticRhoFaceColor(id, 1, base, palette, 0.78);
  assert.match(first, /^#[0-9a-f]{6}$/i);
  assert.equal(first, plasticRhoFaceColor(id, 1, base, palette, 0.78));
  assert.notEqual(first, base);
  assert.notEqual(
    first,
    plasticRhoFaceColor(id, 1, base, ['#126b85', '#ffffff'], 0.78),
  );
});

test('face color variation is clamped and palettes with one color stay unchanged', () => {
  assert.equal(
    plasticRhoFaceColor('rho.0', 1, '#126b85', ['#ffffff'], 1),
    '#126b85',
  );
  assert.equal(
    plasticRhoFaceColor('rho.0', 1, '#126b85', ['#126b85', '#ffffff'], 4),
    '#ffffff',
  );
});

test('both diagonal choices partition the original quads without changing their vertices', () => {
  const tiles = createPlasticRhoPatch(28);
  const original = JSON.stringify(tiles);
  const area = (points: readonly { x: number; y: number }[]) => Math.abs(
    points.reduce((sum, point, index) => {
      const next = points[(index + 1) % points.length];
      return sum + point.x * next.y - next.x * point.y;
    }, 0),
  ) / 2;
  const diagonals = new Set<number>();
  tiles.forEach(tile => {
    const diagonal = plasticRhoDiagonal(tile.id);
    diagonals.add(diagonal);
    const indices = diagonal === 0
      ? [[0, 1, 2], [0, 2, 3]]
      : [[1, 2, 3], [1, 3, 0]];
    const faceArea = indices.reduce(
      (sum, face) => sum + area(face.map(index => tile.vertices[index])),
      0,
    );
    assert.ok(Math.abs(faceArea - area(tile.vertices)) < 1e-12, tile.id);
  });
  assert.equal(diagonals.size, 2);
  assert.equal(JSON.stringify(tiles), original);
});
