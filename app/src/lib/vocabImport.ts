/**
 * Pure helpers for vocabulary mass-import, ported from
 * `LanguageApp.Vocabulary.import_words/3` in the reference Phoenix app.
 */
import type { DictionaryEntry } from './types';
import type { LanguageCode } from './languages';

export const MAX_IMPORT_WORDS = 500;
export const MAX_IMPORT_TOKEN_LENGTH = 16;
/** Local-only dictionary ids for imported words not in the bundled dictionary. */
export const CUSTOM_ENTRY_ID_BASE = 10_000_000;

export const IMPORT_STATUSES = [
  'new',
  'saved',
  'learning',
  'known',
  'needs_practice',
] as const;

/**
 * Splits on commas/newlines; trims + dedupes. Russian also accepts spaces.
 * Spanish/French mirror `WordPool.parse/2`: split on any run that is not a
 * Latin letter or combining mark (`[^\p{Latin}\p{M}]+`), so commas, newlines,
 * spaces, and hyphens/apostrophes separate tokens while accented letters and
 * `ñ`/`œ` stay intact. (JS spells the backend `\p{Latin}` property as
 * `\p{Script=Latin}`.) Tokens keep the casing the learner typed.
 */
export function parseImportTokens(input: string, language: LanguageCode = 'zh'): string[] {
  const raw = String(input ?? '');
  const parts =
    language === 'ru'
      ? raw.split(/[,，、\r\n;]+/u).flatMap((part) => part.trim().split(/\s+/))
      : language === 'es' || language === 'fr'
        ? raw.split(/[^\p{Script=Latin}\p{M}]+/u)
        : raw.split(/[,，、\r\n]+/u);
  return Array.from(
    new Set(
      parts
        .map((token) => token.trim())
        .filter((token) => token !== ''),
    ),
  );
}

/**
 * Mirrors `valid_import_token?/1`: 1..16 chars and at least one target-script
 * char. Spanish/French follow the backend Latin rule
 * (`~r/^[\p{Latin}\p{M}]+$/u`): Latin letters plus combining marks (accents,
 * `ñ`, `ü`, `œ`), at least one Latin letter. Unlike Russian imports, hyphens
 * and apostrophes are rejected for Spanish/French (the backend tokenizer
 * separates them inside sentences, and `parseImportTokens` splits on them).
 */
export function isValidImportToken(
  token: string,
  language: LanguageCode = 'zh',
): boolean {
  if (typeof token !== 'string') return false;
  const length = Array.from(token).length;
  if (length < 1 || length > MAX_IMPORT_TOKEN_LENGTH) return false;
  if (language === 'ru') {
    if (!/\p{Script=Cyrillic}/u.test(token)) return false;
    return /^[\p{Script=Cyrillic}\u0301\sёЁ-]+$/u.test(token);
  }
  if (language === 'es' || language === 'fr') {
    if (!/\p{Script=Latin}/u.test(token)) return false;
    return /^[\p{Script=Latin}\p{M}]+$/u.test(token);
  }
  return /\p{Script=Han}/u.test(token);
}

export function isValidImportStatus(status: unknown): status is (typeof IMPORT_STATUSES)[number] {
  return typeof status === 'string' && (IMPORT_STATUSES as readonly string[]).includes(status);
}

export function makeCustomDictionaryEntry(
  token: string,
  id: number,
  language: LanguageCode = 'zh',
): DictionaryEntry {
  return {
    id,
    simplified: token,
    // Only Chinese has a traditional script; Russian/Spanish/French custom
    // entries must not store a bogus traditional form.
    traditional: language === 'zh' ? token : null,
    pinyin: '',
    definitions: [],
    hskLevel: null,
    pos: null,
    frequencyRank: null,
    audioKey: null,
  };
}

/**
 * Ids for locally-created dictionary entries. Uses a high positive range so
 * existing helpers that require positive entry ids keep working.
 */
export function nextCustomEntryId(
  customEntries: DictionaryEntry[],
  wordProgressIds: Array<string | number> = [],
): number {
  let max = CUSTOM_ENTRY_ID_BASE - 1;
  for (const entry of customEntries) {
    if (Number.isInteger(entry.id) && entry.id > max) max = entry.id;
  }
  for (const raw of wordProgressIds) {
    const id = Number(raw);
    if (Number.isInteger(id) && id >= CUSTOM_ENTRY_ID_BASE && id > max) max = id;
  }
  return max + 1;
}
