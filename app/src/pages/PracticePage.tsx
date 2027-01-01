import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { Icon } from '../components/Icon';
import { api, mediaUrl } from '../lib/api';
import { playSentenceClip, playWordClip, stopClip } from '../lib/audio/clipPlayer';
import { toneClass, toneOf } from '../lib/readerHelpers';
import { entryDisplay, sentenceDisplay } from '../lib/script';
import { useApp } from '../lib/store';
import type { DictionaryEntry } from '../lib/types';
import { PitchChart, type RecordingDetail } from '../components/practice/PitchChart';
import { PracticeRecorder } from '../components/practice/PracticeRecorder';
import { PracticeResultView } from '../components/practice/PracticeResult';
import type { F0Contour } from '../components/practice/f0';
import type { PracticeItem, PracticeMode, PracticeSentenceItem } from '../components/practice/practiceData';
import {
  PRACTICE_URL_PARAM_KEYS,
  definitionsText,
  itemIdOf,
  loadPracticeSentences,
  loadPracticeWords,
  normalizeSearchParams,
  parseId,
  parseLevel,
  parseMode,
  practiceSearchParams,
  recordsEqual,
  resolveIndex,
  sentenceChapterPosition,
  sentenceHskLevel,
  sentenceStoryTitle,
  setSummary,
  setupPath,
} from '../components/practice/practiceData';
import type { PracticeResult } from '../components/practice/practiceTypes';

function attemptMatchesItem(
  mode: PracticeMode,
  item: PracticeItem,
  result: PracticeResult,
): boolean {
  if (mode === 'words') {
    if (result.kind && result.kind !== 'word') return false;
    const entry = item as DictionaryEntry;
    if (typeof result.dictionary_entry_id === 'number' && result.dictionary_entry_id !== entry.id) {
      return false;
    }
    if (typeof result.text === 'string' && result.text !== entry.simplified) return false;
    return true;
  }
  const sentenceItem = item as PracticeSentenceItem;
  if (result.kind && result.kind !== 'sentence') return false;
  if (
    typeof result.sentence_id === 'number' &&
    result.sentence_id !== sentenceItem.sentence.id
  ) {
    return false;
  }
  if (typeof result.text === 'string' && result.text !== sentenceItem.sentence.zhText) {
    return false;
  }
  return true;
}

export function PracticePage() {
  const { catalog, dictionary, settings, online, recordActivity, language } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const offlineSpeakingUnavailable = !online;

  const [assessmentEnabled, setAssessmentEnabled] = useState(false);
  const [attemptState, setAttemptState] = useState<{
    key: string;
    attemptId: number;
    result: PracticeResult;
  } | null>(null);
  const [invalidAttempt, setInvalidAttempt] = useState<{ key: string; param: number } | null>(null);
  const attemptLoadRef = useRef<{ key: string; param: number } | null>(null);
  const [recorderNonce, setRecorderNonce] = useState(0);
  const [recordingDetail, setRecordingDetail] = useState<RecordingDetail | null>(null);
  const [contour, setContour] = useState<F0Contour | null>(null);

  const mode = parseMode(searchParams.get('mode'));
  const level = parseLevel(searchParams.get('level'), 1) ?? 1;

  const items: PracticeItem[] = useMemo(
    () => (mode === 'words' ? loadPracticeWords(dictionary, level) : loadPracticeSentences(catalog, level)),
    [catalog, dictionary, mode, level],
  );
  const itemIds = useMemo(() => items.map((item) => itemIdOf(mode, item)), [items, mode]);
  const index = resolveIndex(itemIds, parseId(searchParams.get('id')));
  const currentItem = index !== null ? items[index] : null;
  const currentItemId = currentItem ? itemIdOf(mode, currentItem) : null;
  const itemCount = items.length;
  const hasPrev = index !== null && index > 0;
  const hasNext = index !== null && index < itemCount - 1;
  const currentKey = currentItem ? `${mode}:${level}:${currentItemId}` : null;

  const attemptParam = parseId(searchParams.get('attempt'));
  const activeAttempt =
    attemptState &&
    attemptState.key === currentKey &&
    attemptState.attemptId === attemptParam
      ? attemptState
      : null;
  const result = activeAttempt?.result ?? null;
  const attemptId = activeAttempt?.attemptId ?? null;

  const detailsParam = searchParams.get('details') === 'true';
  const detailsOpen = Boolean(activeAttempt && detailsParam);

  const invalidMatches =
    invalidAttempt !== null &&
    invalidAttempt.key === currentKey &&
    invalidAttempt.param === attemptParam;
  const urlAttempt =
    activeAttempt?.attemptId ??
    (attemptParam !== null && !invalidMatches ? attemptParam : null);
  const urlDetails = detailsParam && urlAttempt !== null;

  // Practice runtime config (assessment enabled). Speaking assessment needs
  // the server, so it is disabled only when the device is actually offline.
  useEffect(() => {
    if (offlineSpeakingUnavailable) {
      setAssessmentEnabled(false);
      return;
    }
    let cancelled = false;
    api
      .practiceConfig()
      .then((config) => {
        if (!cancelled) setAssessmentEnabled(config?.enabled === true);
      })
      .catch(() => {
        if (!cancelled) setAssessmentEnabled(false);
      });
    return () => {
      cancelled = true;
    };
  }, [offlineSpeakingUnavailable]);

  // Restore attempt result from the URL (`attempt` param).
  useEffect(() => {
    if (attemptParam === null || !currentItem || currentKey === null) {
      attemptLoadRef.current = null;
      setInvalidAttempt(null);
      return;
    }
    if (activeAttempt && activeAttempt.attemptId === attemptParam) {
      attemptLoadRef.current = null;
      setInvalidAttempt(null);
      return;
    }
    const guardKey = `${currentKey}:${attemptParam}`;
    if (invalidAttempt && invalidAttempt.key === currentKey && invalidAttempt.param === attemptParam) {
      return;
    }
    if (attemptLoadRef.current?.key === guardKey) return;
    attemptLoadRef.current = { key: guardKey, param: attemptParam };

    let cancelled = false;
    const itemRef = currentItem;
    const loadKey = currentKey;
    api
      .practiceAttempt(attemptParam)
      .then((response) => {
        if (cancelled) return;
        if (attemptLoadRef.current?.key === guardKey) attemptLoadRef.current = null;
        const loadedResult = response?.result as PracticeResult | undefined;
        const loadedId =
          typeof response?.attempt_id === 'number' ? response.attempt_id : attemptParam;
        if (loadedResult && attemptMatchesItem(mode, itemRef, loadedResult)) {
          setAttemptState({ key: loadKey, attemptId: loadedId, result: loadedResult });
          setInvalidAttempt(null);
        } else {
          setAttemptState(null);
          setInvalidAttempt({ key: loadKey, param: attemptParam });
        }
      })
      .catch(() => {
        if (cancelled) return;
        if (attemptLoadRef.current?.key === guardKey) attemptLoadRef.current = null;
        setAttemptState(null);
        setInvalidAttempt({ key: loadKey, param: attemptParam });
      });

    return () => {
      cancelled = true;
      if (attemptLoadRef.current?.key === guardKey) attemptLoadRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attemptParam, currentKey, mode, activeAttempt?.attemptId, invalidAttempt]);

  // Canonicalize URL params like PracticeLive.handle_params.
  useEffect(() => {
    const expected = practiceSearchParams({
      mode,
      level,
      id: currentItemId,
      attempt: urlAttempt,
      details: urlDetails,
    });
    const expectedRecord: Record<string, string> = {};
    for (const key of PRACTICE_URL_PARAM_KEYS) {
      const value = expected.get(key);
      if (value !== null && value !== '') expectedRecord[key] = value;
    }
    const normalized = normalizeSearchParams(searchParams, PRACTICE_URL_PARAM_KEYS);
    if (!recordsEqual(normalized, expectedRecord)) {
      setSearchParams(expected, { replace: true });
    }
  }, [searchParams, mode, level, currentItemId, urlAttempt, urlDetails, setSearchParams]);

  // Clear transient recording/chart state when the practice item changes.
  useEffect(() => {
    setRecordingDetail(null);
    setContour(null);
    stopClip();
  }, [currentKey]);

  const playModel = useCallback(() => {
    if (!currentItem) return;
    if (mode === 'words') {
      void playWordClip(currentItem as DictionaryEntry, { rate: settings.playbackSpeed });
    } else {
      const item = currentItem as PracticeSentenceItem;
      void playSentenceClip(item.sentence, item.chapter, { rate: settings.playbackSpeed });
    }
  }, [mode, currentItem, settings.playbackSpeed]);
  const playModelRef = useRef(playModel);
  playModelRef.current = playModel;

  // Equivalent to the reference `practice:play-model` window listener.
  useEffect(() => {
    const handler = () => playModelRef.current();
    window.addEventListener('practice:play-model', handler);
    return () => window.removeEventListener('practice:play-model', handler);
  }, []);

  const chartPayload = useMemo(() => {
    if (!activeAttempt) return null;
    const chart = activeAttempt.result?.chart;
    if (!chart || typeof chart !== 'object') return null;
    return { ...chart, attempt_id: activeAttempt.attemptId };
  }, [activeAttempt]);

  const wordEntry = mode === 'words' && currentItem ? (currentItem as DictionaryEntry) : null;
  const sentenceItem =
    mode === 'sentences' && currentItem ? (currentItem as PracticeSentenceItem) : null;

  const wordHasAudio = Boolean(wordEntry?.audioKey);
  const sentenceHasAudio = Boolean(
    sentenceItem && (sentenceItem.sentence.audioKey || sentenceItem.chapter.audioKey),
  );
  const wordModelAudioSrc = wordEntry?.audioKey ? mediaUrl(wordEntry.audioKey) : undefined;
  const sentenceModelAudioSrc = sentenceItem
    ? sentenceItem.sentence.audioKey
      ? mediaUrl(sentenceItem.sentence.audioKey)
      : sentenceItem.chapter.audioKey
        ? mediaUrl(sentenceItem.chapter.audioKey)
        : undefined
    : undefined;
  const wordPinyinToneClass =
    wordEntry && settings.toneColors === true
      ? toneClass(toneOf(wordEntry.pinyin, language), language)
      : null;
  const sentencePinyinVisible = Boolean(
    sentenceItem &&
      ['smart', 'full'].includes(settings.pinyinMode) &&
      typeof sentenceItem.sentence.pinyin === 'string' &&
      sentenceItem.sentence.pinyin.trim() !== '',
  );

  function handleAttempt(attemptIdValue: number, resultValue: PracticeResult) {
    if (currentKey === null || currentItemId === null) return;
    setAttemptState({ key: currentKey, attemptId: attemptIdValue, result: resultValue });
    const overall =
      typeof resultValue.scores?.overall === 'number'
        ? resultValue.scores.overall
        : typeof resultValue.summary?.scores?.overall === 'number'
          ? resultValue.summary.scores.overall
          : undefined;
    recordActivity(
      { type: 'practice_assessed', score: overall, hskLevel: level },
      { dedupeKey: `practice:${attemptIdValue}`, dedupeWindowMs: 24 * 60 * 60_000 },
    );
    setInvalidAttempt(null);
    setContour(null);
    setSearchParams(
      practiceSearchParams({ mode, level, id: currentItemId, attempt: attemptIdValue }),
      { replace: true },
    );
  }

  function handleToggleDetails() {
    if (attemptId === null || currentItemId === null) return;
    const nextOpen = !detailsOpen;
    setSearchParams(
      practiceSearchParams({
        mode,
        level,
        id: currentItemId,
        attempt: attemptId,
        details: nextOpen,
      }),
      { replace: true },
    );
  }

  function handleRetry() {
    stopClip();
    attemptLoadRef.current = null;
    setAttemptState(null);
    setInvalidAttempt(null);
    setRecordingDetail(null);
    setContour(null);
    setRecorderNonce((value) => value + 1);
    setSearchParams(practiceSearchParams({ mode, level, id: currentItemId }), { replace: true });
  }

  function moveItem(delta: number) {
    if (index === null) return;
    const target = index + delta;
    if (target < 0 || target >= items.length) return;
    const targetId = itemIds[target];
    stopClip();
    setAttemptState(null);
    setInvalidAttempt(null);
    setRecordingDetail(null);
    setContour(null);
    setRecorderNonce((value) => value + 1);
    setSearchParams(practiceSearchParams({ mode, level, id: targetId }), { replace: true });
  }

  function handleNext() {
    moveItem(1);
  }

  return (
    <AppShell
      activeNav="practice"
      hideFooter
      mainClass="mx-auto w-full max-w-2xl flex-1 px-3 pt-1.5 sm:px-6 sm:pb-28 sm:pt-4"
    >
      <div
        id="practice-page"
        data-mode={mode}
        data-level={level}
        data-details={String(detailsOpen)}
        data-assessment-enabled={String(assessmentEnabled)}
        className="flex h-[calc(100dvh_-_5rem_-_var(--bf-safe-bottom))] min-h-0 flex-col gap-1.5 overflow-hidden sm:h-auto sm:gap-4 sm:overflow-visible"
      >
        <header className="flex shrink-0 items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="flex items-baseline gap-1.5 text-lg font-semibold tracking-tight sm:text-2xl">
              <span>Practice</span>
              <span
                id="practice-set-summary"
                className="truncate text-xs font-medium text-base-content/55 sm:text-sm"
              >
                {setSummary(mode, level)}
                {itemCount > 0 && index !== null ? ` · ${index + 1}/${itemCount}` : ''}
              </span>
            </h1>
          </div>
          <Link
            id="practice-setup-link"
            to={setupPath(mode, level, currentItemId)}
            className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full border border-base-300 bg-base-100 px-3 text-xs font-semibold text-base-content/75 transition-colors hover:bg-base-200"
          >
            <Icon name="hero-adjustments-horizontal" className="size-4" />
            Setup
          </Link>
        </header>

        {!assessmentEnabled &&
          (offlineSpeakingUnavailable ? (
            <div
              id="practice-offline-notice"
              className="shrink-0 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-800 dark:text-amber-200"
            >
              Speaking practice needs an internet connection and is unavailable offline. You can
              still browse items and listen to model audio.
            </div>
          ) : (
            <div
              id="practice-disabled-notice"
              className="shrink-0 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-800 dark:text-amber-200"
            >
              Practice is not configured right now. You can browse items, but recording is disabled.
            </div>
          ))}

        {currentItem ? (
          <>
            {mode === 'words' && wordEntry ? (
              <article
                id="practice-word-card"
                className="shrink-0 rounded-2xl border border-base-300/70 bg-base-200/50 p-3 shadow-sm sm:p-5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <h2
                        id="practice-word-hanzi"
                        className="font-cjk text-3xl font-semibold leading-tight tracking-tight sm:text-4xl"
                      >
                        {entryDisplay(wordEntry, settings.script)}
                      </h2>
                      <span
                        id="practice-word-pinyin"
                        className={`text-base font-medium sm:text-lg${
                          wordPinyinToneClass ? ` ${wordPinyinToneClass}` : ''
                        }`}
                      >
                        {wordEntry.pinyin}
                      </span>
                    </div>

                    {settings.showEnglish && definitionsText(wordEntry.definitions) !== '' && (
                      <div
                        id="practice-word-definitions"
                        className="mt-1 line-clamp-2 text-xs leading-relaxed text-base-content/75 sm:text-sm"
                      >
                        {definitionsText(wordEntry.definitions)}
                      </div>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-col items-end gap-0.5 text-right">
                    <span
                      id="practice-word-hsk"
                      className="inline-flex items-center rounded-full bg-primary/10 px-2 py-0.5 text-[0.62rem] font-semibold uppercase tracking-wide text-primary"
                    >
                      HSK {wordEntry.hskLevel}
                    </span>
                    <span
                      id="practice-word-position"
                      className="text-[0.7rem] tabular-nums text-base-content/50"
                    >
                      {(index ?? 0) + 1} / {itemCount}
                    </span>
                  </div>
                </div>
              </article>
            ) : (
              sentenceItem && (
                <article
                  id="practice-sentence-card"
                  className="shrink-0 rounded-2xl border border-base-300/70 bg-base-200/50 p-3 shadow-sm sm:p-5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-1">
                      <p
                        id="practice-sentence-story"
                        className="text-[0.65rem] font-medium uppercase tracking-[0.14em] text-base-content/55"
                      >
                        {sentenceStoryTitle(sentenceItem)}
                      </p>
                      <p
                        id="practice-sentence-hanzi"
                        className="font-cjk text-lg font-semibold leading-snug tracking-tight sm:text-2xl"
                      >
                        {sentenceItem.sentence.zhText}
                      </p>
                      {sentencePinyinVisible && (
                        <p
                          id="practice-sentence-pinyin"
                          className="line-clamp-2 text-xs font-medium text-base-content/70 sm:text-sm"
                        >
                          {sentenceItem.sentence.pinyin}
                        </p>
                      )}
                      {settings.showEnglish &&
                        sentenceItem.sentence.enText &&
                        sentenceItem.sentence.enText !== '' && (
                          <p
                            id="practice-sentence-english"
                            className="line-clamp-2 text-xs leading-relaxed text-base-content/75 sm:text-sm"
                          >
                            {sentenceItem.sentence.enText}
                          </p>
                        )}
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-0.5 text-right">
                      <span
                        id="practice-sentence-hsk"
                        className="inline-flex items-center rounded-full bg-primary/10 px-2 py-0.5 text-[0.62rem] font-semibold uppercase tracking-wide text-primary"
                      >
                        HSK {sentenceHskLevel(sentenceItem) ?? level}
                      </span>
                      <span
                        id="practice-sentence-chapter"
                        className="text-[0.65rem] text-base-content/50"
                      >
                        Ch. {sentenceChapterPosition(sentenceItem)}
                      </span>
                      <span
                        id="practice-sentence-position"
                        className="text-[0.7rem] tabular-nums text-base-content/50"
                      >
                        {(index ?? 0) + 1} / {itemCount}
                      </span>
                    </div>
                  </div>
                </article>
              )
            )}

            <div className="flex shrink-0 items-center gap-1.5">
              {mode === 'words' ? (
                <>
                  <audio
                    id="practice-model-audio"
                    preload="none"
                    src={wordModelAudioSrc}
                    data-playback-speed={settings.playbackSpeed}
                    className="hidden"
                  />
                  {wordHasAudio && (
                    <button
                      id="practice-listen-button"
                      type="button"
                      onClick={playModel}
                      className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full border border-primary/35 bg-primary/10 px-3 py-2 text-sm font-semibold text-primary transition-colors hover:bg-primary/15 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    >
                      <Icon name="hero-play" className="size-4" />
                      Listen
                    </button>
                  )}
                </>
              ) : (
                <>
                  <audio
                    id="practice-model-audio-sentence"
                    preload="none"
                    src={sentenceModelAudioSrc}
                    data-playback-speed={settings.playbackSpeed}
                    className="hidden"
                  />
                  <button
                    id="practice-listen-button-sentence"
                    type="button"
                    onClick={playModel}
                    disabled={!sentenceHasAudio}
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full border border-primary/35 bg-primary/10 px-3 py-2 text-sm font-semibold text-primary transition-colors hover:bg-primary/15 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  >
                    <Icon name="hero-play" className="size-4" />
                    Listen
                  </button>
                </>
              )}

              <button
                id="practice-prev-button"
                type="button"
                onClick={() => moveItem(-1)}
                disabled={!hasPrev}
                aria-label="Previous item"
                className="inline-flex min-h-11 w-11 shrink-0 items-center justify-center rounded-full border border-base-300 bg-base-100 text-base-content/75 transition-colors hover:bg-base-200 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Icon name="hero-arrow-left" className="size-4" />
              </button>
              <button
                id="practice-next-button"
                type="button"
                onClick={() => moveItem(1)}
                disabled={!hasNext}
                aria-label="Next item"
                className="inline-flex min-h-11 w-11 shrink-0 items-center justify-center rounded-full border border-base-300 bg-base-100 text-base-content/75 transition-colors hover:bg-base-200 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Icon name="hero-arrow-right" className="size-4" />
              </button>
            </div>

            <PracticeRecorder
              key={`${mode}:${currentItemId ?? 'none'}:${recorderNonce}`}
              kind={mode === 'words' ? 'word' : 'sentence'}
              targetId={currentItemId}
              maxDurationMs={mode === 'words' ? 15_000 : 30_000}
              assessmentEnabled={assessmentEnabled}
              onAttempt={handleAttempt}
              onRecording={setRecordingDetail}
              onContour={setContour}
            />

            <div
              id="practice-feedback-region"
              className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-contain"
            >
              <div
                id="practice-chart"
                data-chart={JSON.stringify(chartPayload || {})}
                aria-label="Tone chart: expected tone targets and your recording curve"
                className={[
                  'shrink-0 rounded-2xl border border-base-300/70 bg-base-100 p-2 sm:p-3',
                  result ? 'min-h-[120px]' : 'min-h-[44px]',
                ].join(' ')}
              >
                {result ? (
                  <PitchChart
                    payload={chartPayload}
                    actualContour={contour}
                    recording={recordingDetail}
                    onPlayModel={playModel}
                  />
                ) : (
                  <p id="practice-chart-placeholder" className="text-xs text-base-content/50">
                    Tone chart and scores appear after you record.
                  </p>
                )}
              </div>

              {result && (
                <PracticeResultView
                  result={result}
                  hasNext={hasNext}
                  settings={settings}
                  language={language}
                  detailsOpen={detailsOpen}
                  onToggleDetails={handleToggleDetails}
                  onRetry={handleRetry}
                  onNext={handleNext}
                />
              )}
            </div>
          </>
        ) : (
          <div
            id={mode === 'words' ? 'practice-empty' : 'practice-empty-sentences'}
            className="rounded-2xl border border-dashed border-base-300/80 bg-base-200/30 px-4 py-8 text-center text-sm text-base-content/60"
          >
            {mode === 'words'
              ? `No practice words for HSK ${level} yet.`
              : `No practice sentences for HSK ${level} yet.`}
          </div>
        )}
      </div>
    </AppShell>
  );
}
