/**
 * Versioned local backup / restore.
 *
 * Pure serialization, validation, normalization and merge helpers. The
 * envelope intentionally includes only learning data and preferences:
 * settings, wordProgress, storyProgress, categories, customDictionaryEntries,
 * listeningMisses and retention preferences. It never includes the session
 * token, user credentials, media blobs, sync server revision or outbox state.
 */
import {
  normalizeRetention,
  type RetentionPreferences,
} from './activity';
import {
  isValidSettings,
  normalizeSettings,
  type UserSettings,
} from './settings';
import type { Category, ListeningMiss, StoryProgress, WordProgress } from './store';
import type { DictionaryEntry, ProgressStatus } from './types';

export const BACKUP_VERSION = 1;
export const BACKUP_APP = 'bornfluent';

export interface BackupData {
  settings: UserSettings;
  wordProgress: Record<string, WordProgress>;
  storyProgress: Record<string, StoryProgress>;
  categories: Category[];
  customDictionaryEntries: DictionaryEntry[];
  listeningMisses: Record<string, ListeningMiss>;
  retention: RetentionPreferences;
}

export type BackupSnapshot = BackupData;

export interface BackupEnvelope {
  version: number;
  exportedAt: string;
  app: string;
  data: BackupData;
}

export type BackupErrorCode =
  | 'invalid_json'
  | 'invalid_payload'
  | 'wrong_app'
  | 'unsupported_version'
  | 'missing_data'
  | 'invalid_settings';

export interface BackupParseError {
  ok: false;
  code: BackupErrorCode;
  message: string;
}

export interface BackupPreview {
  exportedAt: string;
  wordProgress: number;
  storyProgress: number;
  categories: number;
  customDictionaryEntries: number;
  listeningMisses: number;
}

export interface BackupParseSuccess {
  ok: true;
  envelope: BackupEnvelope;
  preview: BackupPreview;
}

export type BackupParseResult = BackupParseSuccess | BackupParseError;

const EPOCH_ISO = new Date(0).toISOString();
const PROGRESS_STATUSES: ProgressStatus[] = [
  'new',
  'saved',
  'learning',
  'known',
  'needs_practice',
];

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function intOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isInteger(value) ? value : fallback;
}

function numOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function stringOr(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}

function timestampOrEpoch(value: unknown): string {
  return typeof value === 'string' && value !== '' ? value : EPOCH_ISO;
}

function positiveInt(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null;
}

function normalizeWordProgressRow(
  key: string,
  raw: unknown,
): WordProgress | null {
  if (!isObject(raw)) return null;
  const dictionaryEntryId =
    positiveInt(raw.dictionaryEntryId) ?? positiveInt(Number(key));
  if (dictionaryEntryId === null) return null;
  const status = PROGRESS_STATUSES.includes(raw.status as ProgressStatus)
    ? (raw.status as ProgressStatus)
    : 'learning';
  return {
    dictionaryEntryId,
    status,
    dueAt: stringOrNull(raw.dueAt),
    intervalDays: Math.max(0, numOr(raw.intervalDays, 0)),
    easeFactor: Math.max(1.3, numOr(raw.easeFactor, 2.5)),
    reps: Math.max(0, intOr(raw.reps, 0)),
    lapses: Math.max(0, intOr(raw.lapses, 0)),
    knownStreak: Math.max(0, intOr(raw.knownStreak, 0)),
    lastReviewedAt: stringOrNull(raw.lastReviewedAt),
    categoryId: positiveInt(raw.categoryId) ?? null,
    referenceSentenceId: positiveInt(raw.referenceSentenceId) ?? null,
    updatedAt: timestampOrEpoch(raw.updatedAt),
  };
}

function normalizeStoryProgressRow(
  key: string,
  raw: unknown,
): StoryProgress | null {
  if (!isObject(raw)) return null;
  const storyId = positiveInt(raw.storyId) ?? positiveInt(Number(key));
  if (storyId === null) return null;
  const percent = Math.max(0, Math.min(100, numOr(raw.percentComplete, 0)));
  return {
    storyId,
    chapterId: positiveInt(raw.chapterId) ?? null,
    sentenceId: positiveInt(raw.sentenceId) ?? null,
    percentComplete: Math.round(percent * 10) / 10,
    completedAt: stringOrNull(raw.completedAt),
    lastReadAt: timestampOrEpoch(raw.lastReadAt),
    updatedAt: timestampOrEpoch(raw.updatedAt),
  };
}

function normalizeCategoryRow(raw: unknown): Category | null {
  if (!isObject(raw)) return null;
  const id = positiveInt(raw.id);
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (id === null || name === '') return null;
  return {
    id,
    name,
    createdAt: timestampOrEpoch(raw.createdAt),
  };
}

function normalizeCustomEntry(raw: unknown): DictionaryEntry | null {
  if (!isObject(raw)) return null;
  const id = positiveInt(raw.id);
  const simplified = typeof raw.simplified === 'string' ? raw.simplified.trim() : '';
  if (id === null || simplified === '') return null;
  const definitions = Array.isArray(raw.definitions)
    ? raw.definitions.filter((item): item is string => typeof item === 'string')
    : [];
  return {
    id,
    simplified,
    traditional: stringOrNull(raw.traditional),
    pinyin: stringOr(raw.pinyin, ''),
    definitions,
    hskLevel: typeof raw.hskLevel === 'number' && Number.isFinite(raw.hskLevel)
      ? Math.round(raw.hskLevel)
      : null,
    pos: stringOrNull(raw.pos),
    frequencyRank:
      typeof raw.frequencyRank === 'number' && Number.isFinite(raw.frequencyRank)
        ? Math.round(raw.frequencyRank)
        : null,
    audioKey: stringOrNull(raw.audioKey),
  };
}

function normalizeListeningMissRow(
  key: string,
  raw: unknown,
): ListeningMiss | null {
  if (!isObject(raw)) return null;
  const sentenceId = positiveInt(raw.sentenceId) ?? positiveInt(Number(key));
  if (sentenceId === null) return null;
  return {
    sentenceId,
    missCount: Math.max(1, intOr(raw.missCount, 1)),
    lastScore: Math.max(0, Math.min(100, numOr(raw.lastScore, 0))),
    lastMissedAt: timestampOrEpoch(raw.lastMissedAt),
  };
}

function normalizeRecordMap<T>(
  raw: unknown,
  normalizeRow: (key: string, value: unknown) => T | null,
): Record<string, T> {
  if (!isObject(raw)) return {};
  const out: Record<string, T> = {};
  for (const [key, value] of Object.entries(raw)) {
    const normalized = normalizeRow(key, value);
    if (normalized) out[key] = normalized;
  }
  return out;
}

function normalizeList<T>(
  raw: unknown,
  normalizeRow: (value: unknown) => T | null,
  keyOf: (value: T) => number,
): T[] {
  if (!Array.isArray(raw)) return [];
  const byKey = new Map<number, T>();
  for (const value of raw) {
    const normalized = normalizeRow(value);
    if (normalized) byKey.set(keyOf(normalized), normalized);
  }
  return Array.from(byKey.values()).sort((a, b) => keyOf(a) - keyOf(b));
}

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function normalizeBackupData(raw: unknown): BackupData | BackupParseError {
  if (!isObject(raw)) {
    return {
      ok: false,
      code: 'invalid_payload',
      message: 'Backup data must be an object.',
    };
  }
  let settings = normalizeSettings(undefined);
  if (raw.settings !== undefined) {
    if (!isObject(raw.settings)) {
      return {
        ok: false,
        code: 'invalid_settings',
        message: 'Backup settings are invalid.',
      };
    }
    settings = normalizeSettings(raw.settings);
    if (!isValidSettings(settings)) {
      return {
        ok: false,
        code: 'invalid_settings',
        message: 'Backup settings are invalid.',
      };
    }
  }
  const wordProgress = normalizeRecordMap(raw.wordProgress, normalizeWordProgressRow);
  const storyProgress = normalizeRecordMap(raw.storyProgress, normalizeStoryProgressRow);
  const categories = normalizeList(raw.categories, normalizeCategoryRow, (c) => c.id);
  const customDictionaryEntries = normalizeList(
    raw.customDictionaryEntries,
    normalizeCustomEntry,
    (e) => e.id,
  );
  const listeningMisses = normalizeRecordMap(
    raw.listeningMisses,
    normalizeListeningMissRow,
  );
  return {
    settings,
    wordProgress,
    storyProgress,
    categories,
    customDictionaryEntries,
    listeningMisses,
    retention: normalizeRetention(raw.retention),
  };
}

export function validateBackupEnvelope(input: unknown): BackupParseResult {
  if (!isObject(input)) {
    return {
      ok: false,
      code: 'invalid_payload',
      message: 'Backup file must contain a JSON object.',
    };
  }
  if (input.app !== BACKUP_APP) {
    return {
      ok: false,
      code: 'wrong_app',
      message: 'This file is not a BornFluent backup.',
    };
  }
  if (typeof input.version !== 'number' || !Number.isInteger(input.version)) {
    return {
      ok: false,
      code: 'invalid_payload',
      message: 'Backup version is missing or invalid.',
    };
  }
  if (input.version !== BACKUP_VERSION) {
    return {
      ok: false,
      code: 'unsupported_version',
      message: `Unsupported backup version ${input.version}.`,
    };
  }
  if (input.data === undefined) {
    return {
      ok: false,
      code: 'missing_data',
      message: 'Backup data is missing.',
    };
  }
  if (typeof input.exportedAt !== 'string') {
    return {
      ok: false,
      code: 'invalid_payload',
      message: 'Backup exportedAt timestamp is missing or invalid.',
    };
  }
  const data = normalizeBackupData(input.data);
  if ('ok' in data) return data;
  const envelope: BackupEnvelope = {
    version: BACKUP_VERSION,
    exportedAt: input.exportedAt,
    app: BACKUP_APP,
    data,
  };
  return {
    ok: true,
    envelope,
    preview: {
      exportedAt: envelope.exportedAt,
      wordProgress: Object.keys(data.wordProgress).length,
      storyProgress: Object.keys(data.storyProgress).length,
      categories: data.categories.length,
      customDictionaryEntries: data.customDictionaryEntries.length,
      listeningMisses: Object.keys(data.listeningMisses).length,
    },
  };
}

/** Builds a clean envelope containing only whitelisted backup fields. */
export function createBackupEnvelope(
  snapshot: BackupSnapshot,
  opts: { now?: Date } = {},
): BackupEnvelope {
  const exportedAt = (opts.now ?? new Date()).toISOString();
  const data: BackupData = {
    settings: normalizeSettings(snapshot.settings),
    wordProgress: normalizeRecordMap(snapshot.wordProgress, normalizeWordProgressRow),
    storyProgress: normalizeRecordMap(snapshot.storyProgress, normalizeStoryProgressRow),
    categories: normalizeList(snapshot.categories, normalizeCategoryRow, (c) => c.id),
    customDictionaryEntries: normalizeList(
      snapshot.customDictionaryEntries,
      normalizeCustomEntry,
      (e) => e.id,
    ),
    listeningMisses: normalizeRecordMap(
      snapshot.listeningMisses,
      normalizeListeningMissRow,
    ),
    retention: normalizeRetention(snapshot.retention),
  };
  return {
    version: BACKUP_VERSION,
    exportedAt,
    app: BACKUP_APP,
    data: deepClone(data),
  };
}

export function serializeBackup(
  snapshot: BackupSnapshot,
  opts: { now?: Date } = {},
): string {
  return JSON.stringify(createBackupEnvelope(snapshot, opts), null, 2);
}

export function parseBackupJson(text: string): BackupParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return {
      ok: false,
      code: 'invalid_json',
      message: 'Backup file is not valid JSON.',
    };
  }
  return validateBackupEnvelope(parsed);
}

export interface BackupImportOptions {
  mode: BackupMode;
}

export type BackupMode = 'replace' | 'merge';

export interface EntityChangeSummary {
  added: number;
  updated: number;
  skipped: number;
  removed: number;
}

export interface BackupApplySummary {
  wordProgress: EntityChangeSummary;
  storyProgress: EntityChangeSummary;
  categories: EntityChangeSummary;
  customDictionaryEntries: EntityChangeSummary;
  listeningMisses: EntityChangeSummary;
  settingsChanged: boolean;
  retentionChanged: boolean;
}

export interface BackupChangedKeys {
  wordProgress: string[];
  storyProgress: string[];
  listeningMisses: string[];
  categories: number[];
}

export interface ApplyBackupResult {
  snapshot: BackupSnapshot;
  summary: BackupApplySummary;
  changed: BackupChangedKeys;
  /** Keys removed from the local snapshot by replace mode. */
  removed: BackupChangedKeys;
}

function emptySummary(): EntityChangeSummary {
  return { added: 0, updated: 0, skipped: 0, removed: 0 };
}

function timeMs(value: string | null | undefined): number {
  if (!value) return 0;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : 0;
}

function cloneSnapshot(snapshot: BackupSnapshot): BackupSnapshot {
  return createBackupEnvelope(snapshot, { now: new Date(0) }).data;
}

function mergeTimestampMap<T>(
  current: Record<string, T>,
  incoming: Record<string, T>,
  getUpdatedAt: (value: T) => string | null | undefined,
): { map: Record<string, T>; summary: EntityChangeSummary; changedKeys: string[]; removed: number } {
  const map: Record<string, T> = { ...current };
  const summary = emptySummary();
  const changedKeys: string[] = [];
  for (const [key, incomingValue] of Object.entries(incoming)) {
    const currentValue = current[key];
    if (!currentValue) {
      map[key] = incomingValue;
      summary.added += 1;
      changedKeys.push(key);
      continue;
    }
    if (
      timeMs(getUpdatedAt(incomingValue)) >= timeMs(getUpdatedAt(currentValue))
    ) {
      map[key] = incomingValue;
      summary.updated += 1;
      changedKeys.push(key);
    } else {
      summary.skipped += 1;
    }
  }
  return { map, summary, changedKeys, removed: 0 };
}

/** Merges by numeric id, with incoming overriding same-id entries. */
function mergeIdList<T extends { id?: number; storyId?: number }>(
  current: T[],
  incoming: T[],
  keyOf: (value: T) => number,
): { list: T[]; summary: EntityChangeSummary; changed: number[] } {
  const map = new Map<number, T>();
  for (const item of current) map.set(keyOf(item), item);
  const summary = emptySummary();
  const changed: number[] = [];
  for (const item of incoming) {
    const key = keyOf(item);
    const existing = map.get(key);
    if (!existing) {
      summary.added += 1;
      changed.push(key);
    } else if (JSON.stringify(existing) !== JSON.stringify(item)) {
      summary.updated += 1;
      changed.push(key);
    } else {
      summary.skipped += 1;
      continue;
    }
    map.set(key, item);
  }
  const list = Array.from(map.values()).sort((a, b) => keyOf(a) - keyOf(b));
  return { list, summary, changed };
}

/**
 * Applies an imported backup snapshot using either:
 * - replace: all managed local data is replaced by the backup.
 * - merge: per-record last-write-wins by updatedAt (word/story/listening),
 *   incoming wins for same-id categories/custom entries, settings/retention.
 */
export function applyBackup(
  current: BackupSnapshot,
  incoming: BackupSnapshot,
  mode: BackupMode,
): ApplyBackupResult {
  const base = cloneSnapshot(current);
  const next = cloneSnapshot(incoming);
  const summary: BackupApplySummary = {
    wordProgress: emptySummary(),
    storyProgress: emptySummary(),
    categories: emptySummary(),
    customDictionaryEntries: emptySummary(),
    listeningMisses: emptySummary(),
    settingsChanged: JSON.stringify(base.settings) !== JSON.stringify(next.settings),
    retentionChanged: JSON.stringify(base.retention) !== JSON.stringify(next.retention),
  };
  const changed: BackupChangedKeys = {
    wordProgress: [],
    storyProgress: [],
    listeningMisses: [],
    categories: [],
  };
  const removed: BackupChangedKeys = {
    wordProgress: [],
    storyProgress: [],
    listeningMisses: [],
    categories: [],
  };

  if (mode === 'replace') {
    for (const [key] of Object.entries(next.wordProgress)) {
      if (base.wordProgress[key]) summary.wordProgress.updated += 1;
      else summary.wordProgress.added += 1;
      changed.wordProgress.push(key);
    }
    removed.wordProgress = Object.keys(base.wordProgress).filter(
      (key) => !next.wordProgress[key],
    );
    summary.wordProgress.removed = removed.wordProgress.length;

    for (const [key] of Object.entries(next.storyProgress)) {
      if (base.storyProgress[key]) summary.storyProgress.updated += 1;
      else summary.storyProgress.added += 1;
      changed.storyProgress.push(key);
    }
    removed.storyProgress = Object.keys(base.storyProgress).filter(
      (key) => !next.storyProgress[key],
    );
    summary.storyProgress.removed = removed.storyProgress.length;

    for (const [key] of Object.entries(next.listeningMisses)) {
      if (base.listeningMisses[key]) summary.listeningMisses.updated += 1;
      else summary.listeningMisses.added += 1;
      changed.listeningMisses.push(key);
    }
    removed.listeningMisses = Object.keys(base.listeningMisses).filter(
      (key) => !next.listeningMisses[key],
    );
    summary.listeningMisses.removed = removed.listeningMisses.length;

    for (const category of next.categories) {
      if (base.categories.some((item) => item.id === category.id)) {
        summary.categories.updated += 1;
      } else {
        summary.categories.added += 1;
      }
      changed.categories.push(category.id);
    }
    removed.categories = base.categories
      .filter((item) => !next.categories.some((other) => other.id === item.id))
      .map((item) => item.id);
    summary.categories.removed = removed.categories.length;

    for (const entry of next.customDictionaryEntries) {
      if (base.customDictionaryEntries.some((item) => item.id === entry.id)) {
        summary.customDictionaryEntries.updated += 1;
      } else {
        summary.customDictionaryEntries.added += 1;
      }
    }
    summary.customDictionaryEntries.removed = base.customDictionaryEntries.filter(
      (item) => !next.customDictionaryEntries.some((other) => other.id === item.id),
    ).length;

    return {
      snapshot: {
        settings: next.settings,
        wordProgress: next.wordProgress,
        storyProgress: next.storyProgress,
        categories: next.categories,
        customDictionaryEntries: next.customDictionaryEntries,
        listeningMisses: next.listeningMisses,
        retention: next.retention,
      },
      summary,
      changed,
      removed,
    };
  }

  // Merge mode.
  const words = mergeTimestampMap(
    base.wordProgress,
    next.wordProgress,
    (value) => value.updatedAt,
  );
  summary.wordProgress = words.summary;
  changed.wordProgress = words.changedKeys;

  const stories = mergeTimestampMap(
    base.storyProgress,
    next.storyProgress,
    (value) => value.updatedAt,
  );
  summary.storyProgress = stories.summary;
  changed.storyProgress = stories.changedKeys;

  const misses = mergeTimestampMap(
    base.listeningMisses,
    next.listeningMisses,
    (value) => value.lastMissedAt,
  );
  summary.listeningMisses = misses.summary;
  changed.listeningMisses = misses.changedKeys;

  const categories = mergeIdList(base.categories, next.categories, (item) => item.id);
  summary.categories = categories.summary;
  changed.categories = categories.changed;

  const customEntries = mergeIdList(
    base.customDictionaryEntries,
    next.customDictionaryEntries,
    (item) => item.id,
  );
  summary.customDictionaryEntries = customEntries.summary;

  return {
    snapshot: {
      settings: next.settings,
      wordProgress: words.map,
      storyProgress: stories.map,
      categories: categories.list,
      customDictionaryEntries: customEntries.list,
      listeningMisses: misses.map,
      retention: next.retention,
    },
    summary,
    changed,
    removed,
  };
}

/** Returns imported custom entries that collide with bundled/server entry ids. */
export function findCustomEntryIdCollisions(
  entries: DictionaryEntry[],
  nonCustomEntryIds: Iterable<number>,
): DictionaryEntry[] {
  const reserved = new Set(nonCustomEntryIds);
  return entries.filter((entry) => reserved.has(entry.id));
}
