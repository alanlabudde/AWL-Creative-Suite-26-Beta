import type { VertexRingStyle } from '@/vertex-rings';

export function VertexRingControls({ style, onChange, showVertices, onShowVertices, diameterScale = 1 }: {
  style: VertexRingStyle; onChange: (value: VertexRingStyle) => void;
  showVertices: boolean; onShowVertices: (value: boolean) => void;
  diameterScale?: number;
}) {
  const update = (value: Partial<VertexRingStyle>) => onChange({ ...style, ...value });
  const visibleDiameter = style.diameter * diameterScale;
  const slider = (label: string, value: number, min: number, max: number, step: number, change: (value: number) => void, unit: string) => (
    <label style={{ display: 'grid', gap: 3, fontSize: 10 }}>
      <span>{label}: <b>{value.toFixed(step < 0.01 ? 3 : step < 1 ? 2 : 0)} {unit}</b></span>
      <input type="range" aria-label={label} value={value} min={min} max={max} step={step}
        onChange={event => change(Number(event.target.value))}
        style={{ width: '100%', accentColor: '#38bdf8', margin: '5px 0', minHeight: 20 }} />
    </label>
  );
  const opacitySlider = (label: string, value: number, change: (value: number) => void) => (
    slider(label, Math.round(value * 100), 0, 100, 1, percent => change(percent / 100), '%')
  );
  const color = (label: string, value: string, change: (value: string) => void) => (
    <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 5, fontSize: 10 }}>
      {label}
      <input type="color" aria-label={label} value={value} onChange={event => change(event.target.value)}
        style={{ width: 44, height: 25, border: 0, padding: 0 }} />
    </label>
  );
  const check = (label: string, checked: boolean, change: (value: boolean) => void) => (
    <label style={{ display: 'flex', gap: 7, alignItems: 'center', fontSize: 10 }}>
      <input type="checkbox" checked={checked} onChange={event => change(event.target.checked)} />{label}
    </label>
  );
  return (
    <fieldset style={{ display: 'grid', gap: 8, minWidth: 0, margin: '4px 0', padding: 8, border: '1px solid #37556b', borderRadius: 5, color: '#d8edf6' }}>
      <legend style={{ color: '#7dd3fc', fontSize: 10, fontWeight: 800 }}>VERTICES & RINGS</legend>
      {check('Show vertices', showVertices, onShowVertices)}
      {slider(
        'Vertex size',
        visibleDiameter,
        0,
        222,
        0.5,
        diameter => update({ diameter: diameter / diameterScale }),
        'px diameter',
      )}
      {color('Vertex color', style.color, value => update({ color: value }))}
      {opacitySlider('Vertex opacity', style.opacity, opacity => update({ opacity }))}
      {check('Show secondary vertices', style.secondaryVertices, secondaryVertices => update({ secondaryVertices }))}
      {style.secondaryVertices && <>
        {slider(
          'Secondary vertex size',
          style.secondaryDiameter * diameterScale,
          0,
          222,
          0.5,
          diameter => update({ secondaryDiameter: diameter / diameterScale }),
          'px diameter',
        )}
        {color('Secondary vertex color', style.secondaryColor, value => update({ secondaryColor: value }))}
        {opacitySlider('Secondary vertex opacity', style.secondaryOpacity, secondaryOpacity => update({ secondaryOpacity }))}
      </>}
      {check('Show vertex rings', style.rings, rings => update({ rings }))}
      {style.rings && <>
        {slider('Vertex ring radius', style.radius, 0, 8, 0.01, radius => update({ radius }), '× edge')}
        {slider('Vertex ring line width', style.ringWidth, 0, 12, 0.1, ringWidth => update({ ringWidth }), 'px')}
        {color('Vertex ring color', style.ringColor, ringColor => update({ ringColor }))}
        {slider('Ring hit tolerance', style.tolerance, 0.001, 0.25, 0.001, tolerance => update({ tolerance }), '× edge')}
        {check('Highlight strongest rings', style.highlightStrongest, highlightStrongest => update({ highlightStrongest }))}
        {style.highlightStrongest && color('Strongest ring color', style.peakColor, peakColor => update({ peakColor }))}
        {check('Show strongest rings only', style.strongestOnly, strongestOnly => update({ strongestOnly }))}
        {check('Show ring hit counts', style.showCounts, showCounts => update({ showCounts }))}
        <span style={{ color: '#a9c2ce', fontSize: 9, lineHeight: 1.4 }}>
          Counts unique vertices on the circumference—not inside. Radius/tolerance use the median source edge,
          so camera movement does not change counts. Shared corners count once; centers exclude themselves.
          For 3D solids, rings lie in each vertex’s source XY plane.
          Disc Packing uses the source tiling vertices, not packed-disc centers.
        </span>
      </>}
    </fieldset>
  );
}
