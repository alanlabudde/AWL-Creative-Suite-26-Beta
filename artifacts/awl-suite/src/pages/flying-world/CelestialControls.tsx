import { useEffect, useState } from "react";
import type { FlyingWorldEngine } from "./FlyingWorldEngine";
import { MOON_PHASE_PRESETS, SUN_PRESETS, type SunPreset } from "./celestialModel";
import { DEFAULT_OBSERVER_LOCATION } from "./cosmodialSky";
import "./celestial-controls.css";
import { moonSizeToSlider, readMoonSize, saveMoonSize, sliderToMoonSize } from "./moonAppearance";
import {
  readReflectionBrightness, reflectionBrightnessFromSlider, reflectionBrightnessToSlider, saveReflectionBrightness,
} from "./reflectionBrightness";

type Props = {
  getEngine: () => FlyingWorldEngine | null;
  enabled: boolean;
  onEnabledChange: (enabled: boolean) => void;
  onInspect: (body: "sun" | "moon") => void;
  hudEnabled: boolean;
  onHudEnabledChange: (enabled: boolean) => void;
};
function localDateInput(ms: number) {
  const date = new Date(ms);
  return new Date(ms - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export default function CelestialControls({ getEngine, enabled, onEnabledChange, onInspect, hudEnabled, onHudEnabledChange }: Props) {
  const [moonSize, setMoonSize] = useState(() => getEngine()?.getCelestialStatus().moonSize ?? readMoonSize());
  const [reflectionBrightness, setReflectionBrightness] = useState(() =>
    getEngine()?.getCelestialStatus().reflectionBrightness ?? readReflectionBrightness());
  const [status, setStatus] = useState(() => getEngine()?.getCelestialStatus());
  const [dateInput, setDateInput] = useState(() => localDateInput(status?.timestampMs ?? Date.now()));
  const [latitude, setLatitude] = useState(String(status?.observer.latitude ?? DEFAULT_OBSERVER_LOCATION.latitude));
  const [longitude, setLongitude] = useState(String(status?.observer.longitude ?? DEFAULT_OBSERVER_LOCATION.longitude));
  const [error, setError] = useState("");
  const [selected, setSelected] = useState("");
  useEffect(() => {
    const refresh = () => setStatus(getEngine()?.getCelestialStatus());
    refresh();
    const timer = window.setInterval(refresh, 500);
    return () => window.clearInterval(timer);
  }, [getEngine]);

  const preview = async (kind: "sun" | "moon" | "daytime-moon", value: SunPreset | number, label: string) => {
    const engine = getEngine();
    if (!engine) return;
    setError("");
    setSelected(label);
    try {
      if (!await engine.previewCelestial(kind, value)) return;
      onEnabledChange(true);
      onInspect(kind === "sun" ? "sun" : "moon");
      const next = engine.getCelestialStatus();
      setDateInput(localDateInput(next.timestampMs));
      setStatus(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not select that preview.");
    }
  };
  const live = () => {
    getEngine()?.resetCelestialToLiveNow();
    onEnabledChange(true);
    setError("");
    setSelected("");
    setDateInput(localDateInput(Date.now()));
    setStatus(getEngine()?.getCelestialStatus());
  };
  return (
    <section className="fw-world-setting-card fw-celestial-controls" aria-labelledby="fw-celestial-title">
      <div className="fw-world-card-heading">
        <div><span className="fw-world-step">SUN · MOON · TIME</span><h3 id="fw-celestial-title">Astronomical sky</h3></div>
        <span className="fw-world-kind">{enabled ? status?.live ? "LIVE" : "PREVIEW" : "MANUAL"}</span>
      </div>
      <label className="fw-night-sky-toggle">
        <input type="checkbox" checked={enabled} onChange={e => onEnabledChange(e.currentTarget.checked)} />
        <span>Use astronomical sky & sunlight</span>
      </label>
      <p>Knoxville and your computer clock by default. Sun, Moon, planets, light, and sky share one time.
        Switch this off to use your old manual Sun and sky-image controls.</p>

      <div className="fw-celestial-status" role="status" aria-live="polite">
        {status?.loading ? "Calculating sky…" : status?.moonPhase
          ? `${status.moonPhase} · ${status.moonIllumination}% illuminated` : "Loading astronomy…"}
        <small>{new Date(status?.timestampMs ?? Date.now()).toLocaleString()} · {Intl.DateTimeFormat().resolvedOptions().timeZone}</small>
        {!status?.loading && status?.sunAltitude !== undefined && <small>Sun {status.sunAltitude.toFixed(1)}° · Moon {status.moonAltitude?.toFixed(1)}° above horizon</small>}
      </div>
      {(error || status?.error) && <p className="fw-celestial-error" role="alert">{error || status?.error}</p>}
      <div className="fw-celestial-live-row">
        <button type="button" className="fw-world-file-button" onClick={live}>Live / Now</button>
        <span>Real computer time</span>
      </div>
      <label className="fw-celestial-field fw-moon-size-control">
        <span>Moon size · <strong>{moonSize.toFixed(1)}×</strong></span>
        <input type="range" min="0" max="100" step="0.25" aria-label="Moon size"
          aria-valuetext={`${moonSize.toFixed(1)} times astronomical size`}
          value={moonSizeToSlider(moonSize)} onChange={e => {
            const size = sliderToMoonSize(Number(e.currentTarget.value));
            setMoonSize(size);
            const engine = getEngine();
            if (engine) engine.setMoonSize(size);
            else saveMoonSize(size);
          }} />
        <span className="fw-moon-size-ends"><small>1× · Astronomical</small><small>16× · Giant Moon</small></span>
      </label>
      <p>Artistic size only; position and phase remain astronomical.
        {status?.moonSizeSaved === false ? " Browser storage is unavailable; size lasts for this visit." : " Size is saved on this browser."}</p>
      <label className="fw-celestial-field fw-moon-size-control fw-reflection-brightness-control">
        <span>Celestial reflection brightness · <strong>{reflectionBrightness.toFixed(1)}×</strong></span>
        <input type="range" min="0" max="100" step="0.25" disabled={!enabled}
          aria-label="Celestial reflection brightness"
          aria-valuetext={`${reflectionBrightness.toFixed(1)} times celestial highlight brightness`}
          value={reflectionBrightnessToSlider(reflectionBrightness)} onChange={e => {
            const brightness = reflectionBrightnessFromSlider(Number(e.currentTarget.value));
            setReflectionBrightness(brightness);
            const engine = getEngine();
            if (engine) engine.setCelestialReflectionBrightness(brightness);
            else saveReflectionBrightness(brightness);
          }} />
        <span className="fw-moon-size-ends"><small>1× · Original</small><small>20× · Strong highlights</small></span>
      </label>
      <p>Boosts reflected Sun, Moon, and stars on water and chrome—not the sky itself.
        The overall reflection-strength control still applies.
        {status?.reflectionBrightnessSaved === false ? " Browser storage is unavailable; brightness lasts for this visit." : " Brightness is saved on this browser."}</p>
      <label className="fw-night-sky-toggle">
        <input type="checkbox" checked={hudEnabled} onChange={e => onHudEnabledChange(e.currentTarget.checked)} />
        <span>Show flight HUD · includes Moon phase label</span>
      </label>

      <details open className="fw-celestial-preview">
        <summary>Debug sky previews</summary>
        <p>Presets pause flight and look toward the selected body (or its horizon bearing at night). Close settings for the full view.
          The Moon uses your size setting without extra inspection magnification. Move the joystick or resume flight to look around.</p>
        <div className="fw-celestial-preset-grid" role="group" aria-label="Sun stage previews">
          {SUN_PRESETS.map(p => <button key={p.id} type="button" aria-pressed={selected === p.label}
            onClick={() => void preview("sun", p.id, p.label)} title={p.label}>
            <span aria-hidden="true">{p.icon}</span><small>{p.label}</small>
          </button>)}
        </div>
        <h4>Moon phases</h4>
        <div className="fw-celestial-preset-grid" role="group" aria-label="Moon phase previews">
          {MOON_PHASE_PRESETS.map(p => <button key={p.angle} type="button" aria-label={`Preview ${p.label}`}
            aria-pressed={selected === p.label} title={p.label}
            onClick={() => void preview("moon", p.angle, p.label)}>
            <span aria-hidden="true">{p.icon}</span><small>{p.label}</small>
          </button>)}
        </div>
        <button className="fw-world-file-button" type="button"
          onClick={() => void preview("daytime-moon", 90, "Daytime Moon")}>☀️ Daytime Moon</button>
        <p>Moon presets find a real date near that phase and favor visibility. New Moon is normally
          invisible; a phase can remain below the horizon at extreme latitudes. Daytime Moon finds a blue-sky preview.</p>
      </details>
      <label className="fw-celestial-field">
        <span>Manual date/time · your device’s time zone</span>
        <input type="datetime-local" value={dateInput} onChange={e => setDateInput(e.currentTarget.value)} />
      </label>
      <button type="button" className="fw-world-file-button" onClick={() => {
        try {
          const ms = new Date(dateInput).getTime();
          if (!Number.isFinite(ms)) throw new Error("Enter a valid date and time.");
          onEnabledChange(true);
          getEngine()?.setAstronomicalSunEnabled(true);
          getEngine()?.setCelestialTime(ms);
          setSelected(""); setError("");
        } catch (e) { setError(e instanceof Error ? e.message : "Invalid date."); }
      }}>Preview date/time</button>
      <div className="fw-celestial-location">
        <label className="fw-celestial-field"><span>Latitude</span>
          <input type="number" min="-90" max="90" step="any" value={latitude} onChange={e => setLatitude(e.currentTarget.value)} /></label>
        <label className="fw-celestial-field"><span>Longitude</span>
          <input type="number" min="-180" max="180" step="any" value={longitude} onChange={e => setLongitude(e.currentTarget.value)} /></label>
      </div>
      <div className="fw-celestial-actions">
        <button type="button" className="fw-world-file-button" onClick={() => {
          try {
            if (!latitude.trim() || !longitude.trim()) throw new Error("Enter both latitude and longitude.");
            getEngine()?.setObserverLocation({ latitude: Number(latitude), longitude: Number(longitude), elevationMeters: 270 });
            setError("");
          } catch (e) { setError(e instanceof Error ? e.message : "Invalid location."); }
        }}>Apply location</button>
        <button type="button" className="fw-world-file-button" onClick={() => {
          setLatitude(String(DEFAULT_OBSERVER_LOCATION.latitude)); setLongitude(String(DEFAULT_OBSERVER_LOCATION.longitude));
          getEngine()?.setObserverLocation(DEFAULT_OBSERVER_LOCATION); setError("");
        }}>Knoxville</button>
      </div>
      <p>Location determines the sky; time zone only formats the clock. Cached sky reflections include the Sun, Moon, and visible stars.</p>
    </section>
  );
}
