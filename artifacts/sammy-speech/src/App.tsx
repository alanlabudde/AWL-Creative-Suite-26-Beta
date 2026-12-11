import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { AudioPlayback } from "./audio/AudioPlayback";
import { MonophonicWordOwnership } from "./audio/MonophonicWordOwnership";
import { sammyEngine } from "./core/engine";
import { renderWithKlattsch } from "./core/klattschRenderer";
import { UnitPerformance } from "./audio/UnitPerformance";
import { syllabifyPhones } from "./core/syllabifier";
import { resolveKeyboardUnitIndex, shouldRepeatKeyboardUnit } from "./core/wordLoop";
import { createSegmentedTake, articulationCurve, type SegmentedTake } from "./core/segmentedTake";
import { TakeReadiness } from "./core/takeReadiness";
import { SpeechRenderClient } from "./core/SpeechRenderClient";
import {
  getTextCaretSample,
  getFullSheetRestart,
  mapPerformedSampleToSourceSample,
  resolveTextPlaybackRange,
  shiftWordSpans,
  type TextPlaybackSession,
  type TextSelection,
} from "./core/textPlayback";
import {
  clampPitchBendSemitones,
  midiToFrequencyHz,
  PITCH_BEND_RETURN_SECONDS,
  resolveKeyboardPitch,
  type PitchGlideMode,
} from "./core/keyboardPitch";
import { LyricsTextArea } from "./components/LyricsTextArea";
import { SpeechWaveform } from "./components/SpeechWaveform";
import { WordPerformanceKeyboard } from "./components/WordPerformanceKeyboard";
import {
  DEFAULT_VOICE_PARAMETERS,
  type MappingResult,
  type PhonemeToken,
  type PronunciationOptions,
  type RenderedAudio,
  type TextWordSpan,
  type VoiceParameters,
} from "./core/types";
import { VOICE_PRESETS } from "./core/presets";
import { downloadWav16 } from "./dsp/wavExport";
import {
  parseZzfxBridgeEvent,
  ZZFX_BRIDGE_CHANNEL,
  type ZzfxBridgeCommand,
} from "./core/zzfxBridge";
import { getInstrumentPreset, INSTRUMENT_PRESETS, PresetInstrumentPlayer } from "@workspace/zzfxmod-soundbank";

const STARTING_TEXT = "the quick brown fox jumped over the lazy dog the automaton pretended to have treats for all";
const STARTING_MAPPING = sammyEngine.mapText(STARTING_TEXT);
const STARTING_PHONEMES = STARTING_MAPPING.phoneticText;
type DictionaryToggles = Pick<PronunciationOptions, "useSammyWordList" | "useCompactCmu" | "useFullCmu">;
type SpeechEngine = "klattsch" | "sammy";
type KeyboardWord = { wordIndex: number; word: string; start: number; end: number; tokens: PhonemeToken[] };

function formatDuration(audio: RenderedAudio): string {
  return `${(audio.samples.length / audio.sampleRate).toFixed(2)} sec`;
}

function App() {
  const [text, setText] = useState(STARTING_TEXT);
  const [phonemes, setPhonemes] = useState(STARTING_PHONEMES);
  const [englishMapping, setEnglishMapping] = useState<MappingResult | null>(STARTING_MAPPING);
  const [engine, setEngine] = useState<SpeechEngine>("klattsch");
  const [dictionaryToggles, setDictionaryToggles] = useState<DictionaryToggles>({
    useSammyWordList: true,
    useCompactCmu: true,
    useFullCmu: false,
  });
  const [fullCmuDictionary, setFullCmuDictionary] = useState<Record<string, string> | undefined>();
  const [fullCmuLoading, setFullCmuLoading] = useState(false);
  const [fullCmuError, setFullCmuError] = useState("");
  const [parameters, setParameters] = useState<VoiceParameters>({ ...DEFAULT_VOICE_PARAMETERS });
  const [presetId, setPresetId] = useState("sammy");
  const [rendered, setRendered] = useState<RenderedAudio | null>(null);
  const [segmentedTake, setSegmentedTake] = useState<SegmentedTake | null>(null);
  const [keyboardPerformedTake, setKeyboardPerformedTake] = useState<SegmentedTake | null>(null);
  const takeReadiness = useRef(new TakeReadiness());
  const speechRenderer = useRef(new SpeechRenderClient());
  const handleTakeReady = useCallback((takeId: number) => takeReadiness.current.ready(takeId), []);
  const [playing, setPlaying] = useState(false);
  const [currentSample, setCurrentSample] = useState(0);
  const waveformWordSamplesRef = useRef(new Map<number, { startSample: number; endSample: number }>());
  const keyboardWaveformProgressRef = useRef<{ wordIndex: number; sample: number; endSample: number } | null>(null);
  const [textSelection, setTextSelection] = useState<TextSelection>({ start: 0, end: 0 });
  const [textPlaybackSession, setTextPlaybackSession] = useState<TextPlaybackSession | null>(null);
  const waveformSessionRef = useRef<TextPlaybackSession | null>(null);
  const [resetCursorKey, setResetCursorKey] = useState(0);
  const [waveformZoom, setWaveformZoom] = useState(8);
  const [waveformReferenceDuration, setWaveformReferenceDuration] = useState(() => (
    STARTING_MAPPING.tokens.reduce((sum, token) => sum + token.durationMs, 0)
    / 1000 / DEFAULT_VOICE_PARAMETERS.speed
  ));
  const [wordKeyboardMode, setWordKeyboardMode] = useState(false);
  const [syllableMode, setSyllableMode] = useState(false);
  const [sustaining, setSustaining] = useState(false);
  const [noteTail, setNoteTail] = useState(25);
  const [speechAttackMs, setSpeechAttackMs] = useState(4);
  const [playInstrumentToWordEnd, setPlayInstrumentToWordEnd] = useState(false);
  const [wordKeyboardLevel, setWordKeyboardLevel] = useState(0.72);
  const [pitchBendSemitones, setPitchBendSemitones] = useState(0);
  const [pitchGlideMode, setPitchGlideMode] = useState<PitchGlideMode>("glissando");
  const [pitchGlideMs, setPitchGlideMs] = useState(120);
  const [superZippy, setSuperZippy] = useState(false);
  const [loopWord, setLoopWord] = useState(false);
  const [keyboardWordCursor, setKeyboardWordCursor] = useState(0);
  const [activeKeyboardWord, setActiveKeyboardWord] = useState<{ start: number; end: number } | null>(null);
  const [wordKeyboardStatus, setWordKeyboardStatus] = useState("Speech-per-key is off; the keyboard still previews the selected instrument.");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const totalSamples = rendered?.samples.length ?? 0;
  const playbackProgress = totalSamples > 0 ? currentSample / totalSamples : 0;
  const [synthLabOpen, setSynthLabOpen] = useState(false);
  const [synthLabMounted, setSynthLabMounted] = useState(false);
  const [synthWindowOffset, setSynthWindowOffset] = useState({ x: 0, y: 0 });
  const [synthBridgeReady, setSynthBridgeReady] = useState(false);
  const [synthConnected, setSynthConnected] = useState(false);
  const [instrumentLevel, setInstrumentLevel] = useState(0.82);
  const [pairedAutoRun, setPairedAutoRun] = useState(false);
  const [selectedInstrumentId, setSelectedInstrumentId] = useState("airy-flute");
  const selectedInstrumentRef = useRef("airy-flute");
  const lastBuiltInInstrumentRef = useRef("airy-flute");
  const pairedAutoRunRef = useRef(false);
  const playback = useRef<AudioPlayback | null>(null);
  const unitPerformance = useRef<UnitPerformance | null>(null);
  const speechRequest = useRef(0);
  const keyboardWordCursorRef = useRef(0);
  const keyboardVelocityRef = useRef(0.65);
  const loopWordRef = useRef(false);
  const loopTargetIndexRef = useRef<number | null>(null);
  const loopTriggerRef = useRef<{ midi: number; velocity: number; pointerId: number; fromSynthLab: boolean } | null>(null);
  const loopRepeatTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const speechPitchRetuneTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingSpeechPitchRef = useRef<{ midi: number; glideSeconds: number; pointerId: number } | null>(null);
  const wordKeyboardLevelRef = useRef(wordKeyboardLevel);
  const synthConnectedRef = useRef(false);
  const synthFrameRef = useRef<HTMLIFrameElement>(null);
  const synthWindowDragRef = useRef<{ pointerId: number; startX: number; startY: number; originX: number; originY: number } | null>(null);
  const activeSynthPointersRef = useRef(new Set<number>());
  const activeLocalPointersRef = useRef(new Set<number>());
  const activeLocalMidiRef = useRef(new Map<number, number>());
  const pitchBendRef = useRef(0);
  const activeWordPointerRef = useRef<number | null>(null);
  const localInstrumentPlayerRef = useRef<PresetInstrumentPlayer | null>(null);
  const wordOwnershipRef = useRef<MonophonicWordOwnership | null>(null);
  wordOwnershipRef.current ??= new MonophonicWordOwnership();
  const wordOwnership = wordOwnershipRef.current;
  const startKeyboardWordRef = useRef<(midi: number, velocity: number, pointerId?: number, fromSynthLab?: boolean, repeat?: boolean) => void>(() => undefined);
  wordKeyboardLevelRef.current = wordKeyboardLevel;

  const resolveCurrentKeyboardPitch = (
    baseMidi: number,
    mode: PitchGlideMode = pitchGlideMode,
    glideMs: number = pitchGlideMs,
    zippy: boolean = superZippy,
    bend: number = pitchBendRef.current,
  ) => {
    const keyPitch = resolveKeyboardPitch({
      baseMidi,
      bendSemitones: 0,
      mode: zippy ? "glissando" : mode,
      glideMs: zippy ? 8 : glideMs,
      snapBands: false,
    });
    const targetMidi = keyPitch.targetMidi + clampPitchBendSemitones(bend);
    return { ...keyPitch, targetMidi, frequencyHz: midiToFrequencyHz(targetMidi) };
  };

  const invalidateActiveWord = () => {
    wordOwnership.cancel();
    unitPerformance.current?.stop();
    takeReadiness.current.cancel();
    setSustaining(false);
    activeWordPointerRef.current = null;
  };

  const sendSynthCommand = (command: ZzfxBridgeCommand) => {
    synthFrameRef.current?.contentWindow?.postMessage(
      { channel: ZZFX_BRIDGE_CHANNEL, ...command },
      window.location.origin,
    );
  };

  useEffect(() => {
    const onMessage = (event: MessageEvent<unknown>) => {
      if (event.origin !== window.location.origin || event.source !== synthFrameRef.current?.contentWindow) return;
      const message = parseZzfxBridgeEvent(event.data);
      if (!message) return;
      switch (message.type) {
        case "panic":
          invalidateActiveWord();
          playback.current?.stop();
          localInstrumentPlayerRef.current?.panic();
          pairedAutoRunRef.current = false;
          setPairedAutoRun(false);
          activeSynthPointersRef.current.clear();
          activeLocalPointersRef.current.clear();
          setActiveKeyboardWord(null);
          setBusy(false);
          setPlaying(false);
          setCurrentSample(0);
          setWordKeyboardStatus("Playback stopped.");
          break;
        case "ready":
          setSynthBridgeReady(true);
          synthFrameRef.current?.contentWindow?.postMessage({
            channel: ZZFX_BRIDGE_CHANNEL,
            type: "select-patch",
            patchId: selectedInstrumentRef.current,
          }, window.location.origin);
          synthFrameRef.current?.contentWindow?.postMessage({
            channel: ZZFX_BRIDGE_CHANNEL,
            type: "set-instrument-level",
            level: instrumentLevel,
          }, window.location.origin);
          break;
        case "note-on":
          if (!synthConnectedRef.current) return;
          activeSynthPointersRef.current.add(message.pointerId);
          startKeyboardWordRef.current(message.midiNote, message.velocity, message.pointerId, true);
          break;
        case "note-off":
          if (!activeSynthPointersRef.current.delete(message.pointerId)) return;
          if (activeWordPointerRef.current === message.pointerId) {
            unitPerformance.current?.release();
          }
          break;
        case "note-glide":
          if (!synthConnectedRef.current || !activeSynthPointersRef.current.has(message.pointerId)) return;
          unitPerformance.current?.setPitch(message.midiNote);
          unitPerformance.current?.setLevel(wordKeyboardLevelRef.current * message.velocity);
          break;
        case "note-volume":
          if (!synthConnectedRef.current || !activeSynthPointersRef.current.has(message.pointerId)) return;
          keyboardVelocityRef.current = message.velocity;
          unitPerformance.current?.setLevel(wordKeyboardLevelRef.current * message.velocity);
          break;
        case "instrument-level":
          setInstrumentLevel(message.level);
          break;
        case "patch-change":
          if (message.patchId !== selectedInstrumentRef.current) {
            localInstrumentPlayerRef.current?.releaseAll();
          }
          if (getInstrumentPreset(message.patchId)) lastBuiltInInstrumentRef.current = message.patchId;
          selectedInstrumentRef.current = message.patchId;
          setSelectedInstrumentId(message.patchId);
          break;
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    const clearHeldNotesOnFocusLoss = () => {
      if (
        activeLocalPointersRef.current.size === 0
        && activeSynthPointersRef.current.size === 0
        && activeWordPointerRef.current === null
      ) return;
      invalidateActiveWord();
      playback.current?.stop();
      localInstrumentPlayerRef.current?.panic();
      sendSynthCommand({ type: "panic" });
      activeLocalPointersRef.current.clear();
      activeSynthPointersRef.current.clear();
      pairedAutoRunRef.current = false;
      setPairedAutoRun(false);
      setBusy(false);
      setPlaying(false);
      setCurrentSample(0);
      setTextPlaybackSession(null);
      setActiveKeyboardWord(null);
      setWordKeyboardStatus("Keyboard notes were cleared after the page lost focus.");
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") clearHeldNotesOnFocusLoss();
    };
    window.addEventListener("blur", clearHeldNotesOnFocusLoss);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("blur", clearHeldNotesOnFocusLoss);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  useEffect(() => {
    if (!synthBridgeReady) return;
    sendSynthCommand({ type: "set-connection", enabled: synthConnected });
  }, [synthBridgeReady, synthConnected]);

  // Build/recover the shared graph in the gesture, never during React render.
  // Live edits can run effect cleanup after render; reusing those closed
  // resources is how controls could move while the output stayed silent.
  const ensureAudioRuntime = (): AudioPlayback => {
    if (playback.current?.getAudioContext().state === "closed") {
      unitPerformance.current?.stop();
      unitPerformance.current = null;
      localInstrumentPlayerRef.current?.dispose();
      localInstrumentPlayerRef.current = null;
      playback.current = null;
    }
    if (!playback.current) {
      playback.current = new AudioPlayback(setPlaying, undefined, {
        onSamplePosition: (sample) => setCurrentSample(sample),
      });
      playback.current.setTakeLevel(wordKeyboardLevel);
      playback.current.setAttackMs(speechAttackMs);
      playback.current.setNoteTailMs(noteTail);
    }
    if (!localInstrumentPlayerRef.current) {
      const context = playback.current.getAudioContext();
      localInstrumentPlayerRef.current = new PresetInstrumentPlayer(context, undefined, instrumentLevel);
      localInstrumentPlayerRef.current.setNoteTail(noteTail);
      localInstrumentPlayerRef.current.setTriggerAttack(speechAttackMs);
      unitPerformance.current = new UnitPerformance(context);
    }
    return playback.current;
  };

  useEffect(() => () => {
    invalidateActiveWord();
    void playback.current?.dispose();
    localInstrumentPlayerRef.current?.dispose();
    localInstrumentPlayerRef.current = null;
    unitPerformance.current = null;
    playback.current = null;
  }, []);
  useEffect(() => {
    const renderer = speechRenderer.current;
    renderer.warm();
    return () => renderer.dispose();
  }, []);

  useEffect(() => {
    localInstrumentPlayerRef.current?.setMasterLevel(instrumentLevel);
  }, [instrumentLevel]);
  useEffect(() => {
    playback.current?.setAttackMs(speechAttackMs);
    localInstrumentPlayerRef.current?.setTriggerAttack(speechAttackMs);
  }, [speechAttackMs]);
  useEffect(() => {
    playback.current?.setNoteTailMs(noteTail);
    localInstrumentPlayerRef.current?.setNoteTail(noteTail);
  }, [noteTail]);
  useEffect(() => {
    playback.current?.setTakeLevel(wordKeyboardLevel);
  }, [wordKeyboardLevel]);
  useEffect(() => {
    if (playing || playbackProgress < 1 || !pairedAutoRunRef.current) return;
    pairedAutoRunRef.current = false;
    setPairedAutoRun(false);
  }, [playing, playbackProgress]);

  useEffect(() => {
    if (!dictionaryToggles.useFullCmu) {
      setFullCmuLoading(false);
      return;
    }
    if (fullCmuDictionary) {
      setFullCmuLoading(false);
      return;
    }
    let active = true;
    setFullCmuLoading(true);
    setFullCmuError("");
    import("cmu-pronouncing-dictionary")
      .then(({ dictionary }) => {
        if (active) setFullCmuDictionary(dictionary);
      })
      .catch(() => {
        if (!active) return;
        setFullCmuError("Full CMUdict could not be loaded. Compact CMU and SAMᵉ's word list remain available.");
        setDictionaryToggles((current) => ({ ...current, useFullCmu: false }));
      })
      .finally(() => {
        if (active) setFullCmuLoading(false);
      });
    return () => {
      active = false;
    };
  }, [dictionaryToggles.useFullCmu, fullCmuDictionary]);

  useEffect(() => {
    if (!fullCmuDictionary || !dictionaryToggles.useFullCmu || !englishMapping) return;
    const nextMapping = sammyEngine.mapText(text, { ...dictionaryToggles, fullCmuDictionary });
    setEnglishMapping(nextMapping);
    setPhonemes(nextMapping.phoneticText);
    setRendered(null);
  }, [fullCmuDictionary]);

  const mapping = useMemo(() => {
    if (englishMapping?.phoneticText === phonemes) return englishMapping;
    try {
      return sammyEngine.parsePhonemes(phonemes);
    } catch {
      return { tokens: [], phoneticText: "", warnings: ["The input could not be interpreted."] };
    }
  }, [englishMapping, phonemes]);
  const currentEnglishMapping = englishMapping?.phoneticText === phonemes ? englishMapping : null;
  useEffect(() => {
    // Prepare short, unchanged text while idle, before the user taps Speak.
    // No audio context, playback, or selection changes occur here.
    if (wordKeyboardMode || !mapping.tokens.length
      || mapping.tokens.reduce((sum, token) => sum + token.durationMs, 0) / parameters.speed > 20_000) return;
    let current = true;
    const timer = window.setTimeout(() => {
      void speechRenderer.current.render(engine, mapping.tokens, parameters).catch((error: unknown) => {
        if (!current || (error instanceof Error && error.name === "AbortError")) return;
        setMessage(error instanceof Error ? error.message : "Speech could not be prepared.");
      });
    }, 120);
    return () => { current = false; window.clearTimeout(timer); };
  }, [engine, mapping.tokens, parameters, wordKeyboardMode]);

  useEffect(() => {
    if (!wordKeyboardMode || !mapping.tokens.length) return;
    const spans = currentEnglishMapping?.wordSpans ?? [];
    const session: TextPlaybackSession = {
      sourceBaseOffset: 0,
      sourceEndOffset: text.length,
      selectedRange: null,
      wordSpans: spans,
    };
    const previousSession = waveformSessionRef.current;
    const hasExpectedWordTimings = spans.length > 0
      ? segmentedTake?.words.length === spans.length
        && (rendered?.wordTimings?.length ?? 0) === spans.length
      : segmentedTake?.tokens.length === mapping.tokens.length;
    const isFullSheetTake = Boolean(
      rendered
      && segmentedTake?.audio === rendered
      && previousSession?.sourceBaseOffset === 0
      && previousSession.sourceEndOffset === text.length
      && hasExpectedWordTimings,
    );

    if (isFullSheetTake && rendered && segmentedTake) {
      waveformWordSamplesRef.current = new Map(segmentedTake.words.map((word) => [
        word.wordIndex,
        { startSample: word.startSample, endSample: word.endSample },
      ]));
      const progress = keyboardWaveformProgressRef.current;
      const range = progress && waveformWordSamplesRef.current.get(progress.wordIndex);
      if (progress && range) {
        setCurrentSample(mapPerformedSampleToSourceSample(
          progress.sample, progress.endSample, range.startSample, range.endSample,
        ));
      }
      waveformSessionRef.current = session;
      setTextPlaybackSession(session);
      setWaveformReferenceDuration(rendered.samples.length / rendered.sampleRate);
      return;
    }

    waveformWordSamplesRef.current.clear();
    let active = true;
    void speechRenderer.current.render(engine, mapping.tokens, parameters).then((audio) => {
      if (!active) return;
      const take = createSegmentedTake(audio, mapping.tokens, spans);
      waveformWordSamplesRef.current = new Map(take.words.map((word) => [
        word.wordIndex,
        { startSample: word.startSample, endSample: word.endSample },
      ]));
      const progress = keyboardWaveformProgressRef.current;
      const range = progress && waveformWordSamplesRef.current.get(progress.wordIndex);
      if (progress && range) {
        setCurrentSample(mapPerformedSampleToSourceSample(
          progress.sample, progress.endSample, range.startSample, range.endSample,
        ));
      }
      waveformSessionRef.current = session;
      setRendered(audio);
      setSegmentedTake(take);
      setWaveformReferenceDuration(audio.samples.length / audio.sampleRate);
      setTextPlaybackSession(session);
    }).catch((error: unknown) => {
      if (!active || (error instanceof Error && error.name === "AbortError")) return;
      setWordKeyboardStatus(error instanceof Error
        ? `Full-phrase waveform unavailable: ${error.message}`
        : "Full-phrase waveform unavailable.");
    });
    return () => { active = false; };
  }, [wordKeyboardMode, mapping.tokens, currentEnglishMapping, engine, parameters, text.length, rendered, segmentedTake]);

  const wordKeyboardWords = useMemo<KeyboardWord[]>(() => {
    const expand = (words: KeyboardWord[]) => !syllableMode ? words : words.flatMap(word => {
      const syllables = syllabifyPhones(word.tokens);
      return syllables.map((part, index) => ({
        ...word, word: `${word.word} · ${index + 1}/${syllables.length}`,
        tokens: word.tokens.slice(part.startPhone, part.endPhone),
      }));
    });
    const spans = currentEnglishMapping?.wordSpans ?? [];
    if (!currentEnglishMapping || !spans.length) {
      const groups = syllabifyPhones(mapping.tokens);
      const words: KeyboardWord[] = [];
      for (const group of groups) {
        const previous = words.at(-1);
        if (previous?.wordIndex === group.wordIndex) previous.tokens.push(...mapping.tokens.slice(group.startPhone, group.endPhone));
        else words.push({
          wordIndex: group.wordIndex, word: "ARPABET", start: 0, end: 0,
          tokens: mapping.tokens.slice(group.startPhone, group.endPhone),
        });
      }
      return expand(words);
    }
    const range = resolveTextPlaybackRange(text, textSelection, spans);
    if (!range) return [];
    const hasSelection = textSelection.end > textSelection.start;
    const byIndex = new Map<number, PhonemeToken[]>();
    for (const token of currentEnglishMapping.tokens) {
      if (token.wordIndex === undefined || token.id === "PAU") continue;
      const wordTokens = byIndex.get(token.wordIndex) ?? [];
      wordTokens.push(token);
      byIndex.set(token.wordIndex, wordTokens);
    }
    return expand(spans
      .filter((span) => hasSelection
        ? span.start >= range.start && span.end <= range.end
        : span.end > range.start && span.start < range.end)
      .map((span) => ({
        ...span,
        tokens: byIndex.get(span.wordIndex) ?? [],
      }))
      .filter((word) => word.tokens.length > 0));
  }, [currentEnglishMapping, mapping, text, textSelection, syllableMode]);
  const showReturnLink = import.meta.env.BASE_URL !== "/";

  useEffect(() => {
    keyboardWordCursorRef.current = 0;
    setKeyboardWordCursor(0);
    setActiveKeyboardWord(null);
    loopTargetIndexRef.current = null;
    loopTriggerRef.current = null;
    if (loopRepeatTimerRef.current) clearTimeout(loopRepeatTimerRef.current);
    loopRepeatTimerRef.current = null;
  }, [wordKeyboardWords]);

  const stopPlaybackForTransition = () => {
    if (loopRepeatTimerRef.current) clearTimeout(loopRepeatTimerRef.current);
    loopRepeatTimerRef.current = null;
    loopWordRef.current = false;
    setLoopWord(false);
    loopTargetIndexRef.current = null;
    loopTriggerRef.current = null;
    if (speechPitchRetuneTimerRef.current) clearTimeout(speechPitchRetuneTimerRef.current);
    speechPitchRetuneTimerRef.current = null;
    pendingSpeechPitchRef.current = null;
    speechRequest.current += 1;
    speechRenderer.current.cancel();
    takeReadiness.current.cancel();
    invalidateActiveWord();
    playback.current?.stop();
    localInstrumentPlayerRef.current?.panic();
    sendSynthCommand({ type: "panic" });
    activeLocalPointersRef.current.clear();
    activeLocalMidiRef.current.clear();
    activeSynthPointersRef.current.clear();
    pairedAutoRunRef.current = false;
    setPairedAutoRun(false);
    setBusy(false);
    setPlaying(false);
    setTextPlaybackSession(null);
    setActiveKeyboardWord(null);
    setCurrentSample(0);
  };

  const discardCurrentTake = () => {
    stopPlaybackForTransition();
    waveformSessionRef.current = null;
    waveformWordSamplesRef.current.clear();
    keyboardWaveformProgressRef.current = null;
    setKeyboardPerformedTake(null);
    setRendered(null);
    setSegmentedTake(null);
  };

  const panicStop = () => {
    stopPlaybackForTransition();
    setWordKeyboardStatus("Playback stopped.");
  };

  const changeParameter = (key: keyof VoiceParameters, value: number) => {
    discardCurrentTake();
    setParameters((current) => ({ ...current, [key]: value }));
    setPresetId("custom");
  };

  const choosePreset = (id: string) => {
    const preset = VOICE_PRESETS.find((candidate) => candidate.id === id);
    if (!preset) return;
    discardCurrentTake();
    setPresetId(id);
    setParameters({ ...preset.parameters });
  };

  const schedulePairedInstrument = (
    audio: RenderedAudio,
    take = segmentedTake,
    timelineStartAt?: number,
    fromSeconds?: number,
  ) => {
    const player = localInstrumentPlayerRef.current;
    const activePreset = getInstrumentPreset(selectedInstrumentId);
    if (!player || !take || take.audio !== audio || !take.words.length) {
      setWordKeyboardStatus("This take has no word timing data for paired instrument playback.");
      return;
    }
    if (!activePreset) {
      setMessage("Auto-run needs one of the ten shared presets. Choose a bank preset before starting.");
      pairedAutoRunRef.current = false;
      setPairedAutoRun(false);
      return;
    }
    const currentTime = fromSeconds ?? playback.current?.getPlaybackPositionSeconds() ?? 0;
    const origin = timelineStartAt ?? playback.current?.getPlaybackTimelineOrigin() ?? 0;
    player.scheduleWordRun(
      activePreset.id,
      (syllableMode ? take.syllables : take.words).map(unit => ({
        startSample: unit.startSample, endSample: unit.endSample,
        articulation: articulationCurve(take, unit),
      })),
      audio.sampleRate,
      origin,
      currentTime,
      resolveCurrentKeyboardPitch(60).targetMidi,
    );
    setWordKeyboardStatus(`Auto run: ${activePreset.name} · C4${pitchBendRef.current ? ` ${pitchBendRef.current > 0 ? "+" : ""}${pitchBendRef.current.toFixed(1)} st` : ""} per ${syllableMode ? "syllable" : "word"} · compiled timing + SDF articulation.`);
  };

  const startPairedAutoRun = () => {
    if (pairedAutoRunRef.current) {
      panicStop();
      return;
    }
    if (!getInstrumentPreset(selectedInstrumentId)) {
      setMessage("Choose one of the ten built-in instrument presets before starting Auto-run.");
      return;
    }
    if (!wordKeyboardMode && playing && rendered && textPlaybackSession) {
      pairedAutoRunRef.current = true;
      setPairedAutoRun(true);
      schedulePairedInstrument(rendered);
      return;
    }
    void speak(true);
  };

  const startSpeakWithInstrument = () => {
    if (pairedAutoRunRef.current) {
      panicStop();
      return;
    }
    if (!getInstrumentPreset(selectedInstrumentId)) {
      setMessage("Choose one of the ten built-in instrument presets before using Speak + Inst.");
      return;
    }
    if (playing || busy) stopPlaybackForTransition();
    void speak(true);
  };

  const speak = async (forceFullTake = false) => {
    try {
      ensureAudioRuntime();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Audio could not be initialized.");
      return;
    }
    const freshStart = forceFullTake || wordKeyboardMode;
    if (freshStart) {
      toggleWordKeyboard(false);
      pairedAutoRunRef.current = forceFullTake;
      setPairedAutoRun(forceFullTake);
    }
    if (!freshStart && playing) {
      playback.current?.pause();
      localInstrumentPlayerRef.current?.panic();
      return;
    }
    if (!freshStart && busy) {
      speechRequest.current += 1;
      speechRenderer.current.cancel();
      takeReadiness.current.cancel();
      playback.current?.pause();
      localInstrumentPlayerRef.current?.panic();
      setBusy(false);
      return;
    }
    if (fullCmuLoading) return;

    if (!freshStart && textPlaybackSession && rendered && playback.current?.hasResumableTake()) {
      const requestId = ++speechRequest.current;
      setBusy(true);
      setMessage("");
      try {
        await playback.current?.resume();
        if (speechRequest.current === requestId && pairedAutoRunRef.current && rendered) schedulePairedInstrument(rendered);
      } catch (error) {
        if (speechRequest.current === requestId) {
          setMessage(error instanceof Error ? error.message : "Playback could not resume.");
        }
      } finally {
        if (speechRequest.current === requestId) setBusy(false);
      }
      return;
    }

    let tokens = mapping.tokens;
    let sourceStart = 0;
    let sourceEnd = text.length;
    let wordSpans: TextWordSpan[] = [];
    let selectedRange: TextSelection | null = null;
    const start = Math.max(0, Math.min(text.length, textSelection.start));
    const end = Math.max(start, Math.min(text.length, textSelection.end));
    const hasSelection = end > start;
    const options: PronunciationOptions = {
      ...dictionaryToggles,
      fullCmuDictionary,
    };
    const hasCurrentEnglishMapping = Boolean(
      englishMapping && englishMapping.phoneticText === phonemes,
    );
    const usesFullManualPhonemes = Boolean(
      text && !hasSelection && start === 0 && !hasCurrentEnglishMapping,
    ) || Boolean(
      text && hasSelection && start === 0 && end === text.length && !hasCurrentEnglishMapping,
    );
    setMessage("");
    if (usesFullManualPhonemes && hasSelection) {
      selectedRange = { start, end };
    }

    if (hasSelection && text && !usesFullManualPhonemes) {
      const range = resolveTextPlaybackRange(text, { start, end }, []);
      if (!range) return;
      sourceStart = range.start;
      sourceEnd = range.end;
      selectedRange = range.selectedRange;
      const selectedMapping = sammyEngine.mapText(text.slice(range.start, range.end), options);
      tokens = selectedMapping.tokens;
      wordSpans = shiftWordSpans(selectedMapping.wordSpans, range.start);
      if (!hasCurrentEnglishMapping) {
        setMessage("This selection uses the English pronunciation sources; manual ARPABET edits apply to the full take.");
      }
    } else if (text && start > 0 && !usesFullManualPhonemes) {
      const lookup = hasCurrentEnglishMapping
        ? englishMapping
        : sammyEngine.mapText(text, options);
      const range = resolveTextPlaybackRange(text, { start, end }, lookup?.wordSpans ?? []);
      if (!range) {
        setMessage("There is no word at or after the insertion point.");
        return;
      }
      sourceStart = range.start;
      sourceEnd = range.end;
      const remainingMapping = sammyEngine.mapText(text.slice(sourceStart), options);
      tokens = remainingMapping.tokens;
      wordSpans = shiftWordSpans(remainingMapping.wordSpans, sourceStart);
      if (!hasCurrentEnglishMapping) {
        setMessage("This partial take uses the English pronunciation sources; manual ARPABET edits apply to the full take.");
      }
    } else if (hasCurrentEnglishMapping && text && !hasSelection) {
      wordSpans = englishMapping?.wordSpans ?? [];
    }

    if (!tokens.length) {
      setMessage("There are no speech sounds in that selection.");
      return;
    }

    setBusy(true);
    const requestId = ++speechRequest.current;
    try {
      const audioReady = playback.current?.unlockFromUserGesture();
      const pairedPitch = pairedAutoRunRef.current;
      const pairedPitchOffset = resolveCurrentKeyboardPitch(69).targetMidi - 69;
      const speechParameters = pairedPitch
        ? { ...parameters, pitch: parameters.pitch * 2 ** (pairedPitchOffset / 12) }
        : parameters;
      const [audio] = await Promise.all([
        speechRenderer.current.render(engine, tokens, speechParameters, { musicalPitch: pairedPitch }),
        audioReady,
      ]);
      if (requestId !== speechRequest.current) return;
      const session: TextPlaybackSession = {
        sourceBaseOffset: sourceStart,
        sourceEndOffset: sourceEnd,
        selectedRange,
        wordSpans,
      };
      const take = createSegmentedTake(audio, tokens, wordSpans);
      waveformWordSamplesRef.current = new Map(take.words.map((word) => [
        word.wordIndex,
        { startSample: word.startSample, endSample: word.endSample },
      ]));
      const drawingReady = takeReadiness.current.wait(take.takeId);
      setRendered(audio);
      setSegmentedTake(take);
      if (take.audio === audio) setWaveformReferenceDuration(audio.samples.length / audio.sampleRate);
      waveformSessionRef.current = session;
      setTextPlaybackSession(session);
      setCurrentSample(0);
      if (!playback.current) throw new Error("Audio playback is unavailable in this browser.");
      const [, isReady] = await Promise.all([audioReady, drawingReady]);
      if (requestId !== speechRequest.current) return;
      if (!isReady) throw new Error("Waveform preparation was interrupted. Press Speak to try again.");
      const sharedStartAt = pairedAutoRunRef.current
        ? playback.current.getAudioContext().currentTime + 0.04
        : undefined;
      if (sharedStartAt !== undefined) schedulePairedInstrument(audio, take, sharedStartAt, 0);
      await playback.current.play(audio, audioReady, sharedStartAt);
      if (speechRequest.current === requestId && pairedAutoRunRef.current && sharedStartAt === undefined) {
        schedulePairedInstrument(audio, take);
      }
    } catch (error) {
      if (speechRequest.current === requestId) {
        setPlaying(false);
        if (pairedAutoRunRef.current) localInstrumentPlayerRef.current?.panic();
        setMessage(error instanceof Error ? error.message : "SAMᵉ could not make that sound.");
      }
    } finally {
      if (speechRequest.current === requestId) setBusy(false);
    }
  };

  const rewindSpeech = () => {
    // "Start" means the whole lyric sheet, not the start of a selected excerpt.
    const restart = getFullSheetRestart(waveformSessionRef.current, text.length);
    stopPlaybackForTransition();
    setTextSelection(restart.selection);
    setCurrentSample(restart.currentSample);
    setResetCursorKey((key) => key + 1);
    keyboardWordCursorRef.current = 0;
    setKeyboardWordCursor(0);
    if (restart.discardBuffer) {
      waveformSessionRef.current = null;
      setRendered(null);
      setSegmentedTake(null);
    }
    if (wordKeyboardMode) {
      setWordKeyboardStatus("Back at the first word. Tap a key to begin.");
    }
  };

  const stepBackOneWord = () => {
    if (!wordKeyboardMode || !wordKeyboardWords.length) return;
    if (loopRepeatTimerRef.current) clearTimeout(loopRepeatTimerRef.current);
    loopRepeatTimerRef.current = null;
    const previousIndex = Math.max(0, keyboardWordCursorRef.current - 1);
    if (previousIndex === keyboardWordCursorRef.current) {
      setWordKeyboardStatus("Already at the first selected word.");
      return;
    }

    speechRequest.current += 1;
    if (activeWordPointerRef.current !== null) {
      invalidateActiveWord();
      playback.current?.stop();
      localInstrumentPlayerRef.current?.panic();
      if (activeSynthPointersRef.current.size) sendSynthCommand({ type: "panic" });
      activeSynthPointersRef.current.clear();
      activeLocalPointersRef.current.clear();
      activeLocalMidiRef.current.clear();
      setBusy(false);
      setPlaying(false);
    }
    const word = wordKeyboardWords[previousIndex];
    keyboardWordCursorRef.current = previousIndex;
    setKeyboardWordCursor(previousIndex);
    setActiveKeyboardWord({ start: word.start, end: word.end });
    setWordKeyboardStatus(`Back to word ${previousIndex + 1}: “${word.word}”. Tap a key to play it.`);
  };

  const toggleLoopWord = () => {
    const enabled = !loopWordRef.current;
    loopWordRef.current = enabled;
    setLoopWord(enabled);
    if (loopRepeatTimerRef.current) clearTimeout(loopRepeatTimerRef.current);
    loopRepeatTimerRef.current = null;
    if (!enabled) {
      setWordKeyboardStatus("Word loop off.");
      return;
    }
    const trigger = loopTriggerRef.current;
    const index = loopTargetIndexRef.current;
    if (wordKeyboardMode && activeWordPointerRef.current === null && trigger && index !== null) {
      loopRepeatTimerRef.current = setTimeout(() => {
        loopRepeatTimerRef.current = null;
        if (loopWordRef.current) {
          startKeyboardWordRef.current(trigger.midi, trigger.velocity, trigger.pointerId, trigger.fromSynthLab, true);
        }
      }, 0);
    } else {
      setWordKeyboardStatus("Loop word on. The current word will repeat after it finishes.");
    }
  };

  const toggleWordKeyboard = (enabled: boolean) => {
    if (!enabled && synthConnectedRef.current) {
      synthConnectedRef.current = false;
      setSynthConnected(false);
      activeSynthPointersRef.current.clear();
      sendSynthCommand({ type: "set-connection", enabled: false });
    }
    stopPlaybackForTransition();
    keyboardWordCursorRef.current = 0;
    setKeyboardWordCursor(0);
    setWordKeyboardMode(enabled);
    if (enabled) {
      setKeyboardPerformedTake(null);
      keyboardWaveformProgressRef.current = null;
    }
    setWordKeyboardStatus(enabled
      ? "Tap a piano key to speak the next word."
      : "Speech-per-key is off; the keyboard still previews the selected instrument.");
    setMessage("");
  };

  const toggleSynthConnection = (enabled: boolean) => {
    if (enabled) {
      try {
        const unlock = ensureAudioRuntime().unlockFromUserGesture();
        void unlock?.catch((error) => {
          setWordKeyboardStatus(error instanceof Error ? error.message : "SAMᵉ audio could not be enabled.");
        });
      } catch (error) {
        setWordKeyboardStatus(error instanceof Error ? error.message : "SAMᵉ audio could not be enabled.");
        return;
      }
      toggleWordKeyboard(true);
    } else {
      activeSynthPointersRef.current.clear();
      playback.current?.releaseHeldWord();
    }
    synthConnectedRef.current = enabled;
    setSynthConnected(enabled);
    sendSynthCommand({ type: "set-connection", enabled });
  };

  const openSynthLab = () => {
    setSynthLabMounted(true);
    setSynthLabOpen(true);
  };

  const closeSynthLab = () => {
    sendSynthCommand({ type: "panic" });
    if (synthConnectedRef.current) toggleSynthConnection(false);
    setSynthLabOpen(false);
  };

  const beginSynthWindowDrag = (event: PointerEvent<HTMLElement>) => {
    if (window.innerWidth <= 640) return;
    const target = event.target as HTMLElement;
    if (target.closest("button, input, label")) return;
    event.preventDefault();
    synthWindowDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: synthWindowOffset.x,
      originY: synthWindowOffset.y,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const moveSynthWindow = (event: PointerEvent<HTMLElement>) => {
    const drag = synthWindowDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const x = Math.max(-window.innerWidth * 0.46, Math.min(window.innerWidth * 0.46, drag.originX + event.clientX - drag.startX));
    const y = Math.max(-window.innerHeight * 0.42, Math.min(window.innerHeight * 0.42, drag.originY + event.clientY - drag.startY));
    setSynthWindowOffset({ x, y });
  };

  const endSynthWindowDrag = (event: PointerEvent<HTMLElement>) => {
    if (synthWindowDragRef.current?.pointerId === event.pointerId) synthWindowDragRef.current = null;
  };

  const selectInstrumentPreset = (patchId: string) => {
    if (!INSTRUMENT_PRESETS.some((preset) => preset.id === patchId)) return;
    localInstrumentPlayerRef.current?.releaseAll();
    setSynthLabMounted(true);
    lastBuiltInInstrumentRef.current = patchId;
    selectedInstrumentRef.current = patchId;
    setSelectedInstrumentId(patchId);
    if (synthBridgeReady) sendSynthCommand({ type: "select-patch", patchId });
  };

  const startKeyboardWord = (midi: number, velocity: number, pointerId = 0, fromSynthLab = false, repeat = false) => {
    if (repeat && (!loopWordRef.current || loopTargetIndexRef.current === null)) return;
    try {
      ensureAudioRuntime();
    } catch (error) {
      setWordKeyboardStatus(error instanceof Error ? error.message : "Audio could not be initialized.");
      return;
    }
    const pressedAt = playback.current?.getAudioContext().currentTime ?? 0;
    const wordToken = wordKeyboardMode ? wordOwnership.beginWord() : null;
    if (wordKeyboardMode) {
      if (speechPitchRetuneTimerRef.current) clearTimeout(speechPitchRetuneTimerRef.current);
      speechPitchRetuneTimerRef.current = null;
      pendingSpeechPitchRef.current = null;
      speechRequest.current += 1;
      takeReadiness.current.cancel();
      unitPerformance.current?.stop();
      activeWordPointerRef.current = null;
      playback.current?.stop();
    }
    keyboardVelocityRef.current = velocity;
    const effectiveMidi = fromSynthLab ? midi : resolveCurrentKeyboardPitch(midi).targetMidi;
    const activePreset = getInstrumentPreset(selectedInstrumentId);
    const presetToPlay = activePreset?.id ?? lastBuiltInInstrumentRef.current;
    let audioReady: Promise<void> | undefined;
    try {
      audioReady = playback.current?.unlockFromUserGesture();
    } catch (error) {
      setWordKeyboardStatus(error instanceof Error ? error.message : "Audio could not be enabled.");
    }
    if (!fromSynthLab) {
      if (!repeat) activeLocalPointersRef.current.add(pointerId);
      activeLocalMidiRef.current.set(pointerId, midi);
      if (!activePreset) {
        setWordKeyboardStatus("The custom Lab patch is only available in ZZFXMOD. The small keyboard uses the last selected built-in preset.");
      }
      if (!wordKeyboardMode) localInstrumentPlayerRef.current?.play(pointerId, presetToPlay, effectiveMidi, velocity);
    }
    if (!wordKeyboardMode) {
      setWordKeyboardStatus(activePreset
        ? `Instrument preview: ${activePreset.name}.`
        : "Custom sound preview is available in the ZZFXMOD window; the small keyboard uses the last built-in preset.");
      return;
    }
    if (!wordKeyboardWords.length) {
      setWordKeyboardStatus(currentEnglishMapping
        ? textSelection.end > textSelection.start
          ? "Select complete words to perform; partial words are skipped."
          : "Move the caret into or before a word to perform."
        : "Word keyboard needs the auto-filled English ARPABET. Restore it to use this mode.");
      return;
    }
    if (wordToken === null) return;
    const index = resolveKeyboardUnitIndex(
      keyboardWordCursorRef.current,
      loopTargetIndexRef.current,
      repeat,
    );
    const word = wordKeyboardWords[index];
    if (!word) {
      setWordKeyboardStatus("End of the selected words. Use Back to start to begin again.");
      return;
    }
    if (!playback.current) {
      setWordKeyboardStatus("Audio playback is unavailable in this browser.");
      return;
    }

    const keyedParameters = { ...parameters, pitch: midiToFrequencyHz(effectiveMidi) };
    const render = (tokens: PhonemeToken[], values: VoiceParameters, pitchRamp?: { fromHz: number; toHz: number; durationMs: number }): RenderedAudio =>
      engine === "klattsch"
        ? renderWithKlattsch(tokens, values, { trimTrailingSilence: true, musicalPitch: true, pitchRamp })
        : sammyEngine.render(tokens, values, pitchRamp);
    try {
      const audio = render(word.tokens, keyedParameters);
      const take = createSegmentedTake(audio, word.tokens, [{
        wordIndex: word.wordIndex, start: word.start, end: word.end, word: word.word,
      }]);
      setKeyboardPerformedTake(null);
      let performedEndSample = take.words.at(-1)?.endSample ?? take.audio.samples.length;
      const sourceRange = waveformWordSamplesRef.current.get(word.wordIndex);
      setCurrentSample(sourceRange?.startSample ?? 0);
      keyboardWaveformProgressRef.current = {
        wordIndex: word.wordIndex,
        sample: 0,
        endSample: performedEndSample,
      };
      setSustaining(false);
      setBusy(true);
      activeWordPointerRef.current = pointerId;
      keyboardWordCursorRef.current = index + 1;
      setKeyboardWordCursor(index + 1);
      if (!repeat && !fromSynthLab) {
        loopTargetIndexRef.current = index;
        loopTriggerRef.current = { midi, velocity, pointerId, fromSynthLab };
      }
      setActiveKeyboardWord({ start: word.start, end: word.end });
      setWordKeyboardStatus(`${syllableMode ? "Syllable" : "Word"} ${index + 1}/${wordKeyboardWords.length}: “${word.word}”${loopWordRef.current ? " · looping" : ""}.`);
      let instrumentReleaseScheduled = false;
      void unitPerformance.current?.start({
        take,
        parameters: keyedParameters,
        render,
        level: wordKeyboardLevel * velocity,
        attackMs: speechAttackMs,
        noteTailMs: noteTail,
        midiNote: effectiveMidi,
        accelerate: playInstrumentToWordEnd,
        pressedAt,
        onPrepare: (preview) => {
          if (!wordOwnership.isCurrent(wordToken)) return Promise.resolve(false);
          performedEndSample = preview.words.at(-1)?.endSample ?? preview.audio.samples.length;
          keyboardWaveformProgressRef.current = {
            wordIndex: word.wordIndex, sample: 0, endSample: performedEndSample,
          };
          setKeyboardPerformedTake(preview);
          return Promise.resolve(true);
        },
        onDisplay: (performed) => {
          if (!wordOwnership.isCurrent(wordToken)) return;
          performedEndSample = performed.words.at(-1)?.endSample ?? performed.audio.samples.length;
          setKeyboardPerformedTake(performed);
        },
        audioReady,
        onPosition: (sample, held) => {
          if (!wordOwnership.isCurrent(wordToken)) return;
          const activeRange = waveformWordSamplesRef.current.get(word.wordIndex);
          keyboardWaveformProgressRef.current = {
            wordIndex: word.wordIndex, sample, endSample: performedEndSample,
          };
          setCurrentSample(activeRange
            ? mapPerformedSampleToSourceSample(
              sample,
              performedEndSample,
              activeRange.startSample,
              activeRange.endSample,
            )
            : 0);
          setSustaining(held);
        },
        onStart: (startAt) => {
          if (!wordOwnership.isCurrent(wordToken)) return;
          setBusy(false);
          setPlaying(true);
          if (!fromSynthLab) {
            const player = localInstrumentPlayerRef.current;
            if (player?.play(pointerId, presetToPlay, effectiveMidi, velocity, startAt)) {
              wordOwnership.setInstrumentRelease(wordToken, () => player.stopVoice(pointerId));
              const unit = take.words[0];
              if (unit) player.shape(pointerId, articulationCurve(take, unit, 0, unit.vowelCoreRange
                ? (unit.vowelCoreRange.startSample + unit.vowelCoreRange.endSample) / 2
                : unit.endSample), startAt);
            }
          }
          if (repeat) {
            setTimeout(() => {
              if (wordOwnership.isCurrent(wordToken)) unitPerformance.current?.release(startAt + 0.001);
            }, 0);
          }
        },
        onRelease: (tailTake, at, endsAt, acceleration, curve) => {
          if (!wordOwnership.isCurrent(wordToken)) return;
          if (!fromSynthLab) {
            const unit = tailTake?.words[0];
            const loopInstrumentWithWord = loopWordRef.current && !fromSynthLab;
            if (tailTake && unit && (playInstrumentToWordEnd || loopInstrumentWithWord)) {
              localInstrumentPlayerRef.current?.shape(pointerId, curve ?? articulationCurve(tailTake, unit), at);
            }
            instrumentReleaseScheduled = true;
            localInstrumentPlayerRef.current?.releaseAt(pointerId, playInstrumentToWordEnd || loopInstrumentWithWord ? endsAt : at);
          }
          if (acceleration > 1) setWordKeyboardStatus(`“${word.word}” · remaining phones ${acceleration.toFixed(2)}× faster · pitch unchanged.`);
        },
        onEnd: () => {
          if (!wordOwnership.isCurrent(wordToken)) return;
          if (!fromSynthLab && !instrumentReleaseScheduled) wordOwnership.releaseInstrument(wordToken);
          if (activeWordPointerRef.current === pointerId) activeWordPointerRef.current = null;
          if (!fromSynthLab) activeLocalMidiRef.current.delete(pointerId);
          setPlaying(false);
          setBusy(false);
          setSustaining(false);
          setActiveKeyboardWord(null);
          if (!fromSynthLab && shouldRepeatKeyboardUnit(loopWordRef.current, loopTargetIndexRef.current, index)) {
            const trigger = loopTriggerRef.current;
            if (trigger) {
              loopRepeatTimerRef.current = setTimeout(() => {
                loopRepeatTimerRef.current = null;
                if (loopWordRef.current && loopTargetIndexRef.current === index) {
                  startKeyboardWordRef.current(trigger.midi, trigger.velocity, trigger.pointerId, trigger.fromSynthLab, true);
                }
              }, 0);
            }
          }
        },
      }).catch((error) => {
        if (!wordOwnership.isCurrent(wordToken)) return;
        if (!fromSynthLab) wordOwnership.releaseInstrument(wordToken);
        if (activeWordPointerRef.current === pointerId) activeWordPointerRef.current = null;
        if (!fromSynthLab) activeLocalMidiRef.current.delete(pointerId);
        setBusy(false);
        setPlaying(false);
        setSustaining(false);
        setActiveKeyboardWord(null);
        setWordKeyboardStatus(error instanceof Error ? error.message : "That word could not be played.");
      });
    } catch (error) {
      invalidateActiveWord();
      setBusy(false);
      setWordKeyboardStatus(error instanceof Error ? error.message : "That word could not be rendered.");
    }
  };
  startKeyboardWordRef.current = startKeyboardWord;

  const releaseKeyboardPointer = (pointerId: number) => {
    if (!activeLocalPointersRef.current.delete(pointerId)) return;
    activeLocalMidiRef.current.delete(pointerId);
    if (!wordKeyboardMode) localInstrumentPlayerRef.current?.release(pointerId);
    if (activeWordPointerRef.current === pointerId) {
      unitPerformance.current?.release();
    }
  };

  const changeKeyboardLevel = (velocity: number, pointerId: number) => {
    keyboardVelocityRef.current = velocity;
    wordKeyboardLevelRef.current = wordKeyboardLevel;
    localInstrumentPlayerRef.current?.setPressure(pointerId, velocity);
    unitPerformance.current?.setLevel(wordKeyboardLevel * velocity);
  };

  const queueSpeechPitchRetune = (midi: number, glideSeconds: number, pointerId: number) => {
    pendingSpeechPitchRef.current = { midi, glideSeconds, pointerId };
    if (speechPitchRetuneTimerRef.current) return;
    speechPitchRetuneTimerRef.current = setTimeout(() => {
      speechPitchRetuneTimerRef.current = null;
      const pending = pendingSpeechPitchRef.current;
      pendingSpeechPitchRef.current = null;
      if (pending && activeWordPointerRef.current === pending.pointerId) {
        unitPerformance.current?.setPitch(pending.midi, pending.glideSeconds);
      }
    }, 12);
  };

  const slideKeyboardToKey = (midi: number, _velocity: number, pointerId: number) => {
    if (!activeLocalPointersRef.current.has(pointerId)) return;
    activeLocalMidiRef.current.set(pointerId, midi);
    const pitch = resolveCurrentKeyboardPitch(midi);
    localInstrumentPlayerRef.current?.glide(pointerId, pitch.targetMidi, pitch.glideSeconds);
    if (activeWordPointerRef.current === pointerId) {
      queueSpeechPitchRetune(pitch.targetMidi, pitch.glideSeconds, pointerId);
    }
  };

  const changePitchBend = (
    rawSemitones: number,
    mode: PitchGlideMode = pitchGlideMode,
    glideMs: number = pitchGlideMs,
    zippy: boolean = superZippy,
    phase: "move" | "release" = "move",
  ) => {
    const bend = phase === "release" ? 0 : clampPitchBendSemitones(rawSemitones);
    pitchBendRef.current = bend;
    setPitchBendSemitones(bend);
    const glideSeconds = phase === "release"
      ? PITCH_BEND_RETURN_SECONDS
      : zippy
        ? 0.015
        : mode === "portamento"
          ? Math.max(0.015, Math.min(0.6, glideMs / 1000))
          : 0.018;
    for (const [pointerId, baseMidi] of activeLocalMidiRef.current) {
      const targetMidi = baseMidi + bend;
      localInstrumentPlayerRef.current?.glide(pointerId, targetMidi, glideSeconds);
      if (activeWordPointerRef.current === pointerId) {
        queueSpeechPitchRetune(targetMidi, glideSeconds, pointerId);
      }
    }
  };

  const handleTextSelectionChange = (selection: TextSelection) => {
    setTextSelection(selection);
    const changed = selection.start !== textSelection.start || selection.end !== textSelection.end;
    if (changed && !playing) {
      speechRequest.current += 1;
      playback.current?.stop();
      setTextPlaybackSession(null);
      const sample = getTextCaretSample(waveformSessionRef.current, rendered, selection.start);
      if (sample !== null) setCurrentSample(sample);
    }
  };

  const dismissTextPlaybackView = () => {
    if (playing || busy || textPlaybackSession || activeWordPointerRef.current !== null) {
      stopPlaybackForTransition();
    }
    setActiveKeyboardWord(null);
  };

  const exportSpeech = () => {
    const exportTake = wordKeyboardMode ? keyboardPerformedTake : null;
    const exportSource = exportTake?.audio ?? rendered;
    if (!exportSource) return;
    try {
      const end = exportTake?.words.at(-1)?.endSample;
      const audio = end === undefined
        ? exportSource
        : { ...exportSource, samples: exportSource.samples.slice(0, end + Math.ceil(exportSource.sampleRate * 0.004)) };
      const filename = downloadWav16(audio, { padMs: 30 });
      setMessage(`Saved ${filename}`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The WAV file could not be saved.");
    }
  };

  const clearInput = () => {
    discardCurrentTake();
    setText("");
    setPhonemes("");
    setEnglishMapping(null);
    setTextSelection({ start: 0, end: 0 });
    setMessage("");
  };

  const updateEnglish = (value: string) => {
    discardCurrentTake();
    setText(value);
    const nextMapping = sammyEngine.mapText(value, {
      ...dictionaryToggles,
      fullCmuDictionary,
    });
    setEnglishMapping(nextMapping);
    setPhonemes(nextMapping.phoneticText);
    setMessage("");
  };

  const updatePhonemes = (value: string) => {
    discardCurrentTake();
    setPhonemes(value);
    setEnglishMapping(null);
    setMessage("");
  };

  const updateDictionaryToggle = (key: keyof DictionaryToggles, checked: boolean) => {
    discardCurrentTake();
    const nextToggles = { ...dictionaryToggles, [key]: checked };
    setDictionaryToggles(nextToggles);
    setFullCmuError("");
    setMessage("");
    if (englishMapping) {
      const nextMapping = sammyEngine.mapText(text, {
        ...nextToggles,
        fullCmuDictionary,
      });
      setEnglishMapping(nextMapping);
      setPhonemes(nextMapping.phoneticText);
    }
  };

  const updateSpeechEngine = (useKlattsch: boolean) => {
    discardCurrentTake();
    setEngine(useKlattsch ? "klattsch" : "sammy");
    setMessage("");
  };

  const sourceSummary = Object.entries(mapping.sourceCounts ?? {})
    .filter(([, count]) => count)
    .map(([source, count]) => `${source === "SAMMY word list" ? "SAMᵉ word list" : source}: ${count}`)
    .join(" · ");
  const canSpeak = mapping.tokens.length > 0 || text.length > 0;

  return (
    <main className="min-h-[100dvh] px-3 py-5 sm:px-6 sm:py-9">
      <div className="mx-auto max-w-[1180px] boot-in">
        <header className="sammy-header mb-3 flex flex-wrap items-end justify-between gap-3 border-b border-black pb-2">
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            {showReturnLink && (
              <a
                href="/"
                className="sammy-suite-home"
                data-testid="link-return-creative-suite"
                aria-label="Return to AWL Creative Suite home"
                title="Return to AWL Creative Suite"
              >
                <span className="sammy-suite-home-mark" aria-hidden="true">AWL</span>
                <span className="sammy-suite-home-copy">
                  <span>AWL Creative Suite</span>
                  <small>HOME</small>
                </span>
              </a>
            )}
            <div aria-hidden="true" className="grid h-10 w-10 place-items-center border-2 border-black bg-[#242424] text-lg font-black tracking-[-.12em] text-[#f3f0e7] shadow-[2px_2px_0_#242424]">Sᵉ</div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[.22em]">Automatic Moose 4 The People</div>
              <h1 className="m-0 text-2xl font-black leading-tight tracking-[-.06em] sm:text-[32px]">SAMᵉ <span className="font-normal tracking-[-.04em]">Speech Workshop</span></h1>
              <label className="mono mt-1.5 inline-flex cursor-pointer items-center gap-2 border border-black bg-[#f3f0e7] px-2 py-1 text-[9px] font-bold uppercase tracking-[.1em] shadow-[1px_1px_0_#222]">
                <input
                  type="checkbox"
                  data-testid="input-use-klattsch"
                  checked={engine === "klattsch"}
                  onChange={(event) => updateSpeechEngine(event.target.checked)}
                />
                Use Klattsch
              </label>
            </div>
          </div>
          <div className="flex flex-col items-end gap-1.5">
            <div className="mono flex items-center gap-2 text-[10px] uppercase tracking-wider">
              <span className="inline-block h-2 w-2 rounded-full border border-black bg-[#222]" />
              Local sound studio
            </div>
          </div>
        </header>

        <section className="mac-window overflow-hidden" aria-label="SAMᵉ speech workspace">
          <div className="mac-titlebar">
            <div className="absolute left-3 top-1/2 h-3 w-3 -translate-y-1/2 border border-black bg-[#f5f2e9] shadow-[inset_1px_1px_0_#fff]" />
            <div className="titlebar-caption">Untitled speech — SAMᵉ 1.0</div>
            {import.meta.env.DEV && (
              <a
                href={`${import.meta.env.BASE_URL}sammy-code-download`}
                download="SAMMY-code-for-Gemini.md"
                className="absolute right-2 top-1/2 z-10 inline-flex min-h-[28px] -translate-y-1/2 items-center border border-black bg-[#f3f0e7] px-2 text-[9px] font-bold text-black shadow-[1px_1px_0_#222]"
                aria-label="Download SAMᵉ source packet for Gemini"
                data-testid="link-download-sammy-source"
              >
                Download source
              </a>
            )}
          </div>

          <div className="sammy-layout-grid grid gap-0 lg:grid-cols-[minmax(0,1fr)_300px]">
            <div className="sammy-main-flow min-w-0 p-4 sm:p-6">
              <div className="sammy-intro mb-5">
                <div>
                  <div className="mono text-[10px] uppercase tracking-[.16em] text-black/55">Input desk / 01</div>
                  <h2 className="mb-0 mt-1 text-xl font-bold tracking-[-.04em]">Write it. Tune it. Hear it.</h2>
                </div>
              </div>

              <div className="sammy-content-grid grid gap-4 md:grid-cols-2">
                <div className="sammy-lyrics-pane">
                  <label className="field-label" htmlFor="speech-input">English text</label>
                  <LyricsTextArea
                    id="speech-input"
                    value={text}
                    onChange={updateEnglish}
                    playbackCursor={wordKeyboardMode && activeKeyboardWord
                      ? activeKeyboardWord.start
                      : null}
                    playbackWord={wordKeyboardMode
                      ? activeKeyboardWord
                      : null}
                    playbackSelection={null}
                    audio={wordKeyboardMode ? null : rendered}
                    playbackSession={wordKeyboardMode ? null : textPlaybackSession}
                    currentSample={currentSample}
                    totalSamples={totalSamples}
                    readOnly={false}
                    resetCursorKey={resetCursorKey}
                    onSelectionChange={handleTextSelectionChange}
                    onPlaybackViewDismiss={dismissTextPlaybackView}
                    onKeyDown={(event) => {
                      if ((event.metaKey || event.ctrlKey) && event.key === "Enter") speak();
                    }}
                    placeholder="Type a phrase for SAMᵉ…"
                    describedBy="english-hint"
                  />
                  <div id="english-hint" className="mt-2 flex flex-wrap justify-between gap-2 text-[10px] text-black/60">
                    <span>Punctuation adds a short pause.</span>
                    <span className="mono">{text.length} characters</span>
                  </div>
                </div>
                <details className="sammy-phoneme-pane border border-black/70 bg-[#f2efe6] p-3">
                  <summary className="mono cursor-pointer text-[10px] font-bold uppercase tracking-[.12em]">
                    ARPABET phonemes · expert editing
                  </summary>
                  <label className="field-label mt-3" htmlFor="phoneme-input">ARPABET phonemes <span className="normal-case tracking-normal text-black/55">— editable</span></label>
                  <textarea
                    id="phoneme-input"
                    data-testid="input-phoneme-text"
                    className="mac-input scanline mono min-h-[112px] resize-y text-[13px] leading-6"
                    value={phonemes}
                    onChange={(event) => updatePhonemes(event.target.value)}
                    onKeyDown={(event) => {
                      if ((event.metaKey || event.ctrlKey) && event.key === "Enter") speak();
                    }}
                    placeholder="HH AH L OW"
                    aria-describedby="phoneme-hint"
                    spellCheck={false}
                  />
                  <div id="phoneme-hint" className="mt-2 flex flex-wrap justify-between gap-2 text-[10px] text-black/60">
                    <span>Auto-filled from English; edits are used as-is.</span>
                    <span className="mono">{phonemes.trim() ? phonemes.trim().split(/\s+/).length : 0} units</span>
                  </div>
                </details>
              </div>

              <details className="sammy-dictionary-pane mt-4 border border-black/70 bg-[#f2efe6] p-3">
                <summary className="mono cursor-pointer text-[10px] font-bold uppercase tracking-[.12em]">
                  Pronunciation dictionaries
                </summary>
                <div className="mt-3 grid gap-2 text-[10px] sm:grid-cols-3">
                  <label className="flex cursor-pointer items-start gap-2">
                    <input
                      type="checkbox"
                      data-testid="input-dict-sammy"
                      checked={dictionaryToggles.useSammyWordList}
                      onChange={(event) => updateDictionaryToggle("useSammyWordList", event.target.checked)}
                    />
                    <span><b>SAMᵉ corrections</b><br />Local word list</span>
                  </label>
                  <label className="flex cursor-pointer items-start gap-2">
                    <input
                      type="checkbox"
                      data-testid="input-dict-cmu-compact"
                      checked={dictionaryToggles.useCompactCmu}
                      onChange={(event) => updateDictionaryToggle("useCompactCmu", event.target.checked)}
                    />
                    <span><b>Compact CMU</b><br />2,500 common words · 62 KB</span>
                  </label>
                  <label className="flex cursor-pointer items-start gap-2">
                    <input
                      type="checkbox"
                      data-testid="input-dict-cmu-full"
                      checked={dictionaryToggles.useFullCmu}
                      onChange={(event) => updateDictionaryToggle("useFullCmu", event.target.checked)}
                    />
                    <span><b>Full CMUdict</b><br />134k+ words · about 4.7 MB</span>
                  </label>
                </div>
                <p className="mb-0 mt-2 text-[9px] leading-4 text-black/60">
                  Priority: SAMᵉ corrections → Compact CMU → Full CMU → spelling rules.
                  {fullCmuLoading && <span className="ml-1 font-bold" data-testid="status-cmu-loading">Loading full CMUdict…</span>}
                </p>
                {fullCmuError && <p className="mb-0 mt-1 text-[10px]" role="status" data-testid="status-cmu-error">{fullCmuError}</p>}
              </details>

              <div className="sammy-transport mt-5 flex flex-wrap items-center gap-3">
                <div className="mono min-w-0 flex-1 border-l-2 border-black/60 pl-3 text-[10px] leading-5 text-black/65" data-testid="text-phonetic-preview">
                  {mapping.tokens.length ? `${mapping.tokens.length} phoneme${mapping.tokens.length === 1 ? "" : "s"} ready` : "Enter English or valid phonemes to begin."}
                  {sourceSummary && <div className="mt-1 text-[9px] text-black/55" data-testid="text-pronunciation-sources">{sourceSummary}</div>}
                </div>
                <div className="flex w-full items-center justify-between gap-2">
                  <button type="button" className="mac-button" data-testid="button-clear" onClick={clearInput}>Clear</button>
                  <div className="flex flex-wrap justify-end gap-2">
                    <button
                      type="button"
                      className="mac-button"
                      data-testid="button-rewind"
                      aria-label="Back to beginning of all lyrics"
                      disabled={!text.length}
                      onClick={rewindSpeech}
                    >
                      ◀◀ &nbsp; Back to start
                    </button>
                    <button
                      type="button"
                      className="mac-button panic"
                      data-testid="button-panic-stop"
                      aria-label="Panic stop all audio"
                      onClick={panicStop}
                    >
                      Panic
                    </button>
                    <div className="flex shrink-0 gap-2">
                      <button
                        type="button"
                        className={`mac-button${pairedAutoRun ? " is-active" : ""}`}
                        data-testid="button-speak-with-instrument"
                        aria-pressed={pairedAutoRun}
                        onClick={startSpeakWithInstrument}
                      >
                        {pairedAutoRun ? "■ Stop + Inst" : "Speak + Inst"}
                      </button>
                      <button
                        type="button"
                        className="mac-button primary min-w-[150px] text-[13px]"
                        data-testid="button-speak"
                        aria-label={!wordKeyboardMode && (playing || busy)
                            ? "Pause speech playback"
                            : "Speak text"}
                        aria-pressed={!wordKeyboardMode && playing}
                        disabled={!wordKeyboardMode && ((!canSpeak && !rendered) || fullCmuLoading)}
                        onClick={() => void speak()}
                      >
                        {!wordKeyboardMode && busy ? "Preparing…" : !wordKeyboardMode && playing ? "■ Stop" : "Speak"}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <section className="sammy-keyboard mt-5 border border-black bg-[#f2efe6] p-3 sm:p-4" aria-label="SAMᵉ word performance keyboard">
                <div className="sammy-keyboard-options">
                  <label className="flex cursor-pointer items-center gap-2 text-[11px] font-bold">
                    <input
                      type="checkbox"
                      data-testid="input-word-keyboard-mode"
                      checked={wordKeyboardMode}
                      onChange={(event) => toggleWordKeyboard(event.target.checked)}
                    />
                    Speak one {syllableMode ? "syllable" : "word"} with each key
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 text-[10px]">
                    <input
                      type="checkbox"
                      data-testid="input-play-instrument-to-word-end"
                      aria-label="Play instrument till end"
                      checked={playInstrumentToWordEnd}
                      onChange={(event) => {
                        stopPlaybackForTransition();
                        setPlayInstrumentToWordEnd(event.target.checked);
                      }}
                    />
                    Play till end
                  </label>
                  <label className="flex cursor-pointer items-center gap-1 text-[10px]">
                    <input
                      type="checkbox"
                      data-testid="input-syllable-mode"
                      checked={syllableMode}
                      onChange={(event) => {
                        stopPlaybackForTransition();
                        setSyllableMode(event.target.checked);
                      }}
                    />
                    By syllable
                  </label>
                  <button
                    type="button"
                    className={`mac-button sammy-auto-run${pairedAutoRun ? " is-active" : ""}`}
                    data-testid="button-auto-run-both"
                    aria-pressed={pairedAutoRun}
                    onClick={startPairedAutoRun}
                  >
                    Auto run
                  </button>
                  {showReturnLink && (
                    <button type="button" className="mac-button sammy-open-synth-inline" onClick={openSynthLab}>
                      ZZFXmod
                    </button>
                  )}
                </div>
                <div className="mt-3 space-y-3" data-testid="panel-word-keyboard-mode">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="mono text-[9px] uppercase tracking-[.12em]">
                        {wordKeyboardMode ? `One key · one ${syllableMode ? "syllable" : "word"} · hold vowel up to 4 sec` : "Tap a key to preview the selected instrument"}
                        {" · bend "}{pitchBendSemitones > 0 ? "+" : ""}{pitchBendSemitones.toFixed(1)} st
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="flex items-center gap-1 text-[9px]">
                          Pitch motion
                          <select
                            aria-label="Pitch motion mode"
                            data-testid="select-pitch-motion"
                            className="border border-black bg-white px-1 py-0.5 text-[10px]"
                            value={pitchGlideMode}
                            disabled={superZippy}
                            onChange={(event) => {
                              const mode = event.target.value as PitchGlideMode;
                              setPitchGlideMode(mode);
                              changePitchBend(pitchBendRef.current, mode, pitchGlideMs);
                            }}
                          >
                            <option value="glissando">Glissando · key steps</option>
                            <option value="portamento">Portamento · smooth</option>
                          </select>
                        </label>
                        <button
                          type="button"
                          className={`mac-button px-2 py-1 text-[9px]${superZippy ? " is-active" : ""}`}
                          data-testid="button-super-zippy"
                          aria-label="Super Zippy pitch response"
                          aria-pressed={superZippy}
                          title="Fast continuous wheel bend; it springs back to center when released."
                          onClick={() => {
                            const enabled = !superZippy;
                            setSuperZippy(enabled);
                            changePitchBend(
                              pitchBendRef.current,
                              enabled ? "glissando" : pitchGlideMode,
                              enabled ? 0 : pitchGlideMs,
                              enabled,
                            );
                          }}
                        >
                          Super Zippy
                        </button>
                        {pitchGlideMode === "portamento" && !superZippy && (
                          <label className="flex items-center gap-1 text-[9px]">
                            Glide {pitchGlideMs} ms
                            <input
                              aria-label="Portamento glide duration"
                              data-testid="slider-pitch-glide-duration"
                              type="range"
                              className="w-20 accent-black"
                              min="8"
                              max="600"
                              step="4"
                              value={pitchGlideMs}
                              onChange={(event) => {
                                const glideMs = Number(event.target.value);
                                setPitchGlideMs(glideMs);
                                changePitchBend(pitchBendRef.current, pitchGlideMode, glideMs);
                              }}
                            />
                          </label>
                        )}
                      </div>
                    </div>
                    <WordPerformanceKeyboard
                      disabled={synthConnected}
                      onPress={(midi, velocity, pointerId) => startKeyboardWord(midi, velocity, pointerId)}
                      onRelease={releaseKeyboardPointer}
                      onLevelChange={changeKeyboardLevel}
                      pitchBend={pitchBendSemitones}
                      onPitchBend={(bend, phase) => changePitchBend(
                        bend,
                        pitchGlideMode,
                        pitchGlideMs,
                        superZippy,
                        phase,
                      )}
                      onSlideToKey={slideKeyboardToKey}
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="mono min-h-4 text-[10px]" role="status" aria-live="polite" data-testid="status-word-keyboard">
                        {wordKeyboardStatus}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          className="mac-button sammy-step-back"
                          data-testid="button-word-step-back"
                          aria-label={`Go back one ${syllableMode ? "syllable" : "word"}`}
                          disabled={!wordKeyboardMode || keyboardWordCursor <= 0 || !wordKeyboardWords.length}
                          onClick={stepBackOneWord}
                        >
                          ◀ Back one {syllableMode ? "syllable" : "word"}
                        </button>
                        <button
                          type="button"
                          className={`mac-button px-2 py-1 text-[9px]${loopWord ? " is-active" : ""}`}
                          data-testid="button-loop-word"
                          aria-label={`Toggle looping the current ${syllableMode ? "syllable" : "word"}`}
                          aria-pressed={loopWord}
                          title="Repeat the current unit after it finishes until you turn looping off."
                          disabled={!wordKeyboardMode || !wordKeyboardWords.length}
                          onClick={toggleLoopWord}
                        >
                          {loopWord ? `Looping ${syllableMode ? "syllable" : "word"}` : `Loop ${syllableMode ? "syllable" : "word"}`}
                        </button>
                        <span className="mono text-[9px] text-black/55" data-testid="text-word-keyboard-position">
                          {wordKeyboardWords.length ? `${Math.min(keyboardWordCursor, wordKeyboardWords.length)} / ${wordKeyboardWords.length}` : "No words"}
                        </span>
                      </div>
                    </div>
                    {!currentEnglishMapping && (
                      <p className="mb-0 border-l-2 border-black px-2 text-[10px] leading-4">
                        Performing edited ARPABET with rule-based grouping. Text-word highlighting is unavailable for manual phonemes.
                      </p>
                    )}
                    <p className="word-keyboard-help">
                      {pairedAutoRun && !wordKeyboardMode
                        ? "Speak + Inst now shares a start time and word schedule. Its pitch is set before playback; live full-phrase pitch bends are not connected yet."
                        : wordKeyboardMode
                        ? `Pitch starts at the key; the wheel bends continuously up or down by an octave and returns quickly to center when released. ${superZippy ? "Super Zippy keeps the bend close to your finger." : "Portamento affects note-to-note slides, not wheel quantization."} Touch lower for more volume; higher is softer. Loop repeats the current unit. Regular Speak is unchanged.`
                        : "The instrument keyboard remains playable with speech mode off. The wheel bends continuously by up to an octave and springs back to center on release; enable speech per key to perform words or rule-based syllables."}
                    </p>
                    <p className="sammy-note-release-help">
                      Play till end: sustain the instrument through the final phone; a short hold speeds up unplayed speech without changing its pitch.
                    </p>
                </div>
              </section>

              <section className="sammy-instrument-strip" aria-label="Ten instrument presets and voice levels">
                <div className="sammy-instrument-heading">
                  <span className="mono sammy-strip-label">ZZFXMOD instrument presets</span>
                  <span className="sammy-selected-preset">{INSTRUMENT_PRESETS.find((preset) => preset.id === selectedInstrumentId)?.name ?? "Custom Lab patch"}</span>
                </div>
                <div className="sammy-instrument-presets sammy-ten-presets">
                  {INSTRUMENT_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      className={`sammy-instrument-button${selectedInstrumentId === preset.id ? " is-selected" : ""}`}
                      aria-pressed={selectedInstrumentId === preset.id}
                      onClick={() => selectInstrumentPreset(preset.id)}
                    >
                      {preset.name}
                    </button>
                  ))}
                </div>
                <div className="sammy-mix-levels">
                  <label>
                    <span>Speech {Math.round(wordKeyboardLevel * 100)}%</span>
                    <input
                      aria-label="SAMᵉ speech level"
                      data-testid="slider-sammy-voice-level"
                      type="range"
                      min="0"
                      max="1"
                      step="0.01"
                      value={wordKeyboardLevel}
                      onChange={(event) => {
                        const level = Number(event.target.value);
                        wordKeyboardLevelRef.current = level;
                        setWordKeyboardLevel(level);
                        playback.current?.setTakeLevel(level);
                        unitPerformance.current?.setLevel(level * keyboardVelocityRef.current);
                      }}
                    />
                  </label>
                  <label>
                    <span>Speech / note attack {speechAttackMs} ms</span>
                    <input
                      type="range"
                      aria-label="Speech and note attack"
                      data-testid="slider-speech-attack"
                      min="0" max="250" step="1" value={speechAttackMs}
                      onChange={(event) => setSpeechAttackMs(Number(event.target.value))}
                    />
                  </label>
                  <label>
                    <span>Speech / note tail {noteTail} ms</span>
                    <input
                      type="range"
                      aria-label="Speech and note tail"
                      data-testid="slider-note-tail"
                      min="0" max="2000" step="10" value={noteTail}
                      onChange={(event) => {
                        const value = Number(event.target.value);
                        setNoteTail(value);
                        localInstrumentPlayerRef.current?.setNoteTail(value);
                      }}
                    />
                  </label>
                  <label>
                    <span>Instrument {Math.round(instrumentLevel * 100)}%</span>
                    <input
                      aria-label="Instrument level"
                      data-testid="slider-instrument-level"
                      type="range"
                      min="0"
                      max="1"
                      step="0.01"
                      value={instrumentLevel}
                      onChange={(event) => {
                        const level = Number(event.target.value);
                        setInstrumentLevel(level);
                        if (synthBridgeReady) sendSynthCommand({ type: "set-instrument-level", level });
                      }}
                    />
                  </label>
                </div>
                <p className="sammy-instrument-note">Attack shapes onset gain. Note tail is capped at 180 ms for speech to protect short words; the instrument can ring up to 2 seconds. Phone boundaries and consonant clipping stay unchanged.</p>
                <p className="sammy-instrument-note">Both sounds play from the small keyboard when word mode is on. Set Speech to 0 for instrument-only practice.</p>
              </section>

              {mapping.warnings.length > 0 && (
                <div className="sammy-warnings mt-3 border-l-2 border-black bg-black/[.045] px-3 py-2 text-[11px]" role="status" data-testid="status-mapping-warnings">
                  {mapping.warnings.map((warning, index) => <div key={`${warning}-${index}`}>{warning}</div>)}
                </div>
              )}

              <div className="sammy-waveform mt-6 border-t border-black/70 pt-4">
                <div className="mb-3 flex items-end justify-between gap-2">
                  <div>
                    <div className="mono text-[9px] uppercase tracking-[.16em] text-black/55">Output monitor / 02</div>
                    <h3 className="mb-0 mt-1 text-base font-bold">Speech take</h3>
                  </div>
                  <span className="mono text-[10px]" data-testid="status-audio-duration" aria-live="polite">
                    {wordKeyboardMode ? <span>Live word keyboard · </span> : playing && <span>Playing · </span>}
                    {!playing && textPlaybackSession && playbackProgress > 0 && playbackProgress < 1 && <span>Paused · </span>}
                    {wordKeyboardMode ? "Full phrase · key cursor" : rendered ? formatDuration(rendered) : "No take yet"}
                  </span>
                </div>
                <SpeechWaveform
                  audio={rendered}
                  take={segmentedTake}
                  onTakeReady={handleTakeReady}
                  currentSample={currentSample}
                  totalSamples={totalSamples}
                  playing={playing}
                  sustaining={sustaining}
                  performanceMode={wordKeyboardMode}
                  referenceDurationSeconds={waveformReferenceDuration}
                  zoom={waveformZoom}
                  onZoomChange={setWaveformZoom}
                  emptyMessage={wordKeyboardMode
                    ? "Preparing the full lyric waveform…"
                    : undefined}
                />
                {wordKeyboardMode && rendered && (
                  <p className="mb-0 mt-2 text-[9px] leading-4 text-black/55" data-testid="status-keyboard-waveform">
                    Full Speak waveform and phonetic divisions stay in view; the playhead follows each key-triggered word.
                  </p>
                )}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex gap-2">
                    <button type="button" className="mac-button" data-testid="button-export-wav" onClick={exportSpeech} disabled={!rendered}>Save WAV…</button>
                  </div>
                  <span className="mono text-[9px] uppercase tracking-[.12em] text-black/55">16-bit · mono · WAV</span>
                </div>
                {message && <div className="mt-3 border-t border-black/20 pt-2 text-[11px]" role="status" data-testid="status-message">{message}</div>}
              </div>
            </div>

            <details className="sammy-voice-drawer mt-3 border border-black bg-[#eeeadf]">
              <summary className="mono cursor-pointer px-3 py-2 text-[10px] font-bold uppercase tracking-[.12em]">
                Voice presets and parameters
              </summary>
            <aside className="border-t border-black p-3 sm:p-4" aria-label="Voice controls">
              <div className="mb-4">
                <div className="mono text-[9px] uppercase tracking-[.16em] text-black/55">Voice cabinet / 03</div>
                <h2 className="mb-0 mt-1 text-lg font-bold tracking-[-.03em]">Set the character.</h2>
              </div>

              <label className="field-label" htmlFor="voice-preset">Voice preset</label>
              <select id="voice-preset" data-testid="select-voice-preset" className="mac-input mb-5 cursor-pointer py-2 font-bold" value={presetId} onChange={(event) => choosePreset(event.target.value)}>
                {VOICE_PRESETS.map((preset) => <option key={preset.id} value={preset.id}>{preset.name}</option>)}
                {presetId === "custom" && <option value="custom">Custom settings</option>}
              </select>

              <div className="space-y-[18px]">
                <VoiceSlider
                  label="Pitch"
                  hint={wordKeyboardMode ? "set by piano key" : "low ↔ high"}
                  value={parameters.pitch}
                  min={60}
                  max={260}
                  step={1}
                  display={`${Math.round(parameters.pitch)} Hz`}
                  onChange={(value) => changeParameter("pitch", value)}
                  testId="slider-pitch"
                  disabled={wordKeyboardMode}
                  disabledReason={wordKeyboardMode ? "The pressed piano key sets pitch in this mode." : undefined}
                />
                <VoiceSlider label="Speed" hint="slow ↔ quick" value={parameters.speed} min={0.55} max={1.8} step={0.01} display={`${parameters.speed.toFixed(2)}×`} onChange={(value) => changeParameter("speed", value)} testId="slider-speed" />
                <VoiceSlider label="Mouth" hint="narrow ↔ wide" value={parameters.mouth} min={0.6} max={1.5} step={0.01} display={parameters.mouth.toFixed(2)} onChange={(value) => changeParameter("mouth", value)} testId="slider-mouth" />
                <VoiceSlider label="Throat" hint="small ↔ deep" value={parameters.throat} min={0.6} max={1.5} step={0.01} display={parameters.throat.toFixed(2)} onChange={(value) => changeParameter("throat", value)} testId="slider-throat" />
                <VoiceSlider label="Rasp" hint={engine === "klattsch" ? "less breath ↔ more breath" : "clear ↔ raspy"} value={parameters.rasp} min={0} max={1} step={0.01} display={`${Math.round(parameters.rasp * 100)}%`} onChange={(value) => changeParameter("rasp", value)} testId="slider-rasp" />
                <VoiceSlider
                  label="Crush"
                  hint={engine === "klattsch" ? "SAMᵉ renderer only ↔" : "soft ↔ crushed"}
                  value={parameters.crush}
                  min={0}
                  max={0.5}
                  step={0.01}
                  display={`${Math.round(parameters.crush * 100)}%`}
                  onChange={(value) => changeParameter("crush", value)}
                  testId="slider-crush"
                  disabled={engine === "klattsch"}
                  disabledReason={engine === "klattsch" ? "This effect is only available with the original SAMᵉ renderer." : undefined}
                />
              </div>

              <hr className="pixel-rule my-5" />
              <div className="mac-box p-3">
                <div className="flex items-center justify-between">
                  <span className="mono text-[9px] font-bold uppercase tracking-[.15em]">Phoneme count</span>
                  <span className="mono text-sm font-bold" data-testid="text-phoneme-count">{mapping.tokens.length.toString().padStart(2, "0")}</span>
                </div>
                <div className="mt-2 flex items-center justify-between">
                  <span className="mono text-[9px] font-bold uppercase tracking-[.15em]">Engine</span>
                  <span className="flex items-center gap-1.5 text-[10px]" data-testid="text-active-engine">
                    <i className="h-1.5 w-1.5 rounded-full bg-black" />
                    {engine === "klattsch" ? "Klattsch · MIT" : "SAMᵉ local renderer"}
                  </span>
                </div>
              </div>
              <p className="mb-0 mt-4 text-[10px] leading-[1.55] text-black/60">
                Speech is synthesized in your browser. No upload.
                {engine === "klattsch" && <span> Klattsch by Tony Gies.</span>}
              </p>
            </aside>
            </details>
          </div>
          <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-black bg-[#e8e4d9] px-4 py-2 text-[9px] uppercase tracking-[.12em] text-black/65 sm:px-6">
            <span>Ready when you are. <a className="underline underline-offset-2" href={`${import.meta.env.BASE_URL}THIRD-PARTY-NOTICES.txt`} target="_blank" rel="noreferrer">Credits & licenses</a></span>
            <span className="mono">Automatic Moose 4 The People · Build 1984</span>
          </footer>
        </section>
        <div className="mt-4 flex justify-center">
          <div className="mono border border-black bg-[#f2efe6] px-3 py-1 text-[9px] uppercase tracking-[.14em] shadow-[1px_1px_0_#222]">Input · Voice · Render · Listen</div>
        </div>
        {showReturnLink && synthLabMounted && (
          <div className="sammy-synth-overlay" hidden={!synthLabOpen}>
            <section
              className="sammy-synth-window"
              role="dialog"
              aria-modal={false}
              aria-labelledby="sammy-synth-title"
              style={{ left: `calc(50% + ${synthWindowOffset.x}px)`, top: `calc(50% + ${synthWindowOffset.y}px)` }}
            >
              <header
                className="sammy-synth-window-header"
                onPointerDown={beginSynthWindowDrag}
                onPointerMove={moveSynthWindow}
                onPointerUp={endSynthWindowDrag}
                onPointerCancel={endSynthWindowDrag}
              >
                <div>
                  <div className="mono text-[9px] uppercase tracking-[.14em] text-black/55">Separate instrument window</div>
                  <h2 id="sammy-synth-title">ZZFXMOD Synth Lab</h2>
                </div>
                <span className="sammy-drag-label">Drag this bar to move</span>
                <label className="sammy-connect-toggle">
                  <input
                    type="checkbox"
                    data-testid="input-connect-zzfx-to-sammy"
                    checked={synthConnected}
                    onChange={(event) => toggleSynthConnection(event.target.checked)}
                  />
                  <span>Connect keyboard to SAMᵉ text-to-speech / singing</span>
                </label>
                <button type="button" className="mac-button" onClick={closeSynthLab}>Close</button>
              </header>
              <div className="sammy-synth-lyrics">
                <div className="sammy-synth-lyric-text" aria-label="Connected lyrics">
                  {activeKeyboardWord ? <>
                    {text.slice(0, activeKeyboardWord.start)}
                    <mark>{text.slice(activeKeyboardWord.start, activeKeyboardWord.end)}</mark>
                    {text.slice(activeKeyboardWord.end)}
                  </> : text || "Add lyrics in SAMᵉ before connecting."}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" className="mac-button" onClick={rewindSpeech}>◀◀ Start</button>
                  <button type="button" className="mac-button panic" onClick={panicStop}>Panic</button>
                  <label className="text-[10px]">Voice
                    <input type="range" aria-label="Connected SAMᵉ voice level" min="0" max="1" step="0.01"
                      value={wordKeyboardLevel} onChange={(event) => {
                        const level = Number(event.target.value);
                        setWordKeyboardLevel(level);
                        playback.current?.setHeldWordGain(level * keyboardVelocityRef.current);
                      }} />
                  </label>
                  <span className="text-[10px]" role="status">{synthBridgeReady ? wordKeyboardStatus : "Opening original ZZFXMOD…"}</span>
                </div>
              </div>
              <iframe
                ref={synthFrameRef}
                className="sammy-synth-frame"
                title="ZZFXMOD26 instrument workshop"
                src="/zzfxmod26?sammyEmbed=1"
                allow="autoplay"
              />
            </section>
          </div>
        )}
      </div>
    </main>
  );
}

function VoiceSlider({
  label,
  hint,
  value,
  min,
  max,
  step,
  display,
  onChange,
  testId,
  disabled = false,
  disabledReason,
}: {
  label: string;
  hint: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (value: number) => void;
  testId: string;
  disabled?: boolean;
  disabledReason?: string;
}) {
  const id = `control-${label.toLowerCase()}`;
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <label className="text-[11px] font-bold" htmlFor={id}>{label}</label>
        <span className="mono text-[10px]" data-testid={`value-${label.toLowerCase()}`}>{display}</span>
      </div>
      <input
        id={id}
        data-testid={testId}
        className="range-control block h-3"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        aria-label={`${label}: ${display}`}
        disabled={disabled}
      />
      <div className="mono mt-0.5 flex justify-between text-[8px] uppercase tracking-[.08em] text-black/50"><span>{hint.split(" ↔ ")[0]}</span><span>{hint.split(" ↔ ")[1]}</span></div>
      {disabledReason && <div className="mt-1 text-[9px] leading-4 text-black/55">{disabledReason}</div>}
    </div>
  );
}

export default App;
