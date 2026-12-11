import { useEffect, useState } from 'react';
import type { TransformProblem } from '../lib/conway-way/useConwayHistory';

export default function ConwayTransformNotice({ problem, onClose, onTry, heavyRunning, onCancel }: {
  problem: TransformProblem | null; onClose: () => void; onTry: () => void;
  heavyRunning: boolean; onCancel: () => void;
}) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    setElapsed(0);
    if (!heavyRunning) return;
    const start = Date.now(), timer = setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [heavyRunning]);
  return <>
    {problem && <section className={`cw-operation-notice ${problem.kind}`} role="alert"
      aria-labelledby="cw-transform-problem-title" data-testid="notice-transform-problem">
      <h3 id="cw-transform-problem-title">
        {problem.kind === 'complexity' ? 'Too complex to run'
          : problem.kind === 'unsupported' ? 'Not available for this 2D operation' : 'Operation could not run'}
      </h3>
      <p>{problem.message}</p>
      {problem.kind === 'complexity' && <p>
        {problem.retryRecipe
          ? 'You can try the extended limits. It may still fail or slow the device.'
          : 'Reduce the input detail or select fewer polygon groups, then try again.'}
      </p>}
      {problem.kind === 'unsupported' && <p>Choose an operator tagged [2D]. No solid fallback was used.</p>}
      <p>The previous drawing and undo history are unchanged.</p>
      <div className="cw-row">
        <button className="cw-btn" onClick={onClose} data-testid="button-close-transform-notice">Dismiss</button>
        {problem.retryRecipe && <button className="cw-btn cw-btn-gold" onClick={onTry} data-testid="button-retry-heavy">Try extended limits</button>}
      </div>
    </section>}
    {heavyRunning && <div className="cw-heavy-running" role="status">
      <span>Trying heavier transform · {elapsed}s elapsed · up to 90s</span>
      <button className="cw-btn" onClick={onCancel} data-testid="button-cancel-heavy">Cancel</button>
    </div>}
  </>;
}
