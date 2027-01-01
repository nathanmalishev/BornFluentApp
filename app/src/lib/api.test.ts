// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

interface LoadOptions {
  native?: boolean;
  platform?: 'ios' | 'android' | 'web';
}

async function loadApi({ native = false, platform = 'web' }: LoadOptions = {}) {
  vi.resetModules();
  vi.doMock('@capacitor/core', () => ({
    Capacitor: {
      isNativePlatform: () => native,
      getPlatform: () => platform,
    },
  }));
  const mod = await import('./api');
  return mod as typeof import('./api');
}

afterEach(() => {
  vi.doUnmock('@capacitor/core');
  vi.resetModules();
});

describe('api base URL defaults', () => {
  it('uses same-origin requests on web', async () => {
    const { getApiBaseUrl, apiUrl, mediaUrl } = await loadApi({ platform: 'web' });
    expect(getApiBaseUrl()).toBe('');
    expect(apiUrl('/api/v1/community/stories')).toBe('/api/v1/community/stories');
    expect(mediaUrl('seed/audio/test.mp3')).toBe('/api/v1/media/seed/audio/test.mp3');
  });

  it('defaults iOS to the deployed HTTPS API, not the local mock', async () => {
    const { getApiBaseUrl, apiUrl, PRODUCTION_API_BASE_URL } = await loadApi({
      native: true,
      platform: 'ios',
    });
    expect(PRODUCTION_API_BASE_URL).toBe('https://bornfluent.app');
    expect(getApiBaseUrl()).toBe('https://bornfluent.app');
    expect(getApiBaseUrl()).not.toContain('localhost');
    expect(apiUrl('/api/v1/community/stories')).toBe(
      'https://bornfluent.app/api/v1/community/stories',
    );
  });

  it('defaults Android to the deployed HTTPS API, not the emulator mock', async () => {
    const { getApiBaseUrl, apiUrl } = await loadApi({ native: true, platform: 'android' });
    expect(getApiBaseUrl()).toBe('https://bornfluent.app');
    expect(getApiBaseUrl()).not.toContain('10.0.2.2');
    expect(apiUrl('/api/v1/community/stories')).toBe(
      'https://bornfluent.app/api/v1/community/stories',
    );
  });

  it('honours build-time API overrides and strips trailing slashes', async () => {
    const { resolveApiBaseUrl, PRODUCTION_API_BASE_URL } = await loadApi();

    expect(
      resolveApiBaseUrl({ envBaseUrl: 'http://localhost:8787/', native: true }),
    ).toBe('http://localhost:8787');
    expect(
      resolveApiBaseUrl({ envBaseUrl: ' http://10.0.2.2:8787/// ', native: true }),
    ).toBe('http://10.0.2.2:8787');
    expect(
      resolveApiBaseUrl({ envBaseUrl: 'http://127.0.0.1:8787/', native: false }),
    ).toBe('http://127.0.0.1:8787');

    // Empty/whitespace overrides fall back to the platform default.
    for (const envBaseUrl of ['', '   ', null, undefined]) {
      expect(resolveApiBaseUrl({ envBaseUrl, native: true })).toBe(PRODUCTION_API_BASE_URL);
      expect(resolveApiBaseUrl({ envBaseUrl, native: false })).toBe('');
    }
  });

  it('setApiBaseUrl normalizes trailing slashes for built URLs', async () => {
    const { setApiBaseUrl, apiUrl, mediaUrl } = await loadApi();
    setApiBaseUrl('http://api.test/');
    expect(apiUrl('/api/v1/community/stories')).toBe(
      'http://api.test/api/v1/community/stories',
    );
    expect(mediaUrl('seed/audio/test.mp3')).toBe(
      'http://api.test/api/v1/media/seed/audio/test.mp3',
    );
  });
});

describe('api language query construction', () => {
  it('omits language for Chinese and appends language=ru for all /api/v1 calls', async () => {
    const {
      setApiBaseUrl,
      setApiLanguage,
      getApiLanguage,
      withApiLanguage,
      apiRequestUrl,
      mediaUrl,
    } = await loadApi();
    setApiBaseUrl('http://api.test');
    setApiLanguage('zh');
    expect(getApiLanguage()).toBe('zh');
    expect(withApiLanguage('/api/v1/catalog')).toBe('/api/v1/catalog');
    expect(withApiLanguage('/api/v1/media/seed/a.mp3')).toBe('/api/v1/media/seed/a.mp3');

    setApiLanguage('ru-RU');
    expect(getApiLanguage()).toBe('ru');
    expect(withApiLanguage('/api/v1/catalog')).toBe('/api/v1/catalog?language=ru');
    expect(withApiLanguage('/api/v1/dictionary')).toBe('/api/v1/dictionary?language=ru');
    expect(withApiLanguage('/api/v1/me')).toBe('/api/v1/me?language=ru');
    expect(withApiLanguage('/api/v1/sync')).toBe('/api/v1/sync?language=ru');
    expect(withApiLanguage('/api/v1/media-manifest')).toBe(
      '/api/v1/media-manifest?language=ru',
    );
    expect(withApiLanguage('/api/v1/community/stories')).toBe(
      '/api/v1/community/stories?language=ru',
    );
    expect(withApiLanguage('/api/v1/community/stories?level=2')).toBe(
      '/api/v1/community/stories?level=2&language=ru',
    );
    expect(withApiLanguage('/api/v1/custom/requests?limit=10')).toBe(
      '/api/v1/custom/requests?limit=10&language=ru',
    );
    expect(withApiLanguage('/api/v1/listening/misses')).toBe(
      '/api/v1/listening/misses?language=ru',
    );
    expect(withApiLanguage('/api/v1/practice/assess')).toBe(
      '/api/v1/practice/assess?language=ru',
    );
    expect(apiRequestUrl('/api/v1/me')).toBe('http://api.test/api/v1/me?language=ru');
    // Media file URLs stay key-based with no language query.
    expect(withApiLanguage('/api/v1/media/ru/seed/audio/a.mp3')).toBe(
      '/api/v1/media/ru/seed/audio/a.mp3',
    );
    expect(mediaUrl('ru/seed/audio/a.mp3')).toBe(
      'http://api.test/api/v1/media/ru/seed/audio/a.mp3',
    );

    setApiLanguage('unknown');
    expect(getApiLanguage()).toBe('zh');
    expect(withApiLanguage('/api/v1/catalog')).toBe('/api/v1/catalog');
  });

  it('appends language=es for Spanish, preserves existing query/hash, and normalizes aliases', async () => {
    const {
      setApiBaseUrl,
      setApiLanguage,
      getApiLanguage,
      withApiLanguage,
      apiRequestUrl,
      mediaUrl,
    } = await loadApi();
    setApiBaseUrl('http://api.test');
    setApiLanguage('es');
    expect(getApiLanguage()).toBe('es');
    expect(withApiLanguage('/api/v1/catalog')).toBe('/api/v1/catalog?language=es');
    expect(withApiLanguage('/api/v1/dictionary')).toBe('/api/v1/dictionary?language=es');
    expect(withApiLanguage('/api/v1/me')).toBe('/api/v1/me?language=es');
    expect(withApiLanguage('/api/v1/sync')).toBe('/api/v1/sync?language=es');
    expect(withApiLanguage('/api/v1/media-manifest')).toBe(
      '/api/v1/media-manifest?language=es',
    );
    expect(withApiLanguage('/api/v1/community/stories?level=2')).toBe(
      '/api/v1/community/stories?level=2&language=es',
    );
    expect(withApiLanguage('/api/v1/custom/requests?limit=10')).toBe(
      '/api/v1/custom/requests?limit=10&language=es',
    );
    expect(withApiLanguage('/api/v1/listening/misses')).toBe(
      '/api/v1/listening/misses?language=es',
    );
    // Existing query/hash are preserved; an existing language param is replaced.
    expect(withApiLanguage('/api/v1/catalog?level=2#chapter-1')).toBe(
      '/api/v1/catalog?level=2&language=es#chapter-1',
    );
    expect(withApiLanguage('/api/v1/catalog#top')).toBe('/api/v1/catalog?language=es#top');
    expect(withApiLanguage('/api/v1/catalog?language=zh')).toBe(
      '/api/v1/catalog?language=es',
    );
    expect(apiRequestUrl('/api/v1/me')).toBe('http://api.test/api/v1/me?language=es');
    // Media file URLs stay key-based with no language query.
    expect(withApiLanguage('/api/v1/media/es/seed/audio/a.mp3')).toBe(
      '/api/v1/media/es/seed/audio/a.mp3',
    );
    expect(mediaUrl('es/seed/audio/a.mp3')).toBe(
      'http://api.test/api/v1/media/es/seed/audio/a.mp3',
    );
    // Non-API paths are untouched.
    expect(withApiLanguage('/health')).toBe('/health');

    // Chinese omits the parameter again, and an explicit language argument works.
    setApiLanguage('zh');
    expect(getApiLanguage()).toBe('zh');
    expect(withApiLanguage('/api/v1/catalog')).toBe('/api/v1/catalog');
    expect(withApiLanguage('/api/v1/catalog', 'es')).toBe('/api/v1/catalog?language=es');
    expect(withApiLanguage('/api/v1/catalog', 'zh')).toBe('/api/v1/catalog');
    expect(apiRequestUrl('/api/v1/me')).toBe('http://api.test/api/v1/me');

    // Locale/alias inputs normalize to es.
    for (const alias of ['es-ES', 'ES', 'spanish', 'español', 'espanol', 'castellano']) {
      setApiLanguage(alias);
      expect(getApiLanguage(), alias).toBe('es');
      expect(withApiLanguage('/api/v1/catalog'), alias).toBe(
        '/api/v1/catalog?language=es',
      );
    }
    setApiLanguage('unknown');
    expect(getApiLanguage()).toBe('zh');
    expect(withApiLanguage('/api/v1/catalog')).toBe('/api/v1/catalog');
  });

  it('request() uses language=es while mediaUrl does not', async () => {
    const { setApiBaseUrl, setApiLanguage, api, mediaUrl } = await loadApi();
    setApiBaseUrl('http://api.test');
    setApiLanguage('es-ES');
    const seen: string[] = [];
    const original = globalThis.fetch;
    globalThis.fetch = (async (input: any) => {
      seen.push(String(input));
      return new Response(JSON.stringify({ token: 't', user: { id: 1 }, version: 'v1', keys: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as any;
    try {
      await api.login({ username: 'demo', password: 'password1234' });
      await api.mediaManifest();
      expect(seen[0]).toBe('http://api.test/api/v1/auth/login?language=es');
      expect(seen[1]).toBe('http://api.test/api/v1/media-manifest?language=es');
      expect(mediaUrl('es/seed/audio/a.mp3')).toBe(
        'http://api.test/api/v1/media/es/seed/audio/a.mp3',
      );
    } finally {
      globalThis.fetch = original;
    }
  });

  it('supports explicit per-request language without mutating the global language', async () => {
    const { setApiBaseUrl, setApiLanguage, getApiLanguage, api } = await loadApi();
    setApiBaseUrl('http://api.test');
    setApiLanguage('zh');
    const seen: string[] = [];
    const original = globalThis.fetch;
    globalThis.fetch = (async (input: any) => {
      seen.push(String(input));
      return new Response(
        JSON.stringify({
          revision: 1,
          applied: 0,
          serverState: {
            revision: 1,
            settings: null,
            wordProgress: [],
            storyProgress: [],
            listeningMisses: [],
            votes: [],
          },
          user: { id: 1 },
          settings: null,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as any;
    try {
      await api.postSync({ wordProgress: [] }, { language: 'es' });
      expect(seen[0]).toBe('http://api.test/api/v1/sync?language=es');
      expect(getApiLanguage()).toBe('zh');
      await api.postSync({ wordProgress: [] });
      expect(seen[1]).toBe('http://api.test/api/v1/sync');
      await api.getSync({ language: 'es' });
      expect(seen[2]).toBe('http://api.test/api/v1/sync?language=es');
      await api.me({ language: 'es' });
      expect(seen[3]).toBe('http://api.test/api/v1/me?language=es');
      expect(getApiLanguage()).toBe('zh');
    } finally {
      globalThis.fetch = original;
    }
  });

  it('request() uses the language-scoped URL while mediaUrl does not', async () => {
    const { setApiBaseUrl, setApiLanguage, api, mediaUrl } = await loadApi();
    setApiBaseUrl('http://api.test');
    setApiLanguage('ru');
    const seen: string[] = [];
    const original = globalThis.fetch;
    globalThis.fetch = (async (input: any) => {
      seen.push(String(input));
      return new Response(JSON.stringify({ token: 't', user: { id: 1 } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as any;
    try {
      await api.login({ username: 'demo', password: 'password1234' });
      await api.mediaManifest();
      expect(seen[0]).toBe('http://api.test/api/v1/auth/login?language=ru');
      expect(seen[1]).toBe('http://api.test/api/v1/media-manifest?language=ru');
      expect(mediaUrl('ru/seed/audio/a.mp3')).toBe(
        'http://api.test/api/v1/media/ru/seed/audio/a.mp3',
      );
    } finally {
      globalThis.fetch = original;
    }
  });
});
