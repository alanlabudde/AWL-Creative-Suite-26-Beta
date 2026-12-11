import type { ChangeEvent, ReactNode } from "react";

export type FieldVisualOptions = {
  showBackgroundGrid: boolean;
  showDisplacedGrid: boolean;
  displacementPercent: number;
  showSourceMarkers: boolean;
  showGradient: boolean;
  showRings: boolean;
  showSourceRings: boolean;
  showArrows: boolean;
  showArrowheads: boolean;
  showFlowLines: boolean;
  flowLineCount: number;
  flowLineWidth: number;
  flowLineLength: number;
  ringCount: number;
  fieldSensitivity: number;
  sourceRingCount: number;
  sourceRingOpacity: number;
  overlayOpacity: number;
  arrowLength: number;
  arrowWidth: number;
  arrowheadSize: number;
  ringLineWidth: number;
  gridSpacingPercent: number;
  gridLineWidth: number;
  colors: {
    attraction: string;
    repulsion: string;
    neutral: string;
    arrows: string;
    rings: string;
    flowLines: string;
    grid: string;
    background: string;
  };
};

type FieldVisualControlsProps = {
  options: FieldVisualOptions;
  onPatch: (patch: Partial<FieldVisualOptions>) => void;
};

type SliderControlProps = {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  displayValue: string;
  onChange: (value: number) => void;
};

function SliderControl({
  label,
  value,
  min,
  max,
  step,
  displayValue,
  onChange,
}: SliderControlProps) {
  return (
    <label className="avc-slider">
      <span className="avc-slider-heading">
        <span>{label}</span>
        <output>{displayValue}</output>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.currentTarget.value))}
      />
    </label>
  );
}

function Toggle({
  checked,
  children,
  onChange,
}: {
  checked: boolean;
  children: ReactNode;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
}) {
  return (
    <label className="avc-toggle">
      <input type="checkbox" checked={checked} onChange={onChange} />
      <span>{children}</span>
    </label>
  );
}

const colorLabels: Array<{ key: keyof FieldVisualOptions["colors"]; label: string }> = [
  { key: "attraction", label: "Attraction field" },
  { key: "repulsion", label: "Repulsion field" },
  { key: "neutral", label: "Neutral field" },
  { key: "arrows", label: "Force arrows" },
  { key: "grid", label: "Grid lines" },
  { key: "background", label: "Background" },
];

export default function FieldVisualControls({
  options,
  onPatch,
}: FieldVisualControlsProps) {
  const patchColor = (key: keyof FieldVisualOptions["colors"], value: string) => {
    onPatch({ colors: { ...options.colors, [key]: value } });
  };

  return (
    <section className="avc-controls" aria-labelledby="avc-title">
      <style>{`
        .avc-controls {
          --avc-ink: #20343a;
          --avc-muted: #71817e;
          --avc-line: #d9e0d8;
          --avc-accent: #397d78;
          display: grid;
          gap: 11px;
          padding: 13px;
          border: 1px solid var(--avc-line);
          border-radius: 11px;
          color: var(--avc-ink);
          background: #fbfaf6;
          font: 11px/1.4 "Manrope", sans-serif;
        }
        .avc-controls *, .avc-controls *::before, .avc-controls *::after { box-sizing: border-box; }
        .avc-header { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
        .avc-title { margin: 0; font-size: 13px; font-weight: 700; letter-spacing: -.02em; }
        .avc-caption { color: var(--avc-muted); font: 9px "DM Mono", monospace; letter-spacing: .08em; text-transform: uppercase; }
        .avc-group { display: grid; gap: 6px; padding-top: 9px; border-top: 1px solid #e4e8e1; }
        .avc-group-title { margin: 0; color: #6e7e79; font: 500 9px "DM Mono", monospace; letter-spacing: .12em; text-transform: uppercase; }
        .avc-toggle { display: flex; min-height: 30px; align-items: center; gap: 9px; cursor: pointer; touch-action: manipulation; }
        .avc-toggle input { flex: 0 0 17px; width: 17px; height: 17px; margin: 0; accent-color: var(--avc-accent); cursor: pointer; }
        .avc-slider { display: grid; gap: 3px; }
        .avc-slider-heading { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; color: #546762; }
        .avc-slider output { color: #304c4b; font: 10px "DM Mono", monospace; }
        .avc-slider input { width: 100%; height: 20px; margin: 0; accent-color: var(--avc-accent); cursor: pointer; touch-action: pan-x; }
        .avc-colors { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 7px 10px; }
        .avc-color { display: flex; min-width: 0; align-items: center; justify-content: space-between; gap: 7px; color: #566762; cursor: pointer; }
        .avc-color input { width: 28px; height: 25px; padding: 2px; border: 1px solid #d8dfd7; border-radius: 5px; background: #f5f6f0; cursor: pointer; }
        @media (max-width: 420px) {
          .avc-controls { padding: 12px; }
          .avc-colors { grid-template-columns: 1fr; }
        }
      `}</style>

      <header className="avc-header">
        <h2 className="avc-title" id="avc-title">Visual controls</h2>
        <span className="avc-caption">Field display</span>
      </header>

      <section className="avc-group category-graphics" aria-labelledby="avc-overlay-opacity-title">
        <h3 className="avc-group-title" id="avc-overlay-opacity-title">Overlay opacity</h3>
        <SliderControl
          label="Universal overlay opacity"
          value={options.overlayOpacity}
          min={0}
          max={100}
          step={1}
          displayValue={`${options.overlayOpacity}%`}
          onChange={(overlayOpacity) => onPatch({ overlayOpacity })}
        />
        <span className="avc-caption">Applies to both grids, all rings, force arrows, and flow lines.</span>
      </section>

      <section className="avc-group category-graphics" aria-labelledby="avc-arrows-title">
        <h3 className="avc-group-title" id="avc-arrows-title">Force arrows</h3>
        <Toggle
          checked={options.showArrows}
          onChange={(event) => onPatch({ showArrows: event.currentTarget.checked })}
        >
          Show force arrows
        </Toggle>
        <SliderControl
          label="Arrow length"
          value={options.arrowLength}
          min={1}
          max={444}
          step={0.5}
          displayValue={`${options.arrowLength.toFixed(1)} px`}
          onChange={(arrowLength) => onPatch({ arrowLength })}
        />
        <SliderControl
          label="Arrow width"
          value={options.arrowWidth}
          min={0.5}
          max={5}
          step={0.1}
          displayValue={`${options.arrowWidth.toFixed(1)} px`}
          onChange={(arrowWidth) => onPatch({ arrowWidth })}
        />
        <Toggle
          checked={options.showArrowheads}
          onChange={(event) => onPatch({ showArrowheads: event.currentTarget.checked })}
        >
          Show arrowheads
        </Toggle>
        <SliderControl
          label="Arrowhead size"
          value={options.arrowheadSize}
          min={0.5}
          max={444}
          step={0.5}
          displayValue={`${options.arrowheadSize.toFixed(1)} px`}
          onChange={(arrowheadSize) => onPatch({ arrowheadSize })}
        />
      </section>

      <section className="avc-group category-graphics" aria-labelledby="avc-rings-title">
        <h3 className="avc-group-title" id="avc-rings-title">Equipotential rings</h3>
        <Toggle
          checked={options.showRings}
          onChange={(event) => onPatch({ showRings: event.currentTarget.checked })}
        >
          Show rings
        </Toggle>
        <span className="avc-caption">Equal potential—not direction of travel</span>
        <SliderControl
          label="Number of rings"
          value={options.ringCount}
          min={2}
          max={444}
          step={2}
          displayValue={String(options.ringCount)}
          onChange={(ringCount) => onPatch({ ringCount })}
        />
        <SliderControl
          label="Field sensitivity"
          value={options.fieldSensitivity}
          min={0}
          max={200}
          step={1}
          displayValue={`${options.fieldSensitivity}%`}
          onChange={(fieldSensitivity) => onPatch({ fieldSensitivity })}
        />
        <span className="avc-caption">Higher values add source-centered detail and contour levels, changing the local gradients objects follow. Universal field-point strength controls overall push or pull separately.</span>
        <SliderControl
          label="Ring line width"
          value={options.ringLineWidth}
          min={0.25}
          max={20}
          step={0.25}
          displayValue={`${options.ringLineWidth.toFixed(2)} px`}
          onChange={(ringLineWidth) => onPatch({ ringLineWidth })}
        />
        <label className="avc-color">
          <span>Ring color</span>
          <input
            type="color"
            aria-label="Equipotential rings color"
            value={options.colors.rings}
            onChange={(event) => patchColor("rings", event.currentTarget.value)}
          />
        </label>
      </section>

      <section className="avc-group category-graphics" aria-labelledby="avc-source-rings-title">
        <h3 className="avc-group-title" id="avc-source-rings-title">Source rings</h3>
        <Toggle
          checked={options.showSourceRings}
          onChange={(event) => onPatch({ showSourceRings: event.currentTarget.checked })}
        >
          Show rings around each source
        </Toggle>
        <span className="avc-caption">Attractors use attraction color; repellers use repulsion color. Radius follows each source's range and strength.</span>
        <SliderControl
          label="Rings per source"
          value={options.sourceRingCount}
          min={1}
          max={16}
          step={1}
          displayValue={String(options.sourceRingCount)}
          onChange={(sourceRingCount) => onPatch({ sourceRingCount })}
        />
        <SliderControl
          label="Source ring opacity"
          value={options.sourceRingOpacity}
          min={0}
          max={100}
          step={1}
          displayValue={`${options.sourceRingOpacity}%`}
          onChange={(sourceRingOpacity) => onPatch({ sourceRingOpacity })}
        />
      </section>

      <section className="avc-group category-graphics" aria-labelledby="avc-flow-title">
        <h3 className="avc-group-title" id="avc-flow-title">Flow lines</h3>
        <Toggle checked={options.showFlowLines} onChange={event => onPatch({ showFlowLines: event.currentTarget.checked })}>
          Show flow lines
        </Toggle>
        <span>Follow the combined force away from repellers and toward attractors. Enable force arrows and arrowheads above to read direction.</span>
        <SliderControl label="Flow line count" value={options.flowLineCount} min={8} max={200} step={4}
          displayValue={String(options.flowLineCount)} onChange={flowLineCount => onPatch({ flowLineCount })} />
        <SliderControl label="Flow line width" value={options.flowLineWidth} min={.25} max={12} step={.25}
          displayValue={`${options.flowLineWidth.toFixed(2)} px`} onChange={flowLineWidth => onPatch({ flowLineWidth })} />
        <SliderControl label="Flow line length" value={options.flowLineLength} min={.1} max={3} step={.1}
          displayValue={`${options.flowLineLength.toFixed(1)} field heights each way`} onChange={flowLineLength => onPatch({ flowLineLength })} />
        <label className="avc-color">
          <span>Flow line color</span>
          <input type="color" aria-label="Flow line color" value={options.colors.flowLines}
            onChange={event => patchColor("flowLines", event.currentTarget.value)} />
        </label>
      </section>

      <section className="avc-group category-graphics" aria-labelledby="avc-grid-title">
        <h3 className="avc-group-title" id="avc-grid-title">Background grid · straight reference</h3>
        <Toggle
          checked={options.showBackgroundGrid}
          onChange={(event) => onPatch({ showBackgroundGrid: event.currentTarget.checked })}
        >
          Show background grid
        </Toggle>
        <SliderControl
          label="Grid spacing · both grids"
          value={options.gridSpacingPercent}
          min={2}
          max={25}
          step={1}
          displayValue={`${options.gridSpacingPercent}%`}
          onChange={(gridSpacingPercent) => onPatch({ gridSpacingPercent })}
        />
        <SliderControl
          label="Grid line width · both grids"
          value={options.gridLineWidth}
          min={0.25}
          max={4}
          step={0.05}
          displayValue={`${options.gridLineWidth.toFixed(2)} px`}
          onChange={(gridLineWidth) => onPatch({ gridLineWidth })}
        />
      </section>

      <section className="avc-group category-graphics" aria-labelledby="avc-displaced-title">
        <h3 className="avc-group-title" id="avc-displaced-title">Field mesh · bent by the forces</h3>
        <Toggle
          checked={options.showDisplacedGrid}
          onChange={(event) => onPatch({ showDisplacedGrid: event.currentTarget.checked })}
        >
          Show displaced grid
        </Toggle>
        <SliderControl label="Grid displacement" value={options.displacementPercent}
          min={0} max={3000} step={10} displayValue={`${options.displacementPercent}%`}
          onChange={displacementPercent => onPatch({ displacementPercent })} />
        <span>Defaults to 400%; increase up to 3000% for extreme experiments. Uses the grid spacing and line width above. Visual only; it does not change object physics.</span>
        <Toggle
          checked={options.showSourceMarkers}
          onChange={(event) => onPatch({ showSourceMarkers: event.currentTarget.checked })}
        >
          Show source markers
        </Toggle>
      </section>

      <section className="avc-group category-graphics" aria-labelledby="avc-colors-title">
        <h3 className="avc-group-title" id="avc-colors-title">Color key</h3>
        <Toggle
          checked={options.showGradient}
          onChange={(event) => onPatch({ showGradient: event.currentTarget.checked })}
        >
          Show field gradation
        </Toggle>
        <div className="avc-colors">
          {colorLabels.map(({ key, label }) => (
            <label className="avc-color" key={key}>
              <span>{label}</span>
              <input
                type="color"
                value={options.colors[key]}
                aria-label={`${label} color`}
                onChange={(event) => patchColor(key, event.currentTarget.value)}
              />
            </label>
          ))}
        </div>
      </section>
    </section>
  );
}
