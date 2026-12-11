const DATABASE_NAME = "graham-bell-flying-world";
const DATABASE_VERSION = 1;
const STORE_NAME = "images";

export type FlightImageSlot = "sky" | "floor";

function openImageDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("This browser does not support local image storage."));
  }

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open local image storage."));
    request.onblocked = () => reject(new Error("Local image storage is blocked by another browser tab."));
  });
}

export async function loadFlightImage(slot: FlightImageSlot): Promise<Blob | null> {
  const database = await openImageDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readonly");
    const request = transaction.objectStore(STORE_NAME).get(slot);
    request.onsuccess = () => resolve(request.result instanceof Blob ? request.result : null);
    request.onerror = () => reject(request.error ?? new Error("Could not load the saved image."));
    transaction.oncomplete = () => database.close();
    transaction.onerror = () => {
      database.close();
      reject(transaction.error ?? new Error("Could not load the saved image."));
    };
  });
}

export async function saveFlightImage(slot: FlightImageSlot, image: Blob): Promise<void> {
  const database = await openImageDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).put(image, slot);
    transaction.oncomplete = () => {
      database.close();
      resolve();
    };
    transaction.onerror = () => {
      database.close();
      reject(transaction.error ?? new Error("Could not save the image in this browser."));
    };
    transaction.onabort = () => {
      database.close();
      reject(transaction.error ?? new Error("The image could not be saved."));
    };
  });
}

export async function deleteFlightImage(slot: FlightImageSlot): Promise<void> {
  const database = await openImageDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).delete(slot);
    transaction.oncomplete = () => {
      database.close();
      resolve();
    };
    transaction.onerror = () => {
      database.close();
      reject(transaction.error ?? new Error("Could not remove the saved image."));
    };
    transaction.onabort = () => {
      database.close();
      reject(transaction.error ?? new Error("The image could not be removed."));
    };
  });
}
