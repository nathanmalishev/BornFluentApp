import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { Icon } from '../components/Icon';
import { useApp } from '../lib/store';
import { usePlayer } from '../lib/audio/PlayerProvider';
import { languageConfig, languagePath } from '../lib/languages';
import { entryDisplay } from '../lib/script';
import {
  parsePauseSeconds,
  parseSpeed,
  pausePreset,
} from '../lib/readerHelpers';
import type { QueueEntry } from '../lib/audio/engine';
import { formatDefinitions } from '../components/vocab/vocabShared';
import { VocabCarSelectStep } from '../components/vocab/VocabCarSelectStep';
import { VocabCarOptionsStep } from '../components/vocab/VocabCarOptionsStep';
import { VocabCarPlayStep } from '../components/vocab/VocabCarPlayStep';
import {
  buildVocabCarQueue,
  isVocabCarQueueMeta,
  orderVocabCarWords,
  resolveVocabCarQueue,
  type VocabCarOptionsState,
  type VocabCarQueueDraft,
  type VocabCarQueueMeta,
  type VocabCarWord,
} from '../components/vocab/vocabCarQueue';

type VocabCarStep = 'select' | 'options' | 'play';

export function VocabCarPage() {
  const {
    wordProgress,
    dictionary,
    tags,
    settings,
    language,
    markWord,
    pushFlash,
  } = useApp();
  const {
    snapshot,
    entries,
    playQueue,
    play: playerPlay,
    pause: playerPause,
    stop: playerStop,
  } = usePlayer();

  const [options, setOptions] = useState<VocabCarOptionsState>(() => {
    const pauseSeconds = parsePauseSeconds(settings.shadowPauseSeconds) ?? 3;
    const playbackSpeed = parseSpeed(settings.playbackSpeed) ?? 1;
    return {
      pauseSeconds,
      pauseCustom: !pausePreset(pauseSeconds),
      englishMode: false,
      englishPauseSeconds: pauseSeconds,
      englishPauseCustom: !pausePreset(pauseSeconds),
      repeatWord: false,
      shuffle: false,
      playbackSpeed,
    };
  });

  const tagById = useMemo(() => {
    const map = new Map<number, string>();
    for (const tag of tags) map.set(tag.id, tag.name);
    return map;
  }, [tags]);

  const rows = useMemo<VocabCarWord[]>(() => {
    return Object.values(wordProgress)
      .map<VocabCarWord | null>((progress) => {
        const entry = dictionary.byId.get(progress.dictionaryEntryId);
        if (!entry) return null;
        const audioKey =
          typeof entry.audioKey === 'string' ? entry.audioKey.trim() : '';
        const rawTagIds = Array.isArray(progress.tagIds) ? progress.tagIds : [];
        const tagIds = rawTagIds.filter((id) => tagById.has(id));
        const tagNames = tagIds.map((id) => tagById.get(id) as string);
        return {
          dictionaryEntryId: entry.id,
          entry,
          displayWord: entryDisplay(
            entry,
            language === 'zh' ? settings.script : 'simplified',
            language,
          ),
          pinyin: entry.pinyin || '',
          definition: formatDefinitions(entry.definitions),
          status: progress.status,
          tagIds,
          tagNames,
          hskLevel: entry.hskLevel,
          audioKey,
        };
      })
      .filter((row): row is VocabCarWord => row !== null)
      .sort((a, b) => {
        const ua = wordProgress[String(a.dictionaryEntryId)]?.updatedAt || '';
        const ub = wordProgress[String(b.dictionaryEntryId)]?.updatedAt || '';
        if (ua !== ub) return ub.localeCompare(ua);
        return b.dictionaryEntryId - a.dictionaryEntryId;
      });
  }, [wordProgress, dictionary, tagById, settings.script, language]);

  const [step, setStep] = useState<VocabCarStep>('select');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [currentMeta, setCurrentMeta] = useState<VocabCarQueueMeta | null>(null);
  const [playing, setPlaying] = useState(false);

  const queueTokenRef = useRef(0);
  const activeEntriesRef = useRef<QueueEntry[]>([]);
  const activeDraftsRef = useRef<VocabCarQueueDraft[]>([]);
  const lastActiveEntryIdRef = useRef<string | null>(null);
  const prevSnapPlayingRef = useRef(false);

  // Pause countdown mirroring Car Mode's gap status pill.
  const gapRemainingSnapshot = snapshot.gapRemainingMs ?? 0;
  const gapActive = step === 'play' && gapRemainingSnapshot > 0;
  const [gapDeadline, setGapDeadline] = useState<number | null>(null);
  const [gapTick, setGapTick] = useState<number>(() => Date.now());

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

  async function startQueueFromRows(
    selectedRows: VocabCarWord[],
    startWordIndex: number,
  ): Promise<void> {
    const ordered = orderVocabCarWords(selectedRows, options.shuffle);
    const drafts = buildVocabCarQueue(ordered, {
      pauseSeconds: options.pauseSeconds,
      repeatWord: options.repeatWord,
      englishMode: options.englishMode,
      englishPauseSeconds: options.englishPauseSeconds,
    });
    if (drafts.length === 0) {
      pushFlash('error', 'Those words have no audio to play in vocab car mode.');
      return;
    }

    const token = ++queueTokenRef.current;
    activeDraftsRef.current = drafts;
    activeEntriesRef.current = [];
    lastActiveEntryIdRef.current = null;
    prevSnapPlayingRef.current = false;

    let startIndex = drafts.findIndex(
      (draft) =>
        draft.meta.clip !== 'en' &&
        draft.meta.wordIndex === startWordIndex &&
        draft.meta.repeatIndex === 0,
    );
    if (startIndex < 0) {
      startIndex = drafts.findIndex(
        (draft) => draft.meta.clip !== 'en' && draft.meta.repeatIndex === 0,
      );
    }
    if (startIndex < 0) startIndex = 0;

    setStep('play');
    setCurrentMeta(drafts[startIndex].meta);
    setPlaying(true);

    const resolved = await resolveVocabCarQueue(drafts);
    if (token !== queueTokenRef.current) return;
    activeEntriesRef.current = resolved;
    await playQueue(resolved, startIndex, {
      rate: options.playbackSpeed,
      autoplay: true,
    });
  }

  // Keep current word metadata in sync with the player queue.
  useEffect(() => {
    if (step !== 'play') return;
    const active = activeEntriesRef.current;
    if (active.length === 0 || entries !== active) return;
    const entry = entries[snapshot.index];
    if (!entry || !isVocabCarQueueMeta(entry.meta)) return;
    const meta = entry.meta;

    if (lastActiveEntryIdRef.current !== entry.id) {
      lastActiveEntryIdRef.current = entry.id;
      setCurrentMeta(meta);
    }

    if (snapshot.ended) {
      queueTokenRef.current += 1;
      activeEntriesRef.current = [];
      activeDraftsRef.current = [];
      lastActiveEntryIdRef.current = null;
      void playerStop();
      setStep('select');
      setPlaying(false);
      setCurrentMeta(null);
    }
  }, [step, entries, snapshot.index, snapshot.ended, playerStop]);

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

  // Stop playback when the page unmounts.
  useEffect(() => {
    return () => {
      queueTokenRef.current += 1;
      void playerStop();
    };
  }, [playerStop]);

  function clearQueueState() {
    queueTokenRef.current += 1;
    activeEntriesRef.current = [];
    activeDraftsRef.current = [];
    lastActiveEntryIdRef.current = null;
    void playerStop();
    setPlaying(false);
    setCurrentMeta(null);
  }

  function handleToggleWord(entryId: number) {
    setSelectedIds((prev) =>
      prev.includes(entryId)
        ? prev.filter((id) => id !== entryId)
        : [...prev, entryId],
    );
  }

  function handleSelectWords(entryIds: number[]) {
    setSelectedIds((prev) => {
      const next = [...prev];
      for (const id of entryIds) {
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
    const selectedRows = selectedIds
      .map((id) => rows.find((row) => row.dictionaryEntryId === id))
      .filter((row): row is VocabCarWord => !!row && row.audioKey !== '');
    if (selectedRows.length === 0) {
      pushFlash('error', 'Those words have no audio to play in vocab car mode.');
      return;
    }
    void startQueueFromRows(selectedRows, 0);
  }

  function handleExit() {
    clearQueueState();
    setStep('select');
  }

  function findQueueIndex(
    predicate: (meta: VocabCarQueueMeta) => boolean,
  ): number {
    const active = activeEntriesRef.current;
    if (active.length > 0) {
      return active.findIndex(
        (entry) => isVocabCarQueueMeta(entry.meta) && predicate(entry.meta),
      );
    }
    const drafts = activeDraftsRef.current;
    return drafts.findIndex((draft) => predicate(draft.meta));
  }

  async function jumpToWord(targetWordIndex: number, autoplay: boolean) {
    if (targetWordIndex < 0) return;
    const active = activeEntriesRef.current;
    if (active.length > 0) {
      const index = findQueueIndex(
        (meta) =>
          meta.clip !== 'en' &&
          meta.wordIndex === targetWordIndex &&
          meta.repeatIndex === 0,
      );
      if (index < 0) return;
      const meta = active[index]?.meta;
      if (isVocabCarQueueMeta(meta)) setCurrentMeta(meta);
      await playQueue(active, index, {
        rate: options.playbackSpeed,
        autoplay,
      });
      return;
    }
    const drafts = activeDraftsRef.current;
    const index = drafts.findIndex(
      (draft) =>
        draft.meta.clip !== 'en' &&
        draft.meta.wordIndex === targetWordIndex &&
        draft.meta.repeatIndex === 0,
    );
    if (index < 0) return;
    const token = queueTokenRef.current;
    const resolved = await resolveVocabCarQueue(drafts);
    if (token !== queueTokenRef.current) return;
    activeEntriesRef.current = resolved;
    const meta = resolved[index]?.meta;
    if (isVocabCarQueueMeta(meta)) setCurrentMeta(meta);
    await playQueue(resolved, index, {
      rate: options.playbackSpeed,
      autoplay,
    });
  }

  function handlePrevWord() {
    if (!currentMeta) return;
    if (currentMeta.wordIndex <= 0) return;
    void jumpToWord(currentMeta.wordIndex - 1, playing);
  }

  function handleNextWord() {
    if (!currentMeta) return;
    if (currentMeta.wordIndex >= currentMeta.wordCount - 1) return;
    void jumpToWord(currentMeta.wordIndex + 1, playing);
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

  const currentWord = useMemo<VocabCarWord | null>(() => {
    if (!currentMeta) return null;
    const entry = dictionary.byId.get(currentMeta.dictionaryEntryId);
    if (!entry) return null;
    const progress = wordProgress[String(currentMeta.dictionaryEntryId)];
    let tagIds: number[];
    let tagNames: string[];
    if (progress) {
      const rawTagIds = Array.isArray(progress.tagIds) ? progress.tagIds : [];
      tagIds = rawTagIds.filter((id) => tagById.has(id));
      tagNames = tagIds.map((id) => tagById.get(id) as string);
    } else {
      tagIds = currentMeta.tagIds;
      tagNames = currentMeta.tagNames;
    }
    return {
      dictionaryEntryId: entry.id,
      entry,
      displayWord: entryDisplay(
        entry,
        language === 'zh' ? settings.script : 'simplified',
        language,
      ),
      pinyin: entry.pinyin || '',
      definition: formatDefinitions(entry.definitions),
      status: progress?.status ?? currentMeta.status,
      tagIds,
      tagNames,
      hskLevel: entry.hskLevel,
      audioKey: currentMeta.mediaKey,
    };
  }, [
    currentMeta,
    dictionary,
    wordProgress,
    tagById,
    settings.script,
    language,
  ]);

  const wordIndex = currentMeta?.wordIndex ?? 0;
  const wordCount = currentMeta?.wordCount ?? 0;
  const canPrevWord = step === 'play' && currentMeta != null && wordIndex > 0;
  const canNextWord =
    step === 'play' && currentMeta != null && wordIndex < wordCount - 1;

  const gapRemainingUi = gapActive
    ? gapDeadline != null
      ? Math.max(0, gapDeadline - gapTick)
      : gapRemainingSnapshot
    : 0;
  const pauseStatus =
    gapActive && gapRemainingUi > 0
      ? `Next word in ${Math.max(1, Math.ceil(gapRemainingUi / 1000))}s`
      : currentMeta?.clip === 'en' && playing
        ? 'English'
        : null;

  const title =
    step === 'select'
      ? 'Select words'
      : step === 'options'
        ? 'Set up playback'
        : 'Now playing';

  return (
    <AppShell
      activeNav="vocab"
      hideNav={step === 'play'}
      hideFooter
      mainClass="mx-auto w-full max-w-2xl flex-1 px-3 pb-36 pt-3 sm:px-5"
    >
      <div id="vocab-car-page" data-step={step} className="space-y-5">
        <header className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <Link
              id="vocab-car-home-link"
              to={languagePath(language, '/vocab')}
              className="flex size-10 shrink-0 items-center justify-center rounded-full border border-base-300/70 bg-base-200/60 text-base-content/70 transition-colors hover:bg-base-300 hover:text-base-content"
              aria-label="Back to vocabulary"
            >
              <Icon name="hero-arrow-left" className="size-5" />
            </Link>
            <div className="min-w-0">
              <p className="truncate text-[0.68rem] font-semibold uppercase tracking-[0.2em] text-primary">
                Vocab car mode
              </p>
              <h1
                id="vocab-car-title"
                className="truncate text-2xl font-semibold tracking-tight"
              >
                {title}
              </h1>
            </div>
          </div>
        </header>

        {step === 'select' && (
          <VocabCarSelectStep
            rows={rows}
            selectedIds={selectedIds}
            tags={tags}
            language={language}
            onToggleWord={handleToggleWord}
            onSelectWords={handleSelectWords}
            onClearSelection={handleClearSelection}
            onContinue={handleContinue}
          />
        )}

        {step === 'options' && (
          <VocabCarOptionsStep
            options={options}
            selectedCount={selectedIds.length}
            onBack={handleBackToSelect}
            onChange={(patch) => setOptions((prev) => ({ ...prev, ...patch }))}
            onStart={handleStart}
            language={language}
          />
        )}

        {step === 'play' && (
          <VocabCarPlayStep
            word={currentWord}
            wordIndex={wordIndex}
            wordCount={wordCount}
            repeatIndex={currentMeta?.repeatIndex ?? 0}
            repeatTotal={currentMeta?.repeatTotal ?? 1}
            playing={playing}
            pauseStatus={pauseStatus}
            canPrevWord={canPrevWord}
            canNextWord={canNextWord}
            pauseSeconds={options.pauseSeconds}
            englishMode={options.englishMode}
            englishPauseSeconds={options.englishPauseSeconds}
            clip={currentMeta?.clip ?? 'word'}
            repeatWord={options.repeatWord}
            shuffle={options.shuffle}
            showReadingAid={languageConfig(language).features.readingAid}
            playbackSpeed={options.playbackSpeed}
            onExit={handleExit}
            onPrevWord={handlePrevWord}
            onNextWord={handleNextWord}
            onTogglePlay={() => void handleTogglePlay()}
            onMarkKnown={() => {
              if (currentMeta) markWord(currentMeta.dictionaryEntryId, 'known');
            }}
            onMarkPractice={() => {
              if (currentMeta) markWord(currentMeta.dictionaryEntryId, 'needs_practice');
            }}
          />
        )}
      </div>
    </AppShell>
  );
}
