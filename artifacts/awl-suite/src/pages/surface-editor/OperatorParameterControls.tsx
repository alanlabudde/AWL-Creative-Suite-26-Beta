import { useEffect, useRef, useState } from 'react';
import { adjustableOperatorRecipe, adjustableOperators, initialOperatorValues } from './operatorParameters';
import './operator-controls.css';

interface Props {
  operation: string;
  recipe: string;
  faceCounts: Record<number, number>;
  disabled: boolean;
  loading: boolean;
  error: string | null;
  previewRequest: number;
  onPreview: (recipe: string | null) => void;
  onApply: (recipe: string) => void;
}

export default function OperatorParameterControls(props: Props) {
  const { operation, recipe, faceCounts, disabled, loading, error } = props;
  const code = operation[0];
  const definition = adjustableOperators[code];
  const [values, setValues] = useState(() => initialOperatorValues(code));
  const [faceSides, setFaceSides] = useState(0);
  const [baseRecipe, setBaseRecipe] = useState<string | null>(null);
  const callbacks = useRef(props);
  callbacks.current = props;
  const pending = baseRecipe !== null;
  const noMatchingFaces = faceSides !== 0 && !faceCounts[faceSides];
  const token = definition ? adjustableOperatorRecipe(code, valuesForCode(), faceSides) : operation;
  const previewRecipe = pending ? `${token}${baseRecipe}` : null;

  // A changed selector renders once before its effect installs the new defaults.
  function valuesForCode() {
    return { ...initialOperatorValues(code), ...values };
  }

  useEffect(() => {
    setValues(initialOperatorValues(code));
    setFaceSides(0);
    setBaseRecipe(null);
    callbacks.current.onPreview(null);
  }, [code]);

  useEffect(() => {
    setBaseRecipe(null);
    callbacks.current.onPreview(null);
  }, [recipe]);

  useEffect(() => {
    if (props.previewRequest > 0) setBaseRecipe(recipe);
  }, [props.previewRequest]);

  useEffect(() => {
    if (!pending) return;
    if (disabled || noMatchingFaces) {
      callbacks.current.onPreview(null);
      return;
    }
    const timer = window.setTimeout(() => callbacks.current.onPreview(previewRecipe), 140);
    return () => window.clearTimeout(timer);
  }, [previewRecipe, pending, disabled, noMatchingFaces]);

  useEffect(() => () => callbacks.current.onPreview(null), []);

  const cancel = () => {
    setBaseRecipe(null);
    callbacks.current.onPreview(null);
  };
  const updateValue = (key: string, value: number) => {
    setBaseRecipe(current => current ?? recipe);
    setValues(current => ({ ...current, [key]: value }));
  };

  return (
    <div className="ts-operator-parameters" data-studio-history-action="operator-preview"
      data-testid="operator-parameters" aria-label="Adjustable Conway operator controls">
      <h4>{definition ? `ADJ ${definition.label} controls` : 'Operator controls'}</h4>
      {!definition ? (
        <p className="ts-hint">This operation has no adjustable sliders. Use “Add operation to current solid”.</p>
      ) : (
        <>
          <p className="ts-hint">{definition.hint}</p>
          {definition.faceSelection && (
            <label className="ts-operator-field">
              <span>ADJ Apply to faces</span>
              <select className="ts-select" value={faceSides} disabled={disabled}
                onChange={event => {
                  setFaceSides(Number(event.currentTarget.value));
                  setBaseRecipe(current => current ?? recipe);
                }}>
                <option value={0}>All faces</option>
                {Array.from(new Set([3, 4, 5, 6, ...Object.keys(faceCounts).map(Number)]))
                  .sort((a, b) => a - b).map(sides => (
                    <option key={sides} value={sides}>
                      {sides}-sided faces ({faceCounts[sides] ?? 0})
                    </option>
                  ))}
              </select>
            </label>
          )}
          {definition.sliders.map(slider => (
            <label className="ts-operator-field" key={`${code}-${slider.key}`}>
              <span>ADJ {slider.label}<output>{valuesForCode()[slider.key].toFixed(2)}</output></span>
              <input type="range" min={slider.min} max={slider.max} step={slider.step}
                value={valuesForCode()[slider.key]} disabled={disabled}
                aria-label={`ADJ ${slider.label}`}
                onChange={event => updateValue(slider.key, Number(event.currentTarget.value))} />
            </label>
          ))}
          {noMatchingFaces && (
            <p role="status" className="ts-operator-warning">No {faceSides}-sided faces in the starting solid. Choose All faces or another size.</p>
          )}
          <p className="ts-hint" role="status">
            {pending ? 'Live preview — the starting solid is unchanged until Apply.' : 'Ready. Move a slider or press Preview to adjust one new operation.'}
          </p>
          <div className="ts-operator-actions">
            <button type="button" className="ts-button" disabled={disabled || noMatchingFaces}
              onClick={() => setBaseRecipe(recipe)}>Preview</button>
            <button type="button" className="ts-button" disabled={disabled}
              onClick={() => {
                setValues(initialOperatorValues(code));
                setFaceSides(0);
              }}>Reset</button>
            <button type="button" className="ts-button" disabled={!pending || disabled || loading || !!error || noMatchingFaces}
              onClick={() => {
                if (!previewRecipe) return;
                callbacks.current.onApply(previewRecipe);
                setBaseRecipe(null);
              }}>Apply</button>
            <button type="button" className="ts-button" disabled={!pending}
              onClick={cancel}>Cancel</button>
          </div>
          <div className="ts-hint">Each applied operation is undo-able in one step. Settings remain here for the next operation.</div>
        </>
      )}
    </div>
  );
}
