import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  type PointerEvent as ReactPointerEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { languagePath } from '../lib/languages';
import { AppShell } from '../components/AppShell';
import { Icon } from '../components/Icon';
import { formatDefinitions } from '../components/games/format';
import { speakZh, stopSpeech } from '../components/games/speech';
import { hapticForScore } from '../lib/haptics';
import { useApp } from '../lib/store';
import {
  TONE_GUESS_LEVELS,
  blankPrompt,
  buildSentenceRounds,
  buildSentenceSegments,
  buildWordRounds,
  correctSide,
  emptyDescription,
  emptyTitle,
  encodeAnswers,
  encodeEntryIds,
  evaluateSentenceSession,
  evaluateWordSession,
  lastRound,
  parseEntryIds,
  parseNonNegativeInt,
  parseSet,
  progressPercent,
  questionNumber,
  selectedAnswer,
  selectionLabel,
  sentenceAnswersCorrect,
  targetEntry,
  tonePoolLevels,
  tonePoolMeta,
  padAnswers,
  validTonePoolLevel,
  parseLevel,
  type SentenceDisplaySegment,
  type SentenceRoundWithId,
  type ToneGuessSource,
  type TonePoolLevel,
  type WordRoundWithId,
} from '../lib/toneGuess';
import type { Chapter, DictionaryEntry } from '../lib/types';
import {
  playSentenceClip,
  playWordClip,
  stopClip,
} from '../lib/audio/clipPlayer';

const TONE_URL_KEYS = ['set', 'level', 'seed', 'q', 'picked', 'ans', 'c', 'words'] as const;

function randomSeed(): number {
  return Math.floor(Math.random() * 999_999_999) + 1;
}

function buildToneGuessParams(
  source: ToneGuessSource,
  level: TonePoolLevel | number | null,
  seed: number,
  q: number,
  picked: 'left' | 'right' | null,
  correctCount: number,
  ans: string | null,
  entryIds: number[],
): Record<string, string> {
  const params: Record<string, string> = {
    set: source === 'my_words' ? 'my' : source === 'sentence' ? 'sentence' : 'difficulty',
    seed: String(seed),
    q: String(q),
  };
  if (source === 'difficulty' && typeof level === 'string') {
    params.level = level;
  } else if (source === 'sentence' && typeof level === 'number') {
    params.level = String(level);
  } else if (source === 'hsk' && typeof level === 'number') {
    params.level = String(level);
  }
  if (picked) params.picked = picked;
  if (ans) params.ans = ans;
  if (source === 'my_words') {
    const words = encodeEntryIds(entryIds);
    if (words) params.words = words;
  }
  if (Number.isInteger(correctCount) && correctCount > 0) {
    params.c = String(correctCount);
  }
  return params;
}

function normalizedToneParams(params: URLSearchParams): Record<string, string> {
  const normalized: Record<string, string> = {};
  for (const key of TONE_URL_KEYS) {
    const value = params.get(key);
    if (value === null || value === '') continue;
    if (key === 'c' && value === '0') continue;
    normalized[key] = value;
  }
  return normalized;
}

function recordsEqual(a: Record<string, string>, b: Record<string, string>): boolean {
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) return false;
  return aKeys.every((key) => a[key] === b[key]);
}

function cardClass(
  answered: boolean,
  selectedSide: 'left' | 'right' | null,
  targetSide: 'left' | 'right',
  side: 'left' | 'right',
): string {
  if (!answered) {
    return 'relative flex min-h-60 w-full cursor-grab flex-col items-center justify-center rounded-3xl border border-base-300/70 bg-gradient-to-br from-base-200/90 via-base-200/70 to-base-100/60 p-4 text-center shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-md active:scale-[0.98] active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';
  }
  const condition = correctSide(targetSide, side)
    ? 'border-emerald-500/60 bg-emerald-500/10'
    : selectedSide === side
      ? 'border-rose-500/60 bg-rose-500/10'
      : 'border-base-300/50 bg-base-200/40 opacity-55';
  return `relative flex min-h-60 w-full flex-col items-center justify-center rounded-3xl border p-4 text-center shadow-sm transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${condition}`;
}

function feedbackClass(correct: boolean): string {
  return correct
    ? 'rounded-3xl border border-emerald-500/40 bg-emerald-500/10 p-4 shadow-sm'
    : 'rounded-3xl border border-rose-500/40 bg-rose-500/10 p-4 shadow-sm';
}

function sentenceBlankClass(segment: SentenceDisplaySegment, answered: boolean): string {
  if (!segment.selectedEntry) {
    return 'inline-flex min-h-10 min-w-12 items-center justify-center rounded-xl border border-dashed border-primary/50 bg-primary/10 px-2 align-middle text-primary';
  }
  if (!answered) {
    return 'inline-flex min-h-10 min-w-12 items-center justify-center rounded-xl border border-primary/50 bg-primary/15 px-2 align-middle text-primary';
  }
  const isCorrect = segment.selectedEntry.id === segment.blank?.entry.id;
  return isCorrect
    ? 'inline-flex min-h-10 min-w-12 items-center justify-center rounded-xl border border-emerald-500/60 bg-emerald-500/10 px-2 align-middle text-emerald-700 dark:text-emerald-300'
    : 'inline-flex min-h-10 min-w-12 items-center justify-center rounded-xl border border-rose-500/60 bg-rose-500/10 px-2 align-middle text-rose-700 dark:text-rose-300';
}

function sentenceOptionClass(
  answered: boolean,
  selectedId: number | null,
  targetId: number,
  optionId: number,
): string {
  const base =
    'relative flex min-h-24 w-full flex-col items-center justify-center rounded-2xl border p-3 text-center shadow-sm transition-all duration-150 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';
  const condition =
    answered && optionId === targetId
      ? 'border-emerald-500/60 bg-emerald-500/10'
      : answered && optionId === selectedId
        ? 'border-rose-500/60 bg-rose-500/10'
        : answered
          ? 'border-base-300/50 bg-base-200/40 opacity-55'
          : selectedId === optionId
            ? 'border-primary/60 bg-primary/10'
            : 'border-base-300/70 bg-base-200/50 hover:-translate-y-0.5 hover:border-primary/50 hover:bg-base-200';
  return `${base} ${condition}`;
}

export function ToneGuessPage() {
  const { catalog, dictionary, wordProgress, recordActivity, language } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const query = searchParams.toString();
  const params = useMemo(() => new URLSearchParams(query), [query]);
  const paramsRecord = useMemo(() => {
    const record: Record<string, string> = {};
    params.forEach((value, key) => {
      record[key] = value;
    });
    return record;
  }, [params]);
  const parsedSet = useMemo(() => parseSet(paramsRecord), [paramsRecord]);
  const sessionSource = parsedSet.kind === 'session' ? parsedSet.source : null;
  const setup = sessionSource === null;
  const parsedLevel = parsedSet.kind === 'session' ? parsedSet.level : null;

  const savedEntryIds = useMemo(() => {
    const ids = new Set<number>();
    for (const progress of Object.values(wordProgress)) {
      if (Number.isInteger(progress.dictionaryEntryId)) ids.add(progress.dictionaryEntryId);
    }
    return Array.from(ids).sort((a, b) => a - b);
  }, [wordProgress]);
  const myWordsCount = Object.keys(wordProgress).length;

  const seed = useMemo(
    () => parseNonNegativeInt(params.get('seed')) ?? randomSeed(),
    [query],
  );

  const sessionEntryIds = useMemo(() => {
    if (sessionSource !== 'my_words') return [];
    return parseEntryIds(params.get('words')) ?? savedEntryIds;
  }, [sessionSource, query, savedEntryIds]);

  const sentenceLevel =
    sessionSource === 'sentence' && typeof parsedLevel === 'number' ? parsedLevel : null;

  const wordRounds = useMemo<WordRoundWithId[]>(() => {
    if (!sessionSource || sessionSource === 'sentence') return [];
    return buildWordRounds(
      dictionary.entries,
      sessionSource,
      parsedLevel,
      seed,
      sessionEntryIds,
    );
  }, [sessionSource, parsedLevel, seed, dictionary.entries, sessionEntryIds]);

  const sentenceRounds = useMemo<SentenceRoundWithId[]>(() => {
    if (sessionSource !== 'sentence') return [];
    return buildSentenceRounds(catalog.stories, dictionary.entries, sentenceLevel, seed);
  }, [sessionSource, sentenceLevel, seed, catalog.stories, dictionary.entries]);

  const rounds: Array<WordRoundWithId | SentenceRoundWithId> =
    sessionSource === 'sentence' ? sentenceRounds : wordRounds;
  const total = rounds.length;
  const questionIndex = Math.min(
    parseNonNegativeInt(params.get('q')) ?? 0,
    total,
  );
  const current = questionIndex < rounds.length ? rounds[questionIndex] : null;
  const currentWordRound =
    sessionSource !== 'sentence' ? (current as WordRoundWithId | null) : null;
  const currentSentenceRound =
    sessionSource === 'sentence' ? (current as SentenceRoundWithId | null) : null;

  const wordEval =
    sessionSource !== 'sentence' && sessionSource !== null
      ? evaluateWordSession(questionIndex, total, currentWordRound, params.get('picked'))
      : null;
  const sentenceEval =
    sessionSource === 'sentence'
      ? evaluateSentenceSession(questionIndex, total, currentSentenceRound, params.get('ans'))
      : null;

  const answered = Boolean(sentenceEval ? sentenceEval.answered : wordEval?.answered);
  const correct = Boolean(sentenceEval ? sentenceEval.correct : wordEval?.correct);
  const answeredCount = sentenceEval
    ? sentenceEval.answeredCount
    : (wordEval?.answeredCount ?? 0);
  const selectedAnswers = sentenceEval ? sentenceEval.selectedAnswers : [];
  const selectedSide = wordEval?.picked ?? null;
  const correctCount = Math.min(
    parseNonNegativeInt(params.get('c')) ?? 0,
    answeredCount,
  );
  const finished = total === 0 || questionIndex >= total;

  const answerString =
    sessionSource === 'sentence' ? encodeAnswers(selectedAnswers) : null;
  const expectedParams = useMemo(() => {
    if (!sessionSource) return {} as Record<string, string>;
    return buildToneGuessParams(
      sessionSource,
      parsedLevel,
      seed,
      questionIndex,
      selectedSide,
      correctCount,
      answerString,
      sessionEntryIds,
    );
  }, [
    sessionSource,
    parsedLevel,
    seed,
    questionIndex,
    selectedSide,
    correctCount,
    answerString,
    sessionEntryIds,
  ]);
  const expectedKey = JSON.stringify(expectedParams);

  useEffect(() => {
    const currentNorm = normalizedToneParams(params);
    if (!recordsEqual(currentNorm, expectedParams)) {
      setSearchParams(new URLSearchParams(expectedParams), { replace: true });
    }
  }, [query, expectedKey]);

  const applyParams = useCallback(
    (next: Record<string, string>) => {
      setSearchParams(new URLSearchParams(next), { replace: true });
    },
    [setSearchParams],
  );

  const currentQuestionId = current?.questionId ?? null;
  const targetEntryValue =
    sessionSource !== 'sentence' && currentWordRound
      ? targetEntry(currentWordRound)
      : null;
  const toneRecordedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!sessionSource || !answered || !currentQuestionId) return;
    const key = `${sessionSource}:${parsedLevel ?? ''}:${seed}:${questionIndex}`;
    if (toneRecordedRef.current === key) return;
    toneRecordedRef.current = key;
    recordActivity(
      {
        type: 'tone_guess',
        score: correct ? 100 : 0,
        hskLevel:
          sessionSource === 'sentence'
            ? typeof parsedLevel === 'number'
              ? parsedLevel
              : undefined
            : targetEntryValue?.hskLevel ?? undefined,
      },
      { dedupeKey: `tone_guess:${key}`, dedupeWindowMs: 6 * 60 * 60_000 },
    );
  }, [
    answered,
    currentQuestionId,
    sessionSource,
    parsedLevel,
    seed,
    questionIndex,
    correct,
    targetEntryValue,
    recordActivity,
  ]);
  const sentence =
    sessionSource === 'sentence' && currentSentenceRound
      ? currentSentenceRound.sentence
      : null;
  const sentenceChapter: Chapter | null = sentence
    ? catalog.sentenceStory.get(sentence.id)?.chapter ?? null
    : null;

  const playWordEntry = useCallback((entry: DictionaryEntry) => {
    if (entry.audioKey && entry.audioKey.trim() !== '') {
      void playWordClip(entry, {
        onError: () => speakZh(entry.simplified),
      });
    } else {
      stopClip();
      speakZh(entry.simplified);
    }
  }, []);

  const playCurrentAudio = useCallback(() => {
    if (sessionSource === 'sentence' && sentence) {
      stopSpeech();
      if (
        (sentence.audioKey && sentence.audioKey.trim() !== '') ||
        (sentenceChapter?.audioKey && sentenceChapter.audioKey.trim() !== '')
      ) {
        void playSentenceClip(sentence, sentenceChapter, {
          onError: () => speakZh(sentence.zhText),
        });
      } else {
        stopClip();
        speakZh(sentence.zhText);
      }
      return;
    }
    if (targetEntryValue) {
      stopSpeech();
      playWordEntry(targetEntryValue);
    }
  }, [sessionSource, sentence, sentenceChapter, targetEntryValue, playWordEntry]);

  const lastPlaybackRef = useRef<{
    questionId: string | null;
    answered: boolean;
  }>({ questionId: null, answered: false });

  useEffect(() => {
    const last = lastPlaybackRef.current;
    if (currentQuestionId !== last.questionId) {
      lastPlaybackRef.current = {
        questionId: currentQuestionId,
        answered,
      };
      stopClip();
      stopSpeech();
      if (currentQuestionId && !answered) playCurrentAudio();
    } else if (last.answered && !answered) {
      // Browser back can restore an unanswered question with the same id.
      lastPlaybackRef.current = { questionId: currentQuestionId, answered: false };
      stopClip();
      stopSpeech();
      if (currentQuestionId) playCurrentAudio();
    } else {
      lastPlaybackRef.current = { questionId: currentQuestionId, answered };
    }
  }, [currentQuestionId, answered]);

  useEffect(() => {
    return () => {
      stopClip();
      stopSpeech();
    };
  }, []);

  const chooseDifficulty = (level: TonePoolLevel) => {
    if (!validTonePoolLevel(level)) return;
    applyParams(
      buildToneGuessParams('difficulty', level, randomSeed(), 0, null, 0, null, []),
    );
  };

  const chooseSentenceLevel = (level: number) => {
    if (parseLevel(level) === null) return;
    applyParams(
      buildToneGuessParams('sentence', level, randomSeed(), 0, null, 0, null, []),
    );
  };

  const chooseMyWords = () => {
    applyParams(
      buildToneGuessParams(
        'my_words',
        null,
        randomSeed(),
        0,
        null,
        0,
        null,
        savedEntryIds,
      ),
    );
  };

  const changeSet = () => {
    setSearchParams(new URLSearchParams(), { replace: true });
  };

  const answerSide = (side: 'left' | 'right', questionId: string) => {
    if (!sessionSource || sessionSource === 'sentence' || !currentWordRound) return;
    if (answered || currentWordRound.questionId !== questionId) return;
    const isCorrect = correctSide(currentWordRound.targetSide, side);
    applyParams(
      buildToneGuessParams(
        sessionSource,
        parsedLevel,
        seed,
        questionIndex,
        side,
        correctCount + (isCorrect ? 1 : 0),
        null,
        sessionEntryIds,
      ),
    );
  };

  const answerSentence = (blankIndex: number, entryId: number) => {
    if (sessionSource !== 'sentence' || !currentSentenceRound || answered) return;
    const blanks = currentSentenceRound.blanks;
    const blank = blanks[blankIndex];
    if (!blank || !Number.isInteger(entryId)) return;
    if (!blank.options.some((option) => option.id === entryId)) return;
    const selected = padAnswers(selectedAnswers, blanks.length);
    selected[blankIndex] = entryId;
    const complete = selected.every(
      (value) => typeof value === 'number' && Number.isInteger(value),
    );
    const isCorrect = complete && sentenceAnswersCorrect(blanks, selected);
    applyParams(
      buildToneGuessParams(
        'sentence',
        parsedLevel,
        seed,
        questionIndex,
        null,
        correctCount + (complete && isCorrect ? 1 : 0),
        encodeAnswers(selected),
        sessionEntryIds,
      ),
    );
  };

  const nextQuestion = () => {
    if (!answered || !current || !sessionSource) return;
    if (lastRound(questionIndex, total)) {
      hapticForScore(total > 0 ? (correctCount / total) * 100 : 0);
    }
    applyParams(
      buildToneGuessParams(
        sessionSource,
        parsedLevel,
        seed,
        Math.min(questionIndex + 1, total),
        null,
        correctCount,
        null,
        sessionEntryIds,
      ),
    );
  };

  const restart = () => {
    if (!sessionSource) return;
    applyParams(
      buildToneGuessParams(
        sessionSource,
        parsedLevel,
        randomSeed(),
        0,
        null,
        0,
        null,
        sessionEntryIds,
      ),
    );
  };

  // Word-mode swipe / drag handling (port of the `.ToneSwipe` colocated hook).
  const arenaRef = useRef<HTMLDivElement>(null);
  const cardsRef = useRef<HTMLDivElement>(null);
  const leftCardRef = useRef<HTMLButtonElement>(null);
  const rightCardRef = useRef<HTMLButtonElement>(null);
  const dragRef = useRef<{
    id: number;
    startX: number;
    startY: number;
    dx: number;
    dy: number;
    captured?: boolean;
  } | null>(null);
  const swipedAtRef = useRef(0);

  const resetCardStyles = useCallback(() => {
    const cards = cardsRef.current;
    if (cards) {
      cards.style.transition = '';
      cards.style.transform = '';
      cards.style.opacity = '';
    }
    [leftCardRef.current, rightCardRef.current].forEach((el) => {
      if (!el) return;
      el.style.transform = '';
      el.style.opacity = '';
    });
  }, []);

  const applyDrag = useCallback((dx: number) => {
    const cards = cardsRef.current;
    if (!cards) return;
    const clamped = Math.max(-140, Math.min(140, dx));
    const rotate = Math.max(-8, Math.min(8, dx * 0.05));
    cards.style.transform = `translateX(${clamped}px) rotate(${rotate}deg)`;
    if (leftCardRef.current) {
      leftCardRef.current.style.transform = dx < -20 ? 'scale(1.04)' : 'scale(0.98)';
      leftCardRef.current.style.opacity = dx > 20 ? '0.65' : '1';
    }
    if (rightCardRef.current) {
      rightCardRef.current.style.transform = dx > 20 ? 'scale(1.04)' : 'scale(0.98)';
      rightCardRef.current.style.opacity = dx < -20 ? '0.65' : '1';
    }
  }, []);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (answered) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest?.('#tone-guess-replay')) return;
    dragRef.current = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      dx: 0,
      dy: 0,
    };
    if (cardsRef.current) cardsRef.current.style.transition = 'none';
    // Note: pointer capture is claimed in onPointerMove once a real drag starts,
    // so simple taps/clicks still reach the card's onClick handler.
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    drag.dx = dx;
    drag.dy = dy;
    if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
    if (Math.abs(dy) > Math.abs(dx) * 1.4) {
      resetCardStyles();
      return;
    }
    if (event.cancelable) event.preventDefault();
    if (!drag.captured) {
      drag.captured = true;
      try {
        event.currentTarget.setPointerCapture?.(event.pointerId);
      } catch {
        /* ignore */
      }
    }
    applyDrag(dx);
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || event.pointerId !== drag.id) return;
    dragRef.current = null;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    resetCardStyles();
    if (Math.abs(dx) > 12 || Math.abs(dy) > 12) {
      swipedAtRef.current = Date.now();
    }
    if (answered) return;
    if (Math.abs(dx) < 60 || Math.abs(dx) <= Math.abs(dy) * 1.2) return;
    const side: 'left' | 'right' = dx < 0 ? 'left' : 'right';
    swipedAtRef.current = Date.now();
    if (currentWordRound) answerSide(side, currentWordRound.questionId);
  };

  const onPointerCancel = () => {
    dragRef.current = null;
    resetCardStyles();
  };

  const onClickCapture = (event: ReactMouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null;
    const replay = target?.closest?.('#tone-guess-replay');
    if (replay) {
      event.preventDefault();
      event.stopPropagation();
      playCurrentAudio();
      return;
    }
    const compare = target?.closest?.('[data-word-play]') as HTMLElement | null;
    if (compare) {
      event.preventDefault();
      event.stopPropagation();
      const side = compare.getAttribute('data-word-side');
      const entry =
        side === 'left'
          ? currentWordRound?.left ?? null
          : side === 'right'
            ? currentWordRound?.right ?? null
            : null;
      if (entry) playWordEntry(entry);
      return;
    }
    if (Date.now() - swipedAtRef.current < 400) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  const difficultyOptions = useMemo(
    () =>
      tonePoolLevels()
        .map((level) => tonePoolMeta(level))
        .filter((meta): meta is NonNullable<typeof meta> => meta !== null),
    [],
  );
  const sentenceSegments =
    currentSentenceRound && sessionSource === 'sentence'
      ? buildSentenceSegments(
          currentSentenceRound.sentence,
          currentSentenceRound.blanks,
          selectedAnswers,
        )
      : [];

  const subtitle = setup
    ? 'Pick a difficulty, your own words, or sentence mode to practice tones.'
    : sessionSource === 'sentence'
      ? 'Hear a sentence, then guess the missing word or words.'
      : 'Hear a word, then swipe toward the tone you heard.';

  const renderProgress = (
    <>
      <div
        id="tone-guess-selection"
        className="flex items-center justify-between gap-2 rounded-2xl border border-base-300/60 bg-base-200/40 px-3 py-1.5 text-xs"
      >
        <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-base-content/70">
          <Icon name="hero-adjustments-horizontal" className="size-3.5 shrink-0 text-primary" />
          <span id="tone-guess-selection-label" className="truncate">
            {selectionLabel(sessionSource, parsedLevel)}
          </span>
        </span>
        <button
          id="tone-guess-change-set"
          type="button"
          onClick={changeSet}
          className="min-h-8 shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold text-primary transition-colors hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          Change
        </button>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-3 text-xs font-medium text-base-content/60">
          <span id="tone-guess-progress">
            {`Question ${questionNumber(answeredCount, answered)} of ${total}`}
          </span>
          <span id="tone-guess-score">
            {`${correctCount} correct`} / {answeredCount}
          </span>
        </div>
        <div
          className="h-1.5 overflow-hidden rounded-full bg-base-300/60"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={answeredCount}
        >
          <div
            className="h-full rounded-full bg-primary transition-all duration-300"
            style={{ width: `${progressPercent(answeredCount, total)}%` }}
          />
        </div>
      </div>
    </>
  );

  return (
    <AppShell activeNav="vocab">
      <div id="tone-guess-page" className="space-y-5 py-2">
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-medium uppercase tracking-[0.18em] text-primary">
              Listening
            </p>
            <h1 className="text-2xl font-semibold tracking-tight">Tone guess</h1>
            <p className="text-sm text-base-content/70">{subtitle}</p>
          </div>
          <Link
            id="tone-guess-back-link"
            to={languagePath(language, '/vocab')}
            aria-label="Back to vocabulary"
            className="flex size-11 shrink-0 items-center justify-center rounded-full border border-base-300/70 bg-base-200/50 text-base-content/70 transition-colors hover:bg-base-200 hover:text-base-content focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <Icon name="hero-arrow-left" className="size-5" />
          </Link>
        </header>

        {setup ? (
          <div id="tone-guess-setup" className="space-y-5">
            <section className="rounded-3xl border border-primary/25 bg-gradient-to-br from-primary/15 via-base-200/70 to-base-200/40 p-5 shadow-sm">
              <div className="flex items-start gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                  <Icon name="hero-speaker-wave" className="size-5" />
                </span>
                <div className="min-w-0">
                  <h2 className="text-base font-semibold tracking-tight">Choose your words</h2>
                  <p className="mt-0.5 text-sm leading-relaxed text-base-content/65">
                    Practice curated tone-difficulty pools, use your own vocabulary, or fill in missing words from HSK sentences.
                  </p>
                </div>
              </div>
            </section>

            <section id="tone-guess-difficulties" className="space-y-2">
              <h2 className="px-0.5 text-xs font-semibold uppercase tracking-[0.18em] text-base-content/55">
                Tone difficulty
              </h2>
              <p className="px-0.5 text-xs leading-relaxed text-base-content/60">
                Each level has 100 curated words, ordered by the tone contrasts learners find hardest.
              </p>
              <div className="grid grid-cols-2 gap-2">
                {difficultyOptions.map((option) => (
                  <button
                    key={option.key}
                    id={`tone-guess-difficulty-${option.key}`}
                    type="button"
                    onClick={() => chooseDifficulty(option.key)}
                    className="flex min-h-28 flex-col items-start justify-center gap-1 rounded-2xl border border-base-300/70 bg-base-200/50 p-4 text-left shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:border-primary/50 hover:bg-base-200 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  >
                    <span className="text-lg font-semibold tracking-tight">{option.label}</span>
                    <span
                      id={`tone-guess-difficulty-${option.key}-description`}
                      className="text-xs leading-snug text-base-content/60"
                    >
                      {option.description}
                    </span>
                    <span className="text-[0.65rem] font-medium uppercase tracking-wider text-base-content/45">
                      {`${option.wordCount} words`}
                    </span>
                  </button>
                ))}
              </div>
            </section>

            <section id="tone-guess-sentence-levels" className="space-y-2">
              <h2 className="px-0.5 text-xs font-semibold uppercase tracking-[0.18em] text-base-content/55">
                Sentence mode
              </h2>
              <p className="px-0.5 text-xs leading-relaxed text-base-content/60">
                Hear an HSK sentence and choose the missing word or two.
              </p>
              <div className="grid grid-cols-3 gap-2">
                {TONE_GUESS_LEVELS.map((level) => (
                  <button
                    key={level}
                    id={`tone-guess-sentence-level-${level}`}
                    type="button"
                    onClick={() => chooseSentenceLevel(level)}
                    className="flex min-h-20 flex-col items-center justify-center gap-0.5 rounded-2xl border border-primary/25 bg-primary/5 px-3 py-3 text-center shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:border-primary/50 hover:bg-primary/10 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  >
                    <span className="text-lg font-semibold tracking-tight">{`HSK ${level}`}</span>
                    <span className="text-[0.65rem] font-medium uppercase tracking-wider text-base-content/50">
                      Sentences
                    </span>
                  </button>
                ))}
              </div>
            </section>

            <section id="tone-guess-my-words" className="space-y-2">
              <h2 className="px-0.5 text-xs font-semibold uppercase tracking-[0.18em] text-base-content/55">
                Your words
              </h2>
              <button
                id="tone-guess-my-words-button"
                type="button"
                onClick={chooseMyWords}
                className="flex min-h-16 w-full items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-primary/10 p-4 text-left shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:border-primary/50 hover:bg-primary/15 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                    <Icon name="hero-bookmark" className="size-5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold tracking-tight">My words</span>
                    <span
                      id="tone-guess-my-words-count"
                      className="block text-xs text-base-content/65"
                    >
                      {myWordsCount === 0
                        ? 'No saved words yet — save words while reading.'
                        : `${myWordsCount} words from your vocabulary`}
                    </span>
                  </span>
                </span>
                <Icon name="hero-chevron-right" className="size-5 shrink-0 text-primary" />
              </button>
            </section>
          </div>
        ) : finished && total === 0 ? (
          <div
            id="tone-guess-empty"
            className="rounded-3xl border border-dashed border-base-300 bg-base-200/40 p-8 text-center"
          >
            <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <Icon name="hero-speaker-wave" className="size-7" />
            </div>
            <h2 className="mt-4 text-lg font-semibold">
              {emptyTitle(sessionSource, parsedLevel)}
            </h2>
            <p className="mt-1 text-sm text-base-content/65">
              {emptyDescription(sessionSource, parsedLevel)}
            </p>
            <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-center">
              <button
                id="tone-guess-empty-change-set"
                type="button"
                onClick={changeSet}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-content shadow-sm transition-all duration-150 hover:brightness-110 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <Icon name="hero-adjustments-horizontal" className="size-4" />
                Choose another set
              </button>
              <Link
                id="tone-guess-empty-back-link"
                to={languagePath(language, '/vocab')}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-base-300 bg-base-100/50 px-5 py-2.5 text-sm font-medium text-base-content/80 transition-colors hover:bg-base-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <Icon name="hero-rectangle-stack" className="size-4" />
                Back to vocabulary
              </Link>
            </div>
          </div>
        ) : finished ? (
          <div
            id="tone-guess-summary"
            className="rounded-3xl border border-primary/25 bg-gradient-to-br from-primary/15 via-base-200/70 to-base-200/40 p-6 text-center shadow-sm"
          >
            <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-primary/15 text-primary">
              <Icon name="hero-trophy" className="size-7" />
            </div>
            <h2 className="mt-4 text-xl font-semibold tracking-tight">Tone session complete</h2>
            <p id="tone-guess-summary-score" className="mt-1 text-sm text-base-content/65">
              {`You got ${correctCount} of ${total} right.`}
            </p>
            <p
              id="tone-guess-summary-selection"
              className="mt-1 text-xs font-medium text-base-content/50"
            >
              {selectionLabel(sessionSource, parsedLevel)}
            </p>
            <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-center">
              <button
                id="tone-guess-restart"
                type="button"
                onClick={restart}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-content shadow-sm transition-all duration-150 hover:brightness-110 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <Icon name="hero-arrow-path" className="size-4" />
                Play again
              </button>
              <button
                id="tone-guess-summary-change-set"
                type="button"
                onClick={changeSet}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-primary/35 bg-primary/10 px-5 py-2.5 text-sm font-semibold text-primary transition-colors hover:bg-primary/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <Icon name="hero-adjustments-horizontal" className="size-4" />
                Change word set
              </button>
              <Link
                id="tone-guess-summary-back-link"
                to={languagePath(language, '/vocab')}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-base-300 bg-base-100/50 px-5 py-2.5 text-sm font-medium text-base-content/80 transition-colors hover:bg-base-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <Icon name="hero-rectangle-stack" className="size-4" />
                Back to vocabulary
              </Link>
            </div>
          </div>
        ) : (
          <>
            {renderProgress}

            {sessionSource === 'sentence' ? (
              <div
                id="tone-guess-sentence-arena"
                data-question-id={currentQuestionId ?? ''}
                data-answered={String(answered)}
                data-audio-url={
                  sentence?.audioKey ?? sentenceChapter?.audioKey ?? ''
                }
                data-audio-text={sentence?.zhText ?? ''}
                className="space-y-4"
              >
                <audio id="tone-guess-audio" preload="auto" className="hidden" />

                {!answered ? (
                  <p className="text-center text-xs font-medium text-base-content/50">
                    Listen, then choose the missing word or words.
                  </p>
                ) : null}

                <div
                  id="tone-guess-sentence-card"
                  className="rounded-3xl border border-base-300/70 bg-gradient-to-br from-base-200/90 via-base-200/70 to-base-100/60 p-5 text-center shadow-sm"
                >
                  <p
                    id="tone-guess-sentence-text"
                    className="font-cjk text-2xl font-semibold leading-loose tracking-tight sm:text-3xl"
                  >
                    {sentenceSegments.map((segment, index) =>
                      segment.type === 'blank' ? (
                        <span
                          key={`blank-${segment.index ?? index}`}
                          id={`tone-guess-blank-${segment.index}`}
                          className={sentenceBlankClass(segment, answered)}
                        >
                          {segment.selectedEntry ? segment.selectedEntry.simplified : '＿＿'}
                        </span>
                      ) : (
                        <span key={`text-${index}`}>{segment.text}</span>
                      ),
                    )}
                  </p>
                </div>

                <div id="tone-guess-blanks" className="space-y-4">
                  {currentSentenceRound?.blanks.map((blank) => (
                    <div
                      key={blank.index}
                      id={`tone-guess-blank-options-${blank.index}`}
                      className="space-y-2"
                    >
                      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-base-content/50">
                        {blankPrompt(blank.index, currentSentenceRound.blanks.length)}
                      </p>
                      <div className="grid grid-cols-2 gap-3">
                        {blank.options.map((option) => (
                          <button
                            key={option.id}
                            id={`tone-guess-blank-${blank.index}-option-${option.id}`}
                            type="button"
                            onClick={() => answerSentence(blank.index, option.id)}
                            disabled={answered}
                            aria-label={`Choose ${option.simplified}`}
                            className={sentenceOptionClass(
                              answered,
                              selectedAnswer(selectedAnswers, blank.index),
                              blank.entry.id,
                              option.id,
                            )}
                          >
                            <span className="font-cjk mt-1 break-words text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
                              {option.simplified}
                            </span>
                            <span className="mt-1 text-base font-medium text-primary">
                              {option.pinyin}
                            </span>
                            {answered ? (
                              <span className="mt-1 line-clamp-2 text-xs leading-relaxed text-base-content/65">
                                {formatDefinitions(option.definitions, 1)}
                              </span>
                            ) : null}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                {answered ? (
                  <div id="tone-guess-feedback" className={feedbackClass(correct)}>
                    <div className="flex items-start gap-3">
                      <span
                        className={[
                          'mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-2xl',
                          correct
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                            : 'bg-rose-500/15 text-rose-600 dark:text-rose-300',
                        ].join(' ')}
                      >
                        <Icon
                          name={correct ? 'hero-check-circle' : 'hero-x-circle'}
                          className="size-6"
                        />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p id="tone-guess-feedback-title" className="text-sm font-semibold">
                          {correct ? 'Correct!' : 'Not quite'}
                        </p>
                        <div
                          id="tone-guess-sentence-answer"
                          className="mt-0.5 space-y-1 text-sm leading-relaxed text-base-content/75"
                        >
                          {currentSentenceRound?.blanks.map((blank) => (
                            <p key={blank.index}>
                              <span
                                id={`tone-guess-sentence-answer-${blank.index}`}
                                className="font-cjk font-semibold"
                              >
                                {blank.entry.simplified}
                              </span>{' '}
                              <span className="font-semibold text-primary">
                                {blank.entry.pinyin}
                              </span>{' '}
                              <span className="text-base-content/60">
                                — {formatDefinitions(blank.entry.definitions, 2)}
                              </span>
                            </p>
                          ))}
                        </div>
                        {currentSentenceRound?.sentence.enText ? (
                          <p
                            id="tone-guess-sentence-translation"
                            className="mt-1 text-xs text-base-content/55"
                          >
                            {currentSentenceRound.sentence.enText}
                          </p>
                        ) : null}
                      </div>
                    </div>

                    <button
                      id="tone-guess-next"
                      type="button"
                      onClick={nextQuestion}
                      className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-sm font-semibold text-primary-content shadow-sm transition-all duration-150 hover:brightness-110 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    >
                      {lastRound(questionIndex, total) ? 'See results' : 'Next sentence'}
                      <Icon name="hero-arrow-right" className="size-4" />
                    </button>
                  </div>
                ) : null}

                <div className="flex flex-col items-center gap-2 pt-1">
                  <button
                    id="tone-guess-replay"
                    type="button"
                    aria-label="Replay sentence audio"
                    className="flex size-16 items-center justify-center rounded-full border border-primary/35 bg-primary/10 text-primary shadow-sm transition-all duration-150 hover:bg-primary/20 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  >
                    <Icon name="hero-speaker-wave" className="size-8" />
                  </button>
                  <p className="text-xs text-base-content/50">Tap to replay the sentence</p>
                </div>
              </div>
            ) : (
              <div
                id="tone-guess-arena"
                ref={arenaRef}
                data-question-id={currentQuestionId ?? ''}
                data-answered={String(answered)}
                data-audio-url={targetEntryValue?.audioKey ?? ''}
                data-audio-text={targetEntryValue?.simplified ?? ''}
                data-target-side={currentWordRound?.targetSide ?? ''}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerCancel}
                onClickCapture={onClickCapture}
                className="space-y-4 select-none"
              >
                <audio id="tone-guess-audio" preload="auto" className="hidden" />

                {!answered ? (
                  <p className="text-center text-xs font-medium text-base-content/50">
                    Swipe left or right — or tap a card — to choose the word you heard.
                  </p>
                ) : null}

                {currentWordRound && targetEntryValue ? (
                  <div id="tone-guess-cards" ref={cardsRef} className="grid grid-cols-2 gap-3 touch-pan-y">
                    <button
                      id="tone-guess-left"
                      ref={leftCardRef}
                      type="button"
                      onClick={() =>
                        answerSide('left', currentWordRound.questionId)
                      }
                      disabled={answered}
                      aria-label="Choose left word"
                      className={cardClass(
                        answered,
                        selectedSide,
                        currentWordRound.targetSide,
                        'left',
                      )}
                    >
                      <span className="flex items-center gap-1 text-[0.65rem] font-semibold uppercase tracking-[0.16em] text-base-content/45">
                        <Icon name="hero-arrow-left" className="size-3.5" />
                        Left
                      </span>
                      <span className="font-cjk mt-1 break-words text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
                        {currentWordRound.left.simplified}
                      </span>
                      <span className="mt-1 text-lg font-medium text-primary">
                        {currentWordRound.left.pinyin}
                      </span>
                      {answered ? (
                        <span className="mt-2 line-clamp-2 text-xs leading-relaxed text-base-content/65">
                          {formatDefinitions(currentWordRound.left.definitions, 1)}
                        </span>
                      ) : null}
                      {answered && correctSide(currentWordRound.targetSide, 'left') ? (
                        <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[0.65rem] font-semibold text-emerald-700 dark:text-emerald-300">
                          <Icon name="hero-check" className="size-3" />
                          Correct word
                        </span>
                      ) : null}
                    </button>

                    <button
                      id="tone-guess-right"
                      ref={rightCardRef}
                      type="button"
                      onClick={() =>
                        answerSide('right', currentWordRound.questionId)
                      }
                      disabled={answered}
                      aria-label="Choose right word"
                      className={cardClass(
                        answered,
                        selectedSide,
                        currentWordRound.targetSide,
                        'right',
                      )}
                    >
                      <span className="flex items-center gap-1 text-[0.65rem] font-semibold uppercase tracking-[0.16em] text-base-content/45">
                        Right
                        <Icon name="hero-arrow-right" className="size-3.5" />
                      </span>
                      <span className="font-cjk mt-1 break-words text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
                        {currentWordRound.right.simplified}
                      </span>
                      <span className="mt-1 text-lg font-medium text-primary">
                        {currentWordRound.right.pinyin}
                      </span>
                      {answered ? (
                        <span className="mt-2 line-clamp-2 text-xs leading-relaxed text-base-content/65">
                          {formatDefinitions(currentWordRound.right.definitions, 1)}
                        </span>
                      ) : null}
                      {answered && correctSide(currentWordRound.targetSide, 'right') ? (
                        <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[0.65rem] font-semibold text-emerald-700 dark:text-emerald-300">
                          <Icon name="hero-check" className="size-3" />
                          Correct word
                        </span>
                      ) : null}
                    </button>
                  </div>
                ) : null}

                {answered && currentWordRound && targetEntryValue ? (
                  <div id="tone-guess-feedback" className={feedbackClass(correct)}>
                    <div className="flex items-start gap-3">
                      <span
                        className={[
                          'mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-2xl',
                          correct
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                            : 'bg-rose-500/15 text-rose-600 dark:text-rose-300',
                        ].join(' ')}
                      >
                        <Icon
                          name={correct ? 'hero-check-circle' : 'hero-x-circle'}
                          className="size-6"
                        />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p id="tone-guess-feedback-title" className="text-sm font-semibold">
                          {correct ? 'Correct!' : 'Not quite'}
                        </p>
                        <p className="mt-0.5 text-sm leading-relaxed text-base-content/75">
                          The word was{' '}
                          <span id="tone-guess-answer-word" className="font-cjk font-semibold">
                            {targetEntryValue.simplified}
                          </span>{' '}
                          <span id="tone-guess-answer-pinyin" className="font-semibold text-primary">
                            {targetEntryValue.pinyin}
                          </span>{' '}
                          <span className="text-base-content/60">
                            — {formatDefinitions(targetEntryValue.definitions, 2)}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div
                      id="tone-guess-compare"
                      className="mt-4 rounded-2xl border border-base-300/60 bg-base-100/40 p-3"
                    >
                      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-base-content/50">
                        Compare both words
                      </p>
                      <p className="mt-0.5 text-[0.68rem] leading-snug text-base-content/50">
                        Tap a word to hear it.
                      </p>
                      <div className="mt-2 grid grid-cols-2 gap-2">
                        <div className="min-w-0 space-y-2">
                          <button
                            id="tone-guess-compare-left"
                            type="button"
                            data-word-play="true"
                            data-word-side="left"
                            data-audio-url={currentWordRound.left.audioKey ?? ''}
                            data-audio-text={currentWordRound.left.simplified}
                            aria-label="Play left word audio"
                            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-base-300/70 bg-base-200/60 px-3 py-2 transition-all duration-150 hover:border-primary/50 hover:bg-base-200 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                          >
                            <Icon name="hero-speaker-wave" className="size-4 shrink-0 text-primary" />
                            <span className="font-cjk text-sm font-semibold">
                              {currentWordRound.left.simplified}
                            </span>
                            <span className="text-xs font-medium text-primary">
                              {currentWordRound.left.pinyin}
                            </span>
                          </button>
                          <p
                            id="tone-guess-compare-left-definition"
                            className="px-1 text-xs leading-relaxed text-base-content/65"
                          >
                            {formatDefinitions(currentWordRound.left.definitions, 2)}
                          </p>
                        </div>
                        <div className="min-w-0 space-y-2">
                          <button
                            id="tone-guess-compare-right"
                            type="button"
                            data-word-play="true"
                            data-word-side="right"
                            data-audio-url={currentWordRound.right.audioKey ?? ''}
                            data-audio-text={currentWordRound.right.simplified}
                            aria-label="Play right word audio"
                            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-base-300/70 bg-base-200/60 px-3 py-2 transition-all duration-150 hover:border-primary/50 hover:bg-base-200 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                          >
                            <Icon name="hero-speaker-wave" className="size-4 shrink-0 text-primary" />
                            <span className="font-cjk text-sm font-semibold">
                              {currentWordRound.right.simplified}
                            </span>
                            <span className="text-xs font-medium text-primary">
                              {currentWordRound.right.pinyin}
                            </span>
                          </button>
                          <p
                            id="tone-guess-compare-right-definition"
                            className="px-1 text-xs leading-relaxed text-base-content/65"
                          >
                            {formatDefinitions(currentWordRound.right.definitions, 2)}
                          </p>
                        </div>
                      </div>
                    </div>

                    <button
                      id="tone-guess-next"
                      type="button"
                      onClick={nextQuestion}
                      className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-sm font-semibold text-primary-content shadow-sm transition-all duration-150 hover:brightness-110 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    >
                      {lastRound(questionIndex, total) ? 'See results' : 'Next word'}
                      <Icon name="hero-arrow-right" className="size-4" />
                    </button>
                  </div>
                ) : null}

                <div className="flex flex-col items-center gap-2 pt-1">
                  <button
                    id="tone-guess-replay"
                    type="button"
                    aria-label="Replay word audio"
                    className="flex size-16 items-center justify-center rounded-full border border-primary/35 bg-primary/10 text-primary shadow-sm transition-all duration-150 hover:bg-primary/20 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  >
                    <Icon name="hero-speaker-wave" className="size-8" />
                  </button>
                  <p className="text-xs text-base-content/50">Tap to replay the word</p>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
