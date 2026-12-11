import React from 'react';
import assert from 'node:assert/strict';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { Color } from 'three';
import ConwayColorLegend from './ConwayColorLegend';
import { buildPolyhedronRenderData, buildGeneratedConwayRenderData } from './polyhedronAdapter';
import {
  buildFaceColorAttribute, colorPolyhedronFaces, getPaletteSwatches,
  getConwayGenerationSummary, paletteTextColor, POLYHEDRON_PALETTES,
} from './polyhedron-palette';
import { currentStageMesh } from './sdf-workshop/libraryStage';
import { workshopMeshToRenderData } from './sdf-workshop/stageAdapter';

test('GPU palette attributes match Three linear-light colors, including the sRGB transfer threshold', () => {
  const swatches = ['#000000', '#ffffff', '#1769aa', '#ef3340', '#f6c700', '#808080', '#0a0a0a', '#0b0b0b'];
  const faces = Uint32Array.from(swatches.flatMap((_, face) => [face, face, face]));
  const attributes = buildFaceColorAttribute(swatches, faces);
  faces.forEach((face, vertex) => {
    const expected = new Color(swatches[face]);
    [expected.r, expected.g, expected.b].forEach((channel, axis) => {
      assert.ok(Math.abs(attributes[vertex * 3 + axis] - channel) < 4e-8);
    });
  });
  assert.ok(Math.abs(attributes[6 * 9] - 10 / 255 / 12.92) < 1e-8);
});

test('screen swatches remain sRGB, while Vivid updates both swatches and GPU colors without altering overrides', () => {
  const normal = getPaletteSwatches('primaries', undefined, 0);
  assert.deepEqual(normal, POLYHEDRON_PALETTES.primaries);
  const vivid = getPaletteSwatches('primaries', undefined, 0, true);
  assert.notDeepEqual(vivid, normal);
  assert.notDeepEqual(buildFaceColorAttribute(vivid, new Uint32Array([0, 1, 2])),
    buildFaceColorAttribute(normal, new Uint32Array([0, 1, 2])));
  const overrides = ['#335577', '#aa7755', '#88aa99'], before = [...overrides];
  assert.deepEqual(getPaletteSwatches('primaries', overrides, 0), overrides);
  getPaletteSwatches('primaries', overrides, 40, true);
  assert.deepEqual(overrides, before);
  assert.equal(paletteTextColor('#ffffff'), '#071117');
  assert.equal(paletteTextColor('#1769aa'), '#ffffff');
});

test('Conway legend counts real displayed polygons, not rendering triangles or hidden faces', () => {
  const d = buildPolyhedronRenderData('D');
  assert.equal(getConwayGenerationSummary(d)[0].faceCount, 12);
  const ambo = getConwayGenerationSummary(buildPolyhedronRenderData('aD'));
  assert.deepEqual(ambo.map(row => [row.label, row.faceCount]), [['Seed', 12], ['Ambo', 20]]);
  const hidden = getConwayGenerationSummary({
    conwayStageLabels: ['Seed', 'Ambo'], faceBirthStages: new Uint8Array([0, 1]),
    fillFaceIndices: new Uint32Array([0, 0, 0, 0, 0, 0]),
  });
  assert.deepEqual(hidden.map(row => row.faceCount), [1, 0]);
});

test('Snub and Dual explain legitimate single-generation colors, without inventing face-family colors', () => {
  const snub = buildPolyhedronRenderData('sD');
  assert.deepEqual(getConwayGenerationSummary(snub).map(row => [row.label, row.faceCount]),
    [['Seed', 0], ['Gyro', 0], ['Dual', 92]]);
  assert.equal(new Set(colorPolyhedronFaces(snub, 'conway', 'primaries')).size, 1);
  const markup = renderToStaticMarkup(<ConwayColorLegend data={snub} colors={POLYHEDRON_PALETTES.primaries} />);
  const text = markup.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
  assert.ok(text.includes('All 92 displayed faces are assigned to Dual. One generation color is expected.'));
  assert.ok(text.includes('Seed · 0 faces (unused)'));
  assert.ok(text.includes('Gyro · 0 faces (unused)'));
  assert.ok(text.includes('Dual · 92 faces'));
  assert.deepEqual(getConwayGenerationSummary(buildPolyhedronRenderData('dD')).map(row => row.faceCount), [0, 20]);
});

test('separately applied and Stage-round-tripped Ambo preserve earlier generations without changing the source', () => {
  const source = buildPolyhedronRenderData('aD'), before = JSON.stringify(source);
  const expected = buildPolyhedronRenderData('aaD');
  const direct = buildGeneratedConwayRenderData(source, 'a', 'aasdf:color-check');
  const staged = workshopMeshToRenderData(currentStageMesh(source, [1, 1, 1]), 'sdf:color-check');
  const later = buildGeneratedConwayRenderData(staged, 'a', 'aasdf:staged-color-check');
  for (const data of [direct, later]) {
    assert.deepEqual(data.conwayStageLabels, expected.conwayStageLabels);
    assert.deepEqual(data.faceBirthStages, expected.faceBirthStages);
    assert.deepEqual(getConwayGenerationSummary(data).map(row => row.faceCount), [12, 20, 30]);
    assert.equal(new Set(colorPolyhedronFaces(data, 'conway', 'primaries')).size, 3);
  }
  assert.deepEqual(later.vertices, direct.vertices);
  assert.deepEqual(later.faces, direct.faces);
  assert.equal(JSON.stringify(source), before);
});

test('one submitted chain and separately submitted operators retain the same face history', () => {
  const source = buildPolyhedronRenderData('D');
  const chain = buildGeneratedConwayRenderData(source, 'aa', 'aasdf:chain');
  const first = buildGeneratedConwayRenderData(source, 'a', 'asdf:first');
  const separate = buildGeneratedConwayRenderData(first, 'a', 'aasdf:separate');
  assert.deepEqual(separate.faceBirthStages, chain.faceBirthStages);
  assert.deepEqual(separate.conwayStageLabels, chain.conwayStageLabels);
});
