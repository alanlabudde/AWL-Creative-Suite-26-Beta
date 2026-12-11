import { findExactSquareTilings } from './cubeFspExact';
import type { ExactSquareSearchConfig } from './cubeFspExact';

type WorkerRequest =
  | { type: 'search'; id: number; config: Omit<ExactSquareSearchConfig, 'onProgress' | 'shouldCancel'> }
  | { type: 'cancel'; id: number };

let activeSearchId = 0;
const scope = self;

scope.addEventListener('message', (event: MessageEvent<WorkerRequest>) => {
  const message = event.data;
  if (message.type === 'cancel') {
    if (message.id === activeSearchId) activeSearchId = -message.id;
    return;
  }
  activeSearchId = message.id;
  void findExactSquareTilings({
    ...message.config,
    onProgress: (visitedNodes, targetPieces) => {
      if (activeSearchId === message.id) {
        scope.postMessage({ type: 'progress', id: message.id, visitedNodes, targetPieces });
      }
    },
    shouldCancel: () => activeSearchId !== message.id,
  }).then((result) => {
    if (activeSearchId === message.id) {
      scope.postMessage({ type: 'result', id: message.id, result });
    }
  }).catch((error: unknown) => {
    if (activeSearchId === message.id) {
      scope.postMessage({
        type: 'error',
        id: message.id,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  });
});
