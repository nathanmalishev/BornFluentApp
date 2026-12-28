/**
 * Tiny IndexedDB key-value + media-index wrapper with an in-memory fallback
 * (used in tests / environments without IndexedDB).
 */
import { openDB, type IDBPDatabase } from 'idb';

const DB_NAME = 'bornfluent';
const DB_VERSION = 1;

export interface MediaIndexRecord {
  key: string;
  size: number;
  mime: string;
  cachedAt: string;
  /** Native file URI (file:///...) for Capacitor Filesystem cached entries. */
  uri?: string;
}

const memory = new Map<string, unknown>();
const memoryMedia = new Map<string, MediaIndexRecord>();
const memoryBlobs = new Map<string, Blob>();

let dbPromise: Promise<IDBPDatabase | null> | null = null;

function hasIDB(): boolean {
  return typeof indexedDB !== 'undefined';
}

function getDB(): Promise<IDBPDatabase | null> {
  if (!hasIDB()) return Promise.resolve(null);
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
        if (!db.objectStoreNames.contains('media')) db.createObjectStore('media', { keyPath: 'key' });
        if (!db.objectStoreNames.contains('blobs')) db.createObjectStore('blobs');
      },
    });
  }
  return dbPromise;
}

export async function kvGet<T>(key: string): Promise<T | undefined> {
  const db = await getDB();
  if (!db) return memory.get(key) as T | undefined;
  return (await db.get('kv', key)) as T | undefined;
}

export async function kvSet(key: string, value: unknown): Promise<void> {
  const db = await getDB();
  if (!db) {
    memory.set(key, value);
    return;
  }
  await db.put('kv', value, key);
}

export async function kvDelete(key: string): Promise<void> {
  const db = await getDB();
  if (!db) {
    memory.delete(key);
    return;
  }
  await db.delete('kv', key);
}

export async function getAllMediaIndex(): Promise<MediaIndexRecord[]> {
  const db = await getDB();
  if (!db) return Array.from(memoryMedia.values());
  return (await db.getAll('media')) as MediaIndexRecord[];
}

export async function getMediaIndex(key: string): Promise<MediaIndexRecord | undefined> {
  const db = await getDB();
  if (!db) return memoryMedia.get(key);
  return (await db.get('media', key)) as MediaIndexRecord | undefined;
}

export async function putMediaIndex(record: MediaIndexRecord): Promise<void> {
  const db = await getDB();
  if (!db) {
    memoryMedia.set(record.key, record);
    return;
  }
  await db.put('media', record);
}

/** Persists many media index rows in a single IndexedDB transaction. */
export async function putMediaIndexMany(records: MediaIndexRecord[]): Promise<void> {
  if (records.length === 0) return;
  const db = await getDB();
  if (!db) {
    for (const record of records) memoryMedia.set(record.key, record);
    return;
  }
  const tx = db.transaction('media', 'readwrite');
  for (const record of records) tx.store.put(record);
  await tx.done;
}

export async function deleteMediaIndex(key: string): Promise<void> {
  const db = await getDB();
  if (!db) {
    memoryMedia.delete(key);
    return;
  }
  await db.delete('media', key);
}

export async function clearMediaIndex(): Promise<void> {
  const db = await getDB();
  if (!db) {
    memoryMedia.clear();
    return;
  }
  await db.clear('media');
}

// Fallback blob storage when Cache Storage is unavailable (jsdom / some WebViews).
export async function putBlob(key: string, blob: Blob): Promise<void> {
  const db = await getDB();
  if (!db) {
    memoryBlobs.set(key, blob);
    return;
  }
  await db.put('blobs', blob, key);
}

export async function getBlob(key: string): Promise<Blob | undefined> {
  const db = await getDB();
  if (!db) return memoryBlobs.get(key);
  return (await db.get('blobs', key)) as Blob | undefined;
}

export async function deleteBlob(key: string): Promise<void> {
  const db = await getDB();
  if (!db) {
    memoryBlobs.delete(key);
    return;
  }
  await db.delete('blobs', key);
}

export async function clearBlobs(): Promise<void> {
  const db = await getDB();
  if (!db) {
    memoryBlobs.clear();
    return;
  }
  await db.clear('blobs');
}

/** Test helper: reset all module-level caches/memory state. */
export function __resetDbForTests(): void {
  memory.clear();
  memoryMedia.clear();
  memoryBlobs.clear();
  dbPromise = null;
}

/** Test helper: clears all object stores (keeps the database open and usable). */
export async function clearAllData(): Promise<void> {
  const db = await getDB();
  if (!db) {
    memory.clear();
    memoryMedia.clear();
    memoryBlobs.clear();
    return;
  }
  await db.clear('kv');
  await db.clear('media');
  await db.clear('blobs');
}
