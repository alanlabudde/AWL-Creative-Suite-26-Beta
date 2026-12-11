import type { FlyingWorldSettings } from "./FlyingWorldEngine";

export const defaultXrayAppearance = {
  xrayDofEnabled: true,
  xrayBlurTone: 0,
  xrayWireBrightness: 100,
  xrayWireColor: "#bbfff0",
  xrayWireWidth: 2,
  xraySkyOpacity: 30,
  xrayGroundMode: "monochrome" as "monochrome" | "grid",
  xrayGroundOpacity: 30,
  xrayGroundGridSpacing: 18,
  xrayWindEnabled: true,
  xrayDepthOpacityEnabled: false,
  xrayDepthNear: 8,
  xrayDepthFar: 800,
  xrayNearOpacity: 100,
  xrayFarOpacity: 35,
  xrayDepthTintEnabled: false,
  xrayNearTintColor: "#bbfff0",
  xrayFarTintColor: "#23434b",
  xrayDepthTintStrength: 50,
} satisfies Partial<FlyingWorldSettings>;

export type XrayAppearance = {
  [K in keyof typeof defaultXrayAppearance]: FlyingWorldSettings[K];
};

interface Props {
  enabled: boolean;
  onEnabledChange: (enabled: boolean) => void;
  value: XrayAppearance;
  onChange: (settings: XrayAppearance) => void;
  focusDistance: number;
  focusRange: number;
  blurStrength: number;
  onFocusDistanceChange: (value: number) => void;
  onFocusRangeChange: (value: number) => void;
  onBlurStrengthChange: (value: number) => void;
}

export default function XraySettings(props: Props) {
  const { value, onChange } = props;
  const set = <K extends keyof XrayAppearance,>(key: K, next: XrayAppearance[K]) =>
    onChange({ ...value, [key]: next });
  const range = (label: string, current: number, min: number, max: number, step: number,
    change: (next: number) => void, unit = "") => (
    <label className="fw-world-density-row">
      <span>{label}</span>
      <input aria-label={label} type="range" min={min} max={max} step={step}
        value={current} onChange={event => change(Number(event.currentTarget.value))} />
      <output>{Number(current.toFixed(1))}{unit}</output>
    </label>
  );
  const toggle = (label: string, current: boolean, change: (next: boolean) => void) => (
    <label className="fw-xray-check">
      <input type="checkbox" checked={current} onChange={event => change(event.currentTarget.checked)} />
      <span>{label}</span>
    </label>
  );
  const color = (label: string, current: string, change: (next: string) => void) => (
    <label className="fw-world-color-row">
      <span>{label}</span>
      <input aria-label={label} type="color" value={current}
        onChange={event => change(event.currentTarget.value)} />
      <output>{current.toUpperCase()}</output>
    </label>
  );
  return (
    <section className="fw-world-setting-card" aria-labelledby="fw-xray-title">
      <div className="fw-world-card-heading"><h3 id="fw-xray-title">X-Ray · depth & appearance</h3></div>
      {toggle("X-Ray world", props.enabled, props.onEnabledChange)}
      <p>These settings apply while X-Ray is on. Turning it off restores your original sky and terrain.</p>
      <h4>Shared wireframes</h4>
      {color("Wireframe color", value.xrayWireColor, next => set("xrayWireColor", next))}
      {range("Wireframe line width", value.xrayWireWidth, 1, 8, 0.25, next => set("xrayWireWidth", next), " px")}
      {range("Wireframe brightness", value.xrayWireBrightness, 100, 400, 1, next => set("xrayWireBrightness", next), "%")}
      <h4>Sky · inverted monochrome</h4>
      {range("Sky opacity", value.xraySkyOpacity, 0, 100, 1, next => set("xraySkyOpacity", next), "%")}
      <p>The inverted wire-color image is composited over a dark navy background, not over the original colored photo.</p>
      <h4>Terrain</h4>
      <label className="fw-world-color-row">
        <span>Terrain X-Ray style</span>
        <select aria-label="Terrain X-Ray style" value={value.xrayGroundMode}
          onChange={event => set("xrayGroundMode", event.currentTarget.value as XrayAppearance["xrayGroundMode"])}>
          <option value="monochrome">Inverted monochrome</option>
          <option value="grid">Grid following hills</option>
        </select>
      </label>
      {range("Terrain opacity", value.xrayGroundOpacity, 0, 100, 1, next => set("xrayGroundOpacity", next), "%")}
      {value.xrayGroundMode === "grid" &&
        range("Terrain grid spacing", value.xrayGroundGridSpacing, 4, 120, 1, next => set("xrayGroundGridSpacing", next), " m")}
      <h4>Wind</h4>
      {toggle("X-Ray wind arrows", value.xrayWindEnabled, next => set("xrayWindEnabled", next))}
      <p>Raise Wind strength on the controller to show the air currents. EZ steering stays stable; wind now adds drift.</p>
      <h4>Depth of field</h4>
      {toggle("Depth-of-field blur", value.xrayDofEnabled, next => set("xrayDofEnabled", next))}
      {range("Focus distance", props.focusDistance, 2, 500, 1, props.onFocusDistanceChange, " m")}
      {range("Sharp-zone width", props.focusRange, 2, 200, 1, props.onFocusRangeChange, " m")}
      {range("Blur strength", props.blurStrength, 0, 400, 1, props.onBlurStrengthChange, "%")}
      {range("Blur tone · dark / light", value.xrayBlurTone, -100, 100, 1, next => set("xrayBlurTone", next), "%")}
      <h4>Wireframe depth appearance</h4>
      {range("Depth range near", value.xrayDepthNear, 0, 2000, 1,
        next => onChange({ ...value, xrayDepthNear: next, xrayDepthFar: Math.max(next + 1, value.xrayDepthFar) }), " m")}
      {range("Depth range far", value.xrayDepthFar, 1, 3000, 1,
        next => onChange({ ...value, xrayDepthFar: next, xrayDepthNear: Math.min(next - 1, value.xrayDepthNear) }), " m")}
      {toggle("Opacity by depth", value.xrayDepthOpacityEnabled, next => set("xrayDepthOpacityEnabled", next))}
      {range("Near wire opacity", value.xrayNearOpacity, 0, 100, 1, next => set("xrayNearOpacity", next), "%")}
      {range("Far wire opacity", value.xrayFarOpacity, 0, 100, 1, next => set("xrayFarOpacity", next), "%")}
      {toggle("Tint by depth", value.xrayDepthTintEnabled, next => set("xrayDepthTintEnabled", next))}
      {color("Near tint", value.xrayNearTintColor, next => set("xrayNearTintColor", next))}
      {color("Far tint", value.xrayFarTintColor, next => set("xrayFarTintColor", next))}
      {range("Depth tint amount", value.xrayDepthTintStrength, 0, 100, 1, next => set("xrayDepthTintStrength", next), "%")}
      <p>Opacity and tint share their own distance range; changing them does not move the blur focus.</p>
    </section>
  );
}
