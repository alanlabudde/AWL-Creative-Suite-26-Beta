import { useState } from 'react';
import type { LibraryStageGroup } from './libraryStage';
import type { StageLibraryItem } from './ObjectLibrary';
import SaveObjectButton from './SaveObjectButton';
import { downloadBinaryFile, exportStageAssemblyToSmartGlb } from './smartGlb';
import type { WorkshopMesh } from './types';

export default function StageObjectControls({ items, onRemove, onClear, stageMesh, stageRecipe, stageGroup }: {
  items: StageLibraryItem[]; onRemove: (id: string) => void; onClear: () => void;
  stageMesh: WorkshopMesh | null; stageRecipe: string; stageGroup?: LibraryStageGroup | null;
}) {
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const selectedItem = stageGroup?.items.find(item => item.id === selected) ?? null;
  const act = (action: () => void) => {
    try { action(); setSelected(''); setError(''); setStatus(''); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };
  const exportStage = async () => {
    if (busy || (!stageGroup && !stageMesh)) return;
    setBusy(true); setError(''); setStatus('');
    try {
      const group: LibraryStageGroup = stageGroup ?? {
        base: stageMesh,
        restore: {
          geometryMode: 'polyhedron', polyhedronRecipe: stageRecipe,
          stretchX: 1, stretchY: 1, stretchZ: 1, tilingEnabled: false, netView: false,
        },
        items: [],
      };
      const buffer = await exportStageAssemblyToSmartGlb(group, 'Graham Bell Stage');
      downloadBinaryFile(buffer, `graham-bell-stage-${new Date().toISOString().slice(0, 10)}.glb`);
      setStatus('Exported Stage .glb. This preserves the combined geometry; restoring a multi-object Stage layout is not included yet.');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return <section aria-label="Stage object saving and removal" className="surface-stage-objects"
    style={{ padding: '6px 12px', background: '#e5eee7', color: '#193f3c', borderRadius: 8, margin: '8px 0', flexShrink: 0 }}>
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
      <SaveObjectButton label="Save Whole Stage" disabled={!stageMesh}
        getObject={() => ({ mesh: stageMesh!, recipe: { kind: 'mesh', sourceRecipe: stageRecipe } })} />
      {selectedItem && <SaveObjectButton label="Save Selected Object" disabled={busy}
        getObject={() => ({ mesh: selectedItem.mesh, recipe: { kind: 'mesh', sourceRecipe: selectedItem.name } })} />}
      <button type="button" className="surface-tool-button" disabled={busy || (!stageGroup && !stageMesh)}
        onClick={() => void exportStage()}>{busy ? 'Exporting…' : 'Export Stage .glb'}</button>
      <label style={{ display: 'grid', gap: 3, fontSize: 12 }}>Stage objects · {items.length} added
        <span>
          <select aria-label="Select Stage object by name" value={items.some(i => i.id === selected) ? selected : ''}
            onChange={e => setSelected(e.target.value)}
            style={{ minHeight: 40, maxWidth: '100%', color: '#193f3c', background: '#fff', border: '1px solid #9eb9b2', borderRadius: 6, padding: 6 }}>
            <option value="">{items.length ? 'Choose an added object…' : 'No library additions'}</option>
            {items.map((item, index) => <option key={item.id} value={item.id}>{index + 1}. {item.name}</option>)}
          </select>
        </span>
      </label>
      <button type="button" className="surface-tool-button" disabled={!items.some(i => i.id === selected)}
        onClick={() => act(() => onRemove(selected))}>Remove selected</button>
      <button type="button" className="surface-tool-button" disabled={!items.length}
        onClick={() => {
          if (window.confirm('Clear all library additions from Stage? Your saved objects and original Stage object will remain.')) act(onClear);
        }}>Clear added objects</button>
    </div>
    {status && <p role="status" style={{ fontSize: 12, margin: '4px 0 0' }}>{status}</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
