import drawingTypes from '../../lib/conway-way/drawing/types.ts?raw';
import drawingDocument from '../../lib/conway-way/drawing/document.ts?raw';
import drawingPrepare from '../../lib/conway-way/drawing/prepare.ts?raw';
import drawingClient from '../../lib/conway-way/drawing/client.ts?raw';
import railroadDrawing from '../../lib/conway-way/drawing/railroad.ts?raw';
import ribbonDrawing from '../../lib/conway-way/drawing/ribbon.ts?raw';
import gridGeometry from '../../lib/conway-way/geometry.ts?raw';
import planarMesh from '../../lib/conway-way/planar-mesh.ts?raw';
import planarOperators from '../../lib/conway-way/planar-operators.ts?raw';
import planarCatalogue from '../../lib/conway-way/planar-catalogue.ts?raw';
import heisenbergExport from '../../lib/conway-way/heisenberg-export.ts?raw';
import conwayHistory from '../../lib/conway-way/useConwayHistory.ts?raw';
import heisenbergHost from '../../components/heisenberg-conway-export.tsx?raw';
import conwayPage from '../conway-way.tsx?raw';
import drawingControls from './drawingControls.ts?raw';
import torusDrawing from './torusDrawing.ts?raw';
import torusWrap from './torusWrap.ts?raw';
import torusDimensions from './torusDims.ts?raw';
import frameTopBar from './ui/FrameTopBar.tsx?raw';

const sourceFiles: Array<{ path: string; source: string }> = [
  { path: 'src/lib/conway-way/drawing/types.ts', source: drawingTypes },
  { path: 'src/lib/conway-way/drawing/document.ts', source: drawingDocument },
  { path: 'src/lib/conway-way/drawing/prepare.ts', source: drawingPrepare },
  { path: 'src/lib/conway-way/drawing/client.ts', source: drawingClient },
  { path: 'src/lib/conway-way/drawing/railroad.ts', source: railroadDrawing },
  { path: 'src/lib/conway-way/drawing/ribbon.ts', source: ribbonDrawing },
  { path: 'src/lib/conway-way/geometry.ts', source: gridGeometry },
  { path: 'src/lib/conway-way/planar-mesh.ts', source: planarMesh },
  { path: 'src/lib/conway-way/planar-operators.ts', source: planarOperators },
  { path: 'src/lib/conway-way/planar-catalogue.ts', source: planarCatalogue },
  { path: 'src/lib/conway-way/heisenberg-export.ts', source: heisenbergExport },
  { path: 'src/lib/conway-way/useConwayHistory.ts', source: conwayHistory },
  { path: 'src/components/heisenberg-conway-export.tsx', source: heisenbergHost },
  { path: 'src/pages/conway-way.tsx', source: conwayPage },
  { path: 'src/pages/app6/drawingControls.ts', source: drawingControls },
  { path: 'src/pages/app6/torusDrawing.ts', source: torusDrawing },
  { path: 'src/pages/app6/torusWrap.ts', source: torusWrap },
  { path: 'src/pages/app6/torusDims.ts', source: torusDimensions },
  { path: 'src/pages/app6/ui/FrameTopBar.tsx', source: frameTopBar },
];

export function buildConwaySourcePacket(): string {
  const sections = [
    '# Conway Way — Gemini source handoff',
    '',
    'Selected current source from the AWL Suite. No credentials or environment secrets are included, and nothing is sent to Gemini automatically.',
    '',
    '## Three current input paths',
    '- Approximation Again exports visible scaffold lines as a version-1 packet with frame dimensions and colored segments. It does not send explicit polygon loops; Conway Way intersects those lines and extracts bounded faces. The small excerpt below is from its inline exporter; the full HTML is intentionally omitted to keep this packet compact.',
    '- Heisenberg renderers provide visible projected polygon/path geometry. The shared adapter clips it to the frame and exports both boundary segments and explicit polygon loops, with source fill colors when available.',
    '- Chaotic Pendulums records vector strokes and prepares their working segments, seam metadata, and optional ribbon outline for Conway Way. This path still needs drawing/topology testing; do not treat its current output as proven correct.',
    '',
    '## Current packet contract',
    'GridPacket v1 stores a frame, colored line segments, and optional polygon coordinate loops/fills. It does not have stable vertex IDs, native curves, or explicit hole-parent relationships. For line-only inputs, Conway Way splits intersections and builds faces from the planar graph. Explicit polygon loops are available for Heisenberg. Frame edges are finite boundaries, not toroidal adjacency.',
    '',
    'Approximation Again packet excerpt:',
    '```js',
    "const packet = { format: 'conway-way-grid', version: 1, source: 'Approximation Again',",
    '  width: canvas.width, height: canvas.height, segments };',
    'const text = JSON.stringify(packet);',
    "sessionStorage.setItem('awl-conway-way-grid-v1', text);",
    '```',
    '',
    '## Important distinction',
    'The included code is the current Classic Conway Way and its adapters. LTCC (LaBudde Truchet Curvilinear Conway) is a proposed, separate engine; it is not implemented here. Do not describe proposed Bézier, biarc, Truchet-routing, or toroidal features as existing functionality.',
    '',
    '## Current constraints to preserve',
    '- Keep the existing Classic engine and current interface intact unless the user explicitly asks to replace them.',
    '- Current user-reported issues include excessive diagonal fans near crossings and questionable seam/concave-cell results. Analyze these as topology issues across operators, not as KIS-only issues.',
    '- Preserve source drawings, face/group identity, and undo/redo history.',
    '- Do not silently convert authoritative polygon input back into line-only geometry, or invent hole topology.',
    '- Do not add packages or send this packet to an external service automatically.',
    '',
    '## Request for Gemini',
    'Explain the three input paths and compare what topology each preserves. Identify what changes are needed for a shared richer geometry contract without pretending stable vertex IDs, curves, or explicit holes already exist. Keep any LTCC work separate from Classic, and propose focused tests before code changes. Treat included code as authoritative; treat prior ideas as proposals.',
    '',
    `## Included files (${sourceFiles.length})`,
    ...sourceFiles.map(file => `- ${file.path}`),
    '',
    ...sourceFiles.flatMap(file => [
      `## ${file.path}`,
      '',
      '```typescript',
      file.source.replace(/\s+$/, ''),
      '```',
      '',
    ]),
  ];
  return sections.join('\n');
}
