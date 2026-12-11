import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildGrid } from '../conway-way/geometry';
import { defaultDrawingSettings, type DrawingDocument } from '../conway-way/drawing/types';
import { preparePeriodicDrawing } from './periodicDrawing';
import { graphToLtccMesh } from './bridge';
import { applyPipeline } from './operators';
import { StraightEngine } from './curveEngines';
import { buildSvgLayerGeometry } from './svgExport';
import { simplifyDrawingDocument } from './drawing-simplification';

function circlePoints(cx: number, cy: number, r: number, steps = 48) {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = (2 * Math.PI * i) / steps;
    return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r };
  });
}

test('seam-crossing and interior loops preserve distinct faces with zero tile-spanning chords', () => {
  const doc: DrawingDocument = {
    format: 'awl-drawing',
    version: 1,
    width: 600,
    height: 600,
    seed: 1,
    strokes: [
      { id: 'c1', source: 'live-pointer-master', color: '#ffffff', opacity: 1, width: 2, seed: 1, closed: true, points: circlePoints(300, 300, 90) },
      { id: 'c2', source: 'live-pointer-master', color: '#ffffff', opacity: 1, width: 2, seed: 2, closed: true, points: circlePoints(590, 260, 75) },
    ],
  };

  const simplified = simplifyDrawingDocument(doc, 10, { continuous: true });
  const prepared = preparePeriodicDrawing(simplified.document, { ...defaultDrawingSettings, tolerance: 0 });
  const graph = buildGrid(prepared.packet);
  assert.ok(graph.faces.length >= 2, `expected at least 2 faces, got ${graph.faces.length}`);

  const domain = { width: 600, height: 600 };
  const mesh = graphToLtccMesh(graph, 0.33, { repair: true, torusDomain: domain });
  assert.ok(mesh.faces.size >= 2, `LTCC collapsed faces to ${mesh.faces.size}`);

  for (const he of mesh.halfEdges.values()) {
    const dx = Math.abs(he.curve.p1.x - he.curve.p0.x);
    const dy = Math.abs(he.curve.p1.y - he.curve.p0.y);
    assert.ok(dx < 300 && dy < 300, `tile-spanning edge detected: dx=${dx}, dy=${dy}`);
  }

  const ctx = { engine: StraightEngine, boundaryMode: 'toroidal' as const, baseTension: 0.33, torusDomain: domain };
  for (const op of ['a', 'k']) {
    const out = applyPipeline(op, ctx, mesh);
    assert.ok(out.faces.size > 0, `operator ${op} produced no faces`);
    const svg = buildSvgLayerGeometry(out, StraightEngine, { torusDomain: domain });
    assert.ok(svg.strokes.length > 0);
  }
});

test('open S-curve stays open by default and does not silently close into a face', () => {
  const doc: DrawingDocument = {
    format: 'awl-drawing',
    version: 1,
    width: 600,
    height: 600,
    seed: 1,
    strokes: [{
      id: 's-curve',
      source: 'live-pointer-master',
      color: '#ffffff',
      opacity: 1,
      width: 2,
      seed: 1,
      points: [
        { x: 100, y: 120 }, { x: 250, y: 100 }, { x: 350, y: 260 },
        { x: 200, y: 380 }, { x: 420, y: 460 },
      ],
    }],
  };
  assert.equal(defaultDrawingSettings.sealNearbyEndpoints, false);
  const prepared = preparePeriodicDrawing(doc, defaultDrawingSettings);
  const graph = buildGrid(prepared.packet);
  assert.equal(graph.faces.length, 0);
});

test('nested torus loops preserve faces without synthetic negative-space cuts', () => {
  const doc: DrawingDocument = {
    format: 'awl-drawing',
    version: 1,
    width: 600,
    height: 600,
    seed: 1,
    strokes: [
      { id: 'outer-box', source: 'live-pointer-master', color: '#ffffff', opacity: 1, width: 3, seed: 1, closed: true, points: [
        { x: 60, y: 60 }, { x: 540, y: 60 }, { x: 540, y: 540 }, { x: 60, y: 540 }, { x: 60, y: 60 },
      ] },
      { id: 'inner-loop', source: 'live-pointer-master', color: '#38bdf8', opacity: 1, width: 3, seed: 2, closed: true, points: circlePoints(300, 300, 70) },
    ],
  };

  // Sweep simplification from 0% -> 1000% -> 0% from the same master
  const sZeroA = simplifyDrawingDocument(doc, 0, { continuous: true });
  const sMax = simplifyDrawingDocument(doc, 20, { continuous: true });
  const sZeroB = simplifyDrawingDocument(doc, 0, { continuous: true });
  assert.equal(sZeroA.workingPoints, sZeroB.workingPoints);
  assert.ok(sMax.workingPoints < sZeroA.workingPoints);

  const prepared = preparePeriodicDrawing(sZeroA.document, { ...defaultDrawingSettings, tolerance: 0 });
  const graph = buildGrid(prepared.packet);
  const domain = { width: 600, height: 600 };
  const mesh = graphToLtccMesh(graph, 0.33, { repair: true, torusDomain: domain });

  assert.ok(mesh.faces.size >= 2, `expected separate loop faces, got ${mesh.faces.size}`);
  assert.equal(mesh.toroidalDiagnostics?.unpairedSeamEdges, 0,
    'the periodic arrangement keeps opposite seam edges paired');
  assert.equal(graph.edges.some(edge => edge.family === 'negative-space-cut'), false,
    'the periodic source graph contains no synthetic negative-space cuts');

  // SVG geometry has no fake negativeSpace mask.
  const svgGeom = buildSvgLayerGeometry(mesh, StraightEngine, { torusDomain: domain });
  assert.equal(svgGeom.negativeSpace, undefined);
});
