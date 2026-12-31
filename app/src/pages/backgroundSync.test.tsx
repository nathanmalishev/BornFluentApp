import { describe, expect, it } from 'vitest';
import { fireEvent } from '@testing-library/react';
import { defaultApiMock, renderApp, waitFor, type MockApiHandler } from '../test/utils';

// Shared test harness calls `indexedDB.deleteDatabase` while connections opened
// by earlier tests in this file remain open, which blocks fake-indexeddb.
(indexedDB as any).deleteDatabase = () => undefined;

const PAST = new Date(Date.now() - 60_000).toISOString();
const FUTURE = new Date(Date.now() + 86_400_000).toISOString();

function wordProgress(
  dictionaryEntryId: number,
  status: string,
  opts: { dueAt?: string | null; updatedAt?: string } = {},
) {
  return {
    dictionaryEntryId,
    status,
    dueAt:
      opts.dueAt !== undefined
        ? opts.dueAt
        : status === 'learning' || status === 'needs_practice'
          ? PAST
          : null,
    intervalDays: 0,
    easeFactor: 2.5,
    reps: 0,
    lapses: 0,
    knownStreak: 0,
    lastReviewedAt: null,
    tagIds: [],
    referenceSentenceId: null,
    updatedAt: opts.updatedAt ?? new Date().toISOString(),
  };
}

describe('background API sync', () => {
  it('pulls the latest progress from the API when entering the Vocab section', async () => {
    const base = defaultApiMock({ signedIn: true });
    const calls: Array<{ method: string; path: string }> = [];
    let remoteReady = false;
    const remoteWord = wordProgress(14, 'known', {
      dueAt: null,
      updatedAt: new Date(Date.now() + 120_000).toISOString(),
    });
    const api: MockApiHandler = (req) => {
      calls.push({ method: req.method, path: req.path });
      if (req.path === '/api/v1/sync' && req.method === 'GET') {
        return {
          revision: remoteReady ? 2 : 0,
          settings: null,
          wordProgress: remoteReady ? [remoteWord] : [],
          tags: [],
          categories: [],
          storyProgress: [],
          listeningMisses: [],
          votes: [],
        };
      }
      return base(req);
    };

    await renderApp({
      route: '/',
      signedIn: true,
      api,
      state: {
        wordProgress: {
          '14': wordProgress(14, 'needs_practice', {
            updatedAt: '2020-01-01T00:00:00.000Z',
          }),
        },
      },
    });

    // Let the boot-time pull settle, then mark the server as having newer data.
    await waitFor(() =>
      expect(calls.some((c) => c.method === 'GET' && c.path === '/api/v1/sync')).toBe(true),
    );
    await new Promise((resolve) => setTimeout(resolve, 20));
    remoteReady = true;
    calls.length = 0;

    fireEvent.click(document.getElementById('nav-vocab')!);

    await waitFor(() => {
      expect(
        calls.some((c) => c.method === 'GET' && c.path === '/api/v1/sync'),
      ).toBe(true);
    });
    await waitFor(() => {
      expect(document.getElementById('known-count')?.textContent).toBe('1');
    });
  });

  it('switches to the Vocab screen immediately and refreshes counts in the background', async () => {
    const base = defaultApiMock({ signedIn: true });
    const calls: Array<{ method: string; path: string }> = [];
    let remoteReady = false;
    const remoteWord = wordProgress(14, 'known', {
      dueAt: null,
      updatedAt: new Date(Date.now() + 120_000).toISOString(),
    });
    const api: MockApiHandler = (req) => {
      calls.push({ method: req.method, path: req.path });
      if (req.path === '/api/v1/sync' && req.method === 'GET') {
        return {
          revision: remoteReady ? 2 : 0,
          settings: null,
          wordProgress: remoteReady ? [remoteWord] : [],
          tags: [],
          categories: [],
          storyProgress: [],
          listeningMisses: [],
          votes: [],
        };
      }
      return base(req);
    };

    await renderApp({
      route: '/',
      signedIn: true,
      api,
      state: {
        wordProgress: {
          '14': wordProgress(14, 'needs_practice', {
            updatedAt: '2020-01-01T00:00:00.000Z',
          }),
        },
      },
    });

    await waitFor(() =>
      expect(calls.some((c) => c.method === 'GET' && c.path === '/api/v1/sync')).toBe(true),
    );
    await new Promise((resolve) => setTimeout(resolve, 20));
    remoteReady = true;
    calls.length = 0;

    fireEvent.click(document.getElementById('nav-vocab')!);

    // Screen changes synchronously: no loading fallback and no waiting on the API.
    expect(document.querySelector('[data-route-loading="true"]')).toBeNull();
    expect(document.getElementById('vocab-page')).not.toBeNull();
    expect(document.getElementById('known-count')?.textContent).toBe('0');

    // The refresh still runs in the background and updates the counts.
    await waitFor(() => {
      expect(calls.some((c) => c.method === 'GET' && c.path === '/api/v1/sync')).toBe(true);
    });
    await waitFor(() => {
      expect(document.getElementById('known-count')?.textContent).toBe('1');
    });
  });

  it('sends marked vocabulary words to the API asynchronously', async () => {
    const base = defaultApiMock({ signedIn: true });
    const posts: any[] = [];
    const api: MockApiHandler = (req) => {
      if (req.path === '/api/v1/sync' && req.method === 'POST') {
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
          '14': wordProgress(14, 'needs_practice'),
        },
      },
    });

    await waitFor(() => expect(document.getElementById('mark-known-14')).not.toBeNull());
    fireEvent.click(document.getElementById('mark-known-14')!);

    await waitFor(() => {
      const rows = posts.flatMap((body) => body.wordProgress || []);
      const row = rows.find((item: any) => item.dictionaryEntryId === 14);
      expect(row).toBeTruthy();
      expect(row.status).toBe('known');
    });
  });

  it('keeps queued updates while offline and flushes them in the background when back online', async () => {
    const base = defaultApiMock({ signedIn: true });
    const posts: any[] = [];
    const api: MockApiHandler = (req) => {
      if (req.path === '/api/v1/sync' && req.method === 'POST') {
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
          '14': wordProgress(14, 'needs_practice'),
        },
      },
    });

    await waitFor(() => expect(document.getElementById('mark-known-14')).not.toBeNull());
    window.dispatchEvent(new Event('offline'));
    await new Promise((resolve) => setTimeout(resolve, 20));
    posts.length = 0;

    fireEvent.click(document.getElementById('mark-known-14')!);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(posts).toHaveLength(0);

    window.dispatchEvent(new Event('online'));
    await waitFor(() => {
      const rows = posts.flatMap((body) => body.wordProgress || []);
      expect(rows.some((item: any) => item.dictionaryEntryId === 14 && item.status === 'known')).toBe(
        true,
      );
    });
  });
});
