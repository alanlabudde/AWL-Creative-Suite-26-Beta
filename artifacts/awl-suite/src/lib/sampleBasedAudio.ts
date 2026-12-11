/**
 * Sample-based audio using pre-recorded patterns played at different pitches
 * Works like a MIDI sampler - one sample, different playback rates for different notes
 */

let audioContext: AudioContext | null = null;
let sourceNode: AudioBufferSourceNode | null = null;
let masterGain: GainNode | null = null;
let panner: StereoPannerNode | null = null;
let bufferCache = new Map<string, AudioBuffer>();

// Generate a Morse code pattern sample (binaural)
function generateMorseSample(): AudioBuffer {
  if (!audioContext) {
    throw new Error("AudioContext must be initialized before generating samples");
  }
  
  const sampleRate = audioContext.sampleRate;
  const duration = 0.3;
  const buffer = audioContext.createBuffer(2, Math.floor(sampleRate * duration), sampleRate);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);
  
  let t = 0;
  let morseIndex = 0;
  const morsePattern = [1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 1]; // dit-dah pattern
  const ditLength = 0.05;
  
  for (let i = 0; i < buffer.length; i++) {
    const freq = 200;
    const biauralFreq = 204; // 4Hz binaural beat
    
    const isOn = morsePattern[morseIndex % morsePattern.length] === 1;
    
    if (isOn) {
      const val1 = Math.sin((i / sampleRate) * freq * Math.PI * 2) * 0.3;
      const val2 = Math.sin((i / sampleRate) * biauralFreq * Math.PI * 2) * 0.3;
      left[i] = val1;
      right[i] = val2;
    }
    
    t += 1 / sampleRate;
    if (t > ditLength) {
      t = 0;
      morseIndex++;
    }
  }
  
  return buffer;
}

// Generate a Click pattern sample (binaural)
function generateClickSample(): AudioBuffer {
  if (!audioContext) throw new Error("AudioContext must be initialized before generating samples");
  
  const sampleRate = audioContext.sampleRate;
  const duration = 0.3;
  const buffer = audioContext.createBuffer(2, Math.floor(sampleRate * duration), sampleRate);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);
  
  const clickDuration = 0.05;
  const clickSpacing = 0.15;
  let clickTime = 0;
  
  for (let i = 0; i < buffer.length; i++) {
    const t = (i / sampleRate) % clickSpacing;
    const inClick = t < clickDuration;
    
    if (inClick) {
      const freq = 1200;
      const biauralFreq = 1208;
      const val1 = Math.sin((i / sampleRate) * freq * Math.PI * 2) * 0.3;
      const val2 = Math.sin((i / sampleRate) * biauralFreq * Math.PI * 2) * 0.3;
      left[i] = val1;
      right[i] = val2;
    }
  }
  
  return buffer;
}

// Generate a Beep pattern sample (binaural)
function generateBeepSample(): AudioBuffer {
  if (!audioContext) throw new Error("AudioContext must be initialized before generating samples");
  
  const sampleRate = audioContext.sampleRate;
  const duration = 0.3;
  const buffer = audioContext.createBuffer(2, Math.floor(sampleRate * duration), sampleRate);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);
  
  const beepDuration = 0.2;
  const beepSpacing = 0.35;
  
  for (let i = 0; i < buffer.length; i++) {
    const t = (i / sampleRate) % beepSpacing;
    const inBeep = t < beepDuration;
    
    if (inBeep) {
      const freq = 400;
      const biauralFreq = 404;
      const val1 = Math.sin((i / sampleRate) * freq * Math.PI * 2) * 0.3;
      const val2 = Math.sin((i / sampleRate) * biauralFreq * Math.PI * 2) * 0.3;
      left[i] = val1;
      right[i] = val2;
    }
  }
  
  return buffer;
}

// Generate a Static pattern sample (binaural)
function generateStaticSample(): AudioBuffer {
  if (!audioContext) throw new Error("AudioContext must be initialized before generating samples");
  
  const sampleRate = audioContext.sampleRate;
  const duration = 0.3;
  const buffer = audioContext.createBuffer(2, Math.floor(sampleRate * duration), sampleRate);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);
  
  const freq = 300;
  const biauralFreq = 305;
  
  for (let i = 0; i < buffer.length; i++) {
    const noise = (Math.random() - 0.5) * 0.4;
    const val1 = (Math.sin((i / sampleRate) * freq * Math.PI * 2) * 0.2) + noise;
    const val2 = (Math.sin((i / sampleRate) * biauralFreq * Math.PI * 2) * 0.2) + noise;
    left[i] = val1;
    right[i] = val2;
  }
  
  return buffer;
}

function getSample(type: string): AudioBuffer {
  if (bufferCache.has(type)) {
    return bufferCache.get(type)!;
  }
  
  let buffer: AudioBuffer;
  switch (type) {
    case 'morse':
      buffer = generateMorseSample();
      break;
    case 'click':
      buffer = generateClickSample();
      break;
    case 'beep':
      buffer = generateBeepSample();
      break;
    case 'static':
      buffer = generateStaticSample();
      break;
    default:
      buffer = generateMorseSample();
  }
  
  bufferCache.set(type, buffer);
  return buffer;
}

// Calculate playback rate to pitch shift sample
function frequencyToPlaybackRate(targetFrequency: number, baseFrequency: number = 220): number {
  return targetFrequency / baseFrequency;
}

export interface AudioConfig {
  volume: number;
  frequency: number;
  stereoPan: number;
  sampleType: 'morse' | 'click' | 'beep' | 'static';
}

export const startSampleBasedAudio = (config: AudioConfig) => {
  try {
    // Initialize audio context first, before anything else
    if (!audioContext) {
      audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
    }

    // Resume audio context if suspended (required for iOS/Safari)
    if (audioContext.state === 'suspended') {
      audioContext.resume();
    }

    stopSampleBasedAudio();

    // Create master gain
    masterGain = audioContext.createGain();
    masterGain.gain.value = config.volume;
    masterGain.connect(audioContext.destination);

    // Create panner
    panner = audioContext.createStereoPanner();
    panner.pan.value = config.stereoPan;
    panner.connect(masterGain);

    // NOW get sample - audioContext is guaranteed to exist
    const buffer = getSample(config.sampleType);

    // Create source
    sourceNode = audioContext.createBufferSource();
    sourceNode.buffer = buffer;
    sourceNode.loop = true;
    sourceNode.playbackRate.value = frequencyToPlaybackRate(config.frequency);

    sourceNode.connect(panner);
    sourceNode.start();
  } catch (error) {
    console.error("Audio error:", error);
  }
};

export const updateAudioConfig = (config: Partial<AudioConfig>) => {
  if (!audioContext) return;

  if (config.volume !== undefined && masterGain) {
    masterGain.gain.value = config.volume;
  }

  if (config.stereoPan !== undefined && panner) {
    panner.pan.value = config.stereoPan;
  }

  if (config.frequency !== undefined && sourceNode) {
    sourceNode.playbackRate.value = frequencyToPlaybackRate(config.frequency);
  }
};

export const stopSampleBasedAudio = () => {
  try {
    if (sourceNode) {
      try {
        sourceNode.stop();
      } catch (e) {
        // Already stopped
      }
      sourceNode = null;
    }

    if (panner) {
      try {
        panner.disconnect();
      } catch (e) {}
      panner = null;
    }

    if (masterGain) {
      try {
        masterGain.disconnect();
      } catch (e) {}
      masterGain = null;
    }
  } catch (error) {
    console.error("Failed to stop sample-based audio:", error);
  }
};
