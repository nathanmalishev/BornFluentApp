import { useEffect, useMemo } from 'react';
import { languageConfig, languagePath, levelLabel } from '../lib/languages';
import { Link } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { Icon } from '../components/Icon';
import { useApp } from '../lib/store';
import { useDailyChallengeRecord } from '../components/retention/useDailyChallengeRecord';
import { computeStreakMilestones, type ActivityType } from '../lib/activity';

const ACTIVITY_LABELS: Record<ActivityType, string> = {
  story_read: 'Story reading',
  chapter_listened: 'Story listening',
  story_completed: 'Stories completed',
  word_reviewed: 'Word reviews',
  listening_graded: 'Listening practice',
  tone_guess: 'Tone guess',
  cloze: 'Cloze reading',
  daily_challenge: 'Daily challenge',
  number_game: 'Number practice',
  practice_assessed: 'Speaking practice',
  custom_story_generated: 'Custom stories',
};

const ACTIVITY_ICONS: Record<ActivityType, string> = {
  story_read: 'hero-book-open',
  chapter_listened: 'hero-speaker-wave',
  story_completed: 'hero-trophy',
  word_reviewed: 'hero-rectangle-stack',
  listening_graded: 'hero-language',
  tone_guess: 'hero-fire',
  cloze: 'hero-document-text',
  daily_challenge: 'hero-calendar-days',
  number_game: 'hero-hashtag',
  practice_assessed: 'hero-microphone',
  custom_story_generated: 'hero-sparkles',
};

function formatScore(value: number | null, suffix = ' / 100'): string {
  return value != null ? `${value}${suffix}` : 'No scores yet';
}

export function ProgressPage() {
  const {
    user,
    wordProgress,
    storyProgress,
    dictionary,
    analytics,
    activitySummary,
    streak,
    goalProgress,
    retention,
    refreshFromServer, language } = useApp();
  const config = languageConfig(language);
  const showScoreMetrics =
    config.features.listeningGame || config.features.assessment || config.features.toneGuesser;

  useEffect(() => {
    void refreshFromServer();
  }, [refreshFromServer]);

  const dailyChallenge = useDailyChallengeRecord(user?.id, undefined, language);
  const milestoneStatus = useMemo(
    () => computeStreakMilestones(streak.current, streak.longest),
    [streak.current, streak.longest],
  );
  const recapNext = useMemo(() => {
    if (!goalProgress.complete) {
      const reviewRemaining = Math.max(0, goalProgress.reviewsGoal - goalProgress.reviews);
      const minuteRemaining = Math.max(0, Math.ceil(goalProgress.minutesGoal - goalProgress.minutes));
      const parts: string[] = [];
      if (reviewRemaining > 0) {
        parts.push(`${reviewRemaining} ${reviewRemaining === 1 ? 'review' : 'reviews'}`);
      }
      if (minuteRemaining > 0) {
        parts.push(`${minuteRemaining} min`);
      }
      return {
        to: reviewRemaining > 0 ? '/vocab/review' : '/vocab',
        label: `Finish today's goal${parts.length > 0 ? ` · ${parts.join(' · ')} left` : ''}`,
        icon: 'hero-bolt',
      };
    }
    if (!dailyChallenge.completed) {
      return {
        to: '/vocab/daily',
        label: "Try today's daily challenge",
        icon: 'hero-calendar-days',
      };
    }
    return {
      to: '/vocab/review',
      label: 'Keep the momentum · review due words',
      icon: 'hero-rectangle-stack',
    };
  }, [goalProgress, dailyChallenge.completed]);

  const wordStats = useMemo(() => {
    const words = Object.values(wordProgress);
    let known = 0;
    let learning = 0;
    let needsPractice = 0;
    let saved = 0;
    for (const word of words) {
      if (word.status === 'known') known += 1;
      else if (word.status === 'learning') learning += 1;
      else if (word.status === 'needs_practice') needsPractice += 1;
      else saved += 1;
    }
    return {
      total: words.length,
      known,
      learning,
      needsPractice,
      saved,
    };
  }, [wordProgress]);

  const storyStats = useMemo(() => {
    const stories = Object.values(storyProgress);
    const completed = stories.filter((story) => !!story.completedAt).length;
    return {
      completed,
      inProgress: stories.length - completed,
    };
  }, [storyProgress]);

  const hskWordStats = useMemo(() => {
    const buckets = new Map<number, { total: number; known: number; learning: number }>();
    for (const progress of Object.values(wordProgress)) {
      const level = dictionary.byId.get(progress.dictionaryEntryId)?.hskLevel;
      if (typeof level !== 'number') continue;
      const bucket = buckets.get(level) ?? { total: 0, known: 0, learning: 0 };
      bucket.total += 1;
      if (progress.status === 'known') bucket.known += 1;
      else if (progress.status === 'learning' || progress.status === 'needs_practice') {
        bucket.learning += 1;
      }
      buckets.set(level, bucket);
    }
    return Array.from(buckets.entries())
      .map(([level, value]) => ({ level, ...value }))
      .sort((a, b) => a.level - b.level);
  }, [wordProgress, dictionary]);

  const weakWordAreas = useMemo(
    () =>
      hskWordStats
        .filter((item) => item.total > 0 && item.known / item.total < 0.5)
        .sort((a, b) => a.known / a.total - b.known / b.total)
        .slice(0, 3),
    [hskWordStats],
  );

  const weekDays = activitySummary.last7.days;
  const monthDays = activitySummary.last30.days;
  const maxWeekEvents = Math.max(1, ...weekDays.map((day) => day.events));
  const hasActivity = analytics.totals.events > 0 || activitySummary.activeDays.length > 0;
  const activityBreakdown = useMemo(
    () =>
      (Object.entries(activitySummary.last30.byType) as Array<[ActivityType, number]>)
        .filter(([, count]) => count > 0)
        .sort((a, b) => b[1] - a[1]),
    [activitySummary.last30.byType],
  );
  const streakLabel =
    streak.current === 0
      ? 'No streak yet'
      : `${streak.current} ${streak.current === 1 ? 'day' : 'days'}`;

  return (
    <AppShell activeNav="library">
      <div id="progress-page" className="space-y-6 py-2">
        <header className="space-y-2">
          <Link
            id="progress-back-link"
            to={languagePath(language, '/')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary transition-colors hover:text-primary/80"
          >
            <Icon name="hero-chevron-left" className="size-3.5" />
            Back to library
          </Link>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-medium uppercase tracking-[0.18em] text-primary">
                Your progress
              </p>
              <h1 className="text-2xl font-semibold tracking-tight">Streak &amp; learning</h1>
              <p className="mt-1 text-sm text-base-content/70">
                Keep an eye on your consistency, vocabulary and stories.
              </p>
            </div>
            <span
              id="progress-privacy"
              className="inline-flex shrink-0 items-center gap-1 rounded-full bg-base-200/70 px-2 py-1 text-[0.6rem] font-semibold uppercase tracking-wider text-base-content/50"
            >
              <Icon name="hero-device-phone-mobile" className="size-3" />
              On this device
            </span>
          </div>
        </header>

        <section
          id="progress-streak-hero"
          className="relative overflow-hidden rounded-3xl border border-primary/25 bg-gradient-to-br from-amber-500/15 via-base-200/80 to-base-200/50 p-5 shadow-sm"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-amber-700 dark:text-amber-300">
                Current streak
              </p>
              <p className="mt-1 flex items-baseline gap-2">
                <span id="progress-streak-current" className="text-4xl font-bold tabular-nums">
                  {streak.current}
                </span>
                <span className="text-sm font-medium text-base-content/60">
                  {streak.current === 1 ? 'day' : 'days'}
                </span>
                {streak.activeToday && (
                  <span
                    id="progress-today-active"
                    className="ml-1 inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[0.62rem] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300"
                  >
                    <Icon name="hero-check" className="size-3" />
                    Today
                  </span>
                )}
              </p>
              <p id="progress-streak-summary" className="mt-1 text-sm text-base-content/65">
                {streak.current === 0
                  ? 'Finish one review or story today to start a streak.'
                  : streak.activeToday
                    ? 'Nice work — today is counted. Keep it going tomorrow.'
                    : 'Today is still pending. A quick review keeps the streak alive.'}
              </p>
            </div>
            <span
              className={`flex size-14 shrink-0 items-center justify-center rounded-2xl ${
                streak.current > 0
                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                  : 'bg-base-300/60 text-base-content/40'
              }`}
              aria-hidden="true"
            >
              <Icon name="hero-fire" className="size-7" />
            </span>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2">
            <div className="rounded-2xl border border-base-300/60 bg-base-100/45 p-3">
              <p className="text-[0.62rem] font-medium uppercase tracking-wider text-base-content/50">
                Longest
              </p>
              <p id="progress-streak-longest" className="mt-0.5 text-xl font-semibold tabular-nums">
                {streak.longest}
              </p>
            </div>
            <div className="rounded-2xl border border-base-300/60 bg-base-100/45 p-3">
              <p className="text-[0.62rem] font-medium uppercase tracking-wider text-base-content/50">
                Last active
              </p>
              <p id="progress-streak-last-active" className="mt-0.5 text-sm font-semibold tabular-nums">
                {streak.lastActiveDate ? streak.lastActiveDate.slice(5) : '—'}
              </p>
            </div>
            <div className="rounded-2xl border border-base-300/60 bg-base-100/45 p-3">
              <p className="text-[0.62rem] font-medium uppercase tracking-wider text-base-content/50">
                Grace days
              </p>
              <p id="progress-streak-grace" className="mt-0.5 text-sm font-semibold">
                {streak.graceUsed ? `${retention.graceDays} used` : `${retention.graceDays} available`}
              </p>
            </div>
          </div>

          <div className="mt-4 rounded-2xl border border-base-300/60 bg-base-100/45 p-3.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-base-content/75">Today&apos;s goal</span>
              <span id="progress-goal-copy" className="tabular-nums text-base-content/55">
                {goalProgress.reviews} / {goalProgress.reviewsGoal} reviews
                {goalProgress.minutesGoal > 0
                  ? ` · ${goalProgress.minutes} / ${goalProgress.minutesGoal} min`
                  : ''}
              </span>
            </div>
            <div
              id="progress-goal-bar"
              role="progressbar"
              aria-label="Daily goal progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={goalProgress.percent}
              className="mt-2 h-2 w-full overflow-hidden rounded-full bg-base-300/70"
            >
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  goalProgress.complete ? 'bg-emerald-500' : 'bg-primary'
                }`}
                style={{ width: `${Math.max(2, Math.min(100, goalProgress.percent))}%` }}
              />
            </div>
          </div>

          <Link
            id="progress-daily-challenge-link"
            to={languagePath(language, '/vocab/daily')}
            data-completed={dailyChallenge.completed ? 'true' : 'false'}
            className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-sm font-semibold text-primary-content shadow-sm transition-all duration-150 hover:brightness-110 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <Icon name="hero-calendar-days" className="size-4" />
            {dailyChallenge.completed
              ? 'Daily challenge complete · Practice again'
              : "Start today's daily challenge"}
          </Link>

          <div
            id="progress-milestones"
            className="mt-4 rounded-2xl border border-base-300/60 bg-base-100/45 p-3.5"
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-base-content/75">Streak milestones</span>
              <span id="progress-milestone-next" className="text-right text-[0.65rem] text-base-content/70">
                {milestoneStatus.nextCopy}
              </span>
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {milestoneStatus.milestones.map((milestone) => (
                <div
                  key={milestone.days}
                  id={`progress-milestone-${milestone.days}`}
                  data-earned={milestone.earned ? 'true' : 'false'}
                  className={`flex flex-col items-center gap-0.5 rounded-xl border px-2 py-2 text-center ${
                    milestone.earned
                      ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                      : 'border-base-300/60 bg-base-200/40 text-base-content/60'
                  }`}
                >
                  <Icon
                    name={milestone.earned ? 'hero-trophy' : 'hero-lock-closed'}
                    className="size-4"
                  />
                  <span className="text-sm font-semibold tabular-nums">{milestone.days} days</span>
                  <span className="text-[0.6rem] font-medium uppercase tracking-wider">
                    {milestone.earned ? 'Earned' : 'Locked'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="progress-weekly-recap" className="space-y-2.5">
          <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-base-content/60">
            Weekly recap
          </h2>
          <div className="rounded-2xl border border-base-300/70 bg-base-200/50 p-4 shadow-sm">
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-base-300/60 bg-base-100/45 p-3">
                <p className="text-[0.62rem] font-medium uppercase tracking-wider text-base-content/50">
                  Reviews this week
                </p>
                <p id="progress-recap-reviews" className="mt-0.5 text-xl font-semibold tabular-nums">
                  {activitySummary.last7.totals.reviews}
                </p>
              </div>
              <div className="rounded-xl border border-base-300/60 bg-base-100/45 p-3">
                <p className="text-[0.62rem] font-medium uppercase tracking-wider text-base-content/50">
                  Minutes this week
                </p>
                <p id="progress-recap-minutes" className="mt-0.5 text-xl font-semibold tabular-nums">
                  {activitySummary.last7.totals.minutes} min
                </p>
              </div>
              <div className="rounded-xl border border-base-300/60 bg-base-100/45 p-3">
                <p className="text-[0.62rem] font-medium uppercase tracking-wider text-base-content/50">
                  Active days
                </p>
                <p
                  id="progress-recap-active-days"
                  className="mt-0.5 text-xl font-semibold tabular-nums"
                >
                  {activitySummary.last7.totals.activeDays} / 7
                </p>
              </div>
              <div className="rounded-xl border border-base-300/60 bg-base-100/45 p-3">
                <p className="text-[0.62rem] font-medium uppercase tracking-wider text-base-content/50">
                  Stories completed
                </p>
                <p id="progress-recap-stories" className="mt-0.5 text-xl font-semibold tabular-nums">
                  {activitySummary.last7.storiesCompleted}
                </p>
                <p className="mt-0.5 text-[0.65rem] text-base-content/50">
                  {activitySummary.last30.storiesCompleted} this month
                </p>
              </div>
            </div>
            <Link
              id="progress-recap-next-link"
              to={languagePath(language, recapNext.to)}
              className="mt-3 flex min-h-11 items-center justify-between gap-2 rounded-xl border border-primary/30 bg-primary/10 px-3 py-2.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <span className="inline-flex items-center gap-1.5">
                <Icon name={recapNext.icon} className="size-4" />
                {recapNext.label}
              </span>
              <Icon name="hero-chevron-right" className="size-4 shrink-0" />
            </Link>
          </div>
        </section>

        <section className="space-y-2.5">
          <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-base-content/60">
            Words &amp; stories
          </h2>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-base-300/70 bg-base-200/50 p-4 shadow-sm">
              <p className="flex items-center gap-1.5 text-[0.7rem] font-medium uppercase tracking-wider text-base-content/55">
                <Icon name="hero-check-circle" className="size-3.5" />
                Words learned
              </p>
              <p id="progress-words-learned" className="mt-1 text-2xl font-semibold tabular-nums">
                {wordStats.known}
              </p>
              <p className="mt-0.5 text-xs text-base-content/50">
                {wordStats.known === 1 ? 'word known' : 'words known'}
              </p>
            </div>
            <div className="rounded-2xl border border-base-300/70 bg-base-200/50 p-4 shadow-sm">
              <p className="flex items-center gap-1.5 text-[0.7rem] font-medium uppercase tracking-wider text-base-content/55">
                <Icon name="hero-rectangle-stack" className="size-3.5" />
                Vocabulary
              </p>
              <p id="progress-words-saved" className="mt-1 text-2xl font-semibold tabular-nums">
                {wordStats.total}
              </p>
              <p id="progress-words-breakdown" className="mt-0.5 text-xs text-base-content/50">
                {wordStats.learning} learning · {wordStats.needsPractice} needs practice
              </p>
            </div>
            <div className="rounded-2xl border border-base-300/70 bg-base-200/50 p-4 shadow-sm">
              <p className="flex items-center gap-1.5 text-[0.7rem] font-medium uppercase tracking-wider text-base-content/55">
                <Icon name="hero-trophy" className="size-3.5" />
                Stories completed
              </p>
              <p id="progress-stories-completed" className="mt-1 text-2xl font-semibold tabular-nums">
                {storyStats.completed}
              </p>
              <p id="progress-stories-in-progress" className="mt-0.5 text-xs text-base-content/50">
                {storyStats.inProgress} in progress
              </p>
            </div>
            <div className="rounded-2xl border border-base-300/70 bg-base-200/50 p-4 shadow-sm">
              <p className="flex items-center gap-1.5 text-[0.7rem] font-medium uppercase tracking-wider text-base-content/55">
                <Icon name="hero-clock" className="size-3.5" />
                Time this month
              </p>
              <p id="progress-minutes" className="mt-1 text-2xl font-semibold tabular-nums">
                {activitySummary.last30.totals.minutes} min
              </p>
              <p id="progress-active-days" className="mt-0.5 text-xs text-base-content/50">
                {activitySummary.last30.totals.activeDays} active{' '}
                {activitySummary.last30.totals.activeDays === 1 ? 'day' : 'days'}
              </p>
            </div>
          </div>
        </section>

        <section className="space-y-2.5">
          <div className="flex items-end justify-between gap-2">
            <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-base-content/60">
              Streak analytics
            </h2>
            <span className="text-[0.65rem] font-medium text-base-content/45">Last 30 days</span>
          </div>

          <div className="rounded-2xl border border-base-300/70 bg-base-200/50 p-4 shadow-sm">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <p className="text-[0.65rem] font-medium uppercase tracking-wider text-base-content/50">
                  This week
                </p>
                <p id="progress-week-reviews" className="mt-0.5 text-xl font-semibold tabular-nums">
                  {activitySummary.last7.totals.reviews} reviews
                </p>
                <p id="progress-week-minutes" className="text-xs text-base-content/50">
                  {activitySummary.last7.totals.minutes} min ·{' '}
                  {activitySummary.last7.totals.activeDays} active{' '}
                  {activitySummary.last7.totals.activeDays === 1 ? 'day' : 'days'}
                </p>
              </div>
              <div>
                <p className="text-[0.65rem] font-medium uppercase tracking-wider text-base-content/50">
                  This month
                </p>
                <p id="progress-month-reviews" className="mt-0.5 text-xl font-semibold tabular-nums">
                  {activitySummary.last30.totals.reviews} reviews
                </p>
                <p id="progress-month-events" className="text-xs text-base-content/50">
                  {activitySummary.last30.totals.events} activities ·{' '}
                  {activitySummary.last30.storiesCompleted}{' '}
                  {activitySummary.last30.storiesCompleted === 1 ? 'story' : 'stories'}
                </p>
              </div>
            </div>

            <div className="mt-4">
              <p className="text-[0.65rem] font-medium uppercase tracking-wider text-base-content/50">
                Last 7 days
              </p>
              <div
                id="progress-week-chart"
                className="mt-2 flex items-end gap-2"
                aria-label="Activity over the last 7 days"
              >
                {weekDays.map((day) => (
                  <div key={day.date} className="flex min-w-0 flex-1 flex-col items-center gap-1">
                    <div className="flex h-16 w-full items-end rounded-lg bg-base-300/40">
                      <div
                        data-date={day.date}
                        data-events={day.events}
                        title={`${day.date}: ${day.events} ${day.events === 1 ? 'activity' : 'activities'}`}
                        style={{
                          height: `${Math.max(
                            day.events > 0 ? 12 : 2,
                            Math.round((day.events / maxWeekEvents) * 100),
                          )}%`,
                        }}
                        className={`w-full rounded-lg ${
                          day.active ? 'bg-primary/80' : 'bg-base-300/70'
                        }`}
                      />
                    </div>
                    <span className="text-[0.6rem] font-medium tabular-nums text-base-content/45">
                      {day.date.slice(-2)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-4">
              <div className="flex flex-wrap items-end justify-between gap-1">
                <p className="text-[0.65rem] font-medium uppercase tracking-wider text-base-content/50">
                  30-day activity
                </p>
                <p id="progress-month-range" className="text-[0.6rem] tabular-nums text-base-content/45">
                  {monthDays.length > 0
                    ? `${monthDays[0].date.slice(5)} – ${monthDays[monthDays.length - 1].date.slice(5)}`
                    : ''}
                </p>
              </div>
              <div
                id="progress-month-grid"
                className="mt-2 grid grid-cols-7 gap-1 sm:grid-cols-10 sm:gap-1.5"
                aria-label="Activity over the last 30 days"
              >
                {monthDays.map((day) => (
                  <span
                    key={day.date}
                    data-date={day.date}
                    data-active={day.active ? 'true' : 'false'}
                    data-events={day.events}
                    title={`${day.date}: ${day.events} ${day.events === 1 ? 'activity' : 'activities'}`}
                    aria-label={`${day.date}: ${day.active ? `${day.events} activities` : 'no activity'}`}
                    className={`inline-flex min-h-6 aspect-square items-center justify-center rounded-md text-[0.55rem] font-semibold tabular-nums sm:text-[0.5rem] ${
                      day.active
                        ? day.events >= 5
                          ? 'bg-primary text-primary-content'
                          : 'bg-primary/55 text-primary-content'
                        : 'bg-base-300/45 text-base-content/35'
                    }`}
                  >
                    {day.date.slice(-2)}
                  </span>
                ))}
              </div>
              <div
                id="progress-month-legend"
                className="mt-2 flex flex-wrap items-center justify-end gap-x-3 gap-y-1 text-[0.6rem] text-base-content/45"
              >
                <span className="inline-flex items-center gap-1">
                  <span className="size-2 rounded-sm bg-base-300/70" aria-hidden="true" />
                  No activity
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="size-2 rounded-sm bg-primary/55" aria-hidden="true" />
                  Active
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="size-2 rounded-sm bg-primary" aria-hidden="true" />
                  5+ activities
                </span>
              </div>
            </div>
          </div>
        </section>

        {!retention.analyticsEnabled && (
          <div
            id="progress-analytics-disabled"
            className="rounded-2xl border border-dashed border-base-300/70 bg-base-200/30 p-4 text-xs leading-relaxed text-base-content/55"
          >
            Local analytics are turned off in Settings. New activity will not be recorded, but your
            vocabulary and story progress are still shown.
          </div>
        )}

        {hasActivity ? (
          <>
            <section className="space-y-2.5">
              <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-base-content/60">
                Activity breakdown
              </h2>
              <div className="rounded-2xl border border-base-300/70 bg-base-200/50 p-4 shadow-sm">
                {activityBreakdown.length === 0 ? (
                  <p className="text-xs text-base-content/50">No activity in the last 30 days.</p>
                ) : (
                  <div id="progress-activity-breakdown" className="space-y-2">
                    {activityBreakdown.map(([type, count]) => (
                      <div
                        key={type}
                        className="flex items-center justify-between gap-3 text-xs"
                      >
                        <span className="inline-flex items-center gap-1.5 font-medium text-base-content/70">
                          <Icon name={ACTIVITY_ICONS[type]} className="size-3.5 text-primary/75" />
                          {ACTIVITY_LABELS[type]}
                        </span>
                        <span className="tabular-nums text-base-content/55">{count}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {showScoreMetrics && (
              <section className="space-y-2.5">
                <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-base-content/60">
                  Skills &amp; accuracy
                </h2>
                <div className="rounded-2xl border border-base-300/70 bg-base-200/50 p-4 shadow-sm">
                  <div className="space-y-2 text-xs text-base-content/70">
                    {config.features.listeningGame && (
                      <div className="flex items-center justify-between gap-3">
                        <span>Listening average</span>
                        <span id="progress-listening-avg" className="font-semibold tabular-nums">
                          {formatScore(analytics.scoreAverages.listening)}
                        </span>
                      </div>
                    )}
                    {config.features.assessment && (
                      <div className="flex items-center justify-between gap-3">
                        <span>Speaking practice average</span>
                        <span id="progress-practice-avg" className="font-semibold tabular-nums">
                          {formatScore(analytics.scoreAverages.practice)}
                        </span>
                      </div>
                    )}
                    {config.features.toneGuesser && (
                      <div className="flex items-center justify-between gap-3">
                        <span>Tone guess average</span>
                        <span id="progress-tone-avg" className="font-semibold tabular-nums">
                          {formatScore(analytics.scoreAverages.toneGuess, '%')}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </section>
            )}
          </>
        ) : (
          <div
            id="progress-activity-empty"
            className="space-y-2 rounded-2xl border border-dashed border-base-300/70 bg-base-200/30 p-4 text-xs leading-relaxed text-base-content/55"
          >
            <p>
              No recorded activity yet. Review a word, read a story, or play a game to fill in your
              streak analytics.
            </p>
            <Link
              id="progress-empty-daily-link"
              to={languagePath(language, '/vocab/daily')}
              className="inline-flex items-center gap-1.5 font-semibold text-primary hover:text-primary/80"
            >
              <Icon name="hero-calendar-days" className="size-3.5" />
              Start today&apos;s daily challenge
            </Link>
          </div>
        )}

        <section className="space-y-2.5">
          <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-base-content/60">
            {config.levelScheme === 'cefr' ? 'Vocabulary by CEFR level' : 'Vocabulary by HSK level'}
          </h2>
          <div className="rounded-2xl border border-base-300/70 bg-base-200/50 p-4 shadow-sm">
            {hskWordStats.length === 0 ? (
              <p className="text-xs text-base-content/50">No vocabulary progress yet.</p>
            ) : (
              <div id="progress-hsk-words" className="space-y-3">
                {hskWordStats.map((item) => {
                  const percent = item.total > 0 ? Math.round((item.known / item.total) * 100) : 0;
                  return (
                    <div key={item.level} id={`progress-hsk-${item.level}`}>
                      <div className="flex items-center justify-between gap-3 text-xs">
                        <span className="font-medium text-base-content/70">{levelLabel(language, item.level)}</span>
                        <span className="tabular-nums text-base-content/55">
                          {`${item.known} known / ${item.total} saved`}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-base-300/60">
                        <div
                          className="h-full rounded-full bg-primary"
                          style={{ width: `${Math.max(item.known > 0 ? 1 : 0, percent)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {(analytics.weakAreas.length > 0 || weakWordAreas.length > 0) && (
          <section className="space-y-2.5">
            <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-base-content/60">
              Areas to practice
            </h2>
            <div
              id="progress-weak-areas"
              className="rounded-2xl border border-base-300/70 bg-base-200/50 p-4 shadow-sm"
            >
              <ul className="space-y-1.5 text-xs text-base-content/70">
                {analytics.weakAreas.map((area) => (
                  <li key={`score-${area.hskLevel}`}>
                    {`${levelLabel(language, area.hskLevel)}: average score ${area.averageScore} / 100 (${area.samples} ${
                      area.samples === 1 ? 'attempt' : 'attempts'
                    })`}
                  </li>
                ))}
                {weakWordAreas.map((area) => (
                  <li key={`words-${area.level}`}>
                    {`${levelLabel(language, area.level)}: ${area.known} known of ${area.total} saved words`}
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}

        <div className="flex flex-wrap gap-2">
          <Link
            id="progress-settings-link"
            to={languagePath(language, '/settings')}
            className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full border border-base-300 bg-base-200/50 px-4 py-2 text-sm font-semibold text-base-content/75 transition-colors hover:bg-base-200"
          >
            <Icon name="hero-adjustments-horizontal" className="size-4" />
            Adjust goals
          </Link>
          <Link
            id="progress-account-link"
            to={languagePath(language, '/account')}
            className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full border border-base-300 bg-base-200/50 px-4 py-2 text-sm font-semibold text-base-content/75 transition-colors hover:bg-base-200"
          >
            <Icon name="hero-user-circle" className="size-4" />
            Account
          </Link>
        </div>

        <p className="text-center text-[0.65rem] leading-relaxed text-base-content/45">
          {`${streakLabel} current streak · Longest ${streak.longest} ${streak.longest === 1 ? 'day' : 'days'}. Activity analytics stay on this device.`}
        </p>
      </div>
    </AppShell>
  );
}
