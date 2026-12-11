import assert from "node:assert/strict";
import { ENSO_PALETTES, createEnsoPaint, ensoRakeStrokes, prepareEnsoStroke } from "./ensoStyle";
import { createEnsoBristles, getEnsoBrushWidths, getEnsoOuterBristleFactor } from "./ensoBrush";
import type { EnsoStroke } from "./ensoBrush";
import { interpolateColor } from "./colorUtils";

const fixture: EnsoStroke = {
  points: Array.from({ length: 101 }, (_, i) => ({
    x: 40 + i * 5, y: 100, t: i / 100, speed: i < 50 ? 0.35 : 1,
    pointerSpeed: i < 50 ? 0.15 : 1.3, velocityWidth: i < 50 ? 47 : 7,
  })),
  color: "#c54b21", width: 40, opacity: 0.7, dryBrush: 0,
  velocitySensitive: true, velocityResponse: 100, velocityWidth: true,
  velocityWidthMin: 7, velocityWidthMax: 47, velocityWidthReverse: false,
  seed: 123, bristleCount: 24, bristleDiameter: 1, inkDepletion: false,
};
assert.equal(getEnsoOuterBristleFactor(0), 1);
assert.equal(getEnsoOuterBristleFactor(0.6), 1);
assert.ok(Math.abs(getEnsoOuterBristleFactor(0.8) - 0.65) < 1e-12);
assert.ok(Math.abs(getEnsoOuterBristleFactor(1) - 0.3) < 1e-12);
for (let i = 0; i <= 100; i++) {
  const position = i / 100;
  assert.equal(getEnsoOuterBristleFactor(position), getEnsoOuterBristleFactor(-position),
    "edge thinning is symmetric");
  if (i > 0) assert.ok(getEnsoOuterBristleFactor(position) <= getEnsoOuterBristleFactor(position - 0.01) + 1e-12);
}
assert.ok(Math.abs(getEnsoOuterBristleFactor(0.60001) - 1) < 1e-8,
  "there is no abrupt thickness jump at the outer transition");
for (const count of [1, 2, 3, 9, 24, 46]) {
  const normal = createEnsoBristles({ ...fixture, bristleCount: count });
  const thinStroke = { ...fixture, bristleCount: count, outerBristlesThin: true };
  const thin = createEnsoBristles(thinStroke);
  assert.deepEqual(normal, createEnsoBristles({ ...fixture, bristleCount: count, outerBristlesThin: false }),
    "off explicitly and legacy omitted settings are identical");
  assert.deepEqual(thin, createEnsoBristles(JSON.parse(JSON.stringify(thinStroke))),
    "thinning survives captured-stroke serialization and replay");
  assert.deepEqual(getEnsoBrushWidths(thinStroke), getEnsoBrushWidths({ ...thinStroke, outerBristlesThin: false }),
    "edge thinning does not change speed response or endpoint tapers");
  thin.forEach((hair, index) => {
    const position = count === 1 ? 0 : index / (count - 1) * 2 - 1;
    assert.ok(Math.abs(hair.thickness / normal[index].thickness - getEnsoOuterBristleFactor(position)) < 1e-12);
    assert.equal(hair.color, normal[index].color);
    assert.equal(hair.opacity, normal[index].opacity);
    assert.deepEqual(hair.inkRemaining, normal[index].inkRemaining);
    assert.equal(hair.offset, normal[index].offset, "edge weighting does not reassign bristles");
  });
}
for (const { value } of ENSO_PALETTES) {
  const stroke = { ...fixture, palette: value };
  const a = createEnsoBristles(stroke), b = createEnsoBristles(JSON.parse(JSON.stringify(stroke)));
  assert.equal(a.length, 24);
  assert.deepEqual(a, b, `${value} retains colors/opacity/geometry through serialized replay`);
  assert.ok(a.every(hair => /^#[0-9a-f]{6}$/i.test(hair.color)));
  if (!["solid", "ink-wash"].includes(value)) {
    assert.ok(new Set(a.map(hair => hair.color)).size >= 2, `${value} varies across bristles`);
  }
  assert.ok(a.every(hair => hair.usedInk.every(used => used === 0)),
    "depletion off means no progressive ink loss, regardless of palette");
}
const zebra = createEnsoBristles({ ...fixture, palette: "zebra" });
assert.deepEqual(zebra.slice(0, 4).map(hair => hair.color), ["#000000", "#ffffff", "#000000", "#ffffff"]);
const randomA = createEnsoBristles({ ...fixture, palette: "random-zebra" }).map(hair => hair.color);
const randomB = createEnsoBristles({ ...fixture, palette: "random-zebra", seed: 124 }).map(hair => hair.color);
assert.notDeepEqual(randomA, randomB, "a new stroke seed can change Random Zebra");
const wash = createEnsoBristles({ ...fixture, palette: "ink-wash", bristleOpacityVariation: 0 });
assert.ok(Math.max(...wash.map(hair => hair.opacity)) - Math.min(...wash.map(hair => hair.opacity)) > 0.3);
assert.deepEqual(getEnsoBrushWidths(fixture), getEnsoBrushWidths({ ...fixture, inkDepletion: true }),
  "depletion control does not change velocity width");
assert.ok(createEnsoBristles({ ...fixture, inkDepletion: true }).some(hair => hair.usedInk.some(used => used > 0)));
const fade = createEnsoPaint({ ...fixture, opacityFade: 1 });
assert.equal(fade.alphaAt(0), 1); assert.equal(fade.alphaAt(250), 0.5); assert.equal(fade.alphaAt(500), 0);
assert.equal(createEnsoPaint({ ...fixture, opacityFade: 0.3 }).alphaAt(500), 0.7);
assert.equal(createEnsoPaint(fixture).alphaAt(500), 1);

const shortDash = prepareEnsoStroke({ ...fixture, points: [fixture.points[0], fixture.points[100]],
  paintStyle: { dashEnabled: true, dashOnLength: 1, dashOffLength: 1 } });
const dashed = createEnsoBristles({ ...shortDash, bristleCount: 1 })[0];
assert.equal(dashed.runs.length, 250, "1px dash intervals survive even two raw endpoints");
assert.ok(dashed.runs.every(run => Math.abs(run[run.length - 1].x - run[0].x - 1) < 1e-8));
assert.ok(dashed.runs.every(run => run[run.length - 1].hardCut), "exact dash boundaries suppress cap overhang");
assert.equal(shortDash.points[shortDash.points.length - 1].t, 1, "dash gaps never restart the whole-stroke taper");
assert.ok(shortDash.points.some(point => point.t > 0.45 && point.t < 0.55));

const alternating = { ...fixture, paintStyle: { alternatingColors: true, alternatePixels: 1 } };
const alternatePaint = createEnsoPaint(alternating);
assert.notEqual(alternatePaint.colorAt(0, 0, 0.5), alternatePaint.colorAt(0, 0, 1.5));
assert.equal(alternatePaint.colorAt(0, 0, 0.5), alternatePaint.colorAt(0, 0, 2.5));
const two = createEnsoPaint({ ...alternating, palette: "two-inks", secondaryColor: "#2244ff" });
assert.equal(two.colorAt(0, 0, 0.5), "#c54b21");
assert.equal(two.colorAt(1, 0, 0.5), "#2244ff");
assert.equal(two.colorAt(0, 0, 1.5), "#2244ff", "lower alternation swaps Two Inks along the stroke");
const levelTint = "#30a8d0";
for (const palette of ["two-inks", "random-zebra", "earthy"] as const) {
  const multicolorStroke = {
    ...fixture,
    palette,
    secondaryColor: "#2244ff",
    paintStyle: {
      colorGradation: true, gradationColorA: "#ff0000", gradationColorB: "#00ff00",
      randomColors: ["#f0a000", "#0066ff"], invert: palette === "earthy",
    },
  };
  const sourcePaint = createEnsoPaint(multicolorStroke);
  const fullTint = createEnsoPaint({ ...multicolorStroke, colorTint: { color: levelTint, mix: 1 } });
  const halfTint = createEnsoPaint({ ...multicolorStroke, colorTint: { color: levelTint, mix: 0.5 } });
  for (const index of [0, 1, 7]) {
    for (const distance of [0, 37, 123]) {
      const sourceColor = sourcePaint.colorAt(index, 0.25, distance, 0.8);
      assert.equal(fullTint.colorAt(index, 0.25, distance, 0.8), levelTint,
        `${palette} output fully adopts a 100% level tint`);
      assert.equal(halfTint.colorAt(index, 0.25, distance, 0.8),
        interpolateColor(sourceColor, levelTint, 0.5), `${palette} output blends at the selected mix`);
    }
  }
}
const tertiary = createEnsoPaint({ ...fixture, palette: "two-inks", secondaryColor: "#2244ff",
  paintStyle: { tertiaryColors: true, tertiaryDegrees: 60, alternatePixels: 1 } });
assert.notEqual(tertiary.colorAt(0, 0, 0.5), tertiary.colorAt(0, 0, 1.5),
  "tertiary hue shifts also apply to paired bristle palettes");
assert.notEqual(tertiary.colorAt(0, 0, 1.5), "#2244ff", "tertiary shifts do not silently turn into pair swaps");
const golden = { ...fixture, paintStyle: { alternatingColors: true, grColorEnabled: true,
  grColorScale: 7, grColorSpread: 2 } };
const goldenPaint = createEnsoPaint(golden);
assert.deepEqual(goldenPaint.colorBounds, createEnsoPaint(golden).colorBounds);
const intervals = goldenPaint.colorBounds.map((d, i, all) => d - (i === 0 ? 0 : all[i - 1]));
assert.ok(new Set(intervals.map(d => d.toFixed(5))).size > 2, "golden spread changes actual interval lengths");
assert.ok(intervals.every(d => [-2, -1, 0, 1, 2].some(exponent =>
  Math.abs(d - Math.max(1, 7 * Math.pow(1.6180339887, exponent))) < 1e-7)));

const grade = createEnsoPaint({ ...fixture, paintStyle: { colorGradation: true,
  gradationColorA: "#ff0000", gradationColorB: "#0000ff", gradationDistance: 100 } });
assert.equal(grade.colorAt(0, 0, 0), "#ff0000");
assert.equal(grade.colorAt(0, 0, 100), "#0000ff");
assert.equal(grade.colorAt(0, 0, 200), "#ff0000");
const brightness = createEnsoPaint({ ...fixture, paintStyle: { speedBrightness: true } });
assert.notEqual(brightness.colorAt(0, 0, 50, 0.15), brightness.colorAt(0, 0, 50, 1.3));
const invert = createEnsoPaint({ ...fixture, palette: "earthy", paintStyle: { invert: true } });
assert.equal(invert.colorAt(0, 0, 50), "#ffffff", "invert compositing always receives white pigment");

const jittered = prepareEnsoStroke({ ...fixture, paintStyle: {
  jitterDistance: true, jitterDistanceMin: 2, jitterDistanceMax: 10,
  jitterSize: true, jitterSizeMin: 8, jitterSizeMax: 24,
} });
assert.deepEqual(jittered, prepareEnsoStroke({ ...fixture, paintStyle: jittered.paintStyle }));
assert.ok(jittered.points.some(point => Math.abs(point.y - 100) > 1));
assert.ok(jittered.points.every(point => point.widthJitter! >= 8 / 47 && point.widthJitter! <= 24 / 47));
assert.equal(jittered.points[0].pointerSpeed, 0.15, "jitter does not fabricate a different physical finger speed");
const rake = ensoRakeStrokes(prepareEnsoStroke({ ...fixture, paintStyle: {
  rakeEnabled: true, rakeNodes: 5, rakeSpacing: 20,
} }));
assert.equal(rake.length, 5);
assert.deepEqual(rake.map(stroke => stroke.points[40].y), [60, 80, 100, 120, 140]);
console.log("Enso palette, depletion/fade, exact dash/color boundaries, jitter, brightness, and Rake checks passed.");
