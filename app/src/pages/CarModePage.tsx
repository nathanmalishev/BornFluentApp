import { useEffect, useMemo, useRef, useState } from 'react';
import { languageConfig, languagePath } from '../lib/languages';
import { Link, useSearchParams } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { Icon } from '../components/Icon';
import { api, mediaUrl } from '../lib/api';
import { useApp } from '../lib/store';
import { usePlayer } from '../lib/audio/PlayerProvider';
import type { QueueEntry } from '../lib/audio/engine';
import type { Chapter, Story } from '../lib/types';
import {
  buildCarParams,
  defaultsFromSettings,
  parseCarUrl,
  parseIntegerStrict,
  type CarOptionsState,
  type CarPlayUrlState,
  type CarStep,
  type CarUrlSnapshot,
} from '../components/car/carUrl';
import {
  carMediaArtist,
  chapterAlbumTitle,
  buildCarQueue,
  isCarQueueMeta,
  playableStoryChapters,
  resolveCarQueue,
  sentenceTiming,
  type CarQueueDraft,
  type CarQueueMeta,
} from '../components/car/queue';
import {
  communityStoryCard,
  officialStoryCard,
  storyIdsForLevel,
  uniqCardsById,
  type CarStoryCard,
} from '../components/car/carStories';
import { CarSelectStep } from '../components/car/CarSelectStep';
import { CarOptionsStep } from '../components/car/CarOptionsStep';
import { CarPlayStep, type CarPlaySentenceData } from '../components/car/CarPlayStep';

const CHECKPOINT_KEY = 'bornfluent-car-checkpoint';
const CHECKPOINT_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const CHECKPOINT_FUTURE_SKEW_MS = 5 * 60 * 1000;

interface CarCheckpoint {
  chapter_id?: string;
  story_id?: string;
  sentence_id?: string;
  time_ms?: number | string;
  playing?: boolean | number | string;
  saved_at?: number;
}

function checkpointKey(language: string): string {
  const code = languageConfig(language).code;
  return code === 'zh' ? CHECKPOINT_KEY : `${CHECKPOINT_KEY}:${code}`;
}

function readCarCheckpoint(language: string = 'zh'): CarCheckpoint | null {
  try {
    const raw = localStorage.getItem(checkpointKey(language));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed as CarCheckpoint;
  } catch {
    return null;
  }
}

function freshCheckpoint(cp: CarCheckpoint, now: number): boolean {
  const savedAt = typeof cp.saved_at === 'number' ? cp.saved_at : Number(cp.saved_at);
  if (!Number.isFinite(savedAt) || savedAt <= 0) return false;
  if (savedAt > now + CHECKPOINT_FUTURE_SKEW_MS) return false;
  return now - savedAt <= CHECKPOINT_MAX_AGE_MS;
}

function writeCarCheckpoint(
  meta: CarQueueMeta,
  positionMs: number,
  playing: boolean,
  language: string = 'zh',
): void {
  try {
    const checkpoint = {
      chapter_id: String(meta.chapterId),
      story_id: String(meta.storyId),
      sentence_id: String(meta.sentenceId),
      time_ms: Math.max(0, Math.round(positionMs)),
      playing,
      saved_at: Date.now(),
    };
    localStorage.setItem(checkpointKey(language), JSON.stringify(checkpoint));
  } catch {
    /* ignore storage failures */
  }
}

interface SentenceTarget {
  chapterIndex: number;
  sentenceIndex: number;
}

function sentenceTarget(
  chapters: Chapter[],
  chapterIndex: number,
  sentenceIndex: number,
  delta: -1 | 1,
): SentenceTarget | null {
  const currentChapter = chapters[chapterIndex];
  if (!currentChapter || currentChapter.sentences.length === 0) return null;

  if (delta > 0) {
    if (sentenceIndex + 1 < currentChapter.sentences.length) {
      return { chapterIndex, sentenceIndex: sentenceIndex + 1 };
    }
    for (let ci = chapterIndex + 1; ci < chapters.length; ci += 1) {
      if (chapters[ci].sentences.length > 0) {
        return { chapterIndex: ci, sentenceIndex: 0 };
      }
    }
    return null;
  }

  if (sentenceIndex > 0) {
    return { chapterIndex, sentenceIndex: sentenceIndex - 1 };
  }
  for (let ci = chapterIndex - 1; ci >= 0; ci -= 1) {
    if (chapters[ci].sentences.length > 0) {
      return {
        chapterIndex: ci,
        sentenceIndex: chapters[ci].sentences.length - 1,
      };
    }
  }
  return null;
}

export function CarModePage() {
  const { catalog, settings, user, markStoryListened, language, pushFlash } = useApp();
  const {
    snapshot,
    entries,
    playQueue,
    play: playerPlay,
    pause: playerPause,
    seek: playerSeek,
    stop: playerStop,
  } = usePlayer();
  const [searchParams, setSearchParams] = useSearchParams();

  const defaultsRef = useRef<CarOptionsState | null>(null);
  if (!defaultsRef.current) defaultsRef.current = defaultsFromSettings(settings);
  const [initial] = useState(() => parseCarUrl(searchParams, defaultsRef.current!));
  const initialPlayRef = useRef<CarPlayUrlState>(initial.play);

  // Community stories (best-effort; guests allowed).
  const [communityCards, setCommunityCards] = useState<CarStoryCard[]>([]);
  const [communityLoaded, setCommunityLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setCommunityLoaded(false);
    api
      .communityStories()
      .then((res) => {
        if (cancelled) return;
        const list = Array.isArray(res?.stories) ? res.stories : [];
        const viewer = user ? { id: user.id, username: user.username } : null;
        const cards = list
          .map((item) => communityStoryCard(item, viewer))
          .filter((card) => card.chapterCount > 0);
        setCommunityCards(cards);
      })
      .catch(() => {
        if (!cancelled) setCommunityCards([]);
      })
      .finally(() => {
        if (!cancelled) setCommunityLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [user, language]);

  const officialCards = useMemo(
    () =>
      catalog.officialStories
        .map(officialStoryCard)
        .filter((card) => card.chapterCount > 0),
    [catalog],
  );
  const availableCards = useMemo(
    () =>
      uniqCardsById([...officialCards, ...communityCards]).filter(
        (card) => playableStoryChapters(card.story).length > 0,
      ),
    [officialCards, communityCards],
  );
  const cardsById = useMemo(
    () => new Map(availableCards.map((card) => [card.id, card])),
    [availableCards],
  );

  // A `finished=1` URL (bookmark/history/restored app state) should not trap
  // the user on a completion screen; start at the car mode selection step.
  const initialFinished = initial.step === 'play' && initial.play.finished;
  const [step, setStep] = useState<CarStep>(initialFinished ? 'select' : initial.step);
  const [selectedIds, setSelectedIds] = useState<number[]>(initial.selectedStoryIds);
  const [options, setOptions] = useState<CarOptionsState>(() => ({
    shadowEnabled: initial.shadowEnabled,
    shadowMode: initial.shadowMode,
    englishPauseSeconds: initial.englishPauseSeconds,
    englishPauseCustom: initial.englishPauseCustom,
    shadowPauseSeconds: initial.shadowPauseSeconds,
    shadowPauseCustom: initial.shadowPauseCustom,
    repeatSentence: initial.repeatSentence,
    repeatPauseSeconds: initial.repeatPauseSeconds,
    repeatPauseCustom: initial.repeatPauseCustom,
    repeatStory: initial.repeatStory,
    repeatStoryCount: initial.repeatStoryCount,
    playbackSpeed: initial.playbackSpeed,
  }));

  const [playing, setPlaying] = useState<boolean>(
    initial.step === 'play' && !initialFinished ? initial.play.playing : false,
  );
  const [currentMeta, setCurrentMeta] = useState<CarQueueMeta | null>(null);
  const [seekMs, setSeekMs] = useState<number>(
    initial.step === 'play' ? initial.play.seekMs ?? 0 : 0,
  );
  const [seekRequest, setSeekRequest] = useState(0);
  const [urlReady, setUrlReady] = useState<boolean>(initial.step !== 'play' || initialFinished);
  const [gapDeadline, setGapDeadline] = useState<number | null>(null);
  const [gapTick, setGapTick] = useState<number>(() => Date.now());

  // Refs for playback orchestration.
  const hydratedRef = useRef(false);
  const queueTokenRef = useRef(0);
  const activeEntriesRef = useRef<QueueEntry[]>([]);
  const activeDraftsRef = useRef<CarQueueDraft[]>([]);
  const lastActiveEntryIdRef = useRef<string | null>(null);
  const lastMetaRef = useRef<CarQueueMeta | null>(null);
  const lastCheckpointWriteRef = useRef(0);
  const lastCheckpointKeyRef = useRef('');
  const lastSeekProgressWriteRef = useRef(0);
  const prevSnapPlayingRef = useRef(false);

  const selectedCards = useMemo(
    () =>
      selectedIds
        .map((id) => cardsById.get(id))
        .filter((card): card is CarStoryCard => !!card),
    [selectedIds, cardsById],
  );

  // Drop invalid story IDs from the URL once all stories are known.
  useEffect(() => {
    if (!communityLoaded) return;
    setSelectedIds((prev) => {
      const next = prev.filter((id) => cardsById.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [communityLoaded, cardsById]);

  const updateOption = (patch: Partial<CarOptionsState>) => {
    setOptions((prev) => ({ ...prev, ...patch }));
  };

  async function startQueueFromDrafts(
    drafts: CarQueueDraft[],
    startIndex: number,
    opts: { autoplay: boolean; seekMs?: number | null; rate?: number },
  ): Promise<void> {
    const token = ++queueTokenRef.current;
    activeDraftsRef.current = drafts;
    activeEntriesRef.current = [];
    lastActiveEntryIdRef.current = null;
    lastMetaRef.current = drafts[startIndex]?.meta ?? null;
    lastCheckpointKeyRef.current = '';
    lastSeekProgressWriteRef.current = Date.now();
    prevSnapPlayingRef.current = false;

    if (drafts.length === 0) {
      setStep('select');
      setPlaying(false);
      setCurrentMeta(null);
      setSeekMs(0);
      setUrlReady(true);
      return;
    }

    const idx = Math.max(0, Math.min(startIndex, drafts.length - 1));
    const meta = drafts[idx].meta;
    setStep('play');
    setCurrentMeta(meta);
    setPlaying(opts.autoplay);
    setSeekMs(opts.seekMs ?? 0);
    setSeekRequest((r) => r + 1);
    setUrlReady(true);

    const resolved = await resolveCarQueue(drafts);
    if (token !== queueTokenRef.current) return;
    activeEntriesRef.current = resolved;
    await playQueue(resolved, idx, {
      rate: typeof opts.rate === 'number' ? opts.rate : options.playbackSpeed,
      autoplay: opts.autoplay,
    });
    if (token !== queueTokenRef.current) return;

    if (opts.seekMs != null && opts.seekMs > 0) {
      try {
        await playerSeek(opts.seekMs);
      } catch {
        /* ignore seek failures */
      }
      if (token === queueTokenRef.current) {
        setSeekMs(opts.seekMs);
        lastSeekProgressWriteRef.current = Date.now();
      }
    }
  }

  function buildSelectionDrafts(cards: CarStoryCard[]): CarQueueDraft[] {
    return buildCarQueue(
      cards.map((card) => card.story),
      options,
    );
  }

  // Restore play state from URL / checkpoint once, after story data is ready.
  useEffect(() => {
    if (hydratedRef.current) return;
    if (initial.step !== 'play' || initialFinished) {
      hydratedRef.current = true;
      return;
    }
    const allSelectedKnown = initial.selectedStoryIds.every((id) => cardsById.has(id));
    if (!communityLoaded && !allSelectedKnown) return;
    if (initial.selectedStoryIds.length === 0) {
      hydratedRef.current = true;
      setStep('select');
      setUrlReady(true);
      return;
    }
    hydratedRef.current = true;

    const validIds = initial.selectedStoryIds.filter((id) => cardsById.has(id));
    if (validIds.length === 0) {
      setSelectedIds([]);
      setStep('select');
      setUrlReady(true);
      return;
    }
    if (validIds.length !== initial.selectedStoryIds.length) {
      setSelectedIds(validIds);
    }

    const cardsInOrder = validIds
      .map((id) => cardsById.get(id))
      .filter((card): card is CarStoryCard => !!card);
    const stories = cardsInOrder.map((card) => card.story);
    const drafts = buildCarQueue(stories, options);

    if (drafts.length === 0) {
      setStep('select');
      setPlaying(false);
      setCurrentMeta(null);
      setSeekMs(0);
      setUrlReady(true);
      return;
    }

    let fallback = false;
    let targetStoryIndex = 0;
    const requestedStoryId = initial.play.storyId;
    if (requestedStoryId != null) {
      const idx = validIds.indexOf(requestedStoryId);
      if (idx >= 0) targetStoryIndex = idx;
      else {
        fallback = true;
        targetStoryIndex = 0;
      }
    } else {
      const requested = initial.play.storyIndex;
      if (requested >= 0 && requested < validIds.length) targetStoryIndex = requested;
      else {
        fallback = true;
        targetStoryIndex = 0;
      }
    }

    let storyDrafts = drafts.filter((d) => d.meta.storyIndex === targetStoryIndex);
    if (storyDrafts.length === 0) {
      const firstPlayableStoryIndex = drafts[0].meta.storyIndex;
      targetStoryIndex = firstPlayableStoryIndex;
      storyDrafts = drafts.filter((d) => d.meta.storyIndex === targetStoryIndex);
      fallback = true;
    }

    const storyObj = stories[targetStoryIndex] || null;
    const chapters = storyObj ? playableStoryChapters(storyObj) : [];
    let chapterIndex = fallback
      ? 0
      : Math.min(Math.max(0, initial.play.chapterIndex), Math.max(chapters.length - 1, 0));
    const chapter = chapters[chapterIndex] || null;
    const sentenceList = chapter ? chapter.sentences : [];
    let sentenceIndex = fallback ? 0 : initial.play.sentenceIndex;
    sentenceIndex = Math.min(
      Math.max(0, sentenceIndex),
      Math.max(sentenceList.length - 1, 0),
    );

    const storyPlayTotal = storyDrafts[0]?.meta.storyPlayTotal ?? 1;
    let storyPlay = fallback ? 1 : Math.max(1, initial.play.storyPlay);
    storyPlay = Math.min(Math.max(1, storyPlay), storyPlayTotal);

    let effectivePlaying = fallback ? false : initial.play.playing;
    let seekTarget: number | null = fallback ? null : initial.play.seekMs;

    // Resume checkpoint (localStorage) when the URL does not carry an explicit `t`.
    if (!fallback && initial.play.seekMs == null) {
      const cp = readCarCheckpoint(language);
      const now = Date.now();
      if (cp && freshCheckpoint(cp, now)) {
        const cpStoryMatches =
          !cp.story_id || !storyObj || String(storyObj.id) === String(cp.story_id);
        const cpChapterMatches =
          !!cp.chapter_id && !!chapter && String(chapter.id) === String(cp.chapter_id);
        if (cpStoryMatches && cpChapterMatches) {
          const cpTime = parseIntegerStrict(cp.time_ms);
          if (cpTime != null && cpTime >= 0) seekTarget = cpTime;
          if (cp.playing === true || cp.playing === 1 || cp.playing === '1' || cp.playing === 'true') {
            effectivePlaying = true;
          } else if (
            cp.playing === false ||
            cp.playing === 0 ||
            cp.playing === '0' ||
            cp.playing === 'false'
          ) {
            effectivePlaying = false;
          }
          const cpSentenceId = parseIntegerStrict(cp.sentence_id);
          if (cpSentenceId != null) {
            const found = sentenceList.findIndex((s) => s.id === cpSentenceId);
            if (found >= 0) sentenceIndex = found;
          }
        }
      }
    }

    let startIndex = drafts.findIndex(
      (d) =>
        d.meta.storyIndex === targetStoryIndex &&
        d.meta.storyPlay === storyPlay &&
        d.meta.chapterIndex === chapterIndex &&
        d.meta.sentenceIndex === sentenceIndex &&
        d.meta.kind === 'zh' &&
        d.meta.repeatIndex === 0,
    );
    if (startIndex < 0) {
      startIndex = drafts.findIndex(
        (d) =>
          d.meta.storyIndex === targetStoryIndex &&
          d.meta.storyPlay === storyPlay &&
          d.meta.chapterIndex === chapterIndex &&
          d.meta.kind === 'zh' &&
          d.meta.repeatIndex === 0,
      );
    }
    if (startIndex < 0) {
      startIndex = drafts.findIndex(
        (d) =>
          d.meta.storyIndex === targetStoryIndex &&
          d.meta.storyPlay === storyPlay &&
          d.meta.kind === 'zh' &&
          d.meta.repeatIndex === 0,
      );
    }
    if (startIndex < 0) startIndex = 0;

    void startQueueFromDrafts(drafts, startIndex, {
      autoplay: effectivePlaying,
      seekMs: seekTarget,
      rate: options.playbackSpeed,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [communityLoaded, cardsById]);

  // Keep current UI meta in sync with the player queue.
  useEffect(() => {
    if (step !== 'play') return;
    const active = activeEntriesRef.current;
    if (active.length === 0 || entries !== active) return;
    const entry = entries[snapshot.index];
    if (!entry || !isCarQueueMeta(entry.meta)) return;
    const meta = entry.meta;

    if (lastActiveEntryIdRef.current !== entry.id) {
      const prevMeta = lastMetaRef.current;
      if (prevMeta && (prevMeta.storyId !== meta.storyId || prevMeta.chapterId !== meta.chapterId)) {
        markStoryListened(prevMeta.storyId);
      }
      const hadPreviousEntry = lastActiveEntryIdRef.current !== null;
      lastActiveEntryIdRef.current = entry.id;
      lastMetaRef.current = meta;
      setCurrentMeta(meta);
      if (hadPreviousEntry) setSeekMs(0);
    }

    if (snapshot.ended) {
      markStoryListened(meta.storyId);
      // No completion screen: return to the car mode start step.
      queueTokenRef.current += 1;
      activeEntriesRef.current = [];
      activeDraftsRef.current = [];
      lastActiveEntryIdRef.current = null;
      lastMetaRef.current = null;
      void playerStop();
      setStep('select');
      setPlaying(false);
      setCurrentMeta(null);
      setSeekMs(0);
    }
  }, [step, entries, snapshot.index, snapshot.ended, markStoryListened, playerStop]);

  // Reflect engine play/pause into the UI intent.
  useEffect(() => {
    if (step !== 'play') return;
    const active = activeEntriesRef.current;
    if (active.length === 0 || entries !== active) return;
    if (snapshot.ended) {
      setPlaying(false);
      return;
    }
    if (snapshot.playing !== prevSnapPlayingRef.current) {
      prevSnapPlayingRef.current = snapshot.playing;
      setPlaying(snapshot.playing);
    }
  }, [step, entries, snapshot.playing, snapshot.ended]);

  // Shadow / English / repeat pause countdown (mirrors #car-shadow-status).
  // Don't gate on snapshot.playing: native engines can report playing=false
  // during an inter-entry gap while gapRemainingMs is still counting down.
  const gapRemainingSnapshot = snapshot.gapRemainingMs ?? 0;
  const gapActive = step === 'play' && gapRemainingSnapshot > 0;

  useEffect(() => {
    if (!gapActive) {
      setGapDeadline(null);
      return;
    }
    setGapDeadline(Date.now() + gapRemainingSnapshot);
    setGapTick(Date.now());
  }, [gapActive, snapshot.index, gapRemainingSnapshot]);

  useEffect(() => {
    if (!gapActive) return;
    const id = window.setInterval(() => setGapTick(Date.now()), 100);
    return () => window.clearInterval(id);
  }, [gapActive]);

  // Persist checkpoint + progress position periodically.
  useEffect(() => {
    if (step !== 'play') return;
    const active = activeEntriesRef.current;
    if (active.length === 0 || entries !== active) return;
    const meta = currentMeta;
    if (!meta) return;
    const now = Date.now();

    const key = `${snapshot.index}:${playing ? 1 : 0}`;
    const shouldWriteCheckpoint =
      key !== lastCheckpointKeyRef.current || now - lastCheckpointWriteRef.current >= 1000;
    if (shouldWriteCheckpoint) {
      lastCheckpointKeyRef.current = key;
      lastCheckpointWriteRef.current = now;
      writeCarCheckpoint(meta, snapshot.positionMs, playing, language);
    }

    if (now - lastSeekProgressWriteRef.current >= 1000) {
      lastSeekProgressWriteRef.current = now;
      const pos = Math.max(0, Math.round(snapshot.positionMs));
      setSeekMs((prev) => (prev === pos ? prev : pos));
    }
  }, [step, entries, snapshot.index, snapshot.positionMs, playing, currentMeta]);

  // Stop playback when the page unmounts.
  useEffect(() => {
    return () => {
      queueTokenRef.current += 1;
      void playerStop();
    };
  }, [playerStop]);

  // Canonical URL mirror of all car state.
  const urlPlay = useMemo<CarPlayUrlState>(() => {
    const meta = currentMeta;
    return {
      storyIndex: meta?.storyIndex ?? initialPlayRef.current.storyIndex ?? 0,
      storyId: meta?.storyId ?? null,
      storyPlay: meta?.storyPlay ?? 1,
      chapterIndex: meta?.chapterIndex ?? 0,
      sentenceIndex: meta?.sentenceIndex ?? 0,
      seekMs,
      playing,
      finished: false,
    };
  }, [currentMeta, seekMs, playing]);

  useEffect(() => {
    if (!urlReady) return;
    const snapshotState: CarUrlSnapshot = {
      step,
      selectedStoryIds: selectedIds,
      ...options,
      play: urlPlay,
    };
    const params = buildCarParams(snapshotState);
    const nextQuery = params.toString();
    if (nextQuery !== searchParams.toString()) {
      setSearchParams(params, { replace: true });
    }
  }, [urlReady, step, selectedIds, options, urlPlay, searchParams, setSearchParams]);

  // Derived current story / chapter / sentence for the play UI.
  const currentStoryCard = currentMeta ? cardsById.get(currentMeta.storyId) ?? null : null;
  const currentStory: Story | null = currentStoryCard?.story ?? null;
  const storyChapters = useMemo(
    () => (currentStory ? playableStoryChapters(currentStory) : []),
    [currentStory],
  );
  const metaChapterIndex = currentMeta?.chapterIndex ?? 0;
  const currentChapter: Chapter | null = currentMeta
    ? storyChapters.find((chapter) => chapter.id === currentMeta.chapterId) ??
      storyChapters[metaChapterIndex] ??
      null
    : null;
  const chapterSentences = currentChapter ? currentChapter.sentences : [];
  const currentSentence =
    currentMeta && chapterSentences.length > 0
      ? chapterSentences.find((sentence) => sentence.id === currentMeta.sentenceId) ??
        chapterSentences[currentMeta.sentenceIndex] ??
        null
      : null;

  const storyIndex = currentMeta?.storyIndex ?? urlPlay.storyIndex;
  const playlistLength = selectedCards.length || selectedIds.length || 1;
  const chapterIndex = currentMeta?.chapterIndex ?? metaChapterIndex;
  const chapterCount = currentMeta?.chapterCount ?? storyChapters.length;
  const sentenceIndex = currentMeta?.sentenceIndex ?? 0;
  const sentenceCount = currentMeta?.sentenceCount ?? chapterSentences.length;

  const canPrevSentence =
    step === 'play' &&
    currentMeta != null &&
    sentenceTarget(storyChapters, chapterIndex, sentenceIndex, -1) != null;
  const canNextSentence =
    step === 'play' &&
    currentMeta != null &&
    sentenceTarget(storyChapters, chapterIndex, sentenceIndex, 1) != null;
  const canPrevStory = step === 'play' && storyIndex > 0;
  const canNextStory =
    step === 'play' && storyIndex < playlistLength - 1;

  const sentenceData = useMemo<CarPlaySentenceData[]>(() => {
    if (!currentChapter) return [];
    return currentChapter.sentences.map((sentence) => {
      const timing = sentenceTiming(sentence);
      const enKey = sentence.englishAudioKey || '';
      return {
        id: sentence.id,
        startMs: timing.startMs,
        endMs: timing.endMs,
        boundaryMs: timing.boundaryMs,
        pausePoints: timing.pausePoints,
        enText: sentence.enText || '',
        enAudioKey: enKey,
        enAudioUrl: enKey ? mediaUrl(enKey) : '',
      };
    });
  }, [currentChapter]);

  const preloadUrls = useMemo<string[]>(() => {
    if (!currentChapter) return [];
    const keys = new Set<string>();
    const currentKey = currentChapter.audioKey || '';
    const addKey = (key: string | null | undefined) => {
      if (typeof key === 'string' && key.trim() !== '' && key !== currentKey) {
        keys.add(key);
      }
    };
    const nextChapter = storyChapters[chapterIndex + 1];
    if (nextChapter?.audioKey) addKey(nextChapter.audioKey);
    else if (options.repeatStory && currentMeta && currentMeta.storyPlay < currentMeta.storyPlayTotal) {
      const first = storyChapters[0];
      if (first?.audioKey) addKey(first.audioKey);
    }
    const nextSelectedStory = selectedCards
      .slice(storyIndex + 1)
      .map((card) => card.story)
      .find((story) => playableStoryChapters(story).length > 0);
    if (nextSelectedStory) {
      const firstChapter = playableStoryChapters(nextSelectedStory)[0];
      if (firstChapter?.audioKey) addKey(firstChapter.audioKey);
    }
    return Array.from(keys).map((key) => mediaUrl(key));
  }, [currentChapter, storyChapters, chapterIndex, options.repeatStory, currentMeta, selectedCards, storyIndex]);

  // Selection handlers.
  function handleToggleStory(storyId: number) {
    setSelectedIds((prev) =>
      prev.includes(storyId) ? prev.filter((id) => id !== storyId) : [...prev, storyId],
    );
  }

  function handleToggleCategory(level: number) {
    const ids = storyIdsForLevel(availableCards, level);
    if (ids.length === 0) return;
    setSelectedIds((prev) => {
      const allSelected = ids.every((id) => prev.includes(id));
      if (allSelected) return prev.filter((id) => !ids.includes(id));
      const next = [...prev];
      for (const id of ids) {
        if (!next.includes(id)) next.push(id);
      }
      return next;
    });
  }

  function handleClearSelection() {
    setSelectedIds([]);
  }

  function handleContinue() {
    if (selectedIds.length === 0) return;
    setStep('options');
  }

  function handleBackToSelect() {
    setStep('select');
  }

  function handleStart() {
    if (selectedCards.length === 0) return;
    const drafts = buildSelectionDrafts(selectedCards);
    if (drafts.length === 0) {
      pushFlash('error', 'Those stories have no audio to play in car mode.');
      return;
    }
    void startQueueFromDrafts(drafts, 0, {
      autoplay: true,
      seekMs: 0,
      rate: options.playbackSpeed,
    });
  }

  function handleChangeStories() {
    queueTokenRef.current += 1;
    activeEntriesRef.current = [];
    activeDraftsRef.current = [];
    lastActiveEntryIdRef.current = null;
    lastMetaRef.current = null;
    void playerStop();
    setStep('select');
    setPlaying(false);
    setCurrentMeta(null);
    setSeekMs(0);
  }

  function findEntryIndex(predicate: (meta: CarQueueMeta) => boolean): number {
    const active = activeEntriesRef.current;
    if (active.length > 0) {
      return active.findIndex((entry) => isCarQueueMeta(entry.meta) && predicate(entry.meta));
    }
    const drafts = activeDraftsRef.current;
    return drafts.findIndex((draft) => predicate(draft.meta));
  }

  async function jumpToQueueIndex(targetIndex: number, autoplay: boolean) {
    if (targetIndex < 0) return;
    const active = activeEntriesRef.current;
    if (active.length > 0) {
      if (targetIndex >= active.length) return;
      const meta = active[targetIndex].meta;
      if (!isCarQueueMeta(meta)) return;
      setCurrentMeta(meta);
      setSeekMs(0);
      setSeekRequest((r) => r + 1);
      await playQueue(active, targetIndex, {
        rate: options.playbackSpeed,
        autoplay,
      });
      return;
    }
    const drafts = activeDraftsRef.current;
    if (targetIndex >= drafts.length) return;
    void startQueueFromDrafts(drafts, targetIndex, {
      autoplay,
      seekMs: 0,
      rate: options.playbackSpeed,
    });
  }

  function handlePrevSentence() {
    if (!currentMeta) return;
    const target = sentenceTarget(storyChapters, chapterIndex, sentenceIndex, -1);
    if (!target) return;
    const idx = findEntryIndex(
      (m) =>
        m.storyIndex === currentMeta.storyIndex &&
        m.storyPlay === currentMeta.storyPlay &&
        m.chapterIndex === target.chapterIndex &&
        m.sentenceIndex === target.sentenceIndex &&
        m.kind === 'zh' &&
        m.repeatIndex === 0,
    );
    if (idx >= 0) void jumpToQueueIndex(idx, playing);
  }

  function handleNextSentence() {
    if (!currentMeta) return;
    const target = sentenceTarget(storyChapters, chapterIndex, sentenceIndex, 1);
    if (!target) return;
    const idx = findEntryIndex(
      (m) =>
        m.storyIndex === currentMeta.storyIndex &&
        m.storyPlay === currentMeta.storyPlay &&
        m.chapterIndex === target.chapterIndex &&
        m.sentenceIndex === target.sentenceIndex &&
        m.kind === 'zh' &&
        m.repeatIndex === 0,
    );
    if (idx >= 0) void jumpToQueueIndex(idx, playing);
  }

  function handleJumpStory(delta: -1 | 1) {
    if (!currentMeta) return;
    const targetStoryIndex = currentMeta.storyIndex + delta;
    if (targetStoryIndex < 0 || targetStoryIndex >= playlistLength) return;
    const idx = findEntryIndex(
      (m) =>
        m.storyIndex === targetStoryIndex &&
        m.storyPlay === 1 &&
        m.kind === 'zh' &&
        m.repeatIndex === 0,
    );
    if (idx >= 0) void jumpToQueueIndex(idx, playing);
  }

  async function handleTogglePlay() {
    if (playing) {
      setPlaying(false);
      try {
        await playerPause();
      } catch {
        /* ignore */
      }
    } else {
      setPlaying(true);
      try {
        await playerPlay();
      } catch {
        /* ignore */
      }
    }
  }

  const title =
    step === 'select' ? 'Select stories' : step === 'options' ? 'Set up playback' : 'Now playing';

  const gapRemainingUi = gapActive
    ? gapDeadline != null
      ? Math.max(0, gapDeadline - gapTick)
      : gapRemainingSnapshot
    : 0;
  const shadowStatus =
    gapActive && gapRemainingUi > 0
      ? `Pause · ${Math.max(1, Math.ceil(gapRemainingUi / 1000))}s`
      : playing && currentMeta?.kind === 'en'
        ? 'English'
        : null;
  const mediaTitle = currentStory ? currentStory.titleEn || currentStory.titleZh || 'Car mode' : 'Car mode';
  const mediaArtist = carMediaArtist(
    storyIndex,
    playlistLength,
    currentChapter,
    chapterIndex,
    Math.max(chapterCount, 1),
  );

  return (
    <AppShell
      activeNav="library"
      hideNav={step === 'play'}
      hideFooter
      mainClass="mx-auto w-full max-w-2xl flex-1 px-3 pb-36 pt-3 sm:px-5"
    >
      <div id="car-mode-page" data-step={step} className="space-y-5">
        <header className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <Link
              id="car-mode-home-link"
              to={languagePath(language, '/car-mode')}
              className="flex size-10 shrink-0 items-center justify-center rounded-full border border-base-300/70 bg-base-200/60 text-base-content/70 transition-colors hover:bg-base-300 hover:text-base-content"
              aria-label="Back to car mode"
            >
              <Icon name="hero-arrow-left" className="size-5" />
            </Link>
            <div className="min-w-0">
              <p className="truncate text-[0.68rem] font-semibold uppercase tracking-[0.2em] text-primary">
                Car mode
              </p>
              <h1 id="car-mode-title" className="truncate text-2xl font-semibold tracking-tight">
                {title}
              </h1>
            </div>
          </div>
        </header>

        {step === 'select' && (
          <CarSelectStep
                language={language}
            cards={availableCards}
            selectedIds={selectedIds}
            onToggleStory={handleToggleStory}
            onToggleCategory={handleToggleCategory}
            onClearSelection={handleClearSelection}
            onContinue={handleContinue}
          />
        )}

        {step === 'options' && (
          <CarOptionsStep
                language={language}
            options={options}
            selectedCount={selectedIds.length}
            onBack={handleBackToSelect}
            onChange={updateOption}
            onStart={handleStart}
          />
        )}

        {step === 'play' && (
          <CarPlayStep
            storyIndex={storyIndex}
            playlistLength={playlistLength}
            storyPlayNumber={currentMeta?.storyPlay ?? 1}
            storyPlayTotal={
              currentMeta?.storyPlayTotal ?? (options.repeatStory ? options.repeatStoryCount : 1)
            }
            chapterIndex={chapterIndex}
            chapterCount={Math.max(chapterCount, 1)}
            sentenceIndex={sentenceIndex}
            sentenceCount={Math.max(sentenceCount, 1)}
            storyTitle={currentStory ? currentStory.titleEn || currentStory.titleZh || '' : ''}
            storySubtitle={currentStory?.titleZh || ''}
            sentenceZh={currentSentence?.zhText || ''}
            sentencePinyin={
              languageConfig(language).features.readingAid ? currentSentence?.pinyin || '' : ''
            }
            sentenceEn={currentSentence?.enText || ''}
            shadowStatus={shadowStatus}
            playing={playing}
            canPrevStory={canPrevStory}
            canNextStory={canNextStory}
            canPrevSentence={canPrevSentence}
            canNextSentence={canNextSentence}
            onExit={handleChangeStories}
            onPrevStory={() => handleJumpStory(-1)}
            onNextStory={() => handleJumpStory(1)}
            onPrevSentence={handlePrevSentence}
            onNextSentence={handleNextSentence}
            onTogglePlay={() => void handleTogglePlay()}
            audioUrl={currentChapter?.audioKey ? mediaUrl(currentChapter.audioKey) : ''}
            chapterId={currentChapter?.id ?? currentMeta?.chapterId}
            storyId={currentStory?.id ?? currentMeta?.storyId}
            seekMs={seekMs}
            seekRequest={seekRequest}
            shadowEnabled={options.shadowEnabled}
            shadowMode={options.shadowMode}
            englishPauseSeconds={options.englishPauseSeconds}
            shadowPauseSeconds={options.shadowPauseSeconds}
            repeatSentence={options.repeatSentence}
            repeatPauseSeconds={options.repeatPauseSeconds}
            playbackSpeed={options.playbackSpeed}
            mediaTitle={mediaTitle}
            mediaArtist={mediaArtist}
            mediaAlbum="BornFluent"
            sentenceData={sentenceData}
            preloadUrls={preloadUrls}
          />
        )}
      </div>
    </AppShell>
  );
}

