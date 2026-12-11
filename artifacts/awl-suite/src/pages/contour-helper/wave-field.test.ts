import assert from "node:assert/strict";
import { advanceWavePhase, composeWaveField, composeWaveValue, sampleWaveBasisAt } from "./wave-field";
import type { FieldSource } from "../field-playground/field-model";

const sources: FieldSource[] = [
  { id: 1, x: 0.2, y: 0.35, strength: 0.8, radius: 0.3 },
  { id: 2, x: 0.75, y: 0.6, strength: -0.45, radius: 0.18 },
];

for (const boundary of ["walls", "toroidal"] as const) {
  for (const phase of [0, 0.37, Math.PI, 5.9]) {
    const [real, imaginary] = sampleWaveBasisAt(0.41, 0.58, sources, boundary, "widescreen", 0.19, 1.25);
    const optimized = composeWaveValue(real, imaginary, phase, "instantaneous");

    let direct = 0;
    for (const source of sources) {
      const dxRaw = boundary === "toroidal" ? 0.41 - source.x - Math.round(0.41 - source.x) : 0.41 - source.x;
      const dyRaw = boundary === "toroidal" ? 0.58 - source.y - Math.round(0.58 - source.y) : 0.58 - source.y;
      const dx = boundary === "toroidal" ? Math.sin(Math.PI * dxRaw) / Math.PI : dxRaw;
      const dy = boundary === "toroidal" ? Math.sin(Math.PI * dyRaw) / Math.PI : dyRaw;
      const distance = Math.hypot(dx * 16 / 9, dy);
      const attenuation = Math.exp(-distance / Math.max(0.025, source.radius * 1.25));
      direct += source.strength * attenuation * Math.cos((2 * Math.PI * distance / 0.19) - phase);
    }
    assert.ok(Math.abs(optimized - direct) < 1e-6, `${boundary} phase ${phase} must preserve the original wave field`);
  }
}

const [real, imaginary] = sampleWaveBasisAt(0.41, 0.58, sources, "walls", "square", 0.19, 1.25);
assert.equal(composeWaveValue(real, imaginary, 0, "amplitude"), composeWaveValue(real, imaginary, 2.1, "amplitude"));
const frame = composeWaveField(Float32Array.of(real), Float32Array.of(imaginary), 0.37, "instantaneous");
assert.ok(Math.abs(frame[0] - composeWaveValue(real, imaginary, 0.37, "instantaneous")) < 1e-6);
assert.ok(advanceWavePhase(0, 0.02) > 0, "left end of speed range must still move slowly");
assert.ok(advanceWavePhase(0, 1) > advanceWavePhase(0, 0.02), "right end must request faster motion");
assert.ok(Math.abs(advanceWavePhase(0, 1) - 2 * Math.PI / 24) < 1e-10, "right end must advance at the fastest smooth phase step");
console.log("Contour Helper wave basis and phase tests passed");
