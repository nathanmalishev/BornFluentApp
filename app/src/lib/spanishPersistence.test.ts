/**
 * Spanish (`es`) persistence and isolation coverage.
 *
 * Exercises the pure multi-language foundations used by the app store,
 * backup/restore, sync outbox/conflicts, activity analytics, daily challenge,
 * reminders, and IndexedDB activity normalization so Spanish progress stays
 * scoped to `languages.es` and never leaks into (or is overwritten by) the
 * Chinese/Russian buckets.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
  createEmptyOutbox,
  detectSyncConflicts,
  enqueueListeningMiss,
  enqueueSettings,
  enqueueTag,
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
  type ActivityEvent,
} from './activity';
import {
  dailyChallengeKey,
  dailyRecordKey,
  dailySeed,
  normalizeDailyChallengeStore,
  todayChallenge,
} from './dailyChallenge';
import { reminderRoute } from './reminders';
import {
  __resetDbForTests,
  addActivityEvent,
  clearAllData,
  getActivityEvents,
  getAllActivityEvents,
} from './db';
import { testEsDictionary, testEsStories } from '../test/fixtures';

vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    checkPermissions: vi.fn(),
    requestPermissions: vi.fn(),
    createChannel: vi.fn(),
    cancel: vi.fn(),
    schedule: vi.fn(),
    getPending: vi.fn(),
    addListener: vi.fn(),
  },
}));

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

function storyRow(overrides: Record<string, unknown> = {}) {
  return {
    storyId: 2,
    chapterId: 201,
    sentenceId: 201001,
    percentComplete: 50,
    completedAt: null,
    lastReadAt: '2026-01-01T00:00:00.000Z',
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

const EMPTY_ES_BUCKET = {
  wordProgress: {},
  storyProgress: {},
  listeningMisses: {},
  customDictionaryEntries: [],
  activity: [],
  dailyChallenge: {},
};

describe('Spanish persisted state buckets', () => {
  it('adds an empty es bucket when migrating legacy state while preserving zh data', () => {
    const legacy = {
      schemaVersion: 2,
      sessionToken: 'tok',
      user: { id: 1, username: 'demo' },
      serverRevision: 4,
      settings: { theme: 'dark' },
      wordProgress: { '1': wordRow({ status: 'known' }) },
      storyProgress: { '2': storyRow() },
      listeningMisses: {
        '201001': {
          sentenceId: 201001,
          missCount: 2,
          lastScore: 40,
          lastMissedAt: '2026-01-01T00:00:00.000Z',
        },
      },
      customDictionaryEntries: [
        {
          id: 999999,
          simplified: '猫咪',
          pinyin: 'māomī',
          definitions: [],
          hskLevel: null,
          pos: null,
          frequencyRank: null,
          audioKey: null,
        },
      ],
      activity: [
        {
          type: 'word_reviewed',
          count: 1,
          occurredAt: '2026-01-01T00:00:00.000Z',
          localDate: '2026-01-01',
          tzOffsetMin: 0,
          language: 'zh',
        },
      ],
      retention: { dailyGoalReviews: 12 },
      lastSyncedAt: '2026-01-02T00:00:00.000Z',
    };

    const loaded = loadPersisted(legacy);
    expect(loaded.schemaVersion).toBe(4);
    expect(loaded.preferredLanguage).toBe('zh');
    expect(loaded.languageChosen).toBe(true);
    expect(Object.keys(loaded.languages).sort()).toEqual(['es', 'fr', 'ru', 'zh']);
    expect(loaded.languages.zh.wordProgress['1'].status).toBe('known');
    expect(loaded.languages.zh.storyProgress['2'].percentComplete).toBe(50);
    expect(loaded.languages.zh.listeningMisses['201001'].missCount).toBe(2);
    expect(loaded.languages.zh.customDictionaryEntries).toHaveLength(1);
    expect(loaded.languages.zh.activity).toHaveLength(1);
    expect(loaded.languages.ru).toEqual(EMPTY_ES_BUCKET);
    expect(loaded.languages.es).toEqual(EMPTY_ES_BUCKET);
    // Top-level active view mirrors the migrated zh bucket.
    expect(loaded.wordProgress['1'].status).toBe('known');
    expect(loaded.storyProgress['2'].percentComplete).toBe(50);
    expect(loaded.activity).toHaveLength(1);
    expect(loaded.settings.theme).toBe('dark');
    expect(loaded.retention.dailyGoalReviews).toBe(12);
    expect(loaded.serverRevision).toBe(4);
  });

  it('creates an empty es bucket for zh/ru persisted state without touching ru or zh', () => {
    const zhDaily = { '7:2026-03-14': { completed: true, score: 90 } };
    const raw = {
      schemaVersion: 4,
      preferredLanguage: 'ru',
      languageChosen: true,
      tags: [],
      languages: {
        zh: bucket({
          wordProgress: { '1': wordRow({ status: 'known' }) },
          dailyChallenge: zhDaily,
        }),
        ru: bucket({
          wordProgress: { '1': wordRow({ status: 'learning' }) },
          storyProgress: { '2': storyRow({ percentComplete: 70 }) },
        }),
      },
    };

    const loaded = loadPersisted(raw);
    expect(loaded.schemaVersion).toBe(4);
    expect(loaded.preferredLanguage).toBe('ru');
    expect(loaded.languageChosen).toBe(true);
    expect(Object.keys(loaded.languages).sort()).toEqual(['es', 'fr', 'ru', 'zh']);
    expect(loaded.languages.es).toEqual(EMPTY_ES_BUCKET);
    expect(loaded.languages.zh.wordProgress['1'].status).toBe('known');
    expect(loaded.languages.zh.dailyChallenge).toEqual(zhDaily);
    expect(loaded.languages.ru.wordProgress['1'].status).toBe('learning');
    expect(loaded.languages.ru.storyProgress['2'].percentComplete).toBe(70);
    // The active top-level view follows the preferred language bucket.
    expect(loaded.wordProgress['1'].status).toBe('learning');
    expect(loaded.storyProgress['2'].percentComplete).toBe(70);
  });

  it('keeps same-numbered zh and es records isolated and views the es bucket when preferred', () => {
    const raw = {
      schemaVersion: 4,
      preferredLanguage: 'es',
      languageChosen: true,
      tags: [],
      languages: {
        zh: bucket({
          wordProgress: {
            '1': wordRow({
              dictionaryEntryId: 1,
              status: 'known',
              updatedAt: '2026-01-01T00:00:00.000Z',
            }),
          },
          storyProgress: { '5': storyRow({ storyId: 5, percentComplete: 20 }) },
          listeningMisses: {
            '501001': {
              sentenceId: 501001,
              missCount: 3,
              lastScore: 30,
              lastMissedAt: '2026-01-03T00:00:00.000Z',
            },
          },
        }),
        ru: bucket(),
        es: bucket({
          wordProgress: {
            '1': wordRow({
              dictionaryEntryId: 1,
              status: 'learning',
              updatedAt: '2026-02-01T00:00:00.000Z',
            }),
          },
          storyProgress: { '5': storyRow({ storyId: 5, percentComplete: 80 }) },
          listeningMisses: {
            '501001': {
              sentenceId: 501001,
              missCount: 1,
              lastScore: 90,
              lastMissedAt: '2026-02-03T00:00:00.000Z',
            },
          },
          customDictionaryEntries: [
            {
              id: 10000001,
              simplified: 'hola',
              traditional: null,
              pinyin: 'hóla',
              definitions: ['hello'],
              hskLevel: 1,
              pos: null,
              frequencyRank: null,
              audioKey: null,
            },
          ],
        }),
      },
    };

    const esLoaded = loadPersisted(raw);
    expect(esLoaded.preferredLanguage).toBe('es');
    // Both buckets keep their own record for the same numeric id.
    expect(esLoaded.languages.zh.wordProgress['1'].status).toBe('known');
    expect(esLoaded.languages.es.wordProgress['1'].status).toBe('learning');
    expect(esLoaded.languages.zh.storyProgress['5'].percentComplete).toBe(20);
    expect(esLoaded.languages.es.storyProgress['5'].percentComplete).toBe(80);
    expect(esLoaded.languages.zh.listeningMisses['501001'].missCount).toBe(3);
    expect(esLoaded.languages.es.listeningMisses['501001'].missCount).toBe(1);
    expect(esLoaded.languages.zh.customDictionaryEntries).toEqual([]);
    expect(esLoaded.languages.es.customDictionaryEntries).toHaveLength(1);
    // Active view = es bucket.
    expect(esLoaded.wordProgress['1'].status).toBe('learning');
    expect(esLoaded.storyProgress['5'].percentComplete).toBe(80);
    expect(esLoaded.listeningMisses['501001'].missCount).toBe(1);
    expect(esLoaded.customDictionaryEntries).toHaveLength(1);

    // Switching the preferred language back views the zh bucket instead.
    const zhLoaded = loadPersisted({ ...raw, preferredLanguage: 'zh' });
    expect(zhLoaded.preferredLanguage).toBe('zh');
    expect(zhLoaded.wordProgress['1'].status).toBe('known');
    expect(zhLoaded.storyProgress['5'].percentComplete).toBe(20);
    expect(zhLoaded.languages.es.wordProgress['1'].status).toBe('learning');
  });
});

describe('Spanish backup v2 round-trip', () => {
  const esWord = wordRow({
    dictionaryEntryId: 1,
    status: 'known',
    tagIds: [1],
    updatedAt: '2026-01-02T00:00:00.000Z',
  });
  const esStory = storyRow({ storyId: 1, percentComplete: 40 });
  const esCustomEntry = {
    id: 10000001,
    simplified: 'hola',
    traditional: null,
    pinyin: '',
    definitions: [],
    hskLevel: null,
    pos: null,
    frequencyRank: null,
    audioKey: null,
  };
  const esListeningMiss = {
    sentenceId: 101001,
    missCount: 2,
    lastScore: 40,
    lastMissedAt: '2026-01-02T00:00:00.000Z',
  };
  const spanishSnapshot = {
    settings: {},
    tags: [{ id: 1, name: 'Viaje', createdAt: '2026-01-01T00:00:00.000Z' }],
    retention: {},
    languages: {
      es: {
        wordProgress: { '1': esWord },
        storyProgress: { '1': esStory },
        customDictionaryEntries: [esCustomEntry],
        listeningMisses: { '101001': esListeningMiss },
      },
    },
  } as any;

  it('serializes and parses a v2 backup with a Spanish bucket and preview counts', () => {
    const now = new Date('2026-03-14T12:00:00.000Z');
    const envelope = createBackupEnvelope(spanishSnapshot, { now });
    expect(envelope.version).toBe(2);
    expect(envelope.data.languages.es?.wordProgress['1'].status).toBe('known');
    // Legacy aliases are written for es rows too.
    expect((envelope.data.languages.es?.wordProgress['1'] as any).categoryId).toBe(1);

    const parsed = parseBackupJson(serializeBackup(spanishSnapshot, { now }));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.envelope).toEqual(envelope);
    expect(parsed.envelope.data.languages.es).toMatchObject({
      wordProgress: { '1': expect.objectContaining({ status: 'known', tagIds: [1] }) },
      storyProgress: { '1': expect.objectContaining({ percentComplete: 40 }) },
      listeningMisses: { '101001': expect.objectContaining({ missCount: 2 }) },
    });
    expect(parsed.envelope.data.languages.es?.customDictionaryEntries).toHaveLength(1);
    expect(parsed.envelope.data.languages.zh).toBeUndefined();
    expect(parsed.envelope.data.languages.ru).toBeUndefined();
    expect(parsed.preview.languages.es).toEqual({
      wordProgress: 1,
      storyProgress: 1,
      customDictionaryEntries: 1,
      listeningMisses: 1,
    });
    expect(parsed.preview.languages.zh).toBeUndefined();
    expect(parsed.preview.wordProgress).toBe(1);
    expect(parsed.preview.storyProgress).toBe(1);
    expect(parsed.preview.customDictionaryEntries).toBe(1);
    expect(parsed.preview.listeningMisses).toBe(1);
  });

  it('applies Spanish backups in merge/replace modes while preserving local zh', () => {
    const localZhWord = wordRow({
      dictionaryEntryId: 1,
      status: 'learning',
      updatedAt: '2026-01-05T00:00:00.000Z',
    });
    const local = {
      settings: {},
      tags: [],
      retention: {},
      languages: {
        zh: {
          wordProgress: { '1': localZhWord },
          storyProgress: {},
          customDictionaryEntries: [],
          listeningMisses: {},
        },
        es: {
          wordProgress: {},
          storyProgress: {},
          customDictionaryEntries: [],
          listeningMisses: {},
        },
      },
    } as any;
    const incoming = createBackupEnvelope(spanishSnapshot).data;

    const merged = applyBackup(local, incoming, 'merge');
    expect(merged.snapshot.languages.zh?.wordProgress['1'].status).toBe('learning');
    expect(merged.snapshot.languages.es?.wordProgress['1'].status).toBe('known');
    expect(merged.snapshot.languages.es?.storyProgress['1'].percentComplete).toBe(40);
    expect(merged.summary.languages.es?.wordProgress.added).toBe(1);
    expect(merged.changed.languages?.es?.wordProgress).toEqual(['1']);

    const replaced = applyBackup(local, incoming, 'replace');
    // Languages absent from the backup (zh) stay untouched in replace mode.
    expect(replaced.snapshot.languages.zh?.wordProgress['1'].status).toBe('learning');
    expect(replaced.snapshot.languages.es?.wordProgress['1'].status).toBe('known');
    expect(replaced.summary.languages.es?.wordProgress.added).toBe(1);
  });

  it('imports legacy v1 backups as zh and leaves the es bucket out', () => {
    const v1 = {
      app: 'bornfluent',
      version: 1,
      exportedAt: '2026-01-01T00:00:00.000Z',
      data: {
        settings: {},
        tags: [],
        retention: {},
        wordProgress: { '1': wordRow({ status: 'known' }) },
        storyProgress: { '2': storyRow() },
        customDictionaryEntries: [],
        listeningMisses: {
          '201001': {
            sentenceId: 201001,
            missCount: 1,
            lastScore: 50,
            lastMissedAt: '2026-01-01T00:00:00.000Z',
          },
        },
      },
    };
    const parsed = validateBackupEnvelope(v1);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.envelope.version).toBe(2);
    expect(parsed.envelope.data.languages.zh?.wordProgress['1'].status).toBe('known');
    expect(parsed.envelope.data.languages.es).toBeUndefined();
    expect(parsed.envelope.data.languages.ru).toBeUndefined();
    expect(parsed.preview.languages.zh).toEqual({
      wordProgress: 1,
      storyProgress: 1,
      customDictionaryEntries: 0,
      listeningMisses: 1,
    });
    expect(parsed.preview.languages.es).toBeUndefined();

    const local = {
      settings: {},
      tags: [],
      retention: {},
      languages: {
        zh: {
          wordProgress: {},
          storyProgress: {},
          customDictionaryEntries: [],
          listeningMisses: {},
        },
        es: {
          wordProgress: {
            '1': wordRow({ dictionaryEntryId: 1, status: 'learning' }),
          },
          storyProgress: {},
          customDictionaryEntries: [],
          listeningMisses: {},
        },
      },
    } as any;
    const applied = applyBackup(local, parsed.envelope.data, 'merge');
    expect(applied.snapshot.languages.zh?.wordProgress['1'].status).toBe('known');
    expect(applied.summary.languages.zh?.wordProgress.added).toBe(1);
    // The es bucket is not touched by a legacy v1 import.
    expect(applied.summary.languages.es).toBeUndefined();
    expect(applied.snapshot.languages.es?.wordProgress['1'].status).toBe('learning');
  });
});

describe('Spanish sync outbox and conflicts', () => {
  const wordRow42 = {
    dictionaryEntryId: 42,
    status: 'learning',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  it('includes es in multi-language outboxes, normalizes legacy v2/v1, and reports pending languages', () => {
    const empty = createEmptyMultiOutbox(7);
    expect(empty.version).toBe(2);
    expect(Object.keys(empty.languages).sort()).toEqual(['es', 'fr', 'ru', 'zh']);
    for (const code of ['zh', 'ru', 'es', 'fr'] as const) {
      expect(empty.languages[code]).toMatchObject({
        userId: 7,
        nextSeq: 1,
        settings: null,
        wordProgress: {},
        tags: {},
        storyProgress: {},
        listeningMisses: {},
      });
    }

    // v2 outbox missing es gains an empty es bucket while preserving other data.
    const v2Legacy = {
      version: 2,
      languages: {
        zh: enqueueSettings(createEmptyOutbox(7), 7, { theme: 'dark' }),
        ru: createEmptyOutbox(7),
      },
    };
    const normalizedV2 = normalizeMultiOutbox(v2Legacy);
    expect(Object.keys(normalizedV2.languages).sort()).toEqual(['es', 'fr', 'ru', 'zh']);
    expect(normalizedV2.languages.zh.settings?.value).toEqual({ theme: 'dark' });
    expect(normalizedV2.languages.es.wordProgress).toEqual({});
    expect(languagesWithPendingOutbox(normalizedV2)).toEqual(['zh']);

    // Legacy single-language v1 outbox migrates to zh; es stays empty.
    const legacyV1 = enqueueWordProgress(createEmptyOutbox(7), 7, wordRow42);
    const migrated = normalizeMultiOutbox(legacyV1);
    expect(migrated.version).toBe(2);
    expect(migrated.languages.zh.wordProgress['42'].value.status).toBe('learning');
    expect(migrated.languages.es.wordProgress).toEqual({});
    expect(languagesWithPendingOutbox(migrated)).toEqual(['zh']);

    // Pending es entries survive serialization and are reported as pending.
    const esOutbox = enqueueWordProgress(
      outboxForLanguage(empty, 'es'),
      7,
      wordRow42,
    );
    const withEs = setOutboxForLanguage(empty, 'es', esOutbox);
    const roundTripped = normalizeMultiOutbox(JSON.parse(JSON.stringify(withEs)));
    expect(roundTripped.languages.es.wordProgress['42'].value.status).toBe('learning');
    expect(languagesWithPendingOutbox(roundTripped)).toEqual(['es']);
    expect(languagesWithPendingOutbox(withEs)).toEqual(['es']);

    const withZhToo = setOutboxForLanguage(
      withEs,
      'zh',
      enqueueSettings(outboxForLanguage(withEs, 'zh'), 7, { theme: 'light' }),
    );
    expect(languagesWithPendingOutbox(withZhToo)).toEqual(['zh', 'es']);
  });

  it('prefixes Spanish conflict ids with es: while Chinese stays unprefixed', () => {
    const localWord = {
      dictionaryEntryId: 14,
      status: 'known',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const remoteWord = {
      ...localWord,
      status: 'saved',
      updatedAt: '2026-01-02T00:00:00.000Z',
    };
    let outbox = createEmptyOutbox(1);
    outbox = enqueueWordProgress(outbox, 1, localWord);
    outbox = enqueueSettings(outbox, 1, { theme: 'dark' });
    outbox = enqueueTag(outbox, 1, {
      id: 3,
      name: 'Viaje',
      createdAt: '2026-01-01T00:00:00Z',
    });
    outbox = enqueueListeningMiss(outbox, 1, {
      sentenceId: 101,
      missCount: 1,
      lastScore: 40,
      lastMissedAt: '2026-01-01T00:00:00.000Z',
    });

    const conflicts = detectSyncConflicts({
      outbox,
      language: 'es',
      localWordProgress: { '14': localWord },
      remoteWordProgress: { '14': remoteWord },
      localTags: [{ id: 3, name: 'Viaje', createdAt: '2026-01-01T00:00:00Z' }],
      remoteTags: [{ id: 3, name: 'Viajes', createdAt: '2026-01-01T00:00:00Z' }],
      remoteSettings: { theme: 'light' },
      localListeningMisses: {
        '101': {
          sentenceId: 101,
          missCount: 1,
          lastScore: 40,
          lastMissedAt: '2026-01-01T00:00:00.000Z',
        },
      },
      remoteListeningMisses: {
        '101': {
          sentenceId: 101,
          missCount: 2,
          lastScore: 55,
          lastMissedAt: '2026-01-02T00:00:00.000Z',
        },
      },
    });
    expect(conflicts.map((conflict) => conflict.id).sort()).toEqual([
      'es:listeningMiss:101',
      'es:settings:settings',
      'es:tag:3',
      'es:wordProgress:14',
    ]);
    expect(conflicts.every((conflict) => conflict.language === 'es')).toBe(true);

    const zhConflicts = detectSyncConflicts({
      outbox: enqueueWordProgress(createEmptyOutbox(1), 1, localWord),
      localWordProgress: { '14': localWord },
      remoteWordProgress: { '14': remoteWord },
    });
    expect(zhConflicts).toHaveLength(1);
    expect(zhConflicts[0].id).toBe('wordProgress:14');
  });
});

describe('Spanish activity, daily challenge and reminders', () => {
  const baseEvent = {
    occurredAt: '2026-01-02T12:00:00.000Z',
    tzOffsetMin: 0,
    type: 'word_reviewed' as const,
    count: 1,
  };

  it('records and filters activity events by Spanish language', () => {
    const events: ActivityEvent[] = [
      { ...baseEvent, localDate: '2026-01-02', language: 'es' },
      { ...baseEvent, localDate: '2026-01-03', language: 'zh' },
      { ...baseEvent, localDate: '2026-01-04', language: 'ru' },
      { ...baseEvent, localDate: '2026-01-05' },
    ];
    expect(eventLanguage(events[0])).toBe('es');
    expect(eventLanguage(events[1])).toBe('zh');
    expect(eventLanguage({ ...events[1], language: 'es-ES' as any })).toBe('es');
    expect(eventLanguage(events[3])).toBe('zh');
    expect(filterActivityByLanguage(events, 'es').map((event) => event.localDate)).toEqual([
      '2026-01-02',
    ]);
    expect(filterActivityByLanguage(events, 'zh').map((event) => event.localDate)).toEqual([
      '2026-01-03',
      '2026-01-05',
    ]);
    expect(filterActivityByLanguage(events, 'ru').map((event) => event.localDate)).toEqual([
      '2026-01-04',
    ]);
    expect(filterActivityByLanguage(events, null)).toHaveLength(4);

    const made = makeActivityEvent(
      { type: 'word_reviewed', language: 'es' },
      new Date('2026-01-02T10:00:00.000Z'),
    );
    expect(made.language).toBe('es');
    const defaulted = makeActivityEvent(
      { type: 'word_reviewed' },
      new Date('2026-01-02T10:00:00.000Z'),
    );
    expect(defaulted.language).toBe('zh');
  });

  it('scopes daily challenge keys, record keys and seeds to Spanish', () => {
    expect(dailyChallengeKey('zh')).toBe('bf:daily-challenge-v1');
    expect(dailyChallengeKey('es')).toBe('bf:daily-challenge-v1:es');
    expect(dailyChallengeKey('ru')).toBe('bf:daily-challenge-v1:ru');
    expect(
      new Set([dailyChallengeKey('zh'), dailyChallengeKey('ru'), dailyChallengeKey('es')]).size,
    ).toBe(3);

    expect(dailyRecordKey(7, '2026-03-14', 'zh')).toBe('7:2026-03-14');
    expect(dailyRecordKey(7, '2026-03-14', 'es')).toBe('7:2026-03-14:es');
    expect(dailyRecordKey(7, '2026-03-14', 'ru')).toBe('7:2026-03-14:ru');
    expect(dailyRecordKey(7, '2026-03-14', 'es')).not.toBe(
      dailyRecordKey(7, '2026-03-14', 'zh'),
    );

    const esSeed = dailySeed('2026-03-14', 7, 'es');
    expect(esSeed).toBe(dailySeed('2026-03-14', 7, 'es'));
    expect(esSeed).not.toBe(dailySeed('2026-03-14', 7));
    expect(esSeed).not.toBe(dailySeed('2026-03-14', 7, 'ru'));

    // Spanish record keys survive store normalization alongside zh keys.
    const store = normalizeDailyChallengeStore({
      version: 1,
      records: {
        [dailyRecordKey(7, '2026-03-14', 'es')]: {
          completed: true,
          score: 90,
          correct: 8,
          answeredCount: 9,
          questionKeys: ['meaning:1'],
          completedAt: '2026-03-14T12:00:00.000Z',
        },
        [dailyRecordKey(7, '2026-03-14')]: {
          completed: true,
          score: 80,
          correct: 8,
          answeredCount: 10,
          questionKeys: ['cloze:demo'],
          completedAt: '2026-03-14T11:00:00.000Z',
        },
      },
    });
    expect(store.records[dailyRecordKey(7, '2026-03-14', 'es')]?.score).toBe(90);
    expect(store.records[dailyRecordKey(7, '2026-03-14')]?.score).toBe(80);
  });

  it('builds the Spanish daily challenge without tone or listening questions', () => {
    const date = new Date(2026, 2, 14, 10, 0, 0);
    const challenge = todayChallenge({
      dictionary: testEsDictionary,
      stories: testEsStories,
      userId: 7,
      date,
      language: 'es',
    });
    expect(challenge.questions.length).toBeGreaterThanOrEqual(8);
    expect(challenge.questions.length).toBeLessThanOrEqual(10);
    expect(challenge.seed).toBe(dailySeed('2026-03-14', 7, 'es'));

    const types = new Set(challenge.questions.map((question) => question.type));
    expect(types.has('tone')).toBe(false);
    expect(types.has('listening')).toBe(false);
    for (const type of types) {
      expect(['cloze', 'meaning']).toContain(type);
    }

    const ids = new Set(testEsDictionary.map((entry) => entry.id));
    for (const question of challenge.questions) {
      expect(question.options.length).toBeGreaterThanOrEqual(2);
      expect(question.options.some((option) => option.id === question.correctOptionId)).toBe(true);
      if (question.entryId != null) expect(ids.has(question.entryId)).toBe(true);
      if (question.type === 'listening') {
        expect(question.audioKey).toBeTruthy();
      }
    }

    // Deterministic for the same Spanish date + user; different from Chinese seed.
    const again = todayChallenge({
      dictionary: testEsDictionary,
      stories: testEsStories,
      userId: 7,
      date,
      language: 'es',
    });
    expect(again.questionKeys).toEqual(challenge.questionKeys);
    const zhChallenge = todayChallenge({
      dictionary: testEsDictionary,
      stories: testEsStories,
      userId: 7,
      date,
      language: 'zh',
    });
    expect(zhChallenge.seed).not.toBe(challenge.seed);
  });

  it('builds the Spanish reminder route under /es', () => {
    expect(reminderRoute('zh')).toBe('/vocab/review');
    expect(reminderRoute('ru')).toBe('/ru/vocab/review');
    expect(reminderRoute('es')).toBe('/es/vocab/review');
  });
});

describe('Spanish activity persistence in db', () => {
  const baseEvent = {
    occurredAt: '2026-01-02T10:00:00.000Z',
    localDate: '2026-01-02',
    tzOffsetMin: 0,
    type: 'word_reviewed' as const,
    count: 1,
  };

  beforeEach(async () => {
    __resetDbForTests();
    await clearAllData().catch(() => undefined);
  });

  afterEach(() => {
    __resetDbForTests();
    vi.unstubAllGlobals();
  });

  it('preserves language: es through IndexedDB reads and language filters', async () => {
    const added = await addActivityEvent({ ...baseEvent, language: 'es' });
    expect(added.language).toBe('es');
    await addActivityEvent({
      ...baseEvent,
      localDate: '2026-01-03',
      occurredAt: '2026-01-03T10:00:00.000Z',
      language: 'zh',
    });
    await addActivityEvent({
      ...baseEvent,
      localDate: '2026-01-04',
      occurredAt: '2026-01-04T10:00:00.000Z',
      language: 'xx' as any,
    });

    const all = await getAllActivityEvents();
    expect(all.find((event) => event.localDate === '2026-01-02')?.language).toBe('es');
    expect(all.find((event) => event.localDate === '2026-01-03')?.language).toBe('zh');
    // Unsupported legacy values normalize to zh on read.
    expect(all.find((event) => event.localDate === '2026-01-04')?.language).toBe('zh');

    expect((await getAllActivityEvents('es')).map((event) => event.localDate)).toEqual([
      '2026-01-02',
    ]);
    expect((await getAllActivityEvents('zh')).map((event) => event.localDate)).toEqual([
      '2026-01-03',
      '2026-01-04',
    ]);
    expect((await getActivityEvents({ language: 'es' })).map((event) => event.localDate)).toEqual(
      ['2026-01-02'],
    );
  });

  it('preserves language: es in the in-memory fallback', async () => {
    __resetDbForTests();
    const realIDB = globalThis.indexedDB;
    vi.stubGlobal('indexedDB', undefined);
    try {
      const added = await addActivityEvent({ ...baseEvent, language: 'es' });
      expect(added.language).toBe('es');
      const all = await getAllActivityEvents();
      expect(all).toHaveLength(1);
      expect(all[0].language).toBe('es');
      expect(await getAllActivityEvents('es')).toHaveLength(1);
      expect(await getAllActivityEvents('zh')).toEqual([]);
      expect(await getActivityEvents({ language: 'es' })).toHaveLength(1);
    } finally {
      vi.stubGlobal('indexedDB', realIDB);
      __resetDbForTests();
    }
  });
});
