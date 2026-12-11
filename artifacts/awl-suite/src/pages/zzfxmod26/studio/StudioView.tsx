import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from "react";
import { Link } from "wouter";
import { ArrowLeft, AudioLines, ChevronDown, ChevronLeft, ChevronRight, Copy, Dices, Download, FileCode2, FileUp, Headphones, Lock, LockKeyhole, Pause, Play, Plus, RotateCcw, Save, SlidersHorizontal, Sparkles, Star, Trash2, Undo2, Redo2, Volume2, Waves } from "lucide-react";
import type { HarmonicMode, HarmonicSettings, HarmonicVariant, ModulationTarget } from "@/audio/types";
import { DEFAULT_HARMONIC_SETTINGS } from "@/audio/engine/soundBankStore";
import type { StudioViewProps, SoundPatch, ZzfxClassicParams, SuiteExtension } from "./types";
import { canShiftKeyboardOctave, keyboardFrequencyRange, PET_HIGH_PITCH_WARNING_HZ, shiftKeyboardNote } from "./keyboardPitch";
import { keyboardRangeLabel, microtonalKeyPosition, releaseSecondsToSlider, releaseSliderToSeconds, staffNote } from "./musicStaff";
import SourceDownloads from "../SourceDownloads";
import { TouchPerformanceSlider } from "./TouchPerformanceSlider";
import "./studio.css";

const classicFields: { key: keyof ZzfxClassicParams; label: string; min: number; max: number; step: number; unit?: string }[] = [
  { key: "volume", label: "Volume", min: 0, max: 1, step: 0.01 },
  { key: "randomness", label: "Randomness", min: 0, max: 1, step: 0.01 },
  { key: "frequency", label: "Frequency", min: 0, max: 2000, step: 1, unit: "Hz" },
  { key: "attack", label: "Attack", min: 0, max: 1, step: 0.001, unit: "s" },
  { key: "sustain", label: "Sustain", min: 0, max: 1, step: 0.001, unit: "s" },
  { key: "release", label: "Release", min: 0, max: 3, step: 0.001, unit: "s" },
  { key: "shape", label: "Wave shape", min: 0, max: 5, step: 1 },
  { key: "shapeCurve", label: "Shape curve", min: 0, max: 10, step: 0.01 },
  { key: "slide", label: "Pitch slide", min: -100, max: 100, step: 0.1 },
  { key: "deltaSlide", label: "Slide drift", min: -10, max: 10, step: 0.01 },
  { key: "pitchJump", label: "Pitch jump", min: -1000, max: 1000, step: 1 },
  { key: "pitchJumpTime", label: "Jump time", min: 0, max: 1, step: 0.001, unit: "s" },
  { key: "repeat", label: "Repeat", min: 0, max: 1, step: 0.01 },
  { key: "noise", label: "Noise", min: 0, max: 1, step: 0.01 },
  { key: "modulation", label: "Modulation", min: 0, max: 100, step: 0.1 },
  { key: "bitCrush", label: "Bit crush", min: 0, max: 1, step: 0.01 },
  { key: "delay", label: "Delay", min: 0, max: 1, step: 0.001, unit: "s" },
  { key: "sustainVolume", label: "Sustain level", min: 0, max: 1, step: 0.01 },
  { key: "decay", label: "Decay", min: 0, max: 1, step: 0.001, unit: "s" },
  { key: "tremolo", label: "Tremolo", min: 0, max: 1, step: 0.01 },
];

type NumericExtensionKey = Exclude<keyof SuiteExtension, "harmonics">;
const extensionFields: { key: NumericExtensionKey; label: string; min: number; max: number; step: number; unit?: string }[] = [
  { key: "filterCutoff", label: "Cutoff", min: 40, max: 18000, step: 10, unit: "Hz" },
  { key: "filterResonance", label: "Resonance", min: 0.1, max: 12, step: 0.1, unit: "Q" },
  { key: "stereoWidth", label: "Stereo width", min: 0, max: 1, step: 0.01 },
  { key: "reverb", label: "Room", min: 0, max: 1, step: 0.01 },
  { key: "bitDepth", label: "Bit depth", min: 2, max: 16, step: 1, unit: "bit" },
  { key: "pitchFine", label: "Fine tune", min: -100, max: 100, step: 1, unit: "¢" },
];

const classicDefaults: ZzfxClassicParams = {
  volume: 1, randomness: 0.05, frequency: 220, attack: 0, sustain: 0, release: 0.1,
  shape: 0, shapeCurve: 1, slide: 0, deltaSlide: 0, pitchJump: 0, pitchJumpTime: 0,
  repeat: 0, noise: 0, modulation: 0, bitCrush: 0, delay: 0, sustainVolume: 1, decay: 0, tremolo: 0,
};

const defaultParameterValues = Object.values(classicDefaults);
const PET_WARNING_SESSION_KEY = "awl.zzfxmod26.pet-pitch-warning.seen";

function readPetPitchWarningSeen(): boolean {
  try { return sessionStorage.getItem(PET_WARNING_SESSION_KEY) === "1"; }
  catch { return false; }
}

function rememberPetPitchWarningSeen(): void {
  try { sessionStorage.setItem(PET_WARNING_SESSION_KEY, "1"); }
  catch { /* A private browser session can block storage; the in-memory ref still prevents repeats. */ }
}

function soundCode(patch: SoundPatch, format: "compact" | "full" | "littlejs" | "lua"): string {
  const values = classicFields.map((field) => patch.params[field.key]);
  const shorten = format !== "full";
  const params: (number | undefined)[] = [...values];
  if (shorten) {
    while (params.length && params[params.length - 1] === defaultParameterValues[params.length - 1]) params.pop();
    for (let index = 0; index < params.length; index += 1) {
      if (params[index] === defaultParameterValues[index]) params[index] = undefined;
    }
  }
  const code = params.map(value =>
    value === undefined ? (format === "lua" ? "nil" : "") : Number(value).toString(),
  ).join(",");
  if (format === "lua") return `zzfx({${code}}) -- ${patch.name}`;
  if (format === "littlejs") return `new Sound([${code}]); // ${patch.name}`;
  if (format === "compact") return `zzfx(...[${code}]); // ${patch.name}`;
  return `zzfx(${code}); // ${patch.name}`;
}

function RangeControl({ id, label, value, min, max, step, unit, onChange, disabled = false, locked, onToggleLock, onMutate, onReset, curvedRelease = false }: {
  id: string; label: string; value: number; min: number; max: number; step: number; unit?: string;
  onChange: (value: number) => void; disabled?: boolean;
  locked?: boolean; onToggleLock?: () => void; onMutate?: () => void; onReset?: () => void;
  curvedRelease?: boolean;
}) {
  const display = Number.isInteger(value) ? String(value) : value.toFixed(step < 0.01 ? 3 : 2).replace(/0+$/, "").replace(/\.$/, "");
  const sliderValue = curvedRelease ? releaseSecondsToSlider(value, max) : value;
  return <div className={`studio-control ${disabled ? "is-disabled" : ""}`}>
    <div className="control-top"><label htmlFor={id}>{label}</label><output htmlFor={id} data-testid={`value-${id}`}>{display}{unit ? <small>{unit}</small> : null}</output>
      {onToggleLock || onMutate || onReset ? <span className="parameter-actions">
        {onToggleLock ? <button type="button" aria-label={`${locked ? "Unlock" : "Lock"} ${label}`} title={`${locked ? "Unlock" : "Lock"} ${label}`} aria-pressed={locked} onClick={onToggleLock}><Lock size={11} /></button> : null}
        {onMutate ? <button type="button" aria-label={`Mutate ${label}`} title={`Mutate ${label}`} onClick={onMutate}><Dices size={11} /></button> : null}
        {onReset ? <button type="button" aria-label={`Reset ${label}`} title={`Reset ${label}`} onClick={onReset}><RotateCcw size={11} /></button> : null}
      </span> : null}
    </div>
    <input id={id} data-testid={`input-${id}`} type="range" min={curvedRelease ? 0 : min} max={curvedRelease ? 1 : max}
      step={curvedRelease ? 0.001 : step} value={sliderValue}
      title={curvedRelease ? "Curved release control · up to 3 seconds" : undefined}
      disabled={disabled} onChange={event => onChange(curvedRelease ? releaseSliderToSeconds(Number(event.currentTarget.value), max) : Number(event.currentTarget.value))} />
  </div>;
}

function SectionHeading({ index, title, note }: { index: string; title: string; note?: string }) {
  return <div className="section-heading"><span className="section-index">{index}</span><div><h2>{title}</h2>{note ? <p>{note}</p> : null}</div></div>;
}

function HarmonicsBar({ settings, disabled, onChange }: {
  settings: HarmonicSettings;
  disabled: boolean;
  onChange: (settings: HarmonicSettings) => void;
}) {
  const active = settings.enabled && settings.mode !== "off";
  const modes: { id: HarmonicMode; label: string }[] = [
    { id: "off", label: "Off" },
    { id: "12th", label: "12th" },
    { id: "7th", label: "7th" },
    { id: "5th", label: "5th" },
    { id: "pinch", label: "Pinch" },
  ];
  const variants: HarmonicVariant[] = ["normal", "bright", "hollow"];
  const chooseMode = (mode: HarmonicMode) => {
    if (mode === "off") {
      onChange({ ...settings, enabled: false, mode: "off" });
      return;
    }
    if (active && settings.mode === mode) {
      const index = variants.indexOf(settings.variant);
      onChange({ ...settings, variant: variants[(index + 1) % variants.length] });
      return;
    }
    onChange({ ...settings, enabled: true, mode });
  };
  const update = (partial: Partial<HarmonicSettings>) => onChange({ ...settings, ...partial });

  return <section className="harmonics-bar" aria-label="Guitar-style harmonic overtones">
    <div className="harmonics-header">
      <span>HARMONIC OVERTONES</span>
      <small>{active ? `${settings.variant} · same key voice` : "Off · uses no extra voices"}</small>
    </div>
    <div className="harmonics-mode-row" role="group" aria-label="Harmonic mode">
      {modes.map(({ id, label }) => {
        const selected = id === "off" ? !active : active && settings.mode === id;
        return <button key={id} type="button" className={`harmonic-mode ${selected ? "is-selected" : ""}`}
          data-testid={`harmonic-mode-${id}`} aria-pressed={selected} disabled={disabled} onClick={() => chooseMode(id)}>
          <span>{label}</span>
          {id !== "off" && selected ? <small>{settings.variant}</small> : null}
        </button>;
      })}
    </div>
    <div className="harmonic-adjustments">
      <label className="harmonic-range" htmlFor="harmonic-mix">
        <span>Mix <output htmlFor="harmonic-mix">{Math.round(settings.mix * 100)}%</output></span>
        <input id="harmonic-mix" data-testid="harmonic-mix" type="range" min="0" max="1" step="0.01"
          value={settings.mix} disabled={disabled || !active} onChange={event => update({ mix: Number(event.currentTarget.value) })} />
      </label>
      <label className="harmonic-range" htmlFor="harmonic-ring">
        <span>Ring <output htmlFor="harmonic-ring">{Math.round(settings.ring * 100)}%</output></span>
        <input id="harmonic-ring" data-testid="harmonic-ring" type="range" min="0" max="1" step="0.01"
          value={settings.ring} disabled={disabled || !active} onChange={event => update({ ring: Number(event.currentTarget.value) })} />
      </label>
      {active && settings.mode === "pinch" ? <button type="button" className={`pinch-click-toggle ${settings.pinchClick ? "is-on" : ""}`}
        data-testid="pinch-click-toggle" aria-pressed={settings.pinchClick}
        onClick={() => update({ pinchClick: !settings.pinchClick })}>Pinch click {settings.pinchClick ? "on" : "off"}</button> : null}
    </div>
    <p className="harmonics-help">Tap an active mode again to cycle its tone color.</p>
  </section>;
}

function PatchBrowser({ patches, selectedId, loading, error, favorites, onSelect, onFavorite }: {
  patches: SoundPatch[]; selectedId?: string; loading: boolean; error?: string; favorites: Set<string>;
  onSelect: (id: string) => void; onFavorite: (id: string) => void;
}) {
  return <section className="patch-browser panel">
    <div className="panel-title"><div><span className="eyebrow">SOUND DRAWER</span><h2>Library</h2></div><span className="count-mark">{String(patches.length).padStart(2, "0")}</span></div>
    {loading ? <div className="patch-skeleton" aria-label="Loading patches" data-testid="state-patches-loading"><i /><i /><i /></div> :
      error ? <div className="state-box error-state" role="alert" data-testid="state-patches-error"><strong>Library unavailable</strong><span>{error}</span></div> :
      patches.length === 0 ? <div className="state-box" data-testid="state-patches-empty"><AudioLines size={20} /><strong>No patches yet</strong><span>Save a sound to start your drawer.</span></div> :
      <div className="patch-list" role="list" data-testid="list-patches">{patches.map((patch, index) =>
        <button type="button" role="listitem" className={`patch-item ${patch.id === selectedId ? "selected" : ""}`} key={patch.id}
          data-testid={`button-patch-${patch.id}`} aria-pressed={patch.id === selectedId} onClick={() => onSelect(patch.id)}>
          <span className="patch-number">{String(index + 1).padStart(2, "0")}</span><span className="patch-copy"><b>{patch.name}</b><small>{patch.category ?? "Untitled patch"}</small></span>
          {favorites.has(patch.id) ? <Star size={13} className="favorite-mark" fill="currentColor" /> : null}
          <span className="patch-wave"><span /><span /><span /><span /><span /></span>
        </button>)}</div>}
    {selectedId ? <button type="button" className="favorite-current" aria-pressed={favorites.has(selectedId)} onClick={() => onFavorite(selectedId)}>
      <Star size={14} fill={favorites.has(selectedId) ? "currentColor" : "none"} />
      {favorites.has(selectedId) ? "Favorited" : "Favorite selected"}
    </button> : null}
  </section>;
}

function EnvelopeEditor({ params, onChange, disabled = false }: {
  params: ZzfxClassicParams; onChange: (partial: Partial<ZzfxClassicParams>) => void; disabled?: boolean;
}) {
  const draggedHandle = useRef<string | null>(null);
  const plotLeft = 34;
  const plotWidth = 664;
  const totalSeconds = 6;
  const peakY = 24;
  const floorY = 142;
  const xAt = (seconds: number) => plotLeft + Math.min(totalSeconds, seconds) / totalSeconds * plotWidth;
  const yAt = (level: number) => floorY - Math.max(0, Math.min(1, level)) * (floorY - peakY);
  const attackX = xAt(params.attack);
  const decayX = xAt(params.attack + params.decay);
  const sustainX = xAt(params.attack + params.decay + params.sustain);
  const releaseX = xAt(params.attack + params.decay + params.sustain + params.release);
  const sustainY = yAt(params.sustainVolume);
  const shape = `M ${plotLeft} ${floorY} L ${attackX} ${peakY} L ${decayX} ${sustainY} L ${sustainX} ${sustainY} L ${releaseX} ${floorY}`;

  const clampTime = (value: number, key: "attack" | "decay" | "sustain" | "release") =>
    Number(Math.max(0, Math.min(key === "release" ? 3 : 1, value)).toFixed(3));
  const moveHandle = (event: ReactPointerEvent<SVGCircleElement>) => {
    const handle = draggedHandle.current;
    const svg = event.currentTarget.ownerSVGElement;
    if (!handle || disabled || !svg) return;
    const rect = svg.getBoundingClientRect();
    const vx = (event.clientX - rect.left) / Math.max(1, rect.width) * 720;
    const vy = (event.clientY - rect.top) / Math.max(1, rect.height) * 178;
    const x = Math.max(plotLeft, Math.min(plotLeft + plotWidth, vx));
    const seconds = ((x - plotLeft) / plotWidth) * totalSeconds;
    const y = Math.max(peakY, Math.min(floorY, vy));
    if (handle === "attack") onChange({ attack: clampTime(seconds, "attack") });
    if (handle === "decay") onChange({
      decay: clampTime(seconds - params.attack, "decay"),
      sustainVolume: Math.max(0, Math.min(1, Number(((floorY - y) / (floorY - peakY)).toFixed(3)))),
    });
    if (handle === "sustain") onChange({ sustain: clampTime(seconds - params.attack - params.decay, "sustain") });
    if (handle === "release") onChange({ release: clampTime(seconds - params.attack - params.decay - params.sustain, "release") });
  };
  const onHandleKey = (event: ReactKeyboardEvent<SVGCircleElement>, key: "attack" | "decay" | "sustain" | "release") => {
    if (disabled) return;
    const big = event.shiftKey ? 0.1 : 0.01;
    let partial: Partial<ZzfxClassicParams> | null = null;
    if (event.key === "ArrowRight") partial = { [key]: clampTime(params[key] + big, key) };
    else if (event.key === "ArrowLeft") partial = { [key]: clampTime(params[key] - big, key) };
    else if (key === "decay" && event.key === "ArrowUp") partial = { sustainVolume: Math.max(0, Math.min(1, params.sustainVolume + big)) };
    else if (key === "decay" && event.key === "ArrowDown") partial = { sustainVolume: Math.max(0, Math.min(1, params.sustainVolume - big)) };
    else if (event.key === "Home") partial = { [key]: 0 };
    else if (event.key === "End") partial = { [key]: key === "release" ? 3 : 1 };
    if (partial) { event.preventDefault(); onChange(partial); }
  };
  const beginDrag = (event: ReactPointerEvent<SVGCircleElement>, handle: string) => {
    if (disabled) return;
    event.preventDefault();
    event.stopPropagation();
    draggedHandle.current = handle;
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const finishDrag = () => { draggedHandle.current = null; };

  return <section className={`envelope-panel ${disabled ? "is-disabled" : ""}`} aria-label="Amplitude envelope editor">
    <div className="envelope-heading"><div><span className="eyebrow">AMPLITUDE ENVELOPE</span><h3>Shape the note</h3></div>
      <span className="envelope-units">LEVEL × SECONDS</span></div>
    <svg className="envelope-graph" viewBox="0 0 720 178" preserveAspectRatio="none" role="group" aria-label="Draggable attack, decay, sustain, and release envelope">
      {[0, 1, 2, 3, 4, 5, 6].map((second) => <g key={second}>
        <line x1={xAt(second)} y1="16" x2={xAt(second)} y2="148" className="envelope-grid-line" />
        <text x={xAt(second)} y="165" className="envelope-axis-label">{second}s</text>
      </g>)}
      <line x1={plotLeft} y1={floorY} x2={plotLeft + plotWidth} y2={floorY} className="envelope-axis-line" />
      <path d={`${shape} L ${releaseX} ${floorY} L ${plotLeft} ${floorY} Z`} className="envelope-fill" />
      <path d={shape} className="envelope-line" />
      <text x={(plotLeft + attackX) / 2} y="153" className="envelope-stage-label">ATTACK</text>
      <text x={(attackX + decayX) / 2} y="153" className="envelope-stage-label">DECAY</text>
      <text x={(decayX + sustainX) / 2} y="153" className="envelope-stage-label">SUSTAIN</text>
      <text x={(sustainX + releaseX) / 2} y="153" className="envelope-stage-label">RELEASE</text>
      {[
        { name: "attack" as const, x: attackX, y: peakY, label: "Attack time" },
        { name: "decay" as const, x: decayX, y: sustainY, label: "Decay time (arrows up and down set sustain level)" },
        { name: "sustain" as const, x: sustainX, y: sustainY, label: "Sustain duration" },
        { name: "release" as const, x: releaseX, y: floorY, label: "Release time" },
      ].map((point) => <circle key={point.name} cx={point.x} cy={point.y} r="6.5" className="envelope-handle"
        role="slider" tabIndex={disabled ? -1 : 0} aria-label={point.label} aria-disabled={disabled}
         aria-valuemin={0} aria-valuemax={point.name === "release" ? 3 : 1} aria-valuenow={params[point.name]}
        aria-valuetext={point.name === "decay" ? `${params.decay.toFixed(3)} seconds, sustain level ${params.sustainVolume.toFixed(2)}` : `${params[point.name].toFixed(3)} seconds`}
        onKeyDown={(event) => onHandleKey(event, point.name)}
        onPointerDown={(event) => beginDrag(event, point.name)}
        onPointerMove={moveHandle} onPointerUp={finishDrag} onPointerCancel={finishDrag} onLostPointerCapture={finishDrag} />)}
    </svg>
    <p className="envelope-hint">Drag the points or focus one and use arrow keys; the parameter sliders below stay in sync. Loop is a separate playback control.</p>
  </section>;
}

function StaffOverlay({ notes }: { notes: string[] }) {
  const mapped = notes
    .map(staffNote)
    .filter((note): note is NonNullable<typeof note> => note !== null)
    .sort((a, b) => a.midi - b.midi);
  const shown = mapped.slice(-8);
  return <svg className="staff-overlay" viewBox="0 0 220 112" aria-hidden="true">
    <rect className="staff-overlay-backdrop" x="0.5" y="0.5" width="219" height="111" rx="3" />
    {[32, 36, 40, 44, 48, 76, 80, 84, 88, 92].map(y =>
      <line key={y} x1="8" x2="212" y1={y} y2={y} className="staff-line" />)}
    <text x="13" y="51" className="staff-clef staff-treble-clef">𝄞</text>
    <text x="14" y="99" className="staff-clef staff-bass-clef">𝄢</text>
    {!shown.length ? <text x="110" y="63" className="staff-empty">PLAY A NOTE</text> : null}
    {shown.map((note, index) => {
      const x = 66 + index * 19;
      const y = note.y;
      return <g key={`${note.name}-${index}`} className="sounding-staff-note">
        <ellipse cx={x} cy={y} rx="5.2" ry="3.6" transform={`rotate(-18 ${x} ${y})`} />
        <text x={x + 7} y={y + 2} className="staff-note-label">{note.name}</text>
      </g>;
    })}
    {mapped.length > shown.length ? <text x="204" y="57" className="staff-overflow">+{mapped.length - shown.length}</text> : null}
  </svg>;
}

function KeyNoteLabel({ note, dark = false }: { note: string; dark?: boolean }) {
  const match = /^([A-G]#?)(-?\d+)/.exec(note);
  if (!match) return <span className={dark ? "black-note-label" : "white-note-label"}>{note}</span>;
  return <span className={dark ? "black-note-label" : "white-note-label"}>
    <b>{match[1]}</b><small>{match[2]}</small>
  </span>;
}

function Keyboard({
  onNoteOn, onNoteOff, onNoteVolumeChange, onNoteGlide, onPedalChange, onDamperTailChange, onPedalLatchChange,
  activePedals, onHeldNotesChange, analyser, resetKey, muted, onMuteToggle, onPanicClick, onResetPatch,
  harmonics, onHarmonicsChange, harmonicsDisabled, audioSampleRate = 44100, soundingNotes,
  pitchBend, mod1, mod2, onPitchBendChange, onModChange,
}: Pick<StudioViewProps, "onNoteOn" | "onNoteOff" | "onNoteVolumeChange" | "onNoteGlide" | "onPedalChange" | "onDamperTailChange" | "onPedalLatchChange" | "muted" | "onMuteToggle" | "onResetPatch" | "audioSampleRate" | "pitchBend" | "mod1" | "mod2" | "onPitchBendChange" | "onModChange"> & {
  activePedals: ReadonlySet<string>;
  onHeldNotesChange: (notes: string[]) => void;
  soundingNotes: string[];
  harmonics: HarmonicSettings;
  onHarmonicsChange: (settings: HarmonicSettings) => void;
  harmonicsDisabled: boolean;
  audioSampleRate?: number;
  onPanicClick: (event: ReactMouseEvent<HTMLButtonElement>) => void;
  analyser?: AnalyserNode | null;
  resetKey?: number;
}) {
  const [held, setHeld] = useState<Set<string>>(() => new Set());
  const [latchEnabled, setLatchEnabled] = useState(false);
  const [damperTailSeconds, setDamperTailSeconds] = useState(0.6);
  const [portamento, setPortamento] = useState(false);
  const [waveformEnabled, setWaveformEnabled] = useState(true);
  const [waveColor, setWaveColor] = useState("#168cff");
  const [latchedPedals, setLatchedPedals] = useState<Set<"sustain" | "sostenuto" | "soft">>(() => new Set());
  const [octaveShift, setOctaveShift] = useState(0);
  const [useIncorrectMicrotonalLayout, setUseIncorrectMicrotonalLayout] = useState(false);
  const [pendingOctaveShift, setPendingOctaveShift] = useState<number | null>(null);
  const petPitchWarningSeen = useRef(readPetPitchWarningSeen());
  const petWarningCancelRef = useRef<HTMLButtonElement>(null);
  const pointerNotes = useRef(new Map<number, string>());
  const pointerVelocities = useRef(new Map<number, number>());
  const activePointers = useRef(new Set<number>());
  const keySurfaceRef = useRef<HTMLDivElement>(null);
  const pointerPedals = useRef(new Map<number, "sustain" | "sostenuto" | "soft">());
  const pedalPointerCounts = useRef(new Map<"sustain" | "sostenuto" | "soft", number>());
  useEffect(() => {
    activePointers.current.clear();
    pointerNotes.current.clear();
    pointerVelocities.current.clear();
    pointerPedals.current.clear();
    pedalPointerCounts.current.clear();
    setHeld(new Set());
    setLatchedPedals(new Set());
    setLatchEnabled(false);
  }, [resetKey]);
  useEffect(() => onHeldNotesChange(Array.from(held)), [held, onHeldNotesChange]);
  const baseWhite = ["C4", "D4", "E4", "F4", "G4", "A4", "B4", "C5", "D5", "E5", "F5", "G5", "A5", "B5"];
  const baseBlack = [{ note: "C#4", after: 0 }, { note: "D#4", after: 1 }, { note: "F#4", after: 3 }, { note: "G#4", after: 4 }, { note: "A#4", after: 5 },
    { note: "C#5", after: 7 }, { note: "D#5", after: 8 }, { note: "F#5", after: 10 }, { note: "G#5", after: 11 }, { note: "A#5", after: 12 }];
  const white = baseWhite.map(note => shiftKeyboardNote(note, octaveShift));
  const black = baseBlack.map(key => ({ ...key, note: shiftKeyboardNote(key.note, octaveShift) }));
  const currentPitchRange = keyboardFrequencyRange(octaveShift, audioSampleRate);
  const canShiftDown = canShiftKeyboardOctave(octaveShift, -1, audioSampleRate);
  const canShiftUp = canShiftKeyboardOctave(octaveShift, 1, audioSampleRate);
  const octaveRangeState = !canShiftUp ? "high-limit" : !canShiftDown ? "low-limit" : "in-range";
  const octaveControlsDisabled = held.size > 0 || pendingOctaveShift !== null;
  const requestOctaveShift = (direction: -1 | 1) => {
    if (octaveControlsDisabled) return;
    const nextShift = octaveShift + direction;
    const nextRange = keyboardFrequencyRange(nextShift, audioSampleRate);
    if (!canShiftKeyboardOctave(octaveShift, direction, audioSampleRate)) return;
    if (direction > 0 && nextRange.maxHz >= PET_HIGH_PITCH_WARNING_HZ && !petPitchWarningSeen.current) {
      petPitchWarningSeen.current = true;
      rememberPetPitchWarningSeen();
      setPendingOctaveShift(nextShift);
      return;
    }
    setOctaveShift(nextShift);
  };
  useEffect(() => {
    if (pendingOctaveShift === null) return;
    const timer = window.setTimeout(() => petWarningCancelRef.current?.focus(), 0);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPendingOctaveShift(null);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [pendingOctaveShift]);
  const velocityAt = (clientY: number, key?: HTMLElement | null) => {
    const bounds = key?.getBoundingClientRect() ?? keySurfaceRef.current?.getBoundingClientRect();
    if (!bounds) return 0.12;
    const t = Math.max(0, Math.min(1, (clientY - bounds.top) / Math.max(1, bounds.height)));
    return Number((0.025 + 0.975 * t * t).toFixed(3));
  };
  const holdNote = (pointerId: number, note: string, velocity: number) => {
    pointerNotes.current.set(pointerId, note);
    pointerVelocities.current.set(pointerId, velocity);
    setHeld(current => new Set(current).add(note));
    onNoteOn(note, velocity, pointerId);
  };
  const releaseHeldNote = (pointerId: number) => {
    const note = pointerNotes.current.get(pointerId);
    if (!note) return;
    pointerNotes.current.delete(pointerId);
    pointerVelocities.current.delete(pointerId);
    onNoteOff(note, pointerId);
    if (Array.from(pointerNotes.current.values()).includes(note)) return;
    setHeld(current => {
      const next = new Set(current);
      next.delete(note);
      return next;
    });
  };
  const startNote = (event: ReactPointerEvent<HTMLButtonElement>, note: string) => {
    if (pointerNotes.current.has(event.pointerId)) return;
    event.preventDefault();
    activePointers.current.add(event.pointerId);
    event.currentTarget.setPointerCapture(event.pointerId);
    const velocity = velocityAt(event.clientY, event.currentTarget);
    holdNote(event.pointerId, note, velocity);
  };
  const glidePointer = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!activePointers.current.has(event.pointerId)) return;
    const currentNote = pointerNotes.current.get(event.pointerId);
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-note]");
    const keyboard = keySurfaceRef.current?.closest(".keyboard-panel");
    const nextNote = target && keyboard?.contains(target) ? target.dataset.note : undefined;
    if (!nextNote) { releaseHeldNote(event.pointerId); return; }
    const velocity = velocityAt(event.clientY, target);
    if (!currentNote) { holdNote(event.pointerId, nextNote, velocity); return; }
    if (nextNote && nextNote !== currentNote) {
      if (portamento) {
        pointerNotes.current.set(event.pointerId, nextNote);
        pointerVelocities.current.set(event.pointerId, velocity);
        onNoteGlide(currentNote, nextNote, event.pointerId);
        onNoteVolumeChange(nextNote, velocity, event.pointerId);
        setHeld(new Set(pointerNotes.current.values()));
      } else {
        releaseHeldNote(event.pointerId);
        holdNote(event.pointerId, nextNote, velocity);
      }
    } else if (nextNote && pointerVelocities.current.get(event.pointerId) !== velocity) {
      pointerVelocities.current.set(event.pointerId, velocity);
      onNoteVolumeChange(currentNote, velocity, event.pointerId);
    }
  };
  const releaseNote = (event: ReactPointerEvent<HTMLButtonElement>) => {
    activePointers.current.delete(event.pointerId);
    releaseHeldNote(event.pointerId);
  };
  const startPedal = (event: ReactPointerEvent<HTMLButtonElement>, pedal: "sustain" | "sostenuto" | "soft") => {
    event.currentTarget.setPointerCapture(event.pointerId);
    pointerPedals.current.set(event.pointerId, pedal);
    if (latchEnabled) {
      const turnOn = !latchedPedals.has(pedal);
      setLatchedPedals(current => {
        const next = new Set(current);
        if (turnOn) next.add(pedal);
        else next.delete(pedal);
        return next;
      });
      onPedalChange(pedal, turnOn);
      return;
    }
    const count = pedalPointerCounts.current.get(pedal) ?? 0;
    pedalPointerCounts.current.set(pedal, count + 1);
    if (count === 0) onPedalChange(pedal, true);
  };
  const releasePedal = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const pedal = pointerPedals.current.get(event.pointerId);
    if (!pedal) return;
    pointerPedals.current.delete(event.pointerId);
    if (!latchEnabled) {
      const count = Math.max(0, (pedalPointerCounts.current.get(pedal) ?? 1) - 1);
      if (count === 0) {
        pedalPointerCounts.current.delete(pedal);
        onPedalChange(pedal, false);
      } else {
        pedalPointerCounts.current.set(pedal, count);
      }
    }
  };
  const toggleLatch = () => {
    const next = !latchEnabled;
    setLatchEnabled(next);
    onPedalLatchChange?.(next);
    if (!next) {
      latchedPedals.forEach(pedal => onPedalChange(pedal, false));
      setLatchedPedals(new Set());
    }
  };
  useEffect(() => {
    const canvas = keySurfaceRef.current?.querySelector("canvas");
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    if (!waveformEnabled) { context.clearRect(0, 0, canvas.width, canvas.height); return; }
    let raf = 0;
    let lastDrawTime = 0;
    const samples = new Uint8Array(analyser?.fftSize ?? 1024);
    const draw = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.max(1, Math.floor(canvas.clientWidth * ratio));
      const height = Math.max(1, Math.floor(canvas.clientHeight * ratio));
      if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
      context.clearRect(0, 0, width, height);
      if (analyser) analyser.getByteTimeDomainData(samples);
      else samples.fill(128);
      context.beginPath();
      context.strokeStyle = waveColor;
      context.lineWidth = 1.6 * ratio;
      for (let i = 0; i < samples.length; i += 1) {
        const x = (i / (samples.length - 1)) * width;
        const y = (samples[i] / 255) * height;
        if (!i) context.moveTo(x, y); else context.lineTo(x, y);
      }
      context.stroke();
      if (analyser) raf = requestAnimationFrame(tick);
    };
    const tick = (time: number) => {
      if (document.hidden || time - lastDrawTime < 32) { raf = requestAnimationFrame(tick); return; }
      lastDrawTime = time;
      draw();
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [analyser, waveColor, waveformEnabled]);
  return <section className="keyboard-panel panel">
    <div className="keyboard-topline"><div className="panel-title compact"><div><span className="eyebrow">LIVE INPUT</span><h2>Play surface</h2></div><span className="input-hint"><span className="live-dot" /> MULTI-TOUCH</span></div>
      <div className="octave-controls-wrap">
      <output className="octave-range" data-testid="octave-range" aria-live="polite">{keyboardRangeLabel(white)}</output>
      <div className={`octave-control octave-${octaveRangeState}`} role="group" aria-label="Keyboard octave range">
        <button type="button" data-testid="octave-down" aria-label="Lower keyboard one octave" title={held.size ? "Release held keys before changing octave" : canShiftDown ? "Lower keyboard one octave" : "Lowest audible octave"}
          disabled={octaveControlsDisabled || !canShiftDown} onClick={() => requestOctaveShift(-1)}><ChevronLeft size={14} /></button>
        <span className="octave-indicator" aria-live="polite" title={`Octave offset ${octaveShift >= 0 ? "+" : ""}${octaveShift}; keyboard range ${Math.round(currentPitchRange.minHz)} to ${Math.round(currentPitchRange.maxHz)} Hz`}>OCT</span>
        <button type="button" data-testid="octave-up" aria-label="Raise keyboard one octave" title={held.size ? "Release held keys before changing octave" : canShiftUp ? "Raise keyboard one octave" : "Highest playable octave"}
          disabled={octaveControlsDisabled || !canShiftUp} onClick={() => requestOctaveShift(1)}><ChevronRight size={14} /></button>
      </div>
      </div>
      <div className="wave-controls"><button type="button" className="panic-mute" data-testid="button-mute" aria-pressed={Boolean(muted)} onClick={onMuteToggle}>{muted ? "Unmute" : "Mute"}</button><button type="button" className="panic-control" data-panic-button data-testid="button-panic-reset" aria-label="Panic stop all sound" title="Panic stops audio immediately and clears held keys, pedals, and playback" onClick={onPanicClick}><Pause size={13} fill="currentColor" /> Panic</button><button type="button" className="patch-reset" data-testid="button-reset-flute" title="Restore the original Soft Flute sound; this stays unsaved and can be undone" onClick={onResetPatch}>Reset</button><label className="wave-toggle"><input type="checkbox" checked={waveformEnabled} onChange={event => setWaveformEnabled(event.currentTarget.checked)} /> Wave</label>
        <label className="wave-color" title="Waveform color"><span className="visually-hidden">Waveform color</span><input type="color" value={waveColor} onChange={event => setWaveColor(event.currentTarget.value)} /></label></div></div>
    <div className="velocity-hint">Top: very soft · middle: medium · bottom: loud · slide vertically for volume</div>
    <div className="keyboard-deck">
      <div className="perf-deck-left" aria-label="Pitch and modulation controls">
        <div className="perf-slot">
          <TouchPerformanceSlider
            label="Pitch bend"
            bipolar
            snapBack
            value={pitchBend}
            readout={`${pitchBend >= 0 ? "+" : ""}${(pitchBend * 2).toFixed(1)} st`}
            onChange={onPitchBendChange}
          />
        </div>
        {([0, 1] as const).map((slot) => {
          const mod = slot === 0 ? mod1 : mod2;
          return (
            <div key={slot} className="perf-slot">
              <select
                aria-label={`Modulation ${slot + 1} target`}
                title={`Modulation ${slot + 1}: ${mod.target}`}
                className="perf-target-select"
                value={mod.target}
                onChange={(event) => onModChange(slot, { ...mod, target: event.currentTarget.value as ModulationTarget })}
              >
                <option value="tremolo">TRM</option>
                <option value="vibrato">VIB</option>
                <option value="mouth-wah">WAH</option>
                <option value="filter-cutoff">FLT</option>
                <option value="reverb-send">REV</option>
              </select>
              <TouchPerformanceSlider
                label={`MOD ${slot + 1}`}
                value={mod.amount}
                readout={`${Math.round(mod.amount * 100)}%`}
                onChange={(amount) => onModChange(slot, { ...mod, amount })}
              />
            </div>
          );
        })}
      </div>
      <div className="keys" data-testid="keyboard-keys" ref={keySurfaceRef} onPointerMove={glidePointer}>
        <div className="velocity-zone zone-soft" /><div className="velocity-zone zone-medium" /><div className="velocity-zone zone-loud" />
        <canvas className="key-waveform" aria-hidden="true" style={{ visibility: waveformEnabled ? "visible" : "hidden" }} />
        {white.map((note) =>
          <button key={note} type="button" data-note={note} aria-label={`Play ${note}`} data-testid={`key-${note}`} className={`key-white ${held.has(note) ? "key-held" : ""}`}
            onPointerDown={event => startNote(event, note)} onPointerUp={releaseNote} onPointerCancel={releaseNote} onLostPointerCapture={releaseNote} />)}
        {black.map(({ note, after }) => <button key={note} type="button" data-note={note} aria-label={`Play ${note}`} data-testid={`key-${note}`}
          className={`key-black ${held.has(note) ? "key-held" : ""}`} style={{ left: `${((after + 1) / 14) * 100}%` }}
          onPointerDown={event => startNote(event, note)} onPointerUp={releaseNote} onPointerCancel={releaseNote} onLostPointerCapture={releaseNote} />)}
        <div className="key-labels" aria-hidden="true">
          {white.map(note => <KeyNoteLabel key={note} note={note} />)}
          {black.map(({ note, after }) => <span key={note} className="black-label-slot" style={{ left: `${((after + 1) / 14) * 100}%` }}><KeyNoteLabel note={note} dark /></span>)}
        </div>
        <StaffOverlay notes={soundingNotes} />
      </div>
    <div className={`microtonal-row ${useIncorrectMicrotonalLayout ? "microtonal-row-original" : "microtonal-row-aligned"}`} aria-label="Quarter-tone keys" onPointerMove={glidePointer}>
      {Array.from({ length: 24 }, (_, index) => {
        const baseNote = shiftKeyboardNote(`${["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"][index % 12]}${4 + Math.floor(index / 12)}`, octaveShift);
        const note = `${baseNote}+0.5`;
        const octave = /\d+$/.exec(baseNote)?.[0] ?? "";
        const keyPosition = microtonalKeyPosition(baseNote, white, black);
        const alignedStyle = !useIncorrectMicrotonalLayout && keyPosition
          ? {
              left: `${keyPosition.leftPercent}%`,
              width: `${keyPosition.widthPercent}%`,
              top: keyPosition.row === "white" ? "0" : "27px",
              transform: "translateX(-50%)",
            }
          : undefined;
        return <button
          type="button"
          key={note}
          data-note={note}
          className={`micro-key ${alignedStyle ? `micro-key-aligned micro-key-${keyPosition?.row}` : ""} ${held.has(note) ? "key-held" : ""}`}
          data-testid={`micro-key-${index + 1}`}
          aria-label={`Play ${baseNote} plus half a semitone`}
          style={alignedStyle}
          onPointerDown={event => startNote(event, note)}
          onPointerUp={releaseNote}
          onPointerCancel={releaseNote}
          onLostPointerCapture={releaseNote}
        ><span className="micro-key-label"><b>{baseNote.replace(/\d+$/, "")}</b><small>{useIncorrectMicrotonalLayout ? `${octave}+½` : `${octave}·½`}</small></span></button>;
      })}
    </div>
    </div>
    <div className="pedal-latch-row">
      <label className="damper-tail-control" htmlFor="pedal-damper-tail">
        <span>Damper tail</span>
        <input id="pedal-damper-tail" data-testid="pedal-damper-tail" type="range" min="0" max="3" step="0.05"
          value={damperTailSeconds} aria-label="Damper tail duration after releasing a hold pedal"
          onChange={event => {
            const seconds = Number(event.currentTarget.value);
            setDamperTailSeconds(seconds);
            onDamperTailChange(seconds);
          }} />
        <output htmlFor="pedal-damper-tail">{damperTailSeconds.toFixed(1)}s</output>
      </label>
      <button type="button" data-testid="pedal-latch" aria-pressed={latchEnabled} className={latchEnabled ? "is-latched" : ""} onClick={toggleLatch}>Latch {latchEnabled ? "on" : "off"}</button>
    </div>
      <div className="pedal-tools">
        <label className="microtonal-method-toggle" title="Checked restores the original evenly spaced microtonal layout">
          <input type="checkbox" data-testid="microtonal-layout-toggle" checked={useIncorrectMicrotonalLayout}
            onChange={event => setUseIncorrectMicrotonalLayout(event.currentTarget.checked)} />
          <span>Incorrect method</span>
        </label>
        <div className="pedals">{(["soft", "sostenuto", "sustain"] as const).map((pedal, i) =>
      <button type="button" key={pedal} data-testid={`pedal-${pedal}`} className={`pedal ${latchedPedals.has(pedal) ? "pedal-latched" : ""} ${activePedals.has(pedal) ? "pedal-engaged" : ""}`}
        aria-pressed={activePedals.has(pedal) || latchedPedals.has(pedal)} onPointerDown={event => startPedal(event, pedal)}
        onPointerUp={releasePedal} onPointerCancel={releasePedal} onLostPointerCapture={releasePedal}>
        <span className={`pedal-plate pedal-${i}`} />{pedal}
      </button>)}</div><button type="button" className={`glissando-toggle ${portamento ? "is-on" : ""}`} aria-label={`Slide mode: ${portamento ? "Portamento" : "Glissando"}`} title="Glissando retriggers notes; Portamento bends each finger's held note" aria-pressed={portamento} onClick={() => setPortamento(value => !value)}>{portamento ? "Portamento" : "Glissando"}</button></div>
      <HarmonicsBar settings={harmonics} disabled={harmonicsDisabled} onChange={onHarmonicsChange} />
      {pendingOctaveShift !== null ? <div className="pitch-warning-backdrop" onClick={() => setPendingOctaveShift(null)}>
        <div className="pitch-warning-dialog" role="dialog" aria-modal="true" aria-labelledby="pitch-warning-title" aria-describedby="pitch-warning-copy"
          onClick={event => event.stopPropagation()}>
          <span className="pitch-warning-label">HIGH-PITCH NOTICE</span>
          <h3 id="pitch-warning-title">Some pets may hear this pitch</h3>
          <p id="pitch-warning-copy">Some pets can hear pitches people may not notice. If a dog or other pet is nearby, lower the volume before continuing.</p>
          <div className="pitch-warning-actions">
            <button ref={petWarningCancelRef} type="button" onClick={() => setPendingOctaveShift(null)}>Go back</button>
            <button type="button" className="pitch-warning-continue" onClick={() => {
              setOctaveShift(pendingOctaveShift);
              setPendingOctaveShift(null);
            }}>Continue</button>
          </div>
        </div>
      </div> : null}
  </section>;
}

function SequenceEditor({ sequence = [], tempo = 112, playing = false, onSequenceChange, onTempoChange, onSequencePlay, onSequenceStop }: Pick<StudioViewProps, "sequence" | "tempo" | "onSequenceChange" | "onTempoChange" | "onSequencePlay" | "onSequenceStop"> & { playing?: boolean }) {
  const steps = sequence.slice(0, 16);
  while (steps.length < 16) steps.push({ note: null, velocity: 0.8, gate: 0.8 });
  const toggle = (index: number) => {
    const next = [...steps];
    next[index] = { ...next[index], note: next[index].note ? null : ["C4", "E4", "G4", "B4"][index % 4] };
    onSequenceChange(next);
  };
  const togglePlay = () => {
    if (!onSequencePlay || !onSequenceStop) return;
    if (playing) onSequenceStop();
    else onSequencePlay();
  };
  return <section className="sequence-panel panel">
    <div className="sequence-header"><div><span className="eyebrow">PATTERN / 16 STEPS</span><h2>ZzFXM sequence</h2></div>
      <div className="sequence-actions"><label className="tempo-field" htmlFor="sequence-tempo">BPM
        <input id="sequence-tempo" data-testid="input-sequence-tempo" type="number" min="40" max="240" value={tempo}
          onChange={event => onTempoChange(Math.max(40, Math.min(240, Number(event.currentTarget.value) || 40)))} /></label>
        <button type="button" className="icon-action" data-testid="button-sequence-play" aria-label={playing ? "Stop sequence" : "Play sequence"} disabled={!onSequencePlay || !onSequenceStop}
          onClick={togglePlay}>{playing ? <Pause size={17} /> : <Play size={17} />}</button>
        {!onSequencePlay || !onSequenceStop ? <span className="sequence-later">PLAYBACK COMING LATER</span> : null}</div></div>
    <div className="step-grid" data-testid="sequence-steps">{steps.map((step, index) =>
      <button key={index} type="button" className={`step-cell ${step.note ? "step-active" : ""} ${index % 4 === 0 ? "bar-start" : ""}`}
        data-testid={`button-step-${index + 1}`} aria-label={`Step ${index + 1}${step.note ? ` ${step.note}` : " empty"}`} aria-pressed={Boolean(step.note)}
        onClick={() => toggle(index)}><span className="step-count">{String(index + 1).padStart(2, "0")}</span>{step.note ? <span className="step-note">{step.note}</span> : <span className="step-rest" />}</button>)}</div>
    <div className="sequence-foot"><span>Tap a step to toggle its note</span><span>{sequence.filter(step => step.note).length} / 16 active</span></div>
  </section>;
}

export default function StudioView(props: StudioViewProps) {
  const {
    patches, selectedPatchId, patchLoading = false, patchError, status, isPlaying = false, isSaving = false,
    presets = [], selectedPresetId, masterVolume = 0.82, onPatchSelect, onPatchChange, onPatchDelete, onAudition,
    onSharePatch, onSave, onNewPatch, onStop, onMasterVolumeChange, onSampleImport, onLibraryImport,
    onLibraryExport, onSampleExport, onRawCodeImport, onRawCodeExport, onSuiteBundleExport, onPresetSelect,
    onNoteOn, onNoteOff, onPedalChange, onSequenceChange, onTempoChange,
  } = props;
  const [rawText, setRawText] = useState(props.rawCode ?? "");
  const [rawOpen, setRawOpen] = useState(false);
  const [codeFormat, setCodeFormat] = useState<"compact" | "full" | "littlejs" | "lua">("compact");
  const [loopEnabled, setLoopEnabled] = useState(false);
  const [favorites, setFavorites] = useState<Set<string>>(() => {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem("awl.zzfxmod26.favorites.v1") ?? "[]");
      return new Set(Array.isArray(stored) ? stored.filter((id): id is string => typeof id === "string") : []);
    } catch {
      return new Set();
    }
  });
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [sortAlphabetically, setSortAlphabetically] = useState(false);
  const [pinnedPatchId, setPinnedPatchId] = useState<string | null>(null);
  const [lockedFields, setLockedFields] = useState<Set<keyof ZzfxClassicParams>>(() => new Set());
  const [heldNotes, setHeldNotes] = useState<string[]>([]);
  const [pedalsDown, setPedalsDown] = useState<Set<string>>(() => new Set());
  useEffect(() => setPedalsDown(new Set()), [props.keyboardResetKey]);
  const auditionRef = useRef(onAudition);
  auditionRef.current = onAudition;
  const stopRef = useRef(onStop);
  stopRef.current = onStop;

  const sampleInput = useRef<HTMLInputElement>(null);
  const libraryInput = useRef<HTMLInputElement>(null);
  const codePanelRef = useRef<HTMLTextAreaElement>(null);
  const patch = useMemo(() => props.workingPatch ?? patches.find(item => item.id === selectedPatchId), [patches, selectedPatchId, props.workingPatch]);
  useEffect(() => setRawText(props.rawCode ?? ""), [props.rawCode]);
  const loopPatchRef = useRef(patch);
  loopPatchRef.current = patch;
  const loopSignature = patch && loopEnabled ? JSON.stringify([patch.id, patch.params, patch.ext]) : "";
  const lastLoopSignature = useRef("");
  useEffect(() => {
    if (!loopSignature) { lastLoopSignature.current = ""; return; }
    if (loopSignature === lastLoopSignature.current) return;
    const first = lastLoopSignature.current === "";
    lastLoopSignature.current = loopSignature;
    const restart = () => {
      const current = loopPatchRef.current;
      if (!current) return;
      stopRef.current();
      auditionRef.current(current, true);
    };
    if (first) { restart(); return; }
    const timer = window.setTimeout(restart, 160);
    return () => window.clearTimeout(timer);
  }, [loopSignature]);
  useEffect(() => {
    localStorage.setItem("awl.zzfxmod26.favorites.v1", JSON.stringify(Array.from(favorites)));
  }, [favorites]);

  const updateClassic = (key: keyof ZzfxClassicParams, value: number) => patch && onPatchChange({ ...patch, params: { ...patch.params, [key]: value } });
  const updateHarmonics = (harmonics: HarmonicSettings) => patch && onPatchChange({
    ...patch,
    ext: { ...patch.ext, harmonics },
  });
  const updateExtension = (key: NumericExtensionKey, value: number | SuiteExtension["filterType"]) => patch && onPatchChange({ ...patch, ext: { ...patch.ext, [key]: value } });
  const hasPatch = Boolean(patch);
  const orderedPatches = useMemo(() => {
    const visible = patches.filter(item => !favoritesOnly || favorites.has(item.id));
    if (sortAlphabetically) return visible.slice().sort((a, b) => a.name.localeCompare(b.name));
    if (pinnedPatchId) return visible.slice().sort((a, b) => Number(b.id === pinnedPatchId) - Number(a.id === pinnedPatchId));
    return visible;
  }, [favorites, favoritesOnly, patches, pinnedPatchId, sortAlphabetically]);
  const codeText = useMemo(() => patch ? soundCode(patch, codeFormat) : "", [codeFormat, patch]);
  const allLocked = lockedFields.size === classicFields.length;

  const setPatchParameters = (partial: Partial<ZzfxClassicParams>) => patch && onPatchChange({ ...patch, params: { ...patch.params, ...partial } });
  const previewCandidate = (next: SoundPatch) => {
    setLoopEnabled(false);
    onStop();
    props.onPreviewPatch(next);
    onAudition(next, false);
  };
  const mutateParameter = (key: keyof ZzfxClassicParams) => {
    if (!patch || lockedFields.has(key)) return;
    const field = classicFields.find(candidate => candidate.key === key);
    if (!field) return;
    const current = patch.params[key];
    const next = key === "frequency"
      ? current * (0.55 + Math.random() * 0.9)
      : key === "shape"
        ? Math.round(Math.random() * 5)
        : current + (Math.random() - 0.5) * (field.max - field.min) * 0.22;
    previewCandidate({ ...patch, params: { ...patch.params,
      [key]: Math.max(field.min, Math.min(field.max, Number((Math.round(next / field.step) * field.step).toFixed(4)))),
    } });
  };
  const mutateAll = () => {
    if (!patch) return;
    const nextParams = { ...patch.params };
    classicFields.forEach(field => {
      if (lockedFields.has(field.key)) return;
      const current = patch.params[field.key];
      const changed = field.key === "frequency"
        ? current * (0.65 + Math.random() * 0.7)
        : field.key === "shape"
          ? Math.round(Math.random() * 5)
          : current + (Math.random() - 0.5) * (field.max - field.min) * 0.14;
      nextParams[field.key] = Math.max(field.min, Math.min(field.max, Number((Math.round(changed / field.step) * field.step).toFixed(4))));
    });
    previewCandidate({ ...patch, params: nextParams });
  };
  const toggleAllLocks = () => setLockedFields(allLocked ? new Set() : new Set(classicFields.map(field => field.key)));
  const resetAll = () => patch && onPatchChange({ ...patch, params: { ...classicDefaults } });
  const toggleFavorite = (id: string) => setFavorites(current => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });
  const stopLoop = () => {
    if (loopEnabled) {
      setLoopEnabled(false);
      onStop();
    }
  };
  const panicReset = () => {
    setLoopEnabled(false);
    props.onPanic();
  };
  const panicPointerDown = useRef(false);
  const onPanicClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    if (event.detail > 0 && panicPointerDown.current) {
      panicPointerDown.current = false;
      return;
    }
    panicPointerDown.current = false;
    panicReset();
  };
  useEffect(() => {
    const capturePanicPress = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest("[data-panic-button]")) return;
      panicPointerDown.current = true;
      event.stopPropagation();
      panicReset();
    };
    document.addEventListener("pointerdown", capturePanicPress, true);
    return () => document.removeEventListener("pointerdown", capturePanicPress, true);
  }, [props.onPanic]);
  const selectPatch = (id: string) => {
    stopLoop();
    onPatchSelect(id);
  };
  const selectPreset = (id: string) => {
    stopLoop();
    onPresetSelect(id);
  };
  const handlePedalChange = (pedal: "sustain" | "sostenuto" | "soft", pressed: boolean) => {
    setPedalsDown(current => {
      const next = new Set(current);
      if (pressed) next.add(pedal); else next.delete(pedal);
      return next;
    });
    onPedalChange(pedal, pressed);
  };
  const generateSound = (kind: string) => {
    if (!patch) return;
    const random = (min: number, max: number) => min + Math.random() * (max - min);
    const params = { ...patch.params };
    params.volume = random(0.32, 0.72);
    params.randomness = kind === "Note" || kind === "Warm Pad" ? 0 : random(0, 0.14);
    params.frequency = random(110, 900);
    params.shape = Math.round(random(0, 5));
    params.shapeCurve = random(0.6, 2.6);
    params.attack = random(0, 0.06);
    params.decay = random(0.02, 0.18);
    params.sustain = random(0.02, 0.24);
    params.release = random(0.05, 0.38);
    params.sustainVolume = random(0.45, 0.9);
    params.noise = random(0, 0.18);
    params.slide = random(-5, 5);
    params.repeat = 0;
    if (kind === "Pickup") {
      params.frequency = random(220, 700); params.attack = random(0, 0.03); params.pitchJump = random(99, 500); params.pitchJumpTime = random(0.04, 0.12);
    } else if (kind === "Powerup") {
      params.frequency = random(180, 550); params.attack = random(0.03, 0.14); params.sustain = random(0.16, 0.4); params.release = random(0.18, 0.5); params.slide = random(2, 18);
    } else if (kind === "Shoot") {
      params.frequency = random(320, 1000); params.attack = 0; params.sustain = random(0.03, 0.12); params.release = random(0.03, 0.12); params.noise = random(0.08, 0.4); params.slide = random(-26, -5);
    } else if (kind === "Note" || kind === "Warm Pad") {
      params.frequency = kind === "Warm Pad" ? 220 : random(180, 440); params.shape = kind === "Warm Pad" ? 1 : 0; params.attack = random(0.12, 0.34); params.sustain = 0.8; params.release = 0.5; params.decay = 0.22; params.sustainVolume = 0.62; params.noise = 0; params.slide = 0;
    } else if (kind === "Jump") {
      params.frequency = random(120, 300); params.pitchJump = random(180, 520); params.pitchJumpTime = random(0.04, 0.18); params.sustain = random(0.07, 0.2);
    } else if (kind === "Blip") {
      params.frequency = random(500, 1100); params.attack = 0; params.sustain = random(0.01, 0.07); params.release = random(0.02, 0.1); params.noise = 0;
    } else if (kind === "Hit") {
      params.frequency = random(55, 180); params.shape = 3; params.attack = 0; params.sustain = random(0.02, 0.09); params.release = random(0.08, 0.28); params.noise = random(0.04, 0.2);
    } else if (kind === "Explosion") {
      params.frequency = random(45, 180); params.shape = 3; params.attack = 0; params.sustain = random(0.12, 0.35); params.release = random(0.3, 0.8); params.noise = random(0.28, 0.72); params.slide = random(-20, -3);
    }
    const id = `generated-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
    const created: SoundPatch = { ...patch, id, name: `${kind} sound`, category: kind, isBuiltin: false, params };
    previewCandidate(created);
  };
  const copyPatch = () => {
    if (!patch) return;
    const copy = { ...patch, id: `copy-${Date.now()}`, name: `${patch.name} - Copy`, isBuiltin: false, params: { ...patch.params }, ext: { ...patch.ext } };
    previewCandidate(copy);
  };
  const copyCode = async () => {
    if (!codeText) return;
    try {
      await navigator.clipboard.writeText(codeText);
    } catch {
      codePanelRef.current?.select();
    }
  };
  const openLoadSound = () => setRawOpen(open => !open);
  const clearCustom = (includeFavorites: boolean) => {
    const targets = patches.filter(item => !item.isBuiltin && (includeFavorites || !favorites.has(item.id)));
    if (!targets.length) return;
    const message = includeFavorites
      ? "Remove all custom sounds? Built-in starter sounds will stay."
      : "Remove all non-favorite custom sounds?";
    if (!window.confirm(message)) return;
    targets.forEach(item => onPatchDelete(item.id));
    if (includeFavorites) {
      setFavorites(current => {
        const next = new Set(current);
        targets.forEach(item => next.delete(item.id));
        return next;
      });
    }
  };
  const sharePatch = () => patch && onSharePatch(patch);
  const handleHeldNotesChange = useMemo(() => (notes: string[]) => setHeldNotes(notes), []);

  return <main className="zzfx-studio" data-testid="zzfxmod26-studio"
    onPointerDownCapture={event => {
      const target = event.target;
      if (target instanceof Element && target.closest('input[type="range"], .envelope-handle')) props.onBeginPatchEdit();
    }}
    onPointerUpCapture={props.onEndPatchEdit} onPointerCancelCapture={props.onEndPatchEdit}
    onFocusCapture={event => {
      if (event.target instanceof HTMLInputElement && event.target.classList.contains("patch-name-input")) props.onBeginPatchEdit();
    }}
    onBlurCapture={event => {
      if (event.target instanceof HTMLInputElement && event.target.classList.contains("patch-name-input")) props.onEndPatchEdit();
    }}
    onKeyDownCapture={event => {
      if (event.target instanceof HTMLInputElement && event.target.type === "range") props.onBeginPatchEdit();
    }} onKeyUpCapture={event => {
      if (event.target instanceof HTMLInputElement && event.target.type === "range") props.onEndPatchEdit();
    }}>
    <header className="studio-topbar">
      <div className="brand-lockup">
        <Link href="/" className="return-suite" data-testid="link-return-suite" aria-label="Return to AWL Creative Suite">
          <ArrowLeft size={15} /> <span>Suite</span>
        </Link>
        <span className="brand-stamp"><Waves size={19} /></span>
        <div><span className="eyebrow">AWL CREATIVE SUITE / MODULE 26</span><h1>ZZFX<span>MOD</span>26</h1></div>
      </div>
      <div className="topbar-right">
        <span className={`audio-state audio-${props.audioStatus ?? "idle"}`} role="status" aria-label={props.muted ? "Audio muted" : `Audio engine ${props.audioStatus ?? "idle"}`}><i />{props.muted ? "MUTED" : props.audioStatus === "ready" ? "ENGINE RUNNING" : props.audioStatus === "starting" ? "STARTING AUDIO" : "TAP A KEY TO START"}</span>
        <div className="history-actions"><button type="button" aria-label="Undo" title="Undo" disabled={!props.canUndo} onClick={props.onUndo}><Undo2 size={15} /></button><button type="button" aria-label="Redo" title="Redo" disabled={!props.canRedo} onClick={props.onRedo}><Redo2 size={15} /></button></div>
        <span className="engine-tag"><span className="live-dot" /> SOUND WORKSHOP</span><button className="text-action" type="button" data-testid="button-export-sample" onClick={onSampleExport}><Download size={15} /> Export WAV</button></div>
    </header>
    <div className="studio-layout">
        <section className="patch-heading">
          <div className="patch-heading-copy"><div className="eyebrow">{patch?.category ?? "PATCH DESIGN"} <span className="divider-slash">/</span> {patch?.id ?? "NO PATCH SELECTED"}</div>
            {patch ? <input aria-label="Patch name" data-testid="input-patch-name" className="patch-name-input" value={patch.name} onChange={event => onPatchChange({ ...patch, name: event.currentTarget.value })} /> :
              <h2 className="empty-title">{patchLoading ? "Opening the drawer…" : "Choose a patch to begin"}</h2>}
            <p className="patch-subtitle" data-testid="patch-save-status">{props.hasUnsavedChanges ? "Unsaved working sound · preview freely, then press Save patch to keep it." : hasPatch ? "Saved sound · edits stay unsaved until you press Save patch." : "Select a sound in the library, or start from a preset."}</p></div>
          <div className="main-actions">
            <button type="button" className="button-quiet" data-testid="button-new-patch" disabled={!patch || !onNewPatch} onClick={() => onNewPatch?.()}><Plus size={15} /> New patch</button>
            <button type="button" className="button-quiet" data-testid="button-audition" disabled={!patch} onClick={() => patch && onAudition(patch, loopEnabled)}><Volume2 size={16} /> Audition</button>
            <button type="button" className="button-save" data-testid="button-save-patch" disabled={!patch || isSaving} onClick={() => patch && onSave(patch)}><Save size={16} /> {isSaving ? "Saving…" : "Save patch"}</button>
            <SourceDownloads />
          </div>
        </section>

        {status ? <div className={`studio-status status-${status.tone ?? "info"}`} role="status" data-testid="status-studio"><span className="status-dot" />{status.message}</div> : null}

        <section className="studio-left-column" aria-label="Keyboard, generation and code">
          <div className="performance-volume">
            <label htmlFor="performance-volume">Volume {Math.round(masterVolume * 100)}%</label>
            <input id="performance-volume" type="range" min="0" max="1" step="0.01" value={masterVolume} onChange={event => onMasterVolumeChange(Number(event.currentTarget.value))} />
            <button type="button" className="audio-test" data-testid="button-test-tone" onClick={props.onAudioTest}>Test tone</button>
            <span>{heldNotes.length ? heldNotes.join(" + ") : "Keyboard ready"}</span>
          </div>
        <Keyboard onNoteOn={onNoteOn} onNoteOff={onNoteOff} onNoteVolumeChange={props.onNoteVolumeChange} onNoteGlide={props.onNoteGlide}
            muted={props.muted} onMuteToggle={props.onMuteToggle} onPanicClick={onPanicClick} onResetPatch={props.onResetPatch}
            analyser={props.analyser} resetKey={props.keyboardResetKey} onPedalChange={handlePedalChange} onDamperTailChange={props.onDamperTailChange}
            onPedalLatchChange={props.onPedalLatchChange} activePedals={pedalsDown} onHeldNotesChange={handleHeldNotesChange}
            soundingNotes={props.soundingKeyboardNotes ?? []}
            harmonics={patch?.ext.harmonics ?? DEFAULT_HARMONIC_SETTINGS} onHarmonicsChange={patch ? updateHarmonics : () => undefined}
            harmonicsDisabled={!patch} audioSampleRate={props.audioSampleRate}
            pitchBend={props.pitchBend} mod1={props.mod1} mod2={props.mod2}
            onPitchBendChange={props.onPitchBendChange} onModChange={props.onModChange} />
          <section className="generate-panel panel">
            <div className="panel-title"><div><span className="eyebrow">ORIGINAL ZzFX WORKFLOW</span><h2>Generate</h2></div><Sparkles size={17} /></div>
            <div className="generate-featured">
              <button type="button" className="generate-primary" onClick={() => generateSound("Random")}><Dices size={15} />Random</button>
              <button type="button" className="generate-primary" disabled={!patch} onClick={mutateAll}><Dices size={15} />Mutate</button>
              <button type="button" className="generate-primary" disabled={!patch} onClick={copyPatch}><Copy size={15} />Copy</button>
            </div>
            <div className="generate-grid">{["Pickup", "Powerup", "Shoot", "Note", "Jump", "Blip", "Hit", "Explosion"].map(kind =>
              <button type="button" key={kind} disabled={!patch} onClick={() => generateSound(kind)}>{kind}</button>)}</div>
          </section>
          <section className="code-panel panel">
            <div className="code-panel-heading"><div><span className="eyebrow">SOURCE</span><h2>ZzFX code</h2></div>
              <button type="button" className="icon-action code-copy" aria-label="Copy ZzFX code" title="Copy ZzFX code" disabled={!patch} onClick={() => { void copyCode(); }}><Copy size={15} /></button>
            </div>
            <div className="code-formats" role="group" aria-label="Code format">
              {([["compact", "Compact"], ["full", "Full"], ["littlejs", "LittleJS"], ["lua", "Lua"]] as const).map(([format, label]) =>
                <button type="button" key={format} aria-pressed={codeFormat === format} className={codeFormat === format ? "format-selected" : ""} onClick={() => setCodeFormat(format)}>{label}</button>)}
            </div>
            <textarea ref={codePanelRef} className="code-output" value={codeText} readOnly aria-label="Generated ZzFX code" />
            <button type="button" className="raw-toggle" data-testid="button-toggle-code" onClick={openLoadSound}><FileCode2 size={15} /> Load sounds from code <span>{rawOpen ? "−" : "+"}</span></button>
            {rawOpen ? <div className="raw-code-panel"><label htmlFor="raw-code">Paste a ZzFX array or Suite patch</label><textarea id="raw-code" data-testid="input-raw-code" value={rawText} onChange={event => setRawText(event.currentTarget.value)} placeholder="[0.5, 0.2, 220, …]" />
              <div className="raw-actions">
                <button type="button" data-testid="button-import-code" disabled={!rawText.trim()} onClick={() => onRawCodeImport(rawText)}>Load sound</button>
                <button type="button" data-testid="button-export-code" onClick={() => onRawCodeExport()}>Copy array</button>
                <button type="button" data-testid="button-export-suite-json" disabled={!patch || !onSuiteBundleExport} onClick={() => onSuiteBundleExport?.()}>Suite JSON</button>
              </div></div> : null}
          </section>
        </section>

        <section className={`studio-center-column ${!hasPatch ? "board-empty" : ""}`} aria-label="Sound parameters">
          <section className="synth-panel panel">
            <div className="panel-title"><SectionHeading index="01" title="Classic ZzFX" note="Original parameters with linked graphical controls" /><div className="parameter-toolbar">
              <button type="button" aria-label={allLocked ? "Unlock all parameters" : "Lock all parameters"} title={allLocked ? "Unlock all parameters" : "Lock all parameters"} aria-pressed={allLocked} onClick={toggleAllLocks}><LockKeyhole size={14} /></button>
              <button type="button" aria-label="Mutate unlocked parameters" title="Mutate unlocked parameters" onClick={mutateAll}><Dices size={14} /></button>
              <button type="button" aria-label="Reset all parameters" title="Reset all parameters" onClick={resetAll}><RotateCcw size={14} /></button>
            </div></div>
            <EnvelopeEditor params={patch?.params ?? classicDefaults} disabled={!patch} onChange={setPatchParameters} />
            <div className="control-grid classic-control-grid">{classicFields.map(field => <RangeControl key={field.key} id={`classic-${field.key}`} label={field.label}
              value={patch?.params[field.key] ?? 0} min={field.min} max={field.max} step={field.step} unit={field.unit} disabled={!patch}
              curvedRelease={field.key === "release"}
              locked={lockedFields.has(field.key)} onToggleLock={() => setLockedFields(current => {
                const next = new Set(current);
                if (next.has(field.key)) next.delete(field.key); else next.add(field.key);
                return next;
              })} onMutate={() => mutateParameter(field.key)} onReset={() => updateClassic(field.key, classicDefaults[field.key])}
              onChange={value => updateClassic(field.key, value)} />)}</div>
          </section>
          <section className="suite-panel panel">
            <div className="panel-title"><SectionHeading index="02" title="Suite extensions" note="Additional controls below the original parameters" /><span className="extension-mark">EXT</span></div>
            <div className="filter-row"><label htmlFor="filter-type">FILTER TYPE</label><div className="select-wrap inline-select"><select id="filter-type" data-testid="select-filter-type" value={patch?.ext.filterType ?? "off"} disabled={!patch} onChange={event => updateExtension("filterType", event.currentTarget.value as SuiteExtension["filterType"])}>
              <option value="off">Off</option><option value="lowpass">Low-pass</option><option value="highpass">High-pass</option><option value="bandpass">Band-pass</option></select><ChevronDown size={15} /></div></div>
            <div className="control-grid extension-grid">{extensionFields.map(field => <RangeControl key={field.key} id={`ext-${field.key}`} label={field.label} value={patch?.ext[field.key] as number ?? 0}
              min={field.min} max={field.max} step={field.step} unit={field.unit} disabled={!patch} onChange={value => updateExtension(field.key, value)} />)}</div>
            <div className="extension-foot"><SlidersHorizontal size={13} /> Suite-only values stay nested under <code>ext</code>.</div>
          </section>
        </section>


        <aside className="studio-right-column" aria-label="Library and playing tools below the sound editor">
          <PatchBrowser patches={orderedPatches} selectedId={patches.some(item => item.id === selectedPatchId) ? selectedPatchId : undefined} loading={patchLoading} error={patchError}
            favorites={favorites} onSelect={selectPatch} onFavorite={toggleFavorite} />
          <section className="library-actions panel" aria-label="Library actions">
            <div className="library-action-grid">
              <button type="button" disabled={!patch} onClick={() => patch && setPinnedPatchId(patch.id)}><ArrowLeft size={13} />Top</button>
              <button type="button" disabled={!patch} onClick={copyPatch}><Copy size={13} />Clone</button>
              <button type="button" disabled={!patch || patch.isBuiltin} title={patch?.isBuiltin ? "Built-in sounds are protected" : "Remove this custom sound"} onClick={() => patch && window.confirm(`Remove “${patch.name}”?`) && onPatchDelete(patch.id)}><Trash2 size={13} />Remove</button>
              <button type="button" disabled={!patch} onClick={sharePatch}>Share</button>
              <button type="button" disabled={!patch} onClick={onSampleExport}><Download size={13} />Save WAV</button>
              <button type="button" onClick={openLoadSound}><FileCode2 size={13} />Load Sound</button>
              <button type="button" onClick={() => libraryInput.current?.click()}><FileUp size={13} />Import</button>
              <button type="button" onClick={onLibraryExport}><Download size={13} />Export</button>
              <button type="button" title="Remove custom sounds except favorites; built-in sounds stay" onClick={() => clearCustom(false)}>Clear custom</button>
              <button type="button" title="Remove all custom sounds including favorites; built-in sounds stay" onClick={() => clearCustom(true)}>Clear incl. favs</button>
              <button type="button" aria-pressed={sortAlphabetically} onClick={() => setSortAlphabetically(value => !value)}>Sort</button>
              <button type="button" aria-pressed={favoritesOnly} onClick={() => setFavoritesOnly(value => !value)}>Favs Only</button>
              <button type="button" aria-pressed={loopEnabled} disabled={!patch && !loopEnabled}
                title="Loop the selected sound; it restarts as you edit" onClick={() => {
                if (loopEnabled) { setLoopEnabled(false); onStop(); }
                else setLoopEnabled(true);
              }}>Loop {loopEnabled ? "On" : "Off"}</button>
            </div>
            <p className="library-note">Remove and Clear affect only your custom sounds. Built-in sounds stay.</p>
            <input ref={libraryInput} className="visually-hidden" type="file" accept=".txt,text/plain" aria-label="Import ZzFX sound list"
              onChange={event => { const file = event.currentTarget.files?.[0]; if (file) onLibraryImport(file); event.currentTarget.value = ""; }} />
          </section>
          <section className="preset-panel panel">
            <div className="panel-title"><div><span className="eyebrow">STARTING POINT</span><h2>Presets</h2></div><Sparkles size={17} /></div>
            <div className="preset-list">{presets.map(preset => <button type="button" key={preset.id} data-testid={`preset-${preset.id}`}
              className={selectedPresetId === preset.id ? "preset-selected" : ""} aria-pressed={selectedPresetId === preset.id}
              onClick={() => selectPreset(preset.id)}><span>{preset.name}</span><small>{preset.description}</small></button>)}</div>
          </section>
          <section className="import-panel panel">
            <div className="panel-title"><div><span className="eyebrow">IN / OUT</span><h2>Bring a sound</h2></div><FileUp size={18} /></div>
            <input ref={sampleInput} type="file" accept="audio/*,.wav,.mp3,.ogg,.m4a" className="visually-hidden" data-testid="input-sample-file"
              aria-label="Choose an audio sample" onChange={event => { const file = event.currentTarget.files?.[0]; if (file) onSampleImport(file); event.currentTarget.value = ""; }} />
            <button type="button" className="import-drop" data-testid="button-import-sample" onClick={() => sampleInput.current?.click()}>
              <span className="upload-symbol"><FileUp size={17} /></span><span><b>{props.sampleName || "Import audio sample"}</b><small>{props.sampleName ? "Tap to replace sample" : "WAV, MP3 or OGG · local only"}</small></span><ChevronDown size={15} className="drop-arrow" />
            </button>
            {props.sampleName ? <button type="button" className="sample-play" data-testid="button-play-sample" onClick={props.onSamplePlay} disabled={isPlaying || props.muted}><Play size={14} fill="currentColor" /> Play imported sample</button> : null}
          </section>
          <SequenceEditor sequence={props.sequence} tempo={props.tempo} playing={props.sequencePlaying} onSequenceChange={onSequenceChange} onTempoChange={onTempoChange} onSequencePlay={props.onSequencePlay} onSequenceStop={props.onSequenceStop} />
        </aside>
      </div>
  </main>;
}
