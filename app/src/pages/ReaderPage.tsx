import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { languageConfig, languagePath } from '../lib/languages';
import { AppShell } from '../components/AppShell';
import { Icon } from '../components/Icon';
import { useApp, type WordStatus } from '../lib/store';
import { usePlayer } from '../lib/audio/PlayerProvider';
import type { QueueEntry } from '../lib/audio/engine';
import { resolveMedia, type ResolvedMedia } from '../lib/mediaStore';
import { api } from '../lib/api';
import type { Story } from '../lib/types';
import type { UserSettings } from '../lib/settings';
import { pausePreset, percentComplete } from '../lib/readerHelpers';
import { tokenDisplay } from '../lib/script';
import {
  cancelAllPreloads,
  cancelPreload,
  preloadClipKey,
} from '../lib/audio/clipPlayer';
import { ReaderTopBar } from '../components/reader/ReaderTopBar';
import { ChapterTabs } from '../components/reader/ChapterTabs';
import { SentenceList } from '../components/reader/SentenceList';
import { WordSheet, type MarkStatus, type WordSheetData } from '../components/reader/WordSheet';
import { storeExternalStory } from '../components/community/storyStorage';
import { SettingsSheet } from '../components/reader/SettingsSheet';
import { AudioPlayer } from '../components/reader/AudioPlayer';
import {
  buildChapterSections,
  buildPausePoints,
  chapterTitle,
  currentSentenceIndexForTime,
  indexForTime,
  isSteppableSection,
  storyPageTitle,
  wordProgressWidth,
  type SentenceView,
  type TokenView,
  type PausePoint,
} from '../components/reader/readerModel';

const TERMS_SESSION_KEY = 'bf:terms-accepted';

function readSessionTermsAccepted(): boolean {
  try {
    return sessionStorage.getItem(TERMS_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

function writeSessionTermsAccepted(): void {
  try {
    sessionStorage.setItem(TERMS_SESSION_KEY, '1');
  } catch {
    /* ignore */
  }
}

function readExternalStory(id: number): Story | null {
  try {
    const raw = sessionStorage.getItem(`bf:external-story:${id}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && Array.isArray((parsed as Story).chapters)) {
      return parsed as Story;
    }
  } catch {
    /* ignore malformed storage */
  }
  return null;
}

function absoluteArtworkUrl(story: Story): string | undefined {
  const cover = story.coverUrl;
  if (typeof cover !== 'string' || cover === '') return undefined;
  if (/^https?:\/\//i.test(cover)) return cover;
  if (typeof location !== 'undefined' && location.origin) {
    return `${location.origin}${cover.startsWith('/') ? cover : `/${cover}`}`;
  }
  return cover;
}

function floatAttr(value: number): string {
  return Number.isInteger(value) ? value.toFixed(1) : String(value);
}

function markConfirmation(surface: string, status: MarkStatus): string {
  switch (status) {
    case 'known':
      return `Marked “${surface}” as known.`;
    case 'learning':
      return `Marked “${surface}” as learning.`;
    case 'needs_practice':
      return `Marked “${surface}” as needs practice.`;
  }
}

interface ShadowPauseState {
  point: PausePoint;
  action: 'repeat' | 'resume';
  endsAt: number;
  durationMs: number;
}

function isInteractiveSwipeTarget(target: EventTarget | null): boolean {
  if (!target || typeof (target as Element).closest !== 'function') return false;
  const el = target as Element;
  return !!el.closest(
    'button, a, input, textarea, select, label, [role="tablist"], [role="slider"], [role="button"], #audio-player, #chapter-tabs, #word-sheet, #reader-settings-sheet',
  );
}

export function ReaderPage() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { catalog, pushFlash, language } = useApp();
  const numericId = typeof id === 'string' && /^\d+$/.test(id) ? Number(id) : null;

  const locationStory = (location.state as { story?: unknown } | null)?.story;
  const validLocationStory =
    locationStory &&
    typeof locationStory === 'object' &&
    Array.isArray((locationStory as Story).chapters) &&
    (numericId === null || Number((locationStory as Story).id) === numericId)
      ? (locationStory as Story)
      : null;

  const externalStory = useMemo(
    () => (numericId !== null ? readExternalStory(numericId) : null),
    [numericId],
  );
  const catalogStory = numericId !== null ? catalog.storyById.get(numericId) : undefined;
  const localStory = validLocationStory ?? externalStory ?? catalogStory ?? null;

  // Community/custom stories are not in the bundled catalog. When we arrive via
  // a deep link, reload, or a plain link without a stored payload, look them up
  // from the API before giving up with "Story not found".
  const [fetchedStory, setFetchedStory] = useState<{ id: number; story: Story } | null>(null);
  const [lookupFinishedFor, setLookupFinishedFor] = useState<number | null>(null);
  const fetchedForId =
    fetchedStory && numericId !== null && fetchedStory.id === numericId ? fetchedStory.story : null;
  const needsRemoteLookup = numericId !== null && !localStory && !fetchedForId;

  useEffect(() => {
    if (!needsRemoteLookup || numericId === null) return;
    let cancelled = false;
    api
      .communityStories()
      .then((res) => {
        if (cancelled) return;
        const entry = (res?.stories || []).find((item) => item?.story?.id === numericId);
        if (entry?.story) {
          storeExternalStory(entry.story);
          setFetchedStory({ id: numericId, story: entry.story });
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLookupFinishedFor(numericId);
      });
    return () => {
      cancelled = true;
    };
  }, [needsRemoteLookup, numericId]);

  const rawStory = localStory ?? fetchedForId;
  const story =
    rawStory && (rawStory.status === undefined || rawStory.status === 'published') ? rawStory : null;
  const lookupDone =
    numericId === null || !needsRemoteLookup || lookupFinishedFor === numericId || fetchedForId !== null;
  const missing = numericId === null || (!story && lookupDone);

  const redirectedRef = useRef(false);
  useEffect(() => {
    if (missing && !redirectedRef.current) {
      redirectedRef.current = true;
      pushFlash('error', 'Story not found.');
      navigate(languagePath(language, '/'), { replace: true });
    }
  }, [missing, pushFlash, navigate]);

  useEffect(() => {
    if (!validLocationStory || numericId === null) return;
    try {
      sessionStorage.setItem(`bf:external-story:${numericId}`, JSON.stringify(validLocationStory));
    } catch {
      /* ignore quota/storage errors */
    }
  }, [validLocationStory, numericId]);

  if (missing || !story) return null;

  return (
    <ReaderScreen
      key={`${story.id}:${story.slug ?? ''}`}
      story={story}
    />
  );
}

function ReaderScreen({ story }: { story: Story }) {
  const {
    signedIn,
    user,
    settings,
    updateSettings,
    wordProgress,
    dictionary,
    markWord,
    updateStoryProgress,
    getStoryProgress,
    markStoryListened,
    recordActivity,
    pushFlash,
    refreshFromServer, language } = useApp();

  // Background refresh while reading: vocabulary marks and reading progress
  // may have changed on another device.
  useEffect(() => {
    void refreshFromServer();
  }, [refreshFromServer]);
  const {
    snapshot,
    entries,
    currentEntry,
    playQueue,
    play,
    pause,
    seek,
    setRate,
    stop,
  } = usePlayer();

  const chapters = story.chapters ?? [];
  const chapterSections = useMemo(
    () => buildChapterSections(chapters, dictionary, language),
    [chapters, dictionary, language],
  );
  const customStory = story.source === 'custom';

  // -------------------------------------------------------------------------
  // Initial chapter/sentence from saved progress
  // -------------------------------------------------------------------------
  const initialRef = useRef<{ chapterIndex: number; sentenceIndex: number } | null>(null);
  if (initialRef.current === null) {
    const progress = signedIn ? getStoryProgress(story.id) : null;
    let initialChapterIndex = 0;
    if (progress?.chapterId != null) {
      const found = chapterSections.findIndex((section) => section.chapter.id === progress.chapterId);
      if (found >= 0) initialChapterIndex = found;
    }
    let initialSentenceIndex = 0;
    if (progress?.sentenceId != null) {
      const section = chapterSections[initialChapterIndex];
      if (section) {
        const found = section.sentences.findIndex((sentence) => sentence.id === progress.sentenceId);
        if (found >= 0) initialSentenceIndex = found;
      }
    }
    initialRef.current = { chapterIndex: initialChapterIndex, sentenceIndex: initialSentenceIndex };
  }

  const [chapterIndex, setChapterIndex] = useState(initialRef.current.chapterIndex);
  const [sentenceIndex, setSentenceIndex] = useState(initialRef.current.sentenceIndex);
  const chapterIndexRef = useRef(chapterIndex);
  const sentenceIndexRef = useRef(sentenceIndex);
  chapterIndexRef.current = chapterIndex;
  sentenceIndexRef.current = sentenceIndex;

  const setChapterIdx = useCallback((index: number) => {
    chapterIndexRef.current = index;
    setChapterIndex(index);
  }, []);
  const setSentenceIdx = useCallback((index: number) => {
    sentenceIndexRef.current = index;
    setSentenceIndex(index);
  }, []);

  // -------------------------------------------------------------------------
  // UI state
  // -------------------------------------------------------------------------
  const [wordSheet, setWordSheet] = useState<WordSheetData | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shadowPauseCustom, setShadowPauseCustom] = useState(
    () => !pausePreset(settings.shadowPauseSeconds),
  );
  const [repeatPauseCustom, setRepeatPauseCustom] = useState(
    () => !pausePreset(settings.repeatPauseSeconds),
  );
  const [seekMs, setSeekMs] = useState(0);
  const [seekRequest, setSeekRequest] = useState(0);
  const [termsAcceptedSession, setTermsAcceptedSession] = useState(readSessionTermsAccepted);
  const [termsChecked, setTermsChecked] = useState(false);
  const [upvoted, setUpvoted] = useState(() => Boolean((story as unknown as Record<string, unknown>).upvoted));
  const [upvotesCount, setUpvotesCount] = useState(() => {
    const record = story as unknown as Record<string, unknown>;
    const count = record.upvotesCount ?? record.upvotes_count;
    return typeof count === 'number' ? count : 0;
  });
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('offensive');
  const [reportDetails, setReportDetails] = useState('');
  const [reportBusy, setReportBusy] = useState(false);

  const termsAccepted =
    !customStory || !!user?.termsAcceptedAt || termsAcceptedSession;

  // -------------------------------------------------------------------------
  // Refs mirroring latest values for async/timer callbacks
  // -------------------------------------------------------------------------
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const signedInRef = useRef(signedIn);
  signedInRef.current = signedIn;
  const storyRef = useRef(story);
  storyRef.current = story;
  const sectionsRef = useRef(chapterSections);
  sectionsRef.current = chapterSections;
  const termsAcceptedRef = useRef(termsAccepted);
  termsAcceptedRef.current = termsAccepted;
  const playerRef = useRef({ snapshot, entries, currentEntry });
  playerRef.current = { snapshot, entries, currentEntry };
  const updateStoryProgressRef = useRef(updateStoryProgress);
  updateStoryProgressRef.current = updateStoryProgress;
  const upvotePendingRef = useRef(false);
  const markStoryListenedRef = useRef(markStoryListened);
  markStoryListenedRef.current = markStoryListened;
  const recordActivityRef = useRef(recordActivity);
  recordActivityRef.current = recordActivity;
  const storyReadRecordedRef = useRef(false);
  const storyCompletedRecordedRef = useRef(false);

  const chapterCount = chapters.length;
  const chapter = chapters[chapterIndex] ?? null;
  const section = chapterSections[chapterIndex] ?? null;
  const currentSentence = section?.sentences[sentenceIndex] ?? null;
  const currentSentenceId = currentSentence?.id ?? null;

  const nextAudioKey = useMemo(() => {
    if (!section) return null;
    const rawSentences = section.chapter.sentences ?? [];
    const currentIdx = rawSentences.findIndex((item) => item.id === currentSentenceId);
    const nextSentence = currentIdx >= 0 ? rawSentences[currentIdx + 1] : null;
    if (nextSentence?.audioKey) return nextSentence.audioKey;
    const nextChapter = chapters[chapterIndex + 1];
    if (nextChapter?.audioKey) return nextChapter.audioKey;
    return null;
  }, [section, currentSentenceId, chapters, chapterIndex]);

  useEffect(() => {
    if (!nextAudioKey) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    const controller = new AbortController();
    let cancelled = false;
    let idleId: number | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = () => {
      if (cancelled) return;
      void preloadClipKey(nextAudioKey, { signal: controller.signal }).catch(() => undefined);
    };
    const idle = (globalThis as any).requestIdleCallback as
      | ((cb: () => void, opts?: { timeout: number }) => number)
      | undefined;
    if (typeof idle === 'function') {
      idleId = idle(run, { timeout: 1500 });
    } else {
      timer = setTimeout(run, 250);
    }
    return () => {
      cancelled = true;
      controller.abort();
      if (idleId !== undefined) (globalThis as any).cancelIdleCallback?.(idleId);
      if (timer !== undefined) clearTimeout(timer);
      cancelPreload(nextAudioKey);
    };
  }, [nextAudioKey]);

  const wasPlayingRef = useRef(false);
  useEffect(() => {
    if (wasPlayingRef.current && !snapshot.playing) cancelAllPreloads();
    wasPlayingRef.current = snapshot.playing;
  }, [snapshot.playing]);

  // -------------------------------------------------------------------------
  // Media resolution + queue entries (one chapter MP3 per entry)
  // -------------------------------------------------------------------------
  const [resolvedMedia, setResolvedMedia] = useState<Record<number, ResolvedMedia>>({});

  useEffect(() => {
    let cancelled = false;
    const audioChapters = (story.chapters ?? []).filter(
      (chapterItem) => typeof chapterItem.audioKey === 'string' && chapterItem.audioKey.trim() !== '',
    );
    if (audioChapters.length === 0) {
      setResolvedMedia({});
      return;
    }
    void (async () => {
      const next: Record<number, ResolvedMedia> = {};
      await Promise.all(
        audioChapters.map(async (chapterItem) => {
          try {
            const resolved = await resolveMedia(chapterItem.audioKey as string);
            next[chapterItem.id] = resolved;
          } catch {
            /* leave unresolved — chapter treated as missing audio */
          }
        }),
      );
      if (cancelled) return;
      setResolvedMedia(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [story]);

  const artworkUrl = useMemo(() => absoluteArtworkUrl(story), [story]);
  const queueEntries = useMemo<QueueEntry[]>(() => {
    const title = story.titleEn || story.titleZh || '';
    const result: QueueEntry[] = [];
    for (const chapterItem of chapters) {
      if (typeof chapterItem.audioKey !== 'string' || chapterItem.audioKey.trim() === '') continue;
      const resolved = resolvedMedia[chapterItem.id];
      if (!resolved) continue;
      const chapterTitle = chapterItem.titleEn || chapterItem.titleZh || '';
      result.push({
        id: `chapter-${chapterItem.id}`,
        url: resolved.webUrl,
        nativeUrl: resolved.nativeUrl,
        meta: {
          title,
          artist: chapterTitle || 'BornFluent',
          album: 'BornFluent',
          storyId: story.id,
          chapterId: chapterItem.id,
          artworkUrl,
        },
      });
    }
    return result;
  }, [chapters, resolvedMedia, story, artworkUrl]);

  const queueEntriesRef = useRef(queueEntries);
  queueEntriesRef.current = queueEntries;

  // -------------------------------------------------------------------------
  // Progress persistence (leading+trailing throttle for playback changes)
  // -------------------------------------------------------------------------
  const persistProgress = useCallback(
    (chapterId: number, sentenceId: number | null) => {
      if (!signedInRef.current) return;
      const currentStory = storyRef.current;
      if (!currentStory) return;
      const percent = percentComplete(currentStory.chapters ?? [], chapterId, sentenceId ?? -1);
      const now = new Date().toISOString();
      const attrs: {
        chapterId: number;
        sentenceId: number | null;
        percentComplete: number;
        lastReadAt: string;
        completedAt?: string;
      } = {
        chapterId,
        sentenceId,
        percentComplete: percent,
        lastReadAt: now,
      };
      if (percent >= 100) attrs.completedAt = now;
      updateStoryProgressRef.current(currentStory.id, attrs);
      if (!storyReadRecordedRef.current) {
        storyReadRecordedRef.current = true;
        recordActivityRef.current(
          {
            type: 'story_read',
            storyId: currentStory.id,
            hskLevel: currentStory.hskLevel,
          },
          {
            dedupeKey: `story_read:${currentStory.id}`,
            dedupeWindowMs: 30 * 60_000,
          },
        );
      }
      if (percent >= 100 && !storyCompletedRecordedRef.current) {
        storyCompletedRecordedRef.current = true;
        recordActivityRef.current(
          {
            type: 'story_completed',
            storyId: currentStory.id,
            hskLevel: currentStory.hskLevel,
          },
          {
            dedupeKey: `story_completed:${currentStory.id}`,
            dedupeWindowMs: 60 * 60_000,
          },
        );
      }
    },
    [],
  );
  const persistProgressRef = useRef(persistProgress);
  persistProgressRef.current = persistProgress;

  const pendingProgressRef = useRef<{ chapterId: number; sentenceId: number | null } | null>(null);
  const progressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushPendingProgress = useCallback(() => {
    const pending = pendingProgressRef.current;
    pendingProgressRef.current = null;
    if (pending) persistProgressRef.current(pending.chapterId, pending.sentenceId);
  }, []);
  const persistProgressThrottled = useCallback(
    (chapterId: number, sentenceId: number | null) => {
      pendingProgressRef.current = { chapterId, sentenceId };
      if (progressTimerRef.current) return;
      flushPendingProgress();
      progressTimerRef.current = setTimeout(() => {
        progressTimerRef.current = null;
        if (pendingProgressRef.current) flushPendingProgress();
      }, 500);
    },
    [flushPendingProgress],
  );

  // Persist initial position for signed-in users (match reference mount).
  const didMountPersistRef = useRef(false);
  useEffect(() => {
    if (didMountPersistRef.current) return;
    if (!termsAccepted || !signedIn) return;
    const currentSection = sectionsRef.current[chapterIndexRef.current];
    if (!currentSection) return;
    didMountPersistRef.current = true;
    const sentence =
      currentSection.sentences[sentenceIndexRef.current] ?? currentSection.sentences[0] ?? null;
    persistProgressRef.current(currentSection.chapter.id, sentence?.id ?? null);
  }, [termsAccepted, signedIn]);

  // -------------------------------------------------------------------------
  // Queue loading and chapter/sentence switching
  // -------------------------------------------------------------------------
  const loadedSigRef = useRef('');
  const pendingActionRef = useRef<{ chapterId: number; seekMs: number; autoplay: boolean } | null>(
    null,
  );
  const endedHandledRef = useRef(false);
  const lastIndexRef = useRef<number | null>(null);

  const markListenedIfAtEnd = useCallback((chapterId: number, sentenceId: number | null) => {
    if (!termsAcceptedRef.current) return;
    const sections = sectionsRef.current;
    if (sections.length === 0) return;
    const lastSection = sections[sections.length - 1];
    const lastSentence = lastSection.sentences[lastSection.sentences.length - 1] ?? null;
    if (
      lastSection.chapter.id === chapterId &&
      lastSentence != null &&
      lastSentence.id === sentenceId
    ) {
      markStoryListenedRef.current(storyRef.current.id);
    }
  }, []);

  const loadAndSeek = useCallback(
    async (chapterId: number, ms: number, autoplay?: boolean) => {
      const entriesNow = queueEntriesRef.current;
      const idx = entriesNow.findIndex((entry) => entry.meta?.chapterId === chapterId);
      if (entriesNow.length === 0) {
        pendingActionRef.current = { chapterId, seekMs: ms, autoplay: autoplay ?? false };
        return;
      }
      if (idx < 0) return;
      const playerNow = playerRef.current;
      const loadedEntry = playerNow.entries[playerNow.snapshot.index] ?? playerNow.currentEntry;
      const sameLoaded =
        playerNow.entries.length > 0 && loadedEntry?.meta?.chapterId === chapterId;
      if (sameLoaded) {
        await seek(Math.max(0, ms));
        if (autoplay === true) await play();
        else if (autoplay === false && playerNow.snapshot.playing) await pause();
        return;
      }
      endedHandledRef.current = false;
      await playQueue(entriesNow, idx, {
        rate: settingsRef.current.playbackSpeed,
        autoplay: false,
      });
      if (ms > 0) await seek(ms);
      if (autoplay) await play();
    },
    [playQueue, seek, play, pause],
  );

  // -------------------------------------------------------------------------
  // Shadow reading / repeat sentence pause timers (active-app pause strategy)
  // -------------------------------------------------------------------------
  const [shadowPause, setShadowPause] = useState<ShadowPauseState | null>(null);
  const shadowPauseRef = useRef<ShadowPauseState | null>(null);
  shadowPauseRef.current = shadowPause;
  const shadowTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shadowIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [shadowNow, setShadowNow] = useState(() => Date.now());
  const lastShadowMsRef = useRef<number | null>(null);
  const repeatedPointIdsRef = useRef<Set<string>>(new Set());
  const shadowPausedPointIdRef = useRef<string | null>(null);
  const desiredPlayingRef = useRef(false);

  const clearShadowTimers = useCallback(() => {
    if (shadowTimerRef.current) {
      clearTimeout(shadowTimerRef.current);
      shadowTimerRef.current = null;
    }
    if (shadowIntervalRef.current) {
      clearInterval(shadowIntervalRef.current);
      shadowIntervalRef.current = null;
    }
  }, []);

  const getCurrentPositionMs = useCallback((chapterId: number) => {
    const p = playerRef.current;
    const entry = p.entries[p.snapshot.index] ?? p.currentEntry;
    if (entry?.meta?.chapterId === chapterId) return p.snapshot.positionMs;
    return 0;
  }, []);

  const cancelShadowPause = useCallback(
    (resume: boolean) => {
      clearShadowTimers();
      shadowPausedPointIdRef.current = null;
      shadowPauseRef.current = null;
      setShadowPause(null);
      if (resume) {
        lastShadowMsRef.current = null;
        if (desiredPlayingRef.current) void play();
      }
    },
    [clearShadowTimers, play],
  );

  const resetShadowState = useCallback(() => {
    clearShadowTimers();
    shadowPausedPointIdRef.current = null;
    shadowPauseRef.current = null;
    setShadowPause(null);
    lastShadowMsRef.current = null;
    repeatedPointIdsRef.current.clear();
  }, [clearShadowTimers]);

  const finishShadowPause = useCallback(() => {
    clearShadowTimers();
    const current = shadowPauseRef.current;
    shadowPauseRef.current = null;
    setShadowPause(null);
    if (!current) return;
    if (!desiredPlayingRef.current) {
      shadowPausedPointIdRef.current = null;
      return;
    }
    const action = current.action;
    const point = current.point;
    if (action === 'repeat') {
      shadowPausedPointIdRef.current = null;
      lastShadowMsRef.current = point.startMs;
      void (async () => {
        await seek(point.startMs);
        if (desiredPlayingRef.current) await play();
      })();
      return;
    }
    if (settingsRef.current.shadowReading) {
      shadowPausedPointIdRef.current = point.id;
      lastShadowMsRef.current = point.endMs - 1;
      void play();
    }
  }, [clearShadowTimers, seek, play]);

  const startShadowPause = useCallback(
    (point: PausePoint, action: 'repeat' | 'resume') => {
      clearShadowTimers();
      shadowPausedPointIdRef.current = action === 'resume' ? point.id : null;
      lastShadowMsRef.current = null;
      const pauseAtMs = Math.max(point.startMs || 0, point.endMs - 1);
      void pause();
      void seek(pauseAtMs);
      const seconds =
        action === 'repeat'
          ? settingsRef.current.repeatPauseSeconds
          : settingsRef.current.shadowPauseSeconds;
      const durationMs = Math.max(500, Math.round(seconds * 1000));
      const state: ShadowPauseState = {
        point,
        action,
        endsAt: Date.now() + durationMs,
        durationMs,
      };
      shadowPauseRef.current = state;
      setShadowPause(state);
      setShadowNow(Date.now());
      shadowTimerRef.current = setTimeout(() => {
        shadowTimerRef.current = null;
        finishShadowPause();
      }, durationMs);
      shadowIntervalRef.current = setInterval(() => setShadowNow(Date.now()), 200);
    },
    [clearShadowTimers, pause, seek, finishShadowPause],
  );

  // Trigger pause points as the chapter audio advances.
  const pausePoints = useMemo(
    () => (section ? buildPausePoints(section.sentences) : []),
    [section],
  );
  const pausePointsRef = useRef<PausePoint[]>(pausePoints);
  pausePointsRef.current = pausePoints;

  useEffect(() => {
    if (!snapshot.playing) return;
    if (shadowPauseRef.current) return;
    const shadowEnabled = settings.shadowReading;
    const repeatEnabled = settings.repeatSentence;
    const ms = snapshot.positionMs;
    if (!shadowEnabled && !repeatEnabled) {
      lastShadowMsRef.current = ms;
      return;
    }
    const points = pausePointsRef.current;
    if (points.length === 0) {
      lastShadowMsRef.current = ms;
      return;
    }
    const previous = lastShadowMsRef.current;
    lastShadowMsRef.current = ms;
    if (previous === null || previous === undefined) return;
    if (ms < previous) return;
    for (const point of points) {
      if (point.endMs > previous && point.endMs <= ms) {
        if (repeatEnabled && !repeatedPointIdsRef.current.has(point.id)) {
          repeatedPointIdsRef.current.add(point.id);
          startShadowPause(point, 'repeat');
          return;
        }
        if (!shadowEnabled) continue;
        if (shadowPausedPointIdRef.current === point.id) continue;
        startShadowPause(point, 'resume');
        return;
      }
    }
  }, [
    snapshot.positionMs,
    snapshot.playing,
    settings.shadowReading,
    settings.repeatSentence,
    startShadowPause,
  ]);

  useEffect(() => {
    const active = shadowPauseRef.current;
    if (active) {
      const shouldCancel =
        active.action === 'repeat' ? !settings.repeatSentence : !settings.shadowReading;
      if (shouldCancel) {
        cancelShadowPause(desiredPlayingRef.current);
      }
    }
  }, [settings.repeatSentence, settings.shadowReading, cancelShadowPause]);

  useEffect(() => {
    if (snapshot.playing) {
      desiredPlayingRef.current = true;
      if (!shadowPauseRef.current) lastShadowMsRef.current = snapshot.positionMs;
    } else if (!shadowPauseRef.current) {
      desiredPlayingRef.current = false;
    }
    // Only re-run on play/pause transitions; position updates are tracked by the
    // shadow pause point effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot.playing]);

  // Load the chapter queue once media URLs are resolved (and terms accepted).
  useEffect(() => {
    if (!termsAccepted) return;
    if (queueEntries.length === 0) {
      loadedSigRef.current = '';
      return;
    }
    const sig = `${story.id}:${queueEntries
      .map((entry) => `${entry.id}:${entry.url}`)
      .join('|')}`;
    if (loadedSigRef.current === sig) return;
    loadedSigRef.current = sig;
    let cancelled = false;

    void (async () => {
      const currentChapterId =
        sectionsRef.current[chapterIndexRef.current]?.chapter.id ?? null;
      const startIdx =
        currentChapterId != null
          ? queueEntries.findIndex((entry) => entry.meta?.chapterId === currentChapterId)
          : -1;
      endedHandledRef.current = false;
      await playQueue(queueEntries, startIdx >= 0 ? startIdx : 0, {
        rate: settingsRef.current.playbackSpeed,
        autoplay: false,
      });
      if (cancelled) return;
      const pending = pendingActionRef.current;
      if (pending) {
        pendingActionRef.current = null;
        const pIdx = queueEntries.findIndex((entry) => entry.meta?.chapterId === pending.chapterId);
        if (pIdx >= 0) {
          if (pIdx !== (startIdx >= 0 ? startIdx : 0)) {
            await playQueue(queueEntries, pIdx, {
              rate: settingsRef.current.playbackSpeed,
              autoplay: false,
            });
          }
          if (pending.seekMs > 0) await seek(pending.seekMs);
          if (pending.autoplay) await play();
        }
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queueEntries, termsAccepted, story.id]);

  // Keep engine rate in sync with reader settings.
  useEffect(() => {
    void setRate(settings.playbackSpeed);
  }, [settings.playbackSpeed, setRate]);

  // Engine-driven chapter auto-advance (each queue entry is a chapter).
  useEffect(() => {
    if (entries.length === 0 || snapshot.queueLength === 0) return;
    const entry = entries[snapshot.index] ?? currentEntry;
    const chapterId = entry?.meta?.chapterId;
    const prevIndex = lastIndexRef.current;
    lastIndexRef.current = snapshot.index;
    if (typeof chapterId !== 'number') return;
    const target = sectionsRef.current.findIndex((item) => item.chapter.id === chapterId);
    if (target < 0) return;
    if (target === chapterIndexRef.current) return;
    // If the current chapter has no audio and the queue kept the old index,
    // don't hijack the visible chapter.
    if (prevIndex === snapshot.index) {
      const currentSection = sectionsRef.current[chapterIndexRef.current];
      if (currentSection && !currentSection.hasAudio) return;
    }
    const targetSection = sectionsRef.current[target];
    const prevChapterIdx = chapterIndexRef.current;
    setChapterIdx(target);
    setSentenceIdx(0);
    setWordSheet(null);
    setSeekMs(0);
    resetShadowState();
    if (target > prevChapterIdx) {
      const prevSection = sectionsRef.current[prevChapterIdx];
      const prevStory = storyRef.current;
      if (prevSection) {
        recordActivityRef.current(
          {
            type: 'chapter_listened',
            storyId: prevStory.id,
            hskLevel: prevStory.hskLevel,
            durationMs: prevSection.chapter.audioDurationMs ?? undefined,
          },
          {
            dedupeKey: `chapter_listened:${prevStory.id}:${prevSection.chapter.id}`,
            dedupeWindowMs: 10 * 60_000,
          },
        );
      }
      markStoryListenedRef.current(prevStory.id);
    }
    persistProgressRef.current(
      targetSection.chapter.id,
      targetSection.sentences[0]?.id ?? null,
    );
  }, [
    snapshot.index,
    snapshot.queueLength,
    entries,
    currentEntry,
    setChapterIdx,
    setSentenceIdx,
    resetShadowState,
  ]);

  // Queue finished → last sentence of last chapter, completion, mark listened.
  useEffect(() => {
    if (!snapshot.ended || entries.length === 0) return;
    if (endedHandledRef.current) return;
    endedHandledRef.current = true;
    const sections = sectionsRef.current;
    if (sections.length === 0) return;
    const lastChapterIdx = sections.length - 1;
    const lastSection = sections[lastChapterIdx];
    const lastSentenceIdx = Math.max(lastSection.sentences.length - 1, 0);
    setChapterIdx(lastChapterIdx);
    setSentenceIdx(lastSentenceIdx);
    setWordSheet(null);
    const sentence = lastSection.sentences[lastSentenceIdx] ?? null;
    persistProgressRef.current(lastSection.chapter.id, sentence?.id ?? null);
    const endedStory = storyRef.current;
    recordActivityRef.current(
      {
        type: 'chapter_listened',
        storyId: endedStory.id,
        hskLevel: endedStory.hskLevel,
        durationMs: lastSection.chapter.audioDurationMs ?? undefined,
      },
      {
        dedupeKey: `chapter_listened:${endedStory.id}:${lastSection.chapter.id}`,
        dedupeWindowMs: 10 * 60_000,
      },
    );
    markStoryListenedRef.current(endedStory.id);
  }, [snapshot.ended, entries.length, setChapterIdx, setSentenceIdx]);

  useEffect(() => {
    if (!snapshot.ended) endedHandledRef.current = false;
  }, [snapshot.ended]);

  // Track sentence changes while audio plays (persist throttled).
  useEffect(() => {
    if (!snapshot.playing) return;
    const sectionNow = sectionsRef.current[chapterIndexRef.current];
    if (!sectionNow) return;
    const entry = entries[snapshot.index] ?? currentEntry;
    if (entry?.meta?.chapterId !== sectionNow.chapter.id) return;
    const idx = indexForTime(sectionNow.wordTimeline, snapshot.positionMs);
    if (idx < 0) return;
    const word = sectionNow.wordTimeline[idx];
    const targetSentenceIdx = sectionNow.sentences.findIndex(
      (sentence) => sentence.id === word.sentenceId,
    );
    if (targetSentenceIdx >= 0 && targetSentenceIdx !== sentenceIndexRef.current) {
      setSentenceIdx(targetSentenceIdx);
      const sentenceId = sectionNow.sentences[targetSentenceIdx]?.id ?? null;
      persistProgressThrottled(sectionNow.chapter.id, sentenceId);
      markListenedIfAtEnd(sectionNow.chapter.id, sentenceId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot.positionMs, snapshot.playing, snapshot.index]);

  // Auto-scroll current sentence into view while autoScroll + playing.
  const lastAutoScrolledRef = useRef<number | null>(null);
  useEffect(() => {
    if (!snapshot.playing) {
      lastAutoScrolledRef.current = null;
      return;
    }
    if (!settings.autoScroll) return;
    if (currentSentenceId == null) return;
    if (lastAutoScrolledRef.current === currentSentenceId) return;
    lastAutoScrolledRef.current = currentSentenceId;
    const el = document.getElementById(`sentence-${currentSentenceId}`);
    if (el && typeof (el as HTMLElement & { scrollIntoView?: unknown }).scrollIntoView === 'function') {
      const reduce =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      try {
        el.scrollIntoView({
          behavior: reduce ? 'auto' : 'smooth',
          block: 'center',
          inline: 'nearest',
        });
      } catch {
        /* ignore unsupported scrollIntoView options */
      }
    }
  }, [snapshot.playing, currentSentenceId, settings.autoScroll]);

  // Document title (mirrors reference page_title assign).
  useEffect(() => {
    const previous = document.title;
    document.title = storyPageTitle(story, language);
    return () => {
      document.title = previous;
    };
  }, [story, language]);

  // Cleanup timers + stop audio when leaving the reader.
  useEffect(() => {
    return () => {
      desiredPlayingRef.current = false;
      clearShadowTimers();
      if (progressTimerRef.current) clearTimeout(progressTimerRef.current);
      flushPendingProgress();
      cancelAllPreloads();
      void stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // -------------------------------------------------------------------------
  // Derived playback state
  // -------------------------------------------------------------------------
  const effectiveEntry = entries[snapshot.index] ?? currentEntry;
  const entryChapterId =
    typeof effectiveEntry?.meta?.chapterId === 'number'
      ? (effectiveEntry.meta.chapterId as number)
      : null;
  const currentChapterId = section?.chapter.id ?? null;
  const positionMs =
    entryChapterId !== null && entryChapterId === currentChapterId ? snapshot.positionMs : 0;

  const timeline = section?.wordTimeline ?? [];
  const wordCount = timeline.length;
  const activeTimelineIdx = section ? indexForTime(timeline, positionMs) : -1;
  const activeWord = activeTimelineIdx >= 0 ? timeline[activeTimelineIdx] : null;
  const activeTokenKey = activeWord?.tokenKey ?? null;
  const currentWordIndex = timeline.length > 0 && activeTimelineIdx >= 0 ? activeTimelineIdx + 1 : 0;
  const currentWordSurface = activeWord?.surface || '—';
  const progressWidth = wordProgressWidth(currentWordIndex, wordCount);

  const resolvedCurrent = currentChapterId != null ? resolvedMedia[currentChapterId] : undefined;
  const audioUrl = resolvedCurrent?.webUrl ?? '';
  const hasAudio = section?.hasAudio ?? false;
  const durationMs = section?.durationMs ?? 0;

  const canStepPrev =
    settings.continuousReading &&
    chapterSections.slice(0, chapterIndex).some((item) => isSteppableSection(item));
  const canStepNext =
    settings.continuousReading &&
    chapterSections.slice(chapterIndex + 1).some((item) => isSteppableSection(item));

  const usable = hasAudio && wordCount > 0;
  const wordsAtStart =
    !usable ||
    (activeTimelineIdx <= 0 &&
      (!activeWord || positionMs <= activeWord.startMs + 20) &&
      !canStepPrev);
  const wordsAtEnd = !usable || (activeTimelineIdx >= wordCount - 1 && !canStepNext);
  const sentenceCount = section?.sentences.length ?? 0;
  const sentenceIndexAtMs = section ? currentSentenceIndexForTime(section.sentences, positionMs) : -1;
  const linesAtStart =
    !usable ||
    sentenceCount === 0 ||
    (sentenceIndexAtMs <= 0 && !canStepPrev);
  const linesAtEnd =
    !usable ||
    sentenceCount === 0 ||
    (sentenceIndexAtMs >= sentenceCount - 1 && !canStepNext);

  const playing = snapshot.playing || shadowPause != null;
  const shadowStatusSeconds =
    shadowPause != null
      ? Math.max(1, Math.ceil(Math.max(0, shadowPause.endsAt - shadowNow) / 1000))
      : null;

  const statusForEntry = useCallback(
    (entryId: number | null): WordStatus | 'new' => {
      if (entryId == null) return 'new';
      return wordProgress[String(entryId)]?.status ?? 'new';
    },
    [wordProgress],
  );

  const sheetStatus: WordStatus | 'new' =
    wordSheet && wordSheet.entryId != null
      ? (wordProgress[String(wordSheet.entryId)]?.status ?? 'new')
      : 'new';

  // -------------------------------------------------------------------------
  // Handlers
  // -------------------------------------------------------------------------
  const switchChapterTo = useCallback(
    (
      targetIdx: number,
      opts: {
        playing?: boolean;
        sentenceIndex?: number;
        seekToMs?: number;
        closeSheet?: boolean;
        persist?: boolean;
      } = {},
    ) => {
      const sections = sectionsRef.current;
      const targetSection = sections[targetIdx];
      if (!targetSection) return;
      const rawSentenceIndex = opts.sentenceIndex ?? 0;
      const targetSentenceIndex = Math.min(
        Math.max(rawSentenceIndex, 0),
        Math.max(targetSection.sentences.length - 1, 0),
      );
      const keepPlaying = opts.playing ?? false;
      const seekTo = opts.seekToMs ?? 0;
      setChapterIdx(targetIdx);
      setSentenceIdx(targetSentenceIndex);
      if (opts.closeSheet !== false) setWordSheet(null);
      setSeekMs(seekTo);
      resetShadowState();
      endedHandledRef.current = false;

      const entriesNow = queueEntriesRef.current;
      const targetChapterId = targetSection.chapter.id;
      const entryIdx = entriesNow.findIndex((entry) => entry.meta?.chapterId === targetChapterId);
      if (entriesNow.length === 0) {
        pendingActionRef.current = {
          chapterId: targetChapterId,
          seekMs: seekTo,
          autoplay: keepPlaying,
        };
      } else if (entryIdx < 0) {
        if (playerRef.current.snapshot.playing) void pause();
      } else {
        const p = playerRef.current;
        const loadedEntry = p.entries[p.snapshot.index] ?? p.currentEntry;
        const sameLoaded = p.entries.length > 0 && loadedEntry?.meta?.chapterId === targetChapterId;
        void (async () => {
          if (sameLoaded) {
            await seek(seekTo);
            if (keepPlaying) await play();
            else if (p.snapshot.playing) await pause();
          } else {
            await playQueue(entriesNow, entryIdx, {
              rate: settingsRef.current.playbackSpeed,
              autoplay: false,
            });
            if (seekTo > 0) await seek(seekTo);
            if (keepPlaying) await play();
          }
        })();
      }

      if (opts.persist !== false) {
        const targetSentence = targetSection.sentences[targetSentenceIndex] ?? null;
        persistProgressRef.current(targetChapterId, targetSentence?.id ?? null);
        markListenedIfAtEnd(targetChapterId, targetSentence?.id ?? null);
      }
    },
    [setChapterIdx, setSentenceIdx, resetShadowState, pause, seek, play, playQueue, markListenedIfAtEnd],
  );

  const goPrevChapter = useCallback(() => {
    if (chapterIndexRef.current > 0) {
      switchChapterTo(chapterIndexRef.current - 1, { playing: false });
    }
  }, [switchChapterTo]);

  const goNextChapter = useCallback(() => {
    if (chapterIndexRef.current < sectionsRef.current.length - 1) {
      switchChapterTo(chapterIndexRef.current + 1, { playing: false });
    }
  }, [switchChapterTo]);

  const handleSelectChapter = useCallback(
    (chapterId: number) => {
      const idx = sectionsRef.current.findIndex((item) => item.chapter.id === chapterId);
      if (idx >= 0) switchChapterTo(idx, { playing: false });
    },
    [switchChapterTo],
  );

  const handleSentenceClick = useCallback(
    (sentence: SentenceView) => {
      if (!termsAcceptedRef.current) return;
      const sections = sectionsRef.current;
      const targetChapterIdx = sections.findIndex((item) => item.chapter.id === sentence.chapterId);
      if (targetChapterIdx < 0) return;
      const targetSection = sections[targetChapterIdx];
      const targetSentenceIdx = Math.max(
        targetSection.sentences.findIndex((item) => item.id === sentence.id),
        0,
      );
      setSeekRequest((request) => request + 1);
      switchChapterTo(targetChapterIdx, {
        playing: targetSection.hasAudio,
        sentenceIndex: targetSentenceIdx,
        seekToMs: sentence.startMs,
      });
    },
    [switchChapterTo],
  );

  const handleTokenClick = useCallback(
    (sentence: SentenceView, token: TokenView) => {
      const entry = token.entryId != null ? dictionary.byId.get(token.entryId) ?? null : null;
      const displaySurface = tokenDisplay(
        { surface: token.surface, entryId: token.entryId },
        entry,
        language === 'zh' ? settings.script : 'simplified',
      );
      setWordSheet({
        tokenKey: token.key,
        sentenceId: sentence.id,
        entryId: token.entryId,
        surface: token.surface,
        displaySurface,
        pinyin: token.pinyin,
        hskLevel: token.hskLevel,
        definitions: token.definitions,
      });
    },
    [dictionary, settings.script, language],
  );

  const handleMarkWord = useCallback(
    (markStatus: MarkStatus) => {
      if (!signedIn || !wordSheet || wordSheet.entryId == null) return;
      const entryId = wordSheet.entryId;
      const opts =
        wordSheet.sentenceId != null && Number.isInteger(wordSheet.sentenceId)
          ? { referenceSentenceId: wordSheet.sentenceId }
          : {};
      markWord(entryId, markStatus, opts);
      pushFlash('info', markConfirmation(wordSheet.surface, markStatus));
    },
    [signedIn, wordSheet, markWord, pushFlash],
  );

  const seekInChapter = useCallback(
    async (chapterId: number, ms: number, wasPlaying: boolean) => {
      const entriesNow = queueEntriesRef.current;
      const loadedEntry =
        playerRef.current.entries[playerRef.current.snapshot.index] ?? playerRef.current.currentEntry;
      if (entriesNow.length === 0) {
        pendingActionRef.current = { chapterId, seekMs: ms, autoplay: wasPlaying };
        return;
      }
      if (loadedEntry?.meta?.chapterId === chapterId && playerRef.current.entries.length > 0) {
        await seek(ms);
        return;
      }
      await loadAndSeek(chapterId, ms, wasPlaying);
    },
    [seek, loadAndSeek],
  );

  const stepWords = useCallback(
    (delta: number) => {
      const sections = sectionsRef.current;
      const currentChapterIdx = chapterIndexRef.current;
      const sectionNow = sections[currentChapterIdx];
      if (!sectionNow) return;
      const timelineNow = sectionNow.wordTimeline;
      if (timelineNow.length === 0) return;
      if (!sectionNow.hasAudio) return;
      const entriesNow = queueEntriesRef.current;
      if (entriesNow.length > 0 && !entriesNow.some((entry) => entry.meta?.chapterId === sectionNow.chapter.id)) {
        return;
      }
      const ms = getCurrentPositionMs(sectionNow.chapter.id);
      const idx = Math.max(0, indexForTime(timelineNow, ms));
      let targetIndex: number;
      if (delta === -1) {
        const entry = timelineNow[idx];
        targetIndex = entry && ms > entry.startMs + 20 ? idx : idx - 1;
      } else {
        targetIndex = idx + delta;
      }
      const continuous = settingsRef.current.continuousReading;
      const wasPlaying = playerRef.current.snapshot.playing || shadowPauseRef.current != null;

      if (targetIndex < 0 || targetIndex >= timelineNow.length) {
        const steppableBefore = sections
          .slice(0, currentChapterIdx)
          .some((item) => isSteppableSection(item));
        const steppableAfter = sections
          .slice(currentChapterIdx + 1)
          .some((item) => isSteppableSection(item));
        const canCross = delta < 0 ? steppableBefore : steppableAfter;
        if (continuous && canCross) {
          const flat = sections
            .map((item, sectionIndex) => ({ section: item, sectionIndex }))
            .filter(({ section: item }) => isSteppableSection(item))
            .flatMap(({ section: item, sectionIndex }) =>
              item.wordTimeline.map((word) => ({
                section: item,
                sectionIndex,
                word,
              })),
            );
          const currentGlobal = flat.findIndex(
            (item) =>
              item.sectionIndex === currentChapterIdx && item.word.wordIndex === idx + 1,
          );
          if (currentGlobal >= 0) {
            const targetGlobal = Math.min(Math.max(currentGlobal + delta, 0), flat.length - 1);
            const target = flat[targetGlobal];
            const targetSentenceIdxRaw = target.section.sentences.findIndex(
              (sentence) => sentence.id === target.word.sentenceId,
            );
            const targetSentenceIdx = targetSentenceIdxRaw < 0 ? 0 : targetSentenceIdxRaw;
            setSeekRequest((request) => request + 1);
            switchChapterTo(target.sectionIndex, {
              playing: wasPlaying,
              sentenceIndex: targetSentenceIdx,
              seekToMs: target.word.startMs,
            });
            return;
          }
        }
        targetIndex = Math.min(Math.max(targetIndex, 0), timelineNow.length - 1);
      }

      const targetWord = timelineNow[targetIndex];
      const targetSentenceIdxRaw = sectionNow.sentences.findIndex(
        (sentence) => sentence.id === targetWord.sentenceId,
      );
      const targetSentenceIdx = targetSentenceIdxRaw < 0 ? 0 : targetSentenceIdxRaw;
      setSentenceIdx(targetSentenceIdx);
      setSeekMs(targetWord.startMs);
      setSeekRequest((request) => request + 1);
      resetShadowState();
      const targetSentenceId = sectionNow.sentences[targetSentenceIdx]?.id ?? null;
      persistProgressRef.current(sectionNow.chapter.id, targetSentenceId);
      markListenedIfAtEnd(sectionNow.chapter.id, targetSentenceId);
      void seekInChapter(sectionNow.chapter.id, targetWord.startMs, wasPlaying);
    },
    [
      getCurrentPositionMs,
      switchChapterTo,
      setSentenceIdx,
      resetShadowState,
      seekInChapter,
      markListenedIfAtEnd,
    ],
  );

  const stepLine = useCallback(
    (direction: -1 | 1) => {
      const sections = sectionsRef.current;
      const currentChapterIdx = chapterIndexRef.current;
      const sectionNow = sections[currentChapterIdx];
      if (!sectionNow) return;
      const sentences = sectionNow.sentences;
      if (sentences.length === 0) return;
      const ms = getCurrentPositionMs(sectionNow.chapter.id);
      const currentIdx = currentSentenceIndexForTime(sentences, ms);
      const targetIdx = currentIdx + direction;
      const wasPlaying = playerRef.current.snapshot.playing || shadowPauseRef.current != null;

      if (targetIdx < 0 || targetIdx >= sentences.length) {
        if (!settingsRef.current.continuousReading) return;
        let targetSectionIdx = -1;
        if (direction > 0) {
          for (let i = currentChapterIdx + 1; i < sections.length; i += 1) {
            if (isSteppableSection(sections[i])) {
              targetSectionIdx = i;
              break;
            }
          }
        } else {
          for (let i = currentChapterIdx - 1; i >= 0; i -= 1) {
            if (isSteppableSection(sections[i])) {
              targetSectionIdx = i;
              break;
            }
          }
        }
        if (targetSectionIdx < 0) return;
        const targetSection = sections[targetSectionIdx];
        const targetSentenceIdx =
          direction > 0 ? 0 : Math.max(targetSection.sentences.length - 1, 0);
        const targetSentence = targetSection.sentences[targetSentenceIdx];
        if (!targetSentence) return;
        setSeekRequest((request) => request + 1);
        switchChapterTo(targetSectionIdx, {
          playing: wasPlaying,
          sentenceIndex: targetSentenceIdx,
          seekToMs: targetSentence.startMs,
        });
        return;
      }

      const targetSentence = sentences[targetIdx];
      setSentenceIdx(targetIdx);
      setSeekMs(targetSentence.startMs);
      setSeekRequest((request) => request + 1);
      resetShadowState();
      persistProgressRef.current(sectionNow.chapter.id, targetSentence.id);
      markListenedIfAtEnd(sectionNow.chapter.id, targetSentence.id);
      void seekInChapter(sectionNow.chapter.id, targetSentence.startMs, wasPlaying);
    },
    [
      getCurrentPositionMs,
      switchChapterTo,
      setSentenceIdx,
      resetShadowState,
      seekInChapter,
      markListenedIfAtEnd,
    ],
  );

  const handleSeekMs = useCallback(
    (ms: number) => {
      const sections = sectionsRef.current;
      const sectionNow = sections[chapterIndexRef.current];
      if (!sectionNow) return;
      const timelineNow = sectionNow.wordTimeline;
      if (timelineNow.length === 0) return;
      let idx = timelineNow.findIndex((word) => word.startMs === ms);
      if (idx < 0) idx = Math.max(0, indexForTime(timelineNow, ms));
      const targetWord = timelineNow[idx];
      const targetSentenceIdxRaw = sectionNow.sentences.findIndex(
        (sentence) => sentence.id === targetWord.sentenceId,
      );
      const targetSentenceIdx = targetSentenceIdxRaw < 0 ? 0 : targetSentenceIdxRaw;
      const wasPlaying = playerRef.current.snapshot.playing || shadowPauseRef.current != null;
      setSentenceIdx(targetSentenceIdx);
      setSeekMs(targetWord.startMs);
      setSeekRequest((request) => request + 1);
      resetShadowState();
      const targetSentenceId = sectionNow.sentences[targetSentenceIdx]?.id ?? null;
      persistProgressRef.current(sectionNow.chapter.id, targetSentenceId);
      markListenedIfAtEnd(sectionNow.chapter.id, targetSentenceId);
      void seekInChapter(sectionNow.chapter.id, targetWord.startMs, wasPlaying);
    },
    [setSentenceIdx, resetShadowState, seekInChapter, markListenedIfAtEnd],
  );

  const handleTogglePlay = useCallback(() => {
    if (!section || !hasAudio) return;
    const playingNow = playerRef.current.snapshot.playing || shadowPauseRef.current != null;
    if (playingNow) {
      desiredPlayingRef.current = false;
      cancelShadowPause(false);
      void pause();
      return;
    }
    desiredPlayingRef.current = true;
    endedHandledRef.current = false;
    const sectionNow = sectionsRef.current[chapterIndexRef.current];
    if (!sectionNow) return;
    const sentenceNow = sectionNow.sentences[sentenceIndexRef.current] ?? sectionNow.sentences[0];
    if (playerRef.current.snapshot.ended) {
      resetShadowState();
      setSeekMs(0);
      void loadAndSeek(sectionNow.chapter.id, 0, true);
    } else {
      const p = playerRef.current;
      const loadedEntry = p.entries[p.snapshot.index] ?? p.currentEntry;
      const entriesNow = queueEntriesRef.current;
      if (entriesNow.length === 0 || loadedEntry?.meta?.chapterId !== sectionNow.chapter.id) {
        void loadAndSeek(sectionNow.chapter.id, 0, true);
      } else {
        void play();
      }
    }
    persistProgressRef.current(sectionNow.chapter.id, sentenceNow?.id ?? null);
  }, [section, hasAudio, cancelShadowPause, pause, play, loadAndSeek, resetShadowState]);

  const handlePrevWord = useCallback(() => {
    const playingNow = playerRef.current.snapshot.playing || shadowPauseRef.current != null;
    stepWords(playingNow ? -2 : -1);
  }, [stepWords]);
  const handleNextWord = useCallback(() => stepWords(1), [stepWords]);
  const handlePrevLine = useCallback(() => stepLine(-1), [stepLine]);
  const handleNextLine = useCallback(() => stepLine(1), [stepLine]);

  const handleUpdateSettings = useCallback(
    (patch: Partial<UserSettings>) => {
      updateSettings(patch);
      if (patch.playbackSpeed !== undefined) {
        void setRate(patch.playbackSpeed);
      }
    },
    [updateSettings, setRate],
  );

  const handleAcceptTerms = (event: FormEvent) => {
    event.preventDefault();
    if (!termsChecked) {
      pushFlash('error', 'You must agree to the Terms of Service to continue.');
      return;
    }
    writeSessionTermsAccepted();
    setTermsAcceptedSession(true);
    if (signedIn) pushFlash('info', 'Terms of Service accepted.');
  };

  const submitReaderReport = async () => {
    if (!customStory || reportBusy) return;
    if (!signedIn) {
      pushFlash('error', 'Sign in to report community stories.');
      return;
    }
    setReportBusy(true);
    try {
      await api.reportStory(story.id, reportReason, reportDetails.trim() || undefined);
      pushFlash('info', 'Thanks — this story has been reported.');
      setReportOpen(false);
      setReportDetails('');
    } catch {
      pushFlash('error', 'Could not report that story.');
    } finally {
      setReportBusy(false);
    }
  };

  const handleToggleUpvote = async () => {
    if (!customStory || !termsAccepted) return;
    if (!signedIn) {
      pushFlash('error', 'Sign in to upvote community stories.');
      return;
    }
    if (upvotePendingRef.current) return;
    upvotePendingRef.current = true;
    const wasUpvoted = upvoted;
    const wasCount = upvotesCount;
    const nextUpvoted = !wasUpvoted;
    // Optimistic tap feedback; roll back if the request fails.
    setUpvoted(nextUpvoted);
    setUpvotesCount(Math.max(0, wasCount + (nextUpvoted ? 1 : -1)));
    try {
      const result = await api.toggleUpvote(story.id);
      setUpvoted(result.upvoted);
      setUpvotesCount(result.upvotes_count);
    } catch {
      setUpvoted(wasUpvoted);
      setUpvotesCount(wasCount);
      pushFlash('error', 'Could not update that upvote.');
    } finally {
      upvotePendingRef.current = false;
    }
  };

  // ChapterSwipe (single-chapter mode only)
  const swipeRef = useRef<{
    startX: number | null;
    startY: number | null;
    startId: number | null;
    tracking: boolean;
    lastSwipeAt: number;
  }>({ startX: null, startY: null, startId: null, tracking: false, lastSwipeAt: 0 });

  const recordSwipeStart = (x: number, y: number, id: number, target: EventTarget | null) => {
    const swipe = swipeRef.current;
    if (isInteractiveSwipeTarget(target)) {
      swipe.tracking = false;
      swipe.startX = null;
      swipe.startY = null;
      swipe.startId = null;
      return;
    }
    swipe.startX = x;
    swipe.startY = y;
    swipe.startId = id;
    swipe.tracking = true;
  };

  const finishSwipe = (x: number, y: number, id: number) => {
    const swipe = swipeRef.current;
    if (!swipe.tracking) return;
    if (id !== null && swipe.startId !== null && id !== swipe.startId) return;
    swipe.tracking = false;
    const dx = x - (swipe.startX ?? 0);
    const dy = y - (swipe.startY ?? 0);
    swipe.startX = null;
    swipe.startY = null;
    swipe.startId = null;
    if (Math.abs(dx) < 60 || Math.abs(dx) <= 1.5 * Math.abs(dy)) return;
    const now = Date.now();
    if (now - swipe.lastSwipeAt < 400) return;
    swipe.lastSwipeAt = now;
    if (dx < 0) goNextChapter();
    else goPrevChapter();
  };

  const cancelSwipe = () => {
    const swipe = swipeRef.current;
    swipe.tracking = false;
    swipe.startX = null;
    swipe.startY = null;
    swipe.startId = null;
  };

  const onContentPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    recordSwipeStart(event.clientX, event.clientY, event.pointerId, event.target);
  };
  const onContentPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    finishSwipe(event.clientX, event.clientY, event.pointerId);
  };

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------
  const allSectionsEmpty = chapterSections.every((item) => item.sentences.length === 0);
  const showPlayer =
    termsAccepted &&
    chapter != null &&
    ((section?.sentences.length ?? 0) > 0 ||
      (settings.continuousReading && chapterSections.some((item) => item.sentences.length > 0)));

  return (
    <AppShell
      activeNav="library"
      hideNav
      hideFooter
      mainClass="mx-auto w-full max-w-2xl flex-1 px-3 pb-44 pt-2 sm:px-5"
    >
      <div
        id="reader-page"
        className="flex min-h-[60dvh] flex-col gap-2"
        data-pinyin-mode={languageConfig(language).features.readingAid ? settings.pinyinMode : 'off'}
        data-show-english={settings.showEnglish ? 'true' : 'false'}
        data-tone-colors={language === 'zh' && settings.toneColors ? 'true' : 'false'}
        data-theme={settings.theme}
        data-font-size={settings.fontSize}
        data-playback-speed={floatAttr(settings.playbackSpeed)}
        data-auto-scroll={settings.autoScroll ? 'true' : 'false'}
        data-continuous-reading={settings.continuousReading ? 'true' : 'false'}
        data-shadow-reading={settings.shadowReading ? 'true' : 'false'}
        data-shadow-pause-seconds={floatAttr(settings.shadowPauseSeconds)}
        data-repeat-sentence={settings.repeatSentence ? 'true' : 'false'}
        data-repeat-pause-seconds={floatAttr(settings.repeatPauseSeconds)}
        data-chapter-id={chapter?.id ?? undefined}
        data-sentence-id={currentSentenceId ?? undefined}
      >
        <ReaderTopBar
          chapterIndex={chapterIndex}
          chapterCount={chapterCount}
          showChapterNav={!settings.continuousReading}
          onPrev={goPrevChapter}
          onNext={goNextChapter}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        {termsAccepted && customStory && (
          <div className="space-y-2 px-1">
            <div className="flex justify-end gap-2">
              <button
                type="button"
                id="reader-report-button"
                onClick={() => {
                  if (!signedIn) {
                    pushFlash('error', 'Sign in to report community stories.');
                    return;
                  }
                  setReportOpen((open) => !open);
                }}
                aria-expanded={reportOpen ? 'true' : 'false'}
                aria-label="Report story"
                className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-base-300/70 bg-base-200/60 px-3.5 py-2 text-xs font-semibold text-base-content/65 transition-all duration-150 hover:border-error/40 hover:text-error active:scale-95"
              >
                <Icon name="hero-flag" className="size-4" />
                Report
              </button>
              <button
                type="button"
                id="reader-upvote-button"
                onClick={() => void handleToggleUpvote()}
                aria-pressed={upvoted ? 'true' : 'false'}
                aria-label="Upvote story"
                className={[
                  'inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold transition-all duration-150 active:scale-95',
                  upvoted
                    ? 'border-primary/40 bg-primary/15 text-primary'
                    : 'border-base-300/70 bg-base-200/60 text-base-content/65 hover:border-primary/35 hover:text-primary',
                ].join(' ')}
              >
                <Icon
                  name={upvoted ? 'hero-arrow-up-solid' : 'hero-arrow-up'}
                  className="size-4"
                />
                <span id="reader-upvote-count" className="tabular-nums">
                  {upvotesCount}
                </span>
              </button>
            </div>
            {reportOpen && (
              <section
                id="reader-report-panel"
                aria-label="Report community story"
                className="space-y-3 rounded-2xl border border-error/30 bg-error/5 p-4 shadow-sm"
              >
                <div>
                  <h2 className="text-sm font-semibold text-error">Report story</h2>
                  <p className="mt-0.5 text-xs leading-relaxed text-base-content/60">
                    Reports are reviewed by moderators.
                  </p>
                </div>
                <div className="space-y-2">
                  <label htmlFor="reader-report-reason" className="block text-xs font-medium text-base-content/75">
                    Reason
                  </label>
                  <select
                    id="reader-report-reason"
                    value={reportReason}
                    onChange={(event) => setReportReason(event.target.value)}
                    className="w-full select"
                  >
                    <option value="offensive">Offensive or inappropriate</option>
                    <option value="harmful">Harmful or unsafe</option>
                    <option value="spam">Spam</option>
                    <option value="inaccurate">Inaccurate content</option>
                    <option value="other">Other</option>
                  </select>
                </div>
                <div className="space-y-2">
                  <label htmlFor="reader-report-details" className="block text-xs font-medium text-base-content/75">
                    Additional details (optional)
                  </label>
                  <textarea
                    id="reader-report-details"
                    rows={2}
                    maxLength={1000}
                    value={reportDetails}
                    onChange={(event) => setReportDetails(event.target.value)}
                    className="w-full textarea"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    id="reader-report-submit"
                    disabled={reportBusy}
                    onClick={() => void submitReaderReport()}
                    className="inline-flex min-h-11 items-center justify-center rounded-2xl bg-error px-4 py-2 text-xs font-semibold text-error-content disabled:opacity-50"
                  >
                    {reportBusy ? 'Submitting…' : 'Submit report'}
                  </button>
                  <button
                    type="button"
                    id="reader-report-cancel"
                    disabled={reportBusy}
                    onClick={() => {
                      setReportOpen(false);
                      setReportDetails('');
                    }}
                    className="inline-flex min-h-11 items-center justify-center rounded-2xl border border-base-300 bg-base-100/50 px-4 py-2 text-xs font-semibold text-base-content/75"
                  >
                    Cancel
                  </button>
                </div>
              </section>
            )}
          </div>
        )}

        {termsAccepted ? (
          chapters.length === 0 ? (
            <div
              id="reader-empty-story"
              className="rounded-2xl border border-dashed border-base-300 bg-base-200/40 px-5 py-10 text-center"
            >
              <Icon name="hero-book-open" className="mx-auto size-8 text-base-content/35" />
              <p className="mt-3 text-sm text-base-content/65">
                This story doesn't have any chapters yet.
              </p>
              <Link
                id="reader-empty-back-link"
                to={languagePath(language, '/')}
                className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-content"
              >
                Back to Library
              </Link>
            </div>
          ) : chapter == null ? (
            <div
              id="reader-empty-chapter"
              className="rounded-2xl border border-dashed border-base-300 bg-base-200/40 px-5 py-10 text-center"
            >
              <p className="text-sm text-base-content/65">No chapters available.</p>
            </div>
          ) : settings.continuousReading ? (
            allSectionsEmpty ? (
              <div
                id="reader-content"
                className="rounded-2xl border border-base-300/60 bg-base-100/40 px-3 py-1.5 sm:px-4"
              >
                <div id="reader-empty-chapter-body" className="py-8 text-center">
                  <p className="text-sm text-base-content/60">
                    This chapter has no sentences yet.
                  </p>
                </div>
              </div>
            ) : (
              <div id="reader-content" className="space-y-4">
                {chapterSections.map((item) => (
                  <section
                    key={item.id}
                    id={`reader-chapter-${item.id}`}
                    data-chapter-id={item.id}
                    className="space-y-1.5"
                  >
                    <header className="flex items-center gap-1.5 px-1">
                      <h2
                        id={`reader-chapter-title-${item.id}`}
                        className="truncate font-cjk text-sm font-semibold text-base-content/85"
                      >
                        {chapterTitle(item.chapter, item.index)}
                      </h2>
                      {item.chapter.titleEn != null && item.chapter.titleEn !== '' && (
                        <span className="truncate text-xs text-base-content/45">
                          {item.chapter.titleEn}
                        </span>
                      )}
                    </header>

                    <div className="rounded-2xl border border-base-300/60 bg-base-100/40 px-3 py-1.5 sm:px-4">
                      {item.sentences.length === 0 ? (
                        <div className="py-8 text-center">
                          <p className="text-sm text-base-content/60">
                            This chapter has no sentences yet.
                          </p>
                        </div>
                      ) : (
                        <SentenceList
                          id={`reader-sentences-${item.id}`}
                          sentences={item.sentences}
                          currentSentenceId={currentSentenceId}
                          settings={settings}
                          dictionary={dictionary}
                          statusForEntry={statusForEntry}
                          activeTokenKey={activeTokenKey}
                          activeSentenceId={activeWord?.sentenceId ?? currentSentenceId}
                          onSentenceClick={handleSentenceClick}
                          onTokenClick={handleTokenClick}
                          language={language}
                        />
                      )}
                    </div>
                  </section>
                ))}
              </div>
            )
          ) : (
            <>
              <ChapterTabs
                chapters={chapters}
                chapterIndex={chapterIndex}
                onSelect={handleSelectChapter}
              />

              <div className="flex items-center gap-1.5 px-1">
                <h2
                  id="reader-chapter-title"
                  className="truncate font-cjk text-sm font-semibold text-base-content/85"
                >
                  {chapterTitle(chapter, chapterIndex)}
                </h2>
                {chapter.titleEn != null && chapter.titleEn !== '' && (
                  <span className="truncate text-xs text-base-content/45">{chapter.titleEn}</span>
                )}
              </div>

              <div
                id="reader-content"
                onPointerDown={onContentPointerDown}
                onPointerUp={onContentPointerUp}
                onPointerCancel={cancelSwipe}
                className="touch-pan-y rounded-2xl border border-base-300/60 bg-base-100/40 px-3 py-1.5 sm:px-4"
              >
                {(section?.sentences.length ?? 0) === 0 ? (
                  <div id="reader-empty-chapter-body" className="py-8 text-center">
                    <p className="text-sm text-base-content/60">
                      This chapter has no sentences yet.
                    </p>
                  </div>
                ) : (
                  <SentenceList
                    sentences={section.sentences}
                    currentSentenceId={currentSentenceId}
                    settings={settings}
                    dictionary={dictionary}
                    statusForEntry={statusForEntry}
                    activeTokenKey={activeTokenKey}
                    activeSentenceId={activeWord?.sentenceId ?? currentSentenceId}
                    onSentenceClick={handleSentenceClick}
                    onTokenClick={handleTokenClick}
                    language={language}
                  />
                )}
              </div>
            </>
          )
        ) : (
          <section
            id="reader-terms-gate"
            className="rounded-3xl border border-primary/25 bg-gradient-to-br from-primary/10 via-base-200/60 to-base-200/40 p-4 shadow-sm sm:p-5"
          >
            <div className="flex items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
                <Icon name="hero-document-text" className="size-5" />
              </span>
              <div className="min-w-0 space-y-1">
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">
                  Community story
                </p>
                <h1 className="text-lg font-semibold tracking-tight">
                  Agree to the Terms of Service to read and listen
                </h1>
                <p className="text-sm leading-relaxed text-base-content/70">
                  This is an AI-generated community story. Please review and accept the custom-story
                  Terms of Service before reading or listening.
                </p>
              </div>
            </div>

            <form
              id="reader-terms-form"
              onSubmit={handleAcceptTerms}
              {...(signedIn ? {} : { action: '/terms/accept', method: 'post' })}
              className="mt-4 space-y-3 border-t border-base-300/60 pt-4"
            >
              {!signedIn && (
                <input
                  type="hidden"
                  name="return_to"
                  value={languagePath(language, `/stories/${story.id}`)}
                />
              )}

              <label className="flex cursor-pointer items-start gap-2.5 text-sm leading-relaxed text-base-content/80">
                <input
                  type="checkbox"
                  id="reader-terms-checkbox"
                  name="terms_accepted"
                  value="true"
                  required
                  checked={termsChecked}
                  onChange={(event) => setTermsChecked(event.target.checked)}
                  className="mt-0.5 size-4 shrink-0 accent-primary"
                />
                <span>
                  I have read and agree to the{' '}
                  <a
                    id="reader-terms-link"
                    href={languagePath(language, '/terms#custom-stories')}
                    target="_blank"
                    rel="noopener"
                    className="font-semibold text-primary underline underline-offset-2 hover:text-primary/80"
                  >
                    Terms of Service, including the custom and community-generated story terms
                  </a>
                  .
                </span>
              </label>

              <button
                type="submit"
                id="reader-terms-accept"
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-primary px-4 py-2.5 text-sm font-semibold text-primary-content shadow-sm transition-transform duration-150 hover:brightness-105 active:scale-95 sm:w-auto"
              >
                <Icon name="hero-check" className="size-4" />
                Agree and continue
              </button>
            </form>
          </section>
        )}
      </div>

      {showPlayer && (
        <AudioPlayer
          audioUrl={audioUrl}
          hasAudio={hasAudio}
          playing={playing}
          chapterId={chapter?.id ?? null}
          chapterIndex={chapterIndex}
          chapterCount={chapterCount}
          wordCount={wordCount}
          currentWordIndex={currentWordIndex}
          currentWordSurface={currentWordSurface}
          seekMs={seekMs}
          seekRequest={seekRequest}
          durationMs={durationMs}
          canStepPrev={canStepPrev}
          canStepNext={canStepNext}
          settings={settings}
          progressWidth={progressWidth}
          wordStarts={timeline.map((word) => word.startMs)}
          prevWordDisabled={wordsAtStart}
          nextWordDisabled={wordsAtEnd}
          prevLineDisabled={linesAtStart}
          nextLineDisabled={linesAtEnd}
          shadowStatusSeconds={shadowStatusSeconds}
          onTogglePlay={handleTogglePlay}
          onPrevLine={handlePrevLine}
          onNextLine={handleNextLine}
          onPrevWord={handlePrevWord}
          onNextWord={handleNextWord}
          onSeekMs={handleSeekMs}
          onSpeedSelect={(speed) => handleUpdateSettings({ playbackSpeed: speed })}
          onToggleTranslate={() => handleUpdateSettings({ showEnglish: !settings.showEnglish })}
        />
      )}

      {wordSheet && (
        <WordSheet
          wordSheet={wordSheet}
          signedIn={signedIn}
          status={sheetStatus}
          onClose={() => setWordSheet(null)}
          onMark={handleMarkWord}
        />
      )}

      {settingsOpen && (
        <SettingsSheet
          settings={settings}
          signedIn={signedIn}
          language={language}
          shadowPauseCustom={shadowPauseCustom}
          repeatPauseCustom={repeatPauseCustom}
          onShadowPauseCustomChange={setShadowPauseCustom}
          onRepeatPauseCustomChange={setRepeatPauseCustom}
          onUpdate={handleUpdateSettings}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </AppShell>
  );
}

