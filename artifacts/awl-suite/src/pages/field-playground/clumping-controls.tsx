import { useMemo, useState } from "react";
import {
  DEFAULT_CLUMPING_SETTINGS,
  planClumpSizes,
  type ClumpingMode,
  type ClumpingRule,
  type ClumpingSettings,
} from "./clumping";

type Props = {
  settings: ClumpingSettings;
  bodyCount: number;
  clumps: number;
  formingClumps: number;
  clumpedBodies: number;
  clumpBuildFailures: number;
  clumpBuildWarning: string | null;
  onMode: (mode: ClumpingMode) => void;
  onPatch: (patch: Partial<ClumpingSettings>) => void;
};

const RULES: { value: ClumpingRule; label: string }[] = [
  { value: "outline", label: "Outline / shape" },
  { value: "color", label: "Object color" },
  { value: "rotation", label: "Rotation" },
  { value: "size", label: "Object size" },
  { value: "gravity", label: "Attract / repel setting" },
];

function Slider({
  label, value, min, max, step = 1, display, disabled, onChange,
}: {
  label: string; value: number; min: number; max: number; step?: number;
  display: string; disabled?: boolean; onChange: (value: number) => void;
}) {
  const id = `clump-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  return (
    <label className="tf-clump-slider" htmlFor={id}>
      <span className="tf-clump-slider-head"><span>{label}</span><strong>{display}</strong></span>
      <input id={id} type="range" min={min} max={max} step={step} value={value}
        disabled={disabled} onChange={event => onChange(Number(event.currentTarget.value))} />
    </label>
  );
}

export default function ClumpingControls({
  settings, bodyCount, clumps, formingClumps, clumpedBodies, clumpBuildFailures, clumpBuildWarning, onMode, onPatch,
}: Props) {
  const [open, setOpen] = useState(false);
  const maximumSize = settings.maximumUsesBudget ? bodyCount : settings.maximumSize;
  const plan = useMemo(
    () => planClumpSizes(
      bodyCount,
      settings.groupSizePercent,
      settings.useEqualGroupPercentage ? 2 : settings.minimumSize,
      settings.useEqualGroupPercentage ? bodyCount : maximumSize,
      settings.useEqualGroupPercentage,
    ),
    [bodyCount, settings.groupSizePercent, settings.minimumSize, settings.useEqualGroupPercentage, maximumSize],
  );
  const targetText = plan.groups.length
    ? plan.groups.every(size => size === plan.groups[0])
      ? `${plan.groups.length} groups · ${plan.groups[0]} objects each`
      : `${plan.groups.length} groups · ${Math.min(...plan.groups)}–${Math.max(...plan.groups)} objects`
    : "No groups planned";
  const resetParameters = () => onPatch({
    formationMode: DEFAULT_CLUMPING_SETTINGS.formationMode,
    minimumSize: DEFAULT_CLUMPING_SETTINGS.minimumSize,
    maximumSize: DEFAULT_CLUMPING_SETTINGS.maximumSize,
    maximumUsesBudget: DEFAULT_CLUMPING_SETTINGS.maximumUsesBudget,
    useEqualGroupPercentage: DEFAULT_CLUMPING_SETTINGS.useEqualGroupPercentage,
    groupSizePercent: DEFAULT_CLUMPING_SETTINGS.groupSizePercent,
    matchBy: [],
    matchMode: "all",
    colorMode: DEFAULT_CLUMPING_SETTINGS.colorMode,
    rotationTolerance: DEFAULT_CLUMPING_SETTINGS.rotationTolerance,
    sizeTolerance: DEFAULT_CLUMPING_SETTINGS.sizeTolerance,
    cohesion: DEFAULT_CLUMPING_SETTINGS.cohesion,
    captureRange: DEFAULT_CLUMPING_SETTINGS.captureRange,
  });
  const toggleRule = (rule: ClumpingRule, checked: boolean) => {
    const matchBy = checked
      ? Array.from(new Set([...settings.matchBy, rule]))
      : settings.matchBy.filter(item => item !== rule);
    onPatch({ matchBy });
  };

  return (
    <>
      <div className="tf-clump-livebar" role="group" aria-label="Live clumping controls">
        <span className="tf-clump-live-label">CLUMPING</span>
        <button type="button" aria-pressed={settings.mode === "on"} onClick={() => onMode("on")}>CLUMP ON</button>
        <button type="button" aria-pressed={settings.mode === "continue"} onClick={() => onMode("continue")}>CONTINUE</button>
        <button type="button" aria-pressed={settings.mode === "off"} onClick={() => onMode("off")}>CLUMP OFF</button>
        <button type="button" className="tf-clump-open" aria-haspopup="dialog" onClick={() => setOpen(true)}>CLUMP PARAMETERS</button>
        <span className="tf-clump-live-status" aria-live="polite">
          {settings.mode === "on"
            ? `${formingClumps} forming · ${clumps} locked`
            : settings.mode === "continue"
              ? `${clumps} held · ${clumpedBodies} objects`
              : "Released"}
        </span>
        {settings.mode !== "off" && bodyCount >= 100 && (
          <p className="tf-clump-load-warning" role="status">
            High load: {bodyCount} active objects. Clumping and size/budget changes rebuild collision outlines and may pause the preview. Simpler shapes or a smaller budget are safer for large edits.
          </p>
        )}
        {clumpBuildFailures > 0 && (
          <p className="tf-clump-build-warning" role="alert">
            {clumpBuildWarning ?? `${clumpBuildFailures} clump outline could not be combined; those members remain separate.`}
          </p>
        )}
      </div>

      {open && (
        <div className="tf-clump-overlay" role="presentation" onMouseDown={event => {
          if (event.target === event.currentTarget) setOpen(false);
        }}>
          <section className="tf-clump-dialog" role="dialog" aria-modal="true"
            aria-labelledby="tf-clump-title" onKeyDown={event => {
              if (event.key === "Escape") setOpen(false);
            }}>
            <header className="tf-clump-dialog-head">
              <div>
                <p className="tf-clump-kicker">LIVE FORMATION RULES</p>
                <h2 id="tf-clump-title">Clump parameters</h2>
                <p className="tf-clump-subtitle">
                  Rules apply to the {bodyCount} objects currently on screen. Opening this window does not reset them.
                </p>
                {settings.mode !== "off" && bodyCount >= 100 && (
                  <p className="tf-clump-load-warning" role="status">
                    High load: complex outlines and large clumps can use substantial CPU and memory. Resizing or changing the budget rebuilds collision geometry; lower the budget or use simpler shapes first if the preview becomes unresponsive.
                  </p>
                )}
                {clumpBuildFailures > 0 && (
                  <p className="tf-clump-build-warning" role="alert">
                    {clumpBuildWarning ?? `${clumpBuildFailures} clump outline could not be combined; those members remain separate.`}
                  </p>
                )}
              </div>
              <button type="button" className="tf-clump-close" onClick={() => setOpen(false)} aria-label="Close clump parameters">Close</button>
            </header>
            <div className="tf-clump-dialog-body">
              <section className="tf-clump-section" aria-labelledby="tf-clump-size-heading">
                <div className="tf-clump-section-title">
                  <div><span>01</span><h3 id="tf-clump-size-heading">Group sizing</h3></div>
                  <strong>{targetText}</strong>
                </div>
                <p className="tf-clump-explain">
                  Choose one sizing method. Min/max makes varied group sizes; equal-group percentage divides the current on-screen count evenly.
                </p>
                <label className="tf-clump-check">
                  <input type="checkbox" checked={settings.useEqualGroupPercentage}
                    onChange={event => onPatch({ useEqualGroupPercentage: event.currentTarget.checked })} />
                  <span>Use equal-group percentage instead of min/max</span>
                </label>
                {settings.useEqualGroupPercentage ? (
                  <Slider label="Equal-group percentage" value={settings.groupSizePercent} min={0} max={100}
                    display={`${settings.groupSizePercent}%`}
                    onChange={groupSizePercent => onPatch({ groupSizePercent })} />
                ) : (
                  <>
                    <Slider label="Minimum objects per clump" value={settings.minimumSize} min={0} max={200}
                      display={settings.minimumSize === 0 ? "2 · smallest valid clump" : `${settings.minimumSize} objects`}
                      onChange={value => onPatch({
                        minimumSize: value,
                        ...(value > maximumSize && !settings.maximumUsesBudget ? { maximumSize: value } : {}),
                      })} />
                    <Slider label="Maximum objects per clump" value={maximumSize} min={0} max={200}
                      disabled={settings.maximumUsesBudget}
                      display={settings.maximumUsesBudget ? `${bodyCount} · current object count` : `${settings.maximumSize} objects`}
                      onChange={value => onPatch({
                        maximumSize: value,
                        maximumUsesBudget: false,
                        ...(settings.minimumSize > value ? { minimumSize: value } : {}),
                      })} />
                    <label className="tf-clump-check">
                      <input type="checkbox" checked={settings.maximumUsesBudget}
                        onChange={event => onPatch({ maximumUsesBudget: event.currentTarget.checked })} />
                      <span>Use the current on-screen count as the maximum clump size</span>
                    </label>
                  </>
                )}
                <p className="tf-clump-plan" role="status" aria-live="polite">
                  {plan.groups.length
                    ? `Planned from ${bodyCount} active objects: ${targetText}${plan.adjusted ? " · adjusted to fit the min/max limits" : ""}.`
                    : "No groups can form with these settings. A clump needs at least two objects."}
                </p>
              </section>

              <section className="tf-clump-section" aria-labelledby="tf-clump-match-heading">
                <div className="tf-clump-section-title"><div><span>02</span><h3 id="tf-clump-match-heading">Who can join</h3></div></div>
                <p className="tf-clump-explain">Leave every rule off to let all shapes join. Turn on rules to restrict which objects may form a group.</p>
                <div className="tf-clump-rules">
                  {RULES.map(rule => (
                    <label className="tf-clump-check" key={rule.value}>
                      <input type="checkbox" checked={settings.matchBy.includes(rule.value)}
                        onChange={event => toggleRule(rule.value, event.currentTarget.checked)} />
                      <span>{rule.label}</span>
                    </label>
                  ))}
                </div>
                <div className="tf-clump-choice-row" role="group" aria-label="Combine selected matching rules">
                  <button type="button" aria-pressed={settings.matchMode === "all"} onClick={() => onPatch({ matchMode: "all" })}>ALL selected rules</button>
                  <button type="button" aria-pressed={settings.matchMode === "any"} onClick={() => onPatch({ matchMode: "any" })}>ANY selected rule</button>
                </div>
                <div className="tf-clump-tolerances">
                  <Slider label="Rotation tolerance" value={settings.rotationTolerance} min={0} max={180} step={1}
                    display={`${settings.rotationTolerance}°`} disabled={!settings.matchBy.includes("rotation")}
                    onChange={rotationTolerance => onPatch({ rotationTolerance })} />
                  <Slider label="Size difference allowed" value={settings.sizeTolerance} min={0} max={100}
                    display={`${settings.sizeTolerance}%`} disabled={!settings.matchBy.includes("size")}
                    onChange={sizeTolerance => onPatch({ sizeTolerance })} />
                </div>
              </section>

              <section className="tf-clump-section" aria-labelledby="tf-clump-motion-heading">
                <div className="tf-clump-section-title"><div><span>03</span><h3 id="tf-clump-motion-heading">Gathering behavior</h3></div></div>
                <p className="tf-clump-explain">Choose whether clumping only recognizes contacts or actively pulls nearby objects together.</p>
                <div className="tf-clump-choice-row" role="group" aria-label="Clump formation method">
                  <button type="button" aria-pressed={settings.formationMode === "touching"}
                    onClick={() => onPatch({ formationMode: "touching" })}>Only group touching objects</button>
                  <button type="button" aria-pressed={settings.formationMode === "pull"}
                    onClick={() => onPatch({ formationMode: "pull" })}>Pull nearby objects together</button>
                </div>
                {settings.formationMode === "pull" ? (
                  <>
                    <Slider label="Clump pull" value={settings.cohesion} min={0} max={100}
                      display={`${settings.cohesion}%`} onChange={cohesion => onPatch({ cohesion })} />
                    <Slider label="Capture range · object diameters" value={settings.captureRange} min={1} max={6} step={0.1}
                      display={`${settings.captureRange.toFixed(1)}×`} onChange={captureRange => onPatch({ captureRange })} />
                  </>
                ) : (
                  <p className="tf-clump-note">
                    Compatible loose objects may attract within range, but become one rigid clump only after
                    real contact. The clump keeps its captured arrangement; it is not squeezed.
                  </p>
                )}
                <label className="tf-clump-color-control">
                  <span>Clump color cue</span>
                  <select value={settings.colorMode}
                    onChange={event => onPatch({ colorMode: event.currentTarget.value as ClumpingSettings["colorMode"] })}>
                    <option value="hue">Random hue shift</option>
                    <option value="complement">Complementary shift</option>
                    <option value="size-shade">Monochrome by group size</option>
                  </select>
                </label>
                <p className="tf-clump-note">
                  {settings.colorMode === "hue"
                    ? "Each clump gets its own random hue turn; every member keeps the same shift and its original color returns when released."
                    : settings.colorMode === "complement"
                      ? "Each clump gets its own complementary-color mix; every member keeps the same shift."
                      : "Each clump uses a shared gray shade: larger groups appear darker and smaller groups lighter."}
                  {" "}New groups still flash inverted once.
                </p>
                <p className="tf-clump-note">
                  Groups can continue accepting touching members up to the maximum size. Continue pauses new
                  recruitment; Clump Off releases all groups.
                </p>
              </section>
            </div>
            <footer className="tf-clump-dialog-foot">
              <span>{clumpedBodies} grouped · {bodyCount - clumpedBodies} singles · {clumps} locked · {formingClumps} forming</span>
              <div>
                <button type="button" onClick={resetParameters}>Reset parameters</button>
                <button type="button" className="tf-clump-done" onClick={() => setOpen(false)}>Done</button>
              </div>
            </footer>
          </section>
        </div>
      )}
    </>
  );
}
