export const FRAME_BAR_HEIGHT = 40;
/** Vertical band kept free above the frame for the bar (bar + 4px gaps). */
export const FRAME_TOP_RESERVE = FRAME_BAR_HEIGHT + 8;

/** Frame origin inside the window-sized canvas: centred horizontally, centred vertically in
 *  the space below the reserved bar band. Never above the band; raster size is untouched. */
export function frameOffset(canvasW: number, canvasH: number, frameW: number, frameH: number) {
  return {
    x: (canvasW - frameW) / 2,
    y: FRAME_TOP_RESERVE + Math.max(0, (canvasH - FRAME_TOP_RESERVE - frameH) / 2),
  };
}

/** Screen-space rect of the visible frame; canvas origin is absolute, frame sits at the offset. */
export function computeFrameRect(
  canvas: { width: number; height: number; getBoundingClientRect(): { left: number; top: number; width: number; height: number } } | null,
  off: { x: number; y: number }, w: number, h: number,
) {
  if (!canvas) return { left: off.x, top: off.y, width: w, height: h };
  const b = canvas.getBoundingClientRect();
  const sx = canvas.width ? b.width / canvas.width : 1;
  const sy = canvas.height ? b.height / canvas.height : 1;
  return { left: b.left + off.x * sx, top: b.top + off.y * sy, width: w * sx, height: h * sy };
}

/** Bar sits directly above the frame (4px gap), clamped horizontally into view. */
export function placeBar(rect: { left: number; top: number; width: number }, vw: number) {
  const top = Math.max(4, rect.top - FRAME_BAR_HEIGHT - 4);
  const left = Math.max(4, rect.left);
  const width = Math.max(200, Math.min(rect.width, vw - left - 4));
  return { top, left, width };
}

export const HELP_ITEMS: [string, string][] = [
  ['Original / Railroad', 'Original shows your painting. Railroad redraws recorded paths as rails; painting bytes are untouched and saves export the rails.'],
  ['Width and spacing', 'Rail settings (panel) and Drawing to Conway share track width, width mode, tie spacing and gaps.'],
  ['Simplify', 'Simplify changes the Conway conversion preview only; the painting and master recording stay full detail (Railroad live view too). 0 = original.'],
  ['Conway', 'The drawing is cut flat at the frame bounding box, not transformed as a true torus. Seam crossings are cut at the frame; opposite edges are not periodic neighbors. Negative space inside the frame becomes regions.'],
  ['Save', 'JPEG 95% saves the frame. Save drawing in the workbench keeps the vector master and settings as JSON.'],
  ['Clear / Undo', 'Clear takes a snapshot first; Undo (or triple tap) brings the artwork and record back.'],
];

export type Rect = { left: number; top: number; width: number; height: number };
export const PANEL_HEADER = 32;
export const PANEL_GAP = 6;

/** Where the controls panel actually renders. `want` is the user/default position. If the
 *  panel (full height when expanded, header when collapsed) would intersect the toolbar in
 *  screen space, it is pushed below the toolbar bottom + gap. Result is clamped into view. */
export function resolvePanelPos(
  want: { x: number; y: number }, panel: { width: number; height: number },
  bar: Rect | null, vw: number, vh: number,
) {
  const x = Math.min(Math.max(0, want.x), Math.max(0, vw - Math.min(panel.width, 120)));
  let y = Math.min(Math.max(0, want.y), Math.max(0, vh - PANEL_HEADER));
  if (bar) {
    const hOverlap = x < bar.left + bar.width && x + panel.width > bar.left;
    const vOverlap = y < bar.top + bar.height && y + panel.height > bar.top;
    if (hOverlap && vOverlap) y = bar.top + bar.height + PANEL_GAP;
  }
  y = Math.min(y, Math.max(0, vh - PANEL_HEADER));
  /** Scroll body height so lower controls stay reachable from the current position. */
  const bodyMax = Math.max(80, vh - y - PANEL_HEADER - 8);
  return { x, y, bodyMax };
}
