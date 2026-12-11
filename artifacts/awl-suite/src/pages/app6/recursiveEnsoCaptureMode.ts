export type RecursiveEnsoCaptureMode = "motif" | "guide" | null;
export type ManualDrawRoute = "freehand" | "bezier" | "line-segment";

export function getManualDrawRoute(
  captureMode: RecursiveEnsoCaptureMode,
  bezierMode: boolean,
  lineSegMode: boolean,
): ManualDrawRoute {
  if (captureMode !== null) return "freehand";
  if (bezierMode) return "bezier";
  if (lineSegMode) return "line-segment";
  return "freehand";
}
