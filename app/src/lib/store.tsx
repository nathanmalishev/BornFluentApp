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
import { api, ApiError, errorMessage, setAuthToken, type SyncState } from './api';
import {
  buildCatalogIndex,
  buildDictionaryIndex,
  loadCachedServerDictionaryEntries,
  loadCatalogJson,
  loadDictionaryJson,
  loadServerDictionaryEntries,
  mergeDictionaryEntries,
  storyKnownWordStats,
  storyWordCount as countStoryWords,
  type CatalogIndex,
  type DictionaryIndex,
} from './catalog';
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
  ackOutboxBatch,
  createEmptyOutbox,
  enqueueCategory,
  enqueueDeletedCategory,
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
  pendingCategoryKeys,
  pendingDeletedCategoryNames,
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
  type SyncConflict,
  type SyncOutbox,
} from './syncQueue';
import { Capacitor, registerPlugin } from '@capacitor/core';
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
  categoryId: number | null;
  referenceSentenceId: number | null;
  updatedAt: string;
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

export interface Category {
  id: number;
  name: string;
  createdAt: string;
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

export interface PersistedState {
  schemaVersion: number;
  sessionToken: string | null;
  user: ApiUser | null;
  serverRevision: number;
  settings: UserSettings;
  wordProgress: Record<string, WordProgress>;
  storyProgress: Record<string, StoryProgress>;
  categories: Category[];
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

function defaultState(): PersistedState {
  return {
    schemaVersion: 2,
    sessionToken: null,
    user: null,
    serverRevision: 0,
    settings: DEFAULT_SETTINGS,
    wordProgress: {},
    storyProgress: {},
    categories: [],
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
  return {
    ...base,
    ...raw,
    serverRevision: typeof raw.serverRevision === 'number' ? raw.serverRevision : 0,
    settings: normalizeSettings(raw.settings || {}),
    wordProgress: raw.wordProgress || {},
    storyProgress: raw.storyProgress || {},
    categories: Array.isArray(raw.categories) ? raw.categories : [],
    listeningMisses: raw.listeningMisses || {},
    customDictionaryEntries: Array.isArray(raw.customDictionaryEntries)
      ? raw.customDictionaryEntries
      : [],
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
    activity: Array.isArray(raw.activity) ? raw.activity : [],
    lastSyncedAt: typeof raw.lastSyncedAt === 'string' ? raw.lastSyncedAt : null,
  };
}

// ---------------------------------------------------------------------------
// SRS adapter — wraps lib/srs.ts (ported from LanguageApp.Vocabulary.SRS).
// ---------------------------------------------------------------------------
import { scheduleReview as srsScheduleReview } from './srs';

function makeWordProgress(
  entryId: number,
  status: WordStatus,
  opts: { now?: Date; categoryId?: number | null; referenceSentenceId?: number | null } = {},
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
    categoryId: opts.categoryId ?? null,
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
const EPOCH_ISO = new Date(0).toISOString();

function serverWordProgressToLocal(
  rows: any[],
  categoryIdMap: Map<number, number | null> = new Map(),
): Record<string, WordProgress> {
  const out: Record<string, WordProgress> = {};
  for (const r of rows || []) {
    const id = r.dictionaryEntryId ?? r.dictionary_entry_id;
    if (!id) continue;
    const rawCategoryId = r.categoryId ?? r.category_id ?? null;
    const categoryId =
      typeof rawCategoryId === 'number' && categoryIdMap.has(rawCategoryId)
        ? categoryIdMap.get(rawCategoryId) ?? null
        : rawCategoryId;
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
      categoryId,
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

function serverCategoriesToLocal(rows: any[]): Category[] {
  const out: Category[] = [];
  for (const r of rows || []) {
    if (!r || typeof r !== 'object') continue;
    if (typeof r.id !== 'number' || typeof r.name !== 'string') continue;
    out.push({
      id: r.id,
      name: r.name,
      createdAt: r.createdAt ?? r.created_at ?? EPOCH_ISO,
    });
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

interface MergeServerOptions {
  adoptSettings?: boolean;
  me?: { user?: ApiUser; settings?: Record<string, unknown> | null } | null;
  onConflicts?: (conflicts: SyncConflict[]) => void;
}

function applyServerSyncToState(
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
    const normalized = normalizeSettings(remoteSettings as any);
    if (!shallowEqualValue(current.settings, normalized)) {
      setField('settings', normalized);
    }
  }

  if (sync) {
    if (typeof sync.revision === 'number' && sync.revision > (current.serverRevision || 0)) {
      setField('serverRevision', sync.revision);
    }
    const remoteCategories = serverCategoriesToLocal(sync.categories || []);
    const categoryIdMap = new Map<number, number | null>();
    if (remoteCategories.length > 0) {
      const pendingCats = pendingCategoryKeys(outbox);
      const pendingDeletedNames = pendingDeletedCategoryNames(outbox);
      const byId = new Map<string, Category>();
      const byName = new Map<string, Category>();
      for (const category of current.categories) {
        byId.set(String(category.id), category);
        const nameKey = category.name.trim().toLowerCase();
        if (!byName.has(nameKey)) byName.set(nameKey, category);
      }
      for (const remote of remoteCategories) {
        const key = String(remote.id);
        const nameKey = remote.name.trim().toLowerCase();
        if (pendingDeletedNames.has(nameKey)) {
          categoryIdMap.set(remote.id, null);
          continue;
        }
        const existingById = byId.get(key);
        if (existingById) {
          categoryIdMap.set(remote.id, existingById.id);
          if (
            !pendingCats.has(key) &&
            (existingById.name !== remote.name || existingById.createdAt !== remote.createdAt)
          ) {
            const merged = { ...existingById, ...remote, id: existingById.id };
            byId.set(key, merged);
            byName.set(merged.name.trim().toLowerCase(), merged);
          }
          continue;
        }
        const existingByName = byName.get(nameKey);
        if (existingByName) {
          // Server canonical category id differs from the local id; keep local.
          categoryIdMap.set(remote.id, existingByName.id);
          continue;
        }
        if (pendingCats.has(key)) continue;
        byId.set(key, remote);
        byName.set(nameKey, remote);
        categoryIdMap.set(remote.id, remote.id);
      }
      const nextCategories = Array.from(byId.values());
      if (!sameArrayContents(current.categories, nextCategories)) {
        setField('categories', nextCategories);
      }
    }
    const remoteWords = serverWordProgressToLocal(sync.wordProgress || [], categoryIdMap);
    const remoteStories = serverStoryProgressToLocal(sync.storyProgress || []);
    const remoteMisses = serverListeningMissesToLocal(sync.listeningMisses || []);
    const conflicts = detectSyncConflicts({
      outbox,
      localSettings: current.settings as unknown as Record<string, unknown>,
      remoteSettings,
      localWordProgress: current.wordProgress,
      remoteWordProgress: remoteWords,
      localCategories: current.categories,
      remoteCategories,
      localListeningMisses: current.listeningMisses,
      remoteListeningMisses: remoteMisses,
    });
    if (conflicts.length > 0) opts.onConflicts?.(conflicts);
    setField(
      'wordProgress',
      mergeByUpdatedAt(current.wordProgress, remoteWords, {
        pendingKeys: new Set([
          ...pendingWordKeys(outbox),
          ...suppressedWordKeys(outbox),
        ]),
      }),
    );
    setField(
      'storyProgress',
      mergeByUpdatedAt(current.storyProgress, remoteStories, {
        pendingKeys: new Set([
          ...pendingStoryKeys(outbox),
          ...suppressedStoryKeys(outbox),
        ]),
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

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------
export interface ImportResult {
  imported: number;
  moved: number;
  createdEntries: number;
  invalid: string[];
  duplicates: string[];
  category: Category | null;
  entryIds: number[];
  importedEntryIds: number[];
}

export interface DueWordRow extends WordProgress {
  entry: DictionaryEntry;
}

export interface AppContextValue {
  booted: boolean;
  bootError: string | null;
  catalog: CatalogIndex;
  dictionary: DictionaryIndex;
  user: ApiUser | null;
  signedIn: boolean;
  settings: UserSettings;
  wordProgress: Record<string, WordProgress>;
  storyProgress: Record<string, StoryProgress>;
  categories: Category[];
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
    opts?: { categoryId?: number | null; referenceSentenceId?: number | null },
  ) => void;
  reviewWord: (entryId: number, rating: Rating, now?: Date) => WordProgress;
  importWords: (
    input: string,
    opts?: {
      categoryId?: number | null;
      categoryName?: string;
      status?: WordStatus;
      fillCategoryFirst?: boolean;
    },
  ) => ImportResult;
  createCategory: (name: string) => Category;
  createCategoryStrict: (name: string) => Category;
  updateCategory: (categoryId: number, name: string) => Category;
  deleteCategory: (categoryId: number) => Category;
  dueWords: (opts?: { category?: 'all' | 'uncategorized' | number; hskLevel?: number | null; limit?: number; now?: Date }) => DueWordRow[];
  dueCount: (opts?: { category?: 'all' | 'uncategorized' | number; hskLevel?: number | null; now?: Date }) => number;
  dueCategoryCounts: (opts?: { hskLevel?: number | null; now?: Date }) => { all: number; uncategorized: number; categories: Record<number, number> };
  dueLevelCounts: (opts?: { category?: 'all' | 'uncategorized' | number; now?: Date }) => { all: number; levels: Record<number, number> };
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
  const [booted, setBooted] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);
  const [state, setState] = useState<PersistedState>(defaultState);
  const [catalog, setCatalog] = useState<CatalogIndex | null>(null);
  const [dictionary, setDictionary] = useState<DictionaryIndex | null>(null);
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
  const outboxRef = useRef<SyncOutbox>(createEmptyOutbox());
  const flushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushInFlightRef = useRef(false);
  const flushOutboxRef = useRef<() => Promise<void>>(async () => {});
  const retryDelayRef = useRef(1000);
  const pullInFlightRef = useRef<Promise<void> | null>(null);
  const unmountedRef = useRef(false);
  const activityDedupeRef = useRef<Map<string, number>>(new Map());
  const [clockTick, setClockTick] = useState(0);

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
    stateRef.current = next;
    setState(next);
    void kvSet(STATE_KEY, next).catch((err) => console.warn('persist failed', err));
  }, []);

  const mutate = useCallback(
    (fn: (s: PersistedState) => PersistedState) => {
      const current = stateRef.current;
      const next = fn(current);
      if (next === current) return current;
      persist(next);
      return next;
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
        const [catalogJson, dictEntries, cachedServerEntries, saved, savedOutbox, , storedActivity] =
          await Promise.all([
            loadCatalogJson(),
            loadDictionaryJson(),
            loadCachedServerDictionaryEntries(),
            kvGet<PersistedState>(STATE_KEY),
            kvGet<SyncOutbox>(OUTBOX_KEY),
            initMediaStore(),
            getAllActivityEvents(),
          ]);
        if (cancelled) return;
        let loaded = loadPersisted(saved);
        if (storedActivity.length > 0) {
          loaded = { ...loaded, activity: storedActivity };
        } else if (loaded.activity.length > 0) {
          // Migrate legacy persisted events into the dedicated activity store.
          for (const event of loaded.activity) {
            await addActivityEvent(event);
          }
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
        const catIdx = buildCatalogIndex(catalogJson);
        const customDictEntries = loaded.customDictionaryEntries || [];
        const bundledWithServer = mergeDictionaryEntries(dictEntries, cachedServerEntries);
        const knownDictIds = new Set(bundledWithServer.map((entry) => entry.id));
        const allDictEntries = [
          ...bundledWithServer,
          ...customDictEntries.filter((entry) => !knownDictIds.has(entry.id)),
        ];
        const dictIdx = buildDictionaryIndex(allDictEntries);
        catalogRef.current = catIdx;
        dictionaryRef.current = dictIdx;
        setCatalog(catIdx);
        setDictionary(dictIdx);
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
        stateRef.current = loaded;
        setState(loaded);
        const restoredOutbox = normalizeOutbox(savedOutbox);
        outboxRef.current =
          loaded.user && typeof loaded.user.id === 'number'
            ? prepareOutbox(restoredOutbox, loaded.user.id)
            : restoredOutbox;
        patchSyncStatus({
          status: onlineRef.current === false ? 'offline' : 'idle',
          pendingCount: pendingOutboxCount(outboxRef.current),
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
          const serverEntries = await loadServerDictionaryEntries();
          if (cancelled || !serverEntries || serverEntries.length === 0) return;
          const current = dictionaryRef.current;
          if (!current) return;
          const merged = mergeDictionaryEntries(current.entries, serverEntries);
          if (merged === current.entries) return;
          const nextIndex = buildDictionaryIndex(merged);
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
            if (hasPendingOutbox(outboxRef.current)) {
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

  // Online/offline listeners + media refresh when coming online
  useEffect(() => {
    const onOnline = () => {
      onlineRef.current = true;
      setOnline(true);
      const s = stateRef.current;
      if (s.sessionToken && s.user) {
        patchSyncStatus({
          status: hasPendingOutbox(outboxRef.current) ? 'syncing' : 'idle',
          lastError: null,
          pendingCount: pendingOutboxCount(outboxRef.current),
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
        pendingCount: pendingOutboxCount(outboxRef.current),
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
    (next: SyncOutbox) => {
      outboxRef.current = next;
      void kvSet(OUTBOX_KEY, next).catch((err) => console.warn('outbox persist failed', err));
      patchSyncStatus({ pendingCount: pendingOutboxCount(next) });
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

  const flushOutbox = useCallback(async () => {
    if (flushInFlightRef.current) return;
    if (unmountedRef.current) return;
    const outbox = outboxRef.current;
    const batch = takeOutboxBatch(outbox);
    if (!batch) {
      patchSyncStatus({ pendingCount: pendingOutboxCount(outboxRef.current) });
      return;
    }
    const s = stateRef.current;
    if (!s.sessionToken || !s.user) return;
    if (
      !onlineRef.current ||
      (typeof navigator !== 'undefined' && navigator.onLine === false)
    ) {
      patchSyncStatus({
        status: 'offline',
        pendingCount: pendingOutboxCount(outboxRef.current),
      });
      return;
    }

    flushInFlightRef.current = true;
    patchSyncStatus({
      status: 'syncing',
      lastError: null,
      pendingCount: pendingOutboxCount(outboxRef.current),
    });
    try {
      const res = await api.postSync({
        baseRevision: s.serverRevision ?? 0,
        ...batch.payload,
      });
      if (unmountedRef.current) return;
      if (stateRef.current.sessionToken !== s.sessionToken || stateRef.current.user?.id !== s.user?.id) {
        // Signed out / switched account while the push was in flight.
        return;
      }
      const acked = ackOutboxBatch(outboxRef.current, batch);
      persistOutbox(acked);
      retryDelayRef.current = 1000;

      const nowIso = new Date().toISOString();
      const conflicts: SyncConflict[] = [];
      const revision = typeof res?.revision === 'number' ? res.revision : null;
      const serverState = res?.serverState;
      if (revision != null || serverState) {
        let nextState: PersistedState | null = null;
        mutate((current) => {
          let next = serverState
            ? applyServerSyncToState(
                current,
                {
                  ...serverState,
                  revision: revision ?? current.serverRevision ?? 0,
                } as SyncState,
                outboxRef.current,
                { onConflicts: (found) => conflicts.push(...found) },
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
        if (nextState && serverState) applyTheme((nextState as PersistedState).settings.theme);
      } else {
        mutate((current) => ({ ...current, lastSyncedAt: nowIso }));
      }
      if (conflicts.length > 0) reportSyncConflicts(conflicts);

      const pending = hasPendingOutbox(outboxRef.current);
      patchSyncStatus({
        status: pending ? 'syncing' : 'synced',
        pendingCount: pendingOutboxCount(outboxRef.current),
        lastSyncedAt: nowIso,
        lastError: null,
      });
      if (pending) scheduleFlush(50);
    } catch (err) {
      const pending = pendingOutboxCount(outboxRef.current);
      const message = errorMessage(err) || 'Could not sync';
      const status = err instanceof ApiError ? err.status : 0;
      const retryable =
        !(err instanceof ApiError) || status === 0 || status === 408 || status === 429 || status >= 500;
      if (!retryable) {
        // 4xx validation/unauthorized: keep pending changes, surface error,
        // and wait for a later natural sync trigger instead of retrying forever.
        patchSyncStatus({ status: 'error', lastError: message, pendingCount: pending });
        return;
      }
      const delay = retryDelayRef.current;
      retryDelayRef.current = Math.min(delay * 2, 30_000);
      patchSyncStatus({ status: 'error', lastError: message, pendingCount: pending });
      scheduleFlush(delay);
    } finally {
      flushInFlightRef.current = false;
    }
  }, [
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
      const next = queue(outboxRef.current, s.user.id ?? null);
      persistOutbox(next);
      scheduleFlush(0);
    },
    [persistOutbox, scheduleFlush],
  );

  const hydrateFromServer = useCallback(
    async (opts: { adoptSettings?: boolean } = {}) => {
      try {
        const [me, sync] = await Promise.all([
          api.me().catch(() => null),
          api.getSync().catch(() => null),
        ]);
        if (!me && !sync) return;
        const nowMs = Date.now();
        const nowIso = new Date(nowMs).toISOString();
        const conflicts: SyncConflict[] = [];
        const prevState = stateRef.current;
        const nextState = mutate((s) => {
          const sameUser = s.user && me?.user && s.user.id === me.user.id;
          const merged = applyServerSyncToState(s, sync, outboxRef.current, {
            adoptSettings: opts.adoptSettings || !sameUser,
            me,
            onConflicts: (found) => conflicts.push(...found),
          });
          const lastMs = s.lastSyncedAt ? Date.parse(s.lastSyncedAt) : NaN;
          const stale = !Number.isFinite(lastMs) || nowMs - lastMs >= 60_000;
          if (merged === s && !stale) return s;
          return { ...merged, lastSyncedAt: nowIso };
        });
        if (nextState.settings.theme !== prevState.settings.theme) {
          applyTheme(nextState.settings.theme);
        }
        if (conflicts.length > 0) reportSyncConflicts(conflicts);
        const pending = hasPendingOutbox(outboxRef.current);
        const current = syncStatusRef.current;
        const syncedAt = nextState.lastSyncedAt ?? nowIso;
        if (current.status !== 'error') {
          patchSyncStatus({
            status: pending ? 'syncing' : 'synced',
            pendingCount: pendingOutboxCount(outboxRef.current),
            lastSyncedAt: syncedAt,
            lastError: null,
          });
        } else {
          patchSyncStatus({
            pendingCount: pendingOutboxCount(outboxRef.current),
            lastSyncedAt: syncedAt,
          });
        }
      } catch {
        /* offline — ignore */
      }
    },
    [applyTheme, mutate, patchSyncStatus, reportSyncConflicts],
  );

  /** Background pull: fetch the latest server state and merge it locally. */
  const refreshFromServer = useCallback(async () => {
    const s = stateRef.current;
    if (!s.sessionToken || !s.user) return;
    if (!onlineRef.current) return;
    if (pullInFlightRef.current) return pullInFlightRef.current;
    const run = (async () => {
      try {
        const [me, sync] = await Promise.all([
          api.me().catch(() => null),
          api.getSync().catch(() => null),
        ]);
        if (!me && !sync) return;
        if (unmountedRef.current) return;
        const nowMs = Date.now();
        const nowIso = new Date(nowMs).toISOString();
        const conflicts: SyncConflict[] = [];
        const prevState = stateRef.current;
        const nextState = mutate((current) => {
          const merged = applyServerSyncToState(current, sync, outboxRef.current, {
            me,
            onConflicts: (found) => conflicts.push(...found),
          });
          const lastMs = current.lastSyncedAt ? Date.parse(current.lastSyncedAt) : NaN;
          const stale = !Number.isFinite(lastMs) || nowMs - lastMs >= 60_000;
          if (merged === current && !stale) return current;
          return { ...merged, lastSyncedAt: nowIso };
        });
        if (nextState.settings.theme !== prevState.settings.theme) {
          applyTheme(nextState.settings.theme);
        }
        if (conflicts.length > 0) reportSyncConflicts(conflicts);
        const pending = hasPendingOutbox(outboxRef.current);
        const currentStatus = syncStatusRef.current;
        const syncedAt = nextState.lastSyncedAt ?? nowIso;
        if (currentStatus.status !== 'error') {
          patchSyncStatus({
            status: !onlineRef.current
              ? 'offline'
              : pending
                ? 'syncing'
                : 'synced',
            pendingCount: pendingOutboxCount(outboxRef.current),
            lastSyncedAt: syncedAt,
            lastError: null,
          });
        } else {
          patchSyncStatus({
            pendingCount: pendingOutboxCount(outboxRef.current),
            lastSyncedAt: syncedAt,
          });
        }
      } catch {
        /* offline — keep local state */
      }
    })();
    pullInFlightRef.current = run;
    try {
      await run;
    } finally {
      if (pullInFlightRef.current === run) pullInFlightRef.current = null;
    }
  }, [applyTheme, mutate, patchSyncStatus, reportSyncConflicts]);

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
      if (choice === 'mine') {
        const remoteMs = Date.parse(conflict.remoteUpdatedAt ?? '') || 0;
        const stamp = new Date(Math.max(Date.now(), remoteMs + 1)).toISOString();
        let local = conflict.local;
        if (conflict.recordType === 'wordProgress') {
          local = { ...local, updatedAt: stamp };
          mutate((current) => ({
            ...current,
            wordProgress: { ...current.wordProgress, [conflict.key]: local },
          }));
        } else if (conflict.recordType === 'listeningMiss') {
          local = { ...local, lastMissedAt: stamp };
          mutate((current) => ({
            ...current,
            listeningMisses: { ...current.listeningMisses, [conflict.key]: local },
          }));
        }
        let nextOutbox = outboxRef.current;
        switch (conflict.recordType) {
          case 'settings':
            nextOutbox = enqueueSettings(nextOutbox, userId, local);
            break;
          case 'wordProgress':
            nextOutbox = enqueueWordProgress(nextOutbox, userId, local);
            break;
          case 'category':
            nextOutbox = enqueueCategory(nextOutbox, userId, local);
            break;
          case 'listeningMiss':
            nextOutbox = enqueueListeningMiss(nextOutbox, userId, local);
            break;
        }
        persistOutbox(nextOutbox);
        scheduleFlush(0);
        return;
      }
      const nextOutbox = removeOutboxRecord(
        outboxRef.current,
        conflict.recordType,
        conflict.key,
      );
      persistOutbox(nextOutbox);
      mutate((current) => {
        switch (conflict.recordType) {
          case 'settings':
            return { ...current, settings: normalizeSettings(conflict.remote) };
          case 'wordProgress':
            return {
              ...current,
              wordProgress: {
                ...current.wordProgress,
                [conflict.key]: conflict.remote,
              },
            };
          case 'category': {
            const exists = current.categories.some(
              (category) => String(category.id) === conflict.key,
            );
            return {
              ...current,
              categories: exists
                ? current.categories.map((category) =>
                    String(category.id) === conflict.key
                      ? { ...category, ...conflict.remote }
                      : category,
                  )
                : [...current.categories, conflict.remote],
            };
          }
          case 'listeningMiss':
            return {
              ...current,
              listeningMisses: {
                ...current.listeningMisses,
                [conflict.key]: conflict.remote,
              },
            };
          default:
            return current;
        }
      });
      if (conflict.recordType === 'settings') {
        applyTheme(normalizeSettings(conflict.remote).theme);
      }
      if (hasPendingOutbox(outboxRef.current)) scheduleFlush(0);
    },
    [applyTheme, mutate, persistOutbox, scheduleFlush, syncConflicts],
  );

  // Flush queued edits / pull updates whenever we become online or sign in.
  // All of this runs in the background.
  useEffect(() => {
    if (!booted) return;
    if (!state.sessionToken || !state.user) return;
    if (!online) return;
    if (hasPendingOutbox(outboxRef.current)) scheduleFlush(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [booted, online, state.sessionToken, state.user?.id, scheduleFlush]);

  // Reflect actual network loss in the visible sync status.
  useEffect(() => {
    if (!booted) return;
    if (!state.sessionToken || !state.user) return;
    if (!online) {
      patchSyncStatus({
        status: 'offline',
        pendingCount: pendingOutboxCount(outboxRef.current),
      });
    } else if (syncStatusRef.current.status === 'offline') {
      patchSyncStatus({
        status: hasPendingOutbox(outboxRef.current) ? 'syncing' : 'idle',
      });
    }
  }, [booted, online, state.sessionToken, state.user?.id, patchSyncStatus]);

  // Refresh in the background when the app returns to the foreground.
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      if (hasPendingOutbox(outboxRef.current)) scheduleFlush(0);
      const s = stateRef.current;
      if (s.retention.reminderEnabled) {
        void rescheduleReminderIfNeeded(s.retention);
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
      if (hasPendingOutbox(outboxRef.current)) scheduleFlush(0);
      const s = stateRef.current;
      if (s.retention.reminderEnabled) {
        void rescheduleReminderIfNeeded(s.retention);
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
    void rescheduleReminderIfNeeded(state.retention);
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
      persistOutbox(prepareOutbox(outboxRef.current, res.user.id ?? null));
      setSyncConflicts([]);
      resolvedConflictSignaturesRef.current.clear();
      patchSyncStatus({
        status: hasPendingOutbox(outboxRef.current) ? 'syncing' : 'idle',
        pendingCount: pendingOutboxCount(outboxRef.current),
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
      persistOutbox(prepareOutbox(outboxRef.current, res.user.id ?? null));
      setSyncConflicts([]);
      resolvedConflictSignaturesRef.current.clear();
      patchSyncStatus({
        status: hasPendingOutbox(outboxRef.current) ? 'syncing' : 'idle',
        pendingCount: pendingOutboxCount(outboxRef.current),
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
    persistOutbox(createEmptyOutbox());
    void clearActivity();
    setSyncConflicts([]);
    resolvedConflictSignaturesRef.current.clear();
    patchSyncStatus({
      status: 'idle',
      pendingCount: 0,
      lastSyncedAt: null,
      lastError: null,
    });
    const fresh = defaultState();
    fresh.offline = stateRef.current.offline;
    fresh.customDictionaryEntries = stateRef.current.customDictionaryEntries;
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
    persistOutbox(createEmptyOutbox());
    await Promise.all([clearActivity(), clearPacks(), cancelDailyReminder()]);
    setSyncConflicts([]);
    resolvedConflictSignaturesRef.current.clear();
    patchSyncStatus({
      status: 'idle',
      pendingCount: 0,
      lastSyncedAt: null,
      lastError: null,
    });
    const fresh = defaultState();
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
    return {
      settings: s.settings,
      wordProgress: s.wordProgress,
      storyProgress: s.storyProgress,
      categories: s.categories,
      customDictionaryEntries: s.customDictionaryEntries,
      listeningMisses: s.listeningMisses,
      retention: s.retention,
    };
  }, []);

  /**
   * Applies a validated backup snapshot locally and keeps the sync outbox
   * safe: replace clears pending backup-managed records before enqueueing the
   * restored state; merge enqueues only records that actually changed.
   */
  const applyBackupImport = useCallback(
    (incoming: BackupSnapshot, mode: BackupMode): BackupApplySummary => {
      const prevState = stateRef.current;
      const prevCustomIds = new Set(
        prevState.customDictionaryEntries.map((entry) => entry.id),
      );
      const baseEntries = (dictionaryRef.current?.entries ?? []).filter(
        (entry) => !prevCustomIds.has(entry.id),
      );
      const reservedIds = new Set(baseEntries.map((entry) => entry.id));
      const collisions = findCustomEntryIdCollisions(
        incoming.customDictionaryEntries,
        reservedIds,
      );
      const sanitizedIncoming =
        collisions.length > 0
          ? {
              ...incoming,
              customDictionaryEntries: incoming.customDictionaryEntries.filter(
                (entry) => !reservedIds.has(entry.id),
              ),
            }
          : incoming;
      let result: ReturnType<typeof applyBackup> | null = null;
      const next = mutate((s) => {
        result = applyBackup(
          {
            settings: s.settings,
            wordProgress: s.wordProgress,
            storyProgress: s.storyProgress,
            categories: s.categories,
            customDictionaryEntries: s.customDictionaryEntries,
            listeningMisses: s.listeningMisses,
            retention: s.retention,
          },
          sanitizedIncoming,
          mode,
        );
        return {
          ...s,
          settings: result.snapshot.settings,
          wordProgress: result.snapshot.wordProgress,
          storyProgress: result.snapshot.storyProgress,
          categories: result.snapshot.categories,
          customDictionaryEntries: result.snapshot.customDictionaryEntries,
          listeningMisses: result.snapshot.listeningMisses,
          retention: result.snapshot.retention,
        };
      });
      if (!result) return {
        wordProgress: { added: 0, updated: 0, skipped: 0, removed: 0 },
        storyProgress: { added: 0, updated: 0, skipped: 0, removed: 0 },
        categories: { added: 0, updated: 0, skipped: 0, removed: 0 },
        customDictionaryEntries: { added: 0, updated: 0, skipped: 0, removed: 0 },
        listeningMisses: { added: 0, updated: 0, skipped: 0, removed: 0 },
        settingsChanged: false,
        retentionChanged: false,
      };
      const applied = result as ReturnType<typeof applyBackup>;
      if (collisions.length > 0) {
        applied.summary.customDictionaryEntries.skipped += collisions.length;
      }
      if (next.settings.theme !== prevState.settings.theme) {
        applyTheme(next.settings.theme);
      }
      if (
        JSON.stringify(prevState.customDictionaryEntries) !==
        JSON.stringify(next.customDictionaryEntries)
      ) {
        const nextCustomIds = new Set(next.customDictionaryEntries.map((entry) => entry.id));
        const nextIndex = buildDictionaryIndex([
          ...baseEntries.filter((entry) => !nextCustomIds.has(entry.id)),
          ...next.customDictionaryEntries,
        ]);
        dictionaryRef.current = nextIndex;
        setDictionary(nextIndex);
      }

      if (next.sessionToken && next.user) {
        const userId = next.user.id ?? null;
        const outboxUserId = userId;
        let nextOutbox = outboxRef.current;
        if (mode === 'replace') {
          // Keep unresolved remote-tombstone/deletion state so an earlier
          // replace's removals are not forgotten before they reach the server.
          // Incoming records cancel matching entries as they are enqueued.
          nextOutbox = {
            ...nextOutbox,
            settings: null,
            wordProgress: {},
            categories: {},
            deletedCategories: { ...nextOutbox.deletedCategories },
            storyProgress: {},
            listeningMisses: {},
            deletedListeningMisses: { ...nextOutbox.deletedListeningMisses },
            suppressedWordProgress: { ...nextOutbox.suppressedWordProgress },
            suppressedStoryProgress: { ...nextOutbox.suppressedStoryProgress },
          };
          nextOutbox = enqueueSettings(
            nextOutbox,
            outboxUserId,
            next.settings as unknown as Record<string, unknown>,
          );
          for (const key of applied.removed.wordProgress) {
            const id =
              prevState.wordProgress[key]?.dictionaryEntryId ?? Number(key);
            if (Number.isInteger(id)) {
              nextOutbox = enqueueDeletedWordProgress(nextOutbox, outboxUserId, id);
            }
          }
          for (const key of applied.removed.storyProgress) {
            const id = prevState.storyProgress[key]?.storyId ?? Number(key);
            if (Number.isInteger(id)) {
              nextOutbox = enqueueDeletedStoryProgress(nextOutbox, outboxUserId, id);
            }
          }
          for (const categoryId of applied.removed.categories) {
            const category = prevState.categories.find(
              (item) => item.id === categoryId,
            );
            if (category) {
              nextOutbox = enqueueDeletedCategory(nextOutbox, outboxUserId, category);
            }
          }
          for (const key of applied.removed.listeningMisses) {
            const id =
              prevState.listeningMisses[key]?.sentenceId ?? Number(key);
            if (Number.isInteger(id)) {
              nextOutbox = enqueueDeletedListeningMiss(nextOutbox, outboxUserId, id);
            }
          }
        } else if (applied.summary.settingsChanged) {
          nextOutbox = enqueueSettings(
            nextOutbox,
            outboxUserId,
            next.settings as unknown as Record<string, unknown>,
          );
        }
        const wordKeys =
          mode === 'replace' ? Object.keys(next.wordProgress) : applied.changed.wordProgress;
        for (const key of wordKeys) {
          const row = next.wordProgress[key];
          if (row) nextOutbox = enqueueWordProgress(nextOutbox, outboxUserId, row);
        }
        const storyKeys =
          mode === 'replace'
            ? Object.keys(next.storyProgress)
            : applied.changed.storyProgress;
        for (const key of storyKeys) {
          const row = next.storyProgress[key];
          if (row) nextOutbox = enqueueStoryProgress(nextOutbox, outboxUserId, row);
        }
        const missKeys =
          mode === 'replace'
            ? Object.keys(next.listeningMisses)
            : applied.changed.listeningMisses;
        for (const key of missKeys) {
          const row = next.listeningMisses[key];
          if (row) nextOutbox = enqueueListeningMiss(nextOutbox, outboxUserId, row);
        }
        const categoryIds =
          mode === 'replace'
            ? next.categories.map((category) => category.id)
            : applied.changed.categories;
        for (const categoryId of categoryIds) {
          const category = next.categories.find((item) => item.id === categoryId);
          if (category) nextOutbox = enqueueCategory(nextOutbox, outboxUserId, category);
        }
        persistOutbox(nextOutbox);
        if (hasPendingOutbox(nextOutbox)) scheduleFlush(0);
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
      const event = makeActivityEvent(input, now);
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
      opts: { categoryId?: number | null; referenceSentenceId?: number | null } = {},
    ) => {
      const now = new Date();
      let updated: WordProgress | null = null;
      mutate((s) => {
        const existing = s.wordProgress[String(entryId)];
        const base = existing
          ? { ...existing }
          : makeWordProgress(entryId, status, {
              now,
              categoryId: opts.categoryId ?? null,
              referenceSentenceId: opts.referenceSentenceId ?? null,
            });
        if (existing) {
          base.status = status;
          base.knownStreak = 0;
          if ((status === 'learning' || status === 'needs_practice') && (!base.dueAt || new Date(base.dueAt).getTime() > now.getTime())) {
            base.dueAt = now.toISOString();
          }
          if (status === 'new' || status === 'saved') base.dueAt = null;
          if (opts.categoryId !== undefined) base.categoryId = opts.categoryId;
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

  const createCategory = useCallback(
    (name: string) => {
      const trimmedName = name.trim();
      if (trimmedName.length < 1 || trimmedName.length > 40) {
        throw new Error('invalid_category');
      }
      let created: Category | null = null;
      let isNew = false;
      mutate((s) => {
        const trimmed = trimmedName;
        const existing = s.categories.find((c) => c.name.toLowerCase() === trimmed.toLowerCase());
        if (existing) {
          created = existing;
          return s;
        }
        const nextId = s.categories.reduce((m, c) => Math.max(m, c.id), 0) + 1;
        created = { id: nextId, name: trimmed, createdAt: new Date().toISOString() };
        isNew = true;
        return { ...s, categories: [...s.categories, created] };
      });
      if (isNew && created) {
        const changed = created as Category;
        enqueueSync((outbox, userId) => enqueueCategory(outbox, userId, changed));
      }
      return created as unknown as Category;
    },
    [enqueueSync, mutate],
  );

  const createCategoryStrict = useCallback(
    (name: string): Category => {
      const trimmed = name.trim();
      if (trimmed.length < 1) throw new Error('blank');
      if (trimmed.length > 40) throw new Error('too_long');
      const duplicate = stateRef.current.categories.some(
        (category) => category.name.trim().toLowerCase() === trimmed.toLowerCase(),
      );
      if (duplicate) throw new Error('duplicate');
      return createCategory(trimmed);
    },
    [createCategory],
  );

  const updateCategory = useCallback(
    (categoryId: number, name: string): Category => {
      const trimmed = name.trim();
      if (trimmed.length < 1) throw new Error('blank');
      if (trimmed.length > 40) throw new Error('too_long');
      let updated: Category | null = null;
      mutate((s) => {
        const target = s.categories.find((category) => category.id === categoryId);
        if (!target) return s;
        const duplicate = s.categories.some(
          (category) =>
            category.id !== categoryId &&
            category.name.trim().toLowerCase() === trimmed.toLowerCase(),
        );
        if (duplicate) throw new Error('duplicate');
        updated = { ...target, name: trimmed };
        return {
          ...s,
          categories: s.categories.map((category) =>
            category.id === categoryId ? (updated as Category) : category,
          ),
        };
      });
      if (!updated) throw new Error('not_found');
      const changed = updated as Category;
      enqueueSync((outbox, userId) => enqueueCategory(outbox, userId, changed));
      return changed;
    },
    [enqueueSync, mutate],
  );

  const deleteCategory = useCallback(
    (categoryId: number): Category => {
      let removed: Category | null = null;
      const changedProgress: WordProgress[] = [];
      const nowIso = new Date().toISOString();
      mutate((s) => {
        const target = s.categories.find((category) => category.id === categoryId);
        if (!target) return s;
        removed = target;
        const wp = { ...s.wordProgress };
        for (const [key, progress] of Object.entries(wp)) {
          if (progress.categoryId === categoryId) {
            const next = { ...progress, categoryId: null, updatedAt: nowIso };
            wp[key] = next;
            changedProgress.push(next);
          }
        }
        return {
          ...s,
          categories: s.categories.filter((category) => category.id !== categoryId),
          wordProgress: wp,
        };
      });
      if (!removed) throw new Error('not_found');
      const deleted = removed as Category;
      enqueueSync((outbox, userId) => enqueueDeletedCategory(outbox, userId, deleted));
      for (const changed of changedProgress) {
        enqueueSync((outbox, userId) => enqueueWordProgress(outbox, userId, changed));
      }
      return deleted;
    },
    [enqueueSync, mutate],
  );

  const importWords = useCallback(
    (
      input: string,
      opts: {
        categoryId?: number | null;
        categoryName?: string;
        status?: WordStatus;
        fillCategoryFirst?: boolean;
      } = {},
    ): ImportResult => {
      const status = opts.status || 'learning';
      if (!isValidImportStatus(status)) {
        throw new Error('invalid_status');
      }
      const fillCategoryFirst = opts.fillCategoryFirst === true;
      const tokens = parseImportTokens(input);
      if (tokens.length === 0) {
        throw new Error('empty');
      }
      if (tokens.length > 500) {
        throw new Error('too_many');
      }

      // Category precedence matches the reference: a trimmed new-category name
      // wins over an existing category selection.
      let category: Category | null = null;
      const categoryName = (opts.categoryName || '').trim();
      if (categoryName !== '') {
        category = createCategory(categoryName);
      } else if (opts.categoryId !== null && opts.categoryId !== undefined) {
        const categoryId = Number(opts.categoryId);
        category =
          Number.isInteger(categoryId)
            ? stateRef.current.categories.find((item) => item.id === categoryId) || null
            : null;
        if (!category) throw new Error('invalid_category');
      }

      const invalid: string[] = [];
      const duplicates: string[] = [];
      const entryIds: number[] = [];
      const importedEntryIds: number[] = [];
      const changedProgress: WordProgress[] = [];
      let addedEntries: DictionaryEntry[] = [];
      let imported = 0;
      let moved = 0;
      let createdEntries = 0;
      const now = new Date();
      const nowIso = now.toISOString();

      mutate((s) => {
        const dict = dictionaryRef.current;
        const wp = { ...s.wordProgress };
        const customEntries = [...(s.customDictionaryEntries || [])];
        let nextId = nextCustomEntryId(customEntries, Object.keys(wp));

        for (const token of tokens) {
          if (!isValidImportToken(token)) {
            invalid.push(token);
            continue;
          }
          // Match exact simplified form only (never compounds/substrings).
          let entry: DictionaryEntry | null =
            dict?.bySimplified.get(token)?.[0] ||
            customEntries.find((item) => item.simplified === token) ||
            null;
          if (!entry) {
            entry = makeCustomDictionaryEntry(token, nextId);
            nextId += 1;
            customEntries.push(entry);
            addedEntries.push(entry);
            createdEntries += 1;
          }

          const existing = wp[String(entry.id)];
          if (existing && existing.status !== 'new') {
            if (
              fillCategoryFirst &&
              category !== null &&
              existing.categoryId !== category.id
            ) {
              const movedProgress: WordProgress = {
                ...existing,
                categoryId: category.id,
                updatedAt: nowIso,
              };
              wp[String(entry.id)] = movedProgress;
              entryIds.push(entry.id);
              changedProgress.push(movedProgress);
              moved += 1;
            } else {
              duplicates.push(token);
            }
            continue;
          }

          let progress: WordProgress;
          if (existing) {
            // Promote an existing "new" row the same way mark_word/3 does.
            progress = { ...existing, status, knownStreak: 0 };
            if (
              (status === 'learning' || status === 'needs_practice') &&
              (!progress.dueAt || new Date(progress.dueAt).getTime() > now.getTime())
            ) {
              progress.dueAt = nowIso;
            }
            if (status === 'new' || status === 'saved') progress.dueAt = null;
            if (category) progress.categoryId = category.id;
            progress.updatedAt = nowIso;
          } else {
            progress = makeWordProgress(entry.id, status, {
              now,
              categoryId: category ? category.id : null,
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

      if (category && changedProgress.length > 0) {
        const syncCategory = category;
        enqueueSync((outbox, userId) => enqueueCategory(outbox, userId, syncCategory));
      }
      for (const changed of changedProgress) {
        enqueueSync((outbox, userId) => enqueueWordProgress(outbox, userId, changed));
      }

      return {
        imported,
        moved,
        createdEntries,
        invalid,
        duplicates,
        category,
        entryIds,
        importedEntryIds,
      };
    },
    [createCategory, enqueueSync, mutate],
  );

  const dueWords = useCallback(
    (opts: { category?: 'all' | 'uncategorized' | number; hskLevel?: number | null; limit?: number; now?: Date } = {}): DueWordRow[] => {
      const dict = dictionaryRef.current;
      if (!dict) return [];
      const nowMs = (opts.now || new Date()).getTime();
      const rows: DueWordRow[] = [];
      for (const p of Object.values(stateRef.current.wordProgress)) {
        if (p.status !== 'learning' && p.status !== 'needs_practice') continue;
        if (!p.dueAt || new Date(p.dueAt).getTime() > nowMs) continue;
        const entry = dict.byId.get(p.dictionaryEntryId);
        if (!entry) continue;
        if (opts.category === 'uncategorized' && p.categoryId != null) continue;
        if (typeof opts.category === 'number' && p.categoryId !== opts.category) continue;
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
    (opts: { category?: 'all' | 'uncategorized' | number; hskLevel?: number | null; now?: Date } = {}) =>
      dueWords(opts).length,
    [dueWords],
  );

  const dueCategoryCounts = useCallback(
    (opts: { hskLevel?: number | null; now?: Date } = {}) => {
      const rows = dueWords({ hskLevel: opts.hskLevel, now: opts.now });
      const categories: Record<number, number> = {};
      let uncategorized = 0;
      for (const r of rows) {
        if (r.categoryId == null) uncategorized += 1;
        else categories[r.categoryId] = (categories[r.categoryId] || 0) + 1;
      }
      return { all: rows.length, uncategorized, categories };
    },
    [dueWords],
  );

  const dueLevelCounts = useCallback(
    (opts: { category?: 'all' | 'uncategorized' | number; now?: Date } = {}) => {
      const rows = dueWords({ category: opts.category, now: opts.now });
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
      attrs: { chapterId?: number | null; sentenceId?: number | null; percentComplete?: number; completedAt?: string | null; lastReadAt?: string },
    ) => {
      const now = new Date().toISOString();
      let result: StoryProgress | null = null;
      mutate((s) => {
        const existing = s.storyProgress[String(storyId)];
        const next: StoryProgress = {
          storyId,
          chapterId: attrs.chapterId !== undefined ? attrs.chapterId : existing?.chapterId ?? null,
          sentenceId: attrs.sentenceId !== undefined ? attrs.sentenceId : existing?.sentenceId ?? null,
          percentComplete: attrs.percentComplete !== undefined ? attrs.percentComplete : existing?.percentComplete ?? 0,
          completedAt: attrs.completedAt !== undefined ? attrs.completedAt : existing?.completedAt ?? null,
          lastReadAt: attrs.lastReadAt || now,
          updatedAt: now,
        };
        result = next;
        return { ...s, storyProgress: { ...s.storyProgress, [String(storyId)]: next } };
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
      entryId != null ? wp[String(entryId)]?.status ?? null : null,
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
  // `clockTick` forces recomputation when the app returns to the foreground
  // or the local calendar day/timezone changes.
  const todayKey = useMemo(() => localDateKey(), [clockTick, activityEvents, state.retention]);
  const activeDays = useMemo(
    () =>
      Array.from(
        new Set(activityEvents.map(eventDayKey).filter((key) => key.length > 0)),
      ).sort(),
    [activityEvents],
  );
  const streak = useMemo(
    () => computeStreak(activeDays, todayKey, { graceDays: state.retention.graceDays }),
    [activeDays, todayKey, state.retention.graceDays],
  );
  const goalProgress = useMemo(
    () => computeGoalProgress(activityEvents, todayKey, state.retention),
    [activityEvents, todayKey, state.retention],
  );
  const last7Analytics = useMemo(
    () => computeActivityAnalytics(activityEvents, { todayKey, rangeDays: 7 }),
    [activityEvents, todayKey],
  );
  const last30Analytics = useMemo(
    () => computeActivityAnalytics(activityEvents, { todayKey, rangeDays: 30 }),
    [activityEvents, todayKey],
  );
  const activitySummary = useMemo(
    () => ({
      todayKey,
      todayEvents: activityEvents.filter((event) => eventDayKey(event) === todayKey),
      activeDays,
      last7: last7Analytics,
      last30: last30Analytics,
    }),
    [todayKey, activityEvents, activeDays, last7Analytics, last30Analytics],
  );

  const value = useMemo<AppContextValue | null>(() => {
    if (!catalog || !dictionary) return null;
    return {
      booted,
      bootError,
      catalog,
      dictionary,
      user: state.user,
      signedIn: !!state.user,
      settings: state.settings,
      wordProgress: state.wordProgress,
      storyProgress: state.storyProgress,
      categories: state.categories,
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
      createCategory,
      createCategoryStrict,
      updateCategory,
      deleteCategory,
      dueWords,
      dueCount,
      dueCategoryCounts,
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
    createCategory,
    createCategoryStrict,
    updateCategory,
    deleteCategory,
    dueWords,
    dueCount,
    dueCategoryCounts,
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
    return (
      <div className="bf-boot" data-boot-splash="true" role="status" aria-label="Loading BornFluent">
        <img src="/images/logo-mark.svg" alt="" width={56} height={56} />
        <span>BornFluent</span>
      </div>
    );
  }
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}

export { errorMessage };
