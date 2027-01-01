/**
 * Persistent background-sync outbox + last-write-wins merge helpers.
 *
 * Mutations are applied locally first (so the UI stays instant and offline
 * works) and queued here. A background flusher sends only the changed records
 * to `POST /api/v1/sync`, retries on failure, and pauses while offline. Pulls
 * from `GET /api/v1/sync` are merged per-record using `updatedAt`, while any
 * still-pending local record always wins.
 */

import { languageConfig, supportedLanguageCodes, type LanguageCode } from './languages';

export const OUTBOX_KEY = 'bf:sync-outbox-v1';
export const OUTBOX_KEY_V2 = 'bf:sync-outbox-v2';

/** Client-assigned tag ids stay in this reserved range until the server
 *  returns the canonical id. Server ids are always far below it. */
export const LOCAL_TAG_ID_BASE = 1_000_000_000;
export function isTemporaryTagId(value: unknown): boolean {
  return typeof value === 'number' && Number.isInteger(value) && value >= LOCAL_TAG_ID_BASE;
}
export function nextTemporaryTagId(existingIds: Iterable<unknown>): number {
  let max = LOCAL_TAG_ID_BASE - 1;
  for (const value of existingIds) {
    if (typeof value === 'number' && Number.isInteger(value) && value > max) max = value;
  }
  return max + 1;
}
export interface MultiLanguageOutbox {
  version: 2;
  languages: Record<LanguageCode, SyncOutbox>;
}

export function createEmptyMultiOutbox(userId: number | null = null): MultiLanguageOutbox {
  const languages = {} as Record<LanguageCode, SyncOutbox>;
  for (const code of supportedLanguageCodes()) {
    languages[code] = createEmptyOutbox(userId);
  }
  return { version: 2, languages };
}

export function normalizeMultiOutbox(raw: unknown): MultiLanguageOutbox {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createEmptyMultiOutbox();
  }
  const value = raw as any;
  if (value.version === 2 && value.languages && typeof value.languages === 'object') {
    const languages = {} as Record<LanguageCode, SyncOutbox>;
    for (const code of supportedLanguageCodes()) {
      languages[code] = normalizeOutbox(value.languages[code]);
    }
    return { version: 2, languages };
  }
  // Legacy single-language (v1) outbox migrates to Chinese.
  return {
    version: 2,
    languages: {
      ...createEmptyMultiOutbox().languages,
      zh: normalizeOutbox(value),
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
  let total = 0;
  for (const code of supportedLanguageCodes()) {
    total += pendingOutboxCount(multi.languages[code]);
  }
  return total;
}

export function hasAnyPendingOutbox(multi: MultiLanguageOutbox): boolean {
  return supportedLanguageCodes().some((code) => hasPendingOutbox(multi.languages[code]));
}

export function languagesWithPendingOutbox(multi: MultiLanguageOutbox): LanguageCode[] {
  return supportedLanguageCodes().filter((code) => hasPendingOutbox(multi.languages[code]));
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
  storyProgress: Record<string, OutboxEntry>;
  listeningMisses: Record<string, OutboxEntry>;
  deletedListeningMisses: Record<string, OutboxEntry<number>>;
  /** Local-only suppression tombstones for records with no server delete API. */
  suppressedWordProgress: Record<string, OutboxEntry<number>>;
  suppressedStoryProgress: Record<string, OutboxEntry<number>>;
  suppressedTags: Record<string, OutboxEntry<{ id: number; name: string }>>;
}

export interface OutboxBatch {
  payload: Record<string, unknown>;
  seqs: {
    settings: number | null;
    wordProgress: Record<string, number>;
    tags: Record<string, number>;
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
    storyProgress: {},
    listeningMisses: {},
    deletedListeningMisses: {},
    suppressedWordProgress: {},
    suppressedStoryProgress: {},
    suppressedTags: {},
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
function normalizeOutboxTagIds(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const out = new Set<number>();
  for (const value of raw) {
    const parsed =
      typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value.trim()) : value;
    if (typeof parsed === 'number' && Number.isInteger(parsed) && parsed > 0) {
      out.add(parsed);
    }
  }
  return Array.from(out).sort((a, b) => a - b);
}
/** Migrates a pending word-progress value's legacy categoryId to tagIds. */
export function normalizeOutboxWordProgressValue(value: unknown): any {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const raw = value as Record<string, any>;
  const hasTagIds = Array.isArray(raw.tagIds) || Array.isArray(raw.tag_ids);
  let tagIds: number[];
  if (hasTagIds) {
    tagIds = normalizeOutboxTagIds(raw.tagIds ?? raw.tag_ids);
  } else {
    const legacy = raw.categoryId ?? raw.category_id ?? null;
    tagIds = typeof legacy === 'number' && Number.isInteger(legacy) && legacy > 0 ? [legacy] : [];
  }
  const {
    categoryId: _legacyCategoryId,
    category_id: _legacyCategorySnake,
    tag_ids: _legacyTagIds,
    ...rest
  } = raw;
  return { ...rest, tagIds };
}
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
  const rawWordProgress = normalizeEntryMap(value.wordProgress);
  const wordProgress: Record<string, OutboxEntry> = {};
  for (const [key, entryValue] of Object.entries(rawWordProgress)) {
    const normalized = normalizeOutboxWordProgressValue(entryValue.value);
    wordProgress[key] =
      normalized === entryValue.value ? entryValue : { ...entryValue, value: normalized };
  }
  const rawValue = value as any;
  const tags = {
    ...normalizeEntryMap(rawValue.categories),
    ...normalizeEntryMap(value.tags),
  };
  const suppressedTags = {
    ...normalizeEntryMap<{ id: number; name: string }>(rawValue.deletedCategories),
    ...normalizeEntryMap<{ id: number; name: string }>(rawValue.deletedTags),
    ...normalizeEntryMap<{ id: number; name: string }>(value.suppressedTags),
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
    storyProgress,
    listeningMisses,
    deletedListeningMisses,
    suppressedWordProgress,
    suppressedStoryProgress,
    suppressedTags,
  ]) {
    for (const entry of Object.values(map)) bump(entry);
  }
  return {
    userId: typeof value.userId === 'number' ? value.userId : null,
    nextSeq: maxSeq,
    settings,
    wordProgress,
    tags,
    storyProgress,
    listeningMisses,
    deletedListeningMisses,
    suppressedWordProgress,
    suppressedStoryProgress,
    suppressedTags,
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

export function clearSuppressedTags(
  outbox: SyncOutbox,
  target: { id?: number; name?: string },
): SyncOutbox {
  const current = outbox.suppressedTags ?? {};
  const nameKey = typeof target.name === 'string' ? target.name.trim().toLowerCase() : '';
  let changed = false;
  const next: Record<string, OutboxEntry<{ id: number; name: string }>> = {};
  for (const [key, entryValue] of Object.entries(current)) {
    const matchesId =
      target.id !== undefined && (key === String(target.id) || entryValue.value?.id === target.id);
    const matchesName =
      nameKey !== '' &&
      String(entryValue.value?.name ?? '')
        .trim()
        .toLowerCase() === nameKey;
    if (matchesId || matchesName) {
      changed = true;
      continue;
    }
    next[key] = entryValue;
  }
  return changed ? { ...outbox, suppressedTags: next } : outbox;
}
export function enqueueTag(
  outbox: SyncOutbox,
  userId: number | null,
  tag: { id: number; name?: string; createdAt?: string; updatedAt?: string },
): SyncOutbox {
  const base = clearSuppressedTags(prepareOutbox(outbox, userId), tag);
  const seq = base.nextSeq;
  const key = String(tag.id);
  return {
    ...base,
    nextSeq: seq + 1,
    tags: { ...base.tags, [key]: entry(seq, tag) },
  };
}

/** Records a local-only suppression tombstone without touching pending tag upserts. */
export function suppressTag(
  outbox: SyncOutbox,
  userId: number | null,
  tag: { id: number; name: string },
): SyncOutbox {
  const base = prepareOutbox(outbox, userId);
  const cleared = clearSuppressedTags(base, { name: tag.name });
  const seq = cleared.nextSeq;
  const key = String(tag.id);
  return {
    ...cleared,
    nextSeq: seq + 1,
    suppressedTags: {
      ...(cleared.suppressedTags ?? {}),
      [key]: entry(seq, { id: tag.id, name: tag.name }),
    },
  };
}
export function enqueueDeletedTag(
  outbox: SyncOutbox,
  userId: number | null,
  tag: { id: number; name: string },
): SyncOutbox {
  const base = prepareOutbox(outbox, userId);
  const key = String(tag.id);
  const { [key]: _removedUpdate, ...tags } = base.tags;
  return suppressTag({ ...base, tags }, userId, tag);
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
  return new Set(Object.keys(outbox.tags));
}

export function pendingDeletedTagNames(outbox: SyncOutbox): Set<string> {
  return new Set(
    Object.values(outbox.suppressedTags ?? {})
      .map((entry) =>
        String(entry.value?.name ?? '')
          .trim()
          .toLowerCase(),
      )
      .filter((name) => name !== ''),
  );
}

/** Snapshots the current outbox into a partial sync payload. */
export function suppressedTagIds(outbox: SyncOutbox): Set<number> {
  return new Set(
    Object.values(outbox.suppressedTags ?? {})
      .map((entry) => entry.value?.id)
      .filter((id): id is number => typeof id === 'number' && Number.isInteger(id)),
  );
}
function resolveTagIdMap(map: Map<number, number>, id: number): number {
  let current = id;
  const seen = new Set<number>();
  while (map.has(current) && !seen.has(current)) {
    seen.add(current);
    const next = map.get(current);
    if (next === undefined || next === current) break;
    current = next;
  }
  return current;
}
/** Rewrites local tag ids in pending outbox records after canonical-id adoption. */
export function remapOutboxTagIds(outbox: SyncOutbox, idMap: Map<number, number>): SyncOutbox {
  if (idMap.size === 0) return outbox;
  let changed = false;
  const nextWordProgress: Record<string, OutboxEntry> = {};
  for (const [key, entryValue] of Object.entries(outbox.wordProgress)) {
    const value = entryValue.value;
    if (!value || typeof value !== 'object') {
      nextWordProgress[key] = entryValue;
      continue;
    }
    const rawIds = Array.isArray(value.tagIds)
      ? value.tagIds
      : Array.isArray(value.tag_ids)
        ? value.tag_ids
        : typeof value.categoryId === 'number'
          ? [value.categoryId]
          : [];
    const mappedIds: number[] = (rawIds as unknown[])
      .filter((id): id is number => typeof id === 'number' && Number.isInteger(id) && id > 0)
      .map((id) => resolveTagIdMap(idMap, id));
    const mapped = Array.from(new Set<number>(mappedIds)).sort((a, b) => a - b);
    const same =
      Array.isArray(value.tagIds) &&
      value.tagIds.length === mapped.length &&
      value.tagIds.every((id: number, index: number) => id === mapped[index]);
    if (same) {
      nextWordProgress[key] = entryValue;
      continue;
    }
    changed = true;
    const { categoryId: _legacyCategoryId, tag_ids: _legacyTagIds, ...rest } = value;
    nextWordProgress[key] = {
      ...entryValue,
      value: { ...rest, tagIds: mapped },
    };
  }
  const nextTags: Record<string, OutboxEntry> = {};
  const orderedTags = Object.values(outbox.tags).sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
  for (const entryValue of orderedTags) {
    const value = entryValue.value;
    const oldId = value?.id;
    const newId =
      typeof oldId === 'number' && Number.isInteger(oldId) ? resolveTagIdMap(idMap, oldId) : oldId;
    if (oldId !== newId) changed = true;
    const nextValue = oldId !== newId ? { ...value, id: newId } : value;
    const key = String(newId);
    nextTags[key] = { ...entryValue, value: nextValue };
  }
  if (!changed) return outbox;
  return {
    ...outbox,
    wordProgress: nextWordProgress,
    tags: nextTags,
  };
}
export function takeOutboxBatch(
  outbox: SyncOutbox,
  opts: {
    /** Locally-known tags; used to include tag upserts referenced by word rows. */
    tags?: Array<{
      id: number;
      name: string;
      createdAt?: string;
      updatedAt?: string;
    }>;
  } = {},
): OutboxBatch | null {
  if (!hasPendingOutbox(outbox)) return null;

  const payload: Record<string, unknown> = {};
  const seqs: OutboxBatch['seqs'] = {
    settings: null,
    wordProgress: {},
    tags: {},
    storyProgress: {},
    listeningMisses: {},
    deletedListeningMisses: {},
  };

  if (outbox.settings) {
    payload.settings = outbox.settings.value;
    seqs.settings = outbox.settings.seq;
  }
  const referencedTagIds = new Set<number>();
  if (Object.keys(outbox.wordProgress).length > 0) {
    payload.wordProgress = Object.values(outbox.wordProgress).map((e) => {
      const value = e.value ?? {};
      const rawIds = Array.isArray(value.tagIds)
        ? value.tagIds
        : Array.isArray(value.tag_ids)
          ? value.tag_ids
          : typeof value.categoryId === 'number'
            ? [value.categoryId]
            : [];
      const tagIds = Array.from(
        new Set(rawIds.filter((id: any) => Number.isInteger(id) && id > 0)),
      ).sort((a: any, b: any) => a - b) as number[];
      for (const id of tagIds) referencedTagIds.add(id);
      const {
        categoryId: _legacyCategoryId,
        category_id: _legacyCategorySnake,
        tag_ids: _legacyTagIds,
        ...rest
      } = value;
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
  const knownTags = new Map<
    number,
    { id: number; name: string; createdAt?: string; updatedAt?: string }
  >();
  for (const tag of opts.tags ?? []) {
    if (tag && typeof tag.id === 'number' && typeof tag.name === 'string') {
      knownTags.set(tag.id, tag);
    }
  }
  const batchTags: Array<{
    id: number;
    name: string;
    createdAt?: string;
    updatedAt?: string;
  }> = [];
  const batchTagIds = new Set<number>();
  for (const [key, e] of Object.entries(outbox.tags)) {
    const tag = e.value;
    if (!tag || typeof tag.id !== 'number' || typeof tag.name !== 'string') continue;
    if (batchTagIds.has(tag.id)) continue;
    batchTags.push(tag);
    batchTagIds.add(tag.id);
    seqs.tags[key] = e.seq;
  }
  // Defense in depth: a word row may still reference a local tag whose upsert
  // entry was already acknowledged (or never queued); include it in the same
  // batch so the server can map the client id to its canonical id.
  for (const tagId of Array.from(referencedTagIds).sort((a, b) => a - b)) {
    if (batchTagIds.has(tagId)) continue;
    const tag = knownTags.get(tagId);
    if (!tag) continue;
    batchTags.push(tag);
    batchTagIds.add(tagId);
  }
  if (batchTags.length > 0) {
    payload.tags = batchTags;
    payload.categories = batchTags;
  }
  // Deleted tags are local-only tombstones; the backend does not process them.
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
export type SyncConflictRecordType = 'settings' | 'wordProgress' | 'tag' | 'listeningMiss';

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
  const conflictId = (recordType: string, key: string) => {
    const code = languageConfig(language).code;
    return code === 'zh' ? `${recordType}:${key}` : `${code}:${recordType}:${key}`;
  };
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
        typeof local.updatedAt === 'string' ? local.updatedAt : (entry.queuedAt ?? null);
      const remoteUpdatedAt = typeof remote.updatedAt === 'string' ? remote.updatedAt : null;
      if (
        timeMs(remoteUpdatedAt) > timeMs(localUpdatedAt) &&
        stableStringify(local) !== stableStringify(remote)
      ) {
        conflicts.push(
          withLanguage({
            id: conflictId('wordProgress', key),
            recordType: 'wordProgress',
            key,
            local,
            remote,
            localUpdatedAt,
            remoteUpdatedAt,
          }),
        );
      }
    }
  }

  // Tags: pending local rename/update + remote record with same id changed.
  if (input.remoteTags) {
    const deletedIds = new Set(Object.keys(outbox.suppressedTags ?? {}));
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
        conflicts.push(
          withLanguage({
            id: conflictId('tag', key),
            recordType: 'tag',
            key,
            local,
            remote,
            localUpdatedAt: entry.queuedAt ?? null,
            remoteUpdatedAt: remote.updatedAt ?? remote.createdAt ?? null,
          }),
        );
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
        typeof local.lastMissedAt === 'string' ? local.lastMissedAt : (entry.queuedAt ?? null);
      const remoteUpdatedAt = typeof remote.lastMissedAt === 'string' ? remote.lastMissedAt : null;
      if (
        timeMs(remoteUpdatedAt) > timeMs(localUpdatedAt) &&
        stableStringify(local) !== stableStringify(remote)
      ) {
        conflicts.push(
          withLanguage({
            id: conflictId('listeningMiss', key),
            recordType: 'listeningMiss',
            key,
            local,
            remote,
            localUpdatedAt,
            remoteUpdatedAt,
          }),
        );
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
