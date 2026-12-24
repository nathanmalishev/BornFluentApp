import { beforeEach, describe, expect, it, vi } from 'vitest';
import { installFetchMock } from '../test/utils';
import { testDictionaryFile } from '../test/fixtures';

describe('loadDictionaryJson', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('merges DB-only custom dictionary entries from the mobile API', async () => {
    const custom = {
      id: 1_000_069,
      simplified: '你好',
      traditional: '你好',
      pinyin: 'nǐ hǎo',
      definitions: ['hello'],
      hskLevel: 1,
      pos: null,
      frequencyRank: null,
      audioKey: 'seed/audio/words/custom.mp3',
    };

    installFetchMock({
      api: ({ path }) =>
        path === '/api/v1/dictionary'
          ? { version: 'v1', entries: [...testDictionaryFile.entries, custom] }
          : undefined,
    });

    const { loadDictionaryJson } = await import('./catalog');
    const entries = await loadDictionaryJson();

    expect(entries.find((entry) => entry.id === custom.id)?.simplified).toBe('你好');
    expect(entries).toHaveLength(testDictionaryFile.entries.length + 1);
  });

  it('falls back to the bundled dictionary when the server dictionary is unavailable', async () => {
    installFetchMock({ api: () => undefined });

    const { loadDictionaryJson } = await import('./catalog');
    const entries = await loadDictionaryJson();

    expect(entries).toHaveLength(testDictionaryFile.entries.length);
  });
});
