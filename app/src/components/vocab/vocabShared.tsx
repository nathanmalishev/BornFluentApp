import type { DefinitionValue, DictionaryEntry, ProgressStatus } from '../../lib/types';
import { levelLabel, type LanguageCode } from '../../lib/languages';

/** Port of `format_definitions/2` from vocab_components.ex. */
export function formatDefinitions(definitions: DefinitionValue, limit = 2): string {
  if (Array.isArray(definitions)) {
    const parts = definitions
      .map((definition) => definitionText(definition))
      .filter((part) => part !== '')
      .slice(0, limit);
    return parts.length === 0 ? 'No definition yet' : parts.join(' · ');
  }
  if (definitions && typeof definitions === 'object') {
    const text = definitionText(definitions);
    return text === '' ? 'No definition yet' : text;
  }
  return 'No definition yet';
}

function definitionText(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const sense = value as Record<string, unknown>;
    const pos = (sense.pos as string | undefined) ?? undefined;
    const en = sense.en;
    let text = '';
    if (typeof en === 'string') text = en.trim();
    else if (Array.isArray(en)) {
      text = en
        .filter((part): part is string => typeof part === 'string')
        .join('; ');
    }
    if (text === '') return '';
    if (typeof pos === 'string' && pos !== '') return `${pos}. ${text}`;
    return text;
  }
  return '';
}

export function hskLabel(
  level: number | null | undefined,
  language: LanguageCode = 'zh',
): string {
  if (level === null || level === undefined) return language === 'ru' ? '–' : 'HSK –';
  return levelLabel(language, level);
}

export function hskLevelClass(level: number | null | undefined): string {
  switch (level) {
    case 1:
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300';
    case 2:
      return 'bg-teal-500/15 text-teal-700 dark:text-teal-300';
    case 3:
      return 'bg-sky-500/15 text-sky-700 dark:text-sky-300';
    case 4:
      return 'bg-violet-500/15 text-violet-700 dark:text-violet-300';
    case 5:
      return 'bg-amber-500/15 text-amber-700 dark:text-amber-300';
    case 6:
      return 'bg-rose-500/15 text-rose-700 dark:text-rose-300';
    case 7:
      return 'bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300';
    case 8:
      return 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300';
    case 9:
      return 'bg-orange-500/15 text-orange-700 dark:text-orange-300';
    default:
      return 'bg-base-300/60 text-base-content/60';
  }
}

export function HskBadge({
  level,
  language = 'zh',
}: {
  level: number | null | undefined;
  language?: LanguageCode;
}) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wider ${hskLevelClass(level)}`}
    >
      {hskLabel(level, language)}
    </span>
  );
}

export function statusLabel(status: ProgressStatus | string): string {
  switch (status) {
    case 'saved':
      return 'Saved';
    case 'learning':
      return 'Learning';
    case 'needs_practice':
      return 'Needs practice';
    case 'known':
      return 'Known';
    case 'new':
      return 'New';
    default:
      return status;
  }
}

export function statusClass(status: ProgressStatus | string): string {
  switch (status) {
    case 'saved':
      return 'bg-primary/15 text-primary';
    case 'learning':
      return 'bg-sky-500/15 text-sky-700 dark:text-sky-300';
    case 'needs_practice':
      return 'bg-amber-500/15 text-amber-700 dark:text-amber-300';
    case 'known':
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300';
    default:
      return 'bg-base-300/60 text-base-content/60';
  }
}

export function StatusBadge({ status }: { status: ProgressStatus | string }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wider ${statusClass(status)}`}
    >
      <span className="size-1.5 rounded-full bg-current" aria-hidden="true"></span>
      {statusLabel(status)}
    </span>
  );
}

/** Case- and diacritic-insensitive search normalisation. */
export function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function entrySearchHaystack(entry: DictionaryEntry): string {
  return normalizeSearch(
    [
      entry.simplified,
      entry.traditional || '',
      entry.pinyin,
      formatDefinitions(entry.definitions, 10),
    ]
      .filter((part) => part !== '')
      .join(' '),
  );
}

export const IMPORT_STATUS_OPTIONS: Array<{ label: string; value: 'saved' | 'learning' | 'known' }> = [
  { label: 'Saved', value: 'saved' },
  { label: 'Learning', value: 'learning' },
  { label: 'Known', value: 'known' },
];
