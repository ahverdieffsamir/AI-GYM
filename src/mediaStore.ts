import { MediaRecordMeta } from './types';

const DB_NAME = 'lfk_progress_media_v1';
const DB_VERSION = 1;
const STORE_NAME = 'media_items';

interface StoredMediaRow extends MediaRecordMeta {
  blob: Blob;
}

export interface MediaItemWithUrl extends MediaRecordMeta {
  url: string;
}

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB недоступен в этом браузере'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Ошибка открытия базы медиа'));
  });
}

export async function saveMediaItem(
  meta: MediaRecordMeta,
  blob: Blob
): Promise<void> {
  const db = await openMediaDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const row: StoredMediaRow = { ...meta, blob };
    store.put(row);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Не удалось сохранить файл'));
    };
  });
}

export async function listMediaItems(): Promise<MediaItemWithUrl[]> {
  try {
    const db = await openMediaDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        db.close();
        const rows = (req.result as StoredMediaRow[]) ?? [];
        const items: MediaItemWithUrl[] = rows
          .sort((a, b) => b.createdAt - a.createdAt)
          .map(({ blob, ...meta }) => ({
            ...meta,
            url: URL.createObjectURL(blob),
          }));
        resolve(items);
      };
      req.onerror = () => {
        db.close();
        reject(req.error ?? new Error('Ошибка чтения медиа'));
      };
    });
  } catch {
    return [];
  }
}

export async function deleteMediaItem(id: string): Promise<void> {
  const db = await openMediaDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.delete(id);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Не удалось удалить файл'));
    };
  });
}

export async function linkMediaToSession(
  ids: string[],
  sessionId: string
): Promise<void> {
  if (ids.length === 0) return;
  const db = await openMediaDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    for (const id of ids) {
      const getReq = store.get(id);
      getReq.onsuccess = () => {
        const existing = getReq.result as StoredMediaRow | undefined;
        if (existing) {
          store.put({ ...existing, sessionId });
        }
      };
    }
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Ошибка привязки медиа'));
    };
  });
}
