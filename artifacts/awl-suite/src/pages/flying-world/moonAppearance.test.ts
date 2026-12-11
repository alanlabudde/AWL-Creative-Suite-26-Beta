import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_MOON_SIZE, MOON_SIZE_STORAGE_KEY, moonRadiusDeg, moonSizeToSlider,
  normalizeMoonSize, readMoonSize, saveMoonSize, sliderToMoonSize,
} from "./moonAppearance.ts";

test("artistic Moon size uses a bounded 1–16× range and starts at 7×", () => {
  assert.equal(DEFAULT_MOON_SIZE, 7);
  assert.equal(sliderToMoonSize(0), 1);
  assert.equal(sliderToMoonSize(100), 16);
  assert.equal(sliderToMoonSize(50), 4);
  assert.equal(normalizeMoonSize(-8), 1);
  assert.equal(normalizeMoonSize(100), 16);
  assert.equal(normalizeMoonSize(NaN), 7);
  for (const size of [1, 2, 4, 7, 16]) {
    assert.ok(Math.abs(sliderToMoonSize(moonSizeToSlider(size)) - size) < 1e-10);
  }
});
test("sky and reflection radius can share the same multiplier without changing the source", () => {
  const radius = 0.27;
  assert.equal(moonRadiusDeg(radius, 1), radius);
  assert.equal(moonRadiusDeg(radius, 7), 1.8900000000000001);
  assert.equal(moonRadiusDeg(radius, 16), 4.32);
  assert.equal(radius, 0.27);
});
test("saved Moon size survives re-reading and unavailable storage is explicit on save", () => {
  const old = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  } });
  try {
    assert.equal(readMoonSize(), 7);
    assert.equal(saveMoonSize(16), true);
    assert.equal(readMoonSize(), 16);
    data.set(MOON_SIZE_STORAGE_KEY, "broken");
    assert.equal(readMoonSize(), 7);
    Object.defineProperty(globalThis, "localStorage", { configurable: true, get() { throw new Error("blocked"); } });
    assert.equal(readMoonSize(), 7);
    assert.equal(saveMoonSize(7), false);
  } finally {
    if (old) Object.defineProperty(globalThis, "localStorage", old);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});
