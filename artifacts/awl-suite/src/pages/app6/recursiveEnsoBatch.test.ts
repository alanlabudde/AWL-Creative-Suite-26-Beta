import assert from "node:assert/strict";
import type { EnsoStroke } from "./ensoBrush";
import type { RecursiveEnsoSlots } from "./recursiveEnsoLibrary";
import { buildRecursiveEnsoBatch, forEachRecursiveBatch, getRecursiveBudget } from "./recursiveEnsoBatch";
import { compactRecursiveStroke } from "./recursiveEnsoCompact";

async function run() {
  const coordinates = [{ x: 100, y: 200 }, { x: 160, y: 110 }, { x: 220, y: 200 }, { x: 100, y: 200 }];
  const motif: EnsoStroke = {
    points: coordinates.map((p, i) => ({ ...p, t: i / 3, speed: 0.5 })),
    color: "#ff8800", width: 4, opacity: 1, dryBrush: 0.7,
    velocitySensitive: false, velocityResponse: 100, seed: 1,
    velocityWidth: false, velocityWidthMin: 7, velocityWidthMax: 47, velocityWidthReverse: false,
  };
  const slots: RecursiveEnsoSlots = Array.from({ length: 10 }, () => null);
  slots[0] = { strokes: [motif], anchors: { a: coordinates[0], b: coordinates[2] } };
  // 700 independent target segments make 700 + 2100 + 6300 children.
  const base = Array.from({ length: 700 }, (_, i) => ({ ...motif, points: [
    { x: 100 + i % 10, y: 100, t: 0, speed: 0.5 },
    { x: 180 + i % 10, y: 100, t: 1, speed: 0.5 },
  ] }));
  const before = JSON.stringify({ slots, base });
  const config = { slots, sequence: [1], base, depth: 2, torusSize: 600,
    mode: "line" as const, detail: "detailed" as const, budget: 2400,
    signal: new AbortController().signal };
  await assert.rejects(buildRecursiveEnsoBatch(config), /selected budget/,
    "the fixture really does exceed the old 2400-stroke cutoff at depth 2");
  let reports = 0, timerTicks = 0;
  const timer = setInterval(() => timerTicks++, 0);
  const second = await buildRecursiveEnsoBatch({ ...config, budget: 12000, onProgress: () => reports++ });
  assert.equal(second.levels[2].length, 2100);
  const third = await buildRecursiveEnsoBatch({ ...config, budget: 12000, depth: 3 });
  clearInterval(timer);
  assert.equal(third.levels[3].length, 6300);
  assert.equal(third.paths, 9100);
  assert.ok(timerTicks > 10 && reports > 0, "generation yields to UI timers and reports progress");
  assert.equal(JSON.stringify({ slots, base }), before);

  const controller = new AbortController();
  let visited = 0;
  await assert.rejects(forEachRecursiveBatch(Array.from({ length: 1000 }, (_, i) => i),
    () => { if (++visited === 80) controller.abort(); }, controller.signal), { name: "AbortError" });
  assert.equal(visited, 80);
  const cancelled = new AbortController(); cancelled.abort();
  await assert.rejects(buildRecursiveEnsoBatch({ ...config, signal: cancelled.signal }), { name: "AbortError" });

  const curved: EnsoStroke = { ...motif, points: Array.from({ length: 261 }, (_, i) => ({
    x: 200 + 100 * Math.cos(i * Math.PI / 130), y: 200 + 100 * Math.sin(i * Math.PI / 130),
    t: (i / 260) ** 2, speed: i % 2, pointerSpeed: i % 2,
  })) };
  const detailed = compactRecursiveStroke(curved, 1, true);
  const superSimple = compactRecursiveStroke(curved, 20, true);
  assert.ok(superSimple.points.length < detailed.points.length / 2,
    "stronger regular-line simplification discards redundant native-brush dynamics");
  assert.ok(superSimple.points.length >= 8, "a circle still has a recognizable curved outline");
  const styled = { ...curved, paintStyle: { speedBrightness: true } };
  assert.ok(compactRecursiveStroke(styled, 1, true).points.length > detailed.points.length,
    "speed samples remain meaningful when shared speed brightness actually uses them");
  const circle: EnsoStroke = { ...motif, points: Array.from({ length: 81 }, (_, i) => ({
    x: 200 + 100 * Math.cos(i * Math.PI / 40), y: 200 + 100 * Math.sin(i * Math.PI / 40),
    t: i / 80, speed: 0.5,
  })) };
  const circleSlots: RecursiveEnsoSlots = Array.from({ length: 10 }, () => null);
  circleSlots[0] = { strokes: [circle], anchors: { a: { x: 150, y: 200 }, b: { x: 250, y: 200 } } };
  const circles = { ...config, slots: circleSlots, base: base.slice(0, 8), depth: 3 };
  await assert.rejects(buildRecursiveEnsoBatch(circles), /selected budget/,
    "deep circle substitution exceeds even the standard budget without stronger simplification");
  const simplifiedCircles = await buildRecursiveEnsoBatch({ ...circles, detail: "super" });
  assert.ok(simplifiedCircles.levels[3].length > 0 && simplifiedCircles.paths <= 2400,
    "Super simple genuinely makes a difficult third generation fit without raising its budget");
  assert.deepEqual(getRecursiveBudget(30000, "line"), { paths: 30000, points: 1200000 });
  assert.deepEqual(getRecursiveBudget(60000, "line"), { paths: 60000, points: 2400000 });
  assert.deepEqual(getRecursiveBudget(999999, "line"), { paths: 60000, points: 2400000 });
  assert.deepEqual(getRecursiveBudget(30000, "enso"), { paths: 6000, points: 300000 });
  console.log(`Batched recursion 2/3 beyond old limits, UI yields (${timerTicks}), Cancel, immutable sources, and Super simplification checks passed.`);
}
run().catch(error => { console.error(error); process.exitCode = 1; });
