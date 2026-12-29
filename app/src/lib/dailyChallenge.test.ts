import { describe, expect, it } from 'vitest';
import { testDictionary } from '../test/fixtures';
import { testStories } from '../test/fixtures';
import {
  applyDailyCompletion,
  canonicalDailyQuestionIndex,
  dailyChallengeEligibleForStreak,
  dailyRecordKey,
  dailySeed,
  emptyDailyChallengeStore,
  encodeDailyAnswers,
  evaluateDailySession,
  getDailyRecord,
  isDailyChallengeComplete,
  normalizeDailyChallengeStore,
  parseDailyAnswers,
  parseDailyQuestionIndex,
  todayChallenge,
} from './dailyChallenge';

const baseOpts = {
  dictionary: testDictionary,
  stories: testStories,
  userId: 7,
};

describe('todayChallenge determinism + mix', () => {
  it('is deterministic for date + user and changes across date/user', () => {
    const date = new Date(2026, 2, 14, 10, 0, 0);
    const a = todayChallenge({ ...baseOpts, date });
    const b = todayChallenge({ ...baseOpts, date });
    expect(a.dateKey).toBe('2026-03-14');
    expect(a.questions.map((q) => q.key)).toEqual(b.questions.map((q) => q.key));
    expect(a.questions.map((q) => q.options.map((o) => o.label))).toEqual(
      b.questions.map((q) => q.options.map((o) => o.label)),
    );

    const otherDay = todayChallenge({ ...baseOpts, date: new Date(2026, 2, 15, 10, 0, 0) });
    expect(otherDay.dateKey).toBe('2026-03-15');
    expect(otherDay.questions.map((q) => q.key)).not.toEqual(a.questions.map((q) => q.key));

    const otherUser = todayChallenge({ ...baseOpts, date, userId: 8 });
    expect(otherUser.seed).not.toBe(a.seed);
    expect(otherUser.questions.map((q) => q.key)).not.toEqual(a.questions.map((q) => q.key));
  });

  it('uses device-local date across timezone boundaries and day rollover', () => {
    const instant = new Date('2026-01-02T05:30:00.000Z');
    const la = todayChallenge({ ...baseOpts, date: instant, timeZone: 'America/Los_Angeles' });
    const kiri = todayChallenge({ ...baseOpts, date: instant, timeZone: 'Pacific/Kiritimati' });
    expect(la.dateKey).toBe('2026-01-01');
    expect(kiri.dateKey).toBe('2026-01-02');
    expect(la.seed).not.toBe(kiri.seed);
    // Rollover after local midnight yields a new plan.
    const nextDay = todayChallenge({
      ...baseOpts,
      date: new Date('2026-01-02T08:01:00.000Z'),
      timeZone: 'America/Los_Angeles',
    });
    expect(nextDay.dateKey).toBe('2026-01-02');
  });

  it('builds 8–10 questions mixing cloze, meaning, tone and listening', () => {
    const challenge = todayChallenge({ ...baseOpts, date: new Date(2026, 0, 5) });
    expect(challenge.questions.length).toBeGreaterThanOrEqual(8);
    expect(challenge.questions.length).toBeLessThanOrEqual(10);
    const types = new Set(challenge.questions.map((q) => q.type));
    expect(types).toEqual(new Set(['cloze', 'meaning', 'tone', 'listening']));
    for (const question of challenge.questions) {
      expect(question.options.length).toBeGreaterThanOrEqual(2);
      expect(question.options.length).toBeLessThanOrEqual(4);
      const labels = question.options.map((o) => o.label);
      expect(new Set(labels).size).toBe(labels.length);
      expect(labels.length).toBeGreaterThan(0);
      expect(question.options.some((o) => o.id === question.correctOptionId)).toBe(true);
      expect(challenge.questionKeys).toContain(question.key);
      if (question.type === 'listening') {
        expect(question.audioKey).toBeTruthy();
        expect(question.entry?.audioKey).toBeTruthy();
      }
      if (question.type === 'cloze') {
        expect(question.cloze).toBeDefined();
        expect(question.cloze!.blank.options.map((o) => String(o.id))).toContain(
          question.correctOptionId,
        );
      }
    }
  });

  it('prioritizes saved/due vocabulary and still works with no saved words', () => {
    const dueEntry = testDictionary.find((e) => e.simplified === '学习')!;
    const withSaved = todayChallenge({
      ...baseOpts,
      date: new Date(2026, 0, 6),
      wordProgress: {
        [String(dueEntry.id)]: {
          dictionaryEntryId: dueEntry.id,
          status: 'learning',
          dueAt: new Date(2025, 0, 1).toISOString(),
        },
      },
    });
    expect(withSaved.questions.some((q) => q.entryId === dueEntry.id)).toBe(true);

    const empty = todayChallenge({ ...baseOpts, date: new Date(2026, 0, 6), wordProgress: {} });
    expect(empty.questions.length).toBeGreaterThanOrEqual(8);
  });
});

describe('completion persistence model', () => {
  it('applies completion once per user+date and ignores duplicate completions', () => {
    const empty = emptyDailyChallengeStore();
    const first = applyDailyCompletion(empty, {
      userId: 7,
      dateKey: '2026-03-14',
      score: 75,
      correct: 6,
      answeredCount: 8,
      questionKeys: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'],
      completedAt: '2026-03-14T12:00:00.000Z',
    });
    expect(first.newlyCompleted).toBe(true);
    expect(first.record.completed).toBe(true);
    expect(first.record.score).toBe(75);
    expect(getDailyRecord(first.store, 7, '2026-03-14')?.answeredCount).toBe(8);
    expect(isDailyChallengeComplete(first.store, 7, '2026-03-14')).toBe(true);
    expect(dailyChallengeEligibleForStreak(first.store, 7, '2026-03-14')).toBe(true);
    expect(isDailyChallengeComplete(first.store, 8, '2026-03-14')).toBe(false);
    expect(isDailyChallengeComplete(first.store, 7, '2026-03-15')).toBe(false);

    const second = applyDailyCompletion(first.store, {
      userId: 7,
      dateKey: '2026-03-14',
      score: 100,
      correct: 8,
      answeredCount: 8,
      questionKeys: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'],
      completedAt: '2026-03-14T13:00:00.000Z',
    });
    expect(second.newlyCompleted).toBe(false);
    expect(second.store).toBe(first.store);
    expect(second.record.score).toBe(75);
  });

  it('normalizes malformed stored records safely', () => {
    expect(normalizeDailyChallengeStore(null)).toEqual(emptyDailyChallengeStore());
    const normalized = normalizeDailyChallengeStore({
      records: {
        [dailyRecordKey(7, '2026-03-14')]: {
          completed: true,
          score: 250,
          correct: -2,
          answeredCount: 4.9,
          questionKeys: ['x', 3],
          completedAt: '2026-03-14T12:00:00.000Z',
        },
        bad: { completed: 'yes' },
      },
    });
    expect(normalized.records[dailyRecordKey(7, '2026-03-14')]).toEqual({
      completed: true,
      score: 100,
      correct: 0,
      answeredCount: 4,
      questionKeys: ['x'],
      completedAt: '2026-03-14T12:00:00.000Z',
    });
    expect(normalized.records.bad).toBeUndefined();
  });

  it('records user/date scoped completion with deterministic seed helper', () => {
    expect(dailySeed('2026-03-14', 7)).toBe(dailySeed('2026-03-14', 7));
    expect(dailyRecordKey(7, '2026-03-14')).not.toBe(dailyRecordKey(8, '2026-03-14'));
  });
});

describe('session evaluation + answers encoding', () => {
  it('scores answers, tracks answered/correct/remaining, and rejects invalid options', () => {
    const challenge = todayChallenge({ ...baseOpts, date: new Date(2026, 0, 5) });
    const [q1, q2] = challenge.questions;
    const wrong = q2.options.find((o) => o.id !== q2.correctOptionId)!;
    const answers = [Number(q1.correctOptionId), Number(wrong.id)];
    const evaluation = evaluateDailySession(challenge, encodeDailyAnswers(answers), 1);
    expect(evaluation.answered).toBe(true);
    expect(evaluation.correct).toBe(false);
    expect(evaluation.answeredCount).toBe(2);
    expect(evaluation.correctCount).toBe(1);
    expect(evaluation.remaining).toBe(challenge.questions.length - 2);
    expect(evaluation.score).toBe(Math.round((1 / challenge.questions.length) * 100));

    const invalid = evaluateDailySession(challenge, '999999', 0);
    expect(invalid.answered).toBe(false);
    expect(invalid.answeredCount).toBe(0);
  });

  it('encodes/decodes answers and question index safely', () => {
    expect(encodeDailyAnswers([5, null, 9, null])).toBe('5,,9');
    expect(parseDailyAnswers('5,,9')).toEqual([5, null, 9]);
    expect(encodeDailyAnswers([null])).toBeNull();
    expect(parseDailyQuestionIndex('2')).toBe(2);
    expect(parseDailyQuestionIndex('nope')).toBe(0);
    expect(parseDailyQuestionIndex('-1')).toBe(0);
  });

  it('canonicalizes stale/invalid question indices without dead-ending incomplete sessions', () => {
    const challenge = todayChallenge({ ...baseOpts, date: new Date(2026, 0, 5) });
    const total = challenge.questions.length;
    const first = challenge.questions[0];
    const second = challenge.questions[1];

    // q=total and q=999 with nothing answered recover to the first unanswered.
    expect(canonicalDailyQuestionIndex(challenge, undefined, total)).toBe(0);
    expect(canonicalDailyQuestionIndex(challenge, undefined, 999)).toBe(0);
    // First answered, second missing -> recover to the second question.
    const answersWithGap = encodeDailyAnswers([Number(first.correctOptionId)]);
    expect(canonicalDailyQuestionIndex(challenge, answersWithGap, total)).toBe(1);
    expect(canonicalDailyQuestionIndex(challenge, answersWithGap, 999)).toBe(1);
    // Normal in-range indices are preserved.
    expect(canonicalDailyQuestionIndex(challenge, answersWithGap, 1)).toBe(1);
    // Only a fully valid answer set may canonicalize to completion (total).
    const allAnswers = challenge.questions.map((q) => Number(q.correctOptionId));
    expect(canonicalDailyQuestionIndex(challenge, encodeDailyAnswers(allAnswers), total)).toBe(
      total,
    );
    expect(
      canonicalDailyQuestionIndex(
        challenge,
        encodeDailyAnswers([null, Number(second.correctOptionId)]),
        total,
      ),
    ).toBe(0);
  });
});
