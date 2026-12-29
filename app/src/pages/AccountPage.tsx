import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { Icon } from '../components/Icon';
import { useApp } from '../lib/store';
import { errorMessage } from '../lib/api';
import { SUPPORT_EMAIL } from '../lib/support';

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
  const { user, wordProgress, storyProgress, logout, deleteAccount, pushFlash, refreshFromServer } = useApp();
  const navigate = useNavigate();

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

  const initial = initialFor(user?.username);
  const memberSince = formatMemberSince(user?.createdAt);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function onLogout() {
    // Leave the protected route first (so RequireAuth doesn't redirect to login),
    // then clear the local session.
    navigate('/', { replace: true });
    await logout();
  }

  async function onDeleteAccount() {
    if (deleteConfirmText.trim() !== 'DELETE' || deleteBusy) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await deleteAccount();
      navigate('/', { replace: true });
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

        <section className="space-y-2.5">
          <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-base-content/60">
            Quick links
          </h2>
          <div className="grid gap-2 sm:grid-cols-2">
            <Link
              id="account-vocab-link"
              to="/vocab"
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
              to="/settings"
              className="flex min-h-14 items-center gap-3 rounded-2xl border border-base-300/70 bg-base-200/50 p-4 transition-colors hover:border-primary/35 hover:bg-base-200/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Icon name="hero-adjustments-horizontal" className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">Settings</span>
                <span className="block text-xs text-base-content/55">
                  Pinyin, theme, font size, and audio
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
              <Link id="account-support-link" to="/support" className="font-medium text-primary underline underline-offset-2">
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
              <Link to="/privacy" className="font-medium text-primary underline underline-offset-2">
                Privacy Policy
              </Link>
              ,{' '}
              <Link to="/terms" className="font-medium text-primary underline underline-offset-2">
                Terms of Use
              </Link>
              , and{' '}
              <Link to="/data-deletion" className="font-medium text-primary underline underline-offset-2">
                data deletion instructions
              </Link>
              .
            </p>
          </div>
        </section>

        <section id="account-delete-section" className="space-y-2.5">
          <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-base-content/60">
            Danger zone
          </h2>
          <div className="rounded-2xl border border-error/30 bg-error/5 p-4 shadow-sm">
            <p className="text-sm font-medium text-error">Delete account</p>
            <p className="mt-1 text-xs leading-relaxed text-base-content/60">
              Permanently deletes your account, vocabulary progress, reading progress, categories,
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
