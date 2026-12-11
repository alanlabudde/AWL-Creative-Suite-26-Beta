/** Explicit public source snapshots only: no environment inspection or user-save export. */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = realpathSync(fileURLToPath(new URL('../', import.meta.url)));
const app = 'artifacts/awl-suite';
const editor = `${app}/src/pages/surface-editor`;
const out = join(root, app, 'public/graham-bell-source-packets');
const generatedAt = new Date().toISOString();
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const vendor = `${editor}/vendor/polyhedronisme`;
const vendorFiles = readdirSync(join(root, vendor)).filter(name => (
  name.endsWith('.js') || name.endsWith('.md') || /^LICENSE/.test(name)
)).map(name => `${vendor}/${name}`);
const packets = [
  {
    name: 'Graham-Bell-Geometry-and-Conway.txt', title: 'Geometry and Conway',
    purpose: 'Review original polygon topology, Library/Stage conversions, and Conway input. The existing MIT operator license is included.',
    paths: [
      `${editor}/polyhedronAdapter.ts`, `${editor}/polyhedronLibrary.ts`, `${editor}/faceColorGroups.ts`,
      `${editor}/space-filling.ts`, `${app}/src/space-filling-solids.ts`,
      ...['types.ts', 'libraryStage.ts', 'stageAdapter.ts', 'stageTopology.ts', 'objectSetStore.ts', 'objectRecipe.ts',
        'studioBackup.ts', 'conwayCruncher.ts'].map(name => `${editor}/sdf-workshop/${name}`),
      ...vendorFiles,
    ],
  },
  {
    name: 'Graham-Bell-Rendering-and-Coloring.txt', title: 'Rendering and coloring',
    purpose: 'Review the host operation handlers, drawing triangles, normals, face coloring, and outlines. Color grouping is not the same as correct operator topology.',
    paths: [
      ...['index.tsx', 'SurfaceRenderer.ts', 'SurfaceEditorControls.tsx', 'PolyhedronControls.tsx',
        'polyhedron-palette.ts', 'faceColorGroups.ts', 'wireOverlayDepth.ts', 'surfaceMath.ts',
        'tileCompositor.ts', 'sceneVolume.ts', 'SourceDownloads.tsx', 'ConwayColorLegend.tsx'].map(name => `${editor}/${name}`),
      `${editor}/packing/transparentSort.ts`,
    ],
  },
  {
    name: 'Graham-Bell-Brief-and-Reproduction.txt', title: 'Brief and reproduction',
    purpose: 'READ THIS FIRST. Confirmed lumpiness diagnosis, measured reproduction, proposed review scope, shared Conway-to-lattice discussion, and related tests.',
    paths: [
      'docs/graham-bell/gemini-handoff.md',
      'docs/graham-bell/planar-conway-annotated-reference.md', 'docs/graham-bell/planar-conway-review.md',
      'scripts/reproduce-graham-stage-ambo.ts',
      'scripts/check-graham-face-shading.mjs', 'scripts/check-graham-stage-topology.mjs',
      'scripts/check-graham-palette.mjs',
      'scripts/build-graham-bell-source-packets.mjs',
      `${editor}/faceColorGroups.test.ts`, `${editor}/wireOverlayDepth.test.ts`,
      `${editor}/paletteColorPipeline.test.tsx`,
      `${editor}/sdf-workshop/objectSetStore.test.ts`, `${editor}/sdf-workshop/engine.test.ts`,
      `${editor}/sdf-workshop/stageTopology.test.ts`,
      `${app}/package.json`, `${app}/tsconfig.json`, `${app}/vite.config.ts`,
    ],
  },
];

mkdirSync(out, { recursive: true });
const manifest = { generatedAt, product: 'Graham Bell', packets: [] };
for (const packet of packets) {
  const companions = packets.filter(other => other !== packet).map(other => other.name);
  const chunks = [
    `GRAHAM BELL — SOURCE SNAPSHOT\nPacket: ${packet.name}\nGenerated: ${generatedAt}\n`,
    `Purpose: ${packet.purpose}\nCompanion packets: ${companions.join(', ')}\n`,
    'Start with Graham-Bell-Brief-and-Reproduction.txt. These three files belong together.\n',
    'Scope: focused code-review snapshots, not a standalone application or a live export of user data.\n',
    'No secrets, environment files, databases, browser saves, installed dependencies, or unrelated apps are included.\n',
    'STATUS: the polygon-preservation repair and regression checks are included. The brief also explains the historical defect.\n',
    'Rerun the reproduction and topology tests to assess later revisions; color tests alone do not verify polygon topology.\n\n',
  ];
  const sources = [];
  for (const path of [...new Set(packet.paths)]) {
    const resolved = realpathSync(join(root, path));
    const local = relative(root, resolved);
    if (local.startsWith('..') || /(^|[/\\])(?:\.env(?:\.[^/\\]*)?|node_modules|\.git|\.agents)([/\\]|$)/.test(local)) {
      throw new Error(`Source path is outside the public allowlist: ${path}`);
    }
    const bytes = readFileSync(resolved);
    const content = bytes.toString('utf8');
    if (bytes.includes(0) || /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|gh[pousr]_[A-Za-z0-9]{30,}/.test(content)) {
      throw new Error(`Refusing to snapshot binary or credential-shaped content: ${path}`);
    }
    const sha256 = hash(bytes);
    sources.push({ path, bytes: bytes.length, sha256 });
    chunks.push(`\n${'='.repeat(80)}\nBEGIN FILE: ${path}\nBytes: ${bytes.length}\nSHA-256: ${sha256}\n${'='.repeat(80)}\n`,
      content, `\nEND FILE: ${path}\n`);
  }
  chunks.push(`\nEND PACKET: ${packet.name}\nCompanions: ${companions.join(', ')}\n`);
  const bytes = Buffer.from(chunks.join(''), 'utf8');
  writeFileSync(join(out, packet.name), bytes);
  manifest.packets.push({
    name: packet.name, title: packet.title, bytes: bytes.length, sha256: hash(bytes), sourceFiles: sources,
  });
}
writeFileSync(join(out, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Graham Bell source packets: ${manifest.packets.map(packet => `${packet.title}: ${Math.ceil(packet.bytes / 1024)} KB`).join('; ')}`);
