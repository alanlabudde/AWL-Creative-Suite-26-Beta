import { buildRailroadArtwork } from './railroad';

self.onmessage = event => {
  try {
    self.postMessage({ result: buildRailroadArtwork(event.data.document, event.data.ribbon) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
