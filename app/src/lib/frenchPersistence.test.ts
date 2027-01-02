/**
 * French (`fr`) persistence, backup, sync-queue, activity and API scoping.
 *
 * Mirrors the Spanish persistence coverage to guarantee French progress lives
 * in its own `languages.fr` bucket and outbox without touching zh/ru/es.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadPersisted } from './store';
import {
  applyBackup,
  createBackupEnvelope,
  parseBackupJson,
  serializeBackup,
  validateBackupEnvelope,
} from './backup';
import {
  createEmptyMultiOutbox,
  enqueueSettings,
  enqueueWordProgress,
  languagesWithPendingOutbox,
  normalizeMultiOutbox,
  outboxForLanguage,
  setOutboxForLanguage,
} from './syncQueue';
import {
  eventLanguage,
  filterActivityByLanguage,
  makeActivityEvent,
} from './activity';
import {
  dailyChallengeKey,
  dailyRecordKey,
  dailySeed,
  todayChallenge,
} from './dailyChallenge';
import { reminderRoute } from './reminders';
import { setApiLanguage, withApiLanguage } from './api';
import { testFrDictionary, testFrStories } from '../test/fixtures';
import { __resetCatalogForTests, loadFormsIndex } from './catalog';

function wordRow(overrides: Record<string, unknown> = {}) {
  return {
    dictionaryEntryId: 1,
    status: 'learning',
    dueAt: null,
    intervalDays: 0,
    easeFactor: 2.5,
    reps: 0,
    lapses: 0,
    knownStreak: 0,
    lastReviewedAt: null,
    tagIds: [],
    referenceSentenceId: null,
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function bucket(overrides: Record<string, unknown> = {}) {
  return {
    wordProgress: {},
    storyProgress: {},
    listeningMisses: {},
    customDictionaryEntries: [],
    activity: [],
    dailyChallenge: {},
    ...overrides,
  };
}

const EMPTY_BUCKET = {
  wordProgress: {},
  storyProgress: {},
  listeningMisses: {},
  customDictionaryEntries: [],
  activity: [],
  dailyChallenge: {},
};

describe('French persisted state buckets', () => {
  it('adds an empty fr bucket when migrating legacy state while preserving zh data', () => {
    const legacy = {
      schemaVersion: 3,
      preferredLanguage: 'zh',
      languageChosen: true,
      wordProgress: { '1': wordRow({ status: 'known' }) },
      storyProgress: {},
      listeningMisses: {},
      customDictionaryEntries: [],
      activity: [],
      languages: { zh: bucket({ wordProgress: { '1': wordRow({ status: 'known' }) } }) },
    };
    const loaded = loadPersisted(legacy);
    expect(loaded.schemaVersion).toBe(4);
    expect(Object.keys(loaded.languages).sort()).toEqual(['es', 'fr', 'ru', 'zh']);
    expect(loaded.languages.fr).toEqual(EMPTY_BUCKET);
    expect(loaded.languages.zh.wordProgress['1'].status).toBe('known');
  });

  it('keeps same-numbered zh and fr records isolated and views the fr bucket when preferred', () => {
    const raw = {
      schemaVersion: 4,
      preferredLanguage: 'fr',
      languageChosen: true,
      tags: [],
      languages: {
        zh: bucket({ wordProgress: { '1': wordRow({ status: 'known' }) } }),
        fr: bucket({ wordProgress: { '1': wordRow({ status: 'learning' }) } }),
      },
    };
    const loaded = loadPersisted(raw);
    expect(loaded.preferredLanguage).toBe('fr');
    expect(loaded.wordProgress['1'].status).toBe('learning');
    expect(loaded.languages.zh.wordProgress['1'].status).toBe('known');
    expect(loaded.languages.fr.wordProgress['1'].status).toBe('learning');
    expect(loaded.languages.es).toEqual(EMPTY_BUCKET);
  });
});

describe('French backup, sync and API scoping', () => {
  it('round-trips a French bucket through backup v2', () => {
    const snapshot = {
      settings: {},
      tags: [],
      retention: {},
      languages: {
        fr: {
          wordProgress: { '169': wordRow({ dictionaryEntryId: 169, status: 'known' }) },
          storyProgress: {},
          customDictionaryEntries: [],
          listeningMisses: {},
        },
      },
    } as any;
    const parsed = parseBackupJson(serializeBackup(snapshot));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.preview.languages.fr?.wordProgress).toBe(1);
    const applied = applyBackup(
      { settings: {}, tags: [], retention: {}, languages: { fr: { ...snapshot.languages.fr, wordProgress: {} } } } as any,
      parsed.envelope.data,
      'merge',
    );
    expect(applied.snapshot.languages.fr?.wordProgress['169']?.status).toBe('known');
    const envelope = createBackupEnvelope(snapshot);
    expect(validateBackupEnvelope(envelope).ok).toBe(true);
  });

  it('includes fr in multi-language outboxes and reports pending languages', () => {
    const empty = createEmptyMultiOutbox(7);
    expect(Object.keys(empty.languages).sort()).toEqual(['es', 'fr', 'ru', 'zh']);
    const frOutbox = enqueueWordProgress(
      outboxForLanguage(empty, 'fr'),
      7,
      wordRow({ dictionaryEntryId: 169 }),
    );
    const withFr = setOutboxForLanguage(empty, 'fr', frOutbox);
    const roundTripped = normalizeMultiOutbox(JSON.parse(JSON.stringify(withFr)));
    expect(roundTripped.languages.fr.wordProgress['169'].value.status).toBe('learning');
    expect(languagesWithPendingOutbox(withFr)).toEqual(['fr']);
    expect(
      languagesWithPendingOutbox(
        setOutboxForLanguage(empty, 'zh', enqueueSettings(outboxForLanguage(empty, 'zh'), 7, { theme: 'dark' })),
      ),
    ).toEqual(['zh']);
  });

  it('scopes API language queries, aliases, activity, daily challenge and reminders to fr', () => {
    try {
      setApiLanguage('fr-FR');
      expect(withApiLanguage('/api/v1/catalog')).toBe('/api/v1/catalog?language=fr');
      expect(withApiLanguage('/api/v1/media/fr/seed/audio/words/a.mp3')).toBe(
        '/api/v1/media/fr/seed/audio/words/a.mp3',
      );
      for (const alias of ['fr', 'fr-FR', 'French', 'francais', 'français']) {
        setApiLanguage(alias);
        expect(withApiLanguage('/api/v1/me')).toBe('/api/v1/me?language=fr');
      }
    } finally {
      setApiLanguage('zh');
    }

    const event = makeActivityEvent(
      { type: 'word_reviewed', count: 1, language: 'fr', occurredAt: '2026-01-01T00:00:00.000Z' },
      undefined,
      new Date('2026-01-01T00:00:00Z'),
    );
    expect(eventLanguage(event)).toBe('fr');
    expect(filterActivityByLanguage([event], 'fr')).toHaveLength(1);
    expect(filterActivityByLanguage([event], 'es')).toHaveLength(0);

    expect(dailyChallengeKey('fr')).toBe('bf:daily-challenge-v1:fr');
    expect(dailyRecordKey(1, '2026-01-01', 'fr')).toBe('1:2026-01-01:fr');
    expect(dailySeed('2026-01-01', 1, 'fr')).not.toBe(dailySeed('2026-01-01', 1, 'es'));
    const challenge = todayChallenge({
      date: new Date('2026-01-15T12:00:00Z'),
      userId: 1,
      dictionary: testFrDictionary,
      stories: testFrStories,
      language: 'fr',
    });
    expect(challenge.questions.length).toBeGreaterThan(0);
    expect(challenge.questions.every((q) => ['cloze', 'meaning'].includes(q.type))).toBe(true);

    expect(reminderRoute('fr')).toBe('/fr/vocab/review');
  });

  it('loads French forms and dictionary from French content endpoints', async () => {
    const { loadCatalogJson, loadDictionaryJson } = await import('./catalog');
    const { installFetchMock } = await import('../test/utils');
    const originalFetch = globalThis.fetch;
    try {
      installFetchMock({ api: () => undefined });
      __resetCatalogForTests();
      const catalog = await loadCatalogJson('fr');
      expect(catalog.stories).toHaveLength(3);
      const dictionary = await loadDictionaryJson('fr');
      expect(dictionary).toHaveLength(12);
      const forms = await loadFormsIndex('fr');
      expect(forms.lookup('habite')).toBe(12);
    } finally {
      globalThis.fetch = originalFetch;
      __resetCatalogForTests();
    }
  });
});
