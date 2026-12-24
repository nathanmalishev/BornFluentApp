/** Loads the bundled catalog + dictionary and builds lookup indexes. */
import { apiUrl } from './api';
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

async function loadServerDictionary(): Promise<DictionaryEntry[]> {
  try {
    const res = await fetch(apiUrl('/api/v1/dictionary'));
    if (!res.ok) return [];
    const data = await res.json();
    return data && Array.isArray(data.entries) ? (data.entries as DictionaryEntry[]) : [];
  } catch {
    return [];
  }
}

export function loadDictionaryJson(): Promise<DictionaryEntry[]> {
  if (!dictionaryPromise) {
    dictionaryPromise = (async () => {
      const [bundled, server] = await Promise.all([loadBundledDictionary(), loadServerDictionary()]);
      if (server.length === 0) return bundled;
      const byId = new Map<number, DictionaryEntry>();
      for (const entry of bundled) byId.set(entry.id, entry);
      for (const entry of server) {
        if (entry && typeof entry.id === 'number') byId.set(entry.id, entry);
      }
      return Array.from(byId.values());
    })();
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
export function storyKnownWordStats(
  story: Story,
  statusForEntry: (entryId: number | null) => string | null | undefined,
): StoryKnownStats {
  const seen = new Set<number>();
  let known = 0;
  for (const chapter of story.chapters) {
    for (const sentence of chapter.sentences) {
      for (const token of sentence.tokens) {
        const id = token.dictionaryEntryId;
        if (!id || seen.has(id)) continue;
        seen.add(id);
        if (statusForEntry(id) === 'known') known += 1;
      }
    }
  }
  const total = seen.size;
  const percent = total === 0 ? 0 : Math.round((known / total) * 100);
  return { known, total, percent };
}

export function storyWordCount(story: Story): number {
  let n = 0;
  for (const chapter of story.chapters) {
    for (const sentence of chapter.sentences) {
      n += sentence.tokens.length;
    }
  }
  return n;
}

/** All distinct dictionary entry ids referenced by a story (for vocab linking). */
export function storyDictionaryEntryIds(story: Story): Set<number> {
  const ids = new Set<number>();
  for (const chapter of story.chapters) {
    for (const sentence of chapter.sentences) {
      for (const token of sentence.tokens) {
        if (token.dictionaryEntryId) ids.add(token.dictionaryEntryId);
      }
    }
  }
  return ids;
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
