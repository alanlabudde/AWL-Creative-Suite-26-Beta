import {
  groupNotation, modifyLatestNotationOperator, prependNotationToken, removeLatestNotationStep,
} from '../lib/ltcc/parser';
import { fillPalettes, monochromePalette } from '../lib/conway-way/fills';
import { pendulumPixelToleranceFromReduction } from '../lib/ltcc/pendulum-source';
import type { LtccFillSettings, LtccStructureEstimate } from '../lib/ltcc/palettes';

type Props = {
  source: 'imported' | 'seed';
  onSourceChange: (value: 'imported' | 'seed') => void;
  importAvailable: boolean;
  seed: 'S' | 'P' | 'H' | 'O' | 'P6';
  onSeedChange: (value: 'S' | 'P' | 'H' | 'O' | 'P6') => void;
  notation: string;
  onNotationChange: (value: string) => void;
  engine: 'straight' | 'arc' | 'bezier' | 'biarc';
  onEngineChange: (value: 'straight' | 'arc' | 'bezier' | 'biarc') => void;
  tension: number;
  onTensionChange: (value: number) => void;
  boundary: 'frame-lock' | 'loop-back' | 'toroidal';
  onBoundaryChange: (value: 'frame-lock' | 'loop-back' | 'toroidal') => void;
  tilePreview: boolean;
  tilePreviewEnabled: boolean;
  onTilePreviewChange: (value: boolean) => void;
  sharedSimplificationEnabled: boolean;
  sharedSimplification: number;
  onSharedSimplificationChange: (value: number) => void;
  onSharedSimplificationCommit: () => void;
  endpointJoinPercentEnabled: boolean;
  endpointJoinPercent: number;
  onEndpointJoinPercentChange: (value: number) => void;
  diagnosticPhase: string;
  diagnosticSnapshot: string;
  diagnosticEvents: readonly string[];
  preview: 'source' | 'overlay' | 'result';
  showFills: boolean;
  onShowFillsChange: (value: boolean) => void;
  lineWidth: number;
  onLineWidthChange: (value: number) => void;
  sourceLineWidth: number;
  onSourceLineWidthChange: (value: number) => void;
  sourceColorMode: 'source' | 'single';
  onSourceColorModeChange: (value: 'source' | 'single') => void;
  sourceStrokeColor: string;
  onSourceStrokeColorChange: (value: string) => void;
  sourceOutline: boolean;
  onSourceOutlineChange: (value: boolean) => void;
  sourceOutlineWidth: number;
  onSourceOutlineWidthChange: (value: number) => void;
  sourceOutlineColorMode: 'contrast' | 'single';
  onSourceOutlineColorModeChange: (value: 'contrast' | 'single') => void;
  sourceOutlineColor: string;
  onSourceOutlineColorChange: (value: string) => void;
  resultColorMode: 'source' | 'single';
  onResultColorModeChange: (value: 'source' | 'single') => void;
  resultStrokeColor: string;
  onResultStrokeColorChange: (value: string) => void;
  resultOutline: boolean;
  onResultOutlineChange: (value: boolean) => void;
  resultOutlineWidth: number;
  onResultOutlineWidthChange: (value: number) => void;
  resultOutlineColorMode: 'contrast' | 'single';
  onResultOutlineColorModeChange: (value: 'contrast' | 'single') => void;
  resultOutlineColor: string;
  onResultOutlineColorChange: (value: string) => void;
  baseOpacity: number;
  onBaseOpacityChange: (value: number) => void;
  sourceBlur: number;
  onSourceBlurChange: (value: number) => void;
  resultOpacity: number;
  onResultOpacityChange: (value: number) => void;
  resultBlur: number;
  onResultBlurChange: (value: number) => void;
  useFullLimit: boolean;
  onFullLimitChange: (value: boolean) => void;
  sourceFill: LtccFillSettings;
  onSourceFillChange: (value: LtccFillSettings) => void;
  resultFill: LtccFillSettings;
  onResultFillChange: (value: LtccFillSettings) => void;
  canUseConwayStructure: boolean;
  conwayStructureReason: string;
  resultStructureEstimate?: LtccStructureEstimate;
  statusText: string;
  errorText: string;
  errorKind: 'complexity' | 'unsupported' | 'error' | null;
  vertexCount?: number;
  edgeCount?: number;
  faceCount?: number;
  halfEdgeCount?: number;
  exportDisabled?: boolean;
  onExportSvg: () => void;
};

const notationPresets = ['a', 'd', 'k', 't', 'r2', 'b+r2', 'g~b+d', 't-(kr)^2', 'r2mta'];
const MAX_LINE_WIDTH_PX = 55;
const operatorGroups = [
  { title: 'Classic Conway', operators: ['d', 'a', 'k', 't', 'b', 'g', 's', 'j', 'o', 'm', 'e'], added: false, note: '' },
  {
    title: 'LTCC functions',
    operators: ['p', 'n', 'H', 'c', 'w', 'l', 'q', 'L', 'I', 'K', 'P', 'r', 'r2'],
    added: true,
    note: 'p, n, H, c, w, l, q, L, I, K, P are experimental planar approximations. r and r₂ mean one or two Truchet ports per edge.',
  },
];

function LtccLayerFillControls({ layer, value, onChange, canUseConwayStructure, conwayStructureReason,
  structureEstimate }: {
  layer: 'source' | 'result';
  value: LtccFillSettings;
  onChange: (value: LtccFillSettings) => void;
  canUseConwayStructure?: boolean;
  conwayStructureReason?: string;
  structureEstimate?: LtccStructureEstimate;
}) {
  const update = <K extends keyof LtccFillSettings>(key: K, next: LtccFillSettings[K]) =>
    onChange({ ...value, [key]: next });
  const prefix = layer === 'source' ? 'source' : 'result';
  const swatches = value.paletteId === 'monochrome'
    ? monochromePalette(value.color)
    : (fillPalettes.find(palette => palette.id === value.paletteId) ?? fillPalettes[0]).colors;
  const layerName = layer === 'source' ? 'Original' : 'Transformed';

  return <>
    <label className="cw-field">
      <span>Fill mode</span>
      <select value={value.mode} onChange={event => update('mode', event.target.value as LtccFillSettings['mode'])}
        data-testid={`select-ltcc-${prefix}-fill-mode`}>
        <option value="inherit">{layer === 'source' ? 'Keep source fills' : 'Inherit original fills'}</option>
        <option value="palette">Color with a palette</option>
        <option value="single">One color</option>
        <option value="transparent">Transparent fills</option>
      </select>
    </label>
    {(value.mode === 'palette' || value.mode === 'single') && <>
      {value.mode === 'palette' && <>
        <label className="cw-field">
          <span>Fill palette</span>
          <select value={value.paletteId} onChange={event => update('paletteId', event.target.value)}
            data-testid={`select-ltcc-${prefix}-fill-palette`}>
            {fillPalettes.map(palette => <option key={palette.id} value={palette.id}>{palette.name}</option>)}
          </select>
        </label>
        {swatches.length > 0 && <div className="cac-swatches" aria-label={`${layerName} selected palette colors`}>
          {swatches.map((color, index) => <i key={`${color}-${index}`} style={{ background: color }} />)}
        </div>}
      </>}
      {(value.mode === 'single' || value.paletteId === 'monochrome') && <label className="cw-field">
        {value.mode === 'single' ? `${layerName} fill color` : 'Monochrome base color'}
        <input type="color" value={value.color} onChange={event => update('color', event.target.value)}
          data-testid={`input-ltcc-${prefix}-fill-color`} />
      </label>}
      {value.mode === 'palette' && <>
        <label className="cw-field">
          <span>Color assignment</span>
          <select value={value.assignment} onChange={event => update('assignment', event.target.value as LtccFillSettings['assignment'])}
            data-testid={`select-ltcc-${prefix}-fill-assignment`}>
            <option value="adjacent">Adjacent polygons</option>
            <option value="random">Varied within palette</option>
            {layer === 'result' && <option value="conway-structure" disabled={!canUseConwayStructure}>
              Fuzzy palette system · estimated
            </option>}
          </select>
        </label>
        {layer === 'result' && <p className="cw-small" role="status" data-testid="text-ltcc-structure-estimate">
          {value.assignment === 'conway-structure' && structureEstimate?.applied
            ? `Fuzzy ${structureEstimate.ruleLabel} estimate: ${structureEstimate.roleLabels.join(', ')}; ${structureEstimate.groups} color groups. Approximate symmetry: ${structureEstimate.symmetryOrbits} orbits across ${structureEstimate.symmetryCoverage}/${structureEstimate.totalFaces} faces${structureEstimate.symmetryTransforms.length ? `; matched ${structureEstimate.symmetryTransforms.slice(0, 3).join(', ')}${structureEstimate.symmetryTransforms.length > 3 ? ` and ${structureEstimate.symmetryTransforms.length - 3} more` : ''}` : '; no full transform matched, so shape-family coloring remains active'}. Source-face ancestry: ${structureEstimate.facesWithSourceAncestry}/${structureEstimate.totalFaces}.${structureEstimate.facesWithSourceAncestry < structureEstimate.totalFaces ? ' Untraced faces use generated-role and shape cues.' : ''} Edge-distorted matches are estimates.`
            : canUseConwayStructure
              ? 'This fuzzy palette system attempts the selected Conway rule and approximate symmetry for this single changed 2D operation. It reuses the selected palette.'
              : conwayStructureReason}
        </p>}
        <button type="button" className="cw-btn"
          onClick={() => update('seed', value.seed + 1)} data-testid={`button-ltcc-${prefix}-reshuffle-fills`}>
          Reshuffle colors
        </button>
      </>}
    </>}
    <label className="cw-field">
      <span>Fill opacity <output>{value.mode === 'transparent' ? 'Not used' : `${Math.round(value.opacity * 100)}%`}</output></span>
      <input type="range" min="0" max="1" step="0.01" value={value.opacity}
        onChange={event => update('opacity', Number(event.target.value))}
        disabled={value.mode === 'transparent'} data-testid={`input-ltcc-${prefix}-fill-opacity`} />
    </label>
    {value.mode === 'inherit' && <p className="cw-small">Uses fill colors already present on this layer. If none are present, choose a palette or one color.</p>}
  </>;
}

function LtccOutlineControls({ layer, enabled, onEnabledChange, width, onWidthChange,
  colorMode, onColorModeChange, color, onColorChange }: {
  layer: 'source' | 'result';
  enabled: boolean;
  onEnabledChange: (value: boolean) => void;
  width: number;
  onWidthChange: (value: number) => void;
  colorMode: 'contrast' | 'single';
  onColorModeChange: (value: 'contrast' | 'single') => void;
  color: string;
  onColorChange: (value: string) => void;
}) {
  const name = layer === 'source' ? 'Original' : 'Transformed';
  return <>
    <label className="cw-check">
      <input type="checkbox" checked={enabled} onChange={event => onEnabledChange(event.target.checked)}
        data-testid={`checkbox-ltcc-${layer}-outline`} />
      Contrasting outline
    </label>
    <label className="cw-field">
      <span>Outline width · added <output>{width.toFixed(1)} px</output></span>
      <input type="range" min="0" max="20" step="0.1" value={width} disabled={!enabled}
        onChange={event => onWidthChange(Number(event.target.value))}
        aria-label={`${name} outline width`} data-testid={`input-ltcc-${layer}-outline-width`} />
    </label>
    <label className="cw-field">
      <span>Outline color mode</span>
      <select value={colorMode} disabled={!enabled}
        onChange={event => onColorModeChange(event.target.value as 'contrast' | 'single')}
        data-testid={`select-ltcc-${layer}-outline-color-mode`}>
        <option value="contrast">Automatic contrast</option>
        <option value="single">One color</option>
      </select>
    </label>
    {colorMode === 'single' && <label className="cw-field">
      <span>{name} outline color</span>
      <input type="color" value={color} disabled={!enabled}
        onChange={event => onColorChange(event.target.value)}
        data-testid={`input-ltcc-${layer}-outline-color`} />
    </label>}
    <p className="cw-small">Draws a wider stroke beneath this layer’s lines. Width is added to the line width.</p>
  </>;
}

export default function ConwayLtccControls(props: Props) {
  const importedDisabled = !props.importAvailable;
  const torusDisabled = !props.tilePreviewEnabled;
  const updateLatest = (value: string) => props.onNotationChange(prependNotationToken(props.notation, value));
  const modifyLatest = (value: '+' | '-' | '~') =>
    props.onNotationChange(modifyLatestNotationOperator(props.notation, value));

  return (
    <section className="cw-section cw-ltcc-controls" aria-label="LTCC controls">
      <h2>LTCC · Curved topology</h2>

      {props.sharedSimplificationEnabled && <label className="cw-field cw-shared-simplification"
        data-testid="control-shared-simplification">
        <span>Live line simplification <output>{props.sharedSimplification}%</output></span>
        <input type="range" min="0" max="1000" step="10" value={props.sharedSimplification}
          aria-label="Shared simplification amount"
          onChange={event => props.onSharedSimplificationChange(Number(event.target.value))}
          onPointerUp={props.onSharedSimplificationCommit}
          onKeyUp={props.onSharedSimplificationCommit}
          onBlur={props.onSharedSimplificationCommit}
          data-testid="slider-conway-input-resolution" />
        <small>
          Effective tolerance {pendulumPixelToleranceFromReduction(props.sharedSimplification).toFixed(1)} px.
          {' '}Higher removes more points; each update rebuilds from the retained vector master.
        </small>
      </label>}

      {props.endpointJoinPercentEnabled && <label className="cw-field" data-testid="control-endpoint-join-distance">
        <span>Connect nearby endpoints <output>{props.endpointJoinPercent.toFixed(2)}%</output></span>
        <input type="range" min="0" max="5" step="0.25" value={props.endpointJoinPercent}
          aria-label="Endpoint joining distance"
          onChange={event => props.onEndpointJoinPercentChange(Number(event.target.value))}
          data-testid="slider-endpoint-join-distance" />
        <small>
          0% disables automatic closing. Higher values join only mutual-nearest, unambiguous ends.
          Open strokes such as an S stay open when their ends are farther apart.
        </small>
      </label>}

      <section className="cw-debug" aria-label="Conway debugging information" data-testid="panel-conway-debug">
        <h3>Debug snapshot · {props.diagnosticPhase}</h3>
        <pre data-testid="text-conway-debug-snapshot">{props.diagnosticSnapshot}</pre>
        {props.diagnosticEvents.length > 0 && <ol aria-label="Recent preparation events">
          {props.diagnosticEvents.map((event, index) => <li key={`${index}-${event}`}>{event}</li>)}
        </ol>}
      </section>

      <label className="cw-field">
        <span>Source geometry</span>
        <select
          value={props.source}
          onChange={event => props.onSourceChange(event.target.value as Props['source'])}
          data-testid="select-ltcc-source"
        >
          <option value="imported" disabled={importedDisabled}>Imported Drawing</option>
          <option value="seed">Built-in Seed</option>
        </select>
      </label>

      <label className="cw-field">
        <span>Seed</span>
        <select
          value={props.seed}
          onChange={event => props.onSeedChange(event.target.value as Props['seed'])}
          disabled={props.source !== 'seed'}
          data-testid="select-ltcc-seed"
        >
          <option value="S">S · square</option>
          <option value="P">P · Penrose patch</option>
          <option value="H">H · hex grid</option>
          <option value="O">O · Octagonal-Square</option>
          <option value="P6">P6 · hexagon</option>
        </select>
      </label>

      <fieldset className="cw-ltcc-presets">
        <legend className="cw-field"><span>Conway notation keypad</span></legend>
        <label className="cw-field">
          <span className="cw-small">Tap operators to prepend them; notation runs right to left.</span>
          <input
            type="text"
            value={props.notation}
            onChange={event => props.onNotationChange(event.target.value)}
            aria-label="Conway notation"
            data-testid="input-ltcc-notation"
          />
        </label>
        {operatorGroups.map(group => (
          <div className={`cw-operator-group${group.added ? ' cw-operator-added' : ''}`} key={group.title}>
            <h3>{group.title}{group.added && <span className="cw-ltcc-tag">LTCC</span>}</h3>
            <div className="cw-row" role="group" aria-label={group.title}>
              {group.operators.map(operator => (
                <button key={operator} type="button"
                  className={`cw-btn cw-operator-key${group.added ? ' cw-operator-key-added' : ''}`}
                  onClick={() => updateLatest(operator)}
                  aria-label={operator === 'r2' ? 'Prepend r subscript 2, two Truchet ports per edge' : `Prepend ${operator} operator`}
                  data-testid={`button-ltcc-op-${operator.replace(/[^a-zA-Z0-9]/g, '-')}`}>
                  {operator === 'r2' ? 'r₂' : operator}
                </button>
              ))}
            </div>
            {group.note && <p className="cw-small">{group.note}</p>}
          </div>
        ))}
        <div className="cw-operator-group">
          <h3>Curve modifiers and grouping <span className="cw-ltcc-tag">LTCC</span></h3>
          <div className="cw-row" role="group" aria-label="LTCC modifiers and notation tools">
            {(['+', '-', '~'] as const).map(modifier => (
              <button key={modifier} type="button" className="cw-btn cw-operator-key cw-operator-key-added"
                onClick={() => modifyLatest(modifier)} aria-label={`Apply ${modifier} to latest operator`}>
                {modifier}
              </button>
            ))}
            <button type="button" className="cw-btn cw-operator-key cw-operator-key-added"
              onClick={() => props.onNotationChange(groupNotation(props.notation))}
              disabled={!props.notation.trim()} aria-label="Group the full notation">Group ( )</button>
            <button type="button" className="cw-btn cw-operator-key cw-operator-key-added"
              onClick={() => props.onNotationChange(groupNotation(props.notation, 2))}
              disabled={!props.notation.trim()} aria-label="Repeat the full notation twice">Whole chain ×2</button>
            <button type="button" className="cw-btn"
              onClick={() => props.onNotationChange(removeLatestNotationStep(props.notation))}
              disabled={!props.notation.trim()} aria-label="Undo latest notation step">Undo Step</button>
            <button type="button" className="cw-btn"
              onClick={() => props.onNotationChange('')} disabled={!props.notation}
              aria-label="Clear notation">Clear</button>
          </div>
          <p className="cw-small">+ / − change the newest operator’s curve tension by 0.12; ~ toggles inflection. These are not Boolean operations. Group ( ) wraps the chain; Whole chain ×2 repeats it. r₂ means two ports, not repetition.</p>
        </div>
        <div className="cw-operator-group">
          <h3>Presets</h3>
          <div className="cw-row" role="group" aria-label="Notation presets">
            {notationPresets.map(preset => (
              <button
                key={preset}
                type="button"
                className="cw-btn"
                onClick={() => props.onNotationChange(preset)}
                aria-label={`Use notation ${preset}`}
                data-testid={`button-ltcc-preset-${preset.replace(/[^a-zA-Z0-9]/g, '-')}`}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>
      </fieldset>

      <label className="cw-field">
        <span>Curve engine</span>
        <select
          value={props.engine}
          onChange={event => props.onEngineChange(event.target.value as Props['engine'])}
          data-testid="select-ltcc-engine"
        >
          <option value="straight">Straight</option>
          <option value="arc">Arc</option>
          <option value="bezier">Bézier</option>
          <option value="biarc">Biarc</option>
        </select>
      </label>

      <label className="cw-field">
        <span>Base Tension · experimental <output data-testid="output-ltcc-tension">{props.tension.toFixed(2)}</output></span>
        <input
          type="range"
          min="0.05"
          max="2"
          step="0.01"
          value={props.tension}
          onChange={event => props.onTensionChange(Number(event.target.value))}
          data-testid="input-ltcc-tension"
        />
      </label>
      <div className="cw-row" role="group" aria-label="Tension presets">
        <button type="button" className="cw-btn" onClick={() => props.onTensionChange(0.33)}>Tension 0.33</button>
        <button type="button" className="cw-btn" onClick={() => props.onTensionChange(0.83)}>Tension 0.83</button>
      </div>
      <p className="cw-small">Values above 1.00 are experimental and can create strong folds.</p>

      <label className="cw-field">
        <span>Boundary</span>
        <select
          value={props.boundary}
          onChange={event => props.onBoundaryChange(event.target.value as Props['boundary'])}
          data-testid="select-ltcc-boundary"
        >
          <option value="frame-lock">Frame lock</option>
          <option value="loop-back">Loop back</option>
          <option value="toroidal" disabled={torusDisabled}>Torus</option>
        </select>
      </label>

      <label className="cw-check">
        <input
          type="checkbox"
          checked={props.tilePreview}
          disabled={!props.tilePreviewEnabled || props.boundary !== 'toroidal'}
          onChange={event => props.onTilePreviewChange(event.target.checked)}
          data-testid="checkbox-ltcc-tile-preview"
        />
        3×3 tile preview
      </label>
      {props.source === 'imported' && !props.tilePreviewEnabled &&
        <p className="cw-small">Torus preview is disabled for this import because opposite frame edges are not paired.</p>}
      {props.source === 'imported' && props.tilePreviewEnabled &&
        <p className="cw-small">LTCC is attempting to pair matching opposite edges of this imported drawing. Unmatched or collapsed seams are reported in preview status.</p>}

      <label className="cw-check">
        <input type="checkbox" checked={props.showFills}
          onChange={event => props.onShowFillsChange(event.target.checked)}
          data-testid="checkbox-ltcc-fills" />
        Show polygon fills
      </label>
      <p className="cw-small" role="status" data-testid="text-ltcc-layer-visibility">
        {props.preview === 'source'
          ? 'Source preview shows Layer 1 only. Switch to Overlay to compare it with Layer 2.'
          : props.preview === 'result'
            ? 'Result preview shows Layer 2 only. Switch to Overlay to show Layer 1 underneath.'
            : 'Overlay shows Layer 1 and Layer 2 together. Result opacity controls how much Layer 1 shows through.'}
      </p>
      <p className="cw-small">Line and outline widths use screen pixels, like Classic. SVG keeps them at the chosen preview size.</p>
      <fieldset className="cw-ltcc-presets cw-ltcc-layer-source" aria-label="Layer 1 original appearance">
        <legend className="cw-field"><span>Layer 1 · Original</span></legend>
        <label className="cw-field">
          <span>Line colors</span>
          <select value={props.sourceColorMode} onChange={event => props.onSourceColorModeChange(event.target.value as Props['sourceColorMode'])}
            data-testid="select-ltcc-source-line-color-mode">
            <option value="source">Keep source colors</option>
            <option value="single">Use one color</option>
          </select>
        </label>
        <label className="cw-field">
          <span>Original line color</span>
          <input type="color" value={props.sourceStrokeColor} onChange={event => {
            props.onSourceStrokeColorChange(event.target.value);
            props.onSourceColorModeChange('single');
          }}
            data-testid="input-ltcc-source-line-color" />
          <span className="cw-small">Choosing a color switches this layer to one color.</span>
        </label>
        <label className="cw-field">
          <span>Line width <output>{props.sourceLineWidth.toFixed(1)} px</output></span>
          <input type="range" min="0" max={MAX_LINE_WIDTH_PX} step="0.1" value={props.sourceLineWidth}
            onChange={event => props.onSourceLineWidthChange(Number(event.target.value))}
            aria-label="Original line width" data-testid="input-ltcc-source-line-width" />
        </label>
        <LtccOutlineControls layer="source" enabled={props.sourceOutline}
          onEnabledChange={props.onSourceOutlineChange} width={props.sourceOutlineWidth}
          onWidthChange={props.onSourceOutlineWidthChange} colorMode={props.sourceOutlineColorMode}
          onColorModeChange={props.onSourceOutlineColorModeChange} color={props.sourceOutlineColor}
          onColorChange={props.onSourceOutlineColorChange} />
        <label className="cw-field">
          <span>Opacity <output>{Math.round(props.baseOpacity * 100)}%</output></span>
          <input type="range" min="0" max="1" step="0.01" value={props.baseOpacity}
            onChange={event => props.onBaseOpacityChange(Number(event.target.value))}
            aria-label="Original layer opacity" data-testid="input-ltcc-base-opacity" />
        </label>
        <label className="cw-field">
          <span>Blur <output>{props.sourceBlur.toFixed(1)} px</output></span>
          <input type="range" min="0" max="20" step="0.5" value={props.sourceBlur}
            onChange={event => props.onSourceBlurChange(Number(event.target.value))}
            aria-label="Original layer blur" data-testid="input-ltcc-source-blur" />
        </label>
        <div className="cw-ltcc-fill-group">
          <h3>Original fill and palette</h3>
          <p className="cw-small">These fills affect Layer 1 only.</p>
          <LtccLayerFillControls layer="source" value={props.sourceFill} onChange={props.onSourceFillChange} />
        </div>
      </fieldset>
      <fieldset className="cw-ltcc-presets cw-ltcc-layer-result" aria-label="Layer 2 transformed appearance">
        <legend className="cw-field"><span>Layer 2 · Transformed</span></legend>
        <label className="cw-field">
          <span>Line colors</span>
          <select value={props.resultColorMode} onChange={event => props.onResultColorModeChange(event.target.value as Props['resultColorMode'])}
            data-testid="select-ltcc-result-line-color-mode">
            <option value="source">Keep inherited colors</option>
            <option value="single">Use one color</option>
          </select>
        </label>
        <label className="cw-field">
          <span>Transformed line color</span>
          <input type="color" value={props.resultStrokeColor} onChange={event => {
            props.onResultStrokeColorChange(event.target.value);
            props.onResultColorModeChange('single');
          }}
            data-testid="input-ltcc-result-line-color" />
          <span className="cw-small">Choosing a color switches this layer to one color.</span>
        </label>
        <label className="cw-field">
          <span>Line width <output>{props.lineWidth.toFixed(1)} px</output></span>
          <input type="range" min="0" max={MAX_LINE_WIDTH_PX} step="0.1" value={props.lineWidth}
            onChange={event => props.onLineWidthChange(Number(event.target.value))}
            aria-label="Transformed line width" data-testid="input-ltcc-line-width" />
        </label>
        <LtccOutlineControls layer="result" enabled={props.resultOutline}
          onEnabledChange={props.onResultOutlineChange} width={props.resultOutlineWidth}
          onWidthChange={props.onResultOutlineWidthChange} colorMode={props.resultOutlineColorMode}
          onColorModeChange={props.onResultOutlineColorModeChange} color={props.resultOutlineColor}
          onColorChange={props.onResultOutlineColorChange} />
        <label className="cw-field">
          <span>Opacity <output>{Math.round(props.resultOpacity * 100)}%</output></span>
          <input type="range" min="0" max="1" step="0.01" value={props.resultOpacity}
            onChange={event => props.onResultOpacityChange(Number(event.target.value))}
            aria-label="Transformed layer opacity" data-testid="input-ltcc-result-opacity" />
        </label>
        <label className="cw-field">
          <span>Blur <output>{props.resultBlur.toFixed(1)} px</output></span>
          <input type="range" min="0" max="20" step="0.5" value={props.resultBlur}
            onChange={event => props.onResultBlurChange(Number(event.target.value))}
            aria-label="Transformed layer blur" data-testid="input-ltcc-result-blur" />
        </label>
        <div className="cw-ltcc-fill-group" tabIndex={-1} data-testid="section-ltcc-result-fills">
          <h3>Transformed fill and palette</h3>
          <p className="cw-small">These fills affect Layer 2 only.</p>
          <LtccLayerFillControls layer="result" value={props.resultFill} onChange={props.onResultFillChange}
            canUseConwayStructure={props.canUseConwayStructure}
            conwayStructureReason={props.conwayStructureReason}
            structureEstimate={props.resultStructureEstimate} />
        </div>
      </fieldset>
      <label className="cw-check cw-limit-control">
        <input type="checkbox" checked={props.useFullLimit}
          onChange={event => props.onFullLimitChange(event.target.checked)}
          data-testid="checkbox-ltcc-full-limit" />
        Use full 50,000 half-edge limit
      </label>
      <p className="cw-small">Unchecked uses a 12,000 half-edge working limit. The hard maximum is always 50,000.</p>

      <p className="cw-small">Inner loops are separate fillable faces, not cutout holes.</p>

      <div className="cw-status" role="status" data-testid="status-ltcc">
        <span data-testid="text-ltcc-status">{props.statusText}</span>
      </div>
      {props.errorText && (
        <section className={`cw-operation-notice ${props.errorKind ?? 'error'}`} role="alert" data-testid="text-ltcc-error">
          <h3>{props.errorKind === 'complexity' ? 'Too complex to compute'
            : props.errorKind === 'unsupported' ? 'Not available for this source or mode' : 'Preview could not be computed'}</h3>
          <p>{props.errorText}</p>
        </section>
      )}

      <div className="cw-counts" aria-label="Topology counts">
        <div><b data-testid="count-ltcc-vertices">{props.vertexCount ?? '—'}</b><span>Vertices</span></div>
        <div><b data-testid="count-ltcc-edges">{props.edgeCount ?? '—'}</b><span>Edges</span></div>
        <div><b data-testid="count-ltcc-faces">{props.faceCount ?? '—'}</b><span>Faces</span></div>
        <div><b data-testid="count-ltcc-half-edges">{props.halfEdgeCount ?? '—'}</b><span>Half-edges</span></div>
      </div>

      <button
        type="button"
        className="cw-btn cw-btn-gold"
        onClick={props.onExportSvg}
        disabled={props.exportDisabled}
        data-testid="button-ltcc-export-svg"
      >
        Export SVG
      </button>
    </section>
  );
}
