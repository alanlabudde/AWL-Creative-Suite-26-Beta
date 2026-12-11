export interface Discovery {
  id: string;
  shapeVerts: { x: number; y: number }[];
  heeschNumber: number;
  taxonomy: 'perfect' | 'near-miss' | 'fractal';
  timestamp: number;
  latticeId: string;
}

const DB_NAME = 'GeometryHunterDatabase';
const DB_VERSION = 1;
const STORE_NAME = 'discoveries';

let dbInstance: IDBDatabase | null = null;

export function initDB(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (dbInstance) {
      resolve();
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onerror = () => {
      reject(new Error(`Failed to establish IndexedDB connection context: ${request.error?.message}`));
    };

    request.onsuccess = () => {
      dbInstance = request.result;
      resolve();
    };

    request.onupgradeneeded = (event) => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
  });
}

export function saveDiscovery(d: Discovery): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!dbInstance) {
      reject(new Error('IndexedDB execution invoked before initDB compilation completed.'));
      return;
    }

    const transaction = dbInstance.transaction(STORE_NAME, 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    const request = store.put(d);

    transaction.oncomplete = () => {
      resolve();
    };

    transaction.onerror = () => {
      reject(new Error(`Write transaction failed to commit to IndexedDB: ${transaction.error?.message}`));
    };
  });
}

export function getAllDiscoveries(): Promise<Discovery[]> {
  return new Promise((resolve, reject) => {
    if (!dbInstance) {
      reject(new Error('IndexedDB execution invoked before initDB compilation completed.'));
      return;
    }

    const transaction = dbInstance.transaction(STORE_NAME, 'readonly');
    const store = transaction.objectStore(STORE_NAME);
    const request = store.getAll();

    request.onsuccess = () => {
      resolve(request.result);
    };

    request.onerror = () => {
      reject(new Error(`Failed to extract records from object store array: ${request.error?.message}`));
    };
  });
}

export function deleteDiscovery(id: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!dbInstance) {
      reject(new Error('IndexedDB execution invoked before initDB compilation completed.'));
      return;
    }

    const transaction = dbInstance.transaction(STORE_NAME, 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    const request = store.delete(id);

    transaction.oncomplete = () => {
      resolve();
    };

    transaction.onerror = () => {
      reject(new Error(`Failed to delete indexed entity with identifier ${id}: ${transaction.error?.message}`));
    };
  });
}
