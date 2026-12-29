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

/** Splits on commas/newlines; trims + dedupes. Russian also accepts spaces. */
export function parseImportTokens(input: string, language: LanguageCode = 'zh'): string[] {
  const raw = String(input ?? '');
  const parts =
    language === 'ru'
      ? raw.split(/[,，、\r\n;]+/u).flatMap((part) => part.trim().split(/\s+/))
      : raw.split(/[,，、\r\n]+/u);
  return Array.from(
    new Set(
      parts
        .map((token) => token.trim())
        .filter((token) => token !== ''),
    ),
  );
}

/** Mirrors `valid_import_token?/1`: 1..16 chars and at least one target-script char. */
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
    traditional: language === 'ru' ? null : token,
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
