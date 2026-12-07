// IndexedDB Video Vault Storage for persistent local video management
export interface StoredLocalVideo {
  id: string;
  fileName: string;
  title: string;
  blob?: Blob | File;
  objectUrl?: string;
  durationStr: string;
  durationSeconds: number;
  category:
    | 'NOTICIAS'
    | 'CINE_CLASICO'
    | 'NOVELA'
    | 'REALITY_SHOW'
    | 'DOCUMENTAL'
    | 'DEPORTES'
    | 'MUSICAL'
    | 'PUBLICIDAD'
    | 'CULTURA'
    | 'ESPECIAL';
  sponsor: string;
  time: string;
  dayOffset: number;
  orderIndex: number;
  createdAt: number;
}

const DB_NAME = 'CristalTvLocalVault_v1';
const DB_VERSION = 1;
const STORE_NAME = 'videos';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      return reject(new Error('IndexedDB no está disponible en este navegador'));
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('orderIndex', 'orderIndex', { unique: false });
        store.createIndex('dayOffset', 'dayOffset', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

const objectUrlCache = new Map<string, string>();

export async function getAllStoredVideos(): Promise<StoredLocalVideo[]> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const request = store.getAll();

      request.onsuccess = () => {
        const results = (request.result || []) as StoredLocalVideo[];
        results.sort((a, b) => {
          if (a.dayOffset !== b.dayOffset) return a.dayOffset - b.dayOffset;
          return a.orderIndex - b.orderIndex;
        });

        const mapped = results.map((v) => {
          if (v.blob) {
            if (!objectUrlCache.has(v.id)) {
              objectUrlCache.set(v.id, URL.createObjectURL(v.blob));
            }
            return {
              ...v,
              objectUrl: objectUrlCache.get(v.id),
            };
          }
          return v;
        });

        resolve(mapped);
      };

      request.onerror = () => reject(request.error);
    });
  } catch (err) {
    console.warn('Error reading from IndexedDB:', err);
    return [];
  }
}

export async function saveStoredVideo(video: StoredLocalVideo): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);

    const { objectUrl: _stripped, ...dataToSave } = video;
    void _stripped;

    const req = store.put(dataToSave);
    req.onsuccess = () => {
      if (video.blob && !objectUrlCache.has(video.id)) {
        objectUrlCache.set(video.id, URL.createObjectURL(video.blob));
      }
      resolve();
    };
    req.onerror = () => reject(req.error);
  });
}

export async function updateStoredVideo(
  id: string,
  updates: Partial<StoredLocalVideo>,
): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const getReq = store.get(id);

    getReq.onsuccess = () => {
      const existing = getReq.result as StoredLocalVideo | undefined;
      if (!existing) {
        return resolve();
      }
      const { objectUrl: _stripped, ...updated } = { ...existing, ...updates };
      void _stripped;

      const putReq = store.put(updated);
      putReq.onsuccess = () => resolve();
      putReq.onerror = () => reject(putReq.error);
    };

    getReq.onerror = () => reject(getReq.error);
  });
}

export async function deleteStoredVideo(id: string): Promise<void> {
  const db = await openDb();
  if (objectUrlCache.has(id)) {
    try {
      URL.revokeObjectURL(objectUrlCache.get(id)!);
    } catch {
      // Ignore revoke error
    }
    objectUrlCache.delete(id);
  }

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function clearAllStoredVideos(): Promise<void> {
  objectUrlCache.forEach((url) => {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Ignore revoke error
    }
  });
  objectUrlCache.clear();

  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.clear();
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('Error clearing IndexedDB:', err);
  }
}

export function getCachedVideoUrl(id: string): string | undefined {
  return objectUrlCache.get(id);
}
