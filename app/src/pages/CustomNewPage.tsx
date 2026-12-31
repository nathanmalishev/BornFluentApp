import { useCallback, useEffect, useMemo, useState } from 'react';
import { languagePath } from '../lib/languages';
import { Link } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { Icon } from '../components/Icon';
import { CustomStoryHeader } from '../components/community/CustomStoryHeader';
import { CustomTermsGate } from '../components/community/CustomTermsGate';
import { useTermsAccepted } from '../components/community/terms';
import { api, errorMessage, type CustomStoryRequest } from '../lib/api';
import { useApp } from '../lib/store';

export function CustomNewPage() {
  const { user, setCredits, dictionary, wordProgress, language } = useApp();
  const appLanguage = language;
  const { accepted, accept } = useTermsAccepted();
  const [requests, setRequests] = useState<CustomStoryRequest[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.customRequests(10);
      setRequests(res.requests || []);
      if (typeof res.credits === 'number') setCredits(res.credits);
    } catch (err) {
      setError(errorMessage(err) || 'Could not load your custom stories.');
    } finally {
      setLoading(false);
    }
  }, [setCredits]);

  useEffect(() => {
    if (accepted) void load();
  }, [accepted, load]);

  const knownWordCount = useMemo(() => {
    const entries = Object.values(wordProgress);
    let count = 0;
    for (const progress of entries) {
      if (!progress || progress.status === 'new') continue;
      const entry = dictionary.byId.get(progress.dictionaryEntryId);
      if (entry && typeof entry.hskLevel === 'number' && entry.hskLevel <= (language === 'ru' ? 6 : 9)) count += 1;
    }
    return count;
  }, [wordProgress, dictionary, language]);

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

            <section id="custom-kind-step" className="space-y-4">
              <div className="rounded-3xl border border-base-300/70 bg-base-200/40 p-4 shadow-sm sm:p-5">
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">
                  Step 1 of 3
                </p>
                <h2 className="mt-1 text-lg font-semibold tracking-tight">
                  What kind of story?
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-base-content/65">
                  Pick a starting point for your custom story.
                </p>

                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  <Link
                    to={languagePath(language, '/custom/new/prompt')}
                    id="custom-kind-prompt"
                    className="group flex min-h-32 flex-col items-start gap-2 rounded-2xl border border-base-300/70 bg-base-100/40 p-4 text-left transition-all duration-150 hover:border-primary/40 hover:bg-primary/5 active:scale-[0.98]"
                  >
                    <span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                      <Icon name="hero-chat-bubble-left-right" className="size-5" />
                    </span>
                    <span className="text-sm font-semibold text-base-content">Prompt</span>
                    <span className="text-xs leading-relaxed text-base-content/55">
                      Describe a scenario or idea and we'll write the story.
                    </span>
                  </Link>

                  <Link
                    to={languagePath(language, '/custom/new/word_list')}
                    id="custom-kind-word_list"
                    className="group flex min-h-32 flex-col items-start gap-2 rounded-2xl border border-base-300/70 bg-base-100/40 p-4 text-left transition-all duration-150 hover:border-primary/40 hover:bg-primary/5 active:scale-[0.98]"
                  >
                    <span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                      <Icon name="hero-rectangle-stack" className="size-5" />
                    </span>
                    <span className="text-sm font-semibold text-base-content">
                      Custom Word List
                    </span>
                    <span className="text-xs leading-relaxed text-base-content/55">
                      {language === 'ru'
                        ? 'Give us your own Russian words or phrases as a pool.'
                        : 'Give us your own Chinese words or phrases as a pool.'}
                    </span>
                  </Link>

                  <Link
                    to={languagePath(language, '/custom/new/known_words')}
                    id="custom-kind-known_words"
                    className="group flex min-h-32 flex-col items-start gap-2 rounded-2xl border border-base-300/70 bg-base-100/40 p-4 text-left transition-all duration-150 hover:border-primary/40 hover:bg-primary/5 active:scale-[0.98]"
                  >
                    <span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                      <Icon name="hero-check-badge" className="size-5" />
                    </span>
                    <span className="flex items-center gap-1.5 text-sm font-semibold text-base-content">
                      My Word List only
                      <span className="rounded-full bg-base-200 px-1.5 py-0.5 text-[0.65rem] font-semibold tabular-nums text-base-content/60">
                        {knownWordCount}
                      </span>
                    </span>
                    <span className="text-xs leading-relaxed text-base-content/55">
                      Pick a category from your word list and add an optional prompt.
                    </span>
                  </Link>
                </div>
              </div>

              {!loading && requests.length > 0 && (
                <div>
                  <Link
                    to={languagePath(language, '/custom/stories')}
                    id="custom-view-stories"
                    className="flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl border border-base-300/70 bg-base-200/40 px-4 py-3 text-left transition-colors hover:border-primary/35 hover:bg-base-200/70"
                  >
                    <span className="flex items-center gap-3">
                      <span className="flex size-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                        <Icon name="hero-folder-open" className="size-4" />
                      </span>
                      <span className="text-sm font-semibold text-base-content">
                        Your custom stories
                      </span>
                    </span>
                    <Icon name="hero-arrow-right" className="size-4 text-base-content/45" />
                  </Link>
                </div>
              )}
            </section>
          </>
        ) : (
          <CustomTermsGate onAccepted={accept} />
        )}
      </div>
    </AppShell>
  );
}
