import { useState } from "react";
import { suiteAudio } from "@/audio/engine/suiteAudioEngine";
import {
  HELD_NOTE_LOOP_SECONDS,
  HELD_NOTE_LOOP_CROSSFADE_SECONDS,
  MIN_HELD_NOTE_LOOP_SECONDS,
  MAX_HELD_NOTE_LOOP_SECONDS,
  MAX_HELD_NOTE_LOOP_CROSSFADE_SECONDS,
} from "@/audio/engine/sustainLoop";
import "./loopTuning.css";

export default function LoopTuning() {
  const [length, setLength] = useState(() => suiteAudio.getSustainLoopTuning().loopSeconds);
  const [crossfade, setCrossfade] = useState(() => suiteAudio.getSustainLoopTuning().crossfadeSeconds);
  const update = (nextLength: number, nextCrossfade: number) => {
    setLength(nextLength);
    setCrossfade(nextCrossfade);
    suiteAudio.setSustainLoopTuning(nextLength, nextCrossfade);
  };

  return <details className="zzfx-loop-tuning" data-testid="advanced-loop-tuning">
    <summary>Advanced loop tuning</summary>
    <p>Keyboard sustain only · applies to new notes · session only</p>
    <div className="zzfx-loop-tuning-controls">
      <label htmlFor="sustain-loop-length">
        <span>Loop length <output htmlFor="sustain-loop-length">{length.toFixed(2)} s</output></span>
        <input id="sustain-loop-length" type="range" min={MIN_HELD_NOTE_LOOP_SECONDS}
          max={MAX_HELD_NOTE_LOOP_SECONDS} step="0.01" value={length}
          onChange={event => update(Number(event.currentTarget.value), crossfade)} />
      </label>
      <label htmlFor="sustain-crossfade">
        <span>Crossfade <output htmlFor="sustain-crossfade">{Math.round(crossfade * 1000)} ms</output></span>
        <input id="sustain-crossfade" type="range" min="0"
          max={MAX_HELD_NOTE_LOOP_CROSSFADE_SECONDS * 1000} step="1" value={Math.round(crossfade * 1000)}
          onChange={event => update(length, Number(event.currentTarget.value) / 1000)} />
      </label>
    </div>
    <div className="zzfx-loop-tuning-footer">
      <small>Length is a target; nearby waveform matches may shift it slightly. Separate from audition Loop.</small>
      <button type="button" onClick={() => update(HELD_NOTE_LOOP_SECONDS, HELD_NOTE_LOOP_CROSSFADE_SECONDS)}>Restore loop defaults</button>
    </div>
  </details>;
}
