import { describe, expect, it } from 'vitest';
import { fireEvent, waitFor } from '@testing-library/react';
import { defaultApiMock, renderApp, type MockApiHandler } from '../test/utils';
import { kvGet } from '../lib/db';

const PAST = new Date(Date.now() - 60_000).toISOString();

function wordProgress(dictionaryEntryId: number, status: string, updatedAt = PAST) {
  return {
    dictionaryEntryId,
    status,
    dueAt: status === 'learning' || status === 'needs_practice' ? PAST : null,
    intervalDays: 0,
    easeFactor: 2.5,
    reps: 0,
    lapses: 0,
    knownStreak: 0,
    lastReviewedAt: null,
    categoryId: null,
    referenceSentenceId: null,
    updatedAt,
  };
}

const byId = (id: string) => document.getElementById(id);

function remoteSyncWord(overrides: Record<string, any> = {}) {
  return [
    {
      dictionaryEntryId: 14,
      status: 'known',
      dueAt: null,
      intervalDays: 5,
      easeFactor: 2.5,
      reps: 3,
      lapses: 0,
      knownStreak: 1,
      lastReviewedAt: '2030-01-01T00:00:00.000Z',
      categoryId: null,
      referenceSentenceId: null,
      updatedAt: '2030-01-01T00:00:00.000Z',
      ...overrides,
    },
  ];
}

describe('sync status + retry UX', () => {
  it('shows offline pending count, surfaces 4xx errors without auto-retry, and retries on the next natural sync', async () => {
    const base = defaultApiMock({ signedIn: true });
    let rejectPost = true;
    let postCount = 0;
    const posts: any[] = [];
    const api: MockApiHandler = (req) => {
      if (req.path === '/api/v1/sync' && req.method === 'POST') {
        postCount += 1;
        posts.push(req.body);
        if (rejectPost) {
          return {
            __status: 422,
            body: { error: { code: 'validation_failed', message: 'Could not sync these changes.' } },
          };
        }
      }
      return base(req);
    };
    await renderApp({
      route: '/account',
      signedIn: true,
      api,
      state: {
        wordProgress: { '14': wordProgress(14, 'needs_practice') },
      },
    });
    await waitFor(() => expect(byId('sync-status')).toBeInTheDocument());

    // Offline status + pending count updates live.
    window.dispatchEvent(new Event('offline'));
    await waitFor(() => expect(byId('sync-status')).toHaveTextContent('Offline'));
    expect(byId('sync-now-button')).toBeNull();

    // Navigate to Vocab and make a change while offline.
    fireEvent.click(byId('nav-vocab')!);
    await waitFor(() => expect(byId('mark-known-14')).not.toBeNull());
    fireEvent.click(byId('mark-known-14')!);
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(postCount).toBe(0);

    // Back to Account while still offline shows waiting change.
    fireEvent.click(byId('nav-account')!);
    await waitFor(() => expect(byId('sync-status')).toBeInTheDocument());
    await waitFor(() =>
      expect(byId('sync-status')).toHaveTextContent('Offline · 1 change waiting'),
    );
    expect(byId('sync-pending-count')).toHaveTextContent('1');

    // Back online triggers flush -> 422 error; it must NOT auto-retry.
    window.dispatchEvent(new Event('online'));
    await waitFor(() => expect(postCount).toBe(1));
    await waitFor(() => expect(byId('sync-status')).toHaveTextContent("Couldn't sync"));
    expect(byId('sync-last-error')).toHaveTextContent('Could not sync these changes.');
    expect(byId('sync-pending-count')).toHaveTextContent('1');
    await new Promise((resolve) => setTimeout(resolve, 1200));
    expect(postCount).toBe(1);

    // The next natural sync trigger (returning to the app) pushes the pending change.
    rejectPost = false;
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
    document.dispatchEvent(new Event('visibilitychange'));
    await waitFor(() => expect(postCount).toBeGreaterThanOrEqual(2));
    await waitFor(() => expect(byId('sync-status')).toHaveTextContent('Synced just now'));
    expect(byId('sync-pending-count')).toHaveTextContent('0');
    expect(
      posts.flatMap((body) => body.wordProgress || []).some((row: any) => row.dictionaryEntryId === 14),
    ).toBe(true);
  });

  it('retries 5xx failures with backoff and recovers', async () => {
    const base = defaultApiMock({ signedIn: true });
    let failFirst = true;
    let postCount = 0;
    const api: MockApiHandler = (req) => {
      if (req.path === '/api/v1/sync' && req.method === 'POST') {
        postCount += 1;
        if (failFirst) {
          failFirst = false;
          return { __status: 500, body: { error: { code: 'error', message: 'Server error' } } };
        }
      }
      return base(req);
    };
    await renderApp({
      route: '/vocab',
      signedIn: true,
      api,
      state: { wordProgress: { '14': wordProgress(14, 'needs_practice') } },
    });
    await waitFor(() => expect(byId('mark-known-14')).not.toBeNull());
    fireEvent.click(byId('mark-known-14')!);
    await waitFor(() => expect(postCount).toBe(1));
    // Exponential backoff starts at 1s and the scheduled retry succeeds.
    await waitFor(() => expect(postCount).toBeGreaterThanOrEqual(2), { timeout: 4000 });
    await waitFor(async () => {
      const saved: any = await kvGet('app-state-v1');
      expect(saved.wordProgress['14'].status).toBe('known');
    });
  });
});

describe('sync conflict dialog', () => {
  it('Keep mine preserves the local value, re-queues it, and pushes it', async () => {
    const base = defaultApiMock({ signedIn: true });
    let failPost = true;
    let serveRemote = false;
    const posts: any[] = [];
    const api: MockApiHandler = (req) => {
      if (req.path === '/api/v1/sync' && req.method === 'GET') {
        const original = base(req);
        if (!serveRemote || !original) return original;
        return { ...original, revision: 5, wordProgress: remoteSyncWord() };
      }
      if (req.path === '/api/v1/sync' && req.method === 'POST') {
        if (failPost) {
          return { __status: 422, body: { error: { code: 'validation_failed', message: 'Try later' } } };
        }
        posts.push(req.body);
      }
      return base(req);
    };
    await renderApp({
      route: '/vocab',
      signedIn: true,
      api,
      state: {
        wordProgress: {
          '14': wordProgress(14, 'needs_practice', '2020-01-01T00:00:00.000Z'),
        },
      },
    });
    await waitFor(() => expect(byId('mark-known-14')).not.toBeNull());
    fireEvent.click(byId('mark-known-14')!);
    await new Promise((resolve) => setTimeout(resolve, 50));

    failPost = false;
    serveRemote = true;
    fireEvent.click(byId('nav-account')!);
    await waitFor(() => expect(byId('sync-conflict-dialog')).toBeInTheDocument());
    expect(byId('sync-conflict-dialog')).toHaveTextContent('You changed this on another device');
    expect(byId('sync-conflict-0')).toHaveTextContent('Word review progress');
    expect(byId('sync-conflict-keep-mine-0')).toHaveTextContent('Keep mine');
    expect(byId('sync-conflict-keep-theirs-0')).toHaveTextContent("Use other device's version");

    fireEvent.click(byId('sync-conflict-keep-mine-0')!);
    await waitFor(() => expect(byId('sync-conflict-dialog')).toBeNull());
    await waitFor(() => expect(posts.length).toBeGreaterThan(0));
    const pushed = posts.flatMap((body) => body.wordProgress || []).find((row: any) => row.dictionaryEntryId === 14);
    expect(pushed).toBeTruthy();
    expect(pushed.updatedAt).not.toBe('2030-01-01T00:00:00.000Z');
    await waitFor(async () => {
      const saved: any = await kvGet('app-state-v1');
      expect(saved.wordProgress['14'].updatedAt).not.toBe('2030-01-01T00:00:00.000Z');
    });
  });

  it('Keep theirs applies the remote version and clears the pending local change', async () => {
    const base = defaultApiMock({ signedIn: true });
    let failPost = true;
    let serveRemote = false;
    const posts: any[] = [];
    const api: MockApiHandler = (req) => {
      if (req.path === '/api/v1/sync' && req.method === 'GET') {
        const original = base(req);
        if (!serveRemote || !original) return original;
        return {
          ...original,
          revision: 6,
          wordProgress: remoteSyncWord({ status: 'saved' }),
        };
      }
      if (req.path === '/api/v1/sync' && req.method === 'POST') {
        if (failPost) {
          return { __status: 422, body: { error: { code: 'validation_failed', message: 'Try later' } } };
        }
        posts.push(req.body);
      }
      return base(req);
    };
    await renderApp({
      route: '/vocab',
      signedIn: true,
      api,
      state: {
        wordProgress: {
          '14': wordProgress(14, 'needs_practice', '2020-01-01T00:00:00.000Z'),
        },
      },
    });
    await waitFor(() => expect(byId('mark-known-14')).not.toBeNull());
    fireEvent.click(byId('mark-known-14')!);
    await new Promise((resolve) => setTimeout(resolve, 50));
    failPost = false;
    serveRemote = true;
    fireEvent.click(byId('nav-account')!);
    await waitFor(() => expect(byId('sync-conflict-dialog')).toBeInTheDocument());

    fireEvent.click(byId('sync-conflict-keep-theirs-0')!);
    await waitFor(() => expect(byId('sync-conflict-dialog')).toBeNull());
    await waitFor(async () => {
      const saved: any = await kvGet('app-state-v1');
      expect(saved.wordProgress['14'].status).toBe('saved');
      expect(saved.wordProgress['14'].updatedAt).toBe('2030-01-01T00:00:00.000Z');
    });
    const outbox: any = await kvGet('bf:sync-outbox-v1');
    expect(Object.keys(outbox?.wordProgress || {})).toEqual([]);
    expect(posts).toEqual([]);
  });
});
