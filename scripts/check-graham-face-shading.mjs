import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const source = fs.readFileSync('artifacts/awl-suite/src/pages/surface-editor/index.tsx', 'utf8');
const defaults = vm.runInNewContext(`(${source.match(/const DEFAULT_SETTINGS: SurfaceRenderSettings = (\{[\s\S]*?\n\});/)[1]})`);
const browser = await chromium.launch({
  executablePath: '/repl/tools/bin/chromium', args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/__graham-face-check', route => route.fulfill({
    contentType: 'text/html', body: '<!doctype html><title>Face shading comparison</title>',
  }));
  await page.goto('http://127.0.0.1:80/__graham-face-check');
  const result = await page.evaluate(async defaults => {
    const T = await import('/@id/three');
    const { SurfaceRenderer } = await import('/src/pages/surface-editor/SurfaceRenderer.ts');
    const { buildPolyhedronRenderData } = await import('/src/pages/surface-editor/polyhedronAdapter.ts');
    const { currentStageMesh } = await import('/src/pages/surface-editor/sdf-workshop/libraryStage.ts');
    const { workshopMeshToRenderData } = await import('/src/pages/surface-editor/sdf-workshop/stageAdapter.ts');
    const settings = { ...defaults, geometryMode: 'polyhedron', polyhedronRecipe: 'D',
      toroidalWrap: true, zoom: 1.7, displayMode: 'overlay' };
    const r = new SurfaceRenderer(settings), original = buildPolyhedronRenderData('D');
    const data = workshopMeshToRenderData(currentStageMesh(original, [1, 1, 1]), 'D');
    r.setPolyhedronData(data);
    const output = document.createElement('canvas'), strip = document.createElement('canvas');
    strip.width = 1536; strip.height = 538;
    const ctx = strip.getContext('2d');
    ctx.fillStyle = '#eeeeee'; ctx.fillRect(0, 0, 1536, 538);
    const draw = (index, label) => {
      r.renderTo(output, 512, 512, 0);
      ctx.drawImage(output, index * 512, 26);
      ctx.fillStyle = '#111'; ctx.font = '16px sans-serif'; ctx.fillText(label, index * 512 + 8, 19);
    };
    // Reproduce the old loss of polygon identities without changing geometry.
    const lost = workshopMeshToRenderData({ ...currentStageMesh(original, [1, 1, 1]),
      topology: undefined, faceColorGroups: undefined }, 'D');
    r.setPolyhedronData({ ...lost, faceColorGroups: Uint32Array.from({ length: lost.faceCount }, (_, i) => i) });
    draw(0, 'Before: triangles colored as faces');
    r.setPolyhedronData(data);
    draw(1, 'Fixed: Adjacent colors whole pentagons');
    const lit = r.material;
    const geometry = r.surfaceGeometry, normals = geometry.getAttribute('normal'), colors = geometry.getAttribute('color');
    const first = new Map();
    let maxNormalDifference = 0, differentColors = 0;
    for (let i = 0; i < normals.count; i++) {
      const face = original.fillFaceIndices[i];
      if (!first.has(face)) first.set(face, i);
      const j = first.get(face);
      maxNormalDifference = Math.max(maxNormalDifference, Math.hypot(
        normals.getX(i) - normals.getX(j), normals.getY(i) - normals.getY(j), normals.getZ(i) - normals.getZ(j)));
      if (colors.getX(i) !== colors.getX(j) || colors.getY(i) !== colors.getY(j) || colors.getZ(i) !== colors.getZ(j)) differentColors++;
    }
    const switches = [];
    for (const mode of ['source', 'conway', 'size', 'adjacency']) {
      r.configure({ ...settings, polyhedronColorMode: mode });
      r.renderTo(output, 512, 512, 0);
      const attribute = r.surfaceGeometry.getAttribute('color'), seen = new Map();
      let mismatches = 0;
      if (attribute) for (let i = 0; i < attribute.count; i++) {
        const face = original.fillFaceIndices[i], rgb = [attribute.getX(i), attribute.getY(i), attribute.getZ(i)].join(',');
        if (seen.has(face) && seen.get(face) !== rgb) mismatches++;
        seen.set(face, rgb);
      }
      switches.push({ mode, mismatches, colors: new Set(seen.values()).size,
        vertexColors: r.material.vertexColors, hasColorAttribute: Boolean(attribute) });
    }
    r.configure({ ...settings, polyhedronColorMode: 'size' });
    draw(2, 'Fixed: Face size uses pentagon areas');
    const report = { originalFaces: original.faceCount, stageFaces: data.faceCount,
      maxNormalDifference, differentColors, materialHasMap: Boolean(lit.map), switches,
      image: strip.toDataURL().split(',')[1] };
    r.dispose();
    return report;
  }, defaults);
  fs.mkdirSync('generated-artifacts', { recursive: true });
  fs.writeFileSync('generated-artifacts/graham-face-shading.png', Buffer.from(result.image, 'base64'));
  delete result.image;
  console.log({ ...result, errors });
  assert.deepEqual(errors, []);
  assert.equal(result.differentColors, 0);
  assert.ok(result.switches.every(mode => mode.mismatches === 0));
  assert.equal(result.switches.find(mode => mode.mode === 'size').colors, 1);
  assert.ok(result.switches.find(mode => mode.mode === 'adjacency').colors > 1);
  assert.equal(result.switches.find(mode => mode.mode === 'source').hasColorAttribute, false);
} finally { await browser.close(); }
