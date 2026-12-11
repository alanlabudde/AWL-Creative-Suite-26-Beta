import assert from 'node:assert/strict';
import { test } from 'node:test';
import { danzerSevenfold } from '../../danzer-geometry';
import { projectedGridPacket } from '../conway-way/heisenberg-export';
import { buildGrid } from '../conway-way/geometry';
import type { Graph, Point } from '../conway-way/geometry';
import { prepareDrawing } from '../conway-way/drawing/prepare';
import { defaultDrawingSettings } from '../conway-way/drawing/types';
import { graphToLtccMesh, mixHexColors } from './bridge';
import { jpegDimensions } from '../conway-way/jpeg-export';
import { ArcEngine, BezierEngine, BiarcEngine, StraightEngine } from './curveEngines';
import {
  groupNotation, modifyLatestNotationOperator, parseNotation, prependNotationToken,
  removeLatestNotationStep,
} from './parser';
import { applyPipeline, LTCC_MAX_HALF_EDGES } from './operators';
import { colorizeLtccMesh, estimateLtccStructureColors, ltccPaletteColors } from './palettes';
import {
  cropPresetForFrame, fitCropToAspect, lockCropToAspect, moveNormalizedCrop, normalizedBoundsWithin,
  normalizedCropToSvg, sourceFrameBounds,
  resizeNormalizedCropFromCenter, scaleNormalizedCrop,
} from './crop';
import {
  buildHalfEdgeMesh, buildPenrosePatchSeed, buildSquareGridSeed, computeSafeCentroid,
} from './seeds';
import { buildSvgLayerGeometry, meshToSvg } from './svgExport';
import { normalizeToroidalMesh, unwrapRelative, wrapPoint } from './torus';
import type { EdgeCurve, OperatorContext, Vec3 } from './types';

function graphFrom(vertices: Point[], faces: number[][], edgeOverrides: Graph['edges'] = []): Graph {
  const edges: Graph['edges'] = [];
  const seen = new Set<string>();
  for (const face of faces) for (let i = 0; i < face.length; i++) {
    const a = face[i], b = face[(i + 1) % face.length];
    const key = a < b ? `${a}:${b}` : `${b}:${a}`;
    if (seen.has(key)) continue;
    seen.add(key);
    edges.push({ a, b, color: '#334155', family: 'scaffold', kind: 'grid' });
  }
  for (const override of edgeOverrides) {
    const key = override.a < override.b ? `${override.a}:${override.b}` : `${override.b}:${override.a}`;
    const index = edges.findIndex(edge => (edge.a < edge.b ? `${edge.a}:${edge.b}` : `${edge.b}:${edge.a}`) === key);
    if (index >= 0) edges[index] = { ...edges[index], ...override };
  }
  return {
    width: 100, height: 100, vertices, edges, faces, area: 10000,
    faceLayerIds: faces.map((_, index) => index),
    sourceFills: faces.map(() => null),
  };
}

test('square and HDTV crop presets stay centered, resizable, and within the view bounds', () => {
  assert.equal(cropPresetForFrame(600, 600), 'square');
  assert.equal(cropPresetForFrame(1024, 576), 'hdtv');
  assert.equal(cropPresetForFrame(1200, 800), 'off');
  assert.deepEqual(sourceFrameBounds(600, 600, true), { minX: -300, minY: -300, maxX: 300, maxY: 300 });
  assert.deepEqual(sourceFrameBounds(1024, 576, true), { minX: -512, minY: -288, maxX: 512, maxY: 288 });
  assert.deepEqual(normalizedBoundsWithin(
    sourceFrameBounds(600, 600, true),
    sourceFrameBounds(600, 600, true, true),
  ), { x: 1 / 3, y: 1 / 3, width: 1 / 3, height: 1 / 3 });

  const square = fitCropToAspect(1600, 900, 1);
  assert.ok(Math.abs(square.width - 0.5625) < 1e-9);
  assert.equal(square.height, 1);
  assert.equal(square.x, (1 - square.width) / 2);

  const hdtv = fitCropToAspect(1000, 1000, 16 / 9);
  assert.equal(hdtv.width, 1);
  assert.ok(Math.abs(hdtv.height - 0.5625) < 1e-9);
  const pinched = scaleNormalizedCrop(hdtv, 0.55);
  assert.ok(Math.abs((pinched.x + pinched.width / 2) - 0.5) < 1e-9);
  assert.ok(Math.abs((pinched.y + pinched.height / 2) - 0.5) < 1e-9);
  assert.ok(pinched.width < hdtv.width && pinched.height < hdtv.height);

  const resized = resizeNormalizedCropFromCenter(hdtv, 0.75, 0.65);
  assert.ok(Math.abs(resized.width / resized.height - hdtv.width / hdtv.height) < 1e-9);
  const moved = moveNormalizedCrop(resized, 0.8, -0.8);
  assert.ok(moved.x >= 0 && moved.y >= 0);
  assert.ok(moved.x + moved.width <= 1 && moved.y + moved.height <= 1);

  const svgCrop = normalizedCropToSvg(hdtv, { minX: -100, minY: 20, maxX: 900, maxY: 620 });
  assert.equal(svgCrop.x, -100);
  assert.equal(svgCrop.y, 151.25);
  assert.equal(svgCrop.width, 1000);
  assert.equal(svgCrop.height, 337.5);

  const relocked = lockCropToAspect(resized, 1900, 1000, 16 / 9);
  const exportedCrop = normalizedCropToSvg(relocked, { minX: 0, minY: 0, maxX: 1900, maxY: 1000 });
  assert.ok(Math.abs(exportedCrop.width / exportedCrop.height - 16 / 9) < 1e-9);
  assert.deepEqual(jpegDimensions(exportedCrop.width, exportedCrop.height), { width: 2048, height: 1152 });
  const squareExport = jpegDimensions(1, 1);
  assert.deepEqual(squareExport, { width: 2048, height: 2048 });
});

const operatorContext: OperatorContext = {
  engine: StraightEngine, boundaryMode: 'frame-lock', baseTension: 0.33,
};

function assertMeshLinks(mesh: ReturnType<typeof buildSquareGridSeed>) {
  for (const edge of mesh.halfEdges.values()) {
    const next = mesh.halfEdges.get(edge.nextId), prev = mesh.halfEdges.get(edge.prevId);
    assert.ok(next && prev);
    assert.equal(next.prevId, edge.id);
    assert.equal(prev.nextId, edge.id);
    if (edge.twinId !== null) {
      const twin = mesh.halfEdges.get(edge.twinId)!;
      assert.equal(twin.twinId, edge.id);
      assert.equal(twin.originId, next.originId);
      assert.equal(mesh.halfEdges.get(twin.nextId)?.originId, edge.originId);
    }
  }
  for (const face of mesh.faces.values()) {
    let id = face.halfEdgeId, count = 0;
    do {
      const edge = mesh.halfEdges.get(id);
      assert.ok(edge);
      assert.equal(edge.faceId, face.id);
      id = edge.nextId;
      count++;
      assert.ok(count <= mesh.halfEdges.size);
    } while (id !== face.halfEdgeId);
    assert.ok(count >= 3);
  }
}

const squareGraph = () => graphFrom(
  [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 },
    { x: 2, y: 0 }, { x: 2, y: 1 }],
  [[0, 1, 2, 3], [1, 4, 5, 2]],
  [{ a: 1, b: 2, color: '#ff0000', sourceColors: ['#ff0000', '#00ff00', '#0000ff'], family: 'mixed', kind: 'grid' }],
);

function graphFromMesh(mesh: ReturnType<typeof buildPenrosePatchSeed>, width: number, height: number): Graph {
  const vertexIds = [...mesh.vertices.keys()].sort((a, b) => a - b);
  const indexById = new Map(vertexIds.map((id, index) => [id, index]));
  const points = vertexIds.map(id => {
    const point = mesh.vertices.get(id)!.pos;
    return { x: point.x + width / 2, y: point.y + height / 2 };
  });
  const faces = [...mesh.faces.values()].sort((a, b) => a.id - b.id).map(face => {
    const loop: number[] = [];
    let current = face.halfEdgeId;
    do {
      const edge = mesh.halfEdges.get(current)!;
      loop.push(indexById.get(edge.originId)!);
      current = edge.nextId;
    } while (current !== face.halfEdgeId);
    return loop;
  });
  const edges: Graph['edges'] = [];
  const seen = new Set<string>();
  for (const edge of mesh.halfEdges.values()) {
    if (edge.twinId !== null && edge.id > edge.twinId) continue;
    const a = indexById.get(edge.originId)!;
    const b = indexById.get(mesh.halfEdges.get(edge.nextId)!.originId)!;
    const key = a < b ? `${a}:${b}` : `${b}:${a}`;
    if (seen.has(key)) continue;
    seen.add(key);
    edges.push({ a, b, color: '#64748b', family: 'penrose', kind: 'grid' });
  }
  return {
    width, height, vertices: points, edges, faces, area: width * height,
    faceLayerIds: faces.map((_, index) => index), sourceFills: faces.map(() => null),
  };
}

function countProperCurveCrossings(mesh: ReturnType<typeof buildSquareGridSeed>, engine: OperatorContext['engine']): number {
  const segments: { edgeId: number; a: Vec3; b: Vec3 }[] = [];
  for (const edge of mesh.halfEdges.values()) {
    if (edge.twinId !== null && edge.id > edge.twinId || edge.stroke === false) continue;
    const points = engine.sample(edge.curve, 12);
    for (let i = 0; i < points.length - 1; i++) {
      segments.push({ edgeId: edge.id, a: points[i], b: points[i + 1] });
    }
  }
  const cross2 = (a: Vec3, b: Vec3, p: Vec3) =>
    (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
  let crossings = 0;
  for (let i = 0; i < segments.length; i++) for (let j = i + 1; j < segments.length; j++) {
    const first = segments[i], second = segments[j];
    if (first.edgeId === second.edgeId) continue;
    const sharedEndpoint = [first.a, first.b].some(a =>
      [second.a, second.b].some(b => Math.hypot(a.x - b.x, a.y - b.y) < 1e-7));
    if (sharedEndpoint) continue;
    const o1 = cross2(first.a, first.b, second.a), o2 = cross2(first.a, first.b, second.b);
    const o3 = cross2(second.a, second.b, first.a), o4 = cross2(second.a, second.b, first.b);
    if (o1 * o2 < -1e-8 && o3 * o4 < -1e-8) crossings++;
  }
  return crossings;
}

function curve(p0: Vec3, p1: Vec3, tension = 0.3): EdgeCurve {
  const direction = { x: p1.x - p0.x, y: p1.y - p0.y, z: p1.z - p0.z };
  const n = Math.hypot(direction.x, direction.y, direction.z);
  const tangent = n ? { x: direction.x / n, y: direction.y / n, z: direction.z / n } : { x: 1, y: 0, z: 0 };
  return { p0, p1, t0: tangent, t1: tangent, tension, inflect: false };
}

test('notation parser handles seed, modifiers, groups, repeats, and right-to-left order', () => {
  const parsed = parseNotation('g~b+dH');
  assert.equal(parsed.seed, 'H');
  assert.deepEqual(parsed.pipeline.map(node => node.op), ['d', 'b', 'g']);
  assert.equal(parsed.pipeline[2].mods.inflect, true);
  assert.equal(parsed.pipeline[1].mods.tensionDelta, 1);

  const repeated = parseNotation('t-(kr)^2P6');
  assert.equal(repeated.seed, 'P6');
  assert.deepEqual(repeated.pipeline.map(node => node.op), ['r', 'k', 'r', 'k', 't']);
  assert.equal(repeated.pipeline[4].mods.tensionDelta, -1);
  assert.throws(() => parseNotation('(ak'), /Unclosed/);
  assert.deepEqual(parseNotation('jS').pipeline.map(node => node.op), ['a', 'd']);
  assert.deepEqual(parseNotation('oS').pipeline.map(node => node.op), ['a', 'd', 'a', 'd']);
  assert.deepEqual(parseNotation('mS').pipeline.map(node => node.op), ['a', 'd', 'k']);
  assert.deepEqual(parseNotation('H', { allowSeed: false }).pipeline.map(node => node.op), ['H']);
  assert.equal(prependNotationToken(prependNotationToken(prependNotationToken('', 'a'), 'k'), 'r'), 'rka');
  assert.equal(modifyLatestNotationOperator('r2ka', '+'), 'r2+ka');
  assert.equal(modifyLatestNotationOperator('r2+ka', '~'), 'r2+~ka');
  assert.equal(groupNotation('rka', 2), '(rka)^2');
  assert.equal(removeLatestNotationStep('(kr)^2'), '');
  assert.equal(LTCC_MAX_HALF_EDGES, 50_000);
});

test('half-edge builder keeps face order and explicit source-face identities', () => {
  const positions = [
    { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 1, y: 1, z: 0 }, { x: 0, y: 1, z: 0 },
    { x: 3, y: 0, z: 0 }, { x: 4, y: 0, z: 0 }, { x: 4, y: 1, z: 0 }, { x: 3, y: 1, z: 0 },
  ];
  const mesh = buildHalfEdgeMesh(positions, [[0, 1, 2, 3], [4, 5, 6, 7]], '2d', 0.3, {
    faceMetadata: [{ sourceFaceIndex: 9 }, { sourceFaceIndex: 2 }],
  });
  assert.deepEqual([...mesh.faces.keys()], [0, 1]);
  assert.deepEqual([...mesh.faces.values()].map(face => face.sourceFaceIndex), [9, 2]);
});

test('bridge retains face fill, layer, face order, and mixed source line colors', () => {
  const graph = squareGraph();
  graph.sourceFills = [{ color: '#ffaa00', opacity: 0.4 }, null];
  const mesh = graphToLtccMesh(graph);
  assert.deepEqual([...mesh.faces.values()].map(face => face.sourceFaceIndex), [0, 1]);
  assert.deepEqual([...mesh.faces.values()].map(face => face.layerId), [0, 1]);
  assert.deepEqual(mesh.faces.get(0)?.fill, { color: '#ffaa00', opacity: 0.4 });
  const edge = [...mesh.halfEdges.values()].find(he =>
    (he.originId === 1 && mesh.halfEdges.get(he.nextId)?.originId === 2) ||
    (he.originId === 2 && mesh.halfEdges.get(he.nextId)?.originId === 1));
  assert.equal(edge?.color, '#ff0000');
  assert.deepEqual(edge?.sourceColors, ['#ff0000', '#00ff00', '#0000ff']);
  assert.equal(mixHexColors('#ff0000', '#0000ff'), '#800080');
});

test('imported Danzer sevenfold lattice builds and transforms in LTCC', () => {
  const tiles = danzerSevenfold.createPatch(3);
  const points = tiles.flatMap(tile => [...tile.vertices]);
  const minX = Math.min(...points.map(point => point.x));
  const minY = Math.min(...points.map(point => point.y));
  const scale = 800 / Math.max(
    Math.max(...points.map(point => point.x)) - minX,
    Math.max(...points.map(point => point.y)) - minY,
  );
  const packet = projectedGridPacket('Danzer sevenfold', tiles, point => ({
    x: 100 + (point.x - minX) * scale,
    y: 100 + (point.y - minY) * scale,
    visible: true,
  }), 1000, 1000, '#123456');
  const graph = buildGrid(packet);
  const source = graphToLtccMesh(graph);
  const result = applyPipeline('a', operatorContext, source);
  assert.equal(source.faces.size, tiles.length);
  assert.ok(result.faces.size > 0);
  assertMeshLinks(result);
});

test('bridge accepts scale-relative tiny and large faces and adjacent collinear continuation', () => {
  for (const size of [1e-8, 1e8]) {
    const graph = graphFrom([
      { x: 0, y: 0 }, { x: size, y: 0 }, { x: size, y: size }, { x: 0, y: size },
    ], [[0, 1, 2, 3]]);
    assert.equal(graphToLtccMesh(graph).faces.size, 1);
  }
  const collinearContinuation = graphFrom([
    { x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 2 }, { x: 0, y: 2 },
  ], [[0, 1, 2, 3, 4]]);
  assert.equal(graphToLtccMesh(collinearContinuation).faces.size, 1);
});

test('bridge rejects zero area, non-adjacent collinear touching, crossings, and pinch vertices', () => {
  const flat = graphFrom([
    { x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 },
  ], [[0, 1, 2, 3]]);
  assert.throws(() => graphToLtccMesh(flat), /zero area|interior point/);

  const touching = graphFrom([
    { x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 2, y: 0 }, { x: 0, y: 4 },
  ], [[0, 1, 2, 3, 4]]);
  assert.throws(() => graphToLtccMesh(touching), /touching or crossing/);

  const pentagon = Array.from({ length: 5 }, (_, i) => ({
    x: Math.cos(2 * Math.PI * i / 5), y: Math.sin(2 * Math.PI * i / 5),
  }));
  const crossing = graphFrom(pentagon, [[0, 2, 4, 1, 3]]);
  assert.throws(() => graphToLtccMesh(crossing), /touching or crossing/);

  const pinch = graphFrom([
    { x: 0, y: 0 }, { x: 2, y: 0 }, { x: 1, y: 1 },
    { x: 0, y: 2 }, { x: 2, y: 2 },
  ], [[0, 1, 2], [0, 3, 4]]);
  assert.throws(() => graphToLtccMesh(pinch), /disconnected face fans/);

  // Repairing import splits pinch vertices and prunes degenerate/duplicate faces
  // so hand-drawn figure-8s and crossings open cleanly in LTCC.
  const repairedPinch = graphToLtccMesh(pinch, 0.33, { repair: true });
  assert.equal(repairedPinch.faces.size, 2);
  assertMeshLinks(repairedPinch);
  const amboPinch = applyPipeline('a', operatorContext, repairedPinch);
  assert.ok(amboPinch.faces.size > 0);
  assertMeshLinks(amboPinch);

  const mixedWithSliver = graphFrom([
    { x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 4 },
    { x: 5, y: 0 }, { x: 6, y: 0 }, { x: 7, y: 0 },
  ], [[0, 1, 2, 3], [4, 5, 6], [0, 1, 2, 3]]);
  const repairedMixed = graphToLtccMesh(mixedWithSliver, 0.33, { repair: true });
  assert.equal(repairedMixed.faces.size, 1);
  assert.equal(repairedMixed.diagnostics?.prunedSlivers, 2);
});

test('nested loops remain separate, independently fillable faces', () => {
  const graph = graphFrom([
    { x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 },
    { x: 3, y: 3 }, { x: 7, y: 3 }, { x: 7, y: 7 }, { x: 3, y: 7 },
  ], [[0, 1, 2, 3], [4, 5, 6, 7]]);
  graph.sourceFills = [{ color: '#ddaa00', opacity: 1 }, { color: '#2244aa', opacity: 0.5 }];
  const mesh = graphToLtccMesh(graph);
  assert.equal(mesh.faces.size, 2);
  assert.deepEqual([...mesh.faces.values()].map(face => face.fill), graph.sourceFills);
});

test('LTCC layer palettes stay independent and preserve original fills', () => {
  const source = graphToLtccMesh(squareGraph());
  source.faces.get(0)!.fill = { color: '#ffcc00', opacity: 0.4 };
  const palette = colorizeLtccMesh(source, {
    mode: 'palette', paletteId: 'black-white', color: '#238d88',
    assignment: 'adjacent', seed: 2, opacity: 0.55,
  });
  assert.notEqual(palette, source);
  assert.deepEqual(source.faces.get(0)?.fill, { color: '#ffcc00', opacity: 0.4 });
  assert.ok([...palette.faces.values()].every(face => face.fill?.opacity === 0.55));
  const sourcePalette = colorizeLtccMesh(source, {
    mode: 'single', paletteId: 'painterly', color: '#22aa44',
    assignment: 'adjacent', seed: 1, opacity: 0.8,
  });
  assert.equal(sourcePalette.faces.get(0)?.fill?.color, '#22aa44');
  assert.equal(sourcePalette.faces.get(0)?.fill?.opacity, 0.8);
  assert.ok(['#000000', '#ffffff'].includes(palette.faces.get(0)?.fill?.color ?? ''));
  assert.deepEqual(source.faces.get(0)?.fill, { color: '#ffcc00', opacity: 0.4 });

  const solid = colorizeLtccMesh(source, {
    mode: 'single', paletteId: 'painterly', color: '#334455',
    assignment: 'adjacent', seed: 1, opacity: 1,
  });
  assert.ok([...solid.faces.values()].every(face => face.fill?.color === '#334455'));
  const transparent = colorizeLtccMesh(source, {
    mode: 'transparent', paletteId: 'painterly', color: '#334455',
    assignment: 'adjacent', seed: 1, opacity: 1,
  });
  assert.ok([...transparent.faces.values()].every(face => face.fill === null));

  const dimmedInherited = colorizeLtccMesh(source, {
    mode: 'inherit', paletteId: 'painterly', color: '#238d88',
    assignment: 'adjacent', seed: 1, opacity: 0.5,
  });
  assert.equal(dimmedInherited.faces.get(0)?.fill?.opacity, 0.2);
  assert.equal(source.faces.get(0)?.fill?.opacity, 0.4);
});

test('LTCC structure coloring is stable, result-only, and uses source and face shapes', () => {
  const source = graphToLtccMesh(squareGraph());
  source.faces.get(0)!.fill = { color: '#ffcc00', opacity: 0.4 };
  const sourceBefore = JSON.stringify({
    faces: [...source.faces.values()],
    edges: [...source.halfEdges.values()],
  });
  const settings = {
    mode: 'palette' as const, paletteId: 'painterly', color: '#238d88',
    assignment: 'conway-structure' as const, seed: 4, opacity: 0.8,
  };
  for (const operation of ['a', 'd', 'k', 't', 'b', 'r']) {
    const result = applyPipeline(operation, operatorContext, source);
    const resultBefore = JSON.stringify([...result.faces.values()]);
    const options = { allowConwayStructure: true, sourceMesh: source, operation };
    const estimate = estimateLtccStructureColors(
      result, ltccPaletteColors(settings.paletteId, settings.color), settings.seed, source, operation,
    );
    const colored = colorizeLtccMesh(result, settings, options);
    const repeated = colorizeLtccMesh(result, settings, options);
    assert.deepEqual(
      [...colored.faces.values()].map(face => face.fill?.color),
      [...repeated.faces.values()].map(face => face.fill?.color),
      `${operation} coloring repeats exactly`,
    );
    assert.ok(estimate.estimate.groups > 0, `${operation} reports estimated groups`);
    assert.ok(estimate.estimate.facesWithSourceAncestry <= estimate.estimate.totalFaces);
    if (operation === 'a') {
      assert.equal(estimate.estimate.ruleLabel, 'Ambo (a)', 'the selected Conway rule is reported');
      assert.ok(estimate.estimate.roleLabels.includes('ambo vertex-face candidate'));
      assert.ok(estimate.estimate.facesWithSourceAncestry > 0, 'Ambo uses available source ancestry');
      assert.ok(estimate.estimate.symmetryOrbits > 0, 'Ambo attempts approximate symmetry-orbit grouping');
      assert.ok(estimate.estimate.symmetryTransforms.length > 0, 'the matched symmetry transform is reported');
    }
    assert.ok([...colored.faces.values()].every(face =>
      ltccPaletteColors(settings.paletteId, settings.color).includes(face.fill?.color ?? '')));
    assert.equal(colored.halfEdges, result.halfEdges, `${operation} does not repaint or rebuild lines`);
    assert.equal(JSON.stringify([...result.faces.values()]), resultBefore,
      `${operation} does not mutate the uncolored result`);
  }
  assert.equal(JSON.stringify({ faces: [...source.faces.values()], edges: [...source.halfEdges.values()] }), sourceBefore,
    'source fill and scaffold colors remain unchanged');

  const result = applyPipeline('a', operatorContext, source);
  const structure = colorizeLtccMesh(result, settings, {
    allowConwayStructure: true, sourceMesh: source, operation: 'a',
  });
  const adjacent = colorizeLtccMesh(result, { ...settings, assignment: 'adjacent' });
  const multiStepFallback = colorizeLtccMesh(result, settings, {
    allowConwayStructure: false, sourceMesh: source, operation: 'ka',
  });
  assert.deepEqual(
    [...multiStepFallback.faces.values()].map(face => face.fill?.color),
    [...adjacent.faces.values()].map(face => face.fill?.color),
    'a disabled multi-step estimate falls back to adjacent coloring',
  );
  assert.notEqual(structure, result);
});

test('all straight 2D operator passes produce finite closed face meshes', () => {
  for (const notation of ['dS', 'aS', 'kS', 'tS', 'bS', 'gS', 'eS', 'rS', 'r2S']) {
    const mesh = applyPipeline(notation, operatorContext);
    assert.ok(mesh.faces.size > 0, notation);
    assert.ok(mesh.halfEdges.size > 0, notation);
    assert.ok([...mesh.vertices.values()].every(vertex =>
      [vertex.pos.x, vertex.pos.y, vertex.pos.z].every(Number.isFinite)), notation);
    assert.ok([...mesh.halfEdges.values()].every(edge => mesh.halfEdges.has(edge.nextId)), notation);
    assertMeshLinks(mesh);
  }
});

test('the expanded planar operator roster returns valid non-empty meshes', () => {
  const operators = [
    'd', 'a', 'k', 't', 'b', 'g', 's', 'j', 'o', 'm', 'e',
    'p', 'n', 'H', 'c', 'w', 'l', 'q', 'L', 'I', 'K', 'P', 'r', 'r2',
  ];
  for (const seed of ['S', 'H', 'P6']) {
    for (const operator of operators) {
      const mesh = applyPipeline(`${operator}${seed}`, operatorContext);
      assert.ok(mesh.faces.size > 0, `${operator}${seed}`);
      assert.ok(mesh.halfEdges.size > 0, `${operator}${seed}`);
      assert.ok([...mesh.vertices.values()].every(vertex =>
        [vertex.pos.x, vertex.pos.y, vertex.pos.z].every(Number.isFinite)), `${operator}${seed}`);
      assertMeshLinks(mesh);
    }
  }
  const imported = applyPipeline('H', operatorContext, buildSquareGridSeed(2, 2, 10));
  assert.ok(imported.faces.size > 0);
});

test('r and r2 preserve imported face fills, ancestry, and colored scaffold edges', () => {
  const graph = squareGraph();
  graph.sourceFills = [
    { color: '#ffaa00', opacity: 0.4 },
    { color: '#2255cc', opacity: 0.7 },
  ];
  const imported = graphToLtccMesh(graph);
  const irregular = graphToLtccMesh(graphFrom(
    [{ x: 0, y: 0 }, { x: 7, y: 0 }, { x: 9, y: 2 }, { x: 5, y: 7 }, { x: 1, y: 4 }],
    [[0, 1, 2, 3, 4]],
  ));

  for (const engine of [StraightEngine, ArcEngine, BezierEngine, BiarcEngine]) {
    for (const source of [imported, irregular]) {
      const sourceSideCounts = [...source.faces.values()].map(face => {
        let current = face.halfEdgeId, count = 0;
        do { current = source.halfEdges.get(current)!.nextId; count++; }
        while (current !== face.halfEdgeId);
        return count;
      });
      for (const notation of ['r', 'r2']) {
        const result = applyPipeline(notation, { ...operatorContext, engine }, source);
        assertMeshLinks(result);
        assert.ok([...result.faces.values()].every(face => {
          const sourceIndex = face.sourceFaceIndex;
          return sourceIndex !== undefined &&
            face.layerId === source.faces.get(sourceIndex)?.layerId &&
            JSON.stringify(face.fill) === JSON.stringify(source.faces.get(sourceIndex)?.fill);
        }), `${notation} should retain each derived face's fill and ancestry`);
        assert.ok([...result.halfEdges.values()].some(edge =>
          (edge.sourceColors?.length ?? 0) > 0), `${notation} should retain scaffold edge colors`);
        const visibleRouteEdges = new Set([...result.halfEdges.values()]
          .filter(edge => edge.stroke !== false)
          .map(edge => {
            const a = edge.originId, b = result.halfEdges.get(edge.nextId)!.originId;
            return a < b ? `${a}:${b}` : `${b}:${a}`;
          }));
        const expectedRouteEdges = sourceSideCounts.reduce((sum, sides) =>
          sum + (notation === 'r' ? Math.floor(sides / 2) : sides), 0);
        assert.equal(visibleRouteEdges.size, expectedRouteEdges,
          `${notation} should stroke routed strands only, not source boundaries`);
        assert.equal([...result.halfEdges.values()].filter(edge =>
          edge.stroke !== false && edge.twinId === null || edge.stroke !== false && edge.id < edge.twinId!)
          .every(edge => Math.abs(edge.curve.tension - 0.55) < 1e-9), true,
        `${notation} should start with the 0.55 effective Truchet tension`);
        assert.ok([...result.vertices.values()].every(vertex =>
          [vertex.pos.x, vertex.pos.y, vertex.pos.z].every(Number.isFinite)));
        for (const edge of result.halfEdges.values()) {
          const destination = result.halfEdges.get(edge.nextId)!.originId;
          const start = result.vertices.get(edge.originId)!.pos;
          const end = result.vertices.get(destination)!.pos;
          assert.ok(Math.hypot(end.x - start.x, end.y - start.y, end.z - start.z) > 0,
            `${notation} must not emit collapsed edges`);
        }
        const svg = meshToSvg(result, engine);
        assert.match(svg, /stroke-linecap="round" stroke-linejoin="round"/);
        assert.doesNotMatch(svg, /<circle\b/);
        assert.equal([...svg.matchAll(/<path\b[^>]*fill="none"/g)].length, expectedRouteEdges,
          `${notation} SVG should omit hidden source-boundary strokes`);
      }
    }
  }

  const context = { ...operatorContext, engine: BezierEngine };
  const base = applyPipeline('r', context, imported);
  const flipped = applyPipeline('r~', context, imported);
  const routeSignature = (mesh: ReturnType<typeof buildSquareGridSeed>) =>
    [...new Set([...mesh.halfEdges.values()].filter(edge => edge.stroke !== false).map(edge => {
      const start = mesh.vertices.get(edge.originId)!.pos;
      const end = mesh.vertices.get(mesh.halfEdges.get(edge.nextId)!.originId)!.pos;
      const points = [`${start.x.toFixed(5)},${start.y.toFixed(5)}`, `${end.x.toFixed(5)},${end.y.toFixed(5)}`].sort();
      return points.join('|');
    }))].sort();
  assert.notDeepEqual(routeSignature(base), routeSignature(flipped),
    'the inflection modifier should select the alternate r pairing');
  const baseR2 = applyPipeline('r2', context, imported);
  const flippedR2 = applyPipeline('r2~', context, imported);
  assert.notDeepEqual(routeSignature(baseR2), routeSignature(flippedR2),
    'the inflection modifier should select the alternate r2 twin-arc pairing on even-sided faces');

  // Verify Truchet arcs enter/exit perpendicular to source edges (not along them).
  const singleSquare = graphToLtccMesh(graphFrom(
    [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }],
    [[0, 1, 2, 3]],
  ));
  const routedSquare = applyPipeline('r', { ...operatorContext, engine: BezierEngine }, singleSquare);
  const routeEdges = [...routedSquare.halfEdges.values()].filter(edge => edge.stroke !== false);
  assert.ok(routeEdges.length > 0);
  for (const edge of routeEdges) {
    // On an axis-aligned square, perpendicular tangents must be axis-aligned (|x|≈1 or |y|≈1)
    // and orthogonal to each other (t0 · t1 ≈ 0) for adjacent-edge quarter-circle arcs.
    assert.ok(Math.abs(edge.curve.t0.x * edge.curve.t1.x + edge.curve.t0.y * edge.curve.t1.y) < 1e-6,
      'quarter-circle Truchet arc tangents on a square should be orthogonal');
  }

  const plus = applyPipeline('r+', context, imported);
  const minus = applyPipeline('r-', context, imported);
  const routeTensions = (mesh: ReturnType<typeof buildSquareGridSeed>) => [...mesh.halfEdges.values()]
    .filter(edge => edge.stroke !== false && (edge.twinId === null || edge.id < edge.twinId))
    .map(edge => edge.curve.tension);
  assert.ok(routeTensions(plus).every(value => Math.abs(value - 0.67) < 1e-9));
  assert.ok(routeTensions(minus).every(value => Math.abs(value - 0.43) < 1e-9));
});

test('r2 on an imported Penrose patch stays non-crossing under Biarc at high-valence hubs', () => {
  const imported = graphToLtccMesh(graphFromMesh(buildPenrosePatchSeed(2, 180), 360, 360));
  const valence = new Map<number, number>();
  for (const edge of imported.halfEdges.values()) {
    valence.set(edge.originId, (valence.get(edge.originId) ?? 0) + 1);
  }
  assert.ok(Math.max(...valence.values()) >= 5, 'fixture should contain the high-valence Penrose hubs');

  const context = { ...operatorContext, engine: BiarcEngine };
  const routed = applyPipeline('r2', context, imported);
  assertMeshLinks(routed);
  assert.equal(countProperCurveCrossings(routed, BiarcEngine), 0,
    'two-port Truchet ribbons should not cross at Penrose star hubs');
  const singleTrack = applyPipeline('r', context, imported);
  assert.ok(singleTrack.faces.size > 0, 'single-port r routing should remain available and unchanged');
});

test('imported crop-frame boundaries stay in bounds and suppress frame-only strokes after j', () => {
  const frameGraph = graphFrom(
    [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }],
    [[0, 1, 2, 3]],
    [
      { a: 0, b: 1, color: '#94a3b8', family: 'frame', kind: 'frame', sourceColors: [] },
      { a: 1, b: 2, color: '#94a3b8', family: 'frame', kind: 'frame', sourceColors: [] },
      { a: 2, b: 3, color: '#94a3b8', family: 'frame', kind: 'frame', sourceColors: [] },
      { a: 3, b: 0, color: '#94a3b8', family: 'frame', kind: 'frame', sourceColors: [] },
    ],
  );
  const imported = graphToLtccMesh(frameGraph);
  assert.deepEqual(imported.importFrame, { minX: 0, minY: 0, maxX: 100, maxY: 100 });
  assert.ok([...imported.halfEdges.values()].every(edge => edge.isBoundary));
  assert.ok([...imported.halfEdges.values()].every(edge => edge.stroke === false),
    'artificial crop-frame edges should not appear as artwork strokes');
  assert.ok([...imported.halfEdges.values()].every(edge => !edge.sourceColors?.length),
    'artificial frame colors should not be mistaken for artwork color ancestry');

  const joined = applyPipeline('j', { ...operatorContext, engine: BiarcEngine }, imported);
  assertMeshLinks(joined);
  assert.deepEqual(joined.importFrame, imported.importFrame);
  assert.ok([...joined.vertices.values()].every(vertex =>
    vertex.pos.x >= 0 && vertex.pos.x <= 100 && vertex.pos.y >= 0 && vertex.pos.y <= 100),
  'j must keep imported geometry within its rectangular crop');
  for (const edge of joined.halfEdges.values()) {
    if (!edge.isBoundary) continue;
    const start = joined.vertices.get(edge.originId)!.pos;
    const end = joined.vertices.get(joined.halfEdges.get(edge.nextId)!.originId)!.pos;
    const onSameFrameSide =
      Math.abs(start.x) < 1e-7 && Math.abs(end.x) < 1e-7 ||
      Math.abs(start.x - 100) < 1e-7 && Math.abs(end.x - 100) < 1e-7 ||
      Math.abs(start.y) < 1e-7 && Math.abs(end.y) < 1e-7 ||
      Math.abs(start.y - 100) < 1e-7 && Math.abs(end.y - 100) < 1e-7;
    if (onSameFrameSide && !edge.sourceColors?.length) {
      assert.equal(edge.stroke, false, 'exterior-only boundary strokes should remain suppressed after j');
    }
  }
});

test('Penrose patch (P) and Octagonal-Square (O) seeds build valid manifolds and support r/r2', () => {
  for (const seed of ['P', 'O']) {
    for (const op of ['', 'a', 'r', 'r2']) {
      for (const engine of [StraightEngine, ArcEngine, BezierEngine, BiarcEngine]) {
        const mesh = applyPipeline(`${op}${seed}`, { ...operatorContext, engine });
        assert.ok(mesh.faces.size >= 10, `${op}${seed} should produce a multi-face patch`);
        assertMeshLinks(mesh);
        assert.ok([...mesh.halfEdges.values()].every(edge =>
          engine.sample(edge.curve, 8).every(point =>
            [point.x, point.y, point.z].every(Number.isFinite))), `${op}${seed} (${engine.kind})`);
      }
    }
  }
});

test('Bezier and biarc operator outputs remain finite and export curved paths', () => {
  for (const engine of [BezierEngine, BiarcEngine]) {
    const mesh = applyPipeline('aS', {
      engine, boundaryMode: 'frame-lock', baseTension: 0.33,
    });
    assert.ok([...mesh.halfEdges.values()].every(edge =>
      engine.sample(edge.curve, 8).every(point =>
        [point.x, point.y, point.z].every(Number.isFinite))));
    const svg = meshToSvg(mesh, engine);
    assert.match(svg, engine.kind === 'bezier' ? / C / : / A /);
  }
});

test('experimental tension reaches 2.0 without short-edge NaNs or unbounded biarc loops', () => {
  for (const engine of [BezierEngine, BiarcEngine]) {
    const mesh = applyPipeline('r2+S', {
      engine, boundaryMode: 'frame-lock', baseTension: 2,
    });
    assert.ok([...mesh.halfEdges.values()].every(edge =>
      engine.sample(edge.curve, 32).every(point =>
        [point.x, point.y, point.z].every(Number.isFinite))));
  }
  const short = curve({ x: 0, y: 0, z: 0 }, { x: 1e-8, y: 0, z: 0 }, 2);
  for (const engine of [BezierEngine, BiarcEngine]) {
    const points = engine.sample(short, 24);
    assert.deepEqual(points[0], short.p0);
    assert.deepEqual(points.at(-1), short.p1);
    assert.ok(points.every(point => [point.x, point.y, point.z].every(Number.isFinite)));
  }
});

test('near-collinear biarcs on tiny, ordinary, and large edges stay local', () => {
  for (const size of [1e-4, 1, 1e8]) {
    const edge: EdgeCurve = {
      p0: { x: 0, y: 0, z: 0 },
      p1: { x: size, y: 0, z: 0 },
      t0: { x: 1, y: 1e-4, z: 0 },
      t1: { x: 1, y: -1e-4, z: 0 },
      tension: 2,
      inflect: true,
    };
    for (const engine of [BezierEngine, BiarcEngine]) {
      const points = engine.sample(edge, 48);
      assert.ok(points.every(point =>
        [point.x, point.y, point.z].every(Number.isFinite)), `${engine.kind}, scale ${size}`);
      const maxDistanceFromChord = Math.max(...points.map(point =>
        Math.hypot(point.x - Math.max(0, Math.min(size, point.x)), point.y, point.z)));
      assert.ok(maxDistanceFromChord < size * 0.01,
        `${engine.kind} should not turn a near-collinear edge into a loop at scale ${size}`);
    }
  }
});

test('curve engines preserve endpoints, provide finite splits, and export SVG geometry', () => {
  const original = curve({ x: 0, y: 0, z: 0 }, { x: 10, y: 2, z: 0 });
  for (const engine of [StraightEngine, BezierEngine, BiarcEngine]) {
    const start = engine.eval(original, 0), end = engine.eval(original, 1);
    assert.deepEqual(start, original.p0);
    assert.ok(Math.hypot(end.x - original.p1.x, end.y - original.p1.y, end.z - original.p1.z) < 1e-8);
    const [left, right] = engine.split(original, 0.4);
    assert.ok(Math.hypot(left.p1.x - right.p0.x, left.p1.y - right.p0.y, left.p1.z - right.p0.z) < 1e-8);
    assert.ok(engine.sample(original, 12).every(point =>
      [point.x, point.y, point.z].every(Number.isFinite)));
    assert.ok(engine.toSvgSegment?.(original).length);
  }
});

test('torus helpers wrap coordinates, unwrap seam edges, and preserve bounded face centroids', () => {
  const domain = { width: 320, height: 320 };
  assert.deepEqual(wrapPoint({ x: -161, y: 161, z: 0 }, domain), { x: 159, y: -159, z: 0 });
  assert.deepEqual(unwrapRelative({ x: 159, y: 0, z: 0 }, { x: -159, y: 0, z: 0 }, domain),
    { x: 161, y: 0, z: 0 });

  const mesh = normalizeToroidalMesh(buildSquareGridSeed(4, 4, 80, true), domain);
  assert.ok([...mesh.faces.values()].every(face =>
    Math.abs(face.centroid.x) <= 160 && Math.abs(face.centroid.y) <= 160));
  const longWrapEdge = [...mesh.halfEdges.values()].find(he => {
    const next = mesh.halfEdges.get(he.nextId)!;
    const from = mesh.vertices.get(he.originId)!.pos;
    const to = mesh.vertices.get(next.originId)!.pos;
    return Math.abs(to.x - from.x) > 160;
  });
  assert.ok(longWrapEdge);
  assert.ok(Math.abs(longWrapEdge.curve.p1.x - longWrapEdge.curve.p0.x) <= 80);
});

test('imported LTCC torus pairs opposite frame edges and preserves half-edge twins', () => {
  const vertices: Point[] = [];
  for (let row = 0; row <= 3; row++) for (let column = 0; column <= 3; column++) {
    vertices.push({ x: column * 100 / 3, y: row * 100 / 3 });
  }
  const id = (row: number, column: number) => row * 4 + column;
  const faces: number[][] = [];
  for (let row = 0; row < 3; row++) for (let column = 0; column < 3; column++) {
    faces.push([id(row, column), id(row, column + 1), id(row + 1, column + 1), id(row + 1, column)]);
  }
  const frameEdges: Graph['edges'] = [];
  for (let index = 0; index < 3; index++) {
    frameEdges.push(
      { a: id(0, index), b: id(0, index + 1), color: '#334155', family: 'frame', kind: 'frame' },
      { a: id(index, 3), b: id(index + 1, 3), color: '#334155', family: 'frame', kind: 'frame' },
      { a: id(3, index + 1), b: id(3, index), color: '#334155', family: 'frame', kind: 'frame' },
      { a: id(index + 1, 0), b: id(index, 0), color: '#334155', family: 'frame', kind: 'frame' },
    );
  }
  const graph = graphFrom(vertices, faces, frameEdges);
  graph.sourceFills = faces.map((_, index) => ({
    color: index === 0 ? '#ff0000' : index === 2 ? '#0000ff' : '#888888',
    opacity: 1,
  }));
  const domain = { width: 100, height: 100 };
  const mesh = graphToLtccMesh(graph, 0.33, { repair: true, torusDomain: domain });
  const firstTileFace = [...mesh.faces.values()].find(face => face.sourceFaceIndex === 0)!;
  const oppositeTileFace = [...mesh.faces.values()].find(face => face.sourceFaceIndex === 2)!;
  assert.equal(firstTileFace.seamGroupId, oppositeTileFace.seamGroupId,
    'faces joined across opposite torus edges share one fill identity');
  const inherited = colorizeLtccMesh(mesh, {
    mode: 'inherit', paletteId: 'black-white', color: '#ffffff',
    assignment: 'adjacent', seed: 1, opacity: 1,
  });
  assert.equal(
    inherited.faces.get(firstTileFace.id)?.fill?.color,
    inherited.faces.get(oppositeTileFace.id)?.fill?.color,
    'source fill remains continuous across the seam',
  );
  const seamPalette = colorizeLtccMesh(mesh, {
    mode: 'palette', paletteId: 'black-white', color: '#ffffff',
    assignment: 'adjacent', seed: 7, opacity: 1,
  });
  assert.equal(
    seamPalette.faces.get(firstTileFace.id)?.fill?.color,
    seamPalette.faces.get(oppositeTileFace.id)?.fill?.color,
    'palette color remains continuous across the seam',
  );

  assert.deepEqual(mesh.toroidalDomain, domain);
  assert.equal(mesh.importFrame, undefined);
  assert.deepEqual(mesh.toroidalDiagnostics, { pairedSeamEdges: 6, unpairedSeamEdges: 0 });
  assert.ok([...mesh.halfEdges.values()].every(edge => edge.twinId !== null),
    'all outer sides should be connected to their opposite tile edges');
  assert.ok([...mesh.halfEdges.values()].filter(edge => edge.stroke === false).length >= 12,
    'paired frame edges should remain in topology without drawing a rectangular border');

  const normalized = applyPipeline('', {
    engine: StraightEngine, boundaryMode: 'toroidal', baseTension: 0.33, torusDomain: domain,
  }, mesh);
  assert.deepEqual(normalized.toroidalDomain, domain);
  assert.ok([...normalized.faces.values()].every(face =>
    Number.isFinite(face.centroid.x) && Number.isFinite(face.centroid.y)));
  const transformedSeamFaces = [...normalized.faces.values()].filter(face =>
    face.sourceFaceIndex === 0 || face.sourceFaceIndex === 2);
  assert.ok(transformedSeamFaces.length >= 2);
  assert.equal(new Set(transformedSeamFaces.map(face => face.seamGroupId)).size, 1,
    'LTCC operations keep the seam-linked fill identity');
  const transformedPalette = colorizeLtccMesh(normalized, {
    mode: 'palette', paletteId: 'black-white', color: '#ffffff',
    assignment: 'adjacent', seed: 8, opacity: 1,
  });
  assert.equal(new Set(transformedSeamFaces.map(face =>
    transformedPalette.faces.get(face.id)?.fill?.color)).size, 1,
  'transformed faces across the seam keep one palette color');
});

test('imported torus meshes preserve the centered frame through ambo', () => {
  const vertices: Point[] = [];
  for (let row = 0; row <= 2; row++) for (let column = 0; column <= 2; column++) {
    vertices.push({ x: column * 50, y: row * 50 });
  }
  const id = (row: number, column: number) => row * 3 + column;
  const graph = graphFrom(vertices, [
    [id(0, 0), id(0, 1), id(1, 1), id(1, 0)],
    [id(0, 1), id(0, 2), id(1, 2), id(1, 1)],
    [id(1, 0), id(1, 1), id(2, 1), id(2, 0)],
    [id(1, 1), id(1, 2), id(2, 2), id(2, 1)],
  ], [
    { a: id(0, 0), b: id(0, 1), color: '#334155', family: 'frame', kind: 'frame' },
    { a: id(0, 1), b: id(0, 2), color: '#334155', family: 'frame', kind: 'frame' },
    { a: id(0, 2), b: id(1, 2), color: '#334155', family: 'frame', kind: 'frame' },
    { a: id(1, 2), b: id(2, 2), color: '#334155', family: 'frame', kind: 'frame' },
    { a: id(2, 2), b: id(2, 1), color: '#334155', family: 'frame', kind: 'frame' },
    { a: id(2, 1), b: id(2, 0), color: '#334155', family: 'frame', kind: 'frame' },
    { a: id(2, 0), b: id(1, 0), color: '#334155', family: 'frame', kind: 'frame' },
    { a: id(1, 0), b: id(0, 0), color: '#334155', family: 'frame', kind: 'frame' },
  ]);
  const mesh = graphToLtccMesh(graph, 0.33, {
    repair: true, torusDomain: { width: 100, height: 100 },
  });

  assert.ok([...mesh.vertices.values()].some(vertex =>
    Math.abs(vertex.pos.x) < 1e-9 && Math.abs(vertex.pos.y) < 1e-9),
  'the source frame center remains the mesh center after toroidal normalization');
  const normalized = applyPipeline('a', {
    engine: StraightEngine, boundaryMode: 'toroidal', baseTension: 0.33,
    torusDomain: { width: 100, height: 100 },
  }, mesh);
  assert.deepEqual(normalized.toroidalDomain, { width: 100, height: 100 },
    'ambo preserves the source frame even when its center is no longer a vertex');
});

test('imported torus stays frame-locked when seam frame segments cannot be paired', () => {
  const graph = graphFrom(
    [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }],
    [[0, 1, 2, 3]],
  );
  const mesh = graphToLtccMesh(graph, 0.33, {
    repair: true, torusDomain: { width: 100, height: 100 },
  });

  assert.equal(mesh.toroidalDomain, undefined);
  assert.ok(mesh.importFrame);
  assert.match(mesh.toroidalDiagnostics?.warning ?? '', /frame-edge segments/i);
});

test('a hand-drawn loop crossing a tile edge stays connected in imported LTCC', () => {
  const document = {
    format: 'awl-drawing' as const, version: 1 as const, width: 100, height: 100, seed: 1,
    strokes: [{
      id: 'crossing-loop', source: 'manual', points: [
        { x: 80, y: 20 }, { x: 120, y: 20 }, { x: 120, y: 80 }, { x: 80, y: 80 },
      ],
      color: '#000000', opacity: 1, width: 2, closed: true, seed: 1,
    }],
  };
  const prepared = prepareDrawing(document, { ...defaultDrawingSettings, tolerance: 0 });
  const graph = buildGrid(prepared.packet);
  const domain = { width: 100, height: 100 };
  const input = graphToLtccMesh(graph, 0.33, { repair: true, torusDomain: domain });

  assert.deepEqual(input.toroidalDomain, domain);
  assert.equal(input.toroidalDiagnostics?.pairedSeamEdges, 2);
  assert.equal(input.toroidalDiagnostics?.unpairedSeamEdges, 0);
  assert.equal(input.toroidalDiagnostics?.warning, undefined,
    'the seam-crossing face is retained as fragments instead of being dropped');
  assert.ok([...input.halfEdges.values()].every(edge => edge.stroke !== false || edge.twinId !== null),
    'any remaining border cut is a hidden twin, not a visible line');

  const result = applyPipeline('a', {
    engine: StraightEngine, boundaryMode: 'toroidal', baseTension: 0.33, torusDomain: domain,
  }, input);
  assert.deepEqual(result.toroidalDomain, domain);
  assertMeshLinks(result);
  assert.ok([...result.vertices.values()].every(vertex =>
    Number.isFinite(vertex.pos.x) && Number.isFinite(vertex.pos.y)));
});

test('a hand-drawn loop crossing a tile corner pairs both torus seams', () => {
  const document = {
    format: 'awl-drawing' as const, version: 1 as const, width: 100, height: 100, seed: 1,
    strokes: [{
      id: 'corner-loop', source: 'manual', points: [
        { x: 80, y: 80 }, { x: 120, y: 80 }, { x: 120, y: 120 }, { x: 80, y: 120 },
      ],
      color: '#000000', opacity: 1, width: 2, closed: true, seed: 1,
    }],
  };
  const prepared = prepareDrawing(document, { ...defaultDrawingSettings, tolerance: 0 });
  const graph = buildGrid(prepared.packet);
  const domain = { width: 100, height: 100 };
  const mesh = graphToLtccMesh(graph, 0.33, { repair: true, torusDomain: domain });

  assert.deepEqual(mesh.toroidalDomain, domain);
  assert.ok((mesh.toroidalDiagnostics?.pairedSeamEdges ?? 0) >= 2);
  assert.equal(mesh.toroidalDiagnostics?.unpairedSeamEdges, 0);
  assert.ok([...mesh.halfEdges.values()].some(edge => edge.stroke === false && edge.twinId !== null),
    'corner frame edges should be hidden paired twins');
  const result = applyPipeline('a', {
    engine: StraightEngine, boundaryMode: 'toroidal', baseTension: 0.33, torusDomain: domain,
  }, mesh);
  assertMeshLinks(result);
});

test('toroidal centroid fallback keeps seam-winding faces renderable', () => {
  const mesh = buildHalfEdgeMesh([
    { x: 0, y: 20, z: 0 }, { x: 40, y: 20, z: 0 },
    { x: 60, y: 30, z: 0 }, { x: 80, y: 20, z: 0 },
  ], [[0, 1, 2, 3]]);
  assert.doesNotThrow(() => normalizeToroidalMesh(mesh, { width: 100, height: 100 }));
  const centroid = [...mesh.faces.values()][0].centroid;
  assert.ok(Number.isFinite(centroid.x) && Number.isFinite(centroid.y));
});

test('concave face centroid stays inside and SVG export includes fills and strokes', () => {
  const concave = [
    { x: 0, y: 0, z: 0 }, { x: 3, y: 0, z: 0 }, { x: 3, y: 3, z: 0 },
    { x: 1.5, y: 1, z: 0 }, { x: 0, y: 3, z: 0 },
  ];
  const centroid = computeSafeCentroid(concave, '2d');
  assert.ok(centroid.x > 0 && centroid.x < 3 && centroid.y > 0 && centroid.y < 3);

  const graph = squareGraph();
  graph.sourceFills = [{ color: '#ffcc00', opacity: 0.5 }, null];
  const sourceMesh = graphToLtccMesh(graph);
  const layerGeometry = buildSvgLayerGeometry(sourceMesh, StraightEngine);
  assert.equal(layerGeometry.faces.length, 1);
  assert.ok(layerGeometry.strokes.some(edge => edge.color === '#ff0000'));
  assert.equal(layerGeometry.bounds.minX, 0);
  const svg = meshToSvg(sourceMesh, StraightEngine, { background: '#fff', padding: 4 });
  assert.match(svg, /<svg xmlns=/);
  assert.match(svg, /fill="#ffcc00" fill-opacity="0.5"/);
  assert.match(svg, /stroke="#ff0000"/);
  assert.match(svg, /data-source-colors="#ff0000,#00ff00,#0000ff"/);
  const outlineOnly = meshToSvg(graphToLtccMesh(graph), StraightEngine, {
    background: '#fff', showFills: false, strokeWidth: 4,
  });
  assert.doesNotMatch(outlineOnly, /fill="#ffcc00"/);
  assert.match(outlineOnly, /stroke-width="4"/);

  const styled = meshToSvg(graphToLtccMesh(graph), StraightEngine, {
    background: '#fff', strokeWidth: 0, opacity: 0.4, blur: 3,
  });
  assert.match(styled, /<g opacity="0\.4" filter="url\(#ltcc-line-blur\)">/);
  assert.match(styled, /<feGaussianBlur/);
  assert.doesNotMatch(styled, /stroke-width=/);
  assert.match(styled, /fill-opacity="0\.5"/);
});

test('ArcEngine uses exact sagitta bulge, opposite-side center, and exact twin symmetry', () => {
  for (const bulge of [0.25, -0.25, 0.12, -0.4]) {
    const forward: EdgeCurve = {
      p0: { x: 0, y: 0, z: 0 },
      p1: { x: 10, y: 0, z: 0 },
      t0: { x: 1, y: 0, z: 0 },
      t1: { x: 1, y: 0, z: 0 },
      tension: 0.5,
      inflect: false,
      bulge,
    };
    const mid = ArcEngine.eval(forward, 0.5);
    assert.ok(Math.abs(mid.x - 5) < 1e-6, `midpoint x should be 5 for bulge ${bulge}`);
    assert.ok(Math.abs(mid.y - bulge * 10) < 1e-6,
      `midpoint y should sit at sagitta ${bulge * 10} on the bulge side (got ${mid.y})`);
    const end = ArcEngine.eval(forward, 1);
    assert.ok(Math.hypot(end.x - 10, end.y) < 1e-6);

    const reversed: EdgeCurve = {
      p0: { x: 10, y: 0, z: 0 },
      p1: { x: 0, y: 0, z: 0 },
      t0: { x: -1, y: 0, z: 0 },
      t1: { x: -1, y: 0, z: 0 },
      tension: 0.5,
      inflect: false,
      bulge: -bulge,
    };
    const fwdSamples = ArcEngine.sample(forward, 16);
    const revSamples = ArcEngine.sample(reversed, 16).reverse();
    for (let i = 0; i < fwdSamples.length; i++) {
      assert.ok(Math.hypot(fwdSamples[i].x - revSamples[i].x, fwdSamples[i].y - revSamples[i].y) < 1e-6,
        `twin ArcEngine sample ${i} should match in reverse for bulge ${bulge}`);
    }
  }
});

test('full LTCC operator roster produces curved geometry and symmetric twins across seeds and imported meshes', () => {
  const ltccOperators = ['p', 'n', 'H', 'c', 'w', 'l', 'q', 'L', 'I', 'K', 'P', 'r', 'r2', 'd', 'a', 'k', 't'];
  const imported = graphToLtccMesh(squareGraph());
  const sources: { label: string; seed?: string; mesh?: ReturnType<typeof graphToLtccMesh> }[] = [
    { label: 'S', seed: 'S' },
    { label: 'H', seed: 'H' },
    { label: 'P', seed: 'P' },
    { label: 'imported', mesh: imported },
  ];

  const maxChordDeviation = (points: Vec3[]): number => {
    const start = points[0], end = points[points.length - 1];
    const dx = end.x - start.x, dy = end.y - start.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-9) return 0;
    let maxDev = 0;
    for (let i = 1; i < points.length - 1; i++) {
      const dev = Math.abs((points[i].x - start.x) * dy - (points[i].y - start.y) * dx) / len;
      if (dev > maxDev) maxDev = dev;
    }
    return maxDev;
  };

  for (const engine of [StraightEngine, ArcEngine, BiarcEngine, BezierEngine]) {
    for (const source of sources) {
      for (const op of ltccOperators) {
        const notation = source.seed ? `${op}${source.seed}` : op;
        const result = applyPipeline(notation, { ...operatorContext, engine }, source.mesh);
        assertMeshLinks(result);

        let curvedVisibleCount = 0;
        let bentVisibleCount = 0;
        for (const edge of result.halfEdges.values()) {
          assert.ok(edge.curveIntent, `${notation} (${engine.kind}) edge ${edge.id} missing curveIntent`);
          if (edge.twinId !== null && edge.id < edge.twinId) {
            const twin = result.halfEdges.get(edge.twinId)!;
            assert.equal(edge.curveIntent.bulgeSign, -twin.curveIntent!.bulgeSign,
              `${notation} (${engine.kind}) twin bulgeSign must be negated`);
            const s1 = engine.sample(edge.curve, 8);
            const s2 = engine.sample(twin.curve, 8).reverse();
            for (let i = 0; i < s1.length; i++) {
              assert.ok(Math.hypot(s1[i].x - s2[i].x, s1[i].y - s2[i].y) < 1e-5,
                `${notation} (${engine.kind}) twin half-edge must trace identical path in reverse`);
            }
          }
          if (edge.stroke !== false && edge.curveIntent.mode === 'curved') {
            curvedVisibleCount++;
            const pts = engine.sample(edge.curve, 8);
            const chordLen = Math.hypot(edge.curve.p1.x - edge.curve.p0.x, edge.curve.p1.y - edge.curve.p0.y);
            if (maxChordDeviation(pts) > chordLen * 1e-3) bentVisibleCount++;
          }
        }
        assert.ok(curvedVisibleCount > 0, `${notation} (${engine.kind}) should have curved-intent edges`);
        if (engine.kind === 'straight') {
          assert.equal(bentVisibleCount, 0, `${notation} (straight) should remain straight`);
        } else {
          assert.equal(bentVisibleCount, curvedVisibleCount,
            `${notation} (${engine.kind}) should not silently leave curved-intent edges straight`);
        }
      }
    }
  }
});

test('post-curve validation repairs self-intersecting high-tension curves and reports repairedCount', () => {
  const narrow = graphToLtccMesh(graphFrom(
    [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 8 }, { x: 0, y: 8 }],
    [[0, 1, 2, 3]],
  ));
  const result = applyPipeline('p', { engine: ArcEngine, boundaryMode: 'frame-lock', baseTension: 2 }, narrow);
  assertMeshLinks(result);
  assert.ok((result.diagnostics?.repairedCount ?? 0) > 0,
    'expected extreme tension on a thin strip to trigger visible curve repair reporting');
  assert.ok([...result.halfEdges.values()].every(edge =>
    ArcEngine.sample(edge.curve, 12).every(point =>
      [point.x, point.y, point.z].every(Number.isFinite))));
});
