/** Loads the bundled catalog + dictionary and builds lookup indexes. */
import { apiUrl } from './api';
import { kvGet, kvSet } from './db';
import type { Catalog, Chapter, DictionaryEntry, DictionaryData, Sentence, Story, Token } from './types';

export interface CatalogIndex {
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
  entries: DictionaryEntry[];
  byId: Map<number, DictionaryEntry>;
  bySimplified: Map<string, DictionaryEntry[]>;
  byKey: Map<string, DictionaryEntry>;
}

let catalogPromise: Promise<Catalog> | null = null;
let dictionaryPromise: Promise<DictionaryEntry[]> | null = null;

export function loadCatalogJson(): Promise<Catalog> {
  if (!catalogPromise) {
    catalogPromise = fetch('/content/catalog.json').then((r) => {
      if (!r.ok) throw new Error(`Failed to load catalog (${r.status})`);
      return r.json() as Promise<Catalog>;
    });
  }
  return catalogPromise;
}

async function loadBundledDictionary(): Promise<DictionaryEntry[]> {
  const r = await fetch('/content/dictionary.json');
  if (!r.ok) throw new Error(`Failed to load dictionary (${r.status})`);
  const d = (await r.json()) as DictionaryData;
  return d.entries;
}

const DICTIONARY_ETAG_KEY = 'bf:server-dictionary-etag';
const SERVER_DICTIONARY_CACHE_KEY = 'bf:server-dictionary-entries-v1';

export async function loadCachedServerDictionaryEntries(): Promise<DictionaryEntry[]> {
  try {
    const cached = await kvGet<DictionaryEntry[]>(SERVER_DICTIONARY_CACHE_KEY);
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
export async function loadServerDictionaryEntries(): Promise<DictionaryEntry[] | null> {
  try {
    let etag: string | null = null;
    try {
      etag = localStorage.getItem(DICTIONARY_ETAG_KEY);
    } catch {
      /* ignore storage errors */
    }
    const res = await fetch(apiUrl('/api/v1/dictionary'), {
      headers: etag ? { 'If-None-Match': etag } : undefined,
    });
    if (res.status === 304) return null;
    if (!res.ok) return [];
    const nextEtag = res.headers.get('etag');
    if (nextEtag) {
      try {
        localStorage.setItem(DICTIONARY_ETAG_KEY, nextEtag);
      } catch {
        /* ignore storage errors */
      }
    }
    const data = await res.json();
    const entries = data && Array.isArray(data.entries) ? (data.entries as DictionaryEntry[]) : [];
    const bundled = await loadDictionaryJson();
    const bundledById = new Map<number, DictionaryEntry>();
    for (const entry of bundled) bundledById.set(entry.id, entry);
    const delta = entries.filter((entry) => {
      if (!entry || typeof entry.id !== 'number') return false;
      const existing = bundledById.get(entry.id);
      return !existing || !sameDictionaryEntry(existing, entry);
    });
    try {
      await kvSet(SERVER_DICTIONARY_CACHE_KEY, delta);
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
export function loadDictionaryJson(): Promise<DictionaryEntry[]> {
  if (!dictionaryPromise) {
    dictionaryPromise = loadBundledDictionary();
  }
  return dictionaryPromise;
}

function isPublishedOfficial(story: Story): boolean {
  return story.status === 'published' && story.source !== 'custom';
}

export function buildCatalogIndex(catalog: Catalog): CatalogIndex {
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

export function buildDictionaryIndex(entries: DictionaryEntry[]): DictionaryIndex {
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
  return { entries, byId, bySimplified, byKey };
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
