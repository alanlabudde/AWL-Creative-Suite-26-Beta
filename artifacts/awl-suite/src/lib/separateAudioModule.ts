/**
 * Separate Audio Module - Completely independent from thermal/rendering systems
 * Uses pre-generated audio samples for minimal CPU overhead
 * Freezes rendering while audio is playing
 * 
 * ARTIST CREDIT: Created by Alan LaBudde - A KLUDGE artist, not a programmer
 */

interface AudioSample {
  frequency: number;
  duration: number;
  waveform: 'sine' | 'square' | 'triangle';
}

let audioContext: AudioContext | null = null;
let currentAudioId: number | null = null;
let isAudioPlaying = false;
let audioContextReady = false;
let stereoMode = false;
let droneSource: AudioBufferSourceNode | null = null;
let droneGainNode: GainNode | null = null;
let tanburaSource: AudioBufferSourceNode | null = null;
let tanburaGainNode: GainNode | null = null;
let beepSongActive = false;
let droneActive = false;
let tanburaActive = false;
let beepSongAbortGlobal = false;

// Pendulum oscillator state
let pendulumOscillator: OscillatorNode | null = null;
let pendulumGainNode: GainNode | null = null;
let pendulumPannerNode: StereoPannerNode | null = null;
let pendulumActive = false;
let pendulumCurrentWaveform: OscillatorType = 'sine';

// Global echo effect state
let echoDelayNode: DelayNode | null = null;
let echoFeedbackGain: GainNode | null = null;
let echoWetGain: GainNode | null = null;
let echoDryGain: GainNode | null = null;
let echoMasterOutput: GainNode | null = null;
let echoEnabled = false;
let echoSettings = {
  delayTime: 0.3,    // seconds (0.05 - 1.0)
  feedback: 0.4,     // 0 - 0.9 (higher = more repeats)
  wetDryMix: 0.5,    // 0 = dry only, 1 = wet only
};

// Global noise filter effect state
let noiseFilterNode: BiquadFilterNode | null = null;
let noiseGainNode: GainNode | null = null;
let noiseSource: AudioBufferSourceNode | null = null;
let noiseBuffer: AudioBuffer | null = null;
let noiseFilterEnabled = false;
let noiseFilterSettings = {
  filterType: 'lowpass' as BiquadFilterType,  // lowpass, highpass, bandpass, notch
  frequency: 1000,   // Hz (20 - 20000)
  q: 1.0,            // resonance (0.1 - 20)
  noiseLevel: 0.3,   // 0 - 1
};

// Global grain (bit crusher) effect state
let grainInputNode: GainNode | null = null;
let grainWaveShaperNode: WaveShaperNode | null = null;
let grainOutputNode: GainNode | null = null;
let grainEnabled = false;
let grainAmount = 0.5; // 0 = clean, 1 = maximum crush (4-bit)

/**
 * Pendulum waveform/timbre types
 */
export type PendulumWaveform = 'sine' | 'triangle' | 'square' | 'sawtooth';

export const PENDULUM_WAVEFORM_LABELS: Record<PendulumWaveform, string> = {
  sine: 'Sine (Pure)',
  triangle: 'Triangle (Soft)',
  square: 'Square (Hollow)',
  sawtooth: 'Sawtooth (Bright)',
};

/**
 * Echo settings interface
 */
export interface EchoSettings {
  delayTime: number;  // 0.05 - 1.0 seconds
  feedback: number;   // 0 - 0.9 (higher = more repeats)
  wetDryMix: number;  // 0 = dry only, 1 = wet only
}

/**
 * Initialize global echo effect chain
 * Creates: source -> [dry path + wet path (delay with feedback)] -> output
 */
const initEchoChain = async (): Promise<void> => {
  if (!audioContext) await initAudioModule();
  if (!audioContext) return;
  
  // Create nodes if not already created
  if (!echoDelayNode) {
    echoDelayNode = audioContext.createDelay(2.0); // Max 2 second delay
    echoDelayNode.delayTime.value = echoSettings.delayTime;
  }
  
  if (!echoFeedbackGain) {
    echoFeedbackGain = audioContext.createGain();
    echoFeedbackGain.gain.value = echoSettings.feedback;
  }
  
  if (!echoWetGain) {
    echoWetGain = audioContext.createGain();
    echoWetGain.gain.value = echoSettings.wetDryMix;
  }
  
  if (!echoDryGain) {
    echoDryGain = audioContext.createGain();
    echoDryGain.gain.value = 1 - echoSettings.wetDryMix;
  }
  
  if (!echoMasterOutput) {
    echoMasterOutput = audioContext.createGain();
    echoMasterOutput.gain.value = 1.0;
    
    // Connect the chain:
    // Delay -> Feedback -> Delay (loop)
    echoDelayNode.connect(echoFeedbackGain);
    echoFeedbackGain.connect(echoDelayNode);
    
    // Delay wet output -> wet gain -> master
    echoDelayNode.connect(echoWetGain);
    echoWetGain.connect(echoMasterOutput);
    
    // Dry path -> dry gain -> master
    echoDryGain.connect(echoMasterOutput);
    
    // Master -> grain chain (or destination if grain not initialized)
    if (grainInputNode) {
      echoMasterOutput.connect(grainInputNode);
    } else {
      echoMasterOutput.connect(audioContext.destination);
    }
  }
};

/**
 * Get the echo input node for routing audio through the effect
 * Returns dry gain for dry path and delay node for wet path
 */
const getEchoNodes = async (): Promise<{ dryInput: GainNode; wetInput: DelayNode } | null> => {
  await initEchoChain();
  if (!echoDryGain || !echoDelayNode) return null;
  return { dryInput: echoDryGain, wetInput: echoDelayNode };
};

/**
 * Set echo enabled state
 */
export const setEchoEnabled = (enabled: boolean): void => {
  echoEnabled = enabled;
};

/**
 * Get echo enabled state
 */
export const getEchoEnabled = (): boolean => {
  return echoEnabled;
};

/**
 * Set echo parameters
 */
export const setEchoSettings = (settings: Partial<EchoSettings>): void => {
  if (settings.delayTime !== undefined) {
    echoSettings.delayTime = Math.max(0.05, Math.min(1.0, settings.delayTime));
    if (echoDelayNode) {
      echoDelayNode.delayTime.value = echoSettings.delayTime;
    }
  }
  
  if (settings.feedback !== undefined) {
    echoSettings.feedback = Math.max(0, Math.min(0.9, settings.feedback));
    if (echoFeedbackGain) {
      echoFeedbackGain.gain.value = echoSettings.feedback;
    }
  }
  
  if (settings.wetDryMix !== undefined) {
    echoSettings.wetDryMix = Math.max(0, Math.min(1, settings.wetDryMix));
    if (echoWetGain) {
      echoWetGain.gain.value = echoSettings.wetDryMix;
    }
    if (echoDryGain) {
      echoDryGain.gain.value = 1 - echoSettings.wetDryMix;
    }
  }
};

/**
 * Get current echo settings
 */
export const getEchoSettings = (): EchoSettings => {
  return { ...echoSettings };
};

/**
 * Noise filter settings interface
 */
export interface NoiseFilterSettings {
  filterType: BiquadFilterType;  // lowpass, highpass, bandpass, notch
  frequency: number;             // 20 - 20000 Hz
  q: number;                     // 0.1 - 20 (resonance)
  noiseLevel: number;            // 0 - 1
}

export const FILTER_TYPE_LABELS: Record<string, string> = {
  lowpass: 'Low Pass',
  highpass: 'High Pass',
  bandpass: 'Band Pass',
  notch: 'Notch',
};

/**
 * Generate a white noise buffer
 */
const generateNoiseBuffer = (): AudioBuffer => {
  if (!audioContext) return null as any;
  
  const bufferSize = audioContext.sampleRate * 2; // 2 seconds of noise
  const buffer = audioContext.createBuffer(1, bufferSize, audioContext.sampleRate);
  const data = buffer.getChannelData(0);
  
  for (let i = 0; i < bufferSize; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  
  return buffer;
};

/**
 * Initialize noise filter chain
 */
const initNoiseFilterChain = async (): Promise<void> => {
  if (!audioContext) await initAudioModule();
  if (!audioContext) return;
  
  // Create noise buffer if not exists
  if (!noiseBuffer) {
    noiseBuffer = generateNoiseBuffer();
  }
  
  // Create filter node
  if (!noiseFilterNode) {
    noiseFilterNode = audioContext.createBiquadFilter();
    noiseFilterNode.type = noiseFilterSettings.filterType;
    noiseFilterNode.frequency.value = noiseFilterSettings.frequency;
    noiseFilterNode.Q.value = noiseFilterSettings.q;
  }
  
  // Create gain node for noise level
  if (!noiseGainNode) {
    noiseGainNode = audioContext.createGain();
    noiseGainNode.gain.value = noiseFilterSettings.noiseLevel;
    
    // Connect filter -> gain -> destination
    noiseFilterNode.connect(noiseGainNode);
    noiseGainNode.connect(audioContext.destination);
  }
};

/**
 * Start the filtered noise
 */
const startNoiseSource = async (): Promise<void> => {
  if (!audioContext) await initAudioModule();
  if (!audioContext || !noiseBuffer || !noiseFilterNode) return;
  
  // Stop existing source if any
  if (noiseSource) {
    try {
      noiseSource.stop();
      noiseSource.disconnect();
    } catch (e) {
      // Already stopped
    }
  }
  
  // Create new source
  noiseSource = audioContext.createBufferSource();
  noiseSource.buffer = noiseBuffer;
  noiseSource.loop = true;
  noiseSource.connect(noiseFilterNode);
  noiseSource.start();
};

/**
 * Stop the filtered noise
 */
const stopNoiseSource = (): void => {
  if (noiseSource) {
    try {
      noiseSource.stop();
      noiseSource.disconnect();
    } catch (e) {
      // Already stopped
    }
    noiseSource = null;
  }
};

/**
 * Set noise filter enabled state
 */
export const setNoiseFilterEnabled = async (enabled: boolean): Promise<void> => {
  noiseFilterEnabled = enabled;
  
  if (enabled) {
    await initNoiseFilterChain();
    await startNoiseSource();
  } else {
    stopNoiseSource();
  }
};

/**
 * Get noise filter enabled state
 */
export const getNoiseFilterEnabled = (): boolean => {
  return noiseFilterEnabled;
};

/**
 * Set noise filter parameters
 */
export const setNoiseFilterSettings = async (settings: Partial<NoiseFilterSettings>): Promise<void> => {
  if (settings.filterType !== undefined) {
    noiseFilterSettings.filterType = settings.filterType;
    if (noiseFilterNode) {
      noiseFilterNode.type = settings.filterType;
    }
  }
  
  if (settings.frequency !== undefined) {
    noiseFilterSettings.frequency = Math.max(20, Math.min(20000, settings.frequency));
    if (noiseFilterNode) {
      noiseFilterNode.frequency.value = noiseFilterSettings.frequency;
    }
  }
  
  if (settings.q !== undefined) {
    noiseFilterSettings.q = Math.max(0.1, Math.min(20, settings.q));
    if (noiseFilterNode) {
      noiseFilterNode.Q.value = noiseFilterSettings.q;
    }
  }
  
  if (settings.noiseLevel !== undefined) {
    noiseFilterSettings.noiseLevel = Math.max(0, Math.min(1, settings.noiseLevel));
    if (noiseGainNode) {
      noiseGainNode.gain.value = noiseFilterSettings.noiseLevel;
    }
  }
};

/**
 * Get current noise filter settings
 */
export const getNoiseFilterSettings = (): NoiseFilterSettings => {
  return { ...noiseFilterSettings };
};

/**
 * Create a bit crusher curve for the WaveShaperNode
 * The curve quantizes audio values to simulate lower bit depth
 */
const createBitCrushCurve = (amount: number): Float32Array => {
  const samples = 65536; // High resolution input
  const curve = new Float32Array(samples);
  
  // Map amount (0-1) to bit depth (16 down to 3 bits)
  // 0 = 16 bit (65536 levels), 1 = 3 bit (8 levels)
  const bitDepth = Math.max(3, Math.round(16 - amount * 13));
  const levels = Math.pow(2, bitDepth);
  
  for (let i = 0; i < samples; i++) {
    // Map index to -1 to 1 range
    const x = (i / samples) * 2 - 1;
    // Quantize to the number of levels
    const quantized = Math.round(x * (levels / 2)) / (levels / 2);
    curve[i] = Math.max(-1, Math.min(1, quantized));
  }
  
  return curve;
};

/**
 * Initialize global grain (bit crusher) effect chain
 */
const initGrainChain = async (): Promise<void> => {
  if (!audioContext) await initAudioModule();
  if (!audioContext) return;
  
  if (!grainInputNode) {
    grainInputNode = audioContext.createGain();
    grainInputNode.gain.value = 1.0;
  }
  
  if (!grainWaveShaperNode) {
    grainWaveShaperNode = audioContext.createWaveShaper();
    grainWaveShaperNode.curve = createBitCrushCurve(grainAmount);
    grainWaveShaperNode.oversample = 'none'; // No oversampling for authentic crunch
  }
  
  if (!grainOutputNode) {
    grainOutputNode = audioContext.createGain();
    grainOutputNode.gain.value = 1.0;
    
    // Connect the chain: input -> waveshaper -> output -> destination
    grainInputNode.connect(grainWaveShaperNode);
    grainWaveShaperNode.connect(grainOutputNode);
    grainOutputNode.connect(audioContext.destination);
  }
};

/**
 * Get the audio destination node (grain chain input if enabled, otherwise context.destination)
 */
export const getAudioDestination = (): AudioNode => {
  if (grainEnabled && grainInputNode) {
    return grainInputNode;
  }
  return audioContext?.destination || null as any;
};

/**
 * Create a linear (bypass) curve for the WaveShaperNode
 */
const createBypassCurve = (): Float32Array => {
  const samples = 65536;
  const curve = new Float32Array(samples);
  for (let i = 0; i < samples; i++) {
    curve[i] = (i / samples) * 2 - 1;
  }
  return curve;
};

/**
 * Set grain (bit crusher) enabled state
 */
export const setGrainEnabled = async (enabled: boolean): Promise<void> => {
  grainEnabled = enabled;
  
  // Always init the chain so we can switch curves
  await initGrainChain();
  
  if (grainWaveShaperNode) {
    if (enabled) {
      grainWaveShaperNode.curve = createBitCrushCurve(grainAmount);
    } else {
      // Use bypass curve when disabled
      grainWaveShaperNode.curve = createBypassCurve();
    }
  }
  
  // Reconnect echo to grain if needed
  if (echoMasterOutput && grainInputNode && audioContext) {
    try {
      echoMasterOutput.disconnect();
      echoMasterOutput.connect(grainInputNode);
    } catch (e) {
      // Ignore disconnect errors
    }
  }
};

/**
 * Get grain enabled state
 */
export const getGrainEnabled = (): boolean => {
  return grainEnabled;
};

/**
 * Set grain amount (0 = clean, 1 = maximum crush)
 */
export const setGrainAmount = async (amount: number): Promise<void> => {
  grainAmount = Math.max(0, Math.min(1, amount));
  
  if (grainWaveShaperNode) {
    grainWaveShaperNode.curve = createBitCrushCurve(grainAmount);
  }
};

/**
 * Get current grain amount
 */
export const getGrainAmount = (): number => {
  return grainAmount;
};

// Pre-generated sample cache
const sampleCache = new Map<string, AudioBuffer>();

export const setStereoMode = (enabled: boolean): void => {
  stereoMode = enabled;
};

export const getStereoMode = (): boolean => {
  return stereoMode;
};

export const setBeepSongAbort = (abort: boolean): void => {
  beepSongAbortGlobal = abort;
};

export const getBeepSongAbort = (): boolean => {
  return beepSongAbortGlobal;
};

export const initAudioModule = async (): Promise<void> => {
  if (!audioContext) {
    audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
    audioContextReady = true;
  }
  if (audioContext.state === 'suspended') {
    try {
      await audioContext.resume();
      audioContextReady = true;
    } catch (e) {
      console.error('Failed to resume audio:', e);
    }
  }
};

/**
 * Generate a timbre-rich sound with harmonics and emotional envelope
 * Creates warm, resonant tones with feeling
 */
const generateSampleBuffer = (
  frequency: number,
  duration: number,
  waveform: 'sine' | 'square' | 'triangle' = 'sine'
): AudioBuffer => {
  if (!audioContext) initAudioModule();

  const sampleRate = audioContext!.sampleRate;
  const length = Math.floor(sampleRate * duration);
  const buffer = audioContext!.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);

  const twoPi = Math.PI * 2;
  const increment = twoPi * frequency / sampleRate;
  let phase = 0;

  for (let i = 0; i < length; i++) {
    // ADSR-style envelope for emotional feel
    let timeRatio = i / length;
    let envelope = 1.0;
    
    // Attack (first 5% - quick rise for brightness)
    if (timeRatio < 0.05) {
      envelope = timeRatio / 0.05;
    }
    // Sustain (middle 85% - slight fade)
    else if (timeRatio < 0.9) {
      envelope = 1.0 - (timeRatio - 0.05) * 0.1;
    }
    // Release (last 10% - smooth fade out)
    else {
      envelope = Math.max(0, 1.0 - (timeRatio - 0.9) / 0.1);
    }

    let sample = 0;
    
    // Generate base waveform
    let baseSample = 0;
    switch (waveform) {
      case 'sine':
        baseSample = Math.sin(phase);
        break;
      case 'square':
        baseSample = Math.sin(phase) > 0 ? 1 : -1;
        break;
      case 'triangle':
        const normalized = (phase % twoPi) / twoPi;
        baseSample = normalized < 0.5 ? 4 * normalized - 1 : 3 - 4 * normalized;
        break;
    }
    
    // Add harmonics for timbre richness (like Tanbura)
    sample = baseSample * 0.6; // Fundamental 60%
    sample += Math.sin(phase * 2) * 0.25 * 0.6; // 2nd harmonic 25% of 60%
    sample += Math.sin(phase * 3) * 0.15 * 0.6; // 3rd harmonic 15% of 60%
    sample += Math.sin(phase * 4) * 0.1 * 0.6;  // 4th harmonic 10% of 60%
    
    // Add subtle vibrato for warmth (slight frequency wobble)
    const vibrato = Math.sin((i / sampleRate) * twoPi * 5) * 0.02; // 5Hz vibrato, 2% depth
    sample *= (1 + vibrato);
    
    // Apply envelope and amplitude
    data[i] = sample * envelope * 0.7; // 0.7 = balanced amplitude
    phase += increment;
  }

  return buffer;
};

/**
 * Get or create a cached sample
 */
const getCachedSample = (
  frequency: number,
  duration: number,
  waveform: 'sine' | 'square' | 'triangle'
): AudioBuffer => {
  const key = `${frequency}-${duration}-${waveform}`;
  if (!sampleCache.has(key)) {
    sampleCache.set(key, generateSampleBuffer(frequency, duration, waveform));
  }
  return sampleCache.get(key)!;
};

/**
 * Play a single audio sample
 * Returns unique ID that can be used to track playback
 */
export const playSample = async (
  frequency: number,
  duration: number = 0.1,
  waveform: 'sine' | 'square' | 'triangle' = 'sine',
  volume: number = 0.3
): Promise<number> => {
  if (!audioContext) await initAudioModule();
  
  try {
    // Ensure audio context is running before playing
    if (audioContext && audioContext.state === 'suspended') {
      await audioContext.resume();
    }

    const buffer = getCachedSample(frequency, duration, waveform);
    const source = audioContext!.createBufferSource();
    const gainNode = audioContext!.createGain();

    source.buffer = buffer;
    gainNode.gain.value = 1.0; // Maximum gain
    source.connect(gainNode);
    gainNode.connect(audioContext!.destination);

    const audioId = Date.now() + Math.random();
    source.start(0);

    source.onended = () => {
      isAudioPlaying = false;
      if (currentAudioId === audioId) {
        currentAudioId = null;
      }
    };

    currentAudioId = audioId;
    isAudioPlaying = true;

    return audioId;
  } catch (e) {
    console.error("Audio playback error:", e);
    return 0;
  }
};

/**
 * Play a sequence of samples (musical notes, etc.)
 * This is for playing multiple samples in sequence
 */
export const playSequence = (
  samples: AudioSample[],
  delayMs: number = 100,
  volume: number = 0.3,
  onSequenceEnd?: () => void
): void => {
  if (!audioContext) initAudioModule();

  let delayAccumulator = 0;

  samples.forEach((sample, index) => {
    setTimeout(() => {
      playSample(sample.frequency, sample.duration, 'sine', volume);
      
      // Call callback on last sample
      if (index === samples.length - 1 && onSequenceEnd) {
        setTimeout(onSequenceEnd, sample.duration * 1000);
      }
    }, delayAccumulator);

    delayAccumulator += delayMs;
  });
};

/**
 * Stop current audio playback
 */
export const stopAudio = (): void => {
  if (audioContext) {
    audioContext.close();
    audioContext = null;
  }
  isAudioPlaying = false;
  currentAudioId = null;
  beepSongActive = false;
  droneActive = false;
  sampleCache.clear();
};

/**
 * Set beep song active status
 */
export const setBeepSongActive = (active: boolean): void => {
  beepSongActive = active;
};

/**
 * Set drone active status
 */
export const setDroneActive = (active: boolean): void => {
  droneActive = active;
};

export const setTanburaActive = (active: boolean): void => {
  tanburaActive = active;
};

/**
 * Check if any audio is still playing
 */
export const isAnyAudioActive = (): boolean => {
  return beepSongActive || droneActive;
};

/**
 * Stop all audio (beep song, drone, tanbura, and everything) - NUCLEAR OPTION
 */
export const stopAllAudio = (): void => {
  console.log('🔴 PANIC BUTTON: Stopping ALL audio NOW');
  beepSongActive = false;
  droneActive = false;
  tanburaActive = false;
  beepSongAbortGlobal = true; // CRITICAL: Stop beep song loop
  
  if (!audioContext) {
    console.log('No audio context to stop');
    return;
  }
  
  try {
    // Set destination gain to 0 - this MUTES everything immediately
    const masterGain = audioContext.createGain();
    masterGain.gain.value = 0;
    audioContext.destination.disconnect();
    
    // Stop and disconnect all active sources
    if (droneSource) {
      try {
        droneSource.stop();
        droneSource.disconnect();
      } catch (e) {
        // Already stopped
      }
      droneSource = null;
    }
    
    if (droneGainNode) {
      try {
        droneGainNode.gain.value = 0;
        droneGainNode.disconnect();
      } catch (e) {
        // Ignore
      }
      droneGainNode = null;
    }
    
    if (tanburaSource) {
      try {
        tanburaSource.stop();
        tanburaSource.disconnect();
      } catch (e) {
        // Already stopped
      }
      tanburaSource = null;
    }
    
    if (tanburaGainNode) {
      try {
        tanburaGainNode.gain.value = 0;
        tanburaGainNode.disconnect();
      } catch (e) {
        // Ignore
      }
      tanburaGainNode = null;
    }
    
    // Nuclear: Close entire audio context
    audioContext.close();
    audioContext = null;
    console.log('✅ All audio stopped and audio context closed');
  } catch (e) {
    console.error('Error stopping audio:', e);
  }
};

/**
 * Check if audio is currently playing
 */
export const isPlaying = (): boolean => {
  return isAudioPlaying;
};

/**
 * Simple click sound (short sine tone) - responds to octave range
 */
export const playClick = async (volume: number = 0.3, octaveRange: number = 1): Promise<number> => {
  const clamped = Math.max(1, Math.min(4, octaveRange));
  const baseFreq = 130.81;
  const totalSemitones = clamped * 12;
  const randomSemitone = Math.floor(Math.random() * totalSemitones);
  const frequency = baseFreq * Math.pow(2, randomSemitone / 12);
  return playSample(frequency, 0.05, 'sine', volume);
};

/**
 * Metronome sound types available for selection
 */
export type MetronomeSoundType = 
  | 'click'
  | 'bass_drum'
  | 'snare'
  | 'hihat'
  | 'shaker'
  | 'woodblock'
  | 'piano'
  | 'chime'
  | 'bass'
  | 'marimba'
  | 'cowbell'
  | 'clave'
  | 'tambourine'
  | 'triangle'
  | 'rim';

export const METRONOME_SOUND_LABELS: Record<MetronomeSoundType, string> = {
  click: 'Click',
  bass_drum: 'Bass Drum',
  snare: 'Snare',
  hihat: 'Hi-Hat',
  shaker: 'Shaker',
  woodblock: 'Woodblock',
  piano: 'Piano',
  chime: 'Chime',
  bass: 'Acoustic Bass',
  marimba: 'Marimba',
  cowbell: 'Cowbell',
  clave: 'Clave',
  tambourine: 'Tambourine',
  triangle: 'Triangle',
  rim: 'Rim Shot',
};

/**
 * Generate white noise sample
 */
const generateNoise = (): number => Math.random() * 2 - 1;

/**
 * Stereo metronome click - plays a short click fully panned left or right
 * side: 'left' or 'right' for stereo placement
 * frequency: optional custom frequency (default 1000Hz for crisp tick)
 */
export const playMetronomeClick = async (side: 'left' | 'right', volume: number = 0.5, frequency: number = 1000): Promise<void> => {
  return playMetronomeSound(side, volume, 'click', side === 'left' ? 800 : 1200);
};

/**
 * Stereo metronome sound with selectable sound type
 * side: 'left', 'right', or 'center' for stereo placement
 * soundType: the type of sound to play
 * baseFreq: base frequency (used differently per sound type)
 */
export const playMetronomeSound = async (
  side: 'left' | 'right' | 'center', 
  volume: number = 0.5, 
  soundType: MetronomeSoundType = 'click',
  baseFreq: number = 1000
): Promise<void> => {
  if (!audioContext) await initAudioModule();
  
  try {
    if (audioContext && audioContext.state === 'suspended') {
      await audioContext.resume();
    }

    const sampleRate = audioContext!.sampleRate;
    const twoPi = Math.PI * 2;
    
    // Sound-specific parameters
    let duration: number;
    let generateSample: (i: number, length: number, sampleRate: number) => number;
    
    switch (soundType) {
      case 'bass_drum': {
        duration = 0.12;
        const startFreq = 150;
        const endFreq = 50;
        generateSample = (i, length, sr) => {
          const t = i / sr;
          const progress = i / length;
          // Pitch envelope: drops from startFreq to endFreq
          const freq = startFreq - (startFreq - endFreq) * progress;
          const phase = twoPi * freq * t;
          // Quick attack, exponential decay
          const envelope = Math.exp(-progress * 6) * (1 - Math.exp(-i / (sr * 0.005)));
          return Math.sin(phase) * envelope * 1.2;
        };
        break;
      }
      
      case 'snare': {
        duration = 0.1;
        generateSample = (i, length, sr) => {
          const progress = i / length;
          // Mix of noise and tone
          const noise = generateNoise() * 0.7;
          const tone = Math.sin(twoPi * 200 * i / sr) * 0.3;
          // Quick attack, fast decay
          const envelope = Math.exp(-progress * 8) * (1 - Math.exp(-i / (sr * 0.001)));
          return (noise + tone) * envelope;
        };
        break;
      }
      
      case 'hihat': {
        duration = 0.05;
        generateSample = (i, length, sr) => {
          const progress = i / length;
          // High-frequency filtered noise
          const noise = generateNoise();
          // Simulate high-pass by mixing current with inverted previous
          const envelope = Math.exp(-progress * 15) * (1 - Math.exp(-i / (sr * 0.0005)));
          return noise * envelope * 0.6;
        };
        break;
      }
      
      case 'shaker': {
        duration = 0.15;
        generateSample = (i, length, sr) => {
          const progress = i / length;
          const noise = generateNoise();
          // Slower attack/decay for shaker feel
          const attack = 1 - Math.exp(-i / (sr * 0.02));
          const decay = Math.exp(-progress * 5);
          return noise * attack * decay * 0.5;
        };
        break;
      }
      
      case 'woodblock': {
        duration = 0.06;
        const freq = side === 'left' ? 800 : 1000;
        generateSample = (i, length, sr) => {
          const progress = i / length;
          // Square-ish wave with harmonics
          const fundamental = Math.sin(twoPi * freq * i / sr);
          const harmonic2 = Math.sin(twoPi * freq * 2.5 * i / sr) * 0.3;
          const envelope = Math.exp(-progress * 12) * (1 - Math.exp(-i / (sr * 0.001)));
          return (fundamental + harmonic2) * envelope * 0.8;
        };
        break;
      }
      
      case 'piano': {
        duration = 0.25;
        const freq = side === 'left' ? 262 : 330; // C4 vs E4
        generateSample = (i, length, sr) => {
          const progress = i / length;
          const t = i / sr;
          // Fundamental + harmonics for piano-like timbre
          const h1 = Math.sin(twoPi * freq * t) * 1.0;
          const h2 = Math.sin(twoPi * freq * 2 * t) * 0.5;
          const h3 = Math.sin(twoPi * freq * 3 * t) * 0.25;
          const h4 = Math.sin(twoPi * freq * 4 * t) * 0.125;
          // Piano envelope: quick attack, exponential decay
          const attack = 1 - Math.exp(-i / (sr * 0.005));
          const decay = Math.exp(-progress * 4);
          return (h1 + h2 + h3 + h4) * attack * decay * 0.4;
        };
        break;
      }
      
      case 'chime': {
        duration = 0.5;
        const freq = side === 'left' ? 523 : 659; // C5 vs E5
        generateSample = (i, length, sr) => {
          const progress = i / length;
          const t = i / sr;
          // Bell-like harmonics (inharmonic ratios)
          const h1 = Math.sin(twoPi * freq * t) * 1.0;
          const h2 = Math.sin(twoPi * freq * 2.0 * t) * 0.6;
          const h3 = Math.sin(twoPi * freq * 2.92 * t) * 0.4;
          const h4 = Math.sin(twoPi * freq * 5.4 * t) * 0.25;
          // Soft attack, long decay
          const attack = 1 - Math.exp(-i / (sr * 0.01));
          const decay = Math.exp(-progress * 2);
          return (h1 + h2 + h3 + h4) * attack * decay * 0.35;
        };
        break;
      }
      
      case 'bass': {
        duration = 0.2;
        const freq = side === 'left' ? 82 : 98; // E2 vs G2
        generateSample = (i, length, sr) => {
          const progress = i / length;
          const t = i / sr;
          // Bass with subtle harmonics
          const h1 = Math.sin(twoPi * freq * t) * 1.0;
          const h2 = Math.sin(twoPi * freq * 2 * t) * 0.3;
          const h3 = Math.sin(twoPi * freq * 3 * t) * 0.1;
          // Soft attack, medium decay
          const attack = 1 - Math.exp(-i / (sr * 0.01));
          const decay = Math.exp(-progress * 3);
          return (h1 + h2 + h3) * attack * decay * 0.8;
        };
        break;
      }
      
      case 'marimba': {
        duration = 0.3;
        const freq = side === 'left' ? 392 : 494; // G4 vs B4
        generateSample = (i, length, sr) => {
          const progress = i / length;
          const t = i / sr;
          // Marimba: fundamental + soft harmonics
          const h1 = Math.sin(twoPi * freq * t) * 1.0;
          const h2 = Math.sin(twoPi * freq * 4 * t) * 0.1; // 4th harmonic characteristic
          // Soft attack, medium-fast decay
          const attack = 1 - Math.exp(-i / (sr * 0.008));
          const decay = Math.exp(-progress * 5);
          return (h1 + h2) * attack * decay * 0.7;
        };
        break;
      }
      
      case 'cowbell': {
        duration = 0.15;
        const freq = side === 'left' ? 560 : 620;
        generateSample = (i, length, sr) => {
          const progress = i / length;
          const t = i / sr;
          // Two inharmonic tones for cowbell character
          const h1 = Math.sin(twoPi * freq * t) * 1.0;
          const h2 = Math.sin(twoPi * freq * 1.5 * t) * 0.6;
          // Sharp attack, medium decay
          const attack = 1 - Math.exp(-i / (sr * 0.001));
          const decay = Math.exp(-progress * 8);
          return (h1 + h2) * attack * decay * 0.6;
        };
        break;
      }
      
      case 'clave': {
        duration = 0.08;
        const freq = side === 'left' ? 2500 : 2800;
        generateSample = (i, length, sr) => {
          const progress = i / length;
          const t = i / sr;
          // High pitched, very short, woody sound
          const h1 = Math.sin(twoPi * freq * t) * 1.0;
          const h2 = Math.sin(twoPi * freq * 0.7 * t) * 0.4;
          // Very sharp attack and decay
          const attack = 1 - Math.exp(-i / (sr * 0.0005));
          const decay = Math.exp(-progress * 15);
          return (h1 + h2) * attack * decay * 0.5;
        };
        break;
      }
      
      case 'tambourine': {
        duration = 0.2;
        generateSample = (i, length, sr) => {
          const progress = i / length;
          // Mix of noise (jingles) and subtle tone
          const noise = generateNoise() * 0.8;
          const tone = Math.sin(twoPi * 800 * i / sr) * 0.2;
          // Quick attack, medium decay with slight sustain
          const attack = 1 - Math.exp(-i / (sr * 0.002));
          const decay = Math.exp(-progress * 6);
          return (noise + tone) * attack * decay * 0.5;
        };
        break;
      }
      
      case 'triangle': {
        duration = 0.8;
        const freq = side === 'left' ? 880 : 1047; // A5 vs C6
        generateSample = (i, length, sr) => {
          const progress = i / length;
          const t = i / sr;
          // Pure high tone with subtle beating harmonics
          const h1 = Math.sin(twoPi * freq * t) * 1.0;
          const h2 = Math.sin(twoPi * freq * 2.0 * t) * 0.3;
          const h3 = Math.sin(twoPi * freq * 3.0 * t) * 0.15;
          // Soft attack, very long decay (triangle rings)
          const attack = 1 - Math.exp(-i / (sr * 0.005));
          const decay = Math.exp(-progress * 1.5);
          return (h1 + h2 + h3) * attack * decay * 0.4;
        };
        break;
      }
      
      case 'rim': {
        duration = 0.05;
        const freq = side === 'left' ? 1800 : 2100;
        generateSample = (i, length, sr) => {
          const progress = i / length;
          const t = i / sr;
          // Sharp crack with noise component
          const tone = Math.sin(twoPi * freq * t) * 0.6;
          const noise = generateNoise() * 0.4;
          // Very sharp attack, fast decay
          const attack = 1 - Math.exp(-i / (sr * 0.0003));
          const decay = Math.exp(-progress * 20);
          return (tone + noise) * attack * decay * 0.7;
        };
        break;
      }
      
      case 'click':
      default: {
        duration = 0.03;
        const freq = baseFreq;
        generateSample = (i, length, sr) => {
          const progress = i / length;
          const attackSamples = sr * 0.002;
          let envelope = 1.0;
          if (i < attackSamples) {
            envelope = i / attackSamples;
          } else {
            envelope = Math.max(0, 1 - progress * 1.2);
          }
          return Math.sin(twoPi * freq * i / sr) * envelope;
        };
        break;
      }
    }
    
    const length = Math.floor(sampleRate * duration);
    const stereoBuffer = audioContext!.createBuffer(2, length, sampleRate);
    const leftData = stereoBuffer.getChannelData(0);
    const rightData = stereoBuffer.getChannelData(1);
    
    for (let i = 0; i < length; i++) {
      const sample = generateSample(i, length, sampleRate) * volume;
      
      // Stereo panning: left, center, or right placement
      if (side === 'left') {
        leftData[i] = sample;
        rightData[i] = 0;
      } else if (side === 'right') {
        leftData[i] = 0;
        rightData[i] = sample;
      } else {
        // Center: equal in both channels
        leftData[i] = sample * 0.7;
        rightData[i] = sample * 0.7;
      }
    }
    
    const source = audioContext!.createBufferSource();
    source.buffer = stereoBuffer;
    
    // Route through echo if enabled, otherwise direct to grain (or destination)
    if (echoEnabled) {
      const echoNodes = await getEchoNodes();
      if (echoNodes) {
        // Connect to both dry and wet paths
        source.connect(echoNodes.dryInput);
        source.connect(echoNodes.wetInput);
      } else {
        source.connect(getAudioDestination());
      }
    } else {
      source.connect(getAudioDestination());
    }
    
    source.start(0);
  } catch (e) {
    console.error('Error playing metronome sound:', e);
  }
};

/**
 * Start the pendulum continuous tone oscillator
 * Creates a wave that will be controlled by updatePendulumTone
 */
export const startPendulumTone = async (frequency: number = 440, waveform: PendulumWaveform = 'sine'): Promise<void> => {
  if (!audioContext) await initAudioModule();
  
  // If already running, stop first
  if (pendulumActive) {
    stopPendulumTone();
  }
  
  try {
    if (audioContext && audioContext.state === 'suspended') {
      await audioContext.resume();
    }
    
    // Create oscillator
    pendulumOscillator = audioContext!.createOscillator();
    pendulumOscillator.type = waveform;
    pendulumCurrentWaveform = waveform;
    pendulumOscillator.frequency.value = frequency;
    
    // Create gain node for volume control
    pendulumGainNode = audioContext!.createGain();
    pendulumGainNode.gain.value = 0; // Start silent
    
    // Create stereo panner for left/right positioning
    pendulumPannerNode = audioContext!.createStereoPanner();
    pendulumPannerNode.pan.value = 0; // Start center
    
    // Connect: oscillator -> gain -> panner -> grain (or destination)
    pendulumOscillator.connect(pendulumGainNode);
    pendulumGainNode.connect(pendulumPannerNode);
    pendulumPannerNode.connect(getAudioDestination());
    
    // Start oscillator
    pendulumOscillator.start();
    pendulumActive = true;
  } catch (e) {
    console.error('Error starting pendulum tone:', e);
  }
};

/**
 * Logarithmic interpolation between two frequencies
 * This creates musically correct pitch interpolation (octaves are equal distances)
 * t: 0-1 interpolation factor (0 = leftFreq, 1 = rightFreq)
 */
const logInterpolateFrequency = (leftFreq: number, rightFreq: number, t: number): number => {
  const logLeft = Math.log(leftFreq);
  const logRight = Math.log(rightFreq);
  return Math.exp(logLeft + t * (logRight - logLeft));
};

/**
 * Update pendulum tone volume, panning, and frequency based on pendulum angle
 * angle: The current pendulum angle (0 = 3 o'clock, π/2 = 6 o'clock, π = 9 o'clock)
 * maxVolume: Maximum volume at center position (0-1)
 * leftFreq: Frequency at left position (9 o'clock)
 * rightFreq: Frequency at right position (3 o'clock)
 */
export const updatePendulumTone = (
  angle: number, 
  maxVolume: number = 0.5,
  leftFreq?: number,
  rightFreq?: number
): void => {
  if (!pendulumActive || !pendulumGainNode || !pendulumPannerNode || !pendulumOscillator) return;
  
  // Volume: sin(angle) gives 0 at extremes, 1 at center (π/2)
  const volume = Math.sin(angle) * maxVolume;
  
  // Pan: maps angle to stereo position
  // π (9 o'clock) -> -1 (left), π/2 (6 o'clock) -> 0 (center), 0 (3 o'clock) -> +1 (right)
  const pan = 1 - (2 * angle / Math.PI);
  
  // Clamp values
  pendulumGainNode.gain.value = Math.max(0, Math.min(1, volume));
  pendulumPannerNode.pan.value = Math.max(-1, Math.min(1, pan));
  
  // If dual-frequency mode, interpolate frequency based on position
  if (leftFreq !== undefined && rightFreq !== undefined) {
    // Convert angle to 0-1 range: π (left) -> 0, 0 (right) -> 1
    const t = 1 - (angle / Math.PI);
    const freq = logInterpolateFrequency(leftFreq, rightFreq, t);
    pendulumOscillator.frequency.value = Math.max(20, Math.min(20000, freq));
  }
};

/**
 * Update the pendulum oscillator frequency
 */
export const setPendulumFrequency = (frequency: number): void => {
  if (pendulumOscillator) {
    pendulumOscillator.frequency.value = Math.max(20, Math.min(20000, frequency));
  }
};

/**
 * Update the pendulum oscillator waveform/timbre
 */
export const setPendulumWaveform = (waveform: PendulumWaveform): void => {
  if (pendulumOscillator) {
    pendulumOscillator.type = waveform;
    pendulumCurrentWaveform = waveform;
  }
};

/**
 * Stop the pendulum continuous tone
 */
export const stopPendulumTone = (): void => {
  try {
    if (pendulumOscillator) {
      pendulumOscillator.stop();
      pendulumOscillator.disconnect();
      pendulumOscillator = null;
    }
    if (pendulumGainNode) {
      pendulumGainNode.disconnect();
      pendulumGainNode = null;
    }
    if (pendulumPannerNode) {
      pendulumPannerNode.disconnect();
      pendulumPannerNode = null;
    }
    pendulumActive = false;
  } catch (e) {
    console.error('Error stopping pendulum tone:', e);
  }
};

/**
 * Check if pendulum tone is currently active
 */
export const isPendulumToneActive = (): boolean => {
  return pendulumActive;
};

/**
 * Beep sound (medium sine tone) - supports stereo with different frequencies
 * stereoWidth: 0-100, controls stereo separation (0=mono, 100=wide stereo)
 * stereoPlacement: 0-100, controls pan position (0=left ear, 50=center, 100=right ear)
 * beepLength: duration in seconds (default 0.1)
 */
export const playBeep = async (volume: number = 0.3, stereoWidth: number = 100, stereoPlacement: number = 50, beepLength: number = 0.1): Promise<number> => {
  if (!audioContext) await initAudioModule();
  
  if (!stereoMode) {
    return playSample(800, beepLength, 'sine', 1.0); // FORCE MAXIMUM VOLUME
  }
  
  // Stereo mode: create stereo buffer with different frequencies
  try {
    if (audioContext && audioContext.state === 'suspended') {
      await audioContext.resume();
    }

    const sampleRate = audioContext!.sampleRate;
    const duration = Math.max(0.1, Math.min(10, beepLength));
    const length = Math.floor(sampleRate * duration);
    const stereoBuffer = audioContext!.createBuffer(2, length, sampleRate);
    
    const leftData = stereoBuffer.getChannelData(0);
    const rightData = stereoBuffer.getChannelData(1);
    
    const twoPi = Math.PI * 2;
    const baseFreq = 800;
    const widthFactor = (stereoWidth / 100) * 100; // Max +/- 100Hz variation
    const leftFreq = baseFreq - widthFactor / 2;
    const rightFreq = baseFreq + widthFactor / 2;
    const leftIncrement = twoPi * leftFreq / sampleRate;
    const rightIncrement = twoPi * rightFreq / sampleRate;
    let leftPhase = 0;
    let rightPhase = 0;
    
    // Calculate pan amounts based on stereo placement (0=left, 50=center, 100=right)
    const panAmount = (stereoPlacement / 100) * 2 - 1; // Convert to -1 to 1 range
    const leftPan = Math.max(0, 1 - panAmount); // Left channel volume
    const rightPan = Math.max(0, 1 + panAmount); // Right channel volume
    // Normalize so that center is 0.8 for both (matching previous behavior)
    const normalizer = Math.max(leftPan, rightPan);
    const normalizedLeftPan = (leftPan / normalizer) * 0.8;
    const normalizedRightPan = (rightPan / normalizer) * 0.8;
    
    for (let i = 0; i < length; i++) {
      let envelope = 1.0;
      if (i < sampleRate * 0.01) {
        envelope = i / (sampleRate * 0.01);
      }
      if (i > length - sampleRate * 0.01) {
        envelope = (length - i) / (sampleRate * 0.01);
      }
      
      leftData[i] = Math.sin(leftPhase) * envelope * normalizedLeftPan;
      rightData[i] = Math.sin(rightPhase) * envelope * normalizedRightPan;
      leftPhase += leftIncrement;
      rightPhase += rightIncrement;
    }
    
    const source = audioContext!.createBufferSource();
    const gainNode = audioContext!.createGain();
    
    source.buffer = stereoBuffer;
    gainNode.gain.value = 1.0;
    source.connect(gainNode);
    gainNode.connect(audioContext!.destination);
    
    const audioId = Date.now() + Math.random();
    source.start(0);
    
    source.onended = () => {
      isAudioPlaying = false;
      if (currentAudioId === audioId) {
        currentAudioId = null;
      }
    };
    
    isAudioPlaying = true;
    currentAudioId = audioId;
    
    return audioId;
  } catch (e) {
    console.error('Error playing stereo beep:', e);
    return -1;
  }
};

/**
 * Play a random beep with random note in given octave range
 * octaveRange: 1-4, number of octaves to pick from
 * randomVolume: 0-100, max randomness in volume (0=fixed, 100=full variation)
 * stereoPlacement: 0-100, controls pan position (0=left ear, 50=center, 100=right ear)
 * beepLength: duration in seconds (default 0.1)
 * wideStereo: 0-300+, stereo width multiplier (100=normal, 0=mono, 200+=very wide)
 */
export const playRandomBeep = async (volume: number = 0.3, octaveRange: number = 1, randomVolume: number = 50, stereoPlacement: number = 50, beepLength: number = 0.1, wideStereo: number = 100): Promise<number> => {
  if (!audioContext) await initAudioModule();
  
  if (!stereoMode) {
    // Non-stereo mode: just play random beep with volume variation
    const clamped = Math.max(1, Math.min(4, octaveRange));
    const baseFreq = 130.81;
    const totalSemitones = clamped * 12;
    const randomSemitone = Math.floor(Math.random() * totalSemitones);
    const frequency = baseFreq * Math.pow(2, randomSemitone / 12);
    
    const minVolume = 0.1;
    const maxVolume = 1.0;
    const randomFactor = (randomVolume / 100);
    const actualVolume = minVolume + (maxVolume - minVolume) * Math.random() * randomFactor;
    
    return playSample(frequency, Math.max(0.1, Math.min(10, beepLength)), 'sine', actualVolume);
  }
  
  // Stereo mode: create panned stereo buffer
  try {
    if (audioContext && audioContext.state === 'suspended') {
      await audioContext.resume();
    }

    const clamped = Math.max(1, Math.min(4, octaveRange));
    const baseFreq = 130.81;
    const totalSemitones = clamped * 12;
    const randomSemitone = Math.floor(Math.random() * totalSemitones);
    const frequency = baseFreq * Math.pow(2, randomSemitone / 12);
    
    // Random volume
    const minVolume = 0.1;
    const maxVolume = 1.0;
    const randomFactor = (randomVolume / 100);
    const actualVolume = minVolume + (maxVolume - minVolume) * Math.random() * randomFactor;
    
    const sampleRate = audioContext!.sampleRate;
    const duration = Math.max(0.1, Math.min(10, beepLength));
    const length = Math.floor(sampleRate * duration);
    const stereoBuffer = audioContext!.createBuffer(2, length, sampleRate);
    
    const leftData = stereoBuffer.getChannelData(0);
    const rightData = stereoBuffer.getChannelData(1);
    
    const twoPi = Math.PI * 2;
    const increment = twoPi * frequency / sampleRate;
    let phase = 0;
    
    // Calculate pan amounts based on stereo placement (0=left, 50=center, 100=right)
    const panAmount = ((stereoPlacement / 100) * 2 - 1) * (wideStereo / 100); // Apply wide stereo multiplier
    const leftPan = Math.max(0, 1 - panAmount) * actualVolume; // Left channel volume
    const rightPan = Math.max(0, 1 + panAmount) * actualVolume; // Right channel volume
    // Normalize so overall loudness stays consistent
    const normalizer = Math.max(leftPan, rightPan);
    const normalizedLeftPan = normalizer > 0 ? (leftPan / normalizer) * actualVolume : 0;
    const normalizedRightPan = normalizer > 0 ? (rightPan / normalizer) * actualVolume : 0;
    
    for (let i = 0; i < length; i++) {
      let envelope = 1.0;
      if (i < sampleRate * 0.01) {
        envelope = i / (sampleRate * 0.01);
      }
      if (i > length - sampleRate * 0.01) {
        envelope = (length - i) / (sampleRate * 0.01);
      }
      
      const sample = Math.sin(phase) * envelope;
      leftData[i] = sample * normalizedLeftPan;
      rightData[i] = sample * normalizedRightPan;
      phase += increment;
    }
    
    const source = audioContext!.createBufferSource();
    const gainNode = audioContext!.createGain();
    
    source.buffer = stereoBuffer;
    gainNode.gain.value = 1.0;
    source.connect(gainNode);
    gainNode.connect(audioContext!.destination);
    
    const audioId = Date.now() + Math.random();
    source.start(0);
    
    source.onended = () => {
      isAudioPlaying = false;
      if (currentAudioId === audioId) {
        currentAudioId = null;
      }
    };
    
    isAudioPlaying = true;
    currentAudioId = audioId;
    
    return audioId;
  } catch (e) {
    console.error('Error playing random beep with placement:', e);
    return -1;
  }
};

/**
 * Tone sweep (rising or falling frequency)
 */
export const playToneSweep = (
  startFreq: number,
  endFreq: number,
  duration: number = 0.5,
  volume: number = 0.3
): number => {
  if (!audioContext) initAudioModule();

  const sampleRate = audioContext!.sampleRate;
  const length = Math.floor(sampleRate * duration);
  const buffer = audioContext!.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);

  const twoPi = Math.PI * 2;
  let phase = 0;

  for (let i = 0; i < length; i++) {
    const progress = i / length;
    const frequency = startFreq + (endFreq - startFreq) * progress;
    const increment = twoPi * frequency / sampleRate;

    // Envelope
    let envelope = 1.0;
    if (i < sampleRate * 0.01) {
      envelope = i / (sampleRate * 0.01);
    }
    if (i > length - sampleRate * 0.01) {
      envelope = (length - i) / (sampleRate * 0.01);
    }

    data[i] = Math.sin(phase) * envelope * 0.3 * volume;
    phase += increment;
  }

  const source = audioContext!.createBufferSource();
  const gainNode = audioContext!.createGain();

  source.buffer = buffer;
  gainNode.gain.value = Math.max(0, Math.min(1, volume));
  source.connect(gainNode);
  gainNode.connect(audioContext!.destination);

  const audioId = Date.now() + Math.random();
  source.start(0);

  source.onended = () => {
    isAudioPlaying = false;
    if (currentAudioId === audioId) {
      currentAudioId = null;
    }
  };

  currentAudioId = audioId;
  isAudioPlaying = true;

  return audioId;
};

/**
 * Start a continuous binaural drone at specified frequency
 * Drone loops continuously and can layer with other sounds
 * Creates binaural beat effect by using slightly different frequencies in each ear
 */
export const startDrone = async (frequency: number = 55, volume: number = 0.3, beatFrequency: number = 10): Promise<void> => {
  if (!audioContext) await initAudioModule();
  
  try {
    if (audioContext && audioContext.state === 'suspended') {
      await audioContext.resume();
    }

    // Stop existing drone first
    stopDrone();

    const sampleRate = audioContext!.sampleRate;
    const duration = 2; // 2 second loop for smooth repetition
    const length = Math.floor(sampleRate * duration);
    const stereoBuffer = audioContext!.createBuffer(2, length, sampleRate);
    
    const leftData = stereoBuffer.getChannelData(0);
    const rightData = stereoBuffer.getChannelData(1);

    const twoPi = Math.PI * 2;
    // Binaural: left ear gets base frequency, right ear gets base frequency + beat frequency
    const leftFreq = frequency;
    const rightFreq = frequency + beatFrequency;
    const leftIncrement = twoPi * leftFreq / sampleRate;
    const rightIncrement = twoPi * rightFreq / sampleRate;
    let leftPhase = 0;
    let rightPhase = 0;

    // Generate stereo sine waves without aggressive envelope (for continuous drone)
    for (let i = 0; i < length; i++) {
      leftData[i] = Math.sin(leftPhase) * 0.5; // 0.5 amplitude for drone
      rightData[i] = Math.sin(rightPhase) * 0.5;
      leftPhase += leftIncrement;
      rightPhase += rightIncrement;
    }

    const source = audioContext!.createBufferSource();
    const gainNode = audioContext!.createGain();

    source.buffer = stereoBuffer;
    source.loop = true; // Loop the drone
    gainNode.gain.value = Math.max(0, Math.min(1, volume));
    source.connect(gainNode);
    gainNode.connect(audioContext!.destination);

    source.start(0);

    droneSource = source;
    droneGainNode = gainNode;
  } catch (e) {
    console.error('Error starting drone:', e);
  }
};

/**
 * Stop the continuous drone
 */
export const stopDrone = (): void => {
  if (droneSource) {
    try {
      droneSource.stop();
    } catch (e) {
      // Already stopped
    }
    droneSource = null;
    droneGainNode = null;
  }
};

/**
 * Check if drone is playing
 */
export const isDronePlaying = (): boolean => {
  return droneSource !== null;
};

/**
 * Start a continuous hurdy-gurdy drone at specified frequency
 * Pure seamless constant drone with no beat or modulation
 * Loops continuously and can layer with beep song and drone
 */
export const startTanbura = async (frequency: number = 82, volume: number = 0.3): Promise<void> => {
  if (!audioContext) await initAudioModule();
  
  try {
    if (audioContext && audioContext.state === 'suspended') {
      await audioContext.resume();
    }

    // Stop existing tanbura first
    stopTanbura();

    const sampleRate = audioContext!.sampleRate;
    const duration = 3; // 3 second loop for seamless hurdy-gurdy
    const length = Math.floor(sampleRate * duration);
    const buffer = audioContext!.createBuffer(1, length, sampleRate);
    
    const data = buffer.getChannelData(0);

    const twoPi = Math.PI * 2;
    const increment = twoPi * frequency / sampleRate;
    let phase = 0;

    // Indian string timbre - fundamental + rich harmonics for sitar/veena character
    for (let i = 0; i < length; i++) {
      // Fundamental
      let sample = Math.sin(phase) * 0.6;
      
      // Add harmonics for Indian string richness
      sample += Math.sin(phase * 2) * 0.25; // 2nd harmonic
      sample += Math.sin(phase * 3) * 0.15; // 3rd harmonic
      sample += Math.sin(phase * 4) * 0.1;  // 4th harmonic
      sample += Math.sin(phase * 5) * 0.08; // 5th harmonic (sharp, characteristic of Indian strings)
      
      // Slight phase variation between harmonics for warmth
      const warmth = Math.sin(phase * 0.7) * 0.05;
      sample += warmth;
      
      data[i] = sample * 0.5; // Normalize
      phase += increment;
    }

    const source = audioContext!.createBufferSource();
    const gainNode = audioContext!.createGain();

    source.buffer = buffer;
    source.loop = true; // Loop the drone
    gainNode.gain.value = Math.max(0, Math.min(1, volume));
    source.connect(gainNode);
    gainNode.connect(audioContext!.destination);

    source.start(0);

    tanburaSource = source;
    tanburaGainNode = gainNode;
  } catch (e) {
    console.error('Error starting hurdy-gurdy drone:', e);
  }
};

/**
 * Stop the continuous Tanbura
 */
export const stopTanbura = (): void => {
  if (tanburaSource) {
    try {
      tanburaSource.stop();
    } catch (e) {
      // Already stopped
    }
    tanburaSource = null;
    tanburaGainNode = null;
  }
};

/**
 * Check if Tanbura is playing
 */
export const isTanburaPlaying = (): boolean => {
  return tanburaSource !== null;
};

/**
 * Pause Tanbura (mute it)
 */
export const pauseTanbura = (): void => {
  if (tanburaGainNode) {
    tanburaGainNode.gain.value = 0;
  }
};

/**
 * Resume Tanbura (restore volume)
 */
export const resumeTanbura = (volume: number = 0.3): void => {
  if (tanburaGainNode) {
    tanburaGainNode.gain.value = Math.max(0, Math.min(1, volume));
  }
};

/**
 * Play a morse code-style sound (on-off pattern) - responds to octave range
 */
export const playMorse = async (volume: number = 0.3, duration: number = 0.1, octaveRange: number = 1): Promise<number> => {
  if (!audioContext) await initAudioModule();
  const clamped = Math.max(1, Math.min(4, octaveRange));
  const baseFreq = 130.81;
  const totalSemitones = clamped * 12;
  const randomSemitone = Math.floor(Math.random() * totalSemitones);
  const frequency = baseFreq * Math.pow(2, randomSemitone / 12);
  
  const pattern = [0.05, 0.05, 0.05, 0.05]; // dit dit dit dah
  for (const d of pattern) {
    await playSample(frequency, d, 'sine', volume);
    await new Promise(r => setTimeout(r, d * 500));
  }
  return 0;
};

/**
 * Play pulsing tones - rapid on-off pulses - responds to octave range
 */
export const playPulsingTone = async (volume: number = 0.3, duration: number = 0.1, octaveRange: number = 1): Promise<number> => {
  if (!audioContext) await initAudioModule();
  const clamped = Math.max(1, Math.min(4, octaveRange));
  const baseFreq = 130.81;
  const totalSemitones = clamped * 12;
  const randomSemitone = Math.floor(Math.random() * totalSemitones);
  const frequency = baseFreq * Math.pow(2, randomSemitone / 12);
  
  for (let i = 0; i < 3; i++) {
    await playSample(frequency, 0.05, 'sine', volume);
    await new Promise(r => setTimeout(r, 50));
  }
  return 0;
};

/**
 * Play chirp - frequency sweep from low to high - responds to octave range
 */
export const playChirp = (volume: number = 0.3, octaveRange: number = 1): number => {
  const clamped = Math.max(1, Math.min(4, octaveRange));
  const baseFreq = 130.81;
  const totalSemitones = clamped * 12;
  const startSemitone = Math.floor(Math.random() * totalSemitones);
  const endSemitone = Math.min(totalSemitones - 1, startSemitone + 12);
  const startFreq = baseFreq * Math.pow(2, startSemitone / 12);
  const endFreq = baseFreq * Math.pow(2, endSemitone / 12);
  return playToneSweep(startFreq, endFreq, 0.15, volume);
};

/**
 * Play white noise/static - processor-friendly cached loop
 */
export const playStatic = async (volume: number = 0.3, duration: number = 0.1): Promise<number> => {
  if (!audioContext) await initAudioModule();
  try {
    const sampleRate = audioContext!.sampleRate;
    const length = Math.floor(sampleRate * duration);
    const buffer = audioContext!.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    
    // Generate white noise
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.3; // Random between -0.3 and 0.3
    }
    
    const source = audioContext!.createBufferSource();
    const gainNode = audioContext!.createGain();
    source.buffer = buffer;
    gainNode.gain.value = Math.max(0, Math.min(1, volume));
    source.connect(gainNode);
    gainNode.connect(audioContext!.destination);
    source.start(0);
    return 0;
  } catch (e) {
    console.error('Error playing static:', e);
    return 0;
  }
};

/**
 * Play very short static burst - like a pop - responds to all audio sliders
 */
export const playShortStatic = async (volume: number = 0.3, stereoPlacement: number = 50, octaveRange: number = 1): Promise<number> => {
  if (!audioContext) await initAudioModule();
  try {
    const sampleRate = audioContext!.sampleRate;
    const duration = 0.02; // 20ms - very short
    const length = Math.floor(sampleRate * duration);
    const stereoBuffer = audioContext!.createBuffer(2, length, sampleRate);
    
    const leftData = stereoBuffer.getChannelData(0);
    const rightData = stereoBuffer.getChannelData(1);
    
    // Generate white noise with envelope and octave-based filtering
    const clamped = Math.max(1, Math.min(4, octaveRange));
    const filterFactor = clamped / 4; // Higher octaves = brighter sound
    
    for (let i = 0; i < length; i++) {
      const envelope = (length - i) / length; // Fade out
      const noise = (Math.random() * 2 - 1) * 0.3 * envelope * filterFactor;
      leftData[i] = noise;
      rightData[i] = noise;
    }
    
    // Apply stereo panning
    const panAmount = (stereoPlacement / 100) * 2 - 1; // Convert to -1 to 1 range
    const leftPan = Math.max(0, 1 - panAmount) * volume;
    const rightPan = Math.max(0, 1 + panAmount) * volume;
    const normalizer = Math.max(leftPan, rightPan);
    const normalizedLeftPan = normalizer > 0 ? (leftPan / normalizer) * volume : 0;
    const normalizedRightPan = normalizer > 0 ? (rightPan / normalizer) * volume : 0;
    
    for (let i = 0; i < length; i++) {
      leftData[i] *= normalizedLeftPan;
      rightData[i] *= normalizedRightPan;
    }
    
    const source = audioContext!.createBufferSource();
    const gainNode = audioContext!.createGain();
    source.buffer = stereoBuffer;
    gainNode.gain.value = Math.max(0, Math.min(1, volume));
    source.connect(gainNode);
    gainNode.connect(audioContext!.destination);
    source.start(0);
    return 0;
  } catch (e) {
    console.error('Error playing short static:', e);
    return 0;
  }
};

/**
 * Play snare drum - white noise with attack - responds to all audio sliders
 */
export const playSnare = async (volume: number = 0.3, duration: number = 0.15, stereoPlacement: number = 50, octaveRange: number = 1): Promise<number> => {
  if (!audioContext) await initAudioModule();
  try {
    const sampleRate = audioContext!.sampleRate;
    const length = Math.floor(sampleRate * duration);
    const stereoBuffer = audioContext!.createBuffer(2, length, sampleRate);
    
    const leftData = stereoBuffer.getChannelData(0);
    const rightData = stereoBuffer.getChannelData(1);
    
    // Octave range affects pitch of snare (higher = higher pitched snare)
    const clamped = Math.max(1, Math.min(4, octaveRange));
    const baseFreq = 130.81 * Math.pow(2, (clamped - 1) * 0.5); // Scale frequency with octave
    
    // Snare: white noise body + pitched decay
    for (let i = 0; i < length; i++) {
      const progress = i / length;
      // Noise component
      const noise = (Math.random() * 2 - 1);
      // Pitch component - sine wave that decays, scaled by octave
      const pitch = Math.sin(i / sampleRate * 2 * Math.PI * baseFreq) * Math.exp(-progress * 5);
      // Combine and envelope
      const envelope = Math.pow(1 - progress, 2); // Quadratic decay
      const sample = (noise * 0.5 + pitch * 0.3) * envelope * 0.4;
      
      leftData[i] = sample;
      rightData[i] = sample;
    }
    
    // Apply stereo panning
    const panAmount = (stereoPlacement / 100) * 2 - 1;
    const leftPan = Math.max(0, 1 - panAmount) * volume;
    const rightPan = Math.max(0, 1 + panAmount) * volume;
    const normalizer = Math.max(leftPan, rightPan);
    const normalizedLeftPan = normalizer > 0 ? (leftPan / normalizer) * volume : 0;
    const normalizedRightPan = normalizer > 0 ? (rightPan / normalizer) * volume : 0;
    
    for (let i = 0; i < length; i++) {
      leftData[i] *= normalizedLeftPan;
      rightData[i] *= normalizedRightPan;
    }
    
    const source = audioContext!.createBufferSource();
    const gainNode = audioContext!.createGain();
    source.buffer = stereoBuffer;
    gainNode.gain.value = Math.max(0, Math.min(1, volume));
    source.connect(gainNode);
    gainNode.connect(audioContext!.destination);
    source.start(0);
    return 0;
  } catch (e) {
    console.error('Error playing snare:', e);
    return 0;
  }
};

/**
 * Play binaural beats - different frequency in each ear - responds to octave range
 */
export const playBinauralBeats = async (volume: number = 0.3, duration: number = 0.1, octaveRange: number = 1): Promise<number> => {
  if (!audioContext) await initAudioModule();
  try {
    const clamped = Math.max(1, Math.min(4, octaveRange));
    const baseFreq = 130.81;
    const totalSemitones = clamped * 12;
    const randomSemitone = Math.floor(Math.random() * totalSemitones);
    const baseFrequency = baseFreq * Math.pow(2, randomSemitone / 12);
    
    const sampleRate = audioContext!.sampleRate;
    const length = Math.floor(sampleRate * duration);
    const stereoBuffer = audioContext!.createBuffer(2, length, sampleRate);
    const leftData = stereoBuffer.getChannelData(0);
    const rightData = stereoBuffer.getChannelData(1);
    
    const twoPi = Math.PI * 2;
    const freq1 = baseFrequency;
    const freq2 = baseFrequency + 8; // 8Hz beat
    const inc1 = twoPi * freq1 / sampleRate;
    const inc2 = twoPi * freq2 / sampleRate;
    let phase1 = 0, phase2 = 0;
    
    for (let i = 0; i < length; i++) {
      leftData[i] = Math.sin(phase1) * 0.8;
      rightData[i] = Math.sin(phase2) * 0.8;
      phase1 += inc1;
      phase2 += inc2;
    }
    
    const source = audioContext!.createBufferSource();
    const gainNode = audioContext!.createGain();
    source.buffer = stereoBuffer;
    gainNode.gain.value = Math.max(0, Math.min(1, volume));
    source.connect(gainNode);
    gainNode.connect(audioContext!.destination);
    source.start(0);
    return 0;
  } catch (e) {
    console.error('Error playing binaural beats:', e);
    return 0;
  }
};

/**
 * Play EDM quality bass - rich, loud, deep bass with harmonics
 */
export const playEDMBass = async (volume: number = 0.3, duration: number = 0.15): Promise<number> => {
  if (!audioContext) await initAudioModule();
  try {
    const sampleRate = audioContext!.sampleRate;
    const length = Math.floor(sampleRate * duration);
    const buffer = audioContext!.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    
    // Deep bass frequency - around 55-60Hz for that EDM sub-bass
    const baseFreq = 55 + Math.random() * 10;
    const twoPi = Math.PI * 2;
    const increment = twoPi * baseFreq / sampleRate;
    let phase = 0;
    
    for (let i = 0; i < length; i++) {
      let timeRatio = i / length;
      
      // ADSR envelope - quick attack for punch, sustain for body, smooth release
      let envelope = 1.0;
      if (timeRatio < 0.08) {
        envelope = timeRatio / 0.08; // Quick attack
      } else if (timeRatio < 0.85) {
        envelope = 1.0 - (timeRatio - 0.08) * 0.15; // Very slight sustain decay
      } else {
        envelope = Math.max(0, 1.0 - (timeRatio - 0.85) / 0.15); // Smooth release
      }
      
      // Rich harmonics for EDM bass warmth
      let sample = Math.sin(phase) * 0.7; // Fundamental 70%
      sample += Math.sin(phase * 2) * 0.25 * 0.3; // 2nd harmonic (adds body)
      sample += Math.sin(phase * 3) * 0.15 * 0.2; // 3rd harmonic (adds character)
      
      // Subtle distortion for aggressive edge
      sample = Math.tanh(sample * 1.2);
      
      data[i] = sample * envelope * 0.8; // Loud amplitude for bass
      phase += increment;
    }
    
    const source = audioContext!.createBufferSource();
    const gainNode = audioContext!.createGain();
    source.buffer = buffer;
    gainNode.gain.value = Math.max(0, Math.min(1, volume * 1.1)); // Extra loud for bass
    source.connect(gainNode);
    gainNode.connect(audioContext!.destination);
    source.start(0);
    return 0;
  } catch (e) {
    console.error('Error playing EDM bass:', e);
    return 0;
  }
};

/**
 * Play kalimba (thumb piano) - bright plucked tones with quick decay
 */
export const playKalimba = async (volume: number = 0.3, duration: number = 0.2, octaveRange: number = 1): Promise<number> => {
  if (!audioContext) await initAudioModule();
  try {
    const clamped = Math.max(1, Math.min(4, octaveRange));
    const baseFreq = 261.63; // C note, brighter range for kalimba
    const totalSemitones = clamped * 12;
    const randomSemitone = Math.floor(Math.random() * totalSemitones);
    const frequency = baseFreq * Math.pow(2, randomSemitone / 12);
    
    const sampleRate = audioContext!.sampleRate;
    const length = Math.floor(sampleRate * duration);
    const buffer = audioContext!.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    
    const twoPi = Math.PI * 2;
    const increment = twoPi * frequency / sampleRate;
    let phase = 0;
    
    for (let i = 0; i < length; i++) {
      let timeRatio = i / length;
      
      // Kalimba pluck envelope - fast attack, quick decay
      let envelope = 1.0;
      if (timeRatio < 0.02) {
        envelope = timeRatio / 0.02; // Very quick attack (pluck)
      } else {
        envelope = Math.exp(-timeRatio * 8); // Exponential decay (metallic resonance)
      }
      
      // Bright harmonics for kalimba character
      let sample = Math.sin(phase) * 0.6; // Fundamental
      sample += Math.sin(phase * 2) * 0.3; // 2nd harmonic (brightness)
      sample += Math.sin(phase * 3) * 0.15; // 3rd harmonic (shimmer)
      sample += Math.sin(phase * 4) * 0.08; // 4th harmonic (bell-like tone)
      
      // Add subtle triangle wave for plucked character
      const triangle = Math.abs((phase % twoPi) / twoPi * 2 - 1) * 2 - 1;
      sample = sample * 0.8 + triangle * 0.1;
      
      data[i] = sample * envelope * 0.6;
      phase += increment;
    }
    
    const source = audioContext!.createBufferSource();
    const gainNode = audioContext!.createGain();
    source.buffer = buffer;
    gainNode.gain.value = Math.max(0, Math.min(1, volume));
    source.connect(gainNode);
    gainNode.connect(audioContext!.destination);
    source.start(0);
    return 0;
  } catch (e) {
    console.error('Error playing kalimba:', e);
    return 0;
  }
};
