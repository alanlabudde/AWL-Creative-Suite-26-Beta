import { useCallback, useEffect, useRef, useState } from 'react';
import type { Graph, GridPacket } from './geometry';
import type { OperationStep } from './operators';
import { MAX_HISTORY, parseOperations } from './catalogue';
import { WORK_LIMITS, type OperationFailureKind, TransformLimitError, UnsupportedOperationError } from './work-limits';

export type ConwayMessage = { kind: 'ok' | 'err'; text: string } | null;
export type OperationNotice = { kind: 'changed' | 'unchanged'; message: string };
export type TransformProblem = {
  kind: OperationFailureKind;
  message: string;
  retryRecipe?: string;
  retryLayerIds?: number[];
};
type Pending = { id: number; kind: 'build'; complete: () => void } |
  { id: number; kind: 'operation'; cursor: number; recipe: string; heavy: boolean; layerIds: number[] };
export function useConwayHistory() {
  const [originalGraph, setOriginalGraph] = useState<Graph | null>(null);
  const [history, setHistory] = useState<{ steps: OperationStep[]; cursor: number }>({ steps: [], cursor: -1 });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<ConwayMessage>(null);
  const [operationNotice, setOperationNotice] = useState<OperationNotice | null>(null);
  const [problem, setProblem] = useState<TransformProblem | null>(null);
  const [heavyRunning, setHeavyRunning] = useState(false);
  const worker = useRef<Worker | null>(null), pending = useRef<Pending | null>(null);
  const id = useRef(0), timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restart = useRef<() => void>(() => {});
  const clearTimer = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; };
  const fail = useCallback((message: string, p?: Pending, retryable = false,
    failureKind: OperationFailureKind = 'error') => {
    const selectionNoOp = p?.kind === 'operation' && /select at least one polygon (layer|group)/i.test(message);
    if (p?.kind === 'operation' && selectionNoOp) {
      setOperationNotice({ kind: 'unchanged', message: `${message} No operation ran and no Undo step was added.` });
      setProblem(null);
    } else if (p?.kind === 'operation') {
      setOperationNotice(null);
      setProblem({ kind: failureKind, message,
        retryRecipe: retryable && !p.heavy ? p.recipe : undefined,
        retryLayerIds: retryable && !p.heavy ? p.layerIds : undefined });
    } else {
      setMsg({ kind: 'err', text: `${message} Previous work and history kept.` });
    }
  }, []);

  useEffect(() => {
    const start = () => {
      worker.current?.terminate();
      const w = new Worker(new URL('./conway-way.worker.ts', import.meta.url), { type: 'module' });
      worker.current = w;
      w.onmessage = ({ data }: MessageEvent<{ id: number; graph?: Graph; steps?: OperationStep[]; error?: string;
        retryable?: boolean; failureKind?: OperationFailureKind }>) => {
        const p = pending.current;
        if (!p || p.id !== data.id) return;
        pending.current = null; clearTimer(); setBusy(false); setHeavyRunning(false);
        if (data.error) { fail(data.error, p, data.retryable, data.failureKind); return; }
        if (p.kind === 'build' && data.graph) {
          setOriginalGraph(data.graph); setHistory({ steps: [], cursor: -1 }); p.complete();
        } else if (p.kind === 'operation' && data.steps?.length) {
          const changed = data.steps.filter(step => step.changed);
          const unchanged = data.steps.filter(step => !step.changed);
          if (!changed.length) {
            const reason = unchanged.flatMap(step => step.warnings)
              .find(warning => /no geometry changed|no visible effect|no \d+-sided cells matched/i.test(warning));
            setOperationNotice({ kind: 'unchanged', message:
              `No geometry changed; no Undo step was added. ${reason ?? 'The current operator and selection produced the same lines and polygons.'}` });
            setProblem(null);
            return;
          }
          setHistory(h => ({ steps: [...h.steps.slice(0, p.cursor + 1), ...changed],
            cursor: p.cursor + changed.length }));
          const result = changed.at(-1)!;
          const summary = `Geometry changed. Result: ${result.graph.faces.length.toLocaleString()} polygons and ${result.graph.edges.length.toLocaleString()} lines. Undo is available.`;
          const noOp = unchanged.flatMap(step => step.warnings)
            .find(warning => /no geometry changed|no visible effect|no \d+-sided cells matched/i.test(warning));
          setOperationNotice({ kind: 'changed', message: noOp ? `${summary} ${noOp}` : summary });
          setProblem(null);
        } else fail('The worker returned no result.');
      };
      w.onerror = e => {
        e.preventDefault(); const p = pending.current; pending.current = null; clearTimer(); setBusy(false); setHeavyRunning(false);
        fail(`Operation worker failed: ${e.message}.`, p ?? undefined);
        w.terminate(); worker.current = null;
      };
    };
    restart.current = start; start();
    return () => { clearTimer(); worker.current?.terminate(); worker.current = null; pending.current = null; };
  }, []);

  const request = useCallback((p: Pending, data: object) => {
    if (pending.current) return;
    if (!worker.current) restart.current();
    pending.current = p; setBusy(true); setProblem(null); setOperationNotice(null);
    if (p.kind === 'operation') setMsg(null);
    setHeavyRunning(p.kind === 'operation' && p.heavy);
    try { worker.current!.postMessage({ ...data, id: p.id }); }
    catch (error) {
      pending.current = null; setBusy(false); setHeavyRunning(false);
      fail(`Could not start operation: ${(error as Error).message}.`, p,
        error instanceof TransformLimitError && error.retryable,
        error instanceof TransformLimitError ? 'complexity'
          : error instanceof UnsupportedOperationError ? 'unsupported' : 'error');
      return;
    }
    const budget = WORK_LIMITS[p.kind === 'operation' && p.heavy ? 'heavy' : 'normal'];
    timer.current = setTimeout(() => {
      if (pending.current?.id !== p.id) return;
      pending.current = null; worker.current?.terminate(); worker.current = null; timer.current = null; setBusy(false); setHeavyRunning(false);
      fail(`Stopped after ${budget.milliseconds / 1000} seconds to protect responsiveness.` +
        (p.kind === 'operation' && !p.heavy ? ' An extended attempt gets up to 90 seconds and higher work limits.' : ' Try a smaller grid or undo a step.'),
        p, p.kind === 'operation' && !p.heavy, 'complexity');
    }, budget.milliseconds);
  }, [fail]);
  const build = useCallback((packet: GridPacket, complete: () => void) =>
    request({ id: ++id.current, kind: 'build', complete }, { kind: 'build', packet }), [request]);
  const apply = useCallback((recipe: string, heavy = false, layerIds?: number[]) => {
    if (!originalGraph || pending.current) return false;
    try {
      const count = parseOperations(recipe).length;
      if (history.cursor + 1 + count > MAX_HISTORY) throw new Error(`Keep at most ${MAX_HISTORY} active steps. Undo or reset before trying another branch.`);
      const targetLayers = layerIds ?? [...new Set(originalGraph.faceLayerIds ?? originalGraph.faces.map(() => 0))];
      request({ id: ++id.current, kind: 'operation', cursor: history.cursor, recipe, heavy, layerIds: targetLayers },
        { kind: 'operation', original: originalGraph, mesh: history.steps[history.cursor]?.mesh ?? null,
          recipe, heavy, layerIds: targetLayers });
      return true;
    } catch (error) {
      fail((error as Error).message, undefined, false,
        error instanceof TransformLimitError ? 'complexity'
          : error instanceof UnsupportedOperationError ? 'unsupported' : 'error');
      return false;
    }
  }, [originalGraph, history, request, fail]);
  const undo = () => { if (!pending.current) { setHistory(h => ({ ...h, cursor: Math.max(-1, h.cursor - 1) })); setMsg({ kind: 'ok', text: 'Undid one operation.' }); } };
  const redo = () => { if (!pending.current) { setHistory(h => ({ ...h, cursor: Math.min(h.steps.length - 1, h.cursor + 1) })); setMsg({ kind: 'ok', text: 'Redid one operation.' }); } };
  const reset = () => { if (!pending.current) { setHistory(h => ({ ...h, cursor: -1 })); setMsg({ kind: 'ok', text: 'Returned to the original grid. Redo is available.' }); } };
  const cancel = () => {
    if (!pending.current) return;
    pending.current = null; clearTimer(); worker.current?.terminate(); worker.current = null; setBusy(false); setHeavyRunning(false);
    setMsg({ kind: 'ok', text: 'Cancelled. Previous drawing and history kept.' });
  };
  return { originalGraph, transformedGraph: history.steps[history.cursor]?.graph ?? null,
    history, busy, msg, setMsg, build, apply, undo, redo, reset, cancel,
    operationNotice, dismissOperationNotice: () => setOperationNotice(null),
    problem, dismissProblem: () => setProblem(null),
    tryHeavy: () => { if (problem?.retryRecipe) apply(problem.retryRecipe, true, problem.retryLayerIds); },
    heavyRunning,
    canUndo: history.cursor >= 0 && !busy, canRedo: history.cursor < history.steps.length - 1 && !busy,
    recipe: history.steps.slice(0, history.cursor + 1).map(s => s.operation).reverse().join(''),
    warnings: history.steps[history.cursor]?.warnings ?? [] };
}
