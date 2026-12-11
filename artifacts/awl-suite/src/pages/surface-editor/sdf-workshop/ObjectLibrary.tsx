import { useEffect, useRef, useState } from 'react';
import {
  deleteObjectFromSet, ensureStageSafeMesh, exportObjectSetToJson, importObjectSetFromJson,
  listObjectSet, saveObjectToSet, type SavedObjectRecord,
} from './objectSetStore';
import { rebuildSavedObject, recordToWorkshopMesh } from './objectRecipe';
import { OBJECT_LIBRARY_CHANGED } from './SaveObjectButton';
import { downloadBinaryFile, exportObjectToSmartGlb, importSmartGlb } from './smartGlb';
import {
  exportGrahamBellStudioBackup,
  importGrahamBellStudioBackup,
  requestPersistentStorage,
  type GrahamBellPaletteSnapshot,
  type PersistenceStatus,
} from './studioBackup';
import type { WorkshopMesh } from './types';
import './object-library.css';

export interface StageLibraryItem { id: string; name: string }
interface Props {
  stageItems?: StageLibraryItem[];
  refreshRequest?: number;
  onLoad: (mesh: WorkshopMesh) => void;
  onAdd?: (mesh: WorkshopMesh, name: string) => void;
  onRemove?: (id: string) => void;
  onClear?: () => void;
  paletteSnapshot?: GrahamBellPaletteSnapshot;
  onRestorePalettes?: (palettes: GrahamBellPaletteSnapshot) => void;
}
export default function ObjectLibrary(props: Props) {
  const [records, setRecords] = useState<SavedObjectRecord[]>([]);
  const [includeGeometry, setIncludeGeometry] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [cap, setCap] = useState(12_000);
  const [persistence, setPersistence] = useState<PersistenceStatus | null>(null);
  const uploadRef = useRef<HTMLInputElement>(null);
  const glbUploadRef = useRef<HTMLInputElement>(null);
  const scopedUploadRef = useRef<HTMLInputElement>(null);
  const locked = useRef(false);
  const lastRefreshRequest = useRef(props.refreshRequest);
  const refresh = async () => setRecords(await listObjectSet());
  useEffect(() => {
    const changed = () => { void refresh().catch(e => setError(String(e))); };
    changed();
    void requestPersistentStorage().then(setPersistence);
    window.addEventListener(OBJECT_LIBRARY_CHANGED, changed);
    return () => window.removeEventListener(OBJECT_LIBRARY_CHANGED, changed);
  }, []);
  useEffect(() => {
    if (props.refreshRequest === undefined || props.refreshRequest === lastRefreshRequest.current) return;
    lastRefreshRequest.current = props.refreshRequest;
    void refresh().catch(e => setError(String(e)));
  }, [props.refreshRequest]);
  const run = async (action: () => Promise<void>) => {
    if (locked.current) return;
    locked.current = true; setBusy(true); setError(''); setMessage('');
    try { await action(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { locked.current = false; setBusy(false); }
  };
  const place = (record: SavedObjectRecord, add: boolean) => run(async () => {
    const ready = await rebuildSavedObject(record);
    if (!ready.positions || !ready.indices) throw new Error('No shape geometry is available.');
    const safe = ensureStageSafeMesh(ready.positions, ready.indices, cap);
    const mesh = recordToWorkshopMesh({ ...ready, positions: safe.positions, indices: safe.indices });
    if (add && props.onAdd) props.onAdd(mesh, record.name);
    else props.onLoad(mesh);
    setMessage(`${add ? 'Added' : 'Loaded'} “${record.name}” on Stage · ${safe.finalTriangles.toLocaleString()} triangles${
      safe.wasDecimated ? ` (reduced from ${safe.originalTriangles.toLocaleString()}; saved original unchanged)` : ''
    }. The Stage is updated behind this window; physics was not started.`);
  });
  const backup = (items: SavedObjectRecord[]) => run(async () => {
    if (!includeGeometry && items.some(r => r.recipe.kind === 'mesh') &&
        !window.confirm('Some Stage shapes cannot be rebuilt from recipes alone. Export without their geometry anyway?')) return;
    exportObjectSetToJson(items, includeGeometry);
    setMessage('Backup download requested. Keep the JSON file somewhere outside this browser.');
  });
  const exportGlb = (record: SavedObjectRecord) => run(async () => {
    const buffer = await exportObjectToSmartGlb(record);
    const safeName = record.name.replace(/[^a-z0-9_-]+/gi, '_').slice(0, 60) || 'awl_object';
    downloadBinaryFile(buffer, `${safeName}.glb`);
    setMessage(`Exported “${record.name}” as Smart .glb (geometry and AWL recipe metadata; generic material).`);
  });
  return (
    <details className="sdfw-section objlib" open>
      <summary>Object Library <small>· {records.length} saved</small></summary>
      <p className="sdfw-hint">Saved in this browser on this device—not cloud storage. Export a backup before clearing browser data.</p>
      {persistence && <p className="sdfw-hint" role="status">
        Browser storage persistence: {persistence.persisted ? 'granted (still keep downloaded backups)' :
          persistence.supported ? 'not guaranteed — download backups regularly' :
            'not offered by this browser — downloaded backups are your recovery copy'}.
      </p>}
      <label className="objlib-check">
        <input type="checkbox" checked={includeGeometry} onChange={e => setIncludeGeometry(e.target.checked)} />
        Include shape geometry in Object JSON backup
      </label>
      <p className="sdfw-hint">{includeGeometry ? 'Complete shapes plus recipes/settings. Recommended for reliable restoration.' :
        'Recipes/settings only. Smaller files; reconstruction needs the original sources and compatible code. Stage edits may require geometry.'}</p>
      <div className="sdfw-grid2">
        <button type="button" className="sdfw-btn" disabled={busy || !records.length} onClick={() => void backup(records)}>Export Object JSON</button>
        <button type="button" className="sdfw-btn" disabled={busy} onClick={() => uploadRef.current?.click()}>Import Object JSON</button>
        <button type="button" className="sdfw-btn" disabled={busy} onClick={() => glbUploadRef.current?.click()}>Import .glb</button>
        <button type="button" className="sdfw-btn" disabled={busy} onClick={() => void run(async () => {
          const result = await exportGrahamBellStudioBackup(props.paletteSnapshot);
          setMessage(`Exported ${result.filename} with ${result.objectCount} objects, saved packings, and palettes. Stage arrangements, textures, and Undo history are not included.`);
        })}>Export Backup</button>
        <button type="button" className="sdfw-btn" disabled={busy} onClick={() => scopedUploadRef.current?.click()}>Import Backup</button>
      </div>
      <p className="sdfw-hint">Scoped Backup includes Graham Bell objects with geometry, saved packings, and custom palettes. Stage arrangements, textures, and Undo history are not included.</p>
      <input ref={uploadRef} type="file" accept=".json,application/json" aria-label="Import Object Library JSON" hidden
        onChange={e => {
          const file = e.currentTarget.files?.[0]; e.currentTarget.value = '';
          if (!file) return;
          void run(async () => {
            if (file.size > 50 * 1024 * 1024) throw new Error('Import a backup smaller than 50 MB.');
            setMessage('Reading backup; rebuilding recipe-only shapes if needed…');
            const imported = await importObjectSetFromJson(await file.text(), rebuildSavedObject);
            await refresh(); setMessage(`Imported ${imported.length} object${imported.length === 1 ? '' : 's'} as new copies. Existing saves were not overwritten.`);
          });
        }} />
      <input ref={glbUploadRef} type="file" accept=".glb,model/gltf-binary" aria-label="Import Smart GLB" hidden
        onChange={e => {
          const file = e.currentTarget.files?.[0]; e.currentTarget.value = '';
          if (!file) return;
          void run(async () => {
            if (file.size > 50 * 1024 * 1024) throw new Error('Import a .glb smaller than 50 MB.');
            const imported = await importSmartGlb(await file.arrayBuffer(), file.name);
            await saveObjectToSet(imported.record);
            await refresh();
            setMessage(`Imported “${imported.record.name}” (${imported.record.triangleCount?.toLocaleString() ?? '?'} triangles; ${
              imported.hadAwlMetadata ? 'AWL recipe metadata preserved' : 'geometry only'
            }).`);
          });
        }} />
      <input ref={scopedUploadRef} type="file" accept=".json,application/json" aria-label="Import Graham Bell Scoped Backup" hidden
        onChange={e => {
          const file = e.currentTarget.files?.[0]; e.currentTarget.value = '';
          if (!file) return;
          void run(async () => {
            if (file.size > 50 * 1024 * 1024) throw new Error('Import a scoped backup smaller than 50 MB.');
            const report = await importGrahamBellStudioBackup(await file.text(), rebuildSavedObject, props.onRestorePalettes);
            await refresh();
            const summary = `Backup restored: ${report.objectsImported} objects, ${report.singlePackingsAdded} single packings, ${report.mixedPackingsAdded} mixed packings${report.palettesRestored ? ', palettes restored' : ''}.`;
            setMessage(report.warnings.length ? `${summary} Warnings: ${report.warnings.join(' ')}` : summary);
          });
        }} />
      <label className="objlib-field">Triangle cap per added object
        <select aria-label="Stage triangle cap" value={cap} onChange={e => setCap(Number(e.target.value))}>
          {[3000, 6000, 12000, 24000].map(n => <option key={n} value={n}>{n.toLocaleString()}</option>)}
        </select>
      </label>
      <p className="sdfw-hint">The cap affects loaded Stage copies only. It never reduces your saved original. These are static additions, not new physics bodies.</p>
      <p className="sdfw-hint">Load on Stage replaces the displayed shape. Add to Stage keeps it and places another object beside it.</p>
      {busy && <p role="status">Working…</p>}
      {message && <p role="status" className="objlib-message">{message}</p>}
      {error && <p role="alert" className="objlib-error">{error}</p>}
      <ul className="objlib-list" aria-label="Saved objects">
        {records.map(record => <li key={record.id}>
          {record.thumbnailDataUrl && <img src={record.thumbnailDataUrl} alt="" width={48} height={48} />}
          <div className="objlib-record">
            <strong>{record.name}</strong>
            <small>{record.triangleCount?.toLocaleString() ?? '?'} triangles · {new Date(record.createdAt).toLocaleDateString()}</small>
            <div className="objlib-actions">
              <button type="button" className="sdfw-btn" disabled={busy} onClick={() => void place(record, false)} aria-label={`Load ${record.name} on Stage`}>Load on Stage</button>
              {props.onAdd && <button type="button" className="sdfw-btn" disabled={busy} onClick={() => void place(record, true)} aria-label={`Add ${record.name} to Stage`}>Add to Stage</button>}
              <button type="button" className="sdfw-btn" disabled={busy} onClick={() => void backup([record])} aria-label={`Backup ${record.name}`}>Backup</button>
              <button type="button" className="sdfw-btn" disabled={busy} onClick={() => void exportGlb(record)} aria-label={`Export ${record.name} as GLB`}>Export .glb</button>
              <button type="button" className="sdfw-btn" disabled={busy} aria-label={`Delete ${record.name}`}
                onClick={() => {
                  if (window.confirm(`Delete “${record.name}” from this browser's library? Export a backup first if you want to keep it.`)) {
                    void run(async () => { await deleteObjectFromSet(record.id); await refresh(); setMessage(`Deleted “${record.name}”.`); });
                  }
                }}>Delete</button>
            </div>
          </div>
        </li>)}
      </ul>
      {!records.length && <p className="sdfw-hint">No saved objects yet. Use Save preview below the preview, or Save Stage object on the main screen.</p>}
      {!!props.stageItems?.length && <div className="objlib-stage">
        <strong>Added Stage objects</strong>
        <ul className="objlib-list">{props.stageItems.map(item => <li key={item.id}>
          <span>{item.name}</span>
          <button type="button" className="sdfw-btn" disabled={busy} onClick={() => props.onRemove?.(item.id)} aria-label={`Remove ${item.name} from Stage`}>Remove</button>
        </li>)}</ul>
        <button type="button" className="sdfw-btn" disabled={busy} onClick={() => {
          if (window.confirm('Remove all library additions from Stage? Saved objects and the original Stage object will be kept.')) props.onClear?.();
        }}>Clear added objects</button>
      </div>}
    </details>
  );
}
