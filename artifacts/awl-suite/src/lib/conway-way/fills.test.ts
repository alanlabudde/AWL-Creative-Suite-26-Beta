import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { buildGrid, kisGraph, type GridPacket } from './geometry';
import { prepareFills, fillPalettes, originalFillDefaults, conwayFillDefaults, monochromePalette } from './fills';
import { faceAdjacency } from './coloring';
import { MAX_ORIGINAL_LINE_WIDTH, originalLineDefaults, conwayLineDefaults, originalVertexDefaults, conwayVertexDefaults } from './appearance';
import ConwayDrawing from '../../pages/ConwayDrawing';
const packet: GridPacket = { format: 'conway-way-grid', version: 1, source: 'test', width: 100, height: 100, segments: [
  { a: { x: 50, y: 0 }, b: { x: 50, y: 100 }, color: '#ff0000', family: 'vertical' },
  { a: { x: 0, y: 50 }, b: { x: 100, y: 50 }, color: '#00ff00', family: 'horizontal' },
] };
const graph = buildGrid(packet), result = kisGraph(graph);
test('all requested fill palettes are present, including strict primaries and black/white', () => {
  for (const id of ['monochrome', 'black-white', 'grayscale', 'tibetan', 'earth', 'ocean', 'primaries', 'primaries-neutrals'])
    assert.ok(fillPalettes.find(p => p.id === id), id);
  assert.equal(fillPalettes.find(p => p.id === 'primaries')!.colors.length, 3);
  assert.deepEqual(fillPalettes.find(p => p.id === 'black-white')!.colors, ['#000000', '#ffffff']);
});
test('single-color fill covers every original and derived polygon independently', () => {
  const a = prepareFills(graph, { ...originalFillDefaults, mode: 'single', color: '#123456' });
  const b = prepareFills(result, { ...conwayFillDefaults, mode: 'single', color: '#abcdef' }, a);
  assert.equal(a.paints.length, graph.faces.length); assert.equal(b.paints.length, result.faces.length);
  assert.ok(a.paints.every(p => p.color === '#123456'));
  assert.ok(b.paints.every(p => p.color === '#abcdef'));
  const inherited = prepareFills(result, conwayFillDefaults, a);
  assert.ok(inherited.paints.every(p => p.color === '#123456'));
});
test('monochrome adjacency derives distinct shades from the chosen color, including black/white choices', () => {
  for (const color of ['#cc3030', '#236dcc', '#000000', '#ffffff']) {
    const palette = monochromePalette(color);
    assert.equal(new Set(palette).size, 6);
    const prepared = prepareFills(result, { ...originalFillDefaults, paletteId: 'monochrome', color });
    assert.equal(prepared.conflicts, 0);
    assert.ok(prepared.paints.every(p => palette.includes(p.color)));
  }
  assert.notDeepEqual(monochromePalette('#cc3030'), monochromePalette('#236dcc'));
});
test('strict two-color adjacency works on bipartite cells and reports odd-cycle conflicts without adding colors', () => {
  const style = { ...originalFillDefaults, paletteId: 'black-white' };
  const prepared = prepareFills(graph, style);
  assert.equal(prepared.conflicts, 0);
  faceAdjacency(graph).forEach((neighbors, id) => {
    for (const other of neighbors) assert.notEqual(prepared.paints[id].color, prepared.paints[other].color);
  });
  const triangle: typeof graph = { ...graph, vertices: [{x:0,y:0},{x:100,y:0},{x:50,y:100},{x:50,y:40}], faces:[[0,1,3],[1,2,3],[2,0,3]], edges:[] };
  const odd = prepareFills(triangle, style);
  assert.ok(odd.conflicts > 0);
  assert.ok(odd.paints.every(p => ['#000000', '#ffffff'].includes(p.color)));
});
test('gradients have stable palette-controlled colors and independent direction/color reshuffling', () => {
  const before = JSON.stringify(result);
  const style = { ...originalFillDefaults, mode: 'gradient' as const, paletteId: 'ocean' };
  const first = prepareFills(result, style);
  assert.deepEqual(prepareFills(result, { ...style, opacity: .1, enabled: false }), first);
  const direction = prepareFills(result, { ...style, directionSeed: style.directionSeed + 1 });
  assert.deepEqual(direction.paints.map(p => p.gradient!.stops), first.paints.map(p => p.gradient!.stops));
  assert.notDeepEqual(direction.paints.map(p => p.gradient!.x1), first.paints.map(p => p.gradient!.x1));
  const colors = prepareFills(result, { ...style, colorSeed: style.colorSeed + 1 });
  assert.deepEqual(colors.paints.map(p => p.gradient!.x1), first.paints.map(p => p.gradient!.x1));
  const flat = prepareFills(result, { ...style, strength: 0 });
  assert.ok(flat.paints.every(p => new Set(p.gradient!.stops).size === 1));
  assert.equal(JSON.stringify(result), before);
});
test('renderer keeps both fill opacities independent and includes gradient definitions in exportable SVG', () => {
  const original = { ...originalFillDefaults, opacity: .2, mode: 'single' as const, color: '#123456' };
  const conway = { ...conwayFillDefaults, opacity: .7, mode: 'gradient' as const, paletteId: 'earth' };
  const props = {
    graph: result, originalGraph: graph, originalStyle: { ...originalLineDefaults, width: 111 },
    conwayStyle: conwayLineDefaults, originalVertices: originalVertexDefaults, conwayVertices: conwayVertexDefaults,
    faceColors: [], fillOpacity: .6, showCells: true, showVerts: true, dark: true,
    fillLayers: { original: { graph, style: original, prepared: prepareFills(graph, original) },
      conway: { graph: result, style: conway, prepared: prepareFills(result, conway) } },
  };
  const svg = renderToStaticMarkup(createElement(ConwayDrawing, props));
  assert.match(svg, /opacity="0.2" data-testid="drawing-original-fills"/);
  assert.match(svg, /opacity="0.7" data-testid="drawing-conway-fills"/);
  assert.match(svg, /linearGradient/); assert.match(svg, /gradientUnits="userSpaceOnUse"/);
  assert.match(svg, /stop-color=/); assert.match(svg, /stroke-width="111"/);
  assert.equal(MAX_ORIGINAL_LINE_WIDTH, 111);
  const hidden = renderToStaticMarkup(createElement(ConwayDrawing, { ...props,
    fillLayers: { ...props.fillLayers, original: { ...props.fillLayers.original, style: { ...original, enabled: false } } } }));
  assert.doesNotMatch(hidden, /drawing-original-fills/); assert.match(hidden, /drawing-conway-fills/);
  const off = renderToStaticMarkup(createElement(ConwayDrawing, { ...props, showCells: false }));
  assert.doesNotMatch(off, /<polygon|linearGradient/);
  const blurred = renderToStaticMarkup(createElement(ConwayDrawing, { ...props, originalBlur: 5 }));
  assert.match(blurred, /<filter[^>]*filterUnits="userSpaceOnUse"/);
  assert.match(blurred, /<feGaussianBlur stdDeviation="[0-9.]+"/);
  assert.match(blurred, /data-testid="drawing-original-pattern" filter="url\(#original-blur-/);
  assert.equal((blurred.match(/ filter="/g) ?? []).length, 1, 'only the original-pattern group receives blur');
  const originalStart = blurred.indexOf('data-testid="drawing-original-pattern"');
  const resultStart = blurred.indexOf('data-testid="drawing-conway-fills"');
  const originalBlock = blurred.slice(originalStart, resultStart);
  for (const marker of ['drawing-original-fills', 'drawing-original-lines', 'data-vertex-kind="original"'])
    assert.ok(originalBlock.includes(marker), `${marker} must be inside the blurred underlying pattern`);
  assert.ok(!originalBlock.includes('drawing-conway-lines'));
  assert.ok(!originalBlock.includes('data-vertex-kind="conway"'));
  assert.ok(blurred.indexOf('drawing-conway-lines') > resultStart);
  assert.doesNotMatch(svg, /feGaussianBlur|<filter/, 'default zero blur adds no filter work');
});

test('source polygon opacity is retained in the exportable SVG, separately from the layer opacity', () => {
  const source = {...graph,sourceFills:graph.faces.map((_,i)=>({color:i%2?'#127ac3':'#c312ab',opacity:.35}))};
  const style={...originalFillDefaults,mode:'source' as const,opacity:1};
  const markup=renderToStaticMarkup(createElement(ConwayDrawing,{
    graph:source,originalGraph:source,originalStyle:originalLineDefaults,conwayStyle:conwayLineDefaults,
    originalVertices:originalVertexDefaults,conwayVertices:conwayVertexDefaults,
    faceColors:[],fillOpacity:1,showCells:true,showVerts:false,dark:true,
    fillLayers:{original:{graph:source,style,prepared:prepareFills(source,style)}},
  }));
  assert.match(markup,/fill="#c312ab" fill-opacity="0.35"/);
  assert.match(markup,/fill="#127ac3" fill-opacity="0.35"/);
  assert.match(markup,/opacity="1" data-testid="drawing-original-fills"/);
});
