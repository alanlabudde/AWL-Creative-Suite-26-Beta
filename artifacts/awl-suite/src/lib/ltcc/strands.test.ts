import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildGrid } from '../conway-way/geometry';
import { defaultDrawingSettings } from '../conway-way/drawing/types';
import { graphToLtccMesh } from './bridge';
import { simplifyDrawingDocument } from './drawing-simplification';
import { preparePeriodicDrawing } from './periodicDrawing';
import { applyPipeline } from './operators';
import { StraightEngine } from './curveEngines';
import { buildSvgLayerGeometry, meshToSvg } from './svgExport';
import { placeStrands, strandsForMesh } from './strands';

const dense = (key: [number, number][], step = 3) => {
  const out: { x: number; y: number; time: number }[] = [];
  for (let i = 0; i < key.length - 1; i++) {
    const a = key[i], b = key[i + 1];
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let s = 0; s < n; s++) out.push({ x: a[0] + (b[0] - a[0]) * s / n, y: a[1] + (b[1] - a[1]) * s / n, time: out.length });
  }
  out.push({ x: key.at(-1)![0], y: key.at(-1)![1], time: out.length });
  return out;
};

// One stroke: a tail ray, around the body, back through the tip, and a second tail ray off the left edge.
const fish = { format: 'awl-drawing', version: 1, width: 600, height: 600, seed: 1, strokes: [{
  id: 'fish', source: 'pointer-master', color: '#ffcc00', opacity: 1, width: 2, seed: 1,
  points: dense([[60, 450], [200, 150], [420, 120], [300, 280], [120, 230], [-40, 130]]),
}, {
  // A closed triangle across the bottom edge, like the user's drawing, makes the mesh a torus.
  id: 'tri', source: 'pointer-master', color: '#ffffff', opacity: 1, width: 2, seed: 2,
  points: dense([[250, 540], [350, 540], [300, 660], [250, 540]]),
}] } as never;
const domain = { width: 600, height: 600 };

for (const setting of [0, 10]) {
  test(`fish tail open lines are kept and ride along with the body (setting ${setting})`, () => {
    const prepared = preparePeriodicDrawing(simplifyDrawingDocument(fish, setting).document,
      { ...defaultDrawingSettings, tolerance: 0 });
    const graph = buildGrid(prepared.packet);
    const input = graphToLtccMesh(graph, 0.33, { repair: true, torusDomain: domain });
    assert.ok(input.toroidalDomain, 'the seam-crossing triangle makes this a torus mesh');
    const strands = strandsForMesh(graph, input, true);
    // Both tail rays survive, and the one crossing the left edge is cut into two seam pieces.
    assert.equal(strands.length, 3);
    assert.ok(strands.every(strand => strand.attachFace !== undefined), 'every tail piece is attached to the body');
    const result = applyPipeline('a', { engine: StraightEngine, boundaryMode: 'toroidal', baseTension: 0.33, torusDomain: domain }, input);
    const placed = placeStrands(strands, input, result, result.toroidalDomain);
    assert.equal(placed.length, 3);
    const geometry = buildSvgLayerGeometry(result, StraightEngine, { torusDomain: result.toroidalDomain, strands: placed });
    const strandPaths = geometry.strokes.filter(stroke => stroke.id.startsWith('strand:'));
    assert.ok(strandPaths.length >= 3, 'every tail piece is drawn');
    for (const path of strandPaths) for (const value of path.d.match(/-?\d+(\.\d+)?/g)!.map(Number))
      assert.ok(Math.abs(value) <= 300 + 1e-6, 'tail drawing stays inside the torus tile');
  });
}

test('long simplified legs and seam crossings never become border-to-border lines', () => {
  // A gently wavy line most of the way across the frame, then across the right edge and back in.
  const wavy: [number, number][] = [];
  for (let x = 40; x <= 700; x += 20) wavy.push([x, 300 + Math.sin(x / 40) * 3]);
  const doc = { format: 'awl-drawing', version: 1, width: 600, height: 600, seed: 1, strokes: [{
    id: 'wave', source: 'pointer-master', color: '#fff', opacity: 1, width: 2, seed: 1,
    // Store it folded into the frame, as some recorders do.
    points: dense(wavy).map(point => ({ ...point, x: ((point.x % 600) + 600) % 600 })),
  }] } as never;
  for (const setting of [0, 10, 20]) {
    const simplified = simplifyDrawingDocument(doc, setting, { continuous: true });
    const prepared = preparePeriodicDrawing(simplified.document, { ...defaultDrawingSettings, tolerance: 0 });
    for (const segment of prepared.packet.segments) {
      if (segment.family === 'frame') continue;
      assert.ok(Math.abs(segment.a.x - segment.b.x) < 590 && Math.abs(segment.a.y - segment.b.y) < 590,
        `setting ${setting}: no segment spans the whole frame`);
    }
  }
});

test('wide border-crossing triangle never flips horizontally and wraps both strokes and fills', () => {
  // Matches the user screenshot: a triangle whose bottom leg spans 330px across the right seam
  // (410 -> 600/0 -> 140) and whose top leg spans 290px across the right seam (450 -> 600/0 -> 140).
  const doc = { format: 'awl-drawing', version: 1, width: 600, height: 600, seed: 1, strokes: [{
    id: 'wide-tri', source: 'pointer-master', color: '#ffffff', opacity: 1, width: 2, seed: 1, closed: true,
    points: dense([[450, 180], [410, 445], [740, 390], [450, 180]]),
  }] } as never;
  const simplified = simplifyDrawingDocument(doc, 13.6, { continuous: true });
  const prepared = preparePeriodicDrawing(simplified.document, { ...defaultDrawingSettings, tolerance: 0 });
  const graph = buildGrid(prepared.packet);
  const mesh = graphToLtccMesh(graph, 0.33, { repair: true, torusDomain: domain });
  assert.ok(mesh.toroidalDomain, 'wide border-crossing triangle forms a torus mesh');
  // No half-edge curve may cut across the interior between x=140 (-160) and x=410 (+110).
  for (const he of mesh.halfEdges.values()) {
    if (he.stroke === false) continue;
    const dx = Math.abs(he.curve.p1.x - he.curve.p0.x);
    assert.ok(dx < 300, `edge ${he.id} must not flip across the tile (dx=${dx})`);
    const minX = Math.min(he.curve.p0.x, he.curve.p1.x);
    const maxX = Math.max(he.curve.p0.x, he.curve.p1.x);
    assert.ok(!(minX < -100 && maxX > 50), `no edge bridges the empty middle of the tile (${minX}..${maxX})`);
  }
  // Assign a fill to every face and verify single-tile SVG geometry wraps the border-crossing fill
  // onto both sides of the tile (at least two tile-shifted copies overlapping [-300, 300]).
  for (const face of mesh.faces.values()) face.fill = { color: '#ff8800', opacity: 0.8 };
  const geometry = buildSvgLayerGeometry(mesh, StraightEngine, { torusDomain: mesh.toroidalDomain });
  assert.equal(geometry.negativeSpace, undefined, 'the torus complement is not faked with a renderer-only mask');
  const svg = meshToSvg(mesh, StraightEngine, { torusDomain: mesh.toroidalDomain });
  assert.doesNotMatch(svg, /ltcc-negative-space-mask|mask="url\(#ltcc-negative-space-mask\)"/);
  const countsByFace = new Map<number, number>();
  for (const f of geometry.faces) countsByFace.set(f.id, (countsByFace.get(f.id) ?? 0) + 1);
  assert.ok([...countsByFace.values()].some(count => count >= 2),
    'border-crossing fill emits wrapped copies for both sides of the tile');
});
