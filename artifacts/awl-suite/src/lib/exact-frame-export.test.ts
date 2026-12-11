import assert from 'node:assert/strict';
import { test } from 'node:test';
import { centeredSourceCrop, exactFrameDimensions } from './exact-frame-export';

test('square and HDTV exports use exact raster aspect ratios', () => {
  assert.deepEqual(exactFrameDimensions(2048, 1079, 'hdtv'), { width: 1920, height: 1080 });
  assert.deepEqual(exactFrameDimensions(1920, 1080, 'hdtv'), { width: 1920, height: 1080 });
  assert.deepEqual(exactFrameDimensions(2048, 1079, 'square'), { width: 1079, height: 1079 });
  assert.deepEqual(exactFrameDimensions(2048, 2048, 'square'), { width: 2048, height: 2048 });

  const hdtvCrop = centeredSourceCrop(2048, 1079, 'hdtv');
  assert.equal(hdtvCrop.y, 0);
  assert.ok(Math.abs(hdtvCrop.width / hdtvCrop.height - 16 / 9) < 1e-12);
  const squareCrop = centeredSourceCrop(2048, 1079, 'square');
  assert.ok(Math.abs(squareCrop.width / squareCrop.height - 1) < 1e-12);
});
