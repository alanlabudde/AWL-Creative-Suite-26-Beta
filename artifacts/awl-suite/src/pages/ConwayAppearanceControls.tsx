import type { ReactNode } from 'react';
import type { LineAppearance, LineColorMode, VertexAppearance } from '../lib/conway-way/appearance';
import { MAX_ORIGINAL_LINE_WIDTH } from '../lib/conway-way/appearance';
import { palettes } from '../lib/conway-way/coloring';
import './conway-appearance-controls.css';

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'section';

const ORIGINAL_MODES: [LineColorMode, string][] = [
  ['source', 'Original colors'], ['invert', 'Invert'], ['contrast', 'High contrast'], ['palette', 'Palette'],
  ['single', 'Single color'],
];
const CONWAY_MODES: [LineColorMode, string][] = [
  ['source', 'Mixed source colors'], ['invert', 'Invert mix'], ['contrast', 'High contrast'], ['palette', 'Palette'],
  ['single', 'Single color'], ['neutral', 'Neutral'], ['gold', 'Gold diagnostic'],
];
const VERTEX_MODES: [VertexAppearance['mode'], string][] = [
  ['source', 'Source-derived'], ['custom', 'Custom color'], ['contrast', 'Automatic contrast'],
];

function Range({ id, label, value, min, max, step, display, onChange }: {
  id: string; label: string; value: number; min: number; max: number; step: number; display: string; onChange: (n: number) => void;
}) {
  return (
    <div className="cac-range">
      <div className="cac-range-top">
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id} data-testid={`text-${id}`}>{display}</output>
      </div>
      <input id={id} type="range" min={min} max={max} step={step} value={value}
        data-testid={`input-${id}`} onChange={(e) => onChange(Number(e.target.value))} />
    </div>
  );
}

function ModeGroup<T extends string>({ id, label, value, options, onChange }: {
  id: string; label: string; value: T; options: [T, string][]; onChange: (m: T) => void;
}) {
  return (
    <div className="cac-modes" role="group" aria-label={label}>
      <span className="cac-sub">{label}</span>
      <div className="cac-mode-grid">
        {options.map(([m, text]) => (
          <button key={m} type="button" aria-pressed={value === m} data-testid={`button-${id}-mode-${m}`}
            onClick={() => onChange(m)}>{text}</button>
        ))}
      </div>
    </div>
  );
}

function Section({ id, title, help, onReset, resetLabel, children }: {
  id: string; title: string; help: string; onReset: () => void; resetLabel: string; children: ReactNode;
}) {
  return (
    <fieldset className="cac" data-testid={`section-${id}`}>
      <legend className="cac-title">{title}</legend>
      <p className="cac-help">{help}</p>
      {children}
      <button type="button" className="cac-reset" data-testid={`button-${id}-reset`} onClick={onReset}>{resetLabel}</button>
    </fieldset>
  );
}

const pct = (n: number) => `${Math.round(n * 100)}%`;

export function LineAppearanceControls({ title, kind, value, onChange, onReset, blur = 0, onBlurChange }: {
  title: string; kind: 'original' | 'conway'; value: LineAppearance; onChange: (v: LineAppearance) => void; onReset: () => void;
  blur?: number; onBlurChange?: (value: number) => void;
}) {
  const id = `${kind}-lines-${slug(title)}`;
  const set = <K extends keyof LineAppearance>(k: K, v: LineAppearance[K]) => onChange({ ...value, [k]: v });
  return (
    <Section id={id} title={title} onReset={onReset} resetLabel="Reset appearance"
      help={kind === 'original'
        ? 'How the source grid lines are drawn. Display only; geometry is never changed.'
        : 'How lines added by Conway are drawn. Set these any time, before or after applying. Display only.'}>
      {onBlurChange && <>
        <Range id={kind === 'original' ? 'original-pattern-blur' : 'conway-pattern-blur'}
          label={kind === 'original' ? 'Original pattern blur' : 'Transformed layer blur'} value={blur} min={0} max={20} step={.1}
          display={blur === 0 ? 'Off' : `${blur.toFixed(1)} px`} onChange={onBlurChange} />
        <p className="cac-help">Softens this layer’s fills, lines and vertices together. Included in Save JPEG.</p>
      </>}
      <Range id={`${id}-width`} label="Width" value={value.width} min={0} max={kind === 'original' ? MAX_ORIGINAL_LINE_WIDTH : 10} step={0.1}
        display={`${value.width.toFixed(1)} px`} onChange={(n) => set('width', n)} />
      {kind === 'original' && <label className="cac-field">Exact width · 0–111 px
        <input type="number" min={0} max={MAX_ORIGINAL_LINE_WIDTH} step={0.1} value={value.width} style={{ minHeight: 44, width: '100%' }}
          data-testid="input-original-line-width-number" onChange={e => {
            const n = e.currentTarget.valueAsNumber;
            if (Number.isFinite(n)) set('width', Math.max(0, Math.min(MAX_ORIGINAL_LINE_WIDTH, n)));
          }} />
      </label>}
      {kind === 'original' && (
        <label className="cac-field cac-color">
          <span>Original line color</span>
          <input type="color" value={value.color} data-testid={`input-${id}-color`}
            onChange={(e) => onChange({ ...value, color: e.target.value, mode: 'single' })} />
          <code>{value.color}</code>
          <span className="cac-help">Choosing a color sets all original lines to that color. Choose Original colors below to restore the imported colors.</span>
        </label>
      )}
      <Range id={`${id}-opacity`} label="Opacity" value={value.opacity} min={0} max={1} step={0.01}
        display={pct(value.opacity)} onChange={(n) => set('opacity', n)} />
      <Range id={`${id}-brightness`} label="Brightness" value={value.brightness} min={0} max={3} step={0.05}
        display={pct(value.brightness)} onChange={(n) => set('brightness', n)} />
      <ModeGroup id={id} label="Color" value={value.mode}
        options={kind === 'original' ? ORIGINAL_MODES : CONWAY_MODES} onChange={(m) => set('mode', m)} />
      {value.mode === 'palette' && (
        <label className="cac-field">
          <span>Line palette</span>
          <select value={value.paletteId} data-testid={`select-${id}-palette`} onChange={(e) => set('paletteId', e.target.value)}>
            {palettes.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <span className="cac-swatches" aria-hidden="true">
            {(palettes.find((p) => p.id === value.paletteId)?.colors ?? []).map((c) => <i key={c} style={{ background: c }} />)}
          </span>
        </label>
      )}
      {kind === 'conway' && (
        <label className="cac-field cac-color">
          <span>Conway line color</span>
          <input type="color" value={value.color} data-testid={`input-${id}-color`}
            onChange={(e) => onChange({ ...value, color: e.target.value, mode: 'single' })} />
          <code data-testid={`text-${id}-color`}>{value.color}</code>
          <span className="cac-help">Choosing a color sets all Conway-added lines to that color.</span>
        </label>
      )}
      <label className="cac-check">
        <input type="checkbox" checked={value.outline} data-testid={`checkbox-${id}-outline`}
          onChange={(e) => set('outline', e.target.checked)} />
        <span>Contrasting outline</span>
      </label>
    </Section>
  );
}

export function VertexAppearanceControls({ title, value, onChange, onReset }: {
  title: string; value: VertexAppearance; onChange: (v: VertexAppearance) => void; onReset: () => void;
}) {
  const id = `vertices-${slug(title)}`;
  const set = <K extends keyof VertexAppearance>(k: K, v: VertexAppearance[K]) => onChange({ ...value, [k]: v });
  return (
    <Section id={id} title={title} onReset={onReset} resetLabel="Reset vertices"
      help="Dots drawn at line meetings. Size 0 hides them. Display only.">
      <Range id={`${id}-size`} label="Size" value={value.size} min={0} max={10} step={0.1}
        display={value.size === 0 ? 'Hidden' : `${value.size.toFixed(1)} px`} onChange={(n) => set('size', n)} />
      <Range id={`${id}-opacity`} label="Opacity" value={value.opacity} min={0} max={1} step={0.01}
        display={pct(value.opacity)} onChange={(n) => set('opacity', n)} />
      <ModeGroup id={id} label="Color" value={value.mode} options={VERTEX_MODES} onChange={(m) => set('mode', m)} />
      {value.mode === 'custom' && (
        <label className="cac-field cac-color">
          <span>Vertex color</span>
          <input type="color" value={value.color} data-testid={`input-${id}-color`} onChange={(e) => set('color', e.target.value)} />
          <code data-testid={`text-${id}-color`}>{value.color}</code>
        </label>
      )}
    </Section>
  );
}
