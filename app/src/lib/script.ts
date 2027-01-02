/**
 * Simplified ↔ Traditional display helpers.
 *
 * Display-only: canonical simplified strings remain the source of truth for
 * search, audio keys, Pleco links, sync and stored IDs. The fallback
 * character map is derived from bundled dictionary `simplified`/`traditional`
 * pairs and cached; canonical data is never mutated.
 *
 * Ambiguity note: a simplified character can map to several traditional
 * variants (e.g. 里 → 裡/裏). Exact dictionary token/entry mappings are always
 * preferred; the character fallback picks the most frequent entry (lowest
 * `frequencyRank`, then lowest `id`) deterministically.
 */
import type { DictionaryEntry } from './types';
import type { Script } from './settings';
import type { LanguageCode } from './languages';

export interface ScriptDictionaryLike {
  entries: DictionaryEntry[];
  byId?: Map<number, DictionaryEntry>;
}

export type ScriptDictionary = ScriptDictionaryLike | DictionaryEntry[] | null | undefined;

export interface TokenLike {
  surface: string;
  entryId?: number | null;
  dictionaryEntryId?: number | null;
  dictionaryEntry?: DictionaryEntry | null;
  charStart?: number | null;
  charEnd?: number | null;
}

export interface SentenceLike {
  zhText: string;
  tokens?: TokenLike[] | null;
}

interface CharMaps {
  chars: Map<string, string>;
  words: Map<string, string>;
}

const charMapCache = new WeakMap<object, CharMaps>();

function normalizeDictionary(dictionary: ScriptDictionary): {
  entries: DictionaryEntry[];
  byId: Map<number, DictionaryEntry>;
} | null {
  if (!dictionary) return null;
  if (Array.isArray(dictionary)) {
    const byId = new Map<number, DictionaryEntry>();
    for (const entry of dictionary) byId.set(entry.id, entry);
    return { entries: dictionary, byId };
  }
  if (Array.isArray(dictionary.entries)) {
    const byId = dictionary.byId ?? new Map<number, DictionaryEntry>();
    return { entries: dictionary.entries, byId };
  }
  return null;
}

function rankValue(entry: DictionaryEntry): number {
  return typeof entry.frequencyRank === 'number' && Number.isFinite(entry.frequencyRank)
    ? entry.frequencyRank
    : Number.POSITIVE_INFINITY;
}

function betterCandidate(existing: DictionaryEntry | undefined, next: DictionaryEntry): boolean {
  if (!existing) return true;
  const existingRank = rankValue(existing);
  const nextRank = rankValue(next);
  if (nextRank !== existingRank) return nextRank < existingRank;
  return next.id < existing.id;
}

function buildMaps(entries: DictionaryEntry[]): CharMaps {
  const candidateChars = new Map<string, DictionaryEntry>();
  const candidateWords = new Map<string, DictionaryEntry>();
  for (const entry of entries) {
    const simplified = entry.simplified;
    const traditional = entry.traditional;
    if (typeof simplified !== 'string' || simplified === '') continue;
    if (typeof traditional !== 'string' || traditional === '' || traditional === simplified) {
      continue;
    }
    const simplifiedChars = Array.from(simplified);
    const traditionalChars = Array.from(traditional);
    if (simplifiedChars.length === 1 && traditionalChars.length === 1) {
      if (betterCandidate(candidateChars.get(simplified), entry)) {
        candidateChars.set(simplified, entry);
      }
    } else if (simplifiedChars.length === traditionalChars.length) {
      if (betterCandidate(candidateWords.get(simplified), entry)) {
        candidateWords.set(simplified, entry);
      }
    }
  }
  const chars = new Map<string, string>();
  for (const [simplified, entry] of candidateChars) {
    chars.set(simplified, entry.traditional as string);
  }
  const words = new Map<string, string>();
  for (const [simplified, entry] of candidateWords) {
    words.set(simplified, entry.traditional as string);
  }
  return { chars, words };
}

function mapsFor(dictionary: ScriptDictionary): CharMaps {
  const normalized = normalizeDictionary(dictionary);
  if (!normalized) return { chars: new Map(), words: new Map() };
  const cacheKey: object = Array.isArray(dictionary) ? dictionary : dictionary!;
  const cached = charMapCache.get(cacheKey);
  if (cached) return cached;
  const maps = buildMaps(normalized.entries);
  charMapCache.set(cacheKey, maps);
  return maps;
}

/** Exposed for tests: deterministic simplified → traditional char map. */
export function scriptCharMap(dictionary: ScriptDictionary): ReadonlyMap<string, string> {
  return mapsFor(dictionary).chars;
}

function convertText(text: string, dictionary: ScriptDictionary): string {
  if (!text) return text;
  const { chars, words } = mapsFor(dictionary);
  const graphemes = Array.from(text);
  const out: string[] = [];
  const maxWordLen = 4;
  let index = 0;
  while (index < graphemes.length) {
    // Prefer exact multi-character dictionary mappings first.
    let matched = false;
    if (words.size > 0) {
      for (let len = Math.min(maxWordLen, graphemes.length - index); len >= 2; len -= 1) {
        const chunk = graphemes.slice(index, index + len).join('');
        const mapped = words.get(chunk);
        if (mapped !== undefined) {
          out.push(mapped);
          index += len;
          matched = true;
          break;
        }
      }
    }
    if (matched) continue;
    const char = graphemes[index];
    out.push(chars.get(char) ?? char);
    index += 1;
  }
  return out.join('');
}

function entryForToken(
  token: TokenLike,
  dictionary: { byId: Map<number, DictionaryEntry> } | null,
): DictionaryEntry | null {
  if (token.dictionaryEntry) return token.dictionaryEntry;
  const id = token.dictionaryEntryId ?? token.entryId ?? null;
  if (id != null && dictionary) return dictionary.byId.get(id) ?? null;
  return null;
}

/**
 * Displays a dictionary entry in the chosen script. Only Chinese has a
 * simplified/traditional distinction; Russian, Spanish, and French always show the
 * entry text unchanged.
 */
export function entryDisplay(
  entry: Pick<DictionaryEntry, 'simplified' | 'traditional'> | null | undefined,
  script: Script,
  language: LanguageCode = 'zh',
): string {
  if (!entry) return '';
  if (language !== 'zh') return entry.simplified;
  if (script === 'traditional' && entry.traditional) return entry.traditional;
  return entry.simplified;
}

/**
 * Displays a token surface in the chosen script. Prefers an exact dictionary
 * entry mapping; safely falls back to the canonical token surface.
 */
export function tokenDisplay(
  token: TokenLike | string | null | undefined,
  entry: Pick<DictionaryEntry, 'simplified' | 'traditional'> | null | undefined,
  script: Script,
  language: LanguageCode = 'zh',
): string {
  const surface = typeof token === 'string' ? token : token?.surface ?? '';
  if (!surface || script === 'simplified' || language !== 'zh') return surface;
  if (entry && entry.traditional) {
    if (surface === entry.simplified) return entry.traditional;
    if (entry.simplified && surface.includes(entry.simplified)) {
      return surface.split(entry.simplified).join(entry.traditional);
    }
  }
  return surface;
}

/**
 * Displays sentence text in the chosen script.
 *
 * Tokenized sentences map each token through its dictionary entry while
 * preserving intervening text; non-tokenized text uses the memoized fallback
 * character map. Timings/token IDs are untouched (this returns display text
 * only).
 */
export function sentenceDisplay(
  sentence: SentenceLike | null | undefined,
  dictionary: ScriptDictionary,
  script: Script,
  language: LanguageCode = 'zh',
): string {
  if (!sentence) return '';
  const text = typeof sentence.zhText === 'string' ? sentence.zhText : '';
  if (script === 'simplified' || language !== 'zh' || !text) return text;
  const normalized = normalizeDictionary(dictionary);
  const tokens = Array.isArray(sentence.tokens) ? sentence.tokens : [];
  const usableTokens = tokens.filter(
    (token) =>
      typeof token.charStart === 'number' &&
      typeof token.charEnd === 'number' &&
      Number.isFinite(token.charStart) &&
      Number.isFinite(token.charEnd) &&
      token.charStart >= 0 &&
      token.charEnd > token.charStart,
  );
  if (usableTokens.length === 0) {
    return convertText(text, dictionary);
  }
  const graphemes = Array.from(text);
  const ordered = usableTokens
    .slice()
    .sort((a, b) => (a.charStart as number) - (b.charStart as number));
  const out: string[] = [];
  let cursor = 0;
  for (const token of ordered) {
    const start = token.charStart as number;
    const end = token.charEnd as number;
    if (start < cursor || end > graphemes.length) {
      // Unexpected overlap/range: fall back to char-map conversion.
      return convertText(text, dictionary);
    }
    for (let i = cursor; i < start; i += 1) out.push(graphemes[i]);
    const entry = entryForToken(token, normalized);
    const original = graphemes.slice(start, end).join('');
    const display = tokenDisplay({ ...token, surface: original }, entry, script);
    out.push(display);
    cursor = end;
  }
  for (let i = cursor; i < graphemes.length; i += 1) out.push(graphemes[i]);
  return out.join('');
}

/** True when a dictionary contains at least one distinct traditional form. */
export function hasTraditionalForms(dictionary: ScriptDictionary): boolean {
  const { chars, words } = mapsFor(dictionary);
  return chars.size > 0 || words.size > 0;
}
