import { searchCubeFspByRelaxation } from './cubeFspRelax';
import type { CubeFspCandidate, CubeFspOptions } from './cubeFsp';

type Message =
  | { type: 'start'; id: number; candidate: CubeFspCandidate; options: CubeFspOptions; lockedIndices?: number[] }
  | { type: 'stop'; id: number };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<Message>) => void) | null;
  postMessage(message: unknown): void;
};

let activeId: number | null = null;
let stopped = false;

scope.onmessage = event => {
  const message = event.data;
  if (message.type === 'stop') {
    if (activeId === message.id) stopped = true;
    return;
  }
  activeId = message.id;
  stopped = false;
  void searchCubeFspByRelaxation(message.candidate, message.options, {
    shouldCancel: () => stopped || activeId !== message.id,
    lockedIndices: message.lockedIndices,
    onProgress: (progress, candidate) => {
      if (!stopped && activeId === message.id) {
        scope.postMessage({ type: 'progress', id: message.id, ...progress, candidate });
      }
    },
  }).then(candidate => {
    if (!stopped && activeId === message.id) {
      scope.postMessage({ type: 'result', id: message.id, candidate });
    }
  }).catch(error => {
    if (!stopped && activeId === message.id) {
      scope.postMessage({
        type: 'error',
        id: message.id,
        message: error instanceof Error ? error.message : 'The packing search stopped unexpectedly.',
      });
    }
  });
};
