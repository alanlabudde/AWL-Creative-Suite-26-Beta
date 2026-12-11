import assert from 'node:assert/strict';
import test from 'node:test';
import { createPlasticRhoPatch } from './plastic-rho-geometry';
import { DEFAULT_PLASTIC_HIERARCHY, plasticAncestorAtStep, plasticHierarchyColor } from './plastic-rho-palette';

test('ancestor steps include the B and C delay transitions', () => {
  assert.equal(plasticAncestorAtStep('rho.0.1.0', 1), 'rho.0');
  assert.equal(plasticAncestorAtStep('rho.0.1.0', 2), 'rho.0');
  assert.equal(plasticAncestorAtStep('rho.0.1.0', 3), 'rho.0.1');
  assert.equal(plasticAncestorAtStep('rho.1.0', 3), 'rho.1');
  assert.equal(plasticAncestorAtStep('rho.1.0', 4), 'rho.1.0');
});

test('all fine leaves resolve to the actual coarser substitution cells', () => {
  const leaves = createPlasticRhoPatch(24);
  for (const step of [0, 8, 12, 18, 24]) {
    const expected = createPlasticRhoPatch(step).map(t => t.id).sort();
    const actual = [...new Set(leaves.map(t => plasticAncestorAtStep(t.id, step)))].sort();
    assert.deepEqual(actual, expected);
  }
});

test('siblings inherit an exact family anchor at zero variation', () => {
  const config = { ...DEFAULT_PLASTIC_HIERARCHY, step: 1, variation: 0 };
  assert.equal(plasticHierarchyColor('rho.0.0', config), plasticHierarchyColor('rho.0.1.1', config));
  assert.equal(plasticHierarchyColor('rho.0.0', config), plasticHierarchyColor('rho.0', config));
  const leaves = createPlasticRhoPatch(24);
  assert.ok(new Set(leaves.map(t => plasticHierarchyColor(t.id, { ...config, step: 18 }))).size > 1);
});

test('descendant variation is deterministic and bounded by the selected strength', () => {
  const id = 'rho.0.1.0.0.1.0.1';
  const config = { ...DEFAULT_PLASTIC_HIERARCHY, step: 4, variation: 0.25 };
  const result = plasticHierarchyColor(id, config);
  assert.match(result, /^#[0-9a-f]{6}$/);
  assert.equal(result, plasticHierarchyColor(id, config));
  const anchor = plasticHierarchyColor(id, { ...config, variation: 0 });
  for (const offset of [1, 3, 5]) {
    const difference = Math.abs(Number.parseInt(result.slice(offset, offset + 2), 16)
      - Number.parseInt(anchor.slice(offset, offset + 2), 16));
    assert.ok(difference <= 64);
  }
});
