/**
 * Pure, deterministic data logic for the Cloze fill-in-the-blank reading game.
 *
 * Rounds are built from published official story sentences whose tokens map
 * to dictionary entries. Everything runs offline from bundled catalog /
 * dictionary data; seeded shuffles and stable `questionKey`s make URLs and
 * reloads reproducible.
 */
import type { Chapter, DictionaryEntry, Sentence, Story, Token } from './types';
import { languageLevels, parseLevel, type LanguageCode } from './languages';

export const CLOZE_LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

export function clozeLevels(language: LanguageCode = 'zh'): number[] {
  return languageLevels(language);
}
export const DEFAULT_CLOZE_LIMIT = 10;
export const CLOZE_MIN_OPTIONS = 3;
export const CLOZE_MAX_OPTIONS = 4;

export type ClozeSource = 'stories' | 'my';

export interface ClozeBlank {
  index: number;
  tokenPosition: number;
  charStart: number | null;
  charEnd: number | null;
  entry: DictionaryEntry;
  options: DictionaryEntry[];
  /** Inflected surface actually shown in the sentence (Spanish/French tokens). */
  surface?: string;
  /** Reading for the inflected surface (Spanish/French tokens). */
  reading?: string;
}

export interface ClozeRound {
  questionKey: string;
  story: Story;
  chapter: Chapter;
  sentence: Sentence;
  blank: ClozeBlank;
}

export interface ClozeBuildOptions {
  stories: Story[];
  entries: DictionaryEntry[];
  level: number | null;
  seed: number;
  source?: ClozeSource;
  savedEntryIds?: number[] | null;
  limit?: number;
  language?: LanguageCode;
}

// ---------------------------------------------------------------------------
// Deterministic PRNG (mulberry32) + seeded shuffle
// ---------------------------------------------------------------------------

interface Rng {
  state: number;
}

export function normalizeClozeSeed(seed: unknown): number {
  if (typeof seed === 'number' && Number.isFinite(seed) && seed >= 0) {
    return Math.floor(seed) % 1_000_000_000;
  }
  if (typeof seed === 'string' && /^\d+$/.test(seed.trim())) {
    const parsed = Number(seed.trim());
    if (Number.isFinite(parsed) && parsed >= 0) return parsed % 1_000_000_000;
  }
  return 1;
}

function makeRng(seed: number): Rng {
  return { state: (seed >>> 0) || 0x9e3779b9 };
}

function nextRandom(rng: Rng): [number, Rng] {
  const state = (rng.state + 0x6d2b79f5) | 0;
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  return [value, { state }];
}

function rngInt(maxExclusive: number, rng: Rng): [number, Rng] {
  if (maxExclusive <= 1) return [0, rng];
  const [value, next] = nextRandom(rng);
  return [Math.min(maxExclusive - 1, Math.floor(value * maxExclusive)), next];
}

function seededShuffle<T>(list: T[], rng: Rng): [T[], Rng] {
  const result = [...list];
  let current = rng;
  for (let index = result.length - 1; index > 0; index -= 1) {
    const [pick, next] = rngInt(index + 1, current);
    current = next;
    if (pick !== index) {
      const tmp = result[index];
      result[index] = result[pick];
      result[pick] = tmp;
    }
  }
  return [result, current];
}

// ---------------------------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------------------------

export function parseClozeLevel(
  level: unknown,
  language: LanguageCode = 'zh',
): number | null {
  if (typeof level === 'number') {
    return parseLevel(language, level);
  }
  if (typeof level === 'string') {
    return parseLevel(language, level);
  }
  return null;
}

export function parseNonNegativeInt(value: unknown): number | null {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0) return value;
  if (typeof value === 'string' && /^\+?\d+$/.test(value.trim())) {
    const parsed = Number(value.trim());
    if (Number.isSafeInteger(parsed) && parsed >= 0 && parsed <= 999_999_999) {
      return parsed;
    }
  }
  return null;
}

function normalizeLimit(limit: unknown): number {
  if (typeof limit !== 'number' || !Number.isFinite(limit)) return DEFAULT_CLOZE_LIMIT;
  return Math.max(0, Math.min(50, Math.floor(limit)));
}

function tokenPosition(token: Token): number {
  return typeof token.position === 'number' && Number.isInteger(token.position)
    ? token.position
    : 0;
}

function tokenSurface(token: Token): string {
  return typeof token.surface === 'string' ? token.surface : '';
}

function graphemeLength(text: string): number {
  return Array.from(text).length;
}

function sameSurface(a: DictionaryEntry, b: DictionaryEntry): boolean {
  if (a.simplified === b.simplified) return true;
  if (a.traditional && b.traditional && a.traditional === b.traditional) return true;
  return false;
}

function isPublishedOfficial(story: Story): boolean {
  return story.status === 'published' && story.source !== 'custom';
}

// ---------------------------------------------------------------------------
// Option generation
// ---------------------------------------------------------------------------

function candidateScore(candidate: DictionaryEntry, correct: DictionaryEntry): number {
  let score = 0;
  if (
    typeof candidate.hskLevel === 'number' &&
    typeof correct.hskLevel === 'number' &&
    candidate.hskLevel === correct.hskLevel
  ) {
    score += 100;
  }
  if (candidate.pos && correct.pos && candidate.pos === correct.pos) score += 30;
  const lengthDelta = Math.abs(
    graphemeLength(candidate.simplified) - graphemeLength(correct.simplified),
  );
  score -= lengthDelta * 10;
  return score;
}

export interface ClozeOptionsResult {
  options: DictionaryEntry[];
  rngState: number;
}

/** Exposed for tests: builds 3–4 distinct options preferring same HSK level/POS/length. */
export function generateClozeOptions(
  correct: DictionaryEntry,
  entries: DictionaryEntry[],
  seed: number,
  desiredCount: number = CLOZE_MAX_OPTIONS,
): ClozeOptionsResult {
  const targetCount = Math.max(2, Math.min(CLOZE_MAX_OPTIONS, desiredCount));
  const rng = makeRng(seed);
  const seenSurfaces = new Set<string>([correct.simplified]);
  const pool = entries.filter((entry) => {
    if (!entry || entry.id === correct.id) return false;
    if (sameSurface(entry, correct)) return false;
    if (typeof entry.simplified !== 'string' || entry.simplified === '') return false;
    return true;
  });

  // Prefer same HSK level first; relax if there aren't enough candidates.
  const sameLevel = pool.filter(
    (entry) =>
      typeof correct.hskLevel === 'number' && entry.hskLevel === correct.hskLevel,
  );
  const orderedPool = [
    ...sameLevel.sort(
      (a, b) => candidateScore(b, correct) - candidateScore(a, correct) || a.id - b.id,
    ),
    ...pool
      .filter((entry) => !sameLevel.includes(entry))
      .sort(
        (a, b) => candidateScore(b, correct) - candidateScore(a, correct) || a.id - b.id,
      ),
  ];

  const distractors: DictionaryEntry[] = [];
  // Shuffle a shortlist near the top for variety while keeping plausibility.
  const topWindow = orderedPool.slice(0, Math.max(targetCount * 4, 12));
  const rest = orderedPool.slice(topWindow.length);
  const [shuffledTop, rngAfterShuffle] = seededShuffle(topWindow, rng);
  let currentRng = rngAfterShuffle;
  for (const entry of [...shuffledTop, ...rest]) {
    if (distractors.length >= targetCount - 1) break;
    if (seenSurfaces.has(entry.simplified)) continue;
    seenSurfaces.add(entry.simplified);
    distractors.push(entry);
  }

  const [optionOrder, finalRng] = seededShuffle([correct, ...distractors], currentRng);
  return { options: optionOrder, rngState: finalRng.state };
}

// ---------------------------------------------------------------------------
// Round building
// ---------------------------------------------------------------------------

interface SentenceContext {
  story: Story;
  chapter: Chapter;
  sentence: Sentence;
  chapterPosition: number;
}

function fetchSentenceContexts(stories: Story[], level: number | null): SentenceContext[] {
  const rows: SentenceContext[] = [];
  for (const story of stories ?? []) {
    if (!isPublishedOfficial(story)) continue;
    if (level !== null && story.hskLevel !== level) continue;
    for (const chapter of story.chapters ?? []) {
      for (const sentence of chapter.sentences ?? []) {
        if (!sentence || typeof sentence.zhText !== 'string' || sentence.zhText === '') {
          continue;
        }
        rows.push({
          story,
          chapter,
          sentence,
          chapterPosition: chapter.position ?? 0,
        });
      }
    }
  }
  rows.sort((a, b) => {
    const al =
      typeof a.story.hskLevel === 'number' ? a.story.hskLevel : Number.POSITIVE_INFINITY;
    const bl =
      typeof b.story.hskLevel === 'number' ? b.story.hskLevel : Number.POSITIVE_INFINITY;
    if (al !== bl) return al - bl;
    if (a.story.id !== b.story.id) return a.story.id - b.story.id;
    if (a.chapterPosition !== b.chapterPosition) {
      return a.chapterPosition - b.chapterPosition;
    }
    const ap = a.sentence.position ?? 0;
    const bp = b.sentence.position ?? 0;
    if (ap !== bp) return ap - bp;
    return a.sentence.id - b.sentence.id;
  });
  return rows;
}

interface TokenCandidate {
  token: Token;
  entry: DictionaryEntry;
}

function sentenceCandidates(
  sentence: Sentence,
  entriesById: Map<number, DictionaryEntry>,
  entriesByForm: Map<string, DictionaryEntry>,
  savedIds: Set<number> | null,
  language: LanguageCode = 'zh',
): TokenCandidate[] {
  const sortedTokens = [...(sentence.tokens ?? [])].sort(
    (a, b) => tokenPosition(a) - tokenPosition(b),
  );
  const candidates: TokenCandidate[] = [];
  const seen = new Set<number>();
  for (const token of sortedTokens) {
    let entry: DictionaryEntry | undefined = token.dictionaryEntry ?? undefined;
    if (!entry && typeof token.dictionaryEntryId === 'number') {
      entry = entriesById.get(token.dictionaryEntryId);
    }
    // Spanish/French fallback for un-inflated tokens without a
    // dictionaryEntryId: resolve the normalized surface against headwords.
    if (!entry && (language === 'es' || language === 'fr')) {
      const surface = tokenSurface(token);
      if (surface !== '') entry = entriesByForm.get(normalizeLatinForm(surface));
    }
    if (!entry) continue;
    if (typeof entry.simplified !== 'string' || entry.simplified === '') continue;
    // Keep blanks aligned with dictionary surfaces (skip fused tokenizations
    // such as 你好 -> 你 where the display word would not match the token).
    // Russian tokens may be inflected: compare normalized surface/headword.
    // Spanish/French tokens carry an inflected surface ("Soy", "habite") plus
    // a `dictionaryEntryId` pointing at the lemma entry ("ser", "habiter");
    // the tokenizer only assigns that id when the surface resolves to the
    // entry, so the id match is authoritative. Normalized surface comparison
    // (trim, lowercase, NFC, accents preserved) is a fallback for un-inflated
    // tokens.
    const surface = tokenSurface(token);
    const matches =
      language === 'ru'
        ? surface.trim().toLowerCase() === entry.simplified.trim().toLowerCase() ||
          normalizeRussianForm(surface) === normalizeRussianForm(entry.simplified)
        : language === 'es' || language === 'fr'
          ? (typeof token.dictionaryEntryId === 'number' &&
              token.dictionaryEntryId === entry.id) ||
            (token.dictionaryEntry != null && token.dictionaryEntry.id === entry.id) ||
            (surface !== '' &&
              normalizeLatinForm(surface) === normalizeLatinForm(entry.simplified))
          : surface === entry.simplified;
    if (!matches) continue;
    if (savedIds && !savedIds.has(entry.id)) continue;
    if (seen.has(entry.id)) continue;
    seen.add(entry.id);
    candidates.push({ token, entry });
  }
  return candidates;
}

function normalizeRussianForm(value: string): string {
  return value.trim().toLowerCase().replace(/ё/g, 'е');
}

/** Mirrors the Spanish/French tokenizer `normalize_form/1`: trim, lowercase, NFC; accents stay distinct. */
function normalizeLatinForm(value: string): string {
  return value.trim().toLowerCase().normalize('NFC');
}

function numericField(token: Token, camel: 'charStart' | 'charEnd'): number | null {
  const record = token as unknown as Record<string, unknown>;
  const camelValue = record[camel];
  if (typeof camelValue === 'number' && Number.isInteger(camelValue)) return camelValue;
  const snake = camel === 'charStart' ? 'char_start' : 'char_end';
  const snakeValue = record[snake];
  return typeof snakeValue === 'number' && Number.isInteger(snakeValue) ? snakeValue : null;
}

/**
 * Builds deterministic cloze rounds from published official stories.
 *
 * When `source` is `my`, only tokens whose dictionary entry is in
 * `savedEntryIds` are eligible as blanks. Distractors always come from the
 * full dictionary so there are enough plausible options.
 */
export function buildClozeRounds(opts: ClozeBuildOptions): ClozeRound[] {
  const limit = normalizeLimit(opts.limit);
  if (limit === 0) return [];
  const language = opts.language ?? 'zh';
  const entries = Array.isArray(opts.entries) ? opts.entries : [];
  const entriesById = new Map<number, DictionaryEntry>();
  const entriesByForm = new Map<string, DictionaryEntry>();
  for (const entry of entries) {
    if (entry && typeof entry.id === 'number' && !entriesById.has(entry.id)) {
      entriesById.set(entry.id, entry);
    }
    if (
      entry &&
      typeof entry.simplified === 'string' &&
      entry.simplified !== '' &&
      !entriesByForm.has(normalizeLatinForm(entry.simplified))
    ) {
      entriesByForm.set(normalizeLatinForm(entry.simplified), entry);
    }
  }
  const source = opts.source ?? 'stories';
  const savedIds =
    source === 'my'
      ? new Set(
          (opts.savedEntryIds ?? []).filter(
            (id): id is number => typeof id === 'number' && Number.isInteger(id),
          ),
        )
      : null;
  if (source === 'my' && (savedIds === null || savedIds.size === 0)) return [];

  const contexts = fetchSentenceContexts(opts.stories ?? [], opts.level ?? null);
  const seed = normalizeClozeSeed(opts.seed);
  let rng = makeRng(seed);
  let shuffledContexts: SentenceContext[];
  [shuffledContexts, rng] = seededShuffle(contexts, rng);

  const rounds: ClozeRound[] = [];
  const usedQuestions = new Set<string>();
  for (const context of shuffledContexts) {
    if (rounds.length >= limit) break;
    const candidates = sentenceCandidates(
      context.sentence,
      entriesById,
      entriesByForm,
      savedIds,
      language,
    );
    if (candidates.length === 0) continue;
    let shuffledCandidates: TokenCandidate[];
    [shuffledCandidates, rng] = seededShuffle(candidates, rng);
    const candidate = shuffledCandidates[0];
    const desiredCount = entries.length >= 4 ? CLOZE_MAX_OPTIONS : entries.length >= 3 ? 3 : 2;
    const { options, rngState } = generateClozeOptions(
      candidate.entry,
      entries,
      rng.state ^ (candidate.entry.id * 2654435761),
      desiredCount,
    );
    rng = { state: rngState };
    if (options.length < 2) continue;
    const position = tokenPosition(candidate.token);
    const questionKey = `${context.sentence.id}-${position}:${candidate.entry.id}`;
    if (usedQuestions.has(questionKey)) continue;
    usedQuestions.add(questionKey);
    const surfaceText = tokenSurface(candidate.token);
    const tokenReading =
      typeof candidate.token.pinyin === 'string' && candidate.token.pinyin !== ''
        ? candidate.token.pinyin
        : undefined;
    rounds.push({
      questionKey,
      story: context.story,
      chapter: context.chapter,
      sentence: context.sentence,
      blank: {
        index: 0,
        tokenPosition: position,
        charStart: numericField(candidate.token, 'charStart'),
        charEnd: numericField(candidate.token, 'charEnd'),
        entry: candidate.entry,
        options,
        ...((language === 'es' || language === 'fr') && surfaceText !== ''
          ? { surface: surfaceText }
          : {}),
        ...((language === 'es' || language === 'fr') && tokenReading
          ? { reading: tokenReading }
          : {}),
      },
    });
  }
  return rounds;
}

// ---------------------------------------------------------------------------
// Session helpers
// ---------------------------------------------------------------------------

export function clozeQuestionNumber(answeredCount: number, answered: boolean): number {
  return answered ? Math.max(answeredCount, 1) : answeredCount + 1;
}

export function clozeProgressPercent(answeredCount: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(100, Math.max(0, Math.trunc((answeredCount * 100) / total)));
}

export function clozeIsLast(q: number, total: number): boolean {
  return Number.isInteger(q) && total > 0 && q === total - 1;
}

export function parseClozeAnswer(value: unknown): number | null {
  if (typeof value === 'number' && Number.isInteger(value) && value > 0) return value;
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    const parsed = Number(value.trim());
    if (Number.isSafeInteger(parsed) && parsed > 0) return parsed;
  }
  return null;
}

export function parseClozeAnswers(value: unknown): Array<number | null> {
  if (typeof value !== 'string' || value === '') return [];
  return value.split(',').map((part) => parseClozeAnswer(part));
}

export function encodeClozeAnswers(answers: Array<number | null> | null | undefined): string | null {
  const list = answers ?? [];
  let last = -1;
  for (let i = 0; i < list.length; i += 1) {
    if (typeof list[i] === 'number' && Number.isInteger(list[i])) last = i;
  }
  if (last < 0) return null;
  return list
    .slice(0, last + 1)
    .map((value) => (typeof value === 'number' && Number.isInteger(value) ? String(value) : ''))
    .join(',');
}

function validAnswerForRound(round: ClozeRound | undefined, answer: unknown): number | null {
  if (!round) return null;
  const parsed = parseClozeAnswer(answer);
  if (parsed === null) return null;
  return round.blank.options.some((option) => option.id === parsed) ? parsed : null;
}

export interface ClozeSessionEvaluation {
  answers: Array<number | null>;
  currentAnswer: number | null;
  answered: boolean;
  correct: boolean;
  answeredCount: number;
  correctCount: number;
  score: number;
}

/** Scores/reconstructs session state from deterministic rounds + URL answers. */
export function evaluateClozeSession(
  rounds: ClozeRound[],
  answersParam: unknown,
  questionIndex: number,
): ClozeSessionEvaluation {
  const parsed = parseClozeAnswers(answersParam);
  const answers: Array<number | null> = [];
  let answeredCount = 0;
  let correctCount = 0;
  for (let i = 0; i < rounds.length; i += 1) {
    const round = rounds[i];
    const answer = validAnswerForRound(round, parsed[i]);
    answers.push(answer);
    if (answer !== null) {
      answeredCount += 1;
      if (answer === round.blank.entry.id) correctCount += 1;
    }
  }
  const currentRound = rounds[questionIndex];
  const currentAnswer = currentRound ? answers[questionIndex] ?? null : null;
  const answered = currentRound !== undefined && currentAnswer !== null;
  const correct = answered && currentAnswer === currentRound.blank.entry.id;
  const score = rounds.length === 0 ? 0 : Math.round((correctCount / rounds.length) * 100);
  return {
    answers,
    currentAnswer,
    answered,
    correct,
    answeredCount,
    correctCount,
    score,
  };
}

export interface ClozeSummary {
  total: number;
  answered: number;
  correct: number;
  score: number;
  percent: number;
  missed: DictionaryEntry[];
}

export function summarizeCloze(
  rounds: ClozeRound[],
  answersParam: unknown,
): ClozeSummary {
  const parsed = parseClozeAnswers(answersParam);
  let answered = 0;
  let correct = 0;
  const missed: DictionaryEntry[] = [];
  for (let i = 0; i < rounds.length; i += 1) {
    const round = rounds[i];
    const answer = validAnswerForRound(round, parsed[i]);
    if (answer === null) continue;
    answered += 1;
    if (answer === round.blank.entry.id) {
      correct += 1;
    } else {
      missed.push(round.blank.entry);
    }
  }
  const percent = rounds.length === 0 ? 0 : Math.round((correct / rounds.length) * 100);
  return {
    total: rounds.length,
    answered,
    correct,
    score: correct,
    percent,
    missed,
  };
}

// ---------------------------------------------------------------------------
// URL params
// ---------------------------------------------------------------------------

export type ParsedClozeParams =
  | { kind: 'setup' }
  | {
      kind: 'session';
      level: number;
      seed: number;
      q: number;
      source: ClozeSource;
      answers: Array<number | null>;
    };

export function parseClozeParams(
  params: Record<string, unknown> | URLSearchParams | null | undefined,
  language: LanguageCode = 'zh',
): ParsedClozeParams {
  if (!params) return { kind: 'setup' };
  const get = (key: string): unknown => {
    if (typeof (params as URLSearchParams).get === 'function') {
      return (params as URLSearchParams).get(key) ?? undefined;
    }
    return (params as Record<string, unknown>)[key];
  };
  const level = parseClozeLevel(get('level'), language);
  const seed = parseNonNegativeInt(get('seed'));
  if (level === null || seed === null) return { kind: 'setup' };
  const source: ClozeSource = get('source') === 'my' ? 'my' : 'stories';
  const q = parseNonNegativeInt(get('q')) ?? 0;
  const answers = parseClozeAnswers(get('answers'));
  return { kind: 'session', level, seed, q, source, answers };
}

export interface BuildClozeParamsInput {
  level: number;
  seed: number;
  q: number;
  answers?: Array<number | null> | null;
  source?: ClozeSource;
}

export function buildClozeSessionParams(input: BuildClozeParamsInput): Record<string, string> {
  const params: Record<string, string> = {
    level: String(input.level),
    seed: String(input.seed),
    q: String(Math.max(0, Math.floor(input.q))),
  };
  const encodedAnswers = encodeClozeAnswers(input.answers);
  if (encodedAnswers) params.answers = encodedAnswers;
  if (input.source === 'my') params.source = 'my';
  return params;
}

export function clozeSourceLabel(source: ClozeSource): string {
  return source === 'my' ? 'My words' : 'Stories';
}
