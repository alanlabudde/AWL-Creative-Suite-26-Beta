import { defaultPaintSettings, type PaintSettings } from '@/lib/conway-way/drawing/paint';

type Props = { title: string; value: PaintSettings; onChange: (next: PaintSettings) => void; resultLayer?: boolean };

const blendModes: (GlobalCompositeOperation | 'invert')[] = ['source-over', 'multiply', 'screen', 'overlay', 'darken', 'lighten',
  'color-dodge', 'color-burn', 'difference', 'exclusion', 'invert'];

/** Brush controls from Chaotic Pendulums, applied to fixed graph edges. Never edits geometry. */
export default function ConwayPaintControls({ title, value, onChange, resultLayer }: Props) {
  const set = (patch: Partial<PaintSettings>) => onChange({ ...value, ...patch });
  const range = (name: string, key: keyof PaintSettings, min: number, max: number, step: number) =>
    <label className="cw-small" style={{ display: 'grid', gap: 2 }}>
      <span>{name}: <b>{String(value[key])}</b></span>
      <input type="range" min={min} max={max} step={step} value={Number(value[key])}
        onChange={e => set({ [key]: Number(e.target.value) } as Partial<PaintSettings>)} />
    </label>;
  return (
    <section className="cw-section" aria-label={title}>
      <h2>{title}</h2>
      <label className="cw-check"><input type="checkbox" checked={value.enabled}
        onChange={e => set({ enabled: e.target.checked })} data-testid={`checkbox-paint-${resultLayer ? 'result' : 'original'}`} />Paint this layer</label>
      {value.enabled && <div style={{ display: 'grid', gap: 6 }}>
        <div className="cw-seg">
          <button aria-pressed={value.brush === 'line'} onClick={() => set({ brush: 'line' })}>Line</button>
          <button aria-pressed={value.brush === 'enso'} onClick={() => set({ brush: 'enso' })}>Enso brush</button>
        </div>
        <label className="cw-small">Color
          <select value={value.colorMode} onChange={e => set({ colorMode: e.target.value as PaintSettings['colorMode'] })}>
            <option value="source">Source line colors</option><option value="single">Single color</option>
            <option value="alternating">Alternating</option><option value="gradient">Gradation</option>
          </select></label>
        {value.colorMode !== 'source' && <div className="cw-row">
          <input type="color" value={value.color} onChange={e => set({ color: e.target.value })} aria-label="Primary color" />
          {value.colorMode === 'gradient' && <input type="color" value={value.secondary} onChange={e => set({ secondary: e.target.value })} aria-label="Secondary color" />}
        </div>}
        {(value.colorMode === 'alternating' || value.colorMode === 'gradient') && range('Color distance (px)', 'gradientDistance', 4, 600, 1)}
        {range('Width', 'width', 0.5, 60, 0.5)}
        {range('Opacity', 'opacity', 0.02, 1, 0.01)}
        {range('Dash length (0 = solid)', 'dash', 0, 120, 1)}
        {range('Dash gap', 'gap', 0, 120, 1)}
        {value.brush === 'enso' && <>
          {range('Synthetic drawing speed', 'syntheticSpeed', 0, 3, 0.05)}
          {range('Dry brush', 'dryBrush', 0, 1, 0.01)}
          {range('Seed', 'seed', 1, 9999, 1)}
          <p className="cw-small">Edges have no recorded hand speed; the synthetic speed is applied uniformly.</p>
        </>}
        <label className="cw-small">Blend
          <select value={value.blendMode} onChange={e => set({ blendMode: e.target.value as PaintSettings['blendMode'] })}>
            {blendModes.map(m => <option key={m} value={m}>{m}</option>)}
          </select></label>
        <button className="cw-btn" onClick={() => onChange({ ...defaultPaintSettings, enabled: true, target: value.target })}>Reset brush</button>
      </div>}
    </section>
  );
}
