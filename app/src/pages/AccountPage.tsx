import { useEffect, useMemo, useState } from 'react';
import { languageConfig, languagePath, levelLabel } from '../lib/languages';
import { Link, useNavigate } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { Icon } from '../components/Icon';
import { useApp } from '../lib/store';
import { errorMessage } from '../lib/api';
import { SUPPORT_EMAIL } from '../lib/support';
import { RetentionSettings } from '../components/retention/RetentionSettings';
import { SyncStatus } from '../components/SyncStatus';

function formatMemberSince(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric' }).format(d);
  } catch {
    return d.toDateString();
  }
}

function initialFor(username: string | undefined | null): string {
  if (!username) return '?';
  const trimmed = username.trim();
  const first = Array.from(trimmed)[0];
  return first ? first.toUpperCase() : '?';
}

function AccountStat({
  id,
  label,
  value,
  icon,
}: {
  id: string;
  label: string;
  value: number;
  icon: string;
}) {
  return (
    <div className="rounded-2xl border border-base-300/70 bg-base-200/50 p-4 shadow-sm">
      <div className="flex items-center gap-1.5 text-[0.7rem] font-medium uppercase tracking-wider text-base-content/55">
        <Icon name={icon} className="size-3.5" />
        {label}
      </div>
      <p id={id} className="mt-1 text-2xl font-semibold tabular-nums">
        {value}
      </p>
    </div>
  );
}

export function AccountPage() {
  const {
    user,
    wordProgress,
    storyProgress,
    dictionary,
    analytics,
    activitySummary,
    streak,
    retention,
    logout,
    deleteAccount,
    pushFlash,
    refreshFromServer, language } = useApp();
  const navigate = useNavigate();
  const config = languageConfig(language);

  // Background refresh: account stats reflect the latest server state.
  useEffect(() => {
    void refreshFromServer();
  }, [refreshFromServer]);

  const stats = useMemo(() => {
    const words = Object.values(wordProgress);
    const stories = Object.values(storyProgress);
    return {
      wordsSaved: words.length,
      wordsKnown: words.filter((w) => w.status === 'known').length,
      storiesCompleted: stories.filter((s) => !!s.completedAt).length,
      storiesInProgress: stories.filter((s) => !s.completedAt).length,
    };
  }, [wordProgress, storyProgress]);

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

  const hasAnalyticsActivity = analytics.totals.events > 0 || activitySummary.activeDays.length > 0;
  const maxDayEvents = Math.max(1, ...activitySummary.last7.days.map((day) => day.events));

  const initial = initialFor(user?.username);
  const memberSince = formatMemberSince(user?.createdAt);
  const showScoreMetrics =
    config.features.listeningGame || config.features.assessment || config.features.toneGuesser;

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function onLogout() {
    // Leave the protected route first (so RequireAuth doesn't redirect to login),
    // then clear the local session.
    navigate(languagePath(language, '/'), { replace: true });
    await logout();
  }

  async function onDeleteAccount() {
    if (deleteConfirmText.trim() !== 'DELETE' || deleteBusy) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await deleteAccount();
      navigate(languagePath(language, '/'), { replace: true });
      pushFlash('info', 'Your account and data have been deleted.');
    } catch (err) {
      setDeleteError(errorMessage(err) || 'Could not delete your account. Please try again.');
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <AppShell activeNav="account">
      <div id="account-page" className="space-y-6 py-2">
        <header className="space-y-1">
          <p className="text-xs font-medium uppercase tracking-[0.18em] text-primary">Profile</p>
          <h1 className="text-2xl font-semibold tracking-tight">Account</h1>
          <p className="text-sm text-base-content/70">
            Your learning profile and progress at a glance.
          </p>
        </header>

        <section className="relative overflow-hidden rounded-3xl border border-primary/20 bg-gradient-to-br from-primary/15 via-base-200/70 to-base-200/40 p-5 shadow-sm">
          <div className="flex items-center gap-4">
            <div
              id="account-avatar"
              aria-hidden="true"
              className="flex size-16 shrink-0 items-center justify-center rounded-full bg-primary/15 font-cjk text-2xl font-semibold text-primary ring-1 ring-primary/25"
            >
              {initial}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium uppercase tracking-[0.16em] text-primary">
                Signed in as
              </p>
              <p id="account-username" className="mt-0.5 truncate text-2xl font-semibold tracking-tight">
                {user?.username}
              </p>
              <p id="account-member-since" className="mt-1 text-xs text-base-content/55">
                Member since {memberSince}
              </p>
            </div>
          </div>
        </section>

        <section className="space-y-2.5">
          <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-base-content/60">
            Your progress
          </h2>
          <div className="grid grid-cols-2 gap-3">
            <AccountStat
              id="account-words-saved"
              label="Words saved"
              value={stats.wordsSaved}
              icon="hero-rectangle-stack"
            />
            <AccountStat
              id="account-words-known"
              label="Words known"
              value={stats.wordsKnown}
              icon="hero-check-circle"
            />
            <AccountStat
              id="account-stories-completed"
              label="Stories completed"
              value={stats.storiesCompleted}
              icon="hero-trophy"
            />
            <AccountStat
              id="account-stories-in-progress"
              label="In progress"
              value={stats.storiesInProgress}
              icon="hero-book-open"
            />
          </div>
        </section>

        <section id="account-sync-section" className="space-y-2.5">
          <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-base-content/60">
            Sync
          </h2>
          <SyncStatus />
        </section>

        <section id="account-analytics-section" className="space-y-2.5">
          <div className="flex items-end justify-between gap-2">
            <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-base-content/60">
              Progress analytics
            </h2>
            <span
              id="account-analytics-privacy"
              className="inline-flex items-center gap-1 rounded-full bg-base-200/70 px-2 py-0.5 text-[0.6rem] font-semibold uppercase tracking-wider text-base-content/50"
            >
              <Icon name="hero-device-phone-mobile" className="size-3" />
              On this device
            </span>
          </div>
          <p className="px-0.5 text-xs leading-relaxed text-base-content/50">
            {retention.analyticsEnabled
              ? 'Your activity history and goals are stored on this device only — never uploaded.'
              : 'Local analytics are turned off. New activity will not be recorded.'}
          </p>
          <Link
            id="account-progress-link"
            to={languagePath(language, '/progress')}
            className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <Icon name="hero-chart-bar" className="size-3.5" />
            Full progress
            <Icon name="hero-chevron-right" className="size-3.5" />
          </Link>

          {!hasAnalyticsActivity ? (
            <div
              id="account-analytics-empty"
              className="rounded-2xl border border-dashed border-base-300/70 bg-base-200/30 p-4 text-xs leading-relaxed text-base-content/55"
            >
              No activity yet. Finish a word review, listen to a story, or play a game to see your
              progress here.
            </div>
          ) : (
            <div id="account-analytics-content" className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-2xl border border-base-300/70 bg-base-200/50 p-4 shadow-sm">
                  <p className="text-[0.7rem] font-medium uppercase tracking-wider text-base-content/55">
                    This week
                  </p>
                  <p id="account-analytics-minutes" className="mt-1 text-2xl font-semibold tabular-nums">
                    {`${activitySummary.last7.totals.minutes} min`}
                  </p>
                  <p className="mt-0.5 text-xs text-base-content/50">
                    {`${activitySummary.last7.totals.activeDays} active ${
                      activitySummary.last7.totals.activeDays === 1 ? 'day' : 'days'
                    }`}
                  </p>
                </div>
                <div className="rounded-2xl border border-base-300/70 bg-base-200/50 p-4 shadow-sm">
                  <p className="text-[0.7rem] font-medium uppercase tracking-wider text-base-content/55">
                    Reviews
                  </p>
                  <p id="account-analytics-reviews" className="mt-1 text-2xl font-semibold tabular-nums">
                    {activitySummary.last7.totals.reviews}
                  </p>
                  <p id="account-analytics-streak" className="mt-0.5 text-xs text-base-content/50">
                    {`Streak ${streak.current} · longest ${streak.longest}`}
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-base-300/70 bg-base-200/50 p-4 shadow-sm">
                <p className="text-[0.7rem] font-medium uppercase tracking-wider text-base-content/55">
                  Last 7 days
                </p>
                <div id="account-analytics-week" className="mt-3 flex items-end gap-2" aria-label="Activity over the last 7 days">
                  {activitySummary.last7.days.map((day) => (
                    <div key={day.date} className="flex min-w-0 flex-1 flex-col items-center gap-1">
                      <div className="flex h-16 w-full items-end rounded-lg bg-base-300/40">
                        <div
                          data-date={day.date}
                          data-events={day.events}
                          style={{ height: `${Math.max(day.events > 0 ? 12 : 2, Math.round((day.events / maxDayEvents) * 100))}%` }}
                          className={`w-full rounded-lg ${day.active ? 'bg-primary/80' : 'bg-base-300/70'}`}
                        />
                      </div>
                      <span className="text-[0.6rem] font-medium text-base-content/45">
                        {day.date.slice(-2)}
                      </span>
                    </div>
                  ))}
                </div>
                <p className="mt-2 text-[0.68rem] text-base-content/45">
                  {`30-day totals: ${activitySummary.last30.totals.reviews} reviews · ${activitySummary.last30.totals.minutes} min · ${activitySummary.last30.storiesCompleted} ${
                    activitySummary.last30.storiesCompleted === 1 ? 'story' : 'stories'
                  } completed`}
                </p>
              </div>

              {showScoreMetrics && (
                <div className="rounded-2xl border border-base-300/70 bg-base-200/50 p-4 shadow-sm">
                  <p className="text-[0.7rem] font-medium uppercase tracking-wider text-base-content/55">
                    Scores &amp; accuracy
                  </p>
                  <div className="mt-2 space-y-1 text-xs text-base-content/70">
                    {config.features.listeningGame && (
                      <p id="account-analytics-listening-avg">
                        {`Listening average: ${
                          analytics.scoreAverages.listening != null
                            ? `${analytics.scoreAverages.listening} / 100`
                            : 'No scores yet'
                        }`}
                      </p>
                    )}
                    {config.features.assessment && (
                      <p id="account-analytics-practice-avg">
                        {`Speaking practice average: ${
                          analytics.scoreAverages.practice != null
                            ? `${analytics.scoreAverages.practice} / 100`
                            : 'No scores yet'
                        }`}
                      </p>
                    )}
                    {config.features.toneGuesser && (
                      <p id="account-analytics-tone-avg">
                        {`Tone guess average: ${
                          analytics.scoreAverages.toneGuess != null
                            ? `${analytics.scoreAverages.toneGuess}%`
                            : 'No scores yet'
                        }`}
                      </p>
                    )}
                  </div>
                </div>
              )}

              <div className="rounded-2xl border border-base-300/70 bg-base-200/50 p-4 shadow-sm">
                <p className="text-[0.7rem] font-medium uppercase tracking-wider text-base-content/55">
                  {config.levelScheme === 'cefr' ? 'Words by CEFR level' : 'Words by HSK level'}
                </p>
                {hskWordStats.length === 0 ? (
                  <p className="mt-2 text-xs text-base-content/50">No vocabulary progress yet.</p>
                ) : (
                  <div className="mt-2 space-y-1.5">
                    {hskWordStats.map((item) => (
                      <div
                        key={item.level}
                        id={`account-analytics-words-hsk-${item.level}`}
                        className="flex items-center justify-between gap-3 text-xs"
                      >
                        <span className="font-medium text-base-content/70">{levelLabel(language, item.level)}</span>
                        <span className="tabular-nums text-base-content/55">
                          {`${item.known} known / ${item.total} saved`}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div id="account-weak-areas" className="rounded-2xl border border-base-300/70 bg-base-200/50 p-4 shadow-sm">
                <p className="text-[0.7rem] font-medium uppercase tracking-wider text-base-content/55">
                  Areas to practice
                </p>
                {analytics.weakAreas.length === 0 && weakWordAreas.length === 0 ? (
                  <p className="mt-2 text-xs text-base-content/50">
                    Not enough scored practice yet. Keep reviewing to see weak areas.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1 text-xs text-base-content/70">
                    {analytics.weakAreas.map((area) => (
                      <li key={`score-${area.hskLevel}`}>
                        {`${levelLabel(language, area.hskLevel)}: average score ${area.averageScore} / 100 (${area.samples} ${area.samples === 1 ? 'attempt' : 'attempts'})`}
                      </li>
                    ))}
                    {weakWordAreas.map((area) => (
                      <li key={`words-${area.level}`}>
                        {`${levelLabel(language, area.level)}: ${area.known} known of ${area.total} saved words`}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </section>

        <section id="account-goals-section" className="space-y-2.5">
          <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-base-content/60">
            Goals &amp; reminders
          </h2>
          <RetentionSettings />
        </section>

        <section className="space-y-2.5">
          <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-base-content/60">
            Quick links
          </h2>
          <div className="grid gap-2 sm:grid-cols-2">
            <Link
              id="account-vocab-link"
              to={languagePath(language, '/vocab')}
              className="flex min-h-14 items-center gap-3 rounded-2xl border border-base-300/70 bg-base-200/50 p-4 transition-colors hover:border-primary/35 hover:bg-base-200/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Icon name="hero-rectangle-stack" className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">Vocabulary</span>
                <span className="block text-xs text-base-content/55">Saved words and flashcards</span>
              </span>
              <Icon name="hero-chevron-right" className="size-4 shrink-0 text-base-content/35" />
            </Link>

            <Link
              id="account-settings-link"
              to={languagePath(language, '/settings')}
              className="flex min-h-14 items-center gap-3 rounded-2xl border border-base-300/70 bg-base-200/50 p-4 transition-colors hover:border-primary/35 hover:bg-base-200/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Icon name="hero-adjustments-horizontal" className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">Settings</span>
                <span className="block text-xs text-base-content/55">
                  {config.levelScheme !== 'cefr'
                    ? 'Pinyin, theme, font size, and audio'
                    : config.features.readingAid
                      ? 'Stress marks, theme, font size, and audio'
                      : 'Theme, font size, and audio'}
                </span>
              </span>
              <Icon name="hero-chevron-right" className="size-4 shrink-0 text-base-content/35" />
            </Link>
          </div>
        </section>

        <section className="space-y-2.5">
          <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-base-content/60">
            Account
          </h2>
          <div className="rounded-2xl border border-base-300/70 bg-base-200/50 p-4 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-0.5">
                <p className="text-sm font-medium">Username &amp; password</p>
                <p className="text-xs leading-relaxed text-base-content/55">
                  Your account uses a username and password only — no email is required.
                </p>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                <Icon name="hero-shield-check" className="size-3.5" />
                Private
              </span>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-base-300/50 pt-3 text-xs text-base-content/55">
              <span className="inline-flex items-center gap-1.5">
                <Icon name="hero-device-phone-mobile" className="size-3.5" />
                Signed in on this device
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Icon name="hero-key" className="size-3.5" />
                Username &amp; password
              </span>
            </div>
          </div>

          <form
            id="logout-form"
            onSubmit={(e) => {
              e.preventDefault();
              void onLogout();
            }}
          >
            <button
              type="submit"
              id="logout-button"
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-error/30 bg-error/5 px-4 py-3 text-sm font-semibold text-error transition-colors hover:bg-error/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-error"
            >
              <Icon name="hero-arrow-right-end-on-rectangle" className="size-5" />
              Log out
            </button>
          </form>
        </section>

        <section id="account-support-section" className="space-y-2.5">
          <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-base-content/60">
            Help &amp; support
          </h2>
          <div className="rounded-2xl border border-base-300/70 bg-base-200/50 p-4 text-sm shadow-sm">
            <p className="text-base-content/70">
              Need help, found a problem, or want to report content? Visit{' '}
              <Link id="account-support-link" to={languagePath(language, '/support')} className="font-medium text-primary underline underline-offset-2">
                Support
              </Link>{' '}
              or email{' '}
              <a id="account-support-email" href={`mailto:${SUPPORT_EMAIL}`} className="font-medium text-primary underline underline-offset-2">
                {SUPPORT_EMAIL}
              </a>
              .
            </p>
            <p className="mt-2 text-xs leading-relaxed text-base-content/55">
              You can also review our{' '}
              <Link to={languagePath(language, '/privacy')} className="font-medium text-primary underline underline-offset-2">
                Privacy Policy
              </Link>
              ,{' '}
              <Link to={languagePath(language, '/terms')} className="font-medium text-primary underline underline-offset-2">
                Terms of Use
              </Link>
              ,{' '}
              <Link to={languagePath(language, '/license')} className="font-medium text-primary underline underline-offset-2">
                Source-Available License
              </Link>
              , and{' '}
              <Link to={languagePath(language, '/data-deletion')} className="font-medium text-primary underline underline-offset-2">
                data deletion instructions
              </Link>
              .
            </p>
          </div>
          <Link
            id="account-feedback-link"
            to={languagePath(language, '/feedback')}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-primary/40 bg-primary/10 px-4 py-3 text-sm font-semibold text-primary transition-colors duration-150 hover:bg-primary/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <Icon name="hero-chat-bubble-left-right" className="size-5" />
            Send feedback
          </Link>
        </section>

        <section id="account-delete-section" className="space-y-2.5">
          <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-base-content/60">
            Danger zone
          </h2>
          <div className="rounded-2xl border border-error/30 bg-error/5 p-4 shadow-sm">
            <p className="text-sm font-medium text-error">Delete account</p>
            <p className="mt-1 text-xs leading-relaxed text-base-content/60">
              Permanently deletes your account, vocabulary progress, reading progress, tags,
              listening history, votes, and custom stories. This cannot be undone.
            </p>
            {!deleteOpen ? (
              <button
                type="button"
                id="account-delete-open"
                onClick={() => setDeleteOpen(true)}
                className="mt-3 inline-flex min-h-11 items-center justify-center rounded-2xl border border-error/40 bg-base-100/40 px-4 py-2 text-xs font-semibold text-error transition-colors hover:bg-error/10"
              >
                Delete account…
              </button>
            ) : (
              <div id="account-delete-panel" className="mt-3 space-y-3 border-t border-error/20 pt-3">
                <label htmlFor="account-delete-confirm-input" className="block text-xs font-medium text-base-content/75">
                  Type DELETE to confirm permanent account deletion
                </label>
                <input
                  id="account-delete-confirm-input"
                  type="text"
                  autoComplete="off"
                  value={deleteConfirmText}
                  onChange={(event) => setDeleteConfirmText(event.target.value)}
                  placeholder="DELETE"
                  className="w-full input input-error"
                />
                {deleteError ? (
                  <p id="account-delete-error" role="alert" className="text-xs font-medium text-error">
                    {deleteError}
                  </p>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    id="account-delete-confirm"
                    disabled={deleteConfirmText.trim() !== 'DELETE' || deleteBusy}
                    onClick={() => void onDeleteAccount()}
                    className="inline-flex min-h-11 items-center justify-center rounded-2xl bg-error px-4 py-2 text-xs font-semibold text-error-content disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {deleteBusy ? 'Deleting…' : 'Delete my account permanently'}
                  </button>
                  <button
                    type="button"
                    id="account-delete-cancel"
                    disabled={deleteBusy}
                    onClick={() => {
                      setDeleteOpen(false);
                      setDeleteConfirmText('');
                      setDeleteError(null);
                    }}
                    className="inline-flex min-h-11 items-center justify-center rounded-2xl border border-base-300 bg-base-100/50 px-4 py-2 text-xs font-semibold text-base-content/75"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
