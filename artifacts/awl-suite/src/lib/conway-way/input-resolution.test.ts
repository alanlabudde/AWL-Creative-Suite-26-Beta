import { describe, expect, it } from 'vitest';
import { simplifyGridPacketForResolution } from './input-resolution';
import { buildGrid, type GridPacket } from './geometry';

const packet = (patch: Partial<GridPacket> = {}): GridPacket => ({
  format: 'conway-way-grid', version: 1, source: 'test', width: 600, height: 600,
  segments: [], ...patch,
});

describe('Conway input resolution', () => {
  it('preserves the full packet at 100% detail', () => {
    const source = packet({ segments: [{ a: { x: 0, y: 0 }, b: { x: 300, y: 0 }, color: '#112233', family: 'line' }] });
    const result = simplifyGridPacketForResolution(source, 100);
    expect(result.packet.segments).toEqual(source.segments);
    expect(result.workingPoints).toBe(result.sourcePoints);
  });

  it('merges a collinear degree-two split without dropping the line', () => {
    const source = packet({ segments: [
      { a: { x: 0, y: 100 }, b: { x: 100, y: 100 }, color: '#112233', family: 'rail' },
      { a: { x: 100, y: 100 }, b: { x: 200, y: 100 }, color: '#112233', family: 'rail' },
    ] });
    const result = simplifyGridPacketForResolution(source, 50);
    expect(result.packet.segments).toHaveLength(1);
    expect(result.packet.segments[0]).toMatchObject({ color: '#112233', family: 'rail' });
    expect(result.packet.segments[0].a).toEqual({ x: 0, y: 100 });
    expect(result.packet.segments[0].b).toEqual({ x: 200, y: 100 });
  });

  it('keeps junctions and differently styled line ancestry intact', () => {
    const source = packet({ segments: [
      { a: { x: 0, y: 100 }, b: { x: 100, y: 100 }, color: '#112233', family: 'rail' },
      { a: { x: 100, y: 100 }, b: { x: 200, y: 100 }, color: '#112233', family: 'rail' },
      { a: { x: 100, y: 100 }, b: { x: 100, y: 200 }, color: '#112233', family: 'crossing' },
      { a: { x: 200, y: 100 }, b: { x: 300, y: 100 }, color: '#ff0000', family: 'rail' },
    ] });
    const result = simplifyGridPacketForResolution(source, 50);
    expect(result.packet.segments).toHaveLength(4);
    expect(result.packet.segments.some(segment => segment.color === '#ff0000')).toBe(true);
  });

  it('removes redundant nearly-collinear ring vertices and preserves corners and area orientation', () => {
    const source = packet({ polygons: [[
      { x: 0, y: 0 }, { x: 100, y: 0.2 }, { x: 200, y: 0 }, { x: 200, y: 200 }, { x: 0, y: 200 },
    ]] });
    const result = simplifyGridPacketForResolution(source, 50);
    expect(result.packet.polygons?.[0]).toHaveLength(4);
    expect(result.packet.polygons?.[0]).toContainEqual({ x: 200, y: 200 });
    expect(result.packet.polygons?.[0]).toContainEqual({ x: 0, y: 200 });
    expect(result.workingPoints).toBeLessThan(result.sourcePoints);
  });

  it('keeps the Conway face count when simplifying a matching polygon boundary', () => {
    const points = [
      { x: 20, y: 20 }, { x: 100, y: 20.2 }, { x: 180, y: 20 },
      { x: 180, y: 180 }, { x: 20, y: 180 },
    ];
    const source = packet({
      width: 200, height: 200,
      segments: points.map((a, i) => ({ a, b: points[(i + 1) % points.length], color: '#112233', family: 'outline' })),
      polygons: [points],
    });
    const originalFaces = buildGrid(source).faces.length;
    const reduced = simplifyGridPacketForResolution(source, 50).packet;
    expect(buildGrid(reduced).faces).toHaveLength(originalFaces);
    expect(reduced.polygons?.[0]).toHaveLength(4);
  });

  it('keeps a small polygon intact when the coarse tolerance could collapse it', () => {
    const source = packet({ polygons: [[
      { x: 10, y: 10 }, { x: 10.5, y: 10 }, { x: 10.5, y: 10.5 }, { x: 10, y: 10.5 },
    ]] });
    const result = simplifyGridPacketForResolution(source, 0);
    expect(result.packet.polygons?.[0]).toHaveLength(4);
  });

  it('does not mutate the retained source packet', () => {
    const source = packet({ polygons: [[
      { x: 0, y: 0 }, { x: 100, y: 0.2 }, { x: 200, y: 0 }, { x: 200, y: 200 }, { x: 0, y: 200 },
    ]] });
    const original = JSON.stringify(source);
    simplifyGridPacketForResolution(source, 50);
    expect(JSON.stringify(source)).toBe(original);
  });
});
