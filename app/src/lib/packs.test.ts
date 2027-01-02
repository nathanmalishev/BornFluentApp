import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setApiBaseUrl, setApiLanguage } from './api';
import {
  __resetMediaStoreForTests,
  __setBackupExclusionImplForTests,
  cachedKeysForPack,
  checkStorageQuota,
  clearMediaCache,
  downloadMediaKeys,
  excludePackMediaFromBackup,
  fetchAndCache,
  initMediaStore,
  isCached,
  removeKeysFromCache,
} from './mediaStore';
import {
  __resetPacksForTests,
  communityStoryPackDescriptor,
  communityStoryPackKeys,
  deriveNumberPackKeys,
  getMediaManifest,
  getPackStatus,
  installPack,
  listAvailablePacks,
  listPackStatuses,
  numberPackDescriptor,
  packVersion,
  removeOrphanedCommunityPacks,
  removePack,
  resolvePackFiles,
  validateMediaManifest,
  validatePackDescriptor,
} from './packs';
import { clearAllData, getAllPackRecords, getPackRecord, kvGet, kvSet } from './db';
import { listNumberRounds } from './numbers';
import { numberAudioKey } from './numberAudio';
import { testEsCommunityStories, testStories } from '../test/fixtures';
import type { CommunityStory } from './types';

const repoRoot = path.resolve(process.cwd(), '..');

const realFetch = globalThis.fetch?.bind(globalThis);
let fetchCalls: string[] = [];

function installMediaFetch(opts: { failKey?: string } = {}) {
  fetchCalls = [];
  (globalThis as any).fetch = vi.fn(async (input: any) => {
    const url = typeof input === 'string' ? input : input.url;
    fetchCalls.push(url);
    if (opts.failKey && url.includes(opts.failKey)) {
      return new Response('nope', { status: 500 });
    }
    return new Response(new Blob([`audio:${url}`], { type: 'audio/mpeg' }), {
      status: 200,
      headers: { 'Content-Type': 'audio/mpeg' },
    });
  });
}

async function reset() {
  await clearMediaCache().catch(() => undefined);
  await clearAllData().catch(() => undefined);
  __resetMediaStoreForTests();
  __resetPacksForTests();
  try {
    await caches.delete('bornfluent-media-v1');
  } catch {
    /* ignore */
  }
  installMediaFetch();
  setApiBaseUrl('http://api.test');
  setApiLanguage('zh');
  await initMediaStore();
}

beforeEach(async () => {
  await reset();
});

afterEach(() => {
  __setBackupExclusionImplForTests(null);
  if (realFetch) (globalThis as any).fetch = realFetch;
  // Restore any navigator.storage stub.
  try {
    delete (navigator as any).storage;
  } catch {
    /* ignore */
  }
});

describe('mediaStore pack helpers', () => {
  it('downloads media keys with byte progress, cancels, and resumes', async () => {
    const keys = ['seed/audio/pack/a.mp3', 'seed/audio/pack/b.mp3', 'seed/audio/pack/c.mp3'];
    const progress: Array<{ downloaded: number; bytes: number; total: number }> = [];
    const controller = new AbortController();
    const partial = await downloadMediaKeys(keys.slice(0, 2), {
      concurrency: 1,
      signal: controller.signal,
      onProgress: (p) => {
        progress.push({ downloaded: p.downloaded, bytes: p.bytes, total: p.total });
        if (p.downloaded === 1) controller.abort();
      },
    });
    expect(partial.aborted).toBe(true);
    expect(partial.downloaded).toBe(1);
    expect(partial.bytes).toBeGreaterThan(0);
    expect(progress[progress.length - 1].total).toBe(2);

    // Resume with the full list: already-cached file is skipped.
    const callsBefore = fetchCalls.length;
    const full = await downloadMediaKeys(keys, { concurrency: 2 });
    expect(full).toMatchObject({ downloaded: 3, failed: 0, total: 3, aborted: false });
    expect(full.bytes).toBeGreaterThan(0);
    expect(fetchCalls.length - callsBefore).toBe(2);
    expect(cachedKeysForPack(keys)).toHaveLength(3);

    // Removing keys cleans both cache and index.
    const removed = await removeKeysFromCache(keys.slice(0, 2));
    expect(removed).toBe(2);
    expect(isCached(keys[0])).toBe(false);
    expect(isCached(keys[2])).toBe(true);
  });

  it('reports quota rejection from storage estimate and cache writes', async () => {
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: {
        estimate: async () => ({ quota: 1000, usage: 900 }),
        persist: async () => true,
      },
    });
    const quota = await checkStorageQuota(200);
    expect(quota).toMatchObject({ ok: false, availableBytes: 100, reason: 'quota' });
    expect((await checkStorageQuota(50, { margin: 1 })).ok).toBe(true);

    delete (navigator as any).storage;
    const realCaches = globalThis.caches;
    (globalThis as any).caches = {
      ...realCaches,
      open: async () => ({
        put: async () => {
          const err = new Error('quota exceeded');
          err.name = 'QuotaExceededError';
          throw err;
        },
      }),
    };
    try {
      const result = await downloadMediaKeys(['seed/audio/pack/quota.mp3'], { concurrency: 1 });
      expect(result.quotaExceeded).toBe(true);
      expect(result.error).toContain('storage');
      expect(isCached('seed/audio/pack/quota.mp3')).toBe(false);
    } finally {
      (globalThis as any).caches = realCaches;
    }
  });

  it('calls the backup exclusion hook (web/default safe no-op)', async () => {
    expect(await excludePackMediaFromBackup()).toBe(false);
    const hook = vi.fn(async () => true);
    __setBackupExclusionImplForTests(hook);
    expect(await excludePackMediaFromBackup()).toBe(true);
    expect(hook).toHaveBeenCalledTimes(1);
  });
});

describe('pack catalog and manifests', () => {
  it('derives number pack keys covering every number round variant used by games', () => {
    const keys = new Set(deriveNumberPackKeys());
    expect(keys.size).toBeGreaterThan(100);
    for (const level of ['easy', 'medium', 'hard'] as const) {
      for (const round of listNumberRounds(level, 7, 10)) {
        expect(keys.has(numberAudioKey(round.zhText))).toBe(true);
        for (const variant of round.variants) {
          expect(keys.has(numberAudioKey(variant))).toBe(true);
        }
      }
    }
    const descriptor = numberPackDescriptor();
    expect(descriptor.packId).toBe('numbers');
    expect(descriptor.type).toBe('numbers');
    expect(descriptor.fileCount).toBe(keys.size);
    expect(descriptor.totalBytes).toBe(0);
    expect(validatePackDescriptor(descriptor)).toEqual([]);
  });

  it('derives Spanish number pack keys from the es/seed number audio namespace', () => {
    setApiLanguage('es');
    const keys = deriveNumberPackKeys('es');
    expect(keys.length).toBe(369);
    expect(keys.every((key) => key.startsWith('es/seed/audio/numbers/'))).toBe(true);
    // Every derived key matches a pre-generated Spanish number clip.
    for (const key of keys) {
      const rel = key.replace(/^es\/seed\//, '');
      expect(fs.existsSync(path.join(repoRoot, 'content/es/seed', rel))).toBe(true);
    }
    const descriptor = numberPackDescriptor(null, 'es');
    expect(descriptor.packId).toBe('numbers-es');
    expect(descriptor.meta?.language).toBe('es');
  });

  it('derives French number pack keys from the fr/seed number audio namespace', () => {
    setApiLanguage('fr');
    const keys = deriveNumberPackKeys('fr');
    expect(keys.length).toBe(369);
    expect(keys.every((key) => key.startsWith('fr/seed/audio/numbers/'))).toBe(true);
    for (const key of keys) {
      const rel = key.replace(/^fr\/seed\//, '');
      expect(fs.existsSync(path.join(repoRoot, 'content/fr/seed', rel))).toBe(true);
    }
    const descriptor = numberPackDescriptor(null, 'fr');
    expect(descriptor.packId).toBe('numbers-fr');
    expect(descriptor.meta?.language).toBe('fr');
  });

  it('derives community story keys from story audio plus cover', () => {
    const story = { ...testStories[0], coverKey: 'seed/covers/story.jpg' };
    const keys = communityStoryPackKeys(story);
    expect(keys).toContain('seed/covers/story.jpg');
    expect(keys.some((key) => key.includes('/audio/'))).toBe(true);
    const entry: CommunityStory = {
      story,
      author_username: 'demo',
      word_list: [],
      upvotes_count: 1,
      upvoted: false,
      created_at: '2026-01-01T00:00:00Z',
    };
    const descriptor = communityStoryPackDescriptor(entry);
    expect(descriptor.packId).toBe(`community-story-${story.id}`);
    expect(descriptor.title).toBe(story.titleEn || story.titleZh);
    expect(descriptor.meta).toMatchObject({ storyId: story.id, authorUsername: 'demo' });
  });

  it('filters keys through a manifest, falls back without one, and validates entries', () => {
    const numberKeys = deriveNumberPackKeys();
    const keyA = numberKeys[0];
    const keyB = numberKeys[1];
    const manifest = validateMediaManifest({
      version: 'v2',
      keys: [
        { key: keyA, bytes: 10, sha256: 'a'.repeat(64) },
        { key: keyA, bytes: 99 },
        { key: 'seed/../bad.mp3', bytes: 5 },
        { key: keyB, bytes: -1, sha256: 'nothex' },
        { key: '', bytes: 1 },
      ],
    });
    expect(manifest.keys).toEqual([
      { key: keyA, bytes: 10, sha256: 'a'.repeat(64) },
      { key: keyB },
    ]);
    expect(resolvePackFiles([keyA, 'seed/missing.mp3', keyB], manifest)).toEqual([
      { key: keyA, bytes: 10, sha256: 'a'.repeat(64) },
      { key: keyB },
    ]);
    expect(resolvePackFiles([keyA, 'seed/missing.mp3'])).toEqual([
      { key: keyA },
      { key: 'seed/missing.mp3' },
    ]);
    const withManifest = numberPackDescriptor(manifest);
    expect(withManifest.files.length).toBeLessThanOrEqual(2);
    expect(withManifest.totalBytes).toBe(10);
  });

  it('bumps pack version when file sha/bytes change', () => {
    const base = [{ key: 'seed/a.mp3', bytes: 10, sha256: 'a'.repeat(64) }];
    const v1 = packVersion('numbers', base);
    const v2 = packVersion('numbers', [{ ...base[0], sha256: 'b'.repeat(64) }]);
    const v3 = packVersion('numbers', [{ ...base[0], bytes: 11 }]);
    expect(v1).not.toBe(v2);
    expect(v2).not.toBe(v3);
    expect(packVersion('numbers', [...base])).toBe(v1);
  });

  it('caches the manifest with TTL + ETag revalidation', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce({
        manifest: { version: 'v1', keys: [{ key: 'seed/a.mp3', bytes: 5 }] },
        etag: 'etag-1',
        notModified: false,
      })
      .mockResolvedValueOnce({ manifest: null, etag: 'etag-1', notModified: true });
    const now = 1_000_000;
    const first = await getMediaManifest({ fetcher, now, ttlMs: 1000 });
    expect(first?.version).toBe('v1');
    expect(fetcher).toHaveBeenCalledTimes(1);
    // Within TTL -> cached, no fetch.
    await getMediaManifest({ fetcher, now: now + 500, ttlMs: 1000 });
    expect(fetcher).toHaveBeenCalledTimes(1);
    // TTL expired -> fetcher called; 304 reuses cached manifest.
    const revalidated = await getMediaManifest({ fetcher, now: now + 2000, ttlMs: 1000 });
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(revalidated?.version).toBe('v1');
    // Simulate persisted cache read (fresh module cache cleared).
    __resetPacksForTests();
    const failing = vi.fn().mockRejectedValue(new Error('offline'));
    const fallback = await getMediaManifest({ fetcher: failing, now: now + 1000, ttlMs: 1000 });
    expect(fallback?.version).toBe('v1');
    expect(failing).toHaveBeenCalled();
  });

  it('lists pack statuses with empty/available/update state', async () => {
    const manifest = validateMediaManifest({
      version: 'v1',
      keys: [{ key: deriveNumberPackKeys()[0], bytes: 12 }],
    });
    const packs = listAvailablePacks({ manifest, stories: [] });
    expect(packs.map((p) => p.packId)).toEqual(['numbers']);
    const statuses = await listPackStatuses({ manifest, stories: [] });
    expect(statuses[0]).toMatchObject({ installed: false, updateAvailable: false });
    const descriptor = packs[0];
    await kvSet('noop', 1);
    // Install manually then check status flips to installed.
    installMediaFetch();
    await installPack(descriptor);
    const installed = await getPackStatus('numbers', { manifest, stories: [] });
    expect(installed?.installed).toBe(true);
    expect(installed?.updateAvailable).toBe(false);
  });
});

describe('pack install / update / remove lifecycle', () => {
  it('installs a pack with backup exclusion, updates and cleans stale files, then removes', async () => {
    const hook = vi.fn(async () => true);
    __setBackupExclusionImplForTests(hook);
    const descriptor = {
      packId: 'test-pack',
      type: 'community-story' as const,
      title: 'Test pack',
      version: 1,
      totalBytes: 0,
      fileCount: 2,
      files: [{ key: 'seed/audio/pack/one.mp3' }, { key: 'seed/audio/pack/two.mp3' }],
      meta: { storyId: 99 },
    };
    const installed = await installPack(descriptor);
    expect(installed.status).toBe('installed');
    expect(hook).toHaveBeenCalledTimes(1);
    const record = await getPackRecord('test-pack');
    expect(record?.files).toEqual(['seed/audio/pack/one.mp3', 'seed/audio/pack/two.mp3']);
    expect(record?.bytes).toBeGreaterThan(0);
    expect(isCached('seed/audio/pack/one.mp3')).toBe(true);

    // Update replaces one key (stale key removed, new key downloaded, version bumped).
    const updated = await installPack({
      ...descriptor,
      version: 2,
      files: [{ key: 'seed/audio/pack/one.mp3' }, { key: 'seed/audio/pack/three.mp3' }],
    });
    expect(updated.status).toBe('installed');
    expect(updated.record?.version).toBe(2);
    expect(isCached('seed/audio/pack/two.mp3')).toBe(false);
    expect(isCached('seed/audio/pack/three.mp3')).toBe(true);
    expect(isCached('seed/audio/pack/one.mp3')).toBe(true);

    // Aborted install cleans newly downloaded partial files and keeps old record.
    const controller = new AbortController();
    controller.abort();
    const aborted = await installPack(
      {
        ...descriptor,
        version: 3,
        files: [{ key: 'seed/audio/pack/four.mp3' }],
      },
      { signal: controller.signal },
    );
    expect(aborted.status).toBe('aborted');
    expect(isCached('seed/audio/pack/four.mp3')).toBe(false);
    expect((await getPackRecord('test-pack'))?.version).toBe(2);

    // Remove clears cached files and metadata.
    expect(await removePack('test-pack')).toBe(true);
    expect(await getPackRecord('test-pack')).toBeUndefined();
    expect(isCached('seed/audio/pack/one.mp3')).toBe(false);
    expect(isCached('seed/audio/pack/three.mp3')).toBe(false);
    expect(await removePack('test-pack')).toBe(false);
  });

  it('rejects installs when quota preflight fails', async () => {
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: {
        estimate: async () => ({ quota: 100, usage: 90 }),
        persist: async () => true,
      },
    });
    const before = fetchCalls.length;
    const result = await installPack({
      packId: 'small-pack',
      type: 'numbers',
      title: 'Small',
      version: 1,
      totalBytes: 1000,
      fileCount: 1,
      files: [{ key: 'seed/audio/pack/small.mp3', bytes: 1000 }],
    });
    expect(result.status).toBe('quota');
    expect(fetchCalls.length).toBe(before);
    expect(await getPackRecord('small-pack')).toBeUndefined();
  });

  it('reports failed downloads as error without writing a pack record', async () => {
    installMediaFetch({ failKey: 'broken.mp3' });
    const result = await installPack({
      packId: 'broken-pack',
      type: 'numbers',
      title: 'Broken',
      version: 1,
      totalBytes: 0,
      fileCount: 1,
      files: [{ key: 'seed/audio/pack/broken.mp3' }],
    });
    expect(result.status).toBe('error');
    expect(result.error).toContain('failed');
    expect(await getPackRecord('broken-pack')).toBeUndefined();
  });

  it('scopes Russian manifest cache and pack IDs and hides the number pack', async () => {
    setApiLanguage('ru');
    const manifest = validateMediaManifest({
      version: 'ru-v1',
      keys: [
        { key: 'ru/seed/audio/ru1-4/chapter-1.mp3', bytes: 100 },
        { key: 'ru/seed/covers/ru1-4.svg', bytes: 50 },
      ],
    });
    expect(listAvailablePacks({ manifest, stories: [] })).toEqual([]);

    const story = {
      ...testStories[0],
      id: 1,
      language: 'ru' as const,
      coverKey: 'ru/seed/covers/ru1-4.svg',
      coverUrl: null,
      chapters: [
        {
          ...testStories[0].chapters[0],
          audioKey: 'ru/seed/audio/ru1-4/chapter-1.mp3',
          sentences: testStories[0].chapters[0].sentences.map((sentence) => ({
            ...sentence,
            audioKey: 'ru/seed/audio/ru1-4/chapter-1/sentence-1.mp3',
            englishAudioKey: null,
          })),
        },
      ],
    };
    const entry = {
      story,
      author_username: 'demo',
      word_list: ['дом'],
      upvotes_count: 0,
      upvoted: false,
      created_at: '2026-01-01T00:00:00Z',
    };
    expect(communityStoryPackKeys(story)).toEqual(
      expect.arrayContaining([
        'ru/seed/audio/ru1-4/chapter-1.mp3',
        'ru/seed/audio/ru1-4/chapter-1/sentence-1.mp3',
        'ru/seed/covers/ru1-4.svg',
      ]),
    );
    const descriptor = communityStoryPackDescriptor(entry, manifest);
    expect(descriptor.packId).toBe('community-story-ru-1');
    expect(descriptor.subtitle).toBe('Community story · A1');
    expect(descriptor.files.every((file) => file.key.startsWith('ru/seed/'))).toBe(true);
    expect(listAvailablePacks({ manifest, stories: [entry] }).map((p) => p.packId)).toEqual([
      'community-story-ru-1',
    ]);

    const fetcher = vi.fn().mockResolvedValue({
      manifest: { version: 'ru-v1', keys: manifest.keys },
      etag: 'ru-etag',
      notModified: false,
    });
    const first = await getMediaManifest({ fetcher, now: 1_000_000, ttlMs: 1000, force: true });
    expect(first?.version).toBe('ru-v1');
    setApiLanguage('zh');
    // A different language has its own manifest cache.
    const zhFetcher = vi.fn().mockResolvedValue({
      manifest: { version: 'zh-v1', keys: [] },
      etag: 'zh-etag',
      notModified: false,
    });
    const zh = await getMediaManifest({ fetcher: zhFetcher, now: 1_000_000, ttlMs: 1000 });
    expect(zhFetcher).toHaveBeenCalledTimes(1);
    expect(zh?.version).toBe('zh-v1');
  });

  it('scopes Spanish manifest cache and requests language=es', async () => {
    setApiLanguage('es');
    const manifestCalls: string[] = [];
    (globalThis as any).fetch = vi.fn(async (input: any) => {
      const url = typeof input === 'string' ? input : input.url;
      manifestCalls.push(url);
      return new Response(
        JSON.stringify({
          version: 'es-v1',
          keys: [
            { key: 'es/seed/audio/es1-1/chapter-1.mp3', bytes: 100 },
            { key: 'es/seed/covers/es1-1.svg', bytes: 50 },
          ],
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json', ETag: 'es-etag' },
        },
      );
    });

    const now = 1_000_000;
    const esManifest = await getMediaManifest({ force: true, now, ttlMs: 1000 });
    expect(esManifest?.version).toBe('es-v1');
    expect(manifestCalls).toEqual(['http://api.test/api/v1/media-manifest?language=es']);
    // Within TTL the es manifest is served from its own in-memory cache.
    const cachedEs = await getMediaManifest({ now: now + 500, ttlMs: 1000 });
    expect(cachedEs?.version).toBe('es-v1');
    expect(manifestCalls).toHaveLength(1);

    // A different language has its own manifest cache and KV slot.
    setApiLanguage('zh');
    const zhFetcher = vi.fn().mockResolvedValue({
      manifest: { version: 'zh-v1', keys: [] },
      etag: 'zh-etag',
      notModified: false,
    });
    const zhManifest = await getMediaManifest({ fetcher: zhFetcher, now, ttlMs: 1000 });
    expect(zhFetcher).toHaveBeenCalledTimes(1);
    expect(zhManifest?.version).toBe('zh-v1');

    // Switching back to es still has the es cache and does not fetch zh's entry.
    setApiLanguage('es');
    const failing = vi.fn().mockRejectedValue(new Error('offline'));
    const fromEsCache = await getMediaManifest({ fetcher: failing, now: now + 100, ttlMs: 1000 });
    expect(fromEsCache?.version).toBe('es-v1');
    expect(failing).not.toHaveBeenCalled();

    const esCached = (await kvGet('bf:media-manifest-v1:es')) as any;
    expect(esCached?.manifest?.version).toBe('es-v1');
    const zhCached = (await kvGet('bf:media-manifest-v1')) as any;
    expect(zhCached?.manifest?.version).toBe('zh-v1');
  });

  it('uses the captured language for the default manifest fetch across a mid-flight switch', async () => {
    const calls: string[] = [];
    (globalThis as any).fetch = vi.fn(async (input: any) => {
      const url = typeof input === 'string' ? input : input.url;
      calls.push(url);
      const version = url.includes('language=es') ? 'es-captured' : 'zh-captured';
      return new Response(
        JSON.stringify({ version, keys: [] }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json', ETag: version },
        },
      );
    });

    const now = 2_000_000;
    setApiLanguage('es');
    // Let getMediaManifest enter its async KV lookup, then switch the global
    // language before the default fetcher runs.
    const esPending = getMediaManifest({ now, ttlMs: 1000 });
    setApiLanguage('zh');
    const esManifest = await esPending;
    expect(esManifest?.version).toBe('es-captured');
    expect(calls[0]).toBe('http://api.test/api/v1/media-manifest?language=es');
    const esCached = (await kvGet('bf:media-manifest-v1:es')) as any;
    expect(esCached?.manifest?.version).toBe('es-captured');

    // Opposite direction: capture zh, switch to es before the fetch.
    __resetPacksForTests();
    setApiLanguage('zh');
    const zhPending = getMediaManifest({ now, ttlMs: 1000 });
    setApiLanguage('es');
    const zhManifest = await zhPending;
    expect(zhManifest?.version).toBe('zh-captured');
    expect(calls[1]).toBe('http://api.test/api/v1/media-manifest');
    const zhCached = (await kvGet('bf:media-manifest-v1')) as any;
    expect(zhCached?.manifest?.version).toBe('zh-captured');
  });

  it('validates es/seed manifest entries and lists Spanish packs', async () => {
    setApiLanguage('es');
    const entry = testEsCommunityStories[0];
    const story = entry.story;
    const storyKeys = communityStoryPackKeys(story);
    expect(storyKeys).toEqual(
      expect.arrayContaining([
        'es/seed/audio/es2-1/chapter-1.mp3',
        'es/seed/covers/es2-1.svg',
      ]),
    );
    const manifest = validateMediaManifest({
      version: 'es-v1',
      keys: [
        ...storyKeys.map((key) => ({ key, bytes: 10, sha256: 'a'.repeat(64) })),
        { key: storyKeys[0], bytes: 99 },
        { key: 'es/../escape.mp3', bytes: 1 },
        { key: '/es/seed/absolute.mp3', bytes: 1 },
        { key: '', bytes: 1 },
      ],
    });
    expect(manifest.keys.map((file) => file.key)).toEqual(storyKeys);
    expect(manifest.keys.every((file) => file.key.startsWith('es/seed/'))).toBe(true);
    expect(manifest.keys.every((file) => file.bytes === 10)).toBe(true);
    expect(
      resolvePackFiles(['es/seed/audio/es2-1/chapter-1.mp3', 'es/seed/missing.mp3'], manifest),
    ).toEqual([
      { key: 'es/seed/audio/es2-1/chapter-1.mp3', bytes: 10, sha256: 'a'.repeat(64) },
    ]);

    // Spanish enables number games, so a language-scoped numbers pack is offered for es.
    expect(listAvailablePacks({ manifest: null, stories: [] }).map((pack) => pack.packId)).toEqual([
      'numbers-es',
    ]);
    expect(
      listAvailablePacks({ manifest: null, stories: [] })[0].meta?.language,
    ).toBe('es');
    expect(
      listAvailablePacks({ manifest: null, stories: [] })[0].files.every((file) =>
        file.key.startsWith('es/seed/audio/numbers/'),
      ),
    ).toBe(true);
    expect(listAvailablePacks({ manifest, stories: [entry] }).map((pack) => pack.packId)).toEqual([
      'numbers-es',
      'community-story-es-9201',
    ]);
    const descriptor = communityStoryPackDescriptor(entry, manifest);
    expect(descriptor.packId).toBe('community-story-es-9201');
    expect(descriptor.title).toBe(story.titleEn || story.titleZh);
    expect(descriptor.subtitle).toBe('Community story · A2');
    expect(descriptor.files.every((file) => file.key.startsWith('es/seed/'))).toBe(true);
    expect(descriptor.meta).toMatchObject({ storyId: 9201, language: 'es' });
    expect(validatePackDescriptor(descriptor)).toEqual([]);

    // Russian keeps number games disabled, so no numbers pack is offered.
    setApiLanguage('ru');
    expect(listAvailablePacks({ manifest: null, stories: [] })).toEqual([]);
  });

  it('resolves ru/seed keys without a language query and tolerates null cover/audio', async () => {
    setApiLanguage('ru');
    const { resolveMedia, storyAudioKeys, isStoryCached } = await import('./mediaStore');
    const textOnly = {
      ...testStories[0],
      id: 2,
      coverKey: null,
      coverUrl: null,
      chapters: testStories[0].chapters.map((chapter) => ({
        ...chapter,
        audioKey: null,
        sentences: chapter.sentences.map((sentence) => ({
          ...sentence,
          audioKey: null,
          englishAudioKey: null,
        })),
      })),
    };
    expect(storyAudioKeys(textOnly)).toEqual([]);
    expect(isStoryCached(textOnly)).toBe(false);
    const resolved = await resolveMedia('ru/seed/covers/ru1-4.svg');
    expect(resolved.webUrl).toBe('http://api.test/api/v1/media/ru/seed/covers/ru1-4.svg');
    expect(resolved.webUrl).not.toContain('language=');
  });

  it('removes orphaned community packs when stories disappear from the catalog', async () => {
    const descriptor = communityStoryPackDescriptor({ ...testStories[0] });
    await installPack(descriptor);
    const descriptor2 = communityStoryPackDescriptor({
      ...testStories[1],
      id: 9001,
      slug: 'gone',
    });
    await installPack(descriptor2);
    const removed = await removeOrphanedCommunityPacks([testStories[0].id]);
    expect(removed).toEqual([`community-story-9001`]);
    expect((await getAllPackRecords()).map((r) => r.packId)).toEqual([
      `community-story-${testStories[0].id}`,
    ]);
  });
});
