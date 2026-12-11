import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import PolyhedronObjectPicker from '../PolyhedronObjectPicker';
import { buildPolyhedronLibraryGroups } from '../polyhedronLibrary';
import { assignNodeSource, nodeSource, type NodeAssignments } from './nodeAssignments';
import { createWorkshopClient } from './client';
import type { WorkshopMesh, CageKind } from './types';
import type { WorkshopCruncherMode as CruncherMode } from './types';
import { getCagePositions } from './cages';
import SdfPreview from './SdfPreview';
import BiomorphicPedalboard from './BiomorphicPedalboard';
import ObjectLibrary, { type StageLibraryItem } from './ObjectLibrary';
import ClassicScrollbar from './ClassicScrollbar';
import type { GrahamBellPaletteSnapshot } from './studioBackup';
import SaveObjectButton from './SaveObjectButton';
import { DEFAULT_BIOMORPHIC_CONFIG, type BiomorphicConfig } from './biomorphicWarp';
import {
  readStagedPolyhedra,
  OBJECT_SELECTION_CHANGED_EVENT,
  type StagedPolyhedron,
} from '../objectSelection';
import './sdf-workshop.css';

export interface SdfWorkshopProps {
  fallbackRecipe: string;
  stretch: [number, number, number];
  onClose: () => void;
  onSend: (mesh: WorkshopMesh) => void;
  stageItems?: StageLibraryItem[];
  onAddStage?: (mesh: WorkshopMesh, name: string) => void;
  onRemoveStage?: (id: string) => void;
  onClearStage?: () => void;
  libraryOpenRequest?: number;
  paletteSnapshot?: GrahamBellPaletteSnapshot;
  onRestorePalettes?: (palettes: GrahamBellPaletteSnapshot) => void;
}

const CAGES: { kind: CageKind; label: string; count: string }[] = [
  { kind: 'line', label: 'Line', count: '2' },
  { kind: 'triangle', label: 'Triangle', count: '3' },
  { kind: 'ring', label: 'Ring', count: '2-8' },
  { kind: 'tetrahedron', label: 'Tetra', count: '4' },
  { kind: 'cube', label: 'Cube', count: '8' },
  { kind: 'rhombic', label: 'Rhombic', count: '14' },
];

const FAST_RES = 24;
const initialWidth = () => Math.min(window.innerWidth - 16, Math.max(620, window.innerWidth * 0.65));
const isValidRecipe = (r: string) => typeof r === 'string' && /^[A-Za-z]/.test(r.trim()) && !r.includes(':');

function buildSequence(selection: StagedPolyhedron[], fallback: string): { recipe: string; label: string }[] {
  if (!selection.length) return [{ recipe: fallback, label: fallback }];
  // round-robin respecting counts
  const left = selection.map(s => ({ ...s, left: s.count }));
  const out: { recipe: string; label: string }[] = [];
  let any = true;
  while (any) {
    any = false;
    for (const s of left) if (s.left > 0) { out.push({ recipe: s.recipe, label: s.label || s.recipe }); s.left--; any = true; }
  }
  return out;
}

type Status = { state: 'idle' | 'working' | 'done' | 'error'; text: string };

export default function SdfWorkshop({ fallbackRecipe, stretch, onClose, onSend, ...libraryStage }: SdfWorkshopProps) {
  const captureThumbnail = useRef<() => string | undefined>(() => undefined);
  const [cage, setCage] = useState<CageKind>('cube');
  const [ringCount, setRingCount] = useState(5);
  const [selection, setSelection] = useState<StagedPolyhedron[]>(() => readStagedPolyhedra());
  const [disabled, setDisabled] = useState<Set<number>>(() => new Set());
  const [assignments, setAssignments] = useState<NodeAssignments>({});
  const [pickerNode, setPickerNode] = useState(0);
  const [pickerRequest, setPickerRequest] = useState(0);
  const [smooth, setSmooth] = useState(0.35);
  const [cruncherMode, setCruncherMode] = useState<CruncherMode>('off');
  const [targetFaces, setTargetFaces] = useState(96);
  const [resolution, setResolution] = useState(40);
  const [dragging, setDragging] = useState(false);
  const [biomorphicConfig, setBiomorphicConfig] = useState<BiomorphicConfig>(() => structuredClone(DEFAULT_BIOMORPHIC_CONFIG));
  const [biomorphicScrubbing, setBiomorphicScrubbing] = useState(false);
  const [mode, setMode] = useState<'solid' | 'cloud'>('solid');
  const [mesh, setMesh] = useState<WorkshopMesh | null>(null);
  const [meshIsFinal, setMeshIsFinal] = useState(false);
  const [status, setStatus] = useState<Status>({ state: 'idle', text: 'Ready' });

  // retain last valid fallback
  const fallbackRef = useRef('C');
  if (isValidRecipe(fallbackRecipe)) fallbackRef.current = fallbackRecipe.replace(/\s+/g, '');
  const fallback = fallbackRef.current;

  useEffect(() => {
    const sync = () => setSelection(readStagedPolyhedra());
    window.addEventListener(OBJECT_SELECTION_CHANGED_EVENT, sync);
    return () => window.removeEventListener(OBJECT_SELECTION_CHANGED_EVENT, sync);
  }, []);

  const positions = useMemo(
    () => getCagePositions(cage, cage === 'ring' ? ringCount : undefined),
    [cage, ringCount],
  );
  useEffect(() => { setDisabled(new Set()); }, [cage, ringCount]);

  const sequence = useMemo(() => buildSequence(selection, fallback), [selection, fallback]);
  const nodes = useMemo(() => positions.map((position, i) => {
    const src = nodeSource(i, sequence, assignments);
    return { position, enabled: !disabled.has(i), label: `${i + 1} ${src.label}`, recipe: src.recipe };
  }), [positions, sequence, disabled, assignments]);
  const pickerSource = nodeSource(pickerNode, sequence, assignments);
  const pickerGroups = useMemo(
    () => buildPolyhedronLibraryGroups(pickerSource.recipe, pickerSource.label),
    [pickerSource.recipe, pickerSource.label],
  );
  const enabledCount = nodes.filter(n => n.enabled).length;

  const toggleNode = useCallback((index: number) => {
    setDisabled(prev => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else if (positions.length - next.size > 1) next.add(index);
      return next;
    });
  }, [positions.length]);

  // worker lifetime
  const clientRef = useRef<ReturnType<typeof createWorkshopClient> | null>(null);
  const jobRef = useRef(0);
  useEffect(() => {
    clientRef.current = createWorkshopClient();
    return () => { jobRef.current++; clientRef.current?.dispose(); clientRef.current = null; };
  }, []);

  const scrubbing = dragging || biomorphicScrubbing;
  const effectiveRes = scrubbing ? FAST_RES : resolution;
  const sourcesKey = JSON.stringify(nodes.filter(n => n.enabled).map(n => n.recipe));
  const timerRef = useRef<number | undefined>(undefined);
  const wasBiomorphicScrubbing = useRef(false);
  const invalidateBiomorphicRequest = () => {
    ++jobRef.current;
    window.clearTimeout(timerRef.current);
    clientRef.current?.cancel();
    setMeshIsFinal(false);
  };
  const changeBiomorphicConfig = (config: BiomorphicConfig) => {
    invalidateBiomorphicRequest();
    setBiomorphicConfig(config);
  };
  const changeBiomorphicScrubbing = (value: boolean) => {
    if (value === biomorphicScrubbing) return;
    invalidateBiomorphicRequest();
    setBiomorphicScrubbing(value);
  };

  useEffect(() => {
    window.clearTimeout(timerRef.current);
    const client = clientRef.current;
    if (!client) return;
    const recipes: string[] = JSON.parse(sourcesKey);
    if (!recipes.length) { setStatus({ state: 'error', text: 'Enable at least one node to generate.' }); return; }
    const job = ++jobRef.current;
    const isFinal = effectiveRes === resolution && !scrubbing;
    const justReleasedBiomorphicSlider = wasBiomorphicScrubbing.current && !biomorphicScrubbing;
    wasBiomorphicScrubbing.current = biomorphicScrubbing;
    setMeshIsFinal(false);
    setStatus({ state: 'working', text: `Updating blend · grid ${effectiveRes}…` });
    timerRef.current = window.setTimeout(() => {
      client.cancel();
      setStatus({ state: 'working', text: `Queued · grid ${effectiveRes}` });
      const weight = 1 / recipes.length;
      client.generate(
        { sources: recipes.map(recipe => ({ recipe, weight })), stretch, resolution: effectiveRes, smooth, cruncherMode, targetFaces, biomorphicConfig },
        (msg) => { if (jobRef.current === job) setStatus({ state: 'working', text: msg }); },
      ).then(result => {
        if (jobRef.current !== job) return;
        setMesh(result);
        setMeshIsFinal(isFinal);
        setStatus({ state: 'done', text: `${result.triangleCount.toLocaleString()} triangles · grid ${result.resolution}${isFinal ? '' : ' (draft)'}` });
      }).catch((err: unknown) => {
        if (jobRef.current !== job) return;
        if (err instanceof Error && err.name === 'AbortError') return;
        setStatus({ state: 'error', text: err instanceof Error ? err.message : 'Generation failed' });
      });
    }, justReleasedBiomorphicSlider ? 0 : scrubbing ? 60 : 220);
    return () => window.clearTimeout(timerRef.current);
  }, [sourcesKey, stretch[0], stretch[1], stretch[2], effectiveRes, resolution, scrubbing, biomorphicScrubbing, smooth, cruncherMode, targetFaces, biomorphicConfig]); // eslint-disable-line react-hooks/exhaustive-deps

  // floating position + header drag
  const [width, setWidth] = useState(initialWidth);
  const [pos, setPos] = useState(() => ({
    x: Math.max(8, window.innerWidth - initialWidth() - 16), y: 24,
  }));
  const userResized = useRef(false);
  const resizeRef = useRef<{ id: number; x: number; width: number; right: number } | null>(null);
  const dragRef = useRef<{ id: number; dx: number; dy: number } | null>(null);
  const clamp = useCallback((x: number, y: number) => ({
    x: Math.max(8, Math.min(x, window.innerWidth - Math.min(width, window.innerWidth - 16) - 8)),
    y: Math.max(8, Math.min(y, window.innerHeight - Math.min(window.innerHeight * 0.86, 820) - 8)),
  }), [width]);
  useEffect(() => {
    setPos(p => clamp(p.x, p.y));
    const onResize = () => {
      setWidth(w => userResized.current ? Math.min(w, window.innerWidth - 16) : initialWidth());
      setPos(p => clamp(p.x, p.y));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [clamp]);
  const resizeTo = (next: number, right = pos.x + width) => {
    const w = Math.min(Math.max(Math.min(560, window.innerWidth - 16), next), window.innerWidth - 16, right - 8);
    userResized.current = true;
    setWidth(w);
    setPos(p => ({ ...p, x: right - w }));
  };
  const onHeadDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { id: e.pointerId, dx: e.clientX - pos.x, dy: e.clientY - pos.y };
  };
  const onHeadMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    setPos(clamp(e.clientX - d.dx, e.clientY - d.dy));
  };
  const onHeadUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.id === e.pointerId) {
      dragRef.current = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  // Stop React's bubbling at the window, not native bubbling before React receives events.
  const rootRef = useRef<HTMLDivElement>(null);
  const contentScrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (libraryStage.libraryOpenRequest) rootRef.current?.querySelector('.objlib')?.scrollIntoView({ block: 'start' });
  }, [libraryStage.libraryOpenRequest]);

  const endDrag = () => setDragging(false);
  const canSend = !!mesh && meshIsFinal && status.state === 'done';
  const sendToStage = () => {
    if (!mesh || !canSend) return;
    try { onSend(mesh); }
    catch (error) { setStatus({ state: 'error', text: error instanceof Error ? error.message : String(error) }); }
  };

  return (
    <>
    <div
      ref={rootRef}
      className={`sdfw${width >= 610 ? ' sdfw-wide' : ''}`}
      style={{ left: pos.x, top: pos.y, width, maxHeight: `min(86dvh, calc(100dvh - ${pos.y + 8}px))` }}
      role="dialog"
      aria-label="SDF Jellybean & Future Fuzzy Helper Shapeshifter Module"
      data-testid="sdf-workshop"
      onPointerDown={e => e.stopPropagation()}
      // OrbitControls receives moves/releases on document. Its captured canvas
      // events must reach there; pointerdown remains shielded from the stage.
      onPointerMove={e => {
        if (!(e.target instanceof Element && e.target.closest('[data-sdf-preview]'))) e.stopPropagation();
      }}
      onPointerUp={e => {
        if (!(e.target instanceof Element && e.target.closest('[data-sdf-preview]'))) e.stopPropagation();
      }}
      onTouchStart={e => e.stopPropagation()}
      onTouchMove={e => e.stopPropagation()}
      onWheel={e => e.stopPropagation()}
    >
      <div
        className="sdfw-head"
        onPointerDown={onHeadDown}
        onPointerMove={onHeadMove}
        onPointerUp={onHeadUp}
        onPointerCancel={onHeadUp}
        data-testid="handle-sdf-workshop-drag"
      >
        <span className="sdfw-grip" aria-hidden="true" />
        <div className="sdfw-titles">
          <div className="sdfw-kicker">Graham Bell · Workshop</div>
          <h2 className="sdfw-title">SDF Jellybean</h2>
          <div className="sdfw-sub">SDF Jellybean &amp; Future Fuzzy Helper Shapeshifter Module</div>
          <div className="sdfw-hint">Drag the header to move · drag the left edge to resize</div>
        </div>
        <button className="sdfw-close" type="button" aria-label="Close workshop" onClick={onClose} data-testid="button-sdf-close">×</button>
      </div>

      <div className="sdfw-scroll-shell">
      <div ref={contentScrollRef} id="sdfw-content-scroll" className="sdfw-body" data-testid="sdfw-content-scroll">
        <div className="sdfw-controls">
        <BiomorphicPedalboard config={biomorphicConfig} onChange={changeBiomorphicConfig}
          onScrubbingChange={changeBiomorphicScrubbing} />
        <section className="sdfw-section">
          <div className="sdfw-shead"><span className="sdfw-index">01</span><h3>Cage</h3></div>
          <div className="sdfw-grid3" role="group" aria-label="Cage shape">
            {CAGES.map(c => (
              <button key={c.kind} type="button" className="sdfw-btn sdfw-cage" aria-pressed={cage === c.kind}
                onClick={() => setCage(c.kind)} data-testid={`button-cage-${c.kind}`}>
                {c.label}<small>{c.count} nodes</small>
              </button>
            ))}
          </div>
          {cage === 'ring' && (
            <div style={{ marginTop: 10 }}>
              <label className="sdfw-label" htmlFor="sdfw-ring">Ring nodes (2–8)</label>
              <input id="sdfw-ring" className="sdfw-num" type="number" min={2} max={8} step={1} value={ringCount}
                onChange={e => {
                  const v = Math.round(Number(e.currentTarget.value));
                  if (Number.isFinite(v)) setRingCount(Math.max(2, Math.min(8, v)));
                }} data-testid="input-ring-count" />
            </div>
          )}
        </section>

        <section className="sdfw-section">
          <div className="sdfw-shead"><span className="sdfw-index">02</span><h3>Nodes</h3></div>
          <div className="sdfw-hint" style={{ marginBottom: 8 }}>
            Tap any object name to choose its shape. Use the separate On/Off button to include it in the blend.
          </div>
          <div className="sdfw-nodes">
            {nodes.map((n, i) => {
              const lastOn = n.enabled && enabledCount === 1;
              return (
                <div key={i} className="sdfw-node" data-enabled={n.enabled}>
                  <button type="button" className="sdfw-btn sdfw-node-pick"
                    aria-label={`Choose object for node ${i + 1}: ${n.label}`}
                    onClick={() => { setPickerNode(i); setPickerRequest(request => request + 1); }}
                    data-testid={`button-node-${i}`}>
                    <span className="dot" aria-hidden="true" />
                    <span className="nm">{n.label}<span className="st">Choose object…</span></span>
                  </button>
                  <button type="button" className="sdfw-btn sdfw-node-toggle" aria-pressed={n.enabled}
                    aria-label={`Node ${i + 1} ${n.enabled ? 'on' : 'off'}`} disabled={lastOn}
                    title={lastOn ? 'At least one node must stay on' : undefined}
                    onClick={() => toggleNode(i)} data-testid={`button-node-toggle-${i}`}>
                    {n.enabled ? 'On' : 'Off'}
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        <section className="sdfw-section">
          <div className="sdfw-shead"><span className="sdfw-index">03</span><h3>Field</h3></div>
          <div className="sdfw-row">
            <label className="sdfw-label" htmlFor="sdfw-smooth">Sharp / Blur</label>
            <output className="sdfw-value">{smooth === 0 ? 'unfiltered' : smooth.toFixed(2)}</output>
          </div>
          <input id="sdfw-smooth" className="sdfw-range" type="range" min={0} max={2} step={0.01} value={smooth}
            onPointerDown={() => setDragging(true)} onPointerUp={endDrag} onPointerCancel={endDrag}
            onBlur={endDrag}
            onChange={e => setSmooth(Number(e.currentTarget.value))} data-testid="input-smooth" />
          <div className="sdfw-hint">Smooths the averaged field. 0 keeps it unfiltered.</div>
          <div className="sdfw-row" style={{ marginTop: 12 }}>
            <label className="sdfw-label" htmlFor="sdfw-res">Grid resolution</label>
            <output className="sdfw-value">{resolution}{dragging ? ` (preview ${FAST_RES})` : ''}</output>
          </div>
          <input id="sdfw-res" className="sdfw-range" type="range" min={24} max={64} step={1} value={resolution}
            onPointerDown={() => setDragging(true)} onPointerUp={endDrag} onPointerCancel={endDrag}
            onKeyUp={endDrag} onBlur={endDrag}
            onChange={e => setResolution(Number(e.currentTarget.value))} data-testid="input-resolution" />
        </section>

        <section className="sdfw-section">
          <div className="sdfw-shead"><h3>Conway Cruncher</h3></div>
          <label className="sdfw-label" htmlFor="sdfw-cruncher">Mode</label>
          <select id="sdfw-cruncher" className="sdfw-btn" value={cruncherMode}
            onChange={e => setCruncherMode(e.currentTarget.value as CruncherMode)}>
            <option value="off">Off</option>
            <option value="adaptive">Adaptive</option>
            <option value="icosa">Icosa Geodesic</option>
            <option value="tetra">Tetra Geodesic</option>
            <option value="j26">J26 Geodesic</option>
            <option value="planeHunter">😇 Conway helper</option>
            <option value="vertexClustering">Vertex Clustering</option>
          </select>
          <div className="sdfw-row" style={{ marginTop: 12 }}>
            <label className="sdfw-label" htmlFor="sdfw-crunchiness">Crunchiness (Target Faces)</label>
            <output className="sdfw-value">{targetFaces}</output>
          </div>
          <input id="sdfw-crunchiness" className="sdfw-range" type="range" min={40} max={240} step={1}
            value={targetFaces} disabled={cruncherMode === 'off'}
            onPointerDown={() => setDragging(true)} onPointerUp={endDrag} onPointerCancel={endDrag} onBlur={endDrag}
            onChange={e => setTargetFaces(Number(e.currentTarget.value))} />
          <button type="button" className="sdfw-btn sdfw-primary" disabled={cruncherMode === 'off' || !canSend}
            onClick={sendToStage}>
            I ❤️ Conway
          </button>
          <div className="sdfw-hint">Send the crunched shape to Stage, then use its Conway operators. Target faces is approximate.</div>
        </section>
        </div>
        <section className="sdfw-section sdfw-preview-section">
          <div className="sdfw-shead"><span className="sdfw-index">04</span><h3>Preview</h3></div>
          <div className="sdfw-grid2" role="group" aria-label="Preview mode">
            <button type="button" className="sdfw-btn" aria-pressed={mode === 'solid'} onClick={() => setMode('solid')} data-testid="button-mode-solid">Solid Mesh</button>
            <button type="button" className="sdfw-btn" aria-pressed={mode === 'cloud'} onClick={() => setMode('cloud')} data-testid="button-mode-cloud">Cloud Painting</button>
          </div>
          <div className="sdfw-hint">Rotate preview: drag with one finger or the mouse. Pinch or use the wheel to zoom. No need to Send to Stage.</div>
          <div className="sdfw-status" data-state={status.state} aria-live="polite" style={{ marginTop: 8 }} data-testid="status-sdf">
            {status.text}
          </div>
          <div className="sdfw-preview">
            <SdfPreview mesh={mesh} mode={mode}
              captureRef={captureThumbnail}
              nodes={nodes.map(({ position, enabled, label }) => ({ position, enabled, label }))}
              onNodeToggle={toggleNode} />
          </div>
          <SaveObjectButton label="Save preview to Object Library" disabled={!canSend} getObject={() => ({
            mesh: mesh!, recipe: { kind: 'sdf', version: 1, input: {
              sources: nodes.filter(n => n.enabled).map(n => ({ recipe: n.recipe, weight: 1 / enabledCount })),
              stretch, resolution, smooth, cruncherMode, targetFaces, biomorphicConfig,
            } }, thumbnailDataUrl: captureThumbnail.current(),
          })} />
          <ObjectLibrary stageItems={libraryStage.stageItems} refreshRequest={libraryStage.libraryOpenRequest}
            onLoad={onSend}
            onAdd={libraryStage.onAddStage} onRemove={libraryStage.onRemoveStage} onClear={libraryStage.onClearStage}
            paletteSnapshot={libraryStage.paletteSnapshot} onRestorePalettes={libraryStage.onRestorePalettes} />
          <div className="sdfw-note">Sending does not start physics. If you start the bounce test separately, its convex-hull collider approximates dents and holes.</div>
          <div className="sdfw-hint">Send replaces the displayed shape without dropping it or adding a floor. Your selected object set is unchanged.</div>
          <div className="sdfw-hint">The cage assigns equal shape contributions at its center. Toggle nodes to change the mixture. Sources are centered and size-normalized; Cloud Painting shows the same surface as glowing points. Sent meshes stay available in this editor session.</div>
        </section>
      </div>
      <ClassicScrollbar targetRef={contentScrollRef} targetId="sdfw-content-scroll" />
      </div>

      <div className="sdfw-foot">
        <button type="button" className="sdfw-btn" onClick={onClose} data-testid="button-sdf-cancel">Close</button>
        <button type="button" className="sdfw-btn sdfw-primary" disabled={!canSend}
          onClick={sendToStage} data-testid="button-sdf-send">Send to Stage</button>
      </div>
      <div className="sdfw-resize" role="separator" aria-label="Resize workshop" aria-orientation="vertical"
        aria-valuemin={Math.min(560, window.innerWidth - 16)} aria-valuemax={window.innerWidth - 16}
        aria-valuenow={Math.round(width)} tabIndex={0}
        onKeyDown={event => {
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault();
            resizeTo(width + (event.key === 'ArrowLeft' ? 32 : -32));
          }
        }}
        onPointerDown={event => {
          event.currentTarget.setPointerCapture(event.pointerId);
          resizeRef.current = { id: event.pointerId, x: event.clientX, width, right: pos.x + width };
        }}
        onPointerMove={event => {
          const start = resizeRef.current;
          if (start?.id === event.pointerId) resizeTo(start.width + start.x - event.clientX, start.right);
        }}
        onPointerUp={() => { resizeRef.current = null; }}
        onPointerCancel={() => { resizeRef.current = null; }} />
    </div>
    {createPortal(
      <PolyhedronObjectPicker groups={pickerGroups} activeRecipe={pickerSource.recipe}
        activeName={pickerSource.label} selectionMode="single" hideSummary openRequest={pickerRequest}
        singleSelectionContext={`Choose object for node ${pickerNode + 1}`}
        onSingleSelect={recipe => {
          const label = pickerGroups.flatMap(group => group.items).find(item => item.recipe === recipe)?.label ?? recipe;
          setAssignments(current => assignNodeSource(current, pickerNode, { recipe, label }));
        }} />,
      document.body,
    )}
    </>
  );
}
