/**
 * Deterministic daily mixed challenge.
 *
 * Purely local: the day's question plan is seeded by the device-local calendar
 * date + user id, and completion is stored in IndexedDB under a dedicated kv
 * key scoped by user + date. No network dependency.
 */
import { localDateKey } from './activity';
import type { DictionaryEntry, Story } from './types';
import { buildClozeRounds, type ClozeRound } from './cloze';
import { kvGet, kvSet } from './db';
import { languageConfig, type LanguageCode } from './languages';

export type DailyQuestionType = 'cloze' | 'meaning' | 'tone' | 'listening';

export const DAILY_QUESTION_TYPES: readonly DailyQuestionType[] = [
  'cloze',
  'meaning',
  'tone',
  'listening',
];

export const DAILY_CHALLENGE_KEY = 'bf:daily-challenge-v1';
export const DAILY_CHALLENGE_VERSION = 1;

export function dailyChallengeKey(language: LanguageCode = 'zh'): string {
  const lang = languageConfig(language).code;
  return lang === 'zh' ? DAILY_CHALLENGE_KEY : `${DAILY_CHALLENGE_KEY}:${lang}`;
}

export interface DailyOption {
  id: string;
  label: string;
  sublabel?: string;
}

export interface DailyQuestion {
  key: string;
  type: DailyQuestionType;
  prompt: string;
  entryId: number | null;
  entry?: DictionaryEntry | null;
  cloze?: ClozeRound;
  audioKey?: string | null;
  options: DailyOption[];
  correctOptionId: string;
}

export interface DailyChallenge {
  dateKey: string;
  userId: number;
  seed: number;
  questions: DailyQuestion[];
  questionKeys: string[];
}

export interface WordProgressLike {
  dictionaryEntryId: number;
  status?: string;
  dueAt?: Date | string | null;
}

export interface TodayChallengeOptions {
  date?: Date;
  timeZone?: string;
  userId: number | string;
  dictionary: DictionaryEntry[];
  stories: Story[];
  wordProgress?: Record<string, WordProgressLike> | WordProgressLike[] | null;
  now?: Date;
  language?: LanguageCode;
}

// ---------------------------------------------------------------------------
// Deterministic PRNG
// ---------------------------------------------------------------------------

export function dailySeed(
  dateKey: string,
  userId: number | string,
  language: LanguageCode = 'zh',
): number {
  const lang = languageConfig(language).code;
  const input = lang === 'zh' ? `${dateKey}:${userId}` : `${dateKey}:${userId}:${lang}`;
  let hash = 2166136261;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

interface Rng {
  state: number;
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
// Helpers
// ---------------------------------------------------------------------------

function graphemeLength(text: string): number {
  return Array.from(text).length;
}

export function formatDailyDefinition(entry: DictionaryEntry): string {
  const defs = Array.isArray(entry.definitions)
    ? entry.definitions.filter((item): item is string => typeof item === 'string' && item.trim() !== '')
    : [];
  if (defs.length === 0) return `${entry.simplified}`;
  return defs.slice(0, 2).join(' · ');
}

function pinyinBase(pinyin: string): string {
  return pinyin
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, '')
    .toLowerCase();
}

function isDueProgress(progress: WordProgressLike, now: Date): boolean {
  if (progress.status === 'needs_practice' || progress.status === 'learning') return true;
  if (progress.dueAt === null || progress.dueAt === undefined) return false;
  const due = progress.dueAt instanceof Date ? progress.dueAt : new Date(progress.dueAt);
  return !Number.isNaN(due.getTime()) && due.getTime() <= now.getTime();
}

function progressList(
  wordProgress: TodayChallengeOptions['wordProgress'],
): WordProgressLike[] {
  if (!wordProgress) return [];
  const values = Array.isArray(wordProgress)
    ? wordProgress
    : Object.values(wordProgress);
  return values.filter(
    (item): item is WordProgressLike =>
      !!item && typeof item.dictionaryEntryId === 'number' && Number.isInteger(item.dictionaryEntryId),
  );
}

function uniqueEntries(entries: DictionaryEntry[]): DictionaryEntry[] {
  const seen = new Set<number>();
  const result: DictionaryEntry[] = [];
  for (const entry of entries) {
    if (!entry || typeof entry.id !== 'number' || seen.has(entry.id)) continue;
    if (typeof entry.simplified !== 'string' || entry.simplified === '') continue;
    seen.add(entry.id);
    result.push(entry);
  }
  return result;
}

function definitionLabel(entry: DictionaryEntry): string {
  return formatDailyDefinition(entry);
}

function optionLabelFor(type: DailyQuestionType, entry: DictionaryEntry): string {
  if (type === 'meaning') return definitionLabel(entry);
  if (type === 'tone') return entry.pinyin;
  return entry.simplified;
}

interface OptionPickOptions {
  type: DailyQuestionType;
  correct: DictionaryEntry;
  pool: DictionaryEntry[];
  rng: Rng;
}

function buildOptions({
  type,
  correct,
  pool,
  rng,
}: OptionPickOptions): { options: DailyOption[]; rng: Rng } | null {
  const correctLabel = optionLabelFor(type, correct);
  if (!correctLabel) return null;
  let currentRng = rng;
  const seenLabels = new Set<string>([correctLabel]);
  const correctBase = type === 'tone' ? pinyinBase(correct.pinyin) : '';
  const preferred: DictionaryEntry[] = [];
  const sameLevel: DictionaryEntry[] = [];
  const rest: DictionaryEntry[] = [];
  for (const entry of pool) {
    if (!entry || entry.id === correct.id) continue;
    const label = optionLabelFor(type, entry);
    if (!label || seenLabels.has(label)) continue;
    let target = rest;
    if (type === 'tone' && correctBase !== '' && pinyinBase(entry.pinyin) === correctBase) {
      target = preferred;
    } else if (
      typeof correct.hskLevel === 'number' &&
      entry.hskLevel === correct.hskLevel
    ) {
      target = sameLevel;
    }
    target.push(entry);
  }
  for (const bucket of [preferred, sameLevel, rest]) {
    if (bucket.length === 0) continue;
    let shuffled: DictionaryEntry[];
    [shuffled, currentRng] = seededShuffle(
      bucket.sort((a, b) => a.id - b.id),
      currentRng,
    );
    bucket.splice(0, bucket.length, ...shuffled);
  }
  const ordered = [...preferred, ...sameLevel, ...rest];
  const distractors: DictionaryEntry[] = [];
  for (const entry of ordered) {
    if (distractors.length >= 3) break;
    const label = optionLabelFor(type, entry);
    if (!label || seenLabels.has(label)) continue;
    seenLabels.add(label);
    distractors.push(entry);
  }
  if (distractors.length < 1) return null;
  const chosen = [correct, ...distractors];
  let shuffledChosen: DictionaryEntry[];
  [shuffledChosen, currentRng] = seededShuffle(chosen, currentRng);
  return {
    options: shuffledChosen.map((entry) => ({
      id: String(entry.id),
      label: optionLabelFor(type, entry),
      sublabel: entry.pinyin,
    })),
    rng: currentRng,
  };
}

// ---------------------------------------------------------------------------
// Challenge generation
// ---------------------------------------------------------------------------

function clozeQuestionFromRound(round: ClozeRound): DailyQuestion {
  const surface = round.blank.surface;
  const reading = round.blank.reading;
  return {
    key: `cloze:${round.questionKey}`,
    type: 'cloze',
    prompt: 'Choose the word that fits the sentence.',
    entryId: round.blank.entry.id,
    entry: round.blank.entry,
    cloze: round,
    options: round.blank.options.map((option) => {
      const isCorrect = option.id === round.blank.entry.id;
      return {
        id: String(option.id),
        label: isCorrect && surface ? surface : option.simplified,
        sublabel: isCorrect && reading ? reading : option.pinyin,
      };
    }),
    correctOptionId: String(round.blank.entry.id),
  };
}

/**
 * Builds the deterministic mixed challenge for a local calendar day + user.
 * The same (dateKey, userId, dictionary, stories, wordProgress) inputs always
 * produce the same questions and order.
 */
export function todayChallenge(opts: TodayChallengeOptions): DailyChallenge {
  const now = opts.now ?? opts.date ?? new Date();
  const dateKey = localDateKey(opts.date ?? now, opts.timeZone);
  const rawUserId = Number(opts.userId);
  const userId = Number.isFinite(rawUserId) ? rawUserId : 0;
  const language = opts.language ?? 'zh';
  const seed = dailySeed(dateKey, rawUserId, language);
  let rng = makeRng(seed);

  const entries = uniqueEntries(opts.dictionary ?? []);
  const byId = new Map<number, DictionaryEntry>();
  for (const entry of entries) byId.set(entry.id, entry);

  const total = 8 + (seed % 3);
  const questions: DailyQuestion[] = [];

  // Saved / due vocabulary pools.
  const saves = progressList(opts.wordProgress);
  const dueIds = new Set<number>();
  const savedIds = new Set<number>();
  for (const item of saves) {
    if (!byId.has(item.dictionaryEntryId)) continue;
    savedIds.add(item.dictionaryEntryId);
    if (isDueProgress(item, now)) dueIds.add(item.dictionaryEntryId);
  }
  const dueEntries = entries.filter((entry) => dueIds.has(entry.id));
  const savedEntries = entries.filter(
    (entry) => savedIds.has(entry.id) && !dueIds.has(entry.id),
  );
  const fallbackEntries = entries
    .filter(
      (entry) =>
        !dueIds.has(entry.id) &&
        !savedIds.has(entry.id) &&
        typeof entry.hskLevel === 'number' &&
        entry.hskLevel <= 2,
    )
    .sort(
      (a, b) =>
        (a.frequencyRank ?? Number.MAX_SAFE_INTEGER) -
          (b.frequencyRank ?? Number.MAX_SAFE_INTEGER) || a.id - b.id,
    );
  const remainingFallback = entries.filter(
    (entry) => !dueIds.has(entry.id) && !savedIds.has(entry.id) && !fallbackEntries.includes(entry),
  );
  let dueShuffled: DictionaryEntry[];
  let savedShuffled: DictionaryEntry[];
  let fallbackShuffled: DictionaryEntry[];
  [dueShuffled, rng] = seededShuffle(dueEntries, rng);
  [savedShuffled, rng] = seededShuffle(savedEntries, rng);
  [fallbackShuffled, rng] = seededShuffle([...fallbackEntries, ...remainingFallback], rng);
  const vocabPool = uniqueEntries([
    ...dueShuffled,
    ...savedShuffled,
    ...fallbackShuffled,
  ]);

  // Cloze pool from published official stories (prefer my saved words when the
  // saved words actually appear in story sentences, otherwise use stories).
  let clozeRounds: ClozeRound[] = [];
  if (savedIds.size > 0) {
    clozeRounds = buildClozeRounds({
      stories: opts.stories ?? [],
      entries,
      level: null,
      seed: seed ^ 0x51ed270b,
      source: 'my',
      savedEntryIds: Array.from(savedIds),
      limit: total,
      language,
    });
  }
  if (clozeRounds.length < 2) {
    clozeRounds = buildClozeRounds({
      stories: opts.stories ?? [],
      entries,
      level: null,
      seed: seed ^ 0x51ed270b,
      source: 'stories',
      limit: total,
      language,
    });
  }
  let clozeCursor = 0;

  // Balanced type sequence, shuffled deterministically. Non-Chinese
  // languages use a cloze + meaning mix only (no tone/listening questions).
  const typePool: readonly DailyQuestionType[] =
    languageConfig(language).code === 'zh' ? DAILY_QUESTION_TYPES : ['cloze', 'meaning'];
  const typeSequence: DailyQuestionType[] = [];
  for (let index = 0; index < total; index += 1) {
    typeSequence.push(typePool[index % typePool.length]);
  }
  let shuffledTypes: DailyQuestionType[];
  [shuffledTypes, rng] = seededShuffle(typeSequence, rng);

  const usedEntryIds = new Set<number>();
  const usedQuestionKeys = new Set<string>();

  const takeEntry = (type: DailyQuestionType): DictionaryEntry | null => {
    const source =
      type === 'listening'
        ? vocabPool.filter((entry) => typeof entry.audioKey === 'string' && entry.audioKey.trim() !== '')
        : vocabPool;
    for (const entry of source) {
      if (usedEntryIds.has(entry.id)) continue;
      if (type !== 'cloze') return entry;
    }
    // All unique entries used: allow reuse for non-listening types.
    if (type !== 'listening') {
      for (const entry of vocabPool) return entry;
    }
    return null;
  };

  for (const wantedType of shuffledTypes) {
    if (questions.length >= total) break;
    let type = wantedType;
    if (type === 'cloze' && clozeCursor >= clozeRounds.length) {
      type = 'meaning';
    }
    if (type === 'cloze') {
      while (clozeCursor < clozeRounds.length) {
        const round = clozeRounds[clozeCursor];
        clozeCursor += 1;
        const question = clozeQuestionFromRound(round);
        if (usedQuestionKeys.has(question.key)) continue;
        usedQuestionKeys.add(question.key);
        usedEntryIds.add(round.blank.entry.id);
        questions.push(question);
        break;
      }
      continue;
    }
    if (type === 'listening' && !vocabPool.some((entry) => typeof entry.audioKey === 'string' && entry.audioKey.trim() !== '')) {
      type = 'meaning';
    }
    const target = takeEntry(type);
    if (!target) {
      // Fall back to a meaning question from any unused entry.
      const fallbackTarget = vocabPool.find((entry) => !usedEntryIds.has(entry.id)) ?? vocabPool[0];
      if (!fallbackTarget) continue;
      const fallbackOptions = buildOptions({
        type: 'meaning',
        correct: fallbackTarget,
        pool: vocabPool,
        rng,
      });
      if (!fallbackOptions) continue;
      rng = fallbackOptions.rng;
      usedEntryIds.add(fallbackTarget.id);
      questions.push({
        key: `meaning:${fallbackTarget.id}`,
        type: 'meaning',
        prompt: 'What does this word mean?',
        entryId: fallbackTarget.id,
        entry: fallbackTarget,
        options: fallbackOptions.options,
        correctOptionId: String(fallbackTarget.id),
      });
      continue;
    }
    const picked = buildOptions({ type, correct: target, pool: vocabPool, rng });
    if (!picked) {
      if (type !== 'meaning') {
        const retry = buildOptions({ type: 'meaning', correct: target, pool: vocabPool, rng });
        if (retry) {
          rng = retry.rng;
          usedEntryIds.add(target.id);
          const key = `meaning:${target.id}`;
          if (!usedQuestionKeys.has(key)) {
            usedQuestionKeys.add(key);
            questions.push({
              key,
              type: 'meaning',
              prompt: 'What does this word mean?',
              entryId: target.id,
              entry: target,
              options: retry.options,
              correctOptionId: String(target.id),
            });
          }
          continue;
        }
      }
      continue;
    }
    rng = picked.rng;
    usedEntryIds.add(target.id);
    const key = `${type}:${target.id}`;
    if (usedQuestionKeys.has(key)) continue;
    usedQuestionKeys.add(key);
    const prompt =
      type === 'meaning'
        ? 'What does this word mean?'
        : type === 'tone'
          ? 'Which pinyin matches this word?'
          : 'Listen and choose the word you hear.';
    questions.push({
      key,
      type,
      prompt,
      entryId: target.id,
      entry: target,
      audioKey: type === 'listening' ? target.audioKey ?? null : null,
      options: picked.options,
      correctOptionId: String(target.id),
    });
  }

  const questionKeys = questions.map((question) => question.key);
  return { dateKey, userId, seed, questions, questionKeys };
}

/** Convenience wrapper that uses the current device-local date. */
export function todayChallengeForUser(
  opts: Omit<TodayChallengeOptions, 'date'> & { date?: Date },
): DailyChallenge {
  return todayChallenge(opts);
}

// ---------------------------------------------------------------------------
// Local completion persistence
// ---------------------------------------------------------------------------

export interface DailyChallengeRecord {
  completed: boolean;
  /** Percent score 0–100 for the best/first completed run. */
  score: number;
  correct: number;
  answeredCount: number;
  questionKeys: string[];
  completedAt: string | null;
}

export interface DailyChallengeStore {
  version: 1;
  records: Record<string, DailyChallengeRecord>;
}

export function emptyDailyChallengeStore(): DailyChallengeStore {
  return { version: DAILY_CHALLENGE_VERSION, records: {} };
}

export function dailyRecordKey(
  userId: number | string,
  dateKey: string,
  language: LanguageCode = 'zh',
): string {
  const lang = languageConfig(language).code;
  return lang === 'zh' ? `${userId}:${dateKey}` : `${userId}:${dateKey}:${lang}`;
}

function clampScore(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function normalizeRecord(raw: unknown): DailyChallengeRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as Record<string, unknown>;
  if (typeof source.completed !== 'boolean') return null;
  const questionKeys = Array.isArray(source.questionKeys)
    ? source.questionKeys.filter((key): key is string => typeof key === 'string')
    : [];
  const answeredCount =
    typeof source.answeredCount === 'number' && Number.isFinite(source.answeredCount)
      ? Math.max(0, Math.floor(source.answeredCount))
      : 0;
  const correct =
    typeof source.correct === 'number' && Number.isFinite(source.correct)
      ? Math.max(0, Math.floor(source.correct))
      : 0;
  return {
    completed: source.completed,
    score: clampScore(source.score),
    correct,
    answeredCount,
    questionKeys,
    completedAt: typeof source.completedAt === 'string' ? source.completedAt : null,
  };
}

export function normalizeDailyChallengeStore(raw: unknown): DailyChallengeStore {
  if (!raw || typeof raw !== 'object') return emptyDailyChallengeStore();
  const source = raw as Record<string, unknown>;
  const rawRecords =
    source.records && typeof source.records === 'object'
      ? (source.records as Record<string, unknown>)
      : {};
  const records: Record<string, DailyChallengeRecord> = {};
  for (const [key, value] of Object.entries(rawRecords)) {
    const record = normalizeRecord(value);
    if (record) records[key] = record;
  }
  return { version: DAILY_CHALLENGE_VERSION, records };
}

export function getDailyRecord(
  store: DailyChallengeStore,
  userId: number | string,
  dateKey: string,
  language: LanguageCode = 'zh',
): DailyChallengeRecord | null {
  return store.records[dailyRecordKey(userId, dateKey, language)] ?? null;
}

export interface CompletionInput {
  userId: number | string;
  dateKey: string;
  score: number;
  correct: number;
  answeredCount: number;
  questionKeys: string[];
  completedAt?: string | null;
  language?: LanguageCode;
}

export interface CompletionResult {
  store: DailyChallengeStore;
  newlyCompleted: boolean;
  record: DailyChallengeRecord;
}

/**
 * Marks the day complete. Duplicate completions for the same user + date are
 * ignored (so replaying for practice cannot farm streak/goals), returning the
 * existing record with `newlyCompleted: false`.
 */
export function applyDailyCompletion(
  store: DailyChallengeStore,
  input: CompletionInput,
): CompletionResult {
  const key = dailyRecordKey(input.userId, input.dateKey, input.language ?? 'zh');
  const existing = store.records[key];
  if (existing?.completed) {
    return { store, newlyCompleted: false, record: existing };
  }
  const record: DailyChallengeRecord = {
    completed: true,
    score: clampScore(input.score),
    correct: Math.max(0, Math.floor(input.correct)),
    answeredCount: Math.max(0, Math.floor(input.answeredCount)),
    questionKeys: [...input.questionKeys],
    completedAt: input.completedAt ?? new Date().toISOString(),
  };
  return {
    store: { ...store, records: { ...store.records, [key]: record } },
    newlyCompleted: true,
    record,
  };
}

export function isDailyChallengeComplete(
  store: DailyChallengeStore,
  userId: number | string,
  dateKey: string,
  language: LanguageCode = 'zh',
): boolean {
  return getDailyRecord(store, userId, dateKey, language)?.completed === true;
}

/** Completion counts toward a day's streak when every question was answered. */
export function dailyChallengeEligibleForStreak(
  store: DailyChallengeStore,
  userId: number | string,
  dateKey: string,
  language: LanguageCode = 'zh',
): boolean {
  const record = getDailyRecord(store, userId, dateKey, language);
  if (!record || !record.completed) return false;
  if (record.questionKeys.length === 0) return record.answeredCount > 0;
  return record.answeredCount >= record.questionKeys.length;
}

export async function loadDailyProgress(
  language: LanguageCode = 'zh',
): Promise<DailyChallengeStore> {
  try {
    const raw = await kvGet<unknown>(dailyChallengeKey(language));
    return normalizeDailyChallengeStore(raw);
  } catch {
    return emptyDailyChallengeStore();
  }
}

export async function saveDailyProgress(
  store: DailyChallengeStore,
  language: LanguageCode = 'zh',
): Promise<void> {
  await kvSet(dailyChallengeKey(language), store);
}

// ---------------------------------------------------------------------------
// URL/session helpers
// ---------------------------------------------------------------------------

export function parseDailyAnswer(value: unknown): number | null {
  if (typeof value === 'number' && Number.isInteger(value) && value > 0) return value;
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    const parsed = Number(value.trim());
    if (Number.isSafeInteger(parsed) && parsed > 0) return parsed;
  }
  return null;
}

export function parseDailyAnswers(value: unknown): Array<number | null> {
  if (typeof value !== 'string' || value === '') return [];
  return value.split(',').map((part) => parseDailyAnswer(part));
}

export function encodeDailyAnswers(
  answers: Array<number | null> | null | undefined,
): string | null {
  const list = answers ?? [];
  let last = -1;
  for (let index = 0; index < list.length; index += 1) {
    if (typeof list[index] === 'number' && Number.isInteger(list[index])) last = index;
  }
  if (last < 0) return null;
  return list
    .slice(0, last + 1)
    .map((value) =>
      typeof value === 'number' && Number.isInteger(value) ? String(value) : '',
    )
    .join(',');
}

export function parseDailyQuestionIndex(value: unknown): number {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0) return value;
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    const parsed = Number(value.trim());
    if (Number.isSafeInteger(parsed) && parsed >= 0) return parsed;
  }
  return 0;
}

function validAnswerForQuestion(question: DailyQuestion | undefined, answer: unknown): number | null {
  if (!question) return null;
  const parsed = parseDailyAnswer(answer);
  if (parsed === null) return null;
  return question.options.some((option) => option.id === String(parsed)) ? parsed : null;
}

export interface DailySessionEvaluation {
  answers: Array<number | null>;
  currentAnswer: number | null;
  answered: boolean;
  correct: boolean;
  answeredCount: number;
  correctCount: number;
  remaining: number;
  score: number;
}

/**
 * Keeps an in-progress URL question index canonical. A request at or past the
 * end only completes when every answer is valid; otherwise it recovers to the
 * first unanswered question so the screen never dead-ends on a null question.
 */
export function canonicalDailyQuestionIndex(
  challenge: DailyChallenge,
  answersParam: unknown,
  requestedIndex: number,
): number {
  const total = challenge.questions.length;
  if (total === 0) return 0;
  const requested =
    Number.isInteger(requestedIndex) && requestedIndex >= 0 ? requestedIndex : 0;
  if (requested < total) return requested;
  const evaluation = evaluateDailySession(challenge, answersParam, 0);
  if (evaluation.answeredCount >= total) return total;
  const firstUnanswered = evaluation.answers.findIndex((answer) => answer === null);
  return firstUnanswered >= 0 ? firstUnanswered : 0;
}

export function evaluateDailySession(
  challenge: DailyChallenge,
  answersParam: unknown,
  questionIndex: number,
): DailySessionEvaluation {
  const parsed = parseDailyAnswers(answersParam);
  const answers: Array<number | null> = [];
  let answeredCount = 0;
  let correctCount = 0;
  for (let index = 0; index < challenge.questions.length; index += 1) {
    const question = challenge.questions[index];
    const answer = validAnswerForQuestion(question, parsed[index]);
    answers.push(answer);
    if (answer !== null) {
      answeredCount += 1;
      if (String(answer) === question.correctOptionId) correctCount += 1;
    }
  }
  const currentQuestion = challenge.questions[questionIndex];
  const currentAnswer = currentQuestion ? answers[questionIndex] ?? null : null;
  const answered = currentQuestion !== undefined && currentAnswer !== null;
  const correct =
    answered && currentQuestion !== undefined
      ? String(currentAnswer) === currentQuestion.correctOptionId
      : false;
  const total = challenge.questions.length;
  const score = total === 0 ? 0 : Math.round((correctCount / total) * 100);
  return {
    answers,
    currentAnswer,
    answered,
    correct,
    answeredCount,
    correctCount,
    remaining: Math.max(0, total - answeredCount),
    score,
  };
}
