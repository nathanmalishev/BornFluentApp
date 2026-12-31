import { useCallback, useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { useApp } from '../../lib/store';
import { isValidTimeKey } from '../../lib/activity';
import {
  cancelDailyReminder,
  getReminderState,
  requestReminderPermission,
  scheduleDailyReminder,
  type ReminderState,
} from '../../lib/reminders';

/**
 * Local-only goal + reminder preferences. Changes save immediately and never
 * leave the device (not part of `/api/v1/sync` settings).
 */
export function RetentionSettings() {
  const { retention, updateRetention, language } = useApp();
  const [reminderState, setReminderState] = useState<ReminderState | null>(null);
  const [reminderNotice, setReminderNotice] = useState<string | null>(null);
  const [permissionBlocked, setPermissionBlocked] = useState(false);
  const [reminderBusy, setReminderBusy] = useState(false);

  const refreshReminderState = useCallback(async () => {
    try {
      const next = await getReminderState(retention);
      setReminderState(next);
    } catch {
      /* keep previous state */
    }
  }, [
    retention.reminderEnabled,
    retention.reminderTime,
    retention.quietHoursStart,
    retention.quietHoursEnd,
  ]);

  useEffect(() => {
    void refreshReminderState();
  }, [refreshReminderState]);

  const reminderSupported = reminderState?.supported !== false;

  function onNumberChange(field: 'dailyGoalReviews' | 'dailyGoalMinutes', raw: string) {
    if (raw.trim() === '') return;
    const value = Number(raw);
    if (!Number.isFinite(value)) return;
    updateRetention({ [field]: value });
  }

  function describeScheduleFailure(status: string, permission?: string) {
    if (status === 'quiet_hours') {
      return 'That reminder time falls inside quiet hours. Choose a time outside quiet hours.';
    }
    if (status === 'permission_required' || status === 'permission_denied' || permission === 'denied') {
      setPermissionBlocked(true);
      return 'Notifications are turned off for BornFluent. Enable them in your device settings to get reminders.';
    }
    if (status === 'unsupported') {
      return 'Reminders are available in the BornFluent mobile app.';
    }
    return 'Could not schedule the reminder. Please try again.';
  }

  async function onReminderToggle(enabled: boolean) {
    if (reminderBusy) return;
    setReminderNotice(null);
    setPermissionBlocked(false);
    if (!enabled) {
      updateRetention({ reminderEnabled: false });
      await cancelDailyReminder();
      await refreshReminderState();
      return;
    }
    setReminderBusy(true);
    try {
      // Permission is requested only here, from an explicit user action.
      const permission = await requestReminderPermission();
      if (permission !== 'granted') {
        updateRetention({ reminderEnabled: false });
        setPermissionBlocked(true);
        setReminderNotice(
          'Notifications are turned off for BornFluent. Enable them in your device settings to get reminders.',
        );
        await refreshReminderState();
        return;
      }
      const result = await scheduleDailyReminder({
        enabled: true,
        time: retention.reminderTime,
        quietHours: {
          start: retention.quietHoursStart,
          end: retention.quietHoursEnd,
        },
        language,
      });
      if (result.status === 'scheduled') {
        updateRetention({ reminderEnabled: true });
      } else {
        updateRetention({ reminderEnabled: false });
        setReminderNotice(describeScheduleFailure(result.status, result.permission));
      }
      await refreshReminderState();
    } finally {
      setReminderBusy(false);
    }
  }

  async function onReminderTimeChange(value: string) {
    if (!isValidTimeKey(value)) return;
    setReminderNotice(null);
    if (!retention.reminderEnabled) {
      updateRetention({ reminderTime: value });
      await refreshReminderState();
      return;
    }
    const result = await scheduleDailyReminder({
      enabled: true,
      time: value,
      quietHours: { start: retention.quietHoursStart, end: retention.quietHoursEnd },
      language,
    });
    updateRetention({ reminderTime: value, reminderEnabled: result.status === 'scheduled' });
    if (result.status !== 'scheduled') {
      setReminderNotice(describeScheduleFailure(result.status, result.permission));
    }
    await refreshReminderState();
  }

  async function onQuietHoursChange(kind: 'start' | 'end', value: string) {
    if (!isValidTimeKey(value)) return;
    setReminderNotice(null);
    const nextStart = kind === 'start' ? value : retention.quietHoursStart;
    const nextEnd = kind === 'end' ? value : retention.quietHoursEnd;
    if (!retention.reminderEnabled) {
      updateRetention(
        kind === 'start' ? { quietHoursStart: value } : { quietHoursEnd: value },
      );
      await refreshReminderState();
      return;
    }
    const result = await scheduleDailyReminder({
      enabled: true,
      time: retention.reminderTime,
      quietHours: { start: nextStart, end: nextEnd },
      language,
    });
    updateRetention({
      ...(kind === 'start' ? { quietHoursStart: value } : { quietHoursEnd: value }),
      reminderEnabled: result.status === 'scheduled',
    });
    if (result.status !== 'scheduled') {
      setReminderNotice(describeScheduleFailure(result.status, result.permission));
    }
    await refreshReminderState();
  }

  function openSystemSettings() {
    try {
      if (Capacitor.getPlatform() === 'android') {
        window.location.href = 'intent:#Intent;action=android.settings.APP_NOTIFICATION_SETTINGS;end';
      } else if (Capacitor.getPlatform() === 'ios') {
        window.location.href = 'app-settings:';
      }
    } catch {
      /* ignore */
    }
  }

  const lastScheduledCopy = reminderState?.scheduledAt
    ? `Reminder scheduled on this device for ${retention.reminderTime}.`
    : 'No reminder scheduled.';

  return (
    <div
      id="retention-settings"
      className="overflow-hidden rounded-3xl border border-base-300/55 bg-base-200/45 shadow-[0_1px_0_0_rgb(255_255_255/0.03)_inset,0_10px_30px_-24px_rgb(0_0_0/0.7)] divide-y divide-base-300/45"
    >
      <div className="space-y-3 px-4 py-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <label htmlFor="retention-daily-reviews" className="block text-[0.95rem] font-medium leading-snug">
              Daily review goal
            </label>
            <p className="mt-0.5 text-xs leading-relaxed text-base-content/50">
              Word reviews per day to complete your goal.
            </p>
          </div>
          <input
            id="retention-daily-reviews"
            aria-label="Daily review goal"
            type="number"
            min={0}
            max={500}
            step={1}
            inputMode="numeric"
            value={retention.dailyGoalReviews}
            onChange={(e) => onNumberChange('dailyGoalReviews', e.target.value)}
            className="w-24 rounded-xl border border-base-300/70 bg-base-100/60 px-3 py-2 text-right text-sm font-medium tabular-nums outline-none focus:border-primary/60 focus:ring-2 focus:ring-primary/25"
          />
        </div>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <label htmlFor="retention-daily-minutes" className="block text-[0.95rem] font-medium leading-snug">
              Daily minutes goal
            </label>
            <p className="mt-0.5 text-xs leading-relaxed text-base-content/50">
              Minutes of reading, listening, or practice per day.
            </p>
          </div>
          <input
            id="retention-daily-minutes"
            aria-label="Daily minutes goal"
            type="number"
            min={0}
            max={600}
            step={1}
            inputMode="numeric"
            value={retention.dailyGoalMinutes}
            onChange={(e) => onNumberChange('dailyGoalMinutes', e.target.value)}
            className="w-24 rounded-xl border border-base-300/70 bg-base-100/60 px-3 py-2 text-right text-sm font-medium tabular-nums outline-none focus:border-primary/60 focus:ring-2 focus:ring-primary/25"
          />
        </div>
      </div>

      <div className="flex items-start justify-between gap-3 px-4 py-3.5">
        <div className="min-w-0">
          <label htmlFor="retention-grace-days" className="block text-[0.95rem] font-medium leading-snug">
            Streak grace days
          </label>
          <p className="mt-0.5 text-xs leading-relaxed text-base-content/50">
            Missed days a streak can absorb (0–2).
          </p>
        </div>
        <select
          id="retention-grace-days"
          aria-label="Streak grace days"
          value={retention.graceDays}
          onChange={(e) => updateRetention({ graceDays: Number(e.target.value) })}
          className="min-h-10 rounded-xl border border-base-300/70 bg-base-100/60 px-3 py-2 text-sm font-medium outline-none focus:border-primary/60 focus:ring-2 focus:ring-primary/25"
        >
          <option value={0}>0 days</option>
          <option value={1}>1 day</option>
          <option value={2}>2 days</option>
        </select>
      </div>

      <label
        htmlFor="retention-analytics-toggle"
        className="flex cursor-pointer items-center gap-3 px-4 py-3.5 transition-colors hover:bg-base-100/25"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-[0.95rem] font-medium leading-snug">Local progress analytics</span>
          <span className="mt-0.5 block text-xs leading-relaxed text-base-content/50">
            Keep an activity history on this device to show streaks, goals, and progress insights.
            Stored on this device only — nothing is uploaded or shared.
          </span>
        </span>
        <span className="relative inline-flex shrink-0 items-center">
          <input
            type="checkbox"
            id="retention-analytics-toggle"
            aria-label="Local progress analytics"
            checked={retention.analyticsEnabled}
            onChange={(e) => updateRetention({ analyticsEnabled: e.target.checked })}
            className="peer sr-only"
          />
          <span
            aria-hidden="true"
            className="h-[31px] w-[51px] rounded-full bg-base-300 transition-colors duration-200 peer-checked:bg-emerald-500 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-[2px] top-[2px] size-[27px] rounded-full bg-white shadow-[0_2px_5px_rgb(0_0_0/0.3)] transition-transform duration-200 peer-checked:translate-x-5"
          />
        </span>
      </label>

      {/* Daily reminder */}
      <div className="space-y-3 px-4 py-3.5">
        <label
          htmlFor="reminder-toggle"
          className={`flex items-center gap-3 ${reminderBusy ? 'opacity-60' : 'cursor-pointer'}`}
        >
          <span className="min-w-0 flex-1">
            <span className="block text-[0.95rem] font-medium leading-snug">Daily review reminder</span>
            <span className="mt-0.5 block text-xs leading-relaxed text-base-content/50">
              A gentle local reminder to keep your streak alive. Reminders are scheduled on this
              device.
            </span>
          </span>
          <span className="relative inline-flex shrink-0 items-center">
            <input
              type="checkbox"
              id="reminder-toggle"
              aria-label="Daily review reminder"
              checked={retention.reminderEnabled}
              disabled={!reminderSupported || reminderBusy}
              onChange={(e) => void onReminderToggle(e.target.checked)}
              className="peer sr-only"
            />
            <span
              aria-hidden="true"
              className="h-[31px] w-[51px] rounded-full bg-base-300 transition-colors duration-200 peer-checked:bg-emerald-500 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary peer-disabled:opacity-60"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-[2px] top-[2px] size-[27px] rounded-full bg-white shadow-[0_2px_5px_rgb(0_0_0/0.3)] transition-transform duration-200 peer-checked:translate-x-5"
            />
          </span>
        </label>

        {!reminderSupported && (
          <p id="reminder-unsupported-note" className="text-xs leading-relaxed text-base-content/50">
            Reminders are available in the BornFluent mobile app. They are not supported in this
            browser preview.
          </p>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="reminder-time" className="mb-1 block text-xs font-medium text-base-content/60">
              Reminder time
            </label>
            <input
              id="reminder-time"
              aria-label="Reminder time"
              type="time"
              value={retention.reminderTime}
              disabled={!reminderSupported}
              onChange={(e) => void onReminderTimeChange(e.target.value)}
              className="w-full rounded-xl border border-base-300/70 bg-base-100/60 px-3 py-2 text-sm font-medium tabular-nums outline-none focus:border-primary/60 focus:ring-2 focus:ring-primary/25 disabled:opacity-60"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="quiet-hours-start" className="mb-1 block text-xs font-medium text-base-content/60">
                Quiet from
              </label>
              <input
                id="quiet-hours-start"
                aria-label="Quiet hours start"
                type="time"
                value={retention.quietHoursStart}
                disabled={!reminderSupported}
                onChange={(e) => void onQuietHoursChange('start', e.target.value)}
                className="w-full rounded-xl border border-base-300/70 bg-base-100/60 px-2 py-2 text-xs font-medium tabular-nums outline-none focus:border-primary/60 focus:ring-2 focus:ring-primary/25 disabled:opacity-60"
              />
            </div>
            <div>
              <label htmlFor="quiet-hours-end" className="mb-1 block text-xs font-medium text-base-content/60">
                Until
              </label>
              <input
                id="quiet-hours-end"
                aria-label="Quiet hours end"
                type="time"
                value={retention.quietHoursEnd}
                disabled={!reminderSupported}
                onChange={(e) => void onQuietHoursChange('end', e.target.value)}
                className="w-full rounded-xl border border-base-300/70 bg-base-100/60 px-2 py-2 text-xs font-medium tabular-nums outline-none focus:border-primary/60 focus:ring-2 focus:ring-primary/25 disabled:opacity-60"
              />
            </div>
          </div>
        </div>

        <p id="reminder-last-scheduled" className="text-[0.68rem] leading-relaxed text-base-content/50">
          {reminderSupported
            ? lastScheduledCopy
            : 'No reminder scheduled in this browser preview.'}
        </p>

        {reminderNotice && (
          <div
            id="reminder-permission-notice"
            role="status"
            className="space-y-1 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-xs leading-relaxed text-amber-800 dark:text-amber-200"
          >
            <p>{reminderNotice}</p>
            {(permissionBlocked || reminderState?.permission === 'denied') && (
              <button
                type="button"
                id="reminder-settings-link"
                onClick={openSystemSettings}
                className="font-semibold underline underline-offset-2"
              >
                Open system notification settings
              </button>
            )}
          </div>
        )}
      </div>

      <p className="px-4 py-3 text-[0.68rem] leading-relaxed text-base-content/50">
        Progress analytics, goals, and reminders are stored and scheduled on this device only. No
        third-party analytics or tracking calls are made.
      </p>
    </div>
  );
}
