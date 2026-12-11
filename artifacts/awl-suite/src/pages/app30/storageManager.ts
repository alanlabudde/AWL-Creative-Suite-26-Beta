export interface Discovery {
  id: string;
  shapeVerts: { x: number; y: number }[];
  heeschNumber: number;
  taxonomy: 'perfect' | 'near-miss' | 'fractal';
  timestamp: number;
  latticeId: string;
  score: number;
}

const DB_NAME = 'AWLGIFSDatabase';
const DB_VERSION = 1;
const STORE_NAME = 'discoveries';

let dbInstance: IDBDatabase | null = null;

export function initDB(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (dbInstance) { resolve(); return; }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onerror = () =>
      reject(new Error(`IndexedDB open failed: ${request.error?.message}`));
    request.onsuccess = () => { dbInstance = request.result; resolve(); };
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
  });
}

export function saveDiscovery(d: Discovery): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!dbInstance) { reject(new Error('DB not initialised')); return; }
    const tx = dbInstance.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(d);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(new Error(`Write failed: ${tx.error?.message}`));
  });
}

export function getAllDiscoveries(): Promise<Discovery[]> {
  return new Promise((resolve, reject) => {
    if (!dbInstance) { reject(new Error('DB not initialised')); return; }
    const tx = dbInstance.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(new Error(`Read failed: ${req.error?.message}`));
  });
}

export function deleteDiscovery(id: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!dbInstance) { reject(new Error('DB not initialised')); return; }
    const tx = dbInstance.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(new Error(`Delete failed: ${tx.error?.message}`));
  });
}
