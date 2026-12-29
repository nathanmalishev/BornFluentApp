import { describe, expect, it } from 'vitest';
import {
  emptyStateTitle,
  levelOptions,
  normalizeLevel,
} from './flashcards';
import { parseLevel as parseLibraryLevel } from '../components/library/params';
import { newShelfData } from '../components/library/model';
import { filterStories, officialStoryCard } from '../components/car/carStories';
import { hskLabel } from '../components/vocab/vocabShared';
import { parseLevel as parseCustomLevel, vocabLabel } from '../components/community/customHelpers';
import { parseLevel as parsePracticeLevel, setSummary } from '../components/practice/practiceData';
import { buildClozeRounds, parseClozeLevel } from './cloze';
import {
  availableListeningCounts,
  listListeningFocusSentenceIds,
  listListeningRounds,
  missedCounts,
} from './listening';
import {
  dailyChallengeKey,
  dailyRecordKey,
  dailySeed,
  todayChallenge,
} from './dailyChallenge';
import {
  computeActivityAnalytics,
  filterActivityByLanguage,
  makeActivityEvent,
  type ActivityEvent,
} from './activity';
import {
  buildSegments,
  readingAidLabel,
  readingAidModes,
  sentencePausePoints,
  showReading,
  toneOf,
} from './readerHelpers';
import {
  isValidImportToken,
  makeCustomDictionaryEntry,
  parseImportTokens,
} from './vocabImport';
import {
  applyBackup,
  createBackupEnvelope,
  parseBackupJson,
  serializeBackup,
} from './backup';
import {
  createEmptyMultiOutbox,
  normalizeMultiOutbox,
  outboxForLanguage,
  setOutboxForLanguage,
  detectSyncConflicts,
  enqueueWordProgress,
} from './syncQueue';
import {
  testRuCatalog,
  testRuCommunityStories,
  testRuDictionary,
  testRuStories,
} from '../test/fixtures';

describe('language-aware levels', () => {
  it('uses CEFR labels and 1..6 bounds for Russian flashcards/levels', () => {
    expect(normalizeLevel('5', 'ru')).toBe(5);
    expect(normalizeLevel('7', 'ru')).toBeNull();
    expect(normalizeLevel('B2', 'ru')).toBe(4);
    expect(normalizeLevel('9', 'zh')).toBe(9);
    expect(normalizeLevel('A1', 'zh')).toBeNull();
    expect(emptyStateTitle('all', null, 1, false, 'ru')).toBe('No A1 words due');
    expect(emptyStateTitle('1', 'Food', 2, false, 'ru')).toBe('No A2 words due in Food');
    expect(emptyStateTitle('all', null, 2)).toBe('No HSK 2 words due');
    expect(levelOptions({ all: 2, levels: { 1: 1, 2: 1, 9: 1 } }, null, 'ru')).toEqual([1, 2]);
    expect(levelOptions({ all: 2, levels: { 1: 1, 2: 1, 9: 1 } }, null, 'zh')).toEqual([
      1, 2, 9,
    ]);
  });

  it('parses CEFR labels in library/custom/practice helpers', () => {
    expect(parseLibraryLevel('b2', 'ru')).toBe(4);
    expect(parseLibraryLevel('7', 'ru')).toBeNull();
    expect(parseLibraryLevel('HSK 3', 'ru')).toBeNull();
    expect(parseLibraryLevel('HSK 3', 'zh')).toBe(3);
    expect(parseCustomLevel('C1', 'ru')).toBe(5);
    expect(parseCustomLevel('7', 'ru')).toBeNull();
    expect(parsePracticeLevel('A2', null, 'ru')).toBe(2);
    expect(parsePracticeLevel('10', null, 'zh')).toBeNull();
    expect(setSummary('words', 1, 'ru')).toBe('A1 · Words');
    expect(setSummary('words', 1, 'zh')).toBe('HSK 1 · Words');
  });

  it('formats Russian labels for vocab, library shelf and car filters', () => {
    expect(hskLabel(1, 'ru')).toBe('A1');
    expect(hskLabel(null, 'ru')).toBe('–');
    expect(hskLabel(1, 'zh')).toBe('HSK 1');
    expect(vocabLabel('level', 'ru')).toBe('Level vocabulary');
    expect(vocabLabel('level', 'zh')).toBe('HSK level vocabulary');

    const cards = testRuStories.map(officialStoryCard);
    const shelf = newShelfData(cards as any, 1, 'ru');
    expect(shelf.title).toBe('New at A1');
    expect(filterStories(cards, 'a1', 'ru').length).toBeGreaterThan(0);
    expect(filterStories(cards, 'hsk', 'ru')).toHaveLength(0);
    expect(filterStories(cards, 'hsk 1', 'zh').length).toBeGreaterThan(0);
  });
});

describe('Russian cloze/listening/daily/activity', () => {
  it('builds cloze rounds and parses Russian CEFR levels', () => {
    expect(parseClozeLevel('B2', 'ru')).toBe(4);
    expect(parseClozeLevel('7', 'ru')).toBeNull();
    expect(parseClozeLevel('9')).toBe(9);
    const rounds = buildClozeRounds({
      stories: testRuCatalog.stories,
      entries: testRuDictionary,
      level: 1,
      seed: 42,
      limit: 10,
      language: 'ru',
    });
    expect(rounds.length).toBeGreaterThan(0);
    expect(rounds[0].sentence.zhText).toContain('дом');
    expect(rounds[0].blank.entry.simplified).toBe('дом');
  });

  it('uses 1..6 listening levels and Russian sentence selection', () => {
    expect(Object.keys(availableListeningCounts(testRuStories, 'ru'))).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
    ]);
    expect(Object.keys(availableListeningCounts(testRuStories, 'zh')).length).toBe(9);
    const rounds = listListeningRounds(testRuStories, {
      hskLevel: 1,
      seed: 1,
      limit: 5,
      language: 'ru',
    });
    expect(rounds.length).toBeGreaterThan(0);
    expect(rounds.every((r) => r.sentence.zhText.length > 0)).toBe(true);
    expect(listListeningRounds(testRuStories, { hskLevel: 9, language: 'ru' })).toEqual([]);

    const misses = [
      { userId: 1, sentenceId: testRuStories[0].chapters[0].sentences[0].id, missCount: 1, lastScore: 10, lastMissedAt: '2026-01-01T00:00:00Z' },
    ];
    expect(missedCounts(misses, testRuStories, 1, 'ru')).toEqual({
      1: 1,
      2: 0,
      3: 0,
      4: 0,
      5: 0,
      6: 0,
    });
    expect(
      listListeningFocusSentenceIds(
        misses,
        testRuStories,
        1,
        1,
        10,
        'ru',
      ),
    ).toEqual([testRuStories[0].chapters[0].sentences[0].id]);
  });

  it('uses a Russian cloze + meaning daily mix and language-scoped records', () => {
    const base = {
      date: new Date(2026, 0, 5),
      userId: 1,
      dictionary: testRuDictionary,
      stories: testRuStories,
      wordProgress: testRuStories.slice(0, 2).map((s) => ({
        dictionaryEntryId: s.id ?? 1,
        status: 'learning',
      })),
      language: 'ru' as const,
    };
    const ru = todayChallenge(base);
    const zh = todayChallenge({ ...base, dictionary: testRuDictionary, language: 'zh' });
    expect(ru.questions.length).toBeGreaterThan(0);
    expect(ru.questions.every((q) => q.type === 'cloze' || q.type === 'meaning')).toBe(true);
    expect(zh.questions.some((q) => q.type === 'tone' || q.type === 'listening')).toBe(true);
    expect(dailySeed('2026-01-05', 1, 'ru')).not.toBe(dailySeed('2026-01-05', 1, 'zh'));
    expect(dailySeed('2026-01-05', 1)).toBe(dailySeed('2026-01-05', 1, 'zh'));
    expect(dailyChallengeKey('ru')).not.toBe(dailyChallengeKey('zh'));
    expect(dailyRecordKey(1, '2026-01-05', 'ru')).not.toBe(
      dailyRecordKey(1, '2026-01-05', 'zh'),
    );
  });

  it('tags and filters activity by language while analytics scopes to language', () => {
    const zhEvent = makeActivityEvent(
      { type: 'word_reviewed', count: 1, hskLevel: 1 },
      new Date('2026-01-05T10:00:00Z'),
    );
    const ruEvent = makeActivityEvent(
      { type: 'cloze', count: 1, hskLevel: 1, language: 'ru' },
      new Date('2026-01-05T10:00:00Z'),
    );
    expect(zhEvent.language).toBe('zh');
    expect(ruEvent.language).toBe('ru');
    const events: ActivityEvent[] = [zhEvent, ruEvent];
    expect(filterActivityByLanguage(events, 'ru')).toEqual([ruEvent]);
    expect(
      computeActivityAnalytics(events, { todayKey: '2026-01-05', rangeDays: 7, language: 'ru' })
        .totals.events,
    ).toBe(1);
    expect(
      computeActivityAnalytics(events, { todayKey: '2026-01-05', rangeDays: 7, language: 'zh' })
        .totals.events,
    ).toBe(1);
  });
});

describe('Russian reader/vocab helpers', () => {
  it('handles stress-marked grapheme offsets, hyphenated words and Russian punctuation', () => {
    const segments = buildSegments('До́м, по-ру́сски!', [
      { charStart: 0, charEnd: 1, surface: 'До́м' },
      { charStart: 2, charEnd: 2, surface: 'по-ру́сски' },
    ]);
    expect(segments.map((s) => (s.type === 'token' ? s.surface : s.text)).join('')).toBe(
      'До́м, по-ру́сски!',
    );
    const points = sentencePausePoints(
      'Это дом. Это окно! Ты здесь?',
      [
        { charStart: 0, charEnd: 7, startMs: 0, endMs: 1000 },
        { charStart: 9, charEnd: 17, startMs: 1100, endMs: 2000 },
        { charStart: 19, charEnd: 28, startMs: 2100, endMs: 3000 },
      ],
      0,
      4000,
      'ru',
    );
    // One pause/replay point for the whole UI sentence block.
    expect(points.length).toBe(1);
    expect(points[0]).toBe(3120);
    expect(toneOf('до́м')).toBeNull();
    expect(showReading('full', 'new', 'до́м', 'ru')).toBe(true);
    expect(showReading('smart', 'known', 'до́м', 'ru')).toBe(false);
    expect(readingAidLabel('ru')).toBe('Stress marks');
    expect(readingAidLabel('zh')).toBe('Pinyin');
    expect(readingAidModes('ru')).toEqual(['off', 'smart', 'full']);
  });

  it('validates Cyrillic vocabulary imports and preserves hyphen/ё', () => {
    expect(isValidImportToken('мама', 'ru')).toBe(true);
    expect(isValidImportToken('по-русски', 'ru')).toBe(true);
    expect(isValidImportToken('ёжик', 'ru')).toBe(true);
    expect(isValidImportToken('hello', 'ru')).toBe(false);
    expect(isValidImportToken('мама', 'zh')).toBe(false);
    expect(isValidImportToken('苹果', 'zh')).toBe(true);
    expect(parseImportTokens('мама, по-русски, ёлка', 'ru')).toEqual([
      'мама',
      'по-русски',
      'ёлка',
    ]);
    const entry = makeCustomDictionaryEntry('мама', 10_000_001, 'ru');
    expect(entry.traditional).toBeNull();
  });
});

describe('multi-language backup v2 and outbox v2', () => {
  const shared = {
    settings: {
      pinyinMode: 'smart' as const,
      showEnglish: false,
      toneColors: true,
      theme: 'light' as const,
      fontSize: 'medium' as const,
      script: 'simplified' as const,
      playbackSpeed: 1,
      autoScroll: true,
      continuousReading: true,
      flashcardMode: 'read' as const,
      shadowReading: false,
      shadowPauseSeconds: 3,
      repeatSentence: false,
      repeatPauseSeconds: 3,
    },
    categories: [{ id: 1, name: 'Shared', createdAt: '2026-01-01T00:00:00Z' }],
    retention: {} as any,
  };
  const progress = (id: number, updatedAt: string) => ({
    dictionaryEntryId: id,
    status: 'known' as const,
    dueAt: null,
    intervalDays: 1,
    easeFactor: 2.5,
    reps: 1,
    lapses: 0,
    knownStreak: 1,
    lastReviewedAt: updatedAt,
    categoryId: null,
    referenceSentenceId: null,
    updatedAt,
  });

  it('round-trips v2 envelope with per-language buckets and preview counts', () => {
    const snapshot = {
      ...shared,
      languages: {
        zh: {
          wordProgress: { '1': progress(1, '2026-01-01T00:00:00Z') },
          storyProgress: {},
          customDictionaryEntries: [],
          listeningMisses: {},
        },
        ru: {
          wordProgress: { '1': progress(1, '2026-01-02T00:00:00Z') },
          storyProgress: {},
          customDictionaryEntries: [],
          listeningMisses: {},
        },
      },
    };
    const envelope = createBackupEnvelope(snapshot, {
      now: new Date('2026-03-14T12:00:00Z'),
    });
    expect(envelope.version).toBe(2);
    expect(Object.keys(envelope.data.languages)).toEqual(['zh', 'ru']);
    const parsed = parseBackupJson(serializeBackup(snapshot));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.preview.languages?.zh?.wordProgress).toBe(1);
    expect(parsed.preview.languages?.ru?.wordProgress).toBe(1);
    expect(parsed.preview.wordProgress).toBe(2);
  });

  it('imports legacy v1 flat files into the zh bucket', () => {
    const v1 = {
      version: 1,
      exportedAt: '2026-01-01T00:00:00Z',
      app: 'bornfluent',
      data: {
        ...shared,
        wordProgress: { '1': progress(1, '2026-01-01T00:00:00Z') },
        storyProgress: {},
        customDictionaryEntries: [],
        listeningMisses: {},
      },
    };
    const parsed = parseBackupJson(JSON.stringify(v1));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.envelope.version).toBe(2);
    expect(parsed.envelope.data.languages.zh?.wordProgress['1'].status).toBe('known');
    expect(parsed.envelope.data.languages.ru).toBeUndefined();
  });

  it('replaces/merges per language without mutating other languages', () => {
    const local = {
      ...shared,
      languages: {
        zh: {
          wordProgress: { '1': progress(1, '2026-01-01T00:00:00Z') },
          storyProgress: {},
          customDictionaryEntries: [],
          listeningMisses: {},
        },
        ru: {
          wordProgress: { '1': progress(1, '2026-01-01T00:00:00Z') },
          storyProgress: {},
          customDictionaryEntries: [],
          listeningMisses: {},
        },
      },
    };
    const incoming = {
      ...shared,
      languages: {
        ru: {
          wordProgress: { '1': progress(1, '2026-01-03T00:00:00Z'), '2': progress(2, '2026-01-03T00:00:00Z') },
          storyProgress: {},
          customDictionaryEntries: [],
          listeningMisses: {},
        },
      },
    };
    const merged = applyBackup(local, incoming, 'merge');
    expect(merged.snapshot.languages.ru?.wordProgress['1'].updatedAt).toBe(
      '2026-01-03T00:00:00Z',
    );
    expect(merged.snapshot.languages.zh?.wordProgress['1']).toEqual(
      local.languages.zh.wordProgress['1'],
    );
    const replaced = applyBackup(local, incoming, 'replace');
    expect(replaced.snapshot.languages.ru?.wordProgress['2']).toBeDefined();
    expect(replaced.snapshot.languages.zh?.wordProgress['1']).toEqual(
      local.languages.zh.wordProgress['1'],
    );
  });

  it('migrates legacy outbox v1 to zh and stores language outboxes independently', () => {
    const legacy = {
      userId: 1,
      nextSeq: 2,
      settings: null,
      wordProgress: { '9': { seq: 1, queuedAt: '2026-01-01T00:00:00Z', value: { dictionaryEntryId: 9 } } },
      categories: {},
      deletedCategories: {},
      storyProgress: {},
      listeningMisses: {},
      deletedListeningMisses: {},
      suppressedWordProgress: {},
      suppressedStoryProgress: {},
    };
    const multi = normalizeMultiOutbox(legacy);
    expect(multi.languages.zh.wordProgress['9']).toBeTruthy();
    expect(multi.languages.ru.wordProgress).toEqual({});
    let next = setOutboxForLanguage(
      createEmptyMultiOutbox(1),
      'ru',
      enqueueWordProgress(outboxForLanguage(createEmptyMultiOutbox(1), 'ru'), 1, {
        dictionaryEntryId: 14,
      }),
    );
    expect(outboxForLanguage(next, 'zh').wordProgress['14']).toBeUndefined();
    expect(outboxForLanguage(next, 'ru').wordProgress['14']).toBeTruthy();

    const conflicts = detectSyncConflicts({
      outbox: outboxForLanguage(next, 'ru'),
      language: 'ru',
      remoteWordProgress: {
        '14': { dictionaryEntryId: 14, updatedAt: '2030-01-01T00:00:00Z' },
      },
    });
    expect(conflicts[0].id).toBe('ru:wordProgress:14');
    expect(conflicts[0].language).toBe('ru');
  });
});
