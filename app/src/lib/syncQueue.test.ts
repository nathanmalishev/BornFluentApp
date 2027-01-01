import { describe, expect, it } from 'vitest';
import {
  ackOutboxBatch,
  createEmptyOutbox,
  enqueueTag,
  enqueueDeletedTag,
  enqueueDeletedListeningMiss,
  enqueueDeletedStoryProgress,
  enqueueDeletedWordProgress,
  enqueueListeningMiss,
  enqueueSettings,
  enqueueStoryProgress,
  enqueueWordProgress,
  hasPendingOutbox,
  mergeByUpdatedAt,
  LOCAL_TAG_ID_BASE,
  normalizeOutbox,
  prepareOutbox,
  remapOutboxTagIds,
  suppressTag,
  suppressedStoryKeys,
  suppressedWordKeys,
  takeOutboxBatch,
} from './syncQueue';

describe('syncQueue outbox', () => {
  it('coalesces per-record changes and only sends the latest snapshot', () => {
    let outbox = createEmptyOutbox(7);
    outbox = enqueueSettings(outbox, 7, { theme: 'dark' });
    outbox = enqueueWordProgress(outbox, 7, {
      dictionaryEntryId: 42,
      status: 'learning',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    outbox = enqueueWordProgress(outbox, 7, {
      dictionaryEntryId: 42,
      status: 'known',
      updatedAt: '2026-01-01T00:00:01.000Z',
    });
    outbox = enqueueStoryProgress(outbox, 7, {
      storyId: 1,
      percentComplete: 10,
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    outbox = enqueueTag(outbox, 7, { id: 3, name: 'Food' });

    expect(hasPendingOutbox(outbox)).toBe(true);
    const batch = takeOutboxBatch(outbox)!;
    expect(batch.payload.settings).toEqual({ theme: 'dark' });
    expect(batch.payload.wordProgress).toHaveLength(1);
    expect((batch.payload.wordProgress as any[])[0].status).toBe('known');
    expect(batch.payload.storyProgress).toHaveLength(1);
    expect(batch.payload.tags).toEqual([{ id: 3, name: 'Food' }]);
    expect(batch.payload.categories).toEqual([{ id: 3, name: 'Food' }]);
  });

  it('acknowledges only the sent snapshot so newer edits survive', () => {
    let outbox = createEmptyOutbox(7);
    outbox = enqueueWordProgress(outbox, 7, {
      dictionaryEntryId: 42,
      status: 'learning',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    outbox = enqueueSettings(outbox, 7, { theme: 'dark' });
    const batch = takeOutboxBatch(outbox)!;

    // A newer edit lands while the request is in flight.
    outbox = enqueueWordProgress(outbox, 7, {
      dictionaryEntryId: 42,
      status: 'known',
      updatedAt: '2026-01-01T00:00:02.000Z',
    });

    const acked = ackOutboxBatch(outbox, batch);
    expect(acked.settings).toBeNull();
    expect(acked.wordProgress['42'].value.status).toBe('known');
    const next = takeOutboxBatch(acked)!;
    expect(next.payload.settings).toBeUndefined();
    expect((next.payload.wordProgress as any[])[0].status).toBe('known');
  });

  it('resets the outbox when a different user signs in', () => {
    let outbox = createEmptyOutbox(7);
    outbox = enqueueWordProgress(outbox, 7, { dictionaryEntryId: 1, status: 'known' });
    const switched = prepareOutbox(outbox, 8);
    expect(switched.userId).toBe(8);
    expect(hasPendingOutbox(switched)).toBe(false);
  });

  it('stores tag deletions as local-only tombstones and never sends delete payloads', () => {
    let outbox = createEmptyOutbox(7);
    outbox = enqueueTag(outbox, 7, { id: 3, name: 'Food' });
    outbox = enqueueDeletedTag(outbox, 7, { id: 3, name: 'Food' });
    expect(outbox.tags).toEqual({});
    expect(outbox.suppressedTags['3'].value).toEqual({ id: 3, name: 'Food' });
    expect(hasPendingOutbox(outbox)).toBe(false);
    expect(takeOutboxBatch(outbox)).toBeNull();

    // Re-creating the same name/id cancels the tombstone and queues the upsert.
    outbox = enqueueTag(outbox, 7, { id: 3, name: 'Food' });
    expect(outbox.suppressedTags).toEqual({});
    const batch = takeOutboxBatch(outbox)!;
    expect(batch.payload.tags).toHaveLength(1);
    expect(batch.payload.categories).toHaveLength(1);
    expect((batch.payload as any).deleteTags).toBeUndefined();
    expect((batch.payload as any).deleteCategories).toBeUndefined();
  });

  it('serializes word progress with tagIds plus legacy categoryId alias', () => {
    let outbox = createEmptyOutbox(7);
    outbox = enqueueWordProgress(outbox, 7, {
      dictionaryEntryId: 42,
      status: 'learning',
      tagIds: [5, 2, 5],
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    outbox = enqueueWordProgress(outbox, 7, {
      dictionaryEntryId: 43,
      status: 'known',
      tagIds: [],
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    const batch = takeOutboxBatch(outbox)!;
    const rows = batch.payload.wordProgress as any[];
    expect(rows.find((r) => r.dictionaryEntryId === 42)).toMatchObject({
      tagIds: [2, 5],
      categoryId: 2,
    });
    expect(rows.find((r) => r.dictionaryEntryId === 43)).toMatchObject({
      tagIds: [],
      categoryId: null,
    });
  });

  it('includes referenced tag upserts in a word batch even when their outbox entry was acked', () => {
    const tempId = LOCAL_TAG_ID_BASE;
    let outbox = createEmptyOutbox(7);
    outbox = enqueueWordProgress(outbox, 7, {
      dictionaryEntryId: 42,
      status: 'learning',
      tagIds: [tempId],
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    const batch = takeOutboxBatch(outbox, {
      tags: [{ id: tempId, name: 'Class', createdAt: '2026-01-01T00:00:00.000Z' }],
    })!;
    expect(batch.payload.tags).toEqual([
      { id: tempId, name: 'Class', createdAt: '2026-01-01T00:00:00.000Z' },
    ]);
    expect(batch.payload.categories).toEqual(batch.payload.tags);
  });
  it('remaps tag ids in pending word rows and tag entries', () => {
    const tempId = LOCAL_TAG_ID_BASE;
    let outbox = createEmptyOutbox(7);
    outbox = enqueueTag(outbox, 7, { id: tempId, name: 'Class' });
    outbox = enqueueWordProgress(outbox, 7, {
      dictionaryEntryId: 42,
      status: 'learning',
      tagIds: [tempId, 1],
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    const remapped = remapOutboxTagIds(outbox, new Map([[tempId, 5]]));
    expect(remapped.tags['5'].value.id).toBe(5);
    expect(remapped.tags[String(tempId)]).toBeUndefined();
    expect(remapped.wordProgress['42'].value.tagIds).toEqual([1, 5]);
  });
  it('suppresses a tag name without dropping pending tag upserts', () => {
    let outbox = createEmptyOutbox(7);
    outbox = enqueueTag(outbox, 7, { id: 2, name: 'Lesson 1' });
    outbox = suppressTag(outbox, 7, { id: 2, name: 'Class 5' });
    expect(outbox.tags['2'].value).toEqual({ id: 2, name: 'Lesson 1' });
    expect(outbox.suppressedTags['2'].value).toEqual({
      id: 2,
      name: 'Class 5',
    });
    expect(hasPendingOutbox(outbox)).toBe(true);
    const batch = takeOutboxBatch(outbox)!;
    expect(batch.payload.tags).toEqual([{ id: 2, name: 'Lesson 1' }]);

    // A tombstone alone is local-only and never makes the outbox pending.
    const tombstoneOnly = suppressTag(createEmptyOutbox(7), 7, {
      id: 2,
      name: 'Class 5',
    });
    expect(hasPendingOutbox(tombstoneOnly)).toBe(false);
    expect(takeOutboxBatch(tombstoneOnly)).toBeNull();
  });
  it('still removes pending tag upserts for actual tag deletion', () => {
    let outbox = createEmptyOutbox(7);
    outbox = enqueueTag(outbox, 7, { id: 3, name: 'Food' });
    outbox = enqueueDeletedTag(outbox, 7, { id: 3, name: 'Food' });
    expect(outbox.tags).toEqual({});
    expect(outbox.suppressedTags['3'].value).toEqual({ id: 3, name: 'Food' });
  });
  it('does not remap suppressed tag tombstones when tag ids are canonicalized', () => {
    const tempId = LOCAL_TAG_ID_BASE;
    let outbox = createEmptyOutbox(7);
    outbox = suppressTag(outbox, 7, { id: 2, name: 'Class 5' });
    outbox = enqueueWordProgress(outbox, 7, {
      dictionaryEntryId: 42,
      status: 'learning',
      tagIds: [tempId],
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    const remapped = remapOutboxTagIds(
      outbox,
      new Map([
        [tempId, 5],
        [2, 3],
      ]),
    );
    expect(remapped.wordProgress['42'].value.tagIds).toEqual([5]);
    expect(remapped.suppressedTags['2'].value).toEqual({
      id: 2,
      name: 'Class 5',
    });
    expect(remapped.suppressedTags['3']).toBeUndefined();
  });
  it('migrates legacy outbox wordProgress categoryId values to tagIds', () => {
    const legacy = {
      userId: 7,
      nextSeq: 6,
      settings: null,
      wordProgress: {
        '42': {
          seq: 1,
          queuedAt: '2026-01-01T00:00:00Z',
          value: {
            dictionaryEntryId: 42,
            status: 'learning',
            categoryId: 5,
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
        },
        '43': {
          seq: 2,
          queuedAt: '2026-01-01T00:00:00Z',
          value: {
            dictionaryEntryId: 43,
            status: 'known',
            categoryId: null,
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
        },
        '44': {
          seq: 3,
          queuedAt: '2026-01-01T00:00:00Z',
          value: {
            dictionaryEntryId: 44,
            status: 'saved',
            tagIds: [7, 2, 7],
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
        },
        '45': {
          seq: 4,
          queuedAt: '2026-01-01T00:00:00Z',
          value: {
            dictionaryEntryId: 45,
            status: 'saved',
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
        },
      },
    };
    const outbox = normalizeOutbox(legacy);
    expect(outbox.wordProgress['42'].value.tagIds).toEqual([5]);
    expect((outbox.wordProgress['42'].value as any).categoryId).toBeUndefined();
    expect(outbox.wordProgress['43'].value.tagIds).toEqual([]);
    expect(outbox.wordProgress['44'].value.tagIds).toEqual([2, 7]);
    expect(outbox.wordProgress['45'].value.tagIds).toEqual([]);

    const batch = takeOutboxBatch(outbox)!;
    const rows = batch.payload.wordProgress as any[];
    expect(rows.find((r) => r.dictionaryEntryId === 42)).toMatchObject({
      tagIds: [5],
      categoryId: 5,
    });
    expect(rows.find((r) => r.dictionaryEntryId === 43)).toMatchObject({
      tagIds: [],
      categoryId: null,
    });
    const normalizedAgain = normalizeOutbox(JSON.parse(JSON.stringify(outbox)));
    expect(normalizedAgain.wordProgress['42'].value.tagIds).toEqual([5]);
    expect((normalizedAgain.wordProgress['42'].value as any).categoryId).toBeUndefined();
  });
  it('migrates legacy outbox categories/deletedCategories to tags/deletedTags', () => {
    const legacy = {
      userId: 7,
      nextSeq: 4,
      settings: null,
      wordProgress: {},
      categories: { '3': { seq: 1, queuedAt: '2026-01-01T00:00:00Z', value: { id: 3, name: 'Food' } } },
      deletedCategories: { '4': { seq: 2, queuedAt: '2026-01-01T00:00:00Z', value: { id: 4, name: 'Old' } } },
      storyProgress: {},
      listeningMisses: {},
      deletedListeningMisses: {},
    };
    const outbox = normalizeOutbox(legacy);
    expect(outbox.tags['3'].value.name).toBe('Food');
    expect(outbox.suppressedTags['4'].value.name).toBe('Old');
    expect((outbox as any).categories).toBeUndefined();
    expect((outbox as any).deletedCategories).toBeUndefined();
    expect((outbox as any).deletedTags).toBeUndefined();
  });

  it('replaces a queued listening miss with a delete (and vice versa)', () => {
    let outbox = createEmptyOutbox(7);
    outbox = enqueueListeningMiss(outbox, 7, { sentenceId: 101, missCount: 1 });
    outbox = enqueueDeletedListeningMiss(outbox, 7, 101);
    let batch = takeOutboxBatch(outbox)!;
    expect(batch.payload.listeningMisses).toBeUndefined();
    expect(batch.payload.deleteListeningMisses).toEqual([101]);

    outbox = enqueueListeningMiss(outbox, 7, { sentenceId: 101, missCount: 1 });
    batch = takeOutboxBatch(outbox)!;
    expect(batch.payload.listeningMisses).toHaveLength(1);
    expect(batch.payload.deleteListeningMisses).toBeUndefined();
  });

  it('persists local suppression tombstones without queuing server work and clears them on re-add', () => {
    let outbox = createEmptyOutbox(7);
    outbox = enqueueWordProgress(outbox, 7, {
      dictionaryEntryId: 42,
      status: 'learning',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    outbox = enqueueDeletedWordProgress(outbox, 7, 42);
    expect(outbox.wordProgress).toEqual({});
    expect(suppressedWordKeys(outbox).has('42')).toBe(true);
    expect(hasPendingOutbox(outbox)).toBe(false);
    expect(pendingOutboxCount(outbox)).toBe(0);
    expect(takeOutboxBatch(outbox)).toBeNull();

    const normalized = normalizeOutbox(JSON.parse(JSON.stringify(outbox)));
    expect(suppressedWordKeys(normalized).has('42')).toBe(true);
    expect(normalized.suppressedWordProgress['42'].value).toBe(42);

    outbox = enqueueWordProgress(outbox, 7, {
      dictionaryEntryId: 42,
      status: 'known',
      updatedAt: '2026-01-02T00:00:00.000Z',
    });
    expect(suppressedWordKeys(outbox).has('42')).toBe(false);
    expect(hasPendingOutbox(outbox)).toBe(true);

    let storyOutbox = createEmptyOutbox(7);
    storyOutbox = enqueueDeletedStoryProgress(storyOutbox, 7, 9);
    expect(suppressedStoryKeys(storyOutbox).has('9')).toBe(true);
    expect(hasPendingOutbox(storyOutbox)).toBe(false);
    storyOutbox = enqueueStoryProgress(storyOutbox, 7, {
      storyId: 9,
      percentComplete: 5,
      updatedAt: '2026-01-02T00:00:00.000Z',
    });
    expect(suppressedStoryKeys(storyOutbox).has('9')).toBe(false);
    expect(hasPendingOutbox(storyOutbox)).toBe(true);
  });
});

describe('mergeByUpdatedAt', () => {
  it('adopts newer server records and keeps newer local records', () => {
    const local = {
      '1': { status: 'learning', updatedAt: '2026-01-01T00:00:00.000Z' },
      '2': { status: 'known', updatedAt: '2026-01-01T00:00:05.000Z' },
    };
    const remote = {
      '1': { status: 'known', updatedAt: '2026-01-01T00:00:10.000Z' },
      '2': { status: 'needs_practice', updatedAt: '2026-01-01T00:00:01.000Z' },
      '3': { status: 'learning', updatedAt: '2026-01-01T00:00:00.000Z' },
    };
    const merged = mergeByUpdatedAt(local, remote);
    expect(merged['1'].status).toBe('known');
    expect(merged['2'].status).toBe('known');
    expect(merged['3'].status).toBe('learning');
  });

  it('never lets server records overwrite pending local edits', () => {
    const local = {
      '1': { status: 'known', updatedAt: '2026-01-01T00:00:00.000Z' },
    };
    const remote = {
      '1': { status: 'learning', updatedAt: '2026-01-01T00:00:10.000Z' },
    };
    const merged = mergeByUpdatedAt(local, remote, { pendingKeys: new Set(['1']) });
    expect(merged['1'].status).toBe('known');
  });

  it('keeps local identity when the server returns identical records', () => {
    const local = {
      '1': { status: 'known', updatedAt: '2026-01-01T00:00:00.000Z' },
    };
    const remote = {
      '1': { status: 'known', updatedAt: '2026-01-01T00:00:00.000Z' },
    };
    const merged = mergeByUpdatedAt(local, remote);
    expect(merged).toBe(local);
    expect(merged['1']).toBe(local['1']);
  });

  it('does not let timestamp-less seed records overwrite newer local records', () => {
    const local = {
      '1': { status: 'known', updatedAt: '2026-01-01T00:00:00.000Z' },
    };
    const remote = {
      '1': { status: 'learning', updatedAt: '1970-01-01T00:00:00.000Z' },
    };
    const merged = mergeByUpdatedAt(local, remote);
    expect(merged['1'].status).toBe('known');
  });
});

import {
  detectSyncConflicts,
  pendingOutboxCount,
  removeOutboxRecord,
  syncConflictSignature,
} from './syncQueue';

describe('pendingOutboxCount', () => {
  it('counts every pending record including settings and tombstones', () => {
    let outbox = createEmptyOutbox(1);
    expect(pendingOutboxCount(outbox)).toBe(0);
    outbox = enqueueSettings(outbox, 1, { theme: 'dark' });
    outbox = enqueueWordProgress(outbox, 1, { dictionaryEntryId: 14, status: 'known' });
    outbox = enqueueWordProgress(outbox, 1, { dictionaryEntryId: 13, status: 'known' });
    outbox = enqueueTag(outbox, 1, { id: 1, name: 'Food' });
    outbox = enqueueDeletedTag(outbox, 1, { id: 2, name: 'Old' });
    outbox = enqueueStoryProgress(outbox, 1, { storyId: 5 });
    outbox = enqueueListeningMiss(outbox, 1, { sentenceId: 9 });
    outbox = enqueueDeletedListeningMiss(outbox, 1, 10);
    // Deleted-tag tombstones are local-only and not counted as pending work.
    expect(outbox.suppressedTags['2'].value.name).toBe('Old');
    expect(pendingOutboxCount(outbox)).toBe(7);
  });
});

describe('detectSyncConflicts', () => {
  const localWord = {
    dictionaryEntryId: 14,
    status: 'known',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
  const remoteNewer = {
    ...localWord,
    status: 'saved',
    updatedAt: '2026-01-02T00:00:00.000Z',
  };

  it('detects pending local word progress superseded by newer remote records', () => {
    let outbox = createEmptyOutbox(1);
    outbox = enqueueWordProgress(outbox, 1, localWord);
    const conflicts = detectSyncConflicts({
      outbox,
      localWordProgress: { '14': localWord },
      remoteWordProgress: { '14': remoteNewer },
    });
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]).toMatchObject({
      id: 'wordProgress:14',
      recordType: 'wordProgress',
      key: '14',
      local: localWord,
      remote: remoteNewer,
      localUpdatedAt: localWord.updatedAt,
      remoteUpdatedAt: remoteNewer.updatedAt,
    });
    expect(syncConflictSignature(conflicts[0])).toContain('wordProgress|14|');
  });

  it('does not conflict for remote-only, local-only, unchanged, or newer local values', () => {
    let outbox = createEmptyOutbox(1);
    const noPending = detectSyncConflicts({
      outbox,
      localWordProgress: {},
      remoteWordProgress: { '14': remoteNewer },
    });
    expect(noPending).toEqual([]);

    outbox = enqueueWordProgress(outbox, 1, localWord);
    expect(
      detectSyncConflicts({
        outbox,
        remoteWordProgress: { '14': { ...localWord } },
      }),
    ).toEqual([]);
    expect(
      detectSyncConflicts({
        outbox,
        remoteWordProgress: {
          '14': { ...localWord, status: 'saved', updatedAt: '2025-12-01T00:00:00.000Z' },
        },
      }),
    ).toEqual([]);
    expect(detectSyncConflicts({ outbox, remoteWordProgress: {} })).toEqual([]);
  });

  it('detects tag, settings, and listening miss conflicts but ignores tombstones/story LWW', () => {
    let outbox = createEmptyOutbox(1);
    outbox = enqueueTag(outbox, 1, { id: 3, name: 'Food', createdAt: '2026-01-01T00:00:00Z' });
    outbox = enqueueSettings(outbox, 1, { theme: 'dark', fontSize: 'large' });
    outbox = enqueueListeningMiss(outbox, 1, {
      sentenceId: 101,
      missCount: 1,
      lastScore: 40,
      lastMissedAt: '2026-01-01T00:00:00.000Z',
    });
    const conflicts = detectSyncConflicts({
      outbox,
      localTags: [{ id: 3, name: 'Food', createdAt: '2026-01-01T00:00:00Z' }],
      remoteTags: [{ id: 3, name: 'Meals', createdAt: '2026-01-01T00:00:00Z' }],
      remoteSettings: { theme: 'light', fontSize: 'large' },
      remoteListeningMisses: {
        '101': {
          sentenceId: 101,
          missCount: 2,
          lastScore: 55,
          lastMissedAt: '2026-01-02T00:00:00.000Z',
        },
      },
    });
    expect(conflicts.map((c) => c.id).sort()).toEqual([
      'listeningMiss:101',
      'settings:settings',
      'tag:3',
    ]);
    expect(conflicts.find((c) => c.id === 'settings:settings')?.localUpdatedAt).toBeTruthy();

    // Deleted tags/listening misses (tombstones) never conflict or resurrect.
    let tombstoned = createEmptyOutbox(1);
    tombstoned = enqueueDeletedTag(tombstoned, 1, { id: 3, name: 'Food' });
    tombstoned = enqueueDeletedListeningMiss(tombstoned, 1, 101);
    const tombstoneConflicts = detectSyncConflicts({
      outbox: tombstoned,
      remoteTags: [{ id: 3, name: 'Food', createdAt: '2026-01-01T00:00:00Z' }],
      remoteListeningMisses: {
        '101': {
          sentenceId: 101,
          missCount: 2,
          lastScore: 55,
          lastMissedAt: '2026-01-02T00:00:00.000Z',
        },
      },
    });
    expect(tombstoneConflicts).toEqual([]);
  });

  it('removes only the chosen pending record when keeping the remote version', () => {
    let outbox = createEmptyOutbox(1);
    outbox = enqueueSettings(outbox, 1, { theme: 'dark' });
    outbox = enqueueWordProgress(outbox, 1, { dictionaryEntryId: 14, status: 'known' });
    outbox = enqueueTag(outbox, 1, { id: 3, name: 'Food' });
    outbox = enqueueListeningMiss(outbox, 1, { sentenceId: 101 });
    let next = removeOutboxRecord(outbox, 'wordProgress', '14');
    expect(next.wordProgress).toEqual({});
    expect(next.settings).not.toBeNull();
    next = removeOutboxRecord(next, 'settings', 'settings');
    expect(next.settings).toBeNull();
    next = removeOutboxRecord(next, 'tag', '3');
    expect(next.tags).toEqual({});
    next = removeOutboxRecord(next, 'listeningMiss', '101');
    expect(next.listeningMisses).toEqual({});
  });
});
