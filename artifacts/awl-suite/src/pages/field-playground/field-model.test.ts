import assert from "node:assert/strict";
import {
  adaptiveFieldSteps,
  createRandomSources,
  sampleGradient,
  samplePotential,
  sourceDetailWeight,
  sourcePotential,
  type FieldSource,
} from "./field-model";

const minimumMix = createRandomSources(() => 0);
assert.equal(minimumMix.filter(source => source.strength > 0).length, 1);
assert.equal(minimumMix.filter(source => source.strength < 0).length, 1);
assert.equal(minimumMix.length, 2);
assert.deepEqual(minimumMix.map(source => source.id), [1, 2]);
const maximumMix = createRandomSources(() => 0.999999);
assert.equal(maximumMix.filter(source => source.strength > 0).length, 8);
assert.equal(maximumMix.filter(source => source.strength < 0).length, 6);
assert.equal(maximumMix.length, 14);

const attractor: FieldSource = {
  id: 1,
  x: 0.5,
  y: 0.5,
  strength: 0.8,
  radius: 0.25,
};
const repeller: FieldSource = {
  ...attractor,
  id: 2,
  strength: -0.8,
};

assert.ok(samplePotential(0.5, 0.5, [attractor]) < 0,
  "positive source strength must create an attractive potential well");
assert.ok(samplePotential(0.5, 0.5, [repeller]) > 0,
  "negative source strength must create a repulsive potential hill");
assert.equal(samplePotential(0.5, 0.5, [{ ...attractor, strength: 0 }]), 0,
  "neutral sources must contribute no potential");
const smoothPotential = samplePotential(.575, .5, [attractor], "walls", "square", 0);
const detailedPotential = samplePotential(.575, .5, [attractor], "walls", "square", 200);
assert.notEqual(detailedPotential, smoothPotential,
  "high sensitivity adds real source-centered detail to the potential, even for one source");
assert.ok(detailedPotential < 0, "detail preserves an attractor's overall potential well");
const oneSourceRipple = sourcePotential(.575, .5, attractor, "walls", "square", 200, 1) - smoothPotential;
const fourSourceRipple = sourcePotential(.575, .5, attractor, "walls", "square", 200, 4) - smoothPotential;
assert.ok(Math.abs(oneSourceRipple / fourSourceRipple - 2) < 1e-10,
  "sparse source fields receive more local-detail amplitude");
assert.equal(sourceDetailWeight(1), 1.5);
assert.equal(sourceDetailWeight(8), 1);
assert.equal(adaptiveFieldSteps(76, 0, 1), 76);
assert.ok(adaptiveFieldSteps(76, 200, 1) > adaptiveFieldSteps(76, 200, 8),
  "high sensitivity samples sparse fields at finer resolution");
assert.ok(samplePotential(0.91, 0.5, [attractor]) < 0,
  "an attractor must create a soft, nonzero field beyond its falloff scale");
assert.equal(samplePotential(0, 0.4, [attractor]), samplePotential(1, 0.4, [attractor]),
  "the toroidal potential must agree at opposite horizontal edges");
assert.equal(samplePotential(0.4, 0, [attractor]), samplePotential(0.4, 1, [attractor]),
  "the toroidal potential must agree at opposite vertical edges");
const leftSeamGradient = sampleGradient(0, 0.4, [attractor]);
const rightSeamGradient = sampleGradient(1, 0.4, [attractor]);
assert.ok(Math.abs(leftSeamGradient.x - rightSeamGradient.x) < 1e-9 &&
  Math.abs(leftSeamGradient.y - rightSeamGradient.y) < 1e-9,
  "the toroidal gradient must agree on opposite horizontal edges");

const attractGradient = sampleGradient(0.4, 0.5, [attractor]);
assert.ok(-attractGradient.x > 0,
  "the negative potential gradient must point toward an attractor");
const repelGradient = sampleGradient(0.4, 0.5, [repeller]);
assert.ok(-repelGradient.x < 0,
  "the negative potential gradient must point away from a repeller");

const wideGradient = sampleGradient(0.4, 0.5, [attractor], "toroidal", "widescreen");
assert.ok(Number.isFinite(wideGradient.x) && Number.isFinite(wideGradient.y),
  "widescreen field derivatives must remain finite");
const smoothRippleGradient = sampleGradient(.575, .5, [attractor], "walls", "square", .002, 0);
const detailedRippleGradient = sampleGradient(.575, .5, [attractor], "walls", "square", .002, 200);
assert.notEqual(detailedRippleGradient.x, smoothRippleGradient.x,
  "the same source-centered detail changes the force gradient");

console.log("Field model checks passed.");
