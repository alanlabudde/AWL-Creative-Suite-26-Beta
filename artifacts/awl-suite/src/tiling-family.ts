import type { Point2 } from '@/spectre-geometry';

/**
 * The renderer-facing contract for exact polygon tiling families.
 *
 * A family owns its mathematics and patch generation. The shared inspector
 * only knows how to project, shade, and draw polygons. This keeps substitution
 * systems, multigrids, and future fold families interchangeable.
 */
export type PolygonTile = {
  id: string;
  kind: string;
  vertices: readonly Point2[];
  /** Open paths may bend at contact gates without treating those gates as cell centers. */
  markerVertices?: readonly Point2[];
  center: Point2;
  orientation: number;
  hand?: 0 | 1;
  generation?: number;
  parentId?: string;
};

export type PolygonTilingFamily<TTile extends PolygonTile = PolygonTile> = {
  id: string;
  name: string;
  symmetryOrder: number;
  kindLabels: Readonly<Record<string, string>>;
  createPatch: (level: number) => readonly TTile[];
};