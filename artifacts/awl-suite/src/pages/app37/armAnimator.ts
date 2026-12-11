/**
 * armAnimator.ts
 * Draws the mechanical arm overlay onto an overlay canvas.
 *
 * Positions are raw (uncentred) — the pivot sits at (0,0) raw,
 * which maps to the display centre at (tileCenterX, tileCenterY).
 */

export type ArmColor = 'blue' | 'orange';

/**
 * Draws the compound arm from pivot → joint 1 tip → joint 2 tip → …
 * The final tip gets a non-repro blue crosshair.
 *
 * @param ctx             The overlay canvas 2D context
 * @param jointPositions  Cumulative uncentred tip positions
 * @param displayScale    torusTileDisplaySize / torusSize
 * @param tileCenterX     Display-canvas X of the arm pivot
 * @param tileCenterY     Display-canvas Y of the arm pivot
 * @param armColor        'blue' (Arm A, default) or 'orange' (Arm B)
 * @param drawCrosshair   Draw crosshair at final tip (default true)
 */
export function drawArm(
  ctx: CanvasRenderingContext2D,
  jointPositions: { x: number; y: number }[],
  displayScale: number,
  tileCenterX: number,
  tileCenterY: number,
  armColor: ArmColor = 'blue',
  drawCrosshair = true,
): void {
  if (jointPositions.length === 0) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const isOrange = armColor === 'orange';
  const segColor  = isOrange ? 'rgba(255,170,60,0.80)' : 'rgba(140,200,255,0.75)';
  const tipColor  = isOrange ? '#ffaa30'               : '#ff5050';
  const dotColor  = isOrange ? 'rgba(255,170,60,0.90)' : '#8cc8ff';

  // Build display-space points: pivot first, then each joint tip
  const points: { x: number; y: number }[] = [
    { x: tileCenterX, y: tileCenterY },
    ...jointPositions.map(p => ({
      x: tileCenterX + p.x * displayScale,
      y: tileCenterY + p.y * displayScale,
    })),
  ];

  // Thicker base: 3px minimum so arms are clearly visible
  const lw = Math.max(3, 3 * displayScale);

  // Draw arm segments
  for (let i = 0; i < points.length - 1; i++) {
    const isLast = i === points.length - 2;
    ctx.strokeStyle = isLast ? tipColor : segColor;
    ctx.lineWidth   = isLast ? lw * 1.2 : lw;
    ctx.beginPath();
    ctx.moveTo(points[i].x, points[i].y);
    ctx.lineTo(points[i + 1].x, points[i + 1].y);
    ctx.stroke();
  }

  // Draw joint dots (skip the pivot)
  for (let i = 1; i < points.length; i++) {
    const isLast = i === points.length - 1;
    const r = isLast ? Math.max(4, 4 * displayScale) : Math.max(3, 3 * displayScale);
    ctx.fillStyle = isLast ? tipColor : dotColor;
    ctx.beginPath();
    ctx.arc(points[i].x, points[i].y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Non-repro blue crosshair at the final tip
  if (drawCrosshair && points.length >= 2) {
    const tip = points[points.length - 1];
    const crossSize = Math.max(14, 14 * displayScale);
    ctx.strokeStyle = 'rgba(68, 102, 255, 0.85)';
    ctx.lineWidth = Math.max(1.5, 1.5 * displayScale);
    ctx.lineCap = 'square';
    // Horizontal bar
    ctx.beginPath();
    ctx.moveTo(tip.x - crossSize, tip.y);
    ctx.lineTo(tip.x + crossSize, tip.y);
    ctx.stroke();
    // Vertical bar
    ctx.beginPath();
    ctx.moveTo(tip.x, tip.y - crossSize);
    ctx.lineTo(tip.x, tip.y + crossSize);
    ctx.stroke();
  }

  ctx.restore();
}
