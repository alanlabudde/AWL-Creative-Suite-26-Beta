import { useId, useState } from 'react';
import type { StagedPolyhedron } from './objectSelection';
import type { SavedMixedPacking } from './packing/multiSaved';
import { MAX_PACKING_BODIES } from './packing/limits';

interface MultiPackingControlsProps {
  selection: StagedPolyhedron[];
  busy: boolean;
  hasResult: boolean;
  scaffold: 'cubic' | 'fcc';
  magnetism: boolean;
  signedPenetrationPercent: number;
  requireFullFaces: boolean;
  savedPackings: SavedMixedPacking[];
  selectedSavedPackingId: string;
  savedMatchesSelection: boolean;
  disabled: boolean;
  stats: { placed: number; total: number; bonds: number; tried: number; rejected: number; status: string } | null;
  error: string | null;
  onScaffoldChange: (value: 'cubic' | 'fcc') => void;
  onMagnetismChange: (value: boolean) => void;
  onPenetrationChange: (value: number) => void;
  onRequireFullFacesChange: (value: boolean) => void;
  onSelectedSavedPackingChange: (value: string) => void;
  onSavePacking: (name: string) => void;
  onLoadSavedPacking: () => void;
  onDeleteSavedPacking: () => void;
  onStart: () => void;
  onStop: () => void;
  onReset: () => void;
}

export default function MultiPackingControls(props: MultiPackingControlsProps) {
  const {
    selection, busy, hasResult, scaffold, magnetism, signedPenetrationPercent,
    requireFullFaces, savedPackings, selectedSavedPackingId, savedMatchesSelection,
    disabled, stats, error, onScaffoldChange, onMagnetismChange,
    onPenetrationChange, onRequireFullFacesChange, onSelectedSavedPackingChange,
    onSavePacking, onLoadSavedPacking, onDeleteSavedPacking, onStart, onStop, onReset,
  } = props;
  const id = useId();
  const [saveName, setSaveName] = useState('');
  const total = selection.reduce((sum, item) => sum + item.count, 0);
  const ready = total >= 2 && total <= MAX_PACKING_BODIES;

  return (
    <details className="ts-packing-controls" data-testid="multi-packing-controls"
      style={{ display: 'grid', minWidth: 0, border: '1px solid #d7e4dc', borderRadius: 10, background: '#f2f7ef' }}>
      <summary className="ts-label" style={{ cursor: 'pointer', padding: '11px 12px' }}>
        Multi-shape fuzzy packing
      </summary>
      <div className="ts-multi-pack" style={{ display: 'grid', gap: 10, padding: '0 11px 11px' }}>
        <style>{`
          .ts-multi-pack :disabled { opacity: .48; cursor: not-allowed; }
          .ts-multi-pack .ts-button { min-width: 0; padding-inline: 10px; }
          .ts-multi-pack progress { accent-color: #167a70; }
        `}</style>
        <div className="ts-hint">
          Uses the staged object picker: {selection.length
            ? selection.map(item => `${item.label} × ${item.count}`).join(' · ')
            : 'no objects selected yet'}.
        </div>
        <div className="ts-hint" style={{ fontWeight: 600 }}>
          {total} selected · maximum {MAX_PACKING_BODIES} bodies for the current collision budget.
        </div>
        <div>
          <label className="ts-label" htmlFor={`${id}-scaffold`}>Starting scaffold</label>
          <select id={`${id}-scaffold`} className="ts-select" value={scaffold}
            disabled={busy || disabled} onChange={event => onScaffoldChange(event.currentTarget.value === 'fcc' ? 'fcc' : 'cubic')}
            style={{ width: '100%', minHeight: 42, marginTop: 5, padding: '0 11px', border: '1px solid #dce4dc', borderRadius: 9, background: '#fbfcf7', color: '#233333', fontSize: 13 }}>
            <option value="cubic">Cubic scaffold</option>
            <option value="fcc">FCC scaffold</option>
          </select>
        </div>
        <label className="ts-toggle-row" style={{ justifyContent: 'flex-start', gap: 9 }}>
          <input type="checkbox" checked={magnetism} disabled={busy || disabled}
            onChange={event => onMagnetismChange(event.currentTarget.checked)} />
          <span className="ts-label">Grow the cluster by matching faces</span>
        </label>
        <label className="ts-toggle-row" style={{ justifyContent: 'flex-start', gap: 9 }}>
          <input type="checkbox" checked={requireFullFaces} disabled={busy || disabled}
            onChange={event => onRequireFullFacesChange(event.currentTarget.checked)} />
          <span className="ts-label">Require complete matching faces</span>
        </label>
        <div className="ts-hint">
          Off prefers full-face matches, then shared corners, then fuzzy contacts. Unjoined shapes are movable ghosts and do not block cluster growth.
        </div>
        <div className="ts-control">
          <div className="ts-range-heading">
            <label className="ts-label" htmlFor={`${id}-penetration`}>Gap ↔ penetration</label>
            <output className="ts-value" htmlFor={`${id}-penetration`}>
              {signedPenetrationPercent < 0 ? `${Math.abs(signedPenetrationPercent)}% gap` : `${signedPenetrationPercent}% overlap`}
            </output>
          </div>
          <input id={`${id}-penetration`} className="ts-range" type="range" min={-400} max={100} step={1}
            value={signedPenetrationPercent} disabled={busy || disabled}
            onChange={event => onPenetrationChange(Number(event.currentTarget.value))} />
          <div className="ts-hint">Each pair uses its smaller solid’s diameter. This offsets candidate contacts; it does not resize the solids.</div>
        </div>
        <div className="ts-actions" style={{ paddingTop: 0, flexWrap: 'wrap' }}>
          <button className="ts-button" type="button" disabled={!ready || busy || disabled} onClick={onStart}
            data-testid="multi-packing-start" style={{ flex: '1 1 120px' }}>
            {busy ? 'Packing…' : 'Start mixed packing'}
          </button>
          <button className="ts-button" type="button" disabled={!busy} onClick={onStop}>Stop</button>
          <button className="ts-button" type="button" disabled={busy || !hasResult} onClick={onReset}>Reset</button>
        </div>
        {stats && (
          <div style={{ display: 'grid', gap: 5, padding: 9, border: '1px solid #dce4dc', borderRadius: 8, background: '#fbfcf7' }}
            role="status" aria-live="polite" data-testid="multi-packing-status">
            <strong>{stats.status}</strong>
            <span>{stats.placed} / {stats.total} joined · {stats.bonds} connections · {stats.rejected} collision rejections</span>
            {busy && <progress max={stats.total} value={stats.placed} style={{ width: '100%' }} />}
          </div>
        )}
        <div style={{ display: 'grid', gap: 7, padding: 9, border: '1px solid #dce4dc', borderRadius: 8, background: '#fbfcf7' }}>
          <label className="ts-label" htmlFor={`${id}-saved`}>Saved mixed packings</label>
          <select id={`${id}-saved`} className="ts-select" value={selectedSavedPackingId}
            disabled={busy || savedPackings.length === 0}
            onChange={event => onSelectedSavedPackingChange(event.currentTarget.value)}
            style={{ width: '100%', minHeight: 40, padding: '0 10px', border: '1px solid #dce4dc', borderRadius: 8, background: '#fff', color: '#233333' }}>
            <option value="">Choose saved arrangement…</option>
            {savedPackings.map(item => <option key={item.id} value={item.id}>{item.name} · {item.snapshot.poses.length} bodies</option>)}
          </select>
          {selectedSavedPackingId && !savedMatchesSelection && (
            <div className="ts-hint">Select the same recipes and quantities in Choose objects before loading this arrangement.</div>
          )}
          <div className="ts-actions" style={{ paddingTop: 0, flexWrap: 'wrap' }}>
            <button className="ts-button" type="button" disabled={busy || !savedMatchesSelection} onClick={onLoadSavedPacking}>Load</button>
            <button className="ts-button" type="button" disabled={busy || !selectedSavedPackingId} onClick={onDeleteSavedPacking}>Delete</button>
          </div>
          <div className="ts-grid-two">
            <input className="ts-input" aria-label="Saved mixed packing name" value={saveName} maxLength={64}
              onChange={event => setSaveName(event.currentTarget.value)} placeholder="Name this arrangement" disabled={busy || !hasResult} />
            <button className="ts-button" type="button" disabled={busy || !hasResult}
              onClick={() => { onSavePacking(saveName); setSaveName(''); }}>Save positions</button>
          </div>
        </div>
        {error && <div className="ts-error" role="alert">{error}</div>}
      </div>
    </details>
  );
}
