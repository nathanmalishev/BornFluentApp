/**
 * Pure helpers for vocabulary mass-import, ported from
 * `LanguageApp.Vocabulary.import_words/3` in the reference Phoenix app.
 */
import type { DictionaryEntry } from './types';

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

/** Splits on ASCII/full-width commas, `、`, and newlines; trims + dedupes. */
export function parseImportTokens(input: string): string[] {
  return Array.from(
    new Set(
      String(input ?? '')
        .split(/[,，、\r\n]+/u)
        .map((token) => token.trim())
        .filter((token) => token !== ''),
    ),
  );
}

/** Mirrors `valid_import_token?/1`: 1..16 chars and at least one Han char. */
export function isValidImportToken(token: string): boolean {
  if (typeof token !== 'string') return false;
  const length = Array.from(token).length;
  if (length < 1 || length > MAX_IMPORT_TOKEN_LENGTH) return false;
  return /\p{Script=Han}/u.test(token);
}

export function isValidImportStatus(status: unknown): status is (typeof IMPORT_STATUSES)[number] {
  return typeof status === 'string' && (IMPORT_STATUSES as readonly string[]).includes(status);
}

export function makeCustomDictionaryEntry(
  token: string,
  id: number,
): DictionaryEntry {
  return {
    id,
    simplified: token,
    traditional: token,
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
