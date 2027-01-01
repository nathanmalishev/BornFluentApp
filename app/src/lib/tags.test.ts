import { describe, expect, it } from 'vitest';
import {
  applyServerSyncToState,
  loadPersisted,
  normalizeTagIds,
  tagScopeMatches,
} from './store';
import {
  LOCAL_TAG_ID_BASE,
  createEmptyOutbox,
  enqueueDeletedTag,
  enqueueTag,
  normalizeOutbox,
  remapOutboxTagIds,
  suppressTag,
} from './syncQueue';

describe('tag helpers', () => {
  it('normalizes, dedupes, sorts and drops invalid tag ids', () => {
    expect(normalizeTagIds([3, 1, 3, -2, 0, 'nope', 2.5, '4'])).toEqual([1, 3, 4]);
    expect(normalizeTagIds(null)).toEqual([]);
    expect(normalizeTagIds(7)).toEqual([7]);
  });

  it('matches tag scopes for all, untagged, any and all', () => {
    expect(tagScopeMatches([1, 2], 'all')).toBe(true);
    expect(tagScopeMatches(undefined, undefined)).toBe(true);
    expect(tagScopeMatches([], 'untagged')).toBe(true);
    expect(tagScopeMatches([1], 'untagged')).toBe(false);
    expect(tagScopeMatches([1, 2], { tagIds: [2, 3], match: 'any' })).toBe(true);
    expect(tagScopeMatches([1, 2], { tagIds: [2, 3], match: 'all' })).toBe(false);
    expect(tagScopeMatches([1, 2, 3], { tagIds: [2, 3], match: 'all' })).toBe(true);
    expect(tagScopeMatches([1], { tagIds: [], match: 'all' })).toBe(true);
  });
});

describe('persisted state tag migration', () => {
  it('migrates legacy flat categories/categoryId state to tags/tagIds', () => {
    const legacy = {
      schemaVersion: 3,
      preferredLanguage: 'zh',
      languageChosen: true,
      categories: [
        { id: 2, name: 'Food', createdAt: '2026-01-01T00:00:00.000Z' },
        { id: 1, name: 'Class', createdAt: '2026-01-01T00:00:00.000Z' },
      ],
      wordProgress: {
        '14': {
          dictionaryEntryId: 14,
          status: 'learning',
          dueAt: null,
          intervalDays: 0,
          easeFactor: 2.5,
          reps: 0,
          lapses: 0,
          knownStreak: 0,
          lastReviewedAt: null,
          categoryId: 2,
          referenceSentenceId: null,
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      },
    };
    const loaded = loadPersisted(legacy);
    expect(loaded.schemaVersion).toBe(4);
    expect(loaded.tags.map((t) => t.name)).toEqual(['Food', 'Class']);
    expect(loaded.wordProgress['14'].tagIds).toEqual([2]);
    expect(loaded.languages.zh.wordProgress['14'].tagIds).toEqual([2]);
    expect((loaded as any).categories).toBeUndefined();
    expect((loaded.wordProgress['14'] as any).categoryId).toBeUndefined();
  });

  it('migrates language buckets and keeps existing tagIds untouched', () => {
    const legacy = {
      schemaVersion: 3,
      preferredLanguage: 'ru',
      languageChosen: true,
      tags: [{ id: 5, name: 'Travel', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z' }],
      languages: {
        zh: {
          wordProgress: {
            '1': {
              dictionaryEntryId: 1,
              status: 'saved',
              tagIds: [5],
              updatedAt: '2026-01-01T00:00:00.000Z',
            },
          },
          storyProgress: {},
          listeningMisses: {},
          customDictionaryEntries: [],
          activity: [],
          dailyChallenge: {},
        },
        ru: {
          wordProgress: {
            '1': {
              dictionaryEntryId: 1,
              status: 'learning',
              categoryId: 5,
              updatedAt: '2026-01-01T00:00:00.000Z',
            },
          },
          storyProgress: {},
          listeningMisses: {},
          customDictionaryEntries: [],
          activity: [],
          dailyChallenge: {},
        },
      },
    };
    const loaded = loadPersisted(legacy);
    expect(loaded.tags).toEqual([
      {
        id: 5,
        name: 'Travel',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-02T00:00:00.000Z',
      },
    ]);
    expect(loaded.languages.zh.wordProgress['1'].tagIds).toEqual([5]);
    expect(loaded.languages.ru.wordProgress['1'].tagIds).toEqual([5]);
    expect(loaded.languages.ru.wordProgress['1'].status).toBe('learning');
  });
});


describe('server sync tag reconciliation', () => {
  it('does not let a stale server row revert a local tag rename created by name-upsert sync', () => {
    const current = loadPersisted({
      schemaVersion: 4,
      preferredLanguage: 'zh',
      languageChosen: true,
      tags: [
        { id: 1, name: 'Food', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
        { id: 2, name: 'Lesson 1', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z' },
      ],
    });
    const sync = {
      revision: 3,
      settings: null,
      wordProgress: [],
      tags: [
        { id: 1, name: 'Food', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
        { id: 2, name: 'Class 5', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
        { id: 3, name: 'Lesson 1', createdAt: '2026-01-02T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z' },
      ],
      categories: [],
      storyProgress: [],
      listeningMisses: [],
      votes: [],
    } as any;
    let suppressed: Array<{ id: number; name: string }> = [];
    const next = applyServerSyncToState(current, sync, createEmptyOutbox(1), {
      onTagSuppressed: (tags) => {
        suppressed = tags;
      },
    });
    expect(next.tags.map((t) => t.name).sort()).toEqual(['Food', 'Lesson 1']);
    // The renamed tag adopts the canonical server id returned for its new name.
    expect(next.tags.find((t) => t.name === 'Lesson 1')?.id).toBe(3);
    expect(next.tags.some((t) => t.name === 'Class 5')).toBe(false);
    // The stale old server name is tombstoned so later pulls do not restore it.
    expect(suppressed).toEqual([{ id: 2, name: 'Class 5' }]);
  });
  it('adopts canonical server ids for local temp tags and rewrites state/outbox refs', () => {
    const tempId = LOCAL_TAG_ID_BASE;
    const current = loadPersisted({
      schemaVersion: 4,
      preferredLanguage: 'zh',
      languageChosen: true,
      tags: [
        {
          id: tempId,
          name: 'Class',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      wordProgress: {
        '14': {
          dictionaryEntryId: 14,
          status: 'learning',
          tagIds: [tempId],
          updatedAt: '2026-01-02T00:00:00.000Z',
        },
      },
      languages: {
        zh: {
          wordProgress: {
            '14': {
              dictionaryEntryId: 14,
              status: 'learning',
              tagIds: [tempId],
              updatedAt: '2026-01-02T00:00:00.000Z',
            },
          },
          storyProgress: {},
          listeningMisses: {},
          customDictionaryEntries: [],
          activity: [],
          dailyChallenge: {},
        },
        ru: {
          wordProgress: {
            '21': {
              dictionaryEntryId: 21,
              status: 'saved',
              tagIds: [tempId],
              updatedAt: '2026-01-02T00:00:00.000Z',
            },
          },
          storyProgress: {},
          listeningMisses: {},
          customDictionaryEntries: [],
          activity: [],
          dailyChallenge: {},
        },
      },
    });
    let capturedMap = new Map<number, number>();
    const sync = {
      revision: 4,
      settings: null,
      wordProgress: [],
      tags: [
        {
          id: 5,
          name: 'Class',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      categories: [],
      storyProgress: [],
      listeningMisses: [],
      votes: [],
    } as any;
    const next = applyServerSyncToState(current, sync, createEmptyOutbox(1), {
      onTagIdMap: (map) => {
        capturedMap = map;
      },
    });
    expect(next.tags.map((t) => ({ id: t.id, name: t.name }))).toEqual([{ id: 5, name: 'Class' }]);
    expect(next.wordProgress['14'].tagIds).toEqual([5]);
    expect(next.languages.zh.wordProgress['14'].tagIds).toEqual([5]);
    expect(next.languages.ru.wordProgress['21'].tagIds).toEqual([5]);
    expect(capturedMap.get(tempId)).toBe(5);
  });
  it('keeps deleted tags suppressed across sync responses and filters remote word links', () => {
    const current = loadPersisted({
      schemaVersion: 4,
      preferredLanguage: 'zh',
      languageChosen: true,
      tags: [{ id: 5, name: 'Travel', createdAt: '2026-01-01T00:00:00.000Z' }],
      wordProgress: {
        '14': {
          dictionaryEntryId: 14,
          status: 'saved',
          tagIds: [5],
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      },
    });
    let outbox = createEmptyOutbox(1);
    outbox = enqueueDeletedTag(outbox, 1, { id: 3, name: 'Food' });
    const sync = {
      revision: 2,
      settings: null,
      wordProgress: [
        {
          dictionaryEntryId: 14,
          status: 'saved',
          tagIds: [3, 5],
          updatedAt: '2030-01-01T00:00:00.000Z',
        },
      ],
      tags: [
        { id: 3, name: 'Food', createdAt: '2026-01-01T00:00:00.000Z' },
        { id: 5, name: 'Travel', createdAt: '2026-01-01T00:00:00.000Z' },
      ],
      categories: [],
      storyProgress: [],
      listeningMisses: [],
      votes: [],
    } as any;
    const next = applyServerSyncToState(current, sync, outbox);
    expect(next.tags.map((t) => t.name)).toEqual(['Travel']);
    expect(next.wordProgress['14'].tagIds).toEqual([5]);

    const reloaded = normalizeOutbox(JSON.parse(JSON.stringify(outbox)));
    expect(reloaded.suppressedTags['3'].value).toEqual({ id: 3, name: 'Food' });
    const recreated = enqueueTag(reloaded, 1, { id: 3, name: 'Food' });
    expect(recreated.suppressedTags).toEqual({});
  });
  it('keeps a pending local tag rename during hydrate-before-flush sync ', () => {
    const current = loadPersisted({
      schemaVersion: 4,
      preferredLanguage: 'zh',
      languageChosen: true,
      tags: [
        {
          id: 2,
          name: 'Lesson 1',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-03T00:00:00.000Z',
        },
      ],
    });
    let outbox = createEmptyOutbox(1);
    outbox = enqueueTag(outbox, 1, {
      id: 2,
      name: 'Lesson 1',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-03T00:00:00.000Z',
    });
    const sync = {
      revision: 2,
      settings: null,
      wordProgress: [],
      tags: [
        {
          id: 2,
          name: 'Class 5',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-02T00:00:00.000Z',
        },
      ],
      categories: [],
      storyProgress: [],
      listeningMisses: [],
      votes: [],
    } as any;
    let suppressed: Array<{ id: number; name: string }> = [];
    const next = applyServerSyncToState(current, sync, outbox, {
      onTagSuppressed: (tags) => {
        suppressed = tags;
      },
    });
    expect(next.tags.map((t) => ({ id: t.id, name: t.name }))).toEqual([
      { id: 2, name: 'Lesson 1' },
    ]);
    expect(suppressed).toEqual([{ id: 2, name: 'Class 5' }]);
    let afterSideEffects = outbox;
    for (const tag of suppressed) {
      afterSideEffects = suppressTag(afterSideEffects, 1, tag);
    }
    expect(afterSideEffects.tags['2'].value.name).toBe('Lesson 1');
    expect(afterSideEffects.suppressedTags['2'].value).toEqual({
      id: 2,
      name: 'Class 5',
    });
  });
  it('does not remap tombstone ids when a local tag adopts its canonical id', () => {
    const current = loadPersisted({
      schemaVersion: 4,
      preferredLanguage: 'zh',
      languageChosen: true,
      tags: [
        {
          id: 2,
          name: 'Lesson 1',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-02T00:00:00.000Z',
        },
      ],
      wordProgress: {
        '14': {
          dictionaryEntryId: 14,
          status: 'saved',
          tagIds: [2],
          updatedAt: '2026-01-02T00:00:00.000Z',
        },
      },
    });
    let outbox = createEmptyOutbox(1);
    outbox = suppressTag(outbox, 1, { id: 2, name: 'Class 5' });
    const firstSync = {
      revision: 3,
      settings: null,
      wordProgress: [
        {
          dictionaryEntryId: 14,
          status: 'saved',
          tagIds: [3],
          updatedAt: '2026-01-04T00:00:00.000Z',
        },
      ],
      tags: [
        {
          id: 3,
          name: 'Lesson 1',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-04T00:00:00.000Z',
        },
      ],
      categories: [],
      storyProgress: [],
      listeningMisses: [],
      votes: [],
    } as any;
    let capturedMap = new Map<number, number>();
    const next = applyServerSyncToState(current, firstSync, outbox, {
      onTagIdMap: (map) => {
        capturedMap = map;
      },
    });
    expect(next.tags.map((t) => ({ id: t.id, name: t.name }))).toEqual([
      { id: 3, name: 'Lesson 1' },
    ]);
    expect(next.wordProgress['14'].tagIds).toEqual([3]);
    expect(capturedMap.get(2)).toBe(3);

    const remappedOutbox = remapOutboxTagIds(outbox, capturedMap);
    expect(remappedOutbox.suppressedTags['2'].value).toEqual({
      id: 2,
      name: 'Class 5',
    });
    expect(remappedOutbox.suppressedTags['3']).toBeUndefined();

    const secondSync = {
      revision: 4,
      settings: null,
      wordProgress: [
        {
          dictionaryEntryId: 14,
          status: 'saved',
          tagIds: [3],
          updatedAt: '2026-01-05T00:00:00.000Z',
        },
      ],
      tags: [
        {
          id: 2,
          name: 'Class 5',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-02T00:00:00.000Z',
        },
        {
          id: 3,
          name: 'Lesson 1',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-05T00:00:00.000Z',
        },
      ],
      categories: [],
      storyProgress: [],
      listeningMisses: [],
      votes: [],
    } as any;
    const afterSecond = applyServerSyncToState(next, secondSync, remappedOutbox);
    expect(afterSecond.tags.map((t) => ({ id: t.id, name: t.name }))).toEqual([
      { id: 3, name: 'Lesson 1' },
    ]);
    expect(afterSecond.wordProgress['14'].tagIds).toEqual([3]);
  });
  it('relocates a legacy positive local tag on id collision and preserves both tags', () => {
    const current = loadPersisted({
      schemaVersion: 4,
      preferredLanguage: 'zh',
      languageChosen: true,
      tags: [
        {
          id: 1,
          name: 'Class',
          createdAt: '2026-01-05T00:00:00.000Z',
          updatedAt: '2026-01-05T00:00:00.000Z',
        },
      ],
      wordProgress: {
        '14': {
          dictionaryEntryId: 14,
          status: 'learning',
          tagIds: [1],
          updatedAt: '2026-01-05T00:00:00.000Z',
        },
      },
    });
    let relocated: Array<{ id: number; name: string }> = [];
    const sync = {
      revision: 2,
      settings: null,
      wordProgress: [],
      tags: [
        {
          id: 1,
          name: 'Food',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      categories: [],
      storyProgress: [],
      listeningMisses: [],
      votes: [],
    } as any;
    const next = applyServerSyncToState(current, sync, createEmptyOutbox(1), {
      onTagRelocated: (tags) => {
        relocated = tags;
      },
    });
    expect(next.tags.map((t) => t.name).sort()).toEqual(['Class', 'Food']);
    expect(next.tags.find((t) => t.name === 'Food')?.id).toBe(1);
    const relocatedClass = next.tags.find((t) => t.name === 'Class')!;
    expect(relocatedClass.id).toBeGreaterThanOrEqual(LOCAL_TAG_ID_BASE);
    expect(relocated.map((t) => t.name)).toEqual(['Class']);
    expect(next.wordProgress['14'].tagIds).toEqual([relocatedClass.id]);
  });
});
