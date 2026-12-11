/**
 * Continuous Binaural Morse sound synthesis with dynamic volume modulation
 * Generates different sound types: Morse (random tones), Click (high freq sharp), Beep (med freq steady)
 */

let audioContext: AudioContext | null = null;
let oscillators: OscillatorNode[] = [];
let gainNodes: GainNode[] = [];
let masterGain: GainNode | null = null;
let volumeModulator: OscillatorNode | null = null;

export const startContinuousBinauralAudio = (
  volume: number = 0.3,
  soundDuration: number = 0.08,
  soundGeneration: number = 2,
  morseClumping: number = 30,
  soundTypes: { morse: boolean; click: boolean; beep: boolean } = { morse: true, click: false, beep: false }
) => {
  try {
    // Create or get audio context
    if (!audioContext) {
      audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
    }

    // Stop any existing audio
    stopContinuousBinauralAudio();

    // Create master gain node
    masterGain = audioContext.createGain();
    masterGain.gain.value = 0;
    masterGain.connect(audioContext.destination);

    // Create volume modulator (0.5 Hz sine wave for smooth volume pulsing)
    volumeModulator = audioContext.createOscillator();
    const modulatorGain = audioContext.createGain();
    
    volumeModulator.frequency.value = 0.5; // 0.5 Hz = slow pulsing
    modulatorGain.gain.value = volume * 0.5; // Modulate from 0 to volume
    
    volumeModulator.connect(modulatorGain);
    modulatorGain.connect(masterGain.gain);

    // Start the modulator
    volumeModulator.start();

    // Determine frequency ranges based on sound type
    let baseFreq = 200;
    let frequency = baseFreq;
    let biauralOffset = 4;

    if (soundTypes.click) {
      // Click: High frequency (sharp, bright sound around 1200Hz)
      baseFreq = 1200;
      frequency = baseFreq;
      biauralOffset = 8; // Wider binaural beat for clicks
    } else if (soundTypes.beep) {
      // Beep: Medium frequency (steady tone around 400Hz)
      baseFreq = 400;
      frequency = baseFreq;
      biauralOffset = 4;
    } else if (soundTypes.morse) {
      // Morse: Random frequency across 2.5 octave range (200-800Hz)
      const semitones = Math.floor(Math.random() * 31);
      frequency = baseFreq * Math.pow(2, semitones / 12);
      biauralOffset = 4;
    }

    // Create two oscillators for binaural effect
    const osc1 = audioContext.createOscillator();
    const osc2 = audioContext.createOscillator();

    osc1.frequency.value = frequency;
    osc2.frequency.value = frequency + biauralOffset; // Binaural beat

    // Create individual gain nodes for each oscillator
    const gain1 = audioContext.createGain();
    const gain2 = audioContext.createGain();

    gain1.gain.value = 0.5;
    gain2.gain.value = 0.5;

    // Choose which modulation pattern to apply
    const activeOscillators = [osc1, osc2, volumeModulator];
    const activeGains = [gain1, gain2, masterGain, modulatorGain];

    if (soundTypes.morse) {
      // Morse: Random morse code pattern with variable spacing
      const duration = 3600; // 1 hour
      const morsePattern = generateRandomMorsePattern(duration, soundDuration, soundGeneration, morseClumping);
      applyMorseModulation(gain1, gain2, audioContext.currentTime, morsePattern);
    } else if (soundTypes.click) {
      // Click: Very short, sharp pulses (crisp pecussive sound)
      applyClickModulation(gain1, gain2, audioContext.currentTime, soundDuration, soundGeneration);
    } else if (soundTypes.beep) {
      // Beep: Steady, longer tones with regular spacing
      applyBeepModulation(gain1, gain2, audioContext.currentTime, soundDuration, soundGeneration);
    }

    // Connect oscillators through gains to master
    osc1.connect(gain1);
    osc2.connect(gain2);
    gain1.connect(masterGain);
    gain2.connect(masterGain);

    // Start oscillators
    osc1.start();
    osc2.start();

    // Store references for cleanup
    oscillators = activeOscillators;
    gainNodes = activeGains;

  } catch (error) {
    console.error("Failed to start continuous binaural audio:", error);
  }
};

export const stopContinuousBinauralAudio = () => {
  try {
    // Stop all oscillators
    oscillators.forEach((osc) => {
      try {
        osc.stop();
      } catch (e) {
        // Already stopped
      }
    });
    oscillators = [];

    // Disconnect and cleanup gain nodes
    gainNodes.forEach((gain) => {
      try {
        gain.disconnect();
      } catch (e) {
        // Already disconnected
      }
    });
    gainNodes = [];

    if (masterGain) {
      masterGain.disconnect();
      masterGain = null;
    }

    volumeModulator = null;

  } catch (error) {
    console.error("Failed to stop continuous binaural audio:", error);
  }
};

function generateRandomMorsePattern(
  duration: number,
  soundDuration: number = 0.08,
  soundGeneration: number = 2,
  morseClumping: number = 30
): Array<{ on: boolean; time: number }> {
  const pattern: Array<{ on: boolean; time: number }> = [];
  let currentTime = 0;
  const ditLength = soundDuration; // dit length based on soundDuration parameter

  // Clumping affects spacing: 0 = maximum spacing, 100 = minimum spacing
  // Convert clumping to spacing multiplier (higher clumping = less spacing)
  const spacingMultiplier = 1 + (100 - morseClumping) * 0.05; // 0.5x to 5.5x spacing

  while (currentTime < duration) {
    const choice = Math.random();

    if (choice < 0.3) {
      // Dit
      pattern.push({ on: true, time: currentTime });
      currentTime += ditLength;
      pattern.push({ on: false, time: currentTime });
      currentTime += ditLength * spacingMultiplier;
    } else if (choice < 0.65) {
      // Dah
      pattern.push({ on: true, time: currentTime });
      currentTime += ditLength * 3;
      pattern.push({ on: false, time: currentTime });
      currentTime += ditLength * spacingMultiplier;
    } else {
      // Space
      currentTime += ditLength * 4 * spacingMultiplier;
    }

    // Regenerate pattern based on soundGeneration
    if (currentTime > soundGeneration) break;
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
      gain1.gain.setValueAtTime(0.05, startTime + event.time);
      gain2.gain.setValueAtTime(0.05, startTime + event.time);
    }
  });
}

function applyClickModulation(
  gain1: GainNode,
  gain2: GainNode,
  startTime: number,
  soundDuration: number,
  soundGeneration: number
) {
  // Click: Very short, sharp bursts with cycle time controlled by soundGeneration
  let currentTime = 0;
  const clickDuration = soundGeneration * 0.25; // Click takes 25% of cycle
  const pauseDuration = soundGeneration * 0.75; // Pause takes 75% of cycle
  
  while (currentTime < 3600) {
    gain1.gain.setValueAtTime(1, startTime + currentTime);
    gain2.gain.setValueAtTime(1, startTime + currentTime);
    
    currentTime += clickDuration;
    
    gain1.gain.setValueAtTime(0.05, startTime + currentTime);
    gain2.gain.setValueAtTime(0.05, startTime + currentTime);
    
    currentTime += pauseDuration;
  }
}

function applyBeepModulation(
  gain1: GainNode,
  gain2: GainNode,
  startTime: number,
  soundDuration: number,
  soundGeneration: number
) {
  // Beep: Longer tones with cycle time controlled by soundGeneration
  let currentTime = 0;
  const beepDuration = soundGeneration * 0.4; // Beep takes 40% of cycle
  const pauseDuration = soundGeneration * 0.6; // Pause takes 60% of cycle
  
  while (currentTime < 3600) {
    gain1.gain.setValueAtTime(1, startTime + currentTime);
    gain2.gain.setValueAtTime(1, startTime + currentTime);
    
    currentTime += beepDuration;
    
    gain1.gain.setValueAtTime(0.05, startTime + currentTime);
    gain2.gain.setValueAtTime(0.05, startTime + currentTime);
    
    currentTime += pauseDuration;
  }
}
