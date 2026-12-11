import { createRequire } from 'node:module';
import {
  packingInstance, packingSearchSchema, packingSolution, validatePackingRequest,
  type PackingSearchEvent, type PackingSolution,
} from '@workspace/awl-shared/packing-solver';

// This file is bundled as runner.cjs beside the reviewed Emscripten binary.
const initialize = createRequire(__filename)('./packingsolver.cjs');
let cancelled = false;
let session: any = null;
const send = (event: PackingSearchEvent) => { if (process.connected) process.send?.(event); };
process.on('disconnect', () => process.exit(0));
process.on('message', async (message: any) => {
  if (message?.type === 'stop') { cancelled = true; session?.stop(); return; }
  if (message?.type !== 'start') return;
  try {
    const request = packingSearchSchema.parse(message.request);
    validatePackingRequest(request);
    send({ type: 'status', message: 'Loading PackingSolver on the server…' });
    const module = await initialize({ print: () => {} });
    const started = performance.now();
    let best: PackingSolution | null = null;
    let trials = 0;
    while (!cancelled && trials < 4 && performance.now() - started < request.timeLimitSeconds * 1000) {
      const instance = packingInstance(request, trials++);
      if (!instance || !instance.item_types.length) continue;
      session = new module.Session();
      const error = session.start('rectangle', JSON.stringify(instance), JSON.stringify({
        time_limit: Math.min(6, request.timeLimitSeconds - (performance.now() - started) / 1000),
        verbosity_level: 0, optimization_mode: 'anytime',
      }));
      if (error) throw new Error('PackingSolver could not start this inventory.');
      const accept = (result: any) => {
        if (result?.error) throw new Error('PackingSolver could not solve this inventory.');
        if (typeof result?.certificate !== 'string') return;
        let solution: PackingSolution;
        try { solution = packingSolution(result.certificate, request); }
        catch { return; } // Intermediate solutions may not yet meet mandatory count.
        if (!best || solution.coverage > best.coverage
          || (solution.coverage === best.coverage && solution.count > best.count)) {
          best = solution;
          send({ type: 'solution', solution, trial: trials });
        }
      };
      try {
        while (!cancelled) {
          await new Promise(resolve => setTimeout(resolve, 100));
          const update = JSON.parse(session.poll());
          (update.solutions ?? []).forEach(accept);
          if (update.done) { accept(update.result); break; }
        }
      } finally { session.stop(); session.delete(); session = null; }
      if (best && (best as PackingSolution).coverage === 1) break;
      send({ type: 'status', message: `Trying size mix ${trials + 1}; keeping the best valid layout…` });
    }
    send({ type: 'done', solution: best, trials });
  } catch {
    send({ type: 'error', message: 'PackingSolver could not finish this search. The last accepted layout was kept.' });
  } finally { process.exit(0); }
});
