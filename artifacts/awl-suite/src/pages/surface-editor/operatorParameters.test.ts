import assert from 'node:assert/strict';
import test from 'node:test';
import { adjustableOperatorRecipe, adjustableOperators, initialOperatorValues } from './operatorParameters';
import { buildPolyhedronRenderData } from './polyhedronAdapter';

test('Kis defaults to all faces, including triangular icosahedron faces', () => {
  const prefix = adjustableOperatorRecipe('k', initialOperatorValues('k'));
  assert.equal(prefix, 'k(0,0.12)');
  const solid = buildPolyhedronRenderData(`${prefix}I`);
  assert.equal(solid.faceCount, 60);
  assert.equal(solid.vertexCount, 32);
});

test('zero and negative Kis heights are retained and change geometry', () => {
  const meshes = [-0.12, 0, 0.12].map(height =>
    buildPolyhedronRenderData(`${adjustableOperatorRecipe('k', { height })}C`));
  assert.ok(meshes.every(mesh => mesh.faceCount === 24));
  assert.notDeepEqual(meshes[0].vertices, meshes[1].vertices);
  assert.notDeepEqual(meshes[1].vertices, meshes[2].vertices);
});

test('face-limited Kis affects only matching faces', () => {
  assert.equal(buildPolyhedronRenderData(`${adjustableOperatorRecipe('k', { height: 0.12 }, 5)}I`).faceCount, 20);
  assert.equal(buildPolyhedronRenderData(`${adjustableOperatorRecipe('k', { height: 0.12 }, 3)}I`).faceCount, 60);
});

test('all adjustable defaults produce finite geometry', () => {
  for (const code of Object.keys(adjustableOperators)) {
    const solid = buildPolyhedronRenderData(`${adjustableOperatorRecipe(code, initialOperatorValues(code))}C`);
    assert.ok(solid.faceCount > 6, code);
    assert.ok([...solid.vertices, ...solid.fillPositions].every(Number.isFinite), code);
  }
});

test('slider bounds serialize safely and reject invalid values', () => {
  assert.equal(adjustableOperatorRecipe('k', { height: 99 }), 'k(0,0.6)');
  assert.throws(() => adjustableOperatorRecipe('k', { height: NaN }));
  assert.throws(() => adjustableOperatorRecipe('k', { height: 0.1 }, 2));
});

test('slider previews derive from one fixed baseline, not the preceding preview', () => {
  const baseline = 'aD';
  const recipes = [0.1, 0.2, 0.3].map(height => `${adjustableOperatorRecipe('k', { height })}${baseline}`);
  for (const recipe of recipes) {
    assert.equal((recipe.match(/k\(/g) ?? []).length, 1);
    assert.equal(buildPolyhedronRenderData(recipe).faceCount, 120);
  }
});
