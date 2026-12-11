/**
 * Simple, lightweight audio system for fast musical notes and continuous drone
 * Generates random notes within 2 octaves with optional binaural drone background
 */

let audioContext: AudioContext | null = null;
let playbackInterval: number | null = null;
let playbackTimeout: number | null = null;
let droneOsc1: OscillatorNode | null = null;
let droneOsc2: OscillatorNode | null = null;
let droneGain: GainNode | null = null;

export const startSimpleAudio = (
  volume: number = 0.3,
  soundGeneration: number = 2,
  morseClumping: number = 30,
  soundTypes: { morse: boolean; click: boolean; beep: boolean; static: boolean; drone: boolean; randomVolume: boolean; randomStereo: boolean } = { morse: false, click: true, beep: false, static: false, drone: false, randomVolume: false, randomStereo: false },
  droneFrequency: number = 220,
  soundDuration: number = 0.05,
  highQuality: boolean = false
) => {
  try {
    console.log("startSimpleAudio called with:", { volume, soundGeneration, soundTypes, soundDuration });
    
    if (!audioContext) {
      audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
      console.log("Audio context created");
    }

    // Resume audio context if suspended (required by some browsers)
    if (audioContext.state === "suspended") {
      console.log("Audio context was suspended, resuming...");
      audioContext.resume().catch(e => console.error("Failed to resume audio context:", e));
    }
    console.log("Audio context state:", audioContext.state);

    stopSimpleAudio();

    // Start drone if enabled
    if (soundTypes.drone) {
      console.log("Starting drone");
      startDrone(volume, droneFrequency, highQuality);
    }

    // Clumping affects spacing: 0 = maximum spacing, 100 = minimum spacing/dense
    // Convert to spacing multiplier: lower clumping = longer pauses, higher clumping = shorter pauses
    const spacingMultiplier = 1 + (100 - morseClumping) * 0.01; // 0.01x to 1.01x spacing

    // Calculate interval based on soundGeneration and clumping
    const baseIntervalMs = Math.max(soundGeneration * 1000, 50);
    const intervalMs = baseIntervalMs / spacingMultiplier;
    console.log("Calculated interval:", intervalMs, "ms");

    // Determine sound duration based on type - INCREASED FOR BETTER AUDIBILITY
    let individualSoundDuration = 0.5;
    if (soundTypes.click) {
      individualSoundDuration = 0.5; // Increased from 0.03 to 0.5 seconds
    } else if (soundTypes.beep) {
      individualSoundDuration = 1.0; // Increased from 0.1 to 1.0 seconds
    } else if (soundTypes.static) {
      individualSoundDuration = 1.5; // Increased from 0.15 to 1.5 seconds
    }

    // Play first sound immediately
    let firstVolume = volume;
    if (soundTypes.randomVolume) {
      firstVolume = volume * (0.1 + Math.random() * 0.9);
    }

    let firstStereo = 0;
    if (soundTypes.randomStereo) {
      firstStereo = Math.random() * 2 - 1;
    }

    console.log("Playing first sound with volume:", firstVolume);
    if (soundTypes.static) {
      playStaticNoise(individualSoundDuration, firstVolume, firstStereo);
    } else if (soundTypes.morse || soundTypes.click || soundTypes.beep) {
      const randomNote = generateRandomNote();
      console.log("Playing tone with frequency:", randomNote);
      playTone(randomNote, individualSoundDuration, firstVolume, firstStereo);
    }

    playbackInterval = window.setInterval(() => {
      // Calculate dynamic volume if enabled
      let currentVolume = volume;
      if (soundTypes.randomVolume) {
        // Vary volume from 10% to 100% of the set volume
        currentVolume = volume * (0.1 + Math.random() * 0.9);
      }

      // Calculate stereo pan if enabled (-1 to 1)
      let stereoPan = 0;
      if (soundTypes.randomStereo) {
        stereoPan = Math.random() * 2 - 1; // Random value between -1 and 1
      }

      if (soundTypes.static) {
        // Static: random noise
        playStaticNoise(individualSoundDuration, currentVolume, stereoPan);
      } else if (soundTypes.morse || soundTypes.click || soundTypes.beep) {
        // Musical notes for morse, click, beep
        const randomNote = generateRandomNote();
        playTone(randomNote, individualSoundDuration, currentVolume, stereoPan);
      }
    }, intervalMs);

    // Set timeout to stop playback after soundDuration seconds
    playbackTimeout = window.setTimeout(() => {
      console.log("Audio timeout reached, stopping playback");
      stopSimpleAudio();
    }, soundDuration * 1000);
    
    console.log("Audio playback started successfully");

  } catch (error) {
    console.error("Failed to start simple audio:", error);
  }
};

export const stopSimpleAudio = () => {
  try {
    if (playbackInterval !== null) {
      clearInterval(playbackInterval);
      playbackInterval = null;
    }

    if (playbackTimeout !== null) {
      clearTimeout(playbackTimeout);
      playbackTimeout = null;
    }

    stopDrone();
  } catch (error) {
    console.error("Failed to stop simple audio:", error);
  }
};

function startDrone(volume: number, droneFrequency: number = 220, highQuality: boolean = false) {
  try {
    if (!audioContext) {
      audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
    }

    // Resume audio context if suspended (required by some browsers)
    if (audioContext.state === "suspended") {
      audioContext.resume();
    }
    
    // Low quality mode: reduce sample rate for processing power
    if (!highQuality && audioContext.sampleRate > 22050) {
      // AudioContext will use lower precision internally when processing minimal sounds
      // Note: We can't directly change sampleRate, but low-quality mode skips stereo processing
    }

    // Create oscillators - single for low quality, dual for HD stereo
    if (highQuality) {
      // HD mode: binaural stereo drone (4Hz difference)
      droneOsc1 = audioContext.createOscillator();
      droneOsc2 = audioContext.createOscillator();
      droneGain = audioContext.createGain();

      droneOsc1.frequency.value = droneFrequency;
      droneOsc2.frequency.value = droneFrequency + 4; // 4Hz binaural beat

      droneOsc1.type = "sine";
      droneOsc2.type = "sine";

      droneGain.gain.value = volume * 0.3;
      droneOsc1.connect(droneGain);
      if (droneOsc2) {
        droneOsc2.connect(droneGain);
      }
    } else {
      // Low quality mode: mono drone only (saves processor power)
      droneOsc1 = audioContext.createOscillator();
      droneGain = audioContext.createGain();

      droneOsc1.frequency.value = droneFrequency;
      droneOsc1.type = "sine";

      droneGain.gain.value = volume * 0.15; // Lower volume for low-res
      droneOsc1.connect(droneGain);
    }
    
    // Connect gain to destination with slight smoothing
    droneGain.connect(audioContext.destination);

    // Start oscillators
    droneOsc1.start();
    if (droneOsc2) {
      droneOsc2.start();
    }

  } catch (error) {
    console.error("Failed to start drone:", error);
  }
}

function stopDrone() {
  try {
    if (droneOsc1) {
      droneOsc1.stop();
      droneOsc1 = null;
    }

    if (droneOsc2) {
      droneOsc2.stop();
      droneOsc2 = null;
    }

    if (droneGain) {
      droneGain.disconnect();
      droneGain = null;
    }
  } catch (error) {
    console.error("Failed to stop drone:", error);
  }
}

function generateRandomNote(): number {
  // Base frequency: Middle C (C4) = 261.63 Hz
  const baseFreq = 261.63;
  
  // Generate random semitone within 2 octaves (24 semitones)
  const randomSemitones = Math.floor(Math.random() * 24);
  
  // Calculate frequency: f = base * 2^(semitones/12)
  const frequency = baseFreq * Math.pow(2, randomSemitones / 12);
  
  return frequency;
}

function playTone(frequency: number, duration: number, volume: number, stereoPan: number = 0) {
  try {
    if (!audioContext) {
      audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
    }

    // Create oscillator and gain for this tone
    const osc = audioContext.createOscillator();
    const gain = audioContext.createGain();
    const panner = audioContext.createStereoPanner();

    osc.frequency.value = frequency;
    osc.type = "sine";

    // Set stereo pan
    panner.pan.value = stereoPan;

    // Quick envelope: attack and release
    const now = audioContext.currentTime;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.005); // 5ms attack
    gain.gain.linearRampToValueAtTime(0, now + duration); // Decay

    osc.connect(gain);
    gain.connect(panner);
    panner.connect(audioContext.destination);

    osc.start(now);
    osc.stop(now + duration);

  } catch (error) {
    console.error("Failed to play tone:", error);
  }
}

function playStaticNoise(duration: number, volume: number, stereoPan: number = 0) {
  try {
    if (!audioContext) {
      audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
    }

    // Create a buffer for white noise
    const bufferSize = audioContext.sampleRate * duration;
    const noisebuffer = audioContext.createBuffer(1, bufferSize, audioContext.sampleRate);
    const output = noisebuffer.getChannelData(0);

    // Fill buffer with random noise
    for (let i = 0; i < bufferSize; i++) {
      output[i] = Math.random() * 2 - 1; // Random values between -1 and 1
    }

    // Create source and gain
    const bufferSource = audioContext.createBufferSource();
    const gain = audioContext.createGain();
    const panner = audioContext.createStereoPanner();

    bufferSource.buffer = noisebuffer;

    // Set stereo pan
    panner.pan.value = stereoPan;

    // Quick envelope: attack and release
    const now = audioContext.currentTime;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.005); // 5ms attack
    gain.gain.linearRampToValueAtTime(0, now + duration); // Decay

    bufferSource.connect(gain);
    gain.connect(panner);
    panner.connect(audioContext.destination);

    bufferSource.start(now);
    bufferSource.stop(now + duration);

  } catch (error) {
    console.error("Failed to play static noise:", error);
  }
}
