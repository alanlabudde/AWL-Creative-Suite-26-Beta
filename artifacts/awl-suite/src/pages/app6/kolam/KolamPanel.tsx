import { useMemo, useState, type PointerEvent, type ReactNode } from "react";
import type { BrushShape } from "../stampUtils";
import { kolamWeaveSvg } from "./weave";
import {
  cycleKolamCrossing,
  DEFAULT_KOLAM_CONFIG,
  generateKolam,
  joinKolam,
  kolamCrossings,
  kolamLoopSvgPath,
  type KolamModel,
} from "./engine";

export interface KolamPaintOptions {
  roundness: number;
  lineWidth: number | null;
  showDots: boolean;
  dotSize: number;
  texture: boolean;
  textureStrength: number;
  customLoopColors: boolean;
  animate: boolean;
  speed: number;
  weave: boolean;
  weaveOutline: number;
  weaveOutlineColor: string;
  weaveSwapped: boolean;
  ensoBrush: boolean;
}

export interface KolamStyleStatus {
  lineWidth: number;
  alternatingColors: boolean;
  alternatePixels: number;
  grColorEnabled: boolean;
  grColorScale: number;
  dashEnabled: boolean;
  dashGREnabled: boolean;
  dashOnLength: number;
  dashOffLength: number;
  jitterSize: boolean;
  jitterSizeMin: number;
  jitterSizeMax: number;
  jitterDistance: boolean;
  jitterDistanceMin: number;
  jitterDistanceMax: number;
  speedBrightness: boolean;
  velocityWidth: boolean;
  velocityWidthMin: number;
  velocityWidthMax: number;
  velocityWidthReverse: boolean;
  brushShape: BrushShape;
  stampSpacing: number;
  rotateToPath: boolean;
  showArrows: boolean;
  arrowSpacing: number;
  arrowSize: number;
}

interface KolamPanelProps {
  onDraw: (model: KolamModel, options: KolamPaintOptions, replaceCanvas?: boolean) => void;
  appLineWidth: number;
  edgePowderEnabled: boolean;
  setEdgePowderEnabled: (enabled: boolean) => void;
  style: KolamStyleStatus;
  onOpenChange: (open: boolean) => void;
  onWidthStyleChange: (change: {
    method?: "uniform" | "curve" | "jitter";
    lineWidth?: number;
    min?: number;
    max?: number;
  }) => void;
}

const PREVIEW_SIZE = 260;

function downloadSvg(
  model: KolamModel,
  roundness: number,
  lineWidth: number,
  showDots: boolean,
  dotSize: number,
  texture: boolean,
  weaveOptions: Pick<KolamPaintOptions, "weave" | "weaveOutline" | "weaveOutlineColor" | "weaveSwapped">,
) {
  const { grid } = model;
  const outputScale = Math.max(grid.W, grid.H) / 2400;
  const paths = weaveOptions.weave ? kolamWeaveSvg(model, roundness, lineWidth * outputScale,
    weaveOptions.weaveOutline * outputScale, weaveOptions.weaveOutlineColor, weaveOptions.weaveSwapped, "export-weave")
    : model.loops
    .map((loop) =>
      `<path d="${kolamLoopSvgPath(loop, roundness, grid.boundary === "toroidal", grid.W, grid.H)}"/>`,
    )
    .join("");
  const dots = showDots
    ? Array.from({ length: grid.cells.length }, (_, k) => {
        if (!grid.cells[k]) return "";
        const x = (k % grid.cw) * 2 + 1;
        const y = Math.floor(k / grid.cw) * 2 + 1;
        return `<circle cx="${x}" cy="${y}" r="${(dotSize * outputScale).toFixed(5)}"/>`;
      }).join("")
    : "";
  const filter = texture
    ? `<filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="2" seed="${model.config.seed}"/><feDisplacementMap in="SourceGraphic" scale=".035"/></filter>`
    : "";
  const tile = grid.boundary === "toroidal"
    ? `<defs><clipPath id="tile"><rect width="${grid.W}" height="${grid.H}"/></clipPath></defs><g clip-path="url(#tile)" filter="${texture ? "url(#grain)" : "none"}">${[-1, 0, 1].flatMap((x) => [-1, 0, 1].map((y) => `<g transform="translate(${x * grid.W} ${y * grid.H})">${paths}</g>`)).join("")}</g>`
    : `<g filter="${texture ? "url(#grain)" : "none"}">${paths}</g>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${grid.W} ${grid.H}" width="2400" height="2400"><defs>${filter}</defs><g fill="none" stroke="#172033" stroke-width="${(lineWidth * outputScale).toFixed(5)}" stroke-linecap="round" stroke-linejoin="round">${tile}</g><g fill="#172033">${dots}</g></svg>`;
  const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `kolam-${model.config.shape}-${model.config.seed}.svg`;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function KolamPanel({
  onDraw,
  appLineWidth,
  edgePowderEnabled,
  setEdgePowderEnabled,
  style,
  onOpenChange,
  onWidthStyleChange,
}: KolamPanelProps) {
  const [open, setOpen] = useState(false);
  const [config, setConfig] = useState(DEFAULT_KOLAM_CONFIG);
  const [seedCounter, setSeedCounter] = useState(1);
  const [model, setModel] = useState(() => generateKolam(DEFAULT_KOLAM_CONFIG));
  const [roundness, setRoundness] = useState(65);
  const [useAppLineWidth, setUseAppLineWidth] = useState(true);
  const [kolamLineWidth, setKolamLineWidth] = useState(3);
  const [showDots, setShowDots] = useState(true);
  const [dotSize, setDotSize] = useState(2);
  const [texture, setTexture] = useState(false);
  const [textureStrength, setTextureStrength] = useState(45);
  const [ensoBrush, setEnsoBrush] = useState(false);
  const [customLoopColors, setCustomLoopColors] = useState(false);
  const [keepSymmetry, setKeepSymmetry] = useState(true);
  const [speed, setSpeed] = useState(5);
  const [weave, setWeave] = useState(false);
  const [weaveOutline, setWeaveOutline] = useState(2);
  const [weaveOutlineColor, setWeaveOutlineColor] = useState("#101018");
  const [weaveSwapped, setWeaveSwapped] = useState(false);
  const changeOpen = (next: boolean) => { setOpen(next); onOpenChange(next); };

  const cellDots = useMemo(
    () =>
      Array.from({ length: model.grid.cells.length }, (_, k) => {
        if (!model.grid.cells[k]) return null;
        const x = (k % model.grid.cw) * 2 + 1;
        const y = Math.floor(k / model.grid.cw) * 2 + 1;
        return <circle key={k} cx={x} cy={y} r=".055" />;
      }),
    [model.grid],
  );
  const crossingList = useMemo(() => kolamCrossings(model.grid), [model.grid]);
  const loops = model.loops.map((loop, i) => (
    <path
      key={i}
      d={kolamLoopSvgPath(
        loop,
        roundness,
        model.grid.boundary === "toroidal",
        model.grid.W,
        model.grid.H,
      )}
    />
  ));
  const translateX = (PREVIEW_SIZE - model.grid.W * (PREVIEW_SIZE / Math.max(model.grid.W, model.grid.H))) / 2;
  const translateY = (PREVIEW_SIZE - model.grid.H * (PREVIEW_SIZE / Math.max(model.grid.W, model.grid.H))) / 2;
  const unit = PREVIEW_SIZE / Math.max(model.grid.W, model.grid.H);
  const previewWeave = weave ? <g key="weave" dangerouslySetInnerHTML={{ __html: kolamWeaveSvg(
    model, roundness, 0.1, weaveOutline / unit, weaveOutlineColor, weaveSwapped, "preview-weave",
  ) }} /> : null;
  const visiblePaths =
    config.boundary === "toroidal"
      ? [-1, 0, 1].flatMap((x) =>
          [-1, 0, 1].map((y) => (
            <g key={`${x}-${y}`} transform={`translate(${x * model.grid.W} ${y * model.grid.H})`}>
              {previewWeave ?? loops}
            </g>
          )),
        )
      : <>{previewWeave ?? loops}</>;

  function updateConfig(next: Partial<typeof config>, freshSeed = false) {
    const updated = {
      ...config,
      ...next,
      seed: freshSeed ? config.seed + 1 : config.seed,
    };
    setConfig(updated);
    setModel(generateKolam(updated));
  }

  function randomize() {
    const nextSeed = config.seed + 1 + seedCounter;
    setSeedCounter((value) => value + 1);
    const nextConfig = { ...config, seed: nextSeed };
    const nextModel = generateKolam(nextConfig);
    setConfig(nextConfig);
    setModel(nextModel);
    onDraw(nextModel, paintOptions(false), true);
  }

  function editCrossing(event: PointerEvent<SVGSVGElement>) {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    event.preventDefault();
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    const px = ((event.clientX - rect.left) / rect.width) * PREVIEW_SIZE;
    const py = ((event.clientY - rect.top) / rect.height) * PREVIEW_SIZE;
    const x = (px - translateX) / unit;
    const y = (py - translateY) / unit;
    let nearest: [number, number] | null = null;
    let best = Number.POSITIVE_INFINITY;
    for (const crossing of crossingList) {
      let dx = x - crossing[0], dy = y - crossing[1];
      if (config.boundary === "toroidal") {
        dx = Math.min(Math.abs(dx), model.grid.W - Math.abs(dx));
        dy = Math.min(Math.abs(dy), model.grid.H - Math.abs(dy));
      }
      const distance = Math.hypot(dx, dy);
      if (distance < best) {
        best = distance;
        nearest = crossing;
      }
    }
    if (nearest && best < 0.62) {
      setModel((current) =>
        cycleKolamCrossing(current, nearest![0], nearest![1], keepSymmetry),
      );
    }
  }

  const paintOptions = (animate: boolean): KolamPaintOptions => ({
    roundness,
    lineWidth: useAppLineWidth ? null : kolamLineWidth,
    showDots,
    dotSize,
    texture,
    textureStrength,
    customLoopColors,
    animate,
    speed,
    weave,
    weaveOutline,
    weaveOutlineColor,
    weaveSwapped,
    ensoBrush,
  });
  const styleStatus = [
    customLoopColors ? "Separate loop colors" : `Alternation ${style.alternatingColors ? `every ${style.alternatePixels}px` : "off"}`,
    `Color φ ${style.grColorEnabled ? `${style.grColorScale}px` : "off"}`,
    `Dashes ${style.dashEnabled ? style.dashGREnabled ? `φ ${style.grColorScale}px` : `${style.dashOnLength}/${style.dashOffLength}px` : "off"}`,
    `Width ${style.velocityWidth ? `${style.velocityWidthMin}–${style.velocityWidthMax}px by curve/straight grade` : `${useAppLineWidth ? style.lineWidth : kolamLineWidth}px uniform`}`,
    `Size jitter ${style.jitterSize ? `${style.jitterSizeMin}–${style.jitterSizeMax}px (overrides width grade)` : "off"}`,
    `Path jitter ${style.jitterDistance ? `${style.jitterDistanceMin}–${style.jitterDistanceMax}px` : "off"}`,
    `Brightness ${style.speedBrightness ? "curved to long-straight grade" : "off"}`,
    `Brush ${style.brushShape}${style.brushShape === "Line" ? "" : ` every ${style.stampSpacing}px${style.rotateToPath ? " · rotated" : ""}`}`,
    `Arrows ${style.showArrows ? `every ${style.arrowSpacing}px, ${style.arrowSize}px` : "off"}`,
  ].join(" · ");

  return (
    <>
      <button
        type="button"
        aria-label={open ? "Close Kolam controls" : "Open Kolam controls"}
        aria-expanded={open}
        onClick={() => changeOpen(!open)}
        className="fixed bottom-[126px] right-3 z-[60] rounded-full border border-white/25 bg-slate-950/90 px-4 py-2 text-sm font-semibold tracking-wide text-white shadow-lg backdrop-blur hover:bg-slate-800"
      >
        {open ? "Close Kolam" : "Kolam"}
      </button>

      {open && (
        <section
          aria-label="Kolam pattern controls"
          onPointerDownCapture={(event) => event.stopPropagation()}
          onTouchStartCapture={(event) => event.stopPropagation()}
          className="fixed right-3 top-3 z-[59] flex max-h-[calc(100dvh-1.5rem)] w-[min(22rem,calc(100vw-1.5rem))] flex-col gap-3 overflow-y-auto rounded-xl border border-slate-700 bg-slate-950/95 p-4 text-slate-100 shadow-2xl backdrop-blur"
        >
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold">Kolam mirror curves</h2>
              <p className="text-xs text-slate-400">Tap a crossing in the preview to edit it.</p>
            </div>
            <button
              type="button"
              aria-label="Close Kolam controls"
              onClick={() => changeOpen(false)}
              className="rounded-md px-2 py-1 text-xl leading-none text-slate-300 hover:bg-slate-800"
            >
              ×
            </button>
          </div>

          <svg
            viewBox={`0 0 ${PREVIEW_SIZE} ${PREVIEW_SIZE}`}
            role="img"
            aria-label={`${model.loops.length} Kolam line loops. Tap a crossing to change its route.`}
            onPointerUp={editCrossing}
            className="mx-auto aspect-square w-full max-w-[260px] touch-manipulation rounded-md border border-slate-600 bg-[#f4f1e8]"
          >
            <defs>
              <clipPath id="kolam-preview-clip">
                <rect width={PREVIEW_SIZE} height={PREVIEW_SIZE} />
              </clipPath>
              {texture && (
                <filter id="kolam-preview-grain">
                  <feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="2" seed={config.seed} />
                  <feDisplacementMap in="SourceGraphic" scale=".035" />
                </filter>
              )}
            </defs>
            <g
              transform={`translate(${translateX} ${translateY}) scale(${unit})`}
              clipPath="url(#kolam-preview-clip)"
            >
              {config.boundary === "toroidal" && (
                <rect x="0" y="0" width={model.grid.W} height={model.grid.H} fill="none" stroke="#64748b" strokeWidth=".07" />
              )}
              <g
                fill="none"
                stroke="#233044"
                strokeWidth=".065"
                strokeLinecap="round"
                strokeLinejoin="round"
                filter={texture ? "url(#kolam-preview-grain)" : undefined}
              >
                {visiblePaths}
              </g>
              {showDots && (
                <g fill="#415064" pointerEvents="none">
                  {cellDots}
                </g>
              )}
              <g fill="transparent" stroke="transparent">
                {crossingList.map(([x, y], i) => (
                  <circle key={i} cx={x} cy={y} r=".48" />
                ))}
              </g>
            </g>
          </svg>

          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-xs text-slate-300">
              Pattern
              <select
                value={config.shape}
                onChange={(event) =>
                  updateConfig({
                    shape: event.target.value as typeof config.shape,
                    n: event.target.value === "diamond" ? Math.min(config.n, 7) : config.n,
                  })
                }
                className="rounded-md border border-slate-700 bg-slate-900 px-2 py-2 text-sm text-white"
              >
                <option value="square">Square</option>
                <option value="diamond">Diamond</option>
                <option value="rect">Rectangle</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-slate-300">
              Symmetry
              <select
                value={config.symmetry}
                onChange={(event) => updateConfig({ symmetry: event.target.value as typeof config.symmetry })}
                className="rounded-md border border-slate-700 bg-slate-900 px-2 py-2 text-sm text-white"
              >
                <option value="rot4">Four-fold</option>
                <option value="d4">Mirror / D4</option>
                <option value="rot2">Two-fold</option>
                <option value="none">None</option>
              </select>
            </label>
          </div>

          <RangeControl
            label={config.shape === "diamond" ? "Diamond size" : "Grid columns"}
            value={config.n}
            min={2}
            max={config.shape === "diamond" ? 7 : 15}
            onChange={(n) => updateConfig({ n })}
          />
          {config.shape === "rect" && (
            <RangeControl label="Grid rows" value={config.rows} min={2} max={15} onChange={(rows) => updateConfig({ rows })} />
          )}
          <RangeControl
            label="Turns density"
            value={config.turns}
            min={0}
            max={100}
            suffix="%"
            onChange={(turns) => updateConfig({ turns })}
          />
          <RangeControl label="Corner roundness" value={roundness} min={0} max={100} suffix="%" onChange={setRoundness} />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" data-testid="checkbox-kolam-weave" checked={weave}
              onChange={(event) => setWeave(event.target.checked)} />
            Celtic weave
          </label>
          {weave && (
            <div className="space-y-3 rounded-md border border-slate-700 p-3">
              <RangeControl label="Strand outline width" value={weaveOutline} min={0} max={20}
                step={0.25} suffix=" px" onChange={setWeaveOutline} />
              <label className="flex items-center justify-between text-sm">
                Strand outline color
                <input type="color" aria-label="Strand outline color" value={weaveOutlineColor}
                  onChange={(event) => setWeaveOutlineColor(event.target.value)} />
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={weaveSwapped}
                  onChange={(event) => setWeaveSwapped(event.target.checked)} />
                Swap over / under
              </label>
              <p className="text-xs text-slate-400">
                The outline follows both sides of the entire strand, including curves.
                At crossings the upper strand and its outline cover the lower strand.
                Use Redraw same Kolam to apply it. Weaving uses the Line brush; stamps and arrows keep their original appearance.
                Strong jitter or very wide strokes can create extra, unwoven overlaps.
              </p>
            </div>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={useAppLineWidth} onChange={(event) => setUseAppLineWidth(event.target.checked)} />
            Use the app’s line width
          </label>
          <label className="flex flex-col gap-1 text-xs text-slate-300">
            Width method
            <select
              data-testid="select-kolam-width-method"
              value={style.jitterSize ? "jitter" : style.velocityWidth ? "curve" : "uniform"}
              onChange={(event) => onWidthStyleChange({ method: event.target.value as "uniform" | "curve" | "jitter" })}
              className="rounded-md border border-slate-700 bg-slate-900 px-2 py-2 text-sm text-white"
            >
              <option value="uniform">Uniform line width</option>
              <option value="curve">Curve / straight-run width</option>
              <option value="jitter">Size jitter (overrides other width)</option>
            </select>
          </label>
          {!style.velocityWidth && !style.jitterSize && (
            <RangeControl
              label="Uniform line width"
              value={useAppLineWidth ? appLineWidth : kolamLineWidth}
              min={0.07}
              max={333}
              step={0.5}
              suffix=" px"
              onChange={(value) => useAppLineWidth ? onWidthStyleChange({ lineWidth: value }) : setKolamLineWidth(value)}
            />
          )}
          {style.velocityWidth && !style.jitterSize && (
            <>
              <RangeControl label="Curve width minimum" value={style.velocityWidthMin} min={0.5} max={100}
                step={0.5} suffix=" px" onChange={(min) => onWidthStyleChange({ min })} />
              <RangeControl label="Curve width maximum" value={style.velocityWidthMax} min={0.5} max={500}
                step={0.5} suffix=" px" onChange={(max) => onWidthStyleChange({ max })} />
            </>
          )}
          <p className="text-xs text-slate-400">
            Kolam uses curvature and straight-run length—not stylus speed. Change a setting, then use Redraw same Kolam to replace the canvas. Undo restores the previous drawing.
          </p>

          <label className="flex flex-col gap-1 text-xs text-slate-300">
            Edge behavior
            <select
              value={config.boundary}
              onChange={(event) => updateConfig({ boundary: event.target.value as typeof config.boundary })}
              className="rounded-md border border-slate-700 bg-slate-900 px-2 py-2 text-sm text-white"
            >
              <option value="bounded">Bounded — reflect at edges</option>
              <option value="toroidal">Toroidal — join opposite edges</option>
            </select>
          </label>

          <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={keepSymmetry} onChange={(event) => setKeepSymmetry(event.target.checked)} />
              Keep symmetry when editing
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={showDots} onChange={(event) => setShowDots(event.target.checked)} />
              Show dots
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={texture} onChange={(event) => setTexture(event.target.checked)} />
              Powder texture
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={edgePowderEnabled}
                onChange={(event) => setEdgePowderEnabled(event.target.checked)}
                data-testid="checkbox-edge-powder-kolam" />
              Edge Powder
            </label>
          </div>
          <div className="space-y-1">
            <label className={`flex items-center gap-2 text-sm ${style.brushShape === "Line" ? "cursor-pointer" : "cursor-not-allowed opacity-50"}`}>
              <input
                type="checkbox"
                checked={ensoBrush}
                onChange={(event) => setEnsoBrush(event.target.checked)}
                disabled={style.brushShape !== "Line"}
                data-testid="checkbox-kolam-enso-brush"
              />
              Enso brush for Kolam strokes
            </label>
            <p className="pl-6 text-xs text-slate-400">
              Uses the shared Enso controls. Kolam width follows curve/straight grade, not finger speed.
            </p>
          </div>
          {showDots && (
            <RangeControl label="Dot size" value={dotSize} min={0.5} max={6} step={0.5} suffix=" px" onChange={setDotSize} />
          )}
          {texture && (
            <RangeControl label="Texture strength" value={textureStrength} min={0} max={100} suffix="%" onChange={setTextureStrength} />
          )}

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={customLoopColors}
              onChange={(event) => setCustomLoopColors(event.target.checked)}
              data-testid="checkbox-kolam-loop-colors"
            />
            Use separate Kolam loop colors
          </label>
          <p
            className="rounded-md border border-slate-800 bg-slate-900/70 px-2 py-1.5 text-[11px] text-slate-300"
            data-testid="kolam-left-style-status"
          >
            {styleStatus}
          </p>
          <p className="text-xs text-slate-400">
            Alternating colors makes two-color segments without gaps. “Every … px” sets their length;
            Color φ uses the golden-ratio scale instead. Dash mode adds actual gaps.
          </p>

          <RangeControl label="Draw speed" value={speed} min={1} max={10} onChange={setSpeed} />
          <p className="text-xs text-slate-400">
            {model.loops.length} loop{model.loops.length === 1 ? "" : "s"} · tap the preview to cycle a crossing
            {keepSymmetry ? " and its symmetric partners" : ""}.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <ActionButton onClick={randomize}>New Kolam</ActionButton>
            <ActionButton onClick={() => onDraw(model, paintOptions(false), true)}>Redraw same Kolam</ActionButton>
            <ActionButton onClick={() => setModel((current) => joinKolam(current))}>Make one line</ActionButton>
            <ActionButton onClick={() => onDraw(model, paintOptions(false))}>Draw on canvas</ActionButton>
            <ActionButton onClick={() => onDraw(model, paintOptions(true))}>Draw it</ActionButton>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <ActionButton
              onClick={() =>
                downloadSvg(model, roundness, useAppLineWidth ? appLineWidth : kolamLineWidth, showDots, dotSize, texture, paintOptions(false))
              }
            >
              Download SVG
            </ActionButton>
            <span className="self-center text-center text-[11px] text-slate-500">
              {ensoBrush
                ? "Enso bristles are included in canvas export, not the geometry-only SVG."
                : "Canvas image export uses the app’s existing export controls."}
            </span>
          </div>
        </section>
      )}
    </>
  );
}

function RangeControl({
  label,
  value,
  min,
  max,
  step = 1,
  suffix = "",
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-xs text-slate-300">
      <span className="flex justify-between">
        <span>{label}</span>
        <span className="tabular-nums text-slate-400">{Number.isInteger(value) ? value : value.toFixed(1)}{suffix}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-6 w-full touch-pan-y accent-cyan-400"
      />
    </label>
  );
}

function ActionButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="min-h-10 rounded-md border border-slate-700 bg-slate-800 px-2 py-2 text-sm font-medium text-white hover:bg-slate-700 active:bg-slate-600"
    >
      {children}
    </button>
  );
}
