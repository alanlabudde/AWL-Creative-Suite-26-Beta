import { useEffect, useState, type CSSProperties } from 'react';
import {
  isFaceSharedClusterRecipe,
  isSpaceFillingAssemblyRecipe,
  isStaticSpaceTilingRecipe,
} from './space-filling';
import {
  buildPolyhedronLibraryGroups,
  operationGroups,
} from './polyhedronLibrary';
import PolyhedronObjectPicker from './PolyhedronObjectPicker';
import type { ObjectSetStageMode, StagedPolyhedron } from './objectSelection';
import OperatorParameterControls from './OperatorParameterControls';
import { adjustableOperators } from './operatorParameters';

export interface PolyhedronSummary {
  name: string;
  vertexCount: number;
  edgeCount: number;
  faceCount: number;
  cellCount?: number;
  isCellAssembly?: boolean;
  tilingLayerCounts?: number[];
}

interface PolyhedronControlsProps {
  recipe: string;
  onRecipeChange: (recipe: string) => void;
  onOperationPreview: (recipe: string | null) => void;
  onOperationApply: (recipe: string) => void;
  faceCounts: Record<number, number>;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  summary: PolyhedronSummary | null;
  loading: boolean;
  error: string | null;
  physicsActive: boolean;
  physicsLoading: boolean;
  physicsError: string | null;
  onPhysicsToggle: () => void;
  onPhysicsReset: () => void;
  tilingEnabled: boolean;
  onTilingEnabledChange: (value: boolean) => void;
  tilingLayers: number;
  onTilingLayersChange: (value: number) => void;
  objectPickerDisabled?: boolean;
  objectPickerOpenRequest?: number;
  onStageObjectSet?: (selection: StagedPolyhedron[], mode: ObjectSetStageMode) => Promise<void>;
}

const selectStyle: CSSProperties = {
  width: '100%',
  minHeight: 42,
  borderRadius: 9,
  border: '1px solid #dce4dc',
  background: '#fbfcf7',
  color: '#233333',
  padding: '0 11px',
  fontSize: 13,
};

export default function PolyhedronControls({
  recipe,
  onRecipeChange,
  onOperationPreview,
  onOperationApply,
  faceCounts,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  summary,
  loading,
  error,
  physicsActive,
  physicsLoading,
  physicsError,
  onPhysicsToggle,
  onPhysicsReset,
  tilingEnabled,
  onTilingEnabledChange,
  tilingLayers,
  onTilingLayersChange,
  objectPickerDisabled,
  objectPickerOpenRequest,
  onStageObjectSet,
}: PolyhedronControlsProps) {
  const [recipeDraft, setRecipeDraft] = useState(recipe);
  const [operation, setOperation] = useState('a');
  const [operationPreviewRequest, setOperationPreviewRequest] = useState(0);
  const isHoneycombRecipe = isSpaceFillingAssemblyRecipe(recipe);
  const isFaceSharedCluster = isFaceSharedClusterRecipe(recipe);
  const isStaticTiled = tilingEnabled && isStaticSpaceTilingRecipe(recipe);
  const isClusterTiled = tilingEnabled && isFaceSharedCluster;
  const isCellAssembly = isHoneycombRecipe || isStaticTiled || isClusterTiled;
  const canTileSelectedShape = (isStaticSpaceTilingRecipe(recipe) || isFaceSharedCluster) && !isHoneycombRecipe;
  const tileLayerCounts = summary?.tilingLayerCounts ?? [1];
  const maxTilingLayer = Math.max(0, tileLayerCounts.length - 1);
  const selectedTilingLayer = Math.max(0, Math.min(maxTilingLayer, tilingLayers));
  const selectedTileCount = tileLayerCounts[selectedTilingLayer] ?? 1;
  const pickerGroups = buildPolyhedronLibraryGroups(recipe, summary?.name ?? recipe);

  useEffect(() => setRecipeDraft(isHoneycombRecipe ? '' : recipe), [recipe, isHoneycombRecipe]);

  const applyRecipe = () => {
    if (isCellAssembly) return;
    const next = recipeDraft.trim().replace(/\s+/g, '');
    if (next) onRecipeChange(next);
  };

  const addOperation = () => {
    if (isCellAssembly) return;
    const base = recipeDraft.trim().replace(/\s+/g, '') || 'C';
    const next = `${operation}${base}`;
    setRecipeDraft(next);
    onRecipeChange(next);
  };

  return (
    <div className="ts-polyhedron-panel" data-testid="polyhedron-controls">
      <div className="ts-hint">
        Choose any solid from the catalog, then add Conway operations one at a time. Camera, material, lighting, mesh, tile, and export controls stay shared.
      </div>

      <PolyhedronObjectPicker
        groups={pickerGroups}
        activeRecipe={recipe}
        activeName={summary?.name ?? recipe}
        selectionMode="single"
        onSingleSelect={selectedRecipe => {
          setRecipeDraft(selectedRecipe);
          onRecipeChange(selectedRecipe);
        }}
        disabled={loading}
      />

      <PolyhedronObjectPicker
        groups={pickerGroups}
        activeRecipe={recipe}
        activeName={summary?.name ?? recipe}
        disabled={objectPickerDisabled}
        openRequest={objectPickerOpenRequest}
        onStageSelection={onStageObjectSet}
      />

      <div
        style={{
          display: 'grid',
          gap: 8,
          padding: 11,
          border: '1px solid #d7e4dc',
          borderRadius: 10,
          background: '#f2f7ef',
        }}
        data-testid="space-tiling-controls"
      >
        <div className="ts-label" style={{ fontSize: 12, letterSpacing: '0.06em' }}>
          3D Lattice &amp; Cluster
        </div>
        <div className="ts-hint">
          {isFaceSharedCluster
            ? 'Grow a non-overlapping cluster of regular dodecahedra that share pentagonal faces. This cluster does not fill all 3D space.'
            : 'Build a bounded, face-matched lattice from a verified space-filling cell.'}
        </div>
        <button
          className="ts-button"
          type="button"
          aria-pressed={tilingEnabled}
          disabled={!canTileSelectedShape}
          onClick={() => onTilingEnabledChange(!tilingEnabled)}
          data-testid="space-tiling-toggle"
          title={canTileSelectedShape
            ? isFaceSharedCluster
              ? 'Grow a finite cluster of regular dodecahedra joined across shared faces; this is not a space-filling tiling'
              : 'Repeat this verified cell through a finite 3D lattice cluster'
            : 'This shape does not have a verified single-cell lattice rule in this build'}
        >
          {tilingEnabled
            ? isFaceSharedCluster ? 'Dodecahedron cluster on' : '3D lattice on'
            : isFaceSharedCluster ? 'Build face-sharing cluster' : 'Build static 3D lattice'}
        </button>
        {tilingEnabled && canTileSelectedShape && (
          <div>
            <label className="ts-label" htmlFor="ts-tiling-count">
              {isFaceSharedCluster ? 'Cluster count' : 'Tile count'} · {selectedTileCount} {selectedTileCount === 1 ? 'cell' : 'cells'}
            </label>
            <input
              id="ts-tiling-count"
              type="range"
              min={0}
              max={maxTilingLayer}
              step={1}
              value={selectedTilingLayer}
              onChange={event => onTilingLayersChange(Number(event.currentTarget.value))}
              disabled={maxTilingLayer === 0}
              aria-label={isFaceSharedCluster ? 'Dodecahedron cluster cell count' : '3D tiling cell count'}
              data-testid="space-tiling-count"
              style={{ width: '100%', accentColor: '#218a76' }}
            />
            <div className="ts-hint" aria-live="polite">
              {selectedTilingLayer} complete {isFaceSharedCluster ? 'cluster layer' : 'neighbor shell'}{selectedTilingLayer === 1 ? '' : 's'} · safe limit {tileLayerCounts.at(-1) ?? 1} cells
            </div>
          </div>
        )}
        {!canTileSelectedShape && !isHoneycombRecipe && (
          <div className="ts-hint">
            Verified tiling is available for cubes, rhombic dodecahedra, and truncated octahedra.
          </div>
        )}
        {isHoneycombRecipe && (
          <div className="ts-hint">
            This recipe already contains multiple cells; its arrangement is shown without the single-cell tiling control.
          </div>
        )}
      </div>

      <section className="ts-conway-box" aria-label="Conway operations">
      <h3>Conway operations</h3>
      <div>
        <label className="ts-label" htmlFor="ts-solid-operation">Conway operation</label>
        <select
          id="ts-solid-operation"
          className="ts-select"
          style={selectStyle}
          value={operation}
          onChange={(event) => setOperation(event.currentTarget.value)}
          disabled={isCellAssembly}
        >
          {operationGroups.map(group => (
            <optgroup key={group.label} label={group.label}>
              {group.options.map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>
      <OperatorParameterControls operation={operation} recipe={recipe}
        faceCounts={faceCounts} disabled={isCellAssembly} loading={loading} error={error}
        previewRequest={operationPreviewRequest}
        onPreview={onOperationPreview} onApply={onOperationApply} />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
      <button
        className="ts-button"
        type="button"
        data-testid="solid-add-operation"
        style={{ flex: '1 1 160px', width: 'auto' }}
        onClick={() => adjustableOperators[operation[0]]
          ? setOperationPreviewRequest(request => request + 1)
          : addOperation()}
        disabled={isCellAssembly}
      >
        {adjustableOperators[operation[0]] ? 'Preview adjustable operation' : 'Add operation to current solid'}
      </button>
      <button className="ts-button" type="button" style={{ width: 'auto' }}
        disabled={!canUndo} onClick={onUndo}
        title="Undo the last studio change" aria-label="Undo studio change"
        data-studio-history-action="undo" data-testid="solid-operation-undo">
        Undo
      </button>
      <button className="ts-button" type="button" style={{ width: 'auto' }}
        disabled={!canRedo} onClick={onRedo}
        title="Redo the last undone studio change" aria-label="Redo studio change"
        data-studio-history-action="redo" data-testid="solid-operation-redo">
        Redo
      </button>
      </div>

      <div>
        <label className="ts-label" htmlFor="ts-solid-recipe">Recipe</label>
        <input
          id="ts-solid-recipe"
          className="ts-select"
          style={selectStyle}
          type="text"
          autoCapitalize="off"
          spellCheck={false}
          value={isHoneycombRecipe ? 'Tetrahedron–octahedron honeycomb sample' : recipeDraft}
          maxLength={120}
          onChange={(event) => setRecipeDraft(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') applyRecipe();
          }}
          aria-label="Polyhedron recipe"
          data-testid="solid-recipe-input"
          disabled={isCellAssembly}
        />
      </div>
      <button
        className="ts-button"
        type="button"
        data-testid="solid-apply-recipe"
        onClick={applyRecipe}
        disabled={isCellAssembly}
      >
        Apply recipe
      </button>
      <div className="ts-hint">
        {isCellAssembly
          ? 'This is a finite, face-matched tetrahedron–octahedron honeycomb sample. Its outer boundary is open; more cells continue beyond it. Choose Conway generation colors to distinguish the cell types.'
          : <>Operators go before the seed: <code>aC</code> means ambo applied to a cube. Advanced recipes may also use parameters, such as <code>u(2,1)I</code>.</>}
      </div>
      </section>

      <div className="ts-polyhedron-stats" role="status" aria-live="polite">
        {loading
          ? 'Building solid…'
          : summary
            ? `${summary.name} · ${summary.vertexCount} vertices · ${summary.edgeCount} edges · ${summary.faceCount} faces`
            : 'Choose a seed to begin.'}
      </div>
      {error && <div className="surface-error" role="alert">{error}</div>}

      <div className="ts-polyhedron-physics">
        <div className="ts-label">Rapier physics preview</div>
        <div className="ts-hint">
          {summary?.isCellAssembly
            ? 'A multi-cell tiling is a geometric preview, not one rigid physics body.'
            : 'Optional proof: drop the solid onto a floor. Concave recipes use a convex-hull collision approximation. Physics stays idle until started.'}
        </div>
        <div className="ts-actions">
          <button
            className="ts-button"
            type="button"
            data-testid="solid-physics-toggle"
            aria-pressed={physicsActive}
            onClick={onPhysicsToggle}
            disabled={physicsLoading || loading || !summary || summary.isCellAssembly}
          >
            {physicsLoading ? 'Starting…' : physicsActive ? 'Stop bounce test' : 'Start bounce test'}
          </button>
          <button
            className="ts-button"
            type="button"
            data-testid="solid-physics-reset"
            onClick={onPhysicsReset}
            disabled={!physicsActive || physicsLoading}
          >
            Reset drop
          </button>
        </div>
        {physicsError && <div className="surface-error" role="alert">{physicsError}</div>}
      </div>
      <div className="ts-hint">
        Geometry engine: <a href="/licenses/polyhedronisme-MIT.txt" target="_blank" rel="noreferrer">polyHédronisme by Anselm Levskaya · MIT</a> ·
        {' '}Physics: <a href="/licenses/rapier-Apache-2.0.txt" target="_blank" rel="noreferrer">Rapier by Dimforge · Apache 2.0</a>
        {' '}· Geometry: <a href="/licenses/martinez-MIT.txt" target="_blank" rel="noreferrer">Martinez · MIT</a>
        {' '}and <a href="/licenses/polygon-clipping-MIT.txt" target="_blank" rel="noreferrer">polygon-clipping · MIT</a>
      </div>
    </div>
  );
}
