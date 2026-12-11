import assert from "node:assert/strict";
import test from "node:test";
import {
  CelestialSession, computeAstronomicalSunlight, getCelestialSnapshot,
  loadCelestialModules, MOON_PHASE_PRESETS, phaseDifference, resolveMoonPreview, resolveSunPreview,
  starSnapshotKey, validateObserver,
} from "./celestialModel.ts";
import {
  altAzToWorldDirection, cosmodialAssetUrl, DEFAULT_OBSERVER_LOCATION as KNOXVILLE,
  worldDirectionToEnu,
} from "./cosmodialSky.ts";

test("asset URLs resolve real original modules in Node, not Markdown or invalid relative bases", async () => {
  assert.match(cosmodialAssetUrl("js/core/astro.js"), /^file:.*\/public\/cosmodial\/js\/core\/astro.js$/);
  const modules = await loadCelestialModules();
  assert.equal(typeof modules.astro.altAzOfBody, "function");
  assert.equal(typeof modules.astronomy.SearchMoonPhase, "function");
});

test("cardinal direction conversion uses tolerances and preserves ENU axes", () => {
  for (const [alt, az, expected] of [
    [0, 0, [0, 1, 0]], [0, 90, [1, 0, 0]], [90, 0, [0, 0, 1]],
  ] as const) {
    worldDirectionToEnu(altAzToWorldDirection(alt, az)).forEach((n, i) =>
      assert.ok(Math.abs(n - expected[i]) < 1e-12));
  }
  assert.equal(KNOXVILLE.label, "Knoxville, TN");
});

test("the exact sunlight helper used by the engine cuts off below-ground illumination", () => {
  for (const alt of [-90, -1, 0, NaN]) {
    const light = computeAstronomicalSunlight(alt, 2.9, true);
    assert.equal(light.intensity, 0);
    assert.equal(light.castShadow, false);
    assert.equal(light.shadowStrength, 0);
  }
  let previous = 0;
  for (let alt = 0; alt <= 6; alt += 0.1) {
    const light = computeAstronomicalSunlight(alt, 2.9, true);
    assert.ok(light.intensity >= previous && light.intensity <= 2.9);
    previous = light.intensity;
    assert.ok(light.shadowStrength >= 0 && light.shadowStrength <= 1);
  }
  assert.equal(computeAstronomicalSunlight(40, 2.9, false).castShadow, false);
});

test("Knoxville solstice Sun positions are real, finite, and not overhead", async () => {
  const summer = await getCelestialSnapshot(new Date("2026-06-21T17:37:00Z"));
  const winter = await getCelestialSnapshot(new Date("2026-12-21T17:34:00Z"));
  assert.ok(summer.sun.altDeg > 77 && summer.sun.altDeg < 78);
  assert.ok(winter.sun.altDeg > 30 && winter.sun.altDeg < 32);
  for (const snapshot of [summer, winter]) {
    assert.equal(snapshot.observer.latitude, KNOXVILLE.latitude);
    assert.equal(snapshot.enuToGal.length, 9);
    for (const body of [snapshot.sun, snapshot.moon, ...snapshot.planets]) {
      assert.ok(Math.abs(Math.hypot(...body.direction) - 1) < 1e-10);
      assert.ok(Number.isFinite(body.altDeg));
    }
  }
});

test("all eight Moon presets find the correct waxing/waning cycle and favor an above-horizon view", async () => {
  const { astronomy } = await loadCelestialModules();
  const anchor = new Date("2026-12-04T12:00:00Z");
  for (const preset of MOON_PHASE_PRESETS) {
    const date = await resolveMoonPreview(preset.angle, anchor, KNOXVILLE);
    const phase = astronomy.MoonPhase(date);
    assert.ok(phaseDifference(phase, preset.angle) < 8, `${preset.label}: ${phase}`);
    assert.ok(date.getTime() >= anchor.getTime());
    const snapshot = await getCelestialSnapshot(date);
    assert.ok(snapshot.moon.altDeg > 0, `${preset.label} must be above horizon in this Knoxville test`);
    if (preset.angle === 0) assert.ok(snapshot.moon.illumination < 2);
    if (preset.angle === 180) assert.ok(snapshot.moon.illumination > 98);
  }
});

test("daytime Moon preview has both bodies above the horizon and a day-blue atmosphere", async () => {
  const date = await resolveMoonPreview(90, new Date("2026-12-04T12:00:00Z"), KNOXVILLE, true);
  const snapshot = await getCelestialSnapshot(date);
  assert.ok(snapshot.sun.altDeg > 5);
  assert.ok(snapshot.moon.altDeg > 5);
  assert.equal(snapshot.atmosphere.starDayFade, 0);
  assert.ok(snapshot.atmosphere.zenithColor[2] > snapshot.atmosphere.zenithColor[0]);
  assert.ok(snapshot.moon.veil[2] > 0);
});

test("Sun debug stages find actual dawn, sunrise, noon, sunset and night for Knoxville", async () => {
  const anchor = new Date("2026-12-04T04:00:00Z");
  const results: Record<string, CelestialSnapshotForTest> = {};
  for (const stage of ["dawn", "sunrise", "noon", "sunset", "dusk", "night"] as const) {
    const date = await resolveSunPreview(stage, anchor, KNOXVILLE);
    results[stage] = await getCelestialSnapshot(date);
  }
  assert.ok(Math.abs(results.dawn.sun.altDeg + 6) < 0.25);
  assert.ok(Math.abs(results.sunrise.sun.altDeg - 0.3) < 0.25);
  assert.ok(results.noon.sun.altDeg > 30 && results.noon.sun.altDeg < 34);
  assert.ok(Math.abs(results.sunset.sun.altDeg - 0.3) < 0.25);
  assert.ok(results.sunrise.timestampMs < results.noon.timestampMs);
  assert.ok(results.sunset.timestampMs > results.noon.timestampMs);
  assert.ok(results.night.sun.altDeg < -18);
});
type CelestialSnapshotForTest = Awaited<ReturnType<typeof getCelestialSnapshot>>;

test("location/time cache keys and session revisions invalidate stale previews and loads", () => {
  const date = new Date("2026-12-04T12:00:00Z");
  assert.notEqual(starSnapshotKey(date, KNOXVILLE),
    starSnapshotKey(date, { ...KNOXVILLE, longitude: -10 }));
  assert.equal(starSnapshotKey(date, KNOXVILLE),
    starSnapshotKey(new Date(date.getTime() + 30_000), KNOXVILLE));
  assert.notEqual(starSnapshotKey(date, KNOXVILLE),
    starSnapshotKey(new Date(date.getTime() + 600_000), KNOXVILLE));
  const session = new CelestialSession();
  const oldPreview = session.invalidate();
  const liveNow = session.invalidate();
  assert.equal(session.isCurrent(oldPreview), false);
  assert.equal(session.isCurrent(liveNow), true);
  assert.throws(() => validateObserver({ latitude: NaN, longitude: 0 }));
  assert.throws(() => validateObserver({ latitude: 91, longitude: 0 }));
});
