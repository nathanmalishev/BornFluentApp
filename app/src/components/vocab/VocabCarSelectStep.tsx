import { useMemo, useState } from 'react';
import { Icon } from '../Icon';
import { tagScopeMatches, type Tag, type TagScope } from '../../lib/store';
import { TagChip, tagChipClass } from './TagChip';
import {
  entrySearchHaystack,
  formatDefinitions,
  HskBadge,
  normalizeSearch,
  statusLabel,
  StatusBadge,
} from './vocabShared';
import { languageConfig, type LanguageCode } from '../../lib/languages';
import { VOCAB_CAR_PAGE_SIZE, vocabCarSelectedCountLabel, type VocabCarWord } from './vocabCarQueue';

export type VocabCarStatusFilter = 'all' | 'needs_practice' | 'learning' | 'known';

const STATUS_FILTERS: VocabCarStatusFilter[] = [
  'all',
  'needs_practice',
  'learning',
  'known',
];

const STATUS_FILTER_LABELS: Record<VocabCarStatusFilter, string> = {
  all: 'All',
  needs_practice: 'Needs practice',
  learning: 'Learning',
  known: 'Known',
};

export interface VocabCarSelectStepProps {
  rows: VocabCarWord[];
  selectedIds: number[];
  tags: Tag[];
  onToggleWord: (entryId: number) => void;
  onSelectWords: (entryIds: number[]) => void;
  onClearSelection: () => void;
  onContinue: () => void;
  language?: LanguageCode;
}

export function VocabCarSelectStep({
  rows,
  selectedIds,
  tags,
  onToggleWord,
  onSelectWords,
  onClearSelection,
  onContinue,
  language = 'zh',
}: VocabCarSelectStepProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<VocabCarStatusFilter>('all');
  const [selectedTagIds, setSelectedTagIds] = useState<number[]>([]);
  const [tagMatch, setTagMatch] = useState<'any' | 'all'>('any');
  const [untaggedOnly, setUntaggedOnly] = useState(false);
  const [page, setPage] = useState(1);

  const tagById = useMemo(() => new Map(tags.map((tag) => [tag.id, tag])), [tags]);
  const tagScope = useMemo<TagScope>(() => {
    if (untaggedOnly) return 'untagged';
    if (selectedTagIds.length === 0) return 'all';
    return {
      tagIds: selectedTagIds,
      match: selectedTagIds.length >= 2 ? tagMatch : 'any',
    };
  }, [untaggedOnly, selectedTagIds, tagMatch]);

  const needle = normalizeSearch(query.trim());
  const filtered = useMemo(() => {
    return rows.filter((row) => {
      if (statusFilter !== 'all' && row.status !== statusFilter) return false;
      if (!tagScopeMatches(row.tagIds, tagScope)) return false;
      if (needle !== '') {
        const haystack = normalizeSearch(
          [
            entrySearchHaystack(row.entry),
            ...row.tagNames,
            statusLabel(row.status),
          ].join(' '),
        );
        if (!haystack.includes(needle)) return false;
      }
      return true;
    });
  }, [rows, statusFilter, tagScope, needle]);

  function clearTagFilters() {
    setSelectedTagIds([]);
    setTagMatch('any');
    setUntaggedOnly(false);
  }

  function toggleTagFilter(tagId: number) {
    setUntaggedOnly(false);
    const next = selectedTagIds.includes(tagId)
      ? selectedTagIds.filter((id) => id !== tagId)
      : [...selectedTagIds, tagId].sort((a, b) => a - b);
    setSelectedTagIds(next);
    if (next.length < 2) setTagMatch('any');
  }

  const pageCount = Math.max(1, Math.ceil(filtered.length / VOCAB_CAR_PAGE_SIZE));
  const currentPage = Math.min(Math.max(1, page), pageCount);
  const offset = (currentPage - 1) * VOCAB_CAR_PAGE_SIZE;
  const paged = filtered.slice(offset, offset + VOCAB_CAR_PAGE_SIZE);
  const playableFiltered = filtered.filter((row) => row.audioKey !== '');
  const playableRows = rows.filter((row) => row.audioKey !== '');
  const selectedCount = selectedIds.length;

  function resetPage() {
    setPage(1);
  }

  const resultsLabel =
    filtered.length === 0
      ? 'No matching words'
      : `${offset + 1}-${Math.min(filtered.length, offset + VOCAB_CAR_PAGE_SIZE)} of ${filtered.length}`;

  return (
    <section id="vocab-car-select" className="space-y-5">
      <div
        id="vocab-car-select-toolbar"
        className="sticky top-2 z-20 -mx-1 space-y-2.5 rounded-2xl border border-base-300/70 bg-base-100/95 p-3 shadow-lg backdrop-blur-md sm:mx-0"
      >
        <div className="flex items-center gap-2">
          <p
            id="vocab-car-selected-count"
            className="min-w-0 flex-1 truncate text-xs font-medium tabular-nums text-base-content/60"
          >
            {vocabCarSelectedCountLabel(selectedCount)}
          </p>
          {selectedCount > 0 && (
            <button
              type="button"
              id="vocab-car-clear-selection"
              onClick={onClearSelection}
              className="min-h-11 shrink-0 rounded-full px-3 text-xs font-semibold text-primary transition-opacity hover:opacity-75"
            >
              Clear
            </button>
          )}
          <button
            type="button"
            id="vocab-car-continue-button"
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
            id="vocab-car-search-form"
            onSubmit={(e) => {
              e.preventDefault();
            }}
          >
            <input
              type="search"
              id="vocab-car-search"
              name="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                resetPage();
              }}
              placeholder="Search saved words"
              autoComplete="off"
              aria-label="Search saved words"
              className="input min-h-11 w-full bg-base-100/60 pl-9 text-sm"
            />
          </form>
        </div>

        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by status">
          {STATUS_FILTERS.map((key) => {
            const active = statusFilter === key;
            return (
              <button
                key={key}
                type="button"
                id={`vocab-car-status-${key}`}
                onClick={() => {
                  setStatusFilter(key);
                  resetPage();
                }}
                aria-pressed={active}
                className={[
                  'min-h-10 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors',
                  active
                    ? 'border-primary bg-primary text-primary-content'
                    : 'border-base-300/70 bg-base-200/50 text-base-content/70 hover:bg-base-300 hover:text-base-content',
                ].join(' ')}
              >
                {STATUS_FILTER_LABELS[key]}
              </button>
            );
          })}
        </div>

        {tags.length > 0 && (
          <div
            id="vocab-car-tag-filters"
            className="space-y-2"
            role="group"
            aria-label="Filter by tags"
          >
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                id="vocab-car-tag-all"
                onClick={() => {
                  clearTagFilters();
                  resetPage();
                }}
                aria-pressed={!untaggedOnly && selectedTagIds.length === 0}
                className={[
                  'min-h-10 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors',
                  !untaggedOnly && selectedTagIds.length === 0
                    ? 'border-primary bg-primary text-primary-content'
                    : 'border-base-300/70 bg-base-200/50 text-base-content/70 hover:bg-base-300 hover:text-base-content',
                ].join(' ')}
              >
                All tags
              </button>
              {tags.map((tag) => {
                const active = !untaggedOnly && selectedTagIds.includes(tag.id);
                return (
                  <button
                    key={tag.id}
                    type="button"
                    id={`vocab-car-tag-${tag.id}`}
                    onClick={() => {
                      toggleTagFilter(tag.id);
                      resetPage();
                    }}
                    aria-pressed={active}
                    className={[
                      'inline-flex min-h-10 items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors',
                      active
                        ? 'border-primary bg-primary text-primary-content'
                        : `border-transparent ${tagChipClass(tag)}`,
                    ].join(' ')}
                  >
                    <Icon name="hero-tag" className="size-3" />
                    <span className="truncate max-w-[10rem]">{tag.name}</span>
                  </button>
                );
              })}
              <button
                type="button"
                id="vocab-car-tag-untagged"
                onClick={() => {
                  setSelectedTagIds([]);
                  setTagMatch('any');
                  setUntaggedOnly((prev) => !prev);
                  resetPage();
                }}
                aria-pressed={untaggedOnly}
                className={[
                  'min-h-10 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors',
                  untaggedOnly
                    ? 'border-primary bg-primary text-primary-content'
                    : 'border-base-300/70 bg-base-200/50 text-base-content/70 hover:bg-base-300 hover:text-base-content',
                ].join(' ')}
              >
                Untagged
              </button>
            </div>
            {!untaggedOnly && selectedTagIds.length >= 2 && (
              <div
                id="vocab-car-tag-match"
                className="flex items-center gap-1.5"
                role="group"
                aria-label="Tag match mode"
              >
                <span className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-base-content/50">
                  Match
                </span>
                {(['any', 'all'] as const).map((mode) => {
                  const active = tagMatch === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      id={`vocab-car-tag-match-${mode}`}
                      onClick={() => {
                        setTagMatch(mode);
                        resetPage();
                      }}
                      aria-pressed={active}
                      className={[
                        'min-h-10 rounded-xl border px-3 py-1.5 text-xs font-semibold capitalize transition-colors',
                        active
                          ? 'border-primary bg-primary text-primary-content'
                          : 'border-base-300/70 bg-base-200/50 text-base-content/70 hover:bg-base-300 hover:text-base-content',
                      ].join(' ')}
                    >
                      {mode}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-between gap-2">
          <span
            id="vocab-car-range"
            className="text-[0.68rem] font-medium tabular-nums text-base-content/50"
          >
            {resultsLabel}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              id="vocab-car-page-prev"
              onClick={() => setPage(Math.max(1, currentPage - 1))}
              disabled={currentPage <= 1}
              aria-label="Previous page"
              className="flex size-9 items-center justify-center rounded-lg border border-base-300/70 bg-base-200/50 text-base-content/70 transition-colors hover:bg-base-200 disabled:cursor-not-allowed disabled:opacity-30"
            >
              <Icon name="hero-chevron-left" className="size-4" />
            </button>
            <span
              id="vocab-car-page-label"
              className="min-w-[5.5rem] text-center text-[0.68rem] font-semibold tabular-nums text-base-content/60"
            >
              Page {currentPage} of {pageCount}
            </span>
            <button
              type="button"
              id="vocab-car-page-next"
              onClick={() => setPage(Math.min(pageCount, currentPage + 1))}
              disabled={currentPage >= pageCount}
              aria-label="Next page"
              className="flex size-9 items-center justify-center rounded-lg border border-base-300/70 bg-base-200/50 text-base-content/70 transition-colors hover:bg-base-200 disabled:cursor-not-allowed disabled:opacity-30"
            >
              <Icon name="hero-chevron-right" className="size-4" />
            </button>
          </div>
        </div>
      </div>

      <p className="text-sm leading-relaxed text-base-content/65">
        Pick saved words to play hands-free. Each word plays its audio, then waits for you to
        recall the meaning before moving on.
      </p>

      {rows.length === 0 && (
        <div
          id="vocab-car-words-empty"
          className="rounded-2xl border border-dashed border-base-300 bg-base-200/40 px-5 py-10 text-center"
        >
          <p className="text-sm text-base-content/65">
            No saved words yet. Save words while reading to listen to them here.
          </p>
        </div>
      )}

      {rows.length > 0 && playableRows.length === 0 && (
        <div
          id="vocab-car-no-audio"
          className="rounded-2xl border border-dashed border-base-300 bg-base-200/40 px-5 py-6 text-center"
        >
          <p className="text-sm text-base-content/65">
            None of your saved words have audio clips yet.
          </p>
        </div>
      )}

      {playableFiltered.length > 0 && (
        <div className="flex items-center justify-between gap-2 px-0.5">
          <h2 className="text-xs font-semibold uppercase tracking-[0.2em] text-base-content/55">
            Saved words
          </h2>
          <button
            type="button"
            id="vocab-car-select-shown"
            onClick={() => onSelectWords(playableFiltered.map((row) => row.dictionaryEntryId))}
            className="text-xs font-semibold text-primary transition-opacity hover:opacity-75"
          >
            Select all shown ({playableFiltered.length})
          </button>
        </div>
      )}

      {rows.length > 0 && filtered.length === 0 && (
        <div
          id="vocab-car-search-empty"
          className="rounded-2xl border border-dashed border-base-300 bg-base-200/40 px-5 py-8 text-center"
        >
          <p className="text-sm text-base-content/65">No words match your filters.</p>
          <button
            type="button"
            id="vocab-car-clear-filters"
            onClick={() => {
              setQuery('');
              setStatusFilter('all');
              clearTagFilters();
              resetPage();
            }}
            className="mt-3 text-xs font-semibold text-primary transition-opacity hover:opacity-75"
          >
            Clear filters
          </button>
        </div>
      )}

      {paged.length > 0 && (
        <div id="vocab-car-word-list" className="space-y-2">
          {paged.map((row) => {
            const selected = selectedIds.includes(row.dictionaryEntryId);
            const playable = row.audioKey !== '';
            return (
              <button
                key={row.dictionaryEntryId}
                type="button"
                id={`vocab-car-word-${row.dictionaryEntryId}`}
                onClick={() => onToggleWord(row.dictionaryEntryId)}
                disabled={!playable}
                aria-pressed={selected}
                className={[
                  'flex w-full items-center gap-3 rounded-2xl border px-3.5 py-3 text-left transition-all duration-150 active:scale-[0.99]',
                  !playable
                    ? 'cursor-not-allowed border-base-300/50 bg-base-200/20 opacity-55'
                    : selected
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
                  <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className="font-cjk truncate text-lg font-semibold text-base-content/90">
                      {row.displayWord}
                    </span>
                    {languageConfig(language).features.readingAid && row.pinyin && (
                      <span className="truncate text-xs font-medium text-primary/90">
                        {row.pinyin}
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-base-content/60">
                    {formatDefinitions(row.entry.definitions)}
                  </span>
                  <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[0.68rem] font-medium text-base-content/55">
                    <HskBadge level={row.hskLevel} language={language} />
                    <StatusBadge status={row.status} />
                    {row.tagIds.map((tagId, index) => {
                      const tag = tagById.get(tagId) ?? {
                        id: tagId,
                        name: row.tagNames[index] ?? '',
                      };
                      if (!tag.name) return null;
                      return (
                        <TagChip
                          key={tagId}
                          id={`vocab-car-word-${row.dictionaryEntryId}-tag-${tagId}`}
                          tag={tag}
                        />
                      );
                    })}
                    {!playable && (
                      <span className="rounded-full bg-base-300/70 px-2 py-0.5 text-base-content/60">
                        No audio
                      </span>
                    )}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
