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
  await page.route('**/__graham-topology-check', route => route.fulfill({
    contentType: 'text/html', body: '<!doctype html><title>Stage topology comparison</title>',
  }));
  await page.goto('http://127.0.0.1:80/__graham-topology-check');
  const result = await page.evaluate(async defaults => {
    const { SurfaceRenderer } = await import('/src/pages/surface-editor/SurfaceRenderer.ts');
    const { buildPolyhedronRenderData, buildGeneratedConwayRenderData: apply } = await import('/src/pages/surface-editor/polyhedronAdapter.ts');
    const { currentStageMesh } = await import('/src/pages/surface-editor/sdf-workshop/libraryStage.ts');
    const { workshopMeshToRenderData: stage } = await import('/src/pages/surface-editor/sdf-workshop/stageAdapter.ts');
    const original = buildPolyhedronRenderData('D'), mesh = currentStageMesh(original, [1, 1, 1]);
    const fixed = stage(mesh, 'sdf:fixed'), legacy = stage({ ...mesh, topology: undefined }, 'sdf:historical');
    // Test-only historical fixture: reproduce the old behavior deliberately.
    // Production rejects unverified legacy topology instead.
    const before = apply({ ...legacy, topologySource: 'surface-triangles' }, 'a', 'old-Ambo');
    const fixtures = [before, apply(fixed, 'a', 'fixed-Ambo'), apply(fixed, 's', 'fixed-Snub')];
    const titles = ['Historical broken Stage → Ambo', 'Repaired Stage → Ambo', 'Repaired Stage → Snub'];
    const settings = { ...defaults, geometryMode: 'polyhedron', displayMode: 'overlay',
      toroidalWrap: false, zoom: 5, wiggle: false };
    const renderer = new SurfaceRenderer(settings);
    const canvas = document.createElement('canvas'), sheet = document.createElement('canvas');
    sheet.width = 1200; sheet.height = 860;
    const context = sheet.getContext('2d');
    context.fillStyle = '#eeeeee'; context.fillRect(0, 0, sheet.width, sheet.height);
    const nonBackgroundCounts = [];
    for (let row = 0; row < 2; row++) for (let column = 0; column < fixtures.length; column++) {
      renderer.configure({ ...settings, polyhedronRecipe: fixtures[column].recipe,
        rotationX: row ? 12 : -24, rotationY: row ? 112 : 16 });
      renderer.setPolyhedronData(fixtures[column]);
      renderer.renderTo(canvas, 400, 400, 0);
      const pixels = canvas.getContext('2d').getImageData(0, 0, 400, 400).data;
      let visible = 0;
      for (let i = 0; i < pixels.length; i += 16) {
        if (Math.abs(pixels[i] - pixels[0]) + Math.abs(pixels[i + 1] - pixels[1]) + Math.abs(pixels[i + 2] - pixels[2]) > 20) visible++;
      }
      nonBackgroundCounts.push(visible);
      const y = row * 430;
      context.drawImage(canvas, column * 400, y + 30);
      context.fillStyle = '#111'; context.font = '14px sans-serif';
      context.fillText(`${titles[column]} · view ${row + 1}`, column * 400 + 10, y + 19);
    }
    renderer.dispose();
    return { image: sheet.toDataURL().split(',')[1],
      nonBackgroundCounts, counts: fixtures.map(data => [data.vertexCount, data.edgeCount, data.faceCount]) };
  }, defaults);
  fs.writeFileSync('generated-artifacts/graham-stage-topology.png', Buffer.from(result.image, 'base64'));
  assert.deepEqual(result.counts, [[54, 108, 56], [30, 60, 32], [60, 150, 92]]);
  assert.deepEqual(errors, []);
  assert.ok(result.nonBackgroundCounts.every(count => count > 100), 'Every comparison view must actually contain rendered geometry.');
  console.log({ counts: result.counts, views: 2, errors });
} finally { await browser.close(); }
