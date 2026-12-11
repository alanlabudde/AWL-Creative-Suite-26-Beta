import { useEffect, useRef, useState, type SyntheticEvent } from "react";
import type { TrailOptions, TrailMode, TrailColorMode, TrailWidthMode } from "./field-trails";
import type { BodyConnector, ConnectorMode, ConnectorEdit } from "./body-connectors";
import {
  BODY_SHAPE_CATEGORIES,
  BODY_SHAPE_OPTIONS,
  getBodyShapePolygon,
  type BodyKind,
} from "./body-shape-catalog";
import {
  bezierShapeSelection,
  buildCurveOutline,
  getCurveGeometry,
  DEFAULT_SWISS_CROSS_CURVE,
  getBezierShapeVariant,
  getBezierSourceOutline,
  registerBezierShapeVariants,
  type BodySelection,
  type ShapeCurveSettings,
} from "./body-shape-curves";
import {
  loadBrowserSavedCurveShapes,
  mergeSavedCurveShapes,
  parseSavedCurveShapes,
  storeBrowserSavedCurveShapes,
  type SavedCurveShape,
} from "./saved-curve-shapes";
export type { BodyKind } from "./body-shape-catalog";

export type ObjectColorMode = "shape" | "palette";
export type ShapeColorMode = "manual" | "auto-monochrome" | "auto-palette";
export type ObjectColorPreset = "vivid-primary" | "electric-cmy" | "rainbow" | "tibetan-tapestry" | "organic" | "monochromatic" | "custom";
export type CollisionFillMode = "darker" | "complementary" | "tertiary" | "custom";
export type DecorativeInnerFillMode = "complementary-light" | "complementary-dark" | "tertiary-light";

export const OBJECT_COLOR_PRESETS: Record<Exclude<ObjectColorPreset, "custom" | "monochromatic">, { label: string; colors: string[] }> = {
  "vivid-primary": { label: "Vivid primary", colors: ["#ff1744", "#ffea00", "#2979ff"] },
  "electric-cmy": { label: "Electric CMY", colors: ["#ff00b8", "#00e5ff", "#fff000", "#7c4dff"] },
  rainbow: { label: "Rainbow", colors: ["#ff1744", "#ff9100", "#ffea00", "#00c853", "#00b0ff", "#651fff"] },
  "tibetan-tapestry": { label: "Tibetan tapestry", colors: ["#8c1d2c", "#d9a441", "#1b7c78", "#263e73", "#d75b36", "#f0d78c", "#485e91", "#c78546"] },
  organic: { label: "Organic", colors: ["#183a2e", "#426b4b", "#94a964", "#d7b867", "#b77d4b", "#744f35", "#b76e5c", "#6f8390"] },
};

function hexToRgb(hex: string) {
  const match = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(hex);
  return match ? match.slice(1).map(value => parseInt(value, 16)) : [128, 128, 128];
}
function rgbToHex(rgb: number[]) {
  return `#${rgb.map(value => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, "0")).join("")}`;
}
function interpolatePalette(stops: string[], count: number) {
  const size = Math.max(3, Math.min(16, Math.round(count)));
  return samplePalette(stops, size);
}
function samplePalette(stops: string[], count: number) {
  const size = Math.max(1, Math.round(count));
  if (stops.length <= 1) return Array.from({ length: size }, () => stops[0] ?? "#808080");
  return Array.from({ length: size }, (_, index) => {
    const position = size === 1 ? 0 : index / (size - 1) * (stops.length - 1);
    const left = Math.floor(position), fraction = position - left;
    const a = hexToRgb(stops[left]), b = hexToRgb(stops[Math.min(left + 1, stops.length - 1)]);
    return rgbToHex(a.map((value, channel) => value + (b[channel] - value) * fraction));
  });
}
function monochromePalette(baseColor: string, count: number) {
  const [r, g, b] = hexToRgb(baseColor).map(value => value / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min;
  let hue = 0;
  if (delta) {
    if (max === r) hue = ((g - b) / delta) % 6;
    else if (max === g) hue = (b - r) / delta + 2;
    else hue = (r - g) / delta + 4;
    hue *= 60;
    if (hue < 0) hue += 360;
  }
  const saturation = delta === 0 ? .45 : delta / (1 - Math.abs(2 * ((max + min) / 2) - 1));
  const size = Math.max(1, Math.round(count));
  return Array.from({ length: size }, (_, index) => {
    const lightness = size === 1 ? .5 : .16 + index / (size - 1) * .7;
    const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
    const section = hue / 60;
    const x = chroma * (1 - Math.abs(section % 2 - 1));
    let rgb: number[];
    if (section < 1) rgb = [chroma, x, 0];
    else if (section < 2) rgb = [x, chroma, 0];
    else if (section < 3) rgb = [0, chroma, x];
    else if (section < 4) rgb = [0, x, chroma];
    else if (section < 5) rgb = [x, 0, chroma];
    else rgb = [chroma, 0, x];
    const offset = lightness - chroma / 2;
    return rgbToHex(rgb.map(value => (value + offset) * 255));
  });
}
export function buildObjectPalette(preset: ObjectColorPreset, count: number, baseColor: string, customColors: string[] = []) {
  if (preset === "custom") return interpolatePalette(customColors, count);
  if (preset === "monochromatic") return monochromePalette(baseColor, count);
  return interpolatePalette(OBJECT_COLOR_PRESETS[preset].colors, count);
}

export function buildShapeTypeColors(
  mode: Exclude<ShapeColorMode, "manual">,
  preset: ObjectColorPreset,
  baseColor: string,
  kinds: readonly BodyKind[],
  customColors: string[] = [],
): Record<BodyKind, string> {
  const stops = preset === "custom"
    ? customColors
    : preset === "monochromatic"
      ? monochromePalette(baseColor, 16)
      : OBJECT_COLOR_PRESETS[preset].colors;
  const colors = mode === "auto-monochrome"
    ? monochromePalette(baseColor, kinds.length)
    : samplePalette(stops, kinds.length);
  return Object.fromEntries(kinds.map((kind, index) => [kind, colors[index] ?? baseColor])) as Record<BodyKind, string>;
}

export const DEFAULT_SHAPE_COLORS = Object.fromEntries(
  BODY_SHAPE_OPTIONS.map(({ value }) => [value, "#f2cc76"]),
) as Record<BodyKind, string>;

export type ObjectRandomizationOptions = {
  kinds: BodySelection[];
  varySize: boolean;
  minimumSizePercent: number;
  maximumSizePercent: number;
  reduceCountToFit: boolean;
};
export type BodyRandomizationState = {
  randomizeShapes: boolean;
  allowedKinds: BodySelection[];
  varyRandomSizes: boolean;
  minimumSizePercent: number;
  maximumSizePercent: number;
  reduceCountToFit: boolean;
};
export const DEFAULT_BODY_RANDOMIZATION: BodyRandomizationState = {
  randomizeShapes: false, allowedKinds: ["circle"], varyRandomSizes: false,
  minimumSizePercent: 50, maximumSizePercent: 100, reduceCountToFit: true,
};

function shapePreviewPoints(kind: BodyKind) {
  const custom = getBodyShapePolygon(kind);
  if (custom) return custom;
  if (kind === "circle" || kind === "ellipse" || kind === "capsule") {
    return Array.from({ length: 20 }, (_, index) => {
      const angle = (Math.PI * 2 * index) / 20;
      return { x: Math.cos(angle), y: Math.sin(angle) * (kind === "ellipse" ? 0.62 : 0.86) };
    });
  }
  if (kind === "box" || kind === "square" || kind === "chamfer") {
    return [{ x: -1, y: -0.7 }, { x: 1, y: -0.7 }, { x: 1, y: 0.7 }, { x: -1, y: 0.7 }];
  }
  if (kind === "triangle" || kind === "pentagon" || kind === "hexagon" || kind === "octagon" || kind === "polygon") {
    const count = kind === "triangle" ? 3 : kind === "pentagon" ? 5 : kind === "hexagon" ? 6 : kind === "octagon" ? 8 : 7;
    return Array.from({ length: count }, (_, index) => ({
      x: Math.cos(-Math.PI / 2 + index * Math.PI * 2 / count),
      y: Math.sin(-Math.PI / 2 + index * Math.PI * 2 / count),
    }));
  }
  if (kind === "star" || kind === "star6") {
    const tips = kind === "star6" ? 6 : 5;
    return Array.from({ length: tips * 2 }, (_, index) => {
      const angle = -Math.PI / 2 + index * Math.PI / tips;
      const radius = index % 2 ? 0.42 : 1;
      return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
    });
  }
  const outlines: Partial<Record<BodyKind, { x: number; y: number }[]>> = {
    trapezoid: [{ x: -1, y: -0.7 }, { x: 1, y: -0.7 }, { x: 0.65, y: 0.7 }, { x: -0.65, y: 0.7 }],
    arrow: [{ x: -1, y: -0.35 }, { x: 0, y: -0.35 }, { x: 0, y: -0.8 }, { x: 1, y: 0 }, { x: 0, y: 0.8 }, { x: 0, y: 0.35 }, { x: -1, y: 0.35 }],
    chevron: [{ x: -1, y: -0.8 }, { x: -0.25, y: -0.8 }, { x: 1, y: 0 }, { x: -0.25, y: 0.8 }, { x: -1, y: 0.8 }, { x: 0.25, y: 0 }],
    concave: [{ x: -1, y: -0.8 }, { x: 1, y: -0.8 }, { x: 1, y: -0.1 }, { x: -0.25, y: -0.1 }, { x: -0.25, y: 0.8 }, { x: -1, y: 0.8 }],
    ushape: [{ x: -1, y: -0.8 }, { x: -0.45, y: -0.8 }, { x: -0.45, y: 0.35 }, { x: 0.45, y: 0.35 }, { x: 0.45, y: -0.8 }, { x: 1, y: -0.8 }, { x: 1, y: 0.8 }, { x: -1, y: 0.8 }],
  };
  return outlines[kind] ?? [{ x: -1, y: -0.5 }, { x: 1, y: -0.5 }, { x: 1, y: 0.5 }, { x: -1, y: 0.5 }];
}

function ShapePreview({ kind }: { kind: BodySelection }) {
  const variant = getBezierShapeVariant(kind);
  const points = variant
    ? buildCurveOutline(variant.kind, variant.curve.sourceOutline ?? getBezierSourceOutline(variant.kind), variant.curve)
    : shapePreviewPoints(kind as BodyKind);
  const minX = Math.min(...points.map(point => point.x));
  const maxX = Math.max(...points.map(point => point.x));
  const minY = Math.min(...points.map(point => point.y));
  const maxY = Math.max(...points.map(point => point.y));
  const scale = Math.min(28 / Math.max(0.001, maxX - minX), 28 / Math.max(0.001, maxY - minY));
  const polygon = points.map(point =>
    `${16 + (point.x - (minX + maxX) / 2) * scale},${16 + (point.y - (minY + maxY) / 2) * scale}`,
  ).join(" ");
  return <svg className="tbc-shape-preview" viewBox="0 0 32 32" aria-hidden="true"><polygon points={polygon} /></svg>;
}

export type PhysicsSettings = {
  running: boolean;
  lockField: boolean;
  packingMode: PackingMode;
  rotationConstraints: RotationConstraint[];
  fieldStrength: number;
  mutualGravityEnabled: boolean;
  mutualGravityStrength: number;
  universalObjectGravity: number;
  respectIndividualGravity: boolean;
  repellersAttractEachOther: boolean;
  attractorsEnabled: boolean;
  repellersEnabled: boolean;
  rocketThrust: number;
  bounce: number;
  friction: number;
  airDrag: number;
  density: number;
  size: number;
  sizeScale: number;
  weightScale: number;
  allowVisualOverlap: boolean;
  collisionFootprint: number;
  fuzzyOverlapAllowance: number;
  showCollisionOutlines: boolean;
  objectLimit: number;
  polygonSides: number;
  chamfer: number;
  color: string;
  objectColorMode: ObjectColorMode;
  shapeColors: Record<BodyKind, string>;
  shapeColorMode: ShapeColorMode;
  paletteColors: string[];
  customPaletteColors: string[];
  paletteSize: number;
  palettePreset: ObjectColorPreset;
  directionalGradient: boolean;
  fastLivePreview: boolean;
  universalColorOverride: boolean;
  universalColor: string;
  bodyOutlineWidth: number;
  bodyOutlineColor: string;
  objectOpacity: number;
  directionRandomization: number;
  connectorScale: number;
  solidConnectors: boolean;
  connectorSpringStiffness: number;
  connectorSpringDamping: number;
  showHeadingMarkers: boolean;
  headingMarkerWidth: number;
  headingMarkerColor: string;
  showCollisionFill: boolean;
  collisionFillMode: CollisionFillMode;
  collisionCustomFillColor: string;
  showDecorativeInnerFill: boolean;
  decorativeInnerSize: number;
  decorativeInnerOpacity: number;
  decorativeInnerFillMode: DecorativeInnerFillMode;
  pointerBumper: boolean;
  pointerBounce: number;
};

export type PackingMode = "old" | "fit-aware";
export type RotationConstraint =
  | "45-degree" | "90-degree" | "penrose"
  | "heat-angle-0" | "heat-angle-36" | "heat-angle-72"
  | "heat-angle-90" | "heat-angle-137" | "heat-angle-223";

export const HEAT_ADVISORY_ANGLE_OPTIONS = [
  { value: "heat-angle-0", degrees: 0, label: "0°" },
  { value: "heat-angle-36", degrees: 36, label: "36°" },
  { value: "heat-angle-72", degrees: 72, label: "72°" },
  { value: "heat-angle-90", degrees: 90, label: "90°" },
  { value: "heat-angle-137", degrees: 137, label: "137°" },
  { value: "heat-angle-223", degrees: 223, label: "223°" },
] as const;

type BodyControlsProps = {
  settings: PhysicsSettings;
  randomization: BodyRandomizationState;
  onRandomizationPatch: (patch: Partial<BodyRandomizationState>) => void;
  onPatch: (patch: Partial<PhysicsSettings>) => void;
  onDistributeRotationAngles: () => void;
  onSizeGestureEnd: (size: number) => void;
  universalKind: BodySelection;
  onUniversalKind: (kind: BodySelection) => void;
  universalKinds: BodySelection[];
  onUniversalKinds: (kinds: BodySelection[]) => void;
  onRandomizeExisting: (options: ObjectRandomizationOptions) => void;
  selectedOnly: boolean;
  onSelectedOnly: (selectedOnly: boolean) => void;
  onApplySelected: () => void;
  onConvertSelectedToBezier: () => void;
  onConvertKindToBezier: (kind: BodySelection) => void;
  onSelectedCurveSettings: (settings: ShapeCurveSettings | null) => void;
  selectedBody: {
    kind: BodyKind;
    baseColor: string;
    colorOverride: string | null;
    color: string;
    selectedColorOverride: string | null;
    sizeScalePercent: number;
    weightScalePercent: number;
    opacity: number;
    directionRandomization: number;
    outlineWidth: number;
    outlineColor: string;
    headingWidth: number;
    headingColor: string;
    showHeading: boolean;
    objectGravityPercent: number;
    curveSettings: ShapeCurveSettings | null;
  } | null;
  onSelectedOnlyColor: (color: string | null) => void;
  onSelectedBodyColor: (color: string | null) => void;
  placing: boolean;
  onPlace: () => void;
  onClear: () => void;
  onDemo: () => void;
  onStep: () => void;
  bodyCount: number;
  parkedCount?: number;
  packingStatus: string;
  onCheckPacking: () => void;
  dispersalCount: number;
  onDispersalCount: (count: number) => void;
  onDisperse: (options: ObjectRandomizationOptions) => void;
  dispersalStatus: string;
  isDispersing: boolean;
  onCancelDisperse: () => void;
  showBodies: boolean;
  onShowBodies: (show: boolean) => void;
  performanceLevel: "ready" | "good" | "slow" | "struggling";
  performanceMessage: string;
  trails: TrailOptions;
  onTrailPatch: (patch: Partial<TrailOptions>) => void;
  onClearTrails: () => void;
  connectorMode: ConnectorMode;
  onConnectorMode: (mode: ConnectorMode) => void;
  connectionArmed: boolean;
  pendingConnectionId: number | null;
  connectionStatus: string;
  onToggleConnection: () => void;
  onCancelConnection: () => void;
  selectedConnector: BodyConnector | null;
  connectedBodyCount: number;
  onEditConnector: (id: number, patch: ConnectorEdit) => void;
  onRemoveConnector: (id: number) => void;
};

type SliderProps = {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  ariaLabel: string;
  zeroSnap?: number;
  disabled?: boolean;
  onChange: (value: number) => void;
  onCommit?: (value: number) => void;
};

function Slider({ label, value, min, max, step, display, ariaLabel, zeroSnap = 0, disabled = false, onChange, onCommit }: SliderProps) {
  const commit = (event: SyntheticEvent<HTMLInputElement>) => onCommit?.(Number(event.currentTarget.value));
  return (
    <label className="tbc-slider">
      <span className="tbc-slider-heading">
        <span>{label}</span>
        <output>{display}</output>
      </span>
      <input
        type="range"
        aria-label={ariaLabel}
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onPointerUp={commit}
        onTouchEnd={commit}
        onKeyUp={commit}
        onBlur={commit}
        onChange={(event) => {
          const next = Number(event.currentTarget.value);
          onChange(zeroSnap > 0 && Math.abs(next) <= zeroSnap ? 0 : next);
        }}
        onKeyDown={(event) => {
          if (!zeroSnap) return;
          const delta = {
            ArrowRight: step, ArrowUp: step, ArrowLeft: -step, ArrowDown: -step,
            PageUp: (max - min) / 10, PageDown: -(max - min) / 10,
          }[event.key];
          if (delta === undefined && event.key !== "Home" && event.key !== "End") return;
          event.preventDefault();
          onChange(event.key === "Home" ? min : event.key === "End" ? max
            : Math.max(min, Math.min(max, value + delta!)));
        }}
      />
    </label>
  );
}

export default function BodyControls({
  settings,
  randomization,
  onRandomizationPatch,
  onPatch,
  onDistributeRotationAngles,
  onSizeGestureEnd,
  universalKind,
  onUniversalKind,
  universalKinds,
  onUniversalKinds,
  onRandomizeExisting,
  selectedOnly,
  onSelectedOnly,
  onApplySelected,
  onConvertSelectedToBezier,
  onConvertKindToBezier,
  onSelectedCurveSettings,
  selectedBody,
  onSelectedOnlyColor,
  onSelectedBodyColor,
  placing,
  onPlace,
  onClear,
  onDemo,
  onStep,
  bodyCount,
  parkedCount = 0,
  packingStatus,
  onCheckPacking,
  dispersalCount,
  onDispersalCount,
  onDisperse,
  dispersalStatus,
  isDispersing,
  onCancelDisperse,
  showBodies,
  onShowBodies,
  performanceLevel,
  performanceMessage,
  trails,
  onTrailPatch,
  onClearTrails,
  connectorMode,
  onConnectorMode,
  connectionArmed,
  pendingConnectionId,
  connectionStatus,
  onToggleConnection,
  onCancelConnection,
  selectedConnector,
  connectedBodyCount,
  onEditConnector,
  onRemoveConnector,
}: BodyControlsProps) {
  const [colorShapeKind, setColorShapeKind] = useState<BodyKind>("circle");
  const [shapePickerOpen, setShapePickerOpen] = useState(false);
  const [draftShapeKinds, setDraftShapeKinds] = useState<BodySelection[]>(universalKinds);
  const [chooseMultipleShapes, setChooseMultipleShapes] = useState(true);
  const [curvePreviewOpen, setCurvePreviewOpen] = useState(false);
  const [curveSaveName, setCurveSaveName] = useState("Rounded shape");
  const [rotationStatus, setRotationStatus] = useState("");
  const [savedCurveShapes, setSavedCurveShapes] = useState<SavedCurveShape[]>(() =>
    loadBrowserSavedCurveShapes());
  registerBezierShapeVariants(savedCurveShapes);
  const [savedCurveId, setSavedCurveId] = useState("");
  const [curveLibraryStatus, setCurveLibraryStatus] = useState("");
  const curveImportRef = useRef<HTMLInputElement>(null);
  const { varyRandomSizes, minimumSizePercent, maximumSizePercent, reduceCountToFit } = randomization;
  const activeShapeKind = selectedOnly && selectedBody ? selectedBody.kind
    : getBezierShapeVariant(universalKind)?.kind ?? universalKind;
  const autoTypeColors = (
    mode: Exclude<ShapeColorMode, "manual">,
    preset = settings.palettePreset,
    baseColor = settings.universalColor,
  ) => {
    const chosen = Array.from(new Set(universalKinds.map(selection =>
      resolveBodySelectionKind(selection))));
    const kinds = chosen.length ? chosen : [resolveBodySelectionKind(universalKind)];
    return {
      ...settings.shapeColors,
      ...buildShapeTypeColors(mode, preset, baseColor, kinds, settings.customPaletteColors),
    };
  };
  function resolveBodySelectionKind(selection: BodySelection): BodyKind {
    return getBezierShapeVariant(selection)?.kind ?? selection as BodyKind;
  }
  const chooseShapeColorMode = (shapeColorMode: ShapeColorMode) => onPatch({
    shapeColorMode,
    ...(shapeColorMode !== "manual" ? {
      shapeColors: autoTypeColors(shapeColorMode),
      universalColorOverride: false,
    } : {}),
  });
  const chosenTypeSignature = universalKinds.join("|");
  useEffect(() => {
    if (settings.objectColorMode !== "shape" || !settings.shapeColorMode || settings.shapeColorMode === "manual") return;
    const shapeColors = autoTypeColors(settings.shapeColorMode);
    if (JSON.stringify(shapeColors) !== JSON.stringify(settings.shapeColors)) onPatch({ shapeColors });
  }, [chosenTypeSignature, settings.objectColorMode, settings.shapeColorMode]);
  const choosePalettePreset = (palettePreset: ObjectColorPreset) => {
    const shapeColors = settings.objectColorMode === "shape" && settings.shapeColorMode === "auto-palette"
      ? autoTypeColors("auto-palette", palettePreset)
      : undefined;
    if (palettePreset === "custom") {
      const paletteColors = [...settings.customPaletteColors];
      onPatch({ palettePreset, paletteColors, paletteSize: paletteColors.length, ...(shapeColors ? { shapeColors } : {}) });
      return;
    }
    onPatch({
      palettePreset,
      paletteColors: buildObjectPalette(palettePreset, settings.paletteSize, settings.universalColor),
      ...(shapeColors ? { shapeColors } : {}),
    });
  };
  const resizePalette = (paletteSize: number) => {
    const paletteColors = buildObjectPalette(
      settings.palettePreset, paletteSize, settings.universalColor, settings.paletteColors,
    );
    onPatch({
      paletteSize,
      paletteColors,
      ...(settings.palettePreset === "custom" ? { customPaletteColors: paletteColors } : {}),
    });
  };
  const updateUniversalColor = (universalColor: string) => {
    onPatch({
      universalColor,
      ...(settings.objectColorMode === "shape" && settings.shapeColorMode !== "manual" && settings.shapeColorMode
        ? { shapeColors: autoTypeColors(settings.shapeColorMode, settings.palettePreset, universalColor) } : {}),
      ...(settings.palettePreset === "monochromatic"
        ? { paletteColors: buildObjectPalette("monochromatic", settings.paletteSize, universalColor) }
        : {}),
    });
  };
  const updateCustomPalette = (paletteColors: string[]) => {
    onPatch({
      palettePreset: "custom",
      paletteSize: paletteColors.length,
      paletteColors,
      customPaletteColors: paletteColors,
    });
  };
  const randomizationOptions: ObjectRandomizationOptions = {
    kinds: selectedOnly && selectedBody ? [selectedBody.kind] : universalKinds.length ? universalKinds : [activeShapeKind],
    varySize: varyRandomSizes,
    minimumSizePercent,
    maximumSizePercent,
    reduceCountToFit,
  };
  const visibleUniversalKinds = selectedOnly && selectedBody
    ? [selectedBody.kind]
    : universalKinds.length ? universalKinds : [universalKind];
  const visibleUniversalLabels = visibleUniversalKinds.map(value =>
    getBezierShapeVariant(value)?.name ?? BODY_SHAPE_OPTIONS.find(option => option.value === value)?.label ?? value);
  const universalShapeSummary = visibleUniversalKinds.length === 1
    ? visibleUniversalLabels[0]
    : `${visibleUniversalKinds.length} shapes · balanced mix`;
  const toggleDraftShape = (shapeKind: BodySelection) => {
    setDraftShapeKinds(current => {
      if (!chooseMultipleShapes || selectedOnly) return [shapeKind];
      return current.includes(shapeKind)
        ? current.filter(value => value !== shapeKind)
        : [...current, shapeKind];
    });
  };
  const openShapePicker = () => {
    setDraftShapeKinds(visibleUniversalKinds);
    setShapePickerOpen(true);
  };
  const applyShapePicker = () => {
    if (!draftShapeKinds.length) return;
    const selectedKinds = chooseMultipleShapes && !selectedOnly ? draftShapeKinds : [draftShapeKinds[0]];
    if (selectedOnly) onUniversalKind(selectedKinds[0]);
    else onUniversalKinds(selectedKinds);
    setShapePickerOpen(false);
  };
  const persistCurveLibrary = (next: SavedCurveShape[]) => {
    setSavedCurveShapes(next);
    const stored = storeBrowserSavedCurveShapes(next);
    setCurveLibraryStatus(stored ? "Saved in this browser." : "Browser storage is unavailable. Download a backup to keep this shape.");
  };
  const saveCurrentCurve = () => {
    if (!selectedBody?.curveSettings) return;
    const name = curveSaveName.trim();
    if (!name) {
      setCurveLibraryStatus("Enter a name for this shape.");
      return;
    }
    const id = typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID() : `curve-${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
    const saved: SavedCurveShape = {
      id,
      name: name.slice(0, 80),
      kind: selectedBody.kind,
      curve: { ...selectedBody.curveSettings },
      savedAt: Date.now(),
    };
    const next = [saved, ...savedCurveShapes];
    persistCurveLibrary(next);
    setSavedCurveId(saved.id);
  };
  const exportCurveLibrary = () => {
    if (!savedCurveShapes.length) {
      setCurveLibraryStatus("Save a shape before downloading a backup.");
      return;
    }
    const blob = new Blob([JSON.stringify(savedCurveShapes, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "alexander-bezier-shapes.json";
    anchor.click();
    URL.revokeObjectURL(url);
    setCurveLibraryStatus("Shape backup downloaded.");
  };
  const importCurveLibrary = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const imported = parseSavedCurveShapes(String(reader.result ?? ""));
      if (!imported.length) {
        setCurveLibraryStatus("No valid saved shapes were found in that file.");
        return;
      }
      const merged = mergeSavedCurveShapes(savedCurveShapes, imported);
      persistCurveLibrary(merged);
      setSavedCurveId(imported[0].id);
      setCurveLibraryStatus(`Imported ${imported.length} saved ${imported.length === 1 ? "shape" : "shapes"}.`);
    };
    reader.onerror = () => setCurveLibraryStatus("That shape backup could not be read.");
    reader.readAsText(file);
  };
  const applySavedCurve = () => {
    const saved = savedCurveShapes.find(item => item.id === savedCurveId);
    if (!saved || saved.kind !== selectedBody?.kind) {
      setCurveLibraryStatus("Choose a saved variant for this shape type.");
      return;
    }
    onSelectedCurveSettings({ ...saved.curve });
    setCurveLibraryStatus(`Applied “${saved.name}”.`);
  };
  const deleteSavedCurve = () => {
    if (!savedCurveId) return;
    const next = savedCurveShapes.filter(item => item.id !== savedCurveId);
    persistCurveLibrary(next);
    setSavedCurveId(next[0]?.id ?? "");
  };
  const selectedCurve = selectedBody?.curveSettings ?? DEFAULT_SWISS_CROSS_CURVE;
  const selectedShapeLabel = selectedBody
    ? BODY_SHAPE_OPTIONS.find(option => option.value === selectedBody.kind)?.label ?? selectedBody.kind
    : "Shape";
  const selectedCurveOutline = selectedBody?.curveSettings
    ? buildCurveOutline(
      selectedBody.kind,
      selectedCurve.sourceOutline ?? getBezierSourceOutline(selectedBody.kind),
      selectedCurve,
    )
    : [];
  const selectedCurveGeometry = selectedBody?.curveSettings
    ? getCurveGeometry(selectedBody.kind, selectedCurve.sourceOutline ?? getBezierSourceOutline(selectedBody.kind), selectedCurve)
    : null;
  const editCurve = (patch: Partial<ShapeCurveSettings>) =>
    onSelectedCurveSettings({ ...selectedCurve, ...patch, fieldVersion: 2 });
  const curvePreviewBounds = selectedCurveOutline.length ? {
    minX: Math.min(...selectedCurveOutline.map(point => point.x)),
    maxX: Math.max(...selectedCurveOutline.map(point => point.x)),
    minY: Math.min(...selectedCurveOutline.map(point => point.y)),
    maxY: Math.max(...selectedCurveOutline.map(point => point.y)),
  } : { minX: -1, maxX: 1, minY: -1, maxY: 1 };
  const curvePreviewPadding = Math.max(
    curvePreviewBounds.maxX - curvePreviewBounds.minX,
    curvePreviewBounds.maxY - curvePreviewBounds.minY,
  ) * 0.12;
  const curvePreviewViewBox = [
    curvePreviewBounds.minX - curvePreviewPadding,
    curvePreviewBounds.minY - curvePreviewPadding,
    curvePreviewBounds.maxX - curvePreviewBounds.minX + curvePreviewPadding * 2,
    curvePreviewBounds.maxY - curvePreviewBounds.minY + curvePreviewPadding * 2,
  ].join(" ");
  const curvePreviewPoints = selectedCurveOutline.map(point => `${point.x},${point.y}`).join(" ");
  const compatibleSavedCurves = savedCurveShapes.filter(item => item.kind === selectedBody?.kind);

  return (
    <section className="tf-body-controls" aria-labelledby="tbc-title">
      <style>{`
        .tf-body-controls {
          --tbc-ink: #20343a;
          --tbc-muted: #71817e;
          --tbc-line: #d9e0d8;
          --tbc-accent: #397d78;
          display: grid;
          gap: 7px;
          padding: 13px;
          border: 1px solid var(--tbc-line);
          border-radius: 11px;
          color: var(--tbc-ink);
          background: #fbfaf6;
          font: 11px/1.4 "Manrope", sans-serif;
        }
        .tf-body-controls *, .tf-body-controls *::before, .tf-body-controls *::after { box-sizing: border-box; }
        .tbc-header { display:flex; align-items:baseline; justify-content:space-between; gap:10px; }
        .tbc-title { margin:0; font-size:13px; font-weight:700; letter-spacing:-.02em; }
        .tbc-count { color:var(--tbc-muted); font:10px "DM Mono",monospace; white-space:nowrap; }
        .tbc-performance { padding:6px 8px; border-radius:5px; color:#49665e; background:#edf3ed; font-size:10px; }
        .tbc-performance[data-level="slow"] { color:#805c25; background:#f8f0dc; }
        .tbc-performance[data-level="struggling"] { color:#873d32; background:#fae6e1; }
        .tbc-group { display:grid; gap:4px; padding-top:6px; border-top:1px solid #e4e8e1; }
        .tbc-group-title { margin:0; color:#6e7e79; font:500 9px "DM Mono",monospace; letter-spacing:.12em; text-transform:uppercase; }
        .tbc-select-label,.tbc-color { display:grid; grid-template-columns:1fr auto; align-items:center; gap:8px; color:#546762; }
        .tbc-select { min-width:120px; min-height:34px; padding:0 9px; border:1px solid var(--tbc-line); border-radius:6px; color:#304c4b; background:#f8f8f3; font:500 11px "Manrope",sans-serif; }
        .tbc-shape-trigger { width:100%; min-height:38px; padding:7px 10px; border:1px solid #00a9ff; border-radius:7px; color:#d8f4ff; background:#071e31; box-shadow:0 0 0 1px #007cc2, 0 0 12px #00a9ff45; font:600 11px "Manrope",sans-serif; text-align:left; }
        .tbc-shape-overlay { position:fixed; inset:0; z-index:10050; display:grid; place-items:center; padding:12px; background:#03090de0; }
        .tbc-shape-dialog { width:min(1040px,96vw); max-height:92vh; display:grid; grid-template-rows:auto auto minmax(0,1fr) auto; overflow:hidden; border:1px solid #00a9ff; border-radius:12px; color:#e8f5fb; background:#0b1622; box-shadow:0 0 0 1px #007cc2, 0 0 28px #00a9ff38; }
        .tbc-shape-dialog-head,.tbc-shape-dialog-foot { display:flex; align-items:center; justify-content:space-between; gap:10px; padding:12px; border-bottom:1px solid #244052; }
        .tbc-shape-dialog-foot { border-top:1px solid #244052; border-bottom:0; }
        .tbc-shape-dialog-title { margin:0; color:#d8f4ff; font-size:14px; }
        .tbc-shape-dialog-note { margin:3px 0 0; color:#99b0bf; font-size:10px; }
        .tbc-shape-dialog-tools { display:flex; flex-wrap:wrap; align-items:center; gap:8px; padding:9px 12px; border-bottom:1px solid #244052; }
        .tbc-shape-dialog-tools .tbc-check { color:#d8e9f3; }
        .tbc-shape-columns { display:grid; grid-template-columns:repeat(auto-fit,minmax(180px,1fr)); gap:9px; overflow:auto; padding:10px; align-content:start; }
        .tbc-shape-category { min-width:0; padding:8px; border:1px solid #203c4e; border-radius:8px; background:#0e1e2b; }
        .tbc-shape-category-head { display:flex; align-items:center; justify-content:space-between; gap:6px; margin-bottom:7px; }
        .tbc-shape-category-title { margin:0; color:#77d5ff; font:700 10px "DM Mono",monospace; text-transform:uppercase; letter-spacing:.06em; }
        .tbc-shape-category-actions { display:flex; gap:4px; }
        .tbc-shape-mini { padding:3px 5px; border:1px solid #315267; border-radius:4px; color:#b8d0df; background:#132a3a; font:9px "Manrope",sans-serif; }
        .tbc-shape-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(128px,1fr)); gap:5px; }
        .tbc-shape-choice { min-height:44px; display:grid; grid-template-columns:32px minmax(0,1fr); align-items:center; gap:7px; padding:5px 7px; border:1px solid #294254; border-radius:6px; color:#cfdee8; background:#101f2c; font:10px "Manrope",sans-serif; text-align:left; }
        .tbc-shape-choice[aria-pressed="true"] { border-color:#00a9ff; color:#effaff; background:#123653; box-shadow:inset 0 0 0 1px #007cc2; }
        .tbc-shape-preview { width:30px; height:30px; overflow:visible; }
        .tbc-shape-preview polygon { fill:#49b9ef; fill-opacity:.7; stroke:#bcecff; stroke-width:1.4; stroke-linejoin:round; vector-effect:non-scaling-stroke; }
        .tbc-shape-choice[aria-pressed="true"] .tbc-shape-preview polygon { fill:#00a9ff; fill-opacity:.95; }
        .tbc-shape-count { color:#9bb1bf; font-size:10px; }
        .tbc-shape-dialog-foot .tbc-button { min-height:33px; }
        @media (max-width:600px) {
          .tbc-shape-overlay { padding:6px; }
          .tbc-shape-dialog { width:100%; max-height:96vh; }
          .tbc-shape-columns { grid-template-columns:repeat(2,minmax(0,1fr)); gap:6px; padding:6px; }
          .tbc-shape-category { padding:6px; }
          .tbc-shape-grid { grid-template-columns:1fr; }
          .tbc-shape-dialog-head,.tbc-shape-dialog-foot { padding:8px; }
          .tbc-bezier-overlay { padding:5px; }
          .tbc-bezier-dialog { width:100%; max-height:98vh; }
          .tbc-bezier-body { grid-template-columns:1fr; grid-template-rows:minmax(210px,35vh) minmax(0,1fr); }
          .tbc-bezier-stage { min-height:210px; padding:8px; }
          .tbc-bezier-tools { border-left:0; border-top:1px solid #2b3c50; padding:9px; }
        }
        .tbc-slider { display:grid; gap:2px; }
        .tbc-slider-heading { display:flex; align-items:baseline; justify-content:space-between; gap:8px; color:#546762; }
        .tbc-slider output { color:#304c4b; font:10px "DM Mono",monospace; }
        .tbc-slider input { width:100%; height:22px; margin:0; accent-color:var(--tbc-accent); cursor:pointer; touch-action:pan-x; }
        .tbc-slider input:focus-visible,.tbc-select:focus-visible,.tbc-color input:focus-visible,.tbc-button:focus-visible { outline:2px solid #bd8756; outline-offset:2px; }
        .tbc-color { grid-template-columns:1fr auto; }
        .tbc-color input { width:34px; height:29px; padding:2px; border:1px solid #d8dfd7; border-radius:5px; background:#f5f6f0; cursor:pointer; touch-action:manipulation; }
        .tbc-palette { display:grid; gap:6px; }
        .tbc-palette-row { display:grid; grid-template-columns:1fr auto auto; align-items:center; gap:7px; color:#546762; }
        .tbc-palette-row input[type="color"] { width:34px; height:29px; padding:2px; border:1px solid #d8dfd7; border-radius:5px; background:#f5f6f0; cursor:pointer; touch-action:manipulation; }
        .tbc-palette-remove { width:30px; height:29px; border:1px solid var(--tbc-line); border-radius:5px; color:#62726f; background:#f8f8f3; cursor:pointer; }
        .tbc-palette-remove:disabled { opacity:.45; cursor:not-allowed; }
        .tbc-note { margin:0; color:#778580; font-size:9px; line-height:1.4; }
        .tbc-inline-action { min-height:24px; padding:2px 4px; border:0; border-radius:4px; color:#2e5d59; background:#e8f0eb; font:700 10px "Manrope",sans-serif; text-decoration:underline dotted; text-underline-offset:2px; cursor:pointer; touch-action:manipulation; vertical-align:middle; }
        .tbc-inline-action:disabled { opacity:.45; cursor:not-allowed; }
        .tbc-inline-action:focus-visible { outline:2px solid #bd8756; outline-offset:2px; border-radius:2px; }
        .tbc-check { display:flex; min-height:34px; align-items:center; gap:9px; color:#465b5a; cursor:pointer; touch-action:manipulation; }
        .tbc-check input { flex:0 0 16px; width:16px; height:16px; margin:0; accent-color:var(--tbc-accent); cursor:pointer; }
        .tbc-actions { display:grid; grid-template-columns:1fr 1fr; gap:7px; }
        .tbc-button { min-height:37px; padding:6px 8px; border:1px solid var(--tbc-line); border-radius:7px; color:#62726f; background:#f8f8f3; font:600 10px "Manrope",sans-serif; cursor:pointer; touch-action:manipulation; transition:background .16s,color .16s,border-color .16s; }
        .tbc-button:hover { border-color:#9fb5ac; color:#2e5d59; }
        .tbc-button[aria-pressed="true"] { color:#fff; border-color:#244b4c; background:#244b4c; }
        .tbc-button.primary { grid-column:1/-1; min-height:40px; color:#fff; border-color:#26464a; background:#26464a; }
        .tbc-button.primary:hover { border-color:#397d78; background:#397d78; }
        .tbc-button.danger:hover { color:#a4493c; border-color:#d7a69b; background:#f8e9e4; }
        .tbc-concave-note { padding:8px 9px; border-left:2px solid #7ba9a0; color:#72817d; background:#f0f3ed; font-size:9px; line-height:1.5; }
        .tbc-shape-picker { border:1px solid var(--tbc-line); border-radius:7px; background:#fffefa; }
        .tbc-shape-picker summary { min-height:35px; padding:9px; color:#405b58; cursor:pointer; touch-action:manipulation; }
        .tbc-shape-picker-list { display:grid; grid-template-columns:1fr 1fr; gap:0 8px; padding:0 9px 7px; }
        .tbc-shape-picker-list .tbc-check { min-height:29px; font-size:10px; }
        .tbc-shape-picker-list .tbc-check input { flex-basis:14px; width:14px; height:14px; }
        .tbc-selected-scope,.tbc-fuzzy-neon {
          padding:9px; border:2px solid #5bdb38; border-radius:9px;
          background:#f1ffe9; box-shadow:0 0 10px #73ff4b7a,inset 0 0 9px #b8ffa35e;
        }
        .tbc-bezier-group { padding:9px; border:2px solid #9b4dff; border-radius:9px; background:#f7f0ff; box-shadow:0 0 10px #9b4dff48,inset 0 0 8px #d7baff55; }
        .tbc-bezier-group .tbc-group-title { color:#6531a2; }
        .tbc-bezier-overlay { position:fixed; inset:0; z-index:10100; display:grid; place-items:center; padding:14px; background:#02070de8; }
        .tbc-bezier-dialog { width:min(980px,96vw); max-height:94vh; display:grid; grid-template-rows:auto minmax(0,1fr) auto; overflow:hidden; border:1px solid #b372ff; border-radius:12px; color:#eaf3fa; background:#0c1724; box-shadow:0 0 0 1px #7136b3,0 0 28px #a454ff44; }
        .tbc-bezier-head,.tbc-bezier-foot { display:flex; align-items:center; justify-content:space-between; gap:10px; padding:11px 13px; border-bottom:1px solid #2b3c50; }
        .tbc-bezier-foot { border-top:1px solid #2b3c50; border-bottom:0; }
        .tbc-bezier-title { margin:0; color:#e8d4ff; font-size:14px; }
        .tbc-bezier-body { min-height:0; display:grid; grid-template-columns:minmax(280px,1fr) minmax(250px,330px); }
        .tbc-bezier-stage { min-height:420px; display:grid; place-items:center; padding:18px; background:radial-gradient(ellipse at center,#172b3c,#08111b 72%); }
        .tbc-bezier-stage svg { width:100%; height:100%; max-height:560px; overflow:visible; }
        .tbc-bezier-stage polygon, .tbc-bezier-stage path { fill:#4eb8e9; fill-opacity:.82; stroke:#e2f7ff; stroke-width:1.5; stroke-linejoin:round; vector-effect:non-scaling-stroke; }
        .tbc-bezier-tools { display:grid; align-content:start; gap:10px; overflow:auto; padding:13px; border-left:1px solid #2b3c50; }
        .tbc-bezier-tools .tbc-slider-heading { color:#d8e9f3; }
        .tbc-bezier-tools .tbc-slider output { color:#baddf3; }
        .tbc-bezier-tools .tbc-check { color:#d8e9f3; }
        .tbc-bezier-tools .tbc-select { width:100%; color:#e5f1f8; border-color:#3c5268; background:#142337; }
        .tbc-bezier-tools .tbc-note { color:#a5b7c5; }
        .tbc-bezier-save-row { display:grid; grid-template-columns:1fr auto; gap:6px; }
        .tbc-bezier-save-row input { min-width:0; min-height:34px; padding:6px 8px; border:1px solid #3c5268; border-radius:6px; color:#e5f1f8; background:#142337; }
        .tbc-bezier-tools .tbc-button { color:#dbe8f1; border-color:#3c5268; background:#142337; }
        .tbc-bezier-tools .tbc-button.primary { color:#fff; border-color:#8545c2; background:#7136a6; }
        .tbc-selected-scope .tbc-check,.tbc-fuzzy-neon .tbc-check { color:#244b20; font-weight:700; }
        .tbc-group.tbc-fuzzy-neon { padding-left:9px; border:2px solid #51d932; background:#efffe8; }
        .tbc-fuzzy-neon .tbc-group-title { color:#318a20; }
        .tbc-packing-choice[aria-pressed="true"] { color:#fff; border-color:#146cf0; background:#146cf0; }
        .tbc-packing-neon,.tbc-size-neon { border:2px solid #1678ff; background:#edf5ff; box-shadow:0 0 9px #1684ff55,inset 0 0 7px #92c5ff48; }
        .tbc-packing-neon .tbc-group-title { color:#1359b6; }
        .tbc-rotation-set { display:grid; grid-template-columns:1fr 1fr; gap:2px 10px; }
        .tbc-rotation-actions { display:grid; gap:5px; }
        .tbc-slider input:disabled,.tbc-select:disabled { opacity:.45; cursor:not-allowed; }
        @media (max-width:420px) { .tf-body-controls { padding:11px; } }
      `}</style>

      <header className="tbc-header">
        <h2 className="tbc-title" id="tbc-title">Body controls</h2>
        <span className="tbc-count" aria-live="polite">{bodyCount} / {settings.objectLimit} objects</span>
      </header>

      <h3 className="tf-menu-category category-objects" id="tf-menu-objects" tabIndex={-1}>Objects &amp; size</h3>
      <section className="tbc-group category-objects" aria-label="Object budget">
        <Slider
          label="Object budget"
          ariaLabel="Object budget"
          value={settings.objectLimit}
          min={0}
          max={200}
          step={1}
          display={`${settings.objectLimit} objects`}
          onChange={(objectLimit) => onPatch({ objectLimit })}
        />
        <p className="tbc-note">Drag to set the active object count. Dragging left sets objects aside; dragging right restores them first, then creates more using the current shape and appearance settings. Painted trails stay.</p>
        {parkedCount > 0 && <p className="tbc-note" role="status">{parkedCount} objects set aside · drag right to restore</p>}
      </section>

      <section className="tbc-group category-objects tbc-size-neon" aria-label="All object sizes">
        <Slider
          label="Universal object size"
          ariaLabel="Universal object size"
          value={selectedOnly ? selectedBody?.sizeScalePercent ?? Math.round(settings.sizeScale * 100) : Math.round(settings.sizeScale * 100)}
          min={10}
          max={1500}
          step={5}
          display={`${selectedOnly && selectedBody ? selectedBody.sizeScalePercent : Math.round(settings.sizeScale * 100)}%`}
          disabled={selectedOnly && !selectedBody}
          onChange={(percent) => onPatch({ sizeScale: percent / 100 })}
          onCommit={(percent) => onSizeGestureEnd(percent / 100)}
        />
        <p className="tbc-note">{selectedOnly
          ? "Scales only the selected object and its collision footprint. Other objects and new-object defaults stay unchanged."
          : "Scales every visible object and its collision footprint together. Also applies to new objects."}</p>
      </section>

      <section className="tbc-group category-objects" aria-label="Universal object gravity">
        <Slider
          label={selectedOnly ? "Selected object gravity" : "Universal object gravity"}
          ariaLabel={selectedOnly ? "Selected object gravity" : "Universal object gravity"}
          value={selectedOnly
            ? selectedBody?.objectGravityPercent ?? settings.universalObjectGravity
            : settings.universalObjectGravity}
          min={-400}
          max={400}
          step={1}
          zeroSnap={10}
          display={(() => {
            const value = selectedOnly && selectedBody
              ? selectedBody.objectGravityPercent : settings.universalObjectGravity;
            return value === 0 ? "Neutral · 0%" : value < 0 ? `Repel · ${Math.abs(value)}%` : `Attract · ${value}%`;
          })()}
          disabled={selectedOnly && !selectedBody}
          onChange={universalObjectGravity => onPatch({ universalObjectGravity })}
        />
        <p className="tbc-note">Positive values make objects attract; negative values make them repel; tap <button type="button" className="tbc-inline-action" disabled={selectedOnly && !selectedBody} onClick={() => onPatch({ universalObjectGravity: 0 })}>0% makes them neutral</button>. With selected-only on, this edits just the selected object’s saved value.</p>
        <label className="tbc-check">
          <input
            type="checkbox"
            aria-label="Respect individual settings"
            checked={settings.respectIndividualGravity}
            onChange={event => onPatch({ respectIndividualGravity: event.currentTarget.checked })}
          />
          <span>Respect individual settings</span>
        </label>
        <p className="tbc-note">On: individual values keep working while you change the universal value, including at 0% overall strength. Off: the universal value temporarily controls every object; individual values are saved and return when you turn this back on.</p>
        <label className="tbc-check">
          <input
            type="checkbox"
            aria-label="Repellers attract each other and clump"
            checked={settings.repellersAttractEachOther}
            onChange={event => onPatch({ repellersAttractEachOther: event.currentTarget.checked })}
          />
          <span>Repellers attract each other and clump</span>
        </label>
        <p className="tbc-note">Off by default: repellers push other repellers apart. Turn this on to make repellent objects gather together. It does not change how repellers interact with attractors.</p>
      </section>

      <section className="tbc-group category-objects" aria-label="Universal object weight">
        <Slider
          label="Universal object weight"
          ariaLabel="Universal object weight"
          value={selectedOnly ? selectedBody?.weightScalePercent ?? Math.round(settings.weightScale * 100) : Math.round(settings.weightScale * 100)}
          min={10}
          max={3000}
          step={10}
          display={`${selectedOnly && selectedBody ? selectedBody.weightScalePercent : Math.round(settings.weightScale * 100)}%`}
          disabled={selectedOnly && !selectedBody}
          onChange={(percent) => onPatch({ weightScale: percent / 100 })}
        />
        <p className="tbc-note">{selectedOnly
          ? "Scales only the selected object's mass; its field attraction is unchanged."
          : "Scales each object's mass while preserving its relative weight. Applies to existing and new objects; it does not change field attraction. 10% minimum prevents zero-mass bodies."}</p>
      </section>

      <section className="tbc-group category-objects tbc-fuzzy-neon" aria-label="Fuzzy Packing">
        <label className="tbc-check">
          <input
            type="checkbox"
            aria-label="Allow visual overlap with Fuzzy Packing"
            checked={settings.allowVisualOverlap}
            onChange={(event) => onPatch({ allowVisualOverlap: event.currentTarget.checked })}
          />
          <span>Allow visual overlap · Fuzzy Packing</span>
        </label>
        <p className="tbc-note">When on, visible shapes can overlap while the hidden collision footprint controls physical interactions.</p>
        {settings.allowVisualOverlap && (
          <>
            <Slider
              label="Extra overlap allowance"
              ariaLabel="Fuzzy Packing extra overlap allowance"
              value={settings.fuzzyOverlapAllowance ?? 0}
              min={0}
              max={400}
              step={5}
              display={`${settings.fuzzyOverlapAllowance ?? 0}%`}
              onChange={(fuzzyOverlapAllowance) => onPatch({ fuzzyOverlapAllowance })}
            />
            <p className="tbc-note">Higher allows more visible overlap without changing artwork size. At 400%, the collision footprint is one-fifth of the footprint chosen below. 0% keeps the original Fuzzy Packing behavior.</p>
            <Slider
              label="Collision footprint"
              ariaLabel="Fuzzy Packing collision footprint"
              value={settings.collisionFootprint}
              min={5}
              max={100}
              step={1}
              display={`${settings.collisionFootprint}% of visible size`}
              onChange={(collisionFootprint) => onPatch({ collisionFootprint })}
            />
            <label className="tbc-check">
              <input
                type="checkbox"
                aria-label="Show collision outlines"
                checked={settings.showCollisionOutlines}
                onChange={(event) => onPatch({ showCollisionOutlines: event.currentTarget.checked })}
              />
              <span>Show hidden collision outlines</span>
            </label>
            <label className="tbc-check">
              <input
                type="checkbox"
                aria-label="Show colored inner collision shape"
                checked={settings.showCollisionFill}
                onChange={(event) => onPatch({ showCollisionFill: event.currentTarget.checked })}
              />
              <span>Color the inner collision shape</span>
            </label>
            {settings.showCollisionFill && (
              <>
                <label className="tbc-select-label">
                  <span>Inner fill treatment</span>
                  <select
                    className="tbc-select"
                    aria-label="Inner collision fill treatment"
                    value={settings.collisionFillMode}
                    onChange={event => onPatch({ collisionFillMode: event.currentTarget.value as CollisionFillMode })}
                  >
                    <option value="darker">Darker shade</option>
                    <option value="complementary">Complementary color</option>
                    <option value="tertiary">Tertiary hue</option>
                    <option value="custom">Custom color</option>
                  </select>
                </label>
                {settings.collisionFillMode === "custom" && (
                  <label className="tbc-color">
                    <span>Inner fill color</span>
                    <input type="color" aria-label="Inner collision custom color" value={settings.collisionCustomFillColor}
                      onChange={event => onPatch({ collisionCustomFillColor: event.currentTarget.value })} />
                  </label>
                )}
              </>
            )}
            <p className="tbc-note">Visible shapes can overlap; the smaller footprint controls collisions. Both inner fills appear in JPEGs when enabled; dashed outlines are preview-only.</p>
          </>
        )}
        <label className="tbc-check">
          <input
            type="checkbox"
            aria-label="Color decorative inner shape"
            checked={settings.showDecorativeInnerFill}
            onChange={event => onPatch({ showDecorativeInnerFill: event.currentTarget.checked })}
          />
          <span>Color decorative inner shape</span>
        </label>
        {settings.showDecorativeInnerFill && (
          <>
            <Slider
              label="Decorative inner shape size"
              ariaLabel="Decorative inner shape size"
              value={settings.decorativeInnerSize}
              min={0}
              max={100}
              step={1}
              display={`${settings.decorativeInnerSize}% of visible size`}
              onChange={decorativeInnerSize => onPatch({ decorativeInnerSize })}
            />
            <Slider
              label="Decorative inner shape opacity"
              ariaLabel="Decorative inner shape opacity"
              value={settings.decorativeInnerOpacity}
              min={0}
              max={100}
              step={1}
              display={`${settings.decorativeInnerOpacity}%`}
              onChange={decorativeInnerOpacity => onPatch({ decorativeInnerOpacity })}
            />
            <label className="tbc-select-label">
              <span>Decorative fill treatment</span>
              <select
                className="tbc-select"
                aria-label="Decorative inner fill treatment"
                value={settings.decorativeInnerFillMode}
                onChange={event => onPatch({ decorativeInnerFillMode: event.currentTarget.value as DecorativeInnerFillMode })}
              >
                <option value="complementary-light">Slightly lighter complementary</option>
                <option value="complementary-dark">Slightly darker complementary</option>
                <option value="tertiary-light">Slightly lighter tertiary</option>
              </select>
            </label>
          </>
        )}
      </section>

      <section className="tbc-group category-objects tbc-packing-neon" aria-label="Packing method">
        <h3 className="tbc-group-title">Packing method</h3>
        <div className="tbc-actions">
          <button type="button" className="tbc-button tbc-packing-choice" aria-label="Use Old method"
            aria-pressed={settings.packingMode === "old"} onClick={() => onPatch({ packingMode: "old" })}>
            Old method
          </button>
          <button type="button" className="tbc-button tbc-packing-choice" aria-label="Use fit-aware method"
            aria-pressed={settings.packingMode === "fit-aware"} onClick={() => onPatch({ packingMode: "fit-aware" })}>
            Fit-aware
          </button>
        </div>
        <p className="tbc-note">
          {settings.packingMode === "fit-aware"
            ? "New placements check the full collision outline, including across torus edges. Existing overlaps and live size changes are left alone so you can watch them settle."
            : "Keeps the original experimental placement behavior. New objects may overlap before collisions push them apart."}
        </p>
        <button type="button" className="tbc-button" aria-label="Check current object overlaps"
          onClick={onCheckPacking}>Check current overlaps</button>
        {packingStatus && <p className="tbc-note" role="status" aria-live="polite">{packingStatus}</p>}
      </section>

      <section className="tbc-group category-objects" aria-label="Rotation constraints">
        <h3 className="tbc-group-title">Rotation constraints</h3>
        <div className="tbc-rotation-set">
          {([
            ["45-degree", "45° steps"],
            ["90-degree", "90° steps"],
            ["penrose", "Penrose · 36° steps"],
          ] as const).map(([value, label]) => (
            <label className="tbc-check" key={value}>
              <input type="checkbox" aria-label={label}
                checked={settings.rotationConstraints.includes(value)}
                onChange={event => {
                  const constraints = event.currentTarget.checked
                    ? [...settings.rotationConstraints, value]
                    : settings.rotationConstraints.filter(item => item !== value);
                  onPatch({ rotationConstraints: constraints });
                  setRotationStatus(constraints.length
                    ? "Bodies at angles no longer allowed are reassigned; use Distribute angles to spread every visible object."
                    : "All constraints are off; visible objects now have free random angles.");
                }} />
              <span>{label}</span>
            </label>
          ))}
        </div>
        <h4 className="tbc-group-title">Heat Advisory angles</h4>
        <div className="tbc-rotation-set">
          {HEAT_ADVISORY_ANGLE_OPTIONS.map(({ value, label }) => (
            <label className="tbc-check" key={value}>
              <input type="checkbox" aria-label={`Heat Advisory ${label}`}
                checked={settings.rotationConstraints.includes(value)}
                onChange={event => {
                  const constraints = event.currentTarget.checked
                    ? [...settings.rotationConstraints, value]
                    : settings.rotationConstraints.filter(item => item !== value);
                  onPatch({ rotationConstraints: constraints });
                  setRotationStatus(constraints.length
                    ? "Bodies at angles no longer allowed are reassigned; use Distribute angles to spread every visible object."
                    : "All constraints are off; visible objects now have free random angles.");
                }} />
              <span>{label}</span>
            </label>
          ))}
        </div>
        <div className="tbc-rotation-actions">
          <button type="button" className="tbc-button" disabled={bodyCount === 0}
            onClick={() => {
              onDistributeRotationAngles();
              setRotationStatus(settings.rotationConstraints.length
                ? "Visible objects were spread as evenly as possible across the allowed angles."
                : "Visible objects received random free angles.");
            }}>Distribute angles</button>
          <p className="tbc-note">
            Step sets and selected Heat Advisory angles combine as a union. This changes orientation only; positions, travel velocity, and packing are untouched. With no choices checked, angles are random and unrestricted.
          </p>
          {rotationStatus && <p className="tbc-note" role="status" aria-live="polite">{rotationStatus}</p>}
        </div>
      </section>

      <section className="tbc-group category-motion" aria-label="Connections">
        <h3 className="tbc-group-title">Connected structures</h3>
        <p className="tbc-note">Choose a link type, press Connect, then tap two objects. After connecting, drag either end immediately. Springs stretch and pull with a delay while Run is on; Freeze lets you stretch them before releasing with Run.</p>
        <label className="tbc-select-label">
          <span>New connection</span>
          <select className="tbc-select" aria-label="New connector type" value={connectorMode}
            onChange={event => onConnectorMode(event.currentTarget.value as ConnectorMode)}>
            <option value="strut">Rigid rectangular strut</option>
            <option value="spring">Flexible spring</option>
          </select>
        </label>
        <label className="tf-check">
          <input type="checkbox" aria-label="Solid connectors" checked={settings.solidConnectors}
            onChange={event => onPatch({ solidConnectors: event.currentTarget.checked })} />
          Solid connectors
        </label>
        <p className="tbc-note">On: connectors collide with other objects, but not their own endpoints. Off: objects pass through the connectors; the links still pull. Solid springs use flexible, jointed collision segments.</p>
        {(!selectedConnector || selectedConnector.mode !== "spring") && <>
          <h4 className="tbc-group-title">New spring settings</h4>
          <Slider label="Spring stiffness" ariaLabel="New spring stiffness"
            value={settings.connectorSpringStiffness * 100} min={.01} max={100} step={.01}
            display={`${(settings.connectorSpringStiffness * 100).toFixed(2)}%`}
            onChange={value => onPatch({ connectorSpringStiffness: value / 100 })} />
          <Slider label="Spring damping" ariaLabel="New spring damping"
            value={settings.connectorSpringDamping * 100} min={0} max={100} step={.1}
            display={`${(settings.connectorSpringDamping * 100).toFixed(1)}%`}
            onChange={value => onPatch({ connectorSpringDamping: value / 100 })} />
          <p className="tbc-note">Low stiffness gives more stretch. Low damping gives more bounce. These values apply to the next spring or a link changed into a spring.</p>
        </>}
        <Slider
          label="Universal connector size"
          ariaLabel="Universal connector size"
          value={Math.round(settings.connectorScale * 100)}
          min={0}
          max={400}
          step={1}
          display={`${Math.round(settings.connectorScale * 100)}%`}
          onChange={value => onPatch({ connectorScale: value / 100 })}
        />
        <button type="button" className="tbc-button" aria-label="Connect objects with selected link"
          aria-pressed={connectionArmed} onClick={onToggleConnection}>
          {connectionArmed ? pendingConnectionId === null ? "Tap first object…" : "Tap second object…" : "Connect two objects"}
        </button>
        {connectionArmed && <button type="button" className="tbc-button" aria-label="Cancel connection" onClick={onCancelConnection}>Cancel connection</button>}
        {connectionArmed && <p className="tbc-note" role="status">
          {pendingConnectionId === null ? "Choose two objects on the canvas. Connect again or press Escape to cancel." : "First endpoint selected. Tap a different object to finish the link."}
        </p>}
        {connectionStatus && <p className="tbc-note" role="status">{connectionStatus}</p>}
        {connectedBodyCount > 1 && <p className="tbc-note" role="status">Selected assembly · {connectedBodyCount} linked objects.</p>}
        {selectedConnector && <>
          <label className="tbc-select-label">
            <span>Selected link</span>
            <select className="tbc-select" aria-label="Selected connector type" value={selectedConnector.mode}
              onChange={event => onEditConnector(selectedConnector.id, { mode: event.currentTarget.value as ConnectorMode })}>
              <option value="strut">Rigid rectangular strut</option>
              <option value="spring">Flexible spring</option>
            </select>
          </label>
          <Slider
            label={selectedConnector.mode === "spring" ? "Spring rest length" : "Link length"}
            ariaLabel="Selected link length"
            value={Math.round(selectedConnector.restLength)}
            min={1}
            max={3600}
            step={1}
            display={`${Math.round(selectedConnector.restLength)} units`}
            onChange={restLength => onEditConnector(selectedConnector.id, { restLength })}
          />
          {selectedConnector.mode === "spring" && <>
            <Slider
              label="Spring stiffness"
              ariaLabel="Spring stiffness"
              value={selectedConnector.stiffness * 100}
              min={.01}
              max={100}
              step={.01}
              display={`${(selectedConnector.stiffness * 100).toFixed(2)}%`}
              onChange={value => onEditConnector(selectedConnector.id, { stiffness: value / 100 })}
            />
            <Slider
              label="Spring damping"
              ariaLabel="Spring damping"
              value={selectedConnector.damping * 100}
              min={0}
              max={100}
              step={.1}
              display={`${(selectedConnector.damping * 100).toFixed(1)}%`}
              onChange={value => onEditConnector(selectedConnector.id, { damping: value / 100 })}
            />
            <p className="tbc-note">Settings for this spring. Reduce stiffness for lag and stretch; reduce damping for more oscillation. Run must be on for live spring motion.</p>
          </>}
          <button type="button" className="tbc-button danger" aria-label="Remove selected connection"
            onClick={() => onRemoveConnector(selectedConnector.id)}>Remove selected connection</button>
        </>}
      </section>

      <section className="tbc-selected-scope" aria-label="Selected object settings mode">
        <label className="tbc-check">
          <input type="checkbox" aria-label="Use selected object only" checked={selectedOnly}
            onChange={event => onSelectedOnly(event.currentTarget.checked)} />
          <span>Use selected object only</span>
        </label>
        <p className="tbc-note">When on, size, shape, weight, opacity, direction, color and line appearance affect only the selected object. Field and simulation controls stay shared.</p>
        {selectedOnly && <>
          <label className="tbc-check">
            <input type="checkbox" aria-label="Color selected object separately"
              checked={selectedBody?.selectedColorOverride !== null && selectedBody?.selectedColorOverride !== undefined}
              disabled={!selectedBody}
              onChange={event => onSelectedOnlyColor(event.currentTarget.checked ? selectedBody?.color ?? null : null)} />
            <span>Color this object separately</span>
          </label>
          <label className="tbc-color">
            <span>Selected object color</span>
            <input type="color" aria-label="Selected-only object color"
              value={selectedBody?.selectedColorOverride ?? selectedBody?.color ?? "#ffffff"}
              disabled={!selectedBody || selectedBody.selectedColorOverride === null}
              onChange={event => onSelectedOnlyColor(event.currentTarget.value)} />
          </label>
          <button type="button" className="tbc-button primary"
            aria-label="Apply selected object settings and deselect"
            disabled={!selectedBody}
            onClick={onApplySelected}>Apply and deselect</button>
          <p className="tbc-note">Changes are live. Apply and deselect confirms this object’s individual gravity setting and clears the selection so you can choose another.</p>
        </>}
      </section>

      {selectedBody && (
        <section className="tbc-group tbc-bezier-group" aria-label={`${selectedShapeLabel} Bézier shape`}>
          <span className="tbc-group-title">{selectedShapeLabel} · Bézier</span>
          {selectedBody.curveSettings ? (
            <>
              <p className="tbc-note">This selected object has an editable Bézier outline.</p>
              <button type="button" className="tbc-button primary" onClick={() => setCurvePreviewOpen(true)}>
                Edit Bézier shape and open large preview
              </button>
            </>
          ) : (
            <>
              <p className="tbc-note">Convert only this selected shape. Its original outline can be restored.</p>
              <button type="button" className="tbc-button primary" onClick={() => {
                setCurveSaveName(`Rounded ${selectedShapeLabel}`);
                setSavedCurveId("");
                onConvertSelectedToBezier();
                setCurvePreviewOpen(true);
              }}>
                Convert to Bézier
              </button>
            </>
          )}
        </section>
      )}

      {curvePreviewOpen && selectedBody?.curveSettings && (
        <div className="tbc-bezier-overlay" onClick={() => setCurvePreviewOpen(false)}>
          <div
            className="tbc-bezier-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="tbc-bezier-title"
            onClick={event => event.stopPropagation()}
            onKeyDown={event => {
              if (event.key === "Escape") setCurvePreviewOpen(false);
            }}
          >
            <header className="tbc-bezier-head">
              <div>
                <h3 id="tbc-bezier-title" className="tbc-bezier-title">Project Bézier · {selectedShapeLabel}</h3>
                <p className="tbc-shape-dialog-note">A live preview of this selected object. Changes stay editable.</p>
              </div>
              <button type="button" className="tbc-button" aria-label="Close Bézier editor" onClick={() => setCurvePreviewOpen(false)}>Close</button>
            </header>
            <div className="tbc-bezier-body">
              <div className="tbc-bezier-stage" aria-label="Large live shape preview">
                <svg viewBox={curvePreviewViewBox} role="img" aria-label={`Live Bézier preview of ${selectedShapeLabel}`} preserveAspectRatio="xMidYMid meet">
                  <path d={selectedCurveGeometry?.path ?? ""} />
                </svg>
              </div>
              <div className="tbc-bezier-tools">
                <Slider label="Organic smoothing" ariaLabel={`${selectedShapeLabel} organic smoothing`}
                  value={selectedCurve.cornerRadius} min={0} max={400} step={1}
                  display={`${selectedCurve.cornerRadius}%`}
                  onChange={cornerRadius => editCurve({ cornerRadius })} />
                <p className="tbc-note">Gaussian-field smoothing blends the whole silhouette continuously through 400%.</p>
                <Slider label="Silhouette threshold / fullness" ariaLabel="Silhouette fullness"
                  value={selectedCurve.fullness ?? 0} min={-100} max={100} step={1}
                  display={`${selectedCurve.fullness ?? 0}%`}
                  onChange={fullness => editCurve({ fullness, preserveArea: false })} />
                <p className="tbc-note">Negative: leaner, deeper notches. Positive: fuller, merging lobes. Your brightness-style control.</p>
                <label className="tbc-check">
                  <input type="checkbox" checked={selectedCurve.preserveArea ?? false}
                    onChange={event => editCurve({ preserveArea: event.currentTarget.checked })} />
                  <span>Preserve original area instead of fullness</span>
                </label>
                <Slider label="Biomorphic variation" ariaLabel={`${selectedShapeLabel} biomorphic variation`}
                  value={selectedCurve.variation} min={0} max={1000} step={1}
                  display={`${selectedCurve.variation}%`}
                  onChange={variation => editCurve({ variation })} />
                <p className="tbc-note">Repeatable broad bends and lobes; extreme settings radically distort the shape. New variation changes the seed.</p>
                <Slider label="Shape detail" ariaLabel="Biomorphic shape detail"
                  value={selectedCurve.detail ?? 40} min={12} max={64} step={1}
                  display={`${selectedCurve.detail ?? 40} collision points max`}
                  onChange={detail => editCurve({ detail })} />
                <p className="tbc-note">Lower detail is faster. Smooth artwork is drawn separately from the simplified collision body.</p>
                <p className="tbc-note">{selectedCurveGeometry?.collision.length ?? 0} collision points · compiled once and reused.
                  {(selectedCurveGeometry?.components ?? 1) > 1 ? " This setting splits the field or makes holes; only the largest outer silhouette is kept in this single-outline editor." : ""}</p>
                <label className="tbc-check">
                  <input type="checkbox" aria-label="Polygonize curves" checked={selectedCurve.polygonized}
                    onChange={event => editCurve({ polygonized: event.currentTarget.checked })} />
                  <span>Polygonize curves</span>
                </label>
                <p className="tbc-note">Shows the rounded outline with fewer straight segments. Turn it off to return to the smoother curve; saved curve settings are retained.</p>
                <div className="tbc-actions">
                  <button type="button" className="tbc-button" onClick={() => editCurve({
                    seed: Math.floor(Math.random() * 2_147_483_647),
                  })}>New variation</button>
                  <button type="button" className="tbc-button danger" onClick={() => {
                    onSelectedCurveSettings(null);
                    setCurvePreviewOpen(false);
                  }}>Restore original</button>
                </div>
                <div className="tbc-group">
                  <span className="tbc-group-title">Keep this shape</span>
                  <div className="tbc-bezier-save-row">
                    <input aria-label="Saved shape name" value={curveSaveName} maxLength={80}
                      onChange={event => setCurveSaveName(event.currentTarget.value)} />
                    <button type="button" className="tbc-button" onClick={saveCurrentCurve}>Save to Biomorphic</button>
                  </div>
                  {compatibleSavedCurves.length > 0 && (
                    <>
                      <select className="tbc-select" aria-label={`Saved ${selectedShapeLabel} shapes`}
                        value={compatibleSavedCurves.some(item => item.id === savedCurveId) ? savedCurveId : ""}
                        onChange={event => setSavedCurveId(event.currentTarget.value)}>
                        <option value="">Choose a saved shape</option>
                        {compatibleSavedCurves.map(item => (
                          <option key={item.id} value={item.id}>{item.name}</option>
                        ))}
                      </select>
                      <div className="tbc-actions">
                        <button type="button" className="tbc-button" disabled={!savedCurveId} onClick={applySavedCurve}>Apply saved shape</button>
                        <button type="button" className="tbc-button danger" disabled={!savedCurveId} onClick={deleteSavedCurve}>Delete saved shape</button>
                      </div>
                    </>
                  )}
                  <div className="tbc-actions">
                    <button type="button" className="tbc-button" onClick={exportCurveLibrary}>Download backup</button>
                    <button type="button" className="tbc-button" onClick={() => curveImportRef.current?.click()}>Import backup</button>
                  </div>
                  <input ref={curveImportRef} type="file" accept=".json,application/json" hidden
                    aria-label="Import saved shape backup"
                    onChange={event => {
                      importCurveLibrary(event.currentTarget.files?.[0]);
                      event.currentTarget.value = "";
                    }} />
                  <p className="tbc-note">Saved shapes appear in the universal selector’s Biomorphic column. Choose several there to fill the field with a mixture. Saved shapes stay in this browser after refresh; download a backup for another device.</p>
                  {curveLibraryStatus && <p className="tbc-note" role="status">{curveLibraryStatus}</p>}
                </div>
              </div>
            </div>
            <footer className="tbc-bezier-foot">
              <span className="tbc-shape-dialog-note">The selected shape updates immediately; the large preview does not move the main canvas.</span>
              <button type="button" className="tbc-button" onClick={() => setCurvePreviewOpen(false)}>Done</button>
            </footer>
          </div>
        </div>
      )}

      <section className="tbc-group category-objects" aria-label="Universal direction">
        <Slider label="Universal randomize direction" ariaLabel="Universal randomize direction"
          value={selectedOnly ? selectedBody?.directionRandomization ?? settings.directionRandomization : settings.directionRandomization} min={0} max={100} step={1}
          display={`${selectedOnly && selectedBody ? selectedBody.directionRandomization : settings.directionRandomization}%`}
          disabled={selectedOnly && !selectedBody}
          onChange={directionRandomization => onPatch({ directionRandomization })} />
        <p className="tbc-note">{selectedOnly
          ? "Changes only the selected object's heading and travel direction, without changing its speed."
          : "Spreads object headings and travel directions without changing speed: 0% adds no variation, 100% allows every direction. Also changes rocket thrust direction."}</p>
      </section>

      <section className="tbc-group category-objects" aria-label="Universal object shape">
        <span className="tbc-group-title">Universal object type</span>
        <button
          type="button"
          className="tbc-shape-trigger"
          aria-label="Universal object type"
          aria-haspopup="dialog"
          aria-expanded={shapePickerOpen}
          disabled={selectedOnly && !selectedBody}
          onClick={openShapePicker}
        >
          {selectedOnly ? "Selected shape" : "Choose shape mix"} · {universalShapeSummary}
        </button>
        <p className="tbc-note">{selectedOnly
          ? "Changes only the selected object's shape."
          : "Changes every existing object and the balanced mix used for new placements, dispersal and the object budget."}</p>
        {shapePickerOpen && (
          <div className="tbc-shape-overlay" onClick={() => setShapePickerOpen(false)}>
            <div
              className="tbc-shape-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="tbc-shape-dialog-title"
              onClick={event => event.stopPropagation()}
              onKeyDown={event => {
                if (event.key === "Escape") setShapePickerOpen(false);
              }}
            >
              <header className="tbc-shape-dialog-head">
                <div>
                  <h3 id="tbc-shape-dialog-title" className="tbc-shape-dialog-title">Choose object shapes</h3>
                  <p className="tbc-shape-dialog-note">Selected types are distributed as evenly as possible across existing and new objects.</p>
                </div>
                <button type="button" className="tbc-button" aria-label="Close shape picker" onClick={() => setShapePickerOpen(false)}>Close</button>
              </header>
              <div className="tbc-shape-dialog-tools">
                <label className="tbc-check">
                  <input
                    type="checkbox"
                    aria-label="Choose multiple object shapes"
                    checked={chooseMultipleShapes && !selectedOnly}
                    disabled={selectedOnly}
                    onChange={event => {
                      const enabled = event.currentTarget.checked;
                      setChooseMultipleShapes(enabled);
                      if (!enabled && draftShapeKinds.length > 1) setDraftShapeKinds([draftShapeKinds[0]]);
                    }}
                  />
                  <span>Choose multiple</span>
                </label>
                {selectedOnly && <span className="tbc-shape-dialog-note">Selected-object mode uses one shape at a time.</span>}
                <span className="tbc-shape-count">{draftShapeKinds.length} chosen</span>
              </div>
              <div className="tbc-shape-columns">
                <section className="tbc-shape-category" aria-label="Biomorphic">
                  <h4 className="tbc-shape-category-title">Biomorphic</h4>
                  {!savedCurveShapes.length && <p className="tbc-note">Convert a selected object to Bézier, then save it here.</p>}
                  <div className="tbc-shape-grid">
                    {savedCurveShapes.map(shape => {
                      const value = bezierShapeSelection(shape.id);
                      return <button key={shape.id} type="button" className="tbc-shape-choice"
                        aria-pressed={draftShapeKinds.includes(value)} onClick={() => toggleDraftShape(value)}>
                        <ShapePreview kind={value} />
                        <span>{shape.name}</span>
                      </button>;
                    })}
                  </div>
                </section>
                {BODY_SHAPE_CATEGORIES.map(category => {
                  const options = BODY_SHAPE_OPTIONS.filter(option => option.category === category);
                  return (
                    <section className="tbc-shape-category" key={category} aria-label={category}>
                      <div className="tbc-shape-category-head">
                        <h4 className="tbc-shape-category-title">{category}</h4>
                        <div className="tbc-shape-category-actions">
                          <button type="button" className="tbc-shape-mini" disabled={!chooseMultipleShapes || selectedOnly}
                            onClick={() => setDraftShapeKinds(current => Array.from(new Set([...current, ...options.map(option => option.value)])))}>All</button>
                          <button type="button" className="tbc-shape-mini" disabled={!chooseMultipleShapes || selectedOnly}
                            onClick={() => setDraftShapeKinds(current => current.filter(value => !options.some(option => option.value === value)))}>Clear</button>
                        </div>
                      </div>
                      <div className="tbc-shape-grid">
                        {options.map(option => (
                          <button
                            key={option.value}
                            type="button"
                            className="tbc-shape-choice"
                            aria-pressed={draftShapeKinds.includes(option.value)}
                            onClick={() => toggleDraftShape(option.value)}
                          >
                            <ShapePreview kind={option.value} />
                            <span>{option.label}</span>
                          </button>
                        ))}
                      </div>
                    </section>
                  );
                })}
              </div>
              <footer className="tbc-shape-dialog-foot">
                <span className="tbc-shape-count">
                  {draftShapeKinds.length ? `${draftShapeKinds.length} selected · equal-area silhouettes` : "Choose at least one shape"}
                </span>
                <div className="tbc-shape-category-actions">
                  <button type="button" className="tbc-button"
                    disabled={draftShapeKinds.length !== 1}
                    onClick={() => {
                      const selection = draftShapeKinds[0];
                      if (!selection) return;
                      const variant = getBezierShapeVariant(selection);
                      const label = variant?.name ?? BODY_SHAPE_OPTIONS.find(option => option.value === selection)?.label ?? "Shape";
                      setCurveSaveName(`Biomorphic ${label}`);
                      setSavedCurveId("");
                      if (selectedOnly) onUniversalKind(selection);
                      else onUniversalKinds([selection]);
                      onConvertKindToBezier(selection);
                      setShapePickerOpen(false);
                      setCurvePreviewOpen(true);
                    }}>Convert to Biomorphic</button>
                  <button type="button" className="tbc-button" onClick={() => setShapePickerOpen(false)}>Cancel</button>
                  <button type="button" className="tbc-button" disabled={!draftShapeKinds.length} onClick={applyShapePicker}>Use selected shapes</button>
                </div>
              </footer>
            </div>
          </div>
        )}
      </section>

      <section className="tbc-group category-objects" aria-label="Shape and size randomization">
        <p className="tbc-note">The shape mix above is used consistently for random dispersal, new placements and budget changes.</p>
        <label className="tbc-check">
          <input
            type="checkbox"
            aria-label="Randomize object sizes"
            checked={varyRandomSizes}
            onChange={(event) => onRandomizationPatch({ varyRandomSizes: event.currentTarget.checked })}
          />
          <span>Randomize object sizes</span>
        </label>
        {varyRandomSizes && (
          <>
            <Slider
              label="Minimum size"
              ariaLabel="Minimum random object size"
              value={minimumSizePercent}
              min={10}
              max={100}
              step={1}
              display={`${minimumSizePercent}% of universal size`}
              onChange={(value) => {
                onRandomizationPatch({ minimumSizePercent: value, maximumSizePercent: Math.max(value, maximumSizePercent) });
              }}
            />
            <Slider
              label="Maximum size"
              ariaLabel="Maximum random object size"
              value={maximumSizePercent}
              min={10}
              max={300}
              step={1}
              display={`${maximumSizePercent}% of universal size`}
              onChange={(value) => {
                onRandomizationPatch({ maximumSizePercent: value, minimumSizePercent: Math.min(value, minimumSizePercent) });
              }}
            />
          </>
        )}
        <label className="tbc-check">
          <input
            type="checkbox"
            aria-label="Reduce number to fit"
            checked={reduceCountToFit}
            onChange={(event) => onRandomizationPatch({ reduceCountToFit: event.currentTarget.checked })}
          />
          <span>Reduce number to fit</span>
        </label>
        <button type="button" className="tbc-button" aria-label="Rebalance shapes and sizes"
          disabled={!bodyCount || !randomizationOptions.kinds.length}
          onClick={() => onRandomizeExisting(randomizationOptions)}>
          Rebalance shapes and sizes
        </button>
        <p className="tbc-note">Size percentages are relative to Universal object size. Random sizes apply to new dispersals and this rebalance action.</p>
      </section>

      <section className="tbc-group category-objects" aria-labelledby="tbc-shape-title">
        <h3 className="tbc-group-title" id="tbc-shape-title">New body</h3>
        <p className="tbc-note">
          New placements use {visibleUniversalKinds.length === 1 ? universalShapeSummary : `the balanced ${visibleUniversalKinds.length}-shape mix`}.
          Change the shape mix in the blue box above.
        </p>
        <Slider
          label="Size"
          ariaLabel="New body size"
          value={settings.size}
          min={20}
          max={120}
          step={1}
          display={`${settings.size} units`}
          onChange={(size) => onPatch({ size })}
        />
        {activeShapeKind === "polygon" && (
          <Slider
            label="Polygon sides"
            ariaLabel="New regular polygon side count"
            value={settings.polygonSides}
            min={3}
            max={20}
            step={1}
            display={String(settings.polygonSides)}
            onChange={(polygonSides) => onPatch({ polygonSides })}
          />
        )}
        {activeShapeKind === "chamfer" && (
          <Slider
            label="Chamfer"
            ariaLabel="New body chamfer"
            value={settings.chamfer}
            min={0}
            max={25}
            step={1}
            display={`${settings.chamfer} units`}
            onChange={(chamfer) => onPatch({ chamfer })}
          />
        )}
        <Slider
          label="Density"
          ariaLabel="New body density"
          value={settings.density}
          min={0.0005}
          max={0.005}
          step={0.0001}
          display={settings.density.toFixed(4)}
          onChange={(density) => onPatch({ density })}
        />
        <p className="tbc-note">Density sets the baseline for new bodies. Universal object weight scales existing and new bodies; size, chamfer, and polygon sides apply to new bodies.</p>
        {(activeShapeKind === "concave" ||
          activeShapeKind === "ushape" ||
          activeShapeKind === "star" ||
          activeShapeKind === "star6" ||
          activeShapeKind === "arrow" ||
          activeShapeKind === "chevron") && (
          <aside className="tbc-concave-note">
            Concave L/U, stars, arrows, and chevrons use Matter compound bodies built from decomposed vertices, not a convex hull. Concave bodies require poly-decomp.
          </aside>
        )}
      </section>

      <h3 className="tf-menu-category category-appearance" id="tf-menu-appearance" tabIndex={-1}>Object appearance</h3>
      <section className="tbc-group category-appearance" aria-label="Object opacity">
        <Slider label="Universal object opacity" ariaLabel="Universal object opacity"
          value={selectedOnly ? selectedBody?.opacity ?? settings.objectOpacity : settings.objectOpacity} min={0} max={100} step={1}
          display={`${selectedOnly && selectedBody ? selectedBody.opacity : settings.objectOpacity}%`}
          disabled={selectedOnly && !selectedBody}
          onChange={objectOpacity => onPatch({ objectOpacity })} />
        <p className="tbc-note">{selectedOnly
          ? "Fades only the selected object's fill, outline and direction marks."
          : "Fades object fills, outlines and direction marks together. Trails and field graphics keep their own opacity."}</p>
      </section>
      <section className="tbc-group category-appearance" aria-labelledby="tbc-colors-title">
        <h3 className="tbc-group-title" id="tbc-colors-title">Object coloring</h3>
        {!selectedOnly ? <>
          <label className="tbc-check">
            <input
              type="checkbox"
              aria-label="Use universal color override"
              checked={settings.universalColorOverride}
              onChange={event => onPatch({ universalColorOverride: event.currentTarget.checked })}
            />
            <span>Override every object with one color</span>
          </label>
          <label className="tbc-color">
            <span>Universal object color</span>
            <input type="color" aria-label="Universal object color" value={settings.universalColor}
              onChange={event => updateUniversalColor(event.currentTarget.value)} />
          </label>
          <p className="tbc-note">This temporary override leaves shape and individual colors intact; turn it off to restore them.</p>
        </> : <p className="tbc-note">Set the selected object’s color in the neon box above. Palette assignment remains shared.</p>}
        <label className="tbc-select-label">
          <span>Color assignment</span>
          <select
            className="tbc-select"
            aria-label="Object color assignment"
            value={settings.objectColorMode}
            onChange={event => onPatch({ objectColorMode: event.currentTarget.value as ObjectColorMode })}
          >
            <option value="shape">Fixed color by shape</option>
            <option value="palette">Random palette</option>
          </select>
        </label>
        {settings.objectColorMode === "shape" ? (
          <>
            <label className="tbc-select-label">
              <span>Colors by shape</span>
              <select className="tbc-select" aria-label="Colors by shape" value={settings.shapeColorMode ?? "manual"}
                onChange={event => chooseShapeColorMode(event.currentTarget.value as ShapeColorMode)}>
                <option value="manual">Manual colors</option>
                <option value="auto-monochrome">Auto monochrome</option>
                <option value="auto-palette">Auto palette by type</option>
              </select>
            </label>
            {settings.shapeColorMode === "auto-palette" && <label className="tbc-select-label">
              <span>Palette preset</span>
              <select className="tbc-select" aria-label="Palette preset" value={settings.palettePreset}
                onChange={event => choosePalettePreset(event.currentTarget.value as ObjectColorPreset)}>
                {Object.entries(OBJECT_COLOR_PRESETS).map(([value, preset]) =>
                  <option key={value} value={value}>{preset.label}</option>)}
                <option value="monochromatic">Monochromatic · universal color</option>
                <option value="custom">Custom</option>
              </select>
            </label>}
            <label className="tbc-check" style={{ border: "2px solid #2979ff", padding: "10px", borderRadius: 6, fontWeight: 700 }}>
              <input type="checkbox" aria-label="Directional gradient fill" checked={settings.directionalGradient}
                onChange={event => onPatch({ directionalGradient: event.currentTarget.checked })} />
              <span>Directional coloring · Gradation</span>
            </label>
            {settings.running && settings.fastLivePreview === true && <p className="tbc-note">
              Fast live view hides opacity and directional coloring during motion. Use Freeze &amp; finalize above to see the finished appearance, or turn Fast live view off. JPEG always includes your full appearance settings.
            </p>}
            {settings.shapeColorMode !== "manual" && settings.shapeColorMode && <>
              <button type="button" className="tbc-button"
                onClick={() => chooseShapeColorMode(settings.shapeColorMode)}>Apply colors to chosen shape types</button>
              <p className="tbc-note">One consistent color per chosen type. Auto monochrome uses shades of the Universal object color; Auto palette distributes the preset by type. Reapply after changing the chosen types. Individual overrides remain intact.</p>
            </>}
            <label className="tbc-select-label">
              <span>Shape type to color</span>
              <select className="tbc-select" aria-label="Color shape type" value={colorShapeKind}
                onChange={event => setColorShapeKind(event.currentTarget.value as BodyKind)}>
                {BODY_SHAPE_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>
            <label className="tbc-color">
              <span>{BODY_SHAPE_OPTIONS.find(option => option.value === colorShapeKind)?.label ?? "Selected shape"} color</span>
              <input
                type="color"
                aria-label={`${BODY_SHAPE_OPTIONS.find(option => option.value === colorShapeKind)?.label ?? "Selected shape"} color`}
                value={settings.shapeColors[colorShapeKind] ?? settings.color}
                onChange={event => {
                  const color = event.currentTarget.value;
                  onPatch({ color, shapeColors: { ...settings.shapeColors, [colorShapeKind]: color } });
                }}
              />
            </label>
            <p className="tbc-note">Gradation uses lighter and darker tones of this type’s color, following rotation—not movement. Universal and individual color overrides stay solid.</p>
            <p className="tbc-note">This sets the default for all existing and new objects of the chosen type, unless an object override is set.</p>
          </>
        ) : (
          <>
            <label className="tbc-select-label">
              <span>Palette preset</span>
              <select
                className="tbc-select"
                aria-label="Palette preset"
                value={settings.palettePreset}
                onChange={event => choosePalettePreset(event.currentTarget.value as ObjectColorPreset)}
              >
                {Object.entries(OBJECT_COLOR_PRESETS).map(([value, preset]) => (
                  <option key={value} value={value}>{preset.label}</option>
                ))}
                <option value="monochromatic">Monochromatic · universal color</option>
                <option value="custom">Custom</option>
              </select>
            </label>
            <label className="tbc-check" style={{ border: "2px solid #2979ff", padding: "10px", borderRadius: 6, fontWeight: 700 }}>
              <input
                type="checkbox"
                aria-label="Directional gradient fill"
                checked={settings.directionalGradient}
                onChange={event => onPatch({ directionalGradient: event.currentTarget.checked })}
              />
              <span>Directional coloring · Gradation</span>
            </label>
            {settings.running && settings.fastLivePreview === true && <p className="tbc-note">
              Fast live view hides opacity and directional coloring during motion. Use Freeze &amp; finalize above to see the finished appearance, or turn Fast live view off. JPEG always includes your full appearance settings.
            </p>}
            <p className="tbc-note">Blends the selected palette along each object’s rotation—not movement. Universal and individual color overrides stay solid.</p>
            <Slider
              label="Palette size"
              ariaLabel="Palette size"
              value={settings.paletteSize}
              min={3}
              max={16}
              step={1}
              display={`${settings.paletteSize} colors`}
              onChange={resizePalette}
            />
            <div className="tbc-palette" aria-label="Custom palette colors">
              {settings.paletteColors.map((color, index) => (
                <label className="tbc-palette-row" key={index}>
                  <span>Palette color {index + 1}</span>
                  <input
                    type="color"
                    aria-label={`Palette color ${index + 1}`}
                    value={color}
                    onChange={event => {
                      const paletteColors = [...settings.paletteColors];
                      paletteColors[index] = event.currentTarget.value;
                      updateCustomPalette(paletteColors);
                    }}
                  />
                  <button
                    className="tbc-palette-remove"
                    type="button"
                    aria-label={`Delete color ${index + 1} from palette`}
                    disabled={settings.paletteColors.length <= 3}
                    onClick={() => updateCustomPalette(
                      settings.paletteColors.filter((_, colorIndex) => colorIndex !== index),
                    )}
                  >×</button>
                </label>
              ))}
            </div>
            <button
              className="tbc-button"
              type="button"
              aria-label="Add palette color"
              disabled={settings.paletteColors.length >= 16}
              onClick={() => updateCustomPalette([...settings.paletteColors, "#ffffff"])}
            >Add palette color</button>
            <p className="tbc-note">Choose 3–16 colors. Tibetan tapestry and Organic palettes are included; monochromatic shades follow the Universal object color. Palette colors are randomized across existing and new objects.</p>
          </>
        )}
        <div className="tbc-group">
          <label className="tbc-check">
            <input
              type="checkbox"
              aria-label="Override selected object color"
              checked={selectedBody?.colorOverride !== null && selectedBody?.colorOverride !== undefined}
              disabled={!selectedBody}
              onChange={event => onSelectedBodyColor(event.currentTarget.checked ? selectedBody?.baseColor ?? null : null)}
            />
            <span>Use an individual color for selected object</span>
          </label>
          <label className="tbc-color">
            <span>{selectedBody
              ? `Selected ${BODY_SHAPE_OPTIONS.find(option => option.value === selectedBody.kind)?.label.toLowerCase()} color`
              : "Selected object color"}</span>
            <input
              type="color"
              aria-label="Selected object color"
              value={selectedBody?.colorOverride ?? selectedBody?.baseColor ?? "#ffffff"}
              disabled={!selectedBody || selectedBody.colorOverride === null}
              onChange={event => onSelectedBodyColor(event.currentTarget.value)}
            />
          </label>
          <p className="tbc-note">{selectedBody
            ? "Its individual color takes priority over its type or palette color; the universal override temporarily masks both."
            : "Select a body on the canvas to give it an individual color."}</p>
        </div>
      </section>

      <section className="tbc-group category-appearance" aria-label="Object line appearance">
        <h3 className="tbc-group-title">Object lines</h3>
        <Slider
          label="Object outline width"
          ariaLabel="Object outline width"
          value={selectedOnly ? selectedBody?.outlineWidth ?? settings.bodyOutlineWidth : settings.bodyOutlineWidth}
          min={0}
          max={111}
          step={1}
          display={`${selectedOnly && selectedBody ? selectedBody.outlineWidth : settings.bodyOutlineWidth}px`}
          disabled={selectedOnly && !selectedBody}
          onChange={bodyOutlineWidth => onPatch({ bodyOutlineWidth })}
        />
        <label className="tbc-color">
          <span>Object outline color</span>
          <input type="color" aria-label="Object outline color"
            value={selectedOnly ? selectedBody?.outlineColor ?? settings.bodyOutlineColor : settings.bodyOutlineColor}
            disabled={selectedOnly && !selectedBody}
            onChange={event => onPatch({ bodyOutlineColor: event.currentTarget.value })} />
        </label>
        <Slider
          label="Heading marker width"
          ariaLabel="Heading marker width"
          value={selectedOnly ? selectedBody?.headingWidth ?? settings.headingMarkerWidth : settings.headingMarkerWidth}
          min={0}
          max={111}
          step={1}
          display={`${selectedOnly && selectedBody ? selectedBody.headingWidth : settings.headingMarkerWidth}px`}
          disabled={selectedOnly && !selectedBody}
          onChange={headingMarkerWidth => onPatch({ headingMarkerWidth })}
        />
        <label className="tbc-check">
          <input
            type="checkbox"
            aria-label="Show direction arrows"
            checked={selectedOnly ? selectedBody?.showHeading ?? settings.showHeadingMarkers : settings.showHeadingMarkers}
            disabled={selectedOnly && !selectedBody}
            onChange={event => onPatch({ showHeadingMarkers: event.currentTarget.checked })}
          />
          <span>Show direction arrows</span>
        </label>
        <label className="tbc-color">
          <span>Heading marker color</span>
          <input type="color" aria-label="Heading marker color"
            value={selectedOnly ? selectedBody?.headingColor ?? settings.headingMarkerColor : settings.headingMarkerColor}
            disabled={selectedOnly && !selectedBody}
            onChange={event => onPatch({ headingMarkerColor: event.currentTarget.value })} />
        </label>
        <p className="tbc-note">Set either width to 0 to hide that line. The heading marker shows which way each object faces.</p>
      </section>

      <h3 className="tf-menu-category category-motion" id="tf-menu-motion" tabIndex={-1}>Motion &amp; interaction</h3>
      <section className="tbc-group category-motion" aria-labelledby="tbc-physics-title">
        <h3 className="tbc-group-title" id="tbc-physics-title">Physics</h3>
        <Slider
          label="Bounce"
          ariaLabel="Bounce"
          value={settings.bounce}
          min={0}
          max={1}
          step={0.01}
          display={settings.bounce.toFixed(2)}
          onChange={(bounce) => onPatch({ bounce })}
        />
        <Slider
          label="Friction"
          ariaLabel="Friction"
          value={settings.friction}
          min={0}
          max={1}
          step={0.01}
          display={settings.friction.toFixed(2)}
          onChange={(friction) => onPatch({ friction })}
        />
        <Slider
          label="Air drag"
          ariaLabel="Air drag"
          value={settings.airDrag}
          min={0}
          max={0.08}
          step={0.001}
          display={settings.airDrag.toFixed(3)}
          onChange={(airDrag) => onPatch({ airDrag })}
        />
        <Slider
          label="Rocket exhaust"
          ariaLabel="Rocket exhaust"
          value={settings.rocketThrust}
          min={0}
          max={100}
          step={1}
          display={settings.rocketThrust === 0 ? "Off" : `${settings.rocketThrust}%`}
          onChange={(rocketThrust) => onPatch({ rocketThrust })}
        />
        <p className="tbc-note">Continuously pushes each object along its current facing direction. Objects turn only through their existing motion and collisions; there are no aim controls.</p>
      </section>

      <section className="tbc-group category-motion" aria-label="Mutual gravity">
        <h3 className="tbc-group-title">Mutual gravity</h3>
        <label className="tbc-check">
          <input
            type="checkbox"
            aria-label="Objects attract or repel each other"
            checked={settings.mutualGravityEnabled}
            onChange={event => onPatch({ mutualGravityEnabled: event.currentTarget.checked })}
          />
          <span>Objects attract or repel each other</span>
        </label>
        <Slider
          label="Mutual gravity strength"
          ariaLabel="Mutual gravity strength"
          value={Math.round(settings.mutualGravityStrength * 100)}
          min={-400}
          max={400}
          step={1}
          zeroSnap={10}
          display={`${Math.round(settings.mutualGravityStrength * 100)}%`}
          onChange={percent => onPatch({ mutualGravityStrength: percent / 100 })}
        />
        <p className="tbc-note">Positive overall strength follows each object's setting; negative strength repels every pair. At 0%, universal-only pairs are idle, but pairs involving a respected individual setting still act. Turn off object-to-object gravity to stop every pair. Uses object mass independently of fixed field points.</p>
      </section>

      <section className="tbc-group category-motion" aria-label="Bumper response">
        <h3 className="tbc-group-title">Bumper response</h3>
        <Slider label="Finger / mouse bounce" ariaLabel="Finger or mouse bounce" value={Math.round(settings.pointerBounce * 100)}
          min={0} max={100} step={1} display={`${Math.round(settings.pointerBounce * 100)}%`}
          onChange={value => onPatch({ pointerBounce: value / 100 })} />
        <p className="tbc-note">Use the Selection toggle above the canvas. Selection On lets you grab and flick bodies; Selection Off shows a circular bumper with crosshairs wherever you hold, including over objects. It pushes while physics is running and disappears on release. Zero gives a soft stop; 100% gives a lively rebound.</p>
      </section>

      <section className="tbc-group category-objects" aria-label="Random dispersal">
        <h3 className="tbc-group-title">Random dispersal</h3>
        <Slider
          label="Number to add"
          ariaLabel="Random dispersal count"
          value={dispersalCount}
          min={1}
          max={200}
          step={1}
          display={String(dispersalCount)}
          onChange={onDispersalCount}
        />
        <button type="button" className="tbc-button" aria-label={isDispersing ? "Cancel random dispersal" : bodyCount >= settings.objectLimit ? "Object budget reached" : visibleUniversalKinds.length > 1 ? "Randomly disperse chosen shape mix" : "Randomly disperse selected shape"}
          disabled={bodyCount >= settings.objectLimit && !isDispersing} onClick={isDispersing ? onCancelDisperse : () => onDisperse(randomizationOptions)}>
          {isDispersing ? "Cancel dispersal" : bodyCount >= settings.objectLimit ? "Object budget reached" : visibleUniversalKinds.length > 1 ? "Disperse chosen shape mix" : "Disperse selected shape"}
        </button>
        <p className="tbc-note">Adds new objects while keeping existing ones. With “Reduce number to fit” on, the batch stops when no clear collision space is found.</p>
        <p className="tbc-note" role="status" aria-live="polite">{dispersalStatus}</p>
      </section>
      <label className="tbc-check">
        <input type="checkbox" aria-label="Show objects" checked={showBodies} onChange={event => onShowBodies(event.currentTarget.checked)} />
        <span>Show objects</span>
      </label>

      <label className="tbc-check">
        <input
          type="checkbox"
          aria-label="Lock warp field attractors and repellers"
          checked={settings.lockField}
          onChange={(event) => onPatch({ lockField: event.currentTarget.checked })}
        />
        <span>Lock warp field attractors/repellers</span>
      </label>
      <div className="tbc-performance" data-level={performanceLevel} role="status" aria-live="polite">
        {performanceMessage}
      </div>
      <h3 className="tf-menu-category category-trails" id="tf-menu-trails" tabIndex={-1}>Trails</h3>
      <section className="tbc-group category-trails" aria-label="Object trails">
        <h3 className="tbc-group-title">Motion trails · paint layer</h3>
        <label className="tbc-check">
          <input type="checkbox" aria-label="Leave motion trails" checked={trails.enabled}
            onChange={event => onTrailPatch({ enabled: event.currentTarget.checked })} />
          <span>Leave motion trails</span>
        </label>
        <label className="tbc-check">
          <input type="checkbox" aria-label="Show motion trails" checked={trails.visible}
            onChange={event => onTrailPatch({ visible: event.currentTarget.checked })} />
          <span>Show motion trails</span>
        </label>
        <label className="tbc-select-label">
          <span>Trail style</span>
          <select className="tbc-select" aria-label="Trail style" value={trails.mode}
            onChange={event => onTrailPatch({ mode: event.currentTarget.value as TrailMode })}>
            <option value="dots">Speed-spaced dots</option>
            <option value="line">Connected line</option>
            <option value="shape">Object-shaped imprints</option>
          </select>
        </label>
        <Slider label="Trail sample interval" ariaLabel="Trail sample interval" value={trails.intervalMs}
          min={60} max={1000} step={20} display={`${trails.intervalMs} ms`}
          onChange={intervalMs => onTrailPatch({ intervalMs })} />
        <p className="tbc-note">Samples are time-spaced: faster motion leaves larger gaps. Line and shape trails connect/ stamp successive samples.</p>
        <label className="tbc-select-label">
          <span>Trail coloring</span>
          <select className="tbc-select" aria-label="Trail coloring" value={trails.colorMode}
            onChange={event => onTrailPatch({ colorMode: event.currentTarget.value as TrailColorMode })}>
            <option value="fixed">Fixed / object color</option>
            <option value="speed">Speed: slow → fast</option>
            <option value="curvature">Curvature: straight → tight turns</option>
          </select>
        </label>
        {trails.colorMode !== "fixed" && !trails.useObjectColors && <>
          <label className="tbc-color">
            <span>{trails.colorMode === "speed" ? "Slow color" : "Straight-path color"}</span>
            <input type="color" aria-label="Trail low color" value={trails.lowColor}
              onChange={event => onTrailPatch({ lowColor: event.currentTarget.value })} />
          </label>
          <label className="tbc-color">
            <span>{trails.colorMode === "speed" ? "Fast color" : "Tight-turn color"}</span>
            <input type="color" aria-label="Trail high color" value={trails.highColor}
              onChange={event => onTrailPatch({ highColor: event.currentTarget.value })} />
          </label>
          <Slider label="Color response" ariaLabel="Trail color response" value={trails.colorResponse}
            min={.1} max={5} step={.1} display={`${trails.colorResponse.toFixed(1)}×`}
            onChange={colorResponse => onTrailPatch({ colorResponse })} />
          <p className="tbc-note">Recolors existing and new marks in all three trail styles. Higher response reaches the second color sooner.</p>
        </>}
        {trails.mode === "line" && <>
          <label className="tbc-check">
            <input type="checkbox" aria-label="Vary line width with motion" checked={trails.widthByMotion}
              onChange={event => onTrailPatch({ widthByMotion: event.currentTarget.checked })} />
            <span>Vary line width with motion</span>
          </label>
          <label className="tbc-check">
            <input type="checkbox" aria-label="Scale trail width with object size" checked={trails.widthByObjectSize}
              onChange={event => onTrailPatch({ widthByObjectSize: event.currentTarget.checked })} />
            <span>Scale trail width with object size</span>
          </label>
          {trails.widthByObjectSize && (
            <p className="tbc-note">Scales the full width range with each object. Existing and new marks follow current size; the result is capped at 77 px.</p>
          )}
          {trails.widthByMotion && <>
            <label className="tbc-select-label">
              <span>Line width response</span>
              <select className="tbc-select" aria-label="Line width response" value={trails.widthMode}
                onChange={event => onTrailPatch({ widthMode: event.currentTarget.value as TrailWidthMode })}>
                <option value="speed">Velocity</option>
                <option value="curvature">Curvature</option>
              </select>
            </label>
            <Slider label="Minimum line width" ariaLabel="Minimum line width" value={trails.minLineWidth}
              min={0} max={Math.min(11, trails.maxLineWidth)} step={0.5} display={`${trails.minLineWidth.toFixed(1)} px`}
              onChange={minLineWidth => onTrailPatch({ minLineWidth })} />
            <Slider label="Maximum line width" ariaLabel="Maximum line width" value={trails.maxLineWidth}
              min={trails.minLineWidth} max={77} step={0.5} display={`${trails.maxLineWidth.toFixed(1)} px`}
              onChange={maxLineWidth => onTrailPatch({ maxLineWidth })} />
            <p className="tbc-note">Slow or straight segments use the minimum; faster or tighter segments approach the maximum.</p>
          </>}
        </>}
        {!(trails.mode === "line" && trails.widthByMotion) && (
          <Slider label="Trail line / dot width" ariaLabel="Trail line or dot width" value={trails.width}
            min={0.5} max={30} step={0.5} display={`${trails.width.toFixed(1)} px`}
            onChange={width => onTrailPatch({ width })} />
        )}
        <Slider label="Trail opacity" ariaLabel="Trail opacity" value={trails.opacity}
          min={0} max={100} step={1} display={`${trails.opacity}%`}
          onChange={opacity => onTrailPatch({ opacity })} />
        {(
          <label className="tbc-check">
            <input type="checkbox" aria-label="Use object colors for trails" checked={trails.useObjectColors}
              onChange={event => onTrailPatch({ useObjectColors: event.currentTarget.checked })} />
            <span>Use each object's color for trails</span>
          </label>
        )}
        {trails.colorMode !== "fixed" && trails.useObjectColors && <p className="tbc-note">
          Keeps each object's assigned color, shading it darker at low speed and lighter at high speed (or as curvature increases).
        </p>}
        {trails.colorMode === "fixed" && !trails.useObjectColors && <label className="tbc-color">
          <span>Trail color</span>
          <input type="color" aria-label="Trail color" value={trails.color}
            onChange={event => onTrailPatch({ color: event.currentTarget.value })} />
        </label>}
        <button type="button" className="tbc-button" aria-label="Clear trails" onClick={onClearTrails}>Clear trails</button>
        <p className="tbc-note">Trails are paint, not extra collision objects. Up to 20,000 marks are retained; oldest marks are dropped first.</p>
      </section>
      <p className="tbc-note">Lock protects source positions while dragging bodies; forces continue.</p>

      <div className="tbc-actions" aria-label="Simulation actions">
        <button
          type="button"
          className="tbc-button primary"
          aria-label={placing ? "Stop placing bodies" : "Place a body"}
          aria-pressed={placing}
          onClick={onPlace}
        >
          {placing ? "Placing bodies · tap stage" : "Place body"}
        </button>
        <button
          type="button"
          className="tbc-button"
          aria-label={settings.running ? "Pause simulation" : "Run simulation"}
          aria-pressed={settings.running}
          onClick={() => onPatch({ running: !settings.running })}
        >
          {settings.running ? "Pause" : "Run"}
        </button>
        <button type="button" className="tbc-button" aria-label="Advance simulation one step" onClick={onStep}>
          Step once
        </button>
        <button type="button" className="tbc-button" aria-label="Run collision demo" onClick={onDemo}>
          Collision demo
        </button>
        <button type="button" className="tbc-button danger" aria-label="Clear all bodies" onClick={onClear}>
          Clear bodies
        </button>
      </div>
      <p className="tbc-note">Collision demo replaces bodies and sets field strength to zero to isolate collisions. Restore field strength to make sources act on them.</p>
    </section>
  );
}
