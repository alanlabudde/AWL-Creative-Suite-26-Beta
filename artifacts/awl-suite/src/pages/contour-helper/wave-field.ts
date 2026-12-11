import type { FieldAspect, FieldBoundary, FieldSource } from "../field-playground/field-model";

export type WaveView = "instantaneous" | "amplitude";

export function sampleWaveBasisAt(
  x: number,
  y: number,
  sources: FieldSource[],
  boundary: FieldBoundary,
  aspect: FieldAspect,
  waveLength: number,
  falloff: number,
) {
  let real = 0;
  let imaginary = 0;
  const wavelength = Math.max(0.025, waveLength);

  for (const source of sources) {
    const dxRaw = boundary === "toroidal" ? x - source.x - Math.round(x - source.x) : x - source.x;
    const dyRaw = boundary === "toroidal" ? y - source.y - Math.round(y - source.y) : y - source.y;
    const dx = boundary === "toroidal" ? Math.sin(Math.PI * dxRaw) / Math.PI : dxRaw;
    const dy = boundary === "toroidal" ? Math.sin(Math.PI * dyRaw) / Math.PI : dyRaw;
    const radius = Math.max(0.025, source.radius * falloff);
    const distance = Math.hypot(dx * (aspect === "widescreen" ? 16 / 9 : 1), dy);
    const attenuation = Math.exp(-distance / radius);
    const phase = 2 * Math.PI * distance / wavelength;
    const amplitude = source.strength * attenuation;
    real += amplitude * Math.cos(phase);
    imaginary += amplitude * Math.sin(phase);
  }

  return [real, imaginary] as const;
}

export function composeWaveValue(real: number, imaginary: number, phase: number, view: WaveView) {
  if (view === "amplitude") return Math.hypot(real, imaginary);
  return real * Math.cos(phase) + imaginary * Math.sin(phase);
}

export function composeWaveField(real: Float32Array, imaginary: Float32Array, phase: number, view: WaveView) {
  const values = new Float32Array(real.length);
  if (view === "amplitude") {
    for (let index = 0; index < real.length; index++) values[index] = Math.hypot(real[index], imaginary[index]);
    return values;
  }
  const cosPhase = Math.cos(phase);
  const sinPhase = Math.sin(phase);
  for (let index = 0; index < real.length; index++) {
    values[index] = real[index] * cosPhase + imaginary[index] * sinPhase;
  }
  return values;
}

export function advanceWavePhase(
  phase: number,
  speedFraction: number,
  maxStepRadians = 2 * Math.PI / 24,
) {
  const minFraction = 0.02;
  const normalizedSpeed = Math.max(minFraction, Math.min(1, speedFraction));
  const next = phase + maxStepRadians * normalizedSpeed;
  return ((next % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
}
