import { describe, expect, it } from 'vitest';
import { testDictionary, testStories } from '../test/fixtures';
import {
  buildClozeRounds,
  buildClozeSessionParams,
  clozeIsLast,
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
