import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { StreakGoalCard } from './StreakGoalCard';
import { computeActivityAnalytics, computeGoalProgress, computeStreak } from '../../lib/activity';

function renderCard(opts: {
  days: string[];
  todayKey: string;
  reviews?: number;
  minutesMs?: number;
}) {
  const todayKey = opts.todayKey;
  const events = [
    ...opts.days
      .filter((date) => date !== todayKey)
      .map((date) => ({
        occurredAt: `${date}T12:00:00.000Z`,
        localDate: date,
        tzOffsetMin: 0,
        type: 'word_reviewed' as const,
        count: 1,
      })),
    ...(opts.reviews || opts.minutesMs
      ? [
          {
            occurredAt: `${todayKey}T12:00:00.000Z`,
            localDate: todayKey,
            tzOffsetMin: 0,
            type: 'word_reviewed' as const,
            count: opts.reviews ?? 0,
            durationMs: opts.minutesMs,
          },
        ]
      : []),
  ];
  const activeDays = Array.from(new Set(events.map((event) => event.localDate)));
  const streak = computeStreak(activeDays, todayKey, { graceDays: 1 });
  const goal = computeGoalProgress(events, todayKey, {
    dailyGoalReviews: 5,
    dailyGoalMinutes: 10,
  });
  const days = computeActivityAnalytics(events, { todayKey, rangeDays: 7 }).days;
  return render(
    <MemoryRouter>
      <StreakGoalCard streak={streak} goal={goal} days={days} todayKey={todayKey} />
    </MemoryRouter>,
  );
}

afterEach(cleanup);

describe('StreakGoalCard', () => {
  it('renders an empty 0-streak state with the 7-day strip', () => {
    renderCard({ days: [], todayKey: '2026-01-10' });
    expect(document.getElementById('streak-card')).toBeInTheDocument();
    expect(document.getElementById('streak-count')).toHaveTextContent('0');
    expect(document.getElementById('daily-goal-progress')).toHaveTextContent('0 / 5 reviews');
    expect(document.getElementById('streak-card')?.getAttribute('href')).toBe('/progress');
    const cells = document.querySelectorAll('#streak-week-strip [data-date]');
    expect(cells).toHaveLength(7);
    expect(cells[6]).toHaveAttribute('data-date', '2026-01-10');
    expect(Array.from(cells).every((cell) => cell.getAttribute('data-active') === 'false')).toBe(
      true,
    );
  });

  it('shows an active-today streak and goal complete', () => {
    renderCard({
      days: ['2026-01-08', '2026-01-09', '2026-01-10'],
      todayKey: '2026-01-10',
      reviews: 5,
      minutesMs: 10 * 60_000,
    });
    expect(document.getElementById('streak-count')).toHaveTextContent('3');
    expect(document.getElementById('streak-today-active')).toBeInTheDocument();
    expect(document.getElementById('daily-goal-progress')).toHaveTextContent('5 / 5 reviews');
    expect(document.getElementById('daily-goal-progress')).toHaveTextContent('10 / 10 min');
    expect(document.getElementById('daily-goal-complete')).toBeInTheDocument();
    expect(document.getElementById('daily-goal-bar')).toHaveAttribute('aria-valuenow', '100');
  });

  it('shows a grace-day streak with the grace note', () => {
    // Active Jan 7-8, missed Jan 9 (grace), today Jan 10 still pending.
    renderCard({
      days: ['2026-01-07', '2026-01-08'],
      todayKey: '2026-01-10',
    });
    expect(document.getElementById('streak-count')).toHaveTextContent('2');
    expect(document.getElementById('streak-grace-note')).toHaveTextContent('Grace day used');
    expect(screen.queryByText('Goal met')).not.toBeInTheDocument();
  });
});
