import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { languagePath, levelLabel, languageConfig, maxLevel } from '../lib/languages';
import { Link } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { Brand } from '../components/Brand';
import { Icon } from '../components/Icon';
import { StoryCard } from '../components/community/StoryCard';
import { api, ApiError, errorMessage } from '../lib/api';
import type { CommunityStory } from '../lib/types';
import { useApp } from '../lib/store';

function countLabel(count: number): string {
  if (count === 0) return 'No community stories';
  if (count === 1) return '1 community story';
  return `${count} community stories`;
}

function likedCountLabel(count: number): string {
  if (count === 0) return 'No liked stories';
  if (count === 1) return '1 liked story';
  return `${count} liked stories`;
}

function filterPillClass(active: boolean): string {
  if (active) {
    return 'flex min-h-11 shrink-0 items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-content shadow-sm transition-all duration-200';
  }
  return 'flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-base-300/70 bg-base-200/50 px-4 py-2 text-sm font-medium text-base-content/70 transition-all duration-200 hover:border-base-300 hover:bg-base-200 hover:text-base-content active:scale-95';
}

export function CommunityPage() {
  const { signedIn, user, pushFlash, online, language } = useApp();
  const config = languageConfig(language);
  const [stories, setStories] = useState<CommunityStory[]>([]);
  const [liked, setLiked] = useState<CommunityStory[]>([]);
  const [levels, setLevels] = useState<number[]>([]);
  const [selectedLevel, setSelectedLevel] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reportTarget, setReportTarget] = useState<CommunityStory | null>(null);
  const [reportReason, setReportReason] = useState('offensive');
  const [reportDetails, setReportDetails] = useState('');
  const [reportBusy, setReportBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CommunityStory | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const pendingUpvotes = useRef<Set<number>>(new Set());

  const load = useCallback(async () => {
    if (!online) {
      setStories([]);
      setLiked([]);
      setLevels([]);
      setError('Community stories need an internet connection.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [storiesRes, levelsRes] = await Promise.all([
        api.communityStories(),
        api.communityLevels().catch(() => null),
      ]);
      const fetchedStories = storiesRes?.stories || [];
      const fetchedLiked = storiesRes?.liked || [];
      setStories(fetchedStories);
      setLiked(fetchedLiked);

      const levelSet = new Set<number>();
      for (const entry of fetchedStories) {
        if (entry?.story && typeof entry.story.hskLevel === 'number') {
          levelSet.add(entry.story.hskLevel);
        }
      }
      const apiLevels = (levelsRes as any)?.levels;
      if (Array.isArray(apiLevels)) {
        for (const item of apiLevels) {
          if (item && typeof item.level === 'number' && Number(item.count) > 0) {
            levelSet.add(item.level);
          }
        }
      }
      const highestLevel = maxLevel(language);
      setLevels(
        Array.from(levelSet)
          .filter((l) => l >= 1 && l <= highestLevel)
          .sort((a, b) => a - b),
      );
    } catch (err) {
      setError(errorMessage(err) || 'Could not load community stories.');
    } finally {
      setLoading(false);
    }
  }, [online, language]);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredStories = useMemo(
    () =>
      selectedLevel == null
        ? stories
        : stories.filter((entry) => entry.story.hskLevel === selectedLevel),
    [stories, selectedLevel],
  );
  const filteredLiked = useMemo(
    () =>
      selectedLevel == null
        ? liked
        : liked.filter((entry) => entry.story.hskLevel === selectedLevel),
    [liked, selectedLevel],
  );

  async function handleUpvote(storyId: number) {
    if (!signedIn) {
      pushFlash('error', 'Sign in to upvote community stories.');
      return;
    }
    if (pendingUpvotes.current.has(storyId)) return;
    const current =
      stories.find((entry) => entry.story.id === storyId) ||
      liked.find((entry) => entry.story.id === storyId);
    if (!current) return;
    pendingUpvotes.current.add(storyId);

    const wasUpvoted = current.upvoted === true;
    const wasCount = current.upvotes_count ?? 0;
    const optimisticUpvoted = !wasUpvoted;
    const optimisticCount = Math.max(0, wasCount + (optimisticUpvoted ? 1 : -1));

    const applyState = (upvoted: boolean, upvotesCount: number) => {
      setStories((prev) =>
        prev.map((entry) =>
          entry.story.id === storyId
            ? { ...entry, upvoted, upvotes_count: upvotesCount }
            : entry,
        ),
      );
      setLiked((prev) => {
        const existing =
          prev.find((entry) => entry.story.id === storyId) || current;
        if (upvoted) {
          const updated = { ...existing, upvoted: true, upvotes_count: upvotesCount };
          return prev.some((entry) => entry.story.id === storyId)
            ? prev.map((entry) => (entry.story.id === storyId ? updated : entry))
            : [updated, ...prev];
        }
        return prev.filter((entry) => entry.story.id !== storyId);
      });
    };

    // Optimistic: update count + liked list immediately, reconcile with server.
    applyState(optimisticUpvoted, optimisticCount);
    try {
      const res = await api.toggleUpvote(storyId);
      applyState(res.upvoted === true, res.upvotes_count);
    } catch {
      applyState(wasUpvoted, wasCount);
      pushFlash('error', 'Could not update that upvote.');
    } finally {
      pendingUpvotes.current.delete(storyId);
    }
  }

  function openReport(entry: CommunityStory) {
    if (!signedIn) {
      pushFlash('error', 'Sign in to report community stories.');
      return;
    }
    setDeleteTarget(null);
    setReportTarget(entry);
    setReportReason('offensive');
    setReportDetails('');
  }

  function openDelete(entry: CommunityStory) {
    if (!signedIn || !user?.username) {
      pushFlash('error', 'Sign in to delete your community stories.');
      return;
    }
    if (
      (entry.author_username || '').toLowerCase() !== user.username.toLowerCase()
    ) {
      pushFlash('error', 'You can only delete your own community stories.');
      return;
    }
    if (!online) {
      pushFlash('error', 'Deleting community stories needs an internet connection.');
      return;
    }
    setReportTarget(null);
    setDeleteTarget(entry);
  }

  function removeStoryFromLists(storyId: number) {
    setStories((prev) => prev.filter((entry) => entry.story.id !== storyId));
    setLiked((prev) => prev.filter((entry) => entry.story.id !== storyId));
    try {
      sessionStorage.removeItem(`bf:external-story:${storyId}`);
    } catch {
      /* ignore storage errors */
    }
  }

  async function submitDelete() {
    if (!deleteTarget || deleteBusy) return;
    if (!online) {
      pushFlash('error', 'Deleting community stories needs an internet connection.');
      return;
    }
    const storyId = deleteTarget.story.id;
    const title =
      deleteTarget.story.titleEn || deleteTarget.story.titleZh || `story ${storyId}`;
    setDeleteBusy(true);
    try {
      await api.deleteCommunityStory(storyId);
      removeStoryFromLists(storyId);
      setDeleteTarget(null);
      pushFlash('info', `Deleted “${title}”.`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        removeStoryFromLists(storyId);
        setDeleteTarget(null);
        pushFlash('info', 'That story was already removed.');
      } else {
        const message =
          err instanceof ApiError && err.status === 403
            ? err.message
            : 'Could not delete that story.';
        pushFlash('error', message);
      }
    } finally {
      setDeleteBusy(false);
    }
  }

  async function submitReport() {
    if (!reportTarget || reportBusy) return;
    setReportBusy(true);
    try {
      await api.reportStory(
        reportTarget.story.id,
        reportReason,
        reportDetails.trim() || undefined,
      );
      pushFlash('info', 'Thanks — this story has been reported.');
      setReportTarget(null);
      setReportDetails('');
    } catch {
      pushFlash('error', 'Could not report that story.');
    } finally {
      setReportBusy(false);
    }
  }

  async function blockAuthor(username: string) {
    if (!signedIn) {
      pushFlash('error', 'Sign in to block authors in community stories.');
      return;
    }
    try {
      await api.blockAuthor(username);
      setStories((prev) => prev.filter((entry) => entry.author_username !== username));
      setLiked((prev) => prev.filter((entry) => entry.author_username !== username));
      pushFlash('info', `Blocked @${username}. Their stories are hidden.`);
    } catch {
      pushFlash('error', 'Could not block that author.');
    }
  }

  return (
    <AppShell activeNav="library">
      <div id="community-page" className="space-y-5 py-1">
        <header id="community-header" className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Brand id="community-brand" size="sm" to={languagePath(language, '/')} />
                <span className="h-3.5 w-px shrink-0 bg-base-content/20"></span>
                <p className="truncate text-[0.68rem] font-semibold uppercase tracking-[0.2em] text-primary">
                  Community
                </p>
              </div>
              <h1 className="mt-1 truncate text-2xl font-semibold tracking-tight">
                Community stories
              </h1>
            </div>

            <Link
              id="community-create-link"
              to={languagePath(language, '/custom')}
              className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-content shadow-sm transition-transform duration-150 hover:brightness-105 active:scale-95"
            >
              <Icon name="hero-sparkles" className="size-4" />
              Create
            </Link>
          </div>
          <p className="text-sm leading-relaxed text-base-content/65">
            Original stories generated by learners from their own word lists.
          </p>
          <Link
            id="community-offline-packs-link"
            to={languagePath(language, '/settings#offline-packs-section')}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-base-300/70 bg-base-200/50 px-3 py-1.5 text-xs font-semibold text-base-content/70 transition-colors hover:bg-base-200"
          >
            <Icon name="hero-arrow-down-tray" className="size-4" />
            Save community stories offline
          </Link>
        </header>

        <nav
          id="community-hsk-filters"
          aria-label={language === 'zh' ? 'Filter community stories by HSK level' : 'Filter community stories by level'}
          className="flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <button
            type="button"
            id="community-filter-hsk-all"
            onClick={() => setSelectedLevel(null)}
            aria-pressed={selectedLevel == null ? 'true' : 'false'}
            className={filterPillClass(selectedLevel == null)}
          >
            All
          </button>
          {levels.map((level) => (
            <button
              key={level}
              type="button"
              id={`community-filter-hsk-${level}`}
              onClick={() => setSelectedLevel(level)}
              aria-pressed={selectedLevel === level ? 'true' : 'false'}
              className={filterPillClass(selectedLevel === level)}
            >
              {levelLabel(language, level)}
            </button>
          ))}
        </nav>

        {error && (
          <div
            id="community-error"
            role="alert"
            className="flex items-start gap-2.5 rounded-2xl border border-error/30 bg-error/10 px-3 py-2.5 text-xs leading-relaxed text-error"
          >
            <Icon name="hero-exclamation-circle" className="mt-0.5 size-4 shrink-0" />
            <span className="min-w-0 flex-1">Could not load community stories. {error}</span>
            <button
              type="button"
              id="community-retry"
              onClick={() => void load()}
              className="shrink-0 rounded-full border border-error/40 bg-base-100/40 px-3 py-1.5 text-xs font-semibold text-error"
            >
              Retry
            </button>
          </div>
        )}

        {deleteTarget ? (
          <section
            id="community-delete-panel"
            role="alertdialog"
            aria-label="Delete community story"
            className="space-y-3 rounded-2xl border border-error/30 bg-error/5 p-4 shadow-sm"
          >
            <div>
              <h2 className="text-sm font-semibold text-error">Delete story</h2>
              <p className="mt-0.5 text-xs leading-relaxed text-base-content/60">
                Delete “{deleteTarget.story.titleEn || deleteTarget.story.titleZh}” by @
                {deleteTarget.author_username || 'learner'}? This removes it from the community
                permanently and cannot be undone.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                id="community-delete-confirm"
                disabled={deleteBusy}
                onClick={() => void submitDelete()}
                className="inline-flex min-h-11 items-center justify-center rounded-2xl bg-error px-4 py-2 text-xs font-semibold text-error-content disabled:opacity-50"
              >
                {deleteBusy ? 'Deleting…' : 'Delete story'}
              </button>
              <button
                type="button"
                id="community-delete-cancel"
                disabled={deleteBusy}
                onClick={() => setDeleteTarget(null)}
                className="inline-flex min-h-11 items-center justify-center rounded-2xl border border-base-300 bg-base-100/50 px-4 py-2 text-xs font-semibold text-base-content/75"
              >
                Cancel
              </button>
            </div>
          </section>
        ) : null}

        {reportTarget ? (
          <section
            id="community-report-panel"
            role="region"
            aria-label="Report community story"
            className="space-y-3 rounded-2xl border border-error/30 bg-error/5 p-4 shadow-sm"
          >
            <div>
              <h2 className="text-sm font-semibold text-error">Report story</h2>
              <p className="mt-0.5 text-xs leading-relaxed text-base-content/60">
                Reporting “{reportTarget.story.titleEn || reportTarget.story.titleZh}” by @
                {reportTarget.author_username || 'learner'}. Reports are reviewed by moderators.
              </p>
            </div>
            <div className="space-y-2">
              <label htmlFor="community-report-reason" className="block text-xs font-medium text-base-content/75">
                Reason
              </label>
              <select
                id="community-report-reason"
                value={reportReason}
                onChange={(event) => setReportReason(event.target.value)}
                className="w-full select"
              >
                <option value="offensive">Offensive or inappropriate</option>
                <option value="harmful">Harmful or unsafe</option>
                <option value="spam">Spam</option>
                <option value="inaccurate">Inaccurate content</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div className="space-y-2">
              <label htmlFor="community-report-details" className="block text-xs font-medium text-base-content/75">
                Additional details (optional)
              </label>
              <textarea
                id="community-report-details"
                rows={2}
                maxLength={1000}
                value={reportDetails}
                onChange={(event) => setReportDetails(event.target.value)}
                className="w-full textarea"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                id="community-report-submit"
                disabled={reportBusy}
                onClick={() => void submitReport()}
                className="inline-flex min-h-11 items-center justify-center rounded-2xl bg-error px-4 py-2 text-xs font-semibold text-error-content disabled:opacity-50"
              >
                {reportBusy ? 'Submitting…' : 'Submit report'}
              </button>
              <button
                type="button"
                id="community-report-cancel"
                disabled={reportBusy}
                onClick={() => {
                  setReportTarget(null);
                  setReportDetails('');
                }}
                className="inline-flex min-h-11 items-center justify-center rounded-2xl border border-base-300 bg-base-100/50 px-4 py-2 text-xs font-semibold text-base-content/75"
              >
                Cancel
              </button>
            </div>
          </section>
        ) : null}

        {loading && (
          <p id="community-loading" className="py-6 text-center text-xs text-base-content/55">
            Loading community stories…
          </p>
        )}

        {signedIn && (
          <section id="community-liked-section" className="space-y-3">
            <div className="flex items-end justify-between gap-3 px-0.5">
              <h2 className="text-xs font-semibold uppercase tracking-[0.22em] text-base-content/55">
                Liked stories
              </h2>
              <p
                id="community-liked-count"
                className="text-xs font-medium tabular-nums text-base-content/45"
              >
                {likedCountLabel(filteredLiked.length)}
              </p>
            </div>

            <div id="community-liked-list" className="space-y-3">
              {filteredLiked.map((entry) => (
                <StoryCard
                  key={entry.story.id}
                  entry={entry}
                  prefix="community-liked-story"
                  upvotePrefix="community-liked-upvote"
                  onUpvote={(id) => void handleUpvote(id)}
                  onReport={openReport}
                  onBlockAuthor={(username) => void blockAuthor(username)}
                  onDelete={openDelete}
                />
              ))}
            </div>

            {filteredLiked.length === 0 && (
              <div
                id="community-liked-empty"
                className="rounded-2xl border border-dashed border-base-300 bg-base-200/30 px-4 py-5 text-center"
              >
                <Icon name="hero-arrow-up" className="mx-auto size-5 text-base-content/30" />
                <p className="mt-2 text-xs leading-relaxed text-base-content/55">
                  Stories you like will appear here.
                </p>
              </div>
            )}
          </section>
        )}

        <div className="flex items-end justify-between gap-3 px-0.5">
          <h2 className="text-xs font-semibold uppercase tracking-[0.22em] text-base-content/55">
            Latest
          </h2>
          <p id="community-count" className="text-xs font-medium tabular-nums text-base-content/45">
            {countLabel(filteredStories.length)}
          </p>
        </div>

        <div id="community-list" className="space-y-3">
          {filteredStories.map((entry) => (
            <StoryCard
              key={entry.story.id}
              entry={entry}
              prefix="community-story"
              upvotePrefix="community-upvote"
              onUpvote={(id) => void handleUpvote(id)}
              onReport={openReport}
              onBlockAuthor={(username) => void blockAuthor(username)}
              onDelete={openDelete}
            />
          ))}
        </div>

        {!loading && !error && filteredStories.length === 0 && (
          <div
            id="community-empty"
            className="rounded-3xl border border-dashed border-base-300 bg-base-200/40 px-5 py-10 text-center"
          >
            <Icon name="hero-users" className="mx-auto size-8 text-base-content/35" />
            <p className="mt-3 text-sm font-medium text-base-content/75">
              No community stories yet
            </p>
            <p className="mt-1 text-xs leading-relaxed text-base-content/50">
              Be the first to generate a story from your own word list.
            </p>
            <Link
              id="community-empty-create-link"
              to={languagePath(language, '/custom')}
              className="mt-4 inline-flex min-h-11 items-center rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-content"
            >
              Create a story
            </Link>
          </div>
        )}
      </div>
    </AppShell>
  );
}
