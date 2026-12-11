import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const source = fs.readFileSync('artifacts/awl-suite/src/pages/surface-editor/index.tsx', 'utf8');
const defaults = vm.runInNewContext(`(${source.match(/const DEFAULT_SETTINGS: SurfaceRenderSettings = (\{[\s\S]*?\n\});/)[1]})`);
const browser = await chromium.launch({ executablePath: '/repl/tools/bin/chromium',
  args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/__graham-palette-check', route => route.fulfill({
    contentType: 'text/html', body: '<!doctype html><title>Palette calibration</title>',
  }));
  await page.goto('http://127.0.0.1:80/__graham-palette-check');
  const result = await page.evaluate(async defaults => {
    const THREE = await import('/@id/three');
    const { SurfaceRenderer } = await import('/src/pages/surface-editor/SurfaceRenderer.ts');
    const { buildPolyhedronRenderData } = await import('/src/pages/surface-editor/polyhedronAdapter.ts');
    const { POLYHEDRON_PALETTES, buildFaceColorAttribute, colorPolyhedronFaces } = await import('/src/pages/surface-editor/polyhedron-palette.ts');
    const palette = POLYHEDRON_PALETTES.primaries;
    const sheet = document.createElement('canvas');
    sheet.width = 1200; sheet.height = 730;
    const ctx = sheet.getContext('2d');
    ctx.fillStyle = '#eee'; ctx.fillRect(0, 0, sheet.width, sheet.height);
    const label = (text, x, y) => { ctx.fillStyle = '#111'; ctx.font = '15px sans-serif'; ctx.fillText(text, x, y); };
    const calibration = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
    calibration.outputColorSpace = THREE.SRGBColorSpace;
    calibration.setSize(600, 120);
    const camera = new THREE.OrthographicCamera(-1.5, 1.5, .5, -.5, .1, 10);
    camera.position.z = 2;
    const scene = new THREE.Scene(), meshes = [];
    for (let i = 0; i < palette.length; i++) {
      const geometry = new THREE.PlaneGeometry(1, 1);
      const indices = new Uint32Array(geometry.attributes.position.count);
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(buildFaceColorAttribute([palette[i]], indices), 3));
      const material = new THREE.MeshBasicMaterial({ color: '#fff', vertexColors: true, toneMapped: false });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.x = i - 1; scene.add(mesh); meshes.push(mesh);
    }
    const readback = document.createElement('canvas'); readback.width = 600; readback.height = 120;
    const read = readback.getContext('2d'), samples = [];
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < meshes.length; i++) {
        const geometry = meshes[i].geometry, indices = new Uint32Array(geometry.attributes.position.count);
        let attribute = buildFaceColorAttribute([palette[i]], indices);
        if (pass === 0) {
          // Test-only reconstruction of the old, incorrect raw sRGB attribute.
          const n = Number.parseInt(palette[i].slice(1), 16), rgb = [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
          attribute = Float32Array.from([...indices].flatMap(() => rgb));
        }
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(attribute, 3));
      }
      calibration.render(scene, camera);
      read.drawImage(calibration.domElement, 0, 0);
      samples.push([100, 300, 500].map(x => [...read.getImageData(x, 60, 1, 1).data].slice(0, 3)));
      ctx.drawImage(readback, pass * 600, 32);
      label(pass ? 'Corrected transfer · exact palette colors, before lighting' : 'Historical transfer · washed-out colors, even without lights', pass * 600 + 10, 22);
    }
    meshes.forEach(mesh => { mesh.geometry.dispose(); mesh.material.dispose(); });
    calibration.dispose();

    const data = buildPolyhedronRenderData('aD'), output = document.createElement('canvas');
    const settings = { ...defaults, geometryMode: 'polyhedron', polyhedronRecipe: 'aD',
      polyhedronColorMode: 'adjacency', polyhedronPalette: 'primaries', polyhedronPaletteTintEnabled: false,
      polyhedronPaletteOverrides: {}, polyhedronPaletteHueShifts: {}, displayMode: 'surface',
      material: 'solid', toroidalWrap: false, zoom: 5, wiggle: false };
    const renderer = new SurfaceRenderer(settings), frames = [], attributesMatch = [], visiblePixels = [];
    for (let i = 0; i < 2; i++) {
      renderer.configure({ ...settings, vividPalette: Boolean(i) });
      renderer.setPolyhedronData(data);
      renderer.renderTo(output, 600, 540, 0);
      const pixels = output.getContext('2d').getImageData(0, 0, 600, 540).data;
      let visible = 0;
      for (let p = 0; p < pixels.length; p += 16) {
        if (Math.abs(pixels[p] - pixels[0]) + Math.abs(pixels[p + 1] - pixels[1]) + Math.abs(pixels[p + 2] - pixels[2]) > 20) visible++;
      }
      visiblePixels.push(visible);
      frames.push(pixels);
      const expected = buildFaceColorAttribute(colorPolyhedronFaces(data, 'adjacency', 'primaries', undefined, 0, Boolean(i)), data.fillFaceIndices);
      let matches = 0;
      renderer.mainRoot.traverse(object => {
        if (!object.isMesh || !object.material.vertexColors) return;
        const actual = object.geometry.getAttribute('color')?.array;
        if (actual?.length === expected.length && actual.every((value, index) => Math.abs(value - expected[index]) < 1e-7)) matches++;
      });
      attributesMatch.push(matches > 0);
      ctx.drawImage(output, i * 600, 190);
      label(i ? 'Corrected + Vivid · same lighting and geometry' : 'Corrected normal palette · existing 3-D lighting retained', i * 600 + 10, 180);
    }
    renderer.dispose();
    let vividDifference = 0;
    for (let i = 0; i < frames[0].length; i++) vividDifference += Math.abs(frames[0][i] - frames[1][i]);
    return { samples, attributesMatch, visiblePixels, vividDifference, image: sheet.toDataURL().split(',')[1] };
  }, defaults);
  assert.deepEqual(result.samples[1], [[239, 51, 64], [246, 199, 0], [23, 105, 170]]);
  assert.notDeepEqual(result.samples[0], result.samples[1]);
  assert.deepEqual(result.attributesMatch, [true, true]);
  assert.ok(result.visiblePixels.every(count => count > 100));
  assert.ok(result.vividDifference > 1000, 'Vivid must visibly update the rendered image.');
  assert.deepEqual(errors, []);
  fs.writeFileSync('generated-artifacts/graham-palette-calibration.png', Buffer.from(result.image, 'base64'));
  console.log({ samples: result.samples, attributesMatch: result.attributesMatch,
    visiblePixels: result.visiblePixels, vividDifference: result.vividDifference, errors });
} finally { await browser.close(); }
