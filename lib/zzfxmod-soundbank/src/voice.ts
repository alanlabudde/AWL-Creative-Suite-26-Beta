import { getInstrumentPreset, type InstrumentPreset, type InstrumentWave } from "./presets";

export interface PresetVoice {
  readonly source: OscillatorNode;
  readonly gain: GainNode;
  setPitch(midiNote: number, glideSeconds?: number): void;
  setFilterCutoff(cutoffHz: number): void;
  setLevel(level: number): void;
  release(releaseSeconds?: number): void;
  releaseAt(time: number, releaseSeconds?: number): void;
  stopAt(time: number): void;
  disconnect(): void;
  setArticulation(points: { timeSeconds: number; level: number }[], startAt: number): void;
}

export interface PresetVoiceOptions {
  midiNote: number;
  velocity?: number;
  level?: number;
  startAt?: number;
  attackSeconds?: number;
  /** Additional per-trigger gain ramp; leaves the preset's own ADSR unchanged. */
  triggerAttackSeconds?: number;
  releaseSeconds?: number;
  cutoffHz?: number;
  filterMode?: BiquadFilterType;
  resonanceQ?: number;
  waveform?: InstrumentWave;
  pulseWidth?: number;
  sustainLevel?: number;
  decaySeconds?: number;
  destination: AudioNode;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function midiFrequency(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

function pulseWave(context: AudioContext, duty: number): PeriodicWave {
  const real = new Float32Array(32);
  const imag = new Float32Array(32);
  for (let harmonic = 1; harmonic < imag.length; harmonic += 1) {
    const angle = Math.PI * harmonic * clamp(duty, 0.05, 0.95);
    real[harmonic] = 2 * Math.sin(angle) / (Math.PI * harmonic);
    imag[harmonic] = -2 * (1 - Math.cos(angle)) / (Math.PI * harmonic);
  }
  return context.createPeriodicWave(real, imag, { disableNormalization: false });
}

function makeNoiseBuffer(context: AudioContext, durationMs: number): AudioBuffer {
  const length = Math.max(1, Math.round(context.sampleRate * durationMs / 1000));
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const channel = buffer.getChannelData(0);
  for (let index = 0; index < length; index += 1) {
    const fade = 1 - index / length;
    channel[index] = (Math.random() * 2 - 1) * fade * fade;
  }
  return buffer;
}

function startOnset(
  context: AudioContext,
  preset: InstrumentPreset,
  frequency: number,
  input: AudioNode,
  startAt: number,
): AudioBufferSourceNode | OscillatorNode | null {
  const onset = preset.onset;
  if (!onset) return null;
  const duration = onset.durationMs / 1000;
  const gain = context.createGain();
  gain.gain.setValueAtTime(onset.gain, startAt);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
  if (onset.kind === "pluck") {
    const pluck = context.createOscillator();
    pluck.type = "sine";
    pluck.frequency.setValueAtTime(frequency * 2.4, startAt);
    pluck.frequency.exponentialRampToValueAtTime(frequency, startAt + duration);
    pluck.connect(gain).connect(input);
    pluck.addEventListener("ended", () => {
      pluck.disconnect();
      gain.disconnect();
    }, { once: true });
    pluck.start(startAt);
    pluck.stop(startAt + duration + 0.006);
    return pluck;
  }
  const noise = context.createBufferSource();
  const filter = context.createBiquadFilter();
  filter.type = onset.kind === "breath" ? "highpass" : "bandpass";
  filter.frequency.setValueAtTime(onset.cutoffHz, startAt);
  filter.Q.value = onset.kind === "breath" ? 0.7 : 1.1;
  noise.buffer = makeNoiseBuffer(context, onset.durationMs);
  noise.connect(filter).connect(gain).connect(input);
  noise.addEventListener("ended", () => {
    noise.disconnect();
    filter.disconnect();
    gain.disconnect();
  }, { once: true });
  noise.start(startAt);
  noise.stop(startAt + duration + 0.005);
  return noise;
}

export function createPresetVoice(
  context: AudioContext,
  presetOrId: InstrumentPreset | string,
  options: PresetVoiceOptions,
): PresetVoice | null {
  const preset = typeof presetOrId === "string" ? getInstrumentPreset(presetOrId) : presetOrId;
  if (!preset) return null;

  const startAt = Math.max(context.currentTime, options.startAt ?? context.currentTime);
  const velocity = clamp(options.velocity ?? 0.7, 0, 1);
  const level = clamp(options.level ?? 1, 0, 1);
  const frequency = midiFrequency(options.midiNote);
  const attack = clamp(options.attackSeconds ?? preset.envelope.attackSeconds, 0.005, 1.5);
  const decay = clamp(options.decaySeconds ?? preset.envelope.decaySeconds, 0, 1.5);
  const sustain = clamp(options.sustainLevel ?? preset.envelope.sustain, 0, 1);
  const release = clamp(options.releaseSeconds ?? preset.envelope.releaseSeconds, 0.004, 3);
  const triggerAttack = clamp(options.triggerAttackSeconds ?? 0, 0, 1.5);
  const cutoff = clamp(options.cutoffHz ?? preset.filter.cutoffHz, 40, context.sampleRate * 0.45);
  const filter = context.createBiquadFilter();
  filter.type = options.filterMode ?? preset.filter.type;
  filter.frequency.setValueAtTime(cutoff * (1 - preset.filter.velocityDepth * (1 - velocity)), startAt);
  filter.Q.setValueAtTime(clamp(options.resonanceQ ?? preset.filter.q, 0.1, 20), startAt);

  const output = context.createGain();
  const peak = velocity * level;
  const decayEnd = startAt + attack + decay;
  output.gain.setValueAtTime(0, startAt);
  output.gain.linearRampToValueAtTime(peak, startAt + attack);
  output.gain.linearRampToValueAtTime(peak * sustain, decayEnd);
  const articulation = context.createGain();
  articulation.gain.setValueAtTime(1, startAt);
  const triggerEnvelope = context.createGain();
  triggerEnvelope.gain.setValueAtTime(triggerAttack > 0 ? 0 : 1, startAt);
  if (triggerAttack > 0) {
    triggerEnvelope.gain.linearRampToValueAtTime(1, startAt + triggerAttack);
  }
  filter.connect(articulation).connect(triggerEnvelope).connect(output).connect(options.destination);

  const sourceGains: GainNode[] = [];
  const oscillators: OscillatorNode[] = [];
  const makeOscillator = (ratio: number, partialGain: number, isFundamental: boolean) => {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const waveform = options.waveform ?? preset.waveform;
    if (isFundamental && waveform === "pulse") {
      oscillator.setPeriodicWave(pulseWave(context, options.pulseWidth ?? preset.pulseWidth ?? 0.5));
    } else oscillator.type = isFundamental ? waveform as OscillatorType : "sine";
    oscillator.frequency.setValueAtTime(frequency * ratio, startAt);
    gain.gain.setValueAtTime(partialGain, startAt);
    oscillator.connect(gain).connect(filter);
    oscillator.start(startAt);
    oscillators.push(oscillator);
    sourceGains.push(gain);
    return oscillator;
  };
  const source = makeOscillator(1, 0.72, true);
  preset.partials.forEach((partial) => makeOscillator(partial.ratio, partial.gain, false));

  let vibrato: OscillatorNode | null = null;
  let vibratoGain: GainNode | null = null;
  if (preset.vibrato) {
    vibrato = context.createOscillator();
    vibratoGain = context.createGain();
    vibrato.frequency.setValueAtTime(preset.vibrato.rateHz, startAt);
    vibratoGain.gain.setValueAtTime(0, startAt);
    vibratoGain.gain.linearRampToValueAtTime(preset.vibrato.depthCents, startAt + preset.vibrato.fadeInMs / 1000);
    vibrato.connect(vibratoGain);
    oscillators.forEach((oscillator) => vibratoGain!.connect(oscillator.detune));
    vibrato.start(startAt);
  }
  const onsetSource = startOnset(context, preset, frequency, filter, startAt);

  let disconnected = false;
  const stopAt = (time: number) => {
    const safeTime = Math.max(context.currentTime, time);
    [...oscillators, ...(vibrato ? [vibrato] : []), ...(onsetSource ? [onsetSource] : [])].forEach((node) => {
      try { node.stop(safeTime); } catch { /* Already stopped or scheduled. */ }
    });
  };
  const disconnect = () => {
    if (disconnected) return;
    disconnected = true;
    oscillators.forEach((node) => { try { node.disconnect(); } catch { /* Disconnected. */ } });
    sourceGains.forEach((node) => { try { node.disconnect(); } catch { /* Disconnected. */ } });
    if (vibrato) { try { vibrato.disconnect(); } catch { /* Disconnected. */ } }
    if (vibratoGain) { try { vibratoGain.disconnect(); } catch { /* Disconnected. */ } }
    if (onsetSource) { try { onsetSource.disconnect(); } catch { /* Disconnected. */ } }
    triggerEnvelope.disconnect();
    filter.disconnect();
    articulation.disconnect();
    output.disconnect();
  };

  return {
    source,
    gain: output,
    setArticulation(points, at) {
      const begin = Math.max(context.currentTime, at);
      articulation.gain.cancelScheduledValues(begin);
      const local = Math.max(0, begin - at);
      const before = points.filter(p => p.timeSeconds <= local).at(-1) ?? points[0];
      const after = points.find(p => p.timeSeconds >= local) ?? before;
      if (before && after) {
        const fraction = clamp((local - before.timeSeconds) / Math.max(0.000001, after.timeSeconds - before.timeSeconds), 0, 1);
        articulation.gain.setValueAtTime(clamp(before.level + (after.level - before.level) * fraction, 0, 1), begin);
      }
      for (const point of points) {
        const time = at + point.timeSeconds;
        if (time < begin) continue;
        articulation.gain.linearRampToValueAtTime(clamp(point.level, 0, 1), time);
      }
    },
    setPitch(targetMidi, glideSeconds = 0.09) {
      const targetFrequency = midiFrequency(targetMidi);
      const end = context.currentTime + clamp(glideSeconds, 0.015, 1);
      oscillators.forEach((oscillator, index) => {
        if (oscillator === vibrato) return;
        const ratio = index === 0 ? 1 : preset.partials[index - 1]?.ratio ?? 1;
        oscillator.frequency.cancelScheduledValues(context.currentTime);
        oscillator.frequency.setValueAtTime(oscillator.frequency.value, context.currentTime);
        oscillator.frequency.linearRampToValueAtTime(targetFrequency * ratio, end);
      });
    },
    setFilterCutoff(cutoffHz) {
      const now = context.currentTime;
      filter.frequency.cancelScheduledValues(now);
      filter.frequency.setTargetAtTime(
        clamp(cutoffHz, 40, context.sampleRate * 0.45),
        now,
        0.015,
      );
    },
    setLevel(nextLevel) {
      const now = context.currentTime;
      output.gain.cancelScheduledValues(now);
      output.gain.setTargetAtTime(clamp(nextLevel, 0, 1), now, 0.012);
    },
    release(releaseOverride) {
      const now = context.currentTime;
      const seconds = clamp(releaseOverride ?? release, 0.004, 3);
      output.gain.cancelScheduledValues(now);
      output.gain.setValueAtTime(Math.max(0, output.gain.value), now);
      output.gain.linearRampToValueAtTime(0, now + seconds);
      stopAt(now + seconds + 0.03);
    },
    releaseAt(time, releaseOverride) {
      const releaseStart = Math.max(startAt, time, context.currentTime);
      const seconds = clamp(releaseOverride ?? release, 0.004, 3);
      output.gain.cancelScheduledValues(releaseStart);
      output.gain.setValueAtTime(peak * sustain, releaseStart);
      output.gain.linearRampToValueAtTime(0, releaseStart + seconds);
      stopAt(releaseStart + seconds + 0.03);
    },
    stopAt,
    disconnect,
  };
}

