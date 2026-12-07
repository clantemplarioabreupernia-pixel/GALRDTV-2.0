import { MediaClip } from '../types';

const DB_NAME = 'CristalTvLocalVault_v1';
const DB_VERSION = 1;
const STORE_CLIPS = 'media_clips';

export interface VaultStoredClip {
  id: string;
  title: string;
  category: MediaClip['category'];
  duration: string;
  durationSeconds: number;
  sponsor?: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
  blob: Blob;
}

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB no disponible en este navegador.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_CLIPS)) {
        db.createObjectStore(STORE_CLIPS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Error abriendo bóveda local.'));
  });
}

export async function saveClipToVault(clip: VaultStoredClip): Promise<void> {
  const db = await openVaultDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_CLIPS, 'readwrite');
    tx.objectStore(STORE_CLIPS).put(clip);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Error guardando clip en bóveda.'));
  });
  db.close();
}

export async function listVaultClips(): Promise<Array<MediaClip & { sizeBytes: number; createdAt: string }>> {
  const db = await openVaultDb();
  const rows = await new Promise<VaultStoredClip[]>((resolve, reject) => {
    const tx = db.transaction(STORE_CLIPS, 'readonly');
    const req = tx.objectStore(STORE_CLIPS).getAll();
    req.onsuccess = () => resolve((req.result as VaultStoredClip[]) ?? []);
    req.onerror = () => reject(req.error ?? new Error('Error leyendo bóveda.'));
  });
  db.close();

  return rows
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((row) => ({
      id: row.id,
      title: row.title,
      category: row.category,
      duration: row.duration,
      durationSeconds: row.durationSeconds,
      sponsor: row.sponsor,
      url: URL.createObjectURL(row.blob),
      isLocal: true,
      sizeBytes: row.sizeBytes,
      createdAt: row.createdAt,
    }));
}

export async function deleteVaultClip(id: string): Promise<void> {
  const db = await openVaultDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_CLIPS, 'readwrite');
    tx.objectStore(STORE_CLIPS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Error eliminando clip.'));
  });
  db.close();
}
