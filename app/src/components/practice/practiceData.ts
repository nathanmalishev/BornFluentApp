// Practice item selection, URL helpers and display helpers. Mirrors the
// reference queries in LanguageApp.Practice (list_practice_words,
// list_practice_sentences) and PracticeLive / PracticeSetupLive helpers.

import type { CatalogIndex, DictionaryIndex } from '../../lib/catalog';
import type { Chapter, DictionaryEntry, Sentence, Story } from '../../lib/types';
import {
  languageLevels,
  levelLabel,
  parseLevel as parseLanguageLevel,
  type LanguageCode,
} from '../../lib/languages';

export type PracticeMode = 'words' | 'sentences';

export interface PracticeSentenceItem {
  sentence: Sentence;
  chapter: Chapter;
  story: Story;
}

export type PracticeItem = DictionaryEntry | PracticeSentenceItem;

export const PRACTICE_LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

export function practiceLevels(language: LanguageCode = 'zh'): number[] {
  return languageLevels(language);
}
export const PRACTICE_ITEM_LIMIT = 20;
export const PRACTICE_URL_PARAM_KEYS = ['mode', 'level', 'id', 'attempt', 'details'] as const;
export const SETUP_URL_PARAM_KEYS = ['mode', 'level', 'id'] as const;

function isPublishedOfficial(story: Story): boolean {
  return story.status === 'published' && story.source !== 'custom';
}

/** Port of Practice.list_practice_words/2: HSK filter, frequency rank asc, id asc, limit 20. */
export function loadPracticeWords(dictionary: DictionaryIndex, level: number): DictionaryEntry[] {
  return dictionary.entries
    .filter((entry) => entry.hskLevel === level)
    .slice()
    .sort((a, b) => {
      const ar = a.frequencyRank ?? Number.POSITIVE_INFINITY;
      const br = b.frequencyRank ?? Number.POSITIVE_INFINITY;
      if (ar !== br) return ar - br;
      return a.id - b.id;
    })
    .slice(0, PRACTICE_ITEM_LIMIT);
}

/** Port of Practice.list_practice_sentences/2: published non-custom stories filtered by HSK level. */
export function loadPracticeSentences(catalog: CatalogIndex, level: number): PracticeSentenceItem[] {
  const items: PracticeSentenceItem[] = [];
  for (const story of catalog.stories) {
    if (!isPublishedOfficial(story)) continue;
    if (story.hskLevel !== level) continue;
    for (const chapter of story.chapters) {
      for (const sentence of chapter.sentences) {
        items.push({ sentence, chapter, story });
      }
    }
  }
  return items
    .slice()
    .sort((a, b) => {
      if (a.story.hskLevel !== b.story.hskLevel) return a.story.hskLevel - b.story.hskLevel;
      if (a.story.id !== b.story.id) return a.story.id - b.story.id;
      const ac = a.chapter.position ?? 0;
      const bc = b.chapter.position ?? 0;
      if (ac !== bc) return ac - bc;
      const ap = a.sentence.position ?? 0;
      const bp = b.sentence.position ?? 0;
      if (ap !== bp) return ap - bp;
      return a.sentence.id - b.sentence.id;
    })
    .slice(0, PRACTICE_ITEM_LIMIT);
}

export function itemIdOf(mode: PracticeMode, item: PracticeItem): number {
  return mode === 'words' ? (item as DictionaryEntry).id : (item as PracticeSentenceItem).sentence.id;
}

export function resolveIndex(
  itemIds: number[],
  id: number | null,
): number | null {
  if (itemIds.length === 0) return null;
  if (id === null) return 0;
  const found = itemIds.indexOf(id);
  return found >= 0 ? found : 0;
}

export function parseMode(value: string | null | undefined): PracticeMode {
  return value === 'sentences' ? 'sentences' : 'words';
}

export function parseLevel(
  value: string | null | undefined,
  fallback: number | null = null,
  language: LanguageCode = 'zh',
): number | null {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  const parsed = parseLanguageLevel(language, trimmed);
  return parsed ?? fallback;
}

export function parseId(value: string | null | undefined): number | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!/^[+-]?\d+$/.test(trimmed)) return null;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

function definitionLabel(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (Array.isArray(value)) {
    return value
      .map(definitionLabel)
      .filter((label) => label !== '')
      .join(' · ');
  }
  if (value && typeof value === 'object') {
    return definitionsText(Object.values(value as Record<string, unknown>));
  }
  return '';
}

export function definitionsText(definitions: unknown): string {
  if (Array.isArray(definitions)) {
    return definitions
      .map(definitionLabel)
      .filter((label) => label !== '')
      .join(' · ');
  }
  if (definitions && typeof definitions === 'object') {
    return definitionsText(Object.values(definitions as Record<string, unknown>));
  }
  return '';
}

export function sentenceStoryTitle(item: PracticeSentenceItem): string {
  return item.story.titleEn || item.story.titleZh || 'Story';
}

export function sentenceHskLevel(item: PracticeSentenceItem): number | null {
  return typeof item.story.hskLevel === 'number' ? item.story.hskLevel : null;
}

export function sentenceChapterPosition(item: PracticeSentenceItem): number {
  return typeof item.chapter.position === 'number' ? item.chapter.position + 1 : 1;
}

export function setSummary(
  mode: PracticeMode,
  level: number,
  language: LanguageCode = 'zh',
): string {
  const label = levelLabel(language, level);
  return mode === 'sentences' ? `${label} · Sentences` : `${label} · Words`;
}

export interface PracticePathParams {
  mode: PracticeMode;
  level: number;
  id?: number | null;
  attempt?: number | null;
  details?: boolean;
}

export function practiceSearchParams({
  mode,
  level,
  id,
  attempt,
  details,
}: PracticePathParams): URLSearchParams {
  const params = new URLSearchParams();
  params.set('mode', mode);
  params.set('level', String(level));
  if (id !== undefined && id !== null) params.set('id', String(id));
  if (attempt !== undefined && attempt !== null) params.set('attempt', String(attempt));
  if (details) params.set('details', 'true');
  return params;
}

export function practicePath(params: PracticePathParams): string {
  const query = practiceSearchParams(params).toString();
  return query ? `/practice?${query}` : '/practice';
}

export function setupSearchParams(
  mode: PracticeMode,
  level: number,
  id?: number | null,
): URLSearchParams {
  return practiceSearchParams({ mode, level, id });
}

export function setupPath(mode: PracticeMode, level: number, id?: number | null): string {
  const query = setupSearchParams(mode, level, id).toString();
  return query ? `/practice/setup?${query}` : '/practice/setup';
}

export function normalizeSearchParams(
  searchParams: URLSearchParams,
  keys: readonly string[],
): Record<string, string> {
  const normalized: Record<string, string> = {};
  for (const key of keys) {
    const value = searchParams.get(key);
    if (value !== null && value !== '') normalized[key] = value;
  }
  return normalized;
}

export function recordsEqual(a: Record<string, string>, b: Record<string, string>): boolean {
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) return false;
  for (const key of aKeys) {
    if (!Object.prototype.hasOwnProperty.call(b, key)) return false;
    if (a[key] !== b[key]) return false;
  }
  return true;
}
