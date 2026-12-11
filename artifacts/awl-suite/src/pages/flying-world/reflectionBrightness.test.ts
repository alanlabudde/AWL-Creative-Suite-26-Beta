import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import {
  DEFAULT_REFLECTION_BRIGHTNESS, normalizeReflectionBrightness, readReflectionBrightness,
  REFLECTION_BRIGHTNESS_KEY, reflectionBrightnessFromSlider, reflectionBrightnessToSlider, saveReflectionBrightness,
} from "./reflectionBrightness.ts";
import { boostedReflectionChannel, ReflectionRadiance } from "./reflectionRadiance.ts";

test("reflection brightness is adjustable from 1× to 20×, defaulting to a stronger 8×", () => {
  assert.equal(DEFAULT_REFLECTION_BRIGHTNESS, 8);
  assert.equal(reflectionBrightnessFromSlider(0), 1);
  assert.equal(reflectionBrightnessFromSlider(100), 20);
  assert.equal(normalizeReflectionBrightness(-3), 1);
  assert.equal(normalizeReflectionBrightness(100), 20);
  assert.equal(normalizeReflectionBrightness(NaN), 8);
  for (const n of [1, 2, 8, 20]) {
    assert.ok(Math.abs(reflectionBrightnessFromSlider(reflectionBrightnessToSlider(n)) - n) < 1e-10);
  }
});
test("highlight gain exceeds ordinary white without brightening the background or dark lunar silhouette", () => {
  assert.equal(boostedReflectionChannel(0, 255, 20), 20);
  assert.equal(boostedReflectionChannel(0, 0, 20), 0);
  assert.equal(boostedReflectionChannel(100, 100, 20), boostedReflectionChannel(100, 100, 1));
  assert.equal(boostedReflectionChannel(100, 0, 20), 0);
  assert.ok(boostedReflectionChannel(10, 130, 8) > boostedReflectionChannel(10, 130, 1) * 7);
});
test("HDR reflection pixels preserve vertical direction, alpha and values above white", () => {
  const radiance = new ReflectionRadiance(1, 2);
  const base = new Uint8ClampedArray([0, 0, 0, 255, 0, 0, 0, 255]);
  const image = new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 255]);
  radiance.update(base, image, 8);
  const data = radiance.texture.image.data as Uint16Array;
  assert.equal(THREE.DataUtils.fromHalfFloat(data[2]), 8); // canvas bottom becomes texture bottom
  assert.equal(THREE.DataUtils.fromHalfFloat(data[4]), 8); // canvas top remains sky top
  assert.equal(THREE.DataUtils.fromHalfFloat(data[3]), 1);
  assert.equal(THREE.DataUtils.fromHalfFloat(data[7]), 1);
  radiance.dispose();
});
test("reflection brightness is remembered independently of Moon size", () => {
  const old = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  } });
  try {
    assert.equal(readReflectionBrightness(), 8);
    assert.equal(saveReflectionBrightness(20), true);
    assert.equal(readReflectionBrightness(), 20);
    values.set(REFLECTION_BRIGHTNESS_KEY, "bad");
    assert.equal(readReflectionBrightness(), 8);
    Object.defineProperty(globalThis, "localStorage", { configurable: true, get() { throw new Error("blocked"); } });
    assert.equal(saveReflectionBrightness(8), false);
    assert.equal(readReflectionBrightness(), 8);
  } finally {
    if (old) Object.defineProperty(globalThis, "localStorage", old);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});
