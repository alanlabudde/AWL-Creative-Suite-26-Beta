import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronUp, GripHorizontal } from 'lucide-react';
import './app6Controls.css';
import { FRAME_TOP_RESERVE, resolvePanelPos } from './frameBarLayout';

/** Draggable, collapsible chrome. Children stay mounted when collapsed (display:none),
 *  so control state is preserved; the canvas is never resized. Each frame the rendered
 *  position is resolved against the toolbar's live rect so controls never sit under it. */
export function PanelChrome({ children }: { children: ReactNode }) {
  const want = useRef({ x: 8, y: FRAME_TOP_RESERVE + 4 });
  const shown = useRef({ x: -1, y: -1, bodyMax: -1 });
  const [collapsed, setCollapsed] = useState(false);
  const collapsedRef = useRef(collapsed);
  collapsedRef.current = collapsed;
  const rootRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ dx: number; dy: number } | null>(null);

  useEffect(() => {
    let id = 0;
    const sync = () => {
      const root = rootRef.current;
      if (root) {
        const barEl = document.querySelector('[data-testid="frame-top-bar"]');
        const bar = barEl ? barEl.getBoundingClientRect() : null;
        const vh = window.innerHeight;
        // Expanded collision uses the height the panel would occupy at its wanted spot.
        const body = bodyRef.current;
        const height = collapsedRef.current || !body ? 32 : 32 + Math.min(body.scrollHeight, vh);
        const r = resolvePanelPos(want.current, { width: root.offsetWidth, height }, bar, window.innerWidth, vh);
        const s = shown.current;
        if (r.x !== s.x || r.y !== s.y) root.style.transform = `translate(${Math.round(r.x)}px, ${Math.round(r.y)}px)`;
        if (body && r.bodyMax !== s.bodyMax) body.style.maxHeight = `${Math.round(r.bodyMax)}px`;
        shown.current = r;
      }
      id = requestAnimationFrame(sync);
    };
    id = requestAnimationFrame(sync);
    return () => cancelAnimationFrame(id);
  }, []);

  return (
    <div ref={rootRef} className="a6-panel fixed z-20 rounded-lg text-sm shadow-lg" data-testid="panel-controls"
      style={{ left: 0, top: 0, transform: `translate(8px, ${FRAME_TOP_RESERVE + 4}px)`, width: 'min(320px, calc(100vw - 16px))',
        border: '1px solid #5a4a36' }}>
      <div className="flex items-center h-8 px-2 gap-2 rounded-t-lg cursor-grab select-none"
        style={{ background: '#2b2520', touchAction: 'none', borderBottom: collapsed ? 'none' : '1px solid #5a4a36' }}
        data-testid="panel-drag-bar"
        onPointerDown={e => {
          if ((e.target as HTMLElement).closest('button')) return;
          drag.current = { dx: e.clientX - shown.current.x, dy: e.clientY - shown.current.y };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={e => { if (drag.current) want.current = { x: e.clientX - drag.current.dx, y: e.clientY - drag.current.dy }; }}
        onPointerUp={() => { drag.current = null; want.current = { x: shown.current.x, y: shown.current.y }; }}
        onPointerCancel={() => { drag.current = null; }}>
        <GripHorizontal className="w-4 h-4 text-[#c9bca6]" />
        <span className="text-[11px] font-semibold tracking-wide text-[#f6e7c8]">Controls</span>
        <button type="button" className="ml-auto h-7 w-7 rounded inline-flex items-center justify-center"
          style={{ background: '#3a332b', color: '#f6e7c8', border: '1px solid #7a664c' }}
          onClick={() => setCollapsed(c => !c)} aria-expanded={!collapsed}
          aria-label={collapsed ? 'Expand controls' : 'Collapse controls'} data-testid="button-collapse-controls">
          {collapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
        </button>
      </div>
      <div ref={bodyRef} className="p-4 overflow-y-auto" style={{ display: collapsed ? 'none' : 'block' }}>
        {children}
      </div>
    </div>
  );
}
