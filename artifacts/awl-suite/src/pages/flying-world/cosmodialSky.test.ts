import assert from "node:assert/strict";
import test from "node:test";
import {
  altAzToWorldDirection,
  directionToEquirectCanvasPoint,
  clipConstellationSegmentToHorizon,
  getNightSkyGradientStops,
  getStarDrawingRadii,
  getNightSkyTierSettings,
  normalizeNightSkyColor,
} from "./cosmodialSky.ts";

test("astronomical cardinal directions match Flying World axes", () => {
  const north = altAzToWorldDirection(0, 0);
  const east = altAzToWorldDirection(0, 90);
  const zenith = altAzToWorldDirection(90, 0);

  assert.ok(Math.abs(north[0]) < 1e-12);
  assert.ok(Math.abs(north[1]) < 1e-12);
  assert.ok(Math.abs(north[2] - 1) < 1e-12);
  assert.ok(Math.abs(east[0] - 1) < 1e-12);
  assert.ok(Math.abs(east[1]) < 1e-12);
  assert.ok(Math.abs(east[2]) < 1e-12);
  assert.ok(Math.abs(zenith[0]) < 1e-12);
  assert.ok(Math.abs(zenith[1] - 1) < 1e-12);
  assert.ok(Math.abs(zenith[2]) < 1e-12);
});

test("equirectangular canvas points place North and East in Three.js UV space", () => {
  const north = directionToEquirectCanvasPoint(altAzToWorldDirection(0, 0), 1024, 512);
  const east = directionToEquirectCanvasPoint(altAzToWorldDirection(0, 90), 1024, 512);
  const zenith = directionToEquirectCanvasPoint(altAzToWorldDirection(90, 0), 1024, 512);

  assert.ok(Math.abs(north.x - 768) < 1e-9);
  assert.equal(north.y, 256);
  assert.ok(Math.abs(east.x - 512) < 1e-9);
  assert.equal(east.y, 256);
  assert.ok(zenith.y < 1e-9);
});

test("constellation lines clip cleanly at the horizon", () => {
  const clipped = clipConstellationSegmentToHorizon([1, 0, 0], 30, [0, -1, 0], -30);
  assert.ok(clipped);
  assert.ok(Math.abs(clipped[1][1]) < 1e-12);
  assert.equal(clipConstellationSegmentToHorizon([1, -0.2, 0], -10, [0, -1, 0], -30), null);
});

test("Giraffe tiers use the specified catalog and texture limits", () => {
  assert.deepEqual(getNightSkyTierSettings("full"), {
    maxStars: 4500,
    maxMagnitude: 5.8,
    width: 2048,
    height: 1024,
  });
  assert.deepEqual(getNightSkyTierSettings("balanced"), {
    maxStars: 2200,
    maxMagnitude: 5,
    width: 1024,
    height: 512,
  });
  assert.deepEqual(getNightSkyTierSettings("turbo"), {
    maxStars: 900,
    maxMagnitude: 4.2,
    width: 1024,
    height: 512,
  });
});

test("night background color changes the gradient while keeping the default look", () => {
  assert.deepEqual(getNightSkyGradientStops().map(stop => stop.color), [
    "#010a23",
    "#051739",
    "#0b2a5c",
    "#051739",
    "#010a23",
  ]);
  assert.equal(getNightSkyGradientStops("#ff8000")[2].color, "#ff8000");
  assert.equal(normalizeNightSkyColor("not-a-color"), "#0b2a5c");
});

test("reflection-map stars retain bright cores through environment filtering", () => {
  const balancedBright = getStarDrawingRadii(1, 1);
  const fullBright = getStarDrawingRadii(1, 2);
  const dim = getStarDrawingRadii(0, 1);

  assert.deepEqual(balancedBright, { coreRadius: 0.85, haloRadius: 1 });
  assert.deepEqual(fullBright, { coreRadius: 1.7, haloRadius: 2 });
  assert.ok(dim.coreRadius < balancedBright.coreRadius);
  assert.ok(dim.haloRadius < balancedBright.haloRadius);
  assert.ok(balancedBright.haloRadius > balancedBright.coreRadius);
});
