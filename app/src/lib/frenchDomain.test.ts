/**
 * French (`fr`) domain coverage across the pure modules.
 *
 * Uses the real bundled French content (`public/content/fr/*.json`) so the
 * tests exercise inflected surfaces (`habite` → lemma `habiter`),
 * accent-preserving forms, CEFR levels 1..6, French punctuation/apostrophes,
 * disabled reading aid, and French number words.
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
import { entryDisplay, sentenceDisplay, tokenDisplay } from './script';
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
import {
  computeHskHint,
  defaultVoiceForLanguage,
  fallbackCustomOptions,
  normalizeWordListValidation,
} from '../components/community/customHelpers';

const frCatalog = JSON.parse(
  readFileSync(resolve(process.cwd(), 'public/content/fr/catalog.json'), 'utf8'),
) as Catalog;
const frDictionaryFile = JSON.parse(
  readFileSync(resolve(process.cwd(), 'public/content/fr/dictionary.json'), 'utf8'),
) as DictionaryFile;
const frDictionary: DictionaryEntry[] = frDictionaryFile.entries;
const frForms: Record<string, number> = JSON.parse(
  readFileSync(resolve(process.cwd(), 'public/content/fr/forms.json'), 'utf8'),
).forms;

describe('French listening', () => {
  it('counts and selects rounds using CEFR levels 1..6 with labels and numbers', () => {
    expect(Object.keys(availableListeningCounts(frCatalog.stories, 'fr'))).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
    ]);
    const counts = availableListeningCounts(frCatalog.stories, 'fr');
    expect(Object.values(counts).reduce((sum, value) => sum + value, 0)).toBe(285);
    expect(counts[1]).toBeGreaterThan(0);
    expect(counts[6]).toBeGreaterThan(0);

    const byLabel = listListeningRounds(frCatalog.stories, {
      hskLevel: 'A1',
      seed: 42,
      limit: 10,
      language: 'fr',
    });
    expect(byLabel).toHaveLength(10);
    expect(byLabel.every((round) => round.sentence.zhText.length > 0)).toBe(true);
    expect(byLabel.every((round) => round.sentence.enText.length > 0)).toBe(true);
    expect(new Set(byLabel.map((round) => round.sentence.id)).size).toBe(10);

    const byNumber = listListeningRounds(frCatalog.stories, {
      hskLevel: 3,
      seed: 42,
      limit: 10,
      language: 'fr',
    });
    const byB1 = listListeningRounds(frCatalog.stories, {
      hskLevel: 'B1',
      seed: 42,
      limit: 10,
      language: 'fr',
    });
    expect(byB1.map((round) => round.sentence.id)).toEqual(
      byNumber.map((round) => round.sentence.id),
    );
    expect(
      listListeningRounds(frCatalog.stories, {
        hskLevel: 'C3',
        seed: 1,
        language: 'fr',
      }),
    ).toEqual([]);
    expect(
      listListeningRounds(frCatalog.stories, {
        hskLevel: 7,
        seed: 1,
        language: 'fr',
      }),
    ).toEqual([]);
    expect(
      listListeningRounds(frCatalog.stories, {
        hskLevel: 'HSK 3',
        seed: 1,
        language: 'fr',
      }),
    ).toEqual([]);
  });

  it('tracks misses against French 1..6 levels', () => {
    const story = frCatalog.stories.find((s) => s.hskLevel === 2)!;
    const sentence = story.chapters[0].sentences[0];
    const stories = [story] as Story[];
    let misses: ListeningMiss[] = [];
    misses = recordListeningResult(misses, 1, sentence.id, 40).misses;
    expect(missedCounts(misses, stories, 1, 'fr')).toEqual({
      1: 0,
      2: 1,
      3: 0,
      4: 0,
      5: 0,
      6: 0,
    });
    expect(listListeningFocusSentenceIds(misses, stories, 1, 2, 10, 'fr')).toEqual([
      sentence.id,
    ]);
    expect(listListeningFocusSentenceIds(misses, stories, 1, 7, 10, 'fr')).toEqual([]);
  });

  it('grades French answers: exact 100, English capped at 90, overlap capped at 90', () => {
    const sentence = {
      zhText: "J'habite dans une petite maison avec ma famille.",
      pinyin: "J'habite dans une petite maison avec ma famille.",
      enText: 'I live in a small house with my family.',
    };
    expect(gradeListening(sentence, sentence.zhText, 'fr')).toEqual({
      score: 100,
      passed: true,
    });
    expect(
      gradeListening(sentence, "J'habite dans une petite maison avec ma famille", 'fr'),
    ).toEqual({ score: 100, passed: true });
    expect(
      gradeListening(sentence, "  J'HABITE DANS UNE PETITE MAISON AVEC MA FAMILLE!  ", 'fr'),
    ).toEqual({ score: 100, passed: true });
    expect(gradeListening(sentence, sentence.enText, 'fr')).toEqual({
      score: 90,
      passed: true,
    });
    expect(
      gradeListening(sentence, 'I live in a small house with my family.', 'fr'),
    ).toEqual({ score: 90, passed: true });
    const partial = gradeListening(sentence, "J'habite dans une maison", 'fr');
    expect(partial.score).toBeLessThanOrEqual(90);
    expect(partial.score).toBeGreaterThan(0);
    expect(gradeListening(sentence, 'Le chat dort.', 'fr')).toEqual({
      score: 0,
      passed: false,
    });
    expect(gradeListening(sentence, '   ', 'fr')).toEqual({ score: 0, passed: false });

    const accented = {
      zhText: "L'école est très jolie aujourd'hui.",
      pinyin: "L'école est très jolie aujourd'hui.",
      enText: 'The school is very pretty today.',
    };
    expect(gradeListening(accented, "l'ecole est tres jolie aujourd'hui", 'fr')).toEqual({
      score: 100,
      passed: true,
    });
    expect(gradeListening(accented, 'école très jolie', 'fr').passed).toBe(false);
  });
});

describe('French cloze', () => {
  it('exposes CEFR levels 1..6 and parses CEFR params', () => {
    expect(clozeLevels('fr')).toEqual([1, 2, 3, 4, 5, 6]);
    expect(parseClozeLevel('B2', 'fr')).toBe(4);
    expect(parseClozeLevel('C2', 'fr')).toBe(6);
    expect(parseClozeLevel('7', 'fr')).toBeNull();
    expect(parseClozeLevel('A1', 'zh')).toBeNull();
    expect(
      parseClozeParams(new URLSearchParams('level=B1&seed=7&q=0&answers=7'), 'fr'),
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
      stories: frCatalog.stories,
      entries: frDictionary,
      level: 1,
      seed: 42,
      limit: 20,
      language: 'fr',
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

    const allRounds = [1, 2, 3, 4, 5, 6].flatMap((level) =>
      buildClozeRounds({
        stories: frCatalog.stories,
        entries: frDictionary,
        level,
        seed: 42,
        limit: 30,
        language: 'fr',
      }),
    );
    expect(allRounds.every((round) => round.blank.entry.id != null)).toBe(true);
    const inflected = allRounds.some((round) => {
      const token = round.sentence.tokens.find(
        (t) => t.dictionaryEntryId === round.blank.entry.id,
      );
      return token != null && token.surface.toLowerCase() !== round.blank.entry.simplified;
    });
    expect(inflected).toBe(true);
  });

  it('supports the "my words" source for a lemma that only appears inflected', () => {
    const habiter = frDictionary.find((entry) => entry.simplified === 'habiter')!;
    expect(habiter.id).toBe(169);
    const rounds = buildClozeRounds({
      stories: frCatalog.stories,
      entries: frDictionary,
      level: 1,
      seed: 5,
      source: 'my',
      savedEntryIds: [169],
      limit: 10,
      language: 'fr',
    });
    expect(rounds.length).toBeGreaterThan(0);
    expect(rounds.every((round) => round.blank.entry.id === 169)).toBe(true);
    const habiteRound = rounds.find((round) => {
      const token = round.sentence.tokens.find((t) => t.dictionaryEntryId === 169);
      return token?.surface.toLowerCase() === 'habite';
    });
    expect(habiteRound).toBeDefined();
    expect(habiteRound!.blank.surface?.toLowerCase()).toBe('habite');
    expect(habiteRound!.blank.entry.simplified).toBe('habiter');
  });

  it('carries the inflected surface into daily cloze option labels', () => {
    const story = frCatalog.stories[0];
    const sentence = story.chapters
      .flatMap((chapter) => chapter.sentences)
      .find((item) =>
        item.tokens.some(
          (token) => token.surface === 'habite' && token.dictionaryEntryId === 169,
        ),
      )!;
    const habiteOnlySentence = {
      ...sentence,
      zhText: 'habite',
      pinyin: 'habite',
      tokens: sentence.tokens.filter(
        (token) => token.surface === 'habite' && token.dictionaryEntryId === 169,
      ),
    };
    const narrowed: Story = {
      ...story,
      chapters: [
        {
          ...story.chapters[0],
          sentences: [habiteOnlySentence],
        },
      ],
    };
    const challenge = todayChallenge({
      date: new Date('2026-01-15T12:00:00Z'),
      userId: 1,
      dictionary: frDictionary,
      stories: [narrowed],
      wordProgress: [],
      language: 'fr',
    });
    const cloze = challenge.questions.find((question) => question.type === 'cloze');
    expect(cloze).toBeDefined();
    const correct = cloze!.options.find((option) => option.id === cloze!.correctOptionId)!;
    expect(correct.label).toBe('habite');
    const distractor = cloze!.options.find((option) => option.id !== cloze!.correctOptionId)!;
    const distractorEntry = frDictionary.find((entry) => String(entry.id) === distractor.id)!;
    expect(distractor.label).toBe(distractorEntry.simplified);
  });
});

describe('French script display and reading aid', () => {
  it('never converts French text and disables the reading aid', () => {
    const etre = frDictionary.find((entry) => entry.id === 31)!;
    expect(entryDisplay(etre, 'traditional', 'fr')).toBe('être');
    expect(tokenDisplay({ surface: 'suis' }, etre, 'traditional', 'fr')).toBe('suis');
    expect(
      sentenceDisplay(
        {
          zhText: "Je suis une enfant.",
          tokens: [
            { surface: 'suis', dictionaryEntryId: 31, charStart: 3, charEnd: 7 },
          ],
        },
        frDictionary,
        'traditional',
        'fr',
      ),
    ).toBe("Je suis une enfant.");
    expect(toneOf('être', 'fr')).toBeNull();
    expect(toneClass(2, 'fr')).toBeNull();
    expect(showReading('full', 'new', 'être', 'fr')).toBe(false);
    expect(showReading('smart', 'new', 'être', 'fr')).toBe(false);
    expect(showReading('full', 'new', 'úna', 'es')).toBe(true);
    expect(readingAidLabel('fr')).toBe('Reading aid');
    expect(readingAidModes('fr')).toEqual(['off', 'smart', 'full']);
  });
});

describe('French vocabulary import and custom helpers', () => {
  it('splits French input on Latin boundaries and keeps accents/ligatures', () => {
    expect(parseImportTokens('Bonjour, école\nmaison; élève  sœur', 'fr')).toEqual([
      'Bonjour',
      'école',
      'maison',
      'élève',
      'sœur',
    ]);
    expect(parseImportTokens("l'école, peut-être", 'fr')).toEqual([
      'l',
      'école',
      'peut',
      'être',
    ]);
    expect(parseImportTokens('Ecole, école, ÉCOLE', 'fr')).toEqual([
      'Ecole',
      'école',
      'ÉCOLE',
    ]);
  });

  it('validates French tokens as Latin letters plus combining marks', () => {
    for (const token of [
      'bonjour',
      'école',
      'garçon',
      'sœur',
      'Noël',
      'aigüe',
      'e\u0301cole',
      'a'.repeat(16),
    ]) {
      expect(isValidImportToken(token, 'fr'), token).toBe(true);
    }
    for (const token of [
      '',
      '123',
      'bonjour monde',
      'peut-être',
      "l'école",
      'дом',
      '苹果',
      '\u0301',
      'a'.repeat(17),
    ]) {
      expect(isValidImportToken(token, 'fr'), token).toBe(false);
    }
    const custom = makeCustomDictionaryEntry('bonjour', 10_000_001, 'fr');
    expect(custom.simplified).toBe('bonjour');
    expect(custom.traditional).toBeNull();
  });

  it('exposes French fallback custom options and default voice', () => {
    expect(defaultVoiceForLanguage('fr')).toBe('fr-FR-DeniseNeural');
    const options = fallbackCustomOptions('fr');
    expect(options.voices.map((v) => v.id)).toEqual([
      'fr-FR-DeniseNeural',
      'fr-FR-EloiseNeural',
      'fr-FR-HenriNeural',
    ]);
    expect(options.voices[0].id).toBe('fr-FR-DeniseNeural');
  });

  it('normalizes French word-list validation hints', () => {
    const normalized = normalizeWordListValidation({
      recognized: ['bonjour', 'école'],
      unrecognized: ['xyz'],
      hsk_level_hint: {
        suggested: 2,
        suggested_level: 2,
        selected_level: 1,
        above_words: ['école'],
        above_count: 1,
        words: [
          { word: 'bonjour', level: 1 },
          { word: 'école', level: 2 },
        ],
      },
    });
    expect(normalized.recognized).toEqual(['bonjour', 'école']);
    expect(normalized.unrecognized).toEqual(['xyz']);
    expect(normalized.hskLevelHint.suggested_level).toBe(2);
    expect(computeHskHint(normalized, 1)).toEqual({
      selectedLevel: 1,
      suggestedLevel: 2,
      aboveWords: ['école'],
    });
  });
});

describe('French feedback and flashcards copy', () => {
  it('reports French as the study language', () => {
    expect(
      feedbackBody({ kind: 'feedback', message: "J'aime beaucoup.", language: 'fr' }),
    ).toBe("Type: Feedback\nStudy language: French\n\nJ'aime beaucoup.");
  });

  it('uses CEFR labels and French mode copy in flashcards', () => {
    expect(normalizeLevel('B2', 'fr')).toBe(4);
    expect(normalizeLevel('C1', 'fr')).toBe(5);
    expect(normalizeLevel('6', 'fr')).toBe(6);
    expect(normalizeLevel('7', 'fr')).toBeNull();
    expect(normalizeLevel('A1', 'zh')).toBeNull();

    expect(emptyStateTitle('all', null, 1, false, 'fr')).toBe('No A1 words due');
    expect(emptyStateTitle('Food', false, 6, false, 'fr')).toBe('No C2 words due in Food');
    expect(levelOptions({ all: 3, levels: { 1: 1, 2: 1, 9: 1 } }, null, 'fr')).toEqual([1, 2]);

    const frModes = modeOptions('fr');
    expect(frModes[0].description).toBe('Show the French text');
    expect(frModes[1].description).toBe('Play the audio and hide the text until reveal');
    expect(frModes[2].description).toBe('Show the text and play the audio');

    const now = new Date('2026-01-15T12:00:00Z');
    const past = new Date('2026-01-14T12:00:00Z');
    const makeEntry = (id: number, level: number): DictionaryEntry => ({
      id,
      simplified: `mot${id}`,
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
    const session = buildFlashcardSession(rows, { level: 'B1' }, { now, randomSeed: 7, language: 'fr' });
    expect(session.selectedLevel).toBe(3);
    expect(session.queue.map((row) => row.dictionaryEntryId)).toEqual([1]);
    expect(buildSessionParams(session).level).toBe('3');
  });
});

describe('French catalog, dictionary and forms', () => {
  it('builds catalog index for French with levels 1..6', () => {
    const index = buildCatalogIndex(frCatalog, 'fr');
    expect(index.language).toBe('fr');
    expect(index.officialStories).toHaveLength(19);
    expect(index.levels).toEqual([1, 2, 3, 4, 5, 6]);
    expect(index.storyBySlug.get('fr1-1')?.titleZh).toBe('Ma famille');
    expect(index.sentenceStory.get(101001)?.sentence.zhText).toBe(
      "J'habite dans une petite maison avec ma famille.",
    );
    const dictIndex = buildDictionaryIndex(frDictionary, 'fr');
    expect(dictIndex.language).toBe('fr');
    expect(dictIndex.entries).toHaveLength(520);
  });

  it('normalizes French form keys by trim/lowercase/NFC while preserving accents', () => {
    expect(normalizeFormKey(' École ', 'fr')).toBe('école');
    expect(normalizeFormKey('e\u0301cole', 'fr')).toBe('école');
    expect(normalizeFormKey('cote', 'fr')).not.toBe(normalizeFormKey('côte', 'fr'));

    const built = buildFormsIndex(frForms, 'fr');
    expect(built.language).toBe('fr');
    expect(built.forms.size).toBe(4676);
    expect(built.lookup('habite')).toBe(169);
    expect(built.lookup(' HABITE ')).toBe(169);
    expect(built.lookup('suis')).toBe(31);
    expect(built.lookup('été')).toBe(31);
    expect(built.lookup('no-existe')).toBeNull();

    const accents = buildFormsIndex({ école: 1, ecole: 2 }, 'fr');
    expect(accents.lookup('école')).toBe(1);
    expect(accents.lookup('ecole')).toBe(2);
  });

  it('loads fr catalog/dictionary/forms from config-driven paths and caches them', async () => {
    const requested: string[] = [];
    const originalFetch = globalThis.fetch;
    let catalogFetches = 0;
    globalThis.fetch = (async (input: any) => {
      const url = typeof input === 'string' ? input : input?.url || String(input);
      requested.push(url);
      if (url === '/content/fr/catalog.json') catalogFetches += 1;
      const body =
        url === '/content/fr/catalog.json'
          ? frCatalog
          : url === '/content/fr/dictionary.json'
            ? frDictionaryFile
            : url === '/content/fr/forms.json'
              ? { schemaVersion: 1, language: 'fr', forms: { habite: 169, école: 83 } }
              : null;
      if (body === null) return new Response('not found', { status: 404 });
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as any;
    try {
      __resetCatalogForTests();
      const catalog = await loadCatalogJson('fr');
      const again = await loadCatalogJson('fr');
      expect(catalog.language).toBe('fr');
      expect(again).toBe(catalog);
      expect(catalogFetches).toBe(1);
      expect(requested).toContain('/content/fr/catalog.json');

      const entries = await loadDictionaryJson('fr');
      expect(entries).toHaveLength(520);
      expect(requested).toContain('/content/fr/dictionary.json');

      const forms = await loadFormsIndex('fr');
      expect(forms.language).toBe('fr');
      expect(forms.lookup(' HABITE ')).toBe(169);
      expect(forms.lookup('école')).toBe(83);
      expect(requested).toContain('/content/fr/forms.json');
    } finally {
      globalThis.fetch = originalFetch;
      __resetCatalogForTests();
    }
  });
});

describe('French reader helpers and speech', () => {
  it('segments French apostrophes, accents and punctuation with correct offsets', () => {
    const story = frCatalog.stories[0];
    const sentence = story.chapters[0].sentences.find((s) => s.id === 101001)!;
    const segments = buildSegments(sentence.zhText, sentence.tokens);
    expect(segments.map((s) => (s.type === 'token' ? s.surface : s.text)).join('')).toBe(
      sentence.zhText,
    );
    const tokens = segments.filter((s) => s.type === 'token') as Array<{
      type: 'token';
      surface: string;
    }>;
    expect(tokens.map((s) => s.surface)).toEqual([
      'J',
      'habite',
      'dans',
      'une',
      'petite',
      'maison',
      'avec',
      'ma',
      'famille',
    ]);
    const apostropheGap = segments.find((s) => s.type === 'text' && s.text.includes("'"));
    expect(apostropheGap).toBeDefined();
  });

  it('attaches French closing punctuation and leaves opening guillemets as gaps', () => {
    const token = { type: 'token' as const, token: { id: 1 }, surface: 'Bonjour' };
    const question = { type: 'text' as const, text: ' !' };
    expect(groupSegments([token, question])).toEqual([[token, question]]);
    const guillemet = { type: 'text' as const, text: '»' };
    expect(groupSegments([token, guillemet])).toEqual([[token, guillemet]]);
    const opening = { type: 'text' as const, text: '«' };
    expect(groupSegments([opening, token])).toEqual([[opening], [token]]);
  });

  it('computes no tone for French reader tokens and pause points for sentences', () => {
    const story = frCatalog.stories[0];
    const data = buildChapterData(
      story.chapters[0],
      0,
      buildDictionaryIndex(frDictionary, 'fr'),
      'fr',
    );
    const habite = data.sentences
      .flatMap((sentence) => sentence.tokens)
      .find((token) => token.surface === 'habite');
    expect(habite?.pinyin).toBe('habite');
    expect(habite?.tone).toBeNull();

    const sentence = frCatalog.stories[1].chapters[0].sentences.find((s) => s.id === 201002)!;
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
      'fr',
    );
    expect(points).toHaveLength(1);
    expect(points[0]).toBeGreaterThan(sentence.audioStartMs);
    expect(points[0]).toBeLessThanOrEqual(sentence.audioEndMs);
  });

  it('selects French voices by the configured locale prefix', () => {
    const utterances: any[] = [];
    class FakeUtterance {
      lang = '';
      rate = 1;
      voice: any = null;
      constructor(public text: string) {}
    }
    const voices = [
      { name: 'zh-CN-XiaoxiaoNeural', lang: 'zh-CN' },
      { name: 'Generic French voice', lang: 'fr-FR' },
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
      speakText('Bonjour', 'fr');
      expect(utterances[0].text).toBe('Bonjour');
      expect(utterances[0].lang).toBe('fr-FR');
      expect(utterances[0].voice).toBe(voices[1]);
    } finally {
      if (originalSynth === undefined) delete win.speechSynthesis;
      else win.speechSynthesis = originalSynth;
      if (originalUtterance === undefined) delete win.SpeechSynthesisUtterance;
      else win.SpeechSynthesisUtterance = originalUtterance;
    }
  });
});
