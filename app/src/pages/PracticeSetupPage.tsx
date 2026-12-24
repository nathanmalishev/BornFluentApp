import { useEffect, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { Icon } from '../components/Icon';
import { useApp } from '../lib/store';
import type { DictionaryEntry } from '../lib/types';
import { PracticeMicSetup } from '../components/practice/PracticeMicSetup';
import {
  PRACTICE_LEVELS,
  SETUP_URL_PARAM_KEYS,
  definitionsText,
  itemIdOf,
  loadPracticeSentences,
  loadPracticeWords,
  normalizeSearchParams,
  parseId,
  parseLevel,
  parseMode,
  practicePath,
  recordsEqual,
  resolveIndex,
  sentenceChapterPosition,
  setupSearchParams,
  type PracticeItem,
  type PracticeMode,
  type PracticeSentenceItem,
} from '../components/practice/practiceData';

function modeButtonClass(active: boolean): string {
  return active
    ? 'min-h-9 flex-1 rounded-full bg-base-100 px-3 py-1.5 text-sm font-semibold text-base-content shadow-sm'
    : 'min-h-9 flex-1 rounded-full px-3 py-1.5 text-sm font-medium text-base-content/60 transition-colors hover:text-base-content';
}

function levelButtonClass(active: boolean): string {
  return active
    ? 'min-h-8 shrink-0 whitespace-nowrap rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-content transition-colors'
    : 'min-h-8 shrink-0 whitespace-nowrap rounded-full border border-base-300/70 bg-base-100 px-3 py-1 text-xs font-medium text-base-content/70 transition-colors hover:bg-base-200';
}

export function PracticeSetupPage() {
  const { catalog, dictionary, settings, offline, online } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();

  const mode = parseMode(searchParams.get('mode'));
  const level = parseLevel(searchParams.get('level')) ?? 1;

  const items: PracticeItem[] = useMemo(
    () => (mode === 'words' ? loadPracticeWords(dictionary, level) : loadPracticeSentences(catalog, level)),
    [catalog, dictionary, mode, level],
  );
  const itemIds = useMemo(() => items.map((item) => itemIdOf(mode, item)), [items, mode]);
  const index = resolveIndex(itemIds, parseId(searchParams.get('id')));
  const currentItem = index !== null ? items[index] : null;
  const currentItemId = currentItem ? itemIdOf(mode, currentItem) : null;
  const itemCount = items.length;

  useEffect(() => {
    const expected: Record<string, string> = { mode, level: String(level) };
    if (currentItemId !== null) expected.id = String(currentItemId);
    const normalized = normalizeSearchParams(searchParams, SETUP_URL_PARAM_KEYS);
    const matches =
      searchParams.size === Object.keys(expected).length && recordsEqual(normalized, expected);
    if (!matches) {
      setSearchParams(setupSearchParams(mode, level, currentItemId), { replace: true });
    }
  }, [searchParams, mode, level, currentItemId, setSearchParams]);

  function itemsFor(nextMode: PracticeMode, nextLevel: number): PracticeItem[] {
    return nextMode === 'words'
      ? loadPracticeWords(dictionary, nextLevel)
      : loadPracticeSentences(catalog, nextLevel);
  }

  function firstItemId(nextMode: PracticeMode, nextLevel: number): number | null {
    const list = itemsFor(nextMode, nextLevel);
    return list.length > 0 ? itemIdOf(nextMode, list[0]) : null;
  }

  function selectMode(nextMode: PracticeMode) {
    if (nextMode !== 'words' && nextMode !== 'sentences') return;
    setSearchParams(setupSearchParams(nextMode, level, firstItemId(nextMode, level)), {
      replace: true,
    });
  }

  function selectLevel(rawLevel: number) {
    if (!PRACTICE_LEVELS.includes(rawLevel as (typeof PRACTICE_LEVELS)[number])) return;
    setSearchParams(setupSearchParams(mode, rawLevel, firstItemId(mode, rawLevel)), {
      replace: true,
    });
  }

  return (
    <AppShell
      activeNav="practice"
      hideFooter
      mainClass="mx-auto w-full max-w-2xl flex-1 px-3 pb-28 pt-2 sm:px-6 sm:pt-4"
    >
      <div id="practice-setup-page" data-mode={mode} data-level={level} className="space-y-3">
        <header className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[0.68rem] font-semibold uppercase tracking-[0.18em] text-primary">
              Speaking
            </p>
            <h1 className="truncate text-xl font-semibold tracking-tight">Practice setup</h1>
          </div>
          <Link
            id="practice-setup-back-link"
            to={practicePath({ mode, level, id: currentItemId })}
            className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-full border border-base-300 bg-base-100 px-3 text-sm font-semibold text-base-content/75 transition-colors hover:bg-base-200"
          >
            <Icon name="hero-arrow-left" className="size-4" />
            Practice
          </Link>
        </header>

        {(offline.offlineMode || !online) && (
          <div
            id="practice-setup-offline-notice"
            className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs leading-relaxed text-amber-800 dark:text-amber-200"
          >
            Speaking practice needs an internet connection. In offline mode you can still browse
            words and sentences and play the model audio.
          </div>
        )}

        <PracticeMicSetup />

        <div
          id="practice-mode-tabs"
          role="tablist"
          aria-label="Practice mode"
          className="flex gap-1 rounded-full border border-base-300/70 bg-base-200/60 p-1"
        >
          <button
            id="practice-mode-words"
            type="button"
            role="tab"
            aria-selected={mode === 'words'}
            onClick={() => selectMode('words')}
            className={modeButtonClass(mode === 'words')}
          >
            Words
          </button>
          <button
            id="practice-mode-sentences"
            type="button"
            role="tab"
            aria-selected={mode === 'sentences'}
            onClick={() => selectMode('sentences')}
            className={modeButtonClass(mode === 'sentences')}
          >
            Sentences
          </button>
        </div>

        <div
          id="practice-level-filters"
          className="flex items-center gap-1.5 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          role="group"
          aria-label="HSK level"
        >
          {PRACTICE_LEVELS.map((levelOption) => (
            <button
              key={levelOption}
              id={`practice-level-${levelOption}`}
              type="button"
              aria-pressed={level === levelOption}
              onClick={() => selectLevel(levelOption)}
              className={levelButtonClass(level === levelOption)}
            >
              HSK {levelOption}
            </button>
          ))}
        </div>

        <section className="space-y-2">
          <div className="flex items-center justify-between gap-2 px-1">
            <h2 className="text-sm font-semibold text-base-content/85">
              {mode === 'words' ? 'Choose a word' : 'Choose a sentence'}
            </h2>
            <span className="text-xs tabular-nums text-base-content/50">{itemCount}</span>
          </div>

          {itemCount > 0 ? (
            <div id="practice-item-list" className="grid gap-1.5">
              {items.map((item, itemIndex) => {
                const id = itemIdOf(mode, item);
                const active = itemIndex === index;
                return (
                  <Link
                    key={id}
                    id={`practice-item-${id}`}
                    to={practicePath({ mode, level, id })}
                    aria-current={active ? 'true' : 'false'}
                    className={[
                      'flex min-h-12 items-center justify-between gap-3 rounded-xl border px-3 py-2 text-left transition-colors',
                      active
                        ? 'border-primary/40 bg-primary/10 text-primary'
                        : 'border-base-300/70 bg-base-100 text-base-content/75 hover:bg-base-200',
                    ].join(' ')}
                  >
                    {mode === 'words' ? (
                      <>
                        <span className="min-w-0 flex-1">
                          <span className="font-cjk text-lg font-semibold leading-tight">
                            {(item as DictionaryEntry).simplified}
                          </span>
                          <span className="ml-2 text-sm font-medium">
                            {(item as DictionaryEntry).pinyin}
                          </span>
                          {settings.showEnglish &&
                            definitionsText((item as DictionaryEntry).definitions) !== '' && (
                              <span className="mt-0.5 block truncate text-xs text-base-content/55">
                                {definitionsText((item as DictionaryEntry).definitions)}
                              </span>
                            )}
                        </span>
                        <span className="shrink-0 text-[0.68rem] font-semibold uppercase tracking-wide text-base-content/45">
                          HSK {(item as DictionaryEntry).hskLevel}
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="min-w-0 flex-1 truncate font-cjk text-base font-medium leading-snug">
                          {(item as PracticeSentenceItem).sentence.zhText}
                        </span>
                        <span className="shrink-0 text-[0.68rem] text-base-content/45">
                          Ch. {sentenceChapterPosition(item as PracticeSentenceItem)}
                        </span>
                      </>
                    )}
                  </Link>
                );
              })}
            </div>
          ) : (
            <div
              id={mode === 'words' ? 'practice-empty' : 'practice-empty-sentences'}
              className="rounded-2xl border border-dashed border-base-300/80 bg-base-200/30 px-4 py-8 text-center text-sm text-base-content/60"
            >
              {mode === 'words'
                ? `No practice words for HSK ${level} yet.`
                : `No practice sentences for HSK ${level} yet.`}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
