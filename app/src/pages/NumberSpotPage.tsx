import { useCallback, useEffect, useMemo, useRef } from 'react';
import { languagePath, type LanguageCode } from '../lib/languages';
import { Link, useSearchParams } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { Icon } from '../components/Icon';
import {
  NUMBER_LEVELS,
  NUMBER_SPOT_MAX_LIVES,
  NUMBER_SPOT_ROUND_LIMIT,
  NUMBER_SPOT_TOTAL_ITEMS,
  judgeSpot,
  normalizeNumberLevel,
  numberLevelLabel,
  spotRound,
  spotRoundSeed,
  type NumberLevel,
  type SpotSequence,
} from '../lib/numbers';
import { numberAudioUrl } from '../lib/numberAudio';
import { useApp } from '../lib/store';

const SPOT_URL_KEYS = ['level', 'seed', 'r', 'lives', 'phase', 'result'] as const;
const VALID_PHASES = ['ready', 'playing', 'result', 'audio_error', 'done'] as const;
const VALID_RESULTS = ['correct', 'wrong', 'slow', 'timeout'] as const;
type SpotPhase = (typeof VALID_PHASES)[number];
type SpotResult = (typeof VALID_RESULTS)[number];

function randomSeed(): number {
  return Math.floor(Math.random() * 999_999_999) + 1;
}

function parseSeedParam(value: string | null): number | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!/^\+?\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed <= 0 || parsed > 999_999_999) return null;
  return parsed;
}

function parseNonNegInt(value: string | null, fallback: number): number {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!/^\+?\d+$/.test(trimmed)) return fallback;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : fallback;
}

function parseLives(value: string | null): number {
  return Math.min(parseNonNegInt(value, NUMBER_SPOT_MAX_LIVES), NUMBER_SPOT_MAX_LIVES);
}

function parsePhase(value: string | null): SpotPhase {
  return VALID_PHASES.includes(value as SpotPhase) ? (value as SpotPhase) : 'ready';
}

function parseResult(value: string | null): SpotResult | null {
  return VALID_RESULTS.includes(value as SpotResult) ? (value as SpotResult) : null;
}

function sessionParams(
  level: NumberLevel,
  seed: number,
  round: number,
  lives: number,
  phase: SpotPhase,
  result: SpotResult | null,
): Record<string, string> {
  const params: Record<string, string> = {
    level,
    seed: String(seed),
    r: String(round),
    lives: String(lives),
    phase,
  };
  if (result) params.result = result;
  return params;
}

function paramsMatch(
  current: URLSearchParams,
  expected: Record<string, string>,
): boolean {
  for (const key of current.keys()) {
    if (!(SPOT_URL_KEYS as readonly string[]).includes(key)) return false;
  }
  const normalized: Record<string, string> = {};
  for (const key of SPOT_URL_KEYS) {
    const values = current.getAll(key);
    if (values.length === 0) continue;
    const value = values[values.length - 1];
    if (value === null || value === '') continue;
    normalized[key] = value;
  }
  const expectedKeys = Object.keys(expected);
  if (expectedKeys.length !== Object.keys(normalized).length) return false;
  return expectedKeys.every((key) => normalized[key] === expected[key]);
}

function resultTitle(result: SpotResult | null): string {
  switch (result) {
    case 'correct':
      return "Correct! That's your number.";
    case 'wrong':
      return 'That was a different number.';
    case 'slow':
      return 'Too slow — that was your number.';
    case 'timeout':
      return 'Too slow — you missed your number.';
    default:
      return 'Round over';
  }
}

function spotTargetText(sequence: SpotSequence | null, language: LanguageCode): string {
  if (!sequence) return '';
  return language === 'zh' ? String(sequence.target) : sequence.targetChinese;
}

function resultDetail(
  result: SpotResult | null,
  sequence: SpotSequence | null,
  language: LanguageCode,
): string {
  if (!sequence) return '';
  const target = spotTargetText(sequence, language);
  switch (result) {
    case 'correct':
      return `You heard ${target}.`;
    case 'wrong':
      return `You tapped at the wrong time. Your number was ${target}.`;
    case 'slow':
      return `You tapped after the window closed. Your number was ${target}.`;
    case 'timeout':
      return `Your number was ${target}.`;
    default:
      return `Your number was ${target}.`;
  }
}

interface SpotClip {
  index: number;
  text: string;
  url: string;
  gapMs: number;
}

export function NumberSpotPage() {
  const { recordActivity, language } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const query = searchParams.toString();
  const params = useMemo(() => new URLSearchParams(query), [query]);

  const rawLevel = params.get('level');
  const parsedSeed = parseSeedParam(params.get('seed'));
  const hasSession = rawLevel !== null && parsedSeed !== null;
  const level: NumberLevel | null = hasSession ? normalizeNumberLevel(rawLevel) : null;

  const round = parseNonNegInt(params.get('r'), 0);
  const lives = parseLives(params.get('lives'));
  const inputPhase = parsePhase(params.get('phase'));
  const inputResult = parseResult(params.get('result'));

  const completed = hasSession && round >= NUMBER_SPOT_ROUND_LIMIT;
  const gameOver = hasSession && lives <= 0 && !completed;
  const roundIndex = completed ? NUMBER_SPOT_ROUND_LIMIT - 1 : round;
  const roundSeed =
    hasSession && parsedSeed !== null
      ? spotRoundSeed(parsedSeed, roundIndex)
      : 1;
  const sequence = useMemo<SpotSequence | null>(() => {
    if (!hasSession || level === null) return null;
    return spotRound(level, roundSeed, {
      total: NUMBER_SPOT_TOTAL_ITEMS,
      targetCount: 1,
      language,
    });
  }, [hasSession, level, roundSeed, language]);

  const phase: SpotPhase = !hasSession
    ? 'ready'
    : completed || gameOver
      ? 'done'
      : inputPhase === 'playing'
        ? 'playing'
        : inputPhase === 'audio_error'
          ? 'audio_error'
          : inputPhase === 'result' && inputResult !== null
            ? 'result'
            : 'ready';
  const result: SpotResult | null = phase === 'result' ? inputResult : null;
  const spotRecordedRef = useRef<string | null>(null);
  useEffect(() => {
    if (phase !== 'result' || !result || level === null || parsedSeed === null) return;
    const key = `${level}:${parsedSeed}:${round}`;
    if (spotRecordedRef.current === key) return;
    spotRecordedRef.current = key;
    recordActivity(
      { type: 'number_game', score: result === 'correct' ? 100 : 0 },
      { dedupeKey: `number_spot:${key}`, dedupeWindowMs: 6 * 60 * 60_000 },
    );
  }, [phase, result, level, parsedSeed, round, recordActivity]);

  const expectedParams = useMemo(() => {
    if (!hasSession || level === null || parsedSeed === null) {
      return {} as Record<string, string>;
    }
    return sessionParams(level, parsedSeed, round, lives, phase, result);
  }, [hasSession, level, parsedSeed, round, lives, phase, result]);
  const expectedKey = JSON.stringify(expectedParams);

  useEffect(() => {
    if (!paramsMatch(params, expectedParams)) {
      setSearchParams(new URLSearchParams(expectedParams), { replace: true });
    }
  }, [query, expectedKey]);

  const applyParams = useCallback(
    (next: Record<string, string>) => {
      setSearchParams(new URLSearchParams(next), { replace: true });
    },
    [setSearchParams],
  );

  const clips = useMemo<SpotClip[]>(() => {
    if (!sequence) return [];
    return sequence.items.map((item) => ({
      index: item.index,
      text: item.zhText,
      url: numberAudioUrl(item.zhText, language),
      gapMs: item.gapMs,
    }));
  }, [sequence, language]);
  const clipsRef = useRef<SpotClip[]>(clips);
  clipsRef.current = clips;
  const phaseRef = useRef<SpotPhase>(phase);
  phaseRef.current = phase;
  const sessionRef = useRef({ level, parsedSeed, round, lives });
  sessionRef.current = { level, parsedSeed, round, lives };
  const applyParamsRef = useRef(applyParams);
  applyParamsRef.current = applyParams;

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const timersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const generationRef = useRef(0);
  const currentIndexRef = useRef(-1);
  const clipStartRef = useRef<number | null>(null);
  const errorSentRef = useRef(false);
  const startedKeyRef = useRef<string | null>(null);
  const lastPhaseRef = useRef<SpotPhase | null>(null);

  const stopTimers = useCallback(() => {
    for (const timer of timersRef.current) clearTimeout(timer);
    timersRef.current = [];
  }, []);

  const stopAudio = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    try {
      audio.pause();
    } catch {
      /* ignore */
    }
  }, []);

  const applySpotResult = useCallback(
    (nextLives: number, nextResult: SpotResult) => {
      const session = sessionRef.current;
      if (!session.level || session.parsedSeed === null) return;
      applyParamsRef.current(
        sessionParams(
          session.level,
          session.parsedSeed,
          session.round,
          nextLives,
          'result',
          nextResult,
        ),
      );
    },
    [],
  );

  const handleTimeout = useCallback(() => {
    if (phaseRef.current !== 'playing') return;
    const session = sessionRef.current;
    applySpotResult(Math.max(session.lives - 1, 0), 'timeout');
  }, [applySpotResult]);

  const handleAudioError = useCallback(
    (gen?: number) => {
      if (gen !== undefined && gen !== generationRef.current) return;
      if (phaseRef.current !== 'playing' || errorSentRef.current) return;
      errorSentRef.current = true;
      stopTimers();
      stopAudio();
      currentIndexRef.current = -1;
      clipStartRef.current = null;
      const session = sessionRef.current;
      if (!session.level || session.parsedSeed === null) return;
      applyParamsRef.current(
        sessionParams(
          session.level,
          session.parsedSeed,
          session.round,
          session.lives,
          'audio_error',
          null,
        ),
      );
    },
    [stopAudio, stopTimers],
  );

  const playClip = useCallback(
    (index: number, gen: number) => {
      if (gen !== generationRef.current) return;
      const list = clipsRef.current;
      if (index >= list.length) {
        currentIndexRef.current = -1;
        clipStartRef.current = null;
        handleTimeout();
        return;
      }
      const clip = list[index];
      const audio = audioRef.current;
      currentIndexRef.current = index;
      clipStartRef.current = null;
      errorSentRef.current = false;
      if (!audio || !clip.url) {
        handleAudioError(gen);
        return;
      }
      audio.src = clip.url;
      try {
        audio.currentTime = 0;
        const promise = audio.play();
        if (promise && typeof promise.then === 'function') {
          void promise
            .then(() => {
              if (gen === generationRef.current) clipStartRef.current = Date.now();
            })
            .catch((err) => {
              if (err?.name === 'AbortError') return;
              if (gen === generationRef.current) handleAudioError(gen);
            });
        } else {
          clipStartRef.current = Date.now();
        }
      } catch {
        handleAudioError(gen);
      }
    },
    [handleAudioError, handleTimeout],
  );

  const startSequence = useCallback(
    (start: number) => {
      generationRef.current += 1;
      const gen = generationRef.current;
      stopTimers();
      stopAudio();
      currentIndexRef.current = -1;
      clipStartRef.current = null;
      errorSentRef.current = false;
      const list = clipsRef.current;
      if (list.length === 0) {
        if (phaseRef.current === 'playing') handleTimeout();
        return;
      }
      const bounded = Math.max(0, Math.min(start, list.length - 1));
      playClip(bounded, gen);
    },
    [handleTimeout, playClip, stopAudio, stopTimers],
  );

  const handleClipEnded = useCallback(() => {
    const index = currentIndexRef.current;
    const list = clipsRef.current;
    const currentPhase = phaseRef.current;
    if (index < 0 || index >= list.length) return;
    if (currentPhase !== 'playing' && currentPhase !== 'result') return;
    if (index + 1 >= list.length) {
      currentIndexRef.current = -1;
      clipStartRef.current = null;
      if (currentPhase === 'playing') handleTimeout();
      return;
    }
    const gap = Number(list[index].gapMs || 1000);
    const gen = generationRef.current;
    const timer = setTimeout(() => {
      if (gen !== generationRef.current) return;
      playClip(index + 1, gen);
    }, gap);
    timersRef.current.push(timer);
  }, [handleTimeout, playClip]);

  const handleAudioElementError = useCallback(() => {
    if (phaseRef.current !== 'playing' || currentIndexRef.current < 0) return;
    handleAudioError(generationRef.current);
  }, [handleAudioError]);

  const sequenceKey = hasSession && level !== null && parsedSeed !== null
    ? `${level}-${parsedSeed}-${round}`
    : '';

  useEffect(() => {
    if (!hasSession) {
      generationRef.current += 1;
      stopTimers();
      stopAudio();
      startedKeyRef.current = null;
      currentIndexRef.current = -1;
      clipStartRef.current = null;
      lastPhaseRef.current = phase;
      return;
    }
    if (phase === 'playing') {
      if (startedKeyRef.current !== sequenceKey) {
        startedKeyRef.current = sequenceKey;
        startSequence(0);
      }
    } else if (phase === 'result') {
      if (lastPhaseRef.current !== 'result') stopAudio();
      startedKeyRef.current = null;
    } else {
      generationRef.current += 1;
      stopTimers();
      stopAudio();
      startedKeyRef.current = null;
      currentIndexRef.current = -1;
      clipStartRef.current = null;
    }
    lastPhaseRef.current = phase;
  }, [hasSession, phase, sequenceKey, startSequence, stopAudio, stopTimers]);

  useEffect(() => {
    return () => {
      generationRef.current += 1;
      stopTimers();
      stopAudio();
    };
  }, [stopAudio, stopTimers]);

  const changeLevel = useCallback(() => {
    setSearchParams(new URLSearchParams(), { replace: true });
  }, [setSearchParams]);

  const chooseLevel = useCallback(
    (targetLevel: NumberLevel) => {
      applyParams(
        sessionParams(
          targetLevel,
          randomSeed(),
          0,
          NUMBER_SPOT_MAX_LIVES,
          'ready',
          null,
        ),
      );
    },
    [applyParams],
  );

  const restart = useCallback(() => {
    if (level === null) return;
    chooseLevel(level);
  }, [chooseLevel, level]);

  const handleStart = useCallback(() => {
    if (
      !hasSession ||
      level === null ||
      parsedSeed === null ||
      completed ||
      gameOver ||
      (phase !== 'ready' && phase !== 'audio_error')
    ) {
      return;
    }
    applyParams(
      sessionParams(level, parsedSeed, round, lives, 'playing', null),
    );
  }, [hasSession, level, parsedSeed, completed, gameOver, phase, round, lives, applyParams]);

  const handleNext = useCallback(() => {
    if (
      !hasSession ||
      level === null ||
      parsedSeed === null ||
      phase !== 'result' ||
      lives <= 0
    ) {
      return;
    }
    applyParams(
      sessionParams(level, parsedSeed, round + 1, lives, 'ready', null),
    );
  }, [hasSession, level, parsedSeed, phase, lives, round, applyParams]);

  const tap = useCallback(() => {
    if (
      phase !== 'playing' ||
      !sequence ||
      level === null ||
      parsedSeed === null
    ) {
      return;
    }
    const index = currentIndexRef.current;
    const started = clipStartRef.current;
    if (index < 0 || started === null) return;
    const offset = Math.max(0, Date.now() - started);
    const outcome = judgeSpot(sequence, { clip_index: index, offset_ms: offset });
    if (outcome === 'correct') {
      applySpotResult(lives, 'correct');
    } else if (outcome === 'wrong_number') {
      applySpotResult(Math.max(lives - 1, 0), 'wrong');
    } else if (outcome === 'too_slow') {
      applySpotResult(Math.max(lives - 1, 0), 'slow');
    }
  }, [phase, sequence, level, parsedSeed, lives, applySpotResult]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.code === 'Space' || event.code === 'Enter') && phaseRef.current === 'playing') {
        const target = event.target as HTMLElement | null;
        if (target && ['BUTTON', 'INPUT', 'TEXTAREA'].includes(target.tagName)) return;
        event.preventDefault();
        tap();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tap]);

  const replay = useCallback(() => {
    if (phaseRef.current === 'playing' || phaseRef.current === 'result') {
      startSequence(0);
    }
  }, [startSequence]);

  const hearts = '❤ '.repeat(lives).trim();
  const isZh = language === 'zh';
  const targetText = spotTargetText(sequence, language);

  return (
    <AppShell activeNav="vocab">
      <div id="number-spot-page" className="space-y-5 py-2">
        <audio
          id="spot-audio"
          ref={audioRef}
          preload="auto"
          className="hidden"
          onEnded={handleClipEnded}
          onError={handleAudioElementError}
        />
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-medium uppercase tracking-[0.18em] text-primary">
              Listening · Numbers
            </p>
            <h1 className="text-2xl font-semibold tracking-tight">Spot Your Number</h1>
            <p className="text-sm text-base-content/70">
              Wait for your number — tap only when you hear it.
            </p>
          </div>
          <Link
            id="spot-back-link"
            to={languagePath(language, '/vocab/listen/numbers')}
            aria-label="Back to number games"
            className="flex size-11 shrink-0 items-center justify-center rounded-full border border-base-300/70 bg-base-200/50 text-base-content/70 transition-colors hover:bg-base-200 hover:text-base-content focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <Icon name="hero-arrow-left" className="size-5" />
          </Link>
        </header>

        {!hasSession ? (
          <div id="spot-setup" className="space-y-4">
            <section className="rounded-3xl border border-primary/25 bg-gradient-to-br from-primary/15 via-base-200/70 to-base-200/40 p-5 shadow-sm">
              <h2 className="text-base font-semibold tracking-tight">Choose a number range</h2>
              <p className="mt-1 text-sm text-base-content/65">
                You get a target number, then hear a stream of random numbers. Tap when you hear
                yours — wrong or late taps cost a life.
              </p>
            </section>
            <Link
              id="spot-offline-pack-link"
              to={languagePath(language, '/settings#offline-packs-section')}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-base-300/70 bg-base-200/50 px-3 py-1.5 text-xs font-semibold text-base-content/70 transition-colors hover:bg-base-200"
            >
              <Icon name="hero-arrow-down-tray" className="size-4" />
              Download number audio for offline
            </Link>
            <div id="spot-levels" className="grid gap-2 sm:grid-cols-3">
              {NUMBER_LEVELS.map((levelOption) => (
                <button
                  key={levelOption}
                  id={`spot-level-${levelOption}`}
                  type="button"
                  onClick={() => chooseLevel(levelOption)}
                  className="flex min-h-24 flex-col items-center justify-center gap-1 rounded-2xl border border-primary/25 bg-primary/5 px-3 py-3 text-center capitalize shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary/50 hover:bg-primary/10"
                >
                  <span className="text-lg font-semibold tracking-tight">{levelOption}</span>
                  <span className="text-xs font-medium text-base-content/55">
                    {numberLevelLabel(levelOption)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : completed ? (
          <div
            id="spot-complete"
            className="rounded-3xl border border-primary/25 bg-gradient-to-br from-primary/15 via-base-200/70 to-base-200/40 p-6 text-center shadow-sm"
          >
            <h2 className="text-xl font-semibold tracking-tight">Run complete!</h2>
            <p className="mt-1 text-sm text-base-content/65">
              {`You finished ${NUMBER_SPOT_ROUND_LIMIT} rounds with ${lives} ${lives === 1 ? 'life' : 'lives'} left.`}
            </p>
            <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-center">
              <button
                id="spot-restart"
                type="button"
                onClick={restart}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-content shadow-sm"
              >
                Play again
              </button>
              <button
                id="spot-change-level"
                type="button"
                onClick={changeLevel}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-primary/35 bg-primary/10 px-5 py-2.5 text-sm font-semibold text-primary"
              >
                Change range
              </button>
            </div>
          </div>
        ) : gameOver ? (
          <div
            id="spot-game-over"
            className="rounded-3xl border border-rose-500/30 bg-rose-500/10 p-6 text-center shadow-sm"
          >
            <h2 className="text-xl font-semibold tracking-tight">Out of lives</h2>
            <p className="mt-1 text-sm text-base-content/70">
              {`You made it to round ${round + 1}.`}
            </p>
            <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-center">
              <button
                id="spot-restart"
                type="button"
                onClick={restart}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-content shadow-sm"
              >
                Try again
              </button>
              <button
                id="spot-change-level"
                type="button"
                onClick={changeLevel}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-primary/35 bg-primary/10 px-5 py-2.5 text-sm font-semibold text-primary"
              >
                Change range
              </button>
            </div>
          </div>
        ) : (
          <div
            id="spot-game"
            data-phase={phase}
            data-sequence-key={sequenceKey}
            className="space-y-4"
          >
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-base-300/60 bg-base-200/40 px-3 py-1.5 text-xs">
              <span id="spot-round" className="font-medium text-base-content/70">
                {`${level} · Round ${Math.min(round + 1, NUMBER_SPOT_ROUND_LIMIT)} of ${NUMBER_SPOT_ROUND_LIMIT}`}
              </span>
              <div className="flex items-center gap-2">
                <span id="spot-lives" className="font-semibold text-primary">
                  {hearts}
                </span>
                <button
                  id="spot-change-level"
                  type="button"
                  onClick={changeLevel}
                  className="rounded-full px-2.5 py-1 text-xs font-semibold text-primary hover:bg-primary/10"
                >
                  Change
                </button>
              </div>
            </div>

            <section className="rounded-3xl border border-primary/30 bg-gradient-to-br from-primary/15 via-base-200/70 to-base-200/40 p-6 text-center shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-base-content/55">
                Your number
              </p>
              <p
                id="spot-target"
                className={[
                  'mt-2 text-5xl font-bold tracking-tight text-primary',
                  isZh && 'font-cjk',
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                {sequence?.target}
              </p>
              <p id="spot-target-chinese" className="mt-1 text-sm text-base-content/60">
                {sequence?.targetChinese}
              </p>
            </section>

            {phase === 'ready' ? (
              <button
                id="spot-start"
                type="button"
                onClick={handleStart}
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-sm font-semibold text-primary-content shadow-sm"
              >
                <Icon name="hero-play" className="size-4" />
                Start listening
              </button>
            ) : phase === 'playing' ? (
              <div className="space-y-3">
                <button
                  id="spot-tap"
                  type="button"
                  onClick={tap}
                  className="flex min-h-24 w-full items-center justify-center gap-3 rounded-3xl border-2 border-primary bg-primary/15 px-4 py-5 text-xl font-bold text-primary shadow-sm transition-all hover:bg-primary/25 active:scale-[0.98]"
                >
                  <Icon name="hero-hand-raised" className="size-8" />
                  That's my number!
                </button>
                <p id="spot-listening-hint" className="text-center text-xs text-base-content/55">
                  {`Listen… tap only when you hear ${targetText}.`}
                </p>
                <button
                  id="spot-replay"
                  type="button"
                  data-spot-replay
                  onClick={replay}
                  className="mx-auto flex min-h-10 items-center justify-center gap-2 rounded-full border border-base-300 bg-base-100/60 px-4 py-2 text-xs font-semibold text-base-content/75 hover:bg-base-200"
                >
                  <Icon name="hero-arrow-path" className="size-4" />
                  Replay sequence
                </button>
              </div>
            ) : phase === 'audio_error' ? (
              <div
                id="spot-audio-error"
                className="rounded-3xl border border-amber-500/40 bg-amber-500/10 p-4 text-center shadow-sm"
              >
                <p className="text-sm font-semibold">We couldn't play the numbers.</p>
                <p className="mt-1 text-xs text-base-content/65">No life was lost. Try again.</p>
                <button
                  id="spot-retry-audio"
                  type="button"
                  onClick={handleStart}
                  className="mt-3 inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-content shadow-sm"
                >
                  Retry audio
                </button>
              </div>
            ) : (
              <div
                id="spot-result"
                data-result={result ?? undefined}
                className={[
                  'rounded-3xl border p-4 text-center shadow-sm',
                  result === 'correct'
                    ? 'border-emerald-500/40 bg-emerald-500/10'
                    : 'border-rose-500/40 bg-rose-500/10',
                ].join(' ')}
              >
                <p id="spot-result-title" className="text-base font-semibold">
                  {resultTitle(result)}
                </p>
                <p id="spot-result-detail" className="mt-1 text-sm text-base-content/65">
                  {resultDetail(result, sequence, language)}
                </p>
                <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-center">
                  <button
                    id="spot-next"
                    type="button"
                    onClick={handleNext}
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-content shadow-sm"
                  >
                    {round + 1 >= NUMBER_SPOT_ROUND_LIMIT ? 'See results' : 'Next round'}
                  </button>
                  <button
                    id="spot-replay-result"
                    type="button"
                    data-spot-replay
                    onClick={replay}
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-base-300 bg-base-100/50 px-5 py-2.5 text-sm font-medium text-base-content/80"
                  >
                    Replay sequence
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}
