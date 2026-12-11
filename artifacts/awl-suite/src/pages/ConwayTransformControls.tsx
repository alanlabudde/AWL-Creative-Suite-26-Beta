import { useState } from 'react';
import { operationGroups } from '../lib/conway-way/catalogue';
import type { OperationNotice, TransformProblem } from '../lib/conway-way/useConwayHistory';
import type { OperationStep } from '../lib/conway-way/operators';
import { assessPlanarRecipe, planarCapability, planarOperationNote } from '../lib/conway-way/planar-catalogue';
import ConwayTransformNotice from './ConwayTransformNotice';

type Props = {
  loaded: boolean; busy: boolean; applied: boolean; recipe: string;
  layerOptions: { id: number; label: string; faces: number }[];
  selectedLayerIds: number[];
  onLayerSelectionChange: (ids: number[]) => void;
  steps: OperationStep[]; cursor: number; warnings: string[];
  operationNotice: OperationNotice | null; onDismissOperationNotice: () => void;
  displayHint?: string;
  problem: TransformProblem | null; onDismissProblem: () => void; onTryHeavy: () => void; heavyRunning: boolean;
  onApply: (recipe: string) => void; onReset: () => void; onCancel: () => void;
  onCopyRecipe: () => void;
};
export default function ConwayTransformControls(props: Props) {
  const [selected, setSelected] = useState('k(0,0.12)');
  const [argumentsText, setArgumentsText] = useState('0,0.12');
  const [recipeInput, setRecipeInput] = useState('');
  const code = selected[0], hasArguments = selected.includes('(') || ['t', 'L', 'I', 'K'].includes(code);
  const operation = hasArguments && argumentsText.trim() ? `${code}(${argumentsText})` : code;
  const recipeAssessment = assessPlanarRecipe(recipeInput);
  const choose = (value: string) => {
    setSelected(value); setArgumentsText(value.match(/\(([^)]*)\)/)?.[1] ?? '');
  };
  return <section className="cw-section cw-transform" aria-label="Conway transformations">
    <h2>Conway operators · Planar 2D</h2>
    <label className="cw-field">Operator
      <select value={selected} onChange={e => choose(e.target.value)} data-testid="select-operator">
        {operationGroups.map(group => <optgroup key={group.label} label={group.label}>
          {group.options.map(([token, label]) => {
            const capability = planarCapability(token[0]);
            const tag = capability === 'ready' ? '[2D]' : capability === 'unchanged' ? '[NO 2D CHANGE]' : '[3D ONLY]';
            const color = capability === 'ready' ? '#17643a' : capability === 'unchanged' ? '#795400' : '#9b2929';
            return <option key={token} value={token} style={{ color }}>{tag} {label} · {token}</option>;
          })}
        </optgroup>)}
      </select>
    </label>
    <div className="cw-planar-legend" role="group" aria-label="2D operator key">
      <span className="cw-planar-ready"><i />[2D] Works and can be combined</span>
      <span className="cw-planar-unchanged"><i />[NO 2D CHANGE] Flat mode has no effect</span>
      <span className="cw-planar-unavailable"><i />[3D ONLY] Not available in 2D</span>
    </div>
    <p className="cw-small" role="status" data-testid="text-planar-operation-note">{planarOperationNote(code)}</p>
    {hasArguments && <label className="cw-field">ADJ arguments
      <input type="text" value={argumentsText} onChange={e => setArgumentsText(e.target.value)} data-testid="input-operator-arguments" />
    </label>}
    {props.layerOptions.length > 1 && <fieldset className="cw-layer-picker" data-testid="fieldset-transform-layers">
      <legend>Apply to polygon groups</legend>
      <label className="cw-check"><input type="checkbox"
        checked={props.selectedLayerIds.length === props.layerOptions.length}
        onChange={e => props.onLayerSelectionChange(e.target.checked ? props.layerOptions.map(layer => layer.id) : [])} />
        All groups ({props.layerOptions.length})</label>
      <p className="cw-small">
        {props.selectedLayerIds.length === props.layerOptions.length
          ? 'All disconnected polygon groups are included.'
          : `${props.selectedLayerIds.length} of ${props.layerOptions.length} groups selected.`}
        {' '}Groups are connected regions, not separate source drawings.
      </p>
      <details>
        <summary className="cw-small" style={{ cursor: 'pointer', padding: '4px 0' }}>Choose individual groups</summary>
        <div style={{ maxHeight: 180, overflowY: 'auto', paddingTop: 4 }}>
          {props.layerOptions.map(layer => <label className="cw-check" key={layer.id}>
            <input type="checkbox" checked={props.selectedLayerIds.includes(layer.id)}
              onChange={e => props.onLayerSelectionChange(e.target.checked
                ? [...new Set([...props.selectedLayerIds, layer.id])]
                : props.selectedLayerIds.filter(id => id !== layer.id))} />
            {layer.label} · {layer.faces} {layer.faces === 1 ? 'polygon' : 'polygons'}
          </label>)}
        </div>
      </details>
    </fieldset>}
    <div className="cw-row" style={{ marginTop: 10 }}>
      <button className="cw-btn cw-btn-gold" onClick={() => props.onApply(operation)}
        disabled={!props.loaded || props.busy} data-testid="button-apply-operation">
        {props.busy ? 'Working…' : `Add ${operation}`}
      </button>
      <button className="cw-btn" onClick={props.onReset} disabled={!props.applied || props.busy} data-testid="button-reset">Reset</button>
      {props.busy && <button className="cw-btn" onClick={props.onCancel} data-testid="button-cancel-operation">Cancel</button>}
    </div>
    {props.operationNotice && <div className={`cw-operation-notice ${props.operationNotice.kind}`}
      role="status" data-testid="notice-operation-result">
      <div className="cw-operation-notice-head">
        <strong>{props.operationNotice.kind === 'changed' ? 'Geometry changed' : 'No geometry change'}</strong>
        <button type="button" className="cw-notice-dismiss" onClick={props.onDismissOperationNotice}
          aria-label="Dismiss operation result">Dismiss</button>
      </div>
      <p>{props.operationNotice.message}</p>
      {props.displayHint && <p className="cw-small">{props.displayHint}</p>}
    </div>}
    <ConwayTransformNotice problem={props.problem} onClose={props.onDismissProblem}
      onTry={props.onTryHeavy} heavyRunning={props.heavyRunning} onCancel={props.onCancel} />
    <p className="cw-small" style={{ marginTop: 8 }}>Adds to the current result, even while viewing Original. The original stays intact. Undo/Redo are at the top.</p>
    <label className="cw-field" style={{ marginTop: 12 }}>Apply a recipe to the current result
      <input type="text" value={recipeInput} onChange={e => setRecipeInput(e.target.value)}
        maxLength={120} placeholder="Example: ak applies Kis, then Ambo" data-testid="input-operator-recipe" />
    </label>
    {recipeAssessment && <p className={`cw-recipe-planar-status ${recipeAssessment.kind}`}
      role="status" data-testid="text-recipe-planar-status">{recipeAssessment.message}</p>}
    <button className="cw-btn" onClick={() => props.onApply(recipeInput)} disabled={!props.loaded || props.busy || !recipeInput.trim()} data-testid="button-apply-recipe">Apply recipe</button>
    <p className="cw-small">Rightmost letter runs first. A failed recipe leaves the entire previous result and history intact.</p>
    <h2 style={{ marginTop: 14 }}>Recipe history · {props.cursor + 1} / 24</h2>
    <output className="cw-recipe" data-testid="text-recipe">{props.recipe || 'Original grid'}</output>
    <button className="cw-btn" disabled={!props.recipe} onClick={props.onCopyRecipe}>Copy active recipe</button>
    <p className="cw-small">History stays in this open workbench. Copy the recipe to recreate it after a reload.</p>
    {props.steps.length > 0 && <ol className="cw-history" data-testid="list-operation-history">
      {props.steps.map((step, index) => <li key={index} className={index > props.cursor ? 'cw-history-future' : ''}>
        {step.operation} {index === props.cursor ? '← current' : index > props.cursor ? '· available to redo' : ''}
      </li>)}
    </ol>}
    <p className="cw-small">{operationGroups.reduce((n, group) => n + group.options.length, 0)} menu entries are tagged by 2D behavior. Combine [2D] entries in recipes; [3D ONLY] entries are kept visible but do not run on a flat drawing. Concave cells may be divided locally into convex cells for safe placement. Graham Bell’s solid operators are unchanged.</p>
    {props.warnings.map(warning => <p key={warning} className="cw-small cw-operation-warning" role="status">{warning}</p>)}
  </section>;
}
