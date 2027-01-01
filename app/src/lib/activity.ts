/**
 * Local-only learning activity log + pure analytics helpers.
 *
 * Events never leave the device and contain no free-form user text or audio.
 * Every day key is derived from the device-local calendar (never UTC
 * `toISOString().slice(0, 10)`) so streaks and goals survive DST and travel.
 */

export type ActivityType =
  | 'story_read'
  | 'chapter_listened'
  | 'story_completed'
  | 'word_reviewed'
  | 'listening_graded'
  | 'tone_guess'
  | 'cloze'
  | 'daily_challenge'
  | 'number_game'
  | 'practice_assessed'
  | 'custom_story_generated';

export const ACTIVITY_TYPES: readonly ActivityType[] = [
  'story_read',
  'chapter_listened',
  'story_completed',
  'word_reviewed',
  'listening_graded',
  'tone_guess',
  'cloze',
  'daily_challenge',
  'number_game',
  'practice_assessed',
  'custom_story_generated',
];

import { normalizeLanguage, type LanguageCode } from './languages';

export interface ActivityEvent {
  id?: number;
  /** Study language active when the event was recorded (legacy → zh). */
  language?: LanguageCode;
  /** ISO instant when the activity happened. */
  occurredAt: string;
  /** Device-local calendar day, `YYYY-MM-DD`. */
  localDate: string;
  /** Minutes the local timezone is ahead of UTC (UTC+8 => 480). */
  tzOffsetMin: number;
  type: ActivityType;
  durationMs?: number;
  storyId?: number;
  hskLevel?: number;
  score?: number;
  count?: number;
}

export type ActivityEventInput = Omit<ActivityEvent, 'occurredAt' | 'localDate' | 'tzOffsetMin'> & {
  occurredAt?: string;
  localDate?: string;
  tzOffsetMin?: number;
};

export interface RetentionPreferences {
  dailyGoalReviews: number;
  dailyGoalMinutes: number;
  reminderEnabled: boolean;
  /** Device-local `HH:mm`. */
  reminderTime: string;
  quietHoursStart: string;
  quietHoursEnd: string;
  graceDays: number;
  analyticsEnabled: boolean;
}

export const DEFAULT_RETENTION: RetentionPreferences = {
  dailyGoalReviews: 5,
  dailyGoalMinutes: 10,
  reminderEnabled: false,
  reminderTime: '20:00',
  quietHoursStart: '20:00',
  quietHoursEnd: '08:00',
  graceDays: 1,
  analyticsEnabled: true,
};

export const RETENTION_EVENT_RETENTION_DAYS = 90;

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidTimeKey(value: unknown): value is string {
  return typeof value === 'string' && TIME_RE.test(value);
}

export function isValidLocalDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_KEY_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const check = new Date(Date.UTC(y, m - 1, d));
  return (
    check.getUTCFullYear() === y &&
    check.getUTCMonth() === m - 1 &&
    check.getUTCDate() === d
  );
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

/** Backward-compatible normalisation of local retention preferences. */
export function normalizeRetention(raw: unknown): RetentionPreferences {
  const source = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const time = (key: keyof RetentionPreferences, fallback: string) =>
    isValidTimeKey(source[key]) ? (source[key] as string) : fallback;
  return {
    dailyGoalReviews: clampInt(
      source.dailyGoalReviews,
      0,
      500,
      DEFAULT_RETENTION.dailyGoalReviews,
    ),
    dailyGoalMinutes: clampInt(
      source.dailyGoalMinutes,
      0,
      600,
      DEFAULT_RETENTION.dailyGoalMinutes,
    ),
    reminderEnabled: source.reminderEnabled === true,
    reminderTime: time('reminderTime', DEFAULT_RETENTION.reminderTime),
    quietHoursStart: time('quietHoursStart', DEFAULT_RETENTION.quietHoursStart),
    quietHoursEnd: time('quietHoursEnd', DEFAULT_RETENTION.quietHoursEnd),
    graceDays: clampInt(source.graceDays, 0, 2, DEFAULT_RETENTION.graceDays),
    analyticsEnabled:
      typeof source.analyticsEnabled === 'boolean'
        ? source.analyticsEnabled
        : DEFAULT_RETENTION.analyticsEnabled,
  };
}

// ---------------------------------------------------------------------------
// Local calendar helpers
// ---------------------------------------------------------------------------

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function dateKeyFromParts(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`;
}

/**
 * Local calendar day key (`YYYY-MM-DD`). Uses the device timezone by default,
 * or an explicit IANA timezone via `Intl.DateTimeFormat`.
 */
export function localDateKey(date: Date = new Date(), timeZone?: string): string {
  if (timeZone) {
    try {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(date);
      const get = (type: string) =>
        Number(parts.find((part) => part.type === type)?.value ?? NaN);
      const y = get('year');
      const m = get('month');
      const d = get('day');
      if (Number.isFinite(y) && Number.isFinite(m) && Number.isFinite(d)) {
        return dateKeyFromParts(y, m, d);
      }
    } catch {
      /* fall back to local fields */
    }
  }
  return dateKeyFromParts(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

/** Minutes the device-local timezone is ahead of UTC at `date` (UTC+8 => 480). */
export function localTimezoneOffsetMinutes(date: Date = new Date()): number {
  return -date.getTimezoneOffset();
}

/** Local midnight bounds for the calendar day containing `date`. DST-safe. */
export function localDayBounds(date: Date = new Date()): {
  key: string;
  start: Date;
  end: Date;
} {
  const y = date.getFullYear();
  const m = date.getMonth();
  const d = date.getDate();
  const start = new Date(y, m, d, 0, 0, 0, 0);
  // Construct the next local midnight via calendar fields so DST transitions
  // produce 23/25-hour days rather than shifting by a fixed 24h.
  const end = new Date(y, m, d + 1, 0, 0, 0, 0);
  return { key: dateKeyFromParts(y, m + 1, d), start, end };
}

function keyToUtcMs(key: string): number {
  const [y, m, d] = key.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

/** Civil-day arithmetic (timezone independent). */
export function addDaysToKey(key: string, delta: number): string {
  const date = new Date(keyToUtcMs(key) + delta * 86_400_000);
  return dateKeyFromParts(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

/** Whole civil days from `fromKey` to `toKey` (positive when `toKey` is later). */
export function dayOffset(fromKey: string, toKey: string): number {
  return Math.round((keyToUtcMs(toKey) - keyToUtcMs(fromKey)) / 86_400_000);
}

/** Day keys for the `days`-long window ending at `todayKey`, oldest first. */
export function dayKeysEndingAt(todayKey: string, days: number): string[] {
  const count = Math.max(1, Math.floor(days));
  return Array.from({ length: count }, (_, index) =>
    addDaysToKey(todayKey, -(count - 1 - index)),
  );
}

/** Builds a complete local event stamp for recording. */
export function makeActivityEvent(
  input: ActivityEventInput,
  now: Date = new Date(),
  timeZone?: string,
): ActivityEvent {
  const occurredAt = input.occurredAt || now.toISOString();
  const occurredDate = new Date(occurredAt);
  const safeDate = Number.isNaN(occurredDate.getTime()) ? now : occurredDate;
  return {
    ...input,
    language: input.language ?? 'zh',
    occurredAt,
    localDate: input.localDate || localDateKey(safeDate, timeZone),
    tzOffsetMin:
      typeof input.tzOffsetMin === 'number'
        ? input.tzOffsetMin
        : localTimezoneOffsetMinutes(safeDate),
  };
}

export function eventDayKey(event: ActivityEvent): string {
  if (isValidLocalDateKey(event.localDate)) return event.localDate;
  const parsed = new Date(event.occurredAt);
  return Number.isNaN(parsed.getTime()) ? '' : localDateKey(parsed);
}

export function eventDurationMinutes(event: ActivityEvent): number {
  if (typeof event.durationMs !== 'number' || !Number.isFinite(event.durationMs)) return 0;
  return Math.max(0, event.durationMs) / 60_000;
}

export function eventReviewCount(event: ActivityEvent): number {
  if (event.type !== 'word_reviewed') return 0;
  if (typeof event.count === 'number' && Number.isFinite(event.count)) {
    return Math.max(0, event.count);
  }
  return 1;
}

/** Drops events older than the retention window and malformed entries. */
export function pruneActivityEvents(
  events: ActivityEvent[],
  todayKey: string,
  retentionDays: number = RETENTION_EVENT_RETENTION_DAYS,
): ActivityEvent[] {
  const cutoff = addDaysToKey(todayKey, -Math.max(0, Math.floor(retentionDays)));
  return events.filter((event) => {
    const key = eventDayKey(event);
    return key !== '' && key >= cutoff;
  });
}

// ---------------------------------------------------------------------------
// Streaks
// ---------------------------------------------------------------------------

export interface StreakResult {
  /** Active days in the current streak (including a grace-day gap). */
  current: number;
  longest: number;
  activeToday: boolean;
  lastActiveDate: string | null;
  /** True when the latest streak gap relied on the grace allowance. */
  graceUsed: boolean;
}

export interface StreakOptions {
  graceDays?: number;
}

/**
 * Computes current/longest streaks over local day keys.
 *
 * - Current streak stays alive until today ends (an inactive today is pending,
 *   not a miss), and a streak can bridge up to `graceDays` missing days.
 * - Streak length counts active days, not empty calendar days.
 */
export function computeStreak(
  days: string[],
  todayKey: string,
  opts: StreakOptions = {},
): StreakResult {
  const grace = Math.max(0, Math.min(2, Math.floor(opts.graceDays ?? 0)));
  const unique = Array.from(new Set(days.filter(isValidLocalDateKey))).sort();
  if (unique.length === 0) {
    return { current: 0, longest: 0, activeToday: false, lastActiveDate: null, graceUsed: false };
  }

  const active = new Set(unique);
  const activeToday = active.has(todayKey);

  // Longest streak: each gap between consecutive active days may skip at most
  // `grace` missing days.
  let longest = 1;
  let run = 1;
  for (let index = 1; index < unique.length; index += 1) {
    const gap = dayOffset(unique[index - 1], unique[index]);
    if (gap <= grace + 1) run += 1;
    else run = 1;
    if (run > longest) longest = run;
  }

  // Current streak: latest active day must be reachable from today.
  const pastOrToday = unique.filter((key) => key <= todayKey);
  if (pastOrToday.length === 0) {
    return { current: 0, longest, activeToday: false, lastActiveDate: null, graceUsed: false };
  }
  const latest = pastOrToday[pastOrToday.length - 1];
  const latestGap = dayOffset(latest, todayKey);
  const maxFirstGap = activeToday ? 0 : grace + 1;
  if (latestGap > maxFirstGap) {
    return {
      current: 0,
      longest,
      activeToday,
      lastActiveDate: latest,
      graceUsed: false,
    };
  }

  let current = 1;
  let graceUsed = !activeToday && latestGap > 1;
  for (let index = pastOrToday.length - 2; index >= 0; index -= 1) {
    const gap = dayOffset(pastOrToday[index], pastOrToday[index + 1]);
    if (gap <= grace + 1) {
      current += 1;
      if (gap > 1) graceUsed = true;
    } else {
      break;
    }
  }
  return {
    current,
    longest,
    activeToday,
    lastActiveDate: latest,
    graceUsed,
  };
}

// ---------------------------------------------------------------------------
// Streak milestones
// ---------------------------------------------------------------------------

export const STREAK_MILESTONES = [7, 30, 100] as const;

export interface StreakMilestone {
  days: number;
  earned: boolean;
}

export interface StreakMilestoneStatus {
  milestones: StreakMilestone[];
  earnedCount: number;
  next: number | null;
  daysToNext: number | null;
  nextCopy: string;
}

/** Pure milestone computation from current/longest streak values. */
export function computeStreakMilestones(
  current: number,
  longest: number,
): StreakMilestoneStatus {
  const safeCurrent = Math.max(0, Math.floor(Number.isFinite(current) ? current : 0));
  const safeLongest = Math.max(
    safeCurrent,
    Math.floor(Number.isFinite(longest) ? longest : 0),
  );
  const milestones: StreakMilestone[] = STREAK_MILESTONES.map((days) => ({
    days,
    earned: safeLongest >= days,
  }));
  const earnedCount = milestones.filter((milestone) => milestone.earned).length;
  const nextMilestone = milestones.find((milestone) => !milestone.earned) ?? null;
  const next = nextMilestone ? nextMilestone.days : null;
  const daysToNext = next === null ? null : Math.max(0, next - safeLongest);
  const nextCopy =
    next === null
      ? 'All streak milestones earned!'
      : `Next milestone: ${next} days · ${daysToNext} to go`;
  return { milestones, earnedCount, next, daysToNext, nextCopy };
}

// ---------------------------------------------------------------------------
// Goals + analytics
// ---------------------------------------------------------------------------

export interface GoalProgress {
  reviews: number;
  reviewsGoal: number;
  minutes: number;
  minutesGoal: number;
  reviewsComplete: boolean;
  minutesComplete: boolean;
  complete: boolean;
  percent: number;
}

export function computeGoalProgress(
  events: ActivityEvent[],
  dayKey: string,
  prefs: Pick<RetentionPreferences, 'dailyGoalReviews' | 'dailyGoalMinutes'>,
): GoalProgress {
  let reviews = 0;
  let minutes = 0;
  for (const event of events) {
    if (eventDayKey(event) !== dayKey) continue;
    reviews += eventReviewCount(event);
    minutes += eventDurationMinutes(event);
  }
  const reviewsGoal = Math.max(0, prefs.dailyGoalReviews);
  const minutesGoal = Math.max(0, prefs.dailyGoalMinutes);
  const reviewsComplete = reviewsGoal === 0 || reviews >= reviewsGoal;
  const minutesComplete = minutesGoal === 0 || minutes >= minutesGoal;
  const reviewRatio = reviewsGoal > 0 ? Math.min(1, reviews / reviewsGoal) : 1;
  const minuteRatio = minutesGoal > 0 ? Math.min(1, minutes / minutesGoal) : 1;
  const activeRatio = reviewsGoal > 0 && minutesGoal > 0
    ? Math.max(reviewRatio, minuteRatio)
    : reviewsGoal > 0
      ? reviewRatio
      : minutesGoal > 0
        ? minuteRatio
        : 1;
  return {
    reviews,
    reviewsGoal,
    minutes: Math.round(minutes * 10) / 10,
    minutesGoal,
    reviewsComplete,
    minutesComplete,
    complete: reviewsComplete && minutesComplete,
    percent: Math.round(activeRatio * 100),
  };
}

export interface DayAggregate {
  date: string;
  events: number;
  reviews: number;
  minutes: number;
  active: boolean;
  byType: Partial<Record<ActivityType, number>>;
}

export interface WeakArea {
  hskLevel: number;
  averageScore: number;
  samples: number;
}

export interface ActivityAnalytics {
  rangeDays: number;
  days: DayAggregate[];
  totals: {
    events: number;
    reviews: number;
    minutes: number;
    activeDays: number;
  };
  byType: Partial<Record<ActivityType, number>>;
  byHsk: Record<number, { events: number; reviews: number; minutes: number }>;
  scoreAverages: {
    listening: number | null;
    practice: number | null;
    toneGuess: number | null;
  };
  storiesCompleted: number;
  weakAreas: WeakArea[];
}

function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return Math.round((values.reduce((sum, v) => sum + v, 0) / values.length) * 10) / 10;
}

/**
 * Aggregates events in the `rangeDays`-long window ending at `todayKey`.
 * Pure and deterministic; events outside the window are ignored.
 */
export function eventLanguage(event: ActivityEvent): LanguageCode {
  const language = normalizeLanguage(event.language);
  return language ?? 'zh';
}

export function filterActivityByLanguage(
  events: ActivityEvent[],
  language: LanguageCode | null | undefined,
): ActivityEvent[] {
  const normalized = normalizeLanguage(language);
  if (!normalized) return events;
  return events.filter((event) => eventLanguage(event) === normalized);
}

export function computeActivityAnalytics(
  events: ActivityEvent[],
  opts: { todayKey: string; rangeDays?: number; language?: LanguageCode },
): ActivityAnalytics {
  const scopedEvents = opts.language
    ? filterActivityByLanguage(events, opts.language)
    : events;
  const rangeDays = Math.max(1, Math.floor(opts.rangeDays ?? 7));
  const keys = dayKeysEndingAt(opts.todayKey, rangeDays);
  const window = new Set(keys);
  const dayMap = new Map<string, DayAggregate>(
    keys.map((date) => [
      date,
      { date, events: 0, reviews: 0, minutes: 0, active: false, byType: {} },
    ]),
  );
  const byType: Partial<Record<ActivityType, number>> = {};
  const byHsk: Record<number, { events: number; reviews: number; minutes: number }> = {};
  const scores: { listening: number[]; practice: number[]; toneGuess: number[] } = {
    listening: [],
    practice: [],
    toneGuess: [],
  };
  const hskScores = new Map<number, number[]>();
  let reviewsTotal = 0;
  let minutesTotal = 0;
  let eventsTotal = 0;
  let storiesCompleted = 0;

  for (const event of scopedEvents) {
    const key = eventDayKey(event);
    if (!window.has(key)) continue;
    const day = dayMap.get(key)!;
    const count = typeof event.count === 'number' && event.count > 0 ? event.count : 1;
    const reviews = eventReviewCount(event);
    const minutes = eventDurationMinutes(event);

    day.events += count;
    day.reviews += reviews;
    day.minutes += minutes;
    day.active = true;
    day.byType[event.type] = (day.byType[event.type] || 0) + count;

    byType[event.type] = (byType[event.type] || 0) + count;
    eventsTotal += count;
    reviewsTotal += reviews;
    minutesTotal += minutes;

    if (event.type === 'story_completed') storiesCompleted += count;

    if (typeof event.hskLevel === 'number' && Number.isFinite(event.hskLevel)) {
      const bucket = byHsk[event.hskLevel] || { events: 0, reviews: 0, minutes: 0 };
      bucket.events += count;
      bucket.reviews += reviews;
      bucket.minutes += minutes;
      byHsk[event.hskLevel] = bucket;
      if (typeof event.score === 'number' && Number.isFinite(event.score)) {
        const list = hskScores.get(event.hskLevel) || [];
        list.push(event.score);
        hskScores.set(event.hskLevel, list);
      }
    }

    if (typeof event.score === 'number' && Number.isFinite(event.score)) {
      if (event.type === 'listening_graded' || event.type === 'chapter_listened') {
        scores.listening.push(event.score);
      } else if (event.type === 'practice_assessed') {
        scores.practice.push(event.score);
      } else if (event.type === 'tone_guess') {
        scores.toneGuess.push(event.score);
      }
    }
  }

  const days = keys.map((date) => {
    const day = dayMap.get(date)!;
    return {
      ...day,
      minutes: Math.round(day.minutes * 10) / 10,
    };
  });
  const weakAreas: WeakArea[] = Array.from(hskScores.entries())
    .map(([hskLevel, list]) => ({
      hskLevel,
      averageScore: average(list) ?? 0,
      samples: list.length,
    }))
    .sort((a, b) => a.averageScore - b.averageScore || a.hskLevel - b.hskLevel)
    .slice(0, 3);

  return {
    rangeDays,
    days,
    totals: {
      events: eventsTotal,
      reviews: reviewsTotal,
      minutes: Math.round(minutesTotal * 10) / 10,
      activeDays: days.filter((day) => day.active).length,
    },
    byType,
    byHsk,
    scoreAverages: {
      listening: average(scores.listening),
      practice: average(scores.practice),
      toneGuess: average(scores.toneGuess),
    },
    storiesCompleted,
    weakAreas,
  };
}
