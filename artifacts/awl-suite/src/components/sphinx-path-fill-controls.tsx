import {
  SPHINX_FILL_PALETTES,
  type SphinxFillPalette,
  type SphinxPathFillSettings,
} from '@/sphinx-path-fills';

type Props = {
  settings: SphinxPathFillSettings;
  regionCount: number;
  noOverlap?: boolean;
  onChange: (settings: SphinxPathFillSettings) => void;
};

export function SphinxPathFillControls({ settings, regionCount, noOverlap = false, onChange }: Props) {
  return (
    <section aria-label="Sphinx path fills" style={{
      display: 'flex', flexDirection: 'column', gap: 9, padding: 8,
      background: 'rgba(15,23,42,0.55)', border: '1px solid #475569', borderRadius: 5,
    }}>
      <strong style={{ fontSize: 10, color: '#e2e8f0' }}>SPHINX FILLS</strong>
      {([
        ['regions', 'Fill spaces enclosed by curve', 'Curve-region palette'],
        ['tiles', 'Fill Sphinx tiles behind path', 'Sphinx-tile palette'],
      ] as const).map(([key, title, paletteLabel]) => {
        const layer = settings[key];
        const paused = key === 'regions' && noOverlap;
        return (
          <div key={key} style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10, color: '#f1f5f9' }}>
              <input type="checkbox" checked={layer.enabled} disabled={paused}
                onChange={event => onChange({ ...settings, [key]: { ...layer, enabled: event.target.checked } })} />
              {title}
            </label>
            <select aria-label={paletteLabel} value={layer.palette} disabled={!layer.enabled || paused}
              onChange={event => onChange({ ...settings, [key]: { ...layer, palette: event.target.value as SphinxFillPalette } })}
              style={{ width: '100%', padding: 5, background: '#1e293b', color: '#f1f5f9', border: '1px solid #64748b', borderRadius: 4 }}>
              {(Object.entries(SPHINX_FILL_PALETTES) as Array<[SphinxFillPalette, typeof SPHINX_FILL_PALETTES[SphinxFillPalette]]>)
                .map(([value, preset]) => <option key={value} value={value}>{preset.label}</option>)}
            </select>
            <div aria-label={`${paletteLabel} colors`} style={{ display: 'flex', height: 10, opacity: layer.enabled && !paused ? 1 : 0.35 }}>
              {SPHINX_FILL_PALETTES[layer.palette].colors.map(color =>
                <span key={color} style={{ flex: 1, background: color }} />)}
            </div>
            <label style={{ fontSize: 9, color: '#cbd5e1' }}>
              {key === 'regions' ? 'Region' : 'Tile'} fill opacity: {Math.round(layer.opacity * 100)}%
              <input aria-label={`${key === 'regions' ? 'Region' : 'Tile'} fill opacity`}
                type="range" min="0" max="1" step="0.01" value={layer.opacity} disabled={!layer.enabled || paused}
                onChange={event => onChange({ ...settings, [key]: { ...layer, opacity: Number(event.target.value) } })}
                style={{ display: 'block', width: '100%' }} />
            </label>
          </div>
        );
      })}
      <span role="status" style={{ color: '#cbd5e1', fontSize: 9, lineHeight: 1.45 }}>
        {noOverlap
          ? 'Enclosed-region fills are paused in No overlapping mode; their settings are retained. Sphinx tile fills remain available.'
          : regionCount
          ? `${regionCount} enclosed curve regions. Open areas remain unfilled unless tile fill is enabled.`
          : 'No enclosed curve regions at this level. Try L4–L6, or enable Sphinx tile fill.'}
        {' '}{noOverlap ? 'The path draws on top of tile fills.' : 'Tiles draw underneath the curve-region fills; the path draws on top.'}
      </span>
      <button type="button" onClick={() => onChange({ ...settings, seed: settings.seed + 1 })}
        style={{ padding: 6, border: '1px solid #64748b', borderRadius: 4, background: '#334155', color: '#fff', cursor: 'pointer', fontSize: 10 }}>
        Reshuffle fill colors
      </button>
    </section>
  );
}
