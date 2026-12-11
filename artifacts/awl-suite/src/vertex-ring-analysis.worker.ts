import { analyzeVertexRings } from './vertex-rings';

let points = new Float64Array(0);
self.onmessage = (event: MessageEvent<{
  id: number; points?: Float64Array; radius: number; tolerance: number;
}>) => {
  const { id, radius, tolerance } = event.data;
  if (event.data.points) points = event.data.points;
  try {
    const result = analyzeVertexRings(points, radius, tolerance);
    self.postMessage({ id, ...result }, { transfer: [result.counts.buffer] });
  } catch (error) {
    self.postMessage({ id, error: error instanceof Error ? error.message : String(error) });
  }
};
