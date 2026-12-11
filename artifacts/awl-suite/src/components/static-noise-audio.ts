// Ultra-lightweight static noise audio generator
let audioContext: AudioContext | null = null;
let noiseNode: AudioBufferSourceNode | null = null;
let gainNode: GainNode | null = null;

export const initStaticAudio = () => {
  if (audioContext) return;

  audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
  
  // Create simple white noise buffer (0.5 seconds)
  const bufferSize = audioContext.sampleRate * 0.5;
  const noiseBuffer = audioContext.createBuffer(1, bufferSize, audioContext.sampleRate);
  const output = noiseBuffer.getChannelData(0);
  
  // Fill with random noise
  for (let i = 0; i < bufferSize; i++) {
    output[i] = Math.random() * 2 - 1;
  }
  
  // Create and setup nodes
  gainNode = audioContext.createGain();
  gainNode.gain.value = 0.15; // Quiet background
  gainNode.connect(audioContext.destination);
  
  // Create looping noise source
  noiseNode = audioContext.createBufferSource();
  noiseNode.buffer = noiseBuffer;
  noiseNode.loop = true;
  noiseNode.connect(gainNode);
  noiseNode.start(0);
};

export const stopStaticAudio = () => {
  if (noiseNode) {
    noiseNode.stop();
    noiseNode.disconnect();
    noiseNode = null;
  }
  if (audioContext) {
    audioContext.close();
    audioContext = null;
  }
  if (gainNode) {
    gainNode.disconnect();
    gainNode = null;
  }
};

export const setStaticVolume = (volume: number) => {
  if (gainNode) {
    gainNode.gain.value = Math.max(0, Math.min(1, volume)) * 0.15;
  }
};
