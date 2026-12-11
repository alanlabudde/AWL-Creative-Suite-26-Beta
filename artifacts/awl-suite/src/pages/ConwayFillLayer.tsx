import * as React from 'react';
import type { Graph } from '../lib/conway-way/geometry';
import type { FillStyle, PreparedFills, FillPaint } from '../lib/conway-way/fills';
export type FillLayer = { graph: Graph; style: FillStyle; prepared: PreparedFills };
export default function ConwayFillLayer({ layer, kind }: { layer: FillLayer; kind: string }) {
  const prefix = `fill-${kind}-${React.useId().replace(/:/g, '')}`;
  if (!layer.style.enabled || layer.style.opacity <= 0 || layer.prepared.error) return null;
  const gradients = new Map<FillPaint, string>();
  for (const paint of layer.prepared.paints) if (paint.gradient && !gradients.has(paint)) gradients.set(paint, `${prefix}-${gradients.size}`);
  return <g opacity={layer.style.opacity} data-testid={`drawing-${kind}-fills`}>
    <defs>{[...gradients].map(([paint, id]) => {
      const gradient = paint.gradient!;
      return <linearGradient key={id} id={id} gradientUnits="userSpaceOnUse"
        x1={gradient.x1} y1={gradient.y1} x2={gradient.x2} y2={gradient.y2}>
        {gradient.stops.map((color, i) => <stop key={i} offset={`${i * 25}%`} stopColor={color} />)}
      </linearGradient>;
    })}</defs>
    {layer.graph.faces.map((face, i) => {
      const paint = layer.prepared.paints[i];
      return <polygon key={i} points={face.map(v => `${layer.graph.vertices[v].x},${layer.graph.vertices[v].y}`).join(' ')}
        fill={paint?.gradient ? `url(#${gradients.get(paint)})` : paint?.color ?? 'transparent'}
        fillOpacity={paint?.opacity} stroke="none" />;
    })}
  </g>;
}
