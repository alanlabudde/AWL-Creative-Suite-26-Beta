import pendulumPage from '../app-6.tsx?raw';
import drawModePanel from './panels/DrawModePanel.tsx?raw';
import gravityPenPanel from './panels/GravityPenPanel.tsx?raw';
import pendulumPanel from './panels/PendulumPanel.tsx?raw';
import gravityPen from './useGravityPen.ts?raw';
import pendulumPhysics from './pendulumPhysics.ts?raw';
import appTypes from './types.ts?raw';
import drawingControls from './drawingControls.ts?raw';
import drawingControlsTests from './drawingControls.test.ts?raw';
import liveSimplification from './liveSimplificationCanvas.ts?raw';
import liveSimplificationTests from './liveSimplificationCanvas.test.ts?raw';
import endpointJoining from './endpointJoining.ts?raw';
import endpointJoiningTests from './endpointJoining.test.ts?raw';
import torusDrawing from './torusDrawing.ts?raw';
import torusWrap from './torusWrap.ts?raw';
import torusDimensions from './torusDims.ts?raw';
import drawingTypes from '../../lib/conway-way/drawing/types.ts?raw';
import drawingDocument from '../../lib/conway-way/drawing/document.ts?raw';
import drawingPrepare from '../../lib/conway-way/drawing/prepare.ts?raw';
import drawingClient from '../../lib/conway-way/drawing/client.ts?raw';
import simplification from '../../lib/ltcc/drawing-simplification.ts?raw';
import simplificationClient from '../../lib/ltcc/drawing-simplification-client.ts?raw';
import simplificationWorker from '../../lib/ltcc/drawing-simplification.worker.ts?raw';
import simplificationMessages from '../../lib/ltcc/simplification-messages.ts?raw';
import simplificationTests from '../../lib/ltcc/drawing-simplification.test.ts?raw';
import periodicDrawing from '../../lib/ltcc/periodicDrawing.ts?raw';
import periodicDrawingTests from '../../lib/ltcc/periodicDrawing.test.ts?raw';
import ltccBridge from '../../lib/ltcc/bridge.ts?raw';
import ltccTorus from '../../lib/ltcc/torus.ts?raw';
import ltccOperators from '../../lib/ltcc/operators.ts?raw';
import ltccTypes from '../../lib/ltcc/types.ts?raw';
import ltccWorkbench from '../../lib/ltcc/useLtccWorkbench.ts?raw';

const sourceFiles: Array<{ path: string; source: string }> = [
  { path: 'src/pages/app-6.tsx', source: pendulumPage },
  { path: 'src/pages/app6/panels/DrawModePanel.tsx', source: drawModePanel },
  { path: 'src/pages/app6/panels/GravityPenPanel.tsx', source: gravityPenPanel },
  { path: 'src/pages/app6/panels/PendulumPanel.tsx', source: pendulumPanel },
  { path: 'src/pages/app6/useGravityPen.ts', source: gravityPen },
  { path: 'src/pages/app6/pendulumPhysics.ts', source: pendulumPhysics },
  { path: 'src/pages/app6/types.ts', source: appTypes },
  { path: 'src/pages/app6/drawingControls.ts', source: drawingControls },
  { path: 'src/pages/app6/drawingControls.test.ts', source: drawingControlsTests },
  { path: 'src/pages/app6/liveSimplificationCanvas.ts', source: liveSimplification },
  { path: 'src/pages/app6/liveSimplificationCanvas.test.ts', source: liveSimplificationTests },
  { path: 'src/pages/app6/endpointJoining.ts', source: endpointJoining },
  { path: 'src/pages/app6/endpointJoining.test.ts', source: endpointJoiningTests },
  { path: 'src/pages/app6/torusDrawing.ts', source: torusDrawing },
  { path: 'src/pages/app6/torusWrap.ts', source: torusWrap },
  { path: 'src/pages/app6/torusDims.ts', source: torusDimensions },
  { path: 'src/lib/conway-way/drawing/types.ts (shared drawing data only)', source: drawingTypes },
  { path: 'src/lib/conway-way/drawing/document.ts (shared recorder only)', source: drawingDocument },
  { path: 'src/lib/conway-way/drawing/prepare.ts (shared export preparation only)', source: drawingPrepare },
  { path: 'src/lib/conway-way/drawing/client.ts (shared worker client only)', source: drawingClient },
  { path: 'src/lib/ltcc/drawing-simplification.ts', source: simplification },
  { path: 'src/lib/ltcc/drawing-simplification-client.ts', source: simplificationClient },
  { path: 'src/lib/ltcc/drawing-simplification.worker.ts', source: simplificationWorker },
  { path: 'src/lib/ltcc/simplification-messages.ts', source: simplificationMessages },
  { path: 'src/lib/ltcc/drawing-simplification.test.ts', source: simplificationTests },
  { path: 'src/lib/ltcc/periodicDrawing.ts', source: periodicDrawing },
  { path: 'src/lib/ltcc/periodicDrawing.test.ts', source: periodicDrawingTests },
  { path: 'src/lib/ltcc/bridge.ts', source: ltccBridge },
  { path: 'src/lib/ltcc/torus.ts', source: ltccTorus },
  { path: 'src/lib/ltcc/operators.ts', source: ltccOperators },
  { path: 'src/lib/ltcc/types.ts', source: ltccTypes },
  { path: 'src/lib/ltcc/useLtccWorkbench.ts', source: ltccWorkbench },
];

export function buildLtccSourcePacket(): string {
  return [
    '# Shit Box LTCC — Chaotic Pendulums to LTCC source handoff',
    '',
    'This packet contains current project source code and a focused issue brief. It does not contain the user drawing, credentials, or environment secrets. Nothing is sent to Gemini automatically.',
    '',
    '## Scope and guardrails',
    '- Analyze the current Chaotic Pendulums to LTCC path only.',
    '- Keep Classic Conway and all unrelated apps and behavior untouched.',
    '- The four shared drawing files below are recorder/export plumbing used by Chaotic Pendulums; they are not authorization to change the Classic Conway engine.',
    '- The user wants vector paths to remain authoritative. Do not replace them with a raster-only workaround.',
    '- Analyze first and explain the failure path and smallest safe correction before proposing code edits.',
    '',
    '## Observed failure from the user screenshots',
    '- Chaotic Pendulums shows the Live line simplification slider at 1000%, but the user reports that moving it does not show the expected live simplified line while drawing.',
    '- The LTCC Source view reports 1,831 source points and 30 retained points. Its status also shows a Chaotic Pendulums simplification value of 1000%, while the LTCC slider is at 810%.',
    '- The LTCC view contains long straight segments, including horizontal and vertical-looking spans. Moving simplification back toward the original should restore detail, but the user reports missing points and incomplete restoration.',
    '- Treat these as user-observed symptoms, not as proof that the current code has the intended behavior.',
    '',
    '## Phase 1 priority: make the sliders reversible first',
    '- This is a concrete implementation brief, not only a request for background information. The immediate goal is to make the live simplification slider and LTCC simplification slider reliable before extending the drawing system.',
    '- Keep the unsimplified vector samples as an immutable master on the recorded/transferred stroke. Every slider update must derive from that master, never from the previous simplified result.',
    '- At the slider minimum/off position, restore the complete master point set with zero dropped intermediate samples. Repeated sweeps up and down must not compound point loss.',
    '- Redraw the active stroke and completed preview from the latest master whenever pointer samples or slider tolerance changes. Cancel stale worker jobs so an older result cannot replace a newer slider position.',
    '- Trace and explain the mapping between the Chaotic Pendulums setting and the LTCC setting. They may be two sequential stages; do not force their percentages to match unless the actual data flow establishes that they are one shared setting.',
    '- Add regression tests for a curved stroke simplified strongly and restored to full detail, plus repeated slider sweeps that always derive from the same master.',
    '- Phase 1 guardrails from the user-provided brief: do not edit src/pages/app-6.tsx, do not edit src/lib/conway-way/ engine logic, do not change endpoint joining in this phase, and do not add packages.',
    '- If the required live behavior cannot be completed without editing app-6.tsx or shared code under src/lib/conway-way/, identify that blocker before widening scope. Keep vector centerlines authoritative; do not use a raster-only workaround.',
    '',
    '## Future scope included for context, not Phase 1 implementation',
    '- Once Phase 1 works, the user wants line width and other stroke style to follow vector paths, including updates to existing strokes, variable-width behavior, undo/redo, and export.',
    '- The user also wants one vector workflow for hand-drawn, pendulum, gravity, Sun, and Moon lines, followed by proximity joining and loop closure across torus boundaries.',
    '- Endpoint joining and torus fill/topology issues are deliberately outside Phase 1. Keep the related code in view for later work, but do not modify it under this brief.',
    '- Preserve fills, negative spaces, stroke identity/style, and existing undo/redo behavior.',
    '',
    '## Handoff instruction',
    '- The user asked for synopsis and discussion of this brief. Do not begin implementation or make GitHub changes from this packet alone. Explain feasibility and any guardrail blocker first; wait for the user to explicitly authorize the Phase 1 code work.',
    '',
    '## Questions for the review',
    '- Map the actual Phase 1 data flow from pointer samples through the live canvas, simplification worker, DrawingRecorder, and LTCC source preview.',
    '- Identify exactly where full-resolution points, stroke width, simplification settings, or torus seam continuity are lost or not reapplied.',
    '- Explain why lowering the LTCC slider does not restore all source detail and whether the current 30-point value is derived repeatedly from a reduced path.',
    '- Distinguish real path segments from seam/frame artifacts and identify how the 1,831-point master should remain available after export.',
    '- Recommend the smallest Phase 1 implementation and tests for restoration from the master. Separately list deferred tests for line width, open/closed paths, figure-eights, and boundary crossings.',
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
  ].join('\n');
}
