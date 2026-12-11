import assert from "node:assert/strict";
import test from "node:test";
import type { HarmonicSettings, ZzfxParams } from "../types";
import { DEFAULT_HARMONIC_SETTINGS } from "./soundBankStore";
import { generateHarmonicSamples } from "./harmonicSynthesis";
import { generateZzfxSamples } from "./zzfxCore";

function tonePower(samples: Float32Array, sampleRate: number, frequency: number): number {
  const start = Math.floor(sampleRate * 0.025);
  const end = Math.min(samples.length, Math.floor(sampleRate * 0.075));
  const omega = 2 * Math.PI * frequency / sampleRate;
  const coefficient = 2 * Math.cos(omega);
  let previous = 0;
  let beforePrevious = 0;
  for (let index = start; index < end; index += 1) {
    const current = samples[index] + coefficient * previous - beforePrevious;
    beforePrevious = previous;
    previous = current;
  }
  return previous * previous + beforePrevious * beforePrevious - coefficient * previous * beforePrevious;
}

function harmonicSettings(mode: HarmonicSettings["mode"], mix = 1): HarmonicSettings {
  return { ...DEFAULT_HARMONIC_SETTINGS, enabled: mode !== "off", mode, mix };
}

const params: ZzfxParams = [0.5, 0, 256, 0.002, 0.12, 0.08, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0];
const sampleRate = 8192;

test("12th, 7th, and 5th modes produce their expected overtone ratios", () => {
  const cases: Array<{ mode: HarmonicSettings["mode"]; ratios: number[] }> = [
    { mode: "12th", ratios: [2] },
    { mode: "7th", ratios: [2, 3] },
    { mode: "5th", ratios: [2, 4] },
  ];
  for (const { mode, ratios } of cases) {
    const samples = generateHarmonicSamples(params, sampleRate, harmonicSettings(mode));
    assert.ok(samples.every(Number.isFinite), `${mode} samples must be finite`);
    for (const ratio of ratios) {
      assert.ok(tonePower(samples, sampleRate, 256 * ratio) > 100,
        `${mode} should contain the ${ratio}x partial`);
    }
    const strongestPartial = Math.max(...ratios.map(ratio => tonePower(samples, sampleRate, 256 * ratio)));
    assert.ok(tonePower(samples, sampleRate, 256) < strongestPartial * 0.001,
      `${mode} at full Mix should suppress the fundamental`);
  }
});

test("Mix at zero preserves the original sound and harmonic output stays below clipping", () => {
  const original = generateZzfxSamples(params, sampleRate, 1);
  const dry = generateHarmonicSamples(params, sampleRate, harmonicSettings("12th", 0));
  assert.deepEqual(dry, original);

  const bright = generateHarmonicSamples(params, sampleRate, harmonicSettings("7th", 1));
  assert.ok(Math.max(...bright.map(Math.abs)) <= 0.981);
});

test("Pinch click is short and optional", () => {
  const withClick = generateHarmonicSamples(params, sampleRate, {
    ...harmonicSettings("pinch", 1),
    pinchClick: true,
  });
  const withoutClick = generateHarmonicSamples(params, sampleRate, {
    ...harmonicSettings("pinch", 1),
    pinchClick: false,
  });
  const clickWindow = Math.floor(sampleRate * 0.02);
  const clickEnergy = withClick.slice(0, clickWindow).reduce((sum, sample) => sum + sample * sample, 0);
  const noClickEnergy = withoutClick.slice(0, clickWindow).reduce((sum, sample) => sum + sample * sample, 0);
  assert.ok(clickEnergy > noClickEnergy, "Pinch attack should add a brief contact transient");
  assert.equal(withClick.length, withoutClick.length);
});
