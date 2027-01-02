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
import { setApiBaseUrl, setApiLanguage, setAuthToken, getAuthToken } from '../lib/api';
import { __resetCatalogForTests } from '../lib/catalog';
import { __resetMediaStoreForTests } from '../lib/mediaStore';
import { normalizeLanguage, type LanguageCode } from '../lib/languages';
import { cleanup } from '@testing-library/react';
import {
  testCatalog,
  testDictionaryFile,
  testDictionary,
  testRuCatalog,
  testRuDictionaryFile,
  testRuForms,
  testRuStories,
  testRuDictionary,
  testRuCommunityStories,
  testEsCatalog,
  testEsDictionaryFile,
  testEsForms,
  testEsStories,
  testEsDictionary,
  testEsCommunityStories,
  testFrCatalog,
  testFrDictionaryFile,
  testFrForms,
  testFrStories,
  testFrDictionary,
  testFrCommunityStories,
} from './fixtures';

export interface MockApiHandler {
  (req: { method: string; path: string; query: URLSearchParams; body: any; headers: Record<string, string> }): any | undefined;
}

export interface FetchMockOptions {
  api?: MockApiHandler;
  catalog?: any;
  dictionary?: any;
  ruCatalog?: any;
  ruDictionary?: any;
  ruForms?: any;
  esCatalog?: any;
  esDictionary?: any;
  esForms?: any;
  frCatalog?: any;
  frDictionary?: any;
  frForms?: any;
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
    if (path === '/content/ru/catalog.json') return json(opts.ruCatalog || testRuCatalog);
    if (path === '/content/ru/dictionary.json')
      return json(opts.ruDictionary || testRuDictionaryFile);
    if (path === '/content/ru/forms.json') return json(opts.ruForms || testRuForms);
    if (path === '/content/es/catalog.json') return json(opts.esCatalog || testEsCatalog);
    if (path === '/content/es/dictionary.json')
      return json(opts.esDictionary || testEsDictionaryFile);
    if (path === '/content/es/forms.json') return json(opts.esForms || testEsForms);
    if (path === '/content/fr/catalog.json') return json(opts.frCatalog || testFrCatalog);
    if (path === '/content/fr/dictionary.json')
      return json(opts.frDictionary || testFrDictionaryFile);
    if (path === '/content/fr/forms.json') return json(opts.frForms || testFrForms);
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
  const customRequests: any[] = [];
  let nextCustomRequestId = 1;
  const ruFormsByNormalized = new Map(
    Object.entries(testRuForms.forms).map(([form, id]) => [form, id as number]),
  );
  const stripAccents = (value: string) =>
    value.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const esFormsByNormalized = new Map(
    Object.entries(testEsForms.forms).map(([form, id]) => [form.toLowerCase(), id as number]),
  );
  const esFormsByAccentless = new Map(
    Object.entries(testEsForms.forms).map(([form, id]) => [
      stripAccents(form.toLowerCase()),
      id as number,
    ]),
  );
  const frFormsByNormalized = new Map(
    Object.entries(testFrForms.forms).map(([form, id]) => [
      form.trim().toLowerCase().normalize('NFC'),
      id as number,
    ]),
  );
  const frFormsByAccentless = new Map(
    Object.entries(testFrForms.forms).map(([form, id]) => [
      stripAccents(form.trim().toLowerCase().normalize('NFC')),
      id as number,
    ]),
  );
  return ({ method, path, body, query }) => {
    const language = normalizeLanguage(query?.get('language')) ?? 'zh';
    const isRu = language === 'ru';
    const isEs = language === 'es';
    const isFr = language === 'fr';
    const isCefr = isRu || isEs || isFr;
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
        tags: [],
        categories: [],
        storyProgress: [],
        listeningMisses: [],
        votes: [],
      };
    }
    if (path === '/api/v1/sync' && method === 'POST') {
      return { revision: 1, applied: 0, serverState: { revision: 1, settings: null, wordProgress: [], tags: [], categories: [], storyProgress: [], listeningMisses: [], votes: [] } };
    }
    if (path === '/api/v1/community/stories' && method === 'GET') {
      return {
        stories: isRu
          ? testRuCommunityStories
          : isEs
            ? testEsCommunityStories
            : isFr
              ? testFrCommunityStories
              : [],
        liked: [],
      };
    }
    if (path === '/api/v1/community/liked' && method === 'GET') {
      return { stories: [] };
    }
    if (path === '/api/v1/community/levels' && method === 'GET') {
      if (!isCefr) return { levels: [] };
      const stories = isFr ? testFrStories : isEs ? testEsStories : testRuStories;
      return {
        levels: [1, 2, 3, 4, 5, 6].map((level) => ({
          level,
          count: stories.filter((s) => s.hskLevel === level).length,
        })),
      };
    }
    if (/^\/api\/v1\/community\/stories\/\d+\/upvote$/.test(path) && method === 'POST') {
      const id = Number(path.split('/')[5]);
      const has = upvotes.has(id);
      if (has) upvotes.delete(id);
      else upvotes.add(id);
      return { upvoted: !has, upvotes_count: has ? 0 : 1 };
    }
    if (path === '/api/v1/custom/options' && method === 'GET') {
      if (isRu) {
        return {
          voices: [
            { id: 'ru-RU-SvetlanaNeural', label: 'Svetlana · warm female' },
            { id: 'ru-RU-DariyaNeural', label: 'Dariya · clear female' },
            { id: 'ru-RU-DmitryNeural', label: 'Dmitry · male' },
          ],
          maxStoryTokens: { min: 30, max: 500, default: 90 },
          creditCostPerToken: 1,
        };
      }
      if (isEs) {
        return {
          voices: [
            { id: 'es-ES-ElviraNeural', label: 'Elvira · warm female' },
            { id: 'es-ES-XimenaNeural', label: 'Ximena · clear female' },
            { id: 'es-ES-AlvaroNeural', label: 'Álvaro · friendly male' },
          ],
          maxStoryTokens: { min: 30, max: 500, default: 90 },
          creditCostPerToken: 1,
        };
      }
      if (isFr) {
        return {
          voices: [
            { id: 'fr-FR-DeniseNeural', label: 'Denise · warm female' },
            { id: 'fr-FR-EloiseNeural', label: 'Eloise · clear female' },
            { id: 'fr-FR-HenriNeural', label: 'Henri · friendly male' },
          ],
          maxStoryTokens: { min: 30, max: 500, default: 90 },
          creditCostPerToken: 1,
        };
      }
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
      if (!isCefr) {
        return { recognized: [], unrecognized: [], hskLevelHint: { suggested: null, words: [] } };
      }
      const text = typeof body?.text === 'string' ? body.text : '';
      const words = (
        isFr
          ? text.split(/[^\p{Script=Latin}\p{M}]+/u)
          : text.split(/[,\n;]+/).flatMap((part) => part.trim().split(/\s+/))
      )
        .map((word) => word.trim())
        .filter(Boolean);
      const recognized: string[] = [];
      const unrecognized: string[] = [];
      const details: { word: string; level: number }[] = [];
      const formsLookup = isRu ? ruFormsByNormalized : isFr ? frFormsByNormalized : esFormsByNormalized;
      const accentlessLookup = isFr ? frFormsByAccentless : esFormsByAccentless;
      const dictionary = isRu ? testRuDictionary : isFr ? testFrDictionary : testEsDictionary;
      for (const word of words) {
        const lower = word.trim().toLowerCase();
        const id = isRu
          ? formsLookup.get(lower.replace(/ё/g, 'е'))
          : formsLookup.get(lower) ?? accentlessLookup.get(stripAccents(lower));
        const entry = id != null ? dictionary.find((item) => item.id === id) : null;
        if (entry) {
          recognized.push(word);
          details.push({ word, level: entry.hskLevel ?? 1 });
        } else {
          unrecognized.push(word);
        }
      }
      const levels = details.map((d) => d.level);
      return {
        recognized,
        unrecognized,
        hskLevelHint: {
          suggested: levels.length ? Math.max(...levels) : null,
          words: details,
          message: null,
        },
      };
    }
    if (path === '/api/v1/custom/requests' && method === 'POST') {
      const request = {
        id: nextCustomRequestId++,
        title: body?.title ?? null,
        kind: body?.kind ?? 'prompt',
        format: body?.format ?? 'story',
        prompt: body?.prompt ?? null,
        hskLevel: Number(body?.hsk_level ?? body?.hskLevel ?? (isCefr ? 1 : 3)),
        maxStoryTokens: Number(body?.max_story_tokens ?? body?.maxStoryTokens ?? 90),
        creditsCharged: Number(body?.max_story_tokens ?? body?.maxStoryTokens ?? 90),
        vocabPreference: body?.vocab_preference ?? body?.vocabPreference ?? 'level',
        voice:
          body?.voice ??
          (isFr
            ? 'fr-FR-DeniseNeural'
            : isEs
              ? 'es-ES-ElviraNeural'
              : isRu
                ? 'ru-RU-SvetlanaNeural'
                : 'zh-CN-XiaoxiaoNeural'),
        wordList: Array.isArray(body?.word_list) ? body.word_list : [],
        categoryId: body?.category_id ?? body?.categoryId ?? null,
        status: 'queued',
        error: null,
        storyId: null,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
        language,
      };
      customRequests.push(request);
      const { language: _hidden, ...wire } = request;
      return { request: wire };
    }
    if (path === '/api/v1/custom/requests' && method === 'GET') {
      return {
        requests: customRequests
          .filter((request) => request.language === language)
          .map(({ language: _hidden, ...wire }) => wire),
        credits: 150,
      };
    }
    if (path === '/api/v1/listening/misses' && method === 'GET') {
      if (isCefr) {
        return {
          missed_counts: { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0, '6': 0 },
          focus_sentence_ids: [],
        };
      }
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
  /** Simulate a fresh install with no persisted study-language choice. */
  freshInstall?: boolean;
  /** Persisted study-language preference (defaults to legacy-chosen zh). */
  language?: LanguageCode;
}

export async function renderApp(opts: RenderAppOptions = {}) {
  const { route = '/', state = {} } = opts;
  const preferredLanguage: LanguageCode = opts.language || 'zh';
  cleanup();
  setApiBaseUrl('http://api.test');
  setApiLanguage(preferredLanguage);
  __resetCatalogForTests();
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
  const languageFields = {
    preferredLanguage,
    languageChosen: opts.freshInstall ? false : true,
  };
  if (opts.signedIn) {
    setAuthToken('test-token');
    const persisted = {
      schemaVersion: 1,
      ...languageFields,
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
      tags: [],
      listeningMisses: {},
      offline: { autoCacheStories: true, vocabDownload: { status: 'idle', downloaded: 0, total: 0, failed: 0, updatedAt: null } },
      ...state,
    };
    await kvSet('app-state-v1', persisted);
  } else if (opts.freshInstall) {
    if (!opts.preserveData) await kvSet('app-state-v1', undefined);
  } else if (Object.keys(state).length > 0) {
    const persisted = {
      schemaVersion: 1,
      ...languageFields,
      sessionToken: null,
      user: null,
      settings: {},
      wordProgress: {},
      storyProgress: {},
      tags: [],
      listeningMisses: {},
      offline: { autoCacheStories: true, vocabDownload: { status: 'idle', downloaded: 0, total: 0, failed: 0, updatedAt: null } },
      ...state,
    };
    await kvSet('app-state-v1', persisted);
  } else if (!opts.preserveData) {
    await kvSet('app-state-v1', {
      schemaVersion: 2,
      ...languageFields,
      sessionToken: null,
      user: null,
      settings: {},
      wordProgress: {},
      storyProgress: {},
      tags: [],
      listeningMisses: {},
      customDictionaryEntries: [],
      offline: {
        autoCacheStories: true,
        vocabDownload: { status: 'idle', downloaded: 0, total: 0, failed: 0, updatedAt: null },
      },
    });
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

export {
  testCatalog,
  testDictionaryFile,
  testDictionary,
  testRuCatalog,
  testRuDictionaryFile,
  testRuStories,
  testRuDictionary,
  testEsCatalog,
  testEsDictionaryFile,
  testEsForms,
  testEsStories,
  testEsDictionary,
  testEsCommunityStories,
  testFrCatalog,
  testFrDictionaryFile,
  testFrForms,
  testFrStories,
  testFrDictionary,
  testFrCommunityStories,
  screen,
  waitFor,
};
