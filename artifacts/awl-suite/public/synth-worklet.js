// Proto-Noise Stage 1: pitched sine burst + pixel-buffer noise character
class SynthWorklet extends AudioWorkletProcessor {
  constructor() {
    super();
    this.activeEvents = [];
    this.port.onmessage = (e) => {
      this.activeEvents.push({ ...e.data, timeAlive: 0 });
    };
  }

  process(inputs, outputs, parameters) {
    const output = outputs[0];
    const dt = 1.0 / sampleRate;

    for (let channel = 0; channel < output.length; ++channel) {
      const outBuffer = output[channel];
      for (let i = 0; i < outBuffer.length; ++i) {
        let sampleSum = 0;

        for (let j = this.activeEvents.length - 1; j >= 0; j--) {
          const ev = this.activeEvents[j];

          // Advance time only on first channel to avoid double-counting
          if (channel === 0) ev.timeAlive += dt;

          if (ev.timeAlive > ev.duration) {
            if (channel === output.length - 1) this.activeEvents.splice(j, 1);
            continue;
          }

          // Exponential decay: drops to ~1/e^4 by end of duration
          const tau = ev.duration / 4.0;
          const env = Math.exp(-ev.timeAlive / tau);

          // Pitched sine at the block's frequency (vertical position → pitch)
          const sine = Math.sin(2.0 * Math.PI * ev.f * ev.timeAlive);

          // Pixel-buffer noise character: R/G/B channels give real variation
          // even for solid-color blocks; loops through the buffer naturally
          let noise = 0;
          if (ev.pixelBuffer && ev.pixelBuffer.length > 0) {
            const idx = Math.floor(ev.timeAlive * sampleRate) % ev.pixelBuffer.length;
            noise = ev.pixelBuffer[idx];
          }

          // 65% pitched sine + 35% pixel noise → tonal but textured
          const rawSample = sine * 0.65 + noise * 0.35;
          sampleSum += rawSample * env * ev.amp;
        }

        outBuffer[i] = Math.max(-1, Math.min(1, sampleSum));
      }
    }
    return true;
  }
}

registerProcessor('synth-worklet', SynthWorklet);
