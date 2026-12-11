import { fillPalettes, fillPalette, type FillStyle } from '../lib/conway-way/fills';
import './conway-appearance-controls.css';
export default function ConwayFillControls({ kind, value, conflicts, onChange, hasSourceFills = false }: {
  kind: 'original' | 'conway'; value: FillStyle; conflicts: number; onChange: (value: FillStyle) => void;
  hasSourceFills?: boolean;
}) {
  const set = <K extends keyof FillStyle>(key: K, v: FillStyle[K]) => onChange({ ...value, [key]: v });
  return <fieldset className={`cac${kind === 'conway' ? ' cac-result-layer' : ''}`} tabIndex={-1} data-testid={`section-${kind}-fills`}>
    <legend className="cac-title">{kind === 'original' ? 'Original polygon fills' : 'Conway-result polygon fills'}</legend>
    <label className="cac-check"><input type="checkbox" checked={value.enabled} onChange={e => set('enabled', e.target.checked)}
      data-testid={`checkbox-${kind}-fills`} />{kind === 'original' ? 'Show original fills' : 'Fill Conway polygons'}</label>
    <label className="cac-field">Fill mode
      <select value={value.enabled ? value.mode : 'transparent'} onChange={e => {
        if (e.target.value === 'transparent') set('enabled', false);
        else onChange({ ...value, enabled: true, mode: e.target.value as FillStyle['mode'] });
      }} data-testid={`select-${kind}-fill-mode`}>
        <option value="transparent">Transparent / no fill</option>
        {kind === 'original' && <option value="source" disabled={!hasSourceFills}>Original fill colors</option>}
        {kind === 'conway' && <option value="inherit">Inherit original fills</option>}
        <option value="single">All the same fill color</option><option value="palette">Palette</option><option value="gradient">Organic gradient</option>
      </select>
    </label>
    <div className="cac-range">
      <label htmlFor={`${kind}-fill-opacity`}>Fill opacity · {Math.round(value.opacity * 100)}%</label>
      <input id={`${kind}-fill-opacity`} type="range" min={0} max={1} step={.01} value={value.opacity}
        onChange={e => set('opacity', Number(e.target.value))} data-testid={`input-${kind}-fill-opacity`} />
    </div>
    {value.mode === 'source' && <p className="cac-help">Uses the polygon colors and fill opacity exported from Heisenberg. The opacity slider multiplies their original opacity; 100% preserves it. Line colors stay independent.</p>}
    {kind === 'original' && !hasSourceFills && <p className="cac-help">Original fill colors need a fresh Heisenberg export that includes them.</p>}
    {value.mode !== 'inherit' && value.mode !== 'source' && <>
      {(value.mode === 'single' || value.paletteId === 'monochrome') && <label className="cac-field cac-color">
        {value.mode === 'single' ? 'Use this color for all polygons' : 'Base color for monochromatic fills'}
        <input type="color" value={value.color} onChange={e => set('color', e.target.value)}
          data-testid={`input-${kind}-fill-color`} />
        <code>{value.color}</code>
      </label>}
      {value.mode === 'single' && <p className="cac-help">To return to multicolor fills, choose Palette or Organic gradient above. Your previous palette is kept.</p>}
      {value.mode !== 'single' && <>
        <label className="cac-field">Fill palette
          <select value={value.paletteId} onChange={e => set('paletteId', e.target.value)} data-testid={`select-${kind}-fill-palette`}>
            {fillPalettes.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <span className="cac-swatches" aria-hidden>{fillPalette(value).map((color, i) => <i key={i} style={{ background: color }} />)}</span>
        </label>
        <label className="cac-field">Color assignment
          <select value={value.assignment} onChange={e => set('assignment', e.target.value as FillStyle['assignment'])}>
            <option value="adjacent">Adjacent polygons</option><option value="random">Varied · within selected palette</option>
          </select>
        </label>
        <button type="button" className="cw-btn" onClick={() => set('colorSeed', value.colorSeed + 1)}>Reshuffle colors</button>
      </>}
      {value.mode === 'gradient' && <>
        <label className="cac-field">Gradient direction
          <select value={value.direction} onChange={e => set('direction', e.target.value as FillStyle['direction'])}>
            <option value="horizontal">Horizontal</option><option value="vertical">Vertical</option>
            <option value="diagonal">Diagonal down</option><option value="diagonal-up">Diagonal up</option>
            <option value="random">Stable random per polygon</option>
          </select>
        </label>
        <label className="cac-field">Gradient strength · {Math.round(value.strength * 100)}%
          <input type="range" min={0} max={1} step={.01} value={value.strength} onChange={e => set('strength', Number(e.target.value))} />
        </label>
        <button type="button" className="cw-btn" onClick={() => set('directionSeed', value.directionSeed + 1)}>Reshuffle directions</button>
      </>}
    </>}
    {conflicts > 0 && <p className="cac-help" role="status">{conflicts} neighboring pairs share a color. This small palette uses best-effort adjacency; choose a six-color palette for stronger separation.</p>}
    <p className="cac-help">{!value.enabled && 'Transparent: this layer draws no fill. Your chosen colors are preserved. '}{kind === 'original' ? 'Original fills are underneath the result. To reveal original colors covered by the result, set Conway-result fills to Transparent or lower their opacity.' : 'Colors the transformed polygons above the original fills. Choose Transparent to reveal the original fills underneath. Opacity affects only this layer.'}</p>
  </fieldset>;
}
