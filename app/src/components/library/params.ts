/** URL-state helpers mirroring LibraryLive's param parsing/canonicalization. */
import { parseLevel as parseLanguageLevel, type LanguageCode } from '../../lib/languages';

export type LibraryCategory = 'all' | 'official' | 'community' | 'mine';

export const LIBRARY_PARAM_KEYS = ['q', 'level', 'category', 'page'] as const;
export const LIBRARY_PER_PAGE = 12;

export function normalizeQuery(value: string | null | undefined): string {
  if (typeof value !== 'string') return '';
  return Array.from(value.trim()).slice(0, 120).join('');
}

export function parseCategory(
  value: string | null | undefined,
  signedIn: boolean,
): LibraryCategory {
  if (value === 'official') return 'official';
  if (value === 'community') return 'community';
  if (value === 'mine' && signedIn) return 'mine';
  return 'all';
}

export function parseLevel(
  value: string | number | null | undefined,
  language: LanguageCode = 'zh',
): number | null {
  if (value === 'all') return null;
  if (typeof value === 'number') return parseLanguageLevel(language, value);
  if (typeof value === 'string') return parseLanguageLevel(language, value);
  return null;
}

export function parsePage(value: string | number | null | undefined): number {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value > 0 ? value : 1;
  }
  if (typeof value === 'string' && /^[0-9]+$/.test(value)) {
    const parsed = Number(value);
    return parsed > 0 ? parsed : 1;
  }
  return 1;
}

export interface LibraryState {
  q: string;
  level: number | null;
  category: LibraryCategory;
  page: number;
}

/** Mirrors `canonical_params_map/4` (sorted map of non-default params). */
export function canonicalParamsMap(state: LibraryState): Record<string, string> {
  const params: Record<string, string> = {};
  if (state.q !== '') params.q = state.q;
  if (typeof state.level === 'number') params.level = String(state.level);
  if (state.category !== 'all') params.category = state.category;
  if (state.page > 1) params.page = String(state.page);
  const sorted: Record<string, string> = {};
  for (const key of Object.keys(params).sort()) sorted[key] = params[key];
  return sorted;
}

/** Serializes an already-canonical param map (keys sorted, Elixir-like query). */
export function encodeParamMap(params: Record<string, string>): string {
  const sp = new URLSearchParams();
  for (const key of Object.keys(params).sort()) sp.append(key, params[key]);
  return sp.toString();
}

/** Mirrors `incoming_params_map/1`: recognized keys with non-empty values. */
export function incomingParamsMap(
  entries: Iterable<[string, string]>,
): { params: Record<string, string>; unknown: boolean } {
  const params: Record<string, string> = {};
  let unknown = false;
  for (const [key, value] of entries) {
    if (!(LIBRARY_PARAM_KEYS as readonly string[]).includes(key)) {
      unknown = true;
      continue;
    }
    if (value !== '') params[key] = value;
  }
  // Parsing category/level/page can canonicalize individual values; compare the
  // raw recognized params to the canonical map exactly like `handle_params/3`.
  const sorted: Record<string, string> = {};
  for (const key of Object.keys(params).sort()) sorted[key] = params[key];
  return { params: sorted, unknown };
}

export function paramsEqual(a: Record<string, string>, b: Record<string, string>): boolean {
  const ak = Object.keys(a);
  const bk = Object.keys(b);
  if (ak.length !== bk.length) return false;
  return ak.every((key) => a[key] === b[key]);
}

/**
 * Mirrors `browse_path/4`: default state is `/`, otherwise `/?...` with sorted
 * query params (category, level, page, q).
 */
export function browsePath(
  query: string,
  level: number | null,
  category: LibraryCategory,
  page: number,
): string {
  const encoded = encodeParamMap(
    canonicalParamsMap({ q: normalizeQuery(query), level, category, page }),
  );
  return encoded === '' ? '/' : `/?${encoded}`;
}

export function countLabel(count: number): string {
  if (count === 0) return 'No stories';
  if (count === 1) return '1 story';
  return `${count} stories`;
}

export function searchRankLabel(count: number): string {
  if (count === 0) return 'No matches';
  if (count === 1) return '1 story contains this word';
  return `${count} stories contain this word`;
}
