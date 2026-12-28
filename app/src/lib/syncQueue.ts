/**
 * Persistent background-sync outbox + last-write-wins merge helpers.
 *
 * Mutations are applied locally first (so the UI stays instant and offline
 * works) and queued here. A background flusher sends only the changed records
 * to `POST /api/v1/sync`, retries on failure, and pauses while offline. Pulls
 * from `GET /api/v1/sync` are merged per-record using `updatedAt`, while any
 * still-pending local record always wins.
 */

export const OUTBOX_KEY = 'bf:sync-outbox-v1';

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
  categories: Record<string, OutboxEntry>;
  deletedCategories: Record<string, OutboxEntry<{ id: number; name: string }>>;
  storyProgress: Record<string, OutboxEntry>;
  listeningMisses: Record<string, OutboxEntry>;
  deletedListeningMisses: Record<string, OutboxEntry<number>>;
}

export interface OutboxBatch {
  payload: Record<string, unknown>;
  seqs: {
    settings: number | null;
    wordProgress: Record<string, number>;
    categories: Record<string, number>;
    deletedCategories: Record<string, number>;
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
    categories: {},
    deletedCategories: {},
    storyProgress: {},
    listeningMisses: {},
    deletedListeningMisses: {},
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
  const categories = normalizeEntryMap(value.categories);
  const deletedCategories = normalizeEntryMap<{ id: number; name: string }>(
    value.deletedCategories,
  );
  const storyProgress = normalizeEntryMap(value.storyProgress);
  const listeningMisses = normalizeEntryMap(value.listeningMisses);
  const deletedListeningMisses = normalizeEntryMap<number>(value.deletedListeningMisses);
  for (const map of [
    wordProgress,
    categories,
    deletedCategories,
    storyProgress,
    listeningMisses,
    deletedListeningMisses,
  ]) {
    for (const entry of Object.values(map)) bump(entry);
  }
  return {
    userId: typeof value.userId === 'number' ? value.userId : null,
    nextSeq: maxSeq,
    settings,
    wordProgress,
    categories,
    deletedCategories,
    storyProgress,
    listeningMisses,
    deletedListeningMisses,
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
  return {
    ...base,
    nextSeq: seq + 1,
    wordProgress: { ...base.wordProgress, [key]: entry(seq, progress) },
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
  return {
    ...base,
    nextSeq: seq + 1,
    storyProgress: { ...base.storyProgress, [key]: entry(seq, progress) },
  };
}

export function enqueueCategory(
  outbox: SyncOutbox,
  userId: number | null,
  category: { id: number },
): SyncOutbox {
  const base = prepareOutbox(outbox, userId);
  const seq = base.nextSeq;
  const key = String(category.id);
  const { [key]: _removedDelete, ...deletedCategories } = base.deletedCategories;
  return {
    ...base,
    nextSeq: seq + 1,
    categories: { ...base.categories, [key]: entry(seq, category) },
    deletedCategories,
  };
}

export function enqueueDeletedCategory(
  outbox: SyncOutbox,
  userId: number | null,
  category: { id: number; name: string },
): SyncOutbox {
  const base = prepareOutbox(outbox, userId);
  const seq = base.nextSeq;
  const key = String(category.id);
  const { [key]: _removedUpdate, ...categories } = base.categories;
  return {
    ...base,
    nextSeq: seq + 1,
    categories,
    deletedCategories: {
      ...base.deletedCategories,
      [key]: entry(seq, { id: category.id, name: category.name }),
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

export function hasPendingOutbox(outbox: SyncOutbox): boolean {
  return (
    outbox.settings !== null ||
    Object.keys(outbox.wordProgress).length > 0 ||
    Object.keys(outbox.categories).length > 0 ||
    Object.keys(outbox.deletedCategories).length > 0 ||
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

export function pendingListeningKeys(outbox: SyncOutbox): Set<string> {
  return new Set([
    ...Object.keys(outbox.listeningMisses),
    ...Object.keys(outbox.deletedListeningMisses),
  ]);
}

export function pendingCategoryKeys(outbox: SyncOutbox): Set<string> {
  return new Set([
    ...Object.keys(outbox.categories),
    ...Object.keys(outbox.deletedCategories),
  ]);
}

export function pendingDeletedCategoryNames(outbox: SyncOutbox): Set<string> {
  return new Set(
    Object.values(outbox.deletedCategories).map((entry) =>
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
    categories: {},
    deletedCategories: {},
    storyProgress: {},
    listeningMisses: {},
    deletedListeningMisses: {},
  };

  if (outbox.settings) {
    payload.settings = outbox.settings.value;
    seqs.settings = outbox.settings.seq;
  }
  if (Object.keys(outbox.wordProgress).length > 0) {
    payload.wordProgress = Object.values(outbox.wordProgress).map((e) => e.value);
    for (const [key, e] of Object.entries(outbox.wordProgress)) seqs.wordProgress[key] = e.seq;
  }
  if (Object.keys(outbox.categories).length > 0) {
    payload.categories = Object.values(outbox.categories).map((e) => e.value);
    for (const [key, e] of Object.entries(outbox.categories)) seqs.categories[key] = e.seq;
  }
  if (Object.keys(outbox.deletedCategories).length > 0) {
    payload.deleteCategories = Object.values(outbox.deletedCategories).map(
      (e) => e.value?.id ?? e.value,
    );
    for (const [key, e] of Object.entries(outbox.deletedCategories)) {
      seqs.deletedCategories[key] = e.seq;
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
    categories: ackMap(outbox.categories, batch.seqs.categories),
    deletedCategories: ackMap(
      outbox.deletedCategories,
      batch.seqs.deletedCategories ?? {},
    ),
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
export function mergeByUpdatedAt<T>(
  local: Record<string, T>,
  remote: Record<string, T>,
  opts: MergeOptions<T> = {},
): Record<string, T> {
  const pending = opts.pendingKeys ?? new Set<string>();
  const getUpdatedAt = opts.getUpdatedAt ?? ((value: T) => (value as any)?.updatedAt);
  const out: Record<string, T> = { ...local };
  for (const [key, remoteValue] of Object.entries(remote)) {
    if (pending.has(key)) continue;
    const localValue = out[key];
    if (localValue === undefined) {
      out[key] = remoteValue;
      continue;
    }
    const remoteTime = timestampMs(getUpdatedAt(remoteValue));
    const localTime = timestampMs(getUpdatedAt(localValue));
    if (remoteTime >= localTime) out[key] = remoteValue;
  }
  return out;
}
