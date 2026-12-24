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
import { api, ApiError, errorMessage, setAuthToken } from './api';
import {
  buildCatalogIndex,
  buildDictionaryIndex,
  loadCatalogJson,
  loadDictionaryJson,
  storyKnownWordStats,
  storyWordCount as countStoryWords,
  type CatalogIndex,
  type DictionaryIndex,
} from './catalog';
import { kvGet, kvSet } from './db';
import { Capacitor, registerPlugin } from '@capacitor/core';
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
  offline: OfflineState;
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
    schemaVersion: 1,
    sessionToken: null,
    user: null,
    serverRevision: 0,
    settings: DEFAULT_SETTINGS,
    wordProgress: {},
    storyProgress: {},
    categories: [],
    listeningMisses: {},
    offline: {
      offlineMode: false,
      autoCacheStories: true,
      vocabDownload: { ...DEFAULT_VOCAB_PROGRESS },
      offlineLibrary: { ...DEFAULT_OFFLINE_LIBRARY },
    },
  };
}

function loadPersisted(raw: any): PersistedState {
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
    offline: {
      offlineMode: raw.offline?.offlineMode === true,
      autoCacheStories: raw.offline?.autoCacheStories !== false,
      vocabDownload: { ...DEFAULT_VOCAB_PROGRESS, ...(raw.offline?.vocabDownload || {}) },
      offlineLibrary: {
        ...DEFAULT_OFFLINE_LIBRARY,
        ...(raw.offline?.offlineLibrary || {}),
      },
    },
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
// Context
// ---------------------------------------------------------------------------
export interface ImportResult {
  imported: number;
  invalid: string[];
  duplicates: string[];
  category: Category | null;
  entryIds: number[];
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
  listeningMisses: Record<string, ListeningMiss>;
  offline: OfflineState;
  online: boolean;
  mediaVersion: number;
  flashingStories: Record<number, 'caching' | 'error'>;
  flash: FlashMessage[];
  pushFlash: (kind: 'info' | 'error', message: string) => void;
  dismissFlash: (id: number) => void;
  login: (username: string, password: string) => Promise<void>;
  register: (username: string, password: string, passwordConfirmation?: string) => Promise<void>;
  logout: () => Promise<void>;
  updateSettings: (patch: Partial<UserSettings>, opts?: { persist?: boolean }) => void;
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
    opts?: { categoryId?: number | null; categoryName?: string; status?: WordStatus },
  ) => ImportResult;
  createCategory: (name: string) => Category;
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
  const [flash, setFlash] = useState<FlashMessage[]>([]);
  const [mediaVersion, setMediaVersion] = useState(0);
  const [flashingStories, setFlashingStories] = useState<Record<number, 'caching' | 'error'>>({});
  const stateRef = useRef(state);
  stateRef.current = state;
  const catalogRef = useRef<CatalogIndex | null>(null);
  const dictionaryRef = useRef<DictionaryIndex | null>(null);
  const vocabAbortRef = useRef<AbortController | null>(null);
  const resumeOfflineRef = useRef(false);
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flashSeq = useRef(0);
  const bootedRef = useRef(false);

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

  const persist = useCallback((next: PersistedState) => {
    stateRef.current = next;
    setState(next);
    void kvSet(STATE_KEY, next).catch((err) => console.warn('persist failed', err));
  }, []);

  const mutate = useCallback(
    (fn: (s: PersistedState) => PersistedState) => {
      const next = fn(stateRef.current);
      persist(next);
      return next;
    },
    [persist],
  );

  const applyTheme = useCallback((theme: string) => {
    try {
      const fn = (window as any).__setTheme;
      if (typeof fn === 'function') fn(theme);
      else document.documentElement.setAttribute('data-theme', theme === 'system' ? 'dark' : theme);
    } catch {
      /* ignore */
    }
  }, []);

  // -------------------------------------------------------------------------
  // Boot: catalog + dictionary + persisted state + media index
  // -------------------------------------------------------------------------
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [catalogJson, dictEntries, saved] = await Promise.all([
          loadCatalogJson(),
          loadDictionaryJson(),
          kvGet<PersistedState>(STATE_KEY),
          initMediaStore(),
        ]);
        if (cancelled) return;
        const catIdx = buildCatalogIndex(catalogJson);
        const dictIdx = buildDictionaryIndex(dictEntries);
        catalogRef.current = catIdx;
        dictionaryRef.current = dictIdx;
        setCatalog(catIdx);
        setDictionary(dictIdx);
        let loaded = loadPersisted(saved);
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

        // Optional background session validation + sync + screenshot auto-login.
        void (async () => {
          if (loaded.sessionToken && !loaded.offline.offlineMode) {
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
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // -------------------------------------------------------------------------
  // Sync helpers
  // -------------------------------------------------------------------------
  const serverWordProgressToLocal = (rows: any[]): Record<string, WordProgress> => {
    const out: Record<string, WordProgress> = {};
    for (const r of rows || []) {
      const id = r.dictionaryEntryId ?? r.dictionary_entry_id;
      if (!id) continue;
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
        categoryId: r.categoryId ?? r.category_id ?? null,
        referenceSentenceId: r.referenceSentenceId ?? r.reference_sentence_id ?? null,
        updatedAt: r.updatedAt ?? r.updated_at ?? new Date().toISOString(),
      };
    }
    return out;
  };

  const serverStoryProgressToLocal = (rows: any[]): Record<string, StoryProgress> => {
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
        lastReadAt: r.lastReadAt ?? r.last_read_at ?? new Date().toISOString(),
        updatedAt: r.updatedAt ?? r.updated_at ?? new Date().toISOString(),
      };
    }
    return out;
  };

  const hydrateFromServer = useCallback(
    async (opts: { adoptSettings?: boolean } = {}) => {
    try {
      const [me, sync] = await Promise.all([api.me(), api.getSync().catch(() => null)]);
      const nextState = mutate((s) => {
        let next: PersistedState = { ...s, user: me.user };
        // Local-first: only adopt server settings on a fresh login (or a
        // different user); background refresh keeps the local settings.
        const sameUser = s.user && s.user.id === me.user.id;
        if (me.settings && (opts.adoptSettings || !sameUser)) {
          next.settings = normalizeSettings(me.settings as any);
        }
        if (sync) {
          next.serverRevision =
            typeof sync.revision === 'number' ? sync.revision : next.serverRevision;
          const remoteWords = serverWordProgressToLocal(sync.wordProgress);
          next.wordProgress = { ...remoteWords, ...next.wordProgress };
          const remoteStories = serverStoryProgressToLocal(sync.storyProgress);
          next.storyProgress = { ...remoteStories, ...next.storyProgress };
          if (Array.isArray(sync.categories) && next.categories.length === 0) {
            next.categories = sync.categories.map((c: any) => ({
              id: c.id,
              name: c.name,
              createdAt: c.createdAt || new Date().toISOString(),
            }));
          }
          for (const m of sync.listeningMisses || []) {
            const sid = m.sentenceId ?? m.sentence_id;
            if (sid && !next.listeningMisses[String(sid)]) {
              next.listeningMisses[String(sid)] = {
                sentenceId: sid,
                missCount: m.missCount ?? m.miss_count ?? 1,
                lastScore: m.lastScore ?? m.last_score ?? 0,
                lastMissedAt: m.lastMissedAt ?? m.last_missed_at ?? new Date().toISOString(),
              };
            }
          }
        }
        return next;
      });
      applyTheme(nextState.settings.theme);
    } catch {
      /* offline — ignore */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    },
    [applyTheme, mutate],
  );

  const buildSyncPayload = (s: PersistedState) => ({
    baseRevision: s.serverRevision ?? 0,
    settings: s.settings,
    wordProgress: Object.values(s.wordProgress).map((p) => ({
      dictionaryEntryId: p.dictionaryEntryId,
      status: p.status,
      dueAt: p.dueAt,
      intervalDays: p.intervalDays,
      easeFactor: p.easeFactor,
      reps: p.reps,
      lapses: p.lapses,
      knownStreak: p.knownStreak,
      lastReviewedAt: p.lastReviewedAt,
      categoryId: p.categoryId,
      referenceSentenceId: p.referenceSentenceId,
      updatedAt: p.updatedAt,
    })),
    categories: s.categories,
    storyProgress: Object.values(s.storyProgress).map((p) => ({
      storyId: p.storyId,
      chapterId: p.chapterId,
      sentenceId: p.sentenceId,
      percentComplete: p.percentComplete,
      completedAt: p.completedAt,
      lastReadAt: p.lastReadAt,
      updatedAt: p.updatedAt,
    })),
    listeningMisses: Object.values(s.listeningMisses),
  });

  const scheduleSyncPush = useCallback(() => {
    if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
    syncTimerRef.current = setTimeout(() => {
      syncTimerRef.current = null;
      const s = stateRef.current;
      if (!s.sessionToken || !s.user) return;
      if (s.offline.offlineMode) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      void api
        .postSync(buildSyncPayload(s))
        .then((res) => {
          if (typeof res?.revision === 'number') {
            mutate((current) => ({
              ...current,
              serverRevision: Math.max(current.serverRevision || 0, res.revision),
            }));
          }
        })
        .catch(() => undefined);
    }, 600);
  }, [mutate]);

  const syncNow = useCallback(async () => {
    const s = stateRef.current;
    if (!s.sessionToken || !s.user) return;
    const res = await api.postSync(buildSyncPayload(s));
    if (typeof res?.revision === 'number') {
      mutate((current) => ({
        ...current,
        serverRevision: Math.max(current.serverRevision || 0, res.revision),
      }));
    }
  }, [mutate]);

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
      mutate((s) => ({ ...s, sessionToken: res.token, user: res.user }));
      await hydrateFromServer({ adoptSettings: true });
    },
    [hydrateFromServer, mutate],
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
      mutate((s) => ({ ...s, sessionToken: res.token, user: res.user }));
      await hydrateFromServer({ adoptSettings: true });
    },
    [hydrateFromServer, mutate],
  );

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      /* ignore */
    }
    setAuthToken(null);
    const fresh = defaultState();
    fresh.offline = stateRef.current.offline;
    persist(fresh);
    applyTheme(fresh.settings.theme);
  }, [applyTheme, persist]);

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
      if (opts.persist !== false) scheduleSyncPush();
    },
    [applyTheme, mutate, scheduleSyncPush],
  );

  const applyThemeChoice = useCallback(
    (theme: string) => {
      applyTheme(theme);
    },
    [applyTheme],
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
        return { ...s, wordProgress: { ...s.wordProgress, [String(entryId)]: base } };
      });
      scheduleSyncPush();
    },
    [mutate, scheduleSyncPush],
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
      scheduleSyncPush();
      return updated as unknown as WordProgress;
    },
    [mutate, scheduleSyncPush],
  );

  const createCategory = useCallback(
    (name: string) => {
      let created: Category | null = null;
      mutate((s) => {
        const trimmed = name.trim();
        const existing = s.categories.find((c) => c.name.toLowerCase() === trimmed.toLowerCase());
        if (existing) {
          created = existing;
          return s;
        }
        const nextId = s.categories.reduce((m, c) => Math.max(m, c.id), 0) + 1;
        created = { id: nextId, name: trimmed, createdAt: new Date().toISOString() };
        return { ...s, categories: [...s.categories, created] };
      });
      scheduleSyncPush();
      return created as unknown as Category;
    },
    [mutate, scheduleSyncPush],
  );

  const importWords = useCallback(
    (
      input: string,
      opts: { categoryId?: number | null; categoryName?: string; status?: WordStatus } = {},
    ): ImportResult => {
      const dict = dictionaryRef.current;
      const status = opts.status || 'learning';
      const tokens = Array.from(
        new Set(
          input
            .split(/[,，、\r\n]+/u)
            .map((t) => t.trim())
            .filter(Boolean),
        ),
      );
      if (tokens.length > 500) {
        throw new Error('too_many');
      }
      let category: Category | null = null;
      if (opts.categoryId) {
        category = stateRef.current.categories.find((c) => c.id === opts.categoryId) || null;
      } else if (opts.categoryName && opts.categoryName.trim()) {
        category = createCategory(opts.categoryName.trim());
      }
      const invalid: string[] = [];
      const duplicates: string[] = [];
      const entryIds: number[] = [];
      const now = new Date();
      mutate((s) => {
        const wp = { ...s.wordProgress };
        for (const token of tokens) {
          if (!token || token.length > 16 || !dict) {
            invalid.push(token);
            continue;
          }
          const entry = dict.bySimplified.get(token)?.[0] || dict.byKey.get(`${token.split(/\s+/)[0]}\u0000`) || null;
          if (!entry) {
            invalid.push(token);
            continue;
          }
          const existing = wp[String(entry.id)];
          if (existing && existing.status !== 'new') {
            duplicates.push(token);
            continue;
          }
          const base = existing
            ? {
                ...existing,
                status,
                dueAt: status === 'learning' || status === 'needs_practice' ? now.toISOString() : null,
                categoryId: category ? category.id : existing.categoryId,
                updatedAt: now.toISOString(),
              }
            : {
                ...makeWordProgress(entry.id, status, { now, categoryId: category ? category.id : null }),
              };
          wp[String(entry.id)] = base;
          entryIds.push(entry.id);
        }
        return { ...s, wordProgress: wp };
      });
      scheduleSyncPush();
      return { imported: entryIds.length, invalid, duplicates, category, entryIds };
    },
    [createCategory, mutate, scheduleSyncPush],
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
      scheduleSyncPush();
      return result as unknown as StoryProgress;
    },
    [mutate, scheduleSyncPush],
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
      mutate((s) => {
        const misses = { ...s.listeningMisses };
        const key = String(sentenceId);
        if (score >= passingScore) {
          delete misses[key];
        } else {
          const existing = misses[key];
          misses[key] = {
            sentenceId,
            missCount: (existing?.missCount || 0) + 1,
            lastScore: score,
            lastMissedAt: new Date().toISOString(),
          };
        }
        return { ...s, listeningMisses: misses };
      });
      scheduleSyncPush();
    },
    [mutate, scheduleSyncPush],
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
      listeningMisses: state.listeningMisses,
      offline: effectiveOffline,
      online,
      mediaVersion,
      flashingStories,
      flash,
      pushFlash,
      dismissFlash,
      login,
      register,
      logout,
      updateSettings,
      applyThemeChoice,
      getWordProgress,
      markWord,
      reviewWord,
      importWords,
      createCategory,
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
      syncNow,
    };
  }, [
    booted,
    bootError,
    catalog,
    dictionary,
    state,
    effectiveOffline,
    online,
    mediaVersion,
    flashingStories,
    flash,
    pushFlash,
    dismissFlash,
    login,
    register,
    logout,
    updateSettings,
    applyThemeChoice,
    getWordProgress,
    markWord,
    reviewWord,
    importWords,
    createCategory,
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
    return <div className="min-h-dvh bg-base-100" data-boot-splash="true" />;
  }
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}

export { errorMessage };
