import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import StudioView from "./studio/StudioView";
import LoopTuning from "./LoopTuning";
import type { SoundPatch, SuiteExtension, StudioStatus, StudioViewProps, ZzfxClassicParams, SequenceStep } from "./studio/types";
import type { ModulationSlotState, PatchExtensions, SuitePatch, SuiteSong, ZzfxParams } from "@/audio/types";
import { suiteAudio } from "@/audio/engine/suiteAudioEngine";
import { applyBitCrush, generateZzfxSamples } from "@/audio/engine/zzfxCore";
import {
  DEFAULT_HARMONIC_SETTINGS,
  DEFAULT_PATCHES,
  clonePatch,
  makeSuiteExportBundle,
  parseClassicZzfxArray,
  parseSuiteExportBundle,
  toClassicZzfxArray,
} from "@/audio/engine/soundBankStore";
import { downloadBlob, encodeWav } from "@/audio/wavExport";
import { parseSammyBridgeCommand, postSammyBridgeEvent } from "./sammyBridge";

const PARAM_KEYS: (keyof ZzfxClassicParams)[] = [
  "volume", "randomness", "frequency", "attack", "sustain", "release", "shape", "shapeCurve",
  "slide", "deltaSlide", "pitchJump", "pitchJumpTime", "repeat", "noise", "modulation",
  "bitCrush", "delay", "sustainVolume", "decay", "tremolo",
];

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const DEFAULT_ZZFX_VALUES = [1, 0.05, 220, 0, 0, 0.1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0];

function toStudioPatch(patch: SuitePatch): SoundPatch {
  const params = Object.fromEntries(
    PARAM_KEYS.map((key, index) => [key, patch.params[index] ?? DEFAULT_ZZFX_VALUES[index]]),
  ) as ZzfxClassicParams;
  const filterType: SuiteExtension["filterType"] = patch.ext.filter.enabled ? patch.ext.filter.mode : "off";
  return {
    id: patch.id,
    name: patch.name,
    category: patch.category,
    isBuiltin: DEFAULT_PATCHES.some((builtIn) => builtIn.id === patch.id),
    params,
    ext: {
      harmonics: { ...(patch.ext.harmonics ?? DEFAULT_HARMONIC_SETTINGS) },
      filterType,
      filterCutoff: patch.ext.filter.cutoffHz,
      filterResonance: patch.ext.filter.resonanceQ,
      stereoWidth: patch.ext.space.stereoWidth,
      reverb: patch.ext.space.reverbMix,
      bitDepth: patch.ext.bitCrush.enabled ? patch.ext.bitCrush.bitDepth : 16,
      pitchFine: patch.ext.pitchFineCents,
    },
  };
}

function toEnginePatch(patch: SoundPatch): SuitePatch {
  const params = PARAM_KEYS.map((key) => patch.params[key]) as ZzfxParams;
  const filterMode = patch.ext.filterType === "off" ? "lowpass" : patch.ext.filterType;
  const bitDepth = Math.max(1, Math.min(16, Math.round(patch.ext.bitDepth)));
  const extensions: PatchExtensions = {
    harmonics: { ...patch.ext.harmonics },
    filter: {
      enabled: patch.ext.filterType !== "off",
      mode: filterMode,
      cutoffHz: patch.ext.filterCutoff,
      resonanceQ: patch.ext.filterResonance,
    },
    bitCrush: {
      enabled: bitDepth < 16,
      bitDepth,
      sampleHold: 1,
    },
    space: {
      pan: 0,
      stereoWidth: patch.ext.stereoWidth,
      reverbMix: patch.ext.reverb,
      reverbDecay: 0.7,
    },
    pitchFineCents: patch.ext.pitchFine,
    meta: {
      loopEnabled: false,
      loopIntervalSec: 0.35,
      defaultNoteDurationSec: 0.4,
      aiDescription: "",
      tags: [],
    },
  };
  return {
    id: patch.id,
    name: patch.name.trim().slice(0, 48) || "Untitled Patch",
    category: patch.category ?? "Custom",
    params,
    ext: extensions,
  };
}

function parseNoteSpec(note: string): { midiNote: number; semitoneOffset: number } | null {
  const match = note.match(/^([A-G])(#?)(-?\d+)([+-](?:\d+(?:\.\d+)?))?$/);
  if (!match) return null;
  const pitchClass = NOTE_NAMES.indexOf(`${match[1]}${match[2]}`);
  const octave = Number(match[3]);
  const semitoneOffset = Number(match[4] ?? 0);
  return pitchClass < 0 || !Number.isFinite(octave) || !Number.isFinite(semitoneOffset)
    ? null
    : { midiNote: (octave + 1) * 12 + pitchClass, semitoneOffset };
}

function safeFileName(name: string): string {
  return (name.trim().replace(/[^a-z0-9-_]+/gi, "-").replace(/^-|-$/g, "").slice(0, 48) || "zzfxmod26-sound");
}

function midiToNoteName(midiNote: number): string {
  return `${NOTE_NAMES[((midiNote % 12) + 12) % 12]}${Math.floor(midiNote / 12) - 1}`;
}

function sequenceFromSong(song: SuiteSong | null): SequenceStep[] {
  const notes = new Map(song?.tracks[0]?.notes.map((note) => [note.step, note]) ?? []);
  return Array.from({ length: 16 }, (_, step) => {
    const note = notes.get(step);
    return note
      ? { note: `${midiToNoteName(note.midiNote)}${note.semitoneOffset ? `${note.semitoneOffset > 0 ? "+" : ""}${note.semitoneOffset}` : ""}`, velocity: note.velocity, gate: 0.75 }
      : { note: null, velocity: 0.8, gate: 0.75 };
  });
}

function buildStudioSong(patchId: string, bpm: number, sequence: SequenceStep[]): SuiteSong {
  const notes = sequence.flatMap((step, index) => {
    if (!step.note) return [];
    const parsed = parseNoteSpec(step.note);
    return parsed === null ? [] : [{
      step: index,
      midiNote: parsed.midiNote,
      semitoneOffset: parsed.semitoneOffset,
      velocity: step.velocity,
      durationSteps: 1,
    }];
  });
  return {
    id: "studio-sequence",
    name: "Studio Pattern",
    bpm,
    patternLength: 16,
    tracks: [{ id: "studio-track", patchId, pan: 0, muted: false, solo: false, notes }],
  };
}

export default function ZZFXMOD26Page() {
  const [patches, setPatches] = useState<SoundPatch[]>(() => suiteAudio.getPatches().map(toStudioPatch));
  const [selectedPatchId, setSelectedPatchId] = useState("soft-flute");
  const [workingPatch, setWorkingPatch] = useState<SoundPatch | undefined>();
  const [patchHistory, setPatchHistory] = useState<{ past: SoundPatch[]; future: SoundPatch[] }>({ past: [], future: [] });
  const patchHistoryRef = useRef(patchHistory);
  patchHistoryRef.current = patchHistory;
  const patchEditRef = useRef<{ active: boolean; baseline?: SoundPatch; savedBaseline: boolean }>({ active: false, savedBaseline: false });
  const [status, setStatus] = useState<StudioStatus | undefined>();
  const [audioStatus, setAudioStatus] = useState<"idle" | "starting" | "ready">("idle");
  const [muted, setMuted] = useState(() => suiteAudio.isMuted());
  const [keyboardResetKey, setKeyboardResetKey] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [sequencePlaying, setSequencePlaying] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [sampleName, setSampleName] = useState("");
  const [sampleId, setSampleId] = useState<string | null>(null);
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const [masterVolume, setMasterVolume] = useState(0.82);
  const [rawCode, setRawCode] = useState("");
  const [pitchBend, setPitchBend] = useState(0);
  const [mod1, setMod1] = useState<ModulationSlotState>({ target: "tremolo", amount: 0 });
  const [mod2, setMod2] = useState<ModulationSlotState>({ target: "mouth-wah", amount: 0 });
  const [sequence, setSequence] = useState<SequenceStep[]>(() => {
    const saved = suiteAudio.getSong("studio-sequence");
    return saved ? sequenceFromSong(saved) : sequenceFromSong({
      id: "default",
      name: "Default",
      bpm: 112,
      patternLength: 16,
      tracks: [{
        id: "default-track",
        patchId: "air-chirp",
        pan: 0,
        muted: false,
        solo: false,
        notes: [
          { step: 0, midiNote: 60, semitoneOffset: 0, velocity: 0.82, durationSteps: 1 },
          { step: 2, midiNote: 64, semitoneOffset: 0, velocity: 0.7, durationSteps: 1 },
          { step: 4, midiNote: 67, semitoneOffset: 0, velocity: 0.75, durationSteps: 1 },
          { step: 6, midiNote: 71, semitoneOffset: 0, velocity: 0.6, durationSteps: 1 },
          { step: 8, midiNote: 67, semitoneOffset: 0, velocity: 0.7, durationSteps: 1 },
          { step: 10, midiNote: 64, semitoneOffset: 0, velocity: 0.7, durationSteps: 1 },
          { step: 12, midiNote: 60, semitoneOffset: 0, velocity: 0.78, durationSteps: 1 },
          { step: 14, midiNote: 64, semitoneOffset: 0, velocity: 0.62, durationSteps: 1 },
        ],
      }],
    });
  });
  const [tempo, setTempo] = useState(() => suiteAudio.getSong("studio-sequence")?.bpm ?? 112);
  const noteVoiceIds = useRef(new Map<string, number>());
  const keyboardVoiceNotes = useRef(new Map<number, string>());
  const [soundingKeyboardNotes, setSoundingKeyboardNotes] = useState<string[]>([]);
  const noteRequests = useRef(new Map<string, { note: string; velocity: number }>());
  const transportTimer = useRef<number | null>(null);
  const audioUnlockRef = useRef<Promise<boolean> | null>(null);
  const audioTestTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const playbackGeneration = useRef(0);
  const sammyBridgeEnabledRef = useRef(false);
  const selectedPatch = useMemo(
    () => workingPatch ?? patches.find((patch) => patch.id === selectedPatchId) ?? patches[0],
    [patches, selectedPatchId, workingPatch],
  );
  // Persist pattern edits against the last selected library sound, not each
  // transient Random/Mutate preview. Explicit playback passes the working sound.
  const selectedPatchIdForSong = selectedPatchId;

  useEffect(() => suiteAudio.subscribeVoiceEnded((voiceId) => {
    if (!keyboardVoiceNotes.current.delete(voiceId)) return;
    setSoundingKeyboardNotes(Array.from(new Set(keyboardVoiceNotes.current.values())));
  }), []);

  useEffect(() => {
    if (selectedPatchIdForSong) suiteAudio.registerSong(buildStudioSong(selectedPatchIdForSong, tempo, sequence));
  }, [selectedPatchIdForSong, sequence, tempo]);

  const notify = useCallback((message: string, tone: StudioStatus["tone"] = "info") => {
    setStatus({ message, tone });
  }, []);

  const setHistory = useCallback((next: { past: SoundPatch[]; future: SoundPatch[] }) => {
    patchHistoryRef.current = next;
    setPatchHistory(next);
  }, []);

  const snapshotPatch = (patch: SoundPatch): SoundPatch => ({
    ...patch,
    params: { ...patch.params },
    ext: { ...patch.ext },
  });

  const pushUndoPoint = useCallback((patch: SoundPatch | undefined) => {
    if (!patch) return;
    const history = patchHistoryRef.current;
    setHistory({ past: [...history.past.slice(-19), snapshotPatch(patch)], future: [] });
  }, [setHistory]);

  useEffect(() => {
    suiteAudio.setMasterVolume(masterVolume);
  }, [masterVolume]);

  useEffect(() => {
    const context = analyser?.context;
    if (!context) return;
    const updateState = () => {
      const running = context.state === "running";
      setAudioStatus(running ? "ready" : "idle");
      if (!running && !document.hidden) {
        notify(`Browser audio is ${context.state}. Tap Test tone to restart it.`, "warning");
      }
    };
    context.addEventListener("statechange", updateState);
    return () => context.removeEventListener("statechange", updateState);
  }, [analyser, notify]);

  useEffect(() => {
    const shared = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const sound = shared.get("sound");
    if (!sound) return;
    try {
      const imported = clonePatch(DEFAULT_PATCHES[0]);
      imported.id = `shared-${Date.now()}`;
      imported.name = (shared.get("name") || "Shared Sound").slice(0, 48);
      imported.category = "Shared";
      imported.params = parseClassicZzfxArray(sound);
      suiteAudio.savePatch(imported);
      setPatches(suiteAudio.getPatches().map(toStudioPatch));
      setSelectedPatchId(imported.id);
      window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
      notify(`Loaded shared sound “${imported.name}”.`, "success");
    } catch (error) {
      notify(error instanceof Error ? error.message : "The shared sound could not be loaded.", "error");
    }
  }, [notify]);

  useEffect(() => {
    const current = suiteAudio.getPatches().map(toStudioPatch);
    setPatches(current);
    if (!current.some((patch) => patch.id === selectedPatchId) && current[0]) {
      setSelectedPatchId(current[0].id);
    }
    return () => {
      if (transportTimer.current !== null) window.clearTimeout(transportTimer.current);
      if (audioTestTimer.current !== null) clearTimeout(audioTestTimer.current);
      keyboardVoiceNotes.current.clear();
      suiteAudio.stopAll();
      suiteAudio.resetPerformanceControls();
      noteVoiceIds.current.clear();
      noteRequests.current.clear();
    };
  // Initial hydration only; the listener should not be recreated for patch selection.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const replacePatch = useCallback((next: SoundPatch) => {
    const edit = patchEditRef.current;
    if (edit.active) {
      if (!edit.savedBaseline && edit.baseline) {
        pushUndoPoint(edit.baseline);
        edit.savedBaseline = true;
      }
    } else {
      pushUndoPoint(selectedPatch);
    }
    setWorkingPatch(next);
    setSampleId(null);
    setSampleName("");
  }, [pushUndoPoint, selectedPatch]);

  const armTransport = useCallback((durationMs: number, onComplete?: () => void) => {
    setIsPlaying(true);
    if (transportTimer.current !== null) window.clearTimeout(transportTimer.current);
    transportTimer.current = window.setTimeout(() => {
      setIsPlaying(false);
      setSequencePlaying(false);
      onComplete?.();
      transportTimer.current = null;
    }, Math.max(160, Math.min(30000, durationMs)));
  }, []);

  const ensureAudio = useCallback(async () => {
    if (suiteAudio.isMuted()) {
      notify("Sound is muted. Press Unmute beside Wave.", "warning");
      return false;
    }
    if (masterVolume <= 0) {
      notify("Volume is at zero. Raise the Volume slider above the keyboard.", "warning");
      return false;
    }
    if (suiteAudio.isAudioReady()) {
      setAudioStatus("ready");
      setAnalyser(suiteAudio.getAnalyser());
      return true;
    }
    if (audioUnlockRef.current) return audioUnlockRef.current;
    setAudioStatus("starting");
    const pending = (async () => {
      try {
        await suiteAudio.unlockAudio({ precacheDefaults: false });
        suiteAudio.setMasterVolume(masterVolume);
        setAnalyser(suiteAudio.getAnalyser());
        setAudioStatus("ready");
        return true;
      } catch (error) {
        setAudioStatus("idle");
        notify(error instanceof Error ? error.message : "Audio could not start in this browser.", "error");
        return false;
      }
    })();
    audioUnlockRef.current = pending;
    try {
      return await pending;
    } finally {
      audioUnlockRef.current = null;
    }
  }, [masterVolume, notify]);

  const playEditedPatch = useCallback(async (patch: SoundPatch, showTransport: boolean, loop = false) => {
    const generation = playbackGeneration.current;
    if (!await ensureAudio()) return;
    if (generation !== playbackGeneration.current) return;
    try {
    const enginePatch = toEnginePatch(patch);
    const voiceId = suiteAudio.playPatch(enginePatch, { priority: "normal", loop });
    if (voiceId === null) {
      notify("The audio engine is at its voice limit. Try again in a moment.", "warning");
      return;
    }
    const duration = (enginePatch.params[3] ?? 0)
      + (enginePatch.params[18] ?? 0)
      + (enginePatch.params[4] ?? 0)
      + (enginePatch.params[5] ?? 0.1)
      + (enginePatch.params[16] ?? 0);
    notify(loop ? `Looping “${patch.name}”.` : `Playing “${patch.name}”.`, "success");
    if (loop) setIsPlaying(true);
    else if (showTransport) armTransport(duration * 1000);
    } catch (error) {
      notify(error instanceof Error ? `Sound could not play: ${error.message}` : "Sound could not play.", "error");
    }
  }, [armTransport, ensureAudio, notify]);

  const handleSave = useCallback((patch: SoundPatch) => {
    setIsSaving(true);
    const enginePatch = toEnginePatch(patch);
    const stored = suiteAudio.savePatch(enginePatch);
    const saved = toStudioPatch(enginePatch);
    setPatches((current) => current.some(item => item.id === saved.id)
      ? current.map(item => item.id === saved.id ? saved : item)
      : [saved, ...current]);
    setSelectedPatchId(saved.id);
    setWorkingPatch(undefined);
    setIsSaving(false);
    notify(stored
      ? `Saved “${enginePatch.name}” on this device.`
      : "The patch works for this session, but browser storage is unavailable. Export it to keep a copy.",
    stored ? "success" : "warning");
  }, [notify]);

  const handleBeginPatchEdit = useCallback(() => {
    if (patchEditRef.current.active || !selectedPatch) return;
    patchEditRef.current = { active: true, baseline: snapshotPatch(selectedPatch), savedBaseline: false };
  }, [selectedPatch]);

  const handleEndPatchEdit = useCallback(() => {
    patchEditRef.current = { active: false, savedBaseline: false };
  }, []);

  const handleNewPatch = useCallback(() => {
    if (!selectedPatch) return;
    const id = `custom-${Date.now()}`;
    const draft: SoundPatch = {
      ...selectedPatch,
      id,
      name: "New Patch",
      category: "Custom",
      isBuiltin: false,
      params: { ...selectedPatch.params },
      ext: { ...selectedPatch.ext },
    };
    pushUndoPoint(selectedPatch);
    setWorkingPatch(draft);
    setSampleId(null);
    setSampleName("");
    notify("New unsaved patch created. Audition it, then save when ready.");
  }, [notify, pushUndoPoint, selectedPatch]);

  const handleSamplePlay = useCallback(async () => {
    const generation = playbackGeneration.current;
    if (!await ensureAudio()) return;
    if (generation !== playbackGeneration.current) return;
    if (!sampleId) {
      notify("Import an audio sample first.", "info");
      return;
    }
    const voiceId = suiteAudio.playSample(sampleId);
    const buffer = suiteAudio.getSampleBuffer(sampleId);
    if (voiceId !== null && buffer) {
      armTransport(buffer.duration * 1000);
      notify("Playing the imported audio sample once.", "success");
    } else notify("The sample could not be played. Try Test tone to check browser audio.", "warning");
  }, [armTransport, ensureAudio, notify, sampleId]);

  const handleStop = useCallback((panic = false) => {
    playbackGeneration.current += 1;
    if (audioTestTimer.current !== null) clearTimeout(audioTestTimer.current);
    if (panic) {
      suiteAudio.panicStop();
      suiteAudio.setPitchBend(0);
      setPitchBend(0);
    }
    else suiteAudio.stopAll();
    setKeyboardResetKey(value => value + 1);
    noteVoiceIds.current.clear();
    keyboardVoiceNotes.current.clear();
    setSoundingKeyboardNotes([]);
    noteRequests.current.clear();
    suiteAudio.setPedals({ soft: false, sustain: false, sostenuto: false, latchMode: false });
    setIsPlaying(false);
    setSequencePlaying(false);
    if (transportTimer.current !== null) {
      window.clearTimeout(transportTimer.current);
      transportTimer.current = null;
    }
    notify(panic ? "PANIC STOP — all sound and held controls were cleared." : "Sound stopped — the keyboard and preview are still ready.");
  }, [notify]);

  const handlePanic = useCallback(() => handleStop(true), [handleStop]);

  const handlePitchBendChange = useCallback((normalized: number) => {
    const clamped = Math.max(-1, Math.min(1, normalized));
    setPitchBend(clamped);
    suiteAudio.setPitchBend(clamped * 2);
  }, []);

  const handleModChange = useCallback((slot: 0 | 1, next: ModulationSlotState) => {
    if (slot === 0) setMod1(next);
    else setMod2(next);
    suiteAudio.setModulation(slot, next.target, next.amount);
  }, []);

  useEffect(() => {
    if (window.parent === window || new URLSearchParams(window.location.search).get("sammyEmbed") !== "1") return;
    const parentWindow = window.parent;
    const onMessage = (event: MessageEvent<unknown>) => {
      if (event.origin !== window.location.origin || event.source !== parentWindow) return;
      const command = parseSammyBridgeCommand(event.data);
      if (!command) return;
      switch (command.type) {
        case "set-connection":
          sammyBridgeEnabledRef.current = command.enabled;
          break;
        case "set-instrument-level":
          setMasterVolume(command.level);
          break;
        case "select-patch":
          if (!patches.some((candidate) => candidate.id === command.patchId)) return;
          if (workingPatch && !window.confirm("Discard the unsaved working sound and load this sound?")) {
            postSammyBridgeEvent("patch-change", { patchId: "custom" });
            return;
          }
          setWorkingPatch(undefined);
          setHistory({ past: [], future: [] });
          setSampleId(null);
          setSampleName("");
          setSelectedPatchId(command.patchId);
          break;
        case "panic":
          handlePanic();
          break;
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [handlePanic, patches, setHistory, workingPatch]);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("sammyEmbed") === "1") postSammyBridgeEvent("ready");
  }, []);

  useEffect(() => {
    if (window.parent === window) return;
    postSammyBridgeEvent("patch-change", { patchId: workingPatch ? "custom" : selectedPatchId });
  }, [selectedPatchId, workingPatch]);

  useEffect(() => {
    if (window.parent === window) return;
    postSammyBridgeEvent("instrument-level", { level: masterVolume });
  }, [masterVolume]);

  const handleMuteToggle = useCallback(() => {
    const next = !suiteAudio.isMuted();
    handleStop();
    suiteAudio.setMuted(next);
    setMuted(next);
    notify(next ? "Muted — all sound cut off. Press Unmute to enable new notes." : "Unmuted — play a key or press Test tone.");
  }, [handleStop, notify]);

  const handleMasterVolumeChange = useCallback((volume: number) => {
    const level = Math.max(0, Math.min(1, volume));
    setMasterVolume(level);
    if (window.parent !== window) postSammyBridgeEvent("instrument-level", { level });
  }, []);

  const handleResetToFlute = useCallback(() => {
    const originalFlute = DEFAULT_PATCHES.find((patch) => patch.id === "soft-flute");
    if (!originalFlute) {
      notify("The original Soft Flute preset is unavailable.", "error");
      return;
    }
    if (selectedPatch) pushUndoPoint(selectedPatch);
    handleStop();
    patchEditRef.current = { active: false, savedBaseline: false };
    setSelectedPatchId(originalFlute.id);
    setWorkingPatch(toStudioPatch(clonePatch(originalFlute)));
    setSampleId(null);
    setSampleName("");
    notify("Original Soft Flute restored as an unsaved sound. Use Undo to return to the previous sound.", "success");
  }, [handleStop, notify, pushUndoPoint, selectedPatch]);

  const handleAudioTest = useCallback(async () => {
    handleStop();
    const generation = playbackGeneration.current;
    if (!await ensureAudio()) return;
    if (generation !== playbackGeneration.current) return;
    try {
      const startedAt = suiteAudio.getAnalyser()?.context.currentTime ?? 0;
      if (suiteAudio.playTestTone() === null) throw new Error("The test tone could not start.");
      armTransport(600);
      notify("Playing a short 440 Hz test tone through the normal device output.", "info");
      audioTestTimer.current = setTimeout(() => {
        const meter = suiteAudio.getAnalyser();
        if (!meter || suiteAudio.isMuted()) return;
        const samples = new Float32Array(meter.fftSize);
        meter.getFloatTimeDomainData(samples);
        const peak = samples.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
        if (meter.context.state !== "running" || meter.context.currentTime <= startedAt) {
          notify(`Browser audio is ${meter.context.state} or its clock is stalled. Tap Test tone to retry.`, "error");
        } else if (peak < 0.0001) {
          notify("Audio clock is running, but no signal reached the output meter.", "error");
        } else {
          notify("Test signal reached the browser output. If silent, the remaining issue is after this audio graph (browser/device routing).", "success");
        }
        audioTestTimer.current = null;
      }, 220);
    } catch (error) {
      notify(error instanceof Error ? error.message : "The audio test failed.", "error");
    }
  }, [armTransport, ensureAudio, handleStop, notify]);

  useEffect(() => {
    const stopForBlur = () => {
      playbackGeneration.current += 1;
      if (audioTestTimer.current !== null) clearTimeout(audioTestTimer.current);
      suiteAudio.stopAll();
      suiteAudio.setPitchBend(0);
      setPitchBend(0);
      setKeyboardResetKey(value => value + 1);
      suiteAudio.setPedals({ soft: false, sustain: false, sostenuto: false, latchMode: false });
      noteVoiceIds.current.clear();
      noteRequests.current.clear();
      setIsPlaying(false);
      setSequencePlaying(false);
      if (transportTimer.current !== null) {
        window.clearTimeout(transportTimer.current);
        transportTimer.current = null;
      }
    };
    const onVisibilityChange = () => { if (document.hidden) stopForBlur(); };
    window.addEventListener("blur", stopForBlur);
    window.addEventListener("pagehide", stopForBlur);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("blur", stopForBlur);
      window.removeEventListener("pagehide", stopForBlur);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  const handleSampleImport = useCallback(async (file: File) => {
    if (file.size > 30 * 1024 * 1024) {
      notify("Choose an audio file smaller than 30 MB.", "warning");
      return;
    }
    try {
      const imported = await suiteAudio.importSample(file);
      setSampleId(imported.id);
      setSampleName(imported.fileName);
      setAnalyser(suiteAudio.getAnalyser());
      notify(`Loaded ${imported.fileName} for this session.`, "success");
    } catch (error) {
      notify(error instanceof Error ? error.message : "This audio file could not be decoded.", "error");
    }
  }, [notify]);

  const handleSampleExport = useCallback(() => {
    if (sampleId) {
      const buffer = suiteAudio.getSampleBuffer(sampleId);
      if (buffer) {
        const channels = Array.from({ length: buffer.numberOfChannels }, (_, index) => buffer.getChannelData(index));
        downloadBlob(encodeWav(channels, buffer.sampleRate), `${safeFileName(sampleName)}.wav`);
        notify("Exported the current sample as WAV.", "success");
        return;
      }
    }
    if (!selectedPatch) return;
    const patch = toEnginePatch(selectedPatch);
    let samples = generateZzfxSamples(patch.params);
    if (patch.ext.bitCrush.enabled) {
      samples = applyBitCrush(samples, patch.ext.bitCrush.bitDepth, patch.ext.bitCrush.sampleHold);
    }
    downloadBlob(encodeWav([samples], 44100), `${safeFileName(selectedPatch.name)}.wav`);
    notify("Exported the current patch as WAV.", "success");
  }, [notify, sampleId, sampleName, selectedPatch]);

  const handleRawCodeImport = useCallback((source: string) => {
    try {
      if (source.trim().startsWith("{")) {
        const imported = toStudioPatch(parseSuiteExportBundle(source));
        replacePatch(imported);
        notify(`Loaded “${imported.name}” with its Suite extensions. Save when ready.`, "success");
        return;
      }
      if (!selectedPatch) throw new Error("Choose a patch before importing a classic array.");
      const params = parseClassicZzfxArray(source);
      const next = { ...selectedPatch, params: { ...selectedPatch.params } };
      PARAM_KEYS.forEach((key, index) => {
        next.params[key] = params[index] ?? DEFAULT_ZZFX_VALUES[index];
      });
      replacePatch(next);
      notify("Imported the classic ZzFX array. Save the patch to keep it.", "success");
    } catch (error) {
      notify(error instanceof Error ? error.message : "The code could not be imported.", "error");
    }
  }, [notify, replacePatch, selectedPatch]);

  const handleRawCodeExport = useCallback(() => {
    if (!selectedPatch) return;
    const params = PARAM_KEYS.map((key) => selectedPatch.params[key]);
    const source = toClassicZzfxArray(params as ZzfxParams);
    setRawCode(source);
    void navigator.clipboard?.writeText(source).then(
      () => notify("Classic ZzFX array copied to the clipboard.", "success"),
      () => notify("Classic ZzFX array is ready in the text box.", "info"),
    );
  }, [notify, selectedPatch]);

  const handlePatchDelete = useCallback((id: string) => {
    suiteAudio.deletePatch(id);
    setPatches((current) => current.filter(patch => patch.id !== id));
    setSelectedPatchId((current) => current === id ? "soft-flute" : current);
    notify("Removed the patch from this device.", "success");
  }, [notify]);

  const handleLibraryImport = useCallback(async (file: File) => {
    if (file.size > 2 * 1024 * 1024) {
      notify("Choose a sound-list file smaller than 2 MB.", "warning");
      return;
    }
    try {
      const lines = (await file.text()).split(/\r?\n/).filter((line) => line.trim());
      const template = clonePatch(DEFAULT_PATCHES[0]);
      const imports = lines.map((line, index) => {
        const name = line.match(/(?:\/\/|--)\s*(.+)$/)?.[1]?.trim();
        const params = parseClassicZzfxArray(line);
        const imported = clonePatch(template);
        imported.id = `imported-${Date.now()}-${index}`;
        imported.name = (name || `Imported sound ${index + 1}`).slice(0, 48);
        imported.category = "Imported";
        imported.params = Array.from({ length: 20 }, (_, parameterIndex) =>
          params[parameterIndex] ?? DEFAULT_ZZFX_VALUES[parameterIndex],
        ) as ZzfxParams;
        return imported;
      });
      if (!imports.length) throw new Error("No ZzFX sounds were found in that file.");
      imports.forEach((imported) => suiteAudio.savePatch(imported));
      setPatches(suiteAudio.getPatches().map(toStudioPatch));
      setSelectedPatchId(imports[0].id);
      notify(`Imported ${imports.length} sound${imports.length === 1 ? "" : "s"}.`, "success");
    } catch (error) {
      notify(error instanceof Error ? error.message : "The sound list could not be imported.", "error");
    }
  }, [notify]);

  const handleLibraryExport = useCallback(() => {
    const lines = patches.map(toEnginePatch).map((patch) =>
      `${toClassicZzfxArray(patch.params)} // ${patch.name.replace(/[\r\n]/g, " ")}`,
    );
    downloadBlob(new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" }), "zzfxmod26-library.txt");
    notify("Exported the sound library as a ZzFX text file.", "success");
  }, [notify, patches]);

  const handleSharePatch = useCallback((patch: SoundPatch) => {
    const url = new URL(window.location.href);
    url.hash = new URLSearchParams({
      sound: toClassicZzfxArray(PARAM_KEYS.map((key) => patch.params[key]) as ZzfxParams),
      name: patch.name,
    }).toString();
    void navigator.clipboard?.writeText(url.toString()).then(
      () => notify("A share link was copied to the clipboard.", "success"),
      () => notify("The share link could not be copied in this browser.", "warning"),
    );
  }, [notify]);

  const handleSuiteBundleExport = useCallback(() => {
    if (!selectedPatch) return;
    const bundle = JSON.stringify(makeSuiteExportBundle(toEnginePatch(selectedPatch)), null, 2);
    setRawCode(bundle);
    void navigator.clipboard?.writeText(bundle).then(
      () => notify("Suite patch JSON copied to the clipboard.", "success"),
      () => notify("Suite patch JSON is ready in the text box.", "info"),
    );
  }, [notify, selectedPatch]);

  const handleNoteOn = useCallback(async (note: string, velocity: number, pointerId?: number) => {
    const key = pointerId === undefined ? note : `pointer-${pointerId}`;
    const request = { note, velocity };
    noteRequests.current.set(key, request);
    const parsed = parseNoteSpec(request.note);
    if (!parsed) { noteRequests.current.delete(key); return; }
    if (sammyBridgeEnabledRef.current && pointerId !== undefined) {
      postSammyBridgeEvent("note-on", {
        pointerId,
        midiNote: parsed.midiNote + parsed.semitoneOffset,
        velocity: request.velocity,
      });
    }
    if (!selectedPatch) return;
    if ((!suiteAudio.isAudioReady() || suiteAudio.isMuted() || masterVolume <= 0) && !await ensureAudio()) {
      if (noteRequests.current.get(key) === request) noteRequests.current.delete(key);
      return;
    }
    if (noteRequests.current.get(key) !== request) return;
    const oldVoice = noteVoiceIds.current.get(key);
    if (oldVoice !== undefined) suiteAudio.noteOff(oldVoice);
    try {
      const id = suiteAudio.playPatchNote(toEnginePatch(selectedPatch), parsed.midiNote, {
        semitoneOffset: parsed.semitoneOffset,
        velocity: request.velocity,
      });
      if (id !== null) {
        noteVoiceIds.current.set(key, id);
        keyboardVoiceNotes.current.set(id, request.note);
        setSoundingKeyboardNotes(Array.from(new Set(keyboardVoiceNotes.current.values())));
        setAudioStatus("ready");
        notify(`Playing ${request.note}.`, "success");
      } else {
        noteRequests.current.delete(key);
        notify("The keyboard note could not start. Press Test tone to check browser audio.", "error");
      }
    } catch (error) {
      noteRequests.current.delete(key);
      notify(error instanceof Error ? `Keyboard audio failed: ${error.message}` : "Keyboard audio failed.", "error");
    }
  }, [ensureAudio, masterVolume, notify, selectedPatch]);

  const handleNoteOff = useCallback((note: string, pointerId?: number) => {
    if (sammyBridgeEnabledRef.current && pointerId !== undefined) {
      postSammyBridgeEvent("note-off", { pointerId });
    }
    const key = pointerId === undefined ? note : `pointer-${pointerId}`;
    noteRequests.current.delete(key);
    const id = noteVoiceIds.current.get(key);
    noteVoiceIds.current.delete(key);
    suiteAudio.noteOff(id);
    if (noteVoiceIds.current.size === 0) {
      setStatus(current => current?.tone === "success" && /^Playing [A-G][#]?-?\d/.test(current.message)
        ? { tone: "info", message: "Keys released — ready for the next note." }
        : current);
    }
  }, []);

  const handleNoteVolumeChange = useCallback((note: string, velocity: number, pointerId?: number) => {
    const key = pointerId === undefined ? note : `pointer-${pointerId}`;
    const request = noteRequests.current.get(key);
    if (request) request.velocity = velocity;
    if (sammyBridgeEnabledRef.current && pointerId !== undefined) {
      postSammyBridgeEvent("note-volume", { pointerId, velocity });
    }
    suiteAudio.setNotePressure(noteVoiceIds.current.get(key), velocity);
  }, []);

  const handleNoteGlide = useCallback((fromNote: string, toNote: string, pointerId?: number) => {
    const key = pointerId === undefined ? fromNote : `pointer-${pointerId}`;
    const request = noteRequests.current.get(key);
    if (request) request.note = toNote;
    const parsedTarget = parseNoteSpec(toNote);
    if (sammyBridgeEnabledRef.current && pointerId !== undefined && parsedTarget) {
      postSammyBridgeEvent("note-glide", {
        pointerId,
        midiNote: parsedTarget.midiNote + parsedTarget.semitoneOffset,
        velocity: request?.velocity ?? 0.65,
      });
    }
    const voiceId = noteVoiceIds.current.get(key);
    if (voiceId !== undefined && keyboardVoiceNotes.current.has(voiceId)) {
      keyboardVoiceNotes.current.set(voiceId, toNote);
      setSoundingKeyboardNotes(Array.from(new Set(keyboardVoiceNotes.current.values())));
    }
    const target = parseNoteSpec(toNote);
    if (target) suiteAudio.glideNote(voiceId, target.midiNote, target.semitoneOffset);
  }, []);

  const handleUndo = useCallback(() => {
    const history = patchHistoryRef.current;
    const target = history.past.at(-1);
    if (!target || !selectedPatch) return;
    setHistory({ past: history.past.slice(0, -1), future: [snapshotPatch(selectedPatch), ...history.future].slice(0, 20) });
    setSelectedPatchId(target.id);
    setWorkingPatch(snapshotPatch(target));
    handleStop();
    void playEditedPatch(target, true);
    patchEditRef.current = { active: false, savedBaseline: false };
  }, [handleStop, playEditedPatch, selectedPatch, setHistory]);

  const handleRedo = useCallback(() => {
    const history = patchHistoryRef.current;
    const target = history.future[0];
    if (!target || !selectedPatch) return;
    setHistory({ past: [...history.past.slice(-19), snapshotPatch(selectedPatch)], future: history.future.slice(1) });
    setSelectedPatchId(target.id);
    setWorkingPatch(snapshotPatch(target));
    handleStop();
    void playEditedPatch(target, true);
    patchEditRef.current = { active: false, savedBaseline: false };
  }, [handleStop, playEditedPatch, selectedPatch, setHistory]);

  const handlePedalChange = useCallback((pedal: "sustain" | "sostenuto" | "soft", pressed: boolean) => {
    suiteAudio.setPedals({ [pedal]: pressed });
  }, []);
  const handleDamperTailChange = useCallback((seconds: number) => {
    suiteAudio.setPedals({ damperTailSeconds: seconds });
  }, []);
  const handlePedalLatchChange = useCallback((enabled: boolean) => {
    suiteAudio.setPedals({ latchMode: enabled });
  }, []);

  const handleSequencePlay = useCallback(async () => {
    if (!selectedPatch || !await ensureAudio()) return;
    const song = buildStudioSong(selectedPatch.id, tempo, sequence);
    suiteAudio.registerSong(song);
    const id = suiteAudio.playSong(song.id, [toEnginePatch(selectedPatch)]);
    if (id !== null) {
      const duration = song.patternLength * 60 / song.bpm / 4;
      setSequencePlaying(true);
      armTransport(duration * 1000, () => setSequencePlaying(false));
      notify("Playing the 16-step ZzFXM pattern.", "success");
    } else notify("The sequence could not be rendered.", "warning");
  }, [armTransport, ensureAudio, notify, selectedPatch, sequence, tempo]);

  const presets = useMemo(() => DEFAULT_PATCHES.map((patch) => ({
    id: patch.id,
    name: patch.name,
    description: `${patch.category} starter sound · ${patch.ext.meta.tags.join(", ")}`,
  })), []);

  const props: StudioViewProps = {
    patches,
    workingPatch,
    hasUnsavedChanges: Boolean(workingPatch),
    selectedPatchId: selectedPatch?.id,
    status,
    isPlaying,
    sequencePlaying,
    isSaving,
    canUndo: patchHistory.past.length > 0,
    canRedo: patchHistory.future.length > 0,
    audioStatus,
    audioSampleRate: suiteAudio.getSampleRate(),
    muted,
    onMuteToggle: handleMuteToggle,
    onResetPatch: handleResetToFlute,
    onPanic: () => {
      handlePanic();
      if (sammyBridgeEnabledRef.current) postSammyBridgeEvent("panic");
    },
    onAudioTest: () => { void handleAudioTest(); },
    keyboardResetKey,
    presets,
    selectedPresetId: selectedPatch?.id,
    sequence,
    tempo,
    masterVolume,
    sampleName,
    rawCode,
    analyser,
    soundingKeyboardNotes,
    pitchBend,
    mod1,
    mod2,
    onPitchBendChange: handlePitchBendChange,
    onModChange: handleModChange,
    onPatchSelect: (id) => {
      if (workingPatch && !window.confirm("Discard the unsaved working sound and load this sound?")) return;
      setWorkingPatch(undefined);
      setHistory({ past: [], future: [] });
      setSampleId(null);
      setSampleName("");
      setSelectedPatchId(id);
    },
    onPatchChange: replacePatch,
    onPreviewPatch: (next) => {
      pushUndoPoint(selectedPatch);
      patchEditRef.current = { active: false, savedBaseline: false };
      setWorkingPatch(snapshotPatch(next));
      setSampleId(null);
      setSampleName("");
    },
    onBeginPatchEdit: handleBeginPatchEdit,
    onEndPatchEdit: handleEndPatchEdit,
    onUndo: handleUndo,
    onRedo: handleRedo,
    onPatchDelete: handlePatchDelete,
    onAudition: (patch, loop) => { void playEditedPatch(patch, false, loop); },
    onSharePatch: handleSharePatch,
    onSave: handleSave,
    onNewPatch: handleNewPatch,
    onSamplePlay: () => { void handleSamplePlay(); },
    onStop: handleStop,
    onMasterVolumeChange: handleMasterVolumeChange,
    onSampleImport: (file) => { void handleSampleImport(file); },
    onLibraryImport: (file) => { void handleLibraryImport(file); },
    onLibraryExport: handleLibraryExport,
    onSampleExport: handleSampleExport,
    onRawCodeImport: handleRawCodeImport,
    onRawCodeExport: handleRawCodeExport,
    onSuiteBundleExport: handleSuiteBundleExport,
    onPresetSelect: (id) => {
      if (workingPatch && !window.confirm("Discard the unsaved working sound and load this preset?")) return;
      setWorkingPatch(undefined);
      setHistory({ past: [], future: [] });
      setSampleId(null);
      setSampleName("");
      setSelectedPatchId(id);
    },
    onNoteOn: (note, velocity, pointerId) => { void handleNoteOn(note, velocity, pointerId); },
    onNoteOff: handleNoteOff,
    onNoteVolumeChange: handleNoteVolumeChange,
    onNoteGlide: handleNoteGlide,
    onPedalChange: handlePedalChange,
    onDamperTailChange: handleDamperTailChange,
    onPedalLatchChange: handlePedalLatchChange,
    onSequenceChange: setSequence,
    onTempoChange: setTempo,
    onSequencePlay: () => { void handleSequencePlay(); },
    onSequenceStop: () => {
      suiteAudio.stopSong();
      setIsPlaying(false);
      setSequencePlaying(false);
      if (transportTimer.current !== null) {
        window.clearTimeout(transportTimer.current);
        transportTimer.current = null;
      }
    },
  };

  return (
    <>
      <StudioView {...props} />
      <section className="zzfx-credits" data-testid="zzfxmod26-credits">
        <p className="zzfx-roadmap-note"><strong>Possible future addition:</strong> text-to-speech. It is not included in this sound-effects and pattern workshop yet.</p>
        <details>
          <summary>Source and license credits</summary>
          <p>ZZFXMOD26 is a Suite adaptation, not an official upstream product. Its sound generator builds on ZzFX by Frank Force and ZzFXM by Keith Clark and Frank Force. Both upstream projects are MIT licensed; their notices are included with the source.</p>
          <p><a href="https://github.com/KilledByAPixel/ZzFX" target="_blank" rel="noreferrer">ZzFX source</a> · <a href="https://github.com/keithclark/ZzFXM/commit/cb07fa9ca36aefd67a0c8c656d2958b62f8ed9fe" target="_blank" rel="noreferrer">Pinned ZzFXM source snapshot</a></p>
        </details>
      </section>
      <LoopTuning />
    </>
  );
}

