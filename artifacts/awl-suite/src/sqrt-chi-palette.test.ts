import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SQRT_CHI_PALETTE_PRESETS,
  sqrtChiTileColor,
  type SqrtChiColorConfig,
} from './sqrt-chi-palette';
import { createSqrtChiTrianglePatch } from './sqrt-chi-triangle-geometry';
import type { PolygonTile } from './tiling-family';

const mosaic = [...SQRT_CHI_PALETTE_PRESETS.Mosaic];
const config = (overrides: Partial<SqrtChiColorConfig> = {}): SqrtChiColorConfig => ({
  mode: 'ancestry',
  colors: mosaic,
  anchorDepth: 1,
  inheritance: 0,
  ...overrides,
});
const tile = (id: string, generation = 2, kind?: string): PolygonTile => ({
  id,
  kind: kind ?? `sqrt-chi-${Number(id.split('.').at(-1)) || 0}`,
  vertices: [],
  center: { x: 0, y: 0 },
  orientation: 0,
  generation,
});

test('the palette system offers six editable eight-color presets', () => {
  assert.equal(Object.keys(SQRT_CHI_PALETTE_PRESETS).length, 6);
  for (const colors of Object.values(SQRT_CHI_PALETTE_PRESETS)) {
    assert.equal(colors.length, 8);
    assert.ok(colors.every(color => /^#[0-9a-f]{6}$/i.test(color)));
  }
});

test('hierarchical mode keeps the selected ancestor group together', () => {
  const first = sqrtChiTileColor(tile('sqrtchi.2.5.0'), config());
  const sibling = sqrtChiTileColor(tile('sqrtchi.2.5.7'), config());
  const neighboringGroup = sqrtChiTileColor(tile('sqrtchi.2.6.0'), config());
  assert.equal(first, sibling);
  assert.notEqual(first, neighboringGroup);
});

test('a selected source family keeps its color through deeper substitution levels', () => {
  const roots = createSqrtChiTrianglePatch(1);
  const root = roots.find(candidate => candidate.id === 'sqrtchi.0');
  assert.ok(root);
  const descendants = createSqrtChiTrianglePatch(18)
    .filter(candidate => candidate.id.startsWith(`${root.id}.`));
  assert.ok(descendants.length > 0);

  const familyConfig = config({ anchorDepth: 0, inheritance: 0 });
  const rootColor = sqrtChiTileColor(root, familyConfig);
  assert.ok(descendants.every(candidate => sqrtChiTileColor(candidate, familyConfig) === rootColor));
});

test('recursive mode follows the full branch path but retains a shared root color', () => {
  const recursive = config({ mode: 'recursive', inheritance: 1 });
  assert.notEqual(
    sqrtChiTileColor(tile('sqrtchi.2.5.1'), recursive),
    sqrtChiTileColor(tile('sqrtchi.2.6.1'), recursive),
  );
  const grouped = config({ mode: 'recursive', inheritance: 0 });
  assert.equal(
    sqrtChiTileColor(tile('sqrtchi.2.5.1'), grouped),
    sqrtChiTileColor(tile('sqrtchi.2.6.1'), grouped),
  );
});

test('depth and source-family modes color by their named structural property', () => {
  assert.notEqual(
    sqrtChiTileColor(tile('sqrtchi.2.5.1', 1), config({ mode: 'depth' })),
    sqrtChiTileColor(tile('sqrtchi.2.5.1', 2), config({ mode: 'depth' })),
  );
  assert.notEqual(
    sqrtChiTileColor(tile('sqrtchi.0.0', 0, 'sqrt-chi-0'), config({ mode: 'family' })),
    sqrtChiTileColor(tile('sqrtchi.1.0', 0, 'sqrt-chi-1'), config({ mode: 'family' })),
  );
});
