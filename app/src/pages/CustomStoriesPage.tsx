import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { languagePath, levelLabel } from '../lib/languages';
import { Link } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { Icon } from '../components/Icon';
import { CustomStoryHeader } from '../components/community/CustomStoryHeader';
import { CustomTermsGate } from '../components/community/CustomTermsGate';
import { useTermsAccepted } from '../components/community/terms';
import { storeExternalStory } from '../components/community/storyStorage';
import {
  formatLabel,
  kindLabel,
  statusBadgeClass,
  statusLabel,
  storyLengthLabelForTokens,
  vocabLabel,
} from '../components/community/customHelpers';
import { api, errorMessage, type CustomStoryRequest } from '../lib/api';
import type { Story } from '../lib/types';
import { useApp } from '../lib/store';

const POLL_INTERVAL_MS = 2500;

function storyTitle(story: Story | undefined): string | null {
  if (!story) return null;
  if (story.titleEn && story.titleEn.trim()) return story.titleEn;
  if (story.titleZh && story.titleZh.trim()) return story.titleZh;
  return null;
}

export function CustomStoriesPage() {
  const { user, setCredits, language } = useApp();
  const { accepted, accept } = useTermsAccepted();
  const [requests, setRequests] = useState<CustomStoryRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [storyMap, setStoryMap] = useState<Record<number, Story>>({});
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await api.customRequests(10);
        if (!mountedRef.current) return;
        setRequests(res.requests || []);
        if (typeof res.credits === 'number') setCredits(res.credits);
        setError(null);
      } catch (err) {
        if (!mountedRef.current) return;
        setError(errorMessage(err) || 'Could not load your custom stories.');
      } finally {
        if (!silent && mountedRef.current) setLoading(false);
      }
    },
    [setCredits],
  );

  useEffect(() => {
    if (accepted) void load();
  }, [accepted, load]);

  const hasPending = requests.some(
    (request) => request.status === 'queued' || request.status === 'processing',
  );

  useEffect(() => {
    if (!accepted || !hasPending) return;
    const timer = setInterval(() => {
      void load(true);
    }, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [accepted, hasPending, load]);

  const publishedIds = useMemo(
    () =>
      Array.from(
        new Set(
          requests
            .filter((r) => r.status === 'published' && r.storyId != null)
            .map((r) => r.storyId as number),
        ),
      ).sort((a, b) => a - b),
    [requests],
  );
  const missingKey = publishedIds.filter((id) => !(id in storyMap)).join(',');

  useEffect(() => {
    if (!missingKey) return;
    let active = true;
    const ids = missingKey.split(',').map(Number);
    api
      .communityStories()
      .then((res) => {
        if (!active) return;
        const next: Record<number, Story> = {};
        for (const entry of res?.stories || []) {
          const story = entry?.story;
          if (story && ids.includes(story.id)) {
            next[story.id] = story;
            storeExternalStory(story);
          }
        }
        if (Object.keys(next).length > 0) {
          setStoryMap((prev) => ({ ...prev, ...next }));
        }
      })
      .catch(() => {
        /* link still navigates; reader can report missing story */
      });
    return () => {
      active = false;
    };
  }, [missingKey]);

  const credits = user?.credits ?? 0;

  return (
    <AppShell activeNav="library">
      <div id="custom-story-page" className="space-y-6 py-1">
        <CustomStoryHeader credits={credits} />

        {accepted ? (
          <>
            {error && (
              <div
                id="custom-load-error"
                role="alert"
                className="flex items-start gap-2.5 rounded-2xl border border-error/30 bg-error/10 px-3 py-2.5 text-xs leading-relaxed text-error"
              >
                <Icon name="hero-exclamation-circle" className="mt-0.5 size-4 shrink-0" />
                <span className="min-w-0 flex-1">{error}</span>
                <button
                  type="button"
                  id="custom-load-retry"
                  onClick={() => void load()}
                  className="shrink-0 rounded-full border border-error/40 bg-base-100/40 px-3 py-1.5 text-xs font-semibold text-error"
                >
                  Retry
                </button>
              </div>
            )}

            <section id="custom-stories-step" className="space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">
                    Step 3 of 3
                  </p>
                  <h2 className="mt-1 text-lg font-semibold tracking-tight">
                    Your custom stories
                  </h2>
                  <p className="mt-1 text-sm leading-relaxed text-base-content/65">
                    Generation runs in the background and updates here automatically.
                  </p>
                </div>
                <Link
                  to={languagePath(language, '/custom')}
                  id="custom-create-another"
                  className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-content shadow-sm transition-transform duration-150 hover:brightness-105 active:scale-95"
                >
                  <Icon name="hero-plus" className="size-4" />
                  Create another
                </Link>
              </div>

              <div className="flex items-end justify-between gap-3 px-0.5">
                <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-base-content/55">
                  Requests
                </h3>
                {requests.length > 0 && (
                  <Link
                    to={languagePath(language, '/community')}
                    className="text-xs font-medium text-primary hover:underline"
                  >
                    Community gallery
                  </Link>
                )}
              </div>

              <div id="custom-request-list" className="space-y-2">
                {loading && requests.length === 0 && (
                  <p id="custom-requests-loading" className="py-4 text-center text-xs text-base-content/55">
                    Loading your custom stories…
                  </p>
                )}

                {!loading && requests.length === 0 && (
                  <div
                    id="custom-requests-empty"
                    className="rounded-2xl border border-dashed border-base-300 bg-base-200/30 px-4 py-6 text-center text-xs text-base-content/55"
                  >
                    No custom stories yet. Create one above to get started.
                  </div>
                )}

                {requests.map((request) => {
                  const story = request.storyId != null ? storyMap[request.storyId] : undefined;
                  const title = storyTitle(story);
                  return (
                    <article
                      key={request.id}
                      id={`custom-request-${request.id}`}
                      className="rounded-2xl border border-base-300/70 bg-base-200/40 p-3.5 shadow-sm"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded-full bg-base-200 px-2 py-0.5 text-[0.68rem] font-semibold text-base-content/60">
                              {kindLabel(request.kind)}
                            </span>
                            <span className="rounded-full bg-base-200 px-2 py-0.5 text-[0.68rem] font-semibold text-base-content/60">
                              {formatLabel(request.format)}
                            </span>
                            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[0.68rem] font-semibold text-primary">
                              {levelLabel(language, request.hskLevel)}
                            </span>
                            <span
                              id={`custom-request-length-${request.id}`}
                              className="rounded-full bg-base-200 px-2 py-0.5 text-[0.68rem] font-semibold text-base-content/60"
                            >
                              {storyLengthLabelForTokens(request.maxStoryTokens)}
                            </span>
                            <span className="rounded-full bg-base-200 px-2 py-0.5 text-[0.68rem] font-semibold text-base-content/60">
                              ≤ {request.maxStoryTokens} tokens
                            </span>
                            <span
                              id={`custom-request-status-${request.id}`}
                              className={`inline-flex items-center gap-1 rounded-full text-[0.68rem] font-semibold ${statusBadgeClass(request.status)}`}
                            >
                              {request.status === 'processing' && (
                                <Icon name="hero-arrow-path" className="size-3 animate-spin" />
                              )}
                              {statusLabel(request.status)}
                            </span>
                            {request.kind !== 'known_words' && (
                              <span className="text-[0.68rem] text-base-content/50">
                                {vocabLabel(request.vocabPreference, language)}
                              </span>
                            )}
                          </div>

                          {request.title != null && request.title !== '' && (
                            <p
                              id={`custom-request-title-${request.id}`}
                              className="truncate text-sm font-semibold text-base-content"
                            >
                              {request.title}
                            </p>
                          )}

                          {request.kind !== 'word_list' &&
                            request.prompt != null &&
                            request.prompt !== '' && (
                              <p
                                id={`custom-request-prompt-${request.id}`}
                                className="line-clamp-2 text-xs leading-relaxed text-base-content/60"
                              >
                                {request.prompt}
                              </p>
                            )}

                          {request.kind === 'word_list' && (
                            <div className="flex flex-wrap gap-1">
                              {(request.wordList || []).slice(0, 8).map((word, i) => (
                                <span
                                  key={`${word}-${i}`}
                                  className="font-cjk rounded-md bg-base-100/70 px-1.5 py-0.5 text-[0.7rem] text-base-content/70 ring-1 ring-base-300/60"
                                >
                                  {word}
                                </span>
                              ))}
                              {(request.wordList || []).length > 8 && (
                                <span className="text-[0.7rem] text-base-content/45">
                                  +{(request.wordList || []).length - 8}
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        {request.status === 'published' && request.storyId != null && (
                          <Link
                            id={`custom-request-link-${request.id}`}
                            to={languagePath(language, `/stories/${request.storyId}`)}
                            state={story ? { story } : undefined}
                            onClick={() => {
                              if (story) storeExternalStory(story);
                            }}
                            className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full bg-primary px-3.5 py-2 text-xs font-semibold text-primary-content shadow-sm transition-transform hover:brightness-105 active:scale-95"
                          >
                            {title || 'Read story'}
                            <Icon name="hero-arrow-right" className="size-3.5" />
                          </Link>
                        )}
                      </div>

                      {request.status === 'failed' && request.error && (
                        <p
                          id={`custom-request-error-${request.id}`}
                          className="mt-2 rounded-xl bg-error/10 px-2.5 py-2 text-xs leading-relaxed text-error"
                        >
                          {String(request.error).slice(0, 400)}
                        </p>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          </>
        ) : (
          <CustomTermsGate onAccepted={accept} />
        )}
      </div>
    </AppShell>
  );
}
