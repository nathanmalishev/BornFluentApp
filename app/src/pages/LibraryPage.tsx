import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { languageConfig, languagePath, levelLabel } from '../lib/languages';
import { Link, useSearchParams } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { Brand } from '../components/Brand';
import { Icon } from '../components/Icon';
import { useApp } from '../lib/store';
import { api, ApiError } from '../lib/api';
import type { CommunityStory } from '../lib/types';
import { StoryCard } from '../components/library/StoryCard';
import { warmStorySearchIndex } from '../components/library/search';
import { storeExternalStory } from '../components/community/storyStorage';
import {
  buildCard,
  buildCommunityCard,
  continueSelection,
  filterCards,
  newShelfData,
  orderedProgressRecords,
  sortCards,
  sortCommunityShelf,
  targetLevelFromProgress,
} from '../components/library/model';
import {
  LIBRARY_PER_PAGE,
  browsePath,
  canonicalParamsMap,
  countLabel,
  encodeParamMap,
  incomingParamsMap,
  normalizeQuery,
  paramsEqual,
  parseCategory,
  parseLevel,
  parsePage,
  searchRankLabel,
  type LibraryCategory,
  type LibraryState,
} from '../components/library/params';
import {
  LIBRARY_ACTION_CLASS,
  categoryPillClass,
  categoryTileClass,
  filterPillClass,
  levelDotClass,
  levelGradient,
} from '../components/library/styles';
import type { LibraryCard } from '../components/library/types';
import { StreakGoalCard } from '../components/retention/StreakGoalCard';
import { useDailyChallengeRecord } from '../components/retention/useDailyChallengeRecord';

export function LibraryPage() {
  const {
    catalog,
    dictionary,
    signedIn,
    user,
    storyStats,
    getStoryProgress,
    storyProgress,
    wordProgress,
    pushFlash,
    refreshFromServer,
    streak,
    goalProgress,
    activitySummary, language } = useApp();
  const config = languageConfig(language);
  const [searchParams, setSearchParams] = useSearchParams();
  const dailyChallenge = useDailyChallengeRecord(user?.id, undefined, language);

  const [communityEntries, setCommunityEntries] = useState<CommunityStory[]>([]);
  const [communityLevels, setCommunityLevels] = useState<number[]>([]);
  const [myPublishedStoryIds, setMyPublishedStoryIds] = useState<Set<number>>(new Set());

  // Background refresh: pull the latest reading/vocabulary progress.
  useEffect(() => {
    void refreshFromServer();
  }, [refreshFromServer]);

  // Best-effort community data; offline/failures fall back to local content.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await api.communityStories();
        if (cancelled) return;
        setCommunityEntries(Array.isArray(res?.stories) ? res.stories : []);
      } catch (err) {
        if (cancelled) return;
        setCommunityEntries([]);
        if (!(err instanceof ApiError) || err.status !== 0) {
          pushFlash('error', 'Could not load community stories.');
        }
      }
      try {
        const res = await api.communityLevels();
        if (cancelled) return;
        const levels = Array.isArray(res?.levels)
          ? res.levels
              .map((item) => item?.level)
              .filter(
                (level): level is number =>
                  typeof level === 'number' && Number.isInteger(level),
              )
          : [];
        setCommunityLevels(levels);
      } catch {
        if (cancelled) return;
        setCommunityLevels([]);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pushFlash]);

  // Published custom requests authored by the signed-in user (best effort).
  useEffect(() => {
    let cancelled = false;
    if (!signedIn) {
      setMyPublishedStoryIds(new Set());
      return;
    }
    api
      .customRequests(50)
      .then((res) => {
        if (cancelled) return;
        const ids = new Set<number>();
        for (const request of res?.requests || []) {
          if (request?.status === 'published' && typeof request.storyId === 'number') {
            ids.add(request.storyId);
          }
        }
        setMyPublishedStoryIds(ids);
      })
      .catch(() => {
        if (cancelled) return;
        setMyPublishedStoryIds(new Set());
      });
    return () => {
      cancelled = true;
    };
  }, [signedIn, user?.id]);

  // Warm the search index during idle time so the first search doesn't build
  // it on the input-latency critical path.
  useEffect(() => {
    const storyList = [
      ...catalog.officialStories,
      ...communityEntries.map((entry) => entry.story),
    ];
    const run = () => warmStorySearchIndex(storyList, dictionary.byId);
    const idle = (globalThis as any).requestIdleCallback as
      | ((cb: () => void, opts?: { timeout: number }) => number)
      | undefined;
    if (typeof idle === 'function') {
      const id = idle(run, { timeout: 1500 });
      return () => (globalThis as any).cancelIdleCallback?.(id);
    }
    const timer = setTimeout(run, 500);
    return () => clearTimeout(timer);
  }, [catalog.officialStories, communityEntries, dictionary.byId]);

  // ---- URL state ---------------------------------------------------------
  const q = normalizeQuery(searchParams.get('q'));
  const category = parseCategory(searchParams.get('category'), signedIn);
  const level = parseLevel(searchParams.get('level'), language);
  const requestedPage = parsePage(searchParams.get('page'));

  const urlStateRef = useRef<LibraryState>({ q, level, category, page: requestedPage });
  urlStateRef.current = { q, level, category, page: requestedPage };

  const updateParams = useCallback(
    (patch: Partial<LibraryState>) => {
      const current = urlStateRef.current;
      const next: LibraryState = {
        q: patch.q !== undefined ? patch.q : current.q,
        level: patch.level !== undefined ? patch.level : current.level,
        category: patch.category !== undefined ? patch.category : current.category,
        page: patch.page !== undefined ? patch.page : current.page,
      };
      urlStateRef.current = next;
      setSearchParams(new URLSearchParams(encodeParamMap(canonicalParamsMap(next))), {
        replace: true,
      });
    },
    [setSearchParams],
  );

  // ---- Catalogue cards ---------------------------------------------------
  const cardContext = useMemo(
    () => ({
      signedIn,
      user: user ? { id: user.id, username: user.username } : null,
      getStoryProgress,
      storyStats,
      wordProgress,
      myPublishedStoryIds,
    }),
    [signedIn, user, getStoryProgress, storyStats, wordProgress, myPublishedStoryIds, storyProgress],
  );

  const officialCards = useMemo(
    () =>
      catalog.officialStories.map((story) =>
        buildCard(story, 'official', {}, cardContext),
      ),
    // storyProgress is included so memo recomputes when progress changes.
    [catalog.officialStories, cardContext, storyProgress],
  );

  const communityCards = useMemo(
    () => communityEntries.map((entry) => buildCommunityCard(entry, cardContext)),
    [communityEntries, cardContext],
  );

  const allCards = useMemo(
    () => sortCards([...officialCards, ...communityCards]),
    [officialCards, communityCards],
  );

  const levels = useMemo(() => {
    const levelSet = new Set<number>(catalog.levels);
    for (const communityLevel of communityLevels) {
      if (Number.isInteger(communityLevel) && communityLevel >= 1 && communityLevel <= 9) {
        levelSet.add(communityLevel);
      }
    }
    for (const entry of communityEntries) {
      const hskLevel = entry.story?.hskLevel;
      if (typeof hskLevel === 'number' && Number.isInteger(hskLevel)) {
        levelSet.add(hskLevel);
      }
    }
    return Array.from(levelSet).sort((a, b) => a - b);
  }, [catalog.levels, communityLevels, communityEntries]);

  const allStoryById = useMemo(() => {
    const map = new Map(catalog.storyById);
    for (const entry of communityEntries) {
      if (entry.story) map.set(entry.story.id, entry.story);
    }
    return map;
  }, [catalog.storyById, communityEntries]);

  const progressRecords = useMemo(
    () => (signedIn ? orderedProgressRecords(storyProgress) : []),
    [signedIn, storyProgress],
  );

  const { hero: continueHero, rest: continueRest } = useMemo(
    () => continueSelection(progressRecords, allCards),
    [progressRecords, allCards],
  );

  const targetLevel = useMemo(
    () => targetLevelFromProgress(progressRecords, allStoryById),
    [progressRecords, allStoryById],
  );

  const newShelf = useMemo(
    () => newShelfData(officialCards, targetLevel, language),
    [officialCards, targetLevel, language],
  );

  const communityShelfCards = useMemo(
    () => sortCommunityShelf(communityCards).slice(0, 6),
    [communityCards],
  );

  // ---- Filtering & pagination -------------------------------------------
  const filteredCards = useMemo(
    () => filterCards(allCards, category, level, q, dictionary.byId),
    [allCards, category, level, q, dictionary],
  );
  const totalCount = filteredCards.length;
  const pageCount = Math.max(1, Math.ceil(totalCount / LIBRARY_PER_PAGE));
  const page = Math.min(Math.max(requestedPage, 1), pageCount);
  const visibleCards = filteredCards.slice(0, page * LIBRARY_PER_PAGE);
  const hasMore = page < pageCount;
  const empty = totalCount === 0;
  const filtering = q !== '' || level !== null || category !== 'all';

  // Canonicalize the URL like `handle_params/3` (replace history).
  useEffect(() => {
    const { params: incoming, unknown } = incomingParamsMap(
      Array.from(searchParams.entries()),
    );
    const canonical = canonicalParamsMap({ q, level, category, page });
    if (unknown || !paramsEqual(canonical, incoming)) {
      setSearchParams(new URLSearchParams(encodeParamMap(canonical)), { replace: true });
    }
  }, [searchParams, q, level, category, page, setSearchParams, signedIn]);

  // ---- Search input (short debounce keeps typing snappy) -----------------
  const [searchInput, setSearchInput] = useState(q);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setSearchInput(q);
  }, [q]);

  const clearDebounce = useCallback(() => {
    if (debounceRef.current !== null) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
  }, []);

  useEffect(() => () => clearDebounce(), [clearDebounce]);

  const applySearch = useCallback(
    (raw: string) => {
      updateParams({ q: normalizeQuery(raw), page: 1 });
    },
    [updateParams],
  );

  const onSearchChange = (value: string) => {
    setSearchInput(value);
    clearDebounce();
    debounceRef.current = setTimeout(() => {
      debounceRef.current = null;
      applySearch(value);
    }, 100);
  };

  const onSearchSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    clearDebounce();
    applySearch(searchInput);
  };

  const clearSearch = () => {
    clearDebounce();
    setSearchInput('');
    updateParams({ q: '', page: 1 });
  };

  const clearFilters = () => {
    clearDebounce();
    setSearchInput('');
    updateParams({ q: '', level: null, category: 'all', page: 1 });
  };

  const scrollToBrowse = useCallback(() => {
    const run = () => {
      const target = document.getElementById('browse-stories');
      if (!target) return;
      const reduced =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (typeof (target as HTMLElement).scrollIntoView === 'function') {
        target.scrollIntoView({
          behavior: reduced ? 'auto' : 'smooth',
          block: 'start',
        });
      }
    };
    if (
      typeof window !== 'undefined' &&
      typeof window.requestAnimationFrame === 'function'
    ) {
      window.requestAnimationFrame(() => window.requestAnimationFrame(run));
    } else {
      setTimeout(run, 0);
    }
  }, []);

  const filterCategory = (value: LibraryCategory) => {
    updateParams({ category: parseCategory(value, signedIn), page: 1 });
  };

  const selectCategory = (value: LibraryCategory) => {
    updateParams({ category: parseCategory(value, signedIn), page: 1 });
    scrollToBrowse();
  };

  const filterHsk = (value: string | number | null) => {
    updateParams({ level: parseLevel(value, language), page: 1 });
  };

  const selectNewShelf = () => {
    updateParams({
      q: '',
      level: parseLevel(newShelf.shelfLevel ?? 'all', language),
      category: 'official',
      page: 1,
    });
    scrollToBrowse();
  };

  const categoryGridClass = signedIn ? 'sm:grid-cols-3' : 'sm:grid-cols-2';
  const heroTitleEnPresent =
    continueHero !== null &&
    continueHero.titleEn !== null &&
    continueHero.titleEn !== undefined &&
    continueHero.titleEn !== '';

  return (
    <AppShell
      activeNav="library"
      mainClass="mx-auto w-full max-w-5xl flex-1 px-4 pt-5 pb-28 sm:px-6"
    >
      <div id="library-page" className="space-y-8 py-1">
        <header id="library-header" className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              <Brand id="library-brand" size="sm" />
              <span className="h-3.5 w-px shrink-0 bg-base-content/20"></span>
              <p className="truncate text-[0.68rem] font-semibold uppercase tracking-[0.2em] text-primary">
                {language === 'ru' ? 'Stories' : '读故事'}
              </p>
            </div>

            {signedIn ? (
              <Link
                id="library-account-link"
                to={languagePath(language, '/account')}
                aria-label="Account"
                className="flex size-11 shrink-0 items-center justify-center rounded-full border border-base-300/70 bg-base-200/60 text-primary transition-colors hover:bg-base-300"
              >
                <Icon name="hero-user-circle" className="size-6" />
              </Link>
            ) : (
              <Link
                id="library-sign-in"
                to={languagePath(language, '/users/log-in')}
                className="flex min-h-11 shrink-0 items-center rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-content shadow-sm transition-transform duration-150 hover:brightness-105 active:scale-95"
              >
                Sign in
              </Link>
            )}
          </div>

          <div className="flex flex-col gap-1">
            <h1 className="truncate text-2xl font-semibold tracking-tight sm:text-3xl">
              {signedIn ? (
                <span id="library-greeting">
                  {config.ui.greeting}
                  {config.ui.greetingSeparator}
                  {user?.username}
                </span>
              ) : (
                <span id="library-greeting">
                  {config.ui.greeting}
                  {config.ui.greetingSeparator}reader
                </span>
              )}
            </h1>
            <p className="text-sm text-base-content/60">
              Pick up where you left off, or find your next {config.ui.targetLanguageName} story.
            </p>
          </div>
        </header>

        {continueHero && (
          <section id="library-continue-section" className="space-y-3">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-[0.68rem] font-semibold uppercase tracking-[0.2em] text-primary">
                  Continue reading
                </p>
                <h2 className="mt-0.5 text-base font-semibold tracking-tight">
                  Your story is waiting
                </h2>
              </div>
              <p className="text-xs font-medium text-base-content/45">
                {continueHero.progressPercent}%
              </p>
            </div>

            <div
              id="continue-hero"
              className="overflow-hidden rounded-3xl border border-primary/20 bg-gradient-to-br from-primary/15 via-base-200/65 to-base-200/30 p-4 shadow-sm sm:p-5"
            >
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                <Link
                  to={languagePath(language, `/stories/${continueHero.id}`)}
                  state={{ story: continueHero.story }}
                  onClick={() => storeExternalStory(continueHero.story)}
                  id={`continue-hero-link-${continueHero.id}`}
                  className="block w-full shrink-0 overflow-hidden rounded-2xl border border-base-300/50 bg-base-200 shadow-sm sm:w-56"
                >
                  {continueHero.coverUrl ? (
                    <img
                      id={`continue-hero-cover-${continueHero.id}`}
                      src={continueHero.coverUrl}
                      alt=""
                      className="aspect-[16/10] h-full w-full object-contain"
                    />
                  ) : (
                    <div
                      id={`continue-hero-cover-placeholder-${continueHero.id}`}
                      className={`flex aspect-[16/10] h-full w-full items-center justify-center bg-linear-to-br ${levelGradient(continueHero.hskLevel)}`}
                    >
                      <Icon name="hero-book-open" className="size-9 text-white/75" />
                    </div>
                  )}
                </Link>

                <div className="min-w-0 flex-1 space-y-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full bg-base-100/75 px-2 py-0.5 text-[0.65rem] font-semibold text-base-content/65">
                      {levelLabel(language, continueHero.hskLevel)}
                    </span>
                    {continueHero.source !== 'official' && (
                      <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[0.65rem] font-semibold text-primary">
                        {continueHero.sourceLabel}
                      </span>
                    )}
                  </div>

                  <div className="min-w-0">
                    <h3
                      id={`continue-hero-title-en-${continueHero.id}`}
                      className="line-clamp-2 text-lg font-semibold leading-snug tracking-tight"
                    >
                      {continueHero.titleEn || continueHero.titleZh}
                    </h3>
                    {heroTitleEnPresent && (
                      <p className="truncate font-cjk text-sm text-base-content/55">
                        {continueHero.titleZh}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span
                        id={`continue-hero-meta-${continueHero.id}`}
                        className="font-medium text-base-content/65"
                      >
                        {continueHero.progressLabel}
                      </span>
                      <span className="font-semibold tabular-nums text-primary">
                        {continueHero.progressPercent}%
                      </span>
                    </div>
                    <div
                      id={`continue-hero-progress-${continueHero.id}`}
                      role="progressbar"
                      aria-valuenow={continueHero.progressPercent}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      className="h-2 overflow-hidden rounded-full bg-base-300/60"
                    >
                      <div
                        className="h-full rounded-full bg-primary transition-all duration-300"
                        style={{ width: `${continueHero.progressPercent}%` }}
                      ></div>
                    </div>
                  </div>

                  <Link
                    to={languagePath(language, `/stories/${continueHero.id}`)}
                    state={{ story: continueHero.story }}
                    onClick={() => storeExternalStory(continueHero.story)}
                    id={`continue-hero-resume-${continueHero.id}`}
                    className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-primary px-4 py-2.5 text-sm font-semibold text-primary-content shadow-sm transition-transform duration-150 hover:brightness-105 active:scale-95 sm:w-auto"
                  >
                    <Icon name="hero-play" className="size-4" />
                    Resume
                  </Link>
                </div>
              </div>
            </div>

            {continueRest.length > 0 && (
              <div className="flex snap-x gap-3 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {continueRest.map((card) => (
                  <StoryCard
                    key={card.id}
                    card={card}
                    domId={`continue-story-card-${card.id}`}
                    prefix="continue-story"
                    variant="shelf"
                  />
                ))}
              </div>
            )}
          </section>
        )}

        <section id="library-categories" className="space-y-2.5">
          <div className="flex items-center justify-between gap-3 px-0.5">
            <h2 className="text-xs font-semibold uppercase tracking-[0.22em] text-base-content/55">
              Browse by category
            </h2>
            <span className="text-xs text-base-content/45">All in one place</span>
          </div>

          <div
            className={`flex snap-x gap-3 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:grid sm:overflow-visible sm:pb-0 ${categoryGridClass}`}
          >
            <button
              type="button"
              id="library-category-library"
              onClick={() => selectCategory('official')}
              aria-pressed={category === 'official'}
              className={categoryTileClass(category === 'official')}
            >
              <span className="flex size-10 items-center justify-center rounded-2xl bg-sky-500/15 text-sky-700 dark:text-sky-300">
                <Icon name="hero-book-open" className="size-5" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold">Library</span>
                <span className="mt-0.5 block text-xs text-base-content/55">
                  {language === 'ru' ? 'CEFR A1–C2' : 'HSK 1–9'} graded stories
                </span>
              </span>
              <span className="mt-auto block text-xs font-semibold tabular-nums text-base-content/65">
                {countLabel(officialCards.length)}
              </span>
            </button>

            <button
              type="button"
              id="library-category-community"
              onClick={() => selectCategory('community')}
              aria-pressed={category === 'community'}
              className={categoryTileClass(category === 'community')}
            >
              <span className="flex size-10 items-center justify-center rounded-2xl bg-violet-500/15 text-violet-700 dark:text-violet-300">
                <Icon name="hero-users" className="size-5" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold">Community</span>
                <span className="mt-0.5 block text-xs text-base-content/55">
                  Stories by learners
                </span>
              </span>
              <span className="mt-auto block text-xs font-semibold tabular-nums text-base-content/65">
                {countLabel(communityCards.length)}
              </span>
            </button>

            {signedIn && (
              <button
                type="button"
                id="library-category-mine"
                onClick={() => selectCategory('mine')}
                aria-pressed={category === 'mine'}
                className={categoryTileClass(category === 'mine')}
              >
                <span className="flex size-10 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                  <Icon name="hero-sparkles" className="size-5" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">My stories</span>
                  <span className="mt-0.5 block text-xs text-base-content/55">
                    Your custom creations
                  </span>
                </span>
                <span className="mt-auto block text-xs font-semibold tabular-nums text-base-content/65">
                  {countLabel(communityCards.filter((card) => card.isMine).length)}
                </span>
              </button>
            )}
          </div>
        </section>

        <div id="library-actions" className="flex flex-wrap gap-2">
          <Link id="library-community-link" to={languagePath(language, '/community')} className={LIBRARY_ACTION_CLASS}>
            <Icon name="hero-users" className="size-4 shrink-0 text-primary" />
            Community
          </Link>
          {signedIn && (
            <Link id="library-custom-link" to={languagePath(language, '/custom')} className={LIBRARY_ACTION_CLASS}>
              <Icon name="hero-sparkles" className="size-4 shrink-0 text-primary" />
              Create story
            </Link>
          )}
          <Link id="library-car-mode-link" to={languagePath(language, '/car-mode')} className={LIBRARY_ACTION_CLASS}>
            <Icon name="hero-truck" className="size-4 shrink-0 text-primary" />
            Car mode
          </Link>
          <Link id="library-rules-link" to={languagePath(language, '/rules')} className={LIBRARY_ACTION_CLASS}>
            <Icon name="hero-academic-cap" className="size-4 shrink-0 text-primary" />
            Rules
          </Link>
          {signedIn && config.features.toneGuesser && (
            <Link
              id="library-tone-guess-link"
              to={languagePath(language, '/vocab/tone-guess')}
              className={LIBRARY_ACTION_CLASS}
            >
              <Icon name="hero-speaker-wave" className="size-4 shrink-0 text-primary" />
              Tone guesser
            </Link>
          )}
          {signedIn && (
            <Link
              id="library-cloze-link"
              to={languagePath(language, '/vocab/cloze')}
              className={LIBRARY_ACTION_CLASS}
            >
              <Icon name="hero-document-text" className="size-4 shrink-0 text-primary" />
              Cloze
            </Link>
          )}
          {signedIn && config.features.listeningGame && (
            <Link
              id="library-listening-game-link"
              to={languagePath(language, '/vocab/listen')}
              className={LIBRARY_ACTION_CLASS}
            >
              <Icon name="hero-language" className="size-4 shrink-0 text-primary" />
              Listening game
            </Link>
          )}
        </div>

        {newShelf.cards.length > 0 && (
          <section id="library-new-shelf" className="space-y-2.5">
            <div className="flex items-end justify-between gap-3 px-0.5">
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-[0.22em] text-base-content/55">
                  {newShelf.title}
                </h2>
                <p className="mt-0.5 text-xs text-base-content/45">
                  Fresh stories picked for your reading level
                </p>
              </div>
              <button
                type="button"
                id="library-new-shelf-see-all"
                onClick={selectNewShelf}
                className="shrink-0 text-xs font-semibold text-primary transition-colors hover:text-primary/80"
              >
                See all →
              </button>
            </div>

            <div className="flex snap-x gap-3 overflow-x-auto px-0.5 pb-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {newShelf.cards.map((card) => (
                <StoryCard
                  key={card.id}
                  card={card}
                  domId={`new-shelf-card-${card.id}`}
                  prefix="new-shelf-story"
                  variant="shelf"
                />
              ))}
            </div>
          </section>
        )}

        {communityShelfCards.length > 0 && (
          <section id="library-community-shelf" className="space-y-2.5">
            <div className="flex items-end justify-between gap-3 px-0.5">
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-[0.22em] text-base-content/55">
                  Community picks
                </h2>
                <p className="mt-0.5 text-xs text-base-content/45">
                  Original stories from other learners
                </p>
              </div>
              <Link
                id="library-community-shelf-see-all"
                to={languagePath(language, '/community')}
                className="shrink-0 text-xs font-semibold text-primary transition-colors hover:text-primary/80"
              >
                Explore →
              </Link>
            </div>

            <div className="flex snap-x gap-3 overflow-x-auto px-0.5 pb-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {communityShelfCards.map((card) => (
                <StoryCard
                  key={card.id}
                  card={card}
                  domId={`community-shelf-card-${card.id}`}
                  prefix="community-shelf-story"
                  variant="shelf"
                />
              ))}
            </div>
          </section>
        )}

        <section id="browse-stories" className="space-y-4 scroll-mt-4">
          <div className="flex items-end justify-between gap-3 px-0.5">
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-[0.22em] text-base-content/55">
                Browse stories
              </h2>
              <p className="mt-0.5 text-sm text-base-content/50">
                Search, filter, and find your next read
              </p>
            </div>
            <p
              id="library-count"
              className="shrink-0 text-xs font-medium tabular-nums text-base-content/45"
            >
              {countLabel(totalCount)}
            </p>
          </div>

          <form
            id="library-search-form"
            onSubmit={onSearchSubmit}
            className="relative"
          >
            <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-base-content/40">
              <Icon name="hero-magnifying-glass" className="size-4" />
            </span>
            <input
              type="search"
              id="library-search-input"
              name="q"
              value={searchInput}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder={config.ui.searchPlaceholder}
              autoComplete="off"
              aria-label="Search stories by word"
              className="input min-h-12 w-full rounded-2xl border-base-300/70 bg-base-100/70 pl-10 pr-10 text-sm shadow-sm transition-shadow focus:border-primary focus:shadow-md"
            />
            {q !== '' && (
              <button
                type="button"
                id="library-search-clear"
                onClick={clearSearch}
                aria-label="Clear search"
                className="absolute inset-y-0 right-2.5 flex items-center justify-center text-base-content/45 transition-colors hover:text-base-content"
              >
                <Icon name="hero-x-mark" className="size-4" />
              </button>
            )}
          </form>

          {q === '' && (
            <p
              id="library-search-hint"
              className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 px-0.5 text-[0.7rem] leading-relaxed text-base-content/45"
            >
              <Icon name="hero-sparkles" className="size-3.5 shrink-0 text-primary/60" />
              <span>{config.ui.searchHint}</span>
            </p>
          )}

          {q !== '' && (
            <div
              id="library-search-summary"
              className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-primary/20 bg-primary/8 px-3.5 py-2.5"
            >
              <div className="flex min-w-0 items-center gap-2">
                <Icon name="hero-sparkles" className="size-4 shrink-0 text-primary" />
                <p className="min-w-0 text-xs leading-relaxed text-base-content/75 sm:text-sm">
                  Showing stories containing{' '}
                  <span className="font-semibold text-base-content">“{q}”</span>{' '}
                  <span className="text-base-content/50">· most frequent first</span>
                </p>
              </div>
              <p className="shrink-0 text-[0.7rem] font-medium tabular-nums text-primary/80">
                {searchRankLabel(totalCount)}
              </p>
            </div>
          )}

          <nav
            id="library-category-filters"
            aria-label="Filter by story category"
            className="flex gap-2 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            <button
              type="button"
              id="filter-category-all"
              onClick={() => filterCategory('all')}
              aria-pressed={category === 'all'}
              className={categoryPillClass(category === 'all')}
            >
              All
            </button>
            <button
              type="button"
              id="filter-category-official"
              onClick={() => filterCategory('official')}
              aria-pressed={category === 'official'}
              className={categoryPillClass(category === 'official')}
            >
              Library
              <span className="tabular-nums opacity-65">{officialCards.length}</span>
            </button>
            <button
              type="button"
              id="filter-category-community"
              onClick={() => filterCategory('community')}
              aria-pressed={category === 'community'}
              className={categoryPillClass(category === 'community')}
            >
              Community
              <span className="tabular-nums opacity-65">{communityCards.length}</span>
            </button>
            {signedIn && (
              <button
                type="button"
                id="filter-category-mine"
                onClick={() => filterCategory('mine')}
                aria-pressed={category === 'mine'}
                className={categoryPillClass(category === 'mine')}
              >
                Mine
                <span className="tabular-nums opacity-65">
                  {communityCards.filter((card) => card.isMine).length}
                </span>
              </button>
            )}
          </nav>

          <nav
            id="hsk-filters"
            aria-label={language === 'ru' ? 'Filter by level' : 'Filter by HSK level'}
            className="flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            <button
              type="button"
              id="filter-hsk-all"
              onClick={() => filterHsk('all')}
              aria-pressed={level === null}
              className={filterPillClass(level === null)}
            >
              All levels
            </button>
            {levels.map((hskLevel) => (
              <button
                key={hskLevel}
                type="button"
                id={`filter-hsk-${hskLevel}`}
                onClick={() => filterHsk(hskLevel)}
                aria-pressed={level === hskLevel}
                className={filterPillClass(level === hskLevel)}
              >
                <span className={`size-2 rounded-full ${levelDotClass(hskLevel)}`}></span>{' '}
                {levelLabel(language, hskLevel)}
              </button>
            ))}
          </nav>

          <div
            id="story-grid"
            className="grid grid-cols-2 gap-x-3 gap-y-5 sm:gap-x-4 sm:gap-y-6 md:grid-cols-3 lg:grid-cols-4"
          >
            {visibleCards.map((card: LibraryCard) => (
              <StoryCard
                key={card.id}
                card={card}
                domId={`story-card-${card.id}`}
                prefix="story"
                variant="grid"
              />
            ))}
          </div>

          {hasMore && (
            <div className="flex justify-center pt-1">
              <Link
                id="library-load-more"
                to={languagePath(language, browsePath(q, level, category, page + 1))}
                replace
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-base-300/70 bg-base-200/60 px-5 py-2.5 text-sm font-semibold text-base-content/75 transition-all duration-150 hover:border-primary/35 hover:bg-base-200 hover:text-base-content active:scale-95"
              >
                Load more stories
                <Icon name="hero-chevron-down" className="size-4" />
              </Link>
            </div>
          )}

          {empty && (
            <div
              id="library-empty"
              className="rounded-3xl border border-dashed border-base-300 bg-base-200/40 px-5 py-10 text-center"
            >
              <Icon name="hero-book-open" className="mx-auto size-8 text-base-content/35" />
              <p className="mt-3 text-sm font-medium text-base-content/75">
                {filtering ? 'No stories match these filters' : 'No stories yet'}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-base-content/50">
                {filtering
                  ? language === 'ru'
                    ? 'Try another level, category, or search term.'
                    : 'Try another HSK level, category, or search term.'
                  : language === 'ru'
                    ? 'Published stories graded by level will appear here.'
                    : 'Published stories graded by HSK level will appear here.'}
              </p>
              {filtering && (
                <button
                  type="button"
                  id="library-clear-filter"
                  onClick={clearFilters}
                  className="mt-4 inline-flex min-h-11 items-center rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-content"
                >
                  Clear filters
                </button>
              )}
            </div>
          )}
        </section>

        {signedIn && (
          <>
            <StreakGoalCard
              streak={streak}
              goal={goalProgress}
              days={activitySummary.last7.days}
              todayKey={activitySummary.todayKey}
            />
            <Link
              id="library-daily-challenge-link"
              to={languagePath(language, '/vocab/daily')}
              data-completed={dailyChallenge.completed ? 'true' : 'false'}
              className="flex items-center justify-between gap-3 rounded-3xl border border-primary/25 bg-primary/10 p-4 shadow-sm transition-all duration-150 hover:border-primary/45 hover:bg-primary/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <span className="flex min-w-0 items-center gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                  <Icon name="hero-calendar-days" className="size-5" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold tracking-tight">
                    {dailyChallenge.completed ? 'Daily challenge complete' : 'Daily challenge'}
                  </span>
                  <span className="block text-xs text-base-content/60">
                    {dailyChallenge.completed
                      ? 'Practice again or view your streak'
                      : 'One short mixed challenge keeps your streak alive'}
                  </span>
                </span>
              </span>
              <Icon name="hero-chevron-right" className="size-5 shrink-0 text-primary" />
            </Link>
          </>
        )}
      </div>
    </AppShell>
  );
}
