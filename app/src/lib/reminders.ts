/**
 * Local daily review reminders (Capacitor 7 Local Notifications).
 *
 * - Reminders are optional, off by default, and scheduled on-device only.
 * - Permission is requested only from an explicit user action, never on boot.
 * - Android uses an inexact repeating alarm + the `daily_review` channel; no
 *   exact-alarm permissions or APIs are used.
 * - On web/jsdom the module degrades gracefully to an `unsupported` state.
 */
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import {
  DEFAULT_RETENTION,
  isValidTimeKey,
  localTimezoneOffsetMinutes,
  type RetentionPreferences,
} from './activity';
import { kvDelete, kvGet, kvSet } from './db';
import type { LanguageCode } from './languages';

export const REMINDER_ID = 1001;
export const DAILY_REVIEW_CHANNEL_ID = 'daily_review';
export const REMINDER_META_KEY = 'bf:reminder-meta-v1';
export const REMINDER_ROUTE = '/vocab/review';

export function reminderRoute(language: LanguageCode = 'zh'): string {
  return language === 'ru' ? '/ru/vocab/review' : REMINDER_ROUTE;
}

export type ReminderPermission =
  | 'granted'
  | 'denied'
  | 'prompt'
  | 'prompt-with-rationale'
  | 'limited'
  | 'restricted'
  | 'unsupported';

export interface QuietHours {
  start: string;
  end: string;
}

export interface ReminderMeta {
  time: string;
  quietHoursStart: string;
  quietHoursEnd: string;
  tzOffsetMin: number;
  scheduledAt: string;
  language?: LanguageCode;
}

export type ReminderScheduleStatus =
  | 'scheduled'
  | 'disabled'
  | 'unsupported'
  | 'permission_denied'
  | 'permission_required'
  | 'quiet_hours'
  | 'invalid_time'
  | 'error';

export interface ReminderScheduleResult {
  status: ReminderScheduleStatus;
  permission?: ReminderPermission;
  scheduledAt?: string;
  error?: string;
}

export interface ReminderState {
  supported: boolean;
  permission: ReminderPermission;
  enabled: boolean;
  time: string;
  quietHours: QuietHours;
  scheduledAt: string | null;
  scheduledTimezoneOffsetMin: number | null;
  currentTimezoneOffsetMin: number;
}

export interface ScheduleReminderInput {
  enabled: boolean;
  time: string;
  quietHours?: Partial<QuietHours>;
  now?: Date;
  language?: LanguageCode;
}

function isSupportedPlatform(): boolean {
  try {
    if (!Capacitor.isNativePlatform()) return false;
    return (
      !!LocalNotifications &&
      typeof LocalNotifications.schedule === 'function' &&
      typeof LocalNotifications.cancel === 'function'
    );
  } catch {
    return false;
  }
}

function mapPermission(value: unknown): ReminderPermission {
  if (
    value === 'granted' ||
    value === 'denied' ||
    value === 'prompt' ||
    value === 'prompt-with-rationale' ||
    value === 'limited' ||
    value === 'restricted'
  ) {
    return value;
  }
  return 'prompt';
}

/** Current notification permission; never prompts the user. */
export async function reminderPermission(): Promise<ReminderPermission> {
  if (!isSupportedPlatform()) return 'unsupported';
  try {
    const status = await LocalNotifications.checkPermissions();
    return mapPermission(status?.display);
  } catch {
    return 'unsupported';
  }
}

/** Explicitly asks for notification permission (only call from a user toggle). */
export async function requestReminderPermission(): Promise<ReminderPermission> {
  if (!isSupportedPlatform()) return 'unsupported';
  try {
    const status = await LocalNotifications.requestPermissions();
    return mapPermission(status?.display);
  } catch {
    return 'denied';
  }
}

export function normalizeQuietHours(input?: Partial<QuietHours>): QuietHours {
  const start = input?.start;
  const end = input?.end;
  return {
    start: isValidTimeKey(start) ? start : DEFAULT_RETENTION.quietHoursStart,
    end: isValidTimeKey(end) ? end : DEFAULT_RETENTION.quietHoursEnd,
  };
}

export function isValidQuietHours(input?: Partial<QuietHours>): boolean {
  return isValidTimeKey(input?.start) && isValidTimeKey(input?.end);
}

function minutesOf(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

/**
 * Quiet hours are an overnight or same-day `HH:mm` window. The start minute is
 * treated as the boundary (a reminder set exactly at quietHoursStart is allowed).
 */
export function isTimeInQuietHours(time: string, quietHours?: Partial<QuietHours>): boolean {
  if (!isValidTimeKey(time)) return false;
  const { start, end } = normalizeQuietHours(quietHours);
  if (start === end) return false;
  const t = minutesOf(time);
  const s = minutesOf(start);
  const e = minutesOf(end);
  if (s > e) return t > s || t < e;
  return t > s && t < e;
}

/** Next device-local occurrence of `HH:mm` (today if still ahead, else tomorrow). */
export function nextReminderDate(time: string, now: Date = new Date()): Date {
  const [hours, minutes] = time.split(':').map(Number);
  const at = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    hours,
    minutes,
    0,
    0,
  );
  if (at.getTime() <= now.getTime()) {
    at.setDate(at.getDate() + 1);
  }
  return at;
}

async function ensureAndroidChannel(): Promise<void> {
  if (Capacitor.getPlatform() !== 'android') return;
  await LocalNotifications.createChannel({
    id: DAILY_REVIEW_CHANNEL_ID,
    name: 'Daily review',
    description: 'Daily vocabulary review reminder',
    importance: 3,
    vibration: true,
  });
}

async function readMeta(): Promise<ReminderMeta | null> {
  try {
    const meta = await kvGet<ReminderMeta>(REMINDER_META_KEY);
    return meta && typeof meta === 'object' ? meta : null;
  } catch {
    return null;
  }
}

async function writeMeta(meta: ReminderMeta): Promise<void> {
  try {
    await kvSet(REMINDER_META_KEY, meta);
  } catch {
    /* best effort */
  }
}

async function clearMeta(): Promise<void> {
  try {
    await kvDelete(REMINDER_META_KEY);
  } catch {
    /* ignore */
  }
}

/** Cancels the app's single daily reminder (no-op on unsupported platforms). */
export async function cancelDailyReminder(): Promise<ReminderScheduleResult> {
  if (!isSupportedPlatform()) return { status: 'unsupported' };
  try {
    await LocalNotifications.cancel({ notifications: [{ id: REMINDER_ID }] });
  } catch {
    /* nothing scheduled / plugin error — still clear local metadata */
  }
  await clearMeta();
  return { status: 'disabled' };
}

/**
 * Schedules (or cancels) the single daily reminder. Never requests permission:
 * the caller must already have permission from an explicit toggle action.
 */
export async function scheduleDailyReminder(
  input: ScheduleReminderInput,
): Promise<ReminderScheduleResult> {
  if (!input.enabled) return cancelDailyReminder();
  if (!isSupportedPlatform()) return { status: 'unsupported' };
  if (!isValidTimeKey(input.time)) return { status: 'invalid_time' };

  const quietHours = normalizeQuietHours(input.quietHours);
  if (isTimeInQuietHours(input.time, quietHours)) {
    return { status: 'quiet_hours' };
  }

  const permission = await reminderPermission();
  if (permission !== 'granted') {
    return {
      status: permission === 'prompt' ? 'permission_required' : 'permission_denied',
      permission,
    };
  }

  const now = input.now ?? new Date();
  try {
    // Android requires the channel to exist before the notification is posted.
    await ensureAndroidChannel();
    // Replace any previous schedule so time changes never create duplicates.
    try {
      await LocalNotifications.cancel({ notifications: [{ id: REMINDER_ID }] });
    } catch {
      /* ignore */
    }
    const at = nextReminderDate(input.time, now);
    await LocalNotifications.schedule({
      notifications: [
        {
          id: REMINDER_ID,
          title: 'Time for your review',
          body: 'Keep your streak alive with a quick review.',
          channelId: DAILY_REVIEW_CHANNEL_ID,
          extra: { route: reminderRoute(input.language ?? 'zh') },
          schedule: {
            at,
            repeats: true,
            allowWhileIdle: true,
          },
        },
      ],
    });
    const meta: ReminderMeta = {
      time: input.time,
      quietHoursStart: quietHours.start,
      quietHoursEnd: quietHours.end,
      tzOffsetMin: localTimezoneOffsetMinutes(now),
      scheduledAt: now.toISOString(),
      language: input.language ?? 'zh',
    };
    await writeMeta(meta);
    return { status: 'scheduled', scheduledAt: at.toISOString(), permission };
  } catch (err: any) {
    return {
      status: 'error',
      permission,
      error: err?.message || 'Could not schedule reminder',
    };
  }
}

/**
 * Re-schedules only if the reminder is enabled and the time, quiet hours, or
 * device timezone changed (or no local schedule metadata exists).
 */
export async function rescheduleReminderIfNeeded(
  prefs: Pick<
    RetentionPreferences,
    'reminderEnabled' | 'reminderTime' | 'quietHoursStart' | 'quietHoursEnd'
  >,
  now: Date = new Date(),
  language: LanguageCode = 'zh',
): Promise<ReminderScheduleResult> {
  if (!prefs.reminderEnabled) {
    const meta = await readMeta();
    if (!meta) return { status: 'disabled' };
    return cancelDailyReminder();
  }
  if (!isSupportedPlatform()) return { status: 'unsupported' };
  const meta = await readMeta();
  const tz = localTimezoneOffsetMinutes(now);
  const quiet = normalizeQuietHours({
    start: prefs.quietHoursStart,
    end: prefs.quietHoursEnd,
  });
  const unchanged =
    meta &&
    meta.time === prefs.reminderTime &&
    meta.quietHoursStart === quiet.start &&
    meta.quietHoursEnd === quiet.end &&
    meta.tzOffsetMin === tz &&
    (meta.language ?? 'zh') === language;
  if (unchanged) {
    // Verify the OS still has our notification pending.
    try {
      const pending = await LocalNotifications.getPending();
      if (pending?.notifications?.some((notification) => notification.id === REMINDER_ID)) {
        return {
          status: 'scheduled',
          scheduledAt: (await nextReminderDate(prefs.reminderTime, now)).toISOString(),
          permission: await reminderPermission(),
        };
      }
    } catch {
      /* re-schedule below */
    }
  }
  return scheduleDailyReminder({
    enabled: true,
    time: prefs.reminderTime,
    quietHours: quiet,
    now,
    language,
  });
}

/** Read-only reminder status for UI (does not prompt or schedule). */
export async function getReminderState(
  prefs: Partial<RetentionPreferences> = {},
): Promise<ReminderState> {
  const supported = isSupportedPlatform();
  const permission = await reminderPermission();
  const meta = supported ? await readMeta() : null;
  const quietHours = normalizeQuietHours({
    start: prefs.quietHoursStart ?? DEFAULT_RETENTION.quietHoursStart,
    end: prefs.quietHoursEnd ?? DEFAULT_RETENTION.quietHoursEnd,
  });
  return {
    supported,
    permission,
    enabled: prefs.reminderEnabled === true,
    time: isValidTimeKey(prefs.reminderTime)
      ? prefs.reminderTime
      : DEFAULT_RETENTION.reminderTime,
    quietHours,
    scheduledAt: meta?.scheduledAt ?? null,
    scheduledTimezoneOffsetMin: meta?.tzOffsetMin ?? null,
    currentTimezoneOffsetMin: localTimezoneOffsetMinutes(),
  };
}

/** Test helper: clears persisted reminder schedule metadata. */
export async function __resetReminderMetaForTests(): Promise<void> {
  await clearMeta();
}
