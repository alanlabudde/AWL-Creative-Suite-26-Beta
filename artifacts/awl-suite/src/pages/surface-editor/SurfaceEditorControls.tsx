import type { CSSProperties, ReactNode } from 'react';
import PolyhedronControls, { type PolyhedronSummary } from './PolyhedronControls';
import type { ObjectSetStageMode, StagedPolyhedron } from './objectSelection';

type Surface = 'dini' | 'pseudosphere' | 'klein';
type GeometryMode = 'surface' | 'polyhedron';
type TileShape = 'square' | 'hdtv';
type Material = 'checker' | 'image' | 'solid';
type DisplayMode = 'surface' | 'mesh' | 'overlay';
export interface SurfaceEditorControlsProps {
  sdfWorkshopTrigger?: ReactNode;
  packingControls?: ReactNode;
  cubeFspControlSlot?: boolean;
  cubeFspActive?: boolean;
  theaterRoomControls?: ReactNode;
  objectPickerDisabled?: boolean;
  objectPickerOpenRequest?: number;
  onStageObjectSet?: (selection: StagedPolyhedron[], mode: ObjectSetStageMode) => Promise<void>;
  netView: boolean;
  displayMode: DisplayMode;
  geometryMode: GeometryMode;
  onGeometryModeChange: (value: GeometryMode) => void;
  surface: Surface;
  onSurfaceChange: (value: Surface) => void;
  polyhedronRecipe: string;
  onPolyhedronRecipeChange: (value: string) => void;
  onOperationPreview: (recipe: string | null) => void;
  onOperationApply: (recipe: string) => void;
  polyhedronFaceCounts: Record<number, number>;
  canUndoStudio: boolean;
  canRedoStudio: boolean;
  onUndoStudio: () => void;
  onRedoStudio: () => void;
  polyhedronSummary: PolyhedronSummary | null;
  polyhedronLoading: boolean;
  polyhedronError: string | null;
  tilingEnabled: boolean;
  onTilingEnabledChange: (value: boolean) => void;
  tilingLayers: number;
  onTilingLayersChange: (value: number) => void;
  physicsActive: boolean;
  physicsLoading: boolean;
  physicsError: string | null;
  onPhysicsToggle: () => void;
  onPhysicsReset: () => void;
  paused: boolean;
  onPausedChange: (value: boolean) => void;
  onReset: () => void;
  zoom: number;
  stretchX: number;
  stretchY: number;
  stretchZ: number;
  onZoomChange: (value: number) => void;
  onStretchXChange: (value: number) => void;
  onStretchYChange: (value: number) => void;
  onStretchZChange: (value: number) => void;
  pitch: number;
  revolutions: number;
  vMin: number;
  vMax: number;
  onPitchChange: (value: number) => void;
  onRevolutionsChange: (value: number) => void;
  onVMinChange: (value: number) => void;
  onVMaxChange: (value: number) => void;
  rotationX: number;
  rotationY: number;
  rotationZ: number;
  onRotationXChange: (value: number) => void;
  onRotationYChange: (value: number) => void;
  onRotationZChange: (value: number) => void;
  projection: number;
  onProjectionChange: (value: number) => void;
  cameraTravel: number;
  onCameraTravelChange: (value: number) => void;
  telephotoOptical: number;
  onTelephotoOpticalChange: (value: number) => void;
  onIsometricView: () => void;
  wiggle: boolean;
  onWiggleChange: (value: boolean) => void;
  wiggleAmount: number;
  wiggleSpeed: number;
  onWiggleAmountChange: (value: number) => void;
  onWiggleSpeedChange: (value: number) => void;
  resolution: number;
  onResolutionChange: (value: number) => void;
  meshLineQuality: number;
  onMeshLineQualityChange: (value: number) => void;
  tileShape: TileShape;
  onTileShapeChange: (value: TileShape) => void;
  material: Material;
  onMaterialChange: (value: Material) => void;
  solidColor: string;
  onSolidColorChange: (value: string) => void;
  chromeEnabled: boolean;
  onChromeToggle: () => void;
  checkerSize: number;
  onCheckerSizeChange: (value: number) => void;
  checkerLight: string;
  checkerDark: string;
  onCheckerLightChange: (value: string) => void;
  onCheckerDarkChange: (value: string) => void;
  hasTexture: boolean;
  textureRepeat: number;
  onTextureRepeatChange: (value: number) => void;
  textureScale: number;
  onTextureScaleChange: (value: number) => void;
  onUploadTexture: () => void;
  onClearTexture: () => void;
  toroidalWrap: boolean;
  onToroidalWrapChange: (value: boolean) => void;
  overlap: boolean;
  onOverlapChange: (value: boolean) => void;
  overlapAmount: number;
  onOverlapAmountChange: (value: number) => void;
  branchDepth: number;
  branchCount: number;
  onBranchDepthChange: (value: number) => void;
  onBranchCountChange: (value: number) => void;
  branchJoins: boolean;
  onBranchJoinsChange: (value: boolean) => void;
  branchJoinStrength: number;
  onBranchJoinStrengthChange: (value: number) => void;
  ambientIntensity: number;
  keyIntensity: number;
  fillIntensity: number;
  onAmbientIntensityChange: (value: number) => void;
  onKeyIntensityChange: (value: number) => void;
  onFillIntensityChange: (value: number) => void;
  keyColor: string;
  fillColor: string;
  onKeyColorChange: (value: string) => void;
  onFillColorChange: (value: string) => void;
  keyAzimuth: number;
  keyElevation: number;
  onKeyAzimuthChange: (value: number) => void;
  onKeyElevationChange: (value: number) => void;
  fogEnabled: boolean;
  onFogEnabledChange: (value: boolean) => void;
  fogColor: string;
  onFogColorChange: (value: string) => void;
  fogDensity: number;
  onFogDensityChange: (value: number) => void;
  fogStartPercent: number;
  onFogStartPercentChange: (value: number) => void;
  fogEndPercent: number;
  onFogEndPercentChange: (value: number) => void;
  depthOfField: boolean;
  onDepthOfFieldChange: (value: boolean) => void;
  focusPosition: number;
  onFocusPositionChange: (value: number) => void;
  focusBand: number;
  onFocusBandChange: (value: number) => void;
  blurStrength: number;
  onBlurStrengthChange: (value: number) => void;
  blurTone: number;
  onBlurToneChange: (value: number) => void;
  meshBrightness: number;
  onMeshBrightnessChange: (value: number) => void;
  depthOpacityEnabled: boolean;
  onDepthOpacityEnabledChange: (value: boolean) => void;
  nearOpacity: number;
  onNearOpacityChange: (value: number) => void;
  farOpacity: number;
  onFarOpacityChange: (value: number) => void;
  depthTintEnabled: boolean;
  onDepthTintEnabledChange: (value: boolean) => void;
  nearTintColor: string;
  onNearTintColorChange: (value: string) => void;
  farTintColor: string;
  onFarTintColorChange: (value: string) => void;
  depthTintStrength: number;
  onDepthTintStrengthChange: (value: number) => void;
  modelOpacity: number;
  onModelOpacityChange: (value: number) => void;
  shadowsEnabled: boolean;
  onShadowsEnabledChange: (value: boolean) => void;
  shadowOpacity: number;
  onShadowOpacityChange: (value: number) => void;
  shadowStrength: number;
  onShadowStrengthChange: (value: number) => void;
  shadowSoftness: number;
  onShadowSoftnessChange: (value: number) => void;
  surfaceRoughness: number;
  onSurfaceRoughnessChange: (value: number) => void;
  surfaceMetalness: number;
  onSurfaceMetalnessChange: (value: number) => void;
  reflectionStrength: number;
  onReflectionStrengthChange: (value: number) => void;
  onExport: () => void;
}

const palette = {
  ink: '#233333',
  muted: '#758680',
  paper: '#f2f4ed',
  panel: '#fbfcf7',
  line: '#dce4dc',
  accent: '#167a70',
  accentSoft: '#e2f1eb',
  signal: '#cb6348',
  quiet: '#edf1e9',
} as const;

const fieldStyle: CSSProperties = {
  width: '100%',
  minHeight: 42,
  borderRadius: 9,
  border: `1px solid ${palette.line}`,
  background: palette.panel,
  color: palette.ink,
  padding: '0 11px',
  fontSize: 13,
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  boxSizing: 'border-box',
};

const buttonBase: CSSProperties = {
  minHeight: 44,
  borderRadius: 10,
  border: `1px solid ${palette.line}`,
  background: palette.panel,
  color: palette.ink,
  fontSize: 12,
  fontWeight: 650,
  cursor: 'pointer',
  transition: 'background-color 160ms ease, border-color 160ms ease, transform 160ms ease',
  touchAction: 'manipulation',
};

function formatValue(value: number, step: number): string {
  const decimals = step < 1 ? Math.min(4, `${step}`.split('.')[1]?.length ?? 0) : 0;
  return Number.isFinite(value) ? value.toFixed(decimals) : '—';
}

interface RangeControlProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  hint?: string;
  suffix?: string;
  displayValue?: string;
  disabled?: boolean;
}

function RangeControl({
  id,
  label,
  value,
  min,
  max,
  step,
  onChange,
  hint,
  suffix = '',
  displayValue,
  disabled = false,
}: RangeControlProps) {
  return (
    <div className="ts-control">
      <div className="ts-range-heading">
        <label className="ts-label" htmlFor={id}>{label}</label>
        <output className="ts-value" htmlFor={id}>
          {displayValue ?? `${formatValue(value, step)}${suffix}`}
        </output>
      </div>
      {hint && <div className="ts-hint">{hint}</div>}
      <input
        id={id}
        className="ts-range"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.currentTarget.value))}
      />
    </div>
  );
}

function Section({
  index,
  title,
  children,
}: {
  index: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="ts-section">
      <div className="ts-section-head">
        <span className="ts-index">{index}</span>
        <h2>{title}</h2>
      </div>
      <div className="ts-section-content">{children}</div>
    </section>
  );
}

function Toggle({
  id,
  label,
  checked,
  onChange,
  detail,
  disabled = false,
}: {
  id: string;
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  detail?: string;
  disabled?: boolean;
}) {
  return (
    <label className="ts-toggle-row" htmlFor={id}>
      <span className="ts-toggle-copy">
        <span className="ts-label">{label}</span>
        {detail && <span className="ts-hint">{detail}</span>}
      </span>
      <input
        id={id}
        className="ts-switch"
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.currentTarget.checked)}
      />
    </label>
  );
}

export default function SurfaceEditorControls(props: SurfaceEditorControlsProps) {
  const {
    cubeFspActive = false,
    netView, displayMode, geometryMode, onGeometryModeChange,
    surface, onSurfaceChange, paused, onPausedChange, onReset,
    polyhedronRecipe, onPolyhedronRecipeChange, polyhedronSummary,
    onOperationPreview, onOperationApply, polyhedronFaceCounts,
    polyhedronLoading, polyhedronError, physicsActive, physicsLoading,
    physicsError, onPhysicsToggle, onPhysicsReset,
    tilingEnabled, onTilingEnabledChange, tilingLayers, onTilingLayersChange,
    zoom, stretchX, stretchY, stretchZ, onZoomChange, onStretchXChange, onStretchYChange, onStretchZChange,
    pitch, revolutions, vMin, vMax, onPitchChange, onRevolutionsChange, onVMinChange, onVMaxChange,
    rotationX, rotationY, rotationZ, onRotationXChange, onRotationYChange, onRotationZChange,
    projection, onProjectionChange, cameraTravel, onCameraTravelChange,
    telephotoOptical, onTelephotoOpticalChange, onIsometricView,
    wiggle, onWiggleChange, wiggleAmount, wiggleSpeed, onWiggleAmountChange, onWiggleSpeedChange,
    resolution, onResolutionChange, meshLineQuality, onMeshLineQualityChange,
    tileShape, onTileShapeChange,
    material, onMaterialChange, solidColor, onSolidColorChange, chromeEnabled, onChromeToggle,
    checkerSize, onCheckerSizeChange,
    checkerLight, checkerDark, onCheckerLightChange, onCheckerDarkChange,
    hasTexture, textureRepeat, onTextureRepeatChange, textureScale, onTextureScaleChange,
    onUploadTexture, onClearTexture, toroidalWrap, onToroidalWrapChange,
    overlap, onOverlapChange, overlapAmount, onOverlapAmountChange,
    branchDepth, branchCount, onBranchDepthChange, onBranchCountChange,
    branchJoins, onBranchJoinsChange, branchJoinStrength, onBranchJoinStrengthChange,
    ambientIntensity, keyIntensity, fillIntensity,
    onAmbientIntensityChange, onKeyIntensityChange, onFillIntensityChange,
    keyColor, fillColor, onKeyColorChange, onFillColorChange,
    keyAzimuth, keyElevation, onKeyAzimuthChange, onKeyElevationChange,
    fogEnabled, onFogEnabledChange, fogColor, onFogColorChange, fogDensity, onFogDensityChange,
    fogStartPercent, onFogStartPercentChange, fogEndPercent, onFogEndPercentChange,
    depthOfField, onDepthOfFieldChange, focusPosition, onFocusPositionChange,
    focusBand, onFocusBandChange, blurStrength, onBlurStrengthChange, blurTone, onBlurToneChange,
    meshBrightness, onMeshBrightnessChange,
    depthOpacityEnabled, onDepthOpacityEnabledChange, nearOpacity, onNearOpacityChange,
    farOpacity, onFarOpacityChange, depthTintEnabled, onDepthTintEnabledChange,
    nearTintColor, onNearTintColorChange, farTintColor, onFarTintColorChange,
    depthTintStrength, onDepthTintStrengthChange,
    modelOpacity, onModelOpacityChange,
    shadowsEnabled, onShadowsEnabledChange, shadowOpacity, onShadowOpacityChange,
    shadowStrength, onShadowStrengthChange,
    shadowSoftness, onShadowSoftnessChange, surfaceRoughness, onSurfaceRoughnessChange,
    surfaceMetalness, onSurfaceMetalnessChange, reflectionStrength, onReflectionStrengthChange,
    onExport,
  } = props;
  const zoomSliderPosition = Math.log(Math.max(0.25, Math.min(64, zoom)) / 0.25)
    / Math.log(64 / 0.25) * 100;
  const projectionName = projection < 0.5
    ? 'Orthographic'
    : projection < 1.5
      ? 'Narrow'
      : projection < 2.5
        ? 'Perspective'
        : projection < 3.5
          ? 'Wide'
          : 'Fisheye';

  return (
    <aside className="toroidal-controls" aria-label="Graham Bell controls">
      <style>{`
        .toroidal-controls {
          --ts-ink: ${palette.ink};
          --ts-muted: ${palette.muted};
          --ts-paper: ${palette.paper};
          --ts-panel: ${palette.panel};
          --ts-line: ${palette.line};
          --ts-accent: ${palette.accent};
          --ts-signal: ${palette.signal};
          box-sizing: border-box;
          width: min(100%, 370px);
          height: 100%;
          max-height: 100%;
          min-height: 0;
          overflow-y: auto;
          overscroll-behavior: contain;
          background:
            radial-gradient(ellipse at 10% 0%, rgba(205, 225, 210, .42), transparent 32%),
            ${palette.paper};
          color: ${palette.ink};
          border: 1px solid #d8e1d7;
          border-radius: 17px;
          box-shadow: 0 18px 48px rgba(34, 61, 51, .12), inset 0 1px rgba(255,255,255,.88);
          padding: 18px;
          font-family: "Avenir Next", Avenir, "Segoe UI", sans-serif;
          scrollbar-width: thin;
          scrollbar-color: #b8c9bf transparent;
        }
        .toroidal-controls * { box-sizing: border-box; }
        .cube-fsp-control-slot {
          grid-column: 1 / -1; min-width: 0; padding: 10px 0 0;
          border-top: 1px solid ${palette.line};
        }
        .ts-top {
          display: flex; align-items: center; justify-content: space-between; gap: 12px;
          padding: 2px 1px 16px; border-bottom: 1px solid ${palette.line};
        }
        .ts-kicker {
          color: ${palette.accent}; font-size: 9px; line-height: 1.3;
          font-weight: 800; letter-spacing: .18em; text-transform: uppercase;
        }
        .ts-title {
          margin: 5px 0 0; font-family: Georgia, "Times New Roman", serif;
          font-size: 23px; letter-spacing: -.04em; font-weight: 500; line-height: 1;
        }
        .ts-mark {
          width: 42px; height: 42px; border: 1px solid #c6d7cd; border-radius: 50%;
          position: relative; flex: 0 0 auto; display: grid; place-items: center;
          color: ${palette.accent}; background: rgba(255,255,255,.48);
        }
        .ts-mark::before, .ts-mark::after {
          content: ""; position: absolute; border: 1px solid currentColor; border-radius: 50%;
          width: 25px; height: 13px; transform: rotate(-32deg);
        }
        .ts-mark::after { transform: rotate(32deg); width: 12px; height: 25px; }
        .ts-actions { display: flex; gap: 7px; padding-top: 13px; }
        .ts-button { ${Object.entries(buttonBase).map(([key, value]) => `${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}:${typeof value === 'number' ? `${value}px` : value}`).join(';')} }
        .ts-button:hover:not(:disabled) { border-color: #a9c6b9; background: #f0f6ef; }
        .ts-button:active:not(:disabled) { transform: translateY(1px); }
        .ts-button:focus-visible, .toroidal-controls input:focus-visible, .toroidal-controls select:focus-visible {
          outline: 3px solid rgba(22,122,112,.24); outline-offset: 2px;
        }
        .ts-button[aria-pressed="true"] {
          color: ${palette.accent}; border-color: #9fc7b5; background: ${palette.accentSoft};
        }
        .ts-button-reset { flex: 1; }
        .ts-button-export {
          flex: 1.35; background: ${palette.accent}; border-color: ${palette.accent};
          color: #f6faf4;
        }
        .ts-button-export:hover:not(:disabled) { background: #10665e; border-color: #10665e; }
        .ts-button-export:disabled { opacity: .48; cursor: not-allowed; }
        .ts-status {
          display: inline-flex; align-items: center; gap: 7px; color: ${palette.muted};
          font: 10px ui-monospace, SFMono-Regular, Menlo, monospace;
          letter-spacing: .02em; white-space: nowrap;
        }
        .ts-status::before {
          content: ""; width: 7px; height: 7px; border-radius: 50%;
          background: ${paused ? '#a6ada5' : palette.signal};
          box-shadow: 0 0 0 3px ${paused ? 'rgba(130,143,132,.12)' : 'rgba(203,99,72,.13)'};
          transition: background-color 180ms ease;
        }
        .ts-section { padding-top: 17px; margin-top: 16px; border-top: 1px solid ${palette.line}; }
        .ts-section-head { display: flex; align-items: center; gap: 9px; margin-bottom: 13px; }
        .ts-index {
          color: ${palette.signal}; font: 10px ui-monospace, SFMono-Regular, Menlo, monospace;
          letter-spacing: .08em;
        }
        .ts-section h2 {
          margin: 0; color: ${palette.ink}; font-size: 12px; font-weight: 750;
          letter-spacing: .08em; text-transform: uppercase;
        }
        .ts-section-content { display: grid; gap: 14px; }
        .ts-control { min-width: 0; }
        .ts-range-heading { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
        .ts-label { display: block; color: #455650; font-size: 12px; font-weight: 650; }
        .ts-value {
          color: ${palette.accent}; font: 11px ui-monospace, SFMono-Regular, Menlo, monospace;
          font-variant-numeric: tabular-nums;
        }
        .ts-hint { display: block; margin-top: 3px; color: ${palette.muted}; font-size: 10px; line-height: 1.45; }
        .ts-range {
          display: block; width: 100%; height: 28px; margin: 5px 0 0;
          accent-color: ${palette.accent}; cursor: pointer; touch-action: pan-y;
        }
        .ts-select {
          ${Object.entries(fieldStyle).map(([key, value]) => `${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}:${typeof value === 'number' ? `${value}px` : value}`).join(';')}
          appearance: auto; font-family: inherit;
        }
        .ts-toggle-row {
          min-height: 48px; display: flex; align-items: center; justify-content: space-between;
          gap: 12px; cursor: pointer; padding: 1px 0;
        }
        .ts-toggle-copy { min-width: 0; }
        .ts-switch {
          appearance: none; position: relative; flex: 0 0 auto; width: 42px; height: 25px;
          margin: 0; border-radius: 999px; border: 1px solid #c6d1c8;
          background: #dce3da; cursor: pointer; transition: background-color 160ms ease, border-color 160ms ease;
        }
        .ts-switch::after {
          content: ""; position: absolute; top: 3px; left: 3px; width: 17px; height: 17px;
          border-radius: 50%; background: #fffdf8; box-shadow: 0 1px 3px rgba(31,50,43,.2);
          transition: transform 160ms ease;
        }
        .ts-switch:checked { background: ${palette.accent}; border-color: ${palette.accent}; }
        .ts-switch:checked::after { transform: translateX(17px); }
        .ts-grid-two { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 10px; }
        .ts-grid-three { display: grid; grid-template-columns: repeat(3, minmax(0,1fr)); gap: 9px; }
        .ts-color-control { display: grid; gap: 7px; }
        .ts-color-input {
          width: 100%; height: 42px; padding: 4px; background: ${palette.panel};
          border: 1px solid ${palette.line}; border-radius: 9px; cursor: pointer;
        }
        .ts-color-name { color: ${palette.muted}; font-size: 10px; }
        .ts-note {
          padding: 10px 11px; border-left: 2px solid #a9cbbb; border-radius: 0 8px 8px 0;
          background: rgba(255,255,255,.45); color: ${palette.muted}; font-size: 10px; line-height: 1.5;
        }
        @media (max-width: 520px) {
          .toroidal-controls { width: 100%; height: 100%; max-height: 100%; border-radius: 14px; padding: 15px; }
          .ts-title { font-size: 21px; }
        }
        @media (prefers-reduced-motion: reduce) {
          .toroidal-controls *, .toroidal-controls *::before, .toroidal-controls *::after {
            transition-duration: .01ms !important;
          }
        }
      `}</style>

      <header className="ts-top">
        <div>
          <div className="ts-kicker">{geometryMode === 'surface' ? 'Surface instrument' : 'Solid instrument'} · Graham Bell</div>
          <h1 className="ts-title">Graham Bell</h1>
        </div>
        <div className="ts-mark" aria-hidden="true" />
      </header>

      <div className="ts-actions">
        <span className="ts-status" aria-live="polite">{paused ? 'PAUSED' : 'ANIMATING'}</span>
        <button
          className="ts-button"
          type="button"
          aria-pressed={paused}
          onClick={() => onPausedChange(!paused)}
        >
          {paused ? 'Resume' : 'Pause'}
        </button>
        <button className="ts-button ts-button-reset" type="button" onClick={onReset}>Reset</button>
      </div>

      {props.theaterRoomControls}

      <Section index="01" title="Geometry">
        {props.sdfWorkshopTrigger}
        <div>
          <span className="ts-label">Geometry family</span>
          <div className="ts-grid-two" role="group" aria-label="Geometry family">
            <button
              className="ts-button"
              type="button"
              data-testid="geometry-mode-surface"
              aria-pressed={geometryMode === 'surface'}
              onClick={() => onGeometryModeChange('surface')}
            >
              Parametric surface
            </button>
            <button
              className="ts-button"
              type="button"
              data-testid="geometry-mode-polyhedron"
              aria-pressed={geometryMode === 'polyhedron'}
              onClick={() => onGeometryModeChange('polyhedron')}
            >
              Polyhedron
            </button>
          </div>
        </div>
        {geometryMode === 'surface' ? (
          <div>
            <label className="ts-label" htmlFor="ts-surface">Surface</label>
            <select
              id="ts-surface"
              className="ts-select"
              style={fieldStyle}
              value={surface}
              onChange={(event) => onSurfaceChange(event.currentTarget.value as Surface)}
            >
              <option value="dini">Dini surface</option>
              <option value="pseudosphere">Pseudosphere</option>
              <option value="klein">Klein bottle</option>
            </select>
          </div>
        ) : (
          <PolyhedronControls
            recipe={polyhedronRecipe}
            onRecipeChange={onPolyhedronRecipeChange}
            onOperationPreview={onOperationPreview}
            onOperationApply={onOperationApply}
            faceCounts={polyhedronFaceCounts}
            canUndo={props.canUndoStudio}
            canRedo={props.canRedoStudio}
            onUndo={props.onUndoStudio}
            onRedo={props.onRedoStudio}
            summary={polyhedronSummary}
            loading={polyhedronLoading}
            error={polyhedronError}
            physicsActive={physicsActive}
            physicsLoading={physicsLoading}
            physicsError={physicsError}
            onPhysicsToggle={onPhysicsToggle}
            onPhysicsReset={onPhysicsReset}
            tilingEnabled={tilingEnabled}
            onTilingEnabledChange={onTilingEnabledChange}
            tilingLayers={tilingLayers}
            onTilingLayersChange={onTilingLayersChange}
            objectPickerDisabled={props.objectPickerDisabled}
            objectPickerOpenRequest={props.objectPickerOpenRequest}
            onStageObjectSet={props.onStageObjectSet}
          />
        )}
        {geometryMode === 'polyhedron' && props.packingControls}
        {props.cubeFspControlSlot && (
          <div
            id="cube-fsp-control-slot"
            className="cube-fsp-control-slot"
            aria-label="Cube fuzzy shape packing controls"
          />
        )}
        <RangeControl
          id="ts-zoom"
          label="Zoom"
          value={zoomSliderPosition}
          min={0}
          max={100}
          step={1}
          onChange={position => onZoomChange(0.25 * Math.pow(64 / 0.25, position / 100))}
          displayValue={`${zoom.toFixed(2)}×`}
          hint="Pinch to 64×; use Fit view to return"
        />
        <RangeControl
          id="ts-model-opacity"
          label="Model opacity"
          value={modelOpacity}
          min={0}
          max={100}
          step={1}
          onChange={onModelOpacityChange}
          suffix="%"
          hint="Applies to the surface and mesh together"
        />
        <div className="ts-hint">During the bounce test, all three scales update the Rapier collider too.</div>
        <div className="ts-grid-two">
          <RangeControl
            id="ts-stretch-x"
            label="Stretch X"
            value={stretchX}
            min={0.25}
            max={3}
            step={0.01}
            onChange={onStretchXChange}
            suffix="×"
          />
          <RangeControl
            id="ts-stretch-y"
            label="Stretch Y"
            value={stretchY}
            min={0.25}
            max={3}
            step={0.01}
            onChange={onStretchYChange}
            suffix="×"
          />
        </div>
        <RangeControl
          id="ts-stretch-z"
          label="Stretch Z"
          value={stretchZ}
          min={0.25}
          max={3}
          step={0.01}
          onChange={onStretchZChange}
          suffix="×"
        />
      </Section>

      {geometryMode === 'surface' && <Section index="02" title="Parameter domain">
        <RangeControl id="ts-pitch" label="Pitch" value={pitch} min={0.05} max={2} step={0.01} onChange={onPitchChange} hint="Helix rise per revolution" />
        <RangeControl id="ts-revolutions" label="Revolutions" value={revolutions} min={0.25} max={8} step={0.05} onChange={onRevolutionsChange} />
        <div className="ts-grid-two">
          <RangeControl
            id="ts-v-min"
            label="v minimum"
            value={vMin}
            min={surface === 'dini' ? 0.025 : 0}
            max={surface === 'dini' ? 1.5 : surface === 'pseudosphere' ? 3.4 : Math.PI * 2 - 0.1}
            step={0.01}
            onChange={onVMinChange}
          />
          <RangeControl
            id="ts-v-max"
            label="v maximum"
            value={vMax}
            min={surface === 'dini' ? 0.125 : 0.1}
            max={surface === 'dini' ? Math.PI - 0.025 : surface === 'pseudosphere' ? 7 : Math.PI * 2}
            step={0.01}
            onChange={onVMaxChange}
          />
        </div>
      </Section>}

      <Section index={geometryMode === 'surface' ? '03' : '02'} title="Camera & orientation">
        <RangeControl
          id="ts-projection"
          label={`Projection · ${projectionName}`}
          value={projection}
          min={0}
          max={4}
          step={0.01}
          onChange={onProjectionChange}
          hint="Orthographic → narrow → perspective → wide → fisheye"
        />
        <RangeControl
          id="ts-camera-travel"
          label="Camera travel"
          value={cameraTravel}
          min={-100}
          max={100}
          step={1}
          onChange={onCameraTravelChange}
          suffix="%"
        />
        <RangeControl
          id="ts-telephoto-optical"
          label="Optical · wide to telephoto"
          value={telephotoOptical}
          min={-12}
          max={12}
          step={0.1}
          onChange={onTelephotoOpticalChange}
          hint="Changes lens angle; combine with camera travel for stronger compression"
        />
        <button className="ts-button" type="button" onClick={onIsometricView}>Isometric view</button>
        <RangeControl id="ts-rotation-x" label="Rotation X" value={rotationX} min={-180} max={180} step={1} onChange={onRotationXChange} suffix="°" />
        <RangeControl id="ts-rotation-y" label="Rotation Y" value={rotationY} min={-180} max={180} step={1} onChange={onRotationYChange} suffix="°" />
        <RangeControl id="ts-rotation-z" label="Rotation Z" value={rotationZ} min={-180} max={180} step={1} onChange={onRotationZChange} suffix="°" />
      </Section>

      <Section index={geometryMode === 'surface' ? '04' : '03'} title="Motion & detail">
        <Toggle
          id="ts-wiggle"
          label={geometryMode === 'surface' ? 'Surface wiggle' : 'Geometry wiggle'}
          checked={wiggle}
          onChange={onWiggleChange}
          detail={geometryMode === 'surface' ? 'Modulate the surface over time' : 'Subtly deform the solid vertices over time'}
        />
        {wiggle && (
          <>
            <RangeControl id="ts-wiggle-amount" label="Wiggle amount" value={wiggleAmount} min={0} max={2} step={0.01} onChange={onWiggleAmountChange} />
            <RangeControl id="ts-wiggle-speed" label="Wiggle speed" value={wiggleSpeed} min={0.05} max={3} step={0.01} onChange={onWiggleSpeedChange} suffix="×" />
          </>
        )}
        {geometryMode === 'surface' && (
          <>
            <RangeControl id="ts-resolution" label="Mesh resolution" value={resolution} min={24} max={96} step={1} onChange={onResolutionChange} hint="Higher values add geometric detail" />
            <RangeControl
              id="ts-mesh-line-quality"
              label="Mesh line resolution"
              value={meshLineQuality}
              min={1}
              max={4}
              step={1}
              onChange={onMeshLineQualityChange}
              hint="Higher settings smooth the existing grid curves without adding grid lines or changing surface resolution"
            />
          </>
        )}
        {geometryMode === 'surface' && <div className="ts-grid-two">
          <RangeControl id="ts-branch-depth" label="Branch depth" value={branchDepth} min={0} max={3} step={1} onChange={onBranchDepthChange} />
          <RangeControl id="ts-branch-count" label="Branches per patch" value={branchCount} min={0} max={4} step={1} onChange={onBranchCountChange} />
          <Toggle
            id="ts-branch-joins"
            label="Smooth branch joins"
            checked={branchJoins}
            onChange={onBranchJoinsChange}
            detail="Add rounded collars where recursive patches meet"
          />
          {branchJoins && (
            <RangeControl
              id="ts-branch-join-strength"
              label="Join size"
              value={branchJoinStrength}
              min={0}
              max={100}
              step={1}
              onChange={onBranchJoinStrengthChange}
              suffix="%"
            />
          )}
        </div>}
      </Section>

      <Section index={geometryMode === 'surface' ? '05' : '04'} title="Lighting & atmosphere">
        <RangeControl
          id="ts-ambient-intensity"
          label="Ambient light"
          value={ambientIntensity}
          min={0}
          max={3}
          step={0.05}
          onChange={onAmbientIntensityChange}
        />
        <RangeControl
          id="ts-key-intensity"
          label="Key light"
          value={keyIntensity}
          min={0}
          max={5}
          step={0.05}
          onChange={onKeyIntensityChange}
        />
        <RangeControl
          id="ts-fill-intensity"
          label="Fill light"
          value={fillIntensity}
          min={0}
          max={5}
          step={0.05}
          onChange={onFillIntensityChange}
        />
        <div className="ts-grid-two">
          <label className="ts-color-control">
            <span className="ts-color-name">Key light color</span>
            <input className="ts-color-input" type="color" aria-label="Key light color" value={keyColor} onChange={(event) => onKeyColorChange(event.currentTarget.value)} />
          </label>
          <label className="ts-color-control">
            <span className="ts-color-name">Fill light color</span>
            <input className="ts-color-input" type="color" aria-label="Fill light color" value={fillColor} onChange={(event) => onFillColorChange(event.currentTarget.value)} />
          </label>
        </div>
        <RangeControl
          id="ts-key-azimuth"
          label="Key light direction"
          value={keyAzimuth}
          min={0}
          max={360}
          step={1}
          onChange={onKeyAzimuthChange}
          suffix="°"
        />
        <RangeControl
          id="ts-key-elevation"
          label="Key light height"
          value={keyElevation}
          min={-80}
          max={80}
          step={1}
          onChange={onKeyElevationChange}
          suffix="°"
        />
        <Toggle
          id="ts-shadows-enabled"
          label="Cast soft shadows"
          checked={shadowsEnabled}
          onChange={onShadowsEnabledChange}
          detail="Lets the surface cast and receive shadows as well as the background catcher"
        />
        {shadowsEnabled && (
          <>
            <RangeControl
              id="ts-shadow-strength"
              label="Surface shadow contrast"
              value={shadowStrength}
              min={0}
              max={100}
              step={1}
              onChange={onShadowStrengthChange}
              suffix="%"
              hint="Controls how strongly the surface’s shadows darken it"
            />
            <div className="ts-grid-two">
              <RangeControl
                id="ts-shadow-opacity"
                label="Background shadow strength"
                value={shadowOpacity}
                min={0}
                max={100}
                step={1}
                onChange={onShadowOpacityChange}
                suffix="%"
              />
              <RangeControl
                id="ts-shadow-softness"
                label="Shadow softness"
                value={shadowSoftness}
                min={0}
                max={100}
                step={1}
                onChange={onShadowSoftnessChange}
              />
            </div>
            <div className="ts-note">Softness approximates a hard, point-like light through to a broad, fuzzy source. Key light intensity controls brightness separately.</div>
          </>
        )}
        <div className="ts-note">The studio reflection is procedural and intentionally abstract.</div>
        <button
          className="ts-button"
          type="button"
          aria-pressed={chromeEnabled}
          onClick={onChromeToggle}
        >
          {chromeEnabled ? 'Chrome look · On' : 'Chrome look · Off'}
        </button>
        <div className="ts-note">
          Toggle the reflective silver finish. Turning it off returns to solid color and restores the previous roughness and reflection settings.
        </div>
        <RangeControl
          id="ts-surface-roughness"
          label="Surface roughness"
          value={surfaceRoughness}
          min={2}
          max={100}
          step={1}
          onChange={onSurfaceRoughnessChange}
          suffix="%"
        />
        <div className="ts-grid-two">
          <RangeControl
            id="ts-surface-metalness"
            label="Metalness"
            value={surfaceMetalness}
            min={0}
            max={100}
            step={1}
            onChange={onSurfaceMetalnessChange}
            suffix="%"
          />
          <RangeControl
            id="ts-reflection-strength"
            label="Reflection"
            value={reflectionStrength}
            min={0}
            max={100}
            step={1}
            onChange={onReflectionStrengthChange}
            suffix="%"
          />
        </div>
        <Toggle
          id="ts-fog-enabled"
          label="Atmospheric fog"
          checked={fogEnabled}
          onChange={onFogEnabledChange}
          detail="Fade the surface and mesh lines into a colored haze by depth"
        />
        {fogEnabled && (
          <>
            <label className="ts-color-control">
              <span className="ts-color-name">Fog color</span>
              <input className="ts-color-input" type="color" aria-label="Atmospheric fog color" value={fogColor} onChange={(event) => onFogColorChange(event.currentTarget.value)} />
            </label>
            <RangeControl
              id="ts-fog-density"
              label="Fog density"
              value={fogDensity}
              min={0}
              max={0.4}
              step={0.005}
              onChange={onFogDensityChange}
            />
            <RangeControl
              id="ts-fog-start-depth"
              label="Fog starts at depth"
              value={fogStartPercent}
              min={0}
              max={99}
              step={1}
              onChange={onFogStartPercentChange}
              suffix="%"
              hint="Position within the shared visible depth range"
            />
            <RangeControl
              id="ts-fog-end-depth"
              label="Fog reaches full depth"
              value={fogEndPercent}
              min={1}
              max={100}
              step={1}
              onChange={onFogEndPercentChange}
              suffix="%"
              hint="Independent of the blur and opacity depth controls"
            />
          </>
        )}
      </Section>

      <Section index={geometryMode === 'surface' ? '06' : '05'} title="Depth of field">
        <Toggle
          id="ts-depth-of-field"
          label="Depth-of-field blur"
          checked={depthOfField}
          onChange={onDepthOfFieldChange}
          detail="The surface and mesh lines blur by depth; keep one plane sharp"
        />
        {depthOfField && (
          <>
            <RangeControl
              id="ts-focus-position"
              label="Focus plane · near to far"
              value={focusPosition}
              min={0}
              max={100}
              step={1}
              onChange={onFocusPositionChange}
              suffix="%"
              hint="0% focuses the nearest visible depth; 100% focuses the farthest"
            />
            <RangeControl
              id="ts-focus-band"
              label="Sharp-zone width"
              value={focusBand}
              min={0.08}
              max={4}
              step={0.02}
              onChange={onFocusBandChange}
              suffix=" units"
              hint="Narrower gives a more extreme macro-photo look"
            />
            <RangeControl
              id="ts-blur-strength"
              label="Blur strength"
              value={blurStrength}
              min={0}
              max={400}
              step={2}
              onChange={onBlurStrengthChange}
              suffix="%"
            />
            {displayMode === 'mesh' && (
              <RangeControl
                id="ts-blur-tone"
                label="Blur tone · darken ↔ brighten"
                value={blurTone}
                min={-100}
                max={100}
                step={1}
                onChange={onBlurToneChange}
                suffix="%"
                hint="−100 darkens blurred mesh lines · 0 neutral · +100 brightens them. The background is unchanged."
              />
            )}
            {displayMode !== 'surface' && (
              <RangeControl
                id="ts-mesh-brightness"
                label="Mesh brightness"
                value={meshBrightness}
                min={100}
                max={400}
                step={5}
                onChange={onMeshBrightnessChange}
                suffix="%"
                hint="Boost the wireframe light before depth blur"
              />
            )}
            <div className="ts-note">The preview keeps its display resolution for blur; strong effects may update less often to stay responsive. Export remains full resolution.</div>
          </>
        )}
      </Section>

      <Section index={geometryMode === 'surface' ? '07' : '06'} title="Depth appearance">
        <Toggle
          id="ts-depth-opacity-enabled"
          label="Near-to-far opacity"
          checked={depthOpacityEnabled}
          onChange={onDepthOpacityEnabledChange}
          detail="Near parts become see-through; farther parts stay more solid"
        />
        {depthOpacityEnabled && (
          <div className="ts-grid-two">
            <RangeControl
              id="ts-near-opacity"
              label="Nearest opacity"
              value={nearOpacity}
              min={0}
              max={100}
              step={1}
              onChange={onNearOpacityChange}
              suffix="%"
            />
            <RangeControl
              id="ts-far-opacity"
              label="Farthest opacity"
              value={farOpacity}
              min={0}
              max={100}
              step={1}
              onChange={onFarOpacityChange}
              suffix="%"
            />
          </div>
        )}
        <Toggle
          id="ts-depth-tint-enabled"
          label="Tint by depth"
          checked={depthTintEnabled}
          onChange={onDepthTintEnabledChange}
          detail="Blend between a near tint and a far tint"
        />
        {depthTintEnabled && (
          <>
            <div className="ts-grid-two">
              <label className="ts-color-control">
                <span className="ts-color-name">Near tint</span>
                <input
                  className="ts-color-input"
                  type="color"
                  aria-label="Near depth tint"
                  value={nearTintColor}
                  onChange={(event) => onNearTintColorChange(event.currentTarget.value)}
                />
              </label>
              <label className="ts-color-control">
                <span className="ts-color-name">Far tint</span>
                <input
                  className="ts-color-input"
                  type="color"
                  aria-label="Far depth tint"
                  value={farTintColor}
                  onChange={(event) => onFarTintColorChange(event.currentTarget.value)}
                />
              </label>
            </div>
            <RangeControl
              id="ts-depth-tint-strength"
              label="Tint amount"
              value={depthTintStrength}
              min={0}
              max={100}
              step={1}
              onChange={onDepthTintStrengthChange}
              suffix="%"
            />
          </>
        )}
        <div className="ts-note">The depth ramp follows the camera view and applies to both the surface and mesh. Model opacity remains the overall control.</div>
      </Section>

      <Section index={geometryMode === 'surface' ? '08' : '07'} title="Tile & material">
        <div>
          <span className="ts-label">Tile proportion</span>
          <div className="ts-grid-two" role="group" aria-label="Tile proportion">
            <button className="ts-button" type="button" aria-pressed={tileShape === 'square'} onClick={() => onTileShapeChange('square')} disabled={cubeFspActive}>Square</button>
            <button className="ts-button" type="button" aria-pressed={tileShape === 'hdtv'} onClick={() => onTileShapeChange('hdtv')} disabled={cubeFspActive}>HDTV · 16:9</button>
          </div>
          {cubeFspActive && <div className="ts-note">Cube packing currently searches a square boundary. HDTV packing is reserved for a later rectangular-search phase.</div>}
        </div>
        <div>
          <label className="ts-label" htmlFor="ts-material">Surface material</label>
          <select
            id="ts-material"
            className="ts-select"
            style={fieldStyle}
            value={material}
            onChange={(event) => onMaterialChange(event.currentTarget.value as Material)}
          >
            <option value="checker">Checkerboard</option>
            <option value="image">Image texture</option>
            <option value="solid">Solid color</option>
          </select>
        </div>
        {material === 'solid' ? (
          <label className="ts-color-control">
            <span className="ts-color-name">Surface color</span>
            <input
              className="ts-color-input"
              type="color"
              aria-label="Solid surface color"
              value={solidColor}
              onChange={(event) => onSolidColorChange(event.currentTarget.value)}
            />
          </label>
        ) : material === 'checker' ? (
          <>
            <RangeControl id="ts-checker-size" label="Checker size" value={checkerSize} min={1} max={64} step={1} onChange={onCheckerSizeChange} />
            <div className="ts-grid-two">
              <label className="ts-color-control">
                <span className="ts-color-name">Light tone</span>
                <input className="ts-color-input" type="color" aria-label="Checker light color" value={checkerLight} onChange={(event) => onCheckerLightChange(event.currentTarget.value)} />
              </label>
              <label className="ts-color-control">
                <span className="ts-color-name">Dark tone</span>
                <input className="ts-color-input" type="color" aria-label="Checker dark color" value={checkerDark} onChange={(event) => onCheckerDarkChange(event.currentTarget.value)} />
              </label>
            </div>
          </>
        ) : (
          <>
            <div className="ts-actions" style={{ paddingTop: 0 }}>
              <button className="ts-button" type="button" onClick={onUploadTexture}>Upload texture</button>
              <button className="ts-button" type="button" onClick={onClearTexture} disabled={!hasTexture}>Clear</button>
            </div>
            <div className="ts-hint">Images stretch to fill the selected Square or HDTV tile without cropping. On iPad, choose from Photos or Files.</div>
            <div className="ts-note" role="status">{hasTexture ? 'Texture ready for projection.' : 'No image loaded. Upload an image to begin.'}</div>
            <RangeControl id="ts-texture-repeat" label="Texture repeat" value={textureRepeat} min={0.25} max={16} step={0.05} onChange={onTextureRepeatChange} suffix="×" />
            <RangeControl id="ts-texture-scale" label="Texture scale" value={textureScale} min={0.1} max={4} step={0.01} onChange={onTextureScaleChange} suffix="×" />
          </>
        )}
      </Section>

      <Section index={geometryMode === 'surface' ? '09' : '08'} title="Seam & export">
        <Toggle id="ts-wrap" label="Toroidal wrap" checked={toroidalWrap} onChange={onToroidalWrapChange} detail="Connect opposite tile edges" />
        <Toggle id="ts-overlap" label="Overlap seam" checked={overlap} onChange={onOverlapChange} detail="Blend geometry across the boundary" />
        {overlap && (
          <RangeControl id="ts-overlap-amount" label="Overlap amount" value={overlapAmount} min={0} max={1} step={0.01} onChange={onOverlapAmountChange} suffix="×" />
        )}
        <div className="ts-note">The preview remains in the parent canvas. Export uses the current surface and projection settings.</div>
        <button className="ts-button ts-button-export" type="button" onClick={onExport}>
          {geometryMode === 'polyhedron' && netView ? 'Export flat net JPEG' : 'Export seamless artwork'}
        </button>
      </Section>
    </aside>
  );
}
