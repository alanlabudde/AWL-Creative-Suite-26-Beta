import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { Download, Undo2, Eraser, HelpCircle, X, Code2 } from 'lucide-react';
import './app6Controls.css';
import { FRAME_BAR_HEIGHT, computeFrameRect, placeBar, HELP_ITEMS } from './frameBarLayout';
import { ConwaySourcePanel } from './ConwaySourcePanel';
import { LtccSourcePanel } from './LtccSourcePanel';
import { PENDULUM_FRAME_SESSION_KEY } from '@/lib/ltcc/pendulum-source';

export interface FrameTopBarProps {
  canvasRef: MutableRefObject<HTMLCanvasElement | null>;
  torusOffsetRef: MutableRefObject<{ x: number; y: number }>;
  frameWidth: number;
  frameHeight: number;
  frameFormat: 'square' | 'hdtv';
  onFrameFormat: (f: 'square' | 'hdtv') => void;
  onJpeg95: () => void;
  /** Must snapshot first (existing saveSnapshot) so Undo restores. */
  onClear: () => void;
  onUndo: () => void;
  canUndo: boolean;
  onOpenWorkbench: (mode: 'classic' | 'ltcc', autoOpenConway?: boolean) => void;
}

export function FrameTopBar(p: FrameTopBarProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [help, setHelp] = useState(false);
  const [sourceOpen, setSourceOpen] = useState(false);
  const [ltccSourceOpen, setLtccSourceOpen] = useState(false);
  useEffect(() => {
    let id = 0;
    const sync = () => {
      const el = ref.current;
      if (el) {
        const r = computeFrameRect(p.canvasRef.current, p.torusOffsetRef.current, p.frameWidth, p.frameHeight);
        const pos = placeBar(r, window.innerWidth);
        el.style.transform = `translate(${Math.round(pos.left)}px, ${Math.round(pos.top)}px)`;
        el.style.width = `${Math.round(pos.width)}px`;
      }
      id = requestAnimationFrame(sync);
    };
    id = requestAnimationFrame(sync);
    return () => cancelAnimationFrame(id);
  }, [p.canvasRef, p.torusOffsetRef, p.frameWidth, p.frameHeight]);

  const b = 'h-8 px-2 rounded text-xs font-semibold inline-flex items-center gap-1 touch-manipulation shrink-0';
  const openConway = () => {
    try {
      sessionStorage.setItem(PENDULUM_FRAME_SESSION_KEY, JSON.stringify({
        width: p.frameWidth, height: p.frameHeight,
      }));
    } catch {
      // The drawing document still carries its own dimensions if storage is unavailable.
    }
    p.onOpenWorkbench('ltcc', true);
  };
  return (
    <div ref={ref} className="a6-bar fixed z-40" style={{ left: 0, top: 0, height: FRAME_BAR_HEIGHT }} data-testid="frame-top-bar">
      <div className="flex items-center gap-1 h-full px-1 rounded-md overflow-x-auto"
        style={{ background: '#1d1a17', border: '1px solid #5a4a36' }}>
        <button type="button" className={`${b} a6-primary`} onClick={p.onJpeg95} data-testid="bar-jpeg95" title="Save JPEG 95%">
          <Download className="w-3.5 h-3.5" />JPEG95
        </button>
        {(['square', 'hdtv'] as const).map(f => (
          <button key={f} type="button" className={b} aria-pressed={p.frameFormat === f}
            onClick={() => p.onFrameFormat(f)} data-testid={`bar-frame-${f}`}>{f === 'square' ? 'Square' : 'HDTV'}</button>
        ))}
        <button type="button" className={`${b} a6-danger`} onClick={p.onClear} data-testid="bar-clear" title="Clear (Undo restores)">
          <Eraser className="w-3.5 h-3.5" />Clear
        </button>
        <button type="button" className={b} onClick={p.onUndo} disabled={!p.canUndo} data-testid="bar-undo" title="Undo">
          <Undo2 className="w-3.5 h-3.5" />Undo
        </button>
        <button type="button" className={`${b} a6-primary`} onClick={openConway}
          title="Open this drawing directly in Conway Way using LTCC"
          data-testid="button-open-conway">Conway</button>
        <button type="button" className={`${b} ml-auto`} aria-pressed={sourceOpen}
          onClick={() => { setHelp(false); setLtccSourceOpen(false); setSourceOpen(v => !v); }}
          data-testid="bar-source" title="Copy or download Conway Way source for Gemini">
          <Code2 className="w-3.5 h-3.5" />Source
        </button>
        <button type="button" className="h-8 px-2 rounded text-xs font-semibold inline-flex items-center touch-manipulation shrink-0 a6-primary" aria-pressed={ltccSourceOpen}
          onClick={() => { setHelp(false); setSourceOpen(false); setLtccSourceOpen(v => !v); }}
          data-testid="bar-ltcc-source" title="Copy or download the Chaotic Pendulums to LTCC source handoff">
          Shit Box LTCC
        </button>
        <button type="button" className={b} aria-pressed={help}
          onClick={() => { setSourceOpen(false); setLtccSourceOpen(false); setHelp(v => !v); }}
          data-testid="bar-help" aria-label="Help"><HelpCircle className="w-4 h-4" /></button>
      </div>
      {help && (
        <div role="dialog" aria-label="Quick guide" data-testid="panel-help"
          className="absolute right-0 mt-1 w-[min(360px,92vw)] p-3 rounded-md text-xs grid gap-2"
          style={{ background: '#231f1b', color: '#f6e7c8', border: '1px solid #e8b04a', maxHeight: '70dvh', overflowY: 'auto' }}>
          <div className="flex justify-between items-center">
            <b className="text-sm">Quick guide</b>
            <button type="button" className="h-7 w-7 rounded inline-flex items-center justify-center" onClick={() => setHelp(false)} aria-label="Close help" data-testid="button-close-help"><X className="w-4 h-4" /></button>
          </div>
          {HELP_ITEMS.map(([t, d]) => <p key={t}><b style={{ color: '#f0c060' }}>{t}.</b> {d}</p>)}
        </div>
      )}
      {sourceOpen && <ConwaySourcePanel onClose={() => setSourceOpen(false)} />}
      {ltccSourceOpen && <LtccSourcePanel onClose={() => setLtccSourceOpen(false)} />}
    </div>
  );
}
