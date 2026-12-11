import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { chromium } from 'playwright';

const source = fs.readFileSync('artifacts/awl-suite/src/pages/surface-editor/index.tsx', 'utf8');
const settings = vm.runInNewContext(`(${source.match(/const DEFAULT_SETTINGS: SurfaceRenderSettings = (\{[\s\S]*?\n\});/)[1]})`);
assert.equal(settings.material, 'solid');
assert.equal(settings.backgroundColor, '#eeeeee');
assert.equal(settings.meshColor, '#000000');
assert.equal(settings.polyhedronColorMode, 'adjacency');
assert.equal(settings.meshLineWidth, 5);
assert.equal(settings.toroidalWrap, false);
assert.ok(source.includes('material: hasTexture ? current.material : DEFAULT_SETTINGS.material'));
const browser = await chromium.launch({
  executablePath: '/repl/tools/bin/chromium',
  args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && !message.text().includes('websocket')) errors.push(message.text());
  });
  await page.route('**/__graham-overlay-check', route => route.fulfill({
    contentType: 'text/html', body: '<!doctype html><title>Graham Bell overlay check</title>',
  }));
  await page.goto('http://127.0.0.1:80/__graham-overlay-check');
  const result = await page.evaluate(async defaults => {
    const T = await import('/@id/three');
    const { SurfaceRenderer } = await import('/src/pages/surface-editor/SurfaceRenderer.ts');
    const { buildPolyhedronRenderData } = await import('/src/pages/surface-editor/polyhedronAdapter.ts');
    const settings = { ...defaults, geometryMode: 'polyhedron', polyhedronRecipe: 'aD',
      toroidalWrap: false, polyhedronColorMode: 'source', solidColor: '#ffffff',
      displayMode: 'overlay', meshLineWidth: 10, zoom: 5.5 };
    const r = new SurfaceRenderer(settings);
    const data = buildPolyhedronRenderData('aD');
    r.setPolyhedronData(data);
    const output = document.createElement('canvas');
    output.width = output.height = 512;
    const strip = document.createElement('canvas');
    strip.width = 1536; strip.height = 538;
    const ctx = strip.getContext('2d');
    ctx.fillStyle = '#eeeeee'; ctx.fillRect(0, 0, strip.width, strip.height);
    const draw = (index, label) => {
      r.renderTo(output, 512, 512, 0);
      ctx.drawImage(output, index * 512, 26);
      ctx.fillStyle = '#111'; ctx.font = '16px sans-serif';
      ctx.fillText(label, index * 512 + 12, 19);
      return output.getContext('2d').getImageData(0, 0, 512, 512).data;
    };
    r.configure(settings);
    r.material.polygonOffset = false;
    const before = draw(0, 'Before: faces clip line widths');
    r.configure(settings);
    const after = draw(1, 'After: overlay depth separation');
    const wire = r.solidRoot.getObjectByName('surface-wireframe');
    const camera = r.getActiveCamera();
    const widths = pixels => {
      const values = [];
      for (let offset = 0; offset < data.edgePositions.length; offset += 6) {
        const a = new T.Vector3(...data.edgePositions.slice(offset, offset + 3)).applyMatrix4(wire.matrixWorld).project(camera);
        const b = new T.Vector3(...data.edgePositions.slice(offset + 3, offset + 6)).applyMatrix4(wire.matrixWorld).project(camera);
        const x = (a.x + b.x + 2) * 128, y = (2 - a.y - b.y) * 128;
        const dx = b.x - a.x, dy = -(b.y - a.y), length = Math.hypot(dx, dy);
        const dark = t => {
          const px = Math.floor(x - dy / length * t), py = Math.floor(y + dx / length * t);
          if (px < 0 || px >= 512 || py < 0 || py >= 512) return false;
          const i = (py * 512 + px) * 4;
          return pixels[i + 3] > 200 && pixels[i] < 60 && pixels[i + 1] < 60 && pixels[i + 2] < 60;
        };
        if (!dark(0)) { values.push(0); continue; }
        let low = 0, high = 0;
        while (low > -14 && dark(low - .25)) low -= .25;
        while (high < 14 && dark(high + .25)) high += .25;
        values.push(high - low + .25);
      }
      return values;
    };
    const a = widths(before), b = widths(after);
    const visible = b.map((width, i) => ({ before: a[i], after: width })).filter(v => v.before > 1 && v.after > 1);
    r.configure({ ...settings, displayMode: 'mesh' });
    const meshA = draw(2, 'Mesh mode unchanged');
    const meshOffsetDisabled = !r.material.polygonOffset;
    r.configure(settings);
    r.configure({ ...settings, displayMode: 'mesh' });
    r.renderTo(output, 512, 512, 0);
    const meshB = output.getContext('2d').getImageData(0, 0, 512, 512).data;
    const meshUnchanged = meshA.every((value, index) => value === meshB[index]);
    const report = { visible, hiddenEdges: b.filter(v => v === 0).length,
      meshOffsetDisabled, meshUnchanged, depthTest: r.wireMaterial.depthTest,
      image: strip.toDataURL().split(',')[1] };
    r.dispose();
    return report;
  }, settings);
  fs.mkdirSync('generated-artifacts', { recursive: true });
  fs.writeFileSync('generated-artifacts/graham-overlay-comparison.png', Buffer.from(result.image, 'base64'));
  delete result.image;
  console.log(JSON.stringify(result));
  console.log('Browser errors:', errors);
  assert.deepEqual(errors, []);
  assert.ok(result.visible.length >= 8);
  assert.ok(Math.min(...result.visible.map(v => v.before)) < 7, 'fixture must reproduce clipped narrow lines');
  assert.ok(Math.min(...result.visible.map(v => v.after)) >= 8, 'overlay should retain full line widths');
  assert.ok(result.hiddenEdges > 5, 'rear edges should remain occluded');
  assert.ok(result.depthTest && result.meshOffsetDisabled && result.meshUnchanged);
  console.log('Overlay width, hidden-edge, Mesh-mode and default-setting checks passed.');
} finally {
  await browser.close();
}
