import assert from "node:assert/strict";
import fs from "node:fs";
import { chromium } from "playwright";

const browser = await chromium.launch({
  executablePath: "/repl/tools/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage();
  const errors = [], transportWarnings = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (message.type() !== "error") return;
    const text = message.text();
    if ((text.startsWith("WebSocket connection to 'ws://") && text.includes("ERR_BLOCKED_BY_LOCAL_NETWORK_ACCESS_CHECKS")) ||
      text.startsWith("[vite] failed to connect to websocket.") ||
      (text.startsWith("Failed to send error to Vite server:") && text.includes("/@vite/client:"))) transportWarnings.push(text);
    else errors.push(text);
  });
  await page.route("**/__murmuration-check", route => route.fulfill({
    contentType: "text/html",
    body: "<!doctype html><html><body><h1>Isolated parent feedback render check</h1></body></html>",
  }));
  await page.goto("http://127.0.0.1:80/__murmuration-check");
  const result = await page.evaluate(async () => {
    const T = await import("/@id/three");
    const { RiverMurmurationSimulation } = await import("/src/pages/flying-world/riverMurmuration.ts");
    const { RiverMurmurationRenderer } = await import("/src/pages/flying-world/riverMurmurationRenderer.ts");
    const sim = new RiverMurmurationSimulation(17);
    sim.setDistribution({ objectSize: 100, sizeVariation: 0 });
    sim.parentPositions.set([0, 0, 0], 0);
    sim.parentSizes[0] = 4;
    sim.parentAngles.fill(0);
    const scene = new T.Scene();
    const r = new RiverMurmurationRenderer(scene, sim);
    r.setTier("turbo");
    r.setParentStrobeColor("#40e078");
    r.updateInstances(0);
    r.parentMesh.count = 1;
    const renderer = new T.WebGLRenderer({ preserveDrawingBuffer: true });
    renderer.setSize(256, 192);
    const camera = new T.PerspectiveCamera(52, 256 / 192, .1, 100);
    camera.position.set(0, 0, 12); camera.lookAt(0, 0, 0);
    const strip = document.createElement("canvas");
    strip.width = 768; strip.height = 218;
    const context = strip.getContext("2d");
    context.fillStyle = "#141824"; context.fillRect(0, 0, 768, 218);
    const capture = (time, index, label) => {
      r.setFade(1, time); r.mesh.visible = false;
      renderer.render(scene, camera);
      const pixels = new Uint8Array(256 * 192 * 4);
      renderer.getContext().readPixels(0, 0, 256, 192, 6408, 5121, pixels);
      let red = 0, green = 0, blue = 0, lit = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        red += pixels[i]; green += pixels[i + 1]; blue += pixels[i + 2];
        if (pixels[i] + pixels[i + 1] + pixels[i + 2] > 40) lit++;
      }
      context.drawImage(renderer.domElement, index * 256, 26);
      context.fillStyle = "#fff"; context.font = "14px sans-serif";
      context.fillText(label, index * 256 + 10, 18);
      return { red, green, blue, lit };
    };
    r.setFade(1, 0);
    const base = capture(.25, 0, "Chosen color");
    const white = capture(.4, 1, "White flash");
    sim.parentContactSeconds[0] = .6;
    const contact = capture(.41, 2, "Contact: red overrides flash");
    const childrenUntouched = r.mesh.geometry.getAttribute("aParentFeedback").array.every(v => v === 0);
    sim.parentContactSeconds[0] = 0;
    const countFlashes = proximity => {
      sim.parentShipProximity[0] = proximity;
      r.parentBlinkPhases[0] = 0; r.lastFeedbackTime = null;
      let count = 0, prior = 0;
      for (let frame = 0; frame < 96; frame++) {
        r.setFade(1, frame * .025);
        const state = r.parentFeedback[0];
        if (state === 3 && prior !== 3) count++;
        prior = state;
      }
      return count;
    };
    const farFlashes = countFlashes(0), nearFlashes = countFlashes(1);
    window.__murmurationFixture = { r, sim, scene, renderer };
    return { base, white, contact, childrenUntouched, farFlashes, nearFlashes, image: strip.toDataURL().split(",")[1] };
  });
  assert.ok(result.base.lit > 50);
  assert.ok(result.base.green > result.base.red * 1.5);
  assert.ok(result.white.red > result.base.red * 2);
  assert.ok(result.contact.red > result.contact.green * 4);
  assert.ok(result.contact.red > result.contact.blue * 4);
  assert.ok(result.childrenUntouched);
  assert.ok(result.nearFlashes > result.farFlashes);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const reducedMotion = await page.evaluate(() => {
    const { r, sim, scene, renderer } = window.__murmurationFixture;
    sim.parentContactSeconds[0] = .6;
    r.setFade(1, 3);
    const result = { baseState: r.parentFeedback[0], contact: r.parentFeedback[2] };
    r.dispose(scene); renderer.dispose();
    return result;
  });
  assert.equal(reducedMotion.baseState, 1);
  assert.equal(reducedMotion.contact, 1);
  fs.mkdirSync("generated-artifacts", { recursive: true });
  fs.writeFileSync("generated-artifacts/murmuration-parent-feedback.png", Buffer.from(result.image, "base64"));
  delete result.image;
  console.log("FEEDBACK RENDER", JSON.stringify({ ...result, reducedMotion }));
  console.log("APP ERRORS", errors);
  console.log("DEV TRANSPORT WARNINGS", transportWarnings.length);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
