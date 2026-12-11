import assert from "node:assert/strict";
import fs from "node:fs";
import { chromium } from "playwright";

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || "/repl/tools/bin/chromium",
  headless: true, args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
const output = "generated-artifacts";
fs.mkdirSync(output, { recursive: true });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  const devTransportWarnings = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => {
    if (m.type() !== "error") return;
    const text = m.text();
    // Chromium classifies fulfilled synthetic test documents differently for
    // local-network WebSockets. Report those dev-reload errors separately;
    // do not suppress application exceptions or shader/network asset failures.
    if ((text.startsWith("WebSocket connection to 'ws://") && text.includes("ERR_BLOCKED_BY_LOCAL_NETWORK_ACCESS_CHECKS")) ||
      text.startsWith("[vite] failed to connect to websocket.") ||
      (text.startsWith("Failed to send error to Vite server:") && text.includes("/@vite/client:"))) {
      devTransportWarnings.push(text);
    } else errors.push(text);
  });
  await page.route("**/__moon-check", route => route.fulfill({
    contentType: "text/html", body: "<!doctype html><title>Moon rendering check</title>",
  }));
  await page.goto("http://127.0.0.1:80/__moon-check");
  const result = await page.evaluate(async () => {
    const THREE = await import("/@id/three");
    const { CelestialReflections } = await import("/src/pages/flying-world/celestialReflections.ts");
    const { MoonHud } = await import("/src/pages/flying-world/moonHud.ts");
    const { getCelestialSnapshot } = await import("/src/pages/flying-world/celestialModel.ts");
    const source = await getCelestialSnapshot(new Date("2026-12-16T21:13:14Z"));
    const s = {
      ...source,
      moon: { ...source.moon, direction: [0, 0.5, Math.sqrt(0.75)], altDeg: 30, radiusDeg: 0.27,
        phaseAngleDeg: 0, veil: [0, 0, 0], poleDirection: [0, 1, 0], libration: { latDeg: 0, lonDeg: 0 }, shadow: null },
      sun: { ...source.sun, direction: [1, 0, 0], altDeg: -90, radiusDeg: 0.27 },
      atmosphere: { ...source.atmosphere, zenithColor: [0, 0, 0], horizonColor: [0, 0, 0],
        belowZenithColor: [0, 0, 0], belowHorizonColor: [0, 0, 0], horizonAirglow: 0, belowAirglow: 0,
        starDayFade: 1 },
      obscuration: 0,
    };
    const reflection = new CelestialReflections();
    const white = document.createElement("canvas");
    white.width = 32; white.height = 16;
    const wc = white.getContext("2d"); wc.fillStyle = "#ddd"; wc.fillRect(0, 0, 32, 16);
    reflection.setMoonImage(white);
    const bright = () => {
      const pixels = reflection.canvas.getContext("2d").getImageData(0, 0, 1024, 512).data;
      let n = 0;
      for (let i = 0; i < pixels.length; i += 4) if (pixels[i] > 100) n++;
      return n;
    };
    const sizes = {};
    for (const size of [1, 7, 16]) {
      reflection.apply(s, size); reflection.paint(); sizes[size] = bright();
    }
    const full = sizes[16];
    s.moon.phaseAngleDeg = 90; reflection.apply(s, 16); reflection.paint(); const half = bright();
    s.moon.phaseAngleDeg = 135; reflection.apply(s, 16); reflection.paint(); const crescent = bright();
    s.moon.phaseAngleDeg = 180; reflection.apply(s, 16); reflection.paint(); const newMoon = bright();
    s.moon.altDeg = -90;
    reflection.setStars([{ direction: [1, 0, 0], magnitude: -1, color: [1, 1, 1], alphaScale: 1 }]);
    reflection.apply(s, 7); reflection.paint(); const starsOn = bright();
    reflection.setStarsVisible(false); reflection.paint(); const starsOff = bright();
    s.sun.altDeg = 30;
    reflection.apply(s, 7); reflection.paint(); const sun = bright();
    const reflectionStats = reflection.getStats();
    const renderer = new THREE.WebGLRenderer({ preserveDrawingBuffer: true, antialias: false });
    renderer.setSize(1280, 720); renderer.outputColorSpace = THREE.SRGBColorSpace;
    const waterScene = new THREE.Scene();
    const waterCamera = new THREE.PerspectiveCamera(52, 1280 / 720, 0.1, 2000);
    waterCamera.position.set(0, 5, -5 * Math.sqrt(3)); waterCamera.lookAt(0, 0, 0);
    const water = new THREE.Mesh(new THREE.PlaneGeometry(1000, 1000),
      new THREE.MeshStandardMaterial({ color: "#c5e3e6", roughness: 0.075, metalness: 0.97, envMapIntensity: 1.9 }));
    water.rotation.x = -Math.PI / 2; waterScene.add(water);
    s.moon.altDeg = 30; s.moon.phaseAngleDeg = 90; s.sun.altDeg = -90;
    const waterCounts = {};
    const waterBrightness = {};
    let lastEnergy = 0;
    const countWater = () => {
      waterScene.environment = reflection.getEnvironment(renderer);
      renderer.render(waterScene, waterCamera);
      const pixels = new Uint8Array(1280 * 720 * 4);
      renderer.getContext().readPixels(0, 0, 1280, 720, 6408, 5121, pixels);
      let count = 0;
      lastEnergy = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i] > 40) count++;
        lastEnergy += pixels[i] + pixels[i + 1] + pixels[i + 2];
      }
      return count;
    };
    reflection.setBrightness(1);
    for (const size of [7, 16]) {
      reflection.apply(s, size); reflection.paint(); waterCounts[size] = countWater();
    }
    const waterImage = renderer.domElement.toDataURL("image/png").split(",")[1];
    for (const gain of [1, 8, 20]) {
      reflection.setBrightness(gain); reflection.paint();
      waterBrightness[gain] = { pixels: countWater(), energy: lastEnergy };
    }
    s.moon.phaseAngleDeg = 180; reflection.apply(s, 16); reflection.paint();
    waterCounts.newMoon = countWater();
    s.moon.altDeg = -90; s.sun.altDeg = 30; s.sun.direction = [0, 0.5, Math.sqrt(0.75)];
    reflection.apply(s, 7); reflection.paint(); waterCounts.sun = countWater();
    water.geometry.dispose(); water.material.dispose(); reflection.dispose();
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(52, 1280 / 720, 0.1, 1000);
    camera.position.set(0, 5, 0);
    const direction = new THREE.Vector3(...s.moon.direction);
    camera.lookAt(camera.position.clone().add(direction));
    const label = new MoonHud(scene);
    s.moon.altDeg = 30;
    const whitePixels = () => {
      renderer.render(scene, camera);
      const bytes = new Uint8Array(1280 * 720 * 4);
      renderer.getContext().readPixels(0, 0, 1280, 720, 6408, 5121, bytes);
      let n = 0;
      for (let i = 0; i < bytes.length; i += 4) if (bytes[i] > 150) n++;
      return n;
    };
    label.update(camera, s, 7, true, 720);
    const hudVisible = label.sprite.visible, hudPixels = whitePixels();
    const foreground = new THREE.Mesh(new THREE.PlaneGeometry(100, 100), new THREE.MeshBasicMaterial({ color: 0 }));
    foreground.position.copy(camera.position).addScaledVector(direction, 5);
    foreground.quaternion.copy(camera.quaternion); scene.add(foreground);
    const hudOccluded = whitePixels();
    scene.remove(foreground); foreground.geometry.dispose(); foreground.material.dispose();
    const blocked = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    blocked.needsUpdate = true;
    label.setOverlayDepth(blocked, 1280, 720); const hudOverlayOccluded = whitePixels();
    label.setOverlayDepth(null); blocked.dispose();
    label.update(camera, s, 7, false, 720); const hudOff = label.sprite.visible;
    camera.lookAt(camera.position.clone().sub(direction));
    label.update(camera, s, 7, true, 720); const hudBehind = label.sprite.visible;
    label.dispose(); renderer.dispose();
    return { sizes, full, half, crescent, newMoon, starsOn, starsOff, sun, reflectionStats, waterCounts, waterImage, waterBrightness,
      hudVisible, hudPixels, hudOccluded, hudOverlayOccluded, hudOff, hudBehind };
  });
  fs.writeFileSync(`${output}/moon-water-render-check.png`, Buffer.from(result.waterImage, "base64"));
  delete result.waterImage;
  console.log("RENDER CHECK", JSON.stringify(result));
  assert.ok(result.sizes[7] > result.sizes[1] * 10);
  assert.ok(result.sizes[16] > result.sizes[7] * 3);
  assert.ok(result.half > result.full * 0.35 && result.half < result.full * 0.65);
  assert.ok(result.crescent < result.half && result.crescent > 0);
  assert.equal(result.newMoon, 0);
  assert.ok(result.starsOn > result.starsOff);
  assert.ok(result.sun > 0);
  assert.ok(result.waterCounts[7] > 10);
  assert.ok(result.waterCounts[16] > result.waterCounts[7] * 2);
  assert.equal(result.waterCounts.newMoon, 0);
  assert.ok(result.waterCounts.sun > 10);
  assert.ok(result.waterBrightness[8].energy > result.waterBrightness[1].energy * 1.5);
  assert.ok(result.waterBrightness[20].energy > result.waterBrightness[8].energy);
  assert.ok(result.hudVisible && result.hudPixels > 100);
  assert.equal(result.hudOccluded, 0);
  assert.equal(result.hudOverlayOccluded, 0);
  assert.equal(result.hudOff, false);
  assert.equal(result.hudBehind, false);
  if (process.env.MOON_CHECK_RENDER_ONLY === "1") {
    console.log("ERRORS", JSON.stringify(errors));
    console.log("DEV RELOAD WARNINGS", devTransportWarnings.length);
    assert.deepEqual(errors, []);
    await browser.close();
    process.exit(0);
  }

  await page.goto("http://127.0.0.1:80/flying-world", { waitUntil: "domcontentloaded" });
  const open = async () => {
    await page.waitForSelector('[aria-label="Open World settings"]', { timeout: 45000 });
    await page.evaluate(() => document.querySelector('[aria-label="Open World settings"]').click());
    await page.waitForSelector('[aria-label="Moon size"]');
  };
  const close = () => page.evaluate(() => [...document.querySelectorAll("button")]
    .find(b => b.textContent.includes("Close settings")).click());
  const size = value => page.evaluate(value => {
    const input = document.querySelector('[aria-label="Moon size"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, String(value));
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }, value);
  const ready = async () => {
    await page.waitForFunction(() => {
      const text = document.querySelector(".fw-celestial-status")?.textContent;
      return text?.includes("above horizon") && !text.includes("Calculating");
    }, {}, { timeout: 30000 });
  };
  await open();
  await page.getByText("Show flight HUD · includes Moon phase label", { exact: true }).evaluate(el => el.parentElement.querySelector("input").click());
  await page.evaluate(() => document.querySelector('[aria-label="Preview Waxing crescent"]').click());
  await ready(); await close(); await page.waitForTimeout(1200);
  await page.screenshot({ path: `${output}/moon-size-7-hud.png` });
  await open(); await size(0);
  assert.match(await page.locator(".fw-moon-size-control").innerText(), /1.0×/);
  await close(); await page.waitForTimeout(700);
  await page.screenshot({ path: `${output}/moon-size-1-hud.png` });
  await open(); await size(100);
  assert.match(await page.locator(".fw-moon-size-control").innerText(), /16.0×/);
  await close(); await page.waitForTimeout(700);
  await page.screenshot({ path: `${output}/moon-size-16-hud.png` });
  await open();
  await page.getByText("☀️ Daytime Moon", { exact: true }).evaluate(el => el.click());
  await ready(); await close(); await page.waitForTimeout(700);
  await page.screenshot({ path: `${output}/moon-daytime-16-hud.png` });
  await page.reload({ waitUntil: "domcontentloaded" }); await open();
  assert.match(await page.locator(".fw-moon-size-control").innerText(), /16.0×/);
  console.log("SAVED SIZE", await page.locator(".fw-moon-size-control").innerText());
  console.log("ERRORS", JSON.stringify(errors));
  console.log("DEV RELOAD WARNINGS", devTransportWarnings.length);
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
