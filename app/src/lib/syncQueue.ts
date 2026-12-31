/**
 * Persistent background-sync outbox + last-write-wins merge helpers.
 *
 * Mutations are applied locally first (so the UI stays instant and offline
 * works) and queued here. A background flusher sends only the changed records
 * to `POST /api/v1/sync`, retries on failure, and pauses while offline. Pulls
 * from `GET /api/v1/sync` are merged per-record using `updatedAt`, while any
 * still-pending local record always wins.
 */

import type { LanguageCode } from './languages';

export const OUTBOX_KEY = 'bf:sync-outbox-v1';
export const OUTBOX_KEY_V2 = 'bf:sync-outbox-v2';

export interface MultiLanguageOutbox {
  version: 2;
  languages: Record<LanguageCode, SyncOutbox>;
}

export function createEmptyMultiOutbox(userId: number | null = null): MultiLanguageOutbox {
  return {
    version: 2,
    languages: {
      zh: createEmptyOutbox(userId),
      ru: createEmptyOutbox(userId),
    },
  };
}

export function normalizeMultiOutbox(raw: unknown): MultiLanguageOutbox {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createEmptyMultiOutbox();
  }
  const value = raw as any;
  if (value.version === 2 && value.languages && typeof value.languages === 'object') {
    return {
      version: 2,
      languages: {
        zh: normalizeOutbox(value.languages.zh),
        ru: normalizeOutbox(value.languages.ru),
      },
    };
  }
  // Legacy single-language (v1) outbox migrates to Chinese.
  return {
    version: 2,
    languages: {
      zh: normalizeOutbox(value),
      ru: createEmptyOutbox(),
    },
  };
}

export function outboxForLanguage(
  multi: MultiLanguageOutbox,
  language: LanguageCode,
): SyncOutbox {
  return multi.languages[language] ?? createEmptyOutbox();
}

export function setOutboxForLanguage(
  multi: MultiLanguageOutbox,
  language: LanguageCode,
  outbox: SyncOutbox,
): MultiLanguageOutbox {
  return {
    ...multi,
    version: 2,
    languages: { ...multi.languages, [language]: outbox },
  };
}

export function pendingOutboxCountAll(multi: MultiLanguageOutbox): number {
  return pendingOutboxCount(multi.languages.zh) + pendingOutboxCount(multi.languages.ru);
}

export function hasAnyPendingOutbox(multi: MultiLanguageOutbox): boolean {
  return hasPendingOutbox(multi.languages.zh) || hasPendingOutbox(multi.languages.ru);
}

export function languagesWithPendingOutbox(multi: MultiLanguageOutbox): LanguageCode[] {
  const out: LanguageCode[] = [];
  if (hasPendingOutbox(multi.languages.zh)) out.push('zh');
  if (hasPendingOutbox(multi.languages.ru)) out.push('ru');
  return out;
}

export interface OutboxEntry<T = any> {
  seq: number;
  queuedAt: string;
  value: T;
}

export interface SyncOutbox {
  userId: number | null;
  nextSeq: number;
  settings: OutboxEntry | null;
  wordProgress: Record<string, OutboxEntry>;
  tags: Record<string, OutboxEntry>;
  deletedTags: Record<string, OutboxEntry<{ id: number; name: string }>>;
  storyProgress: Record<string, OutboxEntry>;
  listeningMisses: Record<string, OutboxEntry>;
  deletedListeningMisses: Record<string, OutboxEntry<number>>;
  /** Local-only suppression tombstones for records with no server delete API. */
  suppressedWordProgress: Record<string, OutboxEntry<number>>;
  suppressedStoryProgress: Record<string, OutboxEntry<number>>;
}

export interface OutboxBatch {
  payload: Record<string, unknown>;
  seqs: {
    settings: number | null;
    wordProgress: Record<string, number>;
    tags: Record<string, number>;
    deletedTags: Record<string, number>;
    storyProgress: Record<string, number>;
    listeningMisses: Record<string, number>;
    deletedListeningMisses: Record<string, number>;
  };
}

export function createEmptyOutbox(userId: number | null = null): SyncOutbox {
  return {
    userId,
    nextSeq: 1,
    settings: null,
    wordProgress: {},
    tags: {},
    deletedTags: {},
    storyProgress: {},
    listeningMisses: {},
    deletedListeningMisses: {},
    suppressedWordProgress: {},
    suppressedStoryProgress: {},
  };
}

function isEntry(value: unknown): value is OutboxEntry {
  return (
    !!value &&
    typeof value === 'object' &&
    typeof (value as OutboxEntry).seq === 'number' &&
    Object.prototype.hasOwnProperty.call(value, 'value')
  );
}

function normalizeEntryMap<T = any>(raw: unknown): Record<string, OutboxEntry<T>> {
  const out: Record<string, OutboxEntry<T>> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [key, entry] of Object.entries(raw as Record<string, unknown>)) {
    if (isEntry(entry)) out[key] = entry as OutboxEntry<T>;
  }
  return out;
}

/** Coerces persisted/partial data into a safe SyncOutbox shape. */
export function normalizeOutbox(raw: unknown): SyncOutbox {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createEmptyOutbox();
  }
  const value = raw as Partial<SyncOutbox>;
  let maxSeq = typeof value.nextSeq === 'number' && value.nextSeq > 1 ? value.nextSeq : 1;
  const bump = (entry: OutboxEntry | null | undefined) => {
    if (entry && typeof entry.seq === 'number' && entry.seq >= maxSeq) maxSeq = entry.seq + 1;
  };
  const settings = isEntry(value.settings) ? value.settings : null;
  bump(settings);
  const wordProgress = normalizeEntryMap(value.wordProgress);
  const rawValue = value as any;
  const tags = {
    ...normalizeEntryMap(rawValue.categories),
    ...normalizeEntryMap(value.tags),
  };
  const deletedTags = {
    ...normalizeEntryMap<{ id: number; name: string }>(rawValue.deletedCategories),
    ...normalizeEntryMap<{ id: number; name: string }>(value.deletedTags),
  };
  const storyProgress = normalizeEntryMap(value.storyProgress);
  const listeningMisses = normalizeEntryMap(value.listeningMisses);
  const deletedListeningMisses = normalizeEntryMap<number>(value.deletedListeningMisses);
  const suppressedWordProgress = normalizeEntryMap<number>(
    value.suppressedWordProgress,
  );
  const suppressedStoryProgress = normalizeEntryMap<number>(
    value.suppressedStoryProgress,
  );
  for (const map of [
    wordProgress,
    tags,
    deletedTags,
    storyProgress,
    listeningMisses,
    deletedListeningMisses,
    suppressedWordProgress,
    suppressedStoryProgress,
  ]) {
    for (const entry of Object.values(map)) bump(entry);
  }
  return {
    userId: typeof value.userId === 'number' ? value.userId : null,
    nextSeq: maxSeq,
    settings,
    wordProgress,
    tags,
    deletedTags,
    storyProgress,
    listeningMisses,
    deletedListeningMisses,
    suppressedWordProgress,
    suppressedStoryProgress,
  };
}

/** Ensures an outbox belongs to the currently signed-in user. */
export function prepareOutbox(outbox: SyncOutbox, userId: number | null): SyncOutbox {
  if (userId == null) return outbox;
  if (outbox.userId === null) return { ...outbox, userId };
  if (outbox.userId !== userId) return createEmptyOutbox(userId);
  return outbox;
}

function entry<T>(seq: number, value: T): OutboxEntry<T> {
  return { seq, queuedAt: new Date().toISOString(), value };
}

export function enqueueSettings(
  outbox: SyncOutbox,
  userId: number | null,
  settings: Record<string, unknown>,
): SyncOutbox {
  const base = prepareOutbox(outbox, userId);
  const seq = base.nextSeq;
  return { ...base, nextSeq: seq + 1, settings: entry(seq, settings) };
}

export function enqueueWordProgress(
  outbox: SyncOutbox,
  userId: number | null,
  progress: { dictionaryEntryId: number },
): SyncOutbox {
  const base = prepareOutbox(outbox, userId);
  const seq = base.nextSeq;
  const key = String(progress.dictionaryEntryId);
  const { [key]: _clearedSuppression, ...suppressedWordProgress } =
    base.suppressedWordProgress;
  return {
    ...base,
    nextSeq: seq + 1,
    wordProgress: { ...base.wordProgress, [key]: entry(seq, progress) },
    suppressedWordProgress,
  };
}

export function enqueueStoryProgress(
  outbox: SyncOutbox,
  userId: number | null,
  progress: { storyId: number },
): SyncOutbox {
  const base = prepareOutbox(outbox, userId);
  const seq = base.nextSeq;
  const key = String(progress.storyId);
  const { [key]: _clearedSuppression, ...suppressedStoryProgress } =
    base.suppressedStoryProgress;
  return {
    ...base,
    nextSeq: seq + 1,
    storyProgress: { ...base.storyProgress, [key]: entry(seq, progress) },
    suppressedStoryProgress,
  };
}

export function enqueueTag(
  outbox: SyncOutbox,
  userId: number | null,
  tag: { id: number; name?: string; createdAt?: string; updatedAt?: string },
): SyncOutbox {
  const base = prepareOutbox(outbox, userId);
  const seq = base.nextSeq;
  const key = String(tag.id);
  const { [key]: _removedDelete, ...deletedTags } = base.deletedTags;
  return {
    ...base,
    nextSeq: seq + 1,
    tags: { ...base.tags, [key]: entry(seq, tag) },
    deletedTags,
  };
}

export function enqueueDeletedTag(
  outbox: SyncOutbox,
  userId: number | null,
  tag: { id: number; name: string },
): SyncOutbox {
  const base = prepareOutbox(outbox, userId);
  const seq = base.nextSeq;
  const key = String(tag.id);
  const { [key]: _removedUpdate, ...tags } = base.tags;
  return {
    ...base,
    nextSeq: seq + 1,
    tags,
    deletedTags: {
      ...base.deletedTags,
      [key]: entry(seq, { id: tag.id, name: tag.name }),
    },
  };
}

export function enqueueListeningMiss(
  outbox: SyncOutbox,
  userId: number | null,
  miss: { sentenceId: number },
): SyncOutbox {
  const base = prepareOutbox(outbox, userId);
  const seq = base.nextSeq;
  const key = String(miss.sentenceId);
  const { [key]: _removedClear, ...deleted } = base.deletedListeningMisses;
  return {
    ...base,
    nextSeq: seq + 1,
    listeningMisses: { ...base.listeningMisses, [key]: entry(seq, miss) },
    deletedListeningMisses: deleted,
  };
}

export function enqueueDeletedListeningMiss(
  outbox: SyncOutbox,
  userId: number | null,
  sentenceId: number,
): SyncOutbox {
  const base = prepareOutbox(outbox, userId);
  const seq = base.nextSeq;
  const key = String(sentenceId);
  const { [key]: _removedMiss, ...misses } = base.listeningMisses;
  return {
    ...base,
    nextSeq: seq + 1,
    listeningMisses: misses,
    deletedListeningMisses: {
      ...base.deletedListeningMisses,
      [key]: entry(seq, sentenceId),
    },
  };
}

export function enqueueDeletedWordProgress(
  outbox: SyncOutbox,
  userId: number | null,
  dictionaryEntryId: number,
): SyncOutbox {
  const base = prepareOutbox(outbox, userId);
  const seq = base.nextSeq;
  const key = String(dictionaryEntryId);
  const { [key]: _removedProgress, ...wordProgress } = base.wordProgress;
  return {
    ...base,
    nextSeq: seq + 1,
    wordProgress,
    suppressedWordProgress: {
      ...base.suppressedWordProgress,
      [key]: entry(seq, dictionaryEntryId),
    },
  };
}

export function enqueueDeletedStoryProgress(
  outbox: SyncOutbox,
  userId: number | null,
  storyId: number,
): SyncOutbox {
  const base = prepareOutbox(outbox, userId);
  const seq = base.nextSeq;
  const key = String(storyId);
  const { [key]: _removedProgress, ...storyProgress } = base.storyProgress;
  return {
    ...base,
    nextSeq: seq + 1,
    storyProgress,
    suppressedStoryProgress: {
      ...base.suppressedStoryProgress,
      [key]: entry(seq, storyId),
    },
  };
}

export function pendingOutboxCount(outbox: SyncOutbox): number {
  return (
    (outbox.settings ? 1 : 0) +
    Object.keys(outbox.wordProgress).length +
    Object.keys(outbox.tags).length +
    Object.keys(outbox.deletedTags).length +
    Object.keys(outbox.storyProgress).length +
    Object.keys(outbox.listeningMisses).length +
    Object.keys(outbox.deletedListeningMisses).length
  );
}

export function hasPendingOutbox(outbox: SyncOutbox): boolean {
  return (
    outbox.settings !== null ||
    Object.keys(outbox.wordProgress).length > 0 ||
    Object.keys(outbox.tags).length > 0 ||
    Object.keys(outbox.deletedTags).length > 0 ||
    Object.keys(outbox.storyProgress).length > 0 ||
    Object.keys(outbox.listeningMisses).length > 0 ||
    Object.keys(outbox.deletedListeningMisses).length > 0
  );
}

export function pendingWordKeys(outbox: SyncOutbox): Set<string> {
  return new Set(Object.keys(outbox.wordProgress));
}

export function pendingStoryKeys(outbox: SyncOutbox): Set<string> {
  return new Set(Object.keys(outbox.storyProgress));
}

export function suppressedWordKeys(outbox: SyncOutbox): Set<string> {
  return new Set(Object.keys(outbox.suppressedWordProgress ?? {}));
}

export function suppressedStoryKeys(outbox: SyncOutbox): Set<string> {
  return new Set(Object.keys(outbox.suppressedStoryProgress ?? {}));
}

export function pendingListeningKeys(outbox: SyncOutbox): Set<string> {
  return new Set([
    ...Object.keys(outbox.listeningMisses),
    ...Object.keys(outbox.deletedListeningMisses),
  ]);
}

export function pendingTagKeys(outbox: SyncOutbox): Set<string> {
  return new Set([
    ...Object.keys(outbox.tags),
    ...Object.keys(outbox.deletedTags),
  ]);
}

export function pendingDeletedTagNames(outbox: SyncOutbox): Set<string> {
  return new Set(
    Object.values(outbox.deletedTags).map((entry) =>
      String(entry.value?.name ?? '').trim().toLowerCase(),
    ),
  );
}

/** Snapshots the current outbox into a partial sync payload. */
export function takeOutboxBatch(outbox: SyncOutbox): OutboxBatch | null {
  if (!hasPendingOutbox(outbox)) return null;

  const payload: Record<string, unknown> = {};
  const seqs: OutboxBatch['seqs'] = {
    settings: null,
    wordProgress: {},
    tags: {},
    deletedTags: {},
    storyProgress: {},
    listeningMisses: {},
    deletedListeningMisses: {},
  };

  if (outbox.settings) {
    payload.settings = outbox.settings.value;
    seqs.settings = outbox.settings.seq;
  }
  if (Object.keys(outbox.wordProgress).length > 0) {
    payload.wordProgress = Object.values(outbox.wordProgress).map((e) => {
      const value = e.value ?? {};
      const tagIds = Array.isArray(value.tagIds)
        ? Array.from(new Set(value.tagIds.filter((id: any) => Number.isInteger(id) && id > 0))).sort(
            (a: any, b: any) => a - b,
          )
        : [];
      const { categoryId: _legacyCategoryId, ...rest } = value;
      return {
        ...rest,
        tagIds,
        // Legacy single-category alias for older backends; ignored when
        // `tagIds` is present on current backends.
        categoryId: tagIds.length > 0 ? tagIds[0] : null,
      };
    });
    for (const [key, e] of Object.entries(outbox.wordProgress)) seqs.wordProgress[key] = e.seq;
  }
  if (Object.keys(outbox.tags).length > 0) {
    const tags = Object.values(outbox.tags).map((e) => e.value);
    payload.tags = tags;
    payload.categories = tags;
    for (const [key, e] of Object.entries(outbox.tags)) seqs.tags[key] = e.seq;
  }
  if (Object.keys(outbox.deletedTags).length > 0) {
    const ids = Object.values(outbox.deletedTags).map((e) => e.value?.id ?? e.value);
    payload.deleteTags = ids;
    payload.deleteCategories = ids;
    for (const [key, e] of Object.entries(outbox.deletedTags)) {
      seqs.deletedTags[key] = e.seq;
    }
  }
  if (Object.keys(outbox.storyProgress).length > 0) {
    payload.storyProgress = Object.values(outbox.storyProgress).map((e) => e.value);
    for (const [key, e] of Object.entries(outbox.storyProgress)) {
      seqs.storyProgress[key] = e.seq;
    }
  }
  if (Object.keys(outbox.listeningMisses).length > 0) {
    payload.listeningMisses = Object.values(outbox.listeningMisses).map((e) => e.value);
    for (const [key, e] of Object.entries(outbox.listeningMisses)) {
      seqs.listeningMisses[key] = e.seq;
    }
  }
  if (Object.keys(outbox.deletedListeningMisses).length > 0) {
    payload.deleteListeningMisses = Object.values(outbox.deletedListeningMisses).map(
      (e) => e.value,
    );
    for (const [key, e] of Object.entries(outbox.deletedListeningMisses)) {
      seqs.deletedListeningMisses[key] = e.seq;
    }
  }
  return { payload, seqs };
}

function ackMap<T>(
  current: Record<string, OutboxEntry<T>>,
  sent: Record<string, number>,
): Record<string, OutboxEntry<T>> {
  const out: Record<string, OutboxEntry<T>> = {};
  for (const [key, entryValue] of Object.entries(current)) {
    const sentSeq = sent[key];
    if (sentSeq !== undefined && entryValue.seq === sentSeq) continue;
    out[key] = entryValue;
  }
  return out;
}

/** Removes only the acknowledged snapshot entries (newer edits survive). */
export function ackOutboxBatch(outbox: SyncOutbox, batch: OutboxBatch): SyncOutbox {
  const settings =
    outbox.settings &&
    batch.seqs.settings !== null &&
    outbox.settings.seq === batch.seqs.settings
      ? null
      : outbox.settings;
  return {
    ...outbox,
    settings,
    wordProgress: ackMap(outbox.wordProgress, batch.seqs.wordProgress),
    tags: ackMap(outbox.tags, batch.seqs.tags),
    deletedTags: ackMap(outbox.deletedTags, batch.seqs.deletedTags ?? {}),
    storyProgress: ackMap(outbox.storyProgress, batch.seqs.storyProgress),
    listeningMisses: ackMap(outbox.listeningMisses, batch.seqs.listeningMisses),
    deletedListeningMisses: ackMap(
      outbox.deletedListeningMisses,
      batch.seqs.deletedListeningMisses,
    ),
  };
}

function timestampMs(value: unknown): number {
  if (typeof value !== 'string' || value === '') return 0;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? 0 : ms;
}

export interface MergeOptions<T> {
  pendingKeys?: Set<string>;
  getUpdatedAt?: (value: T) => unknown;
}

/**
 * Merges server records into local records with last-write-wins per key.
 * Pending local records always win so unsent edits are never clobbered.
 */
/** Shallow record equality used to keep local object identity on no-op pulls. */
function shallowRecordEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (a[i] !== b[i]) return false;
    }
    return true;
  }
  const ak = Object.keys(a as Record<string, unknown>);
  const bk = Object.keys(b as Record<string, unknown>);
  if (ak.length !== bk.length) return false;
  for (const key of ak) {
    if ((a as any)[key] !== (b as any)[key]) return false;
  }
  return true;
}

export function mergeByUpdatedAt<T>(
  local: Record<string, T>,
  remote: Record<string, T>,
  opts: MergeOptions<T> = {},
): Record<string, T> {
  const pending = opts.pendingKeys ?? new Set<string>();
  const getUpdatedAt = opts.getUpdatedAt ?? ((value: T) => (value as any)?.updatedAt);
  // Copy-on-write: when the server has nothing newer (the common case on every
  // navigation refresh) return the exact same local map so React/IndexedDB
  // skip a full-state re-render and persist.
  let out: Record<string, T> = local;
  for (const [key, remoteValue] of Object.entries(remote)) {
    if (pending.has(key)) continue;
    const localValue = out[key];
    if (localValue === undefined) {
      if (out === local) out = { ...local };
      out[key] = remoteValue;
      continue;
    }
    const remoteTime = timestampMs(getUpdatedAt(remoteValue));
    const localTime = timestampMs(getUpdatedAt(localValue));
    if (remoteTime > localTime || (remoteTime === localTime && !shallowRecordEqual(localValue, remoteValue))) {
      if (out === local) out = { ...local };
      out[key] = remoteValue;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Sync conflict detection + resolution helpers
// ---------------------------------------------------------------------------
export type SyncConflictRecordType =
  | 'settings'
  | 'wordProgress'
  | 'tag'
  | 'listeningMiss';

export interface SyncConflict {
  id: string;
  language?: LanguageCode;
  recordType: SyncConflictRecordType;
  key: string;
  local: any;
  remote: any;
  localUpdatedAt: string | null;
  remoteUpdatedAt: string | null;
}

export interface DetectConflictsInput {
  outbox: SyncOutbox;
  language?: LanguageCode;
  localSettings?: Record<string, unknown> | null;
  remoteSettings?: Record<string, unknown> | null;
  localWordProgress?: Record<string, any>;
  remoteWordProgress?: Record<string, any>;
  localTags?: Array<{ id: number; name: string; createdAt?: string; updatedAt?: string }>;
  remoteTags?: Array<{ id: number; name: string; createdAt?: string; updatedAt?: string }>;
  localListeningMisses?: Record<string, any>;
  remoteListeningMisses?: Record<string, any>;
}

function stableStringify(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .filter((key) => record[key] !== undefined)
    .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
    .join(',')}}`;
}

function timeMs(value: unknown): number {
  if (typeof value !== 'string' || value === '') return 0;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? 0 : ms;
}

export function syncConflictSignature(conflict: SyncConflict): string {
  return [
    conflict.recordType,
    conflict.key,
    conflict.localUpdatedAt ?? '',
    conflict.remoteUpdatedAt ?? '',
    ...(conflict.language ? [conflict.language] : []),
  ].join('|');
}

/**
 * Detects conflicts where the same record has a pending local edit AND a
 * remote record that differs. Story progress is intentionally LWW (no
 * nagging); tombstones never conflict and never resurrect remote records.
 */
export function detectSyncConflicts(input: DetectConflictsInput): SyncConflict[] {
  const { outbox, language } = input;
  const conflicts: SyncConflict[] = [];
  const conflictId = (recordType: string, key: string) =>
    language === 'ru' ? `ru:${recordType}:${key}` : `${recordType}:${key}`;
  const withLanguage = <T extends SyncConflict>(conflict: T): T =>
    language ? { ...conflict, language } : conflict;

  // Settings: pending local snapshot differs from a remote settings value.
  if (
    outbox.settings &&
    input.remoteSettings &&
    typeof input.remoteSettings === 'object' &&
    stableStringify(outbox.settings.value) !== stableStringify(input.remoteSettings)
  ) {
    conflicts.push(withLanguage({
      id: conflictId('settings', 'settings'),
      recordType: 'settings',
      key: 'settings',
      local: outbox.settings.value,
      remote: input.remoteSettings,
      localUpdatedAt: outbox.settings.queuedAt ?? null,
      remoteUpdatedAt: null,
    }));
  }

  // Word progress: pending local + remote with a newer updatedAt.
  if (input.remoteWordProgress) {
    for (const [key, entry] of Object.entries(outbox.wordProgress)) {
      const remote = input.remoteWordProgress[key];
      if (!remote) continue;
      const local = entry.value ?? input.localWordProgress?.[key];
      if (!local) continue;
      const localUpdatedAt =
        typeof local.updatedAt === 'string' ? local.updatedAt : entry.queuedAt ?? null;
      const remoteUpdatedAt =
        typeof remote.updatedAt === 'string' ? remote.updatedAt : null;
      if (
        timeMs(remoteUpdatedAt) > timeMs(localUpdatedAt) &&
        stableStringify(local) !== stableStringify(remote)
      ) {
        conflicts.push(withLanguage({
          id: conflictId('wordProgress', key),
          recordType: 'wordProgress',
          key,
          local,
          remote,
          localUpdatedAt,
          remoteUpdatedAt,
        }));
      }
    }
  }

  // Tags: pending local rename/update + remote record with same id changed.
  if (input.remoteTags) {
    const deletedIds = new Set(Object.keys(outbox.deletedTags));
    for (const [key, entry] of Object.entries(outbox.tags)) {
      if (deletedIds.has(key)) continue;
      const remote = input.remoteTags.find((tag) => String(tag.id) === key);
      if (!remote) continue;
      const local = entry.value ?? input.localTags?.find((t) => String(t.id) === key);
      if (!local) continue;
      if (
        local.name !== remote.name ||
        (local.createdAt && remote.createdAt && local.createdAt !== remote.createdAt)
      ) {
        conflicts.push(withLanguage({
          id: conflictId('tag', key),
          recordType: 'tag',
          key,
          local,
          remote,
          localUpdatedAt: entry.queuedAt ?? null,
          remoteUpdatedAt: remote.updatedAt ?? remote.createdAt ?? null,
        }));
      }
    }
  }

  // Listening misses: pending local + remote with newer lastMissedAt.
  if (input.remoteListeningMisses) {
    for (const [key, entry] of Object.entries(outbox.listeningMisses)) {
      if (outbox.deletedListeningMisses[key]) continue;
      const remote = input.remoteListeningMisses[key];
      if (!remote) continue;
      const local = entry.value ?? input.localListeningMisses?.[key];
      if (!local) continue;
      const localUpdatedAt =
        typeof local.lastMissedAt === 'string' ? local.lastMissedAt : entry.queuedAt ?? null;
      const remoteUpdatedAt =
        typeof remote.lastMissedAt === 'string' ? remote.lastMissedAt : null;
      if (
        timeMs(remoteUpdatedAt) > timeMs(localUpdatedAt) &&
        stableStringify(local) !== stableStringify(remote)
      ) {
        conflicts.push(withLanguage({
          id: conflictId('listeningMiss', key),
          recordType: 'listeningMiss',
          key,
          local,
          remote,
          localUpdatedAt,
          remoteUpdatedAt,
        }));
      }
    }
  }

  return conflicts;
}

/** Removes one pending outbox record (used when choosing the remote version). */
export function removeOutboxRecord(
  outbox: SyncOutbox,
  recordType: SyncConflictRecordType,
  key: string,
): SyncOutbox {
  switch (recordType) {
    case 'settings':
      return { ...outbox, settings: null };
    case 'wordProgress': {
      const { [key]: _removed, ...wordProgress } = outbox.wordProgress;
      return { ...outbox, wordProgress };
    }
    case 'tag': {
      const { [key]: _removed, ...tags } = outbox.tags;
      return { ...outbox, tags };
    }
    case 'listeningMiss': {
      const { [key]: _removed, ...listeningMisses } = outbox.listeningMisses;
      return { ...outbox, listeningMisses };
    }
    default:
      return outbox;
  }
}
