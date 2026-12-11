/**
 * Binaural Morse sound synthesis
 * Generates random binaural tones across a 2.5 octave range
 */

export const playBinauralMorseSound = (durationMs: number, volume: number = 0.2) => {
  try {
    const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
    
    // 2.5 octaves = 30 semitones
    // Base frequency around 200 Hz, ranging up 2.5 octaves
    const baseFreq = 200;
    const semitones = Math.floor(Math.random() * 31); // 0-30 semitones
    const frequency = baseFreq * Math.pow(2, semitones / 12);
    
    // Create oscillators for binaural effect (slightly different frequencies in each channel)
    const osc1 = audioContext.createOscillator();
    const osc2 = audioContext.createOscillator();
    
    // Binaural beat: left ear gets base frequency, right ear gets base + 4Hz for binaural effect
    osc1.frequency.value = frequency;
    osc2.frequency.value = frequency + 4; // 4Hz binaural beat
    
    // Create stereo splitter
    const splitter = audioContext.createChannelSplitter(2);
    const merger = audioContext.createChannelMerger(2);
    
    // Create gain nodes for envelope
    const gainEnv1 = audioContext.createGain();
    const gainEnv2 = audioContext.createGain();
    const masterGain = audioContext.createGain();
    
    // Initial attack
    gainEnv1.gain.setValueAtTime(0, audioContext.currentTime);
    gainEnv2.gain.setValueAtTime(0, audioContext.currentTime);
    
    const duration = durationMs / 1000;
    const attackTime = Math.min(0.05, duration * 0.2);
    const releaseTime = Math.min(0.1, duration * 0.3);
    
    // ADSR envelope
    gainEnv1.gain.linearRampToValueAtTime(1, audioContext.currentTime + attackTime);
    gainEnv1.gain.linearRampToValueAtTime(0, audioContext.currentTime + duration - releaseTime);
    
    gainEnv2.gain.linearRampToValueAtTime(1, audioContext.currentTime + attackTime);
    gainEnv2.gain.linearRampToValueAtTime(0, audioContext.currentTime + duration - releaseTime);
    
    // Set master gain based on volume parameter
    masterGain.gain.value = volume;
    
    // Morse code pattern - random pattern
    const morsePattern = generateRandomMorsePattern(duration);
    applyMorseModulation(gainEnv1, gainEnv2, audioContext.currentTime, morsePattern);
    
    // Wire it up: oscillators -> gain envs -> merger -> master gain -> destination
    osc1.connect(gainEnv1);
    osc2.connect(gainEnv2);
    
    gainEnv1.connect(merger, 0, 0); // Left channel
    gainEnv2.connect(merger, 0, 1); // Right channel
    
    merger.connect(masterGain);
    masterGain.connect(audioContext.destination);
    
    // Start oscillators
    osc1.start(audioContext.currentTime);
    osc2.start(audioContext.currentTime);
    
    // Stop after duration
    osc1.stop(audioContext.currentTime + duration);
    osc2.stop(audioContext.currentTime + duration);
  } catch (error) {
    console.error("Failed to play binaural morse sound:", error);
  }
};

function generateRandomMorsePattern(duration: number): Array<{ on: boolean; time: number }> {
  const pattern: Array<{ on: boolean; time: number }> = [];
  let currentTime = 0;
  const ditLength = 0.05; // 50ms dit
  
  while (currentTime < duration) {
    // Random pattern: dot (dit), dash (dah), or space
    const choice = Math.random();
    
    if (choice < 0.4) {
      // Dit (short)
      pattern.push({ on: true, time: currentTime });
      currentTime += ditLength;
      pattern.push({ on: false, time: currentTime });
      currentTime += ditLength; // Gap between symbols
    } else if (choice < 0.75) {
      // Dah (long - 3x dit)
      pattern.push({ on: true, time: currentTime });
      currentTime += ditLength * 3;
      pattern.push({ on: false, time: currentTime });
      currentTime += ditLength;
    } else {
      // Word space (longer gap)
      currentTime += ditLength * 4;
    }
  }
  
  return pattern;
}

function applyMorseModulation(
  gain1: GainNode,
  gain2: GainNode,
  startTime: number,
  pattern: Array<{ on: boolean; time: number }>
) {
  pattern.forEach((event) => {
    if (event.on) {
      gain1.gain.setValueAtTime(1, startTime + event.time);
      gain2.gain.setValueAtTime(1, startTime + event.time);
    } else {
      gain1.gain.setValueAtTime(0.1, startTime + event.time);
      gain2.gain.setValueAtTime(0.1, startTime + event.time);
    }
  });
}
