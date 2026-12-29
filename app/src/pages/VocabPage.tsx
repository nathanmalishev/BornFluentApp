import { memo, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { languageConfig, languagePath } from '../lib/languages';
import { Link } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { Icon } from '../components/Icon';
import { PlecoLink } from '../components/PlecoLink';
import { useApp, type ImportResult, type WordProgress, type WordStatus } from '../lib/store';
import { dueLabel, intervalLabel, type FlashcardProgress } from '../lib/flashcards';
import { entryDisplay } from '../lib/script';
import type { DictionaryEntry } from '../lib/types';
import {
  HskBadge,
  IMPORT_STATUS_OPTIONS,
  StatusBadge,
  entrySearchHaystack,
  formatDefinitions,
  normalizeSearch,
} from '../components/vocab/vocabShared';

type FilterKey = 'all' | 'needs_practice' | 'learning' | 'known';

const FILTERS: FilterKey[] = ['all', 'needs_practice', 'learning', 'known'];

const FILTER_LABELS: Record<FilterKey, string> = {
  all: 'All',
  needs_practice: 'Needs practice',
  learning: 'Learning',
  known: 'Known',
};

interface VocabRow {
  progress: WordProgress;
  entry: DictionaryEntry;
  categoryName: string | null;
  searchHaystack: string;
}

/** Cards rendered per batch. Keeps the initial Vocab paint tiny even for
 * accounts with thousands of saved words. */
const VOCAB_PAGE_SIZE = 12;

function importSuccessMessage(report: ImportResult): string {
  const moved = report.moved ?? 0;
  const total = report.imported + moved;
  const wordLabel = total === 1 ? 'word' : 'words';
  let message: string;
  if (moved > 0 && report.imported === 0 && report.category) {
    message = `Moved ${moved} ${moved === 1 ? 'word' : 'words'} into ${report.category.name}`;
  } else if (report.category) {
    message = `Imported ${total} ${wordLabel} into ${report.category.name}`;
  } else {
    message = `Imported ${total} ${wordLabel}`;
  }
  if (report.invalid.length > 0) {
    message += ` · skipped ${report.invalid.length} invalid`;
  }
  if (report.duplicates.length > 0) {
    message += ` · skipped ${report.duplicates.length} already saved`;
  }
  return message;
}

const VocabCard = memo(function VocabCard({
  progress,
  entry,
  categoryName,
  script,
  language = 'zh',
  onMarkWord,
}: {
  progress: WordProgress;
  entry: DictionaryEntry;
  categoryName: string | null;
  script: 'simplified' | 'traditional';
  language?: 'zh' | 'ru';
  onMarkWord: (entryId: number, status: WordStatus) => void;
}) {
  const interval = intervalLabel(progress);
  const config = languageConfig(language);
  const displayWord = entryDisplay(entry, script, language);
  return (
    <article
      id={`vocab-word-${entry.id}`}
      className="vocab-card group rounded-2xl border border-base-300/70 bg-base-200/50 p-4 shadow-sm transition-colors duration-150 hover:border-primary/35 hover:bg-base-200/80"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
            <h3 className="font-cjk text-2xl font-semibold leading-tight tracking-tight">
              {config.features.tones ? (
                <PlecoLink
                  id={`vocab-pleco-${entry.id}`}
                  word={entry.simplified}
                  pinyin={entry.pinyin}
                  ariaLabel={`Open ${displayWord} in Pleco`}
                  className="inline-flex items-baseline gap-1.5 underline-offset-4 transition-colors hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  {displayWord}
                </PlecoLink>
              ) : (
                displayWord
              )}
            </h3>
            {entry.pinyin && entry.pinyin !== '' && (
              <span className="text-sm font-medium text-primary/90">{entry.pinyin}</span>
            )}
          </div>
          <p className="line-clamp-2 text-sm leading-relaxed text-base-content/75">
            {formatDefinitions(entry.definitions)}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <HskBadge level={entry.hskLevel} language={language} />
          <StatusBadge status={progress.status} />
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-base-300/50 pt-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-base-content/60">
          <span className="inline-flex items-center gap-1">
            <Icon name="hero-clock" className="size-3.5" />
            {dueLabel(progress as unknown as Partial<FlashcardProgress>)}
          </span>
          {interval && (
            <span className="inline-flex items-center gap-1">
              <Icon name="hero-arrow-path" className="size-3.5" />
              {interval}
            </span>
          )}
          {categoryName && (
            <span
              id={`vocab-category-${entry.id}`}
              className="inline-flex items-center gap-1 rounded-full bg-violet-500/10 px-2 py-0.5 text-[0.65rem] font-semibold text-violet-700 dark:text-violet-300"
            >
              <Icon name="hero-folder" className="size-3" />
              {categoryName}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          {progress.status !== 'known' && (
            <button
              id={`mark-known-${entry.id}`}
              type="button"
              onClick={() => onMarkWord(entry.id, 'known')}
              className="inline-flex min-h-11 items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-500/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 dark:text-emerald-300"
            >
              <Icon name="hero-check" className="size-3.5" />
              Known
            </button>
          )}
          {progress.status !== 'needs_practice' && (
            <button
              id={`mark-practice-${entry.id}`}
              type="button"
              onClick={() => onMarkWord(entry.id, 'needs_practice')}
              className="inline-flex min-h-11 items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-700 transition-colors hover:bg-amber-500/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500 dark:text-amber-300"
            >
              <Icon name="hero-arrow-path" className="size-3.5" />
              Practice
            </button>
          )}
        </div>
      </div>
    </article>
  );
});

export function VocabPage() {
  const {
    wordProgress,
    dictionary,
    settings,
    categories,
    markWord,
    importWords,
    dueCount,
    pushFlash,
    refreshFromServer, language } = useApp();
  const config = languageConfig(language);

  // Background refresh: pull the latest vocabulary/session state when the
  // Vocab section opens. Local state renders immediately; the merge happens
  // asynchronously when the API responds.
  useEffect(() => {
    void refreshFromServer();
  }, [refreshFromServer]);

  const [filter, setFilter] = useState<FilterKey>('all');
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importStatus, setImportStatus] = useState<'saved' | 'learning' | 'known'>('learning');
  const [importCategoryId, setImportCategoryId] = useState('');
  const [importNewCategory, setImportNewCategory] = useState('');
  const [importFillCategoryFirst, setImportFillCategoryFirst] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const sortedCategories = useMemo(
    () =>
      [...categories].sort((a, b) => {
        const byName = a.name.localeCompare(b.name);
        return byName !== 0 ? byName : a.id - b.id;
      }),
    [categories],
  );

  const categoryById = useMemo(() => {
    const map = new Map<number, string>();
    for (const category of categories) map.set(category.id, category.name);
    return map;
  }, [categories]);

  const allRows = useMemo<VocabRow[]>(() => {
    return Object.values(wordProgress)
      .map((progress) => {
        const entry = dictionary.byId.get(progress.dictionaryEntryId);
        if (!entry) return null;
        return {
          progress,
          entry,
          categoryName:
            progress.categoryId != null ? categoryById.get(progress.categoryId) ?? null : null,
          searchHaystack: entrySearchHaystack(entry),
        };
      })
      .filter((row): row is VocabRow => row !== null)
      .sort((a, b) => {
        const ua = a.progress.updatedAt || '';
        const ub = b.progress.updatedAt || '';
        if (ua !== ub) return ub.localeCompare(ua);
        return b.entry.id - a.entry.id;
      });
  }, [wordProgress, dictionary, categoryById]);

  const counts = useMemo(
    () => ({
      all: allRows.length,
      needs_practice: allRows.filter((r) => r.progress.status === 'needs_practice').length,
      learning: allRows.filter((r) => r.progress.status === 'learning').length,
      known: allRows.filter((r) => r.progress.status === 'known').length,
    }),
    [allRows],
  );

  const categoryScope = useMemo<'all' | 'uncategorized' | number>(() => {
    if (categoryFilter === 'all') return 'all';
    if (categoryFilter === 'uncategorized') return 'uncategorized';
    const parsed = Number(categoryFilter);
    return Number.isInteger(parsed) ? parsed : 'all';
  }, [categoryFilter]);

  const due = dueCount({ category: categoryScope });
  const reviewPath =
    categoryFilter === 'all' ? '/vocab/review' : `/vocab/review?category=${categoryFilter}`;
  const categoryWordCount = useMemo(
    () =>
      allRows.filter((row) => {
        if (categoryScope === 'all') return true;
        if (categoryScope === 'uncategorized') return row.progress.categoryId == null;
        return row.progress.categoryId === categoryScope;
      }).length,
    [allRows, categoryScope],
  );
  const reviewAllPath =
    categoryFilter === 'all'
      ? null
      : `/vocab/review?category=${categoryFilter}&all=true`;

  const needle = normalizeSearch(query.trim());
  const filteredRows = useMemo(() => {
    return allRows.filter((row) => {
      if (filter !== 'all' && row.progress.status !== filter) return false;
      if (categoryScope === 'uncategorized') {
        if (row.progress.categoryId != null) return false;
      } else if (typeof categoryScope === 'number') {
        if (row.progress.categoryId !== categoryScope) return false;
      }
      if (needle !== '' && !row.searchHaystack.includes(needle)) return false;
      return true;
    });
  }, [allRows, filter, categoryScope, needle]);

  // Incremental rendering: only mount a small batch of cards initially and
  // append more as the list scrolls, so navigation stays instant with large
  // vocabularies (thousands of saved words).
  const listResetKey = `${filter}|${categoryScope}|${needle}`;
  const [limitState, setLimitState] = useState({
    key: listResetKey,
    limit: VOCAB_PAGE_SIZE,
  });
  // Derived (not effect-synced) so filtering never paints a frame with the
  // previous, possibly huge, visible limit.
  const visibleLimit = limitState.key === listResetKey ? limitState.limit : VOCAB_PAGE_SIZE;
  const visibleRows = useMemo(
    () => filteredRows.slice(0, visibleLimit),
    [filteredRows, visibleLimit],
  );
  const hasMoreRows = visibleRows.length < filteredRows.length;
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const loadMoreRows = useCallback(() => {
    setLimitState((prev) => ({
      key: listResetKey,
      limit: Math.min(
        (prev.key === listResetKey ? prev.limit : VOCAB_PAGE_SIZE) + VOCAB_PAGE_SIZE,
        filteredRows.length,
      ),
    }));
  }, [filteredRows.length, listResetKey]);
  useEffect(() => {
    if (!hasMoreRows) return;
    const node = sentinelRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) loadMoreRows();
      },
      { rootMargin: '600px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMoreRows, loadMoreRows, visibleLimit]);

  const wordsEmpty = filteredRows.length === 0;
  const hasSavedWords = counts.all > 0;

  function resetFilters() {
    setFilter('all');
    setQuery('');
    setCategoryFilter('all');
  }

  function handleImportSubmit(e: FormEvent) {
    e.preventDefault();
    setImportError(null);

    const tokens = Array.from(
      new Set(
        importText
          .split(/[,，、\r\n]+/u)
          .map((token) => token.trim())
          .filter(Boolean),
      ),
    );
    if (tokens.length === 0) {
      const message =
        language === 'ru'
          ? 'Enter at least one Russian word separated by commas.'
          : 'Enter at least one Chinese word separated by commas.';
      setImportError(message);
      pushFlash('error', message);
      return;
    }

    let report: ImportResult;
    try {
      report = importWords(importText, {
        categoryId: importCategoryId ? Number(importCategoryId) : null,
        categoryName: importNewCategory.trim() || undefined,
        status: importStatus as WordStatus,
        fillCategoryFirst: importFillCategoryFirst,
      });
    } catch (err: any) {
      let message = 'Could not import those words. Please try again.';
      if (err?.message === 'empty') {
        message =
          language === 'ru'
            ? 'Enter at least one Russian word separated by commas.'
            : 'Enter at least one Chinese word separated by commas.';
      } else if (err?.message === 'too_many') {
        message = 'Import at most 500 words at a time.';
      } else if (err?.message === 'invalid_status') {
        message = 'Choose a valid status: Saved, Learning, or Known.';
      } else if (err?.message === 'invalid_category') {
        message = 'That category is not available. Please choose another.';
      }
      setImportError(message);
      pushFlash('error', message);
      return;
    }

    let message: string;
    let kind: 'info' | 'error';
    if (report.imported > 0 || report.moved > 0) {
      message = importSuccessMessage(report);
      kind = 'info';
    } else if (report.duplicates.length > 0 && report.invalid.length === 0) {
      message = 'Those words are already in your vocabulary.';
      kind = 'info';
    } else if (report.invalid.length > 0) {
      message =
        language === 'ru'
          ? 'No words were imported. Make sure each entry contains Cyrillic letters.'
          : 'No words were imported. Make sure each entry contains Chinese characters.';
      kind = 'error';
    } else {
      message = 'No words were imported.';
      kind = 'error';
    }

    pushFlash(kind, message);

    if (kind === 'error') {
      setImportError(message);
      return;
    }

    // Success: reset the form, clear filters, and close the panel.
    setImportOpen(false);
    setImportText('');
    setImportStatus('learning');
    setImportCategoryId('');
    setImportNewCategory('');
    setImportFillCategoryFirst(false);
    setImportError(null);
    resetFilters();
  }

  return (
    <AppShell activeNav="vocab">
      <div id="vocab-page" className="space-y-5 py-2">
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-medium uppercase tracking-[0.18em] text-primary">Review</p>
            <h1 className="text-2xl font-semibold tracking-tight">Vocabulary</h1>
            <p className="text-sm text-base-content/70">
              Words you've saved and marked while reading. Review them before they slip.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
            <Link
              id="vocab-manage-categories-link"
              to={languagePath(language, '/vocab/categories')}
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-base-300 bg-base-200/60 px-3.5 py-2 text-sm font-semibold text-base-content/80 transition-all duration-150 hover:border-primary/40 hover:bg-base-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <Icon name="hero-folder" className="size-4" />
              Categories
            </Link>
            <button
              id="vocab-import-toggle"
              type="button"
              onClick={() => {
                setImportError(null);
                setImportOpen((open) => !open);
              }}
              aria-expanded={importOpen}
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-3.5 py-2 text-sm font-semibold text-primary transition-all duration-150 hover:bg-primary/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <Icon name={importOpen ? 'hero-x-mark' : 'hero-plus'} className="size-4" />
              {importOpen ? 'Close' : 'Import'}
            </button>
          </div>
        </header>

        {importOpen && (
          <section
            id="vocab-import-panel"
            className="rounded-3xl border border-primary/25 bg-base-200/60 p-5 shadow-sm"
          >
            <div className="flex items-start gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                <Icon name="hero-arrow-up-tray" className="size-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-semibold tracking-tight">Import words</h2>
                <p className="mt-0.5 text-sm text-base-content/65">
                  {language === 'ru'
                    ? 'Paste Russian words separated by commas and choose a category.'
                    : 'Paste Chinese words separated by commas and choose a category.'}
                </p>
              </div>
            </div>

            <form
              id="vocab-import-form"
              onSubmit={handleImportSubmit}
              className="mt-4 space-y-3"
            >
              <div className="fieldset mb-2">
                <label htmlFor="vocab-import-words">
                  <span className="label mb-1">
                    {language === 'ru' ? 'Russian words' : 'Chinese words'}
                  </span>
                  <textarea
                    id="vocab-import-words"
                    name="import[words]"
                    rows={3}
                    value={importText}
                    onChange={(e) => setImportText(e.target.value)}
                    placeholder={language === 'ru' ? 'мама, папа, книга' : '苹果, 香蕉, 书'}
                    autoComplete="off"
                    className="w-full textarea bg-base-100/60"
                  />
                </label>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="fieldset mb-2">
                  <label htmlFor="vocab-import-status">
                    <span className="label mb-1">Status</span>
                    <select
                      id="vocab-import-status"
                      name="import[status]"
                      value={importStatus}
                      onChange={(e) =>
                        setImportStatus(e.target.value as 'saved' | 'learning' | 'known')
                      }
                      className="w-full select bg-base-100/60"
                    >
                      {IMPORT_STATUS_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="fieldset mb-2">
                  <label htmlFor="vocab-import-category">
                    <span className="label mb-1">Category</span>
                    <select
                      id="vocab-import-category"
                      name="import[category_id]"
                      value={importCategoryId}
                      onChange={(e) => setImportCategoryId(e.target.value)}
                      className="w-full select bg-base-100/60"
                    >
                      <option value="">No category</option>
                      {sortedCategories.map((category) => (
                        <option key={category.id} value={String(category.id)}>
                          {category.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>

              <div className="fieldset mb-2">
                <label htmlFor="vocab-import-new-category">
                  <span className="label mb-1">Or create a new category</span>
                  <input
                    id="vocab-import-new-category"
                    name="import[new_category]"
                    type="text"
                    value={importNewCategory}
                    onChange={(e) => setImportNewCategory(e.target.value)}
                    placeholder="e.g. Lesson 1"
                    maxLength={40}
                    autoComplete="off"
                    className="w-full input bg-base-100/60"
                  />
                </label>
              </div>

              <div className="fieldset mb-2">
                <label
                  htmlFor="vocab-import-fill-category"
                  className="flex cursor-pointer items-center gap-2 text-sm font-medium text-base-content/80"
                >
                  <input
                    id="vocab-import-fill-category"
                    name="import[fill_category_first]"
                    type="checkbox"
                    checked={importFillCategoryFirst}
                    onChange={(e) => setImportFillCategoryFirst(e.target.checked)}
                    className="checkbox checkbox-sm"
                  />
                  <span>Fill Category First</span>
                </label>
              </div>

              {importError && (
                <p
                  id="vocab-import-error"
                  role="alert"
                  className="mt-1.5 flex gap-2 items-center text-sm text-error"
                >
                  <Icon name="hero-exclamation-circle" className="size-5" />
                  {importError}
                </p>
              )}

              <button
                id="vocab-import-submit"
                type="submit"
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-sm font-semibold text-primary-content shadow-sm transition-all duration-150 hover:brightness-110 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <Icon name="hero-arrow-up-tray" className="size-5" />
                Import words
              </button>
            </form>
          </section>
        )}

        <section
          id="vocab-due-summary"
          className="relative overflow-hidden rounded-3xl border border-primary/25 bg-gradient-to-br from-primary/20 via-base-200/80 to-base-200/50 p-5 shadow-sm"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">
                Due today
              </p>
              <p id="due-count" className="mt-1 text-4xl font-semibold tabular-nums">
                {due}
              </p>
              <p className="mt-1 text-sm text-base-content/65">
                {due > 0
                  ? 'Ready when you are — a quick session keeps your streak alive.'
                  : 'Nothing due right now. Nice work!'}
              </p>
            </div>
            <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary">
              <Icon name="hero-fire" className="size-6" />
            </div>
          </div>

          <div className="mt-4">
            {due > 0 ? (
              <Link
                id="start-review-link"
                to={reviewPath}
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-sm font-semibold text-primary-content shadow-sm transition-all duration-150 hover:brightness-110 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <Icon name="hero-bolt" className="size-5" />
                Start review
                <span className="rounded-full bg-primary-content/20 px-2 py-0.5 text-xs font-semibold tabular-nums">
                  {due} due
                </span>
              </Link>
            ) : (
              <button
                id="start-review-link"
                type="button"
                disabled
                className="flex min-h-12 w-full cursor-not-allowed items-center justify-center gap-2 rounded-2xl border border-dashed border-base-300 bg-base-100/30 px-4 py-3 text-sm font-medium text-base-content/50"
              >
                <Icon name="hero-check-circle" className="size-5" />
                All caught up — nothing due
              </button>
            )}
          </div>

          {reviewAllPath && categoryWordCount > 0 && (
            <Link
              id="review-entire-category-link"
              to={reviewAllPath}
              className="mt-2.5 flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-primary/35 bg-primary/5 px-4 py-2.5 text-sm font-semibold text-primary transition-colors duration-150 hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <Icon name="hero-rectangle-stack" className="size-4" />
              Review entire category
              <span className="rounded-full bg-primary/15 px-2 py-0.5 text-xs font-semibold tabular-nums">
                {categoryWordCount} {categoryWordCount === 1 ? 'word' : 'words'}
              </span>
            </Link>
          )}
        </section>

        {config.features.toneGuesser && (
          <Link
            id="tone-guess-link"
            to={languagePath(language, '/vocab/tone-guess')}
            className="flex items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-primary/10 p-4 shadow-sm transition-all duration-150 hover:border-primary/50 hover:bg-primary/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                <Icon name="hero-speaker-wave" className="size-5" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold tracking-tight">Tone guess</p>
                <p className="text-xs text-base-content/65">
                  Hear a word and swipe toward the tone you heard.
                </p>
              </div>
            </div>
            <Icon name="hero-chevron-right" className="size-5 shrink-0 text-primary" />
          </Link>
        )}

        <Link
          id="daily-challenge-link"
          to={languagePath(language, '/vocab/daily')}
          className="flex items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-primary/10 p-4 shadow-sm transition-all duration-150 hover:border-primary/50 hover:bg-primary/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary">
              <Icon name="hero-calendar-days" className="size-5" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold tracking-tight">Daily challenge</p>
              <p className="text-xs text-base-content/65">
                A short mixed challenge that keeps your streak alive.
              </p>
            </div>
          </div>
          <Icon name="hero-chevron-right" className="size-5 shrink-0 text-primary" />
        </Link>

        <Link
          id="cloze-link"
          to={languagePath(language, '/vocab/cloze')}
          className="flex items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-primary/10 p-4 shadow-sm transition-all duration-150 hover:border-primary/50 hover:bg-primary/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary">
              <Icon name="hero-document-text" className="size-5" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold tracking-tight">Cloze</p>
              <p className="text-xs text-base-content/65">
                Read a sentence and choose the missing word.
              </p>
            </div>
          </div>
          <Icon name="hero-chevron-right" className="size-5 shrink-0 text-primary" />
        </Link>

        {config.features.listeningGame && (
          <Link
            id="listening-game-link"
            to={languagePath(language, '/vocab/listen')}
            className="flex items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-primary/10 p-4 shadow-sm transition-all duration-150 hover:border-primary/50 hover:bg-primary/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                <Icon name="hero-language" className="size-5" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold tracking-tight">Listening game</p>
                <p className="text-xs text-base-content/65">
                  Hear a sentence and write what you understood.
                </p>
              </div>
            </div>
            <Icon name="hero-chevron-right" className="size-5 shrink-0 text-primary" />
          </Link>
        )}

        <section id="vocab-stats" className="grid grid-cols-3 gap-3">
          <div
            id="vocab-saved-summary"
            className="rounded-2xl border border-base-300/70 bg-base-200/50 p-3.5 shadow-sm"
          >
            <p className="flex items-center gap-1.5 text-[0.7rem] font-medium uppercase tracking-wider text-base-content/55">
              <Icon name="hero-bookmark" className="size-3.5" />
              Saved
            </p>
            <p id="saved-count" className="mt-1 text-2xl font-semibold tabular-nums">
              {counts.all}
            </p>
          </div>
          <div
            id="vocab-learning-summary"
            className="rounded-2xl border border-base-300/70 bg-base-200/50 p-3.5 shadow-sm"
          >
            <p className="flex items-center gap-1.5 text-[0.7rem] font-medium uppercase tracking-wider text-base-content/55">
              <Icon name="hero-arrow-path" className="size-3.5" />
              Learning
            </p>
            <p id="learning-count" className="mt-1 text-2xl font-semibold tabular-nums">
              {counts.learning}
            </p>
          </div>
          <div
            id="vocab-known-summary"
            className="rounded-2xl border border-base-300/70 bg-base-200/50 p-3.5 shadow-sm"
          >
            <p className="flex items-center gap-1.5 text-[0.7rem] font-medium uppercase tracking-wider text-base-content/55">
              <Icon name="hero-check-circle" className="size-3.5" />
              Known
            </p>
            <p id="known-count" className="mt-1 text-2xl font-semibold tabular-nums">
              {counts.known}
            </p>
          </div>
        </section>

        <div id="vocab-filters" className="space-y-3">
          <div
            role="group"
            aria-label="Filter saved words"
            className="flex flex-wrap gap-2"
          >
            {FILTERS.map((key) => {
              const active = filter === key;
              return (
                <button
                  key={key}
                  id={`vocab-filter-${key}`}
                  type="button"
                  onClick={() => setFilter(key)}
                  aria-pressed={active}
                  className={[
                    'inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 py-2 text-sm font-medium transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
                    active
                      ? 'border-primary/60 bg-primary/15 text-primary shadow-sm'
                      : 'border-base-300/70 bg-base-200/40 text-base-content/65 hover:border-primary/30 hover:bg-base-200/80 hover:text-base-content',
                  ].join(' ')}
                >
                  <span>{FILTER_LABELS[key]}</span>
                  <span
                    className={[
                      'rounded-full px-1.5 py-0.5 text-[0.65rem] font-semibold tabular-nums',
                      active
                        ? 'bg-primary/20 text-primary'
                        : 'bg-base-300/60 text-base-content/60',
                    ].join(' ')}
                  >
                    {counts[key]}
                  </span>
                </button>
              );
            })}
          </div>

          {sortedCategories.length > 0 && (
            <form id="vocab-category-filter-form" onSubmit={(e) => e.preventDefault()}>
              <div className="fieldset mb-2">
                <label htmlFor="vocab-category-filter">
                  <span className="label mb-1">Filter by category</span>
                  <select
                    id="vocab-category-filter"
                    name="category_filter[value]"
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    className="w-full select bg-base-100/60"
                  >
                    <option value="all">All categories</option>
                    <option value="uncategorized">Uncategorized</option>
                    {sortedCategories.map((category) => (
                      <option key={category.id} value={String(category.id)}>
                        {category.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </form>
          )}

          <form id="vocab-search-form" onSubmit={(e) => e.preventDefault()}>
            <div className="fieldset mb-2">
              <label htmlFor="vocab-search">
                <span className="label mb-1">Search saved words</span>
                <input
                  id="vocab-search"
                  name="query"
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value.slice(0, 80))}
                  placeholder={
                    language === 'ru'
                      ? 'Cyrillic, stress marks, or English'
                      : 'Hanzi, pinyin, or English'
                  }
                  autoComplete="off"
                  className="w-full input bg-base-100/60"
                />
              </label>
            </div>
          </form>
        </div>

        <div id="vocab-list" className="space-y-3">
          {visibleRows.map(({ progress, entry, categoryName }) => (
            <VocabCard
              key={entry.id}
              progress={progress}
              entry={entry}
              categoryName={categoryName}
              script={language === 'ru' ? 'simplified' : settings.script}
              language={language}
              onMarkWord={markWord}
            />
          ))}
        </div>

        {hasMoreRows && (
          <div className="space-y-2 pt-1 text-center">
            <div ref={sentinelRef} aria-hidden="true" className="h-px w-full" />
            <button
              id="vocab-load-more"
              type="button"
              onClick={loadMoreRows}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-base-300 bg-base-200/50 px-4 py-2 text-sm font-medium text-base-content/75 transition-colors hover:bg-base-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              Show more words
              <span className="text-xs text-base-content/50 tabular-nums">
                ({filteredRows.length - visibleRows.length} remaining)
              </span>
            </button>
          </div>
        )}

        {wordsEmpty && (
          <div
            id="vocab-empty"
            className="rounded-2xl border border-dashed border-base-300 bg-base-200/40 p-8 text-center"
          >
            <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-base-300/50 text-base-content/50">
              <Icon
                name={hasSavedWords ? 'hero-magnifying-glass' : 'hero-rectangle-stack'}
                className="size-6"
              />
            </div>
            <p className="mt-3 text-sm font-medium text-base-content/80">
              {hasSavedWords ? 'No matching words' : 'No saved words yet'}
            </p>
            <p className="mt-1 text-sm text-base-content/60">
              {hasSavedWords
                ? 'Try a different search or filter.'
                : 'Tap a word while reading a story to save it for review.'}
            </p>
            {hasSavedWords && (
              <button
                id="vocab-reset-filters"
                type="button"
                onClick={resetFilters}
                className="mt-4 inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-base-300 bg-base-100/60 px-4 py-2 text-sm font-medium text-base-content/80 transition-colors hover:bg-base-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <Icon name="hero-arrow-path" className="size-4" />
                Show all words
              </button>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}
