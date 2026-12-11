// Actual GPU regression check against the game's target factory and blur/present shaders.
// Uses small synthetic dark gradients so the color error is measurable, not subjective.
import assert from "node:assert/strict";
import fs from "node:fs";
import { chromium } from "playwright";

const engine = fs.readFileSync("artifacts/awl-suite/src/pages/flying-world/FlyingWorldEngine.ts", "utf8");
const shader = name => {
  const match = engine.match(new RegExp(`const ${name} = \`([\\s\\S]*?)\`;`));
  assert.ok(match, `Missing shader ${name}`);
  return match[1];
};
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || "/repl/tools/bin/chromium",
  headless: true,
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  await page.route("**/__flight-blur-check", route => route.fulfill({
    contentType: "text/html", body: "<!doctype html><title>Flight blur color check</title>",
  }));
  await page.goto(`${process.env.APP_ORIGIN || "http://127.0.0.1:20365"}/__flight-blur-check`);
  const result = await page.evaluate(async ({ trail, present }) => {
    const { createFlightColorTarget, getFlightBlurPrecision, FLIGHT_SKY_DITHER_GLSL } =
      await import("/src/pages/flying-world/blurColorPipeline.ts");
    // Resolve the same Three instance as the tested module via Vite's package resolver.
    const THREE = await import("/@id/three");
    const renderer = new THREE.WebGLRenderer({ preserveDrawingBuffer: true, antialias: false });
    const width = 512, height = 32;
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    const scene = new THREE.Scene(), camera = new THREE.Camera();
    const vertexShader = "varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}";
    const gradient = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader: `varying vec2 vUv;void main(){
        float value=mix(0.0003,0.025,vUv.x);
        gl_FragColor=vec4(value*0.8,value, value*1.25,1.);
        #include <colorspace_fragment>
      }`,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), gradient);
    scene.add(mesh);
    const depth = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    depth.needsUpdate = true;
    const uniforms = {
      tCurrent: { value: null }, tPrevious: { value: null },
      tDepth: { value: depth }, tSceneDepth: { value: depth },
      strength: { value: 0.85 }, motionBlurGain: { value: 1 },
      dofStrength: { value: 0 }, focusDistance: { value: 24 }, focusRange: { value: 24 },
      blurTone: { value: 0 }, skyXrayOpacity: { value: -1 }, xrayWireColor: { value: new THREE.Color() },
      cameraNear: { value: 0.1 }, cameraFar: { value: 1000 },
      inverseResolution: { value: new THREE.Vector2(1 / width, 1 / height) },
      impactRippleStrength: { value: 0 }, impactRippleAge: { value: 0 },
    };
    const blur = new THREE.ShaderMaterial({ vertexShader, fragmentShader: trail, uniforms, toneMapped: false });
    const output = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader: present.replace("${FLIGHT_SKY_DITHER_GLSL}", FLIGHT_SKY_DITHER_GLSL),
      uniforms: {
        tBlurredScene: { value: null }, tSharpStars: { value: depth }, tSharpHud: { value: depth },
        tWorldDepth: { value: depth }, uSharpStarsEnabled: { value: 0 },
        uSharpHudEnabled: { value: 0 }, uWorldDepthTexel: { value: new THREE.Vector2(1 / width, 1 / height) },
      },
      toneMapped: false,
    });
    function pixels() {
      const bytes = new Uint8Array(width * 4);
      const gl = renderer.getContext();
      gl.readPixels(0, height / 2, width, 1, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
      return [...bytes];
    }
    mesh.material = gradient;
    renderer.render(scene, camera);
    const reference = pixels();
    function check(precision) {
      const make = () => {
        const target = precision === "legacy" ? new THREE.WebGLRenderTarget(width, height) :
          createFlightColorTarget(false, precision);
        target.setSize(width, height);
        return target;
      };
      const source = make(), history = [make(), make()];
      mesh.material = gradient;
      renderer.setRenderTarget(source);
      renderer.render(scene, camera);
      uniforms.tCurrent.value = source.texture;
      // Motion blur remains enabled: include its spatial and recursive history blend.
      for (let frame = 0; frame < 24; frame++) {
        uniforms.tPrevious.value = frame ? history[(frame - 1) % 2].texture : source.texture;
        mesh.material = blur;
        renderer.setRenderTarget(history[frame % 2]);
        renderer.render(scene, camera);
      }
      output.uniforms.tBlurredScene.value = history[23 % 2].texture;
      mesh.material = output;
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
      const actual = pixels();
      let squaredError = 0;
      const greens = new Set();
      for (let x = 16; x < width - 16; x++) {
        greens.add(actual[x * 4 + 1]);
        for (let c = 0; c < 3; c++) squaredError += (actual[x * 4 + c] - reference[x * 4 + c]) ** 2;
      }
      source.dispose(); history.forEach(t => t.dispose());
      return { distinctGreenLevels: greens.size, rmsDisplayError: Math.sqrt(squaredError / ((width - 32) * 3)) };
    }
    const precision = getFlightBlurPrecision(renderer);
    const result = { precision, legacy: check("legacy"), selected: check(precision), fallback: check("srgb8") };
    depth.dispose(); gradient.dispose(); blur.dispose(); output.dispose(); mesh.geometry.dispose(); renderer.dispose();
    return result;
  }, { trail: shader("rocketTrailFragmentShader"), present: shader("rocketPresentFragmentShader") });
  console.log(JSON.stringify({ ...result, errors }, null, 2));
  assert.deepEqual(errors, []);
  assert.ok(result.selected.distinctGreenLevels > result.legacy.distinctGreenLevels * 2);
  assert.ok(result.selected.rmsDisplayError < result.legacy.rmsDisplayError * 0.5);
  assert.ok(result.fallback.rmsDisplayError < result.legacy.rmsDisplayError * 0.6);
} finally {
  await browser.close();
}
