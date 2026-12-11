import type { Express } from 'express';
import { fork } from 'node:child_process';
import path from 'node:path';
import { access } from 'node:fs/promises';
import {
  packingSearchSchema, packingSolution, validatePackingPlacements, validatePackingRequest,
  type PackingSearchEvent,
} from '@workspace/awl-shared/packing-solver';

let occupied = false;
const recent = new Map<string, { since: number; count: number }>();

export function registerPackingSolverRoutes(app: Express) {
  app.post('/api/packing-solver/search', async (req, res) => {
    const parsed = packingSearchSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: 'Invalid packing settings.' });
    const request = parsed.data;
    try { validatePackingRequest(request); }
    catch (error) { return res.status(400).json({ message: (error as Error).message }); }
    if (occupied) return res.status(429).json({ message: 'PackingSolver is busy with another search. Try again shortly.' });
    const ip = req.ip ?? req.socket.remoteAddress ?? 'unknown';
    const now = Date.now();
    recent.forEach((entry, key) => { if (now - entry.since > 60000) recent.delete(key); });
    const entry = recent.get(ip) ?? { since: now, count: 0 };
    if (entry.count >= 12 || (!recent.has(ip) && recent.size >= 1000))
      return res.status(429).json({ message: 'Too many packing starts. Wait a minute and try again.' });
    recent.set(ip, { ...entry, count: entry.count + 1 });
    occupied = true;
    const root = path.resolve(import.meta.dirname, 'packing-solver');
    try {
      await Promise.all(['runner.cjs', 'packingsolver.cjs', 'packingsolver.wasm'].map(name => access(path.join(root, name))));
    } catch {
      occupied = false;
      return res.status(503).json({ message: 'PackingSolver is not prepared. Restart the application to prepare its reviewed runtime.' });
    }
    if (res.destroyed) { occupied = false; return; }
    res.status(200).set({
      'Content-Type': 'application/x-ndjson',
      'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no',
    });
    res.flushHeaders();
    let ended = false;
    const child = fork(path.join(root, 'runner.cjs'), [], {
      execArgv: ['--max-old-space-size=256'],
      stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
      env: { PATH: process.env.PATH, NODE_ENV: 'production' },
    });
    const write = (event: PackingSearchEvent) => {
      if (!res.destroyed && !res.writableEnded) {
        // Slow/disconnected consumers cannot build an unbounded response buffer.
        if (res.writableLength > 100_000) { child.kill('SIGKILL'); res.destroy(); return; }
        res.write(`${JSON.stringify(event)}\n`);
      }
    };
    const finish = () => {
      if (ended) return;
      ended = true;
      if (!res.destroyed && !res.writableEnded) res.end();
      child.kill('SIGKILL');
    };
    const timeout = setTimeout(() => {
      write({ type: 'error', message: 'PackingSolver reached its safety time limit. The best received layout was kept.' });
      finish();
    }, (request.timeLimitSeconds + 15) * 1000);
    const heartbeat = setInterval(() => write({ type: 'status', message: 'PackingSolver is searching; camera and appearance controls remain available…' }), 5000);
    child.stderr?.on('data', () => {}); // Drain diagnostics; do not expose runtime paths.
    child.on('message', (raw: any) => {
      if (ended || !raw || !['status', 'solution', 'done', 'error'].includes(raw.type)) return;
      if (raw.type === 'solution' || (raw.type === 'done' && raw.solution)) {
        try {
          const solution = raw.solution;
          if (!Array.isArray(solution.placements) || solution.placements.length > request.options.maxPieces
            || solution.placements.length < request.options.minPieces) throw new Error('Invalid solution');
          const coverage = validatePackingPlacements(solution.placements, request.options.gridSize);
          if (coverage !== solution.coverage) throw new Error('Invalid coverage');
        } catch { write({ type: 'error', message: 'An invalid solver result was rejected. Your last layout was kept.' }); finish(); return; }
      }
      write(raw);
      if (raw.type === 'done' || raw.type === 'error') finish();
    });
    child.on('error', () => { write({ type: 'error', message: 'PackingSolver could not start. Your layout was kept.' }); finish(); });
    child.on('exit', () => {
      occupied = false;
      clearTimeout(timeout);
      clearInterval(heartbeat);
      if (!ended) { write({ type: 'error', message: 'PackingSolver stopped unexpectedly. Your last layout was kept.' }); finish(); }
    });
    res.on('close', () => { finish(); });
    child.send({ type: 'start', request });
  });
}
