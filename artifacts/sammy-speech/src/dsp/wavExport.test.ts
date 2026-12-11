import assert from "node:assert/strict";
import test from "node:test";
import { encodeWav16 } from "./wavExport";

test("encodes a padded mono 16-bit PCM RIFF/WAV", async () => {
  const audio = {
    samples: new Float32Array([-1, -0.5, 0, 0.5, 1]),
    sampleRate: 44_100,
  };
  const { blob, filename } = encodeWav16(audio, { padMs: 1, takeNumber: 7 });
  const bytes = new DataView(await blob.arrayBuffer());

  assert.equal(blob.type, "audio/wav");
  assert.equal(filename, "sammy_speech_solo_007.wav");
  assert.equal(bytes.getUint32(24, true), 44_100);
  assert.equal(bytes.getUint16(22, true), 1);
  assert.equal(bytes.getUint16(34, true), 16);
  assert.equal(bytes.getInt16(132, true), -32_768);
  assert.equal(bytes.getInt16(134, true), -16_384);
  assert.equal(bytes.getInt16(138, true), 16_384);
  assert.equal(bytes.getInt16(140, true), 32_767);
});

test("replaces non-finite samples with silence and bounds clipping", async () => {
  const { blob } = encodeWav16({
    samples: new Float32Array([Number.NaN, Number.POSITIVE_INFINITY, 2, -2]),
    sampleRate: 44_100,
  }, { padMs: 0 });
  const bytes = new DataView(await blob.arrayBuffer());

  assert.equal(bytes.getInt16(44, true), 0);
  assert.equal(bytes.getInt16(46, true), 0);
  assert.equal(bytes.getInt16(48, true), 32_767);
  assert.equal(bytes.getInt16(50, true), -32_768);
});
