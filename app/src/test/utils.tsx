/**
 * Shared test harness: renders the app at a route with a mocked fetch layer
 * serving the fixture catalog/dictionary and an in-memory mock API.
 */
import { act, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AppProvider } from '../lib/store';
import { PlayerProvider } from '../lib/audio/PlayerProvider';
import { AppRoutes } from '../App';
import { kvSet, clearAllData } from '../lib/db';
import { setApiBaseUrl, setAuthToken, getAuthToken } from '../lib/api';
import { __resetMediaStoreForTests } from '../lib/mediaStore';
import { cleanup } from '@testing-library/react';
import { testCatalog, testDictionaryFile, testDictionary } from './fixtures';

export interface MockApiHandler {
  (req: { method: string; path: string; query: URLSearchParams; body: any; headers: Record<string, string> }): any | undefined;
}

export interface FetchMockOptions {
  api?: MockApiHandler;
  catalog?: any;
  dictionary?: any;
  signedIn?: boolean;
}

let fetchInstalled = false;
let currentApiHandler: MockApiHandler | null = null;
const realFetch = globalThis.fetch?.bind(globalThis);

export function installFetchMock(opts: FetchMockOptions = {}): void {
  currentApiHandler = opts.api || null;
  const json = (data: any, status = 200) =>
    new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
  const handler = async (input: any, init?: any): Promise<Response> => {
    const url = typeof input === 'string' ? input : input.url || String(input);
    const method = (init?.method || (typeof input === 'object' && input.method) || 'GET').toUpperCase();
    let path = url;
    let query = new URLSearchParams();
    try {
      const u = new URL(url, 'http://localhost');
      path = u.pathname;
      query = u.searchParams;
    } catch {
      /* ignore */
    }
    if (path === '/content/catalog.json') return json(opts.catalog || testCatalog);
    if (path === '/content/dictionary.json') return json(opts.dictionary || testDictionaryFile);
    if (path.startsWith('/api/v1/media/')) {
      return new Response(new Blob(['ID3fake-mp3-bytes'], { type: 'audio/mpeg' }), {
        status: 200,
        headers: { 'Content-Type': 'audio/mpeg' },
      });
    }
    if (path.startsWith('/api/')) {
      let body: any = undefined;
      if (init?.body && typeof init.body === 'string') {
        try {
          body = JSON.parse(init.body);
        } catch {
          body = init.body;
        }
      }
      const headers: Record<string, string> = {};
      if (init?.headers) {
        for (const [k, v] of Object.entries(init.headers)) headers[k.toLowerCase()] = String(v);
      }
      const result = currentApiHandler?.({
        method,
        path,
        query,
        body,
        headers,
      });
      if (result !== undefined) {
        if (result && typeof result === 'object' && '__status' in result) {
          return json(result.body, result.__status);
        }
        return json(result);
      }
      return json({ error: { code: 'not_found', message: `No mock for ${method} ${path}` } }, 404);
    }
    if (realFetch) return realFetch(input, init);
    throw new Error(`Unmocked fetch: ${url}`);
  };
  (globalThis as any).fetch = handler;
  fetchInstalled = true;
}

export function defaultApiMock(opts: { signedIn?: boolean } = {}): MockApiHandler {
  const user = {
    id: 1,
    username: 'demo',
    credits: 150,
    termsAcceptedAt: '2026-01-01T00:00:00Z',
    createdAt: '2026-01-01T00:00:00Z',
  };
  let signedIn = opts.signedIn ?? true;
  let upvotes = new Set<number>();
  return ({ method, path, body }) => {
    if (path === '/api/v1/auth/login' && method === 'POST') {
      signedIn = true;
      return { token: 'test-token', user: { ...user, username: body?.username || 'demo' } };
    }
    if (path === '/api/v1/auth/register' && method === 'POST') {
      signedIn = true;
      return { token: 'test-token', user: { ...user, username: body?.username || 'new_user' } };
    }
    if (path === '/api/v1/auth/session' && method === 'DELETE') {
      signedIn = false;
      return { __status: 204, body: undefined };
    }
    if (path === '/api/v1/me' && method === 'GET') {
      if (!signedIn) return { __status: 401, body: { error: { code: 'unauthorized', message: 'Not signed in' } } };
      return { user, settings: null };
    }
    if (path === '/api/v1/sync' && method === 'GET') {
      if (!signedIn) return { __status: 401, body: { error: { code: 'unauthorized', message: 'Not signed in' } } };
      return {
        revision: 0,
        settings: null,
        wordProgress: [],
        categories: [],
        storyProgress: [],
        listeningMisses: [],
        votes: [],
      };
    }
    if (path === '/api/v1/sync' && method === 'POST') {
      return { revision: 1, applied: 0, serverState: { revision: 1, settings: null, wordProgress: [], categories: [], storyProgress: [], listeningMisses: [], votes: [] } };
    }
    if (path === '/api/v1/community/stories' && method === 'GET') {
      return { stories: [], liked: [] };
    }
    if (path === '/api/v1/community/liked' && method === 'GET') {
      return { stories: [] };
    }
    if (path === '/api/v1/community/levels' && method === 'GET') {
      return { levels: [] };
    }
    if (/^\/api\/v1\/community\/stories\/\d+\/upvote$/.test(path) && method === 'POST') {
      const id = Number(path.split('/')[5]);
      const has = upvotes.has(id);
      if (has) upvotes.delete(id);
      else upvotes.add(id);
      return { upvoted: !has, upvotes_count: has ? 0 : 1 };
    }
    if (path === '/api/v1/custom/options' && method === 'GET') {
      return {
        voices: [
          { id: 'zh-CN-XiaoxiaoNeural', label: 'Xiaoxiao (Female)' },
          { id: 'zh-CN-YunxiNeural', label: 'Yunxi (Male)' },
        ],
        maxStoryTokens: { min: 30, max: 500, default: 90 },
        creditCostPerToken: 1,
      };
    }
    if (path === '/api/v1/custom/word-list/validate' && method === 'POST') {
      return { recognized: [], unrecognized: [], hskLevelHint: { suggested: null, words: [] } };
    }
    if (path === '/api/v1/custom/requests' && method === 'GET') {
      return { requests: [], credits: 150 };
    }
    if (path === '/api/v1/listening/misses' && method === 'GET') {
      return { missed_counts: {}, focus_sentence_ids: [] };
    }
    if (path === '/api/v1/listening/grade' && method === 'POST') {
      return { score: 100, passed: true };
    }
    if (path === '/api/v1/practice/config' && method === 'GET') {
      return { enabled: false };
    }
    return undefined;
  };
}

export interface RenderAppOptions extends FetchMockOptions {
  route?: string;
  /** Persisted local state overrides (stored in IndexedDB before boot). */
  state?: Record<string, any>;
  /** Extra IndexedDB kv records seeded before boot (e.g. daily challenge). */
  extraKv?: Record<string, unknown>;
  /** Keep existing IndexedDB data to simulate an app reload. */
  preserveData?: boolean;
}

export async function renderApp(opts: RenderAppOptions = {}) {
  const { route = '/', state = {} } = opts;
  cleanup();
  setApiBaseUrl('http://api.test');
  __resetMediaStoreForTests();
  if (!opts.preserveData) {
    await clearAllData().catch(() => undefined);
  }
  localStorage.clear();
  setAuthToken(null);
  if (opts.extraKv) {
    for (const [key, value] of Object.entries(opts.extraKv)) {
      await kvSet(key, value);
    }
  }
  if (opts.signedIn) {
    setAuthToken('test-token');
    const persisted = {
      schemaVersion: 1,
      sessionToken: 'test-token',
      user: {
        id: 1,
        username: 'demo',
        credits: 150,
        termsAcceptedAt: '2026-01-01T00:00:00Z',
        createdAt: '2026-01-01T00:00:00Z',
      },
      settings: {},
      wordProgress: {},
      storyProgress: {},
      categories: [],
      listeningMisses: {},
      offline: { autoCacheStories: true, vocabDownload: { status: 'idle', downloaded: 0, total: 0, failed: 0, updatedAt: null } },
      ...state,
    };
    await kvSet('app-state-v1', persisted);
  } else if (Object.keys(state).length > 0) {
    const persisted = {
      schemaVersion: 1,
      sessionToken: null,
      user: null,
      settings: {},
      wordProgress: {},
      storyProgress: {},
      categories: [],
      listeningMisses: {},
      offline: { autoCacheStories: true, vocabDownload: { status: 'idle', downloaded: 0, total: 0, failed: 0, updatedAt: null } },
      ...state,
    };
    await kvSet('app-state-v1', persisted);
  } else {
    await kvSet('app-state-v1', undefined);
  }
  installFetchMock({ ...opts, api: opts.api || defaultApiMock({ signedIn: opts.signedIn }) });
  const utils = render(
    <MemoryRouter initialEntries={[route]}>
      <AppProvider>
        <PlayerProvider>
          <AppRoutes />
        </PlayerProvider>
      </AppProvider>
    </MemoryRouter>,
  );
  await waitFor(
    () => {
      const splash = document.querySelector('[data-boot-splash="true"]');
      if (splash) throw new Error('still booting');
      const routeLoading = document.querySelector('[data-route-loading="true"]');
      if (routeLoading) throw new Error('route loading');
    },
    { timeout: 5000 },
  );
  await act(async () => {
    await Promise.resolve();
  });
  return utils;
}

export { testCatalog, testDictionaryFile, testDictionary, screen, waitFor };
