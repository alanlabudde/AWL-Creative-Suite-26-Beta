import type { VertexRingAnalysisState } from './hooks/use-vertex-ring-analysis';
import type { RingPoint, VertexGeometry, VertexRingStyle } from './vertex-rings';
import {
  spectreBlendSourceColor,
  spectreCompositeOperation,
  type VertexOverlayBlendMode,
} from './spectre-palette';

type ScreenPoint = { x: number; y: number; visible?: boolean };
export function drawVertexRings(
  context: CanvasRenderingContext2D,
  geometry: VertexGeometry,
  project: (point: RingPoint) => ScreenPoint,
  style: VertexRingStyle,
  showVertices: boolean,
  state: VertexRingAnalysisState,
  width: number,
  height: number,
  cleanExport = false,
  blendMode: VertexOverlayBlendMode = 'source-over',
) {
  if (!showVertices && !style.secondaryVertices && !style.rings) return;
  context.save();
  context.globalAlpha = 1;
  context.filter = 'none';
  context.globalCompositeOperation = spectreCompositeOperation(blendMode);
  context.lineJoin = 'round';
  context.lineCap = 'round';
  const radius = style.radius * geometry.edgeLength;
  const analysis = state.analysis;
  if (style.rings && style.ringWidth > 0 && radius > 0) geometry.vertices.forEach((point, index) => {
    const hits = analysis?.counts[index] ?? 0;
    const strongest = !!analysis && analysis.maxHits > 0 && hits === analysis.maxHits;
    if (style.strongestOnly && !strongest) return;
    const center = project(point);
    const cardinal = [
      project({ x: point.x + radius, y: point.y, z: point.z }),
      project({ x: point.x - radius, y: point.y, z: point.z }),
      project({ x: point.x, y: point.y + radius, z: point.z }),
      project({ x: point.x, y: point.y - radius, z: point.z }),
    ];
    if (center.visible !== false && cardinal.every(p => p.visible !== false)) {
      const reach = Math.max(...cardinal.map(p => Math.hypot(p.x - center.x, p.y - center.y))) * 2 + style.ringWidth;
      if (center.x + reach < 0 || center.x - reach > width || center.y + reach < 0 || center.y - reach > height) return;
    }
    context.strokeStyle = spectreBlendSourceColor(
      strongest && style.highlightStrongest ? style.peakColor : style.ringColor,
      blendMode,
    );
    context.lineWidth = style.ringWidth;
    context.beginPath();
    let connected = false;
    for (let segment = 0; segment <= 48; segment += 1) {
      const angle = segment / 48 * Math.PI * 2;
      const p = project({ x: point.x + radius * Math.cos(angle), y: point.y + radius * Math.sin(angle), z: point.z });
      if (p.visible === false || !Number.isFinite(p.x + p.y)) { connected = false; continue; }
      if (connected) context.lineTo(p.x, p.y);
      else context.moveTo(p.x, p.y);
      connected = true;
    }
    context.stroke();
    if (style.showCounts && hits > 0 && center.visible !== false && center.x >= 0 && center.x <= width && center.y >= 0 && center.y <= height) {
      context.font = '11px ui-monospace, monospace';
      context.lineWidth = 3;
      context.strokeStyle = '#101820';
      context.strokeText(String(hits), center.x + style.diameter / 2 + 3, center.y - 4);
      context.fillStyle = strongest ? style.peakColor : style.ringColor;
      context.fillText(String(hits), center.x + style.diameter / 2 + 3, center.y - 4);
    }
  });
  if (style.secondaryVertices && style.secondaryDiameter > 0 && style.secondaryOpacity > 0) {
    context.fillStyle = spectreBlendSourceColor(style.secondaryColor, blendMode);
    context.globalAlpha = Math.max(0, Math.min(1, style.secondaryOpacity));
    geometry.vertices.forEach(point => {
      const p = project(point);
      const radius = style.secondaryDiameter / 2;
      if (p.visible === false || p.x < -radius || p.y < -radius || p.x > width + radius || p.y > height + radius) return;
      context.beginPath();
      context.arc(p.x, p.y, radius, 0, Math.PI * 2);
      context.fill();
    });
  }
  if (showVertices && style.diameter > 0 && style.opacity > 0) {
    context.fillStyle = spectreBlendSourceColor(style.color, blendMode);
    context.globalAlpha = Math.max(0, Math.min(1, style.opacity));
    geometry.vertices.forEach(point => {
      const p = project(point);
      if (p.visible === false || p.x < -style.diameter || p.y < -style.diameter || p.x > width + style.diameter || p.y > height + style.diameter) return;
      context.beginPath();
      context.arc(p.x, p.y, style.diameter / 2, 0, Math.PI * 2);
      context.fill();
    });
  }
  context.globalCompositeOperation = 'source-over';
  context.globalAlpha = 1;
  if (style.rings && !cleanExport && (state.pending || state.error || style.showCounts)) {
    const text = state.error ? `RING ANALYSIS ERROR: ${state.error}`
      : state.pending ? 'Counting vertex rings…'
        : `${geometry.vertices.length.toLocaleString()} UNIQUE VERTICES · MAX ${analysis?.maxHits ?? 0} HITS · ${analysis?.leaders ?? 0} STRONGEST`;
    context.font = '11px ui-monospace, monospace';
    context.fillStyle = 'rgba(5,12,20,0.85)';
    context.fillRect(8, 8, Math.min(width - 16, context.measureText(text).width + 12), 22);
    context.fillStyle = state.error ? '#ff8b8b' : '#f8fafc';
    context.fillText(text, 14, 23, Math.max(1, width - 28));
  }
  context.restore();
}
