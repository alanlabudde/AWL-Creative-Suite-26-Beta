import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildGrid } from '../conway-way/geometry';
import { defaultDrawingSettings, type DrawingDocument } from '../conway-way/drawing/types';
import { graphToLtccMesh } from './bridge';
import { StraightEngine } from './curveEngines';
import { applyPipeline } from './operators';
import { preparePeriodicDrawing } from './periodicDrawing';
import { colorizeLtccMesh } from './palettes';

const seamDrawing: DrawingDocument = {
  format: 'awl-drawing', version: 1, width: 100, height: 100, seed: 1,
  strokes: [{
    id: 'cross-seam-loop', source: 'manual',
    points: [
      { x: 80, y: 20 }, { x: 120, y: 20 },
      { x: 120, y: 80 }, { x: 80, y: 80 },
    ],
    color: '#ffffff', opacity: 1, width: 2, closed: true, seed: 1,
  }],
};

test('LTCC prepares a full-size periodic center tile before pairing its seam edges', () => {
  const prepared = preparePeriodicDrawing(seamDrawing, defaultDrawingSettings);
  const graph = buildGrid(prepared.packet);
  assert.equal(prepared.packet.width, 100);
  assert.equal(prepared.packet.height, 100);
  assert.ok(graph.faces.length >= 2, 'the loop fragments on opposite sides remain fillable');
  assert.ok(prepared.packet.drawing?.seams.length, 'the source seam crossings remain recorded');

  const domain = { width: 100, height: 100 };
  const mesh = graphToLtccMesh(graph, 0.33, { repair: true, torusDomain: domain });
  assert.deepEqual(mesh.toroidalDomain, domain);
  assert.equal(mesh.toroidalDiagnostics?.unpairedSeamEdges, 0);
  const seamFaces = [...mesh.faces.values()].filter(face => face.seamGroupId !== undefined);
  assert.equal(seamFaces.length, 2,
    'the seam-crossing loop is retained as two linked fill fragments; the border is not part of the drawing');
  for (const segment of prepared.packet.segments) {
    for (const point of [segment.a, segment.b]) {
      assert.ok(point.x >= -1e-7 && point.x <= domain.width + 1e-7);
      assert.ok(point.y >= -1e-7 && point.y <= domain.height + 1e-7);
    }
  }
});

test('LTCC keeps the source HDTV tile dimensions in its periodic center preview', () => {
  const hdtv: DrawingDocument = {
    ...seamDrawing,
    width: 160, height: 90,
    strokes: [{
      ...seamDrawing.strokes[0],
      points: [{ x: 130, y: 15 }, { x: 170, y: 15 }, { x: 170, y: 75 }, { x: 130, y: 75 }],
    }],
  };
  const prepared = preparePeriodicDrawing(hdtv, defaultDrawingSettings);
  assert.equal(prepared.packet.width, 160);
  assert.equal(prepared.packet.height, 90);
  const mesh = graphToLtccMesh(buildGrid(prepared.packet), 0.33, {
    repair: true, torusDomain: { width: 160, height: 90 },
  });
  assert.deepEqual(mesh.toroidalDomain, { width: 160, height: 90 });
  assert.equal(mesh.toroidalDiagnostics?.unpairedSeamEdges, 0);
  for (const segment of prepared.packet.segments) {
    for (const point of [segment.a, segment.b]) {
      assert.ok(point.x >= -1e-7 && point.x <= 160 + 1e-7);
      assert.ok(point.y >= -1e-7 && point.y <= 90 + 1e-7);
    }
  }
});

test('LTCC operators keep the periodic center-tile seam edges hidden', () => {
  const prepared = preparePeriodicDrawing(seamDrawing, defaultDrawingSettings);
  const graph = buildGrid(prepared.packet);
  const input = graphToLtccMesh(graph, 0.33, {
    repair: true, torusDomain: { width: 100, height: 100 },
  });
  const result = applyPipeline('ad', {
    engine: StraightEngine,
    boundaryMode: 'toroidal',
    baseTension: 0.33,
    torusDomain: { width: 100, height: 100 },
  }, input);

  assert.ok(result.faces.size > 0);
  assert.deepEqual(result.toroidalDomain, { width: 100, height: 100 });
  assert.ok(![...result.halfEdges.values()].some(edge =>
    edge.stroke !== false && (edge.color === '#94a3b8' || edge.sourceColors?.includes('#94a3b8'))),
  'synthetic tile-frame color does not leak into visible transformed lines');
});

test('three nested hand-drawn contours crossing a corner keep separate fill identities', () => {
  const circles: DrawingDocument = {
    format: 'awl-drawing', version: 1, width: 100, height: 100, seed: 7,
    strokes: [15, 27, 39].map((radius, index) => ({
      id: `corner-ring-${index + 1}`,
      source: 'manual',
      color: ['#f00', '#0f0', '#00f'][index],
      width: 2,
      opacity: 1,
      seed: index + 1,
      closed: true,
      points: Array.from({ length: 48 }, (_, point) => {
        const angle = point / 48 * Math.PI * 2;
        return { x: 5 + radius * Math.cos(angle), y: 5 + radius * Math.sin(angle) };
      }),
    })),
  };
  const prepared = preparePeriodicDrawing(circles, { ...defaultDrawingSettings, tolerance: 0 });
  const domain = { width: 100, height: 100 };
  const input = graphToLtccMesh(buildGrid(prepared.packet), 0.33, {
    repair: true, torusDomain: domain,
  });
  const sourceGroups = new Set([...input.faces.values()]
    .map(face => face.seamGroupId).filter((id): id is number => id !== undefined));
  assert.equal(sourceGroups.size, 4,
    'three nested loops and the outside negative space keep separate periodic region identities');
  assert.equal(input.toroidalDiagnostics?.unpairedSeamEdges, 0);

  const result = applyPipeline('a', {
    engine: StraightEngine, boundaryMode: 'toroidal', baseTension: 0.33, torusDomain: domain,
  }, input);
  const resultGroups = new Set([...result.faces.values()]
    .map(face => face.seamGroupId).filter((id): id is number => id !== undefined));
  assert.deepEqual(resultGroups, sourceGroups, 'the transform preserves all three seam-linked region identities');

  const colored = colorizeLtccMesh(result, {
    mode: 'palette', paletteId: 'black-white', color: '#ffffff',
    assignment: 'adjacent', seed: 12, opacity: 1,
  });
  for (const group of resultGroups) {
    const colors = new Set([...result.faces.values()]
      .filter(face => face.seamGroupId === group)
      .map(face => colored.faces.get(face.id)?.fill?.color));
    assert.equal(colors.size, 1, `all fragments of region ${group} receive one fill color`);
  }
  const composed = applyPipeline('ad', {
    engine: StraightEngine, boundaryMode: 'toroidal', baseTension: 0.33, torusDomain: domain,
  }, input);
  assert.ok([...composed.faces.values()].every(face =>
    Number.isFinite(face.centroid.x) && Number.isFinite(face.centroid.y)),
  'multi-step transforms keep all toroidal centroids finite');
  const frameEdges = [...result.halfEdges.values()].filter(edge => {
    if (edge.stroke === false || edge.family !== 'frame') return false;
    const { p0, p1 } = edge.curve;
    const onVerticalFrame = Math.abs(p0.x - p1.x) < 1e-7 &&
      Math.abs(Math.abs(p0.x) - domain.width / 2) < 1e-7;
    const onHorizontalFrame = Math.abs(p0.y - p1.y) < 1e-7 &&
      Math.abs(Math.abs(p0.y) - domain.height / 2) < 1e-7;
    return onVerticalFrame || onHorizontalFrame;
  });
  assert.equal(frameEdges.length, 0, 'no artificial stroke runs along the tile frame');
});

test('Torus corner-circle test keeps two nested regions connected through operators', () => {
  const document: DrawingDocument = {
    format: 'awl-drawing', version: 1, width: 100, height: 100, seed: 9,
    strokes: [18, 34].map((radius, index) => ({
      id: `corner-circle-${index + 1}`,
      source: 'manual',
      color: '#ffffff',
      width: 2,
      opacity: 1,
      seed: index + 1,
      closed: true,
      points: Array.from({ length: 64 }, (_, point) => {
        const angle = point / 64 * Math.PI * 2;
        return { x: radius * Math.cos(angle), y: radius * Math.sin(angle) };
      }),
    })),
  };
  const prepared = preparePeriodicDrawing(document, { ...defaultDrawingSettings, tolerance: 0 });
  const domain = { width: 100, height: 100 };
  const sourceMesh = graphToLtccMesh(buildGrid(prepared.packet), 0.33, {
    repair: true, torusDomain: domain,
  });
  assert.equal(sourceMesh.toroidalDiagnostics?.unpairedSeamEdges, 0);
  const fillGroups = new Set([...sourceMesh.faces.values()]
    .map(face => face.seamGroupId).filter((id): id is number => id !== undefined));
  assert.equal(fillGroups.size, 3, 'outside space, outer band, and inner disk remain distinct fill regions');

  for (const notation of ['a', 'ad']) {
    const result = applyPipeline(notation, {
      engine: StraightEngine, boundaryMode: 'toroidal', baseTension: 0.33, torusDomain: domain,
    }, sourceMesh);
    assert.deepEqual(result.toroidalDomain, domain);
    assert.equal(result.toroidalDiagnostics?.unpairedSeamEdges, 0,
      `${notation} keeps opposite seam edges paired`);
    assert.ok(result.faces.size > 0, `${notation} produces usable fill faces`);
  }
});

test('near-closed nested loops become fillable torus regions including the surrounding negative space', () => {
  const document: DrawingDocument = {
    format: 'awl-drawing', version: 1, width: 100, height: 100, seed: 15,
    strokes: [34, 18].map((radius, index) => ({
      id: `almost-closed-ring-${index}`,
      source: 'manual',
      color: '#ffffff',
      width: 2,
      opacity: 1,
      seed: index + 1,
      points: Array.from({ length: 128 }, (_, point) => {
        const angle = point / 128 * Math.PI * 2;
        return { x: radius * Math.cos(angle), y: radius * Math.sin(angle) };
      }),
    })),
  };
  const prepared = preparePeriodicDrawing(document, {
    ...defaultDrawingSettings, tolerance: 0, sealNearbyEndpoints: true, endpointJoinPercent: 2,
  });
  assert.ok(prepared.warnings.some(warning => /Closed 2 hand-drawn loops/.test(warning)));
  const mesh = graphToLtccMesh(buildGrid(prepared.packet), 0.33, {
    repair: true, torusDomain: { width: 100, height: 100 },
  });
  const fillGroups = new Set([...mesh.faces.values()]
    .map(face => face.seamGroupId).filter((id): id is number => id !== undefined));
  assert.equal(fillGroups.size, 3,
    'both nearly closed loops form their interior faces, annulus, and surrounding negative-space face');
});
