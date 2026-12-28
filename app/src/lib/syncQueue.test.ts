import { describe, expect, it } from 'vitest';
import {
  ackOutboxBatch,
  createEmptyOutbox,
  enqueueCategory,
  enqueueDeletedCategory,
  enqueueDeletedListeningMiss,
  enqueueListeningMiss,
  enqueueSettings,
  enqueueStoryProgress,
  enqueueWordProgress,
  hasPendingOutbox,
  mergeByUpdatedAt,
  prepareOutbox,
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
    outbox = enqueueCategory(outbox, 7, { id: 3, name: 'Food' });

    expect(hasPendingOutbox(outbox)).toBe(true);
    const batch = takeOutboxBatch(outbox)!;
    expect(batch.payload.settings).toEqual({ theme: 'dark' });
    expect(batch.payload.wordProgress).toHaveLength(1);
    expect((batch.payload.wordProgress as any[])[0].status).toBe('known');
    expect(batch.payload.storyProgress).toHaveLength(1);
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

  it('queues category deletions and cancels matching pending updates', () => {
    let outbox = createEmptyOutbox(7);
    outbox = enqueueCategory(outbox, 7, { id: 3, name: 'Food' });
    outbox = enqueueDeletedCategory(outbox, 7, { id: 3, name: 'Food' });
    let batch = takeOutboxBatch(outbox)!;
    expect(batch.payload.categories).toBeUndefined();
    expect(batch.payload.deleteCategories).toEqual([3]);

    // Re-creating the same client id cancels the pending delete.
    outbox = enqueueCategory(outbox, 7, { id: 3, name: 'Food' });
    batch = takeOutboxBatch(outbox)!;
    expect(batch.payload.deleteCategories).toBeUndefined();
    expect(batch.payload.categories).toHaveLength(1);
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
