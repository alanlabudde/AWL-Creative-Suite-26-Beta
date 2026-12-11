import type { StagedPolyhedron } from './objectSelection';
import { MAX_PACKING_BODIES } from './packing/limits';
import {
  MAX_COLLISION_FOOTPRINT_PERCENT,
  MAX_SCENE_OBJECT_SIZE_PERCENT,
  MIN_COLLISION_FOOTPRINT_PERCENT,
} from './sceneVolume';

interface ScatterAttractControlsProps {
  selection: StagedPolyhedron[];
  sourceSelection: StagedPolyhedron[];
  active: boolean;
  paused: boolean;
  frozen: boolean;
  atObjectSet: boolean;
  countUpdating: boolean;
  toroidalWrap: boolean;
  depthBoundaryMode: 'bounce' | 'wrap';
  loading: boolean;
  gravityPercent: number;
  interactionPercent: number;
  countMultiplierPercent: number;
  thrustPercent: number;
  thrustActive: boolean;
  clusterSizePercent: number;
  collisionFootprintPercent: number;
  expansionPercent: number;
  error: string | null;
  disabled: boolean;
  onGravityChange: (value: number) => void;
  onInteractionChange: (value: number) => void;
  onCountMultiplierChange: (value: number) => void;
  onPausedChange: (value: boolean) => void;
  onDepthBoundaryModeChange: (value: 'bounce' | 'wrap') => void;
  onToggle: () => void;
  onReset: () => void;
  onReturnToObjectSet: () => void;
  onThrustChange: (value: number) => void;
  onThrustActiveChange: (value: boolean) => void;
  onCollisionFootprintChange: (value: number) => void;
  onRandomizeDirections: () => void;
  onExpansionChange: (value: number) => void;
  selectedBody: { label: string; sizeFactor: number } | null;
  selectedCount: number;
  selectAll: boolean;
  multiSelect: boolean;
  onSelectAllChange: (value: boolean) => void;
  onMultiSelectChange: (value: boolean) => void;
  onSelectedSizeChange: (factor: number) => void;
  onSelectedGroupSizeChange: (percent: number) => void;
  transformMode: 'move' | 'rotate';
  onTransformModeChange: (value: 'move' | 'rotate') => void;
  onDirectionNudge: (dx: number, dy: number) => void;
  onSelectedDepthChange: (distanceTowardCamera: number) => void;
  onEditObjectSet: () => void;
}

export default function ScatterAttractControls({
  selection, sourceSelection, active, paused, frozen, atObjectSet, toroidalWrap, depthBoundaryMode, loading,
  countUpdating,
  gravityPercent, interactionPercent, countMultiplierPercent, thrustPercent, thrustActive, clusterSizePercent, collisionFootprintPercent, expansionPercent, error, disabled,
  onGravityChange, onInteractionChange, onCountMultiplierChange, onPausedChange, onDepthBoundaryModeChange, onToggle, onReset, onReturnToObjectSet,
  onThrustChange, onThrustActiveChange, onCollisionFootprintChange, onRandomizeDirections, onExpansionChange,
  selectedBody, selectedCount, selectAll, multiSelect, onSelectAllChange, onMultiSelectChange,
  onSelectedSizeChange, onSelectedGroupSizeChange,
  transformMode, onTransformModeChange, onDirectionNudge, onSelectedDepthChange,
  onEditObjectSet,
}: ScatterAttractControlsProps) {
  const total = selection.reduce((sum, item) => sum + item.count, 0);
  const sourceTotal = sourceSelection.reduce((sum, item) => sum + item.count, 0);
  const requestedTotal = Math.round(sourceTotal * countMultiplierPercent / 100);
  const countCapped = requestedTotal > MAX_PACKING_BODIES;
  const countMultiplierMax = sourceTotal > 0
    ? Math.max(100, Math.floor(MAX_PACKING_BODIES / sourceTotal * 100))
    : 400;
  const ready = total >= 1 && total <= MAX_PACKING_BODIES;
  const hasScene = active || frozen;
  const liveScene = active || (frozen && !atObjectSet);
  const hasTransformTarget = hasScene && selectedCount > 0;
  const multiplierDisabled = loading || disabled;
  const needsNewScene = !active && (!frozen || atObjectSet);
  const toggleDisabled = loading || (needsNewScene && (!ready || disabled));
  const pauseLabel = atObjectSet
    ? 'Ⅱ Pause'
    : frozen
      ? '▶ Resume'
    : paused
      ? '▶ Resume'
      : 'Ⅱ Pause';
  const handlePauseToggle = () => {
    if (frozen && !atObjectSet) onToggle();
    else if (active) onPausedChange(!paused);
  };

  return (
    <section className="ts-packing-controls ts-scatter-controls" aria-label="Scatter and attract"
      data-testid="scatter-attract-controls"
      style={{ display: 'grid', gap: 10, minWidth: 0, padding: 11, border: '1px solid #ff3d86', borderRadius: 10, background: 'linear-gradient(145deg, #210b1b, #130d22)', boxShadow: '0 0 14px #ff2d781f, inset 0 0 20px #de18880c', color: '#f6e7f1' }}>
      <style>{`
        .ts-scatter-controls .ts-label, .ts-scatter-controls .ts-value { color: #f5d7e7; }
        .ts-scatter-controls .ts-hint { color: #c8aabd; }
        .ts-scatter-controls .ts-button { background: #35172a; color: #ffe3f0; border-color: #ff65a155; }
        .ts-scatter-controls .ts-range { accent-color: #ff4388; }
        .ts-scatter-controls :disabled { opacity: .45; cursor: not-allowed; }
        .ts-scene-controller-grid button { min-width: 0; min-height: 38px; padding: 3px 5px; }
        .ts-scene-controller-grid button span { display: block; font-size: 9px; line-height: 1; opacity: .76; }
      `}</style>
      <div>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
          <div className="ts-label" style={{ fontSize: 12, letterSpacing: '0.06em', color: '#ff65a1' }}>Scatter &amp; Attract</div>
          <button
            className="ts-button"
            type="button"
            onClick={onEditObjectSet}
            data-testid="scatter-edit-object-set"
            style={{ minHeight: 34, padding: '0 9px', whiteSpace: 'nowrap' }}
          >
            Edit object set
          </button>
        </div>
        <div className="ts-hint" style={{ color: '#c8aabd' }}>
          {active || (frozen && !atObjectSet)
            ? 'Edits apply the next time you start a scene; this running collection stays unchanged.'
            : atObjectSet
              ? 'Back at the original object-set arrangement. Edit the set or start it again.'
              : 'Starts the selected shapes as separate rigid bodies.'} {sourceSelection.length
            ? sourceSelection.map(item => `${item.label} × ${item.count}`).join(' · ')
            : 'The current solid is used as the default object.'}
        </div>
        <div className="ts-hint" style={{ color: '#c8aabd' }}>
          The camera and theater stay fixed. Direction controls affect only the selected object or group.
        </div>
      </div>
      <div className="ts-actions" style={{ paddingTop: 0, flexWrap: 'wrap' }}>
        <button
          className="ts-button"
          type="button"
          aria-pressed={multiSelect}
          disabled={!hasScene || loading}
          onClick={() => onMultiSelectChange(!multiSelect)}
          data-testid="scatter-multi-select"
        >
          {multiSelect ? 'Done selecting' : 'Multi-select'}
        </button>
        <button
          className="ts-button"
          type="button"
          aria-pressed={selectAll}
          disabled={!hasScene || loading}
          onClick={() => onSelectAllChange(!selectAll)}
          data-testid="scatter-select-all"
        >
          {selectAll ? 'All objects selected' : 'Select all objects'}
        </button>
        {selectedCount > 0 && !selectAll && (
          <button
            className="ts-button"
            type="button"
            disabled={loading}
            onClick={() => onSelectAllChange(false)}
            data-testid="scatter-clear-selection"
          >
            Clear selection
          </button>
        )}
        {hasScene && (
          <span className="ts-hint">
            {multiSelect
              ? `${selectedCount} selected · tap shapes to add or remove them`
              : selectAll
                ? 'Drag to move the collection together.'
                : selectedCount > 1
                  ? `${selectedCount} selected · use the controller to move or rotate them`
                  : selectedBody
                    ? `Selected: ${selectedBody.label}`
                    : 'Tap a shape to select it.'}
          </span>
        )}
      </div>
      <div className="ts-control" data-testid="scatter-body-count-multiplier">
        <div className="ts-range-heading">
          <label className="ts-label" htmlFor="ts-scatter-count-multiplier">Body count multiplier</label>
          <output className="ts-value" htmlFor="ts-scatter-count-multiplier">
            {countUpdating ? 'Updating… ' : ''}{countMultiplierPercent}% · {total}/{MAX_PACKING_BODIES}
          </output>
        </div>
        <input id="ts-scatter-count-multiplier" className="ts-range" type="range" min={0} max={countMultiplierMax} step={1}
          value={countMultiplierPercent} disabled={multiplierDisabled}
          onChange={event => onCountMultiplierChange(Number(event.currentTarget.value))}
          data-testid="scatter-count-multiplier" />
        <div className="ts-hint">
          Scales each selected shape’s share proportionally up to {MAX_PACKING_BODIES} bodies. {countCapped
            ? `The requested ${requestedTotal} bodies are capped at ${MAX_PACKING_BODIES}. `
            : ''}{liveScene
              ? 'Changes add or remove bodies in the running scene; crowded additions relax their collision spacing.'
              : 'Counts apply when you start a scene.'}
        </div>
      </div>
      <div className="ts-control" data-testid="scatter-object-controller">
        <div className="ts-range-heading">
          <span className="ts-label">Object / group controller</span>
          <span className="ts-actions" style={{ paddingTop: 0, gap: 4 }}>
            <button className="ts-button" type="button" aria-pressed={transformMode === 'move'}
              disabled={loading} onClick={() => onTransformModeChange('move')}>Move</button>
            <button className="ts-button" type="button" aria-pressed={transformMode === 'rotate'}
              disabled={loading} onClick={() => onTransformModeChange('rotate')}>Rotate</button>
          </span>
        </div>
        <div className="ts-hint">
          {transformMode === 'move'
            ? 'Arrows nudge in the directions you see on screen.'
            : 'Arrows tilt the selected object or group from your view.'}
        </div>
        <div className="ts-scene-controller-grid" role="group" aria-label="Selected object or group controls"
          style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr)) auto', gap: 4, marginTop: 7 }}>
          <button className="ts-button" type="button" aria-label="Move or rotate up-left"
            disabled={!hasTransformTarget || loading} onClick={() => onDirectionNudge(-1, 1)}>↖<span>UL</span></button>
          <button className="ts-button" type="button" aria-label="Move or rotate up"
            disabled={!hasTransformTarget || loading} onClick={() => onDirectionNudge(0, 1)}>↑<span>U</span></button>
          <button className="ts-button" type="button" aria-label="Move or rotate up-right"
            disabled={!hasTransformTarget || loading} onClick={() => onDirectionNudge(1, 1)}>↗<span>UR</span></button>
          <button className="ts-button" type="button" aria-label="Bring selected object or group forward"
            disabled={!hasTransformTarget || loading} onClick={() => onSelectedDepthChange(0.25)}>F ↑</button>

          <button className="ts-button" type="button" aria-label="Move or rotate left"
            disabled={!hasTransformTarget || loading} onClick={() => onDirectionNudge(-1, 0)}>←<span>L</span></button>
          <button className="ts-button" type="button" aria-label={pauseLabel}
            disabled={!active && !(frozen && !atObjectSet) || loading}
            onClick={handlePauseToggle} data-testid="scatter-attract-pause">{pauseLabel}</button>
          <button className="ts-button" type="button" aria-label="Move or rotate right"
            disabled={!hasTransformTarget || loading} onClick={() => onDirectionNudge(1, 0)}>→<span>R</span></button>
          <button className="ts-button" type="button" aria-label="Push selected object or group back"
            disabled={!hasTransformTarget || loading} onClick={() => onSelectedDepthChange(-0.25)}>B ↓</button>

          <button className="ts-button" type="button" aria-label="Move or rotate down-left"
            disabled={!hasTransformTarget || loading} onClick={() => onDirectionNudge(-1, -1)}>↙<span>DL</span></button>
          <button className="ts-button" type="button" aria-label="Move or rotate down"
            disabled={!hasTransformTarget || loading} onClick={() => onDirectionNudge(0, -1)}>↓<span>D</span></button>
          <button className="ts-button" type="button" aria-label="Move or rotate down-right"
            disabled={!hasTransformTarget || loading} onClick={() => onDirectionNudge(1, -1)}>↘<span>DR</span></button>
          <span aria-hidden="true" />
        </div>
      </div>
      {selectedBody && !selectAll && (active || frozen) && (
        <div className="ts-control" data-testid="scatter-selected-object">
          <div className="ts-range-heading">
            <label className="ts-label" htmlFor="ts-selected-object-size">{selectedBody.label} size</label>
            <output className="ts-value" htmlFor="ts-selected-object-size">
              {Math.round(selectedBody.sizeFactor * 100)}%
            </output>
          </div>
          <input id="ts-selected-object-size" className="ts-range" type="range" min={1} max={1600} step={1}
            value={Math.round(selectedBody.sizeFactor * 100)}
            onChange={event => onSelectedSizeChange(Number(event.currentTarget.value) / 100)}
            data-testid="scatter-selected-size" />
        </div>
      )}
      <div className="ts-control">
        <div className="ts-range-heading">
          <label className="ts-label" htmlFor="ts-scatter-gravity">Environmental gravity</label>
          <output className="ts-value" htmlFor="ts-scatter-gravity">
            {gravityPercent === 0 ? 'Neutral' : `${Math.abs(gravityPercent)}% ${gravityPercent > 0 ? 'down' : 'up'}`}
          </output>
        </div>
        <input id="ts-scatter-gravity" className="ts-range" type="range" min={-100} max={100} step={1}
          value={gravityPercent} disabled={loading || disabled}
          onChange={event => onGravityChange(Number(event.currentTarget.value))} />
      </div>
      <div className="ts-control" data-testid="scatter-depth-boundary-control">
        <label className="ts-label" htmlFor="ts-scatter-depth-boundary">Depth boundary</label>
        <select
          id="ts-scatter-depth-boundary"
          className="ts-select"
          value={depthBoundaryMode}
          disabled={!toroidalWrap || loading || disabled}
          onChange={event => onDepthBoundaryModeChange(event.currentTarget.value as 'bounce' | 'wrap')}
          data-testid="scatter-depth-boundary"
          style={{ width: '100%', marginTop: 5 }}
        >
          <option value="bounce">Bounce at near/far walls</option>
          <option value="wrap">Pass through to the opposite side</option>
        </select>
        <div className="ts-hint">
          {toroidalWrap
            ? 'Left/right and top/bottom still wrap across the canvas.'
            : 'Turn canvas toroidal wrapping on to use depth boundaries.'}
        </div>
      </div>
      {(selectAll || selectedCount > 1) && hasScene && (
        <div className="ts-control">
          <div className="ts-range-heading">
            <label className="ts-label" htmlFor="ts-scatter-cluster-size">Selected group size</label>
            <output className="ts-value" htmlFor="ts-scatter-cluster-size">{clusterSizePercent}%</output>
          </div>
          <input id="ts-scatter-cluster-size" className="ts-range" type="range" min={10} max={MAX_SCENE_OBJECT_SIZE_PERCENT} step={1}
            value={clusterSizePercent} disabled={loading || disabled}
            onChange={event => onSelectedGroupSizeChange(Number(event.currentTarget.value))}
            data-testid="scatter-cluster-size" />
          <div className="ts-hint">Scales member shapes and spacing together, preserving the group’s proportions.</div>
        </div>
      )}
      <div className="ts-control">
        <div className="ts-range-heading">
          <label className="ts-label" htmlFor="ts-scatter-collision-footprint">Collision envelope</label>
          <output className="ts-value" htmlFor="ts-scatter-collision-footprint">{collisionFootprintPercent}%</output>
        </div>
        <input id="ts-scatter-collision-footprint" className="ts-range" type="range"
          min={MIN_COLLISION_FOOTPRINT_PERCENT} max={MAX_COLLISION_FOOTPRINT_PERCENT} step={1}
          value={collisionFootprintPercent} disabled={loading || disabled}
          onChange={event => onCollisionFootprintChange(Number(event.currentTarget.value))}
          data-testid="scatter-collision-footprint" />
        <div className="ts-hint">
          100% matches the visible shape. Lower values allow artwork overlap; higher values add an invisible outer collision boundary without changing visible size or mass.
        </div>
      </div>
      <div className="ts-control">
        <div className="ts-range-heading">
          <label className="ts-label" htmlFor="ts-scatter-interaction">Universal object gravity</label>
          <output className="ts-value" htmlFor="ts-scatter-interaction">
            {interactionPercent === 0 ? 'Neutral' : `${Math.abs(interactionPercent)}% ${interactionPercent > 0 ? 'attract' : 'repel'}`}
          </output>
        </div>
        <input id="ts-scatter-interaction" className="ts-range" type="range" min={-100} max={100} step={1}
          value={interactionPercent} disabled={loading || disabled}
          onChange={event => onInteractionChange(Number(event.currentTarget.value))} />
        <div className="ts-hint">
          Soft response through most of the slider; the strong end is capped. Positive pulls bodies together; negative pushes them apart.
        </div>
      </div>
      <div className="ts-control">
        <div className="ts-range-heading">
          <label className="ts-label" htmlFor="ts-scatter-expansion">Expand spacing</label>
          <output className="ts-value" htmlFor="ts-scatter-expansion">{expansionPercent}%</output>
        </div>
        <input id="ts-scatter-expansion" className="ts-range" type="range" min={100} max={500} step={1}
          value={expansionPercent} disabled={(!active && !frozen) || loading}
          onChange={event => onExpansionChange(Number(event.currentTarget.value))} />
        <div className="ts-hint">Moves centers apart without shrinking objects. Theater walls limit spacing; Donut wraps it.</div>
      </div>
      <div className="ts-control">
        <div className="ts-range-heading">
          <label className="ts-label" htmlFor="ts-scatter-thrust">Rocket thrust</label>
          <output className="ts-value" htmlFor="ts-scatter-thrust">{thrustPercent}%</output>
        </div>
        <input id="ts-scatter-thrust" className="ts-range" type="range" min={0} max={100} step={1}
          value={thrustPercent} disabled={loading || disabled}
          onChange={event => onThrustChange(Number(event.currentTarget.value))} />
        <div className="ts-hint">Thrust keeps applying in each object’s randomized direction until you turn it off.</div>
      </div>
      <div className="ts-actions" style={{ paddingTop: 0, flexWrap: 'wrap' }}>
        <button className="ts-button" type="button" disabled={toggleDisabled} onClick={onToggle}
          data-testid="scatter-attract-toggle">
          {loading ? 'Preparing…' : active ? 'Freeze & keep collection' : frozen && !atObjectSet ? 'Resume scene' : `Start from object set · ${total} bodies`}
        </button>
        <button className="ts-button" type="button" disabled={!active || loading}
          onClick={onRandomizeDirections}>Randomize directions</button>
        <button className="ts-button" type="button" disabled={!active || loading || thrustPercent === 0}
          aria-pressed={thrustActive}
          onClick={() => onThrustActiveChange(!thrustActive)}
          data-testid="scatter-thrust-toggle">
          {thrustActive ? 'Thrust on · click to stop' : 'Thrust off · click to start'}
        </button>
        <button className="ts-button" type="button" disabled={!hasScene || loading}
          onClick={onReturnToObjectSet} data-testid="scatter-return-object-set">Return to object set</button>
        <button className="ts-button" type="button" disabled={!hasScene || loading} onClick={onReset}
          data-testid="scatter-attract-reset">Reset positions</button>
      </div>
      <div className="ts-hint" style={{ color: '#c8aabd' }}>Live scene limit: {MAX_PACKING_BODIES} bodies. This mode is separate from static fuzzy packing.</div>
      {error && <div className="ts-error" role="alert">{error}</div>}
    </section>
  );
}
