/**
 * Filled faces can clip a coplanar wide line across its width. Bias their
 * rasterized depth, not their positions or the lines, only in Overlay mode.
 */
export function wireOverlayDepth(displayMode: string, lineWidth: number) {
  const enabled = displayMode === 'overlay';
  const width = Number.isFinite(lineWidth) ? Math.min(111, Math.max(.25, lineWidth)) : 1.5;
  return {
    polygonOffset: enabled,
    // The depth slope can run diagonally across a half-width of screen pixels.
    polygonOffsetFactor: enabled ? Math.max(1, width * Math.SQRT2 / 2 + 1) : 0,
    polygonOffsetUnits: enabled ? 1 : 0,
  };
}
