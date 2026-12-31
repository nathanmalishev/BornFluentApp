import { describe, expect, it } from 'vitest';
import {
  applyServerSyncToState,
  loadPersisted,
  normalizeTagIds,
  tagScopeMatches,
} from './store';
import { createEmptyOutbox } from './syncQueue';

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
    const next = applyServerSyncToState(current, sync, createEmptyOutbox(1));
    expect(next.tags.map((t) => t.name).sort()).toEqual(['Food', 'Lesson 1']);
    expect(next.tags.find((t) => t.id === 2)?.name).toBe('Lesson 1');
  });
});
