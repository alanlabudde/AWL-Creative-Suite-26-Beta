export interface SharedAudioBus {
  master: GainNode;
  compressor: DynamicsCompressorNode;
  reverbInput: GainNode;
  reverbWet: GainNode;
  analyser: AnalyserNode;
}

function makeReverbImpulse(context: AudioContext, decaySeconds: number): AudioBuffer {
  const length = Math.max(1, Math.floor(context.sampleRate * decaySeconds));
  const impulse = context.createBuffer(2, length, context.sampleRate);
  for (let channel = 0; channel < 2; channel += 1) {
    const data = impulse.getChannelData(channel);
    let seed = channel ? 0x6d2b79f5 : 0x1b873593;
    for (let i = 0; i < length; i += 1) {
      const time = i / length;
      // Cheap deterministic noise avoids trigonometric work during the first
      // user gesture that creates the shared audio context.
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const random = (seed / 0x80000000) - 1;
      data[i] = random * (1 - time) ** 2.8;
    }
  }
  return impulse;
}

export function createSharedAudioBus(context: AudioContext): SharedAudioBus {
  const master = context.createGain();
  master.gain.value = 0.82;

  const compressor = context.createDynamicsCompressor();
  compressor.threshold.value = -9;
  compressor.knee.value = 12;
  compressor.ratio.value = 6;
  compressor.attack.value = 0.004;
  compressor.release.value = 0.16;

  const reverbInput = context.createGain();
  const convolver = context.createConvolver();
  convolver.buffer = makeReverbImpulse(context, 0.7);
  const reverbWet = context.createGain();
  reverbWet.gain.value = 0.12;
  const analyser = context.createAnalyser();
  analyser.fftSize = 2048;

  master.connect(compressor);
  reverbInput.connect(convolver);
  convolver.connect(reverbWet);
  reverbWet.connect(compressor);
  compressor.connect(analyser);
  analyser.connect(context.destination);

  return { master, compressor, reverbInput, reverbWet, analyser };
}

export function createVoiceFilter(
  context: AudioContext,
  mode: BiquadFilterType,
  cutoffHz: number,
  resonanceQ: number,
): BiquadFilterNode {
  const filter = context.createBiquadFilter();
  filter.type = mode;
  filter.frequency.value = Math.max(80, Math.min(context.sampleRate * 0.45, cutoffHz));
  filter.Q.value = Math.max(0.5, Math.min(18, resonanceQ));
  return filter;
}

