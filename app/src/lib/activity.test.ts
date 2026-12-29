import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RETENTION,
  addDaysToKey,
  computeActivityAnalytics,
  computeGoalProgress,
  computeStreak,
  computeStreakMilestones,
  dayKeysEndingAt,
  dayOffset,
  localDateKey,
  localDayBounds,
  makeActivityEvent,
  normalizeRetention,
  pruneActivityEvents,
  type ActivityEvent,
} from './activity';

function event(partial: Partial<ActivityEvent> & { localDate: string }): ActivityEvent {
  return {
    occurredAt: `${partial.localDate}T12:00:00.000Z`,
    tzOffsetMin: 0,
    type: 'word_reviewed',
    ...partial,
  };
}

describe('local calendar helpers', () => {
  it('uses device-local calendar days across timezone and DST boundaries', () => {
    // 2026-01-02T05:30Z is still Jan 1 in Los Angeles but already Jan 2 in Kiritimati.
    const instant = new Date('2026-01-02T05:30:00.000Z');
    expect(localDateKey(instant, 'America/Los_Angeles')).toBe('2026-01-01');
    expect(localDateKey(instant, 'Pacific/Kiritimati')).toBe('2026-01-02');
    expect(localDateKey(instant, 'UTC')).toBe('2026-01-02');

    // DST spring-forward boundary in New York (2026-03-08 02:00 local): 06:30Z is
    // 01:30 EST on Mar 8; 07:30Z is 03:30 EDT on Mar 8 (same local day).
    expect(localDateKey(new Date('2026-03-08T06:30:00.000Z'), 'America/New_York')).toBe(
      '2026-03-08',
    );
    expect(localDateKey(new Date('2026-03-08T07:30:00.000Z'), 'America/New_York')).toBe(
      '2026-03-08',
    );
  });

  it('handles year rollover in civil day arithmetic', () => {
    expect(addDaysToKey('2025-12-31', 1)).toBe('2026-01-01');
    expect(addDaysToKey('2026-01-01', -1)).toBe('2025-12-31');
    expect(dayOffset('2025-12-31', '2026-01-02')).toBe(2);
    expect(dayKeysEndingAt('2026-01-02', 3)).toEqual(['2025-12-31', '2026-01-01', '2026-01-02']);
  });

  it('localDayBounds returns local midnight-to-midnight bounds', () => {
    const bounds = localDayBounds(new Date(2026, 0, 15, 13, 45));
    expect(bounds.key).toBe('2026-01-15');
    expect(bounds.start.getHours()).toBe(0);
    expect(bounds.start.getDate()).toBe(15);
    expect(bounds.end.getDate()).toBe(16);
    expect(bounds.end.getHours()).toBe(0);
    expect(bounds.end.getTime()).toBeGreaterThan(bounds.start.getTime());
  });

  it('makeActivityEvent stamps local date and timezone offset', () => {
    const now = new Date('2026-05-01T23:30:00.000Z');
    const made = makeActivityEvent({ type: 'word_reviewed' }, now, 'Pacific/Kiritimati');
    expect(made.localDate).toBe('2026-05-02');
    expect(made.occurredAt).toBe(now.toISOString());
    expect(typeof made.tzOffsetMin).toBe('number');
  });

  it('never uses UTC slice for local day keys (late-night local date)', () => {
    const now = new Date('2026-05-02T06:30:00.000Z');
    // In UTC-7 this is 23:30 on May 1.
    expect(localDateKey(now, 'America/Phoenix')).toBe('2026-05-01');
    const made = makeActivityEvent({ type: 'word_reviewed' }, now, 'America/Phoenix');
    expect(made.localDate).toBe('2026-05-01');
  });
});

describe('computeStreak', () => {
  const today = '2026-01-10';

  it('returns zeros for no or malformed days', () => {
    expect(computeStreak([], today).current).toBe(0);
    expect(computeStreak(['not-a-date'], today)).toMatchObject({ current: 0, longest: 0 });
  });

  it('deduplicates days and counts current streak including today', () => {
    const days = ['2026-01-08', '2026-01-09', '2026-01-09', '2026-01-10'];
    const result = computeStreak(days, today);
    expect(result.current).toBe(3);
    expect(result.longest).toBe(3);
    expect(result.activeToday).toBe(true);
    expect(result.lastActiveDate).toBe('2026-01-10');
  });

  it('keeps the current streak alive when today is still pending', () => {
    const result = computeStreak(['2026-01-08', '2026-01-09'], today);
    expect(result.current).toBe(2);
    expect(result.activeToday).toBe(false);
    expect(result.longest).toBe(2);
  });

  it('handles year rollover streaks', () => {
    const days = ['2025-12-30', '2025-12-31', '2026-01-01', '2026-01-02'];
    expect(computeStreak(days, '2026-01-02')).toMatchObject({ current: 4, longest: 4 });
  });

  it('uses grace days to bridge a single missed day but not two', () => {
    // Jan 10 today, missed Jan 9, active Jan 8 -> grace bridges it.
    const oneMiss = computeStreak(['2026-01-07', '2026-01-08', '2026-01-10'], today, {
      graceDays: 1,
    });
    expect(oneMiss.current).toBe(3);
    expect(oneMiss.graceUsed).toBe(true);
    expect(oneMiss.longest).toBe(3);

    const twoMiss = computeStreak(['2026-01-06', '2026-01-07', '2026-01-10'], today, {
      graceDays: 1,
    });
    expect(twoMiss.current).toBe(1);
    expect(twoMiss.longest).toBe(2);

    const noGrace = computeStreak(['2026-01-08', '2026-01-10'], today, { graceDays: 0 });
    expect(noGrace.current).toBe(1);
  });

  it('expires a streak once the latest active day is outside the grace window', () => {
    const result = computeStreak(['2026-01-05', '2026-01-06'], today, { graceDays: 1 });
    expect(result.current).toBe(0);
    expect(result.longest).toBe(2);
  });
});

describe('goal progress and analytics', () => {
  it('computes daily goal progress without double counting other days', () => {
    const events = [
      event({ localDate: '2026-01-10', count: 2 }),
      event({ localDate: '2026-01-10', count: 3 }),
      event({ localDate: '2026-01-10', type: 'story_read', durationMs: 600_000 }),
      event({ localDate: '2026-01-09', count: 99, durationMs: 999_000 }),
    ];
    const goal = computeGoalProgress(events, '2026-01-10', {
      dailyGoalReviews: 5,
      dailyGoalMinutes: 10,
    });
    expect(goal.reviews).toBe(5);
    expect(goal.minutes).toBe(10);
    expect(goal.reviewsComplete).toBe(true);
    expect(goal.minutesComplete).toBe(true);
    expect(goal.complete).toBe(true);
    expect(goal.percent).toBe(100);

    const partial = computeGoalProgress(events, '2026-01-09', {
      dailyGoalReviews: 100,
      dailyGoalMinutes: 10,
    });
    expect(partial.reviews).toBe(99);
    expect(partial.reviewsComplete).toBe(false);
    expect(partial.complete).toBe(false);
  });

  it('aggregates 7/30-day activity by type and HSK with score averages and weak areas', () => {
    const events = [
      event({ localDate: '2026-01-10', count: 2, hskLevel: 1, type: 'word_reviewed' }),
      event({
        localDate: '2026-01-09',
        type: 'listening_graded',
        hskLevel: 2,
        score: 40,
        durationMs: 120_000,
      }),
      event({
        localDate: '2026-01-08',
        type: 'practice_assessed',
        hskLevel: 2,
        score: 60,
        durationMs: 180_000,
      }),
      event({ localDate: '2026-01-07', type: 'tone_guess', hskLevel: 1, score: 90 }),
      event({ localDate: '2026-01-07', type: 'story_completed', hskLevel: 1 }),
      event({ localDate: '2025-12-01', type: 'word_reviewed', count: 50 }), // outside window
    ];
    const seven = computeActivityAnalytics(events, { todayKey: '2026-01-10', rangeDays: 7 });
    expect(seven.rangeDays).toBe(7);
    expect(seven.days).toHaveLength(7);
    expect(seven.days[6].date).toBe('2026-01-10');
    expect(seven.totals.events).toBe(6);
    expect(seven.totals.reviews).toBe(2);
    expect(seven.totals.minutes).toBe(5);
    expect(seven.totals.activeDays).toBe(4);
    expect(seven.byType.word_reviewed).toBe(2);
    expect(seven.byType.listening_graded).toBe(1);
    expect(seven.byHsk[2].events).toBe(2);
    expect(seven.scoreAverages.listening).toBe(40);
    expect(seven.scoreAverages.practice).toBe(60);
    expect(seven.scoreAverages.toneGuess).toBe(90);
    expect(seven.storiesCompleted).toBe(1);
    expect(seven.weakAreas[0]).toEqual({ hskLevel: 2, averageScore: 50, samples: 2 });

    const thirty = computeActivityAnalytics(events, { todayKey: '2026-01-10', rangeDays: 30 });
    expect(thirty.days).toHaveLength(30);
    expect(thirty.totals.events).toBe(6);
  });

  it('supports the cloze activity type in analytics', () => {
    const events = [
      event({ localDate: '2026-01-10', type: 'cloze', hskLevel: 1, score: 100 }),
      event({ localDate: '2026-01-09', type: 'cloze', hskLevel: 1, score: 0 }),
    ];
    const analytics = computeActivityAnalytics(events, { todayKey: '2026-01-10', rangeDays: 7 });
    expect(analytics.byType.cloze).toBe(2);
    expect(analytics.totals.events).toBe(2);
    expect(analytics.byHsk[1].events).toBe(2);
  });

  it('supports the daily challenge activity type in analytics', () => {
    const events = [
      event({ localDate: '2026-01-10', type: 'daily_challenge', score: 80, count: 1 }),
    ];
    const analytics = computeActivityAnalytics(events, { todayKey: '2026-01-10', rangeDays: 7 });
    expect(analytics.byType.daily_challenge).toBe(1);
    expect(analytics.totals.events).toBe(1);
  });

  it('prunes events older than the retention window', () => {
    const kept = pruneActivityEvents(
      [
        event({ localDate: '2025-12-31' }),
        event({ localDate: '2026-01-10' }),
        event({ localDate: 'not-a-day' }),
      ],
      '2026-01-10',
      5,
    );
    expect(kept.map((e) => e.localDate)).toEqual(['2026-01-10']);
  });
});

describe('computeStreakMilestones', () => {
  it('computes earned milestones and next milestone copy from longest/current', () => {
    const none = computeStreakMilestones(0, 0);
    expect(none.earnedCount).toBe(0);
    expect(none.next).toBe(7);
    expect(none.daysToNext).toBe(7);
    expect(none.nextCopy).toContain('Next milestone: 7 days');
    expect(none.milestones.map((m) => [m.days, m.earned])).toEqual([
      [7, false],
      [30, false],
      [100, false],
    ]);

    const seven = computeStreakMilestones(7, 7);
    expect(seven.earnedCount).toBe(1);
    expect(seven.milestones[0].earned).toBe(true);
    expect(seven.next).toBe(30);
    expect(seven.daysToNext).toBe(23);

    const all = computeStreakMilestones(12, 120);
    expect(all.earnedCount).toBe(3);
    expect(all.next).toBeNull();
    expect(all.daysToNext).toBeNull();
    expect(all.nextCopy).toBe('All streak milestones earned!');
  });
});

describe('normalizeRetention', () => {
  it('fills defaults and validates time/count fields', () => {
    expect(normalizeRetention(undefined)).toEqual(DEFAULT_RETENTION);
    expect(
      normalizeRetention({
        dailyGoalReviews: 8,
        dailyGoalMinutes: 20,
        reminderEnabled: true,
        reminderTime: '07:30',
        quietHoursStart: '22:00',
        quietHoursEnd: '07:00',
        graceDays: 2,
        analyticsEnabled: false,
      }),
    ).toMatchObject({
      dailyGoalReviews: 8,
      dailyGoalMinutes: 20,
      reminderEnabled: true,
      reminderTime: '07:30',
      graceDays: 2,
      analyticsEnabled: false,
    });
    const invalid = normalizeRetention({
      dailyGoalReviews: -5,
      reminderEnabled: 'yes',
      reminderTime: '25:99',
      graceDays: 9,
    });
    expect(invalid.dailyGoalReviews).toBe(0);
    expect(invalid.reminderEnabled).toBe(false);
    expect(invalid.reminderTime).toBe(DEFAULT_RETENTION.reminderTime);
    expect(invalid.graceDays).toBe(2);
  });
});
