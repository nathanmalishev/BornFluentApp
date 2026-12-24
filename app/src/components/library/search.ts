/**
 * Content search for the Library catalogue.
 *
 * TypeScript port of `LanguageApp.Library.search_story_matches/2` (reference:
 * `lib/language_app/library.ex`). Searches story titles/descriptions and story
 * content across English, tone-insensitive pinyin, simplified/traditional
 * characters and dictionary definitions.
 *
 * Token matches are counted per occurrence and sentence text acts as a
 * per-sentence fallback when tokens do not match. Titles match with count 0
 * (used only for ranking), and snippets prefer the sentence's Chinese text.
 */
import type { DictionaryEntry, Story, Token } from '../../lib/types';

export interface StorySearchMatch {
  count: number;
  snippet: string | null;
  titleMatch: boolean;
}

type EmbeddedToken = Token & { dictionaryEntry?: DictionaryEntry | null };

/**
 * Mirrors `normalize_search_text/1`: decomposes accents, drops combining marks
 * except the diaeresis on ü (U+0308), downcases, recomposes, collapses
 * whitespace and trims. Pinyin tones are removed while ü is preserved.
 */
export function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/(?!\u0308)\p{Mn}/gu, '')
    .toLowerCase()
    .normalize('NFC')
    .replace(/\s+/gu, ' ')
    .trim();
}

export function compactSearchText(value: string): string {
  return value.replace(/\s+/gu, '');
}

export function normalizeSearchQuery(query: string | null | undefined): {
  needle: string;
  compact: string;
} {
  if (typeof query !== 'string') return { needle: '', compact: '' };
  const needle = normalizeSearchText(query);
  return { needle, compact: compactSearchText(needle) };
}

function countNeedle(text: string, needle: string): number {
  if (needle === '') return 0;
  return text.split(needle).length - 1;
}

function countTextMatches(text: unknown, needle: string, compact: string): number {
  if (typeof text !== 'string') return 0;
  const normalized = normalizeSearchText(text);
  return Math.max(
    countNeedle(normalized, needle),
    countNeedle(compactSearchText(normalized), compact),
  );
}

function textMatches(fields: unknown[], needle: string, compact: string): boolean {
  if (needle === '') return false;
  return fields.some((field) => {
    if (typeof field !== 'string') return false;
    const normalized = normalizeSearchText(field);
    return (
      normalized.includes(needle) || compactSearchText(normalized).includes(compact)
    );
  });
}

function definitionsText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(definitionsText).join(' ');
  if (typeof value === 'object') {
    return Object.values(value as Record<string, unknown>).map(definitionsText).join(' ');
  }
  return String(value);
}

function firstNonEmpty(...values: Array<string | null | undefined>): string | null {
  for (const value of values) {
    if (typeof value === 'string' && value !== '') return value;
  }
  return null;
}

interface InternalStats {
  count: number;
  snippet: string | null;
  sentenceCounts: Map<number, number>;
}

/**
 * Searches the given stories (restricting results to them, like the
 * `:story_ids` option in the reference). Only published stories match; drafts
 * are always excluded. Blank queries return an empty map keyed by story id.
 */
export function searchStoryMatches(
  query: string | null | undefined,
  stories: Story[],
  dictionaryById?: Map<number, DictionaryEntry>,
): Map<number, StorySearchMatch> {
  const { needle, compact } = normalizeSearchQuery(query);
  const result = new Map<number, StorySearchMatch>();
  if (needle === '') return result;

  const published = (stories || []).filter(
    (story) => story && story.status === 'published',
  );
  if (published.length === 0) return result;

  // Title / description matches carry count 0 and set title_match? = true.
  for (const story of published) {
    if (textMatches([story.titleEn, story.titleZh, story.description], needle, compact)) {
      result.set(story.id, { count: 0, snippet: null, titleMatch: true });
    }
  }

  // Token matches: count each matching token occurrence.
  const tokenMatches = new Map<number, InternalStats>();
  for (const story of published) {
    for (const chapter of story.chapters || []) {
      for (const sentence of chapter.sentences || []) {
        for (const token of sentence.tokens || []) {
          if (!token) continue;
          const embedded = (token as EmbeddedToken).dictionaryEntry;
          const entry =
            embedded ??
            (token.dictionaryEntryId != null && dictionaryById
              ? dictionaryById.get(token.dictionaryEntryId)
              : undefined) ??
            null;
          const matches = textMatches(
            [
              token.surface,
              token.pinyin,
              entry?.simplified,
              entry?.traditional,
              entry?.pinyin,
              definitionsText(entry?.definitions),
            ],
            needle,
            compact,
          );
          if (!matches) continue;
          const snippet = firstNonEmpty(
            sentence.zhText,
            sentence.enText,
            sentence.pinyin,
          );
          let stats = tokenMatches.get(story.id);
          if (!stats) {
            stats = { count: 0, snippet: null, sentenceCounts: new Map() };
            tokenMatches.set(story.id, stats);
          }
          stats.count += 1;
          if (!stats.snippet) stats.snippet = snippet;
          stats.sentenceCounts.set(
            sentence.id,
            (stats.sentenceCounts.get(sentence.id) || 0) + 1,
          );
        }
      }
    }
  }

  // Sentence-text fallback (per sentence).
  const sentenceMatches = new Map<number, InternalStats>();
  for (const story of published) {
    for (const chapter of story.chapters || []) {
      for (const sentence of chapter.sentences || []) {
        const count = Math.max(
          countTextMatches(sentence.zhText, needle, compact),
          countTextMatches(sentence.pinyin, needle, compact),
          countTextMatches(sentence.enText, needle, compact),
        );
        if (count <= 0) continue;
        const snippet = firstNonEmpty(sentence.zhText, sentence.enText, sentence.pinyin);
        let stats = sentenceMatches.get(story.id);
        if (!stats) {
          stats = { count: 0, snippet: null, sentenceCounts: new Map() };
          sentenceMatches.set(story.id, stats);
        }
        stats.count += count;
        if (!stats.snippet) stats.snippet = snippet;
        stats.sentenceCounts.set(sentence.id, count);
      }
    }
  }

  // Merge token stats into title matches (max count, preserve first snippet).
  for (const [storyId, stats] of tokenMatches) {
    const existing = result.get(storyId) ?? {
      count: 0,
      snippet: null,
      titleMatch: false,
    };
    result.set(storyId, {
      count: Math.max(existing.count, stats.count),
      snippet: existing.snippet || stats.snippet,
      titleMatch: existing.titleMatch,
    });
  }

  // Merge sentence fallbacks only for sentences without token matches.
  for (const [storyId, stats] of sentenceMatches) {
    const tokenSentenceCounts = tokenMatches.get(storyId)?.sentenceCounts ?? new Map();
    let fallbackCount = 0;
    for (const [sentenceId, count] of stats.sentenceCounts) {
      if (!tokenSentenceCounts.has(sentenceId)) fallbackCount += count;
    }
    if (fallbackCount <= 0) continue;
    const existing = result.get(storyId) ?? {
      count: 0,
      snippet: null,
      titleMatch: false,
    };
    result.set(storyId, {
      count: existing.count + fallbackCount,
      snippet: existing.snippet || stats.snippet,
      titleMatch: existing.titleMatch,
    });
  }

  return result;
}
