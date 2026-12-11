import React, { useMemo } from 'react';
import type { PolyhedronRenderData } from './polyhedronAdapter';
import { getConwayGenerationSummary, paletteTextColor } from './polyhedron-palette';

export default function ConwayColorLegend({ data, colors }: { data: PolyhedronRenderData; colors: string[] }) {
  const generations = useMemo(() => getConwayGenerationSummary(data), [data]);
  const active = generations.filter(generation => generation.faceCount > 0);
  const total = active.reduce((sum, generation) => sum + generation.faceCount, 0);
  return (
    <section aria-label="Conway generation color assignments" className="space-y-2 text-xs">
      <p className="text-slate-300" role="status">
        {active.length === 1
          ? `All ${total} displayed faces are assigned to ${active[0].label}. One generation color is expected.`
          : `${active.length} active generations across ${total} displayed faces.`}
        {' '}Colors follow generation history, not adjacent faces.
      </p>
      <div className="flex flex-wrap gap-2">
        {generations.map(({ stage, label, faceCount }) => {
          const color = colors[stage % colors.length] ?? '#ffffff';
          return (
            <span key={`${stage}-${label}`} className="rounded border px-2 py-1"
              title={faceCount ? `Generation ${stage + 1}: ${faceCount} displayed polygon faces` : 'No displayed faces use this generation'}
              style={{ background: faceCount ? color : '#132027',
                color: faceCount ? paletteTextColor(color) : '#94a3b8', borderColor: '#94a3b855' }}>
              {label} · {faceCount} {faceCount === 1 ? 'face' : 'faces'}{faceCount ? '' : ' (unused)'}
            </span>
          );
        })}
      </div>
      {active.length > colors.length && (
        <p className="text-slate-400">Some generations share a color because this palette has only {colors.length} colors.</p>
      )}
    </section>
  );
}
