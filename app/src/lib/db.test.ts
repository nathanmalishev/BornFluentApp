import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  __resetDbForTests,
  addActivityEvent,
  clearActivity,
  clearAllData,
  clearPacks,
  deleteActivityEventsBefore,
  deletePackRecord,
  getAllActivityEvents,
  getAllPackRecords,
  getActivityEvents,
  getPackRecord,
  kvGet,
  kvSet,
  putPackRecord,
} from './db';

function deleteDatabase(): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.deleteDatabase('bornfluent');
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    req.onblocked = () => resolve();
  });
}

function openV1Database(): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('bornfluent', 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      db.createObjectStore('kv');
      db.createObjectStore('media', { keyPath: 'key' });
      db.createObjectStore('blobs');
    };
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(['kv', 'media', 'blobs'], 'readwrite');
      tx.objectStore('kv').put({ legacy: true }, 'legacy-key');
      tx.objectStore('media').put({
        key: 'seed/audio/legacy.mp3',
        size: 12,
        mime: 'audio/mpeg',
        cachedAt: '2026-01-01T00:00:00.000Z',
      });
      tx.objectStore('blobs').put(new Blob(['legacy']), 'seed/audio/legacy.mp3');
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => reject(tx.error);
    };
    req.onerror = () => reject(req.error);
  });
}

const sampleEvent = {
  occurredAt: '2026-01-02T10:00:00.000Z',
  localDate: '2026-01-02',
  tzOffsetMin: 0,
  type: 'word_reviewed' as const,
  count: 1,
};

describe('IndexedDB v2 stores', () => {
  beforeEach(async () => {
    __resetDbForTests();
    await deleteDatabase();
  });

  afterEach(() => {
    __resetDbForTests();
  });

  it('upgrades a v1 database while preserving kv/media/blobs', async () => {
    await openV1Database();
    expect(await kvGet('legacy-key')).toEqual({ legacy: true });
    const { getAllMediaIndex, getBlob } = await import('./db');
    const media = await getAllMediaIndex();
    expect(media).toHaveLength(1);
    expect(media[0].key).toBe('seed/audio/legacy.mp3');
    expect(await getBlob('seed/audio/legacy.mp3')).toBeDefined();

    // New stores work after upgrade.
    const added = await addActivityEvent(sampleEvent);
    expect(added.id).toBeGreaterThan(0);
    await putPackRecord({
      packId: 'numbers',
      type: 'numbers',
      version: 1,
      installedAt: '2026-01-02T00:00:00.000Z',
      bytes: 10,
      files: ['a.mp3'],
    });
    expect((await getAllPackRecords()).map((p) => p.packId)).toEqual(['numbers']);
  });

  it('supports activity CRUD, range queries, pruning and clearing', async () => {
    const first = await addActivityEvent({
      ...sampleEvent,
      occurredAt: '2025-12-31T10:00:00.000Z',
      localDate: '2025-12-31',
    });
    const second = await addActivityEvent({
      ...sampleEvent,
      occurredAt: '2026-01-02T10:00:00.000Z',
      localDate: '2026-01-02',
    });
    const third = await addActivityEvent({
      ...sampleEvent,
      occurredAt: '2026-01-03T10:00:00.000Z',
      localDate: '2026-01-03',
    });
    expect([first.id, second.id, third.id].every((id) => typeof id === 'number')).toBe(true);

    const all = await getAllActivityEvents();
    expect(all.map((e) => e.localDate)).toEqual(['2025-12-31', '2026-01-02', '2026-01-03']);
    expect((await getActivityEvents({ since: '2026-01-02' })).map((e) => e.localDate)).toEqual([
      '2026-01-02',
      '2026-01-03',
    ]);
    expect((await getActivityEvents({ until: '2026-01-02' })).map((e) => e.localDate)).toEqual([
      '2025-12-31',
      '2026-01-02',
    ]);
    expect((await getActivityEvents({ limit: 1 })).map((e) => e.localDate)).toEqual(['2026-01-03']);

    const removed = await deleteActivityEventsBefore('2026-01-02');
    expect(removed).toBe(1);
    expect((await getAllActivityEvents()).map((e) => e.localDate)).toEqual([
      '2026-01-02',
      '2026-01-03',
    ]);
    await clearActivity();
    expect(await getAllActivityEvents()).toEqual([]);
  });

  it('supports pack CRUD and clearAllData clears all stores', async () => {
    await kvSet('k', 'v');
    await addActivityEvent(sampleEvent);
    await putPackRecord({
      packId: 'story-1',
      type: 'community-story',
      version: 2,
      installedAt: '2026-01-02T00:00:00.000Z',
      bytes: 99,
      files: ['x.mp3', 'y.mp3'],
    });
    expect((await getPackRecord('story-1'))?.version).toBe(2);
    await deletePackRecord('story-1');
    expect(await getPackRecord('story-1')).toBeUndefined();
    await putPackRecord({
      packId: 'numbers',
      type: 'numbers',
      version: 1,
      installedAt: '2026-01-02T00:00:00.000Z',
      bytes: 10,
      files: ['a.mp3'],
    });
    await clearAllData();
    expect(await kvGet('k')).toBeUndefined();
    expect(await getAllActivityEvents()).toEqual([]);
    expect(await getAllPackRecords()).toEqual([]);
    await clearPacks();
  });

  it('uses the in-memory fallback when IndexedDB is unavailable', async () => {
    __resetDbForTests();
    const realIDB = globalThis.indexedDB;
    vi.stubGlobal('indexedDB', undefined);
    try {
      const added = await addActivityEvent(sampleEvent);
      expect(added.id).toBe(1);
      const second = await addActivityEvent(sampleEvent);
      expect(second.id).toBe(2);
      expect(await getAllActivityEvents()).toHaveLength(2);
      await putPackRecord({
        packId: 'numbers',
        type: 'numbers',
        version: 1,
        installedAt: '2026-01-02T00:00:00.000Z',
        bytes: 10,
        files: [],
      });
      expect((await getPackRecord('numbers'))?.packId).toBe('numbers');
      await deleteActivityEventsBefore('2026-01-01');
      expect((await getAllActivityEvents()).length).toBe(2);
      await clearAllData();
      expect(await getAllActivityEvents()).toEqual([]);
      expect(await getAllPackRecords()).toEqual([]);
    } finally {
      vi.stubGlobal('indexedDB', realIDB);
      __resetDbForTests();
    }
  });
});
