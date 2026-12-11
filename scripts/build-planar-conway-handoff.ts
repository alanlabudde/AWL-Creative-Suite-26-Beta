// Run: pnpm exec tsx --tsconfig artifacts/awl-suite/tsconfig.json scripts/build-planar-conway-handoff.ts
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { createPenroseRhombusPatch } from '../artifacts/awl-suite/src/penrose-geometry';
// @ts-expect-error Standalone host module exports plain JavaScript.
import { generateGridVertices } from '../artifacts/awl-suite/public/approximation-again-midi.mjs';

async function main() {
  const root = 'artifacts/awl-suite/';
  const output = 'generated-artifacts/conway-handoff';
  fs.mkdirSync(output, { recursive: true });
  const brief = fs.readFileSync('docs/graham-bell/planar-conway-gemini-brief.md', 'utf8');
  fs.writeFileSync(`${output}/Gemini-planar-Conway-brief.txt`, brief);
  fs.copyFileSync('docs/graham-bell/planar-conway-edge-color-addon.md', `${output}/Gemini-scaffold-edge-color-addon.txt`);
  const notes = [
    '# Source reference notes for the shared planar Conway brief',
    'Read Gemini-planar-Conway-brief.txt first. These are actual selected source excerpts and data samples, not a runnable replacement app.',
    'Full-file hashes identify the inspected source; line numbers are reference locations and can change later.',
    'No environment variables, credentials, browser saves or live user settings are included.',
  ];
  function quote(relative: string, from?: string, to?: string) {
    const path = root + relative;
    const full = fs.readFileSync(path, 'utf8');
    const start = from ? full.indexOf(from) : 0;
    const end = to ? full.indexOf(to, start + 1) : full.length;
    assert.ok(start >= 0 && end > start, `Missing source markers in ${path}`);
    const line = full.slice(0, start).split('\n').length;
    notes.push(`\n## ${path} — starting line ${line}`,
      `Full-file SHA-256: ${createHash('sha256').update(full).digest('hex')}`,
      '```text', full.slice(start, end).trimEnd(), '```');
  }
  quote('public/approximation-again.html', '        function readScaffoldParams()', '        function undirectedFamilyKey(');
  quote('public/approximation-again.html', '        async function buildPopularityGraph()', '        function edgeKey(');
  quote('public/approximation-again.html', '        function clipScaffoldGraphToViewport(', '        function hierarchyRoots(');
  quote('public/approximation-again.html', '        function buildHierarchySandwich(', '        function traceHierarchyFace(');
  quote('public/approximation-again.html', '        function secondaryScaffoldFamilies()', '        function renderSecondaryScaffoldOverlay(');
  quote('public/approximation-again.html', '        window.approximationAgainMidiHost = {', '    })();');
  quote('public/approximation-again-midi.mjs', 'export async function generateGridVertices(', 'export function nearestAllowedPitch(');
  quote('src/tiling-family.ts');
  quote('src/penrose-geometry.ts');
  quote('src/pages/contour-helper/contour-overlay.ts', 'export type ContourSourceFrame', 'export type ContourOverlay');
  quote('src/pages/surface-editor/sdf-workshop/types.ts', 'export interface WorkshopMesh', 'export interface SdfBlender');
  quote('src/pages/surface-editor/vendor/polyhedronisme/parser.js');
  quote('src/pages/surface-editor/vendor/polyhedronisme/LICENSE');
  notes.push('\n## Source color reference for the optional edge-color add-on',
    'These are current appearance rules, not new geometry operations. Keep the module independent of their DOM controls.');
  quote('public/approximation-again.html', '    const SCAFFOLD_FAMILY_PALETTE_VALUES = {', '    function onGridScaffoldWidthInput(');
  quote('public/approximation-again.html', '      vec3 scaffoldFamilyPaletteColor(', 'vec3 foldingScaffold(');
  quote('public/approximation-again.html', '        function scaffoldOverlayFamilyColor(', '        // ── Popularity graph');
  quote('public/approximation-again.html', '        function colorHierarchyFaces(', '        function coefficientOfVariation(');

  const config = {
    families: Array.from({ length: 5 }, (_, phaseIndex) => ({ angle: 2 * Math.PI * phaseIndex / 5, phaseIndex })),
    layers: [{ layer: 3, frequency: 1, betaPhase: 0 }],
    phase: .27, alpha: .19,
    bounds: { left: -9, right: 9, bottom: -9, top: 9 },
  };
  const intersections = await generateGridVertices(config);
  const tiles = createPenroseRhombusPatch(0);
  assert.equal(tiles.length, 61);
  assert.ok(tiles.every(tile => tile.vertices.length === 4 && tile.vertices.every(p => Number.isFinite(p.x) && Number.isFinite(p.y))));
  assert.ok(intersections.length > 0 && intersections.every((v: { bx: number; by: number; lineKeys: string[] }) =>
    Number.isFinite(v.bx) && Number.isFinite(v.by) && v.lineKeys.length >= 2));
  notes.push('\n## Actual-function data samples',
    'The n-fold configuration below is a small representative example, NOT live user settings.',
    'Penrose tiles are complete original quadrilateral loops. N-fold results are intersection vertices with line support, NOT an already-constructed face mesh.',
    'The omitted Penrose baked seed imports are not needed to read this complete small sample. Reuse the host seed data during integration; do not regenerate/replace it from guessed mathematics.',
    '```json', JSON.stringify({
      nFold: { function: 'generateGridVertices', config, vertices: intersections },
      penrose: { function: 'createPenroseRhombusPatch', level: 0, tileCount: tiles.length, tiles },
    }, null, 2), '```');
  fs.writeFileSync(`${output}/planar-conway-source-notes.txt`, notes.join('\n\n'));
  // Development-only ordinary download links, separate from the published app.
  const publicOutput = `${root}public/gemini-conway-handoff`;
  fs.mkdirSync(publicOutput, { recursive: true });
  for (const name of fs.readdirSync(output)) fs.copyFileSync(`${output}/${name}`, `${publicOutput}/${name}`);
  console.log(JSON.stringify({
    penroseTiles: tiles.length, nFoldVertices: intersections.length,
    files: fs.readdirSync(output).map(name => ({ name, bytes: fs.statSync(`${output}/${name}`).size })),
  }, null, 2));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
