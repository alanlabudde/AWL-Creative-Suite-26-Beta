// Browser-local library adapted from Gemini's supplied module.
// Geometry is always retained locally; it is optional only in exported backups.
import { applyOrderFinder } from './orderFinder';
import { cleanOrderMesh } from './orderMeshSafety';

export interface SavedObjectRecipe {
  id: string;
  name: string;
  createdAt: number;
  recipe: Record<string, unknown>;
  thumbnailDataUrl?: string;
}
export interface SavedObjectRecord extends SavedObjectRecipe {
  positions?: Float32Array;
  indices?: Uint32Array;
  triangleCount?: number;
}
export interface SafeMeshResult {
  positions: Float32Array;
  indices: Uint32Array;
  wasDecimated: boolean;
  originalTriangles: number;
  finalTriangles: number;
}
const DB_NAME = 'AWL_ObjectSet_DB';
const STORE_NAME = 'objects';
const MAX_COORDINATES = 900_000;
export const newObjectId = () => `obj_${crypto.randomUUID()}`;

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('This browser does not provide local object storage.')); return; }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE_NAME)) req.result.createObjectStore(STORE_NAME, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open the Object Library.'));
    req.onblocked = () => reject(new Error('Close another tab using the Object Library, then retry.'));
  });
}
async function writeRecords(records: SavedObjectRecord[], deleteId?: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    if (deleteId !== undefined) store.delete(deleteId);
    else records.forEach(record => store.put(record));
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onabort = tx.onerror = () => { db.close(); reject(tx.error ?? new Error('Object save failed. Browser storage may be full.')); };
  });
}
export async function saveObjectToSet(record: SavedObjectRecord): Promise<void> {
  if (!record.positions?.length || !record.indices?.length) throw new Error('A local save must include the shape geometry.');
  const validated = validateRecord(record);
  await writeRecords([validated]);
}
export async function listObjectSet(): Promise<SavedObjectRecord[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    tx.oncomplete = () => { db.close(); resolve((req.result as SavedObjectRecord[]).sort((a, b) => b.createdAt - a.createdAt)); };
    tx.onabort = tx.onerror = () => { db.close(); reject(tx.error ?? new Error('Could not read the Object Library.')); };
  });
}
export async function deleteObjectFromSet(id: string): Promise<void> { await writeRecords([], id); }

function validateRecord(value: unknown): SavedObjectRecord {
  if (!value || typeof value !== 'object') throw new Error('Invalid object record.');
  const r = value as Record<string, unknown>;
  if (typeof r.name !== 'string' || !r.name.trim() || !r.recipe || typeof r.recipe !== 'object' || Array.isArray(r.recipe)) {
    throw new Error('Each object needs a name and recipe/settings.');
  }
  const record: SavedObjectRecord = {
    id: typeof r.id === 'string' && r.id.length < 200 ? r.id : newObjectId(),
    name: r.name.trim().slice(0, 120),
    createdAt: typeof r.createdAt === 'number' && Number.isFinite(r.createdAt) ? r.createdAt : Date.now(),
    recipe: structuredClone(r.recipe as Record<string, unknown>),
  };
  if (typeof r.thumbnailDataUrl === 'string' && r.thumbnailDataUrl.length < 200_000 &&
      /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(r.thumbnailDataUrl)) {
    record.thumbnailDataUrl = r.thumbnailDataUrl;
  }
  if (r.positions !== undefined || r.indices !== undefined) {
    const p = r.positions, idx = r.indices;
    if (!(Array.isArray(p) || p instanceof Float32Array) || !(Array.isArray(idx) || idx instanceof Uint32Array) ||
        !p.length || p.length > MAX_COORDINATES || p.length % 3 || !idx.length || idx.length > MAX_COORDINATES || idx.length % 3 ||
        !Array.from(p).every(x => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= 1e6) ||
        !Array.from(idx).every(x => Number.isInteger(x) && x >= 0 && x < p.length / 3)) {
      throw new Error(`Invalid or oversized geometry in "${record.name}". Nothing was imported.`);
    }
    record.positions = Float32Array.from(p);
    record.indices = Uint32Array.from(idx);
    record.triangleCount = idx.length / 3;
  }
  return record;
}
export function serializeObjectSet(records: SavedObjectRecord[], includeGeometry = true): string {
  if (!records.length || records.length > 200) throw new Error('Export 1–200 objects at a time. Use an individual object’s Backup button for a large library.');
  const text = JSON.stringify({
    format: 'AWL_OBJECT_SET_V1', exportedAt: new Date().toISOString(), includeGeometry,
    items: records.map(r => ({
      id: r.id, name: r.name, createdAt: r.createdAt, recipe: r.recipe, thumbnailDataUrl: r.thumbnailDataUrl,
      ...(includeGeometry && r.positions && r.indices ? {
        positions: Array.from(r.positions), indices: Array.from(r.indices), triangleCount: r.indices.length / 3,
      } : {}),
    })),
  }, null, 2);
  if (new Blob([text]).size > 50 * 1024 * 1024) throw new Error('Backup exceeds 50 MB. Use each object’s Backup button instead.');
  return text;
}
export function parseObjectSetJson(text: string): SavedObjectRecord[] {
  if (text.length > 50 * 1024 * 1024) throw new Error('This backup is too large. Import a file smaller than 50 MB.');
  const data = JSON.parse(text);
  if (!Array.isArray(data) && data?.format !== 'AWL_OBJECT_SET_V1') throw new Error('Not an AWL Object Set backup.');
  const items = Array.isArray(data) ? data : data.items;
  if (!Array.isArray(items) || !items.length || items.length > 200) throw new Error('A backup must contain 1–200 objects.');
  // Validate the entire file before any database writes. Import copies never overwrite existing IDs.
  return items.map(value => ({ ...validateRecord(value), id: newObjectId() }));
}
export async function importObjectSetFromJson(
  text: string, rebuild?: (record: SavedObjectRecord) => Promise<SavedObjectRecord>,
): Promise<SavedObjectRecord[]> {
  const records: SavedObjectRecord[] = [];
  for (let record of parseObjectSetJson(text)) {
    if (!record.positions || !record.indices) {
      if (!rebuild) throw new Error('This recipe-only backup needs reconstruction before it can be saved locally.');
      record = await rebuild(record);
    }
    if (!record.positions || !record.indices) throw new Error('Could not rebuild the imported shape.');
    records.push(validateRecord(record));
  }
  await writeRecords(records);
  return records;
}
export function exportObjectSetToJson(records: SavedObjectRecord[], includeGeometry = true): void {
  const blob = new Blob([serializeObjectSet(records, includeGeometry)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `awl-object-set-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
export function captureCanvasThumbnail(source: HTMLCanvasElement | null, size = 160): string | undefined {
  if (!source) return undefined;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    ctx.fillStyle = '#0f172a'; ctx.fillRect(0, 0, size, size);
    ctx.drawImage(source, 0, 0, size, size);
    return canvas.toDataURL('image/jpeg', 0.72);
  } catch { return undefined; }
}

export function ensureStageSafeMesh(positions: Float32Array, indices: Uint32Array, maxTriangles = 12_000): SafeMeshResult {
  if (!Number.isInteger(maxTriangles) || maxTriangles < 4) throw new Error('Triangle cap must be an integer of at least four.');
  const originalTriangles = indices.length / 3;
  const source = cleanOrderMesh({ positions, indices });
  let mesh = source;
  // Always reduce from the original, not an already damaged approximation.
  for (let target = maxTriangles; mesh.indices.length / 3 > maxTriangles && target >= 1; target = Math.floor(target / 2)) {
    mesh = cleanOrderMesh(applyOrderFinder(source, { mode: 'vertexClustering', targetFaces: target }));
  }
  const finalTriangles = mesh.indices.length / 3;
  if (finalTriangles > maxTriangles) throw new Error('Could not meet the triangle cap safely. Choose a lower resolution or Cruncher mode.');
  return { ...mesh, wasDecimated: finalTriangles < originalTriangles, originalTriangles, finalTriangles };
}
