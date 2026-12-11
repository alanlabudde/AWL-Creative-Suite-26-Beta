import { useId, useState, type ReactNode } from 'react';

/** Hide the controls without unmounting them or changing the drawing/camera. */
export function HeisenbergControlWindow({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const contentId = useId();
  return (
    <section aria-label="Heisenberg controls" data-testid="heisenberg-control-window" style={{
      position: 'absolute', top: 52, left: 12, width: 244, maxWidth: 'calc(100vw - 24px)',
      maxHeight: 'calc(100dvh - 64px)', display: 'flex', flexDirection: 'column',
      background: 'rgba(5,7,10,0.92)', borderRadius: 8, color: '#fff',
      fontFamily: 'Inter, sans-serif', fontSize: 11, backdropFilter: 'blur(10px)',
      border: '1px solid rgba(255,255,255,0.18)', zIndex: 10, overflow: 'hidden',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', flexShrink: 0, background: '#172430' }}>
        <button type="button" aria-expanded={!collapsed} aria-controls={contentId}
          aria-label={collapsed ? 'Expand Heisenberg controls' : 'Collapse Heisenberg controls'}
          title={collapsed ? 'Show controls' : 'Hide controls'}
          data-testid="button-toggle-heisenberg-controls"
          onClick={() => setCollapsed(value => !value)}
          style={{ display: 'flex', alignItems: 'center', gap: 9, flex: 1, minWidth: 0,
            minHeight: 44, padding: '0 10px', border: 0, background: 'transparent',
            color: '#edf5ff', cursor: 'pointer', font: 'inherit', fontWeight: 700, textAlign: 'left' }}>
          <span aria-hidden="true" style={{ fontSize: 16 }}>{collapsed ? '▸' : '▾'}</span>
          <span style={{ fontSize: 10, letterSpacing: '.06em' }}>HEISENBERG CONTROLS</span>
        </button>
        <a href="/" aria-label="AWL suite home" style={{
          background: '#ea580c', color: '#fff', fontWeight: 700, fontSize: 10, marginRight: 8,
          padding: '5px 7px', borderRadius: 5, textDecoration: 'none', border: '1px solid #fb923c',
        }}>AWL</a>
      </div>
      <div id={contentId} hidden={collapsed} data-testid="heisenberg-control-content" style={{
        display: collapsed ? 'none' : 'flex', flexDirection: 'column', gap: 9,
        minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain', padding: 14,
      }}>
        {children}
      </div>
    </section>
  );
}
