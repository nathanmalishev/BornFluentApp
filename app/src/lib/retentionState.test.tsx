import { describe, expect, it } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { renderApp, defaultApiMock } from '../test/utils';
import { loadPersisted } from './store';
import { DEFAULT_RETENTION } from './activity';
import { addActivityEvent, getAllActivityEvents, getAllPackRecords, kvGet, putPackRecord } from './db';
import { testDictionary } from '../test/fixtures';

describe('retention state persistence', () => {
  it('loads defaults for legacy app-state-v1 without retention/activity fields', () => {
    const loaded = loadPersisted({
      schemaVersion: 1,
      sessionToken: 'token',
      user: { id: 1, username: 'demo' },
      settings: { theme: 'dark' },
      wordProgress: {},
      storyProgress: {},
      categories: [],
      listeningMisses: {},
      offline: { offlineMode: false },
    });
    expect(loaded.retention).toEqual(DEFAULT_RETENTION);
    expect(loaded.activity).toEqual([]);
    expect(loaded.settings.theme).toBe('dark');
  });

  it('round-trips partial retention preferences through loadPersisted', () => {
    const loaded = loadPersisted({
      retention: {
        dailyGoalReviews: 12,
        dailyGoalMinutes: 25,
        reminderEnabled: true,
        reminderTime: '07:15',
        graceDays: 2,
        analyticsEnabled: false,
      },
    });
    expect(loaded.retention).toMatchObject({
      dailyGoalReviews: 12,
      dailyGoalMinutes: 25,
      reminderEnabled: true,
      reminderTime: '07:15',
      quietHoursStart: DEFAULT_RETENTION.quietHoursStart,
      graceDays: 2,
      analyticsEnabled: false,
    });
  });

  it('deleteAccount clears activity, pack records and resets retention', async () => {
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
      state: {
        retention: { ...DEFAULT_RETENTION, dailyGoalReviews: 9, reminderEnabled: true },
      },
    });
    const entry = testDictionary[0];
    await addActivityEvent({
      occurredAt: new Date().toISOString(),
      localDate: '2026-01-01',
      tzOffsetMin: 0,
      type: 'word_reviewed',
      count: 1,
    });
    await putPackRecord({
      packId: 'numbers',
      type: 'numbers',
      version: 1,
      installedAt: '2026-01-01T00:00:00.000Z',
      bytes: 12,
      files: [],
      meta: { dictionaryEntryId: entry.id },
    });
    expect(await getAllActivityEvents()).toHaveLength(1);
    expect(await getAllPackRecords()).toHaveLength(1);

    fireEvent.click(document.getElementById('account-delete-open')!);
    fireEvent.change(document.getElementById('account-delete-confirm-input')!, {
      target: { value: 'DELETE' },
    });
    fireEvent.click(document.getElementById('account-delete-confirm')!);
    await waitFor(async () => {
      expect(await getAllActivityEvents()).toEqual([]);
      expect(await getAllPackRecords()).toEqual([]);
    });
    const saved: any = await kvGet('app-state-v1');
    expect(saved.retention).toEqual(DEFAULT_RETENTION);
    expect(saved.activity).toEqual([]);
  });
});


function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

describe('Account analytics and goal settings', () => {
  it('renders seeded analytics, weak areas, and word breakdown; makes no analytics requests', async () => {
    const today = todayKey();
    const yesterday = (() => {
      const d = new Date();
      d.setDate(d.getDate() - 1);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    })();
    const paths: string[] = [];
    const base = defaultApiMock({ signedIn: true });
    const api = (req: Parameters<typeof base>[0]) => {
      paths.push(`${req.method} ${req.path}`);
      return base(req);
    };
    const entry = testDictionary[0];
    await renderApp({
      route: '/account',
      signedIn: true,
      api,
      state: {
        wordProgress: {
          [String(entry.id)]: {
            dictionaryEntryId: entry.id,
            status: 'known',
            dueAt: null,
            intervalDays: 4,
            easeFactor: 2.5,
            reps: 2,
            lapses: 0,
            knownStreak: 2,
            lastReviewedAt: new Date().toISOString(),
            categoryId: null,
            referenceSentenceId: null,
            updatedAt: new Date().toISOString(),
          },
        },
        activity: [
          { occurredAt: new Date().toISOString(), localDate: today, tzOffsetMin: 0, type: 'word_reviewed', count: 2, durationMs: 120_000, hskLevel: 1 },
          { occurredAt: new Date().toISOString(), localDate: yesterday, tzOffsetMin: 0, type: 'listening_graded', score: 40, durationMs: 120_000, hskLevel: 2 },
          { occurredAt: new Date().toISOString(), localDate: yesterday, tzOffsetMin: 0, type: 'practice_assessed', score: 60, durationMs: 60_000, hskLevel: 2 },
          { occurredAt: new Date().toISOString(), localDate: yesterday, tzOffsetMin: 0, type: 'tone_guess', score: 90, hskLevel: 1 },
          { occurredAt: new Date().toISOString(), localDate: yesterday, tzOffsetMin: 0, type: 'story_completed', hskLevel: 1 },
        ],
      },
    });

    expect(document.getElementById('account-analytics-empty')).toBeNull();
    expect(document.getElementById('account-analytics-minutes')).toHaveTextContent('5 min');
    expect(document.getElementById('account-analytics-reviews')).toHaveTextContent('2');
    expect(document.getElementById('account-analytics-listening-avg')).toHaveTextContent('40 / 100');
    expect(document.getElementById('account-analytics-practice-avg')).toHaveTextContent('60 / 100');
    expect(document.getElementById('account-analytics-tone-avg')).toHaveTextContent('90%');
    expect(document.getElementById('account-weak-areas')).toHaveTextContent('HSK 2: average score 50 / 100');
    expect(document.getElementById(`account-analytics-words-hsk-${entry.hskLevel}`)).toHaveTextContent(
      '1 known / 1 saved',
    );
    expect(document.getElementById('account-analytics-privacy')).toHaveTextContent('On this device');
    expect(paths.some((p) => /analytics|activity/i.test(p))).toBe(false);
  });

  it('shows an empty state when there is no activity yet', async () => {
    await renderApp({ route: '/account', signedIn: true });
    expect(document.getElementById('account-analytics-empty')).toBeInTheDocument();
    expect(document.getElementById('account-analytics-content')).toBeNull();
  });

  it('saves goal settings immediately, persists across reloads, and stays local-only', async () => {
    const syncPosts: any[] = [];
    const base = defaultApiMock({ signedIn: true });
    const api = (req: Parameters<typeof base>[0]) => {
      if (req.path === '/api/v1/sync' && req.method === 'POST') syncPosts.push(req.body);
      return base(req);
    };
    await renderApp({ route: '/account', signedIn: true, api });
    const reviews = document.getElementById('retention-daily-reviews') as HTMLInputElement;
    const minutes = document.getElementById('retention-daily-minutes') as HTMLInputElement;
    expect(reviews.value).toBe('5');
    fireEvent.change(reviews, { target: { value: '12' } });
    fireEvent.change(minutes, { target: { value: '25' } });
    fireEvent.change(document.getElementById('retention-grace-days')!, { target: { value: '2' } });
    fireEvent.click(document.getElementById('retention-analytics-toggle')!);

    await waitFor(async () => {
      const saved: any = await kvGet('app-state-v1');
      expect(saved.retention).toMatchObject({
        dailyGoalReviews: 12,
        dailyGoalMinutes: 25,
        graceDays: 2,
        analyticsEnabled: false,
      });
    });
    // Retention preferences never enter the sync settings payload.
    const saved: any = await kvGet('app-state-v1');
    expect(saved.settings).not.toHaveProperty('retention');
    expect(syncPosts.every((body) => body?.settings === undefined)).toBe(true);

    await renderApp({ route: '/account', signedIn: true, state: saved });
    const reloaded = document.getElementById('retention-daily-reviews') as HTMLInputElement;
    expect(reloaded.value).toBe('12');
    expect((document.getElementById('retention-daily-minutes') as HTMLInputElement).value).toBe('25');
    expect((document.getElementById('retention-grace-days') as HTMLSelectElement).value).toBe('2');
    expect(
      (document.getElementById('retention-analytics-toggle') as HTMLInputElement).checked,
    ).toBe(false);
  });
});
