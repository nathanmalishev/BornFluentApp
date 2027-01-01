/**
 * Spanish (`es`) domain coverage across the pure modules.
 *
 * Uses the real bundled Spanish content (`public/content/es/*.json`) so the
 * tests exercise inflected surfaces (`Soy` → lemma `ser`), accent-preserving
 * forms, CEFR levels 1..6, and Spanish punctuation/segmentation.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { Catalog, DictionaryEntry, DictionaryFile, Story } from './types';
import {
  buildClozeRounds,
  clozeLevels,
  parseClozeLevel,
  parseClozeParams,
} from './cloze';
import {
  availableListeningCounts,
  gradeListening,
  listListeningFocusSentenceIds,
  listListeningRounds,
  missedCounts,
  recordListeningResult,
  type ListeningMiss,
} from './listening';
import {
  entryDisplay,
  sentenceDisplay,
  tokenDisplay,
} from './script';
import {
  isValidImportToken,
  makeCustomDictionaryEntry,
  parseImportTokens,
} from './vocabImport';
import { feedbackBody } from './feedback';
import {
  buildFlashcardSession,
  buildSessionParams,
  emptyStateTitle,
  levelOptions,
  modeOptions,
  normalizeLevel,
  type FlashcardProgress,
} from './flashcards';
import {
  __resetCatalogForTests,
  buildCatalogIndex,
  buildDictionaryIndex,
  buildFormsIndex,
  loadCatalogJson,
  loadDictionaryJson,
  loadFormsIndex,
  normalizeFormKey,
} from './catalog';
import {
  buildSegments,
  groupSegments,
  readingAidLabel,
  readingAidModes,
  sentencePausePoints,
  showReading,
  toneClass,
  toneOf,
} from './readerHelpers';
import { createWordProgress } from './srs';
import { todayChallenge } from './dailyChallenge';
import { speakText } from '../components/games/speech';
import { buildChapterData } from '../components/reader/readerModel';
import { computeHskHint, normalizeWordListValidation } from '../components/community/customHelpers';

const esCatalog = JSON.parse(
  readFileSync(resolve(process.cwd(), 'public/content/es/catalog.json'), 'utf8'),
) as Catalog;
const esDictionaryFile = JSON.parse(
  readFileSync(resolve(process.cwd(), 'public/content/es/dictionary.json'), 'utf8'),
) as DictionaryFile;
const esDictionary: DictionaryEntry[] = esDictionaryFile.entries;
const esForms: Record<string, number> = JSON.parse(
  readFileSync(resolve(process.cwd(), 'public/content/es/forms.json'), 'utf8'),
).forms;

describe('Spanish listening', () => {
  it('counts and selects rounds using CEFR levels 1..6 with labels and numbers', () => {
    expect(Object.keys(availableListeningCounts(esCatalog.stories, 'es'))).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
    ]);
    const counts = availableListeningCounts(esCatalog.stories, 'es');
    expect(Object.values(counts).reduce((sum, value) => sum + value, 0)).toBe(573);
    expect(counts[1]).toBeGreaterThan(0);
    expect(counts[6]).toBeGreaterThan(0);

    const byLabel = listListeningRounds(esCatalog.stories, {
      hskLevel: 'A1',
      seed: 42,
      limit: 10,
      language: 'es',
    });
    expect(byLabel).toHaveLength(10);
    expect(byLabel.every((round) => round.sentence.zhText.length > 0)).toBe(true);
    expect(byLabel.every((round) => round.sentence.enText.length > 0)).toBe(true);
    expect(new Set(byLabel.map((round) => round.sentence.id)).size).toBe(10);

    const byNumber = listListeningRounds(esCatalog.stories, {
      hskLevel: 3,
      seed: 42,
      limit: 10,
      language: 'es',
    });
    expect(byNumber).toHaveLength(10);
    const byB1 = listListeningRounds(esCatalog.stories, {
      hskLevel: 'B1',
      seed: 42,
      limit: 10,
      language: 'es',
    });
    expect(byB1.map((round) => round.sentence.id)).toEqual(
      byNumber.map((round) => round.sentence.id),
    );

    // Out-of-range CEFR/H SK values are rejected for Spanish.
    expect(
      listListeningRounds(esCatalog.stories, {
        hskLevel: 'C3',
        seed: 1,
        language: 'es',
      }),
    ).toEqual([]);
    expect(
      listListeningRounds(esCatalog.stories, {
        hskLevel: 7,
        seed: 1,
        language: 'es',
      }),
    ).toEqual([]);
    expect(
      listListeningRounds(esCatalog.stories, {
        hskLevel: 'HSK 3',
        seed: 1,
        language: 'es',
      }),
    ).toEqual([]);
  });

  it('tracks misses against Spanish 1..6 levels', () => {
    const story = esCatalog.stories.find((s) => s.hskLevel === 2)!;
    const sentence = story.chapters[0].sentences[0];
    const stories = [story] as Story[];
    let misses: ListeningMiss[] = [];
    misses = recordListeningResult(misses, 1, sentence.id, 40).misses;
    expect(missedCounts(misses, stories, 1, 'es')).toEqual({
      1: 0,
      2: 1,
      3: 0,
      4: 0,
      5: 0,
      6: 0,
    });
    expect(listListeningFocusSentenceIds(misses, stories, 1, 2, 10, 'es')).toEqual([
      sentence.id,
    ]);
    // Level 7 is invalid for Spanish.
    expect(listListeningFocusSentenceIds(misses, stories, 1, 7, 10, 'es')).toEqual([]);
  });

  it('grades Spanish answers: exact 100, English capped at 90, overlap capped at 90', () => {
    const sentence = {
      zhText: 'Soy una mujer y vivo en una casa pequeña.',
      pinyin: 'Soy úna mujér y vívo en úna cása pequéña.',
      enText: 'I am a woman and I live in a small house.',
    };

    // Exact Spanish (case/punctuation/accent/ñ-insensitive) scores 100.
    expect(gradeListening(sentence, sentence.zhText, 'es')).toEqual({
      score: 100,
      passed: true,
    });
    expect(gradeListening(sentence, 'soy una mujer y vivo en una casa pequena', 'es')).toEqual({
      score: 100,
      passed: true,
    });
    expect(
      gradeListening(sentence, '  SOY UNA MUJER, Y VIVO EN UNA CASA PEQUEÑA!  ', 'es'),
    ).toEqual({ score: 100, passed: true });

    // Exact English translation is capped at 90 (passes, never 100).
    expect(gradeListening(sentence, sentence.enText, 'es')).toEqual({
      score: 90,
      passed: true,
    });
    // English paraphrase with every significant English word also capped at 90.
    expect(gradeListening(sentence, 'A woman, a small house, I live.', 'es')).toEqual({
      score: 90,
      passed: true,
    });

    // Non-exact Spanish never reaches 100.
    const partial = gradeListening(sentence, 'Soy una mujer y vivo en una casa', 'es');
    expect(partial.score).toBeLessThanOrEqual(90);
    expect(partial.score).toBeGreaterThan(0);

    // Partial Spanish below the passing threshold fails.
    const short = gradeListening(sentence, 'Soy una mujer', 'es');
    expect(short.score).toBeLessThan(80);
    expect(short.passed).toBe(false);

    expect(gradeListening(sentence, 'El gato duerme.', 'es')).toEqual({
      score: 0,
      passed: false,
    });
    expect(gradeListening(sentence, '   ', 'es')).toEqual({ score: 0, passed: false });
  });

  it('keeps Russian/Chinese legacy grading behavior when language is ru/zh', () => {
    const ruSentence = {
      zhText: 'Вчера вечером я шла домой.',
      pinyin: '',
      enText: 'Yesterday evening I walked home.',
    };
    expect(
      gradeListening(ruSentence, 'Вчера вечером я шла домой.', 'ru'),
    ).toEqual({ score: 100, passed: true });

    const zhSentence = {
      zhText: '我喜欢学习。',
      pinyin: 'wǒ xǐhuan xuéxí.',
      enText: 'I like to study.',
    };
    expect(gradeListening(zhSentence, '我喜欢学习')).toEqual({ score: 100, passed: true });
    expect(gradeListening(zhSentence, 'wo xihuan xuexi')).toEqual({
      score: 85,
      passed: true,
    });
  });
});

describe('Spanish cloze', () => {
  it('exposes CEFR levels 1..6 and parses CEFR params', () => {
    expect(clozeLevels('es')).toEqual([1, 2, 3, 4, 5, 6]);
    expect(parseClozeLevel('B2', 'es')).toBe(4);
    expect(parseClozeLevel('C2', 'es')).toBe(6);
    expect(parseClozeLevel('7', 'es')).toBeNull();
    expect(parseClozeLevel('A1', 'zh')).toBeNull();
    expect(
      parseClozeParams(new URLSearchParams('level=B1&seed=7&q=0&answers=7'), 'es'),
    ).toEqual({
      kind: 'session',
      level: 3,
      seed: 7,
      q: 0,
      answers: [7],
      source: 'stories',
    });
  });

  it('builds rounds from inflected tokens mapped to lemma entries', () => {
    const rounds = buildClozeRounds({
      stories: esCatalog.stories,
      entries: esDictionary,
      level: 1,
      seed: 42,
      limit: 20,
      language: 'es',
    });
    expect(rounds.length).toBeGreaterThan(0);
    for (const round of rounds) {
      expect(round.story.status).toBe('published');
      expect(round.story.hskLevel).toBe(1);
      expect(round.blank.options.length).toBeGreaterThanOrEqual(2);
      const token = round.sentence.tokens.find(
        (t) => t.dictionaryEntryId === round.blank.entry.id,
      );
      expect(token).toBeDefined();
      expect(token!.surface).not.toBe('');
      expect(typeof round.blank.charStart).toBe('number');
      expect(typeof round.blank.charEnd).toBe('number');
    }

    // Across levels, rounds should include inflected surfaces whose token
    // text differs from the lemma entry (e.g. "Soy" -> "ser", "casas" -> "casa").
    const allRounds = [1, 2, 3, 4, 5, 6].flatMap((level) =>
      buildClozeRounds({
        stories: esCatalog.stories,
        entries: esDictionary,
        level,
        seed: 42,
        limit: 30,
        language: 'es',
      }),
    );
    expect(allRounds.every((round) => round.blank.entry.id != null)).toBe(true);
    const inflected = allRounds.some((round) => {
      const token = round.sentence.tokens.find(
        (t) => t.dictionaryEntryId === round.blank.entry.id,
      );
      return token != null && token.surface !== round.blank.entry.simplified;
    });
    expect(inflected).toBe(true);
  });

  it('supports the "my words" source for a lemma that only appears inflected', () => {
    // Entry 7 is the lemma "ser"; tokens like "Soy" carry dictionaryEntryId 7.
    const ser = esDictionary.find((entry) => entry.id === 7)!;
    expect(ser.simplified).toBe('ser');
    const rounds = buildClozeRounds({
      stories: esCatalog.stories,
      entries: esDictionary,
      level: 1,
      seed: 5,
      source: 'my',
      savedEntryIds: [7],
      limit: 10,
      language: 'es',
    });
    expect(rounds.length).toBeGreaterThan(0);
    expect(rounds.every((round) => round.blank.entry.id === 7)).toBe(true);
    const soyRound = rounds.find((round) => {
      const token = round.sentence.tokens.find((t) => t.dictionaryEntryId === 7);
      return token?.surface === 'Soy';
    });
    expect(soyRound).toBeDefined();
    expect(soyRound!.blank.surface).toBe('Soy');
    expect(soyRound!.blank.reading).toBe('soy');
    expect(soyRound!.blank.entry.simplified).toBe('ser');
  });

  it('carries the inflected surface into daily cloze option labels', () => {
    const story = esCatalog.stories.find((s) =>
      s.chapters.some((chapter) =>
        chapter.sentences.some((sentence) =>
          sentence.tokens.some((token) => token.surface === 'Soy' && token.dictionaryEntryId === 7),
        ),
      ),
    )!;
    const sentence = story.chapters
      .flatMap((chapter) => chapter.sentences)
      .find((item) =>
        item.tokens.some((token) => token.surface === 'Soy' && token.dictionaryEntryId === 7),
      )!;
    const soyOnlySentence = {
      ...sentence,
      zhText: 'Soy',
      pinyin: 'soy',
      tokens: sentence.tokens.filter(
        (token) => token.surface === 'Soy' && token.dictionaryEntryId === 7,
      ),
    };
    const narrowed: Story = {
      ...story,
      chapters: [
        {
          ...story.chapters[0],
          sentences: [soyOnlySentence],
        },
      ],
    };
    const challenge = todayChallenge({
      date: new Date('2026-01-15T12:00:00Z'),
      userId: 1,
      dictionary: esDictionary,
      stories: [narrowed],
      wordProgress: [],
      language: 'es',
    });
    const cloze = challenge.questions.find((question) => question.type === 'cloze');
    expect(cloze).toBeDefined();
    const correct = cloze!.options.find((option) => option.id === cloze!.correctOptionId)!;
    expect(correct.label).toBe('Soy');
    expect(correct.sublabel).toBe('soy');
    // Distractors keep dictionary lemma display labels.
    const distractor = cloze!.options.find((option) => option.id !== cloze!.correctOptionId)!;
    const distractorEntry = esDictionary.find((entry) => String(entry.id) === distractor.id)!;
    expect(distractor.label).toBe(distractorEntry.simplified);
  });

  it('matches un-inflated Spanish surfaces case-insensitively but preserves accents', () => {
    const entryFor = (id: number, simplified: string): DictionaryEntry => ({
      id,
      simplified,
      traditional: null,
      pinyin: simplified,
      definitions: [simplified],
      hskLevel: 1,
      pos: 'noun',
      frequencyRank: id,
      audioKey: null,
    });
    const entries = [
      entryFor(1, 'casa'),
      entryFor(2, 'perro'),
      entryFor(3, 'gato'),
      entryFor(4, 'cafe'),
    ];
    const makeStory = (sentenceId: number, zhText: string, tokens: any[]): Story => ({
      id: 1,
      slug: 'es-test',
      titleZh: zhText,
      titleEn: zhText,
      description: '',
      hskLevel: 1,
      source: 'seed',
      status: 'published',
      publishedAt: null,
      cast: null,
      coverKey: null,
      coverUrl: null,
      chapters: [
        {
          id: 1,
          position: 0,
          titleZh: null,
          titleEn: null,
          audioKey: null,
          audioDurationMs: null,
          sentences: [
            {
              id: sentenceId,
              position: 0,
              zhText,
              pinyin: '',
              enText: '',
              speaker: 'narrator',
              audioKey: null,
              englishAudioKey: null,
              audioStartMs: 0,
              audioEndMs: 0,
              tokens,
            },
          ],
        },
      ],
    });

    // "Casa" has no dictionaryEntryId but matches "casa" case-insensitively.
    const caseStory = makeStory(1, 'Casa grande.', [
      {
        position: 0,
        surface: 'Casa',
        pinyin: 'cása',
        hskLevel: 1,
        charStart: 0,
        charEnd: 4,
        startMs: 0,
        endMs: 100,
        dictionaryEntryId: null,
      },
    ]);
    const caseRounds = buildClozeRounds({
      stories: [caseStory],
      entries,
      level: 1,
      seed: 1,
      language: 'es',
    });
    expect(caseRounds).toHaveLength(1);
    expect(caseRounds[0].blank.entry.simplified).toBe('casa');

    // "Café" with an accent does NOT match the unaccented lemma "cafe".
    const accentStory = makeStory(2, 'Café caliente.', [
      {
        position: 0,
        surface: 'Café',
        pinyin: 'café',
        hskLevel: 1,
        charStart: 0,
        charEnd: 4,
        startMs: 0,
        endMs: 100,
        dictionaryEntryId: null,
      },
    ]);
    expect(
      buildClozeRounds({
        stories: [accentStory],
        entries,
        level: 1,
        seed: 1,
        language: 'es',
      }),
    ).toEqual([]);
  });
});

describe('Spanish script display', () => {
  const ser = esDictionary.find((entry) => entry.id === 7)!;

  it('never converts Spanish text to traditional characters', () => {
    expect(entryDisplay(ser, 'traditional', 'es')).toBe('ser');
    expect(entryDisplay(ser, 'simplified', 'es')).toBe('ser');
    expect(tokenDisplay({ surface: 'Soy' }, ser, 'traditional', 'es')).toBe('Soy');
    expect(
      tokenDisplay({ surface: 'casas' }, { simplified: 'casa', traditional: null }, 'traditional', 'es'),
    ).toBe('casas');
    expect(
      sentenceDisplay(
        {
          zhText: 'Soy una mujer.',
          tokens: [
            { surface: 'Soy', dictionaryEntryId: 7, charStart: 0, charEnd: 3 },
          ],
        },
        esDictionary,
        'traditional',
        'es',
      ),
    ).toBe('Soy una mujer.');
  });

  it('keeps Russian display unchanged as well', () => {
    expect(
      entryDisplay({ simplified: 'дом', traditional: null }, 'traditional', 'ru'),
    ).toBe('дом');
    expect(
      tokenDisplay({ surface: 'дом' }, { simplified: 'дом', traditional: null }, 'traditional', 'ru'),
    ).toBe('дом');
  });
});

describe('Spanish vocabulary import', () => {
  it('splits Spanish input on non-Latin boundaries and keeps casing/accents', () => {
    expect(parseImportTokens('Hola, mundo\nniño; fútbol  casa', 'es')).toEqual([
      'Hola',
      'mundo',
      'niño',
      'fútbol',
      'casa',
    ]);
    // Mirrors WordPool.parse for es: hyphens/apostrophes are separators, while
    // combining marks stay attached.
    expect(parseImportTokens('buenos-días, l’agua', 'es')).toEqual([
      'buenos',
      'días',
      'l',
      'agua',
    ]);
    expect(parseImportTokens('nin\u0303o, casa', 'es')).toEqual(['nin\u0303o', 'casa']);
    // Deduplicates while keeping first spelling.
    expect(parseImportTokens('Casa, casa, CASA', 'es')).toEqual(['Casa', 'casa', 'CASA']);
  });

  it('validates Spanish tokens as Latin letters plus combining marks', () => {
    for (const token of ['casa', 'niño', 'España', 'pingüino', 'día', 'nin\u0303o', 'a'.repeat(16)]) {
      expect(isValidImportToken(token, 'es'), token).toBe(true);
    }
    for (const token of [
      '',
      '123',
      'casa sol',
      'buenos-días',
      "día's",
      'дом',
      '苹果',
      '\u0301',
      'a'.repeat(17),
    ]) {
      expect(isValidImportToken(token, 'es'), token).toBe(false);
    }
    // Existing zh/ru rules are unchanged.
    expect(isValidImportToken('苹果', 'zh')).toBe(true);
    expect(isValidImportToken('casa', 'zh')).toBe(false);
    expect(isValidImportToken('мама', 'ru')).toBe(true);
    expect(isValidImportToken('casa', 'ru')).toBe(false);
    expect(parseImportTokens('苹果，书', 'zh')).toEqual(['苹果', '书']);
  });

  it('normalizes snake_case Spanish word-list validation hints', () => {
    const normalized = normalizeWordListValidation({
      recognized: ['hola', 'corazón'],
      unrecognized: ['xyz'],
      hsk_level_hint: {
        suggested: 2,
        suggested_level: 2,
        selected_level: 1,
        above_words: ['corazón'],
        above_count: 1,
        words: [
          { word: 'hola', level: 1 },
          { word: 'corazón', level: 2 },
        ],
      },
    });
    expect(normalized.recognized).toEqual(['hola', 'corazón']);
    expect(normalized.unrecognized).toEqual(['xyz']);
    expect(normalized.hskLevelHint.suggested_level).toBe(2);
    expect(computeHskHint(normalized, 1)).toEqual({
      selectedLevel: 1,
      suggestedLevel: 2,
      aboveWords: ['corazón'],
    });
  });

  it('creates custom Spanish entries without a bogus traditional form', () => {
    const es = makeCustomDictionaryEntry('casa', 10_000_001, 'es');
    expect(es.simplified).toBe('casa');
    expect(es.traditional).toBeNull();
    expect(makeCustomDictionaryEntry('苹果', 10_000_002, 'zh').traditional).toBe('苹果');
    expect(makeCustomDictionaryEntry('мама', 10_000_003, 'ru').traditional).toBeNull();
  });
});

describe('Spanish feedback and flashcards copy', () => {
  it('reports Spanish as the study language', () => {
    expect(
      feedbackBody({ kind: 'feedback', message: 'Me gusta mucho.', language: 'es' }),
    ).toBe('Type: Feedback\nStudy language: Spanish\n\nMe gusta mucho.');
    expect(
      feedbackBody({ kind: 'bug', message: 'El audio se detuvo.', language: 'zh' }),
    ).toBe('Type: Bug report\nStudy language: Chinese\n\nEl audio se detuvo.');
  });

  it('uses CEFR labels and Spanish mode copy in flashcards', () => {
    expect(normalizeLevel('B2', 'es')).toBe(4);
    expect(normalizeLevel('C1', 'es')).toBe(5);
    expect(normalizeLevel('6', 'es')).toBe(6);
    expect(normalizeLevel('7', 'es')).toBeNull();
    expect(normalizeLevel('A1', 'zh')).toBeNull();

    expect(emptyStateTitle('all', null, 1, false, 'es')).toBe('No A1 words due');
    expect(emptyStateTitle('Food', false, 6, false, 'es')).toBe('No C2 words due in Food');
    expect(emptyStateTitle('Food', false, 4, true, 'es')).toBe('No B2 words in Food');
    expect(emptyStateTitle('all', null, 2)).toBe('No HSK 2 words due');

    expect(levelOptions({ all: 3, levels: { 1: 1, 2: 1, 9: 1 } }, null, 'es')).toEqual([1, 2]);

    const esModes = modeOptions('es');
    expect(esModes[0].description).toBe('Show the Spanish text');
    expect(esModes[1].description).toBe('Play the audio and hide the text until reveal');
    expect(esModes[2].description).toBe('Show the text and play the audio');
    const ruModes = modeOptions('ru');
    expect(ruModes[0].description).toBe('Show the Russian text');
    expect(modeOptions('zh')[0].description).toBe('Show the Mandarin characters');
  });

  it('filters a Spanish flashcard deck with CEFR level params', () => {
    const now = new Date('2026-01-15T12:00:00Z');
    const past = new Date('2026-01-14T12:00:00Z');
    const makeEntry = (id: number, level: number): DictionaryEntry => ({
      id,
      simplified: `palabra${id}`,
      traditional: null,
      pinyin: '',
      definitions: ['word'],
      hskLevel: level,
      pos: 'noun',
      frequencyRank: id,
      audioKey: null,
    });
    const b1 = makeEntry(1, 3);
    const c1 = makeEntry(2, 5);
    const rows: FlashcardProgress[] = [
      createWordProgress(b1.id, 'needs_practice', {
        id: 1,
        dueAt: past,
        tagIds: [],
        dictionaryEntry: b1,
      }) as FlashcardProgress,
      createWordProgress(c1.id, 'needs_practice', {
        id: 2,
        dueAt: past,
        tagIds: [],
        dictionaryEntry: c1,
      }) as FlashcardProgress,
    ];

    const session = buildFlashcardSession(rows, { level: 'B1' }, { now, randomSeed: 7, language: 'es' });
    expect(session.selectedLevel).toBe(3);
    expect(session.queue.map((row) => row.dictionaryEntryId)).toEqual([1]);
    expect(buildSessionParams(session).level).toBe('3');

    const empty = buildFlashcardSession(rows, { level: 'B2' }, { now, randomSeed: 7, language: 'es' });
    expect(empty.selectedLevel).toBe(4);
    expect(empty.queue).toEqual([]);

    const outOfRange = buildFlashcardSession(rows, { level: '7' }, { now, randomSeed: 7, language: 'es' });
    expect(outOfRange.selectedLevel).toBeNull();
    expect(outOfRange.queue).toHaveLength(2);
  });
});

describe('Spanish catalog, dictionary and forms', () => {
  it('builds catalog index for Spanish with levels 1..6', () => {
    const index = buildCatalogIndex(esCatalog, 'es');
    expect(index.language).toBe('es');
    expect(index.officialStories).toHaveLength(37);
    expect(index.levels).toEqual([1, 2, 3, 4, 5, 6]);
    expect(index.storyBySlug.get('es1-1')?.titleZh).toBe('Mi familia');
    expect(index.sentenceStory.get(201002)?.sentence.zhText).toBe(
      'Hola, estudiantes. ¿Cómo están?',
    );
    const dictIndex = buildDictionaryIndex(esDictionary, 'es');
    expect(dictIndex.language).toBe('es');
    expect(dictIndex.entries).toHaveLength(549);
  });

  it('normalizes Spanish form keys by trim/lowercase/NFC while preserving accents', () => {
    expect(normalizeFormKey(' Mamá ', 'es')).toBe('mamá');
    expect(normalizeFormKey('co\u0301mo', 'es')).toBe('cómo');
    expect(normalizeFormKey('cómo', 'es')).not.toBe(normalizeFormKey('como', 'es'));
    // Russian keeps ё → е; Chinese is just trim/lowercase.
    expect(normalizeFormKey(' Ёлка ', 'ru')).toBe('елка');
    expect(normalizeFormKey(' ABC ', 'zh')).toBe('abc');

    const built = buildFormsIndex(esForms, 'es');
    expect(built.language).toBe('es');
    expect(built.forms.size).toBe(3939);
    expect(built.lookup('soy')).toBe(7);
    expect(built.lookup(' SOY ')).toBe(7);
    expect(built.lookup('casas')).toBe(57);
    expect(built.lookup('cómo')).toBe(44);
    expect(built.lookup('co\u0301mo')).toBe(44);
    expect(built.lookup('como')).toBe(27);
    expect(built.lookup('como')).not.toBe(26);
    expect(built.lookup('trabajo')).toBe(82);
    expect(built.lookup('pasado')).toBe(125);
    expect(built.lookup('camino')).toBe(139);
    expect(built.lookup('sentido')).toBe(202);
    expect(built.lookup('viaje')).toBe(228);
    expect(built.lookup('cambio')).toBe(230);
    expect(built.lookup('encuentro')).toBe(300);
    expect(built.lookup('limpio')).toBe(376);
    expect(built.lookup('no-existe')).toBeNull();

    const accents = buildFormsIndex({ café: 1, cafe: 2 }, 'es');
    expect(accents.lookup('café')).toBe(1);
    expect(accents.lookup('cafe')).toBe(2);
  });

  it('loads es catalog/dictionary/forms from config-driven paths and caches them', async () => {
    const requested: string[] = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input: any) => {
      const url = typeof input === 'string' ? input : input?.url || String(input);
      requested.push(url);
      const body =
        url === '/content/es/catalog.json'
          ? esCatalog
          : url === '/content/es/dictionary.json'
            ? esDictionaryFile
            : url === '/content/es/forms.json'
              ? { schemaVersion: 1, language: 'es', forms: { soy: 7, cómo: 44, como: 26 } }
              : null;
      if (body === null) return new Response('not found', { status: 404 });
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as any;
    try {
      __resetCatalogForTests();
      const catalog = await loadCatalogJson('es');
      expect(catalog.language).toBe('es');
      expect(requested).toContain('/content/es/catalog.json');

      const entries = await loadDictionaryJson('es');
      expect(entries).toHaveLength(549);
      expect(requested).toContain('/content/es/dictionary.json');

      const forms = await loadFormsIndex('es');
      expect(forms.language).toBe('es');
      expect(forms.lookup(' SOY ')).toBe(7);
      expect(forms.lookup('cómo')).toBe(44);
      expect(forms.lookup('como')).toBe(26);
      expect(forms.lookup('co\u0301mo')).toBe(44);
      expect(forms.lookup('casa')).toBeNull();
      expect(requested).toContain('/content/es/forms.json');
    } finally {
      globalThis.fetch = originalFetch;
      __resetCatalogForTests();
    }
  });
});

describe('Spanish reader helpers', () => {
  it('segments Spanish punctuation and accented graphemes with correct offsets', () => {
    const story = esCatalog.stories.find((s) => s.id === 2)!;
    const sentence = story.chapters[0].sentences.find((s) => s.id === 201002)!;
    const segments = buildSegments(sentence.zhText, sentence.tokens);
    expect(segments.map((s) => (s.type === 'token' ? s.surface : s.text)).join('')).toBe(
      sentence.zhText,
    );
    const tokens = segments.filter((s) => s.type === 'token') as Array<{
      type: 'token';
      surface: string;
    }>;
    expect(tokens.map((s) => s.surface)).toEqual(['Hola', 'estudiantes', 'Cómo', 'están']);
    // Precomposed accents are single graphemes, so token offsets stay aligned.
    const gapBeforeComo = segments.find(
      (s) => s.type === 'text' && s.text.includes('¿'),
    );
    expect(gapBeforeComo).toBeDefined();
    expect((gapBeforeComo as { text: string }).text).toBe('. ¿');
  });

  it('attaches Spanish closing punctuation but leaves opening marks as gaps', () => {
    const opening = { type: 'text' as const, text: '¿' };
    const como = { type: 'token' as const, token: { id: 1 }, surface: 'Cómo' };
    const question = { type: 'text' as const, text: '?' };
    expect(groupSegments([opening, como, question])).toEqual([
      [opening],
      [como, question],
    ]);
    const guillemet = { type: 'text' as const, text: '»' };
    expect(groupSegments([como, guillemet])).toEqual([[como, guillemet]]);
    const openingGuillemet = { type: 'text' as const, text: '«' };
    expect(groupSegments([openingGuillemet, como])).toEqual([
      [openingGuillemet],
      [como],
    ]);
  });

  it('returns no tone info for Spanish and keeps reading-aid helpers generic', () => {
    expect(toneOf('Cómo', 'es')).toBeNull();
    expect(toneOf('mújer', 'es')).toBeNull();
    expect(toneOf('cómo')).toBe(2); // legacy zh default still decodes tone marks
    expect(toneClass(2, 'es')).toBeNull();
    expect(toneClass(2)).toBe('text-emerald-600 dark:text-emerald-400');
    expect(toneClass(2, 'ru')).toBeNull();

    expect(showReading('full', 'new', 'úna', 'es')).toBe(true);
    expect(showReading('smart', 'known', 'úna', 'es')).toBe(false);
    expect(showReading('off', 'new', 'úna', 'es')).toBe(false);
    expect(readingAidLabel('es')).toBe('Stress marks');
    expect(readingAidModes('es')).toEqual(['off', 'smart', 'full']);
  });

  it('computes no tone for Spanish reader tokens with accent readings', () => {
    const story = esCatalog.stories[0];
    const data = buildChapterData(
      story.chapters[0],
      0,
      buildDictionaryIndex(esDictionary, 'es'),
      'es',
    );
    const una = data.sentences
      .flatMap((sentence) => sentence.tokens)
      .find((token) => token.surface === 'una');
    expect(una?.pinyin).toBe('úna');
    expect(una?.tone).toBeNull();
    const hola = data.sentences
      .flatMap((sentence) => sentence.tokens)
      .find((token) => token.surface === 'Soy');
    expect(hola?.tone).toBeNull();
  });

  it('computes shadow pause points for Spanish sentences', () => {
    const sentence = esCatalog.stories
      .find((s) => s.id === 2)!
      .chapters[0].sentences.find((s) => s.id === 201002)!;
    const tokens = sentence.tokens.map((token) => ({
      charStart: token.charStart,
      charEnd: token.charEnd,
      startMs: token.startMs,
      endMs: token.endMs,
      position: token.position,
    }));
    const points = sentencePausePoints(
      sentence.zhText,
      tokens,
      sentence.audioStartMs,
      sentence.audioEndMs,
      'es',
    );
    expect(points).toHaveLength(1);
    expect(points[0]).toBeGreaterThan(sentence.audioStartMs);
    expect(points[0]).toBeLessThanOrEqual(sentence.audioEndMs);
  });
});

describe('Spanish speech synthesis voice selection', () => {
  it('selects voices by the configured locale prefix for es/ru/zh', () => {
    const utterances: any[] = [];
    class FakeUtterance {
      lang = '';
      rate = 1;
      voice: any = null;
      constructor(public text: string) {}
    }
    const voices = [
      { name: 'zh-CN-XiaoxiaoNeural', lang: 'zh-CN' },
      { name: 'ru-RU-SvetlanaNeural', lang: 'ru-RU' },
      { name: 'Generic Spanish voice', lang: 'es-ES' },
    ];
    const synth = {
      cancel: vi.fn(),
      speak: vi.fn((utterance: any) => utterances.push(utterance)),
      getVoices: () => voices,
    };
    const win = window as any;
    const originalSynth = win.speechSynthesis;
    const originalUtterance = win.SpeechSynthesisUtterance;
    win.speechSynthesis = synth;
    win.SpeechSynthesisUtterance = FakeUtterance;
    try {
      speakText('Hola', 'es');
      expect(utterances[0].text).toBe('Hola');
      expect(utterances[0].lang).toBe('es-ES');
      expect(utterances[0].voice).toBe(voices[2]);

      speakText('Привет', 'ru');
      expect(utterances[1].lang).toBe('ru-RU');
      expect(utterances[1].voice).toBe(voices[1]);

      speakText('你好', 'zh');
      expect(utterances[2].lang).toBe('zh-CN');
      expect(utterances[2].voice).toBe(voices[0]);
    } finally {
      if (originalSynth === undefined) delete win.speechSynthesis;
      else win.speechSynthesis = originalSynth;
      if (originalUtterance === undefined) delete win.SpeechSynthesisUtterance;
      else win.SpeechSynthesisUtterance = originalUtterance;
    }
  });
});
