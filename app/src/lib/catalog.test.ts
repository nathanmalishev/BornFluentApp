import { beforeEach, describe, expect, it, vi } from 'vitest';
import { installFetchMock } from '../test/utils';
import { testDictionaryFile } from '../test/fixtures';

describe('dictionary loading', () => {
  beforeEach(() => {
    vi.resetModules();
    localStorage.clear();
  });

  it('loads the bundled dictionary without waiting on the mobile API', async () => {
    installFetchMock({ api: () => undefined });

    const { loadDictionaryJson } = await import('./catalog');
    const entries = await loadDictionaryJson();

    expect(entries).toHaveLength(testDictionaryFile.entries.length);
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

    const { loadDictionaryJson, loadServerDictionaryEntries, mergeDictionaryEntries } =
      await import('./catalog');
    const bundled = await loadDictionaryJson();
    const server = await loadServerDictionaryEntries();
    expect(server).not.toBeNull();
    const entries = mergeDictionaryEntries(bundled, server || []);

    expect(entries.find((entry) => entry.id === custom.id)?.simplified).toBe('你好');
    expect(entries).toHaveLength(testDictionaryFile.entries.length + 1);
  });

  it('returns the bundled array unchanged when server entries are identical', async () => {
    const { loadDictionaryJson, mergeDictionaryEntries } = await import('./catalog');
    const bundled = await loadDictionaryJson();
    const clone = JSON.parse(JSON.stringify(bundled));
    expect(mergeDictionaryEntries(bundled, clone)).toBe(bundled);
  });

  it('returns an empty server list when the dictionary endpoint is unavailable', async () => {
    installFetchMock({ api: () => undefined });

    const { loadServerDictionaryEntries } = await import('./catalog');
    expect(await loadServerDictionaryEntries()).toEqual([]);
  });

  it('loads Russian content and forms with language-scoped caches and metadata', async () => {
    const ruCatalog = {
      schemaVersion: 1,
      language: 'ru',
      generatedAt: null,
      stories: [
        { id: 1, slug: 'ru1-1', titleZh: 'Моя семья', titleEn: 'My Family', chapters: [] },
      ],
    };
    const ruDictionary = {
      schemaVersion: 1,
      language: 'ru',
      entries: [
        {
          id: 1,
          simplified: 'я',
          traditional: null,
          pinyin: 'я́',
          definitions: ['I'],
          hskLevel: 1,
          pos: 'pronoun',
          frequencyRank: 1,
          audioKey: null,
        },
      ],
    };
    installFetchMock({
      api: ({ path, query }) =>
        path === '/api/v1/dictionary' && query.get('language') === 'ru'
          ? { version: 'ru-v1', entries: [{ ...ruDictionary.entries[0], id: 999 }] }
          : undefined,
      ruCatalog,
      ruDictionary,
      ruForms: {
        schemaVersion: 1,
        forms: { 'меня': 1, 'по-русски': 2 },
      },
    });

    const {
      buildCatalogIndex,
      buildDictionaryIndex,
      loadCatalogJson,
      loadDictionaryJson,
      loadFormsIndex,
      loadServerDictionaryEntries,
    } = await import('./catalog');

    const zhCatalog = await loadCatalogJson('zh');
    const ruCatalogLoaded = await loadCatalogJson('ru');
    expect(zhCatalog.stories[0].slug).not.toBe('ru1-1');
    expect(ruCatalogLoaded.stories[0].slug).toBe('ru1-1');
    expect(buildCatalogIndex(ruCatalogLoaded, 'ru').language).toBe('ru');
    expect(buildCatalogIndex(zhCatalog, 'zh').language).toBe('zh');

    const ruEntries = await loadDictionaryJson('ru');
    expect(ruEntries[0].simplified).toBe('я');
    expect(ruEntries[0].pinyin).toBe('я́');
    expect(buildDictionaryIndex(ruEntries, 'ru').language).toBe('ru');

    const forms = await loadFormsIndex('ru');
    expect(forms.language).toBe('ru');
    expect(forms.lookup('меня')).toBe(1);
    expect(forms.lookup(' МЕНЯ ')).toBe(1);
    expect(forms.lookup('по-русски')).toBe(2);
    expect(forms.lookup('unknown')).toBeNull();

    const server = await loadServerDictionaryEntries('ru');
    expect(server?.[0].id).toBe(999);
    expect(localStorage.getItem('bf:server-dictionary-etag:ru')).toBeNull();
  });

  it('caches DB-only entries for offline/subsequent boots', async () => {
    const custom = {
      id: 1_000_070,
      simplified: '再见',
      traditional: '再見',
      pinyin: 'zàijiàn',
      definitions: ['goodbye'],
      hskLevel: 1,
      pos: null,
      frequencyRank: null,
      audioKey: null,
    };
    installFetchMock({
      api: ({ path }) =>
        path === '/api/v1/dictionary' ? { version: 'v1', entries: [custom] } : undefined,
    });

    const { loadServerDictionaryEntries, loadCachedServerDictionaryEntries } =
      await import('./catalog');
    await loadServerDictionaryEntries();
    expect(await loadCachedServerDictionaryEntries()).toEqual([custom]);
  });
});
