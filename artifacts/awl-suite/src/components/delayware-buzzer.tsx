import { useEffect, useRef } from 'react';

interface DelaywareBuzzerProps {
  shouldBuzz: boolean;
}

export function DelaywareBuzzer({ shouldBuzz }: DelaywareBuzzerProps) {
  const audioContextRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    if (!shouldBuzz) return;

    try {
      const audioContext = audioContextRef.current || new (window.AudioContext || (window as any).webkitAudioContext)();
      audioContextRef.current = audioContext;

      // Create buzzing sound using oscillator
      const oscillator = audioContext.createOscillator();
      const gainNode = audioContext.createGain();

      oscillator.connect(gainNode);
      gainNode.connect(audioContext.destination);

      oscillator.frequency.value = 800; // Frequency in Hz
      oscillator.type = 'square';

      gainNode.gain.setValueAtTime(0.1, audioContext.currentTime);

      oscillator.start(audioContext.currentTime);
      oscillator.stop(audioContext.currentTime + 0.1);

      // Buzz pattern: 0.1s on, 0.1s off, repeat
      for (let i = 1; i < 15; i++) {
        const osc = audioContext.createOscillator();
        osc.connect(gainNode);
        osc.frequency.value = 800;
        osc.type = 'square';
        osc.start(audioContext.currentTime + i * 0.2);
        osc.stop(audioContext.currentTime + i * 0.2 + 0.1);
      }
    } catch (error) {
      console.log('Audio context error:', error);
    }
  }, [shouldBuzz]);

  return null;
}
