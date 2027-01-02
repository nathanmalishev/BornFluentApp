import { useEffect, useMemo, useRef, useState } from 'react';
import { languageConfig, languagePath, levelLabel, type LanguageCode } from '../lib/languages';
import { Link, useSearchParams } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { Icon } from '../components/Icon';
import { PlecoLink } from '../components/PlecoLink';
import { entryDisplay, sentenceDisplay } from '../lib/script';
import { hapticSelection } from '../lib/haptics';
import { useApp, type Rating, type Tag, type TagCounts } from '../lib/store';
import { playSentenceClip, playWordClip, stopClip } from '../lib/audio/clipPlayer';
import {
  RATING_KEYS,
  SESSION_LIMIT,
  URL_PARAM_KEYS,
  applyFlashcardRating,
  buildFlashcardSession,
  buildReviewParams,
  buildSessionParams,
  dueWords as flashDueWords,
  emptyRatings,
  emptyStateTitle,
  hasUntaggedWords,
  levelDotClass,
  modeOptions,
  normalizeLevel,
  normalizeTagMatch,
  parseSeed,
  progressPercent,
  randomSeed,
  ratingIntervalLabel,
  ratingOptions,
  revealCard,
  shuffleEntries,
  tagScope,
  type FlashcardMode,
  type FlashcardProgress,
  type FlashcardSession,
  type LevelCounts,
  type TagMatch,
} from '../lib/flashcards';
import type { DictionaryEntry } from '../lib/types';
import {
  HskBadge,
  StatusBadge,
  formatDefinitions,
} from '../components/vocab/vocabShared';
import { TagChip, tagChipClass } from '../components/vocab/TagChip';

const TAG_FILTER_BUTTON_BASE =
  'inline-flex min-h-9 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition-all duration-150 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';
const TAG_FILTER_NEUTRAL =
  'border-base-300/70 bg-base-100/60 text-base-content/70 hover:border-primary/30 hover:bg-base-200/70';
const TAG_FILTER_ACTIVE =
  'border-primary/50 bg-primary/15 text-primary shadow-sm';
const LEVEL_PILL_CLASS = {
  selected:
    'inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full bg-primary px-2.5 py-1 text-[0.68rem] font-semibold text-primary-content shadow-sm transition-all duration-200 sm:min-h-9 sm:gap-1.5 sm:px-3 sm:py-1.5 sm:text-xs',
  unselected:
    'inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full border border-base-300/70 bg-base-100/60 px-2.5 py-1 text-[0.68rem] font-medium text-base-content/70 transition-all duration-200 hover:border-primary/30 hover:bg-base-200/70 hover:text-base-content active:scale-95 sm:min-h-9 sm:gap-1.5 sm:px-3 sm:py-1.5 sm:text-xs',
};

function modeButtonClass(active: boolean): string {
  return active
    ? 'border-primary/50 bg-primary/15 text-primary shadow-sm'
    : 'border-transparent text-base-content/65 hover:bg-base-200/70 hover:text-base-content';
}

import { speakText } from '../components/games/speech';

function speak(text: string, language: LanguageCode = 'zh') {
  speakText(text, language);
}

function stopSpeech() {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    /* ignore */
  }
}

const LEGACY_URL_PARAM_KEYS = ['category'] as const;

function paramsEqual(current: URLSearchParams, expected: Record<string, string>): boolean {
  const normalized: Record<string, string> = {};
  for (const key of [...URL_PARAM_KEYS, ...LEGACY_URL_PARAM_KEYS]) {
    const value = current.get(key);
    if (value === null || value === '') continue;
    if ((RATING_KEYS as readonly string[]).includes(key) && value === '0') continue;
    normalized[key] = value;
  }
  const keys = new Set([...Object.keys(normalized), ...Object.keys(expected)]);
  for (const key of keys) {
    if (normalized[key] !== expected[key]) return false;
  }
  return true;
}

function FlashcardModeSelector({
  mode,
  prefix,
  language = 'zh',
  onSetMode,
}: {
  mode: FlashcardMode;
  prefix: string;
  language?: LanguageCode;
  onSetMode: (mode: FlashcardMode) => void;
}) {
  const options = modeOptions(language);
  return (
    <div
      id={`${prefix}mode`}
      role="group"
      aria-label="Card mode"
      className="grid grid-cols-3 gap-1 rounded-2xl border border-base-300/60 bg-base-200/40 p-1"
    >
      {options.map((option) => (
        <button
          key={option.key}
          id={`${prefix}mode-${option.key}`}
          type="button"
          onClick={() => onSetMode(option.key)}
          aria-pressed={mode === option.key}
          title={option.description}
          className={`flex min-h-11 items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-xs font-semibold transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${modeButtonClass(
            mode === option.key,
          )}`}
        >
          <Icon name={option.icon} className="size-4" />
          {option.label}
        </button>
      ))}
    </div>
  );
}

function FlashcardFilterFields({
  prefix,
  tags,
  selectedTagIds,
  untagged,
  tagMatch,
  tagCounts,
  hasUntagged,
  levels,
  selectedLevel,
  levelCounts,
  language = 'zh',
  stacked = false,
  onSetTag,
  onSetTagMatch,
  onSetLevel,
}: {
  prefix: string;
  tags: Tag[];
  selectedTagIds: number[];
  untagged: boolean;
  tagMatch: TagMatch;
  tagCounts: TagCounts;
  hasUntagged: boolean;
  levels: number[];
  selectedLevel: number | null;
  levelCounts: LevelCounts;
  language?: LanguageCode;
  stacked?: boolean;
  onSetTag: (value: 'all' | 'untagged' | number) => void;
  onSetTagMatch: (match: TagMatch) => void;
  onSetLevel: (level: number | null) => void;
}) {
  const allSelected = selectedTagIds.length === 0 && !untagged;
  const showUntagged = hasUntagged || tagCounts.untagged > 0;
  const showMatch = selectedTagIds.length >= 2;
  return (
    <div className="space-y-3">
      {tags.length > 0 && (
        <div id={`${prefix}tag-filters`} className="space-y-2">
          <p className="text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-base-content/45">
            Tags
          </p>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              id={`${prefix}tag-all`}
              onClick={() => onSetTag('all')}
              aria-pressed={allSelected}
              className={`${TAG_FILTER_BUTTON_BASE} ${
                allSelected ? TAG_FILTER_ACTIVE : TAG_FILTER_NEUTRAL
              }`}
            >
              All
              <span className="tabular-nums opacity-70">{tagCounts.all}</span>
            </button>
            {tags.map((tag) => {
              const active = selectedTagIds.includes(tag.id);
              return (
                <button
                  key={tag.id}
                  type="button"
                  id={`${prefix}tag-${tag.id}`}
                  onClick={() => onSetTag(tag.id)}
                  aria-pressed={active}
                  className={`${TAG_FILTER_BUTTON_BASE} ${
                    active
                      ? `${tagChipClass(tag)} border-transparent shadow-sm`
                      : 'border-base-300/70 bg-base-100/60 text-base-content/70 hover:border-violet-500/35 hover:bg-violet-500/10'
                  }`}
                >
                  <Icon name="hero-tag" className="size-3" />
                  {tag.name}
                  <span className="tabular-nums opacity-70">
                    {tagCounts.tags[tag.id] ?? 0}
                  </span>
                </button>
              );
            })}
            {showUntagged && (
              <button
                type="button"
                id={`${prefix}tag-untagged`}
                onClick={() => onSetTag('untagged')}
                aria-pressed={untagged}
                className={`${TAG_FILTER_BUTTON_BASE} ${
                  untagged ? TAG_FILTER_ACTIVE : TAG_FILTER_NEUTRAL
                }`}
              >
                Untagged
                <span className="tabular-nums opacity-70">{tagCounts.untagged}</span>
              </button>
            )}
          </div>
          {showMatch && (
            <div
              id={`${prefix}tag-match`}
              role="group"
              aria-label="Combine selected tags"
              className="inline-flex items-center gap-1 rounded-full border border-base-300/70 bg-base-200/50 p-0.5"
            >
              <button
                type="button"
                id={`${prefix}tag-match-any`}
                onClick={() => onSetTagMatch('any')}
                aria-pressed={tagMatch === 'any'}
                className={`min-h-8 rounded-full px-2.5 py-1 text-[0.68rem] font-semibold transition-colors ${
                  tagMatch === 'any'
                    ? 'bg-primary text-primary-content shadow-sm'
                    : 'text-base-content/60 hover:text-base-content'
                }`}
              >
                Match any
              </button>
              <button
                type="button"
                id={`${prefix}tag-match-all`}
                onClick={() => onSetTagMatch('all')}
                aria-pressed={tagMatch === 'all'}
                className={`min-h-8 rounded-full px-2.5 py-1 text-[0.68rem] font-semibold transition-colors ${
                  tagMatch === 'all'
                    ? 'bg-primary text-primary-content shadow-sm'
                    : 'text-base-content/60 hover:text-base-content'
                }`}
              >
                Match all
              </button>
            </div>
          )}
        </div>
      )}

      {levels.length > 0 && (
        <div className={`min-w-0 ${stacked ? 'w-full space-y-1.5' : 'space-y-1.5'}`}>
          <p className="text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-base-content/45">
            Level
          </p>
          <nav
            id={`${prefix}level-filters`}
            aria-label="Filter by level"
            className={`flex gap-1 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:gap-1.5 sm:pb-0.5 ${
              stacked ? 'flex-wrap overflow-visible' : ''
            }`}
          >
            <button
              type="button"
              id={`${prefix}level-all`}
              onClick={() => onSetLevel(null)}
              aria-pressed={selectedLevel === null}
              className={
                selectedLevel === null ? LEVEL_PILL_CLASS.selected : LEVEL_PILL_CLASS.unselected
              }
            >
              All
              <span className="tabular-nums opacity-70">{levelCounts.all}</span>
            </button>
            {levels.map((level) => {
              const active = selectedLevel === level;
              return (
                <button
                  key={level}
                  type="button"
                  id={`${prefix}level-${level}`}
                  onClick={() => onSetLevel(level)}
                  aria-pressed={active}
                  className={active ? LEVEL_PILL_CLASS.selected : LEVEL_PILL_CLASS.unselected}
                >
                  <span className={`size-1.5 rounded-full ${levelDotClass(level)}`}></span>
                  {levelLabel(language, level)}
                  <span className="tabular-nums opacity-70">
                    {levelCounts.levels[level] ?? 0}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>
      )}
    </div>
  );
}

export function FlashcardsPage() {
  const {
    wordProgress,
    dictionary,
    catalog,
    tags,
    settings,
    updateSettings,
    reviewWord,
    refreshFromServer,
    language,
  } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const [showSettings, setShowSettings] = useState(false);

  // Background refresh: keep due cards/scheduling in sync with the API.
  useEffect(() => {
    void refreshFromServer();
  }, [refreshFromServer]);

  const flashTags = useMemo<Tag[]>(
    () =>
      [...tags]
        .sort((a, b) => {
          const byName = a.name.localeCompare(b.name);
          return byName !== 0 ? byName : a.id - b.id;
        })
        .map((tag) => ({ ...tag })),
    [tags],
  );

  const progressRows = useMemo<FlashcardProgress[]>(() => {
    return Object.values(wordProgress)
      .map((progress) => {
        const entry = dictionary.byId.get(progress.dictionaryEntryId);
        if (!entry) return null;
        const dueAt = progress.dueAt ? new Date(progress.dueAt) : null;
        return {
          ...progress,
          dueAt,
          dictionaryEntry: entry,
        } as FlashcardProgress;
      })
      .filter((row): row is FlashcardProgress => row !== null);
  }, [wordProgress, dictionary]);

  const hasUntagged = useMemo(
    () => hasUntaggedWords(progressRows),
    [progressRows],
  );

  const rawParams = useMemo(() => {
    const obj: Record<string, string> = {};
    for (const [key, value] of searchParams.entries()) obj[key] = value;
    return obj;
  }, [searchParams]);

  const seedRef = useRef<number>(0);
  const parsedSeed = parseSeed(rawParams.seed);
  if (parsedSeed !== null) {
    seedRef.current = parsedSeed;
  } else if (!seedRef.current) {
    seedRef.current = randomSeed();
  }
  const sessionParams =
    parsedSeed === null ? { ...rawParams, seed: String(seedRef.current) } : rawParams;

  const session: FlashcardSession = buildFlashcardSession(progressRows, sessionParams, {
    now: new Date(),
    tags: flashTags,
    hasUntagged,
    defaultMode: settings.flashcardMode,
    language,
  });

  // Canonicalise the URL (missing defaults, invalid params, random seed).
  // A user action patches canonical params itself; hold canonicalisation until
  // the router search params catch up so extra state renders (word progress,
  // activity/sync status) cannot overwrite the new URL with a stale session.
  const pendingParamsRef = useRef<Record<string, string> | null>(null);
  useEffect(() => {
    const pending = pendingParamsRef.current;
    if (pending) {
      if (paramsEqual(searchParams, pending)) {
        pendingParamsRef.current = null;
      }
      return;
    }
    const expected = buildSessionParams(session);
    if (!paramsEqual(searchParams, expected)) {
      setSearchParams(expected, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, session]);

  const current = session.current;
  const currentEntry: DictionaryEntry | null = current
    ? current.dictionaryEntry ?? dictionary.byId.get(current.dictionaryEntryId) ?? null
    : null;
  const reference = current?.referenceSentenceId != null
    ? catalog.sentenceStory.get(current.referenceSentenceId) ?? null
    : null;
  const cardKey = current ? `${current.dictionaryEntryId}-${session.reviewedCount}` : '';
  const script = language === 'zh' ? settings.script : 'simplified';
  const displayWord = currentEntry ? entryDisplay(currentEntry, script, language) : '';
  const currentTagIdSet = new Set(current?.tagIds ?? []);
  const cardTags = current
    ? session.tags
        .filter((tag) => currentTagIdSet.has(tag.id))
        .sort((a, b) => {
          const byName = a.name.toLowerCase().localeCompare(b.name.toLowerCase());
          return byName !== 0 ? byName : a.id - b.id;
        })
    : [];

  // Audio hook parity with the LiveView `.FlashcardAudio` colocated hook.
  const lastCardKeyRef = useRef<string | null>(null);
  const lastModeRef = useRef<FlashcardMode | null>(null);

  function playWordAudio(entry: DictionaryEntry) {
    stopSpeech();
    if (entry.audioKey) {
      void playWordClip(entry);
    } else {
      speak(entry.simplified, language);
    }
  }

  useEffect(() => {
    const mode = session.mode;
    const wantsAudio = mode === 'listen' || mode === 'both';
    const initial = lastModeRef.current === null;
    const changedCard = cardKey !== lastCardKeyRef.current;
    const modeChanged = mode !== lastModeRef.current;
    lastCardKeyRef.current = cardKey;
    lastModeRef.current = mode;

    const entry = session.current?.dictionaryEntry ?? null;
    if (!wantsAudio || !entry || session.finished) {
      stopClip();
      stopSpeech();
      return () => {};
    }
    if (initial || changedCard || modeChanged) {
      playWordAudio(entry);
    }
    return () => {
      stopClip();
      stopSpeech();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardKey, session.mode, session.finished]);

  useEffect(() => {
    if (!showSettings) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowSettings(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showSettings]);

  function patchParams(params: Record<string, string>) {
    pendingParamsRef.current = params;
    setSearchParams(params, { replace: true });
  }

  function startFreshSession(
    tagIds: number[],
    untagged: boolean,
    tagMatch: TagMatch,
    level: number | null,
    reviewAll: boolean = session.reviewAll,
  ) {
    const seed = randomSeed();
    const scope = tagScope(tagIds, untagged, tagMatch);
    const due = flashDueWords(progressRows, {
      limit: reviewAll ? null : SESSION_LIMIT,
      tags: scope,
      hskLevel: level,
      now: new Date(),
      includeNotDue: reviewAll,
    });
    const shuffled = shuffleEntries(due, seed);
    const first = shuffled[0] ?? null;
    const params = buildReviewParams({
      mode: session.mode,
      tagIds,
      untagged,
      tagMatch,
      selectedLevel: level,
      current: first,
      finished: false,
      revealed: false,
      completed: 0,
      total: shuffled.length,
      ratings: emptyRatings(),
      requeuedIds: [],
      orderedQueueIds: [],
      queue: shuffled,
      seed,
      reviewAll,
    });
    patchParams(params);
  }

  function handleReveal() {
    if (!current || session.finished) return;
    patchParams(buildSessionParams(revealCard(session)));
  }

  function handleRate(rating: Rating) {
    if (!session.revealed || !current || session.finished) return;
    hapticSelection();
    reviewWord(current.dictionaryEntryId, rating);
    const next = applyFlashcardRating(session, rating, current.dictionaryEntryId);
    patchParams(buildSessionParams(next));
  }

  function handleSetMode(mode: FlashcardMode) {
    updateSettings({ flashcardMode: mode });
    patchParams(buildSessionParams({ ...session, mode }));
  }

  function handleSetReviewAll(value: boolean) {
    if (session.reviewAll === value) return;
    startFreshSession(
      session.tagIds,
      session.untagged,
      session.tagMatch,
      session.selectedLevel,
      value,
    );
  }

  function commitTagSelection(tagIds: number[], untagged: boolean, match: TagMatch) {
    const ownedIds = new Set(flashTags.map((tag) => tag.id));
    const canonicalIds = [...new Set(tagIds.filter((id) => ownedIds.has(id)))].sort(
      (a, b) => a - b,
    );
    const canonicalUntagged = untagged && hasUntagged;
    let canonicalMatch = normalizeTagMatch(match);
    if (canonicalIds.length < 2 || canonicalUntagged) canonicalMatch = 'any';
    const sameIds =
      canonicalIds.length === session.tagIds.length &&
      canonicalIds.every((id, index) => id === session.tagIds[index]);
    if (
      sameIds &&
      canonicalUntagged === session.untagged &&
      canonicalMatch === session.tagMatch
    ) {
      return;
    }
    startFreshSession(
      canonicalIds,
      canonicalUntagged,
      canonicalMatch,
      session.selectedLevel,
    );
  }

  function handleSetTag(value: 'all' | 'untagged' | number) {
    if (value === 'all') {
      commitTagSelection([], false, 'any');
      return;
    }
    if (value === 'untagged') {
      if (session.untagged) {
        commitTagSelection([], false, 'any');
      } else {
        commitTagSelection([], true, 'any');
      }
      return;
    }
    if (!Number.isInteger(value) || value <= 0) return;
    if (!flashTags.some((tag) => tag.id === value)) return;
    let nextIds: number[];
    let nextMatch: TagMatch = session.tagMatch;
    if (session.untagged) {
      nextIds = [value];
      nextMatch = 'any';
    } else if (session.tagIds.includes(value)) {
      nextIds = session.tagIds.filter((id) => id !== value);
      if (nextIds.length < 2) nextMatch = 'any';
    } else {
      nextIds = [...session.tagIds, value].sort((a, b) => a - b);
      if (nextIds.length < 2) nextMatch = 'any';
    }
    commitTagSelection(nextIds, false, nextMatch);
  }

  function handleSetTagMatch(match: TagMatch) {
    if (session.tagIds.length < 2 || session.untagged) return;
    const next = normalizeTagMatch(match);
    if (next === session.tagMatch) return;
    startFreshSession(session.tagIds, false, next, session.selectedLevel);
  }

  function handleSetLevel(value: number | null) {
    const level = normalizeLevel(value, language);
    if (level === session.selectedLevel) return;
    startFreshSession(session.tagIds, session.untagged, session.tagMatch, level);
  }

  function handleClearFilters() {
    if (
      session.tagIds.length === 0 &&
      !session.untagged &&
      session.selectedLevel === null
    ) {
      return;
    }
    startFreshSession([], false, 'any', null);
  }

  function handlePlayWord() {
    if (currentEntry) playWordAudio(currentEntry);
  }

  function handlePlaySentence() {
    if (!reference) return;
    stopSpeech();
    const { sentence, chapter } = reference;
    if (sentence.audioKey || chapter?.audioKey) {
      void playSentenceClip(sentence, chapter);
    } else {
      speak(sentence.zhText, language);
    }
  }

  const filtersActive =
    session.tagIds.length > 0 || session.untagged || session.selectedLevel !== null;
  const sentenceAudioKey = reference
    ? reference.sentence.audioKey || reference.chapter?.audioKey || ''
    : '';
  const sentenceStartMs = reference && !reference.sentence.audioKey
    ? reference.sentence.audioStartMs ?? 0
    : 0;
  const sentenceEndMs = reference && !reference.sentence.audioKey
    ? reference.sentence.audioEndMs ?? 0
    : 0;

  return (
    <AppShell activeNav="vocab">
      <div id="flashcards-page" className="space-y-5 py-2">
        <header className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <p className="text-xs font-medium uppercase tracking-[0.18em] text-primary">Review</p>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight">Flashcards</h1>
              {(session.tagIds.length > 0 || session.untagged) && (
                <div id="flashcard-tag-labels" className="flex flex-wrap items-center gap-1.5">
                  {session.selectedTags.map((tag) => (
                    <button
                      key={tag.id}
                      id={`flashcard-tag-label-${tag.id}`}
                      type="button"
                      onClick={() => handleSetTag(tag.id)}
                      aria-label={`Remove ${tag.name} tag filter`}
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold transition-all hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${tagChipClass(
                        tag,
                      )}`}
                    >
                      <Icon name="hero-tag" className="size-3.5" />
                      {tag.name}
                      <Icon name="hero-x-mark" className="size-3" />
                    </button>
                  ))}
                  {session.untagged && (
                    <button
                      id="flashcard-tag-label-untagged"
                      type="button"
                      onClick={() => handleSetTag('untagged')}
                      aria-label="Remove Untagged filter"
                      className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2.5 py-0.5 text-xs font-semibold text-primary transition-all hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    >
                      <Icon name="hero-tag" className="size-3.5" />
                      Untagged
                      <Icon name="hero-x-mark" className="size-3" />
                    </button>
                  )}
                </div>
              )}
              {session.selectedLevel !== null && (
                <span
                  id="flashcard-level-label"
                  className="inline-flex items-center gap-1 rounded-full bg-sky-500/10 px-2.5 py-0.5 text-xs font-semibold text-sky-700 dark:text-sky-300"
                >
                  <Icon name="hero-academic-cap" className="size-3.5" />{' '}
                  {levelLabel(language, session.selectedLevel)}
                </span>
              )}
              {session.reviewAll && (
                <span
                  id="flashcard-all-words-label"
                  className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300"
                >
                  <Icon name="hero-arrow-path" className="size-3.5" /> All words
                </span>
              )}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {session.reviewAll && (
              <button
                type="button"
                id="flashcard-review-due-only"
                onClick={() => handleSetReviewAll(false)}
                className="inline-flex min-h-11 items-center gap-1 rounded-full border border-base-300/70 bg-base-200/50 px-3 text-xs font-semibold text-base-content/70 transition-colors hover:bg-base-200 hover:text-base-content focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                Due only
              </button>
            )}
            {(session.tags.length > 0 ||
              session.levels.length > 0 ||
              (current !== null && !session.finished)) && (
              <button
                type="button"
                id="flashcard-mobile-settings-button"
                onClick={() => setShowSettings(true)}
                aria-label="Deck settings"
                className="relative flex size-11 shrink-0 items-center justify-center rounded-full border border-base-300/70 bg-base-200/50 text-base-content/70 transition-colors hover:bg-base-200 hover:text-base-content focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:hidden"
              >
                <Icon name="hero-cog-6-tooth" className="size-5" />
                {filtersActive && (
                  <span className="absolute right-2 top-2 size-2 rounded-full bg-primary ring-2 ring-base-100"></span>
                )}
              </button>
            )}
            <Link
              id="flashcards-back-link"
              to={languagePath(language, '/vocab')}
              aria-label="Back to vocabulary"
              className="flex size-11 shrink-0 items-center justify-center rounded-full border border-base-300/70 bg-base-200/50 text-base-content/70 transition-colors hover:bg-base-200 hover:text-base-content focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <Icon name="hero-arrow-left" className="size-5" />
            </Link>
          </div>
        </header>

        {(session.tags.length > 0 || session.levels.length > 0) && (
          <section
            id="flashcard-filters"
            className="hidden space-y-3 rounded-3xl border border-base-300/60 bg-base-100/50 p-4 shadow-sm sm:block"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary sm:size-9 sm:rounded-2xl">
                  <Icon name="hero-adjustments-horizontal" className="size-3.5 sm:size-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-[0.62rem] font-semibold uppercase tracking-[0.16em] text-base-content/45 sm:text-[0.65rem] sm:tracking-[0.18em]">
                    Deck filters
                  </p>
                  <p className="hidden truncate text-xs text-base-content/60 sm:block">
                    Combine tags and level to focus your review
                  </p>
                </div>
              </div>
              {filtersActive && (
                <button
                  type="button"
                  id="flashcard-filter-reset"
                  onClick={handleClearFilters}
                  className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full border border-base-300/70 bg-base-200/50 px-2.5 py-1 text-[0.68rem] font-semibold text-base-content/65 transition-colors hover:bg-base-200 hover:text-base-content sm:min-h-9 sm:px-3 sm:py-1.5 sm:text-xs"
                >
                  <Icon name="hero-x-mark" className="size-3" />
                  Reset
                </button>
              )}
            </div>

            <FlashcardFilterFields
              prefix="flashcard-"
              tags={session.tags}
              selectedTagIds={session.tagIds}
              untagged={session.untagged}
              tagMatch={session.tagMatch}
              tagCounts={session.tagCounts}
              hasUntagged={session.hasUntagged}
              levels={session.levels}
              selectedLevel={session.selectedLevel}
              levelCounts={session.levelCounts}
              language={language}
              onSetTag={handleSetTag}
              onSetTagMatch={handleSetTagMatch}
              onSetLevel={handleSetLevel}
            />
          </section>
        )}

        {session.finished ? (
          <div
            id="flashcard-summary"
            className="rounded-3xl border border-primary/25 bg-gradient-to-br from-primary/15 via-base-200/70 to-base-200/40 p-6 text-center shadow-sm"
          >
            <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-primary/15 text-primary">
              <Icon name="hero-trophy" className="size-7" />
            </div>
            <h2 className="mt-4 text-xl font-semibold tracking-tight">Review complete</h2>
            <p className="mt-1 text-sm text-base-content/65">
              You reviewed {session.total} {session.total === 1 ? 'word' : 'words'}.
            </p>

            <div className="mt-5 grid grid-cols-4 gap-2">
              {ratingOptions().map((rating) => (
                <div
                  key={rating.key}
                  className="rounded-xl border border-base-300/60 bg-base-100/40 p-2.5 text-center"
                >
                  <p
                    id={`summary-${rating.key}-count`}
                    className="text-lg font-semibold tabular-nums"
                  >
                    {session.ratings[rating.key]}
                  </p>
                  <p className="text-[0.65rem] font-medium uppercase tracking-wider text-base-content/55">
                    {rating.label}
                  </p>
                </div>
              ))}
            </div>

            <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
              <Link
                id="flashcards-summary-back-link"
                to={languagePath(language, '/vocab')}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-content shadow-sm transition-all duration-150 hover:brightness-110 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <Icon name="hero-rectangle-stack" className="size-4" />
                Back to vocabulary
              </Link>
              <Link
                to={languagePath(language, '/')}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-base-300 bg-base-100/50 px-5 py-2.5 text-sm font-medium text-base-content/80 transition-colors hover:bg-base-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <Icon name="hero-book-open" className="size-4" />
                Read a story
              </Link>
            </div>
          </div>
        ) : !current || !currentEntry ? (
          <div
            id="flashcard-empty"
            className="rounded-3xl border border-dashed border-base-300 bg-base-200/40 p-8 text-center"
          >
            <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-300">
              <Icon name="hero-check-circle" className="size-7" />
            </div>
            <h2 className="mt-4 text-lg font-semibold">
              {emptyStateTitle(
                session.tagLabel,
                session.untagged,
                session.selectedLevel,
                session.reviewAll,
                language,
              )}
            </h2>
            <p className="mt-1 text-sm text-base-content/65">
              You're all caught up. Save new words while reading or come back later.
            </p>
            <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-center">
              {(session.tagIds.length > 0 || session.untagged) && !session.reviewAll && (
                <button
                  id="review-all-in-scope-button"
                  type="button"
                  onClick={() => handleSetReviewAll(true)}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-primary/40 bg-primary/10 px-5 py-2.5 text-sm font-semibold text-primary transition-colors hover:bg-primary/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <Icon name="hero-arrow-path" className="size-4" />
                  Review all words in {session.tagLabel ?? 'Untagged'}
                </button>
              )}
              {(session.tagIds.length > 0 || session.untagged) && (
                <Link
                  id="review-all-tags"
                  to={languagePath(language, '/vocab/review')}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-content shadow-sm transition-all duration-150 hover:brightness-110 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <Icon name="hero-rectangle-stack" className="size-4" />
                  Review all words
                </Link>
              )}
              <Link
                id="flashcards-empty-back-link"
                to={languagePath(language, '/vocab')}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-content shadow-sm transition-all duration-150 hover:brightness-110 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <Icon name="hero-rectangle-stack" className="size-4" />
                Back to vocabulary
              </Link>
              <Link
                to={languagePath(language, '/')}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-base-300 bg-base-100/50 px-5 py-2.5 text-sm font-medium text-base-content/80 transition-colors hover:bg-base-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <Icon name="hero-book-open" className="size-4" />
                Read a story
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div className="hidden sm:block">
              <FlashcardModeSelector
                mode={session.mode}
                prefix="flashcard-"
                language={language}
                onSetMode={handleSetMode}
              />
            </div>

            <div
              id="flashcard-study"
              data-mode={session.mode}
              data-card-key={cardKey}
              data-text={currentEntry.simplified}
              data-audio-url={currentEntry.audioKey || ''}
              data-audio-start-ms="0"
              data-audio-end-ms="0"
              data-sentence-audio-url={sentenceAudioKey}
              data-sentence-audio-start-ms={String(sentenceStartMs)}
              data-sentence-audio-end-ms={String(sentenceEndMs)}
              className="space-y-4"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-3 text-xs font-medium text-base-content/60">
                  <span id="flashcard-progress">
                    Reviewed {session.reviewedCount} of {session.total}
                  </span>
                  <span id="flashcard-remaining">{session.remaining} remaining</span>
                </div>
                <div
                  className="h-1.5 overflow-hidden rounded-full bg-base-300/60"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={session.total}
                  aria-valuenow={session.reviewedCount}
                >
                  <div
                    className="h-full rounded-full bg-primary transition-all duration-300"
                    style={{
                      width: `${progressPercent(session.reviewedCount, session.total)}%`,
                    }}
                  ></div>
                </div>
              </div>

              <div
                id="flashcard"
                className="overflow-hidden rounded-3xl border border-base-300/70 bg-gradient-to-br from-base-200/90 via-base-200/70 to-base-100/60 p-5 shadow-sm sm:p-6"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <HskBadge level={currentEntry.hskLevel} language={language} />
                    <StatusBadge status={current.status} />
                  </div>
                  <span className="text-xs font-medium tabular-nums text-base-content/45">
                    Card {Math.min(session.reviewedCount + 1, Math.max(session.total, 1))}
                  </span>
                </div>

                {cardTags.length > 0 && (
                  <div id="flashcard-card-tags" className="mt-2 flex flex-wrap items-center gap-1.5">
                    {cardTags.map((tag) => (
                      <TagChip
                        key={tag.id}
                        tag={tag}
                        id={`flashcard-card-tag-${tag.id}`}
                        className="text-[0.65rem]"
                      />
                    ))}
                  </div>
                )}

                <div className="flex min-h-48 flex-col items-center justify-center py-8 text-center">
                  {(session.mode !== 'listen' || session.revealed) && (
                    <p
                      id="flashcard-hanzi"
                      className="font-cjk text-6xl font-semibold leading-none tracking-tight sm:text-7xl"
                    >
                      {displayWord}
                    </p>
                  )}

                  {(session.mode === 'listen' || session.mode === 'both') && (
                    <>
                      <button
                        id="flashcard-play-audio"
                        type="button"
                        onClick={handlePlayWord}
                        aria-label="Play word audio"
                        className={`flex items-center justify-center rounded-full border border-primary/35 bg-primary/10 text-primary shadow-sm transition-all duration-150 hover:bg-primary/20 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                          session.mode === 'listen' && !session.revealed
                            ? 'size-20'
                            : 'mt-4 size-12'
                        }`}
                      >
                        <Icon
                          name="hero-speaker-wave"
                          className={
                            session.mode === 'listen' && !session.revealed
                              ? 'size-9'
                              : 'size-6'
                          }
                        />
                      </button>
                      {session.mode === 'listen' && !session.revealed && (
                        <p className="mt-4 text-sm text-base-content/50">
                          Listen and recall the meaning
                        </p>
                      )}
                    </>
                  )}

                  {session.revealed ? (
                    <>
                      {languageConfig(language).features.readingAid && (
                        <p id="flashcard-pinyin" className="mt-5 text-lg font-medium text-primary">
                          {currentEntry.pinyin}
                        </p>
                      )}
                      <p className="mt-2 max-w-md text-base leading-relaxed text-base-content/80">
                        {formatDefinitions(currentEntry.definitions, 3)}
                      </p>
                      {language === 'zh' && languageConfig(language).features.tones && (
                        <PlecoLink
                          id="flashcard-pleco"
                          word={currentEntry.simplified}
                          pinyin={currentEntry.pinyin}
                          ariaLabel={`Open ${displayWord} in Pleco`}
                          className="mt-3 inline-flex min-h-10 items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-3.5 py-2 text-xs font-semibold text-primary transition-colors hover:bg-primary/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                        >
                          Open in Pleco
                        </PlecoLink>
                      )}
                    </>
                  ) : (
                    <p className="mt-6 text-sm text-base-content/50">
                      Show the answer to check yourself
                    </p>
                  )}
                </div>

                {reference && (
                  <div
                    id="flashcard-sentence"
                    className="mb-4 flex items-start justify-between gap-3 rounded-2xl border border-base-300/60 bg-base-100/40 px-3 py-2.5"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="text-[0.65rem] font-semibold uppercase tracking-[0.14em] text-base-content/50">
                        From the story
                      </p>
                      {session.revealed && (
                        <p
                          id="flashcard-sentence-text"
                          className="whitespace-normal break-words font-cjk text-sm leading-relaxed text-base-content/80"
                        >
                          {sentenceDisplay(reference.sentence, dictionary, script, language)}
                        </p>
                      )}
                    </div>
                    <button
                      id="flashcard-play-sentence"
                      type="button"
                      onClick={handlePlaySentence}
                      aria-label="Play the sentence where you heard this word"
                      className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border border-primary/35 bg-primary/10 px-3.5 py-2 text-xs font-semibold text-primary transition-all duration-150 hover:bg-primary/20 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    >
                      <Icon name="hero-speaker-wave" className="size-4" />
                      Sentence
                    </button>
                  </div>
                )}

                {session.revealed ? (
                  <div id="flashcard-ratings" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {ratingOptions().map((rating) => (
                      <button
                        key={rating.key}
                        id={`rate-${rating.key}`}
                        type="button"
                        onClick={() => handleRate(rating.key)}
                        className={`flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-2xl border px-3 py-2 transition-all duration-150 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${rating.class}`}
                      >
                        <span className="text-sm font-semibold">{rating.label}</span>
                        <span className="text-[0.68rem] font-normal tabular-nums opacity-80">
                          {ratingIntervalLabel(current, rating.key)}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <button
                    id="show-answer-button"
                    type="button"
                    onClick={handleReveal}
                    className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-primary/40 bg-primary/5 px-4 py-3 text-sm font-semibold text-primary transition-colors duration-150 hover:bg-primary/10 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  >
                    <Icon name="hero-eye" className="size-5" />
                    Show answer
                  </button>
                )}
              </div>

              <p className="text-center text-xs text-base-content/45">
                Rate honestly — cards you find hard come back sooner.
              </p>
            </div>
          </>
        )}

        {showSettings && (
          <div id="flashcard-settings-overlay" className="fixed inset-0 z-50 sm:hidden">
            <button
              type="button"
              id="flashcard-settings-backdrop"
              onClick={() => setShowSettings(false)}
              aria-label="Close deck settings"
              className="absolute inset-0 h-full w-full bg-black/55 backdrop-blur-[2px]"
            ></button>
            <div
              id="flashcard-settings-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="flashcard-settings-title"
              className="absolute inset-x-0 bottom-0 max-h-[86vh] overflow-y-auto rounded-t-3xl border-t border-base-300 bg-base-100 px-4 pt-3 pb-[max(1rem,var(--bf-safe-bottom))] shadow-2xl"
            >
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-base-300"></div>
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                    <Icon name="hero-cog-6-tooth" className="size-5" />
                  </span>
                  <h2
                    id="flashcard-settings-title"
                    className="truncate text-base font-semibold tracking-tight"
                  >
                    Deck settings
                  </h2>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {filtersActive && (
                    <button
                      type="button"
                      id="flashcard-mobile-filter-reset"
                      onClick={handleClearFilters}
                      className="inline-flex min-h-9 items-center gap-1 rounded-full border border-base-300/70 bg-base-200/50 px-3 py-1.5 text-xs font-semibold text-base-content/65 transition-colors hover:bg-base-200 hover:text-base-content"
                    >
                      <Icon name="hero-arrow-path" className="size-3.5" />
                      Reset
                    </button>
                  )}
                  <button
                    type="button"
                    id="flashcard-settings-close"
                    onClick={() => setShowSettings(false)}
                    aria-label="Close deck settings"
                    className="flex size-9 items-center justify-center rounded-full border border-base-300/70 bg-base-200/50 text-base-content/65 transition-colors hover:bg-base-200 hover:text-base-content"
                  >
                    <Icon name="hero-x-mark" className="size-4" />
                  </button>
                </div>
              </div>

              <div className="mt-4 space-y-4">
                {(session.tags.length > 0 || session.levels.length > 0) && (
                  <section className="space-y-2 rounded-2xl border border-base-300/60 bg-base-200/30 p-3">
                    <p className="text-[0.65rem] font-semibold uppercase tracking-[0.16em] text-base-content/45">
                      Focus
                    </p>
                    <FlashcardFilterFields
                      prefix="flashcard-mobile-"
                      tags={session.tags}
                      selectedTagIds={session.tagIds}
                      untagged={session.untagged}
                      tagMatch={session.tagMatch}
                      tagCounts={session.tagCounts}
                      hasUntagged={session.hasUntagged}
                      levels={session.levels}
                      selectedLevel={session.selectedLevel}
                      levelCounts={session.levelCounts}
                      language={language}
                      stacked
                      onSetTag={handleSetTag}
                      onSetTagMatch={handleSetTagMatch}
                      onSetLevel={handleSetLevel}
                    />
                  </section>
                )}

                {current !== null && !session.finished && (
                  <section className="space-y-2 rounded-2xl border border-base-300/60 bg-base-200/30 p-3">
                    <p className="text-[0.65rem] font-semibold uppercase tracking-[0.16em] text-base-content/45">
                      Card mode
                    </p>
                    <FlashcardModeSelector
                      mode={session.mode}
                      prefix="flashcard-mobile-"
                      language={language}
                      onSetMode={handleSetMode}
                    />
                  </section>
                )}

                <button
                  type="button"
                  id="flashcard-settings-done"
                  onClick={() => setShowSettings(false)}
                  className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-sm font-semibold text-primary-content shadow-sm transition-all duration-150 hover:brightness-105 active:scale-[0.99]"
                >
                  <Icon name="hero-check" className="size-4" />
                  Done
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
