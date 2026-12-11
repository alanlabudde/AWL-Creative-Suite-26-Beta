import test from "node:test";
import assert from "node:assert/strict";
import { applyBitCrush, generateZzfxSamples } from "./zzfxCore";
import {
  DEFAULT_PATCHES,
  makeSuiteExportBundle,
  parseClassicZzfxArray,
  parseSuiteExportBundle,
  toClassicZzfxArray,
} from "./soundBankStore";
import { renderZzfxmSong } from "./zzfxm";
import { encodeWav } from "../wavExport";

test("ZzFX generator returns finite audible PCM at the requested sample rate", () => {
  const samples = generateZzfxSamples([0.7, 0, 220, 0, 0.03, 0.01, 0], 8000);
  assert.equal(samples.length, 329);
  assert.ok(samples.some((sample) => sample !== 0));
  assert.ok(samples.every(Number.isFinite));
});

test("extension bit-crush quantizes and holds samples without changing length", () => {
  const input = Float32Array.from([0.14, 0.26, 0.51, -0.51, -0.22]);
  const output = applyBitCrush(input, 2, 2);
  assert.equal(output.length, input.length);
  assert.equal(output[0], output[1]);
  assert.equal(output[2], output[3]);
  assert.ok(output.every((sample) => Number.isFinite(sample)));
});

test("classic ZzFX arrays round-trip and reject executable expressions", () => {
  const params = DEFAULT_PATCHES[0].params;
  const source = toClassicZzfxArray(params);
  assert.deepEqual(parseClassicZzfxArray(source), params);
  assert.throws(() => parseClassicZzfxArray("[1, alert(1)]"), /Only numeric/);
});

test("Suite patch JSON retains the ext envelope and safely round-trips", () => {
  const source = JSON.stringify(makeSuiteExportBundle(DEFAULT_PATCHES[0]));
  const patch = parseSuiteExportBundle(source, "test-import");
  assert.equal(patch.id, "test-import");
  assert.equal(patch.name, DEFAULT_PATCHES[0].name);
  assert.deepEqual(patch.params, DEFAULT_PATCHES[0].params);
  assert.deepEqual(patch.ext, DEFAULT_PATCHES[0].ext);
  assert.equal(patch.ext.harmonics?.enabled, false);
  assert.throws(() => parseSuiteExportBundle(JSON.stringify({
    schema: "zzfxmod26.patch.v1",
    name: "bad",
    core: { params: ["not a number"] },
    ext: {},
  })), /supported/);
});

test("older Suite JSON imports with harmonics safely Off", () => {
  const patch = parseSuiteExportBundle(JSON.stringify({
    schema: "zzfxmod26.patch.v1",
    name: "Legacy sound",
    core: { params: [0.5, 0, 220] },
    ext: {},
  }), "legacy-import");
  assert.equal(patch.ext.harmonics?.enabled, false);
  assert.equal(patch.ext.harmonics?.mode, "off");
  assert.equal(patch.ext.harmonics?.mix, 0.55);
});

test("harmonic controls round-trip in Suite JSON but stay out of classic ZzFX arrays", () => {
  const sourcePatch = {
    ...DEFAULT_PATCHES[0],
    ext: {
      ...DEFAULT_PATCHES[0].ext,
      harmonics: {
        enabled: true,
        mode: "pinch" as const,
        variant: "bright" as const,
        mix: 0.72,
        ring: 0.84,
        pinchClick: false,
      },
    },
  };
  const imported = parseSuiteExportBundle(JSON.stringify(makeSuiteExportBundle(sourcePatch)), "harmonic-import");
  assert.deepEqual(imported.ext.harmonics, sourcePatch.ext.harmonics);
  assert.deepEqual(parseClassicZzfxArray(toClassicZzfxArray(sourcePatch.params)), sourcePatch.params);
});

test("WAV exporter writes a valid PCM RIFF header", async () => {
  const wav = encodeWav([Float32Array.from([0, 0.5, -0.5])], 8000);
  const bytes = new Uint8Array(await wav.arrayBuffer());
  assert.equal(wav.type, "audio/wav");
  assert.equal(String.fromCharCode(...bytes.slice(0, 4)), "RIFF");
  assert.equal(String.fromCharCode(...bytes.slice(8, 12)), "WAVE");
});

test("ZzFXM renderer produces finite stereo output for a one-note pattern", () => {
  const channel = [0, 0, ...Array.from({ length: 16 }, (_, index) => index === 0 ? 24 : 0)];
  const [left, right] = renderZzfxmSong(
    [[[0.6, 0, 220, 0, 0.05, 0.08, 0]], [[channel]], [0], 120],
    8000,
  );
  assert.equal(left.length, right.length);
  assert.ok(left.length > 0);
  assert.ok(left.some((sample) => sample !== 0));
  assert.ok(right.some((sample) => sample !== 0));
  assert.ok(left.every(Number.isFinite) && right.every(Number.isFinite));
});

