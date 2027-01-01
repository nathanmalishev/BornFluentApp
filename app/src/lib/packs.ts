/**
 * Offline pack catalog, manifests, and install/remove lifecycle.
 *
 * Packs are explicit, user-initiated downloads (never automatic). v1 reuses
 * the existing media transport/cache and stores pack metadata in the IDB
 * `packs` store; media files remain in the standard media cache so playback
 * resolution works unchanged.
 */
import { api, getApiLanguage } from './api';
import { languageConfig, levelLabel, supportedLanguageCodes, type LanguageCode } from './languages';
import {
  deletePackRecord,
  getAllPackRecords,
  getPackRecord,
  kvGet,
  kvSet,
  putPackRecord,
  type PackRecord,
} from './db';
import {
  cachedBytesForKeys,
  cachedKeysForPack,
  checkStorageQuota,
  downloadMediaKeys,
  excludePackMediaFromBackup,
  removeKeysFromCache,
  requestPersistentStorage,
  storyMediaKeys,
  type MediaDownloadProgress,
} from './mediaStore';
import { NUMBER_LEVELS, numberCatalog, numberVariants } from './numbers';
import { numberAudioKey } from './numberAudio';
import type { CommunityStory, Story } from './types';

export type PackType = 'numbers' | 'community-story';

export interface PackFile {
  key: string;
  bytes?: number;
  sha256?: string;
}

export interface MediaManifest {
  version: string;
  keys: PackFile[];
}

export interface PackDescriptor {
  packId: string;
  type: PackType;
  title: string;
  subtitle?: string;
  version: number;
  totalBytes: number;
  fileCount: number;
  files: PackFile[];
  meta?: Record<string, unknown>;
}

export interface PackStatus {
  packId: string;
  descriptor: PackDescriptor;
  record: PackRecord | null;
  installed: boolean;
  updateAvailable: boolean;
  installedFiles: number;
  totalFiles: number;
}

export interface PackInstallProgress extends MediaDownloadProgress {
  packId: string;
  fileCount: number;
  totalBytes: number;
}

export interface PackInstallResult {
  status: 'installed' | 'aborted' | 'error' | 'quota';
  record?: PackRecord;
  error?: string;
  progress?: MediaDownloadProgress;
}

export interface PackInstallOptions {
  signal?: AbortSignal;
  concurrency?: number;
  onProgress?: (progress: PackInstallProgress) => void;
  now?: Date;
}

const MANIFEST_CACHE_KEY = 'bf:media-manifest-v1';
const DEFAULT_MANIFEST_TTL_MS = 10 * 60_000;
const PACK_ID_RE = /^[a-z0-9][a-z0-9-_]*$/i;
const SHA256_RE = /^[a-f0-9]{32,64}$/i;

function manifestCacheKey(language: string): string {
  const code = languageConfig(language).code;
  return code === 'zh' ? MANIFEST_CACHE_KEY : `${MANIFEST_CACHE_KEY}:${code}`;
}

interface ManifestCacheEntry {
  manifest: MediaManifest;
  fetchedAt: number;
  etag: string | null;
}

const manifestCaches: Record<string, ManifestCacheEntry | null> = Object.fromEntries(
  supportedLanguageCodes().map((code) => [code, null]),
);

/** Test helper: clears in-memory manifest cache. */
export function __resetPacksForTests(): void {
  for (const code of supportedLanguageCodes()) {
    manifestCaches[code] = null;
  }
}

export function validateMediaManifest(raw: unknown): MediaManifest {
  const input = raw && typeof raw === 'object' ? (raw as any) : {};
  const seen = new Set<string>();
  const keys: PackFile[] = [];
  for (const item of Array.isArray(input.keys) ? input.keys : []) {
    if (!item || typeof item.key !== 'string') continue;
    const key = item.key.trim();
    if (!key || key.includes('..') || key.startsWith('/') || seen.has(key)) continue;
    seen.add(key);
    const entry: PackFile = { key };
    if (typeof item.bytes === 'number' && Number.isFinite(item.bytes) && item.bytes >= 0) {
      entry.bytes = item.bytes;
    }
    if (typeof item.sha256 === 'string' && SHA256_RE.test(item.sha256)) {
      entry.sha256 = item.sha256;
    }
    keys.push(entry);
  }
  return {
    version: typeof input.version === 'string' ? input.version : '',
    keys,
  };
}

/**
 * Fetches the media manifest with a short TTL + ETag revalidation. Returns
 * `null` (callers derive keys with unknown bytes) when unavailable.
 */
export async function getMediaManifest(
  opts: {
    force?: boolean;
    ttlMs?: number;
    now?: number;
    fetcher?: () => Promise<{
      manifest: MediaManifest | null;
      etag: string | null;
      notModified: boolean;
    }>;
  } = {},
): Promise<MediaManifest | null> {
  const ttl = opts.ttlMs ?? DEFAULT_MANIFEST_TTL_MS;
  const now = opts.now ?? Date.now();
  const language = getApiLanguage();
  const cacheKey = manifestCacheKey(language);
  let manifestCache = manifestCaches[language] ?? null;
  if (!opts.force && manifestCache && now - manifestCache.fetchedAt < ttl) {
    return manifestCache.manifest;
  }
  if (!opts.force && !manifestCache) {
    try {
      const cached = await kvGet<{
        manifest: MediaManifest;
        fetchedAt: number;
        etag: string | null;
      }>(cacheKey);
      if (cached?.manifest && now - cached.fetchedAt < ttl) {
        manifestCache = {
          manifest: validateMediaManifest(cached.manifest),
          fetchedAt: cached.fetchedAt,
          etag: cached.etag ?? null,
        };
        manifestCaches[language] = manifestCache;
        return manifestCache.manifest;
      }
      if (cached?.etag) {
        manifestCache = {
          manifest: validateMediaManifest(cached.manifest),
          fetchedAt: cached.fetchedAt ?? 0,
          etag: cached.etag,
        };
        manifestCaches[language] = manifestCache;
      }
    } catch {
      /* ignore cache read errors */
    }
  }
  try {
    const fetcher =
      opts.fetcher ??
      (() =>
        api.mediaManifest({
          etag: manifestCache?.etag ?? null,
          timeoutMs: 8000,
          language,
        }));
    const result = await fetcher();
    if (result.notModified && manifestCache) {
      manifestCache = { ...manifestCache, fetchedAt: now };
      manifestCaches[language] = manifestCache;
      return manifestCache.manifest;
    }
    if (!result.manifest) return manifestCache?.manifest ?? null;
    const validated = validateMediaManifest(result.manifest);
    manifestCache = { manifest: validated, fetchedAt: now, etag: result.etag ?? null };
    manifestCaches[language] = manifestCache;
    try {
      await kvSet(cacheKey, manifestCache);
    } catch {
      /* best effort */
    }
    return validated;
  } catch {
    return manifestCache?.manifest ?? null;
  }
}

/**
 * Resolves requested keys against a manifest: when a manifest exists only
 * keys present in it are included (with size/sha); otherwise keys are kept
 * with unknown bytes.
 */
export function resolvePackFiles(keys: string[], manifest?: MediaManifest | null): PackFile[] {
  const unique = Array.from(new Set(keys.filter(Boolean)));
  if (!manifest) return unique.map((key) => ({ key }));
  const byKey = new Map<string, PackFile>();
  for (const file of manifest.keys) byKey.set(file.key, file);
  const out: PackFile[] = [];
  for (const key of unique) {
    const found = byKey.get(key);
    if (found) out.push({ ...found });
  }
  return out;
}

function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/** Deterministic positive version derived from files (bytes/sha changes bump it). */
export function packVersion(packId: string, files: PackFile[]): number {
  const payload = files
    .map((file) => `${file.key}:${file.bytes ?? ''}:${file.sha256 ?? ''}`)
    .sort()
    .join('\n');
  const version = fnv1a(`${packId}\n${payload}`) % 1_000_000_000;
  return version === 0 ? 1 : version;
}

/** All number audio keys referenced by Easy/Medium/Hard rounds for a language. */
export function deriveNumberPackKeys(language: LanguageCode = getApiLanguage()): string[] {
  const keys = new Set<string>();
  for (const level of NUMBER_LEVELS) {
    for (const value of numberCatalog(level)) {
      for (const variant of numberVariants(value, language)) {
        try {
          keys.add(numberAudioKey(variant, language));
        } catch {
          /* empty variant — skip */
        }
      }
    }
  }
  return Array.from(keys).sort();
}

export function communityStoryPackKeys(story: Story): string[] {
  const keys = new Set<string>(storyMediaKeys(story));
  if (typeof story.coverKey === 'string' && story.coverKey.trim() !== '') {
    keys.add(story.coverKey);
  }
  return Array.from(keys).sort();
}

export function numberPackDescriptor(
  manifest?: MediaManifest | null,
  language: LanguageCode = getApiLanguage(),
): PackDescriptor {
  const code = languageConfig(language).code;
  const packId = code === 'zh' ? 'numbers' : `numbers-${code}`;
  const keys = deriveNumberPackKeys(code);
  const files = resolvePackFiles(keys, manifest);
  const totalBytes = files.reduce((sum, file) => sum + (file.bytes ?? 0), 0);
  return {
    packId,
    type: 'numbers',
    title: 'Number listening audio',
    subtitle: 'Easy, Medium, and Hard number clips',
    version: packVersion(packId, files),
    totalBytes,
    fileCount: files.length,
    files,
    meta: {
      language: code,
      levels: [...NUMBER_LEVELS],
      requestedFiles: keys.length,
      manifestVersion: manifest?.version ?? null,
    },
  };
}

export function communityStoryPackDescriptor(
  entry: CommunityStory | Story,
  manifest?: MediaManifest | null,
): PackDescriptor {
  const isCommunityEntry = (value: CommunityStory | Story): value is CommunityStory =>
    !!(value as CommunityStory).story;
  const story = isCommunityEntry(entry) ? entry.story : entry;
  const keys = communityStoryPackKeys(story);
  const files = resolvePackFiles(keys, manifest);
  const totalBytes = files.reduce((sum, file) => sum + (file.bytes ?? 0), 0);
  const language = getApiLanguage();
  const code = languageConfig(language).code;
  const packId =
    code === 'zh' ? `community-story-${story.id}` : `community-story-${code}-${story.id}`;
  const title = story.titleEn || story.titleZh || `Story ${story.id}`;
  const label = levelLabel(language, story.hskLevel);
  return {
    packId,
    type: 'community-story',
    title,
    subtitle: `Community story · ${label}`,
    version: packVersion(packId, files),
    totalBytes,
    fileCount: files.length,
    files,
    meta: {
      storyId: story.id,
      language,
      hskLevel: story.hskLevel,
      titleZh: story.titleZh,
      titleEn: story.titleEn,
      authorUsername: isCommunityEntry(entry) ? entry.author_username : undefined,
      publishedAt: story.publishedAt,
      manifestVersion: manifest?.version ?? null,
    },
  };
}

export interface AvailablePacksOptions {
  stories?: CommunityStory[];
  manifest?: MediaManifest | null;
}

export function listAvailablePacks(opts: AvailablePacksOptions = {}): PackDescriptor[] {
  const manifest = opts.manifest ?? null;
  // Number audio packs only exist for languages with number games enabled.
  const packs: PackDescriptor[] = languageConfig(getApiLanguage()).features.numberGames
    ? [numberPackDescriptor(manifest)]
    : [];
  for (const entry of opts.stories || []) {
    if (!entry?.story) continue;
    if (!Number.isFinite(entry.story.id)) continue;
    const descriptor = communityStoryPackDescriptor(entry, manifest);
    if (descriptor.files.length > 0) packs.push(descriptor);
  }
  return packs;
}

export function validatePackDescriptor(descriptor: PackDescriptor): string[] {
  const errors: string[] = [];
  if (!descriptor || !PACK_ID_RE.test(descriptor.packId || '')) {
    errors.push('invalid pack id');
  }
  if (!Number.isInteger(descriptor?.version) || descriptor.version < 0) {
    errors.push('invalid version');
  }
  if (!Array.isArray(descriptor?.files)) {
    errors.push('missing files');
  } else {
    for (const file of descriptor.files) {
      if (!file?.key || file.key.includes('..') || file.key.startsWith('/')) {
        errors.push(`invalid file key: ${file?.key ?? ''}`);
      }
      if (file.bytes !== undefined && (!Number.isFinite(file.bytes) || file.bytes < 0)) {
        errors.push(`invalid bytes for ${file.key}`);
      }
      if (file.sha256 !== undefined && !SHA256_RE.test(file.sha256)) {
        errors.push(`invalid sha256 for ${file.key}`);
      }
    }
  }
  return errors;
}

export async function getPackStatus(
  packId: string,
  opts: AvailablePacksOptions = {},
): Promise<PackStatus | null> {
  const descriptor = listAvailablePacks(opts).find((pack) => pack.packId === packId);
  if (!descriptor) return null;
  return describePackStatus(descriptor);
}

export async function describePackStatus(descriptor: PackDescriptor): Promise<PackStatus> {
  const record = (await getPackRecord(descriptor.packId)) ?? null;
  const keys = descriptor.files.map((file) => file.key);
  return {
    packId: descriptor.packId,
    descriptor,
    record,
    installed: record !== null,
    updateAvailable:
      record !== null &&
      (record.version !== descriptor.version ||
        record.files.length !== keys.length ||
        keys.some((key) => !record.files.includes(key))),
    installedFiles: cachedKeysForPack(keys).length,
    totalFiles: keys.length,
  };
}

export async function listPackStatuses(
  opts: AvailablePacksOptions = {},
): Promise<PackStatus[]> {
  const descriptors = listAvailablePacks(opts);
  const out: PackStatus[] = [];
  for (const descriptor of descriptors) out.push(await describePackStatus(descriptor));
  return out;
}

async function keysUsedByOtherPacks(excludePackId: string): Promise<Set<string>> {
  const records = await getAllPackRecords();
  const keys = new Set<string>();
  for (const record of records) {
    if (record.packId === excludePackId) continue;
    for (const key of record.files) keys.add(key);
  }
  return keys;
}

/**
 * Installs (or updates) a pack: quota preflight, resumable media download,
 * backup exclusion, pack record write, and cleanup of stale files from an
 * older version.
 */
export async function installPack(
  descriptor: PackDescriptor,
  opts: PackInstallOptions = {},
): Promise<PackInstallResult> {
  const validationErrors = validatePackDescriptor(descriptor);
  if (validationErrors.length > 0) {
    return { status: 'error', error: validationErrors.join('; ') };
  }
  const keys = descriptor.files.map((file) => file.key);
  const alreadyCached = new Set(cachedKeysForPack(keys));
  const missingBytes = descriptor.files
    .filter((file) => !alreadyCached.has(file.key))
    .reduce((sum, file) => sum + (file.bytes ?? 0), 0);
  const quota = await checkStorageQuota(missingBytes);
  if (!quota.ok) {
    return { status: 'quota', error: 'Not enough storage space on this device.' };
  }
  await requestPersistentStorage();

  const continueOnError = { concurrency: opts.concurrency };
  const progressOptions = {
    signal: opts.signal,
    concurrency: continueOnError.concurrency,
    onProgress: opts.onProgress
      ? (progress: MediaDownloadProgress) =>
          opts.onProgress!({
            ...progress,
            packId: descriptor.packId,
            fileCount: descriptor.fileCount,
            totalBytes: descriptor.totalBytes,
          })
      : undefined,
  };
  const result = await downloadMediaKeys(keys, progressOptions);
  const newlyCached = keys.filter((key) => !alreadyCached.has(key) && cachedKeysForPack([key]).length > 0);

  if (result.aborted) {
    // Cancel removes partial files downloaded in this attempt; pre-existing
    // cache entries (e.g. from other features/packs) stay untouched.
    if (newlyCached.length > 0) await removeKeysFromCache(newlyCached);
    return { status: 'aborted', progress: result };
  }
  if (result.quotaExceeded) {
    if (newlyCached.length > 0) await removeKeysFromCache(newlyCached);
    return { status: 'quota', error: result.error, progress: result };
  }
  if (result.error || result.failed > 0) {
    return {
      status: 'error',
      error:
        result.error ||
        `${result.failed} ${result.failed === 1 ? 'file' : 'files'} failed to download. Please try again.`,
      progress: result,
    };
  }

  // Best-effort native backup exclusion before persisting the pack record.
  await excludePackMediaFromBackup();

  const previous = (await getPackRecord(descriptor.packId)) ?? null;
  const otherKeys = await keysUsedByOtherPacks(descriptor.packId);
  const record: PackRecord = {
    packId: descriptor.packId,
    type: descriptor.type,
    version: descriptor.version,
    installedAt: (opts.now ?? new Date()).toISOString(),
    bytes: cachedBytesForKeys(keys),
    files: keys,
    meta: descriptor.meta,
  };
  await putPackRecord(record);

  // Update cleanup: drop files that belonged to the previous version only.
  if (previous) {
    const newKeys = new Set(keys);
    const stale = previous.files.filter((key) => !newKeys.has(key) && !otherKeys.has(key));
    if (stale.length > 0) await removeKeysFromCache(stale);
  }
  return { status: 'installed', record, progress: result };
}

/** Alias for installing a newer descriptor over an existing pack. */
export const updatePack = installPack;

export async function removePack(packId: string): Promise<boolean> {
  const record = await getPackRecord(packId);
  if (!record) return false;
  const otherKeys = await keysUsedByOtherPacks(packId);
  const removable = record.files.filter((key) => !otherKeys.has(key));
  if (removable.length > 0) await removeKeysFromCache(removable);
  await deletePackRecord(packId);
  return true;
}

/**
 * Removes installed community-story packs whose stories are no longer in the
 * available community list (deleted/reported/moderated content).
 */
export async function removeOrphanedCommunityPacks(
  availableStoryIds: number[],
): Promise<string[]> {
  const allowed = new Set(availableStoryIds);
  const language = getApiLanguage();
  const records = await getAllPackRecords();
  const removed: string[] = [];
  for (const record of records) {
    if (record.type !== 'community-story') continue;
    if ((record.meta?.language || 'zh') !== language) continue;
    const storyId = Number(record.meta?.storyId);
    if (Number.isFinite(storyId) && !allowed.has(storyId)) {
      if (await removePack(record.packId)) removed.push(record.packId);
    }
  }
  return removed;
}
