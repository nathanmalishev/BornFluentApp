import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, waitFor } from '@testing-library/react';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { App as CapApp } from '@capacitor/app';
import { defaultApiMock, renderApp } from '../test/utils';
import { kvGet } from '../lib/db';
import { REMINDER_ID, __resetReminderMetaForTests } from '../lib/reminders';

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
vi.mock('@capacitor/app', () => ({
  App: {
    addListener: vi.fn(() => Promise.resolve({ remove: vi.fn() })),
    getLaunchUrl: vi.fn(() => Promise.resolve({ url: undefined })),
  },
}));
vi.mock('@capacitor/status-bar', () => ({
  StatusBar: { setStyle: vi.fn(() => Promise.resolve()) },
  Style: { Dark: 'DARK', Light: 'LIGHT' },
}));

const plugin = LocalNotifications as unknown as {
  checkPermissions: ReturnType<typeof vi.fn>;
  requestPermissions: ReturnType<typeof vi.fn>;
  schedule: ReturnType<typeof vi.fn>;
  cancel: ReturnType<typeof vi.fn>;
  getPending: ReturnType<typeof vi.fn>;
  addListener: ReturnType<typeof vi.fn>;
};

const appPlugin = CapApp as unknown as {
  addListener: ReturnType<typeof vi.fn>;
  getLaunchUrl: ReturnType<typeof vi.fn>;
};

let notificationActionCallback: ((event: any) => void) | null = null;

beforeEach(() => {
  vi.clearAllMocks();
  notificationActionCallback = null;
  vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
  vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('ios');
  plugin.checkPermissions.mockResolvedValue({ display: 'granted' });
  plugin.requestPermissions.mockResolvedValue({ display: 'granted' });
  plugin.schedule.mockResolvedValue({ notifications: [{ id: REMINDER_ID }] });
  plugin.cancel.mockResolvedValue(undefined);
  plugin.getPending.mockResolvedValue({ notifications: [{ id: REMINDER_ID }] });
  plugin.addListener.mockImplementation(async (eventName: string, cb: (event: any) => void) => {
    if (eventName === 'localNotificationActionPerformed') notificationActionCallback = cb;
    return { remove: vi.fn() };
  });
  appPlugin.addListener.mockResolvedValue({ remove: vi.fn() });
  appPlugin.getLaunchUrl.mockResolvedValue({ url: undefined });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('reminder settings UI', () => {
  it('requests permission only on enable, schedules/reschedules, and cancels on disable', async () => {
    await __resetReminderMetaForTests();
    await renderApp({
      route: '/settings',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });
    const toggle = document.getElementById('reminder-toggle') as HTMLInputElement;
    expect(toggle).not.toBeChecked();
    expect(toggle).not.toBeDisabled();
    expect(document.getElementById('reminder-unsupported-note')).toBeNull();
    expect(document.getElementById('reminder-last-scheduled')).toHaveTextContent(
      'No reminder scheduled',
    );
    // No permission prompt on mount/boot.
    expect(plugin.requestPermissions).not.toHaveBeenCalled();

    fireEvent.click(toggle);
    await waitFor(() => expect(plugin.schedule).toHaveBeenCalledTimes(1));
    await waitFor(async () => {
      const saved: any = await kvGet('app-state-v1');
      expect(saved.retention.reminderEnabled).toBe(true);
    });
    expect(plugin.requestPermissions).toHaveBeenCalledTimes(1);
    expect(plugin.schedule.mock.calls[0][0].notifications[0]).toMatchObject({
      id: REMINDER_ID,
      extra: { route: '/vocab/review' },
      schedule: { repeats: true },
    });
    await waitFor(() =>
      expect(document.getElementById('reminder-last-scheduled')).toHaveTextContent(
        'Reminder scheduled on this device',
      ),
    );

    // Time change reschedules (outside quiet hours 20:00-08:00).
    fireEvent.change(document.getElementById('reminder-time')!, { target: { value: '18:30' } });
    await waitFor(() => expect(plugin.schedule).toHaveBeenCalledTimes(2));
    expect(plugin.schedule.mock.calls[1][0].notifications[0].schedule.at.getHours()).toBe(18);
    await waitFor(async () => {
      const saved: any = await kvGet('app-state-v1');
      expect(saved.retention.reminderTime).toBe('18:30');
      expect(saved.retention.reminderEnabled).toBe(true);
    });

    // Disable cancels the reminder.
    fireEvent.click(toggle);
    await waitFor(() => expect(plugin.cancel).toHaveBeenCalled());
    expect(plugin.cancel).toHaveBeenCalledWith({ notifications: [{ id: REMINDER_ID }] });
    await waitFor(async () => {
      const saved: any = await kvGet('app-state-v1');
      expect(saved.retention.reminderEnabled).toBe(false);
    });
  });

  it('schedules Russian reminders to the /ru review route', async () => {
    await __resetReminderMetaForTests();
    await renderApp({
      route: '/ru/settings',
      language: 'ru',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });
    const toggle = document.getElementById('reminder-toggle') as HTMLInputElement;
    fireEvent.click(toggle);
    await waitFor(() => expect(plugin.schedule).toHaveBeenCalledTimes(1));
    expect(plugin.schedule.mock.calls[0][0].notifications[0]).toMatchObject({
      id: REMINDER_ID,
      extra: { route: '/ru/vocab/review' },
    });
  });

  it('shows an inline denied/permission guidance notice when permission is denied', async () => {
    plugin.requestPermissions.mockResolvedValue({ display: 'denied' });
    await renderApp({ route: '/settings', signedIn: true });
    const toggle = document.getElementById('reminder-toggle') as HTMLInputElement;
    fireEvent.click(toggle);
    await waitFor(() =>
      expect(document.getElementById('reminder-permission-notice')).toBeInTheDocument(),
    );
    expect(document.getElementById('reminder-permission-notice')).toHaveTextContent(
      'Notifications are turned off',
    );
    expect(document.getElementById('reminder-settings-link')).toBeInTheDocument();
    expect(toggle).not.toBeChecked();
    expect(plugin.schedule).not.toHaveBeenCalled();
    const saved: any = await kvGet('app-state-v1');
    expect(saved.retention.reminderEnabled).toBe(false);
  });

  it('cancels the scheduled reminder when the account is deleted', async () => {
    const base = defaultApiMock({ signedIn: true });
    const api = (req: Parameters<typeof base>[0]) => {
      if (req.path === '/api/v1/me' && req.method === 'DELETE') {
        return { __status: 204, body: undefined };
      }
      return base(req);
    };
    await renderApp({
      route: '/account',
      signedIn: true,
      api,
      state: { retention: { reminderEnabled: true, reminderTime: '18:00' } },
    });
    await waitFor(() => expect(plugin.cancel).toHaveBeenCalled());
    plugin.cancel.mockClear();
    fireEvent.click(document.getElementById('account-delete-open')!);
    fireEvent.change(document.getElementById('account-delete-confirm-input')!, {
      target: { value: 'DELETE' },
    });
    fireEvent.click(document.getElementById('account-delete-confirm')!);
    await waitFor(() => expect(plugin.cancel).toHaveBeenCalledWith({
      notifications: [{ id: REMINDER_ID }],
    }));
  });

  it('routes notification taps to the stored extra route', async () => {
    await renderApp({
      route: '/',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });
    await waitFor(() => expect(notificationActionCallback).not.toBeNull());
    await act(async () => {
      notificationActionCallback?.({
        actionId: 'tap',
        notification: { id: REMINDER_ID, extra: { route: '/vocab/review' } },
      });
    });
    await waitFor(() => {
      expect(document.getElementById('flashcards-page')).toBeInTheDocument();
    });
  });
});
