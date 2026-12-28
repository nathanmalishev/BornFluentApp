/**
 * Offline media cache.
 *
 * - Native (Capacitor): files are written to the app's Documents directory via
 *   @capacitor/filesystem and indexed in IndexedDB.
 * - Web: bytes are stored in the Cache Storage API (fallback: IndexedDB blobs)
 *   so the app can play downloaded audio offline.
 *
 * Object keys are the stable storage keys from the content catalog, e.g.
 * `seed/audio/hsk1-1/chapter-1.mp3` or `seed/audio/words/<hash>.mp3`.
 */
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { mediaUrl } from './api';
import {
  clearBlobs,
  clearMediaIndex,
  deleteBlob,
  deleteMediaIndex,
  getAllMediaIndex,
  getBlob,
  putBlob,
  putMediaIndex,
  putMediaIndexMany,
  type MediaIndexRecord,
} from './db';
import type { Story } from './types';

const CACHE_NAME = 'bornfluent-media-v1';
const WEB_CACHE_ORIGIN = 'https://bornfluent-cache.local/';
const MAX_OBJECT_URLS = 128;
// Native filesystem writes are serialized: Capacitor's recursive mkdir can race
// when several downloads create the same parent directory concurrently.
let fsWriteChain: Promise<unknown> = Promise.resolve();

let index = new Map<string, MediaIndexRecord>();
let initialized = false;
const objectUrls = new Map<string, string>();

function isNative(): boolean {
  return Capacitor.isNativePlatform();
}

function isWebCachesAvailable(): boolean {
  return typeof caches !== 'undefined';
}

function safeKey(key: string): string {
  if (!key || key.includes('..') || key.startsWith('/')) {
    throw new Error(`Invalid media key: ${key}`);
  }
  return key;
}

function webCacheRequest(key: string): Request {
  return new Request(WEB_CACHE_ORIGIN + key.split('/').map(encodeURIComponent).join('/'));
}

function nativePath(key: string): string {
  return `media/${safeKey(key)}`;
}

export async function initMediaStore(): Promise<void> {
  if (initialized) return;
  initialized = true;
  try {
    const records = await getAllMediaIndex();
    index = new Map(records.map((r) => [r.key, r]));
  } catch {
    index = new Map();
  }
}

export function mediaIndex(): Map<string, MediaIndexRecord> {
  return index;
}

export function isCached(key: string): boolean {
  return index.has(key);
}

export function cachedKeys(): string[] {
  return Array.from(index.keys());
}

export function cachedSizeBytes(): number {
  let total = 0;
  for (const r of index.values()) total += r.size || 0;
  return total;
}

export function cachedStoryBytes(story: Story): number {
  let total = 0;
  for (const k of storyAudioKeys(story)) total += index.get(k)?.size || 0;
  return total;
}

/** Is every audio file for this story cached? */
export function isStoryCached(story: Story): boolean {
  const keys = storyAudioKeys(story);
  if (keys.length === 0) return false;
  return keys.every((k) => index.has(k));
}

export function storyAudioKeys(story: Story): string[] {
  const keys = new Set<string>();
  for (const chapter of story.chapters) {
    if (chapter.audioKey) keys.add(chapter.audioKey);
    for (const sentence of chapter.sentences) {
      if (sentence.audioKey) keys.add(sentence.audioKey);
      if (sentence.englishAudioKey) keys.add(sentence.englishAudioKey);
    }
  }
  return Array.from(keys);
}

export function storyMediaKeys(story: Story): string[] {
  return storyAudioKeys(story);
}

function mimeForKey(key: string): string {
  const lower = key.toLowerCase();
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.json')) return 'application/json';
  return 'application/octet-stream';
}

function abortError(): Error {
  const err = new Error('Aborted');
  err.name = 'AbortError';
  return err;
}

function base64ByteLength(base64: string): number {
  const clean = base64.replace(/\s/g, '');
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
}

/**
 * Native media download via Capacitor's native HTTP stack. In production the
 * API redirects `/api/v1/media/*` to presigned R2 URLs; R2 does not send CORS
 * headers, so a WebView `fetch()` across that redirect is blocked. Native HTTP
 * follows the redirect and returns the bytes as base64 without CORS.
 */
async function fetchNativeMedia(
  key: string,
  signal?: AbortSignal,
): Promise<{ base64: string; size: number; mime: string }> {
  if (signal?.aborted) throw abortError();
  let res: Awaited<ReturnType<typeof CapacitorHttp.request>>;
  try {
    res = await CapacitorHttp.request({
      url: mediaUrl(key),
      method: 'GET',
      responseType: 'blob',
      connectTimeout: 30000,
      readTimeout: 120000,
    });
  } catch (err: any) {
    if (signal?.aborted) throw abortError();
    throw new Error(`Download failed for ${key}: ${err?.message || 'network error'}`);
  }
  if (signal?.aborted) throw abortError();
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`Download failed for ${key}: HTTP ${res.status}`);
  }
  const base64 = typeof res.data === 'string' ? res.data : '';
  if (!base64) throw new Error(`Download failed for ${key}: empty response`);
  let contentType = '';
  for (const [name, value] of Object.entries(res.headers || {})) {
    if (name.toLowerCase() === 'content-type' && typeof value === 'string') {
      contentType = value.split(';')[0].trim();
    }
  }
  const mime =
    contentType && contentType !== 'application/octet-stream' ? contentType : mimeForKey(key);
  return { base64, size: base64ByteLength(base64), mime };
}

function rememberObjectUrl(key: string, url: string): void {
  const existing = objectUrls.get(key);
  if (existing && existing !== url) URL.revokeObjectURL(existing);
  objectUrls.delete(key);
  objectUrls.set(key, url);
  if (objectUrls.size > MAX_OBJECT_URLS) {
    const oldest = objectUrls.keys().next().value as string | undefined;
    if (oldest && oldest !== key) {
      const u = objectUrls.get(oldest);
      if (u) URL.revokeObjectURL(u);
      objectUrls.delete(oldest);
    }
  }
}

async function getWebBlob(key: string): Promise<Blob | null> {
  if (isWebCachesAvailable()) {
    try {
      const cache = await caches.open(CACHE_NAME);
      const res = await cache.match(webCacheRequest(key));
      if (res) return await res.blob();
    } catch {
      /* fall through to IDB */
    }
  }
  return (await getBlob(key)) || null;
}

async function putWebBlob(key: string, blob: Blob): Promise<void> {
  if (isWebCachesAvailable()) {
    try {
      const cache = await caches.open(CACHE_NAME);
      await cache.put(
        webCacheRequest(key),
        new Response(blob, { headers: { 'Content-Type': mimeForKey(key) } }),
      );
      return;
    } catch {
      /* fall through to IDB */
    }
  }
  await putBlob(key, blob);
}

async function deleteWebBlob(key: string): Promise<void> {
  if (isWebCachesAvailable()) {
    try {
      const cache = await caches.open(CACHE_NAME);
      await cache.delete(webCacheRequest(key));
    } catch {
      /* ignore */
    }
  }
  await deleteBlob(key);
}

export interface ResolvedMedia {
  /** URL usable by HTMLAudioElement / WebView. */
  webUrl: string;
  /** URL usable by the native audio plugin (file:// URI when cached). */
  nativeUrl: string;
  cached: boolean;
  key: string;
}

export async function resolveMedia(key: string): Promise<ResolvedMedia> {
  await initMediaStore();
  const rec = index.get(key);
  if (rec) {
    if (isNative()) {
      const uri = rec.uri || (await Filesystem.getUri({ path: nativePath(key), directory: Directory.Data })).uri;
      return { webUrl: Capacitor.convertFileSrc(uri), nativeUrl: uri, cached: true, key };
    }
    const blob = await getWebBlob(key);
    if (blob) {
      let url = objectUrls.get(key);
      if (!url) {
        url = URL.createObjectURL(blob);
        rememberObjectUrl(key, url);
      }
      return { webUrl: url, nativeUrl: url, cached: true, key };
    }
    // Index entry without bytes — treat as uncached.
    index.delete(key);
    await deleteMediaIndex(key).catch(() => undefined);
  }
  const remote = mediaUrl(key);
  return { webUrl: remote, nativeUrl: remote, cached: false, key };
}

function writeNativeMedia(
  key: string,
  base64: string,
  size: number,
  mime: string,
  persistIndex = true,
): Promise<MediaIndexRecord> {
  const path = nativePath(key);
  const parentDir = path.split('/').slice(0, -1).join('/');
  const task = fsWriteChain.then(async () => {
    try {
      await Filesystem.mkdir({ path: parentDir, directory: Directory.Data, recursive: true });
    } catch {
      /* directory already exists */
    }
    await Filesystem.writeFile({
      path,
      data: base64,
      directory: Directory.Data,
      recursive: true,
    });
    return (await Filesystem.getUri({ path, directory: Directory.Data })).uri;
  });
  fsWriteChain = task.catch(() => undefined);
  return task.then(async (uri) => {
    const rec: MediaIndexRecord = {
      key,
      size,
      mime,
      cachedAt: new Date().toISOString(),
      uri,
    };
    if (persistIndex) await putMediaIndex(rec);
    index.set(key, rec);
    return rec;
  });
}

function createMediaIndexBatcher(batchSize = 50) {
  let pending: MediaIndexRecord[] = [];
  let chain: Promise<void> = Promise.resolve();
  const flush = (): Promise<void> => {
    if (pending.length === 0) return chain;
    const batch = pending;
    pending = [];
    chain = chain
      .then(() => putMediaIndexMany(batch))
      .catch(() => undefined);
    return chain;
  };
  return {
    add(rec: MediaIndexRecord): Promise<void> {
      pending.push(rec);
      return pending.length >= batchSize ? flush() : Promise.resolve();
    },
    flush,
  };
}

export async function fetchAndCache(
  key: string,
  opts: { signal?: AbortSignal; blob?: Blob; persistIndex?: boolean } = {},
): Promise<MediaIndexRecord> {
  await initMediaStore();
  const existing = index.get(key);
  if (existing) return existing;

  if (isNative()) {
    const { base64, size, mime } = await fetchNativeMedia(key, opts.signal);
    return writeNativeMedia(key, base64, size, mime, opts.persistIndex !== false);
  }

  let blob = opts.blob;
  if (!blob) {
    let res: Response;
    try {
      res = await fetch(mediaUrl(key), { signal: opts.signal });
    } catch (err: any) {
      if (err?.name === 'AbortError') throw err;
      throw new Error(`Download failed for ${key}: ${err?.message || 'network error'}`);
    }
    if (!res.ok) throw new Error(`Download failed for ${key}: HTTP ${res.status}`);
    blob = await res.blob();
  }
  const mime = blob.type && blob.type !== 'application/octet-stream' ? blob.type : mimeForKey(key);
  await putWebBlob(key, blob);
  const rec: MediaIndexRecord = {
    key,
    size: blob.size,
    mime,
    cachedAt: new Date().toISOString(),
  };
  if (opts.persistIndex !== false) await putMediaIndex(rec);
  index.set(key, rec);
  return rec;
}

export async function removeCached(key: string): Promise<void> {
  await initMediaStore();
  const rec = index.get(key);
  if (!rec) return;
  if (isNative()) {
    try {
      await Filesystem.deleteFile({ path: nativePath(key), directory: Directory.Data });
    } catch {
      /* ignore missing file */
    }
  } else {
    await deleteWebBlob(key);
  }
  await deleteMediaIndex(key);
  index.delete(key);
  const u = objectUrls.get(key);
  if (u) {
    URL.revokeObjectURL(u);
    objectUrls.delete(key);
  }
}

export async function clearMediaCache(): Promise<void> {
  await initMediaStore();
  if (isNative()) {
    try {
      await Filesystem.rmdir({ path: 'media', directory: Directory.Data, recursive: true });
    } catch {
      /* directory may not exist */
    }
  } else {
    if (isWebCachesAvailable()) {
      try {
        await caches.delete(CACHE_NAME);
      } catch {
        /* ignore */
      }
    }
    await clearBlobs();
  }
  await clearMediaIndex();
  index = new Map();
  for (const u of objectUrls.values()) URL.revokeObjectURL(u);
  objectUrls.clear();
}

/**
 * Downloads and caches every audio file of a story (chapter MP3s, sentence
 * clips, English narration clips). Used when a story has been listened to and
 * for explicit offline downloads.
 */
export async function cacheStory(
  story: Story,
  opts: { signal?: AbortSignal; concurrency?: number; onProgress?: (done: number, total: number) => void } = {},
): Promise<{ cached: number; failed: number }> {
  await initMediaStore();
  const keys = storyAudioKeys(story);
  const pending = keys.filter((k) => !index.has(k));
  const total = keys.length;
  let done = total - pending.length;
  let cached = 0;
  let failed = 0;
  opts.onProgress?.(done, total);
  if (pending.length === 0) return { cached: 0, failed: 0 };
  const concurrency = opts.concurrency ?? 3;
  const batcher = createMediaIndexBatcher();
  let cursor = 0;
  async function worker() {
    while (cursor < pending.length) {
      const key = pending[cursor++];
      try {
        const rec = await fetchAndCache(key, { signal: opts.signal, persistIndex: false });
        await batcher.add(rec);
        cached += 1;
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
        failed += 1;
      }
      done += 1;
      opts.onProgress?.(done, total);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, pending.length) }, worker));
  await batcher.flush();
  return { cached, failed };
}

export interface VocabDownloadProgress {
  status: 'idle' | 'downloading' | 'complete' | 'error' | 'paused';
  downloaded: number;
  total: number;
  failed: number;
  updatedAt: string | null;
  error?: string | null;
}

export interface OfflineLibraryProgress {
  downloaded: number;
  failed: number;
  total: number;
  aborted: boolean;
  vocabDownloaded: number;
  vocabFailed: number;
  vocabTotal: number;
  storyDownloaded: number;
  storyFailed: number;
  storyTotal: number;
  error?: string;
}

/**
 * Downloads standalone word-audio clips for every dictionary entry that has an
 * audio key. Resumable: already cached entries are skipped.
 */
// If this many requests fail in a row before a single success, the host is
// almost certainly unreachable or blocking cross-origin fetches. Stop early
// instead of grinding through ~14k files at 0 downloaded.
const SYSTEMIC_FAILURE_THRESHOLD = 12;
export const DOWNLOAD_BLOCKED_MESSAGE =
  'Downloads are failing — the media host blocked the request (CORS) or the connection is unavailable.';

export async function downloadVocabAudio(
  keys: string[],
  opts: {
    signal?: AbortSignal;
    concurrency?: number;
    onProgress?: (p: { downloaded: number; failed: number; total: number }) => void;
    onRecord?: (rec: MediaIndexRecord) => void;
  } = {},
): Promise<{ downloaded: number; failed: number; total: number; aborted: boolean; error?: string }> {
  await initMediaStore();
  const unique = Array.from(new Set(keys.filter(Boolean)));
  const pending = unique.filter((k) => !index.has(k));
  const total = unique.length;
  const already = total - pending.length;
  let downloaded = already;
  let failed = 0;
  let cursor = 0;
  let aborted = false;
  let consecutiveFailures = 0;
  let systemicError: string | null = null;
  opts.onProgress?.({ downloaded, failed, total });
  const concurrency = opts.concurrency ?? 6;
  const batcher = createMediaIndexBatcher();
  async function worker() {
    while (cursor < pending.length) {
      if (opts.signal?.aborted) {
        aborted = true;
        return;
      }
      if (systemicError) return;
      const key = pending[cursor++];
      try {
        const rec = await fetchAndCache(key, { signal: opts.signal, persistIndex: false });
        await batcher.add(rec);
        opts.onRecord?.(rec);
        downloaded += 1;
        consecutiveFailures = 0;
      } catch (err: any) {
        if (err?.name === 'AbortError' || opts.signal?.aborted) {
          aborted = true;
          return;
        }
        failed += 1;
        consecutiveFailures += 1;
        if (downloaded === 0 && consecutiveFailures >= SYSTEMIC_FAILURE_THRESHOLD) {
          systemicError = DOWNLOAD_BLOCKED_MESSAGE;
        }
      }
      opts.onProgress?.({ downloaded, failed, total });
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, pending.length) }, worker));
  await batcher.flush();
  opts.onProgress?.({ downloaded, failed, total });
  return { downloaded, failed, total, aborted, error: systemicError || undefined };
}

/**
 * Downloads everything needed for offline mode in one resumable pass: all
 * vocabulary word clips plus every audio file belonging to the supplied
 * (official) stories. Community/custom stories must not be passed here.
 */
export async function downloadOfflineLibrary(
  vocabKeys: string[],
  stories: Story[],
  opts: {
    signal?: AbortSignal;
    concurrency?: number;
    onProgress?: (p: OfflineLibraryProgress) => void;
  } = {},
): Promise<OfflineLibraryProgress> {
  await initMediaStore();
  const kinds = new Map<string, 'vocab' | 'story'>();
  for (const key of vocabKeys) {
    if (key && !kinds.has(key)) kinds.set(key, 'vocab');
  }
  for (const story of stories) {
    for (const key of storyAudioKeys(story)) {
      if (key && !kinds.has(key)) kinds.set(key, 'story');
    }
  }
  const entries = Array.from(kinds.entries());
  const total = entries.length;
  const vocabTotal = entries.filter(([, kind]) => kind === 'vocab').length;
  const storyTotal = total - vocabTotal;

  let downloaded = 0;
  let failed = 0;
  let vocabDownloaded = 0;
  let vocabFailed = 0;
  let storyDownloaded = 0;
  let storyFailed = 0;
  let aborted = false;
  let consecutiveFailures = 0;
  let systemicError: string | null = null;

  const pending: Array<[string, 'vocab' | 'story']> = [];
  for (const [key, kind] of entries) {
    if (index.has(key)) {
      downloaded += 1;
      if (kind === 'vocab') vocabDownloaded += 1;
      else storyDownloaded += 1;
    } else {
      pending.push([key, kind]);
    }
  }

  const snapshot = (): OfflineLibraryProgress => ({
    downloaded,
    failed,
    total,
    aborted,
    vocabDownloaded,
    vocabFailed,
    vocabTotal,
    storyDownloaded,
    storyFailed,
    storyTotal,
    ...(systemicError ? { error: systemicError } : {}),
  });

  // Persisting progress state + media index on every one of ~15k files would
  // thrash React/IndexedDB; batch UI updates to ~5/second (final always sent).
  let lastReportAt = 0;
  let sinceReport = 0;
  const report = (force = false) => {
    if (!force) {
      sinceReport += 1;
      const now = Date.now();
      if (sinceReport < 50 && now - lastReportAt < 200) return;
      lastReportAt = now;
      sinceReport = 0;
    }
    opts.onProgress?.(snapshot());
  };

  lastReportAt = Date.now();
  report(true);
  if (pending.length === 0) return snapshot();

  const concurrency = opts.concurrency ?? 6;
  const batcher = createMediaIndexBatcher();
  let cursor = 0;
  async function worker() {
    while (cursor < pending.length) {
      if (opts.signal?.aborted) {
        aborted = true;
        return;
      }
      if (systemicError) return;
      const [key, kind] = pending[cursor++];
      try {
        const rec = await fetchAndCache(key, { signal: opts.signal, persistIndex: false });
        await batcher.add(rec);
        downloaded += 1;
        if (kind === 'vocab') vocabDownloaded += 1;
        else storyDownloaded += 1;
        consecutiveFailures = 0;
      } catch (err: any) {
        if (err?.name === 'AbortError' || opts.signal?.aborted) {
          aborted = true;
          return;
        }
        failed += 1;
        if (kind === 'vocab') vocabFailed += 1;
        else storyFailed += 1;
        consecutiveFailures += 1;
        if (downloaded === 0 && consecutiveFailures >= SYSTEMIC_FAILURE_THRESHOLD) {
          systemicError = DOWNLOAD_BLOCKED_MESSAGE;
        }
      }
      report();
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, pending.length) }, worker),
  );
  await batcher.flush();
  report(true);
  return snapshot();
}

/** Test helper. */
export function __resetMediaStoreForTests(): void {
  index = new Map();
  initialized = false;
  for (const u of objectUrls.values()) URL.revokeObjectURL(u);
  objectUrls.clear();
}
