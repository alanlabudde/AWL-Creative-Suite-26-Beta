import {
  PLASTIC_HIERARCHY_PRESETS,
  type PlasticHierarchyConfig,
} from '@/plastic-rho-palette';
import type { PlasticRhoFaceStyle } from '@/plastic-rho-face-treatment';

export function PlasticHierarchyControls({
  config, maxStep, onChange, faceStyle, onFaceStyleChange,
}: {
  config: PlasticHierarchyConfig;
  maxStep: number;
  onChange: (config: PlasticHierarchyConfig) => void;
  faceStyle: PlasticRhoFaceStyle;
  onFaceStyleChange: (style: PlasticRhoFaceStyle) => void;
}) {
  const step = Math.min(maxStep, config.step);
  const update = (values: Partial<PlasticHierarchyConfig>) => onChange({ ...config, ...values });
  const updateFaceStyle = (values: Partial<PlasticRhoFaceStyle>) =>
    onFaceStyleChange({ ...faceStyle, ...values });
  return (
    <fieldset style={{ border: '1px solid #8b7350', borderRadius: 5, padding: 8, margin: '3px 0', minWidth: 0 }}>
      <legend style={{ color: '#fde68a', fontSize: 10, fontWeight: 800 }}>HIERARCHICAL PALETTE</legend>
      <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10 }}>
        <input type="checkbox" checked={config.enabled} onChange={e => update({ enabled: e.target.checked })} />
        Color by ancestor families
      </label>
      {config.enabled && (
        <div style={{ display: 'grid', gap: 8, marginTop: 8 }}>
          <label style={{ fontSize: 10 }}>
            Ancestor step · S{step}
            <input aria-label="Plastic ancestor step" type="range" min={0} max={maxStep} step={1}
              value={step} onChange={e => update({ step: Number(e.target.value) })}
              style={{ display: 'block', width: '100%', accentColor: '#c58b32' }} />
          </label>
          <label style={{ fontSize: 10 }}>
            Descendant variation · {Math.round(config.variation * 100)}%
            <input aria-label="Plastic descendant variation" type="range" min={0} max={1} step={0.01}
              value={config.variation} onChange={e => update({ variation: Number(e.target.value) })}
              style={{ display: 'block', width: '100%', accentColor: '#c58b32' }} />
          </label>
          <div style={{ display: 'flex', gap: 4 }}>
            {Object.entries(PLASTIC_HIERARCHY_PRESETS).map(([name, colors]) => (
              <button key={name} type="button" onClick={() => update({ colors: [...colors] })}
                style={{ flex: 1, padding: '5px 2px', background: '#293440', color: '#fde68a', border: '1px solid #687078', borderRadius: 3, fontSize: 9, cursor: 'pointer' }}>
                {name}
              </button>
            ))}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 3 }}>
            {config.colors.map((color, index) => (
              <input key={index} type="color" value={color} aria-label={`Plastic family color ${index + 1}`}
                onChange={e => update({ colors: config.colors.map((entry, i) => i === index ? e.target.value : entry) })}
                style={{ width: '100%', height: 28, padding: 0, border: 0, cursor: 'pointer' }} />
            ))}
          </div>
          <span style={{ color: '#cbd5e1', fontSize: 9, lineHeight: 1.4 }}>
            Lower steps reveal larger families; higher steps reveal finer branches.
            At 0% variation, every descendant has its ancestor’s exact color.
            These family colors replace angle/type coloring; shared opacity, vividness and blend controls still apply.
          </span>
        </div>
      )}
      <div style={{ borderTop: '1px solid rgba(203,213,225,0.22)', marginTop: 9, paddingTop: 8 }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10 }}>
          <input
            type="checkbox"
            checked={faceStyle.enabled}
            onChange={event => updateFaceStyle({ enabled: event.target.checked })}
          />
          Bisect each quad into two faces
        </label>
        {faceStyle.enabled && (
          <div style={{ display: 'grid', gap: 7, marginTop: 7 }}>
            <label style={{ fontSize: 10 }}>
              Face color variation · {Math.round(faceStyle.variation * 100)}%
              <input
                aria-label="Plastic face color variation"
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={faceStyle.variation}
                onChange={event => updateFaceStyle({ variation: Number(event.target.value) })}
                style={{ display: 'block', width: '100%', accentColor: '#c58b32' }}
              />
            </label>
            <label style={{ fontSize: 10 }}>
              Interior line width · {faceStyle.lineWidth.toFixed(2)} px
              <input
                aria-label="Plastic interior line width"
                type="range"
                min={0}
                max={4}
                step={0.05}
                value={faceStyle.lineWidth}
                onChange={event => updateFaceStyle({ lineWidth: Number(event.target.value) })}
                style={{ display: 'block', width: '100%', accentColor: '#c58b32' }}
              />
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 10 }}>
              Interior line color
              <input
                aria-label="Plastic interior line color"
                type="color"
                value={faceStyle.lineColor}
                onChange={event => updateFaceStyle({ lineColor: event.target.value })}
                style={{ width: 38, height: 26, padding: 0, border: 0, cursor: 'pointer' }}
              />
            </label>
            <span style={{ color: '#cbd5e1', fontSize: 9, lineHeight: 1.4 }}>
              Diagonals are stable per tile lineage. The RhoQuad boundaries and substitution rules remain unchanged.
            </span>
          </div>
        )}
      </div>
    </fieldset>
  );
}
