/**
 * Local-first application store.
 *
 * Everything the learner does (reading progress, vocabulary SRS, saved words,
 * settings, listening misses, offline downloads) is persisted locally in
 * IndexedDB and is fully functional offline. When signed in and online, a
 * best-effort snapshot sync runs against the mobile API (docs/MOBILE_API_PLAN.md).
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useLocation } from 'react-router-dom';
import { api, ApiError, errorMessage, setApiLanguage, setAuthToken, type SyncState } from './api';
import {
  buildCatalogIndex,
  buildDictionaryIndex,
  loadCachedServerDictionaryEntries,
  loadCatalogJson,
  loadDictionaryJson,
  loadFormsIndex,
  loadServerDictionaryEntries,
  mergeDictionaryEntries,
  storyKnownWordStats,
  storyWordCount as countStoryWords,
  type CatalogIndex,
  type DictionaryIndex,
  type FormsIndex,
} from './catalog';
import {
  DEFAULT_LANGUAGE,
  languageConfig,
  languageFromPath,
  normalizeLanguage,
  supportedLanguageCodes,
  type LanguageCode,
  type LanguageConfig,
} from './languages';
import {
  addActivityEvent,
  clearActivity,
  clearPacks,
  deleteActivityEventsBefore,
  getAllActivityEvents,
  kvGet,
  kvSet,
} from './db';
import {
  DEFAULT_RETENTION,
  addDaysToKey,
  computeActivityAnalytics,
  computeGoalProgress,
  computeStreak,
  eventDayKey,
  localDateKey,
  makeActivityEvent,
  normalizeRetention,
  pruneActivityEvents,
  RETENTION_EVENT_RETENTION_DAYS,
  type ActivityAnalytics,
  type ActivityEvent,
  type ActivityEventInput,
  type GoalProgress,
  type RetentionPreferences,
  type StreakResult,
} from './activity';
import {
  OUTBOX_KEY,
  OUTBOX_KEY_V2,
  ackOutboxBatch,
  clearSuppressedTags,
  createEmptyMultiOutbox,
  createEmptyOutbox,
  hasAnyPendingOutbox,
  languagesWithPendingOutbox,
  normalizeMultiOutbox,
  outboxForLanguage,
  pendingOutboxCountAll,
  setOutboxForLanguage,
  enqueueTag,
  suppressTag,
  enqueueDeletedTag,
  enqueueDeletedListeningMiss,
  enqueueDeletedStoryProgress,
  enqueueDeletedWordProgress,
  enqueueListeningMiss,
  enqueueSettings,
  enqueueStoryProgress,
  enqueueWordProgress,
  hasPendingOutbox,
  detectSyncConflicts,
  mergeByUpdatedAt,
  normalizeOutbox,
  nextTemporaryTagId,
  remapOutboxTagIds,
  pendingTagKeys,
  pendingDeletedTagNames,
  suppressedTagIds,
  pendingListeningKeys,
  pendingOutboxCount,
  pendingStoryKeys,
  pendingWordKeys,
  suppressedStoryKeys,
  suppressedWordKeys,
  prepareOutbox,
  removeOutboxRecord,
  syncConflictSignature,
  takeOutboxBatch,
  type MultiLanguageOutbox,
  type SyncConflict,
  type SyncOutbox,
} from './syncQueue';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { BootSplash } from '../components/BootSplash';
import { StatusBar, Style as StatusBarStyle } from '@capacitor/status-bar';
import { App as CapApp } from '@capacitor/app';
import {
  cacheStory,
  clearMediaCache,
  downloadOfflineLibrary,
  downloadVocabAudio,
  initMediaStore,
  isStoryCached,
  mediaIndex,
  resolveMedia,
  type VocabDownloadProgress,
} from './mediaStore';
import type { ApiUser, DictionaryEntry, Story } from './types';
import { DEFAULT_SETTINGS, normalizeSettings, type UserSettings } from './settings';
import { cancelDailyReminder, rescheduleReminderIfNeeded } from './reminders';
import {
  applyBackup,
  findCustomEntryIdCollisions,
  type BackupApplySummary,
  type BackupMode,
  type BackupSnapshot,
} from './backup';
import {
  isValidImportStatus,
  isValidImportToken,
  makeCustomDictionaryEntry,
  nextCustomEntryId,
  parseImportTokens,
} from './vocabImport';

const EPOCH_ISO = new Date(0).toISOString();

export type WordStatus = 'new' | 'saved' | 'learning' | 'known' | 'needs_practice';
export type Rating = 'again' | 'hard' | 'good' | 'easy';

export interface WordProgress {
  dictionaryEntryId: number;
  status: WordStatus;
  dueAt: string | null;
  intervalDays: number;
  easeFactor: number;
  reps: number;
  lapses: number;
  knownStreak: number;
  lastReviewedAt: string | null;
  /** Sorted unique ids of tags attached to this word. */
  tagIds: number[];
  referenceSentenceId: number | null;
  updatedAt: string;
}

export type TagScope = 'all' | 'untagged' | { tagIds: number[]; match: 'any' | 'all' };

export interface TagCounts {
  all: number;
  untagged: number;
  tags: Record<number, number>;
}

export interface StoryProgress {
  storyId: number;
  chapterId: number | null;
  sentenceId: number | null;
  percentComplete: number;
  completedAt: string | null;
  lastReadAt: string;
  updatedAt: string;
}

export interface Tag {
  id: number;
  name: string;
  createdAt: string;
  updatedAt?: string;
}

export interface ListeningMiss {
  sentenceId: number;
  missCount: number;
  lastScore: number;
  lastMissedAt: string;
}

export interface OfflineLibraryDownload {
  status: 'idle' | 'downloading' | 'complete' | 'error' | 'paused';
  downloaded: number;
  total: number;
  failed: number;
  vocabDownloaded: number;
  vocabTotal: number;
  storyDownloaded: number;
  storyTotal: number;
  updatedAt: string | null;
  error?: string | null;
}

export interface OfflineState {
  /** Device-local offline mode: official stories + all vocab audio downloaded. */
  offlineMode: boolean;
  autoCacheStories: boolean;
  vocabDownload: VocabDownloadProgress;
  offlineLibrary: OfflineLibraryDownload;
}

export type SyncStatusKind = 'idle' | 'syncing' | 'synced' | 'offline' | 'error';

export interface SyncStatusState {
  status: SyncStatusKind;
  pendingCount: number;
  lastSyncedAt: string | null;
  lastError: string | null;
}

export interface FlashMessage {
  id: number;
  kind: 'info' | 'error';
  message: string;
}

export interface LanguageBucket {
  wordProgress: Record<string, WordProgress>;
  storyProgress: Record<string, StoryProgress>;
  listeningMisses: Record<string, ListeningMiss>;
  customDictionaryEntries: DictionaryEntry[];
  activity: ActivityEvent[];
  dailyChallenge: Record<string, unknown>;
}

export interface PersistedState {
  schemaVersion: number;
  /** Device-local study-language preference (not part of sync settings). */
  preferredLanguage: LanguageCode;
  /** True once the user has chosen a study language on this device. */
  languageChosen: boolean;
  sessionToken: string | null;
  user: ApiUser | null;
  serverRevision: number;
  settings: UserSettings;
  /** Per-language local state buckets (IDs overlap between zh/ru). */
  languages: Record<LanguageCode, LanguageBucket>;
  /** Active-language view mirrors (kept in sync on persist). */
  wordProgress: Record<string, WordProgress>;
  storyProgress: Record<string, StoryProgress>;
  tags: Tag[];
  listeningMisses: Record<string, ListeningMiss>;
  customDictionaryEntries: DictionaryEntry[];
  offline: OfflineState;
  retention: RetentionPreferences;
  activity: ActivityEvent[];
  lastSyncedAt: string | null;
}

const STATE_KEY = 'app-state-v1';
const DEFAULT_VOCAB_PROGRESS: VocabDownloadProgress = {
  status: 'idle',
  downloaded: 0,
  total: 0,
  failed: 0,
  updatedAt: null,
  error: null,
};

const DEFAULT_OFFLINE_LIBRARY: OfflineLibraryDownload = {
  status: 'idle',
  downloaded: 0,
  total: 0,
  failed: 0,
  vocabDownloaded: 0,
  vocabTotal: 0,
  storyDownloaded: 0,
  storyTotal: 0,
  updatedAt: null,
  error: null,
};

function emptyBucket(): LanguageBucket {
  return {
    wordProgress: {},
    storyProgress: {},
    listeningMisses: {},
    customDictionaryEntries: [],
    activity: [],
    dailyChallenge: {},
  };
}

export function normalizeTagIds(ids: unknown): number[] {
  const list = Array.isArray(ids) ? ids : typeof ids === 'number' ? [ids] : [];
  const out = new Set<number>();
  for (const raw of list) {
    const value = typeof raw === 'string' && /^\d+$/.test(raw.trim()) ? Number(raw.trim()) : raw;
    if (typeof value === 'number' && Number.isInteger(value) && value > 0) out.add(value);
  }
  return Array.from(out).sort((a, b) => a - b);
}

function normalizePersistedWordProgressRow(
  key: string,
  raw: any,
): WordProgress | null {
  if (!raw || typeof raw !== 'object') return null;
  const dictionaryEntryId =
    typeof raw.dictionaryEntryId === 'number' && Number.isInteger(raw.dictionaryEntryId)
      ? raw.dictionaryEntryId
      : /^\d+$/.test(key)
        ? Number(key)
        : null;
  if (dictionaryEntryId === null) return null;
  let tagIds: number[];
  if (Array.isArray(raw.tagIds) || Array.isArray(raw.tag_ids)) {
    tagIds = normalizeTagIds(raw.tagIds ?? raw.tag_ids);
  } else if (raw.tagIds === null) {
    tagIds = [];
  } else {
    const legacy = raw.categoryId ?? raw.category_id ?? null;
    tagIds =
      typeof legacy === 'number' && Number.isInteger(legacy) && legacy > 0
        ? [legacy]
        : [];
  }
  return {
    dictionaryEntryId,
    status: raw.status || 'learning',
    dueAt: raw.dueAt ?? raw.due_at ?? null,
    intervalDays: raw.intervalDays ?? raw.interval_days ?? 0,
    easeFactor: raw.easeFactor ?? raw.ease_factor ?? 2.5,
    reps: raw.reps ?? 0,
    lapses: raw.lapses ?? 0,
    knownStreak: raw.knownStreak ?? raw.known_streak ?? 0,
    lastReviewedAt: raw.lastReviewedAt ?? raw.last_reviewed_at ?? null,
    tagIds,
    referenceSentenceId: raw.referenceSentenceId ?? raw.reference_sentence_id ?? null,
    updatedAt: raw.updatedAt ?? raw.updated_at ?? EPOCH_ISO,
  };
}

function normalizePersistedWordProgressMap(raw: any): Record<string, WordProgress> {
  const out: Record<string, WordProgress> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [key, row] of Object.entries(raw)) {
    const normalized = normalizePersistedWordProgressRow(key, row);
    if (normalized) out[key] = normalized;
  }
  return out;
}

function normalizePersistedTag(raw: any): Tag | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'number' && Number.isInteger(raw.id) && raw.id > 0 ? raw.id : null;
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (id === null || name === '') return null;
  const createdAtRaw = raw.createdAt ?? raw.created_at;
  const createdAt =
    typeof createdAtRaw === 'string' && createdAtRaw !== ''
      ? createdAtRaw
      : new Date(0).toISOString();
  const updatedAtRaw = raw.updatedAt ?? raw.updated_at;
  const tag: Tag = { id, name, createdAt };
  if (typeof updatedAtRaw === 'string' && updatedAtRaw !== '') tag.updatedAt = updatedAtRaw;
  return tag;
}

function normalizePersistedTags(raw: any): Tag[] {
  if (!Array.isArray(raw)) return [];
  const byId = new Map<number, Tag>();
  for (const row of raw) {
    const tag = normalizePersistedTag(row);
    if (tag) byId.set(tag.id, tag);
  }
  return Array.from(byId.values());
}

function normalizeBucket(raw: any): LanguageBucket {
  const base = emptyBucket();
  if (!raw || typeof raw !== 'object') return base;
  return {
    wordProgress: normalizePersistedWordProgressMap(raw.wordProgress),
    storyProgress: raw.storyProgress && typeof raw.storyProgress === 'object' ? raw.storyProgress : {},
    listeningMisses:
      raw.listeningMisses && typeof raw.listeningMisses === 'object' ? raw.listeningMisses : {},
    customDictionaryEntries: Array.isArray(raw.customDictionaryEntries)
      ? raw.customDictionaryEntries
      : [],
    activity: Array.isArray(raw.activity) ? raw.activity : [],
    dailyChallenge:
      raw.dailyChallenge && typeof raw.dailyChallenge === 'object' ? raw.dailyChallenge : {},
  };
}

function emptyLanguageBuckets(): Record<LanguageCode, LanguageBucket> {
  const buckets = {} as Record<LanguageCode, LanguageBucket>;
  for (const code of supportedLanguageCodes()) buckets[code] = emptyBucket();
  return buckets;
}

/** Rebuilds a per-language outbox map for every supported language. */
function prepareOutboxForAllLanguages(
  multi: MultiLanguageOutbox,
  userId: number | null,
): MultiLanguageOutbox {
  const languages = {} as Record<LanguageCode, ReturnType<typeof prepareOutbox>>;
  for (const code of supportedLanguageCodes()) {
    languages[code] = prepareOutbox(outboxForLanguage(multi, code), userId);
  }
  return { version: 2, languages };
}

/** Copies the active-language top-level view into its bucket. */
function syncActiveBucket(state: PersistedState, language: LanguageCode): PersistedState {
  const bucket: LanguageBucket = {
    wordProgress: state.wordProgress,
    storyProgress: state.storyProgress,
    listeningMisses: state.listeningMisses,
    customDictionaryEntries: state.customDictionaryEntries,
    activity: state.activity,
    dailyChallenge: state.languages[language]?.dailyChallenge ?? {},
  };
  return {
    ...state,
    schemaVersion: 4,
    languages: {
      ...state.languages,
      [language]: bucket,
    },
  };
}

/** Switches the top-level active-language view to the target bucket. */
function viewLanguageBucket(
  state: PersistedState,
  language: LanguageCode,
  sourceLanguage?: LanguageCode,
): PersistedState {
  const source = sourceLanguage ?? state.preferredLanguage;
  const synced = syncActiveBucket(state, source);
  const bucket = synced.languages[language] ?? emptyBucket();
  return {
    ...synced,
    wordProgress: bucket.wordProgress,
    storyProgress: bucket.storyProgress,
    listeningMisses: bucket.listeningMisses,
    customDictionaryEntries: bucket.customDictionaryEntries,
    activity: bucket.activity,
  };
}

function defaultState(): PersistedState {
  return {
    schemaVersion: 4,
    preferredLanguage: DEFAULT_LANGUAGE,
    languageChosen: false,
    sessionToken: null,
    user: null,
    serverRevision: 0,
    settings: DEFAULT_SETTINGS,
    languages: emptyLanguageBuckets(),
    wordProgress: {},
    storyProgress: {},
    tags: [],
    listeningMisses: {},
    customDictionaryEntries: [],
    offline: {
      offlineMode: false,
      autoCacheStories: true,
      vocabDownload: { ...DEFAULT_VOCAB_PROGRESS },
      offlineLibrary: { ...DEFAULT_OFFLINE_LIBRARY },
    },
    retention: { ...DEFAULT_RETENTION },
    activity: [],
    lastSyncedAt: null,
  };
}

export function loadPersisted(raw: any): PersistedState {
  const base = defaultState();
  if (!raw || typeof raw !== 'object') return base;
  const hasBuckets = !!raw.languages && typeof raw.languages === 'object';
  const legacyZh: LanguageBucket = {
    wordProgress: normalizePersistedWordProgressMap(raw.wordProgress),
    storyProgress: raw.storyProgress && typeof raw.storyProgress === 'object' ? raw.storyProgress : {},
    listeningMisses:
      raw.listeningMisses && typeof raw.listeningMisses === 'object' ? raw.listeningMisses : {},
    customDictionaryEntries: Array.isArray(raw.customDictionaryEntries)
      ? raw.customDictionaryEntries
      : [],
    activity: Array.isArray(raw.activity) ? raw.activity : [],
    dailyChallenge: {},
  };
  const zhBucket = hasBuckets ? normalizeBucket(raw.languages?.zh) : normalizeBucket(legacyZh);
  const languages = {} as Record<LanguageCode, LanguageBucket>;
  for (const code of supportedLanguageCodes()) {
    languages[code] = hasBuckets ? normalizeBucket(raw.languages?.[code]) : emptyBucket();
  }
  languages.zh = zhBucket;
  const preferredLanguage =
    normalizeLanguage(raw.preferredLanguage ?? raw.chosenLanguage ?? raw.defaultLanguage) ??
    DEFAULT_LANGUAGE;
  const languageChosen =
    typeof raw.languageChosen === 'boolean'
      ? raw.languageChosen
      : true; // existing persisted state migrates as an already-chosen user
  const preferredBucket = languages[preferredLanguage];
  const activeTop = hasBuckets
    ? {
        wordProgress: preferredBucket.wordProgress,
        storyProgress: preferredBucket.storyProgress,
        listeningMisses: preferredBucket.listeningMisses,
        customDictionaryEntries: preferredBucket.customDictionaryEntries,
        activity: preferredBucket.activity,
      }
    : {
        wordProgress: zhBucket.wordProgress,
        storyProgress: zhBucket.storyProgress,
        listeningMisses: zhBucket.listeningMisses,
        customDictionaryEntries: zhBucket.customDictionaryEntries,
        activity: zhBucket.activity,
      };
  const { categories: _legacyCategories, ...rawRest } = raw as Record<string, unknown>;
  return {
    ...base,
    ...rawRest,
    schemaVersion: 4,
    preferredLanguage,
    languageChosen,
    languages,
    serverRevision: typeof raw.serverRevision === 'number' ? raw.serverRevision : 0,
    settings: normalizeSettings(raw.settings || {}),
    wordProgress: activeTop.wordProgress,
    storyProgress: activeTop.storyProgress,
    tags: normalizePersistedTags(raw.tags ?? raw.categories),
    listeningMisses: activeTop.listeningMisses,
    customDictionaryEntries: activeTop.customDictionaryEntries,
    offline: {
      offlineMode: raw.offline?.offlineMode === true,
      autoCacheStories: raw.offline?.autoCacheStories !== false,
      vocabDownload: { ...DEFAULT_VOCAB_PROGRESS, ...(raw.offline?.vocabDownload || {}) },
      offlineLibrary: {
        ...DEFAULT_OFFLINE_LIBRARY,
        ...(raw.offline?.offlineLibrary || {}),
      },
    },
    retention: normalizeRetention(raw.retention),
    activity: activeTop.activity,
    lastSyncedAt: typeof raw.lastSyncedAt === 'string' ? raw.lastSyncedAt : null,
  };
}

async function loadLanguageContent(
  language: LanguageCode,
  customEntries: DictionaryEntry[] = [],
): Promise<{ catalog: CatalogIndex; dictionary: DictionaryIndex; forms: FormsIndex }> {
  const [catalogJson, bundledEntries, cachedServerEntries, forms] = await Promise.all([
    loadCatalogJson(language),
    loadDictionaryJson(language),
    loadCachedServerDictionaryEntries(language),
    loadFormsIndex(language),
  ]);
  const catalogIdx = buildCatalogIndex(catalogJson, language);
  const bundledWithServer = mergeDictionaryEntries(bundledEntries, cachedServerEntries);
  const knownIds = new Set(bundledWithServer.map((entry) => entry.id));
  const allEntries = [
    ...bundledWithServer,
    ...customEntries.filter((entry) => !knownIds.has(entry.id)),
  ];
  return {
    catalog: catalogIdx,
    dictionary: buildDictionaryIndex(allEntries, language),
    forms,
  };
}

// ---------------------------------------------------------------------------
// SRS adapter — wraps lib/srs.ts (ported from LanguageApp.Vocabulary.SRS).
// ---------------------------------------------------------------------------
import { scheduleReview as srsScheduleReview } from './srs';

function makeWordProgress(
  entryId: number,
  status: WordStatus,
  opts: { now?: Date; tagIds?: number[]; referenceSentenceId?: number | null } = {},
): WordProgress {
  const now = (opts.now || new Date()).toISOString();
  const due = status === 'learning' || status === 'needs_practice' ? now : null;
  return {
    dictionaryEntryId: entryId,
    status,
    dueAt: due,
    intervalDays: 0,
    easeFactor: 2.5,
    reps: 0,
    lapses: 0,
    knownStreak: 0,
    lastReviewedAt: null,
    tagIds: normalizeTagIds(opts.tagIds ?? []),
    referenceSentenceId: opts.referenceSentenceId ?? null,
    updatedAt: now,
  };
}

function applyRatingToProgress(progress: WordProgress, rating: Rating, now: Date): WordProgress {
  const result = srsScheduleReview(
    {
      intervalDays: progress.intervalDays,
      easeFactor: progress.easeFactor,
      reps: progress.reps,
      lapses: progress.lapses,
      knownStreak: progress.knownStreak,
      status: progress.status,
    },
    rating,
    now,
  );
  return {
    ...progress,
    intervalDays: result.intervalDays,
    easeFactor: result.easeFactor,
    reps: result.reps,
    lapses: result.lapses,
    knownStreak: result.knownStreak,
    status: result.status as WordStatus,
    dueAt: result.dueAt.toISOString(),
    lastReviewedAt: result.lastReviewedAt.toISOString(),
    updatedAt: now.toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Server sync state conversion + last-write-wins merging
// ---------------------------------------------------------------------------
function serverWordProgressToLocal(
  rows: any[],
  excludedTagIds: Set<number> = new Set(),
): Record<string, WordProgress> {
  const out: Record<string, WordProgress> = {};
  const resolveTag = (id: unknown): number | null => {
    if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0) return null;
    if (excludedTagIds.has(id)) return null;
    return id;
  };
  for (const r of rows || []) {
    const id = r.dictionaryEntryId ?? r.dictionary_entry_id;
    if (!id) continue;
    let tagIds: number[];
    const hasTagIds = Array.isArray(r.tagIds) || Array.isArray(r.tag_ids);
    if (hasTagIds) {
      tagIds = normalizeTagIds(
        (Array.isArray(r.tagIds) ? r.tagIds : r.tag_ids).map((value: unknown) => resolveTag(value)),
      );
    } else {
      const legacy = r.categoryId ?? r.category_id ?? null;
      const mapped = resolveTag(legacy);
      tagIds = mapped === null ? [] : [mapped];
    }
    out[String(id)] = {
      dictionaryEntryId: id,
      status: r.status || 'learning',
      dueAt: r.dueAt ?? r.due_at ?? null,
      intervalDays: r.intervalDays ?? r.interval_days ?? 0,
      easeFactor: r.easeFactor ?? r.ease_factor ?? 2.5,
      reps: r.reps ?? 0,
      lapses: r.lapses ?? 0,
      knownStreak: r.knownStreak ?? r.known_streak ?? 0,
      lastReviewedAt: r.lastReviewedAt ?? r.last_reviewed_at ?? null,
      tagIds,
      referenceSentenceId: r.referenceSentenceId ?? r.reference_sentence_id ?? null,
      updatedAt: r.updatedAt ?? r.updated_at ?? EPOCH_ISO,
    };
  }
  return out;
}

function serverStoryProgressToLocal(rows: any[]): Record<string, StoryProgress> {
  const out: Record<string, StoryProgress> = {};
  for (const r of rows || []) {
    const id = r.storyId ?? r.story_id;
    if (!id) continue;
    out[String(id)] = {
      storyId: id,
      chapterId: r.chapterId ?? r.chapter_id ?? null,
      sentenceId: r.sentenceId ?? r.sentence_id ?? null,
      percentComplete: r.percentComplete ?? r.percent_complete ?? 0,
      completedAt: r.completedAt ?? r.completed_at ?? null,
      lastReadAt: r.lastReadAt ?? r.last_read_at ?? EPOCH_ISO,
      updatedAt: r.updatedAt ?? r.updated_at ?? EPOCH_ISO,
    };
  }
  return out;
}

function serverListeningMissesToLocal(rows: any[]): Record<string, ListeningMiss> {
  const out: Record<string, ListeningMiss> = {};
  for (const r of rows || []) {
    const sid = r.sentenceId ?? r.sentence_id;
    if (!sid) continue;
    out[String(sid)] = {
      sentenceId: sid,
      missCount: r.missCount ?? r.miss_count ?? 1,
      lastScore: r.lastScore ?? r.last_score ?? 0,
      lastMissedAt: r.lastMissedAt ?? r.last_missed_at ?? EPOCH_ISO,
    };
  }
  return out;
}

function serverTagsToLocal(rows: any[]): Tag[] {
  const out: Tag[] = [];
  for (const r of rows || []) {
    const tag = normalizePersistedTag(r);
    if (tag) out.push(tag);
  }
  return out;
}

function shallowEqualValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (!shallowEqualValue(a[i], b[i])) return false;
    }
    return true;
  }
  const ak = Object.keys(a as Record<string, unknown>);
  const bk = Object.keys(b as Record<string, unknown>);
  if (ak.length !== bk.length) return false;
  for (const key of ak) {
    if (!shallowEqualValue((a as any)[key], (b as any)[key])) return false;
  }
  return true;
}

function sameArrayContents<T>(a: T[], b: T[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function tagUpdatedMs(tag: Tag): number {
  const raw = tag.updatedAt ?? tag.createdAt ?? '';
  const ms = Date.parse(raw);
  return Number.isNaN(ms) ? 0 : ms;
}
function sameTagCreatedAt(a: Tag, b: Tag): boolean {
  return (
    typeof a.createdAt === 'string' &&
    a.createdAt !== '' &&
    typeof b.createdAt === 'string' &&
    b.createdAt !== '' &&
    a.createdAt === b.createdAt
  );
}
function mergeTagRecord(local: Tag, remote: Tag, id: number, pending: boolean): Tag {
  const localMs = tagUpdatedMs(local);
  const remoteMs = tagUpdatedMs(remote);
  const preferRemote = !pending && remoteMs > localMs;
  const base = preferRemote ? { ...local, ...remote } : { ...remote, ...local };
  const out: Tag = {
    id,
    name: base.name,
    createdAt: base.createdAt || remote.createdAt || local.createdAt,
  };
  const updatedAt = preferRemote
    ? (remote.updatedAt ?? local.updatedAt)
    : (local.updatedAt ?? remote.updatedAt);
  if (updatedAt) out.updatedAt = updatedAt;
  return out;
}
function resolveMappedTagId(map: Map<number, number>, start: number): number {
  let current = start;
  const seen = new Set<number>();
  while (map.has(current) && !seen.has(current)) {
    seen.add(current);
    const next = map.get(current);
    if (next === undefined || next === current) break;
    current = next;
  }
  return current;
}
function remapWordProgressTagIds(
  map: Record<string, WordProgress>,
  idMap: Map<number, number>,
): Record<string, WordProgress> {
  if (idMap.size === 0) return map;
  let changed = false;
  const out: Record<string, WordProgress> = {};
  for (const [key, row] of Object.entries(map)) {
    const currentIds = Array.isArray(row.tagIds) ? row.tagIds : [];
    const mapped = normalizeTagIds(currentIds.map((id) => resolveMappedTagId(idMap, id)));
    const same =
      currentIds.length === mapped.length && currentIds.every((id, index) => id === mapped[index]);
    if (same) {
      out[key] = row;
    } else {
      changed = true;
      out[key] = { ...row, tagIds: mapped };
    }
  }
  return changed ? out : map;
}
function remapMultiOutboxTagIds(
  multi: MultiLanguageOutbox,
  idMap: Map<number, number>,
): MultiLanguageOutbox {
  if (idMap.size === 0) return multi;
  const languages = { ...multi.languages };
  let changed = false;
  for (const code of supportedLanguageCodes()) {
    const current = outboxForLanguage(multi, code);
    const next = remapOutboxTagIds(current, idMap);
    if (next !== current) {
      languages[code] = next;
      changed = true;
    }
  }
  return changed ? { ...multi, languages } : multi;
}
function withGlobalTagTombstones(outbox: SyncOutbox, multi: MultiLanguageOutbox): SyncOutbox {
  const suppressedTags: NonNullable<SyncOutbox['suppressedTags']> = {
    ...(outbox.suppressedTags ?? {}),
  };
  for (const code of supportedLanguageCodes()) {
    Object.assign(suppressedTags, outboxForLanguage(multi, code).suppressedTags ?? {});
  }
  Object.assign(suppressedTags, outbox.suppressedTags ?? {});
  if (Object.keys(suppressedTags).length === 0) return outbox;
  return { ...outbox, suppressedTags };
}
interface MergeServerOptions {
  adoptSettings?: boolean;
  language?: LanguageCode;
  me?: { user?: ApiUser; settings?: Record<string, unknown> | null } | null;
  onConflicts?: (conflicts: SyncConflict[]) => void;
  onTagIdMap?: (idMap: Map<number, number>) => void;
  onTagRelocated?: (tags: Tag[]) => void;
  onTagSuppressed?: (tags: Array<{ id: number; name: string }>) => void;
}

export function applyServerSyncToState(
  current: PersistedState,
  sync: SyncState | null | undefined,
  outbox: SyncOutbox,
  opts: MergeServerOptions = {},
): PersistedState {
  let next = current;
  const setField = <K extends keyof PersistedState>(key: K, value: PersistedState[K]) => {
    if (next[key] === value) return;
    if (next === current) next = { ...current };
    next[key] = value;
  };

  if (opts.me?.user && !shallowEqualValue(current.user, opts.me.user)) {
    setField('user', opts.me.user);
  }

  const remoteSettings = sync?.settings ?? opts.me?.settings ?? null;
  if (remoteSettings && (opts.adoptSettings || !outbox.settings)) {
    // Wire settings are the 13 mobile keys (no `script`): preserve local-only
    // fields such as the Chinese script preference when applying remote data.
    const normalized = normalizeSettings({
      ...(current.settings as unknown as Record<string, unknown>),
      ...(remoteSettings as Record<string, unknown>),
    });
    if (!shallowEqualValue(current.settings, normalized)) {
      setField('settings', normalized);
    }
  }

  if (sync) {
    if (typeof sync.revision === 'number' && sync.revision > (current.serverRevision || 0)) {
      setField('serverRevision', sync.revision);
    }
    const remoteTags = serverTagsToLocal(sync.tags ?? sync.categories ?? []);
    const pendingTags = pendingTagKeys(outbox);
    const pendingDeletedNames = pendingDeletedTagNames(outbox);
    const tombstoneIds = suppressedTagIds(outbox);
    const deletedRemoteIds = new Set<number>();
    const localToCanonical = new Map<number, number>();
    const relocatedTags: Tag[] = [];
    const suppressedByRename: Array<{ id: number; name: string }> = [];
    const byId = new Map<string, Tag>();
    const byName = new Map<string, Tag>();
    for (const tag of current.tags) {
      byId.set(String(tag.id), tag);
      const nameKey = tag.name.trim().toLowerCase();
      if (!byName.has(nameKey)) byName.set(nameKey, tag);
    }
    let tempCounter = nextTemporaryTagId(Array.from(byId.values()).map((tag) => tag.id));
    const allocateTempId = (): number => {
      while (byId.has(String(tempCounter))) tempCounter += 1;
      const id = tempCounter;
      tempCounter += 1;
      return id;
    };
    const relocateLocalTag = (tag: Tag): Tag => {
      const nextId = allocateTempId();
      const relocated = { ...tag, id: nextId };
      byId.delete(String(tag.id));
      byId.set(String(nextId), relocated);
      byName.set(tag.name.trim().toLowerCase(), relocated);
      localToCanonical.set(tag.id, nextId);
      relocatedTags.push(relocated);
      return relocated;
    };
    const registerCanonical = (localTag: Tag, remote: Tag, pending: boolean) => {
      byId.delete(String(localTag.id));
      const merged = mergeTagRecord(localTag, remote, remote.id, pending);
      if (localTag.id !== remote.id) localToCanonical.set(localTag.id, remote.id);
      byId.set(String(remote.id), merged);
      byName.set(remote.name.trim().toLowerCase(), merged);
      return merged;
    };
    if (remoteTags.length > 0 || sync.tags !== undefined || sync.categories !== undefined) {
      for (const remote of remoteTags) {
        const key = String(remote.id);
        const nameKey = remote.name.trim().toLowerCase();
        if (pendingDeletedNames.has(nameKey) || tombstoneIds.has(remote.id)) {
          deletedRemoteIds.add(remote.id);
          continue;
        }
        const localByName = byName.get(nameKey);
        const localById = byId.get(key);
        if (localByName) {
          const pending = pendingTags.has(String(localByName.id)) || pendingTags.has(key);
          if (localByName.id === remote.id) {
            const merged = mergeTagRecord(localByName, remote, remote.id, pending);
            byId.set(key, merged);
            byName.set(nameKey, merged);
            continue;
          }
          if (localById && localById.id !== localByName.id) {
            if (sameTagCreatedAt(localById, remote)) {
              // Same server record (e.g. remote rename); merge into canonical id.
              const mappedId = localByName.id;
              byId.delete(String(mappedId));
              localToCanonical.set(mappedId, remote.id);
              const merged = mergeTagRecord(localById, remote, remote.id, pendingTags.has(key));
              byId.set(key, merged);
              byName.set(nameKey, merged);
              continue;
            }
            relocateLocalTag(localById);
          }
          registerCanonical(localByName, remote, pending);
          continue;
        }
        if (localById) {
          if (sameTagCreatedAt(localById, remote)) {
            const localMs = tagUpdatedMs(localById);
            const remoteMs = tagUpdatedMs(remote);
            if (remoteMs > localMs && !pendingTags.has(key)) {
              const merged = mergeTagRecord(localById, remote, remote.id, false);
              byId.set(key, merged);
              byName.delete(localById.name.trim().toLowerCase());
              byName.set(nameKey, merged);
            } else {
              // This server row is the stale old name of a local rename; keep it
              // suppressed so later pulls do not resurrect the old tag name.
              suppressedByRename.push({ id: remote.id, name: remote.name });
            }
            continue;
          }
          // Different createdAt: legacy positive-id collision. Relocate the
          // local tag so the server tag can keep its canonical id.
          relocateLocalTag(localById);
          byId.set(key, remote);
          byName.set(nameKey, remote);
          continue;
        }
        if (pendingTags.has(key)) continue;
        byId.set(key, remote);
        byName.set(nameKey, remote);
      }
    }
    const nextTags = Array.from(byId.values());
    const resolvedMap = new Map<number, number>();
    for (const from of localToCanonical.keys()) {
      const resolved = resolveMappedTagId(localToCanonical, from);
      if (from !== resolved) resolvedMap.set(from, resolved);
    }
    if (!sameArrayContents(current.tags, nextTags)) {
      setField('tags', nextTags);
    }
    if (resolvedMap.size > 0) {
      const nextWordProgress = remapWordProgressTagIds(current.wordProgress, resolvedMap);
      if (nextWordProgress !== current.wordProgress) {
        setField('wordProgress', nextWordProgress);
      }
      let languagesChanged = false;
      const nextLanguages = { ...current.languages };
      for (const code of supportedLanguageCodes()) {
        const bucket = current.languages[code];
        if (!bucket) continue;
        const nextBucketWords = remapWordProgressTagIds(bucket.wordProgress, resolvedMap);
        if (nextBucketWords !== bucket.wordProgress) {
          nextLanguages[code] = { ...bucket, wordProgress: nextBucketWords };
          languagesChanged = true;
        }
      }
      if (languagesChanged) setField('languages', nextLanguages);
      opts.onTagIdMap?.(resolvedMap);
    }
    if (relocatedTags.length > 0) opts.onTagRelocated?.(relocatedTags);
    if (suppressedByRename.length > 0) opts.onTagSuppressed?.(suppressedByRename);
    const remoteWords = serverWordProgressToLocal(sync.wordProgress || [], deletedRemoteIds);
    const remoteStories = serverStoryProgressToLocal(sync.storyProgress || []);
    const remoteMisses = serverListeningMissesToLocal(sync.listeningMisses || []);
    const conflicts = detectSyncConflicts({
      outbox,
      language: opts.language,
      localSettings: current.settings as unknown as Record<string, unknown>,
      remoteSettings,
      localWordProgress: next.wordProgress,
      remoteWordProgress: remoteWords,
      localTags: next.tags,
      remoteTags,
      localListeningMisses: current.listeningMisses,
      remoteListeningMisses: remoteMisses,
    });
    if (conflicts.length > 0) opts.onConflicts?.(conflicts);
    setField(
      'wordProgress',
      mergeByUpdatedAt(next.wordProgress, remoteWords, {
        pendingKeys: new Set([...pendingWordKeys(outbox), ...suppressedWordKeys(outbox)]),
      }),
    );
    setField(
      'storyProgress',
      mergeByUpdatedAt(current.storyProgress, remoteStories, {
        pendingKeys: new Set([...pendingStoryKeys(outbox), ...suppressedStoryKeys(outbox)]),
      }),
    );
    setField(
      'listeningMisses',
      mergeByUpdatedAt(current.listeningMisses, remoteMisses, {
        pendingKeys: pendingListeningKeys(outbox),
        getUpdatedAt: (miss) => miss.lastMissedAt,
      }),
    );
  }

  return next;
}

/**
 * Older pull responses may still enrich their captured language bucket, but
 * they must not overwrite newer shared settings/tags after concurrent pulls
 * for different languages complete out of order. Responses without a numeric
 * revision keep the previous behavior.
 */
export function sanitizeStaleServerResponse(
  sync: SyncState | null | undefined,
  me:
    | { user?: ApiUser; settings?: Record<string, unknown> | null }
    | null
    | undefined,
  currentRevision: number,
): {
  sync: SyncState | null | undefined;
  me: { user?: ApiUser; settings?: Record<string, unknown> | null } | null | undefined;
} {
  if (!sync) return { sync, me };
  const responseRevision =
    typeof sync.revision === 'number' && Number.isFinite(sync.revision)
      ? sync.revision
      : null;
  if (responseRevision === null || responseRevision >= (currentRevision || 0)) {
    return { sync, me };
  }
  const strippedSync: SyncState = {
    ...sync,
    settings: null,
    tags: undefined,
    categories: undefined,
  };
  return {
    sync: strippedSync,
    me: me ? { ...me, settings: null } : me,
  };
}

function applyServerSyncForLanguage(
  current: PersistedState,
  language: LanguageCode,
  activeLanguage: LanguageCode,
  sync: SyncState | null | undefined,
  outbox: SyncOutbox,
  opts: MergeServerOptions = {},
): PersistedState {
  const sanitized = sanitizeStaleServerResponse(
    sync,
    opts.me ?? null,
    current.serverRevision ?? 0,
  );
  const appliedSync = sanitized.sync;
  const mergeOpts = { ...opts, me: sanitized.me, language };
  if (language === activeLanguage) {
    return applyServerSyncToState(current, appliedSync, outbox, mergeOpts);
  }
  const bucket = current.languages[language];
  const view: PersistedState = {
    ...current,
    wordProgress: bucket.wordProgress,
    storyProgress: bucket.storyProgress,
    listeningMisses: bucket.listeningMisses,
    customDictionaryEntries: bucket.customDictionaryEntries,
    activity: bucket.activity,
  };
  const tagIdMap = new Map<number, number>();
  const merged = applyServerSyncToState(view, appliedSync, outbox, {
    ...mergeOpts,
    onTagIdMap: (map) => {
      for (const [from, to] of map.entries()) tagIdMap.set(from, to);
      mergeOpts.onTagIdMap?.(map);
    },
    onTagRelocated: (tags) => {
      mergeOpts.onTagRelocated?.(tags);
    },
  });
  const nextBucket: LanguageBucket = {
    ...bucket,
    wordProgress: merged.wordProgress,
    storyProgress: merged.storyProgress,
    listeningMisses: merged.listeningMisses,
    customDictionaryEntries: merged.customDictionaryEntries,
    activity: merged.activity,
  };
  const nextLanguages = {
    ...(merged.languages ?? current.languages),
    [language]: nextBucket,
  };
  return {
    ...merged,
    // Keep the active-language top-level view in place while updating the
    // shared server metadata (revision/settings/tags/user).
    wordProgress: remapWordProgressTagIds(current.wordProgress, tagIdMap),
    storyProgress: current.storyProgress,
    listeningMisses: current.listeningMisses,
    customDictionaryEntries: current.customDictionaryEntries,
    activity: current.activity,
    languages: nextLanguages,
  };
}

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------
export interface ImportResult {
  imported: number;
  updated: number;
  createdEntries: number;
  invalid: string[];
  duplicates: string[];
  tags: Tag[];
  entryIds: number[];
  importedEntryIds: number[];
}

export function tagScopeMatches(tagIds: number[] | null | undefined, scope: TagScope | undefined): boolean {
  if (!scope || scope === 'all') return true;
  const ids = Array.isArray(tagIds) ? tagIds : [];
  if (scope === 'untagged') return ids.length === 0;
  if (scope.tagIds.length === 0) return true;
  if (scope.match === 'all') return scope.tagIds.every((id) => ids.includes(id));
  return scope.tagIds.some((id) => ids.includes(id));
}

export interface DueWordRow extends WordProgress {
  entry: DictionaryEntry;
}

export interface AppContextValue {
  booted: boolean;
  bootError: string | null;
  /** Active route-driven study language (`/ru/*` → ru; unprefixed → zh). */
  language: LanguageCode;
  languageConfig: LanguageConfig;
  features: LanguageConfig['features'];
  preferredLanguage: LanguageCode;
  languageChosen: boolean;
  setLanguage: (language: unknown) => void;
  resetLanguage: () => void;
  catalog: CatalogIndex;
  dictionary: DictionaryIndex;
  user: ApiUser | null;
  signedIn: boolean;
  settings: UserSettings;
  wordProgress: Record<string, WordProgress>;
  storyProgress: Record<string, StoryProgress>;
  tags: Tag[];
  customDictionaryEntries: DictionaryEntry[];
  listeningMisses: Record<string, ListeningMiss>;
  offline: OfflineState;
  retention: RetentionPreferences;
  updateRetention: (patch: Partial<RetentionPreferences>) => void;
  activityEvents: ActivityEvent[];
  activitySummary: {
    todayKey: string;
    todayEvents: ActivityEvent[];
    activeDays: string[];
    last7: ActivityAnalytics;
    last30: ActivityAnalytics;
  };
  streak: StreakResult;
  goalProgress: GoalProgress;
  analytics: ActivityAnalytics;
  recordActivity: (
    input: ActivityEventInput,
    opts?: { dedupeKey?: string; dedupeWindowMs?: number; now?: Date },
  ) => ActivityEvent | null;
  syncStatus: SyncStatusState;
  syncConflicts: SyncConflict[];
  resolveSyncConflict: (conflictId: string, choice: 'mine' | 'theirs') => void;
  online: boolean;
  mediaVersion: number;
  bumpMediaVersion: () => void;
  flashingStories: Record<number, 'caching' | 'error'>;
  flash: FlashMessage[];
  pushFlash: (kind: 'info' | 'error', message: string) => void;
  dismissFlash: (id: number) => void;
  login: (username: string, password: string) => Promise<void>;
  register: (username: string, password: string, passwordConfirmation?: string) => Promise<void>;
  logout: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  updateSettings: (patch: Partial<UserSettings>, opts?: { persist?: boolean }) => void;
  getBackupSnapshot: () => BackupSnapshot;
  applyBackupImport: (incoming: BackupSnapshot, mode: BackupMode) => BackupApplySummary;
  applyThemeChoice: (theme: string) => void;
  getWordProgress: (entryId: number) => WordProgress | null;
  markWord: (
    entryId: number,
    status: WordStatus,
    opts?: { tagIds?: number[]; referenceSentenceId?: number | null },
  ) => void;
  reviewWord: (entryId: number, rating: Rating, now?: Date) => WordProgress;
  importWords: (
    input: string,
    opts?: {
      tagIds?: number[];
      tagNames?: string | string[];
      status?: WordStatus;
      addToExisting?: boolean;
    },
  ) => ImportResult;
  setWordTags: (entryId: number, tagIds: number[]) => WordProgress;
  addWordTag: (entryId: number, tagId: number) => WordProgress;
  removeWordTag: (entryId: number, tagId: number) => WordProgress;
  toggleWordTag: (entryId: number, tagId: number) => WordProgress;
  createTag: (name: string) => Tag;
  createTagStrict: (name: string) => Tag;
  updateTag: (tagId: number, name: string) => Tag;
  deleteTag: (tagId: number) => Tag;
  dueWords: (opts?: { tags?: TagScope; hskLevel?: number | null; limit?: number; now?: Date }) => DueWordRow[];
  dueCount: (opts?: { tags?: TagScope; hskLevel?: number | null; now?: Date }) => number;
  dueTagCounts: (opts?: { hskLevel?: number | null; now?: Date }) => TagCounts;
  dueLevelCounts: (opts?: { tags?: TagScope; now?: Date }) => { all: number; levels: Record<number, number> };
  getStoryProgress: (storyId: number) => StoryProgress | null;
  updateStoryProgress: (
    storyId: number,
    attrs: { chapterId?: number | null; sentenceId?: number | null; percentComplete?: number; completedAt?: string | null; lastReadAt?: string },
  ) => StoryProgress;
  storyStats: (storyId: number) => { known: number; total: number; percent: number };
  storyWordCount: (storyId: number) => number;
  recordListeningResult: (sentenceId: number, score: number, passingScore?: number) => void;
  setListeningMissesFromServer: (misses: ListeningMiss[]) => void;
  isStoryCachedNow: (storyId: number) => boolean;
  cacheStoryNow: (storyId: number) => Promise<void>;
  markStoryListened: (storyId: number) => void;
  startVocabDownload: (opts?: { keys?: string[] }) => Promise<void>;
  cancelVocabDownload: () => void;
  startOfflineDownload: () => Promise<void>;
  setOfflineMode: (enabled: boolean) => Promise<void>;
  clearOfflineDownloads: () => Promise<void>;
  setAutoCacheStories: (value: boolean) => void;
  resolveKey: (key: string) => ReturnType<typeof resolveMedia>;
  setCredits: (credits: number) => void;
  refreshUser: () => Promise<void>;
  refreshFromServer: () => Promise<void>;
  syncNow: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const routeLanguage = languageFromPath(location.pathname);
  const [activeLanguage, setActiveLanguage] = useState<LanguageCode>(routeLanguage);
  const activeLanguageRef = useRef<LanguageCode>(routeLanguage);
  const [booted, setBooted] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);
  const [state, setState] = useState<PersistedState>(defaultState);
  const [catalog, setCatalog] = useState<CatalogIndex | null>(null);
  const [dictionary, setDictionary] = useState<DictionaryIndex | null>(null);
  const contentLoadSeqRef = useRef(0);
  const formsRef = useRef<FormsIndex | null>(null);
  const [online, setOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine !== false : true,
  );
  const [syncStatus, setSyncStatus] = useState<SyncStatusState>({
    status: typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'idle',
    pendingCount: 0,
    lastSyncedAt: null,
    lastError: null,
  });
  const syncStatusRef = useRef(syncStatus);
  syncStatusRef.current = syncStatus;
  const [syncConflicts, setSyncConflicts] = useState<SyncConflict[]>([]);
  const resolvedConflictSignaturesRef = useRef<Set<string>>(new Set());
  const [flash, setFlash] = useState<FlashMessage[]>([]);
  const [mediaVersion, setMediaVersion] = useState(0);
  const [flashingStories, setFlashingStories] = useState<Record<number, 'caching' | 'error'>>({});
  const stateRef = useRef(state);
  stateRef.current = state;
  const catalogRef = useRef<CatalogIndex | null>(null);
  const dictionaryRef = useRef<DictionaryIndex | null>(null);
  const vocabAbortRef = useRef<AbortController | null>(null);
  const resumeOfflineRef = useRef(false);
  const flashSeq = useRef(0);
  const bootedRef = useRef(false);

  // Background sync queue (persisted outbox, coalesced per record).
  const onlineRef = useRef(online);
  onlineRef.current = online;
  const outboxRef = useRef<MultiLanguageOutbox>(createEmptyMultiOutbox());
  const flushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushInFlightRef = useRef(false);
  const flushOutboxRef = useRef<() => Promise<void>>(async () => {});
  const retryDelayRef = useRef(1000);
  const pullInFlightRef = useRef<Promise<void> | null>(null);
  const pullInFlightLanguageRef = useRef<LanguageCode | null>(null);
  const unmountedRef = useRef(false);
  const activityDedupeRef = useRef<Map<string, number>>(new Map());
  const [clockTick, setClockTick] = useState(0);
  const [allActivity, setAllActivity] = useState<ActivityEvent[]>([]);

  const pushFlash = useCallback((kind: 'info' | 'error', message: string) => {
    const id = ++flashSeq.current;
    setFlash((f) => [...f, { id, kind, message }]);
    setTimeout(() => {
      setFlash((f) => f.filter((m) => m.id !== id));
    }, 5000);
  }, []);

  const dismissFlash = useCallback((id: number) => {
    setFlash((f) => f.filter((m) => m.id !== id));
  }, []);

  const patchSyncStatus = useCallback(
    (patch: Partial<SyncStatusState> | ((prev: SyncStatusState) => SyncStatusState)) => {
      setSyncStatus((prev) => {
        const next = typeof patch === 'function' ? patch(prev) : { ...prev, ...patch };
        if (
          prev.status === next.status &&
          prev.pendingCount === next.pendingCount &&
          prev.lastSyncedAt === next.lastSyncedAt &&
          prev.lastError === next.lastError
        ) {
          return prev;
        }
        syncStatusRef.current = next;
        return next;
      });
    },
    [],
  );

  const reportSyncConflicts = useCallback((incoming: SyncConflict[]) => {
    const fresh = incoming.filter(
      (conflict) => !resolvedConflictSignaturesRef.current.has(syncConflictSignature(conflict)),
    );
    if (fresh.length === 0) return;
    setSyncConflicts((prev) => {
      const byId = new Map(prev.map((conflict) => [conflict.id, conflict]));
      for (const conflict of fresh) byId.set(conflict.id, conflict);
      return Array.from(byId.values());
    });
  }, []);

  const persist = useCallback((next: PersistedState) => {
    const synced = syncActiveBucket(next, activeLanguageRef.current);
    stateRef.current = synced;
    setState(synced);
    void kvSet(STATE_KEY, synced).catch((err) => console.warn('persist failed', err));
    return synced;
  }, []);

  const mutate = useCallback(
    (fn: (s: PersistedState) => PersistedState) => {
      const current = stateRef.current;
      const next = fn(current);
      if (next === current) return current;
      return persist(next);
    },
    [persist],
  );

  const applyTheme = useCallback((theme: string) => {
    const resolved = theme === 'system' ? 'light' : theme;
    try {
      const fn = (window as any).__setTheme;
      if (typeof fn === 'function') fn(theme);
      else document.documentElement.setAttribute('data-theme', resolved);
    } catch {
      /* ignore */
    }
    if (Capacitor.isNativePlatform()) {
      const isDark = resolved === 'dark';
      void StatusBar.setStyle({
        style: isDark ? StatusBarStyle.Dark : StatusBarStyle.Light,
      }).catch(() => undefined);
      if (Capacitor.getPlatform() === 'android') {
        try {
          const plugin = registerPlugin<{ setSystemBarsLight?: (opts: { light: boolean }) => Promise<void> }>(
            'BornFluentAudio',
          );
          void plugin.setSystemBarsLight?.({ light: !isDark }).catch(() => undefined);
        } catch {
          /* ignore */
        }
      }
    }
  }, []);

  // -------------------------------------------------------------------------
  // Boot: catalog + dictionary + persisted state + media index
  // -------------------------------------------------------------------------
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const initialLanguage = activeLanguageRef.current;
        setApiLanguage(initialLanguage);
        const [saved, savedOutboxV2, savedOutboxV1, , storedActivity] = await Promise.all([
          kvGet<PersistedState>(STATE_KEY),
          kvGet<MultiLanguageOutbox>(OUTBOX_KEY_V2),
          kvGet<SyncOutbox>(OUTBOX_KEY),
          initMediaStore(),
          getAllActivityEvents(),
        ]);
        if (cancelled) return;
        let loaded = loadPersisted(saved);
        loaded = viewLanguageBucket(loaded, initialLanguage, loaded.preferredLanguage);
        const storedForLanguage = storedActivity.filter(
          (event) => (event.language ?? 'zh') === initialLanguage,
        );
        if (storedActivity.length > 0) {
          loaded = {
            ...loaded,
            activity: storedForLanguage.length > 0 ? storedForLanguage : loaded.activity.filter(
              (event) => (event.language ?? 'zh') === initialLanguage,
            ),
          };
          setAllActivity(storedActivity);
        } else if (loaded.activity.length > 0) {
          // Migrate legacy persisted events into the dedicated activity store.
          for (const event of loaded.activity) {
            await addActivityEvent({ ...event, language: event.language ?? 'zh' });
          }
          setAllActivity(loaded.activity.map((event) => ({ ...event, language: event.language ?? 'zh' })));
        } else {
          setAllActivity([]);
        }
        const pruned = pruneActivityEvents(
          loaded.activity,
          localDateKey(),
          RETENTION_EVENT_RETENTION_DAYS,
        );
        if (pruned.length !== loaded.activity.length) {
          loaded = { ...loaded, activity: pruned };
          const oldestKept = pruned[0];
          if (!oldestKept) {
            void clearActivity();
          } else {
            const cutoff = localDateKey(
              new Date(Date.now() - RETENTION_EVENT_RETENTION_DAYS * 86_400_000),
            );
            void deleteActivityEventsBefore(cutoff);
          }
        }
        const content = await loadLanguageContent(
          initialLanguage,
          loaded.customDictionaryEntries || [],
        );
        if (cancelled) return;
        catalogRef.current = content.catalog;
        dictionaryRef.current = content.dictionary;
        formsRef.current = content.forms;
        setCatalog(content.catalog);
        setDictionary(content.dictionary);
        // A previous download interrupted by app exit becomes paused.
        const interruptedOfflineLibrary =
          loaded.offline.offlineLibrary.status === 'downloading';
        if (
          loaded.offline.vocabDownload.status === 'downloading' ||
          interruptedOfflineLibrary
        ) {
          loaded = {
            ...loaded,
            offline: {
              ...loaded.offline,
              vocabDownload: {
                ...loaded.offline.vocabDownload,
                status:
                  loaded.offline.vocabDownload.status === 'downloading'
                    ? 'paused'
                    : loaded.offline.vocabDownload.status,
              },
              offlineLibrary: {
                ...loaded.offline.offlineLibrary,
                status: interruptedOfflineLibrary
                  ? 'paused'
                  : loaded.offline.offlineLibrary.status,
              },
            },
          };
        }
        resumeOfflineRef.current =
          loaded.offline.offlineMode &&
          (interruptedOfflineLibrary ||
            loaded.offline.offlineLibrary.status === 'paused');
        const syncedLoaded = syncActiveBucket(loaded, initialLanguage);
        stateRef.current = syncedLoaded;
        setState(syncedLoaded);
        const restoredOutbox = normalizeMultiOutbox(savedOutboxV2 ?? savedOutboxV1);
        outboxRef.current =
          loaded.user && typeof loaded.user.id === 'number'
            ? prepareOutboxForAllLanguages(restoredOutbox, loaded.user.id)
            : restoredOutbox;
        // Persist the migrated v2 outbox (legacy v1 migrates to zh).
        if (!savedOutboxV2) {
          void kvSet(OUTBOX_KEY_V2, outboxRef.current).catch(() => undefined);
        }
        patchSyncStatus({
          status: onlineRef.current === false ? 'offline' : 'idle',
          pendingCount: pendingOutboxCountAll(outboxRef.current),
          lastSyncedAt: loaded.lastSyncedAt ?? null,
          lastError: null,
        });
        applyTheme(loaded.settings.theme);
        // Android edge-to-edge: report system-bar insets as CSS variables.
        if (Capacitor.getPlatform() === 'android') {
          try {
            const plugin = registerPlugin<{ getSafeAreaInsets?: () => Promise<{ top: number; bottom: number }> }>(
              'BornFluentAudio',
            );
            for (let attempt = 0; attempt < 4; attempt++) {
              const ins = await plugin.getSafeAreaInsets?.().catch(() => null);
              if (ins && (ins.top > 0 || ins.bottom > 0)) {
                document.documentElement.style.setProperty('--bf-safe-top', `${ins.top}px`);
                document.documentElement.style.setProperty('--bf-safe-bottom', `${ins.bottom}px`);
                break;
              }
              await new Promise((r) => setTimeout(r, 200));
            }
          } catch {
            /* fall back to env() */
          }
        }
        if (loaded.sessionToken) setAuthToken(loaded.sessionToken);
        setBooted(true);
        bootedRef.current = true;
        setMediaVersion((v) => v + 1);

        // Optional background dictionary refresh: the bundled dictionary is
        // already loaded and rendered; merge DB-only entries when they arrive.
        void (async () => {
          const serverEntries = await loadServerDictionaryEntries(initialLanguage);
          if (cancelled || !serverEntries || serverEntries.length === 0) return;
          if (activeLanguageRef.current !== initialLanguage) return;
          const current = dictionaryRef.current;
          if (!current) return;
          const merged = mergeDictionaryEntries(current.entries, serverEntries);
          if (merged === current.entries) return;
          const nextIndex = buildDictionaryIndex(merged, initialLanguage);
          dictionaryRef.current = nextIndex;
          setDictionary(nextIndex);
        })();

        // Optional background session validation + sync + queued push flush.
        void (async () => {
          if (loaded.sessionToken) {
            try {
              await refreshUserInternal();
              await hydrateFromServer();
            } catch (err) {
              if (err instanceof ApiError && err.status === 401) {
                // Session expired/invalid — sign out locally.
                setAuthToken(null);
                mutate((s) => ({ ...s, user: null, sessionToken: null }));
              }
              // Network errors: stay local-first, keep the cached session.
            }
            if (hasAnyPendingOutbox(outboxRef.current)) {
              scheduleFlush(0);
            }
          }
        })();
      } catch (err: any) {
        if (!cancelled) setBootError(err?.message || 'Failed to load app content');
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Route-driven language transitions (`/ru/*` ↔ `/zh/*`/unprefixed).
  useEffect(() => {
    if (!booted) return;
    const nextLanguage = routeLanguage;
    const previous = activeLanguageRef.current;
    if (nextLanguage === previous) return;
    const seq = ++contentLoadSeqRef.current;
    activeLanguageRef.current = nextLanguage;
    setActiveLanguage(nextLanguage);
    setApiLanguage(nextLanguage);
    mutate((s) => viewLanguageBucket(s, nextLanguage, previous));
    void getAllActivityEvents().then((allEvents) => {
      if (seq !== contentLoadSeqRef.current || activeLanguageRef.current !== nextLanguage) return;
      setAllActivity(allEvents);
      mutate((current) => ({
        ...current,
        activity: allEvents.filter(
          (event) => (event.language ?? 'zh') === nextLanguage,
        ),
      }));
      if (stateRef.current.retention.reminderEnabled) {
        void rescheduleReminderIfNeeded(
          stateRef.current.retention,
          new Date(),
          nextLanguage,
        );
      }
    });
    const bucket = stateRef.current.languages[nextLanguage];
    void loadLanguageContent(nextLanguage, bucket?.customDictionaryEntries ?? [])
      .then((content) => {
        if (seq !== contentLoadSeqRef.current) return;
        if (activeLanguageRef.current !== nextLanguage) return;
        catalogRef.current = content.catalog;
        dictionaryRef.current = content.dictionary;
        formsRef.current = content.forms;
        setCatalog(content.catalog);
        setDictionary(content.dictionary);
        setMediaVersion((v) => v + 1);
        // Refresh server dictionary delta for this language in the background.
        void (async () => {
          const serverEntries = await loadServerDictionaryEntries(nextLanguage);
          if (!serverEntries || serverEntries.length === 0) return;
          if (seq !== contentLoadSeqRef.current || activeLanguageRef.current !== nextLanguage) return;
          const current = dictionaryRef.current;
          if (!current) return;
          const merged = mergeDictionaryEntries(current.entries, serverEntries);
          if (merged === current.entries) return;
          const nextIndex = buildDictionaryIndex(merged, nextLanguage);
          dictionaryRef.current = nextIndex;
          setDictionary(nextIndex);
        })();
      })
      .catch((err: any) => {
        if (seq !== contentLoadSeqRef.current) return;
        setBootError(err?.message || 'Failed to load app content');
      });
  }, [booted, routeLanguage, mutate]);

  // Online/offline listeners + media refresh when coming online
  useEffect(() => {
    const onOnline = () => {
      onlineRef.current = true;
      setOnline(true);
      const s = stateRef.current;
      if (s.sessionToken && s.user) {
        patchSyncStatus({
          status: hasAnyPendingOutbox(outboxRef.current) ? 'syncing' : 'idle',
          lastError: null,
          pendingCount: pendingOutboxCountAll(outboxRef.current),
        });
      } else {
        patchSyncStatus({ status: 'idle', lastError: null });
      }
    };
    const onOffline = () => {
      onlineRef.current = false;
      setOnline(false);
      patchSyncStatus({
        status: 'offline',
        pendingCount: pendingOutboxCountAll(outboxRef.current),
      });
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [patchSyncStatus]);

  // Recompute local-day selectors after foreground/timezone changes.
  useEffect(() => {
    const bump = () => setClockTick((v) => v + 1);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') bump();
    };
    window.addEventListener('focus', bump);
    window.addEventListener('online', bump);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('focus', bump);
      window.removeEventListener('online', bump);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // Clear background-sync timers when the provider unmounts.
  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      if (flushTimerRef.current) {
        clearTimeout(flushTimerRef.current);
        flushTimerRef.current = null;
      }
    };
  }, []);

  // -------------------------------------------------------------------------
  // Background sync helpers
  // -------------------------------------------------------------------------
  const persistOutbox = useCallback(
    (next: MultiLanguageOutbox) => {
      outboxRef.current = next;
      void kvSet(OUTBOX_KEY_V2, next).catch((err) =>
        console.warn('outbox persist failed', err),
      );
      // Back-compat mirror of the active-language outbox for older clients/tests.
      void kvSet(
        OUTBOX_KEY,
        outboxForLanguage(next, activeLanguageRef.current),
      ).catch(() => undefined);
      patchSyncStatus({ pendingCount: pendingOutboxCountAll(next) });
    },
    [patchSyncStatus],
  );

  const scheduleFlush = useCallback((delay = 0) => {
    if (unmountedRef.current) return;
    if (flushTimerRef.current) {
      if (delay > 0) return;
      clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
    flushTimerRef.current = setTimeout(() => {
      flushTimerRef.current = null;
      void flushOutboxRef.current();
    }, delay);
  }, []);

  const clearTagTombstonesEverywhere = useCallback(
    (target: { id?: number; name?: string }) => {
      let multi = outboxRef.current;
      let changed = false;
      const languages = { ...multi.languages };
      for (const code of supportedLanguageCodes()) {
        const current = outboxForLanguage(multi, code);
        const next = clearSuppressedTags(current, target);
        if (next !== current) {
          languages[code] = next;
          changed = true;
        }
      }
      if (changed) persistOutbox({ ...multi, languages });
    },
    [persistOutbox],
  );
  const applyTagSyncSideEffects = useCallback(
    (
      tagMaps: Array<Map<number, number>>,
      relocatedTags: Tag[],
      suppressedTags: Array<{ id: number; name: string }> = [],
    ) => {
      let multi = outboxRef.current;
      for (const map of tagMaps) {
        multi = remapMultiOutboxTagIds(multi, map);
      }
      const language = activeLanguageRef.current;
      const userId = stateRef.current.user?.id ?? null;
      let activeOutbox = outboxForLanguage(multi, language);
      let changed = false;
      for (const tag of relocatedTags) {
        activeOutbox = enqueueTag(activeOutbox, userId, tag);
        changed = true;
      }
      for (const tag of suppressedTags) {
        activeOutbox = suppressTag(activeOutbox, userId, tag);
        changed = true;
      }
      if (changed) {
        multi = setOutboxForLanguage(multi, language, activeOutbox);
      }
      if (multi !== outboxRef.current) persistOutbox(multi);
    },
    [persistOutbox],
  );
  const flushOutbox = useCallback(async () => {
    if (flushInFlightRef.current) return;
    if (unmountedRef.current) return;
    const initialPending = languagesWithPendingOutbox(outboxRef.current);
    if (initialPending.length === 0) {
      patchSyncStatus({ pendingCount: pendingOutboxCountAll(outboxRef.current) });
      return;
    }
    const s0 = stateRef.current;
    if (!s0.sessionToken || !s0.user) return;
    if (
      !onlineRef.current ||
      (typeof navigator !== 'undefined' && navigator.onLine === false)
    ) {
      patchSyncStatus({
        status: 'offline',
        pendingCount: pendingOutboxCountAll(outboxRef.current),
      });
      return;
    }

    flushInFlightRef.current = true;
    patchSyncStatus({
      status: 'syncing',
      lastError: null,
      pendingCount: pendingOutboxCountAll(outboxRef.current),
    });
    try {
      let hadError: unknown = null;
      let syncedAny = false;
      const pendingLanguages = languagesWithPendingOutbox(outboxRef.current);
      for (const language of pendingLanguages) {
        if (unmountedRef.current) return;
        const outbox = outboxForLanguage(outboxRef.current, language);
        const batch = takeOutboxBatch(outbox, { tags: stateRef.current.tags });
        if (!batch) continue;
        const s = stateRef.current;
        if (!s.sessionToken || !s.user) return;
        try {
          const res = await api.postSync(
            {
              baseRevision: s.serverRevision ?? 0,
              ...batch.payload,
            },
            { language },
          );
          if (unmountedRef.current) return;
          if (
            stateRef.current.sessionToken !== s.sessionToken ||
            stateRef.current.user?.id !== s.user?.id
          ) {
            // Signed out / switched account while the push was in flight.
            return;
          }
          const currentOutbox = outboxForLanguage(outboxRef.current, language);
          const acked = ackOutboxBatch(currentOutbox, batch);
          persistOutbox(setOutboxForLanguage(outboxRef.current, language, acked));
          retryDelayRef.current = 1000;
          syncedAny = true;

          const nowIso = new Date().toISOString();
          const conflicts: SyncConflict[] = [];
          const tagMaps: Array<Map<number, number>> = [];
          const relocatedTags: Tag[] = [];
          const suppressedTags: Array<{ id: number; name: string }> = [];
          const revision = typeof res?.revision === 'number' ? res.revision : null;
          const serverState = res?.serverState;
          if (revision != null || serverState) {
            let nextState: PersistedState | null = null;
            mutate((current) => {
              let next = serverState
                ? applyServerSyncForLanguage(
                    current,
                    language,
                    activeLanguageRef.current,
                    {
                      ...serverState,
                      revision: revision ?? current.serverRevision ?? 0,
                    } as SyncState,
                    withGlobalTagTombstones(acked, outboxRef.current),
                    {
                      onConflicts: (found) => conflicts.push(...found),
                      onTagIdMap: (map) => tagMaps.push(map),
                      onTagRelocated: (tags) => relocatedTags.push(...tags),
                      onTagSuppressed: (tags) => suppressedTags.push(...tags),
                    },
                  )
                : current;
              if (revision != null) {
                next = {
                  ...next,
                  serverRevision: Math.max(next.serverRevision || 0, revision),
                };
              }
              next = { ...next, lastSyncedAt: nowIso };
              nextState = next;
              return next;
            });
            if (nextState && serverState) {
              applyTheme((nextState as PersistedState).settings.theme);
            }
          } else {
            mutate((current) => ({ ...current, lastSyncedAt: nowIso }));
          }
          applyTagSyncSideEffects(tagMaps, relocatedTags, suppressedTags);
          if (conflicts.length > 0) reportSyncConflicts(conflicts);
        } catch (err) {
          hadError = err;
          break;
        }
      }

      const pending = hasAnyPendingOutbox(outboxRef.current);
      const nowIso = new Date().toISOString();
      if (hadError) {
        const message = errorMessage(hadError) || 'Could not sync';
        const status = hadError instanceof ApiError ? hadError.status : 0;
        const retryable =
          !(hadError instanceof ApiError) ||
          status === 0 ||
          status === 408 ||
          status === 429 ||
          status >= 500;
        if (!retryable) {
          patchSyncStatus({
            status: 'error',
            lastError: message,
            pendingCount: pendingOutboxCountAll(outboxRef.current),
          });
          return;
        }
        const delay = retryDelayRef.current;
        retryDelayRef.current = Math.min(delay * 2, 30_000);
        patchSyncStatus({
          status: 'error',
          lastError: message,
          pendingCount: pendingOutboxCountAll(outboxRef.current),
        });
        scheduleFlush(delay);
        return;
      }

      patchSyncStatus({
        status: pending ? 'syncing' : 'synced',
        pendingCount: pendingOutboxCountAll(outboxRef.current),
        lastSyncedAt: pending || syncedAny ? nowIso : syncStatusRef.current.lastSyncedAt,
        lastError: null,
      });
      if (pending) scheduleFlush(50);
    } finally {
      flushInFlightRef.current = false;
    }
  }, [
    applyTagSyncSideEffects,
    applyTheme,
    mutate,
    patchSyncStatus,
    persistOutbox,
    reportSyncConflicts,
    scheduleFlush,
  ]);

  flushOutboxRef.current = flushOutbox;

  const enqueueSync = useCallback(
    (queue: (outbox: SyncOutbox, userId: number | null) => SyncOutbox) => {
      const s = stateRef.current;
      if (!s.sessionToken || !s.user) return;
      const language = activeLanguageRef.current;
      const current = outboxForLanguage(outboxRef.current, language);
      const next = queue(current, s.user.id ?? null);
      persistOutbox(setOutboxForLanguage(outboxRef.current, language, next));
      scheduleFlush(0);
    },
    [persistOutbox, scheduleFlush],
  );

  const hydrateFromServer = useCallback(
    async (opts: { adoptSettings?: boolean } = {}) => {
      const requestLanguage = activeLanguageRef.current;
      try {
        const [me, sync] = await Promise.all([
          api.me({ language: requestLanguage }).catch(() => null),
          api.getSync({ language: requestLanguage }).catch(() => null),
        ]);
        if (!me && !sync) return;
        const nowMs = Date.now();
        const nowIso = new Date(nowMs).toISOString();
        const conflicts: SyncConflict[] = [];
        const tagMaps: Array<Map<number, number>> = [];
        const relocatedTags: Tag[] = [];
        const suppressedTags: Array<{ id: number; name: string }> = [];
        const prevState = stateRef.current;
        const nextState = mutate((s) => {
          const sameUser = s.user && me?.user && s.user.id === me.user.id;
          const language = requestLanguage;
          const merged = applyServerSyncForLanguage(
            s,
            language,
            activeLanguageRef.current,
            sync,
            withGlobalTagTombstones(
              outboxForLanguage(outboxRef.current, language),
              outboxRef.current,
            ),
            {
              adoptSettings: opts.adoptSettings || !sameUser,
              language,
              me,
              onConflicts: (found) => conflicts.push(...found),
              onTagIdMap: (map) => tagMaps.push(map),
              onTagRelocated: (tags) => relocatedTags.push(...tags),
              onTagSuppressed: (tags) => suppressedTags.push(...tags),
            },
          );
          const lastMs = s.lastSyncedAt ? Date.parse(s.lastSyncedAt) : NaN;
          const stale = !Number.isFinite(lastMs) || nowMs - lastMs >= 60_000;
          if (merged === s && !stale) return s;
          return { ...merged, lastSyncedAt: nowIso };
        });
        applyTagSyncSideEffects(tagMaps, relocatedTags, suppressedTags);
        if (nextState.settings.theme !== prevState.settings.theme) {
          applyTheme(nextState.settings.theme);
        }
        if (conflicts.length > 0) reportSyncConflicts(conflicts);
        const pending = hasAnyPendingOutbox(outboxRef.current);
        const current = syncStatusRef.current;
        const syncedAt = nextState.lastSyncedAt ?? nowIso;
        if (current.status !== 'error') {
          patchSyncStatus({
            status: pending ? 'syncing' : 'synced',
            pendingCount: pendingOutboxCountAll(outboxRef.current),
            lastSyncedAt: syncedAt,
            lastError: null,
          });
        } else {
          patchSyncStatus({
            pendingCount: pendingOutboxCountAll(outboxRef.current),
            lastSyncedAt: syncedAt,
          });
        }
      } catch {
        /* offline — ignore */
      }
    },
    [applyTagSyncSideEffects, applyTheme, mutate, patchSyncStatus, reportSyncConflicts],
  );

  /**
   * Background pull: fetch the latest server state and merge it locally.
   * The request language is captured up front so a mid-flight language switch
   * cannot merge stale data into the wrong bucket or block the new pull.
   */
  const refreshFromServer = useCallback(async () => {
    const s = stateRef.current;
    if (!s.sessionToken || !s.user) return;
    if (!onlineRef.current) return;
    const requestLanguage = activeLanguageRef.current;
    if (
      pullInFlightRef.current &&
      pullInFlightLanguageRef.current === requestLanguage
    ) {
      return pullInFlightRef.current;
    }
    const run = (async () => {
      try {
        const [me, sync] = await Promise.all([
          api.me({ language: requestLanguage }).catch(() => null),
          api.getSync({ language: requestLanguage }).catch(() => null),
        ]);
        if (!me && !sync) return;
        if (unmountedRef.current) return;
        const nowMs = Date.now();
        const nowIso = new Date(nowMs).toISOString();
        const conflicts: SyncConflict[] = [];
        const tagMaps: Array<Map<number, number>> = [];
        const relocatedTags: Tag[] = [];
        const suppressedTags: Array<{ id: number; name: string }> = [];
        const prevState = stateRef.current;
        const nextState = mutate((current) => {
          const language = requestLanguage;
          const merged = applyServerSyncForLanguage(
            current,
            language,
            activeLanguageRef.current,
            sync,
            withGlobalTagTombstones(
              outboxForLanguage(outboxRef.current, language),
              outboxRef.current,
            ),
            {
              language,
              me,
              onConflicts: (found) => conflicts.push(...found),
              onTagIdMap: (map) => tagMaps.push(map),
              onTagRelocated: (tags) => relocatedTags.push(...tags),
              onTagSuppressed: (tags) => suppressedTags.push(...tags),
            },
          );
          const lastMs = current.lastSyncedAt ? Date.parse(current.lastSyncedAt) : NaN;
          const stale = !Number.isFinite(lastMs) || nowMs - lastMs >= 60_000;
          if (merged === current && !stale) return current;
          return { ...merged, lastSyncedAt: nowIso };
        });
        applyTagSyncSideEffects(tagMaps, relocatedTags, suppressedTags);
        if (nextState.settings.theme !== prevState.settings.theme) {
          applyTheme(nextState.settings.theme);
        }
        if (conflicts.length > 0) reportSyncConflicts(conflicts);
        const pending = hasAnyPendingOutbox(outboxRef.current);
        const currentStatus = syncStatusRef.current;
        const syncedAt = nextState.lastSyncedAt ?? nowIso;
        if (currentStatus.status !== 'error') {
          patchSyncStatus({
            status: !onlineRef.current ? 'offline' : pending ? 'syncing' : 'synced',
            pendingCount: pendingOutboxCountAll(outboxRef.current),
            lastSyncedAt: syncedAt,
            lastError: null,
          });
        } else {
          patchSyncStatus({
            pendingCount: pendingOutboxCountAll(outboxRef.current),
            lastSyncedAt: syncedAt,
          });
        }
      } catch {
        /* offline — keep local state */
      }
    })();
    pullInFlightRef.current = run;
    pullInFlightLanguageRef.current = requestLanguage;
    try {
      await run;
    } finally {
      if (pullInFlightRef.current === run) {
        pullInFlightRef.current = null;
        pullInFlightLanguageRef.current = null;
      }
    }
  }, [applyTagSyncSideEffects, applyTheme, mutate, patchSyncStatus, reportSyncConflicts]);

  const syncNow = useCallback(async () => {
    await flushOutbox();
    await refreshFromServer();
  }, [flushOutbox, refreshFromServer]);

  const resolveSyncConflict = useCallback(
    (conflictId: string, choice: 'mine' | 'theirs') => {
      const conflict = syncConflicts.find((item) => item.id === conflictId);
      if (!conflict) return;
      resolvedConflictSignaturesRef.current.add(syncConflictSignature(conflict));
      setSyncConflicts((prev) => prev.filter((item) => item.id !== conflictId));
      const userId = stateRef.current.user?.id ?? null;
      const targetLanguage = conflict.language ?? activeLanguageRef.current;
      const updateLocalRecord = (
        field: 'wordProgress' | 'listeningMisses',
        key: string,
        value: any,
      ) => {
        mutate((current) => {
          if (targetLanguage === activeLanguageRef.current) {
            return {
              ...current,
              [field]: { ...current[field], [key]: value },
            };
          }
          const bucket = current.languages[targetLanguage];
          return {
            ...current,
            languages: {
              ...current.languages,
              [targetLanguage]: {
                ...bucket,
                [field]: { ...bucket[field], [key]: value },
              },
            },
          };
        });
      };
      if (choice === 'mine') {
        const remoteMs = Date.parse(conflict.remoteUpdatedAt ?? '') || 0;
        const stamp = new Date(Math.max(Date.now(), remoteMs + 1)).toISOString();
        let local = conflict.local;
        if (conflict.recordType === 'wordProgress') {
          local = { ...local, updatedAt: stamp };
          updateLocalRecord('wordProgress', conflict.key, local);
        } else if (conflict.recordType === 'listeningMiss') {
          local = { ...local, lastMissedAt: stamp };
          updateLocalRecord('listeningMisses', conflict.key, local);
        }
        let nextOutbox = outboxForLanguage(outboxRef.current, targetLanguage);
        switch (conflict.recordType) {
          case 'settings':
            nextOutbox = enqueueSettings(nextOutbox, userId, local);
            break;
          case 'wordProgress':
            nextOutbox = enqueueWordProgress(nextOutbox, userId, local);
            break;
          case 'tag':
            nextOutbox = enqueueTag(nextOutbox, userId, local);
            break;
          case 'listeningMiss':
            nextOutbox = enqueueListeningMiss(nextOutbox, userId, local);
            break;
        }
        persistOutbox(setOutboxForLanguage(outboxRef.current, targetLanguage, nextOutbox));
        scheduleFlush(0);
        return;
      }
      const nextOutbox = removeOutboxRecord(
        outboxForLanguage(outboxRef.current, targetLanguage),
        conflict.recordType,
        conflict.key,
      );
      persistOutbox(setOutboxForLanguage(outboxRef.current, targetLanguage, nextOutbox));
      mutate((current) => {
        switch (conflict.recordType) {
          case 'settings':
            return { ...current, settings: normalizeSettings(conflict.remote) };
          case 'wordProgress': {
            if (targetLanguage === activeLanguageRef.current) {
              return {
                ...current,
                wordProgress: {
                  ...current.wordProgress,
                  [conflict.key]: conflict.remote,
                },
              };
            }
            const bucket = current.languages[targetLanguage];
            return {
              ...current,
              languages: {
                ...current.languages,
                [targetLanguage]: {
                  ...bucket,
                  wordProgress: { ...bucket.wordProgress, [conflict.key]: conflict.remote },
                },
              },
            };
          }
          case 'tag': {
            const exists = current.tags.some((tag) => String(tag.id) === conflict.key);
            return {
              ...current,
              tags: exists
                ? current.tags.map((tag) =>
                    String(tag.id) === conflict.key ? { ...tag, ...conflict.remote } : tag,
                  )
                : [...current.tags, conflict.remote],
            };
          }
          case 'listeningMiss': {
            if (targetLanguage === activeLanguageRef.current) {
              return {
                ...current,
                listeningMisses: {
                  ...current.listeningMisses,
                  [conflict.key]: conflict.remote,
                },
              };
            }
            const bucket = current.languages[targetLanguage];
            return {
              ...current,
              languages: {
                ...current.languages,
                [targetLanguage]: {
                  ...bucket,
                  listeningMisses: {
                    ...bucket.listeningMisses,
                    [conflict.key]: conflict.remote,
                  },
                },
              },
            };
          }
          default:
            return current;
        }
      });
      if (conflict.recordType === 'settings') {
        applyTheme(normalizeSettings(conflict.remote).theme);
      }
      if (hasAnyPendingOutbox(outboxRef.current)) scheduleFlush(0);
    },
    [applyTheme, mutate, persistOutbox, scheduleFlush, syncConflicts],
  );

  // Flush queued edits / pull updates whenever we become online or sign in.
  // All of this runs in the background.
  useEffect(() => {
    if (!booted) return;
    if (!state.sessionToken || !state.user) return;
    if (!online) return;
    if (hasAnyPendingOutbox(outboxRef.current)) scheduleFlush(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [booted, online, state.sessionToken, state.user?.id, scheduleFlush]);

  // Reflect actual network loss in the visible sync status.
  useEffect(() => {
    if (!booted) return;
    if (!state.sessionToken || !state.user) return;
    if (!online) {
      patchSyncStatus({
        status: 'offline',
        pendingCount: pendingOutboxCountAll(outboxRef.current),
      });
    } else if (syncStatusRef.current.status === 'offline') {
      patchSyncStatus({
        status: hasAnyPendingOutbox(outboxRef.current) ? 'syncing' : 'idle',
      });
    }
  }, [booted, online, state.sessionToken, state.user?.id, patchSyncStatus]);

  // Refresh in the background when the app returns to the foreground.
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      if (hasAnyPendingOutbox(outboxRef.current)) scheduleFlush(0);
      const s = stateRef.current;
      if (s.retention.reminderEnabled) {
        void rescheduleReminderIfNeeded(s.retention, new Date(), activeLanguageRef.current);
      }
      void refreshFromServer();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [refreshFromServer, scheduleFlush]);

  // Native app foreground/resume trigger: flush queued edits + pull updates.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let removed = false;
    let handle: { remove: () => void } | null = null;
    void CapApp.addListener('appStateChange', (appState) => {
      if (!appState?.isActive) return;
      if (hasAnyPendingOutbox(outboxRef.current)) scheduleFlush(0);
      const s = stateRef.current;
      if (s.retention.reminderEnabled) {
        void rescheduleReminderIfNeeded(s.retention, new Date(), activeLanguageRef.current);
      }
      void refreshFromServer();
    })
      .then((h) => {
        if (removed) {
          void h.remove();
        } else {
          handle = h;
        }
      })
      .catch(() => undefined);
    return () => {
      removed = true;
      void handle?.remove();
    };
  }, [refreshFromServer, scheduleFlush]);

  // Keep the local reminder in sync with prefs/timezone on boot and changes.
  useEffect(() => {
    if (!booted || !state.user) return;
    if (!state.retention.reminderEnabled) return;
    void rescheduleReminderIfNeeded(state.retention, new Date(), activeLanguageRef.current);
  }, [
    booted,
    state.user?.id,
    state.retention.reminderEnabled,
    state.retention.reminderTime,
    state.retention.quietHoursStart,
    state.retention.quietHoursEnd,
  ]);

  // -------------------------------------------------------------------------
  // Auth
  // -------------------------------------------------------------------------
  const refreshUserInternal = useCallback(async () => {
    const res = await api.me();
    mutate((s) => ({ ...s, user: res.user }));
    return res;
  }, [mutate]);

  const apiLoginInternal = useCallback(
    async (username: string, password: string) => {
      const res = await api.login({ username, password });
      setAuthToken(res.token);
      persistOutbox(prepareOutboxForAllLanguages(outboxRef.current, res.user.id ?? null));
      setSyncConflicts([]);
      resolvedConflictSignaturesRef.current.clear();
      patchSyncStatus({
        status: hasAnyPendingOutbox(outboxRef.current) ? 'syncing' : 'idle',
        pendingCount: pendingOutboxCountAll(outboxRef.current),
        lastError: null,
      });
      mutate((s) => ({ ...s, sessionToken: res.token, user: res.user }));
      await hydrateFromServer({ adoptSettings: true });
    },
    [hydrateFromServer, mutate, patchSyncStatus, persistOutbox],
  );

  const login = useCallback(
    async (username: string, password: string) => {
      await apiLoginInternal(username, password);
    },
    [apiLoginInternal],
  );

  const register = useCallback(
    async (username: string, password: string, passwordConfirmation?: string) => {
      const res = await api.register({
        username,
        password,
        password_confirmation: passwordConfirmation,
      });
      setAuthToken(res.token);
      persistOutbox(prepareOutboxForAllLanguages(outboxRef.current, res.user.id ?? null));
      setSyncConflicts([]);
      resolvedConflictSignaturesRef.current.clear();
      patchSyncStatus({
        status: hasAnyPendingOutbox(outboxRef.current) ? 'syncing' : 'idle',
        pendingCount: pendingOutboxCountAll(outboxRef.current),
        lastError: null,
      });
      mutate((s) => ({ ...s, sessionToken: res.token, user: res.user }));
      await hydrateFromServer({ adoptSettings: true });
    },
    [hydrateFromServer, mutate, patchSyncStatus, persistOutbox],
  );

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      /* ignore */
    }
    setAuthToken(null);
    void cancelDailyReminder();
    if (flushTimerRef.current) {
      clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
    persistOutbox(createEmptyMultiOutbox());
    void clearActivity();
    setAllActivity([]);
    setSyncConflicts([]);
    resolvedConflictSignaturesRef.current.clear();
    patchSyncStatus({
      status: 'idle',
      pendingCount: 0,
      lastSyncedAt: null,
      lastError: null,
    });
    const fresh = defaultState();
    fresh.preferredLanguage = stateRef.current.preferredLanguage;
    fresh.languageChosen = stateRef.current.languageChosen;
    fresh.offline = stateRef.current.offline;
    const preservedLanguages = fresh.languages;
    for (const code of supportedLanguageCodes()) {
      preservedLanguages[code] = {
        ...fresh.languages[code],
        customDictionaryEntries: stateRef.current.languages[code]?.customDictionaryEntries ?? [],
      };
    }
    fresh.languages = preservedLanguages;
    const activeBucket = fresh.languages[activeLanguageRef.current];
    fresh.customDictionaryEntries = activeBucket.customDictionaryEntries;
    persist(fresh);
    applyTheme(fresh.settings.theme);
  }, [applyTheme, patchSyncStatus, persist, persistOutbox]);

  const deleteAccount = useCallback(async () => {
    await api.deleteAccount();
    setAuthToken(null);
    vocabAbortRef.current?.abort();
    vocabAbortRef.current = null;
    if (flushTimerRef.current) {
      clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
    persistOutbox(createEmptyMultiOutbox());
    await Promise.all([clearActivity(), clearPacks(), cancelDailyReminder()]);
    setAllActivity([]);
    setSyncConflicts([]);
    resolvedConflictSignaturesRef.current.clear();
    patchSyncStatus({
      status: 'idle',
      pendingCount: 0,
      lastSyncedAt: null,
      lastError: null,
    });
    const fresh = defaultState();
    fresh.preferredLanguage = stateRef.current.preferredLanguage;
    fresh.languageChosen = stateRef.current.languageChosen;
    persist(fresh);
    applyTheme(fresh.settings.theme);
  }, [applyTheme, patchSyncStatus, persist, persistOutbox]);

  const refreshUser = useCallback(async () => {
    try {
      await refreshUserInternal();
    } catch {
      /* ignore */
    }
  }, [refreshUserInternal]);

  const setCredits = useCallback(
    (credits: number) => {
      mutate((s) => (s.user ? { ...s, user: { ...s.user, credits } } : s));
    },
    [mutate],
  );

  // -------------------------------------------------------------------------
  // Settings
  // -------------------------------------------------------------------------
  const setLanguage = useCallback(
    (language: unknown) => {
      const code = normalizeLanguage(language);
      if (!code) return;
      mutate((s) => ({ ...s, preferredLanguage: code, languageChosen: true }));
    },
    [mutate],
  );

  const resetLanguage = useCallback(() => {
    mutate((s) => ({ ...s, preferredLanguage: DEFAULT_LANGUAGE, languageChosen: false }));
  }, [mutate]);

  const updateSettings = useCallback(
    (patch: Partial<UserSettings>, opts: { persist?: boolean } = {}) => {
      const next = mutate((s) => ({ ...s, settings: normalizeSettings({ ...s.settings, ...patch }) }));
      if (patch.theme) applyTheme(next.settings.theme);
      if (opts.persist !== false) {
        enqueueSync((outbox, userId) =>
          enqueueSettings(outbox, userId, next.settings as unknown as Record<string, unknown>),
        );
      }
    },
    [applyTheme, enqueueSync, mutate],
  );

  const getBackupSnapshot = useCallback((): BackupSnapshot => {
    const s = stateRef.current;
    const bucket = (lang: LanguageCode) => {
      const data = s.languages[lang];
      return {
        wordProgress: data.wordProgress,
        storyProgress: data.storyProgress,
        customDictionaryEntries: data.customDictionaryEntries,
        listeningMisses: data.listeningMisses,
      };
    };
    return {
      settings: s.settings,
      tags: s.tags,
      retention: s.retention,
      languages: Object.fromEntries(
        supportedLanguageCodes().map((code) => [code, bucket(code)]),
      ) as Partial<Record<LanguageCode, ReturnType<typeof bucket>>>,
    };
  }, []);

  /**
   * Applies a validated multi-language backup snapshot locally and keeps each
   * language's sync outbox safe: replace clears pending backup-managed records
   * for included languages before enqueueing the restored state; merge enqueues
   * only records that actually changed.
   */
  const applyBackupImport = useCallback(
    (incoming: BackupSnapshot, mode: BackupMode): BackupApplySummary => {
      const prevState = stateRef.current;
      const activeLanguage = activeLanguageRef.current;
      const prevActiveCustomIds = new Set(
        prevState.customDictionaryEntries.map((entry) => entry.id),
      );
      const baseEntries = (dictionaryRef.current?.entries ?? []).filter(
        (entry) => !prevActiveCustomIds.has(entry.id),
      );
      const activeReservedIds = new Set(baseEntries.map((entry) => entry.id));

      // Normalize legacy flat snapshots into a zh bucket before collision
      // filtering so per-language validation sees every included language.
      const incomingLanguages: Partial<Record<LanguageCode, any>> = incoming.languages
        ? { ...incoming.languages }
        : {
            zh: {
              wordProgress: incoming.wordProgress ?? {},
              storyProgress: incoming.storyProgress ?? {},
              customDictionaryEntries: incoming.customDictionaryEntries ?? [],
              listeningMisses: incoming.listeningMisses ?? {},
            },
          };
      const sanitizedLanguages: Partial<Record<LanguageCode, any>> = {};
      const collisionCounts: Partial<Record<LanguageCode, number>> = {};
      let totalCollisions = 0;
      for (const code of supportedLanguageCodes()) {
        const bucket = incomingLanguages[code];
        if (!bucket) continue;
        const reserved = code === activeLanguage ? activeReservedIds : null;
        const isCollision = (entry: DictionaryEntry) =>
          reserved ? reserved.has(entry.id) : entry.id < 10_000_000;
        const collisions = (bucket.customDictionaryEntries ?? []).filter(isCollision);
        if (collisions.length > 0) {
          collisionCounts[code] = collisions.length;
          totalCollisions += collisions.length;
        }
        sanitizedLanguages[code] = {
          ...bucket,
          customDictionaryEntries: (bucket.customDictionaryEntries ?? []).filter(
            (entry: DictionaryEntry) => !isCollision(entry),
          ),
        };
      }
      const sanitizedIncoming: BackupSnapshot = {
        ...incoming,
        languages: sanitizedLanguages,
        wordProgress: sanitizedLanguages.zh?.wordProgress ?? {},
        storyProgress: sanitizedLanguages.zh?.storyProgress ?? {},
        customDictionaryEntries: sanitizedLanguages.zh?.customDictionaryEntries ?? [],
        listeningMisses: sanitizedLanguages.zh?.listeningMisses ?? {},
      };

      let result: ReturnType<typeof applyBackup> | null = null;
      const next = mutate((s) => {
        result = applyBackup(
          {
            settings: s.settings,
            tags: s.tags,
            retention: s.retention,
            languages: Object.fromEntries(
              supportedLanguageCodes().map((code) => [
                code,
                {
                  wordProgress: s.languages[code].wordProgress,
                  storyProgress: s.languages[code].storyProgress,
                  customDictionaryEntries: s.languages[code].customDictionaryEntries,
                  listeningMisses: s.languages[code].listeningMisses,
                },
              ]),
            ) as Record<LanguageCode, any>,
          },
          sanitizedIncoming,
          mode,
        );
        const nextLanguages = { ...s.languages };
        for (const code of supportedLanguageCodes()) {
          const bucket = result.snapshot.languages?.[code];
          if (!bucket) continue;
          nextLanguages[code] = {
            ...nextLanguages[code],
            wordProgress: bucket.wordProgress,
            storyProgress: bucket.storyProgress,
            customDictionaryEntries: bucket.customDictionaryEntries,
            listeningMisses: bucket.listeningMisses,
          };
        }
        const activeBucket = nextLanguages[activeLanguage];
        return {
          ...s,
          settings: result.snapshot.settings,
          retention: result.snapshot.retention,
          tags: result.snapshot.tags,
          languages: nextLanguages,
          wordProgress: activeBucket.wordProgress,
          storyProgress: activeBucket.storyProgress,
          customDictionaryEntries: activeBucket.customDictionaryEntries,
          listeningMisses: activeBucket.listeningMisses,
        };
      });
      if (!result) {
        return {
          wordProgress: { added: 0, updated: 0, skipped: 0, removed: 0 },
          storyProgress: { added: 0, updated: 0, skipped: 0, removed: 0 },
          tags: { added: 0, updated: 0, skipped: 0, removed: 0 },
          customDictionaryEntries: { added: 0, updated: 0, skipped: 0, removed: 0 },
          listeningMisses: { added: 0, updated: 0, skipped: 0, removed: 0 },
          settingsChanged: false,
          retentionChanged: false,
          languages: {},
        };
      }
      const applied = result as ReturnType<typeof applyBackup>;
      for (const code of supportedLanguageCodes()) {
        const count = collisionCounts[code] ?? 0;
        if (count > 0) {
          const langSummary = applied.summary.languages?.[code];
          if (langSummary) langSummary.customDictionaryEntries.skipped += count;
        }
      }
      if (totalCollisions > 0) {
        applied.summary.customDictionaryEntries.skipped += totalCollisions;
      }
      const stateAfter = next as PersistedState;
      if (next.settings.theme !== prevState.settings.theme) {
        applyTheme(next.settings.theme);
      }
      if (
        JSON.stringify(prevState.customDictionaryEntries) !==
          JSON.stringify(stateAfter.customDictionaryEntries)
      ) {
        const nextCustomIds = new Set(
          stateAfter.customDictionaryEntries.map((entry) => entry.id),
        );
        const nextIndex = buildDictionaryIndex(
          [
            ...baseEntries.filter((entry) => !nextCustomIds.has(entry.id)),
            ...stateAfter.customDictionaryEntries,
          ],
          activeLanguage,
        );
        dictionaryRef.current = nextIndex;
        setDictionary(nextIndex);
      }

      if (stateAfter.sessionToken && stateAfter.user) {
        const outboxUserId = stateAfter.user.id ?? null;
        let multiOutbox = outboxRef.current;

        // Settings/tags are server-global and enqueued from the active
        // language outbox. Replace clears pending shared records first.
        if (mode === 'replace') {
          let activeOutbox = outboxForLanguage(multiOutbox, activeLanguage);
          activeOutbox = {
            ...activeOutbox,
            settings: null,
            tags: {},
            suppressedTags: { ...(activeOutbox.suppressedTags ?? {}) },
          };
          activeOutbox = enqueueSettings(
            activeOutbox,
            outboxUserId,
            stateAfter.settings as unknown as Record<string, unknown>,
          );
          for (const tagId of applied.removed.tags) {
            const tag = prevState.tags.find((item) => item.id === tagId);
            if (tag) {
              activeOutbox = enqueueDeletedTag(activeOutbox, outboxUserId, tag);
            }
          }
          for (const tag of stateAfter.tags) {
            activeOutbox = enqueueTag(activeOutbox, outboxUserId, tag);
          }
          multiOutbox = setOutboxForLanguage(multiOutbox, activeLanguage, activeOutbox);
        } else {
          let activeOutbox = outboxForLanguage(multiOutbox, activeLanguage);
          if (applied.summary.settingsChanged) {
            activeOutbox = enqueueSettings(
              activeOutbox,
              outboxUserId,
              stateAfter.settings as unknown as Record<string, unknown>,
            );
          }
          const tagIds = applied.changed.tags;
          for (const tagId of tagIds) {
            const tag = stateAfter.tags.find((item) => item.id === tagId);
            if (tag) {
              activeOutbox = enqueueTag(activeOutbox, outboxUserId, tag);
            }
          }
          multiOutbox = setOutboxForLanguage(multiOutbox, activeLanguage, activeOutbox);
        }

        // Per-language progress/misses enqueued into each language's outbox.
        // Merge and replace only touch languages present in the backup.
        for (const code of supportedLanguageCodes()) {
          const included = !!sanitizedLanguages[code];
          if (!included) continue;
          const resultBucket = stateAfter.languages[code];
          const changedForLang = applied.changed.languages?.[code] ?? applied.changed;
          const removedForLang = applied.removed.languages?.[code] ?? applied.removed;
          let langOutbox = outboxForLanguage(multiOutbox, code);
          if (mode === 'replace') {
            langOutbox = {
              ...langOutbox,
              wordProgress: {},
              storyProgress: {},
              listeningMisses: {},
              suppressedWordProgress: { ...langOutbox.suppressedWordProgress },
              suppressedStoryProgress: {
                ...langOutbox.suppressedStoryProgress,
              },
            };
            const prevBucket = prevState.languages[code];
            for (const key of removedForLang.wordProgress) {
              const id = prevBucket.wordProgress[key]?.dictionaryEntryId ?? Number(key);
              if (Number.isInteger(id)) {
                langOutbox = enqueueDeletedWordProgress(langOutbox, outboxUserId, id);
              }
            }
            for (const key of removedForLang.storyProgress) {
              const id = prevBucket.storyProgress[key]?.storyId ?? Number(key);
              if (Number.isInteger(id)) {
                langOutbox = enqueueDeletedStoryProgress(langOutbox, outboxUserId, id);
              }
            }
            for (const key of removedForLang.listeningMisses) {
              const id = prevBucket.listeningMisses[key]?.sentenceId ?? Number(key);
              if (Number.isInteger(id)) {
                langOutbox = enqueueDeletedListeningMiss(langOutbox, outboxUserId, id);
              }
            }
          }
          const wordKeys =
            mode === 'replace'
              ? Object.keys(resultBucket.wordProgress)
              : changedForLang.wordProgress;
          for (const key of wordKeys) {
            const row = resultBucket.wordProgress[key];
            if (row) langOutbox = enqueueWordProgress(langOutbox, outboxUserId, row);
          }
          const storyKeys =
            mode === 'replace'
              ? Object.keys(resultBucket.storyProgress)
              : changedForLang.storyProgress;
          for (const key of storyKeys) {
            const row = resultBucket.storyProgress[key];
            if (row) langOutbox = enqueueStoryProgress(langOutbox, outboxUserId, row);
          }
          const missKeys =
            mode === 'replace'
              ? Object.keys(resultBucket.listeningMisses)
              : changedForLang.listeningMisses;
          for (const key of missKeys) {
            const row = resultBucket.listeningMisses[key];
            if (row) langOutbox = enqueueListeningMiss(langOutbox, outboxUserId, row);
          }
          multiOutbox = setOutboxForLanguage(multiOutbox, code, langOutbox);
        }
        persistOutbox(multiOutbox);
        if (hasAnyPendingOutbox(outboxRef.current)) scheduleFlush(0);
      }

      return applied.summary;
    },
    [applyTheme, mutate, persistOutbox, scheduleFlush],
  );

  const applyThemeChoice = useCallback(
    (theme: string) => {
      applyTheme(theme);
    },
    [applyTheme],
  );

  /**
   * Records a local-only learning activity event. Never sends network data;
   * optional dedupe keys prevent repeated renders/ticks from double counting.
   */
  const recordActivity = useCallback(
    (
      input: ActivityEventInput,
      opts: { dedupeKey?: string; dedupeWindowMs?: number; now?: Date } = {},
    ): ActivityEvent | null => {
      const current = stateRef.current;
      if (!current.retention.analyticsEnabled) return null;
      const now = opts.now ?? new Date();
      if (opts.dedupeKey) {
        const last = activityDedupeRef.current.get(opts.dedupeKey);
        const windowMs = opts.dedupeWindowMs ?? 5 * 60_000;
        if (last !== undefined && now.getTime() - last < windowMs) return null;
        activityDedupeRef.current.set(opts.dedupeKey, now.getTime());
      }
      const event = makeActivityEvent(
        { ...input, language: activeLanguageRef.current },
        now,
      );
      const cutoff = addDaysToKey(
        event.localDate,
        -RETENTION_EVENT_RETENTION_DAYS,
      );
      mutate((s) => {
        const nextEvents = pruneActivityEvents([...s.activity, event], event.localDate);
        const next = { ...s, activity: nextEvents };
        stateRef.current = next;
        return next;
      });
      setAllActivity((events) => pruneActivityEvents([...events, event], event.localDate));
      void addActivityEvent(event)
        .then(() => deleteActivityEventsBefore(cutoff))
        .catch((err) => console.warn('activity persist failed', err));
      return event;
    },
    [mutate],
  );

  /** Local-only retention/goal preferences (never sent to server sync). */
  const updateRetention = useCallback(
    (patch: Partial<RetentionPreferences>) => {
      mutate((s) => ({
        ...s,
        retention: normalizeRetention({ ...s.retention, ...patch }),
      }));
    },
    [mutate],
  );

  // -------------------------------------------------------------------------
  // Vocabulary
  // -------------------------------------------------------------------------
  const getWordProgress = useCallback(
    (entryId: number) => stateRef.current.wordProgress[String(entryId)] || null,
    [],
  );

  const markWord = useCallback(
    (
      entryId: number,
      status: WordStatus,
      opts: { tagIds?: number[]; referenceSentenceId?: number | null } = {},
    ) => {
      const now = new Date();
      const tagIds = opts.tagIds !== undefined ? normalizeTagIds(opts.tagIds) : undefined;
      let updated: WordProgress | null = null;
      mutate((s) => {
        const existing = s.wordProgress[String(entryId)];
        const owned = tagIds
          ? tagIds.filter((id) => s.tags.some((tag) => tag.id === id))
          : undefined;
        const base = existing
          ? { ...existing }
          : makeWordProgress(entryId, status, {
              now,
              tagIds: owned ?? [],
              referenceSentenceId: opts.referenceSentenceId ?? null,
            });
        if (existing) {
          base.status = status;
          base.knownStreak = 0;
          if ((status === 'learning' || status === 'needs_practice') && (!base.dueAt || new Date(base.dueAt).getTime() > now.getTime())) {
            base.dueAt = now.toISOString();
          }
          if (status === 'new' || status === 'saved') base.dueAt = null;
          if (owned !== undefined) base.tagIds = owned;
          if (opts.referenceSentenceId !== undefined) base.referenceSentenceId = opts.referenceSentenceId;
          base.updatedAt = now.toISOString();
        }
        updated = base;
        return { ...s, wordProgress: { ...s.wordProgress, [String(entryId)]: base } };
      });
      if (updated) {
        const changed = updated as WordProgress;
        enqueueSync((outbox, userId) => enqueueWordProgress(outbox, userId, changed));
      }
    },
    [enqueueSync, mutate],
  );

  const reviewWord = useCallback(
    (entryId: number, rating: Rating, now: Date = new Date()) => {
      let updated: WordProgress | null = null;
      mutate((s) => {
        const existing = s.wordProgress[String(entryId)] || makeWordProgress(entryId, 'learning', { now });
        const next = applyRatingToProgress(existing, rating, now);
        updated = next;
        return { ...s, wordProgress: { ...s.wordProgress, [String(entryId)]: next } };
      });
      if (updated) {
        const changed = updated as unknown as WordProgress;
        enqueueSync((outbox, userId) => enqueueWordProgress(outbox, userId, changed));
        recordActivity(
          {
            type: 'word_reviewed',
            count: 1,
            hskLevel: dictionaryRef.current?.byId.get(entryId)?.hskLevel ?? undefined,
          },
          { now },
        );
      }
      return updated as unknown as WordProgress;
    },
    [enqueueSync, mutate, recordActivity],
  );

  const createTag = useCallback(
    (name: string): Tag => {
      const trimmed = name.trim();
      if (trimmed.length < 1 || trimmed.length > 40) {
        throw new Error('invalid_tag');
      }
      let created: Tag | null = null;
      let isNew = false;
      mutate((s) => {
        const existing = s.tags.find(
          (tag) => tag.name.trim().toLowerCase() === trimmed.toLowerCase(),
        );
        if (existing) {
          created = existing;
          return s;
        }
        const nextId = nextTemporaryTagId(s.tags.map((tag) => tag.id));
        const nowIso = new Date().toISOString();
        created = { id: nextId, name: trimmed, createdAt: nowIso, updatedAt: nowIso };
        isNew = true;
        return { ...s, tags: [...s.tags, created] };
      });
      if (created) {
        clearTagTombstonesEverywhere(created as Tag);
      }
      if (isNew && created) {
        const changed = created as Tag;
        enqueueSync((outbox, userId) => enqueueTag(outbox, userId, changed));
      }
      return created as unknown as Tag;
    },
    [clearTagTombstonesEverywhere, enqueueSync, mutate],
  );

  const createTagStrict = useCallback(
    (name: string): Tag => {
      const trimmed = name.trim();
      if (trimmed.length < 1) throw new Error('blank');
      if (trimmed.length > 40) throw new Error('too_long');
      const duplicate = stateRef.current.tags.some(
        (tag) => tag.name.trim().toLowerCase() === trimmed.toLowerCase(),
      );
      if (duplicate) throw new Error('duplicate');
      return createTag(trimmed);
    },
    [createTag],
  );

  const updateTag = useCallback(
    (tagId: number, name: string): Tag => {
      const trimmed = name.trim();
      if (trimmed.length < 1) throw new Error('blank');
      if (trimmed.length > 40) throw new Error('too_long');
      const nowIso = new Date().toISOString();
      let updated: Tag | null = null;
      mutate((s) => {
        const target = s.tags.find((tag) => tag.id === tagId);
        if (!target) return s;
        const duplicate = s.tags.some(
          (tag) => tag.id !== tagId && tag.name.trim().toLowerCase() === trimmed.toLowerCase(),
        );
        if (duplicate) throw new Error('duplicate');
        updated = { ...target, name: trimmed, updatedAt: nowIso };
        return {
          ...s,
          tags: s.tags.map((tag) => (tag.id === tagId ? (updated as Tag) : tag)),
        };
      });
      if (!updated) throw new Error('not_found');
      const changed = updated as Tag;
      clearTagTombstonesEverywhere(changed);
      enqueueSync((outbox, userId) => enqueueTag(outbox, userId, changed));
      return changed;
    },
    [clearTagTombstonesEverywhere, enqueueSync, mutate],
  );

  const deleteTag = useCallback(
    (tagId: number): Tag => {
      let removed: Tag | null = null;
      const changedByLanguage = Object.fromEntries(
        supportedLanguageCodes().map((code) => [code, [] as WordProgress[]]),
      ) as Record<LanguageCode, WordProgress[]>;
      const nowIso = new Date().toISOString();
      mutate((s) => {
        const target = s.tags.find((tag) => tag.id === tagId);
        if (!target) return s;
        removed = target;
        const nextLanguages = { ...s.languages };
        for (const code of supportedLanguageCodes()) {
          const bucket = s.languages[code];
          const wp = { ...bucket.wordProgress };
          for (const [key, progress] of Object.entries(wp)) {
            if ((progress.tagIds ?? []).includes(tagId)) {
              const next = {
                ...progress,
                tagIds: normalizeTagIds((progress.tagIds ?? []).filter((id) => id !== tagId)),
                updatedAt: nowIso,
              };
              wp[key] = next;
              changedByLanguage[code].push(next);
            }
          }
          nextLanguages[code] = { ...bucket, wordProgress: wp };
        }
        const activeBucket = nextLanguages[activeLanguageRef.current];
        return {
          ...s,
          tags: s.tags.filter((tag) => tag.id !== tagId),
          languages: nextLanguages,
          wordProgress: activeBucket.wordProgress,
        };
      });
      if (!removed) throw new Error('not_found');
      const deleted = removed as Tag;
      enqueueSync((outbox, userId) => enqueueDeletedTag(outbox, userId, deleted));
      const current = stateRef.current;
      if (current.sessionToken && current.user) {
        const userId = current.user.id ?? null;
        let multiOutbox = outboxRef.current;
        let any = false;
        for (const code of supportedLanguageCodes()) {
          if (changedByLanguage[code].length === 0) continue;
          let languageOutbox = outboxForLanguage(outboxRef.current, code);
          for (const changed of changedByLanguage[code]) {
            languageOutbox = enqueueWordProgress(languageOutbox, userId, changed);
          }
          multiOutbox = setOutboxForLanguage(multiOutbox, code, languageOutbox);
          any = true;
        }
        if (any) {
          persistOutbox(multiOutbox);
          scheduleFlush(0);
        }
      }
      return deleted;
    },
    [enqueueSync, mutate, persistOutbox, scheduleFlush],
  );

  const setWordTags = useCallback(
    (entryId: number, tagIds: number[]): WordProgress => {
      const nowIso = new Date().toISOString();
      let updated: WordProgress | null = null;
      mutate((s) => {
        const existing = s.wordProgress[String(entryId)];
        if (!existing) return s;
        const owned = normalizeTagIds(tagIds).filter((id) => s.tags.some((tag) => tag.id === id));
        updated = { ...existing, tagIds: owned, updatedAt: nowIso };
        return {
          ...s,
          wordProgress: { ...s.wordProgress, [String(entryId)]: updated as WordProgress },
        };
      });
      if (!updated) throw new Error('not_found');
      const changed = updated as unknown as WordProgress;
      enqueueSync((outbox, userId) => enqueueWordProgress(outbox, userId, changed));
      return changed;
    },
    [enqueueSync, mutate],
  );

  const addWordTag = useCallback(
    (entryId: number, tagId: number): WordProgress => {
      const existing = stateRef.current.wordProgress[String(entryId)];
      if (!existing) throw new Error('not_found');
      const owned = stateRef.current.tags.some((tag) => tag.id === tagId);
      if (!owned) throw new Error('invalid_tag');
      return setWordTags(entryId, normalizeTagIds([...(existing.tagIds ?? []), tagId]));
    },
    [setWordTags],
  );

  const removeWordTag = useCallback(
    (entryId: number, tagId: number): WordProgress => {
      const existing = stateRef.current.wordProgress[String(entryId)];
      if (!existing) throw new Error('not_found');
      return setWordTags(
        entryId,
        normalizeTagIds((existing.tagIds ?? []).filter((id) => id !== tagId)),
      );
    },
    [setWordTags],
  );

  const toggleWordTag = useCallback(
    (entryId: number, tagId: number): WordProgress => {
      const existing = stateRef.current.wordProgress[String(entryId)];
      if (!existing) throw new Error('not_found');
      if ((existing.tagIds ?? []).includes(tagId)) return removeWordTag(entryId, tagId);
      return addWordTag(entryId, tagId);
    },
    [addWordTag, removeWordTag],
  );

  const importWords = useCallback(
    (
      input: string,
      opts: {
        tagIds?: number[];
        tagNames?: string | string[];
        status?: WordStatus;
        addToExisting?: boolean;
      } = {},
    ): ImportResult => {
      const status = opts.status || 'learning';
      if (!isValidImportStatus(status)) {
        throw new Error('invalid_status');
      }
      const addToExisting = opts.addToExisting === true;
      const language = activeLanguageRef.current;
      const tokens = parseImportTokens(input, language);
      if (tokens.length === 0) {
        throw new Error('empty');
      }
      if (tokens.length > 500) {
        throw new Error('too_many');
      }

      // Resolve existing tag ids first; any unowned id is an error.
      const requestedIds = normalizeTagIds(opts.tagIds ?? []);
      const knownTags = stateRef.current.tags;
      for (const id of requestedIds) {
        if (!knownTags.some((tag) => tag.id === id)) throw new Error('invalid_tag');
      }
      // Resolve new tag names (comma/newline separated) before touching words.
      let rawNames: string[] = [];
      if (typeof opts.tagNames === 'string') {
        rawNames = opts.tagNames.split(/[,，\r\n]+/u).map((part) => part.trim());
      } else if (Array.isArray(opts.tagNames)) {
        rawNames = opts.tagNames.map((part) => String(part).trim());
      }
      rawNames = Array.from(new Set(rawNames.filter((name) => name !== '')));
      for (const name of rawNames) {
        if (name.length < 1 || name.length > 40) throw new Error('invalid_tag');
      }
      const createdOrFound: Tag[] = [];
      for (const name of rawNames) {
        createdOrFound.push(createTag(name));
      }
      const targetTags: Tag[] = [];
      const seenTagIds = new Set<number>();
      for (const tag of [...requestedIds.map((id) => stateRef.current.tags.find((t) => t.id === id)), ...createdOrFound]) {
        if (tag && !seenTagIds.has(tag.id)) {
          seenTagIds.add(tag.id);
          targetTags.push(tag);
        }
      }
      const targetTagIds = targetTags.map((tag) => tag.id);

      const invalid: string[] = [];
      const duplicates: string[] = [];
      const entryIds: number[] = [];
      const importedEntryIds: number[] = [];
      const changedProgress: WordProgress[] = [];
      let addedEntries: DictionaryEntry[] = [];
      let imported = 0;
      let updated = 0;
      let createdEntries = 0;
      const now = new Date();
      const nowIso = now.toISOString();

      mutate((s) => {
        const dict = dictionaryRef.current;
        const wp = { ...s.wordProgress };
        const customEntries = [...(s.customDictionaryEntries || [])];
        let nextId = nextCustomEntryId(customEntries, Object.keys(wp));

        for (const token of tokens) {
          if (!isValidImportToken(token, language)) {
            invalid.push(token);
            continue;
          }
          let entry: DictionaryEntry | null =
            dict?.bySimplified.get(token)?.[0] ||
            customEntries.find((item) => item.simplified === token) ||
            null;
          if (!entry && languageConfig(language).paths.formsPath) {
            const formId = formsRef.current?.lookup(token) ?? null;
            if (formId != null) entry = dict?.byId.get(formId) ?? null;
          }
          if (!entry) {
            entry = makeCustomDictionaryEntry(token, nextId, language);
            nextId += 1;
            customEntries.push(entry);
            addedEntries.push(entry);
            createdEntries += 1;
          }

          const existing = wp[String(entry.id)];
          if (existing && existing.status !== 'new') {
            if (addToExisting && targetTagIds.length > 0) {
              const missing = targetTagIds.filter((id) => !(existing.tagIds ?? []).includes(id));
              if (missing.length > 0) {
                const updatedProgress: WordProgress = {
                  ...existing,
                  tagIds: normalizeTagIds([...(existing.tagIds ?? []), ...missing]),
                  updatedAt: nowIso,
                };
                wp[String(entry.id)] = updatedProgress;
                entryIds.push(entry.id);
                changedProgress.push(updatedProgress);
                updated += 1;
                continue;
              }
            }
            duplicates.push(token);
            continue;
          }

          let progress: WordProgress;
          if (existing) {
            progress = { ...existing, status, knownStreak: 0 };
            if (
              (status === 'learning' || status === 'needs_practice') &&
              (!progress.dueAt || new Date(progress.dueAt).getTime() > now.getTime())
            ) {
              progress.dueAt = nowIso;
            }
            if (status === 'new' || status === 'saved') progress.dueAt = null;
            progress.tagIds = normalizeTagIds([...(progress.tagIds ?? []), ...targetTagIds]);
            progress.updatedAt = nowIso;
          } else {
            progress = makeWordProgress(entry.id, status, {
              now,
              tagIds: targetTagIds,
            });
          }
          wp[String(entry.id)] = progress;
          entryIds.push(entry.id);
          importedEntryIds.push(entry.id);
          changedProgress.push(progress);
          imported += 1;
        }
        return {
          ...s,
          wordProgress: wp,
          customDictionaryEntries:
            addedEntries.length > 0 ? customEntries : s.customDictionaryEntries || [],
        };
      });

      if (addedEntries.length > 0) {
        const knownIds = new Set(addedEntries.map((entry) => entry.id));
        const currentEntries = dictionaryRef.current?.entries || [];
        const nextEntries = [
          ...currentEntries.filter((entry) => !knownIds.has(entry.id)),
          ...addedEntries,
        ];
        const nextIndex = buildDictionaryIndex(nextEntries);
        dictionaryRef.current = nextIndex;
        setDictionary(nextIndex);
      }

      for (const changed of changedProgress) {
        enqueueSync((outbox, userId) => enqueueWordProgress(outbox, userId, changed));
      }

      return {
        imported,
        updated,
        createdEntries,
        invalid,
        duplicates,
        tags: targetTags,
        entryIds,
        importedEntryIds,
      };
    },
    [createTag, enqueueSync, mutate],
  );

  const dueWords = useCallback(
    (opts: { tags?: TagScope; hskLevel?: number | null; limit?: number; now?: Date } = {}): DueWordRow[] => {
      const dict = dictionaryRef.current;
      if (!dict) return [];
      const nowMs = (opts.now || new Date()).getTime();
      const rows: DueWordRow[] = [];
      for (const p of Object.values(stateRef.current.wordProgress)) {
        if (p.status !== 'learning' && p.status !== 'needs_practice') continue;
        if (!p.dueAt || new Date(p.dueAt).getTime() > nowMs) continue;
        const entry = dict.byId.get(p.dictionaryEntryId);
        if (!entry) continue;
        if (!tagScopeMatches(p.tagIds, opts.tags)) continue;
        if (opts.hskLevel && entry.hskLevel !== opts.hskLevel) continue;
        rows.push({ ...p, entry });
      }
      rows.sort((a, b) => {
        const da = a.dueAt ? Date.parse(a.dueAt) : 0;
        const db = b.dueAt ? Date.parse(b.dueAt) : 0;
        if (da !== db) return da - db;
        return a.dictionaryEntryId - b.dictionaryEntryId;
      });
      return opts.limit ? rows.slice(0, opts.limit) : rows;
    },
    [],
  );

  const dueCount = useCallback(
    (opts: { tags?: TagScope; hskLevel?: number | null; now?: Date } = {}) => dueWords(opts).length,
    [dueWords],
  );

  const dueTagCounts = useCallback(
    (opts: { hskLevel?: number | null; now?: Date } = {}): TagCounts => {
      const rows = dueWords({ hskLevel: opts.hskLevel, now: opts.now });
      const tags: Record<number, number> = {};
      let untagged = 0;
      for (const r of rows) {
        const ids = r.tagIds ?? [];
        if (ids.length === 0) untagged += 1;
        for (const id of ids) tags[id] = (tags[id] || 0) + 1;
      }
      return { all: rows.length, untagged, tags };
    },
    [dueWords],
  );

  const dueLevelCounts = useCallback(
    (opts: { tags?: TagScope; now?: Date } = {}) => {
      const rows = dueWords({ tags: opts.tags, now: opts.now });
      const levels: Record<number, number> = {};
      for (const r of rows) {
        const lvl = r.entry.hskLevel;
        if (lvl != null) levels[lvl] = (levels[lvl] || 0) + 1;
      }
      return { all: rows.length, levels };
    },
    [dueWords],
  );

  // -------------------------------------------------------------------------
  // Story progress
  // -------------------------------------------------------------------------
  const getStoryProgress = useCallback(
    (storyId: number) => stateRef.current.storyProgress[String(storyId)] || null,
    [],
  );

  const updateStoryProgress = useCallback(
    (
      storyId: number,
      attrs: {
        chapterId?: number | null;
        sentenceId?: number | null;
        percentComplete?: number;
        completedAt?: string | null;
        lastReadAt?: string;
      },
    ) => {
      const now = new Date().toISOString();
      let result: StoryProgress | null = null;
      mutate((s) => {
        const existing = s.storyProgress[String(storyId)];
        const next: StoryProgress = {
          storyId,
          chapterId:
            attrs.chapterId !== undefined ? attrs.chapterId : (existing?.chapterId ?? null),
          sentenceId:
            attrs.sentenceId !== undefined ? attrs.sentenceId : (existing?.sentenceId ?? null),
          percentComplete:
            attrs.percentComplete !== undefined
              ? attrs.percentComplete
              : (existing?.percentComplete ?? 0),
          completedAt:
            attrs.completedAt !== undefined ? attrs.completedAt : (existing?.completedAt ?? null),
          lastReadAt: attrs.lastReadAt || now,
          updatedAt: now,
        };
        result = next;
        return {
          ...s,
          storyProgress: { ...s.storyProgress, [String(storyId)]: next },
        };
      });
      if (result) {
        const changed = result as unknown as StoryProgress;
        enqueueSync((outbox, userId) => enqueueStoryProgress(outbox, userId, changed));
      }
      return result as unknown as StoryProgress;
    },
    [enqueueSync, mutate],
  );

  const storyStats = useCallback((storyId: number) => {
    const cat = catalogRef.current;
    const story = cat?.storyById.get(storyId);
    if (!story) return { known: 0, total: 0, percent: 0 };
    const wp = stateRef.current.wordProgress;
    return storyKnownWordStats(story, (entryId) =>
      entryId != null ? (wp[String(entryId)]?.status ?? null) : null,
    );
  }, []);

  const storyWordCount = useCallback((storyId: number) => {
    const story = catalogRef.current?.storyById.get(storyId);
    return story ? countStoryWords(story) : 0;
  }, []);

  // -------------------------------------------------------------------------
  // Listening misses
  // -------------------------------------------------------------------------
  const recordListeningResult = useCallback(
    (sentenceId: number, score: number, passingScore = 80) => {
      let cleared = false;
      let updatedMiss: ListeningMiss | null = null;
      mutate((s) => {
        const misses = { ...s.listeningMisses };
        const key = String(sentenceId);
        if (score >= passingScore) {
          if (misses[key]) cleared = true;
          delete misses[key];
        } else {
          const existing = misses[key];
          updatedMiss = {
            sentenceId,
            missCount: (existing?.missCount || 0) + 1,
            lastScore: score,
            lastMissedAt: new Date().toISOString(),
          };
          misses[key] = updatedMiss;
        }
        return { ...s, listeningMisses: misses };
      });
      if (cleared) {
        enqueueSync((outbox, userId) =>
          enqueueDeletedListeningMiss(outbox, userId, sentenceId),
        );
      } else if (updatedMiss) {
        const changed = updatedMiss as ListeningMiss;
        enqueueSync((outbox, userId) => enqueueListeningMiss(outbox, userId, changed));
      }
    },
    [enqueueSync, mutate],
  );

  const setListeningMissesFromServer = useCallback(
    (misses: ListeningMiss[]) => {
      mutate((s) => {
        const next = { ...s.listeningMisses };
        for (const m of misses) next[String(m.sentenceId)] = m;
        return { ...s, listeningMisses: next };
      });
    },
    [mutate],
  );

  // -------------------------------------------------------------------------
  // Offline media
  // -------------------------------------------------------------------------
  const isStoryCachedNow = useCallback(
    (storyId: number) => {
      void mediaVersion;
      const story = catalogRef.current?.storyById.get(storyId);
      return story ? isStoryCached(story) : false;
    },
    [mediaVersion],
  );

  const cacheStoryNow = useCallback(
    async (storyId: number) => {
      const story = catalogRef.current?.storyById.get(storyId);
      if (!story) return;
      setFlashingStories((f) => ({ ...f, [storyId]: 'caching' }));
      try {
        await cacheStory(story, {
          onProgress: () => setMediaVersion((v) => v + 1),
        });
        setMediaVersion((v) => v + 1);
      } catch {
        setFlashingStories((f) => ({ ...f, [storyId]: 'error' }));
        return;
      }
      setFlashingStories((f) => {
        const { [storyId]: _, ...rest } = f;
        return rest;
      });
    },
    [],
  );

  const markStoryListened = useCallback(
    (storyId: number) => {
      const s = stateRef.current;
      if (!s.offline.autoCacheStories) return;
      const story = catalogRef.current?.storyById.get(storyId);
      if (!story || isStoryCached(story)) return;
      if (flashingStories[storyId] === 'caching') return;
      void cacheStoryNow(storyId);
    },
    [cacheStoryNow, flashingStories],
  );

  const startVocabDownload = useCallback(
    async (opts: { keys?: string[] } = {}) => {
      const dict = dictionaryRef.current;
      if (!dict) return;
      if (vocabAbortRef.current) return;
      const allKeys = dict.entries.map((e) => e.audioKey).filter((k): k is string => !!k);
      const keys = opts.keys || allKeys;
      const controller = new AbortController();
      vocabAbortRef.current = controller;
      const started = new Date().toISOString();
      mutate((s) => ({
        ...s,
        offline: {
          ...s.offline,
          vocabDownload: {
            status: 'downloading',
            downloaded: 0,
            total: keys.length,
            failed: 0,
            updatedAt: started,
            error: null,
          },
        },
      }));
      try {
        const result = await downloadVocabAudio(keys, {
          signal: controller.signal,
          onProgress: ({ downloaded, failed, total }) => {
            setMediaVersion((v) => v + 1);
            const dl = stateRef.current.offline.vocabDownload;
            if (dl.status !== 'downloading') return;
            mutate((s) => ({
              ...s,
              offline: {
                ...s.offline,
                vocabDownload: {
                  ...s.offline.vocabDownload,
                  downloaded,
                  failed,
                  total,
                  updatedAt: new Date().toISOString(),
                },
              },
            }));
          },
        });
        vocabAbortRef.current = null;
        setMediaVersion((v) => v + 1);
        mutate((s) => ({
          ...s,
          offline: {
            ...s.offline,
            vocabDownload: {
              ...s.offline.vocabDownload,
              status: result.aborted
                ? 'paused'
                : result.error || (result.failed > 0 && result.downloaded === 0)
                  ? 'error'
                  : 'complete',
              downloaded: result.downloaded,
              failed: result.failed,
              total: result.total,
              updatedAt: new Date().toISOString(),
              error:
                result.error || (result.failed > 0 && result.downloaded === 0 ? 'Download failed' : null),
            },
          },
        }));
      } catch (err: any) {
        vocabAbortRef.current = null;
        mutate((s) => ({
          ...s,
          offline: {
            ...s.offline,
            vocabDownload: {
              ...s.offline.vocabDownload,
              status: 'error',
              error: err?.message || 'Download failed',
              updatedAt: new Date().toISOString(),
            },
          },
        }));
      }
    },
    [mutate],
  );

  const startOfflineDownload = useCallback(async () => {
    const dict = dictionaryRef.current;
    const cat = catalogRef.current;
    if (!dict || !cat) return;
    if (vocabAbortRef.current) return;
    const vocabKeys = dict.entries.map((e) => e.audioKey).filter((k): k is string => !!k);
    // Official stories only — community/custom stories require the network.
    const officialStories = cat.officialStories.filter((story) => story.source !== 'community');
    const controller = new AbortController();
    vocabAbortRef.current = controller;
    const started = new Date().toISOString();
    mutate((s) => ({
      ...s,
      offline: {
        ...s.offline,
        vocabDownload: {
          status: 'downloading',
          downloaded: s.offline.vocabDownload.downloaded,
          total: vocabKeys.length,
          failed: 0,
          updatedAt: started,
          error: null,
        },
        offlineLibrary: {
          ...s.offline.offlineLibrary,
          status: 'downloading',
          downloaded: 0,
          total: 0,
          failed: 0,
          updatedAt: started,
          error: null,
        },
      },
    }));
    try {
      const result = await downloadOfflineLibrary(vocabKeys, officialStories, {
        signal: controller.signal,
        onProgress: (p) => {
          setMediaVersion((v) => v + 1);
          const now = new Date().toISOString();
          mutate((s) => ({
            ...s,
            offline: {
              ...s.offline,
              vocabDownload: {
                ...s.offline.vocabDownload,
                status: s.offline.vocabDownload.status === 'downloading' ? 'downloading' : s.offline.vocabDownload.status,
                downloaded: p.vocabDownloaded,
                total: p.vocabTotal,
                failed: p.vocabFailed,
                updatedAt: now,
              },
              offlineLibrary: {
                ...s.offline.offlineLibrary,
                status: s.offline.offlineLibrary.status === 'downloading' ? 'downloading' : s.offline.offlineLibrary.status,
                downloaded: p.downloaded,
                total: p.total,
                failed: p.failed,
                vocabDownloaded: p.vocabDownloaded,
                vocabTotal: p.vocabTotal,
                storyDownloaded: p.storyDownloaded,
                storyTotal: p.storyTotal,
                updatedAt: now,
                error: null,
              },
            },
          }));
        },
      });
      vocabAbortRef.current = null;
      setMediaVersion((v) => v + 1);
      const now = new Date().toISOString();
      const partialFailure = result.failed > 0 && result.downloaded < result.total;
      const libraryStatus = result.aborted
        ? 'paused'
        : result.error || partialFailure
          ? 'error'
          : 'complete';
      const vocabComplete = result.vocabFailed === 0 && result.vocabDownloaded >= result.vocabTotal;
      mutate((s) => ({
        ...s,
        offline: {
          ...s.offline,
          vocabDownload: {
            ...s.offline.vocabDownload,
            status: result.aborted
              ? 'paused'
              : result.error || (!vocabComplete && result.vocabFailed > 0 && result.vocabDownloaded === 0)
                ? 'error'
                : 'complete',
            downloaded: result.vocabDownloaded,
            failed: result.vocabFailed,
            total: result.vocabTotal,
            updatedAt: now,
            error:
              result.error ||
              (result.vocabFailed > 0 && result.vocabDownloaded === 0
                ? 'Download failed'
                : null),
          },
          offlineLibrary: {
            ...s.offline.offlineLibrary,
            status: libraryStatus,
            downloaded: result.downloaded,
            total: result.total,
            failed: result.failed,
            vocabDownloaded: result.vocabDownloaded,
            vocabTotal: result.vocabTotal,
            storyDownloaded: result.storyDownloaded,
            storyTotal: result.storyTotal,
            updatedAt: now,
            error:
              result.error ||
              (!result.aborted && partialFailure
                ? `${result.failed} ${result.failed === 1 ? 'file' : 'files'} failed to download. Please try again.`
                : null),
          },
        },
      }));
    } catch (err: any) {
      vocabAbortRef.current = null;
      const now = new Date().toISOString();
      mutate((s) => ({
        ...s,
        offline: {
          ...s.offline,
          vocabDownload: {
            ...s.offline.vocabDownload,
            status: 'error',
            error: err?.message || 'Download failed',
            updatedAt: now,
          },
          offlineLibrary: {
            ...s.offline.offlineLibrary,
            status: 'error',
            error: err?.message || 'Download failed',
            updatedAt: now,
          },
        },
      }));
    }
  }, [mutate]);

  const setOfflineMode = useCallback(
    async (enabled: boolean) => {
      mutate((s) => ({
        ...s,
        offline: {
          ...s.offline,
          offlineMode: enabled,
          offlineLibrary: enabled
            ? s.offline.offlineLibrary
            : {
                ...s.offline.offlineLibrary,
                status:
                  s.offline.offlineLibrary.status === 'downloading'
                    ? 'paused'
                    : s.offline.offlineLibrary.status,
              },
          vocabDownload: enabled
            ? s.offline.vocabDownload
            : {
                ...s.offline.vocabDownload,
                status:
                  s.offline.vocabDownload.status === 'downloading'
                    ? 'paused'
                    : s.offline.vocabDownload.status,
              },
        },
      }));
      if (enabled) {
        await startOfflineDownload();
      } else {
        vocabAbortRef.current?.abort();
        vocabAbortRef.current = null;
      }
    },
    [mutate, startOfflineDownload],
  );

  const cancelVocabDownload = useCallback(() => {
    vocabAbortRef.current?.abort();
    vocabAbortRef.current = null;
  }, []);

  useEffect(() => {
    if (!booted || !resumeOfflineRef.current) return;
    if (!online) return;
    resumeOfflineRef.current = false;
    void startOfflineDownload();
  }, [booted, online, startOfflineDownload]);

  const clearOfflineDownloads = useCallback(async () => {
    vocabAbortRef.current?.abort();
    vocabAbortRef.current = null;
    await clearMediaCache();
    setMediaVersion((v) => v + 1);
    mutate((s) => ({
      ...s,
      offline: {
        ...s.offline,
        offlineMode: false,
        vocabDownload: { ...DEFAULT_VOCAB_PROGRESS },
        offlineLibrary: { ...DEFAULT_OFFLINE_LIBRARY },
      },
    }));
  }, [mutate]);

  const setAutoCacheStories = useCallback(
    (value: boolean) => {
      mutate((s) => ({ ...s, offline: { ...s.offline, autoCacheStories: value } }));
    },
    [mutate],
  );

  const resolveKey = useCallback((key: string) => resolveMedia(key), []);
  const bumpMediaVersion = useCallback(() => setMediaVersion((v) => v + 1), []);

  // Derived vocab download counts from actual media index
  const effectiveOffline = useMemo<OfflineState>(() => {
    const dict = dictionary;
    if (!dict) return state.offline;
    let cachedVocab = 0;
    let total = 0;
    for (const e of dict.entries) {
      if (!e.audioKey) continue;
      total += 1;
      if (mediaIndex().has(e.audioKey)) cachedVocab += 1;
    }
    const dl = state.offline.vocabDownload;
    return {
      ...state.offline,
      vocabDownload: {
        ...dl,
        downloaded: cachedVocab,
        total,
      },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.offline, dictionary, mediaVersion]);

  const activityEvents = state.activity;
  const allActivityEvents = allActivity.length > 0 ? allActivity : activityEvents;
  // `clockTick` forces recomputation when the app returns to the foreground
  // or the local calendar day/timezone changes.
  const todayKey = useMemo(() => localDateKey(), [clockTick, allActivityEvents, state.retention]);
  const activeDays = useMemo(
    () =>
      Array.from(
        new Set(allActivityEvents.map(eventDayKey).filter((key) => key.length > 0)),
      ).sort(),
    [allActivityEvents],
  );
  const streak = useMemo(
    () => computeStreak(activeDays, todayKey, { graceDays: state.retention.graceDays }),
    [activeDays, todayKey, state.retention.graceDays],
  );
  const goalProgress = useMemo(
    () => computeGoalProgress(allActivityEvents, todayKey, state.retention),
    [allActivityEvents, todayKey, state.retention],
  );
  const last7Analytics = useMemo(
    () => computeActivityAnalytics(activityEvents, { todayKey, rangeDays: 7, language: activeLanguage }),
    [activityEvents, todayKey, activeLanguage],
  );
  const last30Analytics = useMemo(
    () => computeActivityAnalytics(activityEvents, { todayKey, rangeDays: 30, language: activeLanguage }),
    [activityEvents, todayKey, activeLanguage],
  );
  const activitySummary = useMemo(
    () => ({
      todayKey,
      todayEvents: allActivityEvents.filter((event) => eventDayKey(event) === todayKey),
      activeDays,
      last7: last7Analytics,
      last30: last30Analytics,
    }),
    [todayKey, allActivityEvents, activeDays, last7Analytics, last30Analytics],
  );

  const value = useMemo<AppContextValue | null>(() => {
    if (!catalog || !dictionary) return null;
    return {
      booted,
      bootError,
      language: activeLanguage,
      languageConfig: languageConfig(activeLanguage),
      features: languageConfig(activeLanguage).features,
      preferredLanguage: state.preferredLanguage,
      languageChosen: state.languageChosen,
      setLanguage,
      resetLanguage,
      catalog,
      dictionary,
      user: state.user,
      signedIn: !!state.user,
      settings: state.settings,
      wordProgress: state.wordProgress,
      storyProgress: state.storyProgress,
      tags: state.tags,
      customDictionaryEntries: state.customDictionaryEntries,
      listeningMisses: state.listeningMisses,
      offline: effectiveOffline,
      retention: state.retention,
      updateRetention,
      activityEvents,
      activitySummary,
      streak,
      goalProgress,
      analytics: last30Analytics,
      recordActivity,
      syncStatus,
      syncConflicts,
      resolveSyncConflict,
      online,
      mediaVersion,
      bumpMediaVersion,
      flashingStories,
      flash,
      pushFlash,
      dismissFlash,
      login,
      register,
      logout,
      deleteAccount,
      updateSettings,
      getBackupSnapshot,
      applyBackupImport,
      applyThemeChoice,
      getWordProgress,
      markWord,
      reviewWord,
      importWords,
      setWordTags,
      addWordTag,
      removeWordTag,
      toggleWordTag,
      createTag,
      createTagStrict,
      updateTag,
      deleteTag,
      dueWords,
      dueCount,
      dueTagCounts,
      dueLevelCounts,
      getStoryProgress,
      updateStoryProgress,
      storyStats,
      storyWordCount,
      recordListeningResult,
      setListeningMissesFromServer,
      isStoryCachedNow,
      cacheStoryNow,
      markStoryListened,
      startVocabDownload,
      cancelVocabDownload,
      startOfflineDownload,
      setOfflineMode,
      clearOfflineDownloads,
      setAutoCacheStories,
      resolveKey,
      setCredits,
      refreshUser,
      refreshFromServer,
      syncNow,
    };
  }, [
    booted,
    bootError,
    activeLanguage,
    setLanguage,
    resetLanguage,
    catalog,
    dictionary,
    state,
    state.customDictionaryEntries,
    effectiveOffline,
    updateRetention,
    activityEvents,
    activitySummary,
    streak,
    goalProgress,
    last30Analytics,
    recordActivity,
    syncStatus,
    syncConflicts,
    resolveSyncConflict,
    online,
    mediaVersion,
    bumpMediaVersion,
    flashingStories,
    flash,
    pushFlash,
    dismissFlash,
    login,
    register,
    logout,
    deleteAccount,
    updateSettings,
    getBackupSnapshot,
    applyBackupImport,
    applyThemeChoice,
    getWordProgress,
    markWord,
    reviewWord,
    importWords,
    setWordTags,
    addWordTag,
    removeWordTag,
    toggleWordTag,
    createTag,
    createTagStrict,
    updateTag,
    deleteTag,
    dueWords,
    dueCount,
    dueTagCounts,
    dueLevelCounts,
    getStoryProgress,
    updateStoryProgress,
    storyStats,
    storyWordCount,
    recordListeningResult,
    setListeningMissesFromServer,
    isStoryCachedNow,
    cacheStoryNow,
    markStoryListened,
    startVocabDownload,
    cancelVocabDownload,
    startOfflineDownload,
    setOfflineMode,
    clearOfflineDownloads,
    setAutoCacheStories,
    resolveKey,
    setCredits,
    refreshUser,
    refreshFromServer,
    syncNow,
  ]);

  if (bootError) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-base-100 p-6 text-base-content">
        <div className="max-w-sm text-center">
          <p className="text-sm font-semibold">BornFluent couldn't load its content.</p>
          <p className="mt-2 text-xs text-base-content/60">{bootError}</p>
        </div>
      </div>
    );
  }
  if (!value) {
    return <BootSplash />;
  }
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}

export function useOptionalApp(): AppContextValue | null {
  return useContext(AppContext);
}

export { errorMessage };
