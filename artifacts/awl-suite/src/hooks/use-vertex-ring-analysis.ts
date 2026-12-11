import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { packVertexGeometry, type RingAnalysis, type VertexGeometry, type VertexRingStyle } from '@/vertex-rings';

export type VertexRingAnalysisState = {
  analysis: RingAnalysis | null;
  pending: boolean;
  error: string | null;
};
type Job = { id: number; geometry: VertexGeometry; radius: number; tolerance: number };

/** Camera changes never enter this hook's analysis dependencies. A single
 * worker coalesces slider updates instead of queueing obsolete full searches.
 */
export function useVertexRingAnalysis(geometry: VertexGeometry, style: VertexRingStyle): VertexRingAnalysisState & {
  waitUntilReady: () => Promise<void>;
} {
  const [state, setState] = useState<VertexRingAnalysisState>({ analysis: null, pending: false, error: null });
  const requestId = useRef(0);
  const readyId = useRef(-1);
  const failure = useRef<string | null>(null);
  const enabled = useRef(style.rings);
  enabled.current = style.rings;
  const waitUntilReady = useCallback(async () => {
    const deadline = Date.now() + 30000;
    while (enabled.current && readyId.current !== requestId.current) {
      if (failure.current) throw new Error(failure.current);
      if (Date.now() > deadline) throw new Error('Vertex ring analysis is still busy. Please retry export.');
      await new Promise(resolve => window.setTimeout(resolve, 32));
    }
    if (enabled.current) {
      // Let the current analysis commit to the renderer before clean redraw.
      await new Promise<void>(resolve => window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve())));
    }
  }, []);
  const manager = useRef<{
    worker: Worker; busy: boolean; queued: Job | null; geometry: VertexGeometry | null;
    send: (job: Job) => void;
  } | null>(null);
  useEffect(() => {
    if (!style.rings) return;
    let worker: Worker;
    try {
      worker = new Worker(new URL('../vertex-ring-analysis.worker.ts', import.meta.url), { type: 'module' });
    } catch (error) {
      failure.current = error instanceof Error ? error.message : String(error);
      setState({ analysis: null, pending: false, error: failure.current });
      return;
    }
    const current = {
      worker, busy: false, queued: null as Job | null, geometry: null as VertexGeometry | null,
      send: (_job: Job) => {},
    };
    current.send = job => {
      if (current.busy) { current.queued = job; return; }
      const points = current.geometry !== job.geometry ? packVertexGeometry(job.geometry) : undefined;
      current.geometry = job.geometry;
      current.busy = true;
      worker.postMessage({
        id: job.id, points,
        radius: job.radius * job.geometry.edgeLength,
        tolerance: job.tolerance * job.geometry.edgeLength,
      }, points ? [points.buffer] : []);
    };
    worker.onmessage = event => {
      const result = event.data;
      current.busy = false;
      if (result.id === requestId.current) {
        failure.current = result.error ?? null;
        if (!result.error) readyId.current = result.id;
        setState(result.error
          ? { analysis: null, pending: false, error: result.error }
          : { analysis: { counts: result.counts, maxHits: result.maxHits, leaders: result.leaders }, pending: false, error: null });
      }
      if (current.queued) {
        const job = current.queued;
        current.queued = null;
        current.send(job);
      }
    };
    worker.onerror = event => {
      current.busy = false;
      current.queued = null;
      failure.current = event.message || 'Vertex ring worker failed';
      worker.terminate();
      manager.current = null;
      setState({ analysis: null, pending: false, error: event.message || 'Vertex ring worker failed' });
    };
    manager.current = current;
    return () => { worker.terminate(); manager.current = null; };
  }, [style.rings]);
  useEffect(() => {
    requestId.current += 1;
    const id = requestId.current;
    if (!style.rings) {
      failure.current = null;
      setState({ analysis: null, pending: false, error: null });
      return;
    }
    if (!manager.current && failure.current) {
      setState({ analysis: null, pending: false, error: failure.current });
      return;
    }
    failure.current = null;
    setState({ analysis: null, pending: true, error: null });
    const timer = window.setTimeout(() => manager.current?.send({
      id, geometry, radius: style.radius, tolerance: style.tolerance,
    }), 60);
    return () => window.clearTimeout(timer);
  }, [geometry, style.rings, style.radius, style.tolerance]);
  return useMemo(() => ({ ...state, waitUntilReady }), [state, waitUntilReady]);
}
