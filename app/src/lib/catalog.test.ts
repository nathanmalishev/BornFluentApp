import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Catalog } from './types';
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

describe('bundled catalog mobile-ID contract', () => {
  const zh = JSON.parse(
    readFileSync(resolve(process.cwd(), 'public/content/catalog.json'), 'utf8'),
  ) as Catalog;
  const ru = JSON.parse(
    readFileSync(resolve(process.cwd(), 'public/content/ru/catalog.json'), 'utf8'),
  ) as Catalog;

  it('keeps legacy Chinese story order and sentence anchors stable', async () => {
    const { buildCatalogIndex } = await import('./catalog');
    const index = buildCatalogIndex(zh, 'zh');

    expect(zh.stories).toHaveLength(156);
    expect(zh.stories.map((story) => story.id)).toEqual(
      Array.from({ length: 156 }, (_, i) => i + 1),
    );
    expect(index.storyBySlug.get('authored-hsk2-04')?.id).toBe(37);
    expect(index.storyBySlug.get('authored-hsk2-08')?.id).toBe(41);
    expect(index.storyBySlug.get('hsk3-7')?.id).toBe(102);
    expect(index.storyBySlug.get('hsk9-2')?.id).toBe(121);

    expect(index.sentenceStory.get(3_701_001)?.sentence.zhText).toBe('李君，你去过上海吗？');
    expect(index.sentenceStory.get(4_101_001)?.sentence.zhText).toBe('今天天气真热！');
    expect(index.sentenceStory.get(10_202_004)?.sentence.zhText).toBe(
      '你回来了！快坐下，饭马上就好。',
    );
    expect(index.sentenceStory.get(12_102_004)?.sentence.zhText).toBe(
      '老人没有停下，继续寻找，终于在学校操场旁边看见一个中年男子。',
    );

    // New stories are appended after the legacy prefix.
    expect(index.storyBySlug.get('hsk1-10')?.id).toBe(124);
  });

  it('keeps legacy Russian story order and the first sentence anchor stable', async () => {
    const { buildCatalogIndex } = await import('./catalog');
    const index = buildCatalogIndex(ru, 'ru');

    expect(ru.stories.map((story) => story.slug)).toEqual([
      'ru3-1',
      'ru3-2',
      'ru4-1',
      'ru4-2',
      'ru4-3',
      'ru5-1',
      'ru5-2',
      'ru6-2',
      'ru6-3',
    ]);
    expect(ru.stories.map((story) => story.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(index.chapterById.get(101)?.chapter.id).toBe(101);
    expect(index.sentenceStory.get(101_001)?.sentence.zhText).toBe(
      'Вчера вечером я шла домой по тихой улице и думала о своей жизни.',
    );
  });
});

describe('Spanish forms and content loading', () => {
  it('normalizes Spanish forms by trim/lowercase/NFC while preserving accents', async () => {
    const esForms = {
      schemaVersion: 1,
      language: 'es',
      forms: { soy: 7, cómo: 44, como: 26, 'niño': 10 },
    };
    const requested: string[] = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input: any) => {
      const url = typeof input === 'string' ? input : input?.url || String(input);
      requested.push(url);
      if (url === '/content/es/forms.json') {
        return new Response(JSON.stringify(esForms), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('not found', { status: 404 });
    }) as any;
    try {
      const {
        __resetCatalogForTests,
        buildFormsIndex,
        loadFormsIndex,
        normalizeFormKey,
      } = await import('./catalog');
      __resetCatalogForTests();
      const forms = await loadFormsIndex('es');
      expect(requested).toContain('/content/es/forms.json');
      expect(forms.language).toBe('es');
      expect(forms.lookup('soy')).toBe(7);
      expect(forms.lookup(' SOY ')).toBe(7);
      expect(forms.lookup('cómo')).toBe(44);
      expect(forms.lookup('co\u0301mo')).toBe(44);
      expect(forms.lookup('como')).toBe(26);
      expect(forms.lookup('nino')).toBeNull();
      expect(forms.lookup('niño')).toBe(10);
      expect(forms.lookup('casa')).toBeNull();

      expect(normalizeFormKey(' Mamá ', 'es')).toBe('mamá');
      expect(normalizeFormKey(' Ёлка ', 'ru')).toBe('елка');
      expect(normalizeFormKey(' ABC ', 'zh')).toBe('abc');
      const built = buildFormsIndex({ 'café': 1, cafe: 2 }, 'es');
      expect(built.lookup('café')).toBe(1);
      expect(built.lookup('cafe')).toBe(2);
      // zh has no formsPath, so the lookup resolves to an empty index.
      const zh = await loadFormsIndex('zh');
      expect(zh.forms.size).toBe(0);
      expect(zh.lookup('soy')).toBeNull();
      __resetCatalogForTests();
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
