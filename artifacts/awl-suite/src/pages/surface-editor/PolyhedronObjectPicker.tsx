import { useEffect, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { PolyhedronLibraryGroup } from './polyhedronLibrary';
import {
  commitStagedPolyhedra,
  MAX_OBJECTS_PER_SHAPE,
  readStagedPolyhedra,
  type ObjectSetStageMode,
  type StagedPolyhedron,
} from './objectSelection';

export type { StagedPolyhedron } from './objectSelection';

type PreviewJob = {
  recipe: string;
  resolve: (path: string | null) => void;
};

const thumbnailCache = new Map<string, Promise<string | null>>();
const thumbnailQueue: PreviewJob[] = [];
let thumbnailQueueRunning = false;

export function projectPolyhedronThumbnail(
  vertices: Float32Array,
  edges: Float32Array,
  width = 100,
  height = 70,
): string {
  if (vertices.length < 3 || edges.length < 6) return '';
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (let index = 0; index < vertices.length; index += 3) {
    minX = Math.min(minX, vertices[index]);
    minY = Math.min(minY, vertices[index + 1]);
    minZ = Math.min(minZ, vertices[index + 2]);
    maxX = Math.max(maxX, vertices[index]);
    maxY = Math.max(maxY, vertices[index + 1]);
    maxZ = Math.max(maxZ, vertices[index + 2]);
  }
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  const centerZ = (minZ + maxZ) / 2;
  const cosX = Math.cos(-0.42);
  const sinX = Math.sin(-0.42);
  const cosY = Math.cos(0.68);
  const sinY = Math.sin(0.68);
  const projected: number[] = [];
  let projectedMinX = Infinity;
  let projectedMinY = Infinity;
  let projectedMaxX = -Infinity;
  let projectedMaxY = -Infinity;

  for (let index = 0; index < edges.length; index += 3) {
    const x = edges[index] - centerX;
    const y = edges[index + 1] - centerY;
    const z = edges[index + 2] - centerZ;
    const rotatedY = y * cosX - z * sinX;
    const rotatedZ = y * sinX + z * cosX;
    const rotatedX = x * cosY + rotatedZ * sinY;
    const depth = -x * sinY + rotatedZ * cosY;
    const px = rotatedX + depth * 0.17;
    const py = rotatedY - depth * 0.12;
    projected.push(px, py);
    projectedMinX = Math.min(projectedMinX, px);
    projectedMaxX = Math.max(projectedMaxX, px);
    projectedMinY = Math.min(projectedMinY, py);
    projectedMaxY = Math.max(projectedMaxY, py);
  }

  const rangeX = Math.max(projectedMaxX - projectedMinX, 1e-5);
  const rangeY = Math.max(projectedMaxY - projectedMinY, 1e-5);
  const scale = Math.min((width - 12) / rangeX, (height - 12) / rangeY);
  const offsetX = (width - rangeX * scale) / 2 - projectedMinX * scale;
  const offsetY = (height - rangeY * scale) / 2 - projectedMinY * scale;
  const path: string[] = [];
  for (let index = 0; index < projected.length; index += 4) {
    const x1 = (projected[index] * scale + offsetX).toFixed(1);
    const y1 = (projected[index + 1] * scale + offsetY).toFixed(1);
    const x2 = (projected[index + 2] * scale + offsetX).toFixed(1);
    const y2 = (projected[index + 3] * scale + offsetY).toFixed(1);
    path.push(`M${x1},${y1}L${x2},${y2}`);
  }
  return path.join('');
}

function processThumbnailQueue(): void {
  if (thumbnailQueueRunning) return;
  const job = thumbnailQueue.shift();
  if (!job) return;
  thumbnailQueueRunning = true;
  window.setTimeout(() => {
    void import('./polyhedronAdapter')
      .then(({ buildPolyhedronRenderData }) => buildPolyhedronRenderData(job.recipe))
      .then(data => job.resolve(projectPolyhedronThumbnail(data.vertices, data.edgePositions)))
      .catch(() => job.resolve(null))
      .finally(() => {
        thumbnailQueueRunning = false;
        processThumbnailQueue();
      });
  }, 0);
}

function loadThumbnail(recipe: string): Promise<string | null> {
  const existing = thumbnailCache.get(recipe);
  if (existing) return existing;
  const result = new Promise<string | null>(resolve => {
    thumbnailQueue.push({ recipe, resolve });
    processThumbnailQueue();
  });
  thumbnailCache.set(recipe, result);
  return result;
}

function PolyhedronThumbnail({
  recipe,
  rootRef,
}: {
  recipe: string;
  rootRef: RefObject<HTMLDivElement | null>;
}) {
  const elementRef = useRef<HTMLDivElement>(null);
  const [path, setPath] = useState<string | null>(null);
  const [requested, setRequested] = useState(false);

  useEffect(() => {
    const element = elementRef.current;
    if (!element || requested) return undefined;
    const root = rootRef.current;
    let active = true;
    const request = () => {
      setRequested(true);
      void loadThumbnail(recipe).then(value => {
        if (active) setPath(value);
      });
    };
    const bounds = root?.getBoundingClientRect();
    const rect = element.getBoundingClientRect();
    const visibleTop = bounds?.top ?? 0;
    const visibleBottom = bounds?.bottom ?? window.innerHeight;
    if (rect.bottom >= visibleTop - 130 && rect.top <= visibleBottom + 130) {
      request();
      return () => { active = false; };
    }
    if (typeof IntersectionObserver === 'undefined') {
      request();
      return () => { active = false; };
    }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        observer.disconnect();
        request();
      }
    }, { root, rootMargin: '130px' });
    observer.observe(element);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [recipe, rootRef]);

  return (
    <div
      ref={elementRef}
      className="ts-object-picker-thumb"
      aria-label={`${recipe} wireframe thumbnail`}
      data-thumbnail-requested={requested}
    >
      {path
        ? (
          <svg viewBox="0 0 100 70" role="img" aria-hidden="true">
            <path d={path} fill="none" stroke="currentColor" strokeWidth="0.85" strokeLinejoin="round" />
          </svg>
        )
        : <span aria-hidden="true">{requested ? 'Drawing…' : 'Wire preview'}</span>}
    </div>
  );
}

interface PolyhedronObjectPickerProps {
  groups: PolyhedronLibraryGroup[];
  activeRecipe: string;
  activeName: string;
  selectionMode?: 'multiple' | 'single';
  onSingleSelect?: (recipe: string) => void;
  disabled?: boolean;
  openRequest?: number;
  hideSummary?: boolean;
  singleSelectionContext?: string;
  onStageSelection?: (items: StagedPolyhedron[], mode: ObjectSetStageMode) => Promise<void>;
}

export default function PolyhedronObjectPicker({
  groups,
  activeRecipe,
  activeName,
  selectionMode = 'multiple',
  onSingleSelect,
  disabled = false,
  openRequest = 0,
  hideSummary = false,
  singleSelectionContext,
  onStageSelection,
}: PolyhedronObjectPickerProps) {
  const [open, setOpen] = useState(false);
  const [staged, setStaged] = useState<StagedPolyhedron[]>([]);
  const [pending, setPending] = useState<StagedPolyhedron[]>([]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [stageBusy, setStageBusy] = useState(false);
  const [stageMessage, setStageMessage] = useState('');
  const [stageError, setStageError] = useState('');
  const scrollRootRef = useRef<HTMLDivElement>(null);
  const lastOpenRequestRef = useRef(openRequest);
  const openPickerRef = useRef<() => void>(() => undefined);
  const isSingleSelection = selectionMode === 'single';

  useEffect(() => {
    if (isSingleSelection) return;
    setStaged(readStagedPolyhedra());
  }, [isSingleSelection]);

  useEffect(() => {
    if (!open) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open]);

  const selectedByRecipe = useMemo(
    () => new Map(pending.map(item => [item.recipe, item])),
    [pending],
  );
  const stagedTotal = staged.reduce((total, item) => total + item.count, 0);
  const pendingTotal = pending.reduce((total, item) => total + item.count, 0);
  const categoryNames = useMemo(() => groups.map(group => group.label), [groups]);
  const normalizedSearch = search.trim().toLowerCase();
  const visibleGroups = groups
    .filter(group => category === 'all' || group.label === category)
    .map(group => ({
      ...group,
      items: group.items.filter(item => (
        !normalizedSearch
        || item.label.toLowerCase().includes(normalizedSearch)
        || item.recipe.toLowerCase().includes(normalizedSearch)
      )),
    }))
    .filter(group => group.items.length > 0);

  const openPicker = () => {
    const starting = isSingleSelection
      ? [{ recipe: activeRecipe, label: activeName || activeRecipe, count: 1 }]
      : staged.length
        ? staged
        : [{ recipe: activeRecipe, label: activeName || activeRecipe, count: 1 }];
    setPending(starting.map(item => ({ ...item })));
    setSearch('');
    setCategory('all');
    setOpen(true);
  };
  openPickerRef.current = openPicker;

  useEffect(() => {
    if (openRequest <= lastOpenRequestRef.current) return;
    lastOpenRequestRef.current = openRequest;
    openPickerRef.current();
  }, [openRequest]);

  const toggleRecipe = (recipe: string, label: string, checked: boolean) => {
    setPending(current => {
      if (isSingleSelection) {
        return checked ? [{ recipe, label, count: 1 }] : [];
      }
      if (!checked) return current.filter(item => item.recipe !== recipe);
      if (current.some(item => item.recipe === recipe)) return current;
      return [...current, { recipe, label, count: 1 }];
    });
  };

  const setCount = (recipe: string, count: number) => {
    const safeCount = Math.max(1, Math.min(MAX_OBJECTS_PER_SHAPE, Math.round(count)));
    setPending(current => current.map(item => (
      item.recipe === recipe ? { ...item, count: safeCount } : item
    )));
  };

  const applySelection = () => {
    if (isSingleSelection) {
      const recipe = pending[0]?.recipe;
      if (recipe) onSingleSelect?.(recipe);
      setOpen(false);
      return;
    }
    const next = pending.map(item => ({ ...item }));
    setStaged(next);
    commitStagedPolyhedra(next);
    setOpen(false);
  };
  const placeSelectionOnStage = async (mode: ObjectSetStageMode) => {
    if (!onStageSelection || !pending.length || stageBusy) return;
    const next = pending.map(item => ({ ...item }));
    const objectCount = next.reduce((sum, item) => sum + item.count, 0);
    setStageBusy(true);
    setStageMessage('');
    setStageError('');
    try {
      await onStageSelection(next, mode);
      setStaged(next);
      commitStagedPolyhedra(next);
      setStageMessage(`${objectCount} selected object${objectCount === 1 ? '' : 's'} ${mode === 'replace' ? 'placed on a fresh Stage' : 'added to Stage'}.`);
      setOpen(false);
    } catch (error) {
      setStageError(error instanceof Error ? error.message : String(error));
    } finally {
      setStageBusy(false);
    }
  };

  return (
    <>
      {!hideSummary && <section
        className="ts-object-picker-summary"
        data-testid={isSingleSelection ? 'single-solid-picker-summary' : 'object-picker-summary'}
      >
        <div className="ts-object-picker-heading">
          <div>
            <div className="ts-label">{isSingleSelection ? 'Single solid' : 'Object set'}</div>
            <div className="ts-hint">
              {isSingleSelection
                ? `${activeName || activeRecipe} is the solid shown in Graham Bell.`
                : staged.length
                  ? `${stagedTotal} staged objects across ${staged.length} shape${staged.length === 1 ? '' : 's'}`
                  : 'Choose several solids and set how many of each to use.'}
            </div>
          </div>
          <button
            className="ts-button"
            type="button"
            disabled={disabled}
            onClick={openPicker}
            data-testid={isSingleSelection ? 'open-single-solid-picker' : 'open-object-picker'}
          >
            {disabled
              ? 'Finish scene to change objects'
              : isSingleSelection
                ? 'Choose a solid'
                : staged.length ? 'Edit object set' : 'Choose objects'}
          </button>
        </div>
        {!isSingleSelection && staged.length > 0 && (
          <div className="ts-object-picker-chips" aria-live="polite">
            {staged.slice(0, 5).map(item => (
              <span key={item.recipe} className="ts-object-picker-chip">
                {item.label} × {item.count}
              </span>
            ))}
            {staged.length > 5 && <span className="ts-object-picker-chip">+{staged.length - 5} more shapes</span>}
          </div>
        )}
        {!isSingleSelection && stageMessage && <div className="ts-object-picker-stage-status" role="status">{stageMessage}</div>}
        {!isSingleSelection && stageError && !open && <div className="ts-object-picker-stage-error" role="alert">{stageError}</div>}
        {!isSingleSelection && (
          <div className="ts-hint">
            This stages the selection in this browser tab. Use it in Multi-shape fuzzy packing or Scatter &amp; Attract; it does not replace the single solid in the main view.
          </div>
        )}
      </section>}

      {open && (
        <div
          className="ts-object-picker-backdrop"
          onMouseDown={event => {
            if (event.target === event.currentTarget) setOpen(false);
          }}
        >
          <section
            className="ts-object-picker-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ts-object-picker-title"
            data-testid="object-picker-dialog"
          >
            <header className="ts-object-picker-header">
              <div>
                <h2 id="ts-object-picker-title">{singleSelectionContext || (isSingleSelection ? 'Choose one solid' : 'Choose objects')}</h2>
                <p>{singleSelectionContext ? 'Choose a shape for this node only. Other nodes and your main object set stay unchanged.' : isSingleSelection ? 'Select a shape to show in the main Graham Bell view.' : 'Pick several shapes and set a quantity for each.'}</p>
              </div>
              <button className="ts-button ts-object-picker-close" type="button" onClick={() => setOpen(false)} aria-label="Close object picker">
                ×
              </button>
            </header>

            <div className="ts-object-picker-tools">
              <label>
                <span className="sr-only">Search shapes</span>
                <input
                  type="search"
                  value={search}
                  onChange={event => setSearch(event.currentTarget.value)}
                  placeholder="Search by name or recipe"
                  data-testid="object-picker-search"
                />
              </label>
              <label>
                <span className="sr-only">Filter shape category</span>
                <select value={category} onChange={event => setCategory(event.currentTarget.value)} data-testid="object-picker-category">
                  <option value="all">All categories</option>
                  {categoryNames.map(name => <option key={name} value={name}>{name}</option>)}
                </select>
              </label>
              <div className="ts-object-picker-count" role="status" data-testid="object-picker-pending-count">
                {isSingleSelection
                  ? `${pending.length ? '1 solid' : 'No solid'} selected`
                  : `${pendingTotal} objects · ${pending.length} shapes selected`}
              </div>
              {!isSingleSelection && (
                <button className="ts-button" type="button" onClick={() => setPending([])} data-testid="object-picker-clear">
                  Clear selection
                </button>
              )}
            </div>

            <div className="ts-object-picker-scroll" ref={scrollRootRef} data-testid="object-picker-scroll">
              {visibleGroups.length === 0 ? (
                <div className="ts-object-picker-empty">No shapes match that search.</div>
              ) : visibleGroups.map(group => (
                <section key={group.label} className="ts-object-picker-group" aria-label={group.label}>
                  <h3>{group.label}</h3>
                  <div className="ts-object-picker-grid">
                    {group.items.map(item => {
                      const selected = selectedByRecipe.get(item.recipe);
                      return (
                        <article
                          key={item.recipe}
                          className={`ts-object-picker-card${selected ? ' is-selected' : ''}`}
                          data-testid="object-picker-card"
                          data-recipe={item.recipe}
                        >
                          <label className="ts-object-picker-card-choice">
                            <input
                              type={isSingleSelection ? 'radio' : 'checkbox'}
                              name={isSingleSelection ? 'single-solid-selection' : undefined}
                              checked={!!selected}
                              onChange={event => toggleRecipe(item.recipe, item.label, event.currentTarget.checked)}
                              aria-label={`Select ${item.label}`}
                            />
                            <PolyhedronThumbnail recipe={item.recipe} rootRef={scrollRootRef} />
                            <span className="ts-object-picker-card-name">{item.label}</span>
                            <span className="ts-object-picker-recipe">{item.recipe}</span>
                            {(item.recipe === 'C' || item.recipe === 'daC' || item.recipe === 'tO') && (
                              <span className="ts-object-picker-badge">Lattice-ready</span>
                            )}
                          </label>
                          {selected && !isSingleSelection && (
                            <div className="ts-object-picker-quantity">
                              <label htmlFor={`object-count-${encodeURIComponent(item.recipe)}`}>Quantity</label>
                              <input
                                id={`object-count-${encodeURIComponent(item.recipe)}`}
                                type="number"
                                min={1}
                                max={MAX_OBJECTS_PER_SHAPE}
                                step={1}
                                value={selected.count}
                                onChange={event => {
                                  const nextCount = Number(event.currentTarget.value);
                                  if (Number.isFinite(nextCount) && nextCount >= 1) setCount(item.recipe, nextCount);
                                }}
                                aria-label={`${item.label} quantity`}
                              />
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>

            <footer className="ts-object-picker-footer">
              <div className="ts-hint">
                {isSingleSelection
                  ? 'Thumbnails are generated from the same live polyhedron geometry used by the main view.'
                  : 'Thumbnails are generated lazily from the actual solid geometry. Counts are staged only; an arrangement mode will apply its own safe run limit.'}
              </div>
              {!isSingleSelection && onStageSelection && (
                <div className="ts-object-picker-stage-actions">
                  <div className="ts-hint">Place the selected quantities side-by-side. Replace starts a new Stage set; Add keeps the current Stage objects.</div>
                  {stageError && <div className="ts-object-picker-stage-error" role="alert">{stageError}</div>}
                  <div className="ts-actions">
                    <button
                      className="ts-button ts-object-picker-stage-replace"
                      type="button"
                      onClick={() => void placeSelectionOnStage('replace')}
                      disabled={disabled || stageBusy || !pending.length}
                      data-testid="object-picker-replace-stage"
                    >
                      {stageBusy ? 'Placing…' : 'Replace Stage'}
                    </button>
                    <button
                      className="ts-button ts-object-picker-stage-add"
                      type="button"
                      onClick={() => void placeSelectionOnStage('add')}
                      disabled={disabled || stageBusy || !pending.length}
                      data-testid="object-picker-add-stage"
                    >
                      {stageBusy ? 'Placing…' : 'Add to Stage'}
                    </button>
                  </div>
                </div>
              )}
              <div className="ts-actions">
                <button className="ts-button" type="button" onClick={() => setOpen(false)}>Cancel</button>
                <button
                  className="ts-button ts-object-picker-apply"
                  type="button"
                  onClick={applySelection}
                  disabled={isSingleSelection && pending.length === 0}
                  data-testid={isSingleSelection ? 'single-solid-apply' : 'object-picker-apply'}
                >
                  {singleSelectionContext ? 'Assign to node' : isSingleSelection ? 'Show this solid' : 'Use this object set'}
                </button>
              </div>
            </footer>
          </section>
        </div>
      )}

      <style>{`
        .ts-object-picker-summary { display:grid; gap:8px; padding:11px; border:1px solid #d7e4dc; border-radius:10px; background:#f2f7ef; }
        .ts-object-picker-heading { display:flex; align-items:center; justify-content:space-between; gap:10px; }
        .ts-object-picker-heading > div { min-width:0; }
        .ts-object-picker-chips { display:flex; flex-wrap:wrap; gap:5px; }
        .ts-object-picker-chip { max-width:100%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; border-radius:999px; padding:4px 8px; background:#dcefe8; color:#255a50; font-size:11px; }
        .ts-object-picker-backdrop { position:fixed; inset:0; z-index:10000; display:grid; place-items:center; padding:12px; background:rgba(3,12,14,.76); }
        .ts-object-picker-dialog { width:min(1080px, calc(100vw - 24px)); max-height:min(92vh, 900px); display:grid; grid-template-rows:auto auto minmax(0,1fr) auto; overflow:hidden; border:1px solid #57716d; border-radius:16px; background:#f6f8f2; color:#203333; box-shadow:0 24px 80px rgba(0,0,0,.5); }
        .ts-object-picker-header { display:flex; align-items:center; justify-content:space-between; gap:14px; padding:14px 18px; border-bottom:1px solid #d9e3da; }
        .ts-object-picker-header h2 { margin:0; font-size:20px; }
        .ts-object-picker-header p { margin:4px 0 0; color:#62716c; font-size:12px; }
        .ts-object-picker-close { min-width:38px; min-height:38px; font-size:22px; }
        .ts-object-picker-tools { display:grid; grid-template-columns:minmax(160px,1.5fr) minmax(150px,1fr) auto auto; gap:8px; align-items:center; padding:10px 14px; border-bottom:1px solid #d9e3da; }
        .ts-object-picker-tools input, .ts-object-picker-tools select { box-sizing:border-box; width:100%; min-height:38px; border:1px solid #d2ddd4; border-radius:8px; padding:0 10px; background:white; color:#203333; }
        .ts-object-picker-count { color:#315b50; font-size:12px; font-weight:650; white-space:nowrap; }
        .ts-object-picker-scroll { min-height:0; overflow:auto; overscroll-behavior:contain; padding:12px 14px; }
        .ts-object-picker-group { margin-bottom:18px; }
        .ts-object-picker-group h3 { position:sticky; top:-12px; z-index:1; margin:0 0 8px; padding:8px 2px; background:#f6f8f2; color:#52675f; font-size:12px; letter-spacing:.08em; text-transform:uppercase; }
        .ts-object-picker-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(145px,1fr)); gap:8px; }
        .ts-object-picker-card { min-width:0; border:1px solid #d7dfd7; border-radius:10px; background:#fff; overflow:hidden; }
        .ts-object-picker-card.is-selected { border-color:#238b75; box-shadow:0 0 0 1px #238b75; }
        .ts-object-picker-card-choice { display:grid; grid-template-columns:18px minmax(0,1fr); align-items:start; gap:5px 7px; padding:7px; cursor:pointer; }
        .ts-object-picker-card-choice > input { grid-column:1; grid-row:1; width:17px; height:17px; margin:2px 0 0; accent-color:#188b75; }
        .ts-object-picker-thumb { grid-column:2; grid-row:1; display:grid; place-items:center; width:100%; height:66px; border-radius:6px; background:linear-gradient(135deg,#edf4ef,#e2ece7); color:#358675; overflow:hidden; font-size:10px; }
        .ts-object-picker-thumb svg { display:block; width:100%; height:100%; }
        .ts-object-picker-card-name { grid-column:1 / -1; min-height:30px; align-self:end; color:#263b35; font-size:12px; font-weight:650; line-height:1.25; }
        .ts-object-picker-recipe { grid-column:1 / -1; color:#74817a; font:10px ui-monospace,monospace; overflow-wrap:anywhere; }
        .ts-object-picker-badge { grid-column:1 / -1; justify-self:start; border-radius:999px; padding:3px 6px; background:#ffefcf; color:#775a18; font-size:9px; font-weight:700; }
        .ts-object-picker-quantity { display:flex; align-items:center; justify-content:space-between; gap:8px; padding:6px 8px 8px; border-top:1px solid #e8ede8; color:#65756d; font-size:11px; }
        .ts-object-picker-quantity input { width:64px; min-height:30px; border:1px solid #d4ded5; border-radius:6px; padding:0 5px; color:#243a34; }
        .ts-object-picker-empty { padding:32px 12px; color:#6a7771; text-align:center; }
         .ts-object-picker-footer { display:grid; grid-template-columns:minmax(0,1fr) auto; gap:12px; align-items:center; padding:10px 14px; border-top:1px solid #d9e3da; background:#f6f8f2; }
        .ts-object-picker-footer .ts-actions { display:flex; flex-wrap:wrap; gap:7px; padding:0; }
        .ts-object-picker-apply { border-color:#287a69; background:#287a69; color:white; }
         .ts-object-picker-stage-actions { display:grid; gap:6px; grid-column:1 / -1; }
         .ts-object-picker-stage-actions .ts-actions { justify-content:flex-end; }
         .ts-object-picker-stage-replace { border-color:#a64e3f; background:#fff4ef; color:#713a31; }
         .ts-object-picker-stage-add { border-color:#287a69; background:#287a69; color:white; }
         .ts-object-picker-stage-status { color:#b7eadc; font-size:11px; }
         .ts-object-picker-stage-error { color:#ffb4a7; font-size:12px; }
        @media (max-width:700px) {
          .ts-object-picker-backdrop { padding:0; }
          .ts-object-picker-dialog { width:100vw; height:100dvh; max-height:100dvh; border-radius:0; }
          .ts-object-picker-tools { grid-template-columns:1fr 1fr; }
          .ts-object-picker-count { white-space:normal; }
           .ts-object-picker-footer { grid-template-columns:1fr; }
           .ts-object-picker-footer .ts-actions { justify-content:stretch; }
           .ts-object-picker-footer .ts-actions button { flex:1 1 auto; }
          .ts-object-picker-grid { grid-template-columns:repeat(auto-fill,minmax(125px,1fr)); }
        }
      `}</style>
    </>
  );
}
