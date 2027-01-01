/**
 * Tiny IndexedDB key-value + media-index + activity/pack wrapper with an
 * in-memory fallback (used in tests / environments without IndexedDB).
 */
import { openDB, type IDBPDatabase } from 'idb';
import type { ActivityEvent } from './activity';
import { isSupportedLanguage, type LanguageCode } from './languages';

const DB_NAME = 'bornfluent';
const DB_VERSION = 3;

export interface MediaIndexRecord {
  key: string;
  size: number;
  mime: string;
  cachedAt: string;
  /** Native file URI (file:///...) for Capacitor Filesystem cached entries. */
  uri?: string;
}

export interface PackFileRecord {
  key: string;
  bytes?: number;
  sha256?: string;
}

export interface PackRecord {
  packId: string;
  type: 'numbers' | 'community-story' | string;
  version: number;
  installedAt: string;
  bytes: number;
  files: string[];
  meta?: Record<string, unknown>;
}

const memory = new Map<string, unknown>();
const memoryMedia = new Map<string, MediaIndexRecord>();
const memoryBlobs = new Map<string, Blob>();
const memoryActivity = new Map<number, ActivityEvent>();
const memoryPacks = new Map<string, PackRecord>();
let memoryActivityNextId = 1;

let dbPromise: Promise<IDBPDatabase | null> | null = null;
let dbInstance: IDBPDatabase | null = null;

function hasIDB(): boolean {
  return typeof indexedDB !== 'undefined';
}

function getDB(): Promise<IDBPDatabase | null> {
  if (!hasIDB()) return Promise.resolve(null);
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion, _newVersion, transaction) {
        // v1 stores are preserved when upgrading an existing device database.
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
        if (!db.objectStoreNames.contains('media')) {
          db.createObjectStore('media', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('blobs')) db.createObjectStore('blobs');
        if (oldVersion < 2 || !db.objectStoreNames.contains('activity')) {
          if (!db.objectStoreNames.contains('activity')) {
            db.createObjectStore('activity', { keyPath: 'id', autoIncrement: true });
          }
        }
        if (oldVersion < 2 || !db.objectStoreNames.contains('packs')) {
          if (!db.objectStoreNames.contains('packs')) {
            db.createObjectStore('packs', { keyPath: 'packId' });
          }
        }
        if (oldVersion < 3 && db.objectStoreNames.contains('activity')) {
          const activityStore = transaction.objectStore('activity');
          if (!activityStore.indexNames.contains('language')) {
            activityStore.createIndex('language', 'language');
          }
          // Legacy events without a language field are normalized to `zh`
          // when read (see getAllActivityEvents).
        }
      },
    }).then((db) => {
      dbInstance = db;
      return db;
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

// ---------------------------------------------------------------------------
// Media index + blobs
// ---------------------------------------------------------------------------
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

// ---------------------------------------------------------------------------
// Activity events (local-only analytics)
// ---------------------------------------------------------------------------
export async function addActivityEvent(
  event: Omit<ActivityEvent, 'id'> & { id?: number },
): Promise<ActivityEvent> {
  const db = await getDB();
  if (!db) {
    const id =
      typeof event.id === 'number' && event.id > 0 ? event.id : memoryActivityNextId++;
    if (id >= memoryActivityNextId) memoryActivityNextId = id + 1;
    const normalized = { ...event, language: event.language ?? 'zh' };
    const record = { ...normalized, id };
    memoryActivity.set(id, record);
    return record;
  }
  const normalized = { ...event, language: event.language ?? 'zh' };
  if (typeof normalized.id === 'number') {
    await db.put('activity', normalized as ActivityEvent);
    return normalized as ActivityEvent;
  }
  const { id: _ignored, ...rest } = normalized;
  const key = await db.add('activity', rest);
  return { ...rest, id: Number(key) } as ActivityEvent;
}

function compareActivity(a: ActivityEvent, b: ActivityEvent): number {
  const timeDiff = Date.parse(a.occurredAt) - Date.parse(b.occurredAt);
  if (timeDiff !== 0 && !Number.isNaN(timeDiff)) return timeDiff;
  return (a.id ?? 0) - (b.id ?? 0);
}

export interface ActivityQuery {
  since?: string;
  until?: string;
  limit?: number;
  language?: LanguageCode;
}

/** Returns activity events oldest-first, optionally filtered by local date/ISO. */
export async function getActivityEvents(query: ActivityQuery = {}): Promise<ActivityEvent[]> {
  const all = await getAllActivityEvents();
  let out = query.language
    ? all.filter((event) => (event.language ?? 'zh') === query.language)
    : all;
  if (query.since) {
    const since = query.since;
    const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(since);
    out = out.filter((event) => {
      if (dateOnly) return (event.localDate || event.occurredAt.slice(0, 10)) >= since;
      return event.occurredAt >= since;
    });
  }
  if (query.until) {
    const until = query.until;
    const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(until);
    out = out.filter((event) => {
      if (dateOnly) return (event.localDate || event.occurredAt.slice(0, 10)) <= until;
      return event.occurredAt <= until;
    });
  }
  if (typeof query.limit === 'number' && query.limit >= 0) {
    out = out.slice(-query.limit);
  }
  return out;
}

export async function getAllActivityEvents(language?: LanguageCode): Promise<ActivityEvent[]> {
  const db = await getDB();
  const normalize = (event: ActivityEvent): ActivityEvent =>
    isSupportedLanguage(event.language) ? event : { ...event, language: 'zh' };
  const rows = db
    ? ((await db.getAll('activity')) as ActivityEvent[]).map(normalize)
    : Array.from(memoryActivity.values()).map(normalize);
  const filtered = language
    ? rows.filter((event) => (event.language ?? 'zh') === language)
    : rows;
  return filtered.sort(compareActivity);
}

/** Deletes events older than `cutoff` (`YYYY-MM-DD` local date or ISO instant). */
export async function deleteActivityEventsBefore(cutoff: string): Promise<number> {
  const isDateKey = /^\d{4}-\d{2}-\d{2}$/.test(cutoff);
  const db = await getDB();
  const matches = (event: ActivityEvent): boolean => {
    if (isDateKey) {
      const key = event.localDate || event.occurredAt.slice(0, 10);
      return key < cutoff;
    }
    return event.occurredAt < cutoff;
  };
  if (!db) {
    let removed = 0;
    for (const [id, event] of Array.from(memoryActivity.entries())) {
      if (matches(event)) {
        memoryActivity.delete(id);
        removed += 1;
      }
    }
    return removed;
  }
  const rows = (await db.getAll('activity')) as ActivityEvent[];
  const tx = db.transaction('activity', 'readwrite');
  let removed = 0;
  for (const event of rows) {
    if (matches(event) && typeof event.id === 'number') {
      tx.store.delete(event.id);
      removed += 1;
    }
  }
  await tx.done;
  return removed;
}

export async function clearActivity(): Promise<void> {
  const db = await getDB();
  if (!db) {
    memoryActivity.clear();
    memoryActivityNextId = 1;
    return;
  }
  await db.clear('activity');
}

// ---------------------------------------------------------------------------
// Installed offline pack records
// ---------------------------------------------------------------------------
export async function getAllPackRecords(): Promise<PackRecord[]> {
  const db = await getDB();
  if (!db) return Array.from(memoryPacks.values());
  return (await db.getAll('packs')) as PackRecord[];
}

export async function getPackRecord(packId: string): Promise<PackRecord | undefined> {
  const db = await getDB();
  if (!db) return memoryPacks.get(packId);
  return (await db.get('packs', packId)) as PackRecord | undefined;
}

export async function putPackRecord(record: PackRecord): Promise<void> {
  const db = await getDB();
  if (!db) {
    memoryPacks.set(record.packId, record);
    return;
  }
  await db.put('packs', record);
}

export async function deletePackRecord(packId: string): Promise<void> {
  const db = await getDB();
  if (!db) {
    memoryPacks.delete(packId);
    return;
  }
  await db.delete('packs', packId);
}

export async function clearPacks(): Promise<void> {
  const db = await getDB();
  if (!db) {
    memoryPacks.clear();
    return;
  }
  await db.clear('packs');
}

/** Test helper: reset all module-level caches/memory state. */
export function __resetDbForTests(): void {
  try {
    dbInstance?.close();
  } catch {
    /* ignore */
  }
  dbInstance = null;
  memory.clear();
  memoryMedia.clear();
  memoryBlobs.clear();
  memoryActivity.clear();
  memoryPacks.clear();
  memoryActivityNextId = 1;
  dbPromise = null;
}

/** Test helper: clears all object stores (keeps the database open and usable). */
export async function clearAllData(): Promise<void> {
  const db = await getDB();
  if (!db) {
    memory.clear();
    memoryMedia.clear();
    memoryBlobs.clear();
    memoryActivity.clear();
    memoryPacks.clear();
    memoryActivityNextId = 1;
    return;
  }
  await db.clear('kv');
  await db.clear('media');
  await db.clear('blobs');
  await db.clear('activity');
  await db.clear('packs');
}
