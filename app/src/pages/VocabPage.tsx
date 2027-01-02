import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { Icon } from '../components/Icon';
import { PlecoLink } from '../components/PlecoLink';
import { TagChip, tagChipClass } from '../components/vocab/TagChip';
import {
  HskBadge,
  IMPORT_STATUS_OPTIONS,
  StatusBadge,
  entrySearchHaystack,
  formatDefinitions,
  normalizeSearch,
} from '../components/vocab/vocabShared';
import { languageConfig, languagePath, type LanguageCode } from '../lib/languages';
import {
  tagScopeMatches,
  useApp,
  type ImportResult,
  type Tag,
  type TagScope,
  type WordProgress,
  type WordStatus,
} from '../lib/store';
import { dueLabel, intervalLabel, type FlashcardProgress } from '../lib/flashcards';
import { entryDisplay } from '../lib/script';
import type { DictionaryEntry } from '../lib/types';

type FilterKey = 'all' | 'needs_practice' | 'learning' | 'known';
type TagMatch = 'any' | 'all';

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
  searchHaystack: string;
}

interface VocabLinkState {
  filter: FilterKey;
  query: string;
  selectedTagIds: number[];
  untagged: boolean;
  tagMatch: TagMatch;
  editTagsEntryId: number | null;
  importOpen: boolean;
}

/** Cards rendered per batch. Keeps the initial Vocab paint tiny even for
 * accounts with thousands of saved words. */
const VOCAB_PAGE_SIZE = 12;

function parsePositiveId(value: string | null | undefined): number | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function truthyParam(value: string | null): boolean {
  return value === '1' || value === 'true' || value === 'on';
}

function parseTagsValue(
  raw: string,
  ownedTagIds: Set<number>,
): { selectedTagIds: number[]; untagged: boolean } {
  const trimmed = raw.trim();
  if (trimmed === '' || trimmed === 'all') {
    return { selectedTagIds: [], untagged: false };
  }
  if (trimmed === 'untagged') {
    return { selectedTagIds: [], untagged: true };
  }
  const parts = trimmed
    .split(/[,，]+/u)
    .map((part) => part.trim())
    .filter((part) => part !== '');
  if (parts.some((part) => part === 'untagged')) {
    return { selectedTagIds: [], untagged: true };
  }
  const ids = Array.from(
    new Set(
      parts
        .map((part) => parsePositiveId(part))
        .filter((id): id is number => id != null && ownedTagIds.has(id)),
    ),
  ).sort((a, b) => a - b);
  return { selectedTagIds: ids, untagged: false };
}

function buildSearchParams(state: VocabLinkState): URLSearchParams {
  const params = new URLSearchParams();
  if (state.filter !== 'all') params.set('filter', state.filter);
  if (state.query !== '') params.set('q', state.query.slice(0, 80));
  if (state.untagged) {
    params.set('tags', 'untagged');
  } else if (state.selectedTagIds.length > 0) {
    const ids = Array.from(new Set(state.selectedTagIds)).sort((a, b) => a - b);
    params.set('tags', ids.join(','));
  }
  if (
    !state.untagged &&
    state.selectedTagIds.length >= 2 &&
    state.tagMatch === 'all'
  ) {
    params.set('tag_match', 'all');
  }
  if (state.importOpen) params.set('import', '1');
  if (state.editTagsEntryId != null) {
    params.set('edit_tags', String(state.editTagsEntryId));
  }
  return params;
}

function importSuccessMessage(report: ImportResult): string {
  const imported = report.imported ?? 0;
  const updated = report.updated ?? 0;
  const total = imported + updated;
  const wordLabel = total === 1 ? 'word' : 'words';
  const tagsLabel = (report.tags ?? []).map((tag) => tag.name).join(', ');
  let message: string;
  if (updated > 0 && imported === 0 && tagsLabel !== '') {
    message = `Added tags to ${updated} ${updated === 1 ? 'word' : 'words'}: ${tagsLabel}`;
  } else if (updated > 0 && imported === 0) {
    message = `Updated ${updated} ${updated === 1 ? 'word' : 'words'}`;
  } else if (tagsLabel !== '') {
    message = `Imported ${total} ${wordLabel} with tags: ${tagsLabel}`;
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

interface ImportCopy {
  instruction: string;
  label: string;
  placeholder: string;
  empty: string;
  invalid: string;
}

function importCopy(language: LanguageCode): ImportCopy {
  if (language === 'ru') {
    return {
      instruction: 'Paste Russian words separated by commas and choose zero or more tags.',
      label: 'Russian words',
      placeholder: 'мама, папа, книга',
      empty: 'Enter at least one Russian word separated by commas.',
      invalid: 'No words were imported. Make sure each entry contains Cyrillic letters.',
    };
  }
  if (language === 'es') {
    return {
      instruction: 'Paste Spanish words separated by commas and choose zero or more tags.',
      label: 'Spanish words',
      placeholder: 'hola, madre, casa',
      empty: 'Enter at least one Spanish word separated by commas.',
      invalid: 'No words were imported. Make sure each entry contains Spanish letters.',
    };
  }
  if (language === 'fr') {
    return {
      instruction: 'Paste French words separated by commas and choose zero or more tags.',
      label: 'French words',
      placeholder: 'bonjour, mère, maison',
      empty: 'Enter at least one French word separated by commas.',
      invalid: 'No words were imported. Make sure each entry contains French letters or accents.',
    };
  }
  return {
    instruction: 'Paste Chinese words separated by commas and choose zero or more tags.',
    label: 'Chinese words',
    placeholder: '苹果, 香蕉, 书',
    empty: 'Enter at least one Chinese word separated by commas.',
    invalid: 'No words were imported. Make sure each entry contains Chinese characters.',
  };
}

function vocabSearchPlaceholder(language: LanguageCode): string {
  if (language === 'ru') return 'Cyrillic, stress marks, or English';
  if (language === 'es') return 'Spanish, stress marks, or English';
  if (language === 'fr') return 'French or English';
  return 'Hanzi, pinyin, or English';
}

const VocabCard = memo(function VocabCard({
  progress,
  entry,
  allTags,
  tagEditorOpen,
  script,
  language = 'zh',
  onMarkWord,
  onToggleTagEditor,
  onToggleWordTag,
  onCreateTag,
}: {
  progress: WordProgress;
  entry: DictionaryEntry;
  allTags: Tag[];
  tagEditorOpen: boolean;
  script: 'simplified' | 'traditional';
  language?: LanguageCode;
  onMarkWord: (entryId: number, status: WordStatus) => void;
  onToggleTagEditor: (entryId: number) => void;
  onToggleWordTag: (entryId: number, tagId: number) => void;
  onCreateTag: (entryId: number, name: string) => boolean;
}) {
  const [newTagName, setNewTagName] = useState('');
  const interval = intervalLabel(progress);
  const config = languageConfig(language);
  const displayWord = entryDisplay(entry, script, language);
  const attachedIds = new Set<number>(progress.tagIds ?? []);
  const progressTags = allTags.filter((tag) => attachedIds.has(tag.id));

  function handleCreateTagSubmit(e: FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    const ok = onCreateTag(entry.id, newTagName);
    if (ok) setNewTagName('');
  }

  return (
    <article
      id={`vocab-word-${entry.id}`}
      className="vocab-card group rounded-2xl border border-base-300/70 bg-base-200/50 p-4 shadow-sm transition-colors duration-150 hover:border-primary/35 hover:bg-base-200/80"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
            <h3 className="font-cjk text-2xl font-semibold leading-tight tracking-tight">
              {language === 'zh' && config.features.tones ? (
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
            {config.features.readingAid && entry.pinyin && entry.pinyin !== '' && (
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

      {progressTags.length > 0 && (
        <div id={`vocab-tags-${entry.id}`} className="mt-3 flex flex-wrap items-center gap-1.5">
          {progressTags.map((tag) => (
            <TagChip key={tag.id} id={`vocab-tag-${entry.id}-${tag.id}`} tag={tag} />
          ))}
        </div>
      )}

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
        </div>
        <div className="flex items-center gap-1.5">
          <button
            id={`vocab-edit-tags-${entry.id}`}
            type="button"
            onClick={() => onToggleTagEditor(entry.id)}
            aria-expanded={tagEditorOpen}
            className={[
              'inline-flex min-h-11 items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
              tagEditorOpen
                ? 'border-violet-500/40 bg-violet-500/15 text-violet-700 dark:text-violet-300'
                : 'border-base-300/70 bg-base-100/50 text-base-content/70 hover:border-violet-500/35 hover:bg-violet-500/10',
            ].join(' ')}
          >
            <Icon name="hero-tag" className="size-3.5" />
            Tags
          </button>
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

      {tagEditorOpen && (
        <div
          id={`vocab-tag-editor-${entry.id}`}
          className="mt-3 space-y-3 rounded-2xl border border-violet-500/25 bg-violet-500/5 p-3"
        >
          <div className="space-y-2">
            <p className="text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-base-content/50">
              Tags for this word
            </p>
            {allTags.length === 0 && (
              <p className="text-xs text-base-content/55">
                No tags yet. Create your first tag below.
              </p>
            )}
            <div className="flex flex-wrap gap-1.5">
              {allTags.map((tag) => {
                const attached = attachedIds.has(tag.id);
                return (
                  <button
                    key={tag.id}
                    id={`vocab-tag-toggle-${entry.id}-${tag.id}`}
                    type="button"
                    onClick={() => onToggleWordTag(entry.id, tag.id)}
                    aria-pressed={attached}
                    className={[
                      'inline-flex min-h-9 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition-all duration-150 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
                      attached
                        ? `${tagChipClass(tag)} border-transparent shadow-sm`
                        : 'border-base-300/70 bg-base-100/50 text-base-content/65 hover:border-violet-500/35 hover:bg-violet-500/10',
                    ].join(' ')}
                  >
                    <Icon name={attached ? 'hero-check' : 'hero-plus'} className="size-3" />
                    {tag.name}
                  </button>
                );
              })}
            </div>
          </div>

          <form
            id={`vocab-new-tag-form-${entry.id}`}
            onSubmit={handleCreateTagSubmit}
            className="flex flex-col gap-2 sm:flex-row sm:items-end"
          >
            <div className="min-w-0 flex-1">
              <label htmlFor={`vocab-new-tag-name-${entry.id}`} className="block">
                <span className="label mb-1 block text-[0.68rem] font-medium text-base-content/70">
                  New tag
                </span>
                <input
                  id={`vocab-new-tag-name-${entry.id}`}
                  name="tag[name]"
                  type="text"
                  value={newTagName}
                  onChange={(e) => setNewTagName(e.target.value)}
                  placeholder="e.g. Class 5"
                  maxLength={40}
                  autoComplete="off"
                  className="w-full input input-sm bg-base-100/60"
                />
              </label>
            </div>
            <button
              id={`vocab-new-tag-submit-${entry.id}`}
              type="submit"
              className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-semibold text-primary-content shadow-sm transition-all duration-150 hover:brightness-110 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <Icon name="hero-plus" className="size-4" />
              Add
            </button>
          </form>
        </div>
      )}
    </article>
  );
});

export function VocabPage() {
  const {
    wordProgress,
    dictionary,
    settings,
    tags,
    markWord,
    importWords,
    dueCount,
    createTag,
    addWordTag,
    toggleWordTag,
    pushFlash,
    refreshFromServer,
    language,
  } = useApp();

  // Background refresh: pull the latest vocabulary/session state when the
  // Vocab section opens. Local state renders immediately; the merge happens
  // asynchronously when the API responds.
  useEffect(() => {
    void refreshFromServer();
  }, [refreshFromServer]);

  const [searchParams, setSearchParams] = useSearchParams();

  const [importText, setImportText] = useState('');
  const [importStatus, setImportStatus] = useState<'saved' | 'learning' | 'known'>('learning');
  const [importSelectedTagIds, setImportSelectedTagIds] = useState<number[]>([]);
  const [importNewTags, setImportNewTags] = useState('');
  const [importAddExisting, setImportAddExisting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const sortedTags = useMemo(
    () =>
      [...tags].sort((a, b) => {
        const byName = a.name.localeCompare(b.name);
        return byName !== 0 ? byName : a.id - b.id;
      }),
    [tags],
  );

  const allRows = useMemo<VocabRow[]>(() => {
    return Object.values(wordProgress)
      .map((progress) => {
        const entry = dictionary.byId.get(progress.dictionaryEntryId);
        if (!entry) return null;
        return {
          progress,
          entry,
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
  }, [wordProgress, dictionary]);

  const savedEntryIds = useMemo(() => new Set(allRows.map((row) => row.entry.id)), [allRows]);

  const linkState = useMemo<VocabLinkState>(() => {
    const rawFilter = searchParams.get('filter');
    const filter: FilterKey =
      rawFilter != null && (FILTERS as string[]).includes(rawFilter)
        ? (rawFilter as FilterKey)
        : 'all';
    const rawQuery = searchParams.get('q');
    const query = rawQuery ? rawQuery.slice(0, 80) : '';
    const ownedIds = new Set(tags.map((tag) => tag.id));
    let selectedTagIds: number[] = [];
    let untagged = false;
    const rawTags = searchParams.get('tags');
    if (rawTags !== null) {
      const parsed = parseTagsValue(rawTags, ownedIds);
      selectedTagIds = parsed.selectedTagIds;
      untagged = parsed.untagged;
    } else {
      const legacyRaw = searchParams.get('category_filter') ?? searchParams.get('category');
      if (legacyRaw !== null) {
        const legacy = legacyRaw.trim();
        if (legacy === 'uncategorized') {
          untagged = true;
        } else if (legacy !== '' && legacy !== 'all') {
          const id = parsePositiveId(legacy);
          if (id != null && ownedIds.has(id)) {
            selectedTagIds = [id];
          }
        }
      }
    }
    let tagMatch: TagMatch = searchParams.get('tag_match') === 'all' ? 'all' : 'any';
    if (untagged || selectedTagIds.length < 2) tagMatch = 'any';
    const rawEditTags = parsePositiveId(searchParams.get('edit_tags'));
    const editTagsEntryId =
      rawEditTags != null && savedEntryIds.has(rawEditTags) ? rawEditTags : null;
    const importOpen = truthyParam(searchParams.get('import'));
    return {
      filter,
      query,
      selectedTagIds,
      untagged,
      tagMatch,
      editTagsEntryId,
      importOpen,
    };
  }, [searchParams, tags, savedEntryIds]);

  const canonicalParams = useMemo(() => buildSearchParams(linkState), [linkState]);
  const canonicalQuery = canonicalParams.toString();
  const currentQuery = searchParams.toString();
  useEffect(() => {
    if (currentQuery === canonicalQuery) return;
    setSearchParams(canonicalParams, { replace: true });
  }, [currentQuery, canonicalQuery, canonicalParams, setSearchParams]);

  const applyLinkState = useCallback(
    (patch: Partial<VocabLinkState>, opts: { replace?: boolean } = {}) => {
      const merged: VocabLinkState = { ...linkState, ...patch };
      const selectedTagIds = Array.from(new Set(merged.selectedTagIds)).sort((a, b) => a - b);
      const tagMatch: TagMatch =
        merged.untagged || selectedTagIds.length < 2 ? 'any' : merged.tagMatch;
      setSearchParams(
        buildSearchParams({ ...merged, selectedTagIds, tagMatch }),
        { replace: opts.replace === true },
      );
    },
    [linkState, setSearchParams],
  );

  const counts = useMemo(
    () => ({
      all: allRows.length,
      needs_practice: allRows.filter((r) => r.progress.status === 'needs_practice').length,
      learning: allRows.filter((r) => r.progress.status === 'learning').length,
      known: allRows.filter((r) => r.progress.status === 'known').length,
    }),
    [allRows],
  );

  const tagWordCounts = useMemo(() => {
    const map: Record<number, number> = {};
    for (const row of allRows) {
      const seen = new Set<number>(row.progress.tagIds ?? []);
      for (const tagId of seen) {
        map[tagId] = (map[tagId] ?? 0) + 1;
      }
    }
    return map;
  }, [allRows]);

  const untaggedCount = useMemo(
    () => allRows.filter((row) => (row.progress.tagIds ?? []).length === 0).length,
    [allRows],
  );

  const tagScope = useMemo<TagScope>(() => {
    if (linkState.untagged) return 'untagged';
    if (linkState.selectedTagIds.length === 0) return 'all';
    return { tagIds: linkState.selectedTagIds, match: linkState.tagMatch };
  }, [linkState.untagged, linkState.selectedTagIds, linkState.tagMatch]);

  const due = dueCount({ tags: tagScope });

  const reviewPath = useMemo(() => {
    const base = languagePath(language, '/vocab/review');
    const params = new URLSearchParams();
    if (tagScope === 'untagged') {
      params.set('tags', 'untagged');
    } else if (tagScope !== 'all') {
      params.set('tags', tagScope.tagIds.join(','));
      if (tagScope.tagIds.length >= 2 && tagScope.match === 'all') {
        params.set('tag_match', 'all');
      }
    }
    const query = params.toString();
    return query === '' ? base : `${base}?${query}`;
  }, [language, tagScope]);

  const reviewAllPath = useMemo(() => {
    if (tagScope === 'all') return null;
    const base = languagePath(language, '/vocab/review');
    const params = new URLSearchParams();
    if (tagScope === 'untagged') {
      params.set('tags', 'untagged');
    } else {
      params.set('tags', tagScope.tagIds.join(','));
      if (tagScope.tagIds.length >= 2 && tagScope.match === 'all') {
        params.set('tag_match', 'all');
      }
    }
    params.set('all', 'true');
    return `${base}?${params.toString()}`;
  }, [language, tagScope]);

  const selectedTags = useMemo(
    () => sortedTags.filter((tag) => linkState.selectedTagIds.includes(tag.id)),
    [sortedTags, linkState.selectedTagIds],
  );
  const scopeLabel = linkState.untagged
    ? 'Untagged'
    : selectedTags.map((tag) => tag.name).join(', ');
  const reviewAllLabel =
    scopeLabel !== '' ? `Review entire "${scopeLabel}"` : 'Review entire tag';
  const reviewAllEmpty =
    scopeLabel !== '' ? `No words in "${scopeLabel}"` : 'No words in this tag';

  const scopeWordCount = useMemo(
    () =>
      tagScope === 'all'
        ? allRows.length
        : allRows.filter((row) => tagScopeMatches(row.progress.tagIds, tagScope)).length,
    [allRows, tagScope],
  );

  const needle = normalizeSearch(linkState.query.trim());
  const filteredRows = useMemo(() => {
    return allRows.filter((row) => {
      if (linkState.filter !== 'all' && row.progress.status !== linkState.filter) return false;
      if (!tagScopeMatches(row.progress.tagIds, tagScope)) return false;
      if (needle !== '' && !row.searchHaystack.includes(needle)) return false;
      return true;
    });
  }, [allRows, linkState.filter, tagScope, needle]);

  // Incremental rendering: only mount a small batch of cards initially and
  // append more as the list scrolls, so navigation stays instant with large
  // vocabularies (thousands of saved words).
  const tagScopeKey = linkState.untagged
    ? 'untagged'
    : linkState.selectedTagIds.length > 0
      ? `${linkState.selectedTagIds.join(',')}:${linkState.tagMatch}`
      : 'all';
  const listResetKey = `${linkState.filter}|${tagScopeKey}|${needle}`;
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
    applyLinkState({
      filter: 'all',
      query: '',
      selectedTagIds: [],
      untagged: false,
      tagMatch: 'any',
      editTagsEntryId: null,
    });
  }

  function toggleTagFilter(tagId: number) {
    const selected = linkState.selectedTagIds.includes(tagId)
      ? linkState.selectedTagIds.filter((id) => id !== tagId)
      : [...linkState.selectedTagIds, tagId].sort((a, b) => a - b);
    applyLinkState({
      selectedTagIds: selected,
      untagged: false,
      tagMatch: selected.length >= 2 ? linkState.tagMatch : 'any',
    });
  }

  function toggleUntaggedFilter() {
    applyLinkState({
      untagged: !linkState.untagged,
      selectedTagIds: [],
      tagMatch: 'any',
    });
  }

  function clearTagFilters() {
    applyLinkState({ selectedTagIds: [], untagged: false, tagMatch: 'any' });
  }

  function setTagMatch(match: TagMatch) {
    applyLinkState({
      tagMatch: linkState.selectedTagIds.length >= 2 && !linkState.untagged ? match : 'any',
    });
  }

  function toggleTagEditor(entryId: number) {
    applyLinkState({
      editTagsEntryId: linkState.editTagsEntryId === entryId ? null : entryId,
    });
  }

  function handleToggleWordTag(entryId: number, tagId: number) {
    try {
      toggleWordTag(entryId, tagId);
    } catch (err: any) {
      const message =
        err?.message === 'not_found'
          ? 'That word is no longer available.'
          : 'That tag is no longer available.';
      pushFlash('error', message);
    }
  }

  function handleCreateTagForWord(entryId: number, rawName: string): boolean {
    const name = rawName.trim();
    if (name.length < 1 || name.length > 40) {
      pushFlash('error', 'Enter a tag name between 1 and 40 characters.');
      return false;
    }
    try {
      const progress = wordProgress[String(entryId)];
      if (!progress) {
        pushFlash('error', 'That word is no longer available.');
        return false;
      }
      const tag = createTag(name);
      const alreadyAttached = (progress.tagIds ?? []).includes(tag.id);
      addWordTag(entryId, tag.id);
      pushFlash(
        'info',
        alreadyAttached
          ? `Tag "${tag.name}" is already on this word.`
          : `Added tag "${tag.name}" to this word.`,
      );
      return true;
    } catch (err: any) {
      if (
        err?.message === 'invalid_tag' ||
        err?.message === 'blank' ||
        err?.message === 'too_long'
      ) {
        pushFlash('error', 'Enter a tag name between 1 and 40 characters.');
      } else if (err?.message === 'not_found') {
        pushFlash('error', 'That word is no longer available.');
      } else {
        pushFlash('error', 'Could not add that tag. Please try again.');
      }
      return false;
    }
  }

  function handleImportSubmit(e: FormEvent) {
    e.preventDefault();
    setImportError(null);

    let report: ImportResult;
    try {
      report = importWords(importText, {
        tagIds: importSelectedTagIds,
        tagNames: importNewTags,
        status: importStatus as WordStatus,
        addToExisting: importAddExisting,
      });
    } catch (err: any) {
      let message = 'Could not import those words. Please try again.';
      if (err?.message === 'empty') {
        message = importCopy(language).empty;
      } else if (err?.message === 'too_many') {
        message = 'Import at most 500 words at a time.';
      } else if (err?.message === 'invalid_tag') {
        message =
          'That tag is not available. Use owned tags or valid new names (1–40 characters).';
      } else if (err?.message === 'invalid_status') {
        message = 'Choose a valid status: Saved, Learning, or Known.';
      }
      setImportError(message);
      pushFlash('error', message);
      return;
    }

    let message: string;
    let kind: 'info' | 'error';
    if (report.imported > 0 || report.updated > 0) {
      message = importSuccessMessage(report);
      kind = 'info';
    } else if (report.duplicates.length > 0 && report.invalid.length === 0) {
      message = 'Those words are already in your vocabulary.';
      kind = 'info';
    } else if (report.invalid.length > 0) {
      message = importCopy(language).invalid;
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

    // Success: reset the form and filters, close the panel, and show the result.
    setImportText('');
    setImportStatus('learning');
    setImportSelectedTagIds([]);
    setImportNewTags('');
    setImportAddExisting(false);
    setImportError(null);
    applyLinkState({
      filter: 'all',
      query: '',
      selectedTagIds: [],
      untagged: false,
      tagMatch: 'any',
      editTagsEntryId: null,
      importOpen: false,
    });
  }

  const importInstruction = importCopy(language).instruction;

  return (
    <AppShell activeNav="vocab">
      <div id="vocab-page" className="space-y-5 py-2">
        <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-medium uppercase tracking-[0.18em] text-primary">Review</p>
            <h1 className="text-2xl font-semibold tracking-tight">Vocabulary</h1>
            <p className="text-sm text-base-content/70">
              Words you've saved and marked while reading. Review them before they slip.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:justify-end">
            <Link
              id="vocab-manage-tags-link"
              to={languagePath(language, '/vocab/tags')}
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-base-300 bg-base-200/60 px-3.5 py-2 text-sm font-semibold text-base-content/80 transition-all duration-150 hover:border-primary/40 hover:bg-base-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <Icon name="hero-tag" className="size-4" />
              Tags
            </Link>
            <button
              id="vocab-import-toggle"
              type="button"
              onClick={() => {
                setImportError(null);
                applyLinkState({ importOpen: !linkState.importOpen });
              }}
              aria-expanded={linkState.importOpen}
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-3.5 py-2 text-sm font-semibold text-primary transition-all duration-150 hover:bg-primary/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <Icon
                name={linkState.importOpen ? 'hero-x-mark' : 'hero-plus'}
                className="size-4"
              />
              {linkState.importOpen ? 'Close' : 'Import'}
            </button>
          </div>
        </header>

        {linkState.importOpen && (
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
                <p className="mt-0.5 text-sm text-base-content/65">{importInstruction}</p>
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
                    {importCopy(language).label}
                  </span>
                  <textarea
                    id="vocab-import-words"
                    name="import[words]"
                    rows={3}
                    value={importText}
                    onChange={(e) => setImportText(e.target.value)}
                    placeholder={importCopy(language).placeholder}
                    autoComplete="off"
                    className="w-full textarea bg-base-100/60"
                  />
                </label>
              </div>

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

              <fieldset id="vocab-import-tags" className="space-y-2">
                <legend className="text-sm font-medium text-base-content/80">Tags</legend>
                {sortedTags.length === 0 && (
                  <p className="text-xs text-base-content/55">
                    No tags yet — create one below or on the Tags page.
                  </p>
                )}
                {sortedTags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {sortedTags.map((tag) => {
                      const checked = importSelectedTagIds.includes(tag.id);
                      return (
                        <label
                          key={tag.id}
                          id={`vocab-import-tag-label-${tag.id}`}
                          htmlFor={`vocab-import-tag-${tag.id}`}
                          className="cursor-pointer select-none"
                        >
                          <input
                            id={`vocab-import-tag-${tag.id}`}
                            name="import[tag_ids][]"
                            type="checkbox"
                            value={tag.id}
                            checked={checked}
                            onChange={(e) =>
                              setImportSelectedTagIds((prev) =>
                                e.target.checked
                                  ? Array.from(new Set([...prev, tag.id])).sort((a, b) => a - b)
                                  : prev.filter((id) => id !== tag.id),
                              )
                            }
                            className="peer sr-only"
                          />
                          <span
                            className={[
                              'inline-flex min-h-9 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition-all duration-150 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary',
                              checked
                                ? `${tagChipClass(tag)} border-transparent shadow-sm`
                                : 'border-base-300/70 bg-base-100/50 text-base-content/65 hover:border-violet-500/35',
                            ].join(' ')}
                          >
                            <Icon name="hero-tag" className="size-3" />
                            {tag.name}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </fieldset>

              <div className="fieldset mb-2">
                <label htmlFor="vocab-import-new-tags">
                  <span className="label mb-1">Or create new tags</span>
                  <input
                    id="vocab-import-new-tags"
                    name="import[new_tags]"
                    type="text"
                    value={importNewTags}
                    onChange={(e) => setImportNewTags(e.target.value)}
                    placeholder="e.g. Class 5, Food"
                    maxLength={200}
                    autoComplete="off"
                    className="w-full input bg-base-100/60"
                  />
                </label>
                <p className="mt-1.5 text-xs text-base-content/55">
                  Separate multiple new tag names with commas (max 40 characters each).
                </p>
              </div>

              <div className="fieldset mb-2">
                <label
                  htmlFor="vocab-import-add-existing"
                  className="flex cursor-pointer items-center gap-2 text-sm font-medium text-base-content/80"
                >
                  <input
                    id="vocab-import-add-existing"
                    name="import[add_to_existing]"
                    type="checkbox"
                    checked={importAddExisting}
                    onChange={(e) => setImportAddExisting(e.target.checked)}
                    className="checkbox checkbox-sm"
                  />
                  <span>Add these tags to words already saved</span>
                </label>
              </div>

              {importError && (
                <p
                  id="vocab-import-error"
                  role="alert"
                  className="mt-1.5 flex items-center gap-2 text-sm text-error"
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

          {reviewAllPath && scopeWordCount > 0 && (
            <Link
              id="review-entire-tag-link"
              to={reviewAllPath}
              className="mt-2.5 flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-primary/35 bg-primary/5 px-4 py-2.5 text-sm font-semibold text-primary transition-colors duration-150 hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <Icon name="hero-rectangle-stack" className="size-4" />
              {reviewAllLabel}
              <span className="rounded-full bg-primary/15 px-2 py-0.5 text-xs font-semibold tabular-nums">
                {scopeWordCount} {scopeWordCount === 1 ? 'word' : 'words'}
              </span>
            </Link>
          )}
          {reviewAllPath && scopeWordCount === 0 && (
            <p
              id="review-entire-tag-empty"
              className="mt-2.5 text-center text-xs font-medium text-base-content/55"
            >
              {reviewAllEmpty}
            </p>
          )}
        </section>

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
          <div role="group" aria-label="Filter saved words" className="flex flex-wrap gap-2">
            {FILTERS.map((key) => {
              const active = linkState.filter === key;
              return (
                <button
                  key={key}
                  id={`vocab-filter-${key}`}
                  type="button"
                  onClick={() => applyLinkState({ filter: key })}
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

          {sortedTags.length > 0 && (
            <section
              id="vocab-tag-filters"
              className="space-y-2.5 rounded-2xl border border-base-300/60 bg-base-100/40 p-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-base-content/50">
                    Filter by tags
                  </p>
                  <p className="text-xs text-base-content/55">
                    Select one or more tags to combine them.
                  </p>
                </div>
                {linkState.selectedTagIds.length >= 2 && !linkState.untagged && (
                  <div
                    id="vocab-tag-match-toggle"
                    role="group"
                    aria-label="Combine tags"
                    className="flex items-center gap-1 rounded-full border border-base-300/70 bg-base-200/50 p-0.5"
                  >
                    <button
                      id="vocab-tag-match-any"
                      type="button"
                      onClick={() => setTagMatch('any')}
                      aria-pressed={linkState.tagMatch === 'any'}
                      className={[
                        'min-h-8 rounded-full px-2.5 py-1 text-[0.68rem] font-semibold transition-colors',
                        linkState.tagMatch === 'any'
                          ? 'bg-primary text-primary-content shadow-sm'
                          : 'text-base-content/60 hover:text-base-content',
                      ].join(' ')}
                    >
                      Any
                    </button>
                    <button
                      id="vocab-tag-match-all"
                      type="button"
                      onClick={() => setTagMatch('all')}
                      aria-pressed={linkState.tagMatch === 'all'}
                      className={[
                        'min-h-8 rounded-full px-2.5 py-1 text-[0.68rem] font-semibold transition-colors',
                        linkState.tagMatch === 'all'
                          ? 'bg-primary text-primary-content shadow-sm'
                          : 'text-base-content/60 hover:text-base-content',
                      ].join(' ')}
                    >
                      All
                    </button>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                <button
                  id="vocab-tag-filter-all"
                  type="button"
                  onClick={clearTagFilters}
                  aria-pressed={linkState.selectedTagIds.length === 0 && !linkState.untagged}
                  className={[
                    'inline-flex min-h-9 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
                    linkState.selectedTagIds.length === 0 && !linkState.untagged
                      ? 'border-primary/50 bg-primary/15 text-primary shadow-sm'
                      : 'border-base-300/70 bg-base-100/50 text-base-content/65 hover:border-primary/30 hover:bg-base-200/70',
                  ].join(' ')}
                >
                  All
                  <span className="rounded-full bg-base-300/50 px-1.5 py-0.5 text-[0.62rem] tabular-nums">
                    {counts.all}
                  </span>
                </button>
                {sortedTags.map((tag) => {
                  const active = linkState.selectedTagIds.includes(tag.id);
                  return (
                    <button
                      key={tag.id}
                      id={`vocab-tag-filter-${tag.id}`}
                      type="button"
                      onClick={() => toggleTagFilter(tag.id)}
                      aria-pressed={active}
                      className={[
                        'inline-flex min-h-9 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition-all duration-150 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
                        active
                          ? `${tagChipClass(tag)} border-transparent shadow-sm`
                          : 'border-base-300/70 bg-base-100/50 text-base-content/65 hover:border-violet-500/35 hover:bg-violet-500/10',
                      ].join(' ')}
                    >
                      <Icon name="hero-tag" className="size-3" />
                      {tag.name}
                      <span className="rounded-full bg-base-300/50 px-1.5 py-0.5 text-[0.62rem] tabular-nums">
                        {tagWordCounts[tag.id] ?? 0}
                      </span>
                    </button>
                  );
                })}
                {(untaggedCount > 0 || linkState.untagged) && (
                  <button
                    id="vocab-tag-filter-untagged"
                    type="button"
                    onClick={toggleUntaggedFilter}
                    aria-pressed={linkState.untagged}
                    className={[
                      'inline-flex min-h-9 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
                      linkState.untagged
                        ? 'border-primary/50 bg-primary/15 text-primary shadow-sm'
                        : 'border-base-300/70 bg-base-100/50 text-base-content/65 hover:border-primary/30 hover:bg-base-200/70',
                    ].join(' ')}
                  >
                    Untagged
                    <span className="rounded-full bg-base-300/50 px-1.5 py-0.5 text-[0.62rem] tabular-nums">
                      {untaggedCount}
                    </span>
                  </button>
                )}
              </div>
            </section>
          )}

          <form id="vocab-search-form" onSubmit={(e) => e.preventDefault()}>
            <div className="fieldset mb-2">
              <label htmlFor="vocab-search">
                <span className="label mb-1">Search saved words</span>
                <input
                  id="vocab-search"
                  name="query"
                  type="search"
                  value={linkState.query}
                  onChange={(e) =>
                    applyLinkState({ query: e.target.value.slice(0, 80) }, { replace: true })
                  }
                  placeholder={vocabSearchPlaceholder(language)}
                  autoComplete="off"
                  className="w-full input bg-base-100/60"
                />
              </label>
            </div>
          </form>
        </div>

        <div id="vocab-list" className="space-y-3">
          {visibleRows.map(({ progress, entry }) => (
            <VocabCard
              key={entry.id}
              progress={progress}
              entry={entry}
              allTags={sortedTags}
              tagEditorOpen={linkState.editTagsEntryId === entry.id}
              script={language === 'zh' ? settings.script : 'simplified'}
              language={language}
              onMarkWord={markWord}
              onToggleTagEditor={toggleTagEditor}
              onToggleWordTag={handleToggleWordTag}
              onCreateTag={handleCreateTagForWord}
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
