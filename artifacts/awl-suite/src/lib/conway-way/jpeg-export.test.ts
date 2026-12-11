import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeJpeg, jpegDimensions, JPEG_QUALITY, svgUnitsPerPixel } from './jpeg-export';

test('JPEG exports use 2048 width, retain square/HDTV aspect and quality 95%', () => {
  assert.deepEqual(jpegDimensions(100, 100), { width: 2048, height: 2048 });
  assert.deepEqual(jpegDimensions(1600, 900), { width: 2048, height: 1152 });
  assert.equal(JPEG_QUALITY, .95);
  assert.throws(() => jpegDimensions(0, 100), /Invalid/);
  assert.throws(() => jpegDimensions(1, 100000), /too tall/);
});
test('export freezes screen-sized lines at the preview scale rather than making them thinner', () => {
  assert.equal(svgUnitsPerPixel({ width: 1040, height: 600 }, { width: 520, height: 300 }), 2);
  assert.equal(svgUnitsPerPixel({ width: 1040, height: 600 }, { width: 520, height: 200 }), 3);
  assert.throws(() => svgUnitsPerPixel({ width: 100, height: 100 }, { width: 0, height: 0 }), /visible/);
});
test('JPEG encoder requests the real JPEG format and correct quality, and reports failure', async () => {
  const jpeg = new Blob(['test-jpeg'], { type: 'image/jpeg' });
  const canvas = { toBlob(callback: BlobCallback, type: string, quality: number) {
    assert.equal(type, 'image/jpeg'); assert.equal(quality, .95); callback(jpeg);
  } } as HTMLCanvasElement;
  assert.equal(await encodeJpeg(canvas), jpeg);
  const failed = { toBlob(callback: BlobCallback) { callback(null); } } as HTMLCanvasElement;
  await assert.rejects(encodeJpeg(failed), /could not encode/);
  const wrongFormat = { toBlob(callback: BlobCallback) { callback(new Blob(['png'], { type: 'image/png' })); } } as HTMLCanvasElement;
  await assert.rejects(encodeJpeg(wrongFormat), /different image format/);
});
