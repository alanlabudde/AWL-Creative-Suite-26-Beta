import { aspectScale, type FieldSource } from "../field-playground/field-model";
import type { ContourSourceFrame, HeisenbergContourPolygon } from "./contour-overlay";
import type { TriangleArcGuide } from "./triangle-arc-guides";

export type { HeisenbergContourPolygon } from "./contour-overlay";

export type HeisenbergContourSeed = {
  sourceLabel: string;
  tileCount: number;
  sources: FieldSource[];
  triangleGuides: TriangleArcGuide[];
  sourceFrame: ContourSourceFrame;
};
export type DanzerContourSeed = HeisenbergContourSeed & { generation: number };

const keyForPoint = (point: { x: number; y: number }) =>
  `${Math.round(point.x * 1e8)},${Math.round(point.y * 1e8)}`;

/**
 * Transfer any polygon-based Heisenberg view into Contour Helper coordinates.
 * Shared tile vertices and real polygon edge midpoints are retained, while a
 * reversible uniform frame maps the generated paths back onto the source view.
 */
export function createHeisenbergContourSeed(
  polygons: readonly HeisenbergContourPolygon[],
  sourceLabel: string,
): HeisenbergContourSeed {
  const vertices = new Map<string, { x: number; y: number }>();
  polygons.forEach(polygon => polygon.vertices.forEach(point => {
    vertices.set(keyForPoint(point), point);
  }));
  const points = Array.from(vertices.values());
  if (!points.length) {
    return {
      sourceLabel,
      tileCount: polygons.length,
      sources: [],
      triangleGuides: [],
      sourceFrame: { centerX: 0, centerY: 0, scale: 1, aspect: "widescreen" },
    };
  }

  const minX = Math.min(...points.map(point => point.x));
  const maxX = Math.max(...points.map(point => point.x));
  const minY = Math.min(...points.map(point => point.y));
  const maxY = Math.max(...points.map(point => point.y));
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  const scale = Math.min(
    700 * aspectScale("widescreen") * 0.84 / Math.max(1e-9, maxX - minX),
    700 * 0.84 / Math.max(1e-9, maxY - minY),
  );
  const toFieldPoint = (point: { x: number; y: number }) => ({
    x: 0.5 + (point.x - centerX) * scale / (700 * aspectScale("widescreen")),
    y: 0.5 - (point.y - centerY) * scale / 700,
  });

  const sources = points.map((point, index) => ({
    id: index + 1,
    ...toFieldPoint(point),
    strength: 1,
    radius: 0.2,
  }));
  const sourcePointByKey = new Map(points.map(point => [keyForPoint(point), toFieldPoint(point)]));
  const edgeKeys = new Set<string>();
  const triangleGuides: TriangleArcGuide[] = [];
  for (const polygon of polygons) {
    const outline = polygon.clipVertices ?? polygon.vertices;
    for (let side = 0; side < outline.length; side += 1) {
      const first = outline[side];
      const second = outline[(side + 1) % outline.length];
      const firstKey = keyForPoint(first);
      const secondKey = keyForPoint(second);
      const edgeKey = firstKey < secondKey ? `${firstKey}|${secondKey}` : `${secondKey}|${firstKey}`;
      if (edgeKeys.has(edgeKey)) continue;
      edgeKeys.add(edgeKey);
      const a = sourcePointByKey.get(firstKey);
      const b = sourcePointByKey.get(secondKey);
      if (!a || !b) continue;
      const x = ((a.x + b.x) / 2) * aspectScale("widescreen") * 700;
      const y = ((a.y + b.y) / 2) * 700;
      const edgeLength = Math.hypot(
        (b.x - a.x) * aspectScale("widescreen") * 700,
        (b.y - a.y) * 700,
      );
      if (edgeLength > 1e-8) triangleGuides.push({ x, y, edgeLength });
    }
  }

  return {
    sourceLabel,
    tileCount: polygons.length,
    sources,
    triangleGuides,
    sourceFrame: {
      centerX, centerY, scale, aspect: "widescreen",
      clipPolygons: polygons.map(polygon => polygon.clipVertices ?? polygon.vertices),
    },
  };
}

export function createDanzerContourSeed(
  triangles: readonly HeisenbergContourPolygon[],
  generation: number,
): DanzerContourSeed {
  return {
    ...createHeisenbergContourSeed(triangles, `Danzer · L${generation}`),
    generation,
  };
}
