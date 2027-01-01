import { useMemo, useState } from 'react';
import { Icon } from '../Icon';
import type { CarStoryCard } from './carStories';
import { languageConfig, levelLabel, type LanguageCode } from '../../lib/languages';
import {
  chapterCountLabel,
  levelSelected,
  paginateStories,
  selectedCountLabel,
  storyIdsForLevel,
  storyKindLabel,
  storyResultsLabel,
} from './carStories';

export interface CarSelectStepProps {
  cards: CarStoryCard[];
  selectedIds: number[];
  onToggleStory: (storyId: number) => void;
  onToggleCategory: (level: number) => void;
  onClearSelection: () => void;
  onContinue: () => void;
  language?: LanguageCode;
}

export function CarSelectStep({
  cards,
  selectedIds,
  onToggleStory,
  onToggleCategory,
  onClearSelection,
  onContinue,
  language = 'zh',
}: CarSelectStepProps) {
  const [storySearch, setStorySearch] = useState('');
  const [storyPage, setStoryPage] = useState(1);

  const levels = useMemo(
    () => Array.from(new Set(cards.map((card) => card.hskLevel))).sort((a, b) => a - b),
    [cards],
  );

  const pagination = useMemo(
    () => paginateStories(cards, storySearch, storyPage, language),
    [cards, storySearch, storyPage],
  );
  const { filtered, count, page, pageCount, paged } = pagination;

  function handleSearchChange(value: string) {
    setStorySearch(value);
    setStoryPage(1);
  }

  function clearSearch() {
    setStorySearch('');
    setStoryPage(1);
  }

  const selectedCount = selectedIds.length;

  return (
    <section id="car-mode-select" className="space-y-5">
      <div
        id="car-select-toolbar"
        className="sticky top-2 z-20 -mx-1 space-y-2.5 rounded-2xl border border-base-300/70 bg-base-100/95 p-3 shadow-lg backdrop-blur-md sm:mx-0"
      >
        <div className="flex items-center gap-2">
          <p
            id="car-selected-count"
            className="min-w-0 flex-1 truncate text-xs font-medium tabular-nums text-base-content/60"
          >
            {selectedCountLabel(selectedCount)}
          </p>
          <button
            type="button"
            id="car-continue-button"
            onClick={onContinue}
            disabled={selectedCount === 0}
            className={[
              'inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold transition-all duration-150',
              selectedCount === 0
                ? 'cursor-not-allowed bg-base-300/60 text-base-content/40'
                : 'bg-primary text-primary-content hover:brightness-105 active:scale-[0.99]',
            ].join(' ')}
          >
            Next
            <Icon name="hero-arrow-right" className="size-4" />
          </button>
        </div>

        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-base-content/40">
            <Icon name="hero-magnifying-glass" className="size-4" />
          </span>
          <form
            id="car-story-search-form"
            onSubmit={(e) => {
              e.preventDefault();
            }}
          >
            <input
              type="search"
              id="car-story-search"
              name="search"
              value={storySearch}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder="Search stories"
              autoComplete="off"
              aria-label="Search stories"
              className="input min-h-11 w-full bg-base-100/60 pl-9 text-sm"
            />
          </form>
        </div>

        <div className="flex items-center justify-between gap-2">
          <span
            id="car-story-range"
            className="text-[0.68rem] font-medium tabular-nums text-base-content/50"
          >
            {storyResultsLabel(count, page)}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              id="car-story-prev-page"
              onClick={() => setStoryPage(Math.max(1, page - 1))}
              disabled={page <= 1}
              aria-label="Previous page"
              className="flex size-9 items-center justify-center rounded-lg border border-base-300/70 bg-base-200/50 text-base-content/70 transition-colors hover:bg-base-200 disabled:cursor-not-allowed disabled:opacity-30"
            >
              <Icon name="hero-chevron-left" className="size-4" />
            </button>
            <span
              id="car-story-page-label"
              className="min-w-[5.5rem] text-center text-[0.68rem] font-semibold tabular-nums text-base-content/60"
            >
              Page {page} of {pageCount}
            </span>
            <button
              type="button"
              id="car-story-next-page"
              onClick={() => setStoryPage(page + 1)}
              disabled={page >= pageCount}
              aria-label="Next page"
              className="flex size-9 items-center justify-center rounded-lg border border-base-300/70 bg-base-200/50 text-base-content/70 transition-colors hover:bg-base-200 disabled:cursor-not-allowed disabled:opacity-30"
            >
              <Icon name="hero-chevron-right" className="size-4" />
            </button>
          </div>
        </div>
      </div>

      <p className="text-sm leading-relaxed text-base-content/65">
        Choose whole {languageConfig(language).levelScheme === 'cefr' ? 'CEFR' : 'HSK'} categories or pick individual stories to play automatically.
      </p>

      {levels.length > 0 && (
        <section className="space-y-2">
          <div className="flex items-center justify-between gap-3 px-0.5">
            <h2 className="text-xs font-semibold uppercase tracking-[0.2em] text-base-content/55">
              Categories
            </h2>
            {selectedCount > 0 && (
              <button
                type="button"
                id="car-clear-selection"
                onClick={onClearSelection}
                className="text-xs font-semibold text-primary transition-opacity hover:opacity-75"
              >
                Clear
              </button>
            )}
          </div>

          <div id="car-categories" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {levels.map((level) => {
              const active = levelSelected(cards, selectedIds, level);
              const levelCount = storyIdsForLevel(cards, level).length;
              return (
                <button
                  key={level}
                  id={`car-category-hsk-${level}`}
                  type="button"
                  onClick={() => onToggleCategory(level)}
                  aria-pressed={active}
                  className={[
                    'flex min-h-14 items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-left text-sm font-semibold transition-all duration-150 active:scale-[0.98]',
                    active
                      ? 'border-primary/60 bg-primary/15 text-primary ring-1 ring-primary/25'
                      : 'border-base-300/70 bg-base-100/50 text-base-content/75 hover:border-primary/30 hover:bg-base-200/70',
                  ].join(' ')}
                >
                  <span>{levelLabel(language, level)}</span>
                  <span className="text-[0.68rem] font-medium tabular-nums opacity-70">
                    {levelCount}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <section className="space-y-2">
        <div className="flex items-center justify-between gap-3 px-0.5">
          <h2 className="text-xs font-semibold uppercase tracking-[0.2em] text-base-content/55">
            Stories
          </h2>
        </div>

        {cards.length === 0 && (
          <div
            id="car-stories-empty"
            className="rounded-2xl border border-dashed border-base-300 bg-base-200/40 px-5 py-10 text-center"
          >
            <p className="text-sm text-base-content/65">
              There are no published stories available yet.
            </p>
          </div>
        )}

        {cards.length > 0 && filtered.length === 0 && (
          <div
            id="car-stories-search-empty"
            className="rounded-2xl border border-dashed border-base-300 bg-base-200/40 px-5 py-8 text-center"
          >
            <p className="text-sm text-base-content/65">No stories match your search.</p>
            <button
              type="button"
              id="car-clear-story-search"
              onClick={clearSearch}
              className="mt-3 text-xs font-semibold text-primary transition-opacity hover:opacity-75"
            >
              Clear search
            </button>
          </div>
        )}

        {paged.length > 0 && (
          <div id="car-story-list" className="space-y-2">
            {paged.map((card) => {
              const selected = selectedIds.includes(card.id);
              return (
                <button
                  key={card.id}
                  type="button"
                  id={`car-story-option-${card.id}`}
                  onClick={() => onToggleStory(card.id)}
                  aria-pressed={selected}
                  className={[
                    'flex w-full items-center gap-3 rounded-2xl border px-3.5 py-3 text-left transition-all duration-150 active:scale-[0.99]',
                    selected
                      ? 'border-primary/60 bg-primary/10 ring-1 ring-primary/20'
                      : 'border-base-300/70 bg-base-100/50 hover:border-primary/30 hover:bg-base-200/60',
                  ].join(' ')}
                >
                  <span
                    className={[
                      'flex size-6 shrink-0 items-center justify-center rounded-full border transition-colors',
                      selected
                        ? 'border-primary bg-primary text-primary-content'
                        : 'border-base-content/25 text-transparent',
                    ].join(' ')}
                  >
                    <Icon name="hero-check" className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-base-content/90">
                      {card.titleEn || card.titleZh}
                    </span>
                    {card.titleEn && card.titleEn !== '' && (
                      <span className="block truncate font-cjk text-xs text-base-content/55">
                        {card.titleZh}
                      </span>
                    )}
                    <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[0.68rem] font-medium text-base-content/55">
                      <span className="rounded-full bg-base-200/80 px-2 py-0.5">
                        {levelLabel(language, card.hskLevel)}
                      </span>
                      <span>{chapterCountLabel(card.chapterCount)}</span>
                      <span
                        className={[
                          'rounded-full px-2 py-0.5',
                          card.kind === 'official'
                            ? 'bg-sky-500/10 text-sky-700 dark:text-sky-300'
                            : 'bg-violet-500/10 text-violet-700 dark:text-violet-300',
                        ].join(' ')}
                      >
                        {storyKindLabel(card)}
                      </span>
                      {card.authorUsername && (
                        <span className="truncate">@{card.authorUsername}</span>
                      )}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </section>
  );
}
