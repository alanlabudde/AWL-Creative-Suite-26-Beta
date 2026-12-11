import assert from "node:assert/strict";
import { readRecursiveEnsoStorage, writeRecursiveEnsoStorage, RECURSIVE_ENSO_STORAGE_KEY } from "./recursiveEnsoLibrary";
import type { RecursiveEnsoSlots } from "./recursiveEnsoLibrary";
import type { EnsoStroke } from "./ensoBrush";

const data = new Map<string, string>();
const storage = {
  getItem: (key: string) => data.get(key) ?? null,
  setItem: (key: string, value: string) => { data.set(key, value); },
} as Storage;
const stroke: EnsoStroke = {
  points: [{ x: 1, y: 2, t: 0, speed: 0.5 }, { x: 10, y: 12, t: 1, speed: 0.5 }],
  color: "#ffaa00", width: 7, opacity: 1, dryBrush: 0.5,
  velocitySensitive: true, velocityResponse: 100, seed: 1,
  velocityWidth: true, velocityWidthMin: 7, velocityWidthMax: 47, velocityWidthReverse: false,
};
const slot = { strokes: [stroke], anchors: { a: { x: 1, y: 2 }, b: { x: 10, y: 12 } } };
const slots: RecursiveEnsoSlots = Array.from({ length: 10 }, (_, i) => i === 0 ? slot : null);
data.set(RECURSIVE_ENSO_STORAGE_KEY, JSON.stringify({ version: 1, slots, sequence: "1" }));
assert.deepEqual(readRecursiveEnsoStorage(storage).slots, slots, "older motif libraries survive the added basis slots");
assert.deepEqual(readRecursiveEnsoStorage(storage).basisSlots, [null, null, null, null]);
const basisSlots: RecursiveEnsoSlots = [null, slot, null, null];
assert.equal(writeRecursiveEnsoStorage(storage, slots, "1", basisSlots).ok, true);
const saved = readRecursiveEnsoStorage(storage);
assert.deepEqual(saved.slots, slots);
assert.deepEqual(saved.basisSlots, basisSlots, "four basis slots persist separately from the ten motifs");
assert.equal(saved.sequence, "1");
const extendedSlot = { ...slot, anchors: { a: { x: -100, y: 40 }, b: { x: 700, y: 40 } } };
slots[0] = extendedSlot;
assert.equal(writeRecursiveEnsoStorage(storage, slots, "1", basisSlots).ok, true);
assert.deepEqual(readRecursiveEnsoStorage(storage).slots[0]?.anchors, extendedSlot.anchors,
  "literal handles beyond the tile survive saving and reload unchanged");
console.log("Recursive Enso library compatibility and basis persistence checks passed.");
