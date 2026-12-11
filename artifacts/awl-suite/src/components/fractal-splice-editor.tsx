import type { CSSProperties } from 'react';
import {
  MAX_SPLICE_STEPS,
  MIN_SPLICE_STEPS,
  moveSpliceStep,
  type SpliceSettings,
  type SpliceStep,
} from '../lib/fractal-splice';
import { FractalButton } from './fractal-controls';

type FormulaOption = { value: number; label: string; color?: string };

type FractalSpliceEditorProps = {
  value: SpliceSettings;
  onChange: (next: SpliceSettings) => void;
  options: readonly FormulaOption[];
  unavailableReason?: string;
};

const mono: CSSProperties = { fontFamily: '"Roboto Mono", monospace' };
const panelText = '#d8c29a';
const mutedText = '#95856e';
const border = '#49351f';
const fColor = '#f0bb68';
const gColor = '#8bc5bd';

export function FractalSpliceEditor({
  value,
  onChange,
  options,
  unavailableReason,
}: FractalSpliceEditorProps) {
  const change = (patch: Partial<SpliceSettings>) => onChange({ ...value, ...patch });
  const formulaLabel = (step: SpliceStep) => {
    if (typeof step === 'number') {
      return options.find(option => option.value === step)?.label ?? `Formula ${step}`;
    }
    const selected = options.find(option =>
      option.value === (step === 'F' ? value.formulaF : value.formulaG),
    );
    return selected?.label ?? `Formula ${step}`;
  };

  const selectStyle: CSSProperties = {
    ...mono,
    width: '100%',
    minWidth: 0,
    minHeight: 38,
    padding: '7px 8px',
    border: `1px solid ${border}`,
    borderRadius: 5,
    background: '#17110d',
    color: panelText,
    fontSize: 11,
    lineHeight: 1.3,
    touchAction: 'manipulation',
  };

  const smallButtonStyle = (accent: string, disabled = false): CSSProperties => ({
    ...mono,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 38,
    minHeight: 38,
    padding: '5px 8px',
    border: `1px solid ${disabled ? '#35291e' : border}`,
    borderRadius: 5,
    background: disabled ? '#17120f' : '#211710',
    color: disabled ? '#64584a' : accent,
    fontSize: 11,
    fontWeight: 700,
    cursor: disabled ? 'not-allowed' : 'pointer',
    touchAction: 'manipulation',
  });

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        width: '100%',
        minWidth: 0,
        color: panelText,
        ...mono,
      }}
    >
      <style>{`
        .splice-editor-control:focus-visible {
          outline: 2px solid #e5b963;
          outline-offset: 2px;
        }
        .splice-step-row {
          display: grid;
          grid-template-columns: minmax(0, 1fr) auto;
          gap: 6px;
          align-items: center;
        }
        @media (max-width: 340px) {
          .splice-step-row {
            grid-template-columns: minmax(0, 1fr);
          }
          .splice-step-actions {
            justify-content: flex-end;
          }
        }
      `}</style>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
        <FractalButton
          className="splice-editor-control"
          data-testid="button-splice-toggle"
          type="button"
          aria-label={unavailableReason
            ? `SPLICE is unavailable: ${unavailableReason}`
            : `Turn SPLICE ${value.enabled ? 'off' : 'on'}`}
          aria-pressed={value.enabled}
          disabled={Boolean(unavailableReason) && !value.enabled}
          onClick={() => change({ enabled: !value.enabled })}
          style={{
            ...mono,
            flex: '0 0 auto',
            minHeight: 42,
            padding: '8px 12px',
            borderRadius: 5,
            border: `1px solid ${value.enabled ? '#e040b0' : border}`,
            background: value.enabled ? '#38142e' : '#1b1410',
            color: value.enabled ? '#ffb4e9' : '#c5a879',
            fontSize: 12,
            fontWeight: 700,
            letterSpacing: '.08em',
            cursor: unavailableReason ? 'not-allowed' : 'pointer',
            opacity: unavailableReason ? 0.68 : 1,
            touchAction: 'manipulation',
          }}
        >
          SPLICE {value.enabled ? 'ON' : 'OFF'}
        </FractalButton>
        <span
          style={{
            minWidth: 0,
            color: value.enabled ? '#e6bd75' : mutedText,
            fontSize: 10,
            lineHeight: 1.4,
          }}
        >
          {unavailableReason
            ? 'Unavailable in this mode'
            : value.enabled
              ? 'Active each iteration'
              : 'Bypassed; recipe kept for editing'}
        </span>
      </div>

      {unavailableReason && (
        <div
          role="status"
          style={{
            padding: '8px 9px',
            border: '1px solid #684b2b',
            borderRadius: 5,
            background: '#251a11',
            color: '#f0c879',
            fontSize: 10,
            lineHeight: 1.45,
            overflowWrap: 'anywhere',
          }}
        >
          {unavailableReason}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 7 }}>
        {(['F', 'G'] as const).map(symbol => {
          const tint = symbol === 'F' ? fColor : gColor;
          const selectedValue = symbol === 'F' ? value.formulaF : value.formulaG;
          const testId = symbol === 'F' ? 'select-splice-f' : 'select-splice-g';
          return (
            <label key={symbol} style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 5, color: tint, fontSize: 10, fontWeight: 700 }}>
                <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: '50%', background: tint }} />
                FORMULA {symbol}
              </span>
              <select
                className="splice-editor-control"
                data-testid={testId}
                aria-label={`Formula ${symbol}`}
                value={selectedValue}
                onChange={event => {
                  const nextValue = Number(event.currentTarget.value);
                  if (symbol === 'F') change({ formulaF: nextValue });
                  else change({ formulaG: nextValue });
                }}
                style={{ ...selectStyle, borderColor: `${tint}66` }}
              >
                {options.map(option => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          );
        })}
      </div>

      <section
        data-testid="splice-sequence"
        aria-label="Repeating splice sequence"
        style={{
          minWidth: 0,
          padding: '9px',
          border: `1px solid ${border}`,
          borderRadius: 6,
          background: '#17110d',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 6, marginBottom: 7 }}>
          <span style={{ color: '#e4c793', fontSize: 10, fontWeight: 700, letterSpacing: '.07em' }}>
            REPEATING RECIPE
          </span>
          <span style={{ color: mutedText, fontSize: 9 }}>
            {value.steps.length}/{MAX_SPLICE_STEPS} steps
          </span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          {value.steps.map((step, index) => {
            const tint = step === 'F' ? fColor : step === 'G' ? gColor : '#c49ad2';
            const formulaName = formulaLabel(step);
            const atStart = index === 0;
            const atEnd = index === value.steps.length - 1;
            const cannotRemove = value.steps.length <= MIN_SPLICE_STEPS;
            return (
              // Keep each position's touch control mounted when its F/G value
              // changes, so a delayed compatibility click cannot move it twice.
              <div className="splice-step-row" key={index}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                  <span
                    aria-hidden="true"
                    style={{
                      display: 'grid',
                      flex: '0 0 25px',
                      width: 25,
                      height: 25,
                      placeItems: 'center',
                      border: `1px solid ${tint}88`,
                      borderRadius: 4,
                      background: `${tint}18`,
                      color: tint,
                      fontSize: 12,
                      fontWeight: 700,
                    }}
                  >
                    {typeof step === 'number' ? index + 1 : step}
                  </span>
                  <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0, flex: 1 }}>
                    <span style={{ color: mutedText, fontSize: 9 }}>STEP {index + 1}</span>
                    <select
                      className="splice-editor-control"
                      data-testid={`select-splice-step-${index}`}
                      aria-label={`Step ${index + 1} formula, currently ${typeof step === 'number' ? formulaName : step}: ${formulaName}`}
                      value={String(step)}
                      onChange={event => {
                        const steps = [...value.steps];
                        const selected = event.currentTarget.value;
                        steps[index] = selected === 'F' || selected === 'G' ? selected : Number(selected);
                        change({ steps });
                      }}
                      style={{ ...selectStyle, minHeight: 34, padding: '5px 7px', borderColor: `${tint}66` }}
                    >
                      <optgroup label="Quick references">
                        <option value="F">F · {formulaLabel('F')}</option>
                        <option value="G">G · {formulaLabel('G')}</option>
                      </optgroup>
                      <optgroup label="Direct formula">
                        {options.map(option => (
                          <option key={option.value} value={String(option.value)}>
                            {option.label}
                          </option>
                        ))}
                      </optgroup>
                    </select>
                  </span>
                </label>
                <div className="splice-step-actions" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <FractalButton
                    className="splice-editor-control"
                    data-testid={`button-splice-left-${index}`}
                    type="button"
                    aria-label={`Move step ${index + 1} earlier`}
                    title="Move earlier"
                    disabled={atStart}
                    onClick={() => change({ steps: moveSpliceStep(value.steps, index, -1) })}
                    style={smallButtonStyle('#d8bd8f', atStart)}
                  >
                    ←
                  </FractalButton>
                  <FractalButton
                    className="splice-editor-control"
                    data-testid={`button-splice-right-${index}`}
                    type="button"
                    aria-label={`Move step ${index + 1} later`}
                    title="Move later"
                    disabled={atEnd}
                    onClick={() => change({ steps: moveSpliceStep(value.steps, index, 1) })}
                    style={smallButtonStyle('#d8bd8f', atEnd)}
                  >
                    →
                  </FractalButton>
                  <FractalButton
                    className="splice-editor-control"
                    data-testid={`button-splice-remove-${index}`}
                    type="button"
                    aria-label={`Remove step ${index + 1}`}
                    title={cannotRemove ? `At least ${MIN_SPLICE_STEPS} steps are required` : 'Remove step'}
                    disabled={cannotRemove}
                    onClick={() => change({ steps: value.steps.filter((_, stepIndex) => stepIndex !== index) })}
                    style={smallButtonStyle('#d58d76', cannotRemove)}
                  >
                    −
                  </FractalButton>
                </div>
              </div>
            );
          })}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
          {(['F', 'G'] as const).map(symbol => {
            const disabled = value.steps.length >= MAX_SPLICE_STEPS;
            const tint = symbol === 'F' ? fColor : gColor;
            return (
              <FractalButton
                key={symbol}
                className="splice-editor-control"
                data-testid={`button-splice-add-${symbol.toLowerCase()}`}
                type="button"
                aria-label={`Add ${symbol} step`}
                disabled={disabled}
                onClick={() => change({ steps: [...value.steps, symbol] })}
                style={{
                  ...mono,
                  display: 'inline-flex',
                  flex: '1 1 90px',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: 40,
                  padding: '7px 9px',
                  border: `1px solid ${disabled ? '#35291e' : `${tint}77`}`,
                  borderRadius: 5,
                  background: disabled ? '#17120f' : `${tint}12`,
                  color: disabled ? '#64584a' : tint,
                  fontSize: 10,
                  fontWeight: 700,
                  cursor: disabled ? 'not-allowed' : 'pointer',
                  touchAction: 'manipulation',
                }}
              >
                + Add {symbol}
              </FractalButton>
            );
          })}
        </div>
        <div style={{ marginTop: 6, color: mutedText, fontSize: 9, lineHeight: 1.4 }}>
          F/G steps follow their quick selectors; direct formula steps stay independent of F and G. After the last step, the sequence repeats.
        </div>
      </section>

      <section
        data-testid="splice-pipeline"
        aria-label="Fixed calculation order: pre-transforms, splice or ordinary Slot A, combine with c, C and C2, remaining modifiers and D, Branch Root, escape test"
        style={{
          minWidth: 0,
          padding: '9px',
          border: `1px solid ${border}`,
          borderRadius: 6,
          background: '#1b1510',
        }}
      >
        <div style={{ marginBottom: 7, color: '#e4c793', fontSize: 10, fontWeight: 700, letterSpacing: '.06em' }}>
          FIXED CALCULATION ORDER
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 4 }}>
          {[
            'Pre-transforms',
            value.enabled ? 'SPLICE' : 'Ordinary Slot A',
            'Combine with c',
            'C / C2',
            'Remaining modifiers / D',
            'Branch Root',
            'Escape test',
          ].map((stage, index) => (
            <span key={`${index}-${stage}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, maxWidth: '100%' }}>
              {index > 0 && <span aria-hidden="true" style={{ color: '#a17845', fontSize: 10 }}>›</span>}
              <span
                style={{
                  display: 'inline-block',
                  maxWidth: '100%',
                  padding: '4px 6px',
                  border: `1px solid ${index === 1 && value.enabled ? '#e040b0' : '#49351f'}`,
                  borderRadius: 4,
                  background: index === 1 && value.enabled ? '#38142e' : '#211912',
                  color: index === 1 && value.enabled ? '#ffb4e9' : '#c6b08b',
                  fontSize: 9,
                  lineHeight: 1.35,
                  overflowWrap: 'anywhere',
                }}
              >
                {stage}
              </span>
            </span>
          ))}
        </div>
      </section>

      <div
        style={{
          padding: '8px 9px',
          borderLeft: '2px solid #a87532',
          background: '#1a140f',
          color: '#b9a585',
          fontSize: 9,
          lineHeight: 1.5,
          overflowWrap: 'anywhere',
        }}
      >
        When on, SPLICE bypasses legacy Alternating Forms, zoom-based base-formula switching, and Slot A formula blending without resetting their settings. Slot B combination/blending and the remaining modifiers stay active.
      </div>
    </div>
  );
}
