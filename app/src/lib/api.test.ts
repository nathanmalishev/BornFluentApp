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
    expect(PRODUCTION_API_BASE_URL).toBe('https://bornfluent.fly.dev');
    expect(getApiBaseUrl()).toBe('https://bornfluent.fly.dev');
    expect(getApiBaseUrl()).not.toContain('localhost');
    expect(apiUrl('/api/v1/community/stories')).toBe(
      'https://bornfluent.fly.dev/api/v1/community/stories',
    );
  });

  it('defaults Android to the deployed HTTPS API, not the emulator mock', async () => {
    const { getApiBaseUrl, apiUrl } = await loadApi({ native: true, platform: 'android' });
    expect(getApiBaseUrl()).toBe('https://bornfluent.fly.dev');
    expect(getApiBaseUrl()).not.toContain('10.0.2.2');
    expect(apiUrl('/api/v1/community/stories')).toBe(
      'https://bornfluent.fly.dev/api/v1/community/stories',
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
