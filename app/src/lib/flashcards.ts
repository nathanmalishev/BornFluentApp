/**
 * Pure flashcard deck/session logic.
 *
 * Ports the pure parts of `lib/language_app_web/live/flashcards_live.ex` and
 * the interval preview helpers from `lib/language_app_web/components/vocab_components.ex`.
 *
 * Shuffle ordering in the Elixir reference sorts by `:erlang.phash2({seed,
 * entry_id})`. This port uses a stable 32-bit FNV-1a hash of the same pair
 * (`stableHash32(seed, entryId)`) so ordering is deterministic across reloads
 * and JS runtimes. The same hash drives the hard-card 2..4 requeue spread;
 * ordering may differ from the Elixir server, but all session invariants match.
 */

import {
  DEFAULT_EASE,
  RATINGS,
  applyReview,
  scheduleReview,
  type Rating,
} from "./srs";
import type { DictionaryEntry, WordProgress } from "./types";
import type { Tag, TagCounts, TagScope } from "./store";
import {
  languageConfig,
  levelLabel as languageLabel,
  maxLevel,
  minLevel,
  parseLevel as parseLanguageLevel,
  type LanguageCode,
} from "./languages";

export type { Tag, TagCounts, TagScope };

export type FlashcardMode = "read" | "listen" | "both";
export type TagMatch = "any" | "all";

export interface FlashcardProgress extends WordProgress {
  dictionaryEntry?: DictionaryEntry | null;
}

export interface LevelCounts {
  all: number;
  levels: Record<number, number>;
}

export type RatingCounts = Record<Rating, number>;
export type CardParam = "done" | number | null;

export const SESSION_LIMIT = 50;
export const RATING_KEYS: readonly Rating[] = ["again", "hard", "good", "easy"];
export const COMPLETED_RATING_KEYS: readonly Rating[] = ["good", "easy"];
export const REQUEUE_RATING_KEYS: readonly Rating[] = ["again", "hard"];
export const AGAIN_REQUEUE_GAP = 2;
export const HARD_REQUEUE_MIN_GAP = 2;
export const HARD_REQUEUE_MAX_GAP = 4;
export const MODES: readonly FlashcardMode[] = ["read", "listen", "both"];
export const URL_PARAM_KEYS = [
  "mode",
  "tags",
  "tag_match",
  "level",
  "all",
  "seed",
  "card",
  "revealed",
  "completed",
  "total",
  "again",
  "hard",
  "good",
  "easy",
  "requeue",
  "order",
] as const;

const RATING_LABELS: Record<Rating, string> = {
  again: "Again",
  hard: "Hard",
  good: "Good",
  easy: "Easy",
};

const RATING_CLASSES: Record<Rating, string> = {
  again:
    "border-rose-500/30 bg-rose-500/10 text-rose-700 hover:bg-rose-500/20 dark:text-rose-300",
  hard: "border-amber-500/30 bg-amber-500/10 text-amber-700 hover:bg-amber-500/20 dark:text-amber-300",
  good: "border-sky-500/30 bg-sky-500/10 text-sky-700 hover:bg-sky-500/20 dark:text-sky-300",
  easy: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300",
};

function modeOptionList(language: LanguageCode = "zh") {
  const config = languageConfig(language);
  // Chinese keeps its existing "Mandarin characters" copy; Russian/Spanish
  // use the language name and "text" (CEFR languages are not characters).
  const target = config.code === "zh" ? "Mandarin" : config.name;
  const scriptNoun = config.code === "zh" ? "characters" : "text";
  return [
    {
      key: "read" as FlashcardMode,
      label: "Read",
      icon: "hero-book-open",
      description: `Show the ${target} ${scriptNoun}`,
    },
    {
      key: "listen" as FlashcardMode,
      label: "Listen",
      icon: "hero-speaker-wave",
      description: `Play the audio and hide the ${scriptNoun} until reveal`,
    },
    {
      key: "both" as FlashcardMode,
      label: "Both",
      icon: "hero-sparkles",
      description: `Show the ${scriptNoun} and play the audio`,
    },
  ];
}

const MODE_OPTIONS = modeOptionList("zh");

export function ratingOptions(): Array<{
  key: Rating;
  label: string;
  class: string;
}> {
  return RATING_KEYS.map((key) => ({
    key,
    label: RATING_LABELS[key],
    class: RATING_CLASSES[key],
  }));
}

export function ratingLabel(rating: Rating | string): string {
  return RATING_LABELS[rating as Rating] ?? "Good";
}

export function modeOptions(language: LanguageCode = "zh"): typeof MODE_OPTIONS {
  return modeOptionList(language).map((option) => ({ ...option }));
}

export function normalizeMode(mode: unknown): FlashcardMode {
  if (mode === "read" || mode === "listen" || mode === "both") return mode;
  return "read";
}

export function emptyRatings(): RatingCounts {
  return { again: 0, hard: 0, good: 0, easy: 0 };
}

export function progressPercent(completed: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(100, Math.max(0, Math.floor((completed * 100) / total)));
}

export function levelDotClass(level: unknown): string {
  switch (level) {
    case 1:
      return "bg-sky-400";
    case 2:
      return "bg-emerald-400";
    case 3:
      return "bg-amber-400";
    case 4:
      return "bg-rose-400";
    case 5:
      return "bg-violet-400";
    case 6:
      return "bg-fuchsia-400";
    case 7:
      return "bg-teal-400";
    case 8:
      return "bg-indigo-400";
    case 9:
      return "bg-red-400";
    default:
      return "bg-primary";
  }
}

// ---------------------------------------------------------------------------
// Interval labels / previews (from vocab_components.ex)
// ---------------------------------------------------------------------------

function trimFloat(value: number): string {
  const rounded = Number(value.toFixed(1));
  if (Number.isInteger(rounded)) return String(Math.trunc(rounded));
  return rounded.toFixed(1);
}

/** Formats a number of days as a short interval string. */
export function formatInterval(days: unknown): string {
  if (typeof days === "number" && Number.isFinite(days) && days >= 1) {
    if (days >= 30) return `${trimFloat(days / 30)}mo`;
    return `${trimFloat(days)}d`;
  }
  if (typeof days === "number" && Number.isFinite(days) && days > 0) {
    const hours = days * 24;
    if (hours >= 1) return `${trimFloat(hours)}h`;
    return `${Math.max(Math.round(days * 24 * 60), 1)}m`;
  }
  return "0m";
}

/** Human-readable review interval label, or null when unscheduled. */
export function intervalLabel(progress: {
  reps?: number | null;
  intervalDays?: number | null;
}): string | null {
  if (
    typeof progress.reps === "number" &&
    Number.isInteger(progress.reps) &&
    progress.reps > 0 &&
    typeof progress.intervalDays === "number" &&
    progress.intervalDays > 0
  ) {
    return `${formatInterval(progress.intervalDays)} interval`;
  }
  return null;
}

/** Formats the next interval the SRS scheduler would assign for `rating`. */
export function ratingIntervalLabel(
  progress: Partial<FlashcardProgress>,
  rating: Rating | string,
  now: Date = new Date(),
): string {
  const result = scheduleReview(progress, rating, now);
  return formatInterval(result.intervalDays);
}

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/** Human-readable due label for a word-progress map. */
export function dueLabel(
  progress: Partial<FlashcardProgress>,
  now: Date = new Date(),
): string {
  if (
    progress.status === "known" ||
    progress.status === "new" ||
    progress.status === "saved"
  ) {
    return "Not scheduled";
  }
  if (progress.dueAt === null || progress.dueAt === undefined) {
    return "No due date";
  }
  const due = progress.dueAt instanceof Date ? progress.dueAt : new Date(progress.dueAt);
  const diff = Math.trunc((due.getTime() - now.getTime()) / 1000);
  if (diff <= 0) return "Due now";
  if (diff < 60) return "Due in <1m";
  if (diff < 3600) return `Due in ${Math.floor(diff / 60)}m`;
  if (diff < 86_400) return `Due in ${Math.floor(diff / 3600)}h`;
  if (diff < 86_400 * 7) return `Due in ${Math.floor(diff / 86_400)}d`;
  return `Due ${MONTHS[due.getUTCMonth()]} ${due.getUTCDate()}`;
}

// ---------------------------------------------------------------------------
// Deterministic shuffle hash (Erlang phash2 equivalent contract)
// ---------------------------------------------------------------------------

function stableHash32(seed: number, entryId: number): number {
  const text = `${seed}:${entryId}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

// ---------------------------------------------------------------------------
// Filters, counts, normalisation
// ---------------------------------------------------------------------------

export function normalizeLevel(
  value: unknown,
  language: LanguageCode = "zh",
): number | null {
  if (typeof value === "number") {
    return Number.isInteger(value) &&
      value >= minLevel(language) &&
      value <= maxLevel(language)
      ? value
      : null;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (/^\d+$/.test(trimmed) || language !== "zh") {
      return parseLanguageLevel(language, trimmed);
    }
  }
  return null;
}

function parsePositiveId(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value) && value > 0) {
    return value;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (/^\+?\d+$/.test(trimmed)) {
      const parsed = Number(trimmed);
      if (Number.isSafeInteger(parsed) && parsed > 0) return parsed;
    }
  }
  return null;
}

function normalizeTagIdList(ids: unknown): number[] {
  if (!Array.isArray(ids)) return [];
  const seen = new Set<number>();
  const result: number[] = [];
  for (const raw of ids) {
    const id = parsePositiveId(raw);
    if (id !== null && !seen.has(id)) {
      seen.add(id);
      result.push(id);
    }
  }
  return result.sort((a, b) => a - b);
}

function progressTagIds(
  progress: Pick<FlashcardProgress, "tagIds"> | null | undefined,
): number[] {
  return normalizeTagIdList(progress?.tagIds ?? []);
}

function dedupeTags(tags: Tag[] | null | undefined): Tag[] {
  const byId = new Map<number, Tag>();
  for (const tag of tags ?? []) {
    if (
      tag &&
      typeof tag.id === "number" &&
      Number.isInteger(tag.id) &&
      tag.id > 0 &&
      typeof tag.name === "string" &&
      !byId.has(tag.id)
    ) {
      byId.set(tag.id, tag);
    }
  }
  return Array.from(byId.values()).sort((a, b) => {
    const byName = a.name.localeCompare(b.name);
    return byName !== 0 ? byName : a.id - b.id;
  });
}

/**
 * Parses the `tags` query param: `untagged` or comma-separated owned tag ids.
 * Any `untagged` token wins; invalid/foreign ids are dropped; ids are unique
 * and sorted. `untagged` is only honoured when the user has untagged words.
 */
export function normalizeTagsParam(
  value: unknown,
  ownedTags: Array<Pick<Tag, "id">>,
  hasUntagged: boolean,
): { tagIds: number[]; untagged: boolean } {
  if (typeof value !== "string") return { tagIds: [], untagged: false };
  const trimmed = value.trim();
  if (trimmed === "" || trimmed === "all") return { tagIds: [], untagged: false };
  if (trimmed === "untagged") {
    return { tagIds: [], untagged: hasUntagged };
  }
  const parts = trimmed
    .split(/[,，]+/u)
    .map((part) => part.trim())
    .filter((part) => part !== "");
  if (parts.some((part) => part === "untagged")) {
    return { tagIds: [], untagged: hasUntagged };
  }
  const ownedIds = new Set((ownedTags ?? []).map((tag) => tag.id));
  const ids = parts
    .map((part) => parsePositiveId(part))
    .filter((id): id is number => id !== null)
    .filter((id) => ownedIds.has(id));
  return { tagIds: [...new Set(ids)].sort((a, b) => a - b), untagged: false };
}

/** Canonicalizes the legacy single-category `category` query param into tags. */
export function normalizeLegacyCategoryParam(
  value: unknown,
  ownedTags: Array<Pick<Tag, "id">>,
  hasUntagged: boolean,
): { tagIds: number[]; untagged: boolean } {
  const trimmed =
    value === null || value === undefined ? "" : String(value).trim();
  if (trimmed === "" || trimmed === "all") return { tagIds: [], untagged: false };
  if (trimmed === "uncategorized") {
    return { tagIds: [], untagged: hasUntagged };
  }
  const id = parsePositiveId(trimmed);
  if (id !== null && (ownedTags ?? []).some((tag) => tag.id === id)) {
    return { tagIds: [id], untagged: false };
  }
  return { tagIds: [], untagged: false };
}

export function normalizeTagMatch(value: unknown): TagMatch {
  return value === "all" ? "all" : "any";
}

export function tagScope(
  tagIds: number[],
  untagged: boolean,
  match: TagMatch = "any",
): TagScope {
  if (untagged) return "untagged";
  const ids = normalizeTagIdList(tagIds);
  if (ids.length === 0) return "all";
  return { tagIds: ids, match: normalizeTagMatch(match) };
}

export function inTagScope(
  progress: Pick<FlashcardProgress, "tagIds"> | number[] | null | undefined,
  scope: TagScope | undefined,
): boolean {
  if (!scope || scope === "all") return true;
  const ids = Array.isArray(progress)
    ? normalizeTagIdList(progress)
    : progressTagIds(progress);
  if (scope === "untagged") return ids.length === 0;
  const selected = normalizeTagIdList(scope.tagIds);
  if (selected.length === 0) return true;
  if (scope.match === "all") {
    return selected.every((id) => ids.includes(id));
  }
  return selected.some((id) => ids.includes(id));
}

export function inHskScope(
  progress: FlashcardProgress,
  level: number | null | undefined,
): boolean {
  if (level === null || level === undefined) return true;
  if (typeof level !== "number" || !Number.isInteger(level)) return false;
  const hskLevel = progress.dictionaryEntry?.hskLevel;
  return typeof hskLevel === "number" && hskLevel === level;
}

export function tagFilterLabel(
  selectedTags: Array<Pick<Tag, "name">> | null | undefined,
  untagged: boolean,
): string | null {
  if (untagged) return "Untagged";
  const tags = selectedTags ?? [];
  if (tags.length === 0) return null;
  return tags.map((tag) => tag.name).join(", ");
}

export function emptyStateTitle(
  tagLabel: string | null | undefined,
  untagged: boolean,
  level: number | null | undefined,
  reviewAll?: boolean,
  language?: LanguageCode,
): string;
export function emptyStateTitle(
  category: string,
  label: string | null | undefined,
  level: number | null | undefined,
  reviewAll?: boolean,
  language?: LanguageCode,
): string;
export function emptyStateTitle(
  tagOrCategory: string | null | undefined,
  untaggedOrLabel: boolean | string | null | undefined,
  level: number | null | undefined,
  reviewAll = false,
  language: LanguageCode = "zh",
): string {
  const legacy = typeof untaggedOrLabel !== "boolean";
  const label = legacy
    ? tagOrCategory === "all" ||
      tagOrCategory === null ||
      tagOrCategory === undefined
      ? null
      : tagOrCategory === "uncategorized"
        ? "Uncategorized"
        : (untaggedOrLabel ?? null)
    : untaggedOrLabel
      ? "Untagged"
      : (tagOrCategory ?? null);
  const levelName = (value: number) =>
    language !== "zh" ? languageLabel(language, value) : `HSK ${value}`;
  const hasLevel = typeof level === "number" && Number.isInteger(level);
  const hasLabel = typeof label === "string" && label !== "";
  if (reviewAll) {
    if (hasLevel && hasLabel) {
      return `No ${levelName(level)} words in ${label}`;
    }
    if (hasLevel) {
      return `No ${levelName(level)} words`;
    }
    if (hasLabel) {
      return `No words in ${label}`;
    }
    return "No saved words";
  }
  if (hasLevel && hasLabel) {
    return `No ${levelName(level)} words due in ${label}`;
  }
  if (hasLevel) {
    return `No ${levelName(level)} words due`;
  }
  if (hasLabel) {
    return `No words due in ${label}`;
  }
  return "No words due";
}

export function levelOptions(
  levelCounts: LevelCounts,
  selectedLevel: number | null,
  language: LanguageCode = "zh",
): number[] {
  const levels = Object.keys(levelCounts.levels ?? {})
    .map((key) => Number(key))
    .filter(
      (level) =>
        Number.isInteger(level) &&
        level >= minLevel(language) &&
        level <= maxLevel(language),
    );
  if (selectedLevel !== null && selectedLevel !== undefined) {
    if (!levels.includes(selectedLevel)) levels.push(selectedLevel);
  }
  return [...new Set(levels)].sort((a, b) => a - b);
}

function isDue(progress: FlashcardProgress, now: Date): boolean {
  const statusOk =
    progress.status === "learning" || progress.status === "needs_practice";
  if (!statusOk) return false;
  if (progress.dueAt === null || progress.dueAt === undefined) return false;
  const due = progress.dueAt instanceof Date ? progress.dueAt : new Date(progress.dueAt);
  return due.getTime() <= now.getTime();
}

/** Word-progress rows due for review at or before `now`. */
export function dueWords(
  progressRows: FlashcardProgress[],
  opts: {
    now?: Date;
    limit?: number | null;
    tags?: TagScope;
    hskLevel?: number | null;
    /** Include every word in scope regardless of status or due date. */
    includeNotDue?: boolean;
  } = {},
): FlashcardProgress[] {
  const now = opts.now ?? new Date();
  const scope: TagScope = opts.tags ?? "all";
  const level = opts.hskLevel ?? null;
  const filtered = (progressRows ?? []).filter(
    (progress) =>
      (opts.includeNotDue === true || isDue(progress, now)) &&
      inTagScope(progress, scope) &&
      inHskScope(progress, level),
  );
  const dueTime = (progress: FlashcardProgress): number => {
    const raw = progress.dueAt;
    const time =
      raw instanceof Date ? raw.getTime() : raw ? new Date(raw as unknown as string).getTime() : NaN;
    return Number.isFinite(time) ? time : Number.POSITIVE_INFINITY;
  };
  filtered.sort((a, b) => {
    const da = dueTime(a);
    const db = dueTime(b);
    if (da !== db) return da - db;
    const ida = a.id ?? a.dictionaryEntryId;
    const idb = b.id ?? b.dictionaryEntryId;
    return ida - idb;
  });
  if (typeof opts.limit === "number" && Number.isInteger(opts.limit) && opts.limit >= 0) {
    return filtered.slice(0, opts.limit);
  }
  return filtered;
}

export function dueTagCounts(
  progressRows: FlashcardProgress[],
  opts: { now?: Date; hskLevel?: number | null; includeNotDue?: boolean } = {},
): TagCounts {
  const now = opts.now ?? new Date();
  const level = opts.hskLevel ?? null;
  let all = 0;
  let untagged = 0;
  const tags: Record<number, number> = {};

  for (const progress of progressRows ?? []) {
    if (
      (opts.includeNotDue !== true && !isDue(progress, now)) ||
      !inHskScope(progress, level)
    ) {
      continue;
    }
    all += 1;
    const ids = progressTagIds(progress);
    if (ids.length === 0) {
      untagged += 1;
    } else {
      for (const id of ids) {
        tags[id] = (tags[id] ?? 0) + 1;
      }
    }
  }
  return { all, untagged, tags };
}

export function dueLevelCounts(
  progressRows: FlashcardProgress[],
  opts: { now?: Date; tags?: TagScope; includeNotDue?: boolean } = {},
): LevelCounts {
  const now = opts.now ?? new Date();
  const scope: TagScope = opts.tags ?? "all";
  const levels: Record<number, number> = {};
  let all = 0;

  for (const progress of progressRows ?? []) {
    if (
      (opts.includeNotDue !== true && !isDue(progress, now)) ||
      !inTagScope(progress, scope)
    ) {
      continue;
    }
    all += 1;
    const hskLevel = progress.dictionaryEntry?.hskLevel;
    if (typeof hskLevel === "number" && Number.isInteger(hskLevel)) {
      levels[hskLevel] = (levels[hskLevel] ?? 0) + 1;
    }
  }
  return { all, levels };
}

export function hasUntaggedWords(progressRows: FlashcardProgress[]): boolean {
  return (progressRows ?? []).some(
    (progress) => progressTagIds(progress).length === 0,
  );
}

// ---------------------------------------------------------------------------
// Session queue building / shuffling / requeue helpers
// ---------------------------------------------------------------------------

function parseNonNegativeInt(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value) && value >= 0) {
    return value;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (/^\+?\d+$/.test(trimmed)) {
      const parsed = Number(trimmed);
      if (Number.isSafeInteger(parsed) && parsed >= 0) return parsed;
    }
  }
  return null;
}

export function parseSeed(value: unknown): number | null {
  const parsed = parseNonNegativeInt(value);
  return parsed !== null && parsed > 0 ? parsed : null;
}

export function randomSeed(): number {
  return Math.floor(Math.random() * 2_147_483_647) + 1;
}

export function parseIdList(value: unknown): number[] {
  let parts: unknown[];
  if (typeof value === "string") {
    parts = value.split(",").filter((part) => part !== "");
  } else if (Array.isArray(value)) {
    parts = value;
  } else {
    return [];
  }
  const seen = new Set<number>();
  const result: number[] = [];
  for (const part of parts) {
    const parsed = parseNonNegativeInt(part);
    if (parsed !== null && parsed > 0 && !seen.has(parsed)) {
      seen.add(parsed);
      result.push(parsed);
    }
  }
  return result;
}

export function parseCardParam(value: unknown): CardParam {
  if (value === "done") return "done";
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (/^\+?\d+$/.test(trimmed)) {
      const parsed = Number(trimmed);
      if (Number.isSafeInteger(parsed) && parsed > 0) return parsed;
    }
    return null;
  }
  if (typeof value === "number" && Number.isInteger(value) && value > 0) {
    return value;
  }
  return null;
}

export function parseRatingCounts(
  params: Record<string, unknown>,
): RatingCounts {
  const ratings = emptyRatings();
  for (const key of RATING_KEYS) {
    ratings[key] = parseNonNegativeInt(params?.[key]) ?? 0;
  }
  return ratings;
}

export function truthy(value: unknown): boolean {
  return value === true || value === "true" || value === "1" || value === "on" || value === 1;
}

export function cardParamValue(
  current: FlashcardProgress | null | undefined,
  finished: boolean,
): "done" | number | null {
  if (finished) return "done";
  if (current) return current.dictionaryEntryId;
  return null;
}

export function entryMatches(
  value: unknown,
  entryId: number,
): boolean {
  if (!Number.isInteger(entryId)) return false;
  return value === entryId || value === String(entryId);
}

/** Deterministically shuffles deck entries from a seed. */
export function shuffleEntries<T extends { dictionaryEntryId: number }>(
  entries: T[],
  seed: number,
): T[] {
  const keyed = entries.map((entry) => ({
    entry,
    hash: stableHash32(seed, entry.dictionaryEntryId),
  }));
  keyed.sort((a, b) => {
    if (a.hash !== b.hash) return a.hash - b.hash;
    return a.entry.dictionaryEntryId - b.entry.dictionaryEntryId;
  });
  return keyed.map((item) => item.entry);
}

export function insertRequeued<T>(
  rest: T[],
  card: T,
  gap: number,
): T[] {
  const index = Math.min(gap, rest.length);
  return [...rest.slice(0, index), card, ...rest.slice(index)];
}

export function requeueGap(
  rating: Rating | string,
  seed: number,
  entryId: number,
): number {
  if (rating === "again") return AGAIN_REQUEUE_GAP;
  if (rating === "hard") {
    const span = HARD_REQUEUE_MAX_GAP - HARD_REQUEUE_MIN_GAP + 1;
    return (
      HARD_REQUEUE_MIN_GAP +
      (stableHash32(seed, entryId) % span)
    );
  }
  return 0;
}

export function sessionCapacity(
  completed: number,
  requeuedEntries: unknown[],
  limit: number = SESSION_LIMIT,
): number {
  const cap =
    typeof limit === "number" && Number.isFinite(limit) && limit >= 0
      ? limit
      : SESSION_LIMIT;
  return Math.max(cap - Math.min(completed, cap), requeuedEntries.length);
}

export function loadEntries(
  progressRows: FlashcardProgress[],
  entryIds: number[],
  scope: TagScope,
  level: number | null,
): FlashcardProgress[] {
  if (entryIds.length === 0) return [];
  const byEntryId = new Map<number, FlashcardProgress>();
  for (const progress of progressRows ?? []) {
    if (!byEntryId.has(progress.dictionaryEntryId)) {
      byEntryId.set(progress.dictionaryEntryId, progress);
    }
  }
  const result: FlashcardProgress[] = [];
  for (const entryId of entryIds) {
    const progress = byEntryId.get(entryId);
    if (!progress) continue;
    if (!inTagScope(progress, scope)) continue;
    if (!inHskScope(progress, level)) continue;
    result.push(progress);
  }
  return result;
}

export function buildSessionQueue(
  due: FlashcardProgress[],
  seed: number,
  requeuedEntries: FlashcardProgress[],
  completed: number,
  limit: number = SESSION_LIMIT,
): FlashcardProgress[] {
  const requeuedIds = new Set(
    requeuedEntries.map((entry) => entry.dictionaryEntryId),
  );
  const remainingDue = due.filter(
    (entry) => !requeuedIds.has(entry.dictionaryEntryId),
  );
  const remainingCapacity = Math.max(
    sessionCapacity(completed, requeuedEntries, limit) - requeuedEntries.length,
    0,
  );
  let queue = shuffleEntries(
    remainingDue.slice(0, remainingCapacity),
    seed,
  );
  for (const entry of requeuedEntries) {
    queue = insertRequeued(queue, entry, AGAIN_REQUEUE_GAP);
  }
  return queue;
}

export function resolveSessionQueue(
  due: FlashcardProgress[],
  seed: number,
  requeuedEntries: FlashcardProgress[],
  effectiveRequeuedIds: number[],
  orderIds: number[],
  completed: number,
  progressRows: FlashcardProgress[],
  scope: TagScope,
  level: number | null,
  limit: number = SESSION_LIMIT,
  reviewAll = false,
): FlashcardProgress[] {
  if ((reviewAll || effectiveRequeuedIds.length > 0) && orderIds.length > 0) {
    const orderedEntries = loadEntries(progressRows, orderIds, scope, level);
    const orderedIds = orderedEntries.map((entry) => entry.dictionaryEntryId);
    const capacityOk =
      orderedEntries.length > 0 &&
      orderedEntries.length <= sessionCapacity(completed, requeuedEntries, limit);
    const containsAll = effectiveRequeuedIds.every((id) =>
      orderedIds.includes(id),
    );
    if (capacityOk && containsAll) return orderedEntries;
    return buildSessionQueue(due, seed, requeuedEntries, completed, limit);
  }
  return buildSessionQueue(due, seed, requeuedEntries, completed, limit);
}

export function resolveQueue(
  due: FlashcardProgress[],
  cardParam: CardParam,
  completed: number,
): {
  queue: FlashcardProgress[];
  cardMatched: boolean;
  finished: boolean;
} {
  if (cardParam === "done") {
    return { queue: [], cardMatched: false, finished: true };
  }
  if (typeof cardParam === "number") {
    const index = due.findIndex(
      (entry) => entry.dictionaryEntryId === cardParam,
    );
    if (index === -1) {
      if (due.length === 0 && completed > 0) {
        return { queue: [], cardMatched: false, finished: true };
      }
      return { queue: due, cardMatched: false, finished: false };
    }
    return {
      queue: due.slice(index),
      cardMatched: true,
      finished: false,
    };
  }
  return { queue: due, cardMatched: false, finished: false };
}

// ---------------------------------------------------------------------------
// Session state
// ---------------------------------------------------------------------------

export interface FlashcardSession {
  mode: FlashcardMode;
  tagIds: number[];
  untagged: boolean;
  tagMatch: TagMatch;
  selectedLevel: number | null;
  selectedTags: Tag[];
  tags: Tag[];
  tagCounts: TagCounts;
  hasTagPicker: boolean;
  hasUntagged: boolean;
  tagLabel: string | null;
  tagScope: TagScope;
  levels: number[];
  levelCounts: LevelCounts;
  seed: number;
  queue: FlashcardProgress[];
  current: FlashcardProgress | null;
  total: number;
  completed: number;
  reviewedCount: number;
  remaining: number;
  revealed: boolean;
  finished: boolean;
  ratings: RatingCounts;
  requeuedIds: number[];
  orderedQueueIds: number[];
  progressRows: FlashcardProgress[];
  reviewAll: boolean;
}

export interface BuildFlashcardSessionOptions {
  now?: Date;
  tags?: Tag[];
  hasUntagged?: boolean;
  defaultMode?: FlashcardMode;
  randomSeed?: number;
  language?: LanguageCode;
}

/**
 * Rebuilds the session state from query params + the user's progress rows,
 * mirroring `FlashcardsLive.handle_params/3`.
 */
export function buildFlashcardSession(
  progressRows: FlashcardProgress[],
  params: Record<string, unknown> = {},
  opts: BuildFlashcardSessionOptions = {},
): FlashcardSession {
  const now = opts.now ?? new Date();
  const tags = dedupeTags(opts.tags ?? []);
  const hasUntagged = opts.hasUntagged ?? hasUntaggedWords(progressRows);
  const mode = normalizeMode(params.mode ?? opts.defaultMode ?? "read");
  const reviewAll = truthy(params.all);

  const rawTagsParam =
    typeof params.tags === "string" ? params.tags.trim() : "";
  let selection: { tagIds: number[]; untagged: boolean };
  if (rawTagsParam !== "") {
    selection = normalizeTagsParam(rawTagsParam, tags, hasUntagged);
  } else if (
    params.category !== undefined &&
    params.category !== null &&
    String(params.category).trim() !== ""
  ) {
    selection = normalizeLegacyCategoryParam(params.category, tags, hasUntagged);
  } else {
    selection = { tagIds: [], untagged: false };
  }
  const selectedTagIds = selection.tagIds;
  const untagged = selection.untagged;
  let tagMatch = normalizeTagMatch(params.tag_match);
  if (selectedTagIds.length < 2 || untagged) {
    tagMatch = "any";
  }
  const selectedTags = tags.filter((tag) => selectedTagIds.includes(tag.id));
  const label = tagFilterLabel(selectedTags, untagged);
  const scope = tagScope(selectedTagIds, untagged, tagMatch);

  const language = opts.language ?? "zh";
  const selectedLevel = normalizeLevel(params.level, language);
  const tagCounts = dueTagCounts(progressRows, {
    now,
    hskLevel: selectedLevel,
    includeNotDue: reviewAll,
  });
  const levelCounts = dueLevelCounts(progressRows, {
    now,
    tags: scope,
    includeNotDue: reviewAll,
  });
  const levels = levelOptions(levelCounts, selectedLevel, language);

  const ratings = parseRatingCounts(params);
  const completedTotal =
    (ratings.good ?? 0) + (ratings.easy ?? 0);
  const completed = Math.max(
    parseNonNegativeInt(params.completed) ?? 0,
    completedTotal,
  );

  const seed =
    parseSeed(params.seed) ??
    (opts.randomSeed !== undefined && opts.randomSeed > 0
      ? opts.randomSeed
      : randomSeed());
  const cardParam = parseCardParam(params.card);
  const requeuedIds = parseIdList(params.requeue);
  const orderIds = parseIdList(params.order);

  const due = dueWords(progressRows, {
    limit: reviewAll ? null : SESSION_LIMIT,
    tags: scope,
    hskLevel: selectedLevel,
    now,
    includeNotDue: reviewAll,
  });
  const sessionLimit = reviewAll ? due.length : SESSION_LIMIT;

  const requeuedEntries = loadEntries(
    progressRows,
    requeuedIds,
    scope,
    selectedLevel,
  );
  let effectiveRequeuedIds = requeuedEntries.map(
    (entry) => entry.dictionaryEntryId,
  );

  const queueEntries = resolveSessionQueue(
    due,
    seed,
    requeuedEntries,
    effectiveRequeuedIds,
    orderIds,
    completed,
    progressRows,
    scope,
    selectedLevel,
    sessionLimit,
    reviewAll,
  );

  const { queue, cardMatched, finished } = resolveQueue(
    queueEntries,
    cardParam,
    completed,
  );
  const queueIds = queue.map((entry) => entry.dictionaryEntryId);
  effectiveRequeuedIds = effectiveRequeuedIds.filter((id) =>
    queueIds.includes(id),
  );
  const orderedQueueIds =
    reviewAll || effectiveRequeuedIds.length > 0 ? queueIds : [];
  const reviewedCount = completed + effectiveRequeuedIds.length;

  const current = queue.length > 0 ? queue[0] : null;
  const remaining = finished ? 0 : queue.length;
  const requestedTotal = parseNonNegativeInt(params.total) ?? 0;
  const total = Math.max(requestedTotal, completed + remaining);

  const revealed =
    !finished &&
    current !== null &&
    cardMatched &&
    truthy(params.revealed);

  return {
    mode,
    tagIds: selectedTagIds,
    untagged,
    tagMatch,
    selectedLevel,
    selectedTags,
    tags,
    tagCounts,
    hasTagPicker: tags.length > 0,
    hasUntagged,
    tagLabel: label,
    tagScope: scope,
    levels,
    levelCounts,
    seed,
    queue,
    current,
    total,
    completed,
    reviewedCount,
    remaining,
    revealed,
    finished,
    ratings,
    requeuedIds: effectiveRequeuedIds,
    orderedQueueIds,
    progressRows,
    reviewAll,
  };
}

/** Reveals the current card (only when a card is active and not finished). */
export function revealCard(session: FlashcardSession): FlashcardSession {
  if (session.current === null || session.finished) return session;
  return { ...session, revealed: true };
}

/**
 * Applies a rating to the current revealed card, advances the queue, updates
 * counts and requeues again/hard cards at their spaced offsets.
 *
 * Returns the session unchanged when the card is unrevealed, finished, or the
 * supplied entry id does not match the current card (stale double-tap guard).
 */
export function applyFlashcardRating(
  session: FlashcardSession,
  rating: Rating | string,
  entryId: number | string,
  now: Date = new Date(),
): FlashcardSession {
  if (!session.revealed) return session;
  const current = session.current;
  if (!current) return session;
  if (!entryMatches(entryId, current.dictionaryEntryId)) return session;
  if (!RATING_KEYS.includes(rating as Rating)) return session;
  const normalizedRating = rating as Rating;

  const updatedCard = applyReview(current, normalizedRating, now);
  const nextProgressRows = session.progressRows.map((row) =>
    row.dictionaryEntryId === current.dictionaryEntryId ? updatedCard : row,
  );
  const rest = session.queue.slice(1);
  const ratings: RatingCounts = {
    ...session.ratings,
    [normalizedRating]: (session.ratings[normalizedRating] ?? 0) + 1,
  };

  let queue: FlashcardProgress[];
  let completed = session.completed;
  let requeuedIds: number[];

  if (REQUEUE_RATING_KEYS.includes(normalizedRating)) {
    requeuedIds = session.requeuedIds.includes(current.dictionaryEntryId)
      ? [...session.requeuedIds]
      : [...session.requeuedIds, current.dictionaryEntryId];
    const gap = requeueGap(normalizedRating, session.seed, current.dictionaryEntryId);
    queue = insertRequeued(rest, updatedCard, gap);
  } else {
    const index = session.requeuedIds.indexOf(current.dictionaryEntryId);
    requeuedIds =
      index === -1
        ? [...session.requeuedIds]
        : [
            ...session.requeuedIds.slice(0, index),
            ...session.requeuedIds.slice(index + 1),
          ];
    completed = session.completed + 1;
    queue = rest;
  }

  const total = Math.max(session.total, completed + queue.length);
  const reviewedCount = completed + requeuedIds.length;
  const queueIds = queue.map((entry) => entry.dictionaryEntryId);
  const orderedQueueIds =
    session.reviewAll || requeuedIds.length > 0 ? queueIds : [];
  const nextCurrent = queue.length > 0 ? queue[0] : null;
  const finished = queue.length === 0;

  return {
    ...session,
    queue,
    current: nextCurrent,
    total,
    completed,
    reviewedCount,
    remaining: queue.length,
    ratings,
    requeuedIds,
    orderedQueueIds,
    revealed: false,
    finished,
    progressRows: nextProgressRows,
  };
}

/**
 * Builds the URL/query param map that persists the current session state
 * (mirrors `build_review_params/11`).
 */
export function buildReviewParams(session: {
  mode?: FlashcardMode;
  tagIds?: number[];
  untagged?: boolean;
  tagMatch?: TagMatch;
  selectedLevel?: number | null;
  current?: FlashcardProgress | null;
  finished?: boolean;
  revealed?: boolean;
  completed: number;
  total: number;
  ratings: RatingCounts;
  requeuedIds: number[];
  orderedQueueIds?: number[];
  queue?: FlashcardProgress[];
  seed: number | null;
  reviewAll?: boolean;
}): Record<string, string> {
  const params: Record<string, string> = {
    mode: normalizeMode(session.mode),
    completed: String(session.completed),
    total: String(session.total),
  };
  const put = (key: string, value: string | null | undefined) => {
    if (value !== undefined && value !== null && value !== "") {
      params[key] = value;
    }
  };
  const tagIds = normalizeTagIdList(session.tagIds ?? []);
  const untagged = session.untagged === true;
  if (untagged) {
    put("tags", "untagged");
  } else if (tagIds.length > 0) {
    put("tags", tagIds.join(","));
  }
  if (
    !untagged &&
    tagIds.length >= 2 &&
    normalizeTagMatch(session.tagMatch) === "all"
  ) {
    put("tag_match", "all");
  }
  if (session.reviewAll) {
    put("all", "true");
  }
  if (
    typeof session.selectedLevel === "number" &&
    Number.isInteger(session.selectedLevel)
  ) {
    put("level", String(session.selectedLevel));
  }
  if (session.seed !== null && session.seed !== undefined) {
    put("seed", String(session.seed));
  }
  const cardValue = cardParamValue(
    session.current ?? null,
    session.finished ?? false,
  );
  if (cardValue !== null && cardValue !== undefined) {
    put("card", String(cardValue));
  }
  if (session.revealed) put("revealed", "true");
  const requeuedIds = session.requeuedIds ?? [];
  if (requeuedIds.length > 0) {
    put("requeue", requeuedIds.join(","));
  }
  const queueIds =
    session.orderedQueueIds && session.orderedQueueIds.length > 0
      ? session.orderedQueueIds
      : (session.queue ?? []).map((entry) => entry.dictionaryEntryId);
  if ((session.reviewAll || requeuedIds.length > 0) && queueIds.length > 0) {
    put("order", queueIds.join(","));
  }
  for (const key of RATING_KEYS) {
    const count = session.ratings?.[key] ?? 0;
    if (count > 0) put(key, String(count));
  }
  return params;
}

/** Convenience wrapper around `buildReviewParams` for a session object. */
export function buildSessionParams(session: FlashcardSession): Record<string, string> {
  return buildReviewParams({
    ...session,
    orderedQueueIds: session.orderedQueueIds,
  });
}

export { DEFAULT_EASE, RATINGS };
