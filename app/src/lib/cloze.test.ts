import { describe, expect, it } from 'vitest';
import { testDictionary, testStories } from '../test/fixtures';
import {
  buildClozeRounds,
  buildClozeSessionParams,
  clozeIsLast,
  clozeLevels,
  clozeProgressPercent,
  clozeQuestionNumber,
  encodeClozeAnswers,
  evaluateClozeSession,
  generateClozeOptions,
  parseClozeAnswers,
  parseClozeLevel,
  parseClozeParams,
  summarizeCloze,
} from './cloze';

describe('buildClozeRounds', () => {
  it('builds deterministic rounds from published official stories with dictionary targets', () => {
    const a = buildClozeRounds({
      stories: testStories,
      entries: testDictionary,
      level: 1,
      seed: 42,
      limit: 10,
    });
    const b = buildClozeRounds({
      stories: testStories,
      entries: testDictionary,
      level: 1,
      seed: 42,
      limit: 10,
    });
    expect(a.length).toBeGreaterThan(0);
    expect(a.map((r) => r.questionKey)).toEqual(b.map((r) => r.questionKey));
    expect(a.map((r) => r.blank.options.map((o) => o.id))).toEqual(
      b.map((r) => r.blank.options.map((o) => o.id)),
    );
    for (const round of a) {
      expect(round.story.status).toBe('published');
      expect(round.story.hskLevel).toBe(1);
      expect(round.blank.options.length).toBeGreaterThanOrEqual(3);
      expect(round.blank.options.length).toBeLessThanOrEqual(4);
      const surfaces = round.blank.options.map((o) => o.simplified);
      expect(new Set(surfaces).size).toBe(surfaces.length);
      expect(surfaces).toContain(round.blank.entry.simplified);
      expect(round.sentence.tokens.some((t) => t.surface === round.blank.entry.simplified)).toBe(true);
    }
  });

  it('filters by HSK level and skips custom/unpublished stories', () => {
    const rounds = buildClozeRounds({
      stories: testStories,
      entries: testDictionary,
      level: 2,
      seed: 7,
      limit: 10,
    });
    expect(rounds.length).toBeGreaterThan(0);
    expect(rounds.every((r) => r.story.hskLevel === 2)).toBe(true);

    const custom = {
      ...testStories[0],
      id: 999,
      source: 'custom',
    };
    expect(
      buildClozeRounds({
        stories: [custom],
        entries: testDictionary,
        level: 1,
        seed: 7,
      }),
    ).toEqual([]);
  });

  it('supports my saved words source and returns empty when none are saved', () => {
    const saved = testDictionary.find((e) => e.simplified === '学习')!;
    expect(
      buildClozeRounds({
        stories: testStories,
        entries: testDictionary,
        level: 1,
        seed: 5,
        source: 'my',
        savedEntryIds: [],
      }),
    ).toEqual([]);
    const rounds = buildClozeRounds({
      stories: testStories,
      entries: testDictionary,
      level: 1,
      seed: 5,
      source: 'my',
      savedEntryIds: [saved.id],
    });
    expect(rounds.length).toBeGreaterThan(0);
    expect(rounds.every((r) => r.blank.entry.id === saved.id)).toBe(true);
  });
});

describe('generateClozeOptions', () => {
  it('prefers same HSK level and similar POS/length distractors without duplicate surfaces', () => {
    const correct = testDictionary.find((e) => e.simplified === '学习')!;
    const result = generateClozeOptions(correct, testDictionary, 99, 4);
    expect(result.options).toHaveLength(4);
    expect(result.options.map((o) => o.id)).toContain(correct.id);
    expect(new Set(result.options.map((o) => o.simplified)).size).toBe(4);
    // Fixture dictionary is all HSK 1 except a few HSK 2 entries; same-level
    // entries should win over HSK 2 when there are enough.
    const distractors = result.options.filter((o) => o.id !== correct.id);
    expect(distractors.some((o) => o.hskLevel === 1)).toBe(true);
  });
});

describe('session + URL helpers', () => {
  const rounds = buildClozeRounds({
    stories: testStories,
    entries: testDictionary,
    level: 1,
    seed: 11,
    limit: 5,
  });

  it('encodes/decodes answers and trims trailing blanks', () => {
    expect(encodeClozeAnswers([3, null, 5, null])).toBe('3,,5');
    expect(parseClozeAnswers('3,,5')).toEqual([3, null, 5]);
    expect(encodeClozeAnswers([null, null])).toBeNull();
    expect(parseClozeAnswers('bad,4')).toEqual([null, 4]);
  });

  it('evaluates answered state, score, progress and summary', () => {
    const first = rounds[0];
    const second = rounds[1];
    const wrong = second.blank.options.find((o) => o.id !== second.blank.entry.id)!;
    const answers = [first.blank.entry.id, wrong.id];
    const state = evaluateClozeSession(rounds, encodeClozeAnswers(answers), 1);
    expect(state.answered).toBe(true);
    expect(state.correct).toBe(false);
    expect(state.answeredCount).toBe(2);
    expect(state.correctCount).toBe(1);
    expect(state.score).toBe(Math.round((1 / rounds.length) * 100));
    const summary = summarizeCloze(rounds, encodeClozeAnswers(answers));
    expect(summary.total).toBe(rounds.length);
    expect(summary.answered).toBe(2);
    expect(summary.correct).toBe(1);
    expect(summary.missed.map((e) => e.id)).toEqual([second.blank.entry.id]);
  });

  it('rejects answers that are not one of the round options', () => {
    const state = evaluateClozeSession(rounds, '999999', 0);
    expect(state.answered).toBe(false);
    expect(state.answeredCount).toBe(0);
  });

  it('parses and builds URL params safely, canonicalizing invalid input to setup', () => {
    expect(parseClozeLevel('3')).toBe(3);
    expect(parseClozeLevel('10')).toBeNull();
    expect(parseClozeParams(new URLSearchParams('level=2&seed=7&q=1&answers=4,5'))).toEqual({
      kind: 'session',
      level: 2,
      seed: 7,
      q: 1,
      source: 'stories',
      answers: [4, 5],
    });
    expect(parseClozeParams({ level: '2', seed: '7', source: 'my' })).toMatchObject({
      kind: 'session',
      level: 2,
      source: 'my',
      q: 0,
    });
    expect(parseClozeParams({ level: '99', seed: '7' })).toEqual({ kind: 'setup' });
    expect(parseClozeParams({ level: '2', seed: 'nope' })).toEqual({ kind: 'setup' });
    expect(parseClozeParams({})).toEqual({ kind: 'setup' });
    expect(
      buildClozeSessionParams({
        level: 2,
        seed: 7,
        q: 1,
        answers: [4, null],
        source: 'my',
      }),
    ).toEqual({ level: '2', seed: '7', q: '1', answers: '4', source: 'my' });
  });

  it('computes progress/question helpers', () => {
    expect(clozeQuestionNumber(0, false)).toBe(1);
    expect(clozeQuestionNumber(1, true)).toBe(1);
    expect(clozeQuestionNumber(1, false)).toBe(2);
    expect(clozeProgressPercent(2, 5)).toBe(40);
    expect(clozeProgressPercent(0, 0)).toBe(0);
    expect(clozeIsLast(4, 5)).toBe(true);
    expect(clozeIsLast(3, 5)).toBe(false);
  });
});

describe('Spanish cloze', () => {
  const spanishEntries = [
    {
      id: 7,
      simplified: 'ser',
      traditional: null,
      pinyin: 'ser',
      definitions: ['to be'],
      hskLevel: 1,
      pos: 'verb',
      frequencyRank: 7,
      audioKey: null,
    },
    {
      id: 9,
      simplified: 'uno',
      traditional: null,
      pinyin: 'uno',
      definitions: ['one'],
      hskLevel: 1,
      pos: 'article',
      frequencyRank: 9,
      audioKey: null,
    },
    {
      id: 107,
      simplified: 'mujer',
      traditional: null,
      pinyin: 'mujer',
      definitions: ['woman'],
      hskLevel: 1,
      pos: 'noun',
      frequencyRank: 107,
      audioKey: null,
    },
  ];

  it('uses CEFR levels 1..6 for Spanish', () => {
    expect(clozeLevels('es')).toEqual([1, 2, 3, 4, 5, 6]);
    expect(parseClozeLevel('B2', 'es')).toBe(4);
    expect(parseClozeLevel('7', 'es')).toBeNull();
    expect(parseClozeLevel('9')).toBe(9);
  });

  it('accepts Spanish tokens whose inflected surface maps to a lemma entry id', () => {
    const story = {
      id: 1,
      slug: 'es-cloze',
      titleZh: 'Soy',
      titleEn: 'Soy',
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
              id: 1,
              position: 0,
              zhText: 'Soy una mujer.',
              pinyin: 'Soy úna mujér.',
              enText: 'I am a woman.',
              speaker: 'narrator',
              audioKey: null,
              englishAudioKey: null,
              audioStartMs: 0,
              audioEndMs: 0,
              tokens: [
                { position: 0, surface: 'Soy', pinyin: 'soy', hskLevel: 1, charStart: 0, charEnd: 3, startMs: 0, endMs: 1, dictionaryEntryId: 7 },
                { position: 1, surface: 'una', pinyin: 'úna', hskLevel: 1, charStart: 4, charEnd: 7, startMs: 1, endMs: 2, dictionaryEntryId: 9 },
                { position: 2, surface: 'mujer', pinyin: 'mujér', hskLevel: 1, charStart: 8, charEnd: 13, startMs: 2, endMs: 3, dictionaryEntryId: 107 },
              ],
            },
          ],
        },
      ],
    };
    const rounds = buildClozeRounds({
      stories: [story] as any,
      entries: spanishEntries as any,
      level: 1,
      seed: 3,
      limit: 10,
      language: 'es',
    });
    expect(rounds).toHaveLength(1);
    expect([7, 9, 107]).toContain(rounds[0].blank.entry.id);
    const token = rounds[0].sentence.tokens.find(
      (t) => t.dictionaryEntryId === rounds[0].blank.entry.id,
    );
    expect(token).toBeDefined();
    expect(rounds[0].blank.charStart).toBe(token!.charStart);
    expect(rounds[0].blank.charEnd).toBe(token!.charEnd);

    const saved = buildClozeRounds({
      stories: [story] as any,
      entries: spanishEntries as any,
      level: 1,
      seed: 3,
      source: 'my',
      savedEntryIds: [7],
      language: 'es',
    });
    expect(saved).toHaveLength(1);
    expect(saved[0].blank.entry.simplified).toBe('ser');
  });
});
