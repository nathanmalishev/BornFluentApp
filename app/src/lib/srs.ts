/**
 * Deterministic SM-2-like spaced-repetition scheduling.
 *
 * Exact TypeScript port of `lib/language_app/vocabulary/srs.ex`.
 * Pure: given the current SRS state and a rating, returns the next scheduling
 * state plus a `dueAt` timestamp relative to the supplied `now`.
 */

import type { ProgressStatus, WordProgress } from "./types";

export type { ProgressStatus, WordProgress } from "./types";

export type Rating = "again" | "hard" | "good" | "easy";

export interface SrsState {
  intervalDays: number;
  easeFactor: number;
  reps: number;
  lapses: number;
  knownStreak: number;
}

export interface SrsStateInput extends Partial<SrsState> {
  status?: string | null;
}

export interface SrsReviewResult {
  intervalDays: number;
  easeFactor: number;
  reps: number;
  lapses: number;
  knownStreak: number;
  dueAt: Date;
  lastReviewedAt: Date;
  status: ProgressStatus;
}

export const RATINGS: readonly Rating[] = ["again", "hard", "good", "easy"] as const;
export const KNOWN_PROMOTION_STREAK = 3;
/** 10-minute learning step expressed in days. */
export const AGAIN_INTERVAL_DAYS = 600 / 86_400;
export const MIN_EASE = 1.3;
export const MAX_EASE = 3.0;
export const DEFAULT_EASE = 2.5;
export const SECONDS_PER_DAY = 86_400;

/** Default SRS state for an unseen word (matches `SRS.new_state/0`). */
export function newSrsState(): SrsState {
  return {
    intervalDays: 0.0,
    easeFactor: DEFAULT_EASE,
    reps: 0,
    lapses: 0,
    knownStreak: 0,
  };
}

/** Returns the supported ratings. */
export function ratings(): Rating[] {
  return [...RATINGS];
}

/** Number of consecutive Good/Easy reviews required to promote to Known. */
export function knownPromotionStreak(): number {
  return KNOWN_PROMOTION_STREAK;
}

/** Normalises a rating string (or already-valid rating) or throws. */
export function normalizeRating(rating: unknown): Rating {
  if (typeof rating === "string") {
    const normalized = rating.trim().toLowerCase();
    if (
      normalized === "again" ||
      normalized === "hard" ||
      normalized === "good" ||
      normalized === "easy"
    ) {
      return normalized;
    }
    throw new Error(`invalid SRS rating: ${JSON.stringify(normalized)}`);
  }
  throw new Error(`invalid SRS rating: ${String(rating)}`);
}

/** Alias mirroring the Elixir `normalize_rating!/1` name. */
export const normalizeRatingBang = normalizeRating;

/**
 * Calculates the due timestamp for an interval in days.
 * Sub-day intervals are rounded to the nearest second.
 */
export function dueAt(now: Date, intervalDays: number): Date {
  return new Date(
    now.getTime() + Math.round(intervalDays * SECONDS_PER_DAY) * 1000,
  );
}

/** Named helper variant used by callers/screens. */
export function dueAtForNow(now: Date, intervalDays: number): Date {
  return dueAt(now, intervalDays);
}

function roundTo(value: number, decimals: number): number {
  if (!Number.isFinite(value)) return value;
  return Number(value.toFixed(decimals));
}

function roundEase(ease: number): number {
  return roundTo(ease, 2);
}

function roundInterval(interval: number): number {
  return roundTo(interval, 4);
}

function clampEase(ease: number): number {
  return roundEase(Math.min(Math.max(ease, MIN_EASE), MAX_EASE));
}

function stateNumber(
  state: SrsStateInput | null | undefined,
  key: "intervalDays" | "easeFactor",
  fallback: number,
): number {
  const value = state ? state[key] : undefined;
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function stateInteger(
  state: SrsStateInput | null | undefined,
  key: "reps" | "lapses" | "knownStreak",
  fallback: number,
): number {
  const value = state ? state[key] : undefined;
  return typeof value === "number" && Number.isInteger(value) ? value : fallback;
}

function promoteSuccess(
  interval: number,
  ease: number,
  reps: number,
  lapses: number,
  knownStreak: number,
): {
  interval: number;
  ease: number;
  reps: number;
  lapses: number;
  knownStreak: number;
  status: ProgressStatus;
} {
  const nextStreak = knownStreak + 1;
  const status: ProgressStatus =
    nextStreak >= KNOWN_PROMOTION_STREAK ? "known" : "learning";
  return {
    interval,
    ease,
    reps,
    lapses,
    knownStreak: nextStreak,
    status,
  };
}

function schedule(
  rating: Rating,
  interval: number,
  ease: number,
  reps: number,
  lapses: number,
  knownStreak: number,
): {
  interval: number;
  ease: number;
  reps: number;
  lapses: number;
  knownStreak: number;
  status: ProgressStatus;
} {
  switch (rating) {
    case "again":
      return {
        interval: AGAIN_INTERVAL_DAYS,
        ease: clampEase(ease - 0.2),
        reps: 0,
        lapses: lapses + 1,
        knownStreak: 0,
        status: "needs_practice",
      };
    case "hard": {
      const nextInterval =
        reps === 0 || interval <= 0.0
          ? 0.5
          : Math.max(interval * 1.2, 1.0);
      return {
        interval: roundInterval(nextInterval),
        ease: clampEase(ease - 0.15),
        reps: reps + 1,
        lapses,
        knownStreak: 0,
        status: "learning",
      };
    }
    case "good": {
      const nextInterval =
        reps === 0 || interval <= 0.0 ? 1.0 : Math.max(interval * ease, 1.0);
      return promoteSuccess(
        roundInterval(nextInterval),
        clampEase(ease),
        reps + 1,
        lapses,
        knownStreak,
      );
    }
    case "easy": {
      const nextInterval =
        reps === 0 || interval <= 0.0
          ? 4.0
          : Math.max(interval * ease * 1.3, 4.0);
      return promoteSuccess(
        roundInterval(nextInterval),
        clampEase(ease + 0.15),
        reps + 1,
        lapses,
        knownStreak,
      );
    }
  }
}

/**
 * Applies a review rating to the current SRS state.
 *
 * `progress` may be any map/partial state containing the scheduling fields;
 * missing fields fall back to `newSrsState()`.
 */
export function scheduleReview(
  progress: SrsStateInput | null | undefined,
  rating: Rating | string,
  now: Date = new Date(),
): SrsReviewResult {
  const interval = stateNumber(progress, "intervalDays", 0.0);
  const ease = stateNumber(progress, "easeFactor", DEFAULT_EASE);
  const reps = stateInteger(progress, "reps", 0);
  const lapses = stateInteger(progress, "lapses", 0);
  const knownStreak = stateInteger(progress, "knownStreak", 0);
  const currentStatus = progress?.status ?? null;
  const normalizedRating = normalizeRating(rating);

  const next = schedule(
    normalizedRating,
    interval,
    ease,
    reps,
    lapses,
    knownStreak,
  );

  const status: ProgressStatus =
    currentStatus === "known" && normalizedRating !== "again"
      ? "known"
      : next.status;

  return {
    intervalDays: next.interval,
    easeFactor: next.ease,
    reps: next.reps,
    lapses: next.lapses,
    knownStreak: next.knownStreak,
    dueAt: dueAt(now, next.interval),
    lastReviewedAt: now,
    status,
  };
}

/** Alias mirroring the Elixir `review/3` name. */
export const review = scheduleReview;

export interface CreateWordProgressOptions {
  id?: number;
  userId?: number;
  dueAt?: Date | null;
  intervalDays?: number;
  easeFactor?: number;
  reps?: number;
  lapses?: number;
  knownStreak?: number;
  lastReviewedAt?: Date | null;
  tagIds?: number[];
  referenceSentenceId?: number | null;
  /** Used to populate `dueAt` for learning/needs_practice when omitted. */
  now?: Date;
  updatedAt?: Date | string | null;
  dictionaryEntry?: WordProgress["dictionaryEntry"];
  tags?: WordProgress["tags"];
}

/**
 * Builds a complete `WordProgress` row with SRS defaults.
 *
 * Mirrors the initial values created by `Vocabulary.mark_word/3`: status is
 * set explicitly; scheduling fields default to `newSrsState()`. If `dueAt` is
 * omitted for `"learning"` / `"needs_practice"` and `opts.now` is supplied,
 * `dueAt` is set to `opts.now` so the word is immediately due.
 */
export function createWordProgress(
  entryId: number,
  status: ProgressStatus = "new",
  opts: CreateWordProgressOptions = {},
): WordProgress {
  const base = newSrsState();
  let due = opts.dueAt !== undefined ? opts.dueAt : null;
  if (
    opts.dueAt === undefined &&
    opts.now !== undefined &&
    (status === "learning" || status === "needs_practice")
  ) {
    due = opts.now;
  }

  return {
    ...(opts.id !== undefined ? { id: opts.id } : {}),
    ...(opts.userId !== undefined ? { userId: opts.userId } : {}),
    dictionaryEntryId: entryId,
    status,
    dueAt: due,
    intervalDays: opts.intervalDays ?? base.intervalDays,
    easeFactor: opts.easeFactor ?? base.easeFactor,
    reps: opts.reps ?? base.reps,
    lapses: opts.lapses ?? base.lapses,
    knownStreak: opts.knownStreak ?? base.knownStreak,
    lastReviewedAt: opts.lastReviewedAt ?? null,
    tagIds: Array.from(new Set(opts.tagIds ?? [])).sort((a, b) => a - b),
    referenceSentenceId: opts.referenceSentenceId ?? null,
    ...(opts.updatedAt !== undefined ? { updatedAt: opts.updatedAt } : {}),
    ...(opts.dictionaryEntry !== undefined
      ? { dictionaryEntry: opts.dictionaryEntry }
      : {}),
    ...(opts.tags !== undefined ? { tags: opts.tags } : {}),
  };
}

/**
 * Merges the scheduling result of `scheduleReview` back into a progress row.
 */
export function applyReview(
  progress: WordProgress,
  rating: Rating | string,
  now: Date = new Date(),
): WordProgress {
  return {
    ...progress,
    ...scheduleReview(progress, rating, now),
  };
}
