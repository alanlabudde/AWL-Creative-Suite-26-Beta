import { MAX_SCENE_OBJECT_SIZE_PERCENT, type BodySizeSettings } from './sceneVolume';
import type { StagedPolyhedron } from './objectSelection';

interface MixedSizeControlsProps {
  selection: StagedPolyhedron[];
  settings: BodySizeSettings;
  disabled: boolean;
  onChange: (patch: Partial<BodySizeSettings>) => void;
  onReroll: () => void;
}

export default function MixedSizeControls({
  selection, settings, disabled, onChange, onReroll,
}: MixedSizeControlsProps) {
  const total = selection.reduce((sum, item) => sum + item.count, 0);
  const id = 'surface-mixed-size';
  return (
    <section className="ts-packing-controls" aria-label="Mixed object sizes"
      data-testid="mixed-size-controls"
      style={{ display: 'grid', gap: 9, minWidth: 0, padding: 11, border: '1px solid #d7e4dc', borderRadius: 10, background: '#f2f7ef' }}>
      <div>
        <div className="ts-label">Object sizes</div>
        <div className="ts-hint">
          {total ? `${total} selected objects · each keeps its own stable size until rerolled.` : 'Choose objects first.'}
        </div>
      </div>
      <div className="ts-control">
        <div className="ts-range-heading">
          <label className="ts-label" htmlFor={`${id}-overall`}>Overall object size</label>
          <output className="ts-value" htmlFor={`${id}-overall`}>{settings.overallPercent}%</output>
        </div>
        <input id={`${id}-overall`} className="ts-range" type="range" min={10} max={MAX_SCENE_OBJECT_SIZE_PERCENT} step={1}
          value={settings.overallPercent} disabled={disabled}
          onChange={event => onChange({ overallPercent: Number(event.currentTarget.value) })} />
        <div className="ts-hint">Can exceed the collision footprint so artwork can overlap.</div>
      </div>
      <div className="ts-grid-two">
        <label className="ts-control">
          <span className="ts-range-heading"><span className="ts-label">Random minimum</span><output className="ts-value">{settings.minimumPercent}%</output></span>
          <input className="ts-range" aria-label="Random minimum size" type="range" min={10} max={300} step={1}
            value={settings.minimumPercent} disabled={disabled}
            onChange={event => onChange({ minimumPercent: Number(event.currentTarget.value) })} />
        </label>
        <label className="ts-control">
          <span className="ts-range-heading"><span className="ts-label">Random maximum</span><output className="ts-value">{settings.maximumPercent}%</output></span>
          <input className="ts-range" aria-label="Random maximum size" type="range" min={10} max={400} step={1}
            value={settings.maximumPercent} disabled={disabled}
            onChange={event => onChange({ maximumPercent: Number(event.currentTarget.value) })} />
        </label>
      </div>
      <div className="ts-control">
        <div className="ts-range-heading">
          <label className="ts-label" htmlFor={`${id}-variation`}>Size variation</label>
          <output className="ts-value" htmlFor={`${id}-variation`}>{settings.variationPercent}%</output>
        </div>
        <input id={`${id}-variation`} className="ts-range" type="range" min={0} max={100} step={1}
          value={settings.variationPercent} disabled={disabled}
          onChange={event => onChange({ variationPercent: Number(event.currentTarget.value) })} />
      </div>
      <div className="ts-actions" style={{ paddingTop: 0 }}>
        <button className="ts-button" type="button" disabled={disabled || total < 2}
          onClick={onReroll} data-testid="mixed-size-reroll">Randomize sizes</button>
        <span className="ts-hint">Size variation 0% makes them uniform; the overall slider scales all sizes together.</span>
      </div>
      <div className="ts-hint">Live scenes update immediately. Changing sizes clears a static packing so it can be rebuilt with the new collision shapes.</div>
    </section>
  );
}
