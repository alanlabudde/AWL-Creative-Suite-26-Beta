import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { DocumentHistory, parseDrawingDocument, validateDrawingSettings, type DrawingRecorder } from '@/lib/conway-way/drawing/document';
import { prepareDrawingAsync } from '@/lib/conway-way/drawing/client';
import { defaultDrawingSettings, type DrawingSettings, type PreparedDrawing, type RibbonSettings } from '@/lib/conway-way/drawing/types';
import { prepareLtccDrawingAsync } from '@/lib/ltcc/drawing-simplification-client';
import {
  isLtccToHostSimplificationMessage, LTCC_SIMPLIFICATION_MESSAGE_SOURCE,
  type HostToLtccSimplificationMessage,
} from '@/lib/ltcc/simplification-messages';
import {
  PENDULUM_FRAME_SESSION_KEY, PENDULUM_SOURCE_SESSION_KEY, parsePendulumFrame,
  pendulumReductionFromTolerance, pendulumToleranceFromReduction,
} from '@/lib/ltcc/pendulum-source';

const SESSION_KEY = 'awl-conway-way-grid-v1';
const SOURCE_SESSION_KEY = 'awl-conway-way-source-grid-v1';
const SAVE_FORMAT = 'awl-drawing-workbench';

type Props = {
  recorder: DrawingRecorder; onClose: () => void;
  initialMode?: 'classic' | 'ltcc';
  /** When true, prepare the current drawing and open Conway Way immediately. */
  autoOpenConway?: boolean;
  /** Host-owned settings (e.g. shared with the live Railroad view). */
  initialSettings?: DrawingSettings;
  onSettingsChange?: (settings: DrawingSettings) => void;
};

const ink = '#f6e7c8', amber = '#e8b04a', panel = '#231f1b', line = '#5a4a36';
const btn: CSSProperties = { minHeight: 36, padding: '5px 10px', borderRadius: 6, border: `1px solid ${amber}`,
  background: '#3a2f22', color: ink, cursor: 'pointer', fontSize: 13 };
const label: CSSProperties = { display: 'grid', gap: 2, fontSize: 12 };
const box: CSSProperties = { border: `1px solid ${line}`, borderRadius: 8, padding: 10, display: 'grid', gap: 8 };

/** Slider that commits one history entry per gesture (pointer up, key up, blur). */
function Num({ name, value, min, max, step, onLive, onCommit }: {
  name: string; value: number; min: number; max: number; step: number;
  onLive: (v: number) => void; onCommit: () => void;
}) {
  return <label style={label}>
    <span>{name}: <b>{value}</b></span>
    <input type="range" min={min} max={max} step={step} value={value}
      onChange={e => onLive(Number(e.target.value))}
      onPointerUp={onCommit} onKeyUp={onCommit} onBlur={onCommit} />
  </label>;
}

export default function DrawingWorkbench({ recorder, onClose, initialMode = 'ltcc', autoOpenConway = false, initialSettings, onSettingsChange }: Props) {
  const historyRef = useRef<DocumentHistory<DrawingSettings> | null>(null);
  if (!historyRef.current) historyRef.current = new DocumentHistory<DrawingSettings>(initialSettings ?? defaultDrawingSettings);
  const history = historyRef.current;
  const [settings, setSettings] = useState<DrawingSettings>(history.value);
  const [, bumpHistory] = useState(0);
  const [revision, setRevision] = useState(recorder.revision);
  const [preview, setPreview] = useState<PreparedDrawing | null>(null);
  /** Inputs (settings + record revision) the shown preview was completed for. */
  const [previewKey, setPreviewKey] = useState('');
  const [cancelledKey, setCancelledKey] = useState('');
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [heavyRetry, setHeavyRetry] = useState(false);
  const [status, setStatus] = useState('');
  const [fallback, setFallback] = useState('');
  const [conwayRevision, setConwayRevision] = useState(0);
  const [conwayMode, setConwayMode] = useState<'classic' | 'ltcc'>(initialMode);
  const [showConway, setShowConway] = useState(false);
  const openConwayWhenReady = useRef(false);
  const jobRef = useRef<{ cancel: () => void } | null>(null);
  const conwayFrameRef = useRef<HTMLIFrameElement | null>(null);
  const lastSentConwayKeyRef = useRef('');
  const packetMessageRevisionRef = useRef(0);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const revisionRef = useRef(revision);
  const onSettingsChangeRef = useRef(onSettingsChange);
  onSettingsChangeRef.current = onSettingsChange;
  useEffect(() => {
    if (showConway && conwayRevision > 0 && conwayMode === 'ltcc') return;
    if (!initialSettings || JSON.stringify(settingsRef.current) === JSON.stringify(initialSettings)) return;
    settingsRef.current = initialSettings;
    setSettings(initialSettings);
  }, [initialSettings, showConway, conwayRevision, conwayMode]);
  // Report every settings change (live slider moves included) so the host's live view agrees.
  useEffect(() => { onSettingsChangeRef.current?.(settings); }, [settings]);
  revisionRef.current = revision;

  // The direct Conway entry sends the untouched vector master and its current
  // profile. LTCC owns simplification and polygon preparation after this point.
  useEffect(() => {
    if (!autoOpenConway) return;
    const source = recorder.document;
    if (!source.strokes.length) {
      setStatus('Draw something first; Conway Way needs a retained vector drawing.');
      setShowConway(false);
      return;
    }
    let document = source;
    try {
      const rawFrame = sessionStorage.getItem(PENDULUM_FRAME_SESSION_KEY);
      if (rawFrame) {
        const frame = parsePendulumFrame(JSON.parse(rawFrame));
        if (frame) {
          document = { ...source, width: frame.width, height: frame.height };
        }
      }
      sessionStorage.setItem(PENDULUM_SOURCE_SESSION_KEY, JSON.stringify({
        format: 'awl-ltcc-pendulum-source',
        version: 1,
        document,
        settings: settingsRef.current,
        reduction: pendulumReductionFromTolerance(settingsRef.current.tolerance),
      }));
      sessionStorage.removeItem(SESSION_KEY);
      sessionStorage.removeItem(SOURCE_SESSION_KEY);
    } catch (error) {
      setStatus(`Could not pass the retained vector drawing to Conway Way: ${error instanceof Error ? error.message : String(error)}`);
      setShowConway(false);
      return;
    }
    setConwayRevision(current => current || 1);
    setShowConway(true);
    setStatus('Opening Conway Way with the full retained drawing.');
  }, [autoOpenConway, recorder.document]);

  // Throttled subscription: physics may record many samples per frame.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const off = recorder.subscribe(() => {
      if (timer) return;
      timer = setTimeout(() => { timer = null; setRevision(recorder.revision); }, 250);
    });
    return () => { off(); if (timer) clearTimeout(timer); };
  }, [recorder]);

  const runPreview = useCallback((heavy: boolean) => {
    jobRef.current?.cancel();
    const doc = recorder.document;
    const key = `${revisionRef.current}|${JSON.stringify(settingsRef.current)}|${conwayMode}`;
    setCancelledKey('');
    if (!doc.strokes.length) { setPreview(null); setPreviewKey(key); setProgress(''); setError(''); return; }
    setError(''); setHeavyRetry(false); setProgress(heavy ? 'Heavy attempt running…' : 'Preparing preview…');
    const job = conwayMode === 'ltcc'
      ? prepareLtccDrawingAsync(doc, settingsRef.current, { heavy, onProgress: setProgress })
      : prepareDrawingAsync(doc, settingsRef.current, { heavy, onProgress: setProgress });
    jobRef.current = job;
    job.promise.then((result: PreparedDrawing) => {
      if (jobRef.current !== job) return;
      setPreview(result); setPreviewKey(key); setProgress(''); jobRef.current = null;
      if (openConwayWhenReady.current) {
        openConwayWhenReady.current = false;
        transferPacketToConway(result.packet, result.cells);
      }
    }, (err: unknown) => {
      if (jobRef.current !== job) return;
      jobRef.current = null; setProgress('');
      const wasOpeningConway = openConwayWhenReady.current;
      openConwayWhenReady.current = false;
      if (wasOpeningConway) setShowConway(false);
      const text = err instanceof Error ? err.message : String(err);
      if (/cancel/i.test(text)) return;
      setError(`${text} The last completed preview is kept.`);
      setHeavyRetry(!heavy && /limit|heavy|retry/i.test(text));
    });
  }, [recorder, conwayMode]);

  // Debounced live preview of the input; the last completed preview stays visible meanwhile.
  const currentKey = `${revision}|${JSON.stringify(settings)}|${conwayMode}`;
  const stale = !!preview && previewKey !== currentKey;
  useEffect(() => {
    if (autoOpenConway) return;
    // A cancel holds until the inputs actually change or the user explicitly retries.
    if (cancelledKey === currentKey || previewKey === currentKey) return;
    const t = setTimeout(() => runPreview(false), 350);
    return () => clearTimeout(t);
  }, [autoOpenConway, currentKey, cancelledKey, previewKey, runPreview]);
  const cancelPreview = () => {
    jobRef.current?.cancel(); jobRef.current = null;
    setCancelledKey(currentKey); setProgress('');
    setStatus('Preview cancelled. The older picture stays visible but cannot be sent until a preview completes for the current inputs.');
  };
  useEffect(() => () => jobRef.current?.cancel(), []);

  const live = (next: DrawingSettings) => { settingsRef.current = next; setSettings(next); };
  const commit = () => {
    if (JSON.stringify(history.value) === JSON.stringify(settingsRef.current)) return;
    history.commit(settingsRef.current); bumpHistory(v => v + 1);
  };
  const setNow = (next: DrawingSettings) => { setSettings(next); settingsRef.current = next; commit(); };
  const ribbon = (patch: Partial<RibbonSettings>) => ({ ...settings, ribbon: { ...settings.ribbon, ...patch } });
  const undoSettings = () => { if (history.undo()) { setSettings(history.value); bumpHistory(v => v + 1); } };
  const redoSettings = () => { if (history.redo()) { setSettings(history.value); bumpHistory(v => v + 1); } };

  const transferPacketToConway = (packet: PreparedDrawing['packet'], cells: number) => {
    const text = JSON.stringify(packet);
    try { sessionStorage.setItem(SESSION_KEY, text); }
    catch { setShowConway(false); setFallback(text); setStatus('Browser storage is unavailable. Copy the drawing JSON below and paste it into Conway Way.'); return; }
    try { sessionStorage.setItem(SOURCE_SESSION_KEY, text); }
    catch { /* The prepared packet remains available through the regular transfer key. */ }
    lastSentConwayKeyRef.current = `${revisionRef.current}|${JSON.stringify(settingsRef.current)}|${conwayMode}`;
    const existingFrame = conwayRevision > 0 && conwayMode === 'ltcc' && conwayFrameRef.current?.contentWindow;
    if (existingFrame) {
      const message: HostToLtccSimplificationMessage = {
        source: LTCC_SIMPLIFICATION_MESSAGE_SOURCE,
        type: 'prepared-update',
        revision: ++packetMessageRevisionRef.current,
      };
      existingFrame.postMessage(message, window.location.origin);
    }
    setConwayRevision(v => v + 1);
    setShowConway(true);
    setStatus(`Sent ${packet.segments.length} segments (${cells} cells) to Conway Way.`);
  };

  const selectConwayWay = () => {
    if (conwayRevision) {
      setShowConway(true);
      return;
    }
    if (preview && !stale) {
      transferPacketToConway(preview.packet, preview.cells);
      return;
    }
    if (!recorder.document.strokes.length) {
      setStatus('Draw something first; Conway Way needs a vector drawing to open.');
      return;
    }
    openConwayWhenReady.current = true;
    setShowConway(true);
    setStatus('Preparing the current drawing, then opening Conway Way…');
    runPreview(false);
  };

  const sendToConway = async (copy: boolean) => {
    setFallback('');
    if (!preview || stale) { setStatus('The preview is not current. Wait for it to finish (or press Retry preview), then try again.'); return; }
    const text = JSON.stringify(preview.packet);
    if (copy) {
      try { await navigator.clipboard.writeText(text); setStatus(`Copied ${preview.packet.segments.length} segments.`); }
      catch { setFallback(text); setStatus('Clipboard unavailable. Select and copy the text below.'); }
      return;
    }
    if (conwayRevision && !window.confirm('Rebuild Conway Result replaces the drawing loaded in the Conway window with this preview. Its current recipe and result there will be reset. Continue?')) {
      return;
    }
    transferPacketToConway(preview.packet, preview.cells);
  };

  useEffect(() => {
    const onMessage = (event: MessageEvent<unknown>) => {
      if (event.origin !== window.location.origin || event.source !== conwayFrameRef.current?.contentWindow ||
          !isLtccToHostSimplificationMessage(event.data)) return;
      const message = event.data;
      if (message.type === 'detail-change') {
        const next = { ...settingsRef.current, tolerance: pendulumToleranceFromReduction(message.reduction) };
        settingsRef.current = next;
        setSettings(next);
        if (message.commit && JSON.stringify(history.value) !== JSON.stringify(next)) {
          history.commit(next);
          bumpHistory(value => value + 1);
        }
        return;
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [history]);

  useEffect(() => {
    if (autoOpenConway || !showConway || !conwayRevision || conwayMode !== 'ltcc' || !preview || stale || progress) return;
    const key = `${revision}|${JSON.stringify(settings)}|${conwayMode}`;
    if (lastSentConwayKeyRef.current === key) return;
    const text = JSON.stringify(preview.packet);
    try {
      sessionStorage.setItem(SESSION_KEY, text);
      sessionStorage.setItem(SOURCE_SESSION_KEY, text);
    } catch (storageError) {
      setStatus(`Could not update LTCC input: ${storageError instanceof Error ? storageError.message : String(storageError)}`);
      return;
    }
    lastSentConwayKeyRef.current = key;
    const message: HostToLtccSimplificationMessage = {
      source: LTCC_SIMPLIFICATION_MESSAGE_SOURCE,
      type: 'prepared-update',
      revision: ++packetMessageRevisionRef.current,
    };
    conwayFrameRef.current?.contentWindow?.postMessage(message, window.location.origin);
  }, [autoOpenConway, showConway, conwayRevision, conwayMode, preview, stale, progress, revision, settings]);

  const save = () => {
    const text = JSON.stringify({ format: SAVE_FORMAT, version: 1, document: recorder.document, settings }, null, 1);
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = `awl-drawing-${Date.now()}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    setStatus('Saved master drawing and settings.');
  };
  const load = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 40_000_000) { setStatus(`Load failed: ${file.name} is ${(file.size / 1e6).toFixed(1)} MB; the limit is 40 MB. Previous drawing kept.`); return; }
    try {
      const data = JSON.parse(await file.text());
      const wrapped = data && data.format === SAVE_FORMAT;
      if (wrapped && data.version !== 1) throw new Error(`Unsupported workbench version ${data.version}.`);
      const doc = parseDrawingDocument(JSON.stringify(wrapped ? data.document : data));
      const nextSettings = wrapped && data.settings ? validateDrawingSettings(data.settings) : settings;
      recorder.load(doc);
      setNow(nextSettings);
      setRevision(recorder.revision);
      setStatus(`Loaded ${doc.strokes.length} strokes. The canvas painting is unchanged; only the vector record was replaced.`);
    } catch (err) { setStatus(`Load failed: ${err instanceof Error ? err.message : String(err)}. Previous drawing kept.`); }
  };

  // Partition edges come precomputed from the worker graph (no synchronous geometry on the UI thread).
  const partitionLines = ((preview as (PreparedDrawing & { previewPartitions?: { a: { x: number; y: number }; b: { x: number; y: number } }[] }) | null)
    ?.previewPartitions) ?? [];
  const fills = preview?.packet.polygonFills;
  const doc = recorder.document;
  const vb = `0 0 ${doc.width} ${doc.height}`;
  const r = settings.ribbon;
  const fullModuleDisplay = showConway && conwayRevision > 0;
  return <div role="dialog" aria-label="Drawing to Conway workbench" style={{ position: 'fixed', inset: 0, zIndex: 80,
    background: 'rgba(20,16,12,.82)', display: 'grid', placeItems: 'center', padding: 8 }}>
    <div style={{ background: panel, color: ink, border: `2px solid ${amber}`, borderRadius: 10,
      width: fullModuleDisplay ? 'min(1600px,100%)' : 'min(1200px,100%)',
      height: fullModuleDisplay ? 'calc(100dvh - 16px)' : undefined,
      maxHeight: 'calc(100dvh - 16px)', overflow: fullModuleDisplay ? 'hidden' : 'auto',
      padding: fullModuleDisplay ? 8 : 12, display: 'grid',
        gridTemplateRows: fullModuleDisplay ? 'auto minmax(0, 1fr)' : undefined, gap: 10, fontSize: 13 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <strong style={{ fontSize: 16 }}>{autoOpenConway ? 'Conway Way' : 'Drawing to Conway'}</strong>
        <div role="group" aria-label="Conway engine" style={{ display: 'flex', gap: 4 }}>
          {(['classic', 'ltcc'] as const).map(mode => <button key={mode} type="button"
            style={{ ...btn, background: conwayMode === mode ? amber : '#3a2f22', color: conwayMode === mode ? '#231f1b' : ink }}
            aria-pressed={conwayMode === mode} onClick={() => setConwayMode(mode)}
            title={mode === 'ltcc' ? 'LaBudde TRUCHET curvilinear Conway' : 'Classic Conway Way'}
            data-testid={`button-workbench-engine-${mode}`}>{mode === 'ltcc' ? 'LTCC' : 'Classic'}</button>)}
        </div>
        {conwayMode !== 'ltcc' && <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, flex: '1 1 260px', maxWidth: 420 }}
          data-testid="workbench-header-simplify">
          <span style={{ whiteSpace: 'nowrap' }}>Simplification <b>{Math.round(settings.tolerance / 20 * 100)}%</b></span>
          <input type="range" min={0} max={100} step={1}
            value={Math.round(settings.tolerance / 20 * 100)} style={{ flex: 1, accentColor: amber }}
            onChange={e => live({ ...settings, tolerance: 20 * Number(e.target.value) / 100 })}
            onPointerUp={commit} onKeyUp={commit} onBlur={commit} data-testid="slider-workbench-header-simplify" />
          <span style={{ opacity: .7, fontSize: 10, whiteSpace: 'nowrap' }}>Higher removes more points</span>
          <span style={{ opacity: .75, fontSize: 11, whiteSpace: 'nowrap' }}>{progress ? 'Updating...' : stale ? 'Stale' : 'Preview current'}</span>
        </label>}
        {fullModuleDisplay && !autoOpenConway && <button type="button" style={{ ...btn, background: amber, color: '#231f1b' }}
          disabled={!preview || stale || !!progress}
          onClick={() => sendToConway(false)}
          data-testid="button-update-conway-embedded">
          Update Conway
        </button>}
        <button type="button" style={btn} onClick={onClose} data-testid="button-workbench-close">Close</button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: fullModuleDisplay ? 'minmax(0, 1fr)' : 'repeat(auto-fit,minmax(300px,1fr))',
        gap: 10, minHeight: fullModuleDisplay ? 0 : undefined }}>
        {!fullModuleDisplay && <div style={{ display: 'grid', gap: 10, alignContent: 'start' }}>
          <section style={box} aria-label="Vector record">
            <b>Vector record</b>
            <span role="status">Frame {doc.width} x {doc.height} ({doc.width === doc.height ? 'square' : `${(doc.width / doc.height).toFixed(3)}:1`}). {doc.strokes.length} strokes,
              {' '}{doc.strokes.reduce((n, s) => n + s.points.length, 0)} points. {recorder.status}</span>
            <span style={{ opacity: .8 }}>Captures centerlines from manual lines, arcs, Enso strokes (with sampled style colors), pendulums,
              gravity pens, auto-draw lines, Kolam loops and Recursive Enso output. Bristles, stamps, smears, filters and imported images stay
              raster only and are not part of this record. Artwork painted before this session has no vectors.</span>
            {doc.rasterNotice && <span style={{ color: '#f3b27a' }}>{doc.rasterNotice}</span>}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button type="button" style={btn} disabled={!recorder.canUndo}
                onClick={() => { recorder.undo(); setRevision(recorder.revision); }}>Undo vector stroke</button>
              <button type="button" style={btn} disabled={!recorder.canRedo}
                onClick={() => { recorder.redo(); setRevision(recorder.revision); }}>Redo vector stroke</button>
              <button type="button" style={btn} onClick={save}>Save drawing</button>
              <label style={{ ...btn, display: 'inline-flex', alignItems: 'center' }}>Load drawing
                <input type="file" accept=".json,application/json" hidden onChange={e => { load(e.target.files?.[0]); e.target.value = ''; }} />
              </label>
            </div>
            <span style={{ opacity: .7, fontSize: 11 }}>Vector Undo here does not erase paint. Canvas Undo and Clear keep the record in step automatically.</span>
          </section>

          <section style={box} aria-label="Path detail">
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <b>Path detail</b>
              <span style={{ display: 'flex', gap: 4 }}>
                <button type="button" style={btn} disabled={!history.canUndo} onClick={undoSettings}>Undo</button>
                <button type="button" style={btn} disabled={!history.canRedo} onClick={redoSettings}>Redo</button>
              </span>
            </div>
            <span style={{ fontSize: 11, opacity: .75 }}>Simplify tolerance is in the header, beside the preview status.</span>
            <Num name="Minimum feature size (px, opt-in)" value={settings.minimumFeature} min={0} max={40} step={0.5}
              onLive={v => live({ ...settings, minimumFeature: v })} onCommit={commit} />
            <label><input type="checkbox" checked={settings.removeTinyLoops}
              onChange={e => setNow({ ...settings, removeTinyLoops: e.target.checked })} /> Remove tiny loops</label>
            <label><input type="checkbox" checked={settings.sealNearbyEndpoints}
              onChange={e => setNow({ ...settings, sealNearbyEndpoints: e.target.checked })} />
              Seal only clear, unambiguous endpoint gaps</label>
            <Num name="Endpoint join distance (% of short frame side)" value={settings.endpointJoinPercent}
              min={0} max={5} step={0.25}
              onLive={v => live({ ...settings, endpointJoinPercent: v })} onCommit={commit} />
            <div style={{ display: 'flex', gap: 6 }}>
              {(['lines', 'ribbons'] as const).map(mode => <button key={mode} type="button" aria-pressed={settings.interpretation === mode}
                style={{ ...btn, background: settings.interpretation === mode ? amber : btn.background, color: settings.interpretation === mode ? '#231f1b' : ink }}
                onClick={() => setNow({ ...settings, interpretation: mode })}>
                {mode === 'lines' ? 'Lines and enclosed regions' : 'Ribbon polygons'}</button>)}
            </div>
          </section>

          {settings.interpretation === 'ribbons' && <section style={box} aria-label="Ribbon settings">
            <b>Ribbon geometry</b>
            <label style={label}>Width mode
              <select value={r.widthMode} onChange={e => setNow(ribbon({ widthMode: e.target.value as RibbonSettings['widthMode'] }))}>
                <option value="constant">Constant</option><option value="velocity">Velocity (recorded speed only)</option>
                <option value="curvature">Curvature</option>
              </select></label>
            <Num name="Width" value={r.width} min={1} max={120} step={1} onLive={v => live(ribbon({ width: v }))} onCommit={commit} />
            {r.widthMode !== 'constant' && <>
              <Num name="Minimum width" value={r.minWidth} min={0} max={120} step={1} onLive={v => live(ribbon({ minWidth: v }))} onCommit={commit} />
              <Num name="Maximum width" value={r.maxWidth} min={1} max={200} step={1} onLive={v => live(ribbon({ maxWidth: v }))} onCommit={commit} />
              <Num name="Smoothing" value={r.smoothing} min={0} max={1} step={0.05} onLive={v => live(ribbon({ smoothing: v }))} onCommit={commit} />
              <label><input type="checkbox" checked={r.reverse} onChange={e => setNow(ribbon({ reverse: e.target.checked }))} /> Reverse response</label>
            </>}
            <label style={label}>Crossbar spacing
              <select value={r.spacingMode} onChange={e => setNow(ribbon({ spacingMode: e.target.value as RibbonSettings['spacingMode'] }))}>
                <option value="regular">Regular</option><option value="golden">Golden ratio intervals</option>
              </select></label>
            {r.spacingMode === 'regular'
              ? <Num name="Spacing (px along path)" value={r.spacing} min={2} max={300} step={1} onLive={v => live(ribbon({ spacing: v }))} onCommit={commit} />
              : <>
                <Num name="Golden scale" value={r.spacing} min={2} max={300} step={1} onLive={v => live(ribbon({ spacing: v }))} onCommit={commit} />
                <Num name="Golden spread" value={r.goldenSpread} min={0} max={5} step={1} onLive={v => live(ribbon({ goldenSpread: v }))} onCommit={commit} />
                <Num name="Seed" value={r.seed} min={1} max={99999} step={1} onLive={v => live(ribbon({ seed: v }))} onCommit={commit} />
              </>}
            <Num name="Minimum gap" value={r.minGap} min={1} max={300} step={1} onLive={v => live(ribbon({ minGap: v }))} onCommit={commit} />
            <Num name="Maximum gap" value={r.maxGap} min={2} max={600} step={1} onLive={v => live(ribbon({ maxGap: v }))} onCommit={commit} />
            <span style={{ opacity: .7, fontSize: 11 }}>Gaps are distances along the centerline, not polygon areas.</span>
            <label><input type="checkbox" checked={r.taperTips} onChange={e => setNow(ribbon({ taperTips: e.target.checked }))} /> Taper end tips to points</label>
            <label style={label}>End cap
              <select value={r.cap} onChange={e => setNow(ribbon({ cap: e.target.value as RibbonSettings['cap'] }))}>
                <option value="butt">Butt</option><option value="square">Square</option>
              </select></label>
          </section>}
        </div>}

        <div style={{ display: 'grid', gap: 10, alignContent: fullModuleDisplay ? 'stretch' : 'start',
          gridTemplateRows: fullModuleDisplay ? 'auto minmax(0, 1fr)' : undefined, minHeight: fullModuleDisplay ? 0 : undefined }}>
          {!autoOpenConway && <div role="tablist" aria-label="Drawing workflow" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button type="button" style={{ ...btn, background: !showConway ? amber : btn.background, color: !showConway ? '#231f1b' : ink }}
              aria-pressed={!showConway} onClick={() => setShowConway(false)} data-testid="tab-drawing-preview">Drawing preview</button>
            <button type="button" style={{ ...btn, background: showConway ? amber : btn.background, color: showConway ? '#231f1b' : ink }}
              aria-pressed={showConway} onClick={selectConwayWay}
              data-testid="tab-conway-way">Conway Way</button>
          </div>}
          {showConway && conwayRevision ? <iframe ref={conwayFrameRef}
            key={conwayMode === 'ltcc' ? 'ltcc-shared-simplification' : `${conwayRevision}-classic`}
            title="Conway Way · Chaotic Pendulums"
            src={`${import.meta.env.BASE_URL}conway-way?embedded=1&source=pendulum&mode=${conwayMode}&modeControl=outer${autoOpenConway
              ? '&rawDrawing=1'
              : conwayMode === 'ltcc' ? '&torus=1&resolutionPrepared=1'
              : `&revision=${conwayRevision}&resolution=${Math.round(100 - pendulumReductionFromTolerance(settings.tolerance) / 10)}&resolutionPrepared=1`}`}
            onLoad={() => {
              if (conwayMode !== 'ltcc') return;
              const message: HostToLtccSimplificationMessage = {
                source: LTCC_SIMPLIFICATION_MESSAGE_SOURCE,
                type: 'detail-profile',
                reduction: pendulumReductionFromTolerance(settingsRef.current.tolerance),
              };
              conwayFrameRef.current?.contentWindow?.postMessage(message, window.location.origin);
            }}
            style={{ display: 'block', width: '100%', height: fullModuleDisplay ? '100%' : 'min(68dvh, 680px)',
              minHeight: fullModuleDisplay ? 0 : 320, border: 0, borderRadius: 6, background: '#f6f2e9' }} />
          : <section style={box} aria-label="Preview">
            {conwayMode !== 'ltcc' && <b>Working preview</b>}
            {conwayMode !== 'ltcc' && <svg viewBox={vb} style={{ width: '100%', aspectRatio: `${doc.width} / ${doc.height}`, background: '#14110e', borderRadius: 6 }}
              data-testid="svg-workbench-preview">
              <rect x={0} y={0} width={doc.width} height={doc.height} fill="none" stroke={line} strokeDasharray="6 4" />
              {preview?.packet.polygons?.map((poly, i) => <polygon key={`c${i}`} points={poly.map(p => `${p.x},${p.y}`).join(' ')}
                fill={fills?.[i]?.color ?? `hsl(${(i * 47) % 360} 45% 45% / .22)`}
                fillOpacity={fills?.[i] ? fills[i]!.opacity : undefined} stroke="none" />)}
              {preview?.packet.segments.map((sg, i) => <line key={`s${i}`} x1={sg.a.x} y1={sg.a.y} x2={sg.b.x} y2={sg.b.y}
                stroke={sg.color} strokeOpacity={sg.opacity ?? 1} strokeWidth={1.25} vectorEffect="non-scaling-stroke" />)}
              {partitionLines.map(({ a, b }, i) => <line key={`p${i}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y}
                stroke="#9fd3ff" strokeWidth={1.5} strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />)}
            </svg>}
            {!doc.strokes.length && <span>Nothing recorded yet. Draw on the canvas, run pendulums, or render Recursive Enso.</span>}
            {preview && conwayMode !== 'ltcc' && <span style={{ fontSize: 11, opacity: .8 }} data-testid="text-preview-legend">Shows the Conway packet: converted segments (ribbon outlines when Ribbon polygons is on), cells (source ring colours where retained; other negative spaces get indicative tints){partitionLines.length ? <>, and <span style={{ color: '#9fd3ff' }}>dashed blue partition lines ({partitionLines.length})</span> added only to split loop-surrounding regions</> : ''}.</span>}
            {preview && conwayMode !== 'ltcc' && <span data-testid="text-workbench-counts">Points {preview.sourcePoints} source / {preview.workingPoints} working
              {' '}· {preview.packet.segments.length} segments · {preview.cells} cells</span>}
            {conwayMode === 'ltcc' && preview && <span data-testid="text-workbench-counts">
              {preview.sourcePoints} recorded → {preview.workingPoints} working points · {preview.packet.segments.length} segments · {preview.cells} faces
            </span>}
            {stale && <span role="status" style={{ color: '#f3d27a' }}>Older preview shown (inputs changed). Open and Copy are disabled until it is current.</span>}
            {progress && <span role="status">{progress} <button type="button" style={btn} onClick={cancelPreview}>Cancel</button></span>}
            {cancelledKey === currentKey && !progress && <button type="button" style={btn} onClick={() => runPreview(false)}>Retry preview</button>}
            {error && <span role="alert" style={{ color: '#ffb4a0' }}>{error}</span>}
            {heavyRetry && <button type="button" style={btn} onClick={() => runPreview(true)}>Try heavy attempt</button>}
            {preview?.warnings.map((w, i) => <span key={i} style={{ color: '#f3d27a' }}>{w}</span>)}
          </section>}
          {!fullModuleDisplay && <section style={box} aria-label="Conway transfer">
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {conwayRevision > 0 && <button type="button" style={{ ...btn, background: amber, color: '#231f1b' }}
                disabled={!preview || stale} onClick={() => sendToConway(false)} data-testid="button-update-conway">
                Update Conway from current drawing</button>}
              <button type="button" style={btn} disabled={!preview || stale} onClick={() => sendToConway(true)}>Copy drawing JSON</button>
            </div>
            {conwayMode === 'ltcc' && <span style={{ opacity: .82, fontSize: 11 }}>
              LTCC uses the same simplification profile as the master drawing and preview. Every change rebuilds from the retained recorded paths.
            </span>}
            {conwayMode !== 'ltcc' && <span style={{ opacity: .75, fontSize: 11 }}>Changing detail updates this preview only. Use “Update Conway from current drawing” to replace the drawing already loaded in Conway Way.</span>}
            {status && <span role="status">{status}</span>}
            {fallback && <textarea readOnly value={fallback} onFocus={e => e.currentTarget.select()} style={{ minHeight: 90, color: '#111' }} />}
          </section>}
        </div>
      </div>
    </div>
  </div>;
}
