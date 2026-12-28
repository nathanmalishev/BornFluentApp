import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cacheStory,
  cachedKeys,
  cachedSizeBytes,
  clearMediaCache,
  downloadOfflineLibrary,
  downloadVocabAudio,
  DOWNLOAD_BLOCKED_MESSAGE,
  fetchAndCache,
  initMediaStore,
  isCached,
  isStoryCached,
  removeCached,
  resolveMedia,
  __resetMediaStoreForTests,
} from './mediaStore';
import { setApiBaseUrl } from './api';
import { testStories, testDictionary } from '../test/fixtures';
import type { Story } from './types';

const realFetch = globalThis.fetch?.bind(globalThis);
let fetchCalls: string[] = [];
let failFetch = false;

function installMediaFetch() {
  fetchCalls = [];
  failFetch = false;
  (globalThis as any).fetch = vi.fn(async (input: any) => {
    const url = typeof input === 'string' ? input : input.url;
    fetchCalls.push(url);
    if (failFetch) throw new Error('network down');
    return new Response(new Blob([`audio:${url}`], { type: 'audio/mpeg' }), {
      status: 200,
      headers: { 'Content-Type': 'audio/mpeg' },
    });
  });
}

async function reset() {
  await clearMediaCache().catch(() => undefined);
  __resetMediaStoreForTests();
  try {
    await caches.delete('bornfluent-media-v1');
  } catch {
    /* ignore */
  }
  installMediaFetch();
  setApiBaseUrl('http://api.test');
  await initMediaStore();
}

beforeEach(async () => {
  await reset();
});

afterEach(() => {
  if (realFetch) (globalThis as any).fetch = realFetch;
});

describe('mediaStore offline cache', () => {
  it('downloads and caches a media key, then resolves it locally without refetching', async () => {
    const key = 'seed/audio/words/test-1.mp3';
    expect(isCached(key)).toBe(false);
    const remote = await resolveMedia(key);
    expect(remote.cached).toBe(false);
    expect(remote.webUrl).toBe(`http://api.test/api/v1/media/${key}`);

    const rec = await fetchAndCache(key);
    expect(rec.size).toBeGreaterThan(0);
    expect(isCached(key)).toBe(true);
    expect(fetchCalls.length).toBe(1);

    const local = await resolveMedia(key);
    expect(local.cached).toBe(true);
    expect(local.webUrl.startsWith('blob:')).toBe(true);
    expect(fetchCalls.length).toBe(1);

    // Fetching again is a no-op.
    await fetchAndCache(key);
    expect(fetchCalls.length).toBe(1);
  });

  it('still resolves cached media when the network is down', async () => {
    const key = 'seed/audio/test/chapter-1.mp3';
    await fetchAndCache(key);
    failFetch = true;
    const local = await resolveMedia(key);
    expect(local.cached).toBe(true);
    expect(local.webUrl.startsWith('blob:')).toBe(true);
    await expect(fetchAndCache('seed/audio/other.mp3')).rejects.toThrow('network down');
  });

  it('cacheStory downloads every audio file for a story', async () => {
    const story: Story = testStories[0];
    const progress: Array<[number, number]> = [];
    const result = await cacheStory(story, { concurrency: 2, onProgress: (d, t) => progress.push([d, t]) });
    expect(result.failed).toBe(0);
    expect(isStoryCached(story)).toBe(true);
    const expectedKeys = new Set<string>();
    for (const c of story.chapters) {
      if (c.audioKey) expectedKeys.add(c.audioKey);
      for (const s of c.sentences) {
        if (s.audioKey) expectedKeys.add(s.audioKey);
        if (s.englishAudioKey) expectedKeys.add(s.englishAudioKey);
      }
    }
    expect(fetchCalls.sort()).toEqual(
      Array.from(expectedKeys)
        .map((k) => `http://api.test/api/v1/media/${k}`)
        .sort(),
    );
    expect(progress[progress.length - 1]).toEqual([expectedKeys.size, expectedKeys.size]);
    expect(cachedSizeBytes(story)).toBeGreaterThan(0);

    // Second run downloads nothing.
    const before = fetchCalls.length;
    const again = await cacheStory(story);
    expect(again.cached).toBe(0);
    expect(fetchCalls.length).toBe(before);
  });

  it('removeCached deletes a single key and clearMediaCache wipes everything', async () => {
    const key = 'seed/audio/words/test-2.mp3';
    await fetchAndCache(key);
    expect(cachedKeys()).toContain(key);
    await removeCached(key);
    expect(isCached(key)).toBe(false);
    expect((await resolveMedia(key)).cached).toBe(false);

    await fetchAndCache('a.mp3');
    await fetchAndCache('b.mp3');
    await clearMediaCache();
    expect(cachedKeys()).toEqual([]);
    expect(cachedSizeBytes()).toBe(0);
  });

  it('downloadVocabAudio downloads a subset, reports progress and resumes', async () => {
    const keys = testDictionary.slice(0, 6).map((e) => e.audioKey!) as string[];
    const updates: number[] = [];
    const first = await downloadVocabAudio(keys.slice(0, 3), {
      concurrency: 2,
      onProgress: (p) => updates.push(p.downloaded),
    });
    expect(first).toMatchObject({ downloaded: 3, failed: 0, total: 3, aborted: false });
    expect(updates[updates.length - 1]).toBe(3);

    // Batched IndexedDB index writes are flushed by the time the download resolves.
    __resetMediaStoreForTests();
    await initMediaStore();
    expect(isCached(keys[0])).toBe(true);

    // Resume: first 3 already cached, only remaining 3 fetched.
    const callsBefore = fetchCalls.length;
    const second = await downloadVocabAudio(keys, { concurrency: 3 });
    expect(second).toMatchObject({ downloaded: 6, failed: 0, total: 6 });
    expect(fetchCalls.length - callsBefore).toBe(3);
    for (const k of keys) expect(isCached(k)).toBe(true);
  });

  it('downloadVocabAudio can be aborted mid-way', async () => {
    const keys = testDictionary.map((e) => e.audioKey!) as string[];
    const controller = new AbortController();
    controller.abort();
    const result = await downloadVocabAudio(keys, { signal: controller.signal, concurrency: 2 });
    expect(result.aborted).toBe(true);
    expect(fetchCalls.length).toBe(0);
    expect(result.downloaded).toBe(0);
  });

  it('counts failures without aborting the whole batch', async () => {
    (globalThis as any).fetch = vi.fn(async (input: any) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.includes('test-2')) return new Response('nope', { status: 500 });
      return new Response(new Blob(['ok'], { type: 'audio/mpeg' }), { status: 200 });
    });
    const keys = testDictionary.slice(0, 3).map((e) => e.audioKey!) as string[];
    const result = await downloadVocabAudio(keys, { concurrency: 1 });
    expect(result.failed).toBe(1);
    expect(result.downloaded).toBe(2);
    expect(isCached(keys[1])).toBe(false);
  });

  it('stops early with an error when every request fails (e.g. CORS)', async () => {
    (globalThis as any).fetch = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    const keys = testDictionary.map((e) => e.audioKey!) as string[];
    const result = await downloadVocabAudio(keys, { concurrency: 6 });
    expect(result.downloaded).toBe(0);
    expect(result.error).toBe(DOWNLOAD_BLOCKED_MESSAGE);
    expect(result.failed).toBeGreaterThanOrEqual(12);
    expect(result.failed).toBeLessThan(keys.length);
  });

  it('downloadOfflineLibrary downloads all official stories plus vocabulary and resumes', async () => {
    const vocabKeys = testDictionary.slice(0, 4).map((e) => e.audioKey!) as string[];
    const progress: Array<{ downloaded: number; total: number }> = [];
    const result = await downloadOfflineLibrary(vocabKeys, testStories, {
      concurrency: 2,
      onProgress: (p) => progress.push({ downloaded: p.downloaded, total: p.total }),
    });
    expect(result.failed).toBe(0);
    expect(result.aborted).toBe(false);
    expect(result.vocabDownloaded).toBe(vocabKeys.length);
    expect(result.vocabTotal).toBe(vocabKeys.length);
    expect(result.storyDownloaded).toBe(result.storyTotal);
    expect(result.storyTotal).toBeGreaterThan(0);
    expect(result.downloaded).toBe(result.total);
    expect(progress[progress.length - 1]).toEqual({
      downloaded: result.total,
      total: result.total,
    });
    for (const story of testStories) expect(isStoryCached(story)).toBe(true);
    for (const key of vocabKeys) expect(isCached(key)).toBe(true);

    const callsBefore = fetchCalls.length;
    const second = await downloadOfflineLibrary(vocabKeys, testStories);
    expect(second.downloaded).toBe(second.total);
    expect(second.failed).toBe(0);
    expect(fetchCalls.length).toBe(callsBefore);
  });

  it('downloadOfflineLibrary can be aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    const vocabKeys = testDictionary.slice(0, 2).map((e) => e.audioKey!) as string[];
    const result = await downloadOfflineLibrary(vocabKeys, testStories, {
      signal: controller.signal,
      concurrency: 2,
    });
    expect(result.aborted).toBe(true);
    expect(fetchCalls.length).toBe(0);
  });
});
