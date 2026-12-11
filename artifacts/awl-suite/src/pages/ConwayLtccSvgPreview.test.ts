import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ConwayLtccSvgPreview from './ConwayLtccSvgPreview';
import { buildHalfEdgeMesh } from '../lib/ltcc/seeds';

function renderImportedFrameViewBox(offset: number): string {
  const mesh = buildHalfEdgeMesh([
    { x: offset, y: offset, z: 0 },
    { x: offset + 80, y: offset, z: 0 },
    { x: offset + 80, y: offset + 80, z: 0 },
    { x: offset, y: offset + 80, z: 0 },
  ], [[0, 1, 2, 3]]);
  const props: ComponentProps<typeof ConwayLtccSvgPreview> = {
    mesh,
    sourceMesh: mesh,
    viewMode: 'overlay',
    engineKind: 'straight',
    boundary: 'frame-lock',
    tilePreview: false,
    frameWidth: 600,
    frameHeight: 600,
    baseOpacity: 1,
    sourceBlur: 0,
    resultOpacity: 1,
    resultBlur: 0,
    showFills: true,
    lineWidth: 2,
    sourceLineWidth: 2,
    sourceColorMode: 'source',
    sourceStrokeColor: '#ffffff',
    sourceOutline: false,
    sourceOutlineWidth: 2,
    sourceOutlineColorMode: 'contrast',
    sourceOutlineColor: '#000000',
    resultColorMode: 'source',
    resultStrokeColor: '#ffffff',
    resultOutline: false,
    resultOutlineWidth: 2,
    resultOutlineColorMode: 'contrast',
    resultOutlineColor: '#000000',
    backgroundColor: '#111111',
    svgRef: { current: null },
    onCropChange: () => {},
  };
  const markup = renderToStaticMarkup(createElement(ConwayLtccSvgPreview, props));
  const viewBox = markup.match(/viewBox="([^"]+)"/)?.[1];
  assert.ok(viewBox, 'LTCC preview renders an SVG viewBox');
  return viewBox;
}

test('an imported LTCC preview stays anchored to its source frame as geometry bounds change', () => {
  assert.equal(renderImportedFrameViewBox(10), renderImportedFrameViewBox(240));
});
