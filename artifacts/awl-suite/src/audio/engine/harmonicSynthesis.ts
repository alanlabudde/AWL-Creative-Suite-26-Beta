import type { HarmonicSettings, ZzfxParams } from "../types";
import { generateZzfxSamples } from "./zzfxCore";

type Partial = { ratio: number; weight: number };

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function partialsFor(settings: HarmonicSettings): Partial[] {
  const base: Record<HarmonicSettings["mode"], Partial[]> = {
    off: [],
    "12th": [{ ratio: 2, weight: 1 }],
    "7th": [{ ratio: 2, weight: 0.78 }, { ratio: 3, weight: 1 }],
    "5th": [{ ratio: 2, weight: 0.68 }, { ratio: 4, weight: 1 }],
    pinch: [{ ratio: 3, weight: 0.52 }, { ratio: 4, weight: 1 }],
  };
  return base[settings.mode].map(partial => ({
    ...partial,
    weight: partial.weight * (settings.variant === "bright"
      ? Math.sqrt(partial.ratio)
      : settings.variant === "hollow"
        ? 1 / Math.sqrt(partial.ratio)
        : 1),
  }));
}

function buildPinchTransient(params: ZzfxParams, sampleRate: number, frequencyScale: number): Float32Array {
  const transient = [...params] as ZzfxParams;
  transient[0] = Math.min(params[0] ?? 0.5, 0.32);
  transient[1] = 0;
  transient[2] = Math.min(sampleRate * 0.4, Math.max(80, (params[2] ?? 220) * 4));
  transient[3] = 0.001;
  transient[4] = 0.007;
  transient[5] = 0.018;
  transient[6] = 2;
  transient[7] = 1.4;
  transient[8] = 0;
  transient[9] = 0;
  transient[10] = 0;
  transient[11] = 0;
  transient[12] = 0;
  transient[13] = Math.max(params[13] ?? 0, 0.12);
  transient[14] = 0;
  transient[15] = 0;
  transient[16] = 0;
  transient[17] = 1;
  transient[18] = 0.003;
  transient[19] = 0;
  return generateZzfxSamples(transient, sampleRate, 1, frequencyScale);
}

/**
 * Builds the fundamental and harmonic partials into one PCM voice.
 * A shared frequency variation keeps all partials harmonically related.
 */
export function generateHarmonicSamples(
  params: ZzfxParams,
  sampleRate: number,
  settings: HarmonicSettings,
  velocity = 1,
): Float32Array {
  if (!settings.enabled || settings.mode === "off") {
    return generateZzfxSamples(params, sampleRate, velocity);
  }

  const randomness = clamp(params[1] ?? 0.05, 0, 1);
  const frequencyScale = 1 + randomness * (Math.random() * 2 - 1);
  const base = generateZzfxSamples(params, sampleRate, velocity, frequencyScale);
  const partials = partialsFor(settings).filter(partial => (params[2] ?? 220) * partial.ratio < sampleRate * 0.45);
  const layers = partials.map(({ ratio, weight }) => {
    const partialParams = [...params] as ZzfxParams;
    partialParams[1] = 0;
    partialParams[2] = (params[2] ?? 220) * ratio;
    partialParams[8] = (params[8] ?? 0) * ratio;
    partialParams[9] = (params[9] ?? 0) * ratio;
    partialParams[10] = (params[10] ?? 0) * ratio;
    return {
      samples: generateZzfxSamples(partialParams, sampleRate, velocity, frequencyScale),
      weight,
    };
  });

  const mixShift = settings.variant === "bright" ? 0.12 : settings.variant === "hollow" ? -0.12 : 0;
  const mix = layers.length ? clamp(settings.mix + mixShift, 0, 1) : 0;
  const totalWeight = layers.reduce((sum, layer) => sum + layer.weight, 0) || 1;
  const output = new Float32Array(Math.max(base.length, ...layers.map(layer => layer.samples.length)));
  const pinchTransient = settings.mode === "pinch" && settings.pinchClick
    ? buildPinchTransient(params, sampleRate, frequencyScale)
    : null;
  let peak = 0;

  for (let index = 0; index < output.length; index += 1) {
    let harmonicSample = 0;
    for (const layer of layers) harmonicSample += (layer.samples[index] ?? 0) * layer.weight / totalWeight;
    let sample = (base[index] ?? 0) * (1 - mix) + harmonicSample * mix;
    sample += pinchTransient?.[index] ?? 0;
    output[index] = sample;
    peak = Math.max(peak, Math.abs(sample));
  }

  if (peak > 0.98) {
    const gain = 0.98 / peak;
    for (let index = 0; index < output.length; index += 1) output[index] *= gain;
  }
  return output;
}
