import type { GridPacket, Point } from '../geometry';

export type DrawingPoint = { x: number; y: number; time?: number; speed?: number; width?: number; color?: string; opacity?: number };
export type RecordedStroke = {
  id: string; source: string; points: DrawingPoint[]; color: string; opacity: number;
  width: number; closed?: boolean; seed: number; blendMode?: GlobalCompositeOperation | 'invert';
  /** Full source samples when points is a derived simplification; absent means points are the master. */
  masterPoints?: DrawingPoint[];
  /** Points are already continuous (unwrapped) torus coordinates; preparation must not re-unwrap them. */
  continuous?: boolean;
};
export type DrawingDocument = {
  format: 'awl-drawing'; version: 1; width: number; height: number; seed: number;
  strokes: RecordedStroke[]; rasterNotice?: string;
};
export type RibbonSettings = {
  width: number; minWidth: number; maxWidth: number;
  widthMode: 'constant' | 'velocity' | 'curvature'; reverse: boolean; smoothing: number;
  spacingMode: 'regular' | 'golden'; spacing: number; minGap: number; maxGap: number;
  goldenSpread: number; seed: number; taperTips: boolean; cap: 'butt' | 'square';
};
export type DrawingSettings = {
  tolerance: number; minimumFeature: number; removeTinyLoops: boolean;
  /** Seal only unambiguous, nearby vector endpoints into closed regions during preparation. */
  sealNearbyEndpoints: boolean;
  /** Maximum endpoint gap as a percent of the shorter drawing-frame side. */
  endpointJoinPercent: number;
  interpretation: 'lines' | 'ribbons'; ribbon: RibbonSettings;
};
export const defaultDrawingSettings: DrawingSettings = {
  tolerance: 0, minimumFeature: 0, removeTinyLoops: false, sealNearbyEndpoints: false, endpointJoinPercent: 0, interpretation: 'lines',
  ribbon: { width: 20, minWidth: 4, maxWidth: 40, widthMode: 'constant', reverse: false,
    smoothing: .4, spacingMode: 'regular', spacing: 40, minGap: 10, maxGap: 100,
    goldenSpread: 2, seed: 12345, taperTips: false, cap: 'butt' },
};
export type PreparedDrawing = {
  packet: GridPacket; sourcePoints: number; workingPoints: number; cells: number;
  warnings: string[]; previewPaths: RecordedStroke[];
  /** Already computed in the geometry worker; never rebuild the arrangement on the UI thread. */
  previewPartitions?: { a: Point; b: Point }[];
};
export type PreparationProgress = (text: string) => void;
