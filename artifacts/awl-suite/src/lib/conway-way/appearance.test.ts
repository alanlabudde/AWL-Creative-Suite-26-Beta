import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { buildGrid, kisGraph, type GridPacket } from './geometry';
import {
  automaticContrast, brightenColor, contrastRatio, displayLineColor, displayVertexColor,
  highContrastColor, invertColor, prepareAppearance, originalLineDefaults, conwayLineDefaults,
  originalVertexDefaults, conwayVertexDefaults, type LineColorMode,
} from './appearance';
import ConwayDrawing from '../../pages/ConwayDrawing';

const packet: GridPacket = {
  format: 'conway-way-grid', version: 1, source: 'Test', width: 100, height: 100,
  segments: [
    { a: { x: 50, y: -10 }, b: { x: 50, y: 110 }, color: '#ff0000', family: 'red' },
    { a: { x: -10, y: 50 }, b: { x: 110, y: 50 }, color: '#00ff00', family: 'green' },
  ],
};
const original = { ...originalLineDefaults }, conway = { ...conwayLineDefaults, brightness: 1 };
const bg = '#0c1724';
test('brightness has a true unchanged position and can darken and brighten black and colors', () => {
  assert.equal(brightenColor('#ab1234', 1), '#ab1234');
  assert.equal(brightenColor('#ab1234', 0), '#000000');
  assert.equal(brightenColor('#ab1234', 3), '#ffffff');
  assert.notEqual(brightenColor('#000000', 2), '#000000');
  assert.equal(invertColor('#ff0088'), '#00ff77');
});
test('high contrast provides readable line colors against either drawing background', () => {
  for (const background of [bg, '#f7f3ea'])
    for (const color of ['#101010', '#e8e8e8', '#345678', '#ff0000', '#00ff00', '#777777'])
      assert.ok(contrastRatio(highContrastColor(color, background), background) >= 3, `${color} on ${background}`);
  assert.equal(automaticContrast(bg), '#ffffff');
  assert.equal(automaticContrast('#f7f3ea'), '#101010');
});
test('line modes are functional, deterministic and do not use polygon fills', () => {
  const source = '#ff0000';
  assert.equal(displayLineColor(source, original, bg), source);
  assert.equal(displayLineColor(source, { ...original, mode: 'invert' }, bg), '#00ffff');
  assert.equal(displayLineColor(source, { ...original, mode: 'single', color: '#123456' }, bg), '#123456');
  assert.equal(displayLineColor(source, { ...original, mode: 'gold' }, bg), '#e0a422');
  assert.notEqual(displayLineColor(source, { ...original, mode: 'neutral' }, bg), source);
});
test('each line layer is independent and source colors return without geometry mutation', () => {
  const graph = buildGrid(packet), before = JSON.stringify(graph);
  const initial = prepareAppearance(graph, original, conway, bg);
  const changedOriginal = prepareAppearance(graph, { ...original, mode: 'invert' }, conway, bg);
  assert.notDeepEqual(changedOriginal.originalColors, initial.originalColors);
  assert.deepEqual(changedOriginal.kisVertexColors, initial.kisVertexColors);
  const singleOriginal = prepareAppearance(graph, { ...original, mode: 'single', color: '#123456' }, conway, bg);
  graph.edges.forEach((edge, i) => {
    if (edge.kind === 'grid') assert.equal(singleOriginal.originalColors[i], '#123456');
    else assert.equal(singleOriginal.originalColors[i], initial.originalColors[i]);
  });
  assert.deepEqual(singleOriginal.kisVertexColors, initial.kisVertexColors);
  const changedConway = prepareAppearance(graph, original, { ...conway, mode: 'single', color: '#abcdef' }, bg);
  assert.deepEqual(changedConway.originalColors, initial.originalColors);
  assert.ok(changedConway.kisVertexColors.every(c => c === '#abcdef'));
  assert.deepEqual(prepareAppearance(graph, original, conway, bg), initial);
  assert.equal(JSON.stringify(graph), before);
});
test('line palettes preserve families and recombine remapped source colors for Kis', () => {
  const graph = buildGrid(packet), paletteStyle = { ...conway, mode: 'palette' as LineColorMode, paletteId: 'vivid' };
  const result = prepareAppearance(graph, { ...original, mode: 'palette', paletteId: 'vivid' }, paletteStyle, bg);
  const center = graph.vertices.findIndex(v => v.x === 50 && v.y === 50);
  const red = graph.vertices.findIndex(v => v.x === 50 && v.y === 0);
  const green = graph.vertices.findIndex(v => v.x === 0 && v.y === 50);
  assert.notEqual(result.kisVertexColors[center], result.kisVertexColors[red]);
  assert.notEqual(result.kisVertexColors[center], result.kisVertexColors[green]);
  for (const family of ['red', 'green']) {
    const colors = graph.edges.flatMap((e, i) => e.family === family ? [result.originalColors[i]] : []);
    assert.equal(new Set(colors).size, 1);
  }
});
test('vertex custom, source-derived and auto contrast colors are independent of line treatment', () => {
  assert.equal(displayVertexColor('#ff0000', { ...originalVertexDefaults, mode: 'source' }, bg), '#ff0000');
  assert.equal(displayVertexColor('#ff0000', { ...originalVertexDefaults, mode: 'custom', color: '#445566' }, bg), '#445566');
  assert.equal(displayVertexColor('#ff0000', originalVertexDefaults, bg), '#ffffff');
});
test('SVG renderer wires independent widths, opacity, outlines and custom vertex colors', () => {
  const graph = buildGrid(packet), applied = kisGraph(graph);
  const props = {
    graph: applied, originalGraph: graph, originalStyle: { ...original, width: 4, opacity: .25, outline: true },
    conwayStyle: { ...conway, width: 7, opacity: .7 }, originalVertices: { ...originalVertexDefaults, mode: 'custom' as const, color: '#123456' },
    conwayVertices: { ...conwayVertexDefaults, mode: 'custom' as const, color: '#abcdef' },
    faceColors: applied.faces.map(() => '#eeccaa'), fillOpacity: .5, showCells: true, showVerts: true, dark: true,
  };
  const markup = renderToStaticMarkup(createElement(ConwayDrawing, props));
  assert.match(markup, /opacity="0.25" data-testid="drawing-original-lines"/);
  assert.match(markup, /opacity="0.7" data-testid="drawing-conway-lines"/);
  assert.match(markup, /stroke-width="4"/); assert.match(markup, /stroke-width="7"/);
  assert.match(markup, /stroke-width="6.2"/); // optional 2.2px outline behind 4px source stroke
  assert.match(markup, /fill="#123456"/); assert.match(markup, /stroke="#abcdef"/);
  const hidden = renderToStaticMarkup(createElement(ConwayDrawing, {
    ...props, originalStyle: { ...original, width: 0, outline: true },
    conwayVertices: { ...conwayVertexDefaults, size: 0 },
  }));
  assert.doesNotMatch(hidden, /data-testid="drawing-original-lines"/);
  assert.doesNotMatch(hidden, /data-vertex-kind="conway"/);
  assert.match(hidden, /data-testid="drawing-conway-lines"/);
});

test('visibility switches independently hide every line and vertex layer without changing styles', () => {
  const graph = buildGrid(packet), applied = kisGraph(graph);
  const props = {
    graph: applied, originalGraph: graph, originalStyle: original, conwayStyle: conway,
    originalVertices: originalVertexDefaults, conwayVertices: conwayVertexDefaults,
    faceColors: applied.faces.map(() => '#eeccaa'), fillOpacity: .6, showCells: true, showVerts: true, dark: true,
  };
  const all = { originalLines: true, conwayLines: true, originalVertices: true, conwayVertices: true };
  const markers = {
    originalLines: 'data-testid="drawing-original-lines"', conwayLines: 'data-testid="drawing-conway-lines"',
    originalVertices: 'data-vertex-kind="original"', conwayVertices: 'data-vertex-kind="conway"',
  };
  const before = JSON.stringify(props);
  for (const key of Object.keys(all) as (keyof typeof all)[]) {
    const markup = renderToStaticMarkup(createElement(ConwayDrawing, { ...props, visibility: { ...all, [key]: false } }));
    assert.ok(!markup.includes(markers[key]), `${key} should be hidden`);
    for (const other of Object.keys(all) as (keyof typeof all)[]) if (other !== key)
      assert.ok(markup.includes(markers[other]), `${other} should remain visible`);
    assert.match(markup, /data-testid="drawing-filled-cells"/);
  }
  const blank = renderToStaticMarkup(createElement(ConwayDrawing, {
    ...props, visibility: { originalLines: false, conwayLines: false, originalVertices: false, conwayVertices: false },
  }));
  assert.doesNotMatch(blank, /<line|<circle/); assert.match(blank, /<polygon/);
  const noVertices = renderToStaticMarkup(createElement(ConwayDrawing, { ...props, showVerts: false, visibility: all }));
  assert.doesNotMatch(noVertices, /<circle/); assert.match(noVertices, /<line/);
  assert.equal(JSON.stringify(props), before);
});
