import assert from 'node:assert/strict';
import { buildPolyhedronRenderData } from '../polyhedronAdapter';
import { buildMixedPackingBodies } from './multiGeometry';

async function run() {
  const cube = buildPolyhedronRenderData('C');
  const generatedSdf = { ...cube, recipe: 'sdf:test-01', name: 'SDF TEST_01' };
  const resolved = await buildMixedPackingBodies(
    [{ recipe: generatedSdf.recipe, label: generatedSdf.name, count: 1 }],
    { x: 1, y: 1, z: 1 },
    [],
    true,
    recipe => recipe === generatedSdf.recipe ? generatedSdf : undefined,
  );
  assert.equal(resolved.sources[0].recipe, 'sdf:test-01');
  assert.equal(resolved.prototypes.length, 1);

  const regular = await buildMixedPackingBodies(
    [{ recipe: 'C', label: 'Cube', count: 1 }],
    { x: 1, y: 1, z: 1 },
    [],
    true,
  );
  assert.equal(regular.sources[0].recipe, 'C');
  assert.equal(regular.prototypes.length, 1);

  await assert.rejects(
    buildMixedPackingBodies(
      [{ recipe: 'sdf:missing', label: 'Missing SDF', count: 1 }],
      { x: 1, y: 1, z: 1 },
      [],
      true,
    ),
    /generated SDF mesh is no longer available/,
  );

  console.log('PASS Scatter & Attract resolves cached SDF meshes, keeps regular recipes, and reports missing SDF meshes clearly.');
}

void run();
