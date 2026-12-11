import assert from 'node:assert/strict';
import { TorusGeometry } from 'three';
import { ensureStageSafeMesh, parseObjectSetJson, serializeObjectSet, type SavedObjectRecord } from './objectSetStore';
import { DEFAULT_BIOMORPHIC_CONFIG } from './biomorphicWarp';
import { composeLibraryStage, type LibraryStageGroup } from './libraryStage';

const geometry = new TorusGeometry(0.7, 0.2, 40, 200);
const positions = Float32Array.from(geometry.getAttribute('position').array);
const indices = Uint32Array.from(geometry.index!.array);
const record: SavedObjectRecord = {
  id: 'original-id', name: 'Tunnel test', createdAt: 1234,
  recipe: { kind: 'sdf', input: { sources: [{ recipe: 'C', weight: 1 }], stretch: [1, 1, 1],
    resolution: 24, smooth: 0, biomorphicConfig: structuredClone(DEFAULT_BIOMORPHIC_CONFIG) } },
  positions, indices, triangleCount: indices.length / 3,
};
const backup = serializeObjectSet([record]);
const restored = parseObjectSetJson(backup)[0];
assert.notEqual(restored.id, record.id, 'Imports are new copies, not overwrites');
assert.deepEqual(restored.positions, positions, 'Full geometry round-trip is exact');
assert.deepEqual(restored.indices, indices);
assert.deepEqual(restored.recipe, record.recipe);
const light = parseObjectSetJson(serializeObjectSet([record], false))[0];
assert.equal(light.positions, undefined);
assert.equal(light.indices, undefined);
assert.deepEqual(light.recipe, record.recipe);
assert.throws(() => parseObjectSetJson('{"format":"other","items":[]}'), /Not an AWL/);
assert.throws(() => parseObjectSetJson(JSON.stringify({ format: 'AWL_OBJECT_SET_V1', items: [
  { name: 'Invalid', recipe: {}, positions: [0, 0, 0], indices: [0, 1, 2] },
] })), /Invalid or oversized geometry/);
assert.throws(() => parseObjectSetJson(JSON.stringify({ format: 'AWL_OBJECT_SET_V1', items: [
  { name: 'Fractional index', recipe: {}, positions: [0, 0, 0], indices: [0, 0.5, 0] },
] })), /Invalid or oversized geometry/);
const before = positions.slice(), beforeIndices = indices.slice();
for (const cap of [3000, 6000, 12000]) {
  const result = ensureStageSafeMesh(positions, indices, cap);
  assert(result.finalTriangles <= cap, 'Actual cap, not a heuristic flag');
  assert(result.finalTriangles > 0);
  assert(result.positions.every(Number.isFinite));
  assert.equal(result.finalTriangles, result.indices.length / 3);
  assert.deepEqual(positions, before, 'Saved original must not be modified');
  assert.deepEqual(indices, beforeIndices);
  console.log(`PASS triangle cap ${cap}: ${result.originalTriangles} → ${result.finalTriangles}`);
}
const duplicate = new Uint32Array(12001 * 3);
for (let i = 0; i < duplicate.length; i += 3) duplicate.set([0, 1, 2], i);
const duplicateResult = ensureStageSafeMesh(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), duplicate);
assert.equal(duplicateResult.finalTriangles, 1, 'Previously supplied cap counterexample is cleaned correctly');

const base = { positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), triangleCount: 1, resolution: 0, sourceNames: ['base'] };
const group: LibraryStageGroup = {
  base, restore: { geometryMode: 'polyhedron', polyhedronRecipe: 'C', stretchX: 1, stretchY: 1, stretchZ: 1, tilingEnabled: false, netView: false },
  items: [{ id: '1', name: 'One', mesh: base }, { id: '2', name: 'Two', mesh: base }],
};
const combined = composeLibraryStage(group);
assert.equal(combined.triangleCount, 3);
assert.deepEqual(combined.positions.slice(0, 9), base.positions);
assert(combined.positions[9] > 1 && combined.positions[18] > combined.positions[12], 'Objects are placed beside each other');
assert.equal(composeLibraryStage({ ...group, items: [group.items[1]] }).triangleCount, 2);
assert.deepEqual(composeLibraryStage({ ...group, items: [] }).positions, base.positions, 'Clear preserves the original');
geometry.dispose();
console.log('PASS full and recipe-only backups, IDs, import validation, non-destructive Stage add/remove/clear, and preserved original geometry.');
