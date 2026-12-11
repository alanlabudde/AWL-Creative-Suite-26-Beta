import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type MutableRefObject } from 'react';
import type { GridPacket } from '@/lib/conway-way/geometry';

type Capture = () => GridPacket;
const SourceContext = createContext<MutableRefObject<Capture | null> | null>(null);
export function HeisenbergVectorProvider({ children }: { children: ReactNode }) {
  const source = useRef<Capture | null>(null);
  return <SourceContext.Provider value={source}>{children}</SourceContext.Provider>;
}

/** Each mounted renderer supplies its current projection, not a stale initial patch. */
export function useHeisenbergVectorSource() {
  const host = useContext(SourceContext), capture = useRef<Capture | null>(null);
  useEffect(() => {
    if (!host) return;
    const read = () => {
      if (!capture.current) throw new Error('The drawing is not ready yet. Wait for it to appear, then export again.');
      return capture.current();
    };
    host.current = read;
    return () => { if (host.current === read) host.current = null; };
  }, [host]);
  return capture;
}

export function HeisenbergConwayExport({ enabled }: { enabled: boolean }) {
  const source = useContext(SourceContext), dialog = useRef<HTMLDialogElement>(null);
  const [status, setStatus] = useState(''), [fallback, setFallback] = useState('');
  const [revision, setRevision] = useState(0), [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [resolution, setResolution] = useState(50);
  const buttonStyle = { minHeight: 44, padding: '7px 10px', borderRadius: 6, border: '1px solid #5eead4', color: '#d1fae5', background: '#134e4a', cursor: 'pointer' };
  async function transfer(copy: boolean) {
    setBusy(true); setFailed(false); setStatus('Preparing visible vector geometry…'); setFallback('');
    try {
      // Let the pressed state paint before serializing a large live patch.
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      if (!enabled || !source?.current) throw new Error('This mode has no exportable polygon or line geometry. Choose a tiling or geometric system.');
      const packet = source.current();
      if (packet.segments.length > 700 && !window.confirm(
        `This export has ${packet.segments.length.toLocaleString()} segments. Building its polygons may take a while on an older device. Continue?`,
      )) { setStatus('Export cancelled. Your drawing is unchanged.'); return; }
      const text = JSON.stringify(packet);
      if (copy) {
        try { await navigator.clipboard.writeText(text); setStatus(`Copied ${packet.segments.length} vector segments and the frame.`); }
        catch { setFallback(text); setStatus('Clipboard unavailable. Select and copy the export text below.'); }
      } else {
        try {
          sessionStorage.setItem('awl-conway-way-source-grid-v1', text);
          sessionStorage.setItem('awl-conway-way-grid-v1', text);
        }
        catch { setFallback(text); throw new Error('Browser storage is unavailable. Copy the export text below and paste it into Conway Way.'); }
        setRevision(v => v + 1);
         if (!dialog.current) throw new Error('The Conway window is not ready. Try opening it again.');
         dialog.current.showModal();
        setStatus(`Exported ${packet.segments.length} vector segments. Conway Way is inside Heisenberg; close its window to return.`);
      }
    } catch (error) { setFailed(true); setStatus(`Export not completed: ${error instanceof Error ? error.message : String(error)}`); }
    finally { setBusy(false); }
  }
  return <section aria-label="Conway Way export" style={{ display: 'grid', gap: 6 }}>
    <label style={{ display: 'grid', gap: 2, maxWidth: 380, color: '#d1fae5', fontSize: 12 }}>
      <span>Conway input detail: <b>{resolution}%</b></span>
      <input type="range" min={0} max={100} step={1} value={resolution}
        aria-label="Conway input resolution"
        onChange={event => setResolution(Number(event.target.value))}
        style={{ width: '100%', accentColor: '#5eead4' }}
        data-testid="slider-heisenberg-conway-resolution" />
      <small style={{ opacity: .8 }}>Lower keeps fewer nearly-straight points · 50% balanced default</small>
    </label>
    <button type="button" style={buttonStyle} disabled={!enabled || busy} onClick={() => transfer(false)} data-testid="button-heisenberg-conway-export">
      {busy ? 'Preparing…' : 'Open Grid in Conway Way'}
    </button>
    {!!status && <span role={failed ? 'alert' : 'status'} style={{ color: failed ? '#fee2e2' : '#a7f3d0',
      background: failed ? '#7f1d1d' : undefined, border: failed ? '1px solid #f87171' : undefined,
      padding: failed ? 8 : undefined, borderRadius: 5, overflowWrap: 'anywhere' }}>{status}</span>}
    <button type="button" style={{ ...buttonStyle, background: '#172b38', borderColor: '#38bdf8' }} disabled={!enabled || busy} onClick={() => transfer(true)}>Copy Grid</button>
    {!enabled && <span>This field/image mode has no vector edges to export.</span>}
    {!!revision && <button type="button" style={buttonStyle} onClick={() => dialog.current?.showModal()}>Reopen Conway Way window</button>}
    {!!fallback && <textarea aria-label="Vector export to copy" readOnly value={fallback} onFocus={e => e.currentTarget.select()} style={{ width: '100%', minHeight: 90 }} />}
    <dialog ref={dialog} aria-label="Conway Way inside Heisenberg" style={{
      position: 'fixed', inset: 0, margin: 'auto', padding: 0, width: 'calc(100vw - 16px)', height: 'calc(100dvh - 16px)',
      maxWidth: 1600, maxHeight: 'none', border: '2px solid #5eead4', borderRadius: 10, background: '#f6f2e9',
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 12px', background: '#103e3a', color: '#e1fff6', height: 56, boxSizing: 'border-box' }}>
        <strong>Conway Way · Heisenberg</strong>
        <button type="button" style={buttonStyle} onClick={() => dialog.current?.close()}>Close window</button>
      </div>
      {!!revision && <iframe key={revision} title="Conway Way polygon and vertex workbench" src={`${import.meta.env.BASE_URL}conway-way?embedded=1&source=heisenberg&revision=${revision}&mode=ltcc&resolution=${resolution}`} style={{ display: 'block', width: '100%', height: 'calc(100% - 56px)', border: 0 }} />}
    </dialog>
  </section>;
}
