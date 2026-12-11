import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_PATCHES } from "./soundBankStore";
import { generateZzfxSamples } from "./zzfxCore";
import { HELD_NOTE_LOOP_CROSSFADE_SECONDS, HELD_NOTE_LOOP_SECONDS, prepareSustainLoop } from "./sustainLoop";

test("cosine crossfade reduces a mismatched loop-boundary jump", () => {
  const sampleRate = 8000;
  const frequency = 441;
  const samples = new Float32Array(sampleRate);
  for (let index = 0; index < samples.length; index += 1) {
    const seconds = index / sampleRate;
    samples[index] = 0.58 * Math.sin(2 * Math.PI * frequency * seconds)
      + 0.22 * Math.sin(2 * Math.PI * 673 * seconds + 0.4);
  }

  const startSample = Math.floor(0.1 * sampleRate);
  const cycles = Math.round(HELD_NOTE_LOOP_SECONDS * frequency);
  const endSample = startSample + Math.round(cycles * sampleRate / frequency);
  const directJump = Math.abs(samples[endSample - 1] - samples[startSample]);
  const loop = prepareSustainLoop(samples, sampleRate, 0.1);
  const crossfadedJump = Math.abs(samples[loop.loopEndSample - 1] - samples[loop.loopStartSample]);

  assert.ok(loop.fadeSamples >= Math.floor(sampleRate * HELD_NOTE_LOOP_CROSSFADE_SECONDS) - 1);
  assert.ok(crossfadedJump < directJump * 0.8, `${crossfadedJump} should be lower than ${directJump}`);
});

test("longer crossfaded sustain windows remain finite across built-in sounds", () => {
  const sampleRate = 22050;
  const candidates = DEFAULT_PATCHES;

  for (const patch of candidates) {
    const params = [...patch.params] as typeof patch.params;
    params[4] = 1;
    params[5] = 0;
    const samples = generateZzfxSamples(params, sampleRate, 1);
    const loopStartSeconds = (params[3] ?? 0) + (params[18] ?? 0) + 0.05;
    const loop = prepareSustainLoop(samples, sampleRate, loopStartSeconds);
    const duration = (loop.loopEndSample - loop.loopStartSample) / sampleRate;

    assert.ok(loop.loopEndSample > loop.loopStartSample, `${patch.name} must have a valid loop`);
    assert.ok(duration > 0.7, `${patch.name} loop should be longer than the old ~0.45-second window`);
    assert.ok(loop.fadeSamples > 0, `${patch.name} should receive a crossfade`);
    assert.ok(samples.every(Number.isFinite), `${patch.name} samples should remain finite`);
  }
});

test("loop length and crossfade controls change the prepared window independently", () => {
  const sampleRate = 8000;
  const original = Float32Array.from({ length: sampleRate }, (_, i) => Math.sin(2 * Math.PI * 437 * i / sampleRate));
  const short = prepareSustainLoop(original.slice(), sampleRate, 0.05, 0.3, 0.01);
  const long = prepareSustainLoop(original.slice(), sampleRate, 0.05, 0.8, 0.06);
  assert.ok(Math.abs((short.loopEndSample - short.loopStartSample) / sampleRate - 0.3) < 0.026);
  assert.ok(Math.abs((long.loopEndSample - long.loopStartSample) / sampleRate - 0.8) < 0.026);
  assert.equal(short.fadeSamples, 80);
  assert.equal(long.fadeSamples, 480);
  const noFadeSamples = original.slice();
  const noFade = prepareSustainLoop(noFadeSamples, sampleRate, 0.05, 0.5, 0);
  assert.equal(noFade.fadeSamples, 0);
  assert.deepEqual(noFadeSamples, original, "Zero crossfade must not alter PCM");
});
