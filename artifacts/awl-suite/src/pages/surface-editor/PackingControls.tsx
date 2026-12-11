import { useId, useState } from 'react';
import type { SavedPacking } from './packing/saved';
import { MAX_PACKING_BODIES } from './packing/limits';

export interface PackingControlsProps {
  name: string;
  busy: boolean;
  hasResult: boolean;
  count: number;
  scaffold: 'cubic' | 'fcc';
  magnetism: boolean;
  signedPenetrationPercent: number;
  requireFullFaces: boolean;
  savedPackings: SavedPacking[];
  selectedSavedPackingId: string;
  selectedSavedPackingMatchesRecipe: boolean;
  disabled: boolean;
  stats: {
    placed: number;
    total: number;
    bonds: number;
    tried: number;
    rejected: number;
    status: string;
  } | null;
  error: string | null;
  onCountChange: (value: number) => void;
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

export default function PackingControls({
  name,
  busy,
  hasResult,
  count,
  scaffold,
  magnetism,
  signedPenetrationPercent,
  requireFullFaces,
  savedPackings,
  selectedSavedPackingId,
  selectedSavedPackingMatchesRecipe,
  disabled,
  stats,
  error,
  onCountChange,
  onScaffoldChange,
  onMagnetismChange,
  onPenetrationChange,
  onRequireFullFacesChange,
  onSelectedSavedPackingChange,
  onSavePacking,
  onLoadSavedPacking,
  onDeleteSavedPacking,
  onStart,
  onStop,
  onReset,
}: PackingControlsProps) {
  const id = useId();
  const [saveName, setSaveName] = useState('');
  const countId = `${id}-count`;
  const scaffoldId = `${id}-scaffold`;
  const matchingId = `${id}-matching`;
  const penetrationId = `${id}-penetration`;
  const noteId = `${id}-note`;
  const selectedCount = Number.isFinite(count) ? Math.max(2, Math.min(MAX_PACKING_BODIES, Math.round(count))) : 2;
  const total = Math.max(0, stats?.total ?? selectedCount);
  const placed = Math.max(0, Math.min(total, stats?.placed ?? 0));

  return (
    <section
      className="ts-packing-controls"
      aria-label="Solid packing"
      data-testid="packing-controls"
      style={{
        display: 'grid',
        gap: 10,
        minWidth: 0,
        padding: 11,
        border: '1px solid #d7e4dc',
        borderRadius: 10,
        background: '#f2f7ef',
      }}
    >
      <style>{`
        .ts-packing-controls :disabled { opacity: .48; cursor: not-allowed; }
        .ts-packing-controls .ts-button { min-width: 0; padding-inline: 10px; }
        .ts-packing-controls progress { accent-color: #167a70; }
      `}</style>
      <div>
        <div className="ts-label" style={{ fontSize: 12, letterSpacing: '0.06em' }}>
          Assemble solids
        </div>
        <div className="ts-hint" style={{ overflowWrap: 'anywhere' }}>
          Repeat the currently selected recipe: <strong>{name || 'No recipe selected'}</strong>.
        </div>
      </div>

      <div className="ts-control">
        <div className="ts-range-heading">
          <label className="ts-label" htmlFor={countId}>Body count</label>
          <output className="ts-value" htmlFor={countId}>{selectedCount} bodies</output>
        </div>
        <input
          id={countId}
          className="ts-range"
          type="range"
          min={2}
          max={MAX_PACKING_BODIES}
          step={1}
          value={selectedCount}
          disabled={busy || disabled}
          onChange={event => onCountChange(Math.max(2, Math.min(MAX_PACKING_BODIES, Math.round(Number(event.currentTarget.value)))))}
          data-testid="packing-count"
        />
        <div className="ts-hint">64 is the current limit. More complex solids may have a lower safe limit.</div>
      </div>

      <div>
        <label className="ts-label" htmlFor={scaffoldId}>Starting scaffold</label>
        <select
          id={scaffoldId}
          className="ts-select"
          value={scaffold}
          disabled={busy || disabled}
          onChange={event => onScaffoldChange(event.currentTarget.value === 'fcc' ? 'fcc' : 'cubic')}
          data-testid="packing-scaffold"
          style={{
            width: '100%',
            minHeight: 42,
            marginTop: 5,
            padding: '0 11px',
            border: '1px solid #dce4dc',
            borderRadius: 9,
            background: '#fbfcf7',
            color: '#233333',
            fontSize: 13,
          }}
        >
          <option value="cubic">Cubic</option>
          <option value="fcc">FCC · face-centered cubic</option>
        </select>
      </div>

      <label
        className="ts-toggle-row"
        htmlFor={matchingId}
        style={{ justifyContent: 'flex-start', gap: 9, minHeight: 36 }}
      >
        <input
          id={matchingId}
          type="checkbox"
          checked={magnetism}
          disabled={busy || disabled}
          onChange={event => onMagnetismChange(event.currentTarget.checked)}
          aria-describedby={noteId}
          data-testid="packing-magnetism"
          style={{ width: 17, height: 17, margin: 0, flexShrink: 0, accentColor: '#167a70' }}
        />
        <span className="ts-label">Magnetic matching</span>
      </label>
      <div id={noteId} className="ts-note">
        Geometric matching checked by Rapier, not a force field. Search favors shared vertices across the assembly.
      </div>

      <label className="ts-toggle-row" style={{ justifyContent: 'flex-start', gap: 9 }}>
        <input type="checkbox" checked={requireFullFaces} disabled={busy || disabled}
          onChange={event => onRequireFullFacesChange(event.currentTarget.checked)}
          data-testid="packing-full-faces" />
        <span className="ts-label">Require full matching faces</span>
      </label>
      <div className="ts-hint">
        Off: prefer full face matches, then partial contacts, then nearby fuzzy placement. On: full face matches only.
      </div>
      <div className="ts-control">
        <div className="ts-range-heading">
          <label className="ts-label" htmlFor={penetrationId}>Gap ↔ penetration</label>
          <output className="ts-value" htmlFor={penetrationId}>
            {signedPenetrationPercent < 0
              ? `${Math.abs(signedPenetrationPercent)}% gap`
              : `${signedPenetrationPercent}% overlap`}
          </output>
        </div>
        <input
          id={penetrationId}
          className="ts-range"
          type="range"
          min={-400}
          max={100}
          step={1}
          value={signedPenetrationPercent}
          disabled={busy || disabled}
          onChange={event => onPenetrationChange(Number(event.currentTarget.value))}
          data-testid="packing-penetration"
        />
        <button className="ts-button" type="button" disabled={busy || disabled} onClick={() => onPenetrationChange(0)}>Reset gap to 0%</button>
        <div className="ts-hint">Width means the solid’s bounding-sphere diameter. −100% keeps one width of clearance; −400% keeps four. Positive permits overlap. Full faces controls alignment; this slider offsets that alignment. Start assembly reapplies changes to all bodies, not just the last connection.</div>
      </div>

      <div className="ts-actions" style={{ paddingTop: 0, flexWrap: 'wrap' }}>
        <button
          className="ts-button"
          type="button"
          disabled={busy || disabled}
          onClick={onStart}
          data-testid="packing-start"
          style={{ flex: '1 1 90px' }}
        >
          {busy ? 'Assembling…' : 'Start assembly'}
        </button>
        <button
          className="ts-button"
          type="button"
          disabled={!busy}
          onClick={onStop}
          data-testid="packing-stop"
          style={{ flex: '1 1 60px' }}
        >
          Stop
        </button>
        <button
          className="ts-button"
          type="button"
          disabled={busy || !hasResult}
          onClick={onReset}
          data-testid="packing-reset"
          style={{ flex: '1 1 60px' }}
        >
          Reset
        </button>
      </div>

      <div
        style={{
          display: 'grid',
          gap: 7,
          padding: '9px 10px',
          border: '1px solid #dce4dc',
          borderRadius: 8,
          background: '#fbfcf7',
        }}
      >
        <label className="ts-label" htmlFor={`${id}-saved-packing`}>Saved packings</label>
        <select
          id={`${id}-saved-packing`}
          className="ts-select"
          value={selectedSavedPackingId}
          disabled={busy || savedPackings.length === 0}
          onChange={event => onSelectedSavedPackingChange(event.currentTarget.value)}
          data-testid="packing-saved-select"
        >
          <option value="">Choose a saved arrangement</option>
          {savedPackings.map(saved => (
            <option key={saved.id} value={saved.id}>
              {saved.name} · {saved.count} · {saved.sourceName}
            </option>
          ))}
        </select>
        <div className="ts-hint">Saved in this browser, including body positions and magnetic connections. Select the same solid recipe before loading.</div>
        <label className="ts-label" htmlFor={`${id}-packing-name`}>Name this arrangement</label>
        <input
          id={`${id}-packing-name`}
          className="ts-select"
          value={saveName}
          maxLength={64}
          placeholder={`${name || 'Solid'} · ${stats?.total ?? selectedCount} bodies`}
          disabled={busy || !hasResult || disabled}
          onChange={event => setSaveName(event.currentTarget.value)}
          data-testid="packing-save-name"
          style={{ width: '100%', minHeight: 38, boxSizing: 'border-box', padding: '0 10px' }}
        />
        <div className="ts-actions" style={{ paddingTop: 0, flexWrap: 'wrap' }}>
          <button
            className="ts-button"
            type="button"
            disabled={busy || !hasResult || disabled}
            onClick={() => {
              onSavePacking(saveName.trim() || `${name || 'Solid'} · ${stats?.total ?? selectedCount} bodies`);
              setSaveName('');
            }}
            data-testid="packing-save"
          >
            Save packing
          </button>
          <button
            className="ts-button"
            type="button"
            disabled={busy || !selectedSavedPackingId || !selectedSavedPackingMatchesRecipe}
            onClick={onLoadSavedPacking}
            data-testid="packing-load"
          >
            Load
          </button>
          <button
            className="ts-button"
            type="button"
            disabled={busy || !selectedSavedPackingId}
            onClick={onDeleteSavedPacking}
            data-testid="packing-delete"
          >
            Delete
          </button>
        </div>
      </div>

      <div
        className="ts-polyhedron-stats"
        role="status"
        aria-live="polite"
        aria-atomic="true"
        data-testid="packing-progress"
        style={{
          display: 'grid',
          gap: 5,
          padding: '9px 10px',
          border: '1px solid #dce4dc',
          borderRadius: 8,
          background: '#fbfcf7',
        }}
      >
        <div className="ts-label">
          {stats?.status || (busy
            ? 'Preparing assembly…'
            : disabled
              ? 'Select an available solid recipe to begin.'
              : hasResult ? 'Last arrangement retained.' : 'Ready to assemble.')}
        </div>
        {(stats || busy) && (
          <>
            <div className="ts-value">{placed} / {total} bodies placed</div>
            <progress
              max={Math.max(1, total)}
              value={placed}
              aria-label="Bodies placed"
              style={{ display: 'block', width: '100%', height: 7 }}
            />
            <div className="ts-hint" style={{ fontVariantNumeric: 'tabular-nums' }}>
              {stats?.bonds ?? 0} bonds · {stats?.tried ?? 0} tried · {stats?.rejected ?? 0} rejected
            </div>
          </>
        )}
      </div>
      {error && <div className="surface-error" role="alert">{error}</div>}
      <div className="ts-hint">
        Unattached shapes are movable ghosts, not obstacles to magnetic matches. Ghosts move clear of the cluster. Stop keeps the last accepted arrangement.
        {' '}Camera, material, and wireframe controls stay available.
      </div>
    </section>
  );
}
