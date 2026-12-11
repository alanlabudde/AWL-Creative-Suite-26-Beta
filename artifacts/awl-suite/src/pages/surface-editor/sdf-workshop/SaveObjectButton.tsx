import { useState } from 'react';
import { indexedWorkshopMesh } from './objectRecipe';
import { newObjectId, saveObjectToSet } from './objectSetStore';
import type { WorkshopMesh } from './types';

export const OBJECT_LIBRARY_CHANGED = 'awl-object-library-changed';
const buttonStyle = { minHeight: 40, border: '1px solid #94b3a8', borderRadius: 8, padding: '8px 12px', color: '#193f3c', background: '#f9fcf6' };

export default function SaveObjectButton({ label, disabled, getObject }: {
  label: string;
  disabled?: boolean;
  getObject: () => { mesh: WorkshopMesh; recipe: Record<string, unknown>; thumbnailDataUrl?: string };
}) {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('My sculpture');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  return <div style={{ margin: '8px 0', minWidth: 0 }}>
    <button type="button" className="sdfw-btn" style={buttonStyle} disabled={disabled || busy}
      onClick={() => { setNaming(true); setMessage(''); }}>{label}</button>
    {naming && <form style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}
      onSubmit={event => {
        event.preventDefault();
        if (disabled || busy || !name.trim()) return;
        setBusy(true); setMessage('');
        void Promise.resolve().then(() => {
          const snapshot = getObject();
          return saveObjectToSet({
            id: newObjectId(), name: name.trim(), createdAt: Date.now(), recipe: snapshot.recipe,
            ...indexedWorkshopMesh(snapshot.mesh), triangleCount: snapshot.mesh.triangleCount,
            thumbnailDataUrl: snapshot.thumbnailDataUrl,
          });
        }).then(() => {
          setNaming(false); setMessage(`Saved “${name.trim()}” to Object Library.`);
          window.dispatchEvent(new Event(OBJECT_LIBRARY_CHANGED));
        }).catch(error => setMessage(`Could not save: ${error instanceof Error ? error.message : String(error)}`))
          .finally(() => setBusy(false));
      }}>
      <label style={{ fontSize: 12 }}>Object name
        <input aria-label={`${label} name`} value={name} maxLength={120} required
          onChange={e => setName(e.target.value)}
          style={{ display: 'block', minHeight: 38, padding: 6, color: '#183f3b', background: '#fff', border: '1px solid #9eb9b2', borderRadius: 6 }} />
      </label>
      <button type="submit" className="sdfw-btn" style={buttonStyle} disabled={disabled || busy || !name.trim()}>{busy ? 'Saving…' : 'Save'}</button>
      <button type="button" className="sdfw-btn" style={buttonStyle} disabled={busy} onClick={() => setNaming(false)}>Cancel</button>
    </form>}
    {message && <p role="status" style={{ fontSize: 12, margin: '6px 0' }}>{message}</p>}
  </div>;
}
