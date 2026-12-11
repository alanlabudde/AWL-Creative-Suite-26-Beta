export interface SharedAudioBus {
  master: GainNode;
  tremoloGain: GainNode;
  mouthDry: GainNode;
  mouthWet: GainNode;
  mouthF1: BiquadFilterNode;
  mouthF2: BiquadFilterNode;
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

  const tremoloGain = context.createGain();
  tremoloGain.gain.value = 1;
  const mouthDry = context.createGain();
  mouthDry.gain.value = 1;
  const mouthWet = context.createGain();
  mouthWet.gain.value = 0;
  const mouthF1 = context.createBiquadFilter();
  mouthF1.type = "bandpass";
  mouthF1.frequency.value = 280;
  mouthF1.Q.value = 3.2;
  const mouthF2 = context.createBiquadFilter();
  mouthF2.type = "bandpass";
  mouthF2.frequency.value = 720;
  mouthF2.Q.value = 4;

  master.connect(tremoloGain);
  tremoloGain.connect(mouthDry);
  mouthDry.connect(compressor);
  tremoloGain.connect(mouthF1);
  tremoloGain.connect(mouthF2);
  mouthF1.connect(mouthWet);
  mouthF2.connect(mouthWet);
  mouthWet.connect(compressor);
  reverbInput.connect(convolver);
  convolver.connect(reverbWet);
  reverbWet.connect(compressor);
  compressor.connect(analyser);
  analyser.connect(context.destination);

  return { master, tremoloGain, mouthDry, mouthWet, mouthF1, mouthF2, compressor, reverbInput, reverbWet, analyser };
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

