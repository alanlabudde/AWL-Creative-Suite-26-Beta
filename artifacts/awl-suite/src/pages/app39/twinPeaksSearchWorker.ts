import {
  searchTwinPeaksSubdivision,
  type TwinPeaksSearchResult,
} from '@/twin-peaks-lattice-search';

type SearchMessage = {
  type: 'search';
  jobId: number;
  childCount: number;
  allowMirroring: boolean;
  gridResolution: 'coarse' | 'medium' | 'fine';
};

self.addEventListener('message', (event: MessageEvent<SearchMessage>) => {
  const message = event.data;
  if (message.type !== 'search') return;
  try {
    const result: TwinPeaksSearchResult = searchTwinPeaksSubdivision({
      childCount: message.childCount,
      allowMirroring: message.allowMirroring,
      gridResolution: message.gridResolution,
      maxSearchStates: 750_000,
      onProgress: (placementsTried, candidateCount) => {
        self.postMessage({
          type: 'progress',
          jobId: message.jobId,
          placementsTried,
          candidateCount,
        });
      },
      onVisualUpdate: frame => {
        self.postMessage({
          type: 'visual',
          jobId: message.jobId,
          frame,
        });
      },
    });
    self.postMessage({ type: 'result', jobId: message.jobId, result });
  } catch (error) {
    self.postMessage({
      type: 'error',
      jobId: message.jobId,
      message: error instanceof Error ? error.message : String(error),
    });
  }
});
