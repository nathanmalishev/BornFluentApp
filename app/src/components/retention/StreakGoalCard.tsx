import { Link } from 'react-router-dom';
import { Icon } from '../Icon';
import type { DayAggregate, GoalProgress, StreakResult } from '../../lib/activity';
import { useOptionalApp } from '../../lib/store';
import { languagePath } from '../../lib/languages';

export interface StreakGoalCardProps {
  streak: StreakResult;
  goal: GoalProgress;
  days: DayAggregate[];
  todayKey: string;
}

function goalCopy(goal: GoalProgress): string {
  const parts: string[] = [];
  if (goal.reviewsGoal > 0) parts.push(`${goal.reviews} / ${goal.reviewsGoal} reviews`);
  if (goal.minutesGoal > 0) parts.push(`${goal.minutes} / ${goal.minutesGoal} min`);
  if (parts.length === 0) return 'No daily goal set';
  return parts.join(' · ');
}

export function StreakGoalCard({ streak, goal, days, todayKey }: StreakGoalCardProps) {
  const language = useOptionalApp()?.language ?? 'zh';
  const streakLabel =
    streak.current === 0
      ? 'No streak yet'
      : `${streak.current} ${streak.current === 1 ? 'day' : 'days'}`;
  return (
    <Link
      id="streak-card"
      to={languagePath(language, '/progress')}
      aria-label={`${streakLabel} streak. Today's goal: ${goalCopy(goal)}${goal.complete ? ', complete' : ''}. Open progress details.`}
      className="block rounded-3xl border border-base-300/60 bg-base-200/45 p-4 shadow-sm transition-colors hover:border-primary/35 hover:bg-base-200/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span
            className={`flex size-10 shrink-0 items-center justify-center rounded-2xl ${
              streak.current > 0
                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                : 'bg-base-300/60 text-base-content/40'
            }`}
            aria-hidden="true"
          >
            <Icon name="hero-fire" className="size-5" />
          </span>
          <div className="min-w-0">
            <p className="text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-base-content/50">
              Current streak
            </p>
            <p className="flex items-baseline gap-1.5">
              <span id="streak-count" className="text-2xl font-bold tabular-nums">
                {streak.current}
              </span>
              <span className="text-sm text-base-content/60">
                {streak.current === 1 ? 'day' : 'days'}
              </span>
              {streak.activeToday && (
                <span
                  id="streak-today-active"
                  className="ml-1 inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[0.62rem] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300"
                >
                  <Icon name="hero-check" className="size-3" />
                  Today
                </span>
              )}
            </p>
          </div>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[0.65rem] font-medium uppercase tracking-wider text-base-content/45">
            Longest
          </p>
          <p id="streak-longest" className="text-sm font-semibold tabular-nums text-base-content/75">
            {streak.longest}
          </p>
        </div>
      </div>

      <div className="mt-3.5 space-y-1.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span id="daily-goal-progress" className="font-medium text-base-content/75">
            {goalCopy(goal)}
          </span>
          {goal.complete && (
            <span
              id="daily-goal-complete"
              className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[0.6rem] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300"
            >
              <Icon name="hero-check" className="size-3" />
              Goal met
            </span>
          )}
        </div>
        <div
          id="daily-goal-bar"
          role="progressbar"
          aria-label="Daily goal progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={goal.percent}
          className="h-2 w-full overflow-hidden rounded-full bg-base-300/70"
        >
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              goal.complete ? 'bg-emerald-500' : 'bg-primary'
            }`}
            style={{ width: `${Math.max(2, Math.min(100, goal.percent))}%` }}
          />
        </div>
      </div>

      <div className="mt-3.5 flex items-center justify-between gap-2">
        <div id="streak-week-strip" aria-label="Last 7 days activity" className="flex items-center gap-1.5">
          {days.map((day) => {
            const isToday = day.date === todayKey;
            return (
              <span
                key={day.date}
                data-date={day.date}
                data-active={day.active ? 'true' : 'false'}
                title={`${day.date}${day.active ? ' · active' : ' · no activity'}`}
                aria-label={`${day.date}: ${day.active ? 'active' : 'no activity'}`}
                className={`inline-flex size-5 items-center justify-center rounded-full border text-[0.55rem] font-semibold leading-none tabular-nums ${
                  day.active
                    ? 'border-primary/40 bg-primary/80 text-primary-content'
                    : 'border-base-300/70 bg-base-100/40 text-base-content/35'
                } ${isToday ? 'ring-2 ring-primary/35 ring-offset-1 ring-offset-base-200' : ''}`}
              >
                {day.date.slice(-2)}
              </span>
            );
          })}
        </div>
        {streak.graceUsed && (
          <span id="streak-grace-note" className="text-[0.65rem] font-medium text-base-content/45">
            Grace day used
          </span>
        )}
        <Icon name="hero-chevron-right" className="size-4 shrink-0 text-base-content/35" />
      </div>
    </Link>
  );
}
