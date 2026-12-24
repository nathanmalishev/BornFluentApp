/**
 * Pure listening-game round selection and miss queue logic.
 *
 * Ports `lib/language_app/library/listening_rounds.ex` and the pure parts of
 * `lib/language_app/library/listening_misses.ex`. Catalog stories are passed
 * in as data (same shape as `app/public/content/catalog.json`).
 *
 * Deterministic selection uses an exact implementation of Erlang/OTP's
 * `:rand.seed_s(:exsss, {seed, seed + 1, seed + 2})` + `:rand.uniform_s/2`
 * shuffle, so seeded sessions match the web reference.
 */

import type { Sentence, Story } from "./types";

// ---------------------------------------------------------------------------
// Exact Erlang exsss PRNG (Xorshift116**, 58-bit state words)
// ---------------------------------------------------------------------------

const MASK64 = (1n << 64n) - 1n;
const MASK58 = (1n << 58n) - 1n;

interface ExsssRng {
  /** List head S1 (in `exsss_next([S1|S0])`). */
  head: bigint;
  /** List tail S0. */
  tail: bigint;
}

function splitmix64Next(x0: bigint): [bigint, bigint] {
  const x = (x0 + 0x9e3779b97f4a7c15n) & MASK64;
  let z = x;
  z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & MASK64;
  z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & MASK64;
  z = (z ^ (z >> 31n)) & MASK64;
  return [z, x];
}

function seed58(x0: bigint): [bigint, bigint] {
  let x = x0 & MASK64;
  for (;;) {
    const [z0, nextX] = splitmix64Next(x);
    const z = z0 & MASK58;
    if (z !== 0n) return [z, nextX];
    x = nextX;
  }
}

function seedRng(seed: number): ExsssRng {
  const a1 = BigInt(seed);
  const a2 = BigInt(seed + 1);
  const a3 = BigInt(seed + 2);
  const [, x0] = seed58(a1);
  const [s0, x1] = seed58(a2 ^ x0);
  const [s1] = seed58(a3 ^ x1);
  // Exsss seed list is [S0|S1]; exsss_next pattern [S1|S0] binds head=S0.
  return { head: s0, tail: s1 };
}

function bsl58(value: bigint, shift: number): bigint {
  const mask = (1n << (58n - BigInt(shift))) - 1n;
  return (value & mask) << BigInt(shift);
}

function exsssNext(rng: ExsssRng): [bigint, ExsssRng] {
  const t0 = rng.tail & MASK58;
  const h = rng.head & MASK58;
  const b = h ^ bsl58(h, 24);
  const newHead = b ^ t0 ^ (b >> 11n) ^ (t0 >> 41n);
  const s = t0;
  const va = s + bsl58(s, 2);
  const maskedVa = va & MASK58;
  const vb = ((maskedVa & ((1n << 51n) - 1n)) << 7n) | (maskedVa >> 51n);
  const value = (vb * 9n) & MASK58;
  return [value, { head: t0, tail: newHead }];
}

function uniformS(n: number, rng: ExsssRng): [number, ExsssRng] {
  if (!Number.isInteger(n) || n < 1) {
    throw new Error(`uniform_s range must be a positive integer, got ${n}`);
  }
  const range = BigInt(n);
  if (range > 1n << 58n) {
    throw new Error("uniform_s range larger than 2^58 is not supported");
  }
  const maxMinusRange = (1n << 58n) - range;
  let current = rng;
  for (;;) {
    const [value, nextRng] = exsssNext(current);
    if (value < range) return [Number(value) + 1, nextRng];
    const rem = value % range;
    if (value - rem <= maxMinusRange) {
      return [Number(rem) + 1, nextRng];
    }
    current = nextRng;
  }
}

function seededShuffle<T>(
  list: T[],
  rng: ExsssRng,
): [T[], ExsssRng] {
  const tuple = [...list];
  let current = rng;
  for (let index = tuple.length - 1; index > 0; index -= 1) {
    const [pick, nextRng] = uniformS(index + 1, current);
    current = nextRng;
    const other = pick - 1;
    if (index !== other) {
      const tmp = tuple[index];
      tuple[index] = tuple[other];
      tuple[other] = tmp;
    }
  }
  return [tuple, current];
}

// ---------------------------------------------------------------------------
// Listening rounds
// ---------------------------------------------------------------------------

export const MINIMUM_QUESTIONS = 10;
export const DEFAULT_LIMIT = 10;
export const POOL_LIMIT = 200;
export const PASSING_SCORE = 80;
export const HSK_LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

export interface ListeningRound {
  questionKey: string;
  sentence: Sentence;
}

export interface ListeningRoundsOptions {
  hskLevel?: number | string | null;
  seed?: number | string | null;
  limit?: number | null;
  focusSentenceIds?: number[] | null;
}

/** Number of questions in one listening game. */
export function minimumQuestions(): number {
  return MINIMUM_QUESTIONS;
}

/** Default maximum number of rounds returned by `listListeningRounds`. */
export function defaultLimit(): number {
  return DEFAULT_LIMIT;
}

/** Maximum number of sentences kept in each HSK category pool. */
export function poolLimit(): number {
  return POOL_LIMIT;
}

function randomSeed(): number {
  return Math.floor(Math.random() * 999_999_999) + 1;
}

function normalizeLimit(limit: unknown): number {
  if (typeof limit === "number" && Number.isInteger(limit) && limit >= 0) {
    return limit;
  }
  return DEFAULT_LIMIT;
}

function normalizeHskLevel(level: unknown): number | null {
  if (typeof level === "number" && Number.isInteger(level) && level >= 1 && level <= 9) {
    return level;
  }
  if (typeof level === "string") {
    const trimmed = level.trim();
    if (/^[1-9]$/.test(trimmed)) return Number(trimmed);
  }
  return null;
}

function normalizeSeed(seed: unknown): number {
  if (typeof seed === "number" && Number.isInteger(seed) && seed >= 0) {
    return seed % 1_000_000_000;
  }
  if (typeof seed === "string") {
    const trimmed = seed.trim();
    if (/^\+?\d+$/.test(trimmed)) {
      const parsed = Number(trimmed);
      if (Number.isSafeInteger(parsed) && parsed >= 0) {
        return parsed % 1_000_000_000;
      }
    }
    return randomSeed();
  }
  return randomSeed();
}

function normalizeFocusIds(ids: unknown): number[] {
  if (!Array.isArray(ids)) return [];
  const result: number[] = [];
  const seen = new Set<number>();
  for (const id of ids) {
    if (typeof id === "number" && Number.isInteger(id) && !seen.has(id)) {
      seen.add(id);
      result.push(id);
    }
  }
  return result;
}

function usableText(text: unknown): text is string {
  return typeof text === "string" && text.trim() !== "";
}

function isPublishedOfficial(story: Story): boolean {
  return story.status === "published" && story.source !== "custom";
}

interface OrderedSentence {
  story: Story;
  chapterPosition: number;
  sentence: Sentence;
}

function fetchSentences(stories: Story[], hskLevel: number): Sentence[] {
  const rows: OrderedSentence[] = [];
  for (const story of stories) {
    if (!isPublishedOfficial(story)) continue;
    if (story.hskLevel !== hskLevel) continue;
    for (const chapter of story.chapters ?? []) {
      for (const sentence of chapter.sentences ?? []) {
        if (
          typeof sentence.zhText !== "string" ||
          sentence.zhText === "" ||
          typeof sentence.enText !== "string" ||
          sentence.enText === ""
        ) {
          continue;
        }
        if (!usableText(sentence.zhText) || !usableText(sentence.enText)) {
          continue;
        }
        rows.push({
          story,
          chapterPosition: chapter.position ?? 0,
          sentence,
        });
      }
    }
  }
  rows.sort((a, b) => {
    if (a.story.id !== b.story.id) return a.story.id - b.story.id;
    if (a.chapterPosition !== b.chapterPosition) {
      return a.chapterPosition - b.chapterPosition;
    }
    const ap = a.sentence.position ?? 0;
    const bp = b.sentence.position ?? 0;
    if (ap !== bp) return ap - bp;
    return a.sentence.id - b.sentence.id;
  });
  return rows.map((row) => row.sentence);
}

function splitFocusSentences(
  sentences: Sentence[],
  focusIds: number[],
  limit: number,
): { focus: Sentence[]; regular: Sentence[] } {
  const byId = new Map<number, Sentence>();
  for (const sentence of sentences) {
    if (!byId.has(sentence.id)) byId.set(sentence.id, sentence);
  }
  const focus: Sentence[] = [];
  for (const id of focusIds) {
    const sentence = byId.get(id);
    if (sentence) focus.push(sentence);
    if (focus.length >= limit) break;
  }
  const focusSet = new Set(focus.map((sentence) => sentence.id));
  const regular = sentences.filter((sentence) => !focusSet.has(sentence.id));
  return { focus, regular };
}

/**
 * Builds a deterministic (when `seed` is given) list of listening rounds for
 * the given HSK level.
 */
export function listListeningRounds(
  stories: Story[],
  opts: ListeningRoundsOptions = {},
): ListeningRound[] {
  const limit = Math.min(normalizeLimit(opts.limit), POOL_LIMIT);
  const hskLevel = normalizeHskLevel(opts.hskLevel);
  const seed = normalizeSeed(opts.seed);
  const focusIds = normalizeFocusIds(opts.focusSentenceIds);

  if (hskLevel === null || limit === 0) return [];

  const sentences = fetchSentences(stories ?? [], hskLevel);
  const { focus, regular } = splitFocusSentences(sentences, focusIds, limit);

  const [shuffled, rng] = seededShuffle(regular, seedRng(seed));
  const [pool] = seededShuffle(shuffled.slice(0, POOL_LIMIT), rng);

  const remaining = Math.max(limit - focus.length, 0);
  return [...focus, ...pool.slice(0, remaining)]
    .slice(0, limit)
    .map((sentence, index) => ({
      questionKey: `${index}-${sentence.id}`,
      sentence,
    }));
}

/** Alias mirroring the Elixir `list_rounds/1` name. */
export const listRounds = listListeningRounds;

/**
 * Returns usable sentence counts keyed by HSK level 1..9.
 */
export function availableListeningCounts(
  stories: Story[],
): Record<number, number> {
  const counts: Record<number, number> = {};
  for (const level of HSK_LEVELS) counts[level] = 0;

  for (const story of stories ?? []) {
    if (!isPublishedOfficial(story)) continue;
    const level = story.hskLevel;
    if (
      typeof level !== "number" ||
      !Number.isInteger(level) ||
      level < 1 ||
      level > 9
    ) {
      continue;
    }
    for (const chapter of story.chapters ?? []) {
      for (const sentence of chapter.sentences ?? []) {
        if (usableText(sentence.zhText) && usableText(sentence.enText)) {
          counts[level] += 1;
        }
      }
    }
  }
  return counts;
}

/** Alias mirroring `available_counts/0`. */
export const availableCounts = availableListeningCounts;

// ---------------------------------------------------------------------------
// Listening misses (pure review queue)
// ---------------------------------------------------------------------------

export interface ListeningMiss {
  id?: number;
  userId: number;
  sentenceId: number;
  missCount: number;
  lastScore: number;
  lastMissedAt: string;
}

export interface RecordListeningResultOptions {
  passingScore?: number;
  now?: Date | string;
}

export interface RecordListeningResultOutcome {
  misses: ListeningMiss[];
  status: "recorded" | "cleared";
  miss?: ListeningMiss;
}

function normalizeNow(now: Date | string | undefined): string {
  const date =
    now === undefined ? new Date() : now instanceof Date ? now : new Date(now);
  if (Number.isNaN(date.getTime())) {
    return new Date().toISOString();
  }
  // Reference truncates timestamps to whole seconds.
  const truncated = new Date(Math.floor(date.getTime() / 1000) * 1000);
  return truncated.toISOString();
}

/**
 * Records a graded listening answer.
 *
 * Scores below `passingScore` (default 80) create or update a miss; passing
 * scores clear any existing miss for that sentence.
 */
export function recordListeningResult(
  misses: ListeningMiss[],
  userId: number,
  sentenceId: number,
  score: number,
  opts: RecordListeningResultOptions = {},
): RecordListeningResultOutcome {
  const passingScore = opts.passingScore ?? PASSING_SCORE;
  const list = misses ?? [];

  if (
    !Number.isInteger(userId) ||
    !Number.isInteger(sentenceId) ||
    !Number.isInteger(score)
  ) {
    return { misses: [...list], status: "cleared" };
  }

  if (score >= passingScore) {
    return {
      misses: list.filter(
        (miss) =>
          !(miss.userId === userId && miss.sentenceId === sentenceId),
      ),
      status: "cleared",
    };
  }

  const now = normalizeNow(opts.now);
  const index = list.findIndex(
    (miss) => miss.userId === userId && miss.sentenceId === sentenceId,
  );
  if (index === -1) {
    const nextId =
      list.reduce((max, miss) => Math.max(max, miss.id ?? 0), 0) + 1;
    const created: ListeningMiss = {
      id: nextId,
      userId,
      sentenceId,
      missCount: 1,
      lastScore: score,
      lastMissedAt: now,
    };
    return {
      misses: [...list, created],
      status: "recorded",
      miss: created,
    };
  }

  const existing = list[index];
  const updated: ListeningMiss = {
    ...existing,
    missCount: existing.missCount + 1,
    lastScore: score,
    lastMissedAt: now,
  };
  const next = [...list];
  next[index] = updated;
  return { misses: next, status: "recorded", miss: updated };
}

function eligibleSentenceLevels(stories: Story[]): Map<number, number> {
  const map = new Map<number, number>();
  for (const story of stories ?? []) {
    if (!isPublishedOfficial(story)) continue;
    const level = story.hskLevel;
    if (
      typeof level !== "number" ||
      !Number.isInteger(level) ||
      level < 1 ||
      level > 9
    ) {
      continue;
    }
    for (const chapter of story.chapters ?? []) {
      for (const sentence of chapter.sentences ?? []) {
        // Mirrors the SQL predicate: non-null and not the empty string.
        if (
          typeof sentence.zhText === "string" &&
          sentence.zhText !== "" &&
          typeof sentence.enText === "string" &&
          sentence.enText !== ""
        ) {
          if (!map.has(sentence.id)) map.set(sentence.id, level);
        }
      }
    }
  }
  return map;
}

/**
 * Returns up to `limit` unresolved missed sentence ids for `userId` at
 * `hskLevel`, oldest miss first.
 */
export function listListeningFocusSentenceIds(
  misses: ListeningMiss[],
  stories: Story[],
  userId: number,
  hskLevel: number,
  limit = 10,
): number[] {
  if (
    !Number.isInteger(userId) ||
    !Number.isInteger(hskLevel) ||
    hskLevel < 1 ||
    hskLevel > 9 ||
    !Number.isInteger(limit) ||
    limit <= 0
  ) {
    return [];
  }

  const levels = eligibleSentenceLevels(stories);
  const candidates = (misses ?? [])
    .map((miss, index) => ({ miss, index }))
    .filter(
      ({ miss }) =>
        miss.userId === userId &&
        levels.get(miss.sentenceId) === hskLevel,
    );

  candidates.sort((a, b) => {
    const ta = Date.parse(a.miss.lastMissedAt);
    const tb = Date.parse(b.miss.lastMissedAt);
    if (!Number.isNaN(ta) && !Number.isNaN(tb) && ta !== tb) return ta - tb;
    if (a.miss.lastMissedAt !== b.miss.lastMissedAt) {
      return a.miss.lastMissedAt < b.miss.lastMissedAt ? -1 : 1;
    }
    const ida = a.miss.id ?? a.index;
    const idb = b.miss.id ?? b.index;
    return ida - idb;
  });

  const seen = new Set<number>();
  const result: number[] = [];
  for (const { miss } of candidates) {
    if (seen.has(miss.sentenceId)) continue;
    seen.add(miss.sentenceId);
    result.push(miss.sentenceId);
    if (result.length >= limit) break;
  }
  return result;
}

/** Alias mirroring `list_focus_sentence_ids/3`. */
export const listFocusSentenceIds = listListeningFocusSentenceIds;

/**
 * Returns unresolved miss counts keyed by HSK level 1..9 for `userId`.
 */
export function missedCounts(
  misses: ListeningMiss[],
  stories: Story[],
  userId: number,
): Record<number, number> {
  const counts: Record<number, number> = {};
  for (const level of HSK_LEVELS) counts[level] = 0;
  if (!Number.isInteger(userId)) return counts;

  const levels = eligibleSentenceLevels(stories);
  for (const miss of misses ?? []) {
    if (miss.userId !== userId) continue;
    const level = levels.get(miss.sentenceId);
    if (level === undefined) continue;
    counts[level] += 1;
  }
  return counts;
}
