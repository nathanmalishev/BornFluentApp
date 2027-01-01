/**
 * Versioned local backup / restore (schema v2, multi-language).
 *
 * v2 envelope data contains shared settings/retention/categories plus
 * `languages: { zh?, ru? }` buckets with per-language progress, listening
 * misses and custom dictionary entries. Legacy v1 files (flat progress fields)
 * import as Chinese (`zh`).
 *
 * Backups never include the session token, user credentials, media blobs,
 * sync server revision, activity log or outbox state.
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
import type { Tag, ListeningMiss, StoryProgress, WordProgress } from './store';
import type { DictionaryEntry, ProgressStatus } from './types';
import { supportedLanguageCodes, type LanguageCode } from './languages';

export const BACKUP_VERSION = 2;
export const BACKUP_APP = 'bornfluent';

export interface BackupLanguageData {
  wordProgress: Record<string, WordProgress>;
  storyProgress: Record<string, StoryProgress>;
  customDictionaryEntries: DictionaryEntry[];
  listeningMisses: Record<string, ListeningMiss>;
}

export interface BackupData {
  settings: UserSettings;
  tags: Tag[];
  /** Legacy alias written alongside `tags` for older app builds. */
  categories?: Tag[];
  retention: RetentionPreferences;
  languages: Partial<Record<LanguageCode, BackupLanguageData>>;
  /** Back-compat flat mirrors (zh) accepted on input / present on results. */
  wordProgress?: Record<string, WordProgress>;
  storyProgress?: Record<string, StoryProgress>;
  customDictionaryEntries?: DictionaryEntry[];
  listeningMisses?: Record<string, ListeningMiss>;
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

export interface BackupLanguagePreview {
  wordProgress: number;
  storyProgress: number;
  customDictionaryEntries: number;
  listeningMisses: number;
}

export interface BackupPreview {
  exportedAt: string;
  wordProgress: number;
  storyProgress: number;
  tags: number;
  customDictionaryEntries: number;
  listeningMisses: number;
  languages: Partial<Record<LanguageCode, BackupLanguagePreview>>;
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

function normalizeBackupTagIds(raw: any): number[] {
  const source = Array.isArray(raw?.tagIds)
    ? raw.tagIds
    : Array.isArray(raw?.tag_ids)
      ? raw.tag_ids
      : raw?.categoryId != null
        ? [raw.categoryId]
        : [];
  const out = new Set<number>();
  for (const value of source) {
    const id = positiveInt(value);
    if (id !== null) out.add(id);
  }
  return Array.from(out).sort((a, b) => a - b);
}

function normalizeWordProgressRow(key: string, raw: unknown): WordProgress | null {
  if (!isObject(raw)) return null;
  const dictionaryEntryId = positiveInt(raw.dictionaryEntryId) ?? positiveInt(Number(key));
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
    tagIds: normalizeBackupTagIds(raw),
    referenceSentenceId: positiveInt(raw.referenceSentenceId) ?? null,
    updatedAt: timestampOrEpoch(raw.updatedAt),
  };
}

function normalizeStoryProgressRow(key: string, raw: unknown): StoryProgress | null {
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

function normalizeTagRow(raw: unknown): Tag | null {
  if (!isObject(raw)) return null;
  const id = positiveInt(raw.id);
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (id === null || name === '' || name.length > 40) return null;
  const tag: Tag = {
    id,
    name,
    createdAt: timestampOrEpoch(raw.createdAt ?? raw.created_at),
  };
  const updatedAtRaw = raw.updatedAt ?? raw.updated_at;
  if (typeof updatedAtRaw === 'string' && updatedAtRaw !== '') tag.updatedAt = updatedAtRaw;
  return tag;
}

function normalizeBackupTags(raw: unknown): Tag[] {
  const list = Array.isArray(raw) ? raw : [];
  return normalizeList(list, normalizeTagRow, (tag) => tag.id);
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
    hskLevel:
      typeof raw.hskLevel === 'number' && Number.isFinite(raw.hskLevel)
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

function normalizeListeningMissRow(key: string, raw: unknown): ListeningMiss | null {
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

function emptyLanguageData(): BackupLanguageData {
  return {
    wordProgress: {},
    storyProgress: {},
    customDictionaryEntries: [],
    listeningMisses: {},
  };
}

function normalizeLanguageBucket(raw: unknown): BackupLanguageData {
  const source = isObject(raw) ? raw : {};
  return {
    wordProgress: normalizeRecordMap(source.wordProgress, normalizeWordProgressRow),
    storyProgress: normalizeRecordMap(source.storyProgress, normalizeStoryProgressRow),
    customDictionaryEntries: normalizeList(
      source.customDictionaryEntries,
      normalizeCustomEntry,
      (entry) => entry.id,
    ),
    listeningMisses: normalizeRecordMap(source.listeningMisses, normalizeListeningMissRow),
  };
}

/** Adds legacy categories/categoryId aliases to exported v2 backup data so older
 *  builds can still restore tag assignments. */
function withLegacyBackupAliases(data: BackupData): BackupData {
  const out = deepClone(data);
  out.categories = deepClone(data.tags);
  for (const code of supportedLanguageCodes()) {
    const bucket = out.languages[code];
    if (!bucket) continue;
    for (const row of Object.values(bucket.wordProgress)) {
      const tagIds = Array.isArray(row.tagIds) ? row.tagIds : [];
      (row as any).categoryId = tagIds.length > 0 ? tagIds[0] : null;
    }
  }
  return out;
}

interface NormalizedBackup {
  settings: UserSettings;
  tags: Tag[];
  retention: RetentionPreferences;
  languages: Partial<Record<LanguageCode, BackupLanguageData>>;
}

function normalizeBackup(raw: unknown): NormalizedBackup | BackupParseError {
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
  const tags = normalizeBackupTags((raw as any).tags ?? (raw as any).categories);
  const retention = normalizeRetention(raw.retention);
  const languages: Partial<Record<LanguageCode, BackupLanguageData>> = {};
  if (isObject(raw.languages)) {
    for (const code of supportedLanguageCodes()) {
      if (isObject(raw.languages[code])) {
        languages[code] = normalizeLanguageBucket(raw.languages[code]);
      }
    }
  } else {
    // Legacy v1: flat progress fields belong to Chinese.
    languages.zh = normalizeLanguageBucket(raw);
  }
  return { settings, tags, retention, languages };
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
  if (input.version !== 1 && input.version !== BACKUP_VERSION) {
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
  const normalized = normalizeBackup(input.data);
  if ('ok' in normalized) return normalized;
  const data: BackupData = withLegacyBackupAliases({
    settings: normalized.settings,
    tags: normalized.tags,
    retention: normalized.retention,
    languages: normalized.languages,
  });
  const envelope: BackupEnvelope = {
    version: BACKUP_VERSION,
    exportedAt: input.exportedAt,
    app: BACKUP_APP,
    data,
  };
  const languagePreview: Partial<Record<LanguageCode, BackupLanguagePreview>> = {};
  for (const code of supportedLanguageCodes()) {
    const bucket = normalized.languages[code];
    if (!bucket) continue;
    languagePreview[code] = {
      wordProgress: Object.keys(bucket.wordProgress).length,
      storyProgress: Object.keys(bucket.storyProgress).length,
      customDictionaryEntries: bucket.customDictionaryEntries.length,
      listeningMisses: Object.keys(bucket.listeningMisses).length,
    };
  }
  return {
    ok: true,
    envelope,
    preview: {
      exportedAt: envelope.exportedAt,
      wordProgress: Object.values(languagePreview).reduce((n, p) => n + (p?.wordProgress ?? 0), 0),
      storyProgress: Object.values(languagePreview).reduce((n, p) => n + (p?.storyProgress ?? 0), 0),
      tags: data.tags.length,
      customDictionaryEntries: Object.values(languagePreview).reduce(
        (n, p) => n + (p?.customDictionaryEntries ?? 0),
        0,
      ),
      listeningMisses: Object.values(languagePreview).reduce(
        (n, p) => n + (p?.listeningMisses ?? 0),
        0,
      ),
      languages: languagePreview,
    },
  };
}

/** Builds a clean v2 envelope containing only whitelisted backup fields. */
export function createBackupEnvelope(
  snapshot: BackupSnapshot,
  opts: { now?: Date } = {},
): BackupEnvelope {
  const exportedAt = (opts.now ?? new Date()).toISOString();
  const normalized = normalizeBackup(snapshot);
  const base: NormalizedBackup =
    'ok' in normalized
      ? { settings: normalizeSettings(undefined), tags: [], retention: normalizeRetention(undefined), languages: {} }
      : normalized;
  const data: BackupData = withLegacyBackupAliases({
    settings: base.settings,
    tags: base.tags,
    retention: base.retention,
    languages: base.languages,
  });
  return {
    version: BACKUP_VERSION,
    exportedAt,
    app: BACKUP_APP,
    data,
  };
}

export function serializeBackup(snapshot: BackupSnapshot, opts: { now?: Date } = {}): string {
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

export type BackupMode = 'replace' | 'merge';

export interface EntityChangeSummary {
  added: number;
  updated: number;
  skipped: number;
  removed: number;
}

export interface BackupLanguageSummary {
  wordProgress: EntityChangeSummary;
  storyProgress: EntityChangeSummary;
  customDictionaryEntries: EntityChangeSummary;
  listeningMisses: EntityChangeSummary;
}

export interface BackupApplySummary {
  wordProgress: EntityChangeSummary;
  storyProgress: EntityChangeSummary;
  tags: EntityChangeSummary;
  customDictionaryEntries: EntityChangeSummary;
  listeningMisses: EntityChangeSummary;
  settingsChanged: boolean;
  retentionChanged: boolean;
  languages: Partial<Record<LanguageCode, BackupLanguageSummary>>;
}

export interface BackupChangedKeys {
  wordProgress: string[];
  storyProgress: string[];
  listeningMisses: string[];
  tags: number[];
}

export type BackupChangedByLanguage = Partial<Record<LanguageCode, BackupChangedKeys>>;

export interface ApplyBackupResult {
  snapshot: BackupSnapshot;
  summary: BackupApplySummary;
  changed: BackupChangedKeys & { languages?: BackupChangedByLanguage };
  removed: BackupChangedKeys & { languages?: BackupChangedByLanguage };
}

function emptySummary(): EntityChangeSummary {
  return { added: 0, updated: 0, skipped: 0, removed: 0 };
}

function emptyChanged(): BackupChangedKeys {
  return { wordProgress: [], storyProgress: [], listeningMisses: [], tags: [] };
}

function emptyLanguageSummary(): BackupLanguageSummary {
  return {
    wordProgress: emptySummary(),
    storyProgress: emptySummary(),
    customDictionaryEntries: emptySummary(),
    listeningMisses: emptySummary(),
  };
}

function timeMs(value: string | null | undefined): number {
  if (!value) return 0;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : 0;
}

function stripLegacyBackupAliases(data: BackupData): BackupData {
  const out = deepClone(data) as BackupData & { categories?: Tag[] };
  delete out.categories;
  for (const code of supportedLanguageCodes()) {
    const bucket = out.languages[code];
    if (!bucket) continue;
    for (const row of Object.values(bucket.wordProgress)) {
      delete (row as any).categoryId;
    }
  }
  return out;
}

function cloneSnapshot(snapshot: BackupSnapshot): BackupSnapshot {
  const data = stripLegacyBackupAliases(
    createBackupEnvelope(snapshot, { now: new Date(0) }).data,
  );
  return {
    ...data,
    ...(data.languages.zh ?? {}),
    languages: data.languages,
  } as BackupSnapshot;
}

function mergeTimestampMap<T>(
  current: Record<string, T>,
  incoming: Record<string, T>,
  getUpdatedAt: (value: T) => string | null | undefined,
): { map: Record<string, T>; summary: EntityChangeSummary; changedKeys: string[] } {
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
    if (timeMs(getUpdatedAt(incomingValue)) >= timeMs(getUpdatedAt(currentValue))) {
      map[key] = incomingValue;
      summary.updated += 1;
      changedKeys.push(key);
    } else {
      summary.skipped += 1;
    }
  }
  return { map, summary, changedKeys };
}

function mergeIdList<T extends { id?: number }>(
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

function applyLanguageReplace(
  base: BackupLanguageData,
  next: BackupLanguageData,
): { bucket: BackupLanguageData; summary: BackupLanguageSummary; changed: BackupChangedKeys; removed: BackupChangedKeys } {
  const summary = emptyLanguageSummary();
  const changed = emptyChanged();
  const removed = emptyChanged();
  for (const [key] of Object.entries(next.wordProgress)) {
    if (base.wordProgress[key]) summary.wordProgress.updated += 1;
    else summary.wordProgress.added += 1;
    changed.wordProgress.push(key);
  }
  removed.wordProgress = Object.keys(base.wordProgress).filter((key) => !next.wordProgress[key]);
  summary.wordProgress.removed = removed.wordProgress.length;

  for (const [key] of Object.entries(next.storyProgress)) {
    if (base.storyProgress[key]) summary.storyProgress.updated += 1;
    else summary.storyProgress.added += 1;
    changed.storyProgress.push(key);
  }
  removed.storyProgress = Object.keys(base.storyProgress).filter((key) => !next.storyProgress[key]);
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
  return { bucket: deepClone(next), summary, changed, removed };
}

function applyLanguageMerge(
  base: BackupLanguageData,
  incoming: BackupLanguageData,
): { bucket: BackupLanguageData; summary: BackupLanguageSummary; changed: BackupChangedKeys } {
  const words = mergeTimestampMap(base.wordProgress, incoming.wordProgress, (v) => v.updatedAt);
  const stories = mergeTimestampMap(base.storyProgress, incoming.storyProgress, (v) => v.updatedAt);
  const misses = mergeTimestampMap(
    base.listeningMisses,
    incoming.listeningMisses,
    (v) => v.lastMissedAt,
  );
  const customEntries = mergeIdList(
    base.customDictionaryEntries,
    incoming.customDictionaryEntries,
    (item) => item.id,
  );
  return {
    bucket: {
      wordProgress: words.map,
      storyProgress: stories.map,
      customDictionaryEntries: customEntries.list,
      listeningMisses: misses.map,
    },
    summary: {
      wordProgress: words.summary,
      storyProgress: stories.summary,
      customDictionaryEntries: customEntries.summary,
      listeningMisses: misses.summary,
    },
    changed: {
      wordProgress: words.changedKeys,
      storyProgress: stories.changedKeys,
      listeningMisses: misses.changedKeys,
      tags: [],
    },
  };
}

function combineSummaries(
  perLanguage: Partial<Record<LanguageCode, BackupLanguageSummary>>,
  field: keyof BackupLanguageSummary,
): EntityChangeSummary {
  const out = emptySummary();
  for (const summary of Object.values(perLanguage)) {
    const item = summary?.[field];
    if (!item) continue;
    out.added += item.added;
    out.updated += item.updated;
    out.skipped += item.skipped;
    out.removed += item.removed;
  }
  return out;
}

function combineChanged(
  perLanguage: Partial<Record<LanguageCode, BackupChangedKeys>>,
  field: 'wordProgress' | 'storyProgress' | 'listeningMisses',
): string[] {
  const keys = new Set<string>();
  for (const changed of Object.values(perLanguage)) {
    for (const key of changed?.[field] ?? []) keys.add(key);
  }
  return Array.from(keys);
}

/**
 * Applies an imported backup snapshot.
 * - replace: each language included in the backup replaces that local language
 *   bucket; languages absent from the backup stay untouched.
 * - merge: per-language last-write-wins by updatedAt; categories/custom entries
 *   and settings/retention follow the same policies as v1.
 */
export function applyBackup(
  current: BackupSnapshot,
  incoming: BackupSnapshot,
  mode: BackupMode,
): ApplyBackupResult {
  const base = cloneSnapshot(current);
  const next = cloneSnapshot(incoming);
  const baseLanguages = base.languages ?? {};
  const nextLanguages = next.languages ?? {};

  const resultLanguages: Partial<Record<LanguageCode, BackupLanguageData>> = {};
  const languageSummaries: Partial<Record<LanguageCode, BackupLanguageSummary>> = {};
  const languageChanged: Partial<Record<LanguageCode, BackupChangedKeys>> = {};
  const languageRemoved: Partial<Record<LanguageCode, BackupChangedKeys>> = {};

  // Preserve local languages that are not part of the incoming backup.
  for (const code of supportedLanguageCodes()) {
    if (baseLanguages[code] && !(mode === 'replace' && nextLanguages[code])) {
      if (!nextLanguages[code]) resultLanguages[code] = deepClone(baseLanguages[code]);
    }
  }

  if (mode === 'replace') {
    for (const code of supportedLanguageCodes()) {
      const incomingBucket = nextLanguages[code];
      if (!incomingBucket) continue;
      const baseBucket = baseLanguages[code] ?? emptyLanguageData();
      const applied = applyLanguageReplace(baseBucket, incomingBucket);
      resultLanguages[code] = applied.bucket;
      languageSummaries[code] = applied.summary;
      languageChanged[code] = applied.changed;
      languageRemoved[code] = applied.removed;
    }
  } else {
    for (const code of supportedLanguageCodes()) {
      const incomingBucket = nextLanguages[code];
      const baseBucket = baseLanguages[code] ?? emptyLanguageData();
      if (!incomingBucket) {
        if (baseLanguages[code]) resultLanguages[code] = deepClone(baseBucket);
        continue;
      }
      const applied = applyLanguageMerge(baseBucket, incomingBucket);
      resultLanguages[code] = applied.bucket;
      languageSummaries[code] = applied.summary;
      languageChanged[code] = applied.changed;
      languageRemoved[code] = emptyChanged();
    }
  }

  // Shared tags.
  let tags: Tag[];
  const tagSummary = emptySummary();
  const changedTags: number[] = [];
  const removedTags: number[] = [];
  if (mode === 'replace') {
    tags = deepClone(next.tags);
    for (const tag of tags) {
      if (base.tags.some((item) => item.id === tag.id)) tagSummary.updated += 1;
      else tagSummary.added += 1;
      changedTags.push(tag.id);
    }
    removedTags.push(
      ...base.tags
        .filter((item) => !tags.some((other) => other.id === item.id))
        .map((item) => item.id),
    );
    tagSummary.removed = removedTags.length;
  } else {
    const merged = mergeIdList(base.tags, next.tags, (item) => item.id);
    tags = merged.list;
    Object.assign(tagSummary, merged.summary);
    changedTags.push(...merged.changed);
  }

  const summary: BackupApplySummary = {
    wordProgress: combineSummaries(languageSummaries, 'wordProgress'),
    storyProgress: combineSummaries(languageSummaries, 'storyProgress'),
    customDictionaryEntries: combineSummaries(languageSummaries, 'customDictionaryEntries'),
    listeningMisses: combineSummaries(languageSummaries, 'listeningMisses'),
    tags: tagSummary,
    settingsChanged: JSON.stringify(base.settings) !== JSON.stringify(next.settings),
    retentionChanged: JSON.stringify(base.retention) !== JSON.stringify(next.retention),
    languages: languageSummaries,
  };

  const changed: BackupChangedKeys & { languages?: BackupChangedByLanguage } = {
    wordProgress: combineChanged(languageChanged, 'wordProgress'),
    storyProgress: combineChanged(languageChanged, 'storyProgress'),
    listeningMisses: combineChanged(languageChanged, 'listeningMisses'),
    tags: changedTags,
    languages: languageChanged,
  };
  const removed: BackupChangedKeys & { languages?: BackupChangedByLanguage } = {
    wordProgress: combineChanged(languageRemoved, 'wordProgress'),
    storyProgress: combineChanged(languageRemoved, 'storyProgress'),
    listeningMisses: combineChanged(languageRemoved, 'listeningMisses'),
    tags: removedTags,
    languages: languageRemoved,
  };

  const zh = resultLanguages.zh;
  return {
    snapshot: {
      settings: deepClone(next.settings),
      retention: deepClone(next.retention),
      tags,
      languages: resultLanguages,
      wordProgress: zh?.wordProgress ?? {},
      storyProgress: zh?.storyProgress ?? {},
      customDictionaryEntries: zh?.customDictionaryEntries ?? [],
      listeningMisses: zh?.listeningMisses ?? {},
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
