/**
 * Pure helpers for the story reader and library UI.
 *
 * Exact TypeScript port of `lib/language_app_web/components/reader_helpers.ex`.
 * Token `charStart`/`charEnd` values are 0-based grapheme indexes into
 * `sentence.zhText`. Gaps are never dropped; malformed or missing offsets fall
 * back to the token's surface length without crashing.
 */

import type { DefinitionValue, DictionaryEntry, Token } from "./types";
import { languageConfig, type LanguageCode } from "./languages";

/** Token shape accepted by the reader helpers (catalog token or fixture). */
export interface ReaderToken {
  id?: number;
  position?: number | null;
  surface?: string | null;
  pinyin?: string | null;
  charStart?: number | null;
  charEnd?: number | null;
  char_start?: number | null;
  char_end?: number | null;
  startMs?: number | null;
  endMs?: number | null;
  start_ms?: number | null;
  end_ms?: number | null;
  dictionaryEntry?: { pinyin?: string | null } | null;
  dictionary_entry?: { pinyin?: string | null } | null;
}

export interface TextSegment {
  type: "text";
  text: string;
}

export interface TokenSegment<TToken = ReaderToken> {
  type: "token";
  token: TToken;
  surface: string;
}

export type ReaderSegment<TToken = ReaderToken> =
  | TextSegment
  | TokenSegment<TToken>;

export interface TimeSegment {
  start_ms: number;
  end_ms: number;
}

/** Grapheme splitter compatible with Elixir's `String.graphemes/1`. */
function graphemes(text: string): string[] {
  if (!text) return [];
  const SegmenterCtor = (
    Intl as unknown as {
      Segmenter?: new (
        locales?: string | string[],
        options?: { granularity: "grapheme" },
      ) => { segment(input: string): Iterable<{ segment: string }> };
    }
  ).Segmenter;
  if (typeof SegmenterCtor === "function") {
    const segmenter = new SegmenterCtor("en", { granularity: "grapheme" });
    return Array.from(segmenter.segment(text), (entry) => entry.segment);
  }
  return Array.from(text);
}

function elixirString(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (Array.isArray(value)) {
    return value.map(elixirString).join(", ");
  }
  if (typeof value === "object") {
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  return String(value);
}

function tokenNumber(token: ReaderToken, key: string): number | null {
  const value = (token as unknown as Record<string, unknown>)[key];
  return typeof value === "number" && Number.isInteger(value) ? value : null;
}

function tokenOffset(token: ReaderToken, camel: string, snake: string): number | null {
  const record = token as unknown as Record<string, unknown>;
  const camelValue = record[camel];
  if (typeof camelValue === "number" && Number.isInteger(camelValue)) {
    return camelValue;
  }
  const snakeValue = record[snake];
  if (typeof snakeValue === "number" && Number.isInteger(snakeValue)) {
    return snakeValue;
  }
  return null;
}

function tokenField(token: ReaderToken, camel: string, snake: string): unknown {
  const record = token as unknown as Record<string, unknown>;
  if (Object.prototype.hasOwnProperty.call(record, camel)) return record[camel];
  return record[snake];
}

function sliceText(chars: string[], from: number, to: number): string {
  if (to <= from) return "";
  return chars.slice(from, to).join("");
}

function appendGap<TToken extends ReaderToken>(
  acc: ReaderSegment<TToken>[],
  from: number,
  to: number,
  chars: string[],
): { segments: ReaderSegment<TToken>[]; cursor: number } {
  if (to <= from) return { segments: acc, cursor: from };
  const text = sliceText(chars, from, to);
  if (text === "") return { segments: acc, cursor: to };
  return {
    segments: [...acc, { type: "text" as const, text }],
    cursor: to,
  };
}

function clampOffset(
  offset: number | null,
  minimum: number,
  maximum: number,
): number {
  if (typeof offset !== "number" || !Number.isInteger(offset)) return minimum;
  return Math.min(Math.max(offset, minimum), maximum);
}

/**
 * Splits `zhText` into plain-text gaps and token segments based on grapheme
 * offsets.
 */
export function buildSegments<TToken extends ReaderToken = ReaderToken>(
  zhText: string | null | undefined,
  tokens: TToken[] | null | undefined,
): ReaderSegment<TToken>[] {
  const chars = graphemes(zhText ?? "");
  const len = chars.length;

  const sortedTokens = [...(tokens ?? [])].sort((a, b) => {
    const aStart = tokenOffset(a, "charStart", "char_start") ?? 0;
    const bStart = tokenOffset(b, "charStart", "char_start") ?? 0;
    if (aStart !== bStart) return aStart - bStart;
    const aPos = a.position ?? 0;
    const bPos = b.position ?? 0;
    if (aPos !== bPos) return aPos - bPos;
    const aId = a.id ?? 0;
    const bId = b.id ?? 0;
    return aId - bId;
  });

  let segments: ReaderSegment<TToken>[] = [];
  let cursor = 0;

  for (const token of sortedTokens) {
    const rawStart = tokenOffset(token, "charStart", "char_start");
    const rawEnd = tokenOffset(token, "charEnd", "char_end");

    const startIndex = clampOffset(rawStart, cursor, len);
    let endIndex = clampOffset(rawEnd, startIndex, len);

    if (!(endIndex > startIndex)) {
      const surfaceLen = graphemes(elixirString(token.surface)).length;
      endIndex = Math.min(startIndex + Math.max(surfaceLen, 1), len);
    }

    const gap = appendGap<TToken>(segments, cursor, startIndex, chars);
    segments = gap.segments;
    cursor = gap.cursor;

    let surface = sliceText(chars, startIndex, endIndex);
    if (surface === "") {
      surface = elixirString(token.surface);
    }

    const nextCursor = endIndex > startIndex ? endIndex : cursor;
    segments = [...segments, { type: "token", token, surface }];
    cursor = nextCursor;
  }

  const trailing = appendGap<TToken>(segments, cursor, len, chars);
  segments = trailing.segments;
  return segments;
}

const CLOSING_PUNCTUATION = new Set(
  graphemes("，。！？；：、）》】」』”’…—·,.!?;:)]}"),
);

function attachToPrevious(segment: ReaderSegment): boolean {
  if (segment.type !== "text" || typeof segment.text !== "string") return false;
  const trimmed = segment.text.trim();
  if (trimmed === "") return false;
  return graphemes(trimmed).every((char) => CLOSING_PUNCTUATION.has(char));
}

/**
 * Groups segments so closing punctuation stays attached to the preceding
 * token/gap and cannot wrap onto its own line.
 */
export function groupSegments<TToken extends ReaderToken = ReaderToken>(
  segments: ReaderSegment<TToken>[],
): ReaderSegment<TToken>[][] {
  const groups: ReaderSegment<TToken>[][] = [];
  for (const segment of segments) {
    if (groups.length === 0) {
      groups.push([segment]);
      continue;
    }
    const current = groups[groups.length - 1];
    if (attachToPrevious(segment)) {
      current.push(segment);
    } else {
      groups.push([segment]);
    }
  }
  return groups;
}

/** Returns the pinyin for a token, falling back to its dictionary entry. */
export function tokenPinyin(token: ReaderToken): string {
  const direct = token.pinyin;
  if (typeof direct === "string" && direct !== "") return direct;
  const entry =
    token.dictionaryEntry ??
    token.dictionary_entry ??
    null;
  if (
    entry &&
    typeof entry === "object" &&
    typeof entry.pinyin === "string"
  ) {
    return entry.pinyin;
  }
  return "";
}

const TONE_MAP: Readonly<Record<string, 1 | 2 | 3 | 4>> = {
  ā: 1,
  ē: 1,
  ī: 1,
  ō: 1,
  ū: 1,
  ǖ: 1,
  Ā: 1,
  Ē: 1,
  Ī: 1,
  Ō: 1,
  Ū: 1,
  Ǖ: 1,
  á: 2,
  é: 2,
  í: 2,
  ó: 2,
  ú: 2,
  ǘ: 2,
  Á: 2,
  É: 2,
  Í: 2,
  Ó: 2,
  Ú: 2,
  Ǘ: 2,
  ǎ: 3,
  ě: 3,
  ǐ: 3,
  ǒ: 3,
  ǔ: 3,
  ǚ: 3,
  Ǎ: 3,
  Ě: 3,
  Ǐ: 3,
  Ǒ: 3,
  Ǔ: 3,
  Ǚ: 3,
  à: 4,
  è: 4,
  ì: 4,
  ò: 4,
  ù: 4,
  ǜ: 4,
  À: 4,
  È: 4,
  Ì: 4,
  Ò: 4,
  Ù: 4,
  Ǜ: 4,
};

/** Returns the tone number (1..4) of the first marked syllable, or null. */
export function toneOf(pinyin: unknown): 1 | 2 | 3 | 4 | null {
  if (typeof pinyin !== "string") return null;
  for (const char of graphemes(pinyin)) {
    const tone = TONE_MAP[char];
    if (tone !== undefined) return tone;
  }
  return null;
}

/** Tailwind color class for a tone class (null when neutral/unknown). */
export function toneClass(tone: unknown): string | null {
  switch (tone) {
    case 1:
      return "text-sky-600 dark:text-sky-400";
    case 2:
      return "text-emerald-600 dark:text-emerald-400";
    case 3:
      return "text-amber-600 dark:text-amber-400";
    case 4:
      return "text-rose-600 dark:text-rose-400";
    default:
      return null;
  }
}

const SPEAKER_BADGE_CLASSES = [
  "bg-sky-500/15 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300",
  "bg-emerald-500/15 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300",
  "bg-amber-500/15 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300",
  "bg-rose-500/15 text-rose-700 dark:bg-rose-400/15 dark:text-rose-300",
  "bg-violet-500/15 text-violet-700 dark:bg-violet-400/15 dark:text-violet-300",
] as const;

/**
 * Deterministic 32-bit FNV-1a hash.
 *
 * The Elixir reference uses `:erlang.phash2/2`; this stable equivalent gives
 * the same contract (deterministic 0..mod-1 bucket) across JS runtimes.
 */
function stableHash32(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/** Stable Tailwind badge class for a character speaker label. */
export function speakerBadgeClass(speaker: unknown): string {
  if (typeof speaker !== "string") return SPEAKER_BADGE_CLASSES[0];
  const index =
    stableHash32(speaker) % SPEAKER_BADGE_CLASSES.length;
  return SPEAKER_BADGE_CLASSES[index];
}

/**
 * Whether pinyin should be visible for a token.
 *
 * - `"off"` - never
 * - `"full"` - whenever pinyin exists
 * - `"smart"` - whenever pinyin exists and the word is not marked known
 */
export function showPinyin(
  mode: string | null | undefined,
  status: string | null | undefined,
  pinyin: string | null | undefined,
): boolean {
  const hasPinyin = pinyin !== null && pinyin !== undefined && pinyin !== "";
  switch (mode) {
    case "off":
      return false;
    case "full":
      return hasPinyin;
    case "smart":
      if (status === "known") return false;
      return hasPinyin;
    default:
      return false;
  }
}

/** Tailwind text size class for a reader font size preference. */
export function fontSizeClass(size: string | null | undefined): string {
  switch (size) {
    case "small":
      return "text-xl";
    case "medium":
      return "text-2xl";
    case "large":
      return "text-3xl";
    case "xlarge":
      return "text-4xl";
    default:
      return "text-2xl";
  }
}

/** Formats milliseconds as `m:ss`. */
export function formatTime(ms: unknown): string {
  if (typeof ms !== "number" || !Number.isInteger(ms) || ms <= 0) {
    return "0:00";
  }
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/**
 * Formats a playback speed without trailing zeros
 * (e.g. `1.0` -> `"1"`, `0.75` -> `"0.75"`).
 */
export function formatSpeed(speed: unknown): string {
  if (typeof speed !== "number" || !Number.isFinite(speed)) return "1";
  return speed
    .toFixed(2)
    .replace(/0+$/, "")
    .replace(/\.$/, "");
}

function definitionToString(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) return value.map(elixirString).join(", ");
  if (value !== null && typeof value === "object") {
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  return elixirString(value);
}

/** Normalizes dictionary definitions into a list of display strings. */
export function normalizeDefinitions(
  definitions: DefinitionValue | unknown,
): string[] {
  if (definitions === null || definitions === undefined) return [];
  if (typeof definitions === "string") {
    const trimmed = definitions.trim();
    return trimmed === "" ? [] : [trimmed];
  }
  if (Array.isArray(definitions)) {
    return definitions.map(definitionToString).filter((item) => item !== "");
  }
  if (typeof definitions === "object") {
    return Object.entries(definitions as Record<string, unknown>)
      .map(([key, value]) => `${key}: ${definitionToString(value)}`)
      .filter((item) => item !== "");
  }
  return [definitionToString(definitions)];
}

function validateSpeed(speed: number): number | null {
  if (!Number.isFinite(speed)) return null;
  return speed > 0.25 && speed <= 3.0 ? speed : null;
}

function parseFloatStrict(value: string): number | null {
  // Mirrors Elixir Float.parse(value) returning {speed, ""}.
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value)) {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Parses and validates a playback speed. Returns null when invalid. */
export function parseSpeed(value: unknown): number | null {
  if (typeof value === "number") return validateSpeed(value);
  if (typeof value === "string") {
    const parsed = parseFloatStrict(value);
    return parsed === null ? null : validateSpeed(parsed);
  }
  return null;
}

/**
 * Returns the first non-blank value among `keys` in an event params map.
 */
export function firstPresentParam(
  params: Record<string, unknown>,
  keys: readonly string[],
): string | number | null {
  if (!params || typeof params !== "object") return null;
  for (const key of keys) {
    const value = params[key];
    if (typeof value === "string") {
      if (value.trim() === "") continue;
      return value;
    }
    if (typeof value === "number") {
      return value;
    }
  }
  return null;
}

const SENTENCE_TERMINAL_PUNCTUATION_BY_LANGUAGE: Record<LanguageCode, Set<string>> = {
  zh: new Set(["。", "！", "？", "…"]),
  ru: new Set([".", "!", "?", "…"]),
};
const SENTENCE_CLOSING_QUOTES = new Set([
  "”",
  "’",
  "」",
  "』",
  "）",
  ")",
  '"',
  "'",
  "»",
  "«",
]);
const SENTENCE_PAUSE_LEAD_MS = 120;

interface TimedToken {
  charStart: number | null;
  charEnd: number | null;
  startMs: number;
  endMs: number;
  position: number;
}

interface Boundary {
  termStart: number;
  endIndex: number;
  fallback: boolean;
  final?: boolean;
}

function isSentenceEndGrapheme(char: string, language: LanguageCode = 'zh'): boolean {
  return (
    SENTENCE_TERMINAL_PUNCTUATION_BY_LANGUAGE[language].has(char) ||
    SENTENCE_CLOSING_QUOTES.has(char)
  );
}

function scanSentenceBoundaries(
  chars: string[],
  index: number,
  acc: Boundary[],
  language: LanguageCode = 'zh',
): Boundary[] {
  if (index >= chars.length) return acc;
  const char = chars[index];
  if (SENTENCE_TERMINAL_PUNCTUATION_BY_LANGUAGE[language].has(char)) {
    let end = index;
    while (end < chars.length && isSentenceEndGrapheme(chars[end], language)) {
      end += 1;
    }
    const boundary: Boundary = {
      termStart: index,
      endIndex: end,
      fallback: false,
    };
    return scanSentenceBoundaries(chars, end, [...acc, boundary], language);
  }
  return scanSentenceBoundaries(chars, index + 1, acc, language);
}

function sentenceBoundaryIndexes(
  chars: string[],
  language: LanguageCode = 'zh',
): Required<Boundary>[] {
  let boundaries = scanSentenceBoundaries(chars, 0, [], language);
  const last = boundaries.length > 0 ? boundaries[boundaries.length - 1] : null;
  const trailing = last ? chars.slice(last.endIndex) : chars;
  if (trailing.join("").trim() !== "") {
    boundaries = [
      ...boundaries,
      {
        termStart: chars.length,
        endIndex: chars.length,
        fallback: true,
      },
    ];
  }
  const lastIndex = boundaries.length - 1;
  return boundaries.map((boundary, index) => ({
    ...boundary,
    final: index === lastIndex,
  }));
}

function normalizeTimedTokens(tokens: unknown): TimedToken[] {
  if (!Array.isArray(tokens)) return [];
  const result: TimedToken[] = [];
  tokens.forEach((rawToken, index) => {
    if (!rawToken || typeof rawToken !== "object") return;
    const token = rawToken as ReaderToken;
    const charStart = tokenOffset(token, "charStart", "char_start");
    const charEnd = tokenOffset(token, "charEnd", "char_end");
    const rawStart = tokenOffset(token, "startMs", "start_ms");
    const rawEnd = tokenOffset(token, "endMs", "end_ms");
    if (rawStart === null && rawEnd === null) return;
    const tokenStart = rawStart !== null ? rawStart : (rawEnd as number);
    const tokenEnd =
      rawEnd !== null && rawEnd >= tokenStart ? rawEnd : tokenStart;
    const position = tokenNumber(token, "position") ?? index;
    result.push({
      charStart,
      charEnd,
      startMs: tokenStart,
      endMs: tokenEnd,
      position,
    });
  });
  return result;
}

function compareTuple(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    if (a[i] < b[i]) return -1;
    if (a[i] > b[i]) return 1;
  }
  return a.length - b.length;
}

function tokenBefore(
  termStart: number,
  tokens: TimedToken[],
): TimedToken | null {
  let best: TimedToken | null = null;
  let bestKey: number[] | null = null;
  for (const token of tokens) {
    if (
      typeof token.charStart !== "number" ||
      !Number.isInteger(token.charStart) ||
      !(token.charStart < termStart)
    ) {
      continue;
    }
    const key = [
      token.charStart,
      token.charEnd ?? token.charStart,
      token.position,
    ];
    if (bestKey === null || compareTuple(key, bestKey) > 0) {
      best = token;
      bestKey = key;
    }
  }
  return best;
}

function nextTokenAfter(
  boundaryEnd: number,
  tokens: TimedToken[],
): TimedToken | null {
  let best: TimedToken | null = null;
  let bestKey: number[] | null = null;
  for (const token of tokens) {
    if (
      typeof token.charStart !== "number" ||
      !Number.isInteger(token.charStart) ||
      !(token.charStart >= boundaryEnd)
    ) {
      continue;
    }
    const key = [token.charStart, token.position];
    if (bestKey === null || compareTuple(key, bestKey) < 0) {
      best = token;
      bestKey = key;
    }
  }
  return best;
}

function maxTokenEndMs(tokens: TimedToken[]): number | null {
  if (tokens.length === 0) return null;
  let max = tokens[0].endMs;
  for (const token of tokens) {
    if (token.endMs > max) max = token.endMs;
  }
  return max;
}

function pauseTime(
  startMs: number,
  endMs: number,
  speechEndMs: number,
  limitMs: number,
): number {
  return Math.max(
    startMs + 1,
    Math.min(Math.min(speechEndMs + SENTENCE_PAUSE_LEAD_MS, limitMs), endMs),
  );
}

function boundaryTimeMs(
  boundary: Boundary & { final?: boolean },
  tokens: TimedToken[],
  startMs: number,
  endMs: number,
): number | null {
  const token = tokenBefore(boundary.termStart, tokens);
  if (token !== null && boundary.final === true) {
    return pauseTime(startMs, endMs, startMs + token.endMs, endMs);
  }
  if (token !== null) {
    const next = nextTokenAfter(boundary.endIndex, tokens);
    const limit = next === null ? endMs : startMs + next.startMs;
    return pauseTime(
      startMs,
      endMs,
      startMs + token.endMs,
      Math.min(endMs, limit),
    );
  }
  if (boundary.final === true) {
    const tokenEnd = maxTokenEndMs(tokens);
    if (tokenEnd === null) return endMs;
    return pauseTime(startMs, endMs, startMs + tokenEnd, endMs);
  }
  return null;
}

function segmentStartMs(
  index: number,
  boundaries: (Boundary & { final?: boolean })[],
  tokens: TimedToken[],
  startMs: number,
  endMs: number,
): number {
  if (index === 0) return startMs;
  const previousBoundary = boundaries[index - 1];
  const next = nextTokenAfter(previousBoundary.endIndex, tokens);
  if (next === null) {
    return (
      boundaryTimeMs(previousBoundary, tokens, startMs, endMs) ?? startMs
    );
  }
  return startMs + next.startMs;
}

/**
 * Returns `{start_ms, end_ms}` segments for each sentence-ending punctuation
 * mark inside a rendered sentence block.
 */
export function sentencePauseSegments(
  zhText: string | null | undefined,
  tokens: unknown,
  startMsInput: unknown,
  endMsInput: unknown,
  language: LanguageCode = 'zh',
): TimeSegment[] {
  if (typeof zhText !== "string") {
    const start = Number.isInteger(startMsInput)
      ? (startMsInput as number)
      : 0;
    const end = Number.isInteger(endMsInput)
      ? (endMsInput as number)
      : start;
    return end > start ? [{ start_ms: start, end_ms: end }] : [];
  }

  const startMs = Number.isInteger(startMsInput)
    ? (startMsInput as number)
    : 0;
  const endMs =
    Number.isInteger(endMsInput) && (endMsInput as number) > startMs
      ? (endMsInput as number)
      : startMs + 1;

  const chars = graphemes(zhText);
  const boundaries = sentenceBoundaryIndexes(chars, language);
  const timedTokens = normalizeTimedTokens(tokens);

  const segments: TimeSegment[] = [];
  boundaries.forEach((boundary, index) => {
    const segmentStart = segmentStartMs(
      index,
      boundaries,
      timedTokens,
      startMs,
      endMs,
    );
    const boundaryEnd = boundaryTimeMs(
      boundary,
      timedTokens,
      startMs,
      endMs,
    );
    if (boundaryEnd !== null) {
      segments.push({ start_ms: segmentStart, end_ms: boundaryEnd });
    }
  });

  const reduced: TimeSegment[] = [];
  for (const segment of segments) {
    const previousEnd =
      reduced.length === 0
        ? startMs
        : reduced[reduced.length - 1].end_ms;
    const clampedEnd = Math.max(
      startMs + 1,
      Math.min(segment.end_ms, endMs),
    );
    if (clampedEnd > previousEnd) {
      const candidateStart = Math.max(segment.start_ms, previousEnd);
      const clampedStart = Math.max(
        startMs,
        Math.min(candidateStart, clampedEnd - 1),
      );
      reduced.push({ start_ms: clampedStart, end_ms: clampedEnd });
    }
  }

  if (reduced.length === 0) {
    return endMs > startMs ? [{ start_ms: startMs, end_ms: endMs }] : [];
  }
  return reduced;
}

/**
 * Returns chapter-absolute timestamps (milliseconds) where shadow playback
 * should pause: the end of every sentence-ending punctuation mark.
 */
export function sentencePausePoints(
  zhText: string | null | undefined,
  tokens: unknown,
  startMs: unknown,
  endMs: unknown,
  language: LanguageCode = 'zh',
): number[] {
  return sentencePauseSegments(zhText, tokens, startMs, endMs, language).map(
    (segment) => segment.end_ms,
  );
}

/** Reading-aid helpers shared by reader/settings/flashcard/cloze views. */
export function readingAidLabel(language: LanguageCode = 'zh'): string {
  return languageConfig(language).features.readingAidLabel;
}

export function readingAidModes(language: LanguageCode = 'zh') {
  return languageConfig(language).features.readingAidModes;
}

export function readingAidModeLabel(
  language: LanguageCode,
  mode: string,
): string {
  const labels = languageConfig(language).ui.readingAidModeLabels;
  return labels[mode as keyof typeof labels] ?? mode;
}

/** Language-neutral alias for `showPinyin` (stress marks for Russian). */
export function showReading(
  mode: string | null | undefined,
  status: string | null | undefined,
  reading: string | null | undefined,
  _language: LanguageCode = 'zh',
): boolean {
  return showPinyin(mode, status, reading);
}

function validatePauseSeconds(seconds: number): number | null {
  if (!Number.isFinite(seconds)) return null;
  return seconds >= 1.0 && seconds <= 30.0 ? seconds : null;
}

/** Parses and validates a shadow-reading pause in seconds. */
export function parsePauseSeconds(value: unknown): number | null {
  if (typeof value === "number") return validatePauseSeconds(value);
  if (typeof value === "string") {
    const parsed = parseFloatStrict(value.trim());
    return parsed === null ? null : validatePauseSeconds(parsed);
  }
  return null;
}

export const SHADOW_PAUSE_PRESETS: readonly number[] = [2.0, 3.0, 5.0, 8.0];

/** Built-in shadow-reading pause presets in seconds. */
export function shadowPausePresets(): number[] {
  return [...SHADOW_PAUSE_PRESETS];
}

/** Returns true when the value matches a built-in shadow-reading pause preset. */
export function pausePreset(value: unknown): boolean {
  let seconds: number | null = null;
  if (typeof value === "number") {
    seconds = value;
  } else if (typeof value === "string") {
    seconds = parsePauseSeconds(value);
  }
  if (seconds === null) return false;
  return SHADOW_PAUSE_PRESETS.some(
    (preset) => Math.abs(seconds * 1.0 - preset) < 0.001,
  );
}

/** Formats a shadow-reading pause in seconds, e.g. `3.0` -> `"3s"`. */
export function formatPauseSeconds(seconds: unknown): string {
  if (typeof seconds !== "number") return "3s";
  return `${formatSpeed(seconds)}s`;
}

/** Parses a boolean preference value. */
export function parseBoolean(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  if (value === "true") return true;
  if (value === "false") return false;
  return null;
}

function roundToOneDecimal(value: number): number {
  return Number(value.toFixed(1));
}

/**
 * Percent complete (0.0..100.0) for a chapter/sentence position across all
 * chapters of a story. Returns 0.0 when the story/current chapter has no
 * sentences.
 */
export interface ChapterProgressLike {
  id: number;
  sentences?: ReadonlyArray<{ id: number }> | null;
}

export function percentComplete(
  chapters: ChapterProgressLike[],
  chapterId: number,
  sentenceId: number,
): number {
  const total = chapters.reduce(
    (sum, chapter) => sum + (chapter.sentences?.length ?? 0),
    0,
  );
  const foundChapterIndex = chapters.findIndex(
    (chapter) => chapter.id === chapterId,
  );
  const chapterIndex = foundChapterIndex === -1 ? 0 : foundChapterIndex;
  const chapterSentences =
    chapters[chapterIndex]?.sentences ?? [];
  if (total === 0 || chapterSentences.length === 0) return 0.0;

  const before = chapters
    .slice(0, chapterIndex)
    .reduce((sum, chapter) => sum + (chapter.sentences?.length ?? 0), 0);

  const foundSentenceIndex = chapterSentences.findIndex(
    (sentence) => sentence.id === sentenceId,
  );
  const sentenceIndex = foundSentenceIndex === -1 ? 0 : foundSentenceIndex;

  const percent = roundToOneDecimal(
    ((before + sentenceIndex + 1) / total) * 100,
  );
  return Math.max(0.0, Math.min(100.0, percent));
}

export type { DictionaryEntry, Token };
