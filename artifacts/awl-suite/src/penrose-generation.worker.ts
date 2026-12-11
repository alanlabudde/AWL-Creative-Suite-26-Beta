import { createGeneratedPenroseRhombusPatch } from './penrose-geometry';

self.onmessage = (event: MessageEvent<{ radius?: number }>) => {
  const radius = event.data.radius ?? 16;
  const tiles = createGeneratedPenroseRhombusPatch(radius);
  self.postMessage({ tiles });
};

export {};