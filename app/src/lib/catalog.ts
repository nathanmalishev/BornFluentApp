/** Loads the bundled catalog + dictionary and builds lookup indexes. */
import { apiRequestUrl } from './api';
import { kvGet, kvSet } from './db';
import { languageConfig, languagePaths, type LanguageCode } from './languages';
import type { Catalog, Chapter, DictionaryEntry, DictionaryData, Sentence, Story, Token } from './types';

export interface CatalogIndex {
  language: LanguageCode;
  stories: Story[];
  storyById: Map<number, Story>;
  storyBySlug: Map<string, Story>;
  officialStories: Story[];
  levels: number[];
  sentenceById: Map<number, Sentence>;
  sentenceStory: Map<number, { story: Story; chapter: Chapter; sentence: Sentence }>;
  chapterById: Map<number, { story: Story; chapter: Chapter }>;
}

export interface DictionaryIndex {
  language: LanguageCode;
  entries: DictionaryEntry[];
  byId: Map<number, DictionaryEntry>;
  bySimplified: Map<string, DictionaryEntry[]>;
  byKey: Map<string, DictionaryEntry>;
}

export interface FormsIndex {
  language: LanguageCode;
  /** Normalized surface form → dictionary entry id (Russian/Spanish/French). */
  forms: Map<string, number>;
  lookup: (form: string) => number | null;
}

const catalogPromises = new Map<LanguageCode, Promise<Catalog>>();
const dictionaryPromises = new Map<LanguageCode, Promise<DictionaryEntry[]>>();
const formsPromises = new Map<LanguageCode, Promise<FormsIndex>>();

export function loadCatalogJson(language: LanguageCode = 'zh'): Promise<Catalog> {
  const lang = languageConfig(language).code;
  let promise = catalogPromises.get(lang);
  if (!promise) {
    const path = languagePaths(lang).catalogPath;
    promise = fetch(path).then((r) => {
      if (!r.ok) throw new Error(`Failed to load catalog (${r.status})`);
      return r.json() as Promise<Catalog>;
    });
    catalogPromises.set(lang, promise);
    promise.catch(() => catalogPromises.delete(lang));
  }
  return promise;
}

async function loadBundledDictionary(language: LanguageCode): Promise<DictionaryEntry[]> {
  const path = languagePaths(language).dictionaryPath;
  const r = await fetch(path);
  if (!r.ok) throw new Error(`Failed to load dictionary (${r.status})`);
  const d = (await r.json()) as DictionaryData;
  return d.entries;
}

function dictionaryEtagKey(language: LanguageCode): string {
  return language === 'zh' ? 'bf:server-dictionary-etag' : `bf:server-dictionary-etag:${language}`;
}

function serverDictionaryCacheKey(language: LanguageCode): string {
  return language === 'zh'
    ? 'bf:server-dictionary-entries-v1'
    : `bf:server-dictionary-entries-v1:${language}`;
}

export async function loadCachedServerDictionaryEntries(
  language: LanguageCode = 'zh',
): Promise<DictionaryEntry[]> {
  try {
    const cached = await kvGet<DictionaryEntry[]>(serverDictionaryCacheKey(language));
    return Array.isArray(cached) ? cached : [];
  } catch {
    return [];
  }
}

/**
 * Fetches DB-only dictionary entries from the mobile API. Runs after boot so
 * the bundled dictionary is never blocked on a multi-megabyte network response.
 * Returns `null` when the server reports the cached version is unchanged.
 */
export async function loadServerDictionaryEntries(
  language: LanguageCode = 'zh',
): Promise<DictionaryEntry[] | null> {
  const lang = languageConfig(language).code;
  try {
    let etag: string | null = null;
    const etagKey = dictionaryEtagKey(lang);
    try {
      etag = localStorage.getItem(etagKey);
    } catch {
      /* ignore storage errors */
    }
    const res = await fetch(apiRequestUrl('/api/v1/dictionary', lang), {
      headers: etag ? { 'If-None-Match': etag } : undefined,
    });
    if (res.status === 304) return null;
    if (!res.ok) return [];
    const nextEtag = res.headers.get('etag');
    if (nextEtag) {
      try {
        localStorage.setItem(etagKey, nextEtag);
      } catch {
        /* ignore storage errors */
      }
    }
    const data = await res.json();
    const entries = data && Array.isArray(data.entries) ? (data.entries as DictionaryEntry[]) : [];
    const bundled = await loadDictionaryJson(lang);
    const bundledById = new Map<number, DictionaryEntry>();
    for (const entry of bundled) bundledById.set(entry.id, entry);
    const delta = entries.filter((entry) => {
      if (!entry || typeof entry.id !== 'number') return false;
      const existing = bundledById.get(entry.id);
      return !existing || !sameDictionaryEntry(existing, entry);
    });
    try {
      await kvSet(serverDictionaryCacheKey(lang), delta);
    } catch {
      /* cache is best-effort */
    }
    return delta;
  } catch {
    return [];
  }
}

function sameDictionaryEntry(a: DictionaryEntry, b: DictionaryEntry): boolean {
  if (
    a.id !== b.id ||
    a.simplified !== b.simplified ||
    a.traditional !== b.traditional ||
    a.pinyin !== b.pinyin ||
    a.hskLevel !== b.hskLevel ||
    a.pos !== b.pos ||
    a.frequencyRank !== b.frequencyRank ||
    a.audioKey !== b.audioKey
  ) {
    return false;
  }
  const ad = a.definitions;
  const bd = b.definitions;
  if (ad === bd) return true;
  if (!Array.isArray(ad) || !Array.isArray(bd) || ad.length !== bd.length) return false;
  for (let i = 0; i < ad.length; i += 1) {
    if (ad[i] !== bd[i]) return false;
  }
  return true;
}

/**
 * Merges server dictionary entries into the bundled set. Entries that are
 * byte-for-byte equivalent are left untouched (the API returns the bundled
 * rows plus DB-only additions), so unchanged data keeps the same array.
 */
export function mergeDictionaryEntries(
  bundled: DictionaryEntry[],
  server: DictionaryEntry[],
): DictionaryEntry[] {
  if (server.length === 0) return bundled;
  const byId = new Map<number, DictionaryEntry>();
  for (const entry of bundled) byId.set(entry.id, entry);
  let changed = false;
  for (const entry of server) {
    if (!entry || typeof entry.id !== 'number') continue;
    const existing = byId.get(entry.id);
    if (existing && sameDictionaryEntry(existing, entry)) continue;
    byId.set(entry.id, entry);
    changed = true;
  }
  return changed ? Array.from(byId.values()) : bundled;
}

/**
 * Loads the bundled dictionary only. This is the boot-critical path and is
 * fully local; DB-only entries are merged in the background after boot via
 * `loadServerDictionaryEntries` + `mergeDictionaryEntries`.
 */
export function loadDictionaryJson(language: LanguageCode = 'zh'): Promise<DictionaryEntry[]> {
  const lang = languageConfig(language).code;
  let promise = dictionaryPromises.get(lang);
  if (!promise) {
    promise = loadBundledDictionary(lang);
    dictionaryPromises.set(lang, promise);
    promise.catch(() => dictionaryPromises.delete(lang));
  }
  return promise;
}

/**
 * Normalizes a surface form for the forms lookup:
 * - Russian: trim, lowercase, `ё` → `е` (legacy behavior).
 * - Spanish/French: trim, lowercase, NFC — accents preserved (`si` ≠ `sí`,
 *   `cote` ≠ `côte`, matching the backend tokenizer `normalize_form/1`).
 * - Chinese: trim, lowercase (forms.json is unused for zh).
 */
export function normalizeFormKey(
  value: string,
  language: LanguageCode = 'ru',
): string {
  const trimmed = value.trim().toLowerCase();
  if (language === 'ru') return trimmed.replace(/ё/g, 'е');
  if (language === 'es' || language === 'fr') return trimmed.normalize('NFC');
  return trimmed;
}

/** Builds the normalized form → entry id index for a language. */
export function buildFormsIndex(
  forms: Record<string, number | string> | null | undefined,
  language: LanguageCode = 'zh',
): FormsIndex {
  const lang = languageConfig(language).code;
  const map = new Map<string, number>();
  if (forms && typeof forms === 'object') {
    for (const [key, value] of Object.entries(forms)) {
      const id = typeof value === 'number' ? value : Number(value);
      if (typeof key === 'string' && Number.isInteger(id)) {
        map.set(normalizeFormKey(key, lang), id);
      }
    }
  }
  return {
    language: lang,
    forms: map,
    lookup: (form: string) => map.get(normalizeFormKey(form, lang)) ?? null,
  };
}

/**
 * Loads the normalized form → entry id lookup for a language (formsPath is
 * null for zh, so that resolves to an empty index). No-arg calls default to
 * Russian for backward compatibility. Spanish/French `forms.json` is
 * `{forms: {normalized: entryId}}` with NFC/accent-preserving keys.
 */
export async function loadFormsIndex(language: LanguageCode = 'ru'): Promise<FormsIndex> {
  const lang = languageConfig(language).code;
  let promise = formsPromises.get(lang);
  if (!promise) {
    promise = (async () => {
      const path = languagePaths(lang).formsPath;
      if (!path) return buildFormsIndex(null, lang);
      try {
        const res = await fetch(path);
        if (res.ok) {
          const data = await res.json();
          const forms = data && typeof data === 'object' ? data.forms || data : {};
          return buildFormsIndex(forms, lang);
        }
      } catch {
        /* forms lookup is optional; fall back to dictionary matching */
      }
      return buildFormsIndex(null, lang);
    })();
    formsPromises.set(lang, promise);
    promise.catch(() => formsPromises.delete(lang));
  }
  return promise;
}

/** Test helper: clears module-level content caches. */
export function __resetCatalogForTests(): void {
  catalogPromises.clear();
  dictionaryPromises.clear();
  formsPromises.clear();
}

function isPublishedOfficial(story: Story): boolean {
  return story.status === 'published' && story.source !== 'custom';
}

export function buildCatalogIndex(catalog: Catalog, language: LanguageCode = 'zh'): CatalogIndex {
  // Official stories sorted like LanguageApp.Library.list_published_stories/1:
  // HSK level ascending, then published_at descending (nil last).
  const officialStories = catalog.stories
    .filter(isPublishedOfficial)
    .slice()
    .sort((a, b) => {
      if (a.hskLevel !== b.hskLevel) return a.hskLevel - b.hskLevel;
      const pa = a.publishedAt ? Date.parse(a.publishedAt) : 0;
      const pb = b.publishedAt ? Date.parse(b.publishedAt) : 0;
      return pb - pa;
    });
  const storyById = new Map<number, Story>();
  const storyBySlug = new Map<string, Story>();
  const sentenceById = new Map<number, Sentence>();
  const sentenceStory = new Map<number, { story: Story; chapter: Chapter; sentence: Sentence }>();
  const chapterById = new Map<number, { story: Story; chapter: Chapter }>();
  for (const story of catalog.stories) {
    storyById.set(story.id, story);
    storyBySlug.set(story.slug, story);
    for (const chapter of story.chapters) {
      chapterById.set(chapter.id, { story, chapter });
      for (const sentence of chapter.sentences) {
        sentenceById.set(sentence.id, sentence);
        sentenceStory.set(sentence.id, { story, chapter, sentence });
      }
    }
  }
  const levelSet = new Set<number>();
  for (const s of officialStories) levelSet.add(s.hskLevel);
  const levels = Array.from(levelSet).sort((a, b) => a - b);
  return {
    language: languageConfig(language).code,
    stories: catalog.stories,
    storyById,
    storyBySlug,
    officialStories,
    levels,
    sentenceById,
    sentenceStory,
    chapterById,
  };
}

export function buildDictionaryIndex(
  entries: DictionaryEntry[],
  language: LanguageCode = 'zh',
): DictionaryIndex {
  const byId = new Map<number, DictionaryEntry>();
  const bySimplified = new Map<string, DictionaryEntry[]>();
  const byKey = new Map<string, DictionaryEntry>();
  for (const e of entries) {
    byId.set(e.id, e);
    const list = bySimplified.get(e.simplified);
    if (list) list.push(e);
    else bySimplified.set(e.simplified, [e]);
    byKey.set(`${e.simplified}\u0000${e.pinyin}`, e);
  }
  return { language: languageConfig(language).code, entries, byId, bySimplified, byKey };
}

export interface StoryKnownStats {
  known: number;
  total: number;
  percent: number;
}

/**
 * Mirrors LanguageApp.Library.story_known_word_stats/2: unique dictionary
 * entries referenced by the story's tokens; known = status "known".
 */
const storyEntryIdsCache = new WeakMap<Story, number[]>();
const storyWordCountCache = new WeakMap<Story, number>();

function storyEntryIds(story: Story): number[] {
  const cached = storyEntryIdsCache.get(story);
  if (cached) return cached;
  const seen = new Set<number>();
  for (const chapter of story.chapters) {
    for (const sentence of chapter.sentences) {
      for (const token of sentence.tokens) {
        if (token.dictionaryEntryId) seen.add(token.dictionaryEntryId);
      }
    }
  }
  const ids = Array.from(seen);
  storyEntryIdsCache.set(story, ids);
  return ids;
}

export function storyKnownWordStats(
  story: Story,
  statusForEntry: (entryId: number | null) => string | null | undefined,
): StoryKnownStats {
  let known = 0;
  const ids = storyEntryIds(story);
  for (const id of ids) {
    if (statusForEntry(id) === 'known') known += 1;
  }
  const total = ids.length;
  const percent = total === 0 ? 0 : Math.round((known / total) * 100);
  return { known, total, percent };
}

export function storyWordCount(story: Story): number {
  const cached = storyWordCountCache.get(story);
  if (cached !== undefined) return cached;
  let n = 0;
  for (const chapter of story.chapters) {
    for (const sentence of chapter.sentences) {
      n += sentence.tokens.length;
    }
  }
  storyWordCountCache.set(story, n);
  return n;
}

/** All distinct dictionary entry ids referenced by a story (for vocab linking). */
export function storyDictionaryEntryIds(story: Story): Set<number> {
  return new Set(storyEntryIds(story));
}

export function tokenForChar(tokens: Token[], charIndex: number): Token | null {
  for (const token of tokens) {
    if (charIndex >= token.charStart && charIndex < token.charEnd) return token;
  }
  return null;
}

export function formatPublishedDate(iso: string | null): string {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return '';
  }
}
