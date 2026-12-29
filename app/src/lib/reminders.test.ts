import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { clearAllData, kvGet } from './db';
import { localTimezoneOffsetMinutes } from './activity';
import {
  DAILY_REVIEW_CHANNEL_ID,
  REMINDER_ID,
  REMINDER_META_KEY,
  __resetReminderMetaForTests,
  cancelDailyReminder,
  getReminderState,
  isTimeInQuietHours,
  nextReminderDate,
  normalizeQuietHours,
  reminderPermission,
  requestReminderPermission,
  rescheduleReminderIfNeeded,
  scheduleDailyReminder,
} from './reminders';

vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    checkPermissions: vi.fn(),
    requestPermissions: vi.fn(),
    createChannel: vi.fn(),
    cancel: vi.fn(),
    schedule: vi.fn(),
    getPending: vi.fn(),
    addListener: vi.fn(),
  },
}));

const plugin = LocalNotifications as unknown as {
  checkPermissions: ReturnType<typeof vi.fn>;
  requestPermissions: ReturnType<typeof vi.fn>;
  createChannel: ReturnType<typeof vi.fn>;
  cancel: ReturnType<typeof vi.fn>;
  schedule: ReturnType<typeof vi.fn>;
  getPending: ReturnType<typeof vi.fn>;
};

function makeNative(platform: 'ios' | 'android' = 'android') {
  vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
  vi.spyOn(Capacitor, 'getPlatform').mockReturnValue(platform);
}

let callOrder: string[];

beforeEach(async () => {
  vi.clearAllMocks();
  await clearAllData();
  await __resetReminderMetaForTests();
  callOrder = [];
  plugin.checkPermissions.mockResolvedValue({ display: 'granted' });
  plugin.requestPermissions.mockResolvedValue({ display: 'granted' });
  plugin.createChannel.mockImplementation(async () => {
    callOrder.push('createChannel');
  });
  plugin.cancel.mockImplementation(async () => {
    callOrder.push('cancel');
  });
  plugin.schedule.mockImplementation(async () => {
    callOrder.push('schedule');
    return { notifications: [{ id: REMINDER_ID }] };
  });
  plugin.getPending.mockResolvedValue({ notifications: [] });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('reminder scheduling abstraction', () => {
  it('degrades to unsupported on web/jsdom without calling the plugin', async () => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(false);
    expect(await reminderPermission()).toBe('unsupported');
    expect(await requestReminderPermission()).toBe('unsupported');
    const result = await scheduleDailyReminder({
      enabled: true,
      time: '20:00',
      quietHours: { start: '22:00', end: '08:00' },
    });
    expect(result.status).toBe('unsupported');
    expect(plugin.checkPermissions).not.toHaveBeenCalled();
    expect(plugin.schedule).not.toHaveBeenCalled();
    const state = await getReminderState({ reminderEnabled: true, reminderTime: '20:00' });
    expect(state.supported).toBe(false);
    expect(state.permission).toBe('unsupported');
  });

  it('reports granted, prompt, and denied permissions', async () => {
    makeNative();
    plugin.checkPermissions.mockResolvedValue({ display: 'granted' });
    expect(await reminderPermission()).toBe('granted');
    plugin.checkPermissions.mockResolvedValue({ display: 'prompt-with-rationale' });
    expect(await reminderPermission()).toBe('prompt-with-rationale');
    plugin.requestPermissions.mockResolvedValue({ display: 'denied' });
    expect(await requestReminderPermission()).toBe('denied');
    plugin.requestPermissions.mockResolvedValue({ display: 'granted' });
    expect(await requestReminderPermission()).toBe('granted');
  });

  it('creates the Android channel before scheduling a stable repeating local-time reminder', async () => {
    makeNative('android');
    const now = new Date(2026, 0, 10, 9, 0, 0);
    const result = await scheduleDailyReminder({
      enabled: true,
      time: '20:00',
      quietHours: { start: '22:00', end: '08:00' },
      now,
    });
    expect(result).toMatchObject({
      status: 'scheduled',
      permission: 'granted',
      scheduledAt: new Date(2026, 0, 10, 20, 0, 0, 0).toISOString(),
    });
    expect(callOrder).toEqual(['createChannel', 'cancel', 'schedule']);
    expect(plugin.createChannel).toHaveBeenCalledWith(
      expect.objectContaining({ id: DAILY_REVIEW_CHANNEL_ID, importance: 3 }),
    );
    const options = plugin.schedule.mock.calls[0][0];
    expect(options.notifications).toHaveLength(1);
    expect(options.notifications[0]).toMatchObject({
      id: REMINDER_ID,
      channelId: DAILY_REVIEW_CHANNEL_ID,
      extra: { route: '/vocab/review' },
      schedule: {
        at: new Date(2026, 0, 10, 20, 0, 0, 0),
        repeats: true,
        allowWhileIdle: true,
      },
    });
    // No v8-only or exact-alarm options.
    expect(JSON.stringify(options)).not.toMatch(/exact|badge/i);
    const meta: any = await kvGet(REMINDER_META_KEY);
    expect(meta).toMatchObject({ time: '20:00', tzOffsetMin: localTimezoneOffsetMinutes(now) });
    expect(await reminderPermission()).toBe('granted');
  });

  it('rolls the next occurrence to tomorrow when the local time has passed', () => {
    const now = new Date(2026, 0, 10, 20, 30, 0);
    expect(nextReminderDate('20:00', now).getTime()).toBe(new Date(2026, 0, 11, 20, 0, 0).getTime());
    // An exact match is already due, so it rolls to tomorrow as well.
    expect(nextReminderDate('20:30', now).getTime()).toBe(new Date(2026, 0, 11, 20, 30, 0).getTime());
  });

  it('does not schedule without permission and never prompts implicitly', async () => {
    makeNative();
    plugin.checkPermissions.mockResolvedValue({ display: 'denied' });
    const result = await scheduleDailyReminder({ enabled: true, time: '18:00' });
    expect(result.status).toBe('permission_denied');
    expect(plugin.requestPermissions).not.toHaveBeenCalled();
    expect(plugin.schedule).not.toHaveBeenCalled();
    plugin.checkPermissions.mockResolvedValue({ display: 'prompt' });
    const promptResult = await scheduleDailyReminder({ enabled: true, time: '18:00' });
    expect(promptResult.status).toBe('permission_required');
    expect(plugin.requestPermissions).not.toHaveBeenCalled();
  });

  it('disabling cancels the stable reminder and clears metadata', async () => {
    makeNative();
    await scheduleDailyReminder({ enabled: true, time: '18:00' });
    const result = await scheduleDailyReminder({ enabled: false, time: '18:00' });
    expect(result.status).toBe('disabled');
    expect(plugin.cancel).toHaveBeenLastCalledWith({ notifications: [{ id: REMINDER_ID }] });
    expect(await kvGet(REMINDER_META_KEY)).toBeUndefined();
    expect((await cancelDailyReminder()).status).toBe('disabled');
  });

  it('reschedules when the time or timezone changes and skips when unchanged', async () => {
    makeNative();
    const now = new Date(2026, 0, 10, 9, 0, 0);
    plugin.getPending.mockResolvedValue({
      notifications: [{ id: REMINDER_ID, title: 't', body: 'b' }],
    });
    const first = await rescheduleReminderIfNeeded(
      { reminderEnabled: true, reminderTime: '18:00', quietHoursStart: '22:00', quietHoursEnd: '08:00' },
      now,
    );
    expect(first.status).toBe('scheduled');
    expect(plugin.schedule).toHaveBeenCalledTimes(1);

    // Unchanged prefs + pending notification -> no new schedule call.
    await rescheduleReminderIfNeeded(
      { reminderEnabled: true, reminderTime: '18:00', quietHoursStart: '22:00', quietHoursEnd: '08:00' },
      now,
    );
    expect(plugin.schedule).toHaveBeenCalledTimes(1);

    // Time change -> reschedule.
    await rescheduleReminderIfNeeded(
      { reminderEnabled: true, reminderTime: '19:30', quietHoursStart: '22:00', quietHoursEnd: '08:00' },
      now,
    );
    expect(plugin.schedule).toHaveBeenCalledTimes(2);
    expect(plugin.schedule.mock.calls[1][0].notifications[0].schedule.at.getHours()).toBe(19);

    // Simulated timezone mismatch in stored meta -> reschedule.
    const meta: any = await kvGet(REMINDER_META_KEY);
    await kvGet(REMINDER_META_KEY);
    const { kvSet } = await import('./db');
    await kvSet(REMINDER_META_KEY, { ...meta, tzOffsetMin: 999 });
    await rescheduleReminderIfNeeded(
      { reminderEnabled: true, reminderTime: '19:30', quietHoursStart: '22:00', quietHoursEnd: '08:00' },
      now,
    );
    expect(plugin.schedule).toHaveBeenCalledTimes(3);
  });

  it('validates quiet hours and skip times inside the quiet window', async () => {
    expect(normalizeQuietHours({ start: 'bad', end: '08:00' })).toEqual({
      start: '20:00',
      end: '08:00',
    });
    expect(isTimeInQuietHours('23:00', { start: '22:00', end: '08:00' })).toBe(true);
    expect(isTimeInQuietHours('07:00', { start: '22:00', end: '08:00' })).toBe(true);
    expect(isTimeInQuietHours('12:00', { start: '22:00', end: '08:00' })).toBe(false);
    // Boundary start is allowed so the default 20:00 reminder works with 20:00-08:00 quiet hours.
    expect(isTimeInQuietHours('20:00', { start: '20:00', end: '08:00' })).toBe(false);
    makeNative();
    const result = await scheduleDailyReminder({
      enabled: true,
      time: '23:00',
      quietHours: { start: '22:00', end: '08:00' },
    });
    expect(result.status).toBe('quiet_hours');
    expect(plugin.schedule).not.toHaveBeenCalled();
  });
});
