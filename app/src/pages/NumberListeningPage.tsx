import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { languageConfig, languagePath } from '../lib/languages';
import { Link, useSearchParams } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { Icon } from '../components/Icon';
import {
  NUMBER_LISTEN_ROUND_LIMIT,
  NUMBER_LEVELS,
  buildNumberRound,
  listNumberRounds,
  normalizeNumberLevel,
  numberLevelLabel,
  numberMatches,
  type NumberLevel,
  type NumberRound,
} from '../lib/numbers';
import { numberAudioUrl } from '../lib/numberAudio';
import { useApp } from '../lib/store';

const LISTEN_URL_KEYS = ['level', 'seed', 'q', 'a', 's', 'r', 'o', 'e'] as const;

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

function parseScoreParam(value: string | null): number | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isInteger(parsed) && parsed >= 0 && parsed <= 100 ? parsed : null;
}

function parseHistoryParam(value: string | null): number[] {
  if (value === null || value === '') return [];
  const parsed = value.split(',').map((part) => parseScoreParam(part));
  if (!parsed.every((score): score is number => score !== null)) return [];
  return parsed.slice(0, NUMBER_LISTEN_ROUND_LIMIT);
}

function parseValuesParam(value: string | null): number[] | null {
  if (value === null) return [];
  if (value === '') return [];
  const parsed = value.split(',').map((part) => {
    const trimmed = part.trim();
    if (!/^\d+$/.test(trimmed)) return null;
    const number = Number(trimmed);
    return Number.isInteger(number) && number >= 0 && number <= 99_999 ? number : null;
  });
  if (!parsed.every((item): item is number => item !== null)) return null;
  return parsed.slice(0, NUMBER_LISTEN_ROUND_LIMIT);
}

function parseAnswerParam(value: string | null): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed === '' || trimmed.length > 60) return null;
  return trimmed;
}

function buildSessionParams(
  level: NumberLevel,
  seed: number,
  history: number[],
  answer: string | null,
  score: number | null,
  values: number[],
  playbackFailed = false,
): Record<string, string> {
  const params: Record<string, string> = {
    level,
    seed: String(seed),
    q: String(history.length),
  };
  if (history.length > 0) params.r = history.join(',');
  if (values.length > 0) params.o = values.join(',');
  if (answer !== null) params.a = answer;
  if (typeof score === 'number' && Number.isInteger(score)) params.s = String(score);
  if (playbackFailed) params.e = '1';
  return params;
}

function paramsMatch(
  current: URLSearchParams,
  expected: Record<string, string>,
): boolean {
  for (const key of current.keys()) {
    if (!(LISTEN_URL_KEYS as readonly string[]).includes(key)) return false;
  }
  const normalized: Record<string, string> = {};
  for (const key of LISTEN_URL_KEYS) {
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

export function NumberListeningPage() {
  const { recordActivity, language } = useApp();
  const config = languageConfig(language);
  const isZh = language === 'zh';
  const readingAid = config.features.readingAid;
  const [searchParams, setSearchParams] = useSearchParams();
  const query = searchParams.toString();
  const params = useMemo(() => new URLSearchParams(query), [query]);

  const rawLevel = params.get('level');
  const parsedSeed = parseSeedParam(params.get('seed'));
  const hasSession = rawLevel !== null && parsedSeed !== null;
  const level: NumberLevel | null = hasSession ? normalizeNumberLevel(rawLevel) : null;

  const history = useMemo(
    () => (hasSession ? parseHistoryParam(params.get('r')) : []),
    [hasSession, params],
  );
  const qIndex = history.length;

  const rawO = params.get('o');
  const parsedO = useMemo(() => parseValuesParam(rawO), [rawO]);
  const roundValues = useMemo(() => {
    if (!hasSession || level === null || parsedSeed === null) return [];
    if (parsedO && parsedO.length > 0) return parsedO;
    return listNumberRounds(level, parsedSeed, NUMBER_LISTEN_ROUND_LIMIT, language)
      .map((round) => round.value)
      .slice(0, NUMBER_LISTEN_ROUND_LIMIT);
  }, [hasSession, level, parsedSeed, rawO, language]);
  const expectedO = useMemo(
    () => (rawO !== null && rawO !== '' && parsedO && parsedO.length > 0 ? roundValues : []),
    [rawO, parsedO, roundValues],
  );

  const rounds = useMemo<NumberRound[]>(() => {
    if (!hasSession || parsedSeed === null) return [];
    return roundValues.map((value, index) => buildNumberRound(value, parsedSeed, index, language));
  }, [hasSession, parsedSeed, roundValues, language]);

  const unavailable = hasSession && rounds.length < NUMBER_LISTEN_ROUND_LIMIT;
  const summary = hasSession && !unavailable && qIndex >= NUMBER_LISTEN_ROUND_LIMIT;
  const current =
    hasSession && !unavailable && !summary ? rounds[qIndex] ?? null : null;

  const answer =
    hasSession && !unavailable && !summary
      ? parseAnswerParam(params.get('a'))
      : null;
  const parsedScore = answer !== null ? parseScoreParam(params.get('s')) : null;
  const score =
    answer === null
      ? null
      : parsedScore !== null
        ? parsedScore
        : current
          ? numberMatches(current.value, answer, language)
            ? 100
            : 0
          : 0;
  const graded = answer !== null && score !== null;
  const playbackFailed =
    params.get('e') === '1' && hasSession && !unavailable && !summary;
  const audioUrl = current ? numberAudioUrl(current.zhText, language) : '';
  const audioBlocked =
    hasSession && !unavailable && !summary && current !== null && (!audioUrl || playbackFailed);
  const passedCount = history.filter((value) => value >= 80).length;
  const listenRecordedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!graded || score === null || !current || level === null || parsedSeed === null) return;
    const key = `${level}:${parsedSeed}:${qIndex}:${current.id}`;
    if (listenRecordedRef.current === key) return;
    listenRecordedRef.current = key;
    recordActivity(
      { type: 'number_game', score },
      { dedupeKey: `number_listen:${key}`, dedupeWindowMs: 6 * 60 * 60_000 },
    );
  }, [graded, score, current, level, parsedSeed, qIndex, recordActivity]);

  const expectedParams = useMemo(() => {
    if (!hasSession || level === null || parsedSeed === null) return {} as Record<string, string>;
    return buildSessionParams(
      level,
      parsedSeed,
      history,
      answer,
      score,
      expectedO,
      playbackFailed,
    );
  }, [hasSession, level, parsedSeed, history, answer, score, expectedO, playbackFailed]);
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

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const lastPlayedQuestionIdRef = useRef<string | null>(null);
  const errorSentForQuestionRef = useRef<string | null>(null);

  const reportAudioError = useCallback(() => {
    if (!current || answer !== null || playbackFailed) return;
    if (errorSentForQuestionRef.current === current.id) return;
    errorSentForQuestionRef.current = current.id;
    if (level === null || parsedSeed === null) return;
    applyParams(
      buildSessionParams(
        level,
        parsedSeed,
        history,
        answer,
        score,
        expectedO,
        true,
      ),
    );
  }, [current, answer, playbackFailed, level, parsedSeed, history, score, expectedO, applyParams]);

  const playCurrentAudio = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !current || answer !== null || audioBlocked) return;
    try {
      audio.currentTime = 0;
    } catch {
      /* ignore */
    }
    const promise = audio.play();
    if (promise && typeof promise.catch === 'function') {
      void promise.catch((err) => {
        if (err?.name !== 'AbortError') reportAudioError();
      });
    }
  }, [current, answer, audioBlocked, reportAudioError]);

  const questionId = current?.id ?? '';
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!current || answer !== null || playbackFailed) {
      try {
        audio.pause();
      } catch {
        /* ignore */
      }
      if (playbackFailed) lastPlayedQuestionIdRef.current = null;
      if (!current) lastPlayedQuestionIdRef.current = null;
      return;
    }
    if (lastPlayedQuestionIdRef.current === questionId) return;
    lastPlayedQuestionIdRef.current = questionId;
    errorSentForQuestionRef.current = null;
    playCurrentAudio();
  }, [questionId, answer, playbackFailed, current, playCurrentAudio]);

  useEffect(() => {
    return () => {
      try {
        audioRef.current?.pause();
      } catch {
        /* ignore */
      }
    };
  }, []);

  const [inputValue, setInputValue] = useState('');
  const [answerError, setAnswerError] = useState<string | null>(null);
  useEffect(() => {
    setInputValue('');
    setAnswerError(null);
  }, [level, parsedSeed, qIndex, answer]);

  const chooseLevel = (targetLevel: NumberLevel) => {
    const seed = randomSeed();
    const values = listNumberRounds(targetLevel, seed, NUMBER_LISTEN_ROUND_LIMIT, language)
      .map((round) => round.value)
      .slice(0, NUMBER_LISTEN_ROUND_LIMIT);
    applyParams(
      buildSessionParams(targetLevel, seed, [], null, null, values),
    );
  };

  const changeLevel = () => {
    setSearchParams(new URLSearchParams(), { replace: true });
  };

  const restart = () => {
    if (level === null) return;
    chooseLevel(level);
  };

  const submitAnswer = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!hasSession || unavailable || summary || !current || answer !== null || audioBlocked) {
      return;
    }
    if (level === null || parsedSeed === null) return;
    const trimmed = inputValue.trim();
    if (trimmed === '') {
      setAnswerError('Type the number you heard.');
      return;
    }
    if (trimmed.length > 60) {
      setAnswerError('That answer is too long.');
      return;
    }
    setAnswerError(null);
    const nextScore = numberMatches(current.value, trimmed, language) ? 100 : 0;
    applyParams(
      buildSessionParams(
        level,
        parsedSeed,
        history,
        trimmed,
        nextScore,
        expectedO,
      ),
    );
  };

  const nextQuestion = () => {
    if (
      !hasSession ||
      unavailable ||
      summary ||
      !graded ||
      score === null ||
      level === null ||
      parsedSeed === null
    ) {
      return;
    }
    const nextHistory = [...history, score];
    applyParams(
      buildSessionParams(
        level,
        parsedSeed,
        nextHistory,
        null,
        null,
        expectedO,
      ),
    );
  };

  const retryAudio = () => {
    if (!current || unavailable || summary || audioBlocked === false) return;
    if (level === null || parsedSeed === null) return;
    errorSentForQuestionRef.current = null;
    lastPlayedQuestionIdRef.current = null;
    applyParams(
      buildSessionParams(
        level,
        parsedSeed,
        history,
        answer,
        score,
        expectedO,
        false,
      ),
    );
  };

  return (
    <AppShell activeNav="vocab">
      <div id="numbers-listen-page" className="space-y-5 py-2">
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-medium uppercase tracking-[0.18em] text-primary">
              Listening · Numbers
            </p>
            <h1 className="text-2xl font-semibold tracking-tight">Number listening</h1>
            <p className="text-sm text-base-content/70">
              Hear a number and write what you heard — like catching your order in a food hall.
            </p>
          </div>
          <Link
            id="numbers-back-link"
            to={languagePath(language, '/vocab/listen')}
            aria-label="Back to listening games"
            className="flex size-11 shrink-0 items-center justify-center rounded-full border border-base-300/70 bg-base-200/50 text-base-content/70 transition-colors hover:bg-base-200 hover:text-base-content focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <Icon name="hero-arrow-left" className="size-5" />
          </Link>
        </header>

        {!hasSession ? (
          <div id="numbers-setup" className="space-y-4">
            <section className="rounded-3xl border border-primary/25 bg-gradient-to-br from-primary/15 via-base-200/70 to-base-200/40 p-5 shadow-sm">
              <h2 className="text-base font-semibold tracking-tight">Choose a number range</h2>
              <p className="mt-1 text-sm text-base-content/65">
                {isZh
                  ? '10 rounds. Numbers may be read in several valid ways; digits, Chinese characters, or pinyin are accepted.'
                  : `10 rounds. Type the number you heard in digits or ${config.name} words (accents optional).`}
              </p>
            </section>
            <Link
              id="numbers-offline-pack-link"
              to={languagePath(language, '/settings#offline-packs-section')}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-base-300/70 bg-base-200/50 px-3 py-1.5 text-xs font-semibold text-base-content/70 transition-colors hover:bg-base-200"
            >
              <Icon name="hero-arrow-down-tray" className="size-4" />
              Download number audio for offline
            </Link>
            <div id="numbers-levels" className="grid gap-2 sm:grid-cols-3">
              {NUMBER_LEVELS.map((levelOption) => (
                <button
                  key={levelOption}
                  id={`numbers-level-${levelOption}`}
                  type="button"
                  onClick={() => chooseLevel(levelOption)}
                  className="flex min-h-24 flex-col items-center justify-center gap-1 rounded-2xl border border-primary/25 bg-primary/5 px-3 py-3 text-center capitalize shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:border-primary/50 hover:bg-primary/10 active:scale-[0.98]"
                >
                  <span className="text-lg font-semibold tracking-tight">{levelOption}</span>
                  <span className="text-xs font-medium text-base-content/55">
                    {numberLevelLabel(levelOption)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : summary ? (
          <div
            id="numbers-summary"
            className="rounded-3xl border border-primary/25 bg-gradient-to-br from-primary/15 via-base-200/70 to-base-200/40 p-6 text-center shadow-sm"
          >
            <h2 className="text-xl font-semibold tracking-tight">Number session complete</h2>
            <p id="numbers-summary-score" className="mt-1 text-sm text-base-content/65">
              {`You got ${passedCount} of ${NUMBER_LISTEN_ROUND_LIMIT} numbers right.`}
            </p>
            <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-center">
              <button
                id="numbers-restart"
                type="button"
                onClick={restart}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-content shadow-sm transition-all hover:brightness-110"
              >
                Play again
              </button>
              <button
                id="numbers-change-level"
                type="button"
                onClick={changeLevel}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-primary/35 bg-primary/10 px-5 py-2.5 text-sm font-semibold text-primary"
              >
                Change range
              </button>
            </div>
          </div>
        ) : unavailable ? (
          <div
            id="numbers-unavailable"
            className="rounded-3xl border border-dashed border-base-300 bg-base-200/40 p-8 text-center"
          >
            <p className="text-sm text-base-content/65">
              That number game is not available. Choose another range.
            </p>
            <button
              id="numbers-change-level"
              type="button"
              onClick={changeLevel}
              className="mt-4 rounded-2xl bg-primary px-4 py-2 text-sm font-semibold text-primary-content"
            >
              Choose a range
            </button>
          </div>
        ) : current ? (
          <div
            id="numbers-question"
            data-question-id={current.id}
            data-audio-url={audioUrl}
            data-audio-text={current.zhText}
            data-audio-blocked={String(audioBlocked)}
            data-answered={String(answer !== null)}
            className="space-y-4"
          >
            <audio
              id="numbers-audio"
              ref={audioRef}
              src={audioUrl || undefined}
              preload="auto"
              className="hidden"
              onError={reportAudioError}
            />

            <div className="flex items-center justify-between gap-2 rounded-2xl border border-base-300/60 bg-base-200/40 px-3 py-1.5 text-xs">
              <span id="numbers-progress">
                {`${level} · Question ${qIndex + 1} of ${NUMBER_LISTEN_ROUND_LIMIT}`}
              </span>
              <button
                id="numbers-change"
                type="button"
                onClick={changeLevel}
                className="rounded-full px-2.5 py-1 text-xs font-semibold text-primary hover:bg-primary/10"
              >
                Change
              </button>
            </div>

            <div className="flex flex-col items-center gap-2 pt-2">
              <button
                id="numbers-replay"
                type="button"
                onClick={playCurrentAudio}
                aria-label="Replay number audio"
                className="flex size-16 items-center justify-center rounded-full border border-primary/35 bg-primary/10 text-primary shadow-sm hover:bg-primary/20 active:scale-95"
              >
                <Icon name="hero-speaker-wave" className="size-8" />
              </button>
              <p className="text-center text-xs text-base-content/50">
                Listen, then type the number.
              </p>
              {audioBlocked ? (
                <div
                  id="numbers-audio-error"
                  className="rounded-2xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-center text-xs text-base-content/80"
                >
                  <p>Audio unavailable for this number.</p>
                  <button
                    id="numbers-audio-retry"
                    type="button"
                    onClick={retryAudio}
                    className="mt-2 rounded-full border border-primary/40 bg-primary/10 px-3 py-1 font-semibold text-primary"
                  >
                    Retry audio
                  </button>
                </div>
              ) : null}
            </div>

            {answer === null && !audioBlocked ? (
              <form id="numbers-answer-form" onSubmit={submitAnswer} className="space-y-3">
                <div className="fieldset mb-2">
                  <label htmlFor="numbers-answer-input">
                    <span className="label mb-1">Your answer</span>
                    <input
                      id="numbers-answer-input"
                      name="answer"
                      type="text"
                      maxLength={60}
                      autoComplete="off"
                      placeholder={
                        isZh
                          ? 'e.g. 105, 一百零五, or yi bai ling wu'
                          : `e.g. 105 or ${language === 'fr' ? 'cent cinq' : 'ciento cinco'}`
                      }
                      required
                      value={inputValue}
                      onChange={(event) => setInputValue(event.target.value)}
                      className="w-full input"
                    />
                  </label>
                </div>
                {answerError ? (
                  <p id="numbers-answer-error" className="text-sm font-medium text-rose-600">
                    {answerError}
                  </p>
                ) : null}
                <button
                  id="numbers-submit"
                  type="submit"
                  className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-sm font-semibold text-primary-content shadow-sm"
                >
                  Check answer
                </button>
              </form>
            ) : (
              <div
                id="numbers-answer-submitted"
                className="rounded-2xl border border-base-300/60 bg-base-200/40 p-4"
              >
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-base-content/50">
                  Your answer
                </p>
                <p id="numbers-submitted-answer" className="mt-1 text-sm text-base-content/80">
                  {answer}
                </p>
              </div>
            )}

            {graded && score !== null ? (
              <div
                id="numbers-result"
                data-correct={String(score >= 80)}
                className={[
                  'rounded-3xl border p-4 shadow-sm',
                  score >= 80
                    ? 'border-emerald-500/40 bg-emerald-500/10'
                    : 'border-rose-500/40 bg-rose-500/10',
                ].join(' ')}
              >
                <div className="flex items-center justify-between gap-2">
                  <p id="numbers-result-title" className="text-sm font-semibold">
                    {score >= 80 ? 'Correct' : 'Not quite'}
                  </p>
                  <p id="numbers-score" className="text-sm font-semibold tabular-nums">
                    {`${score} / 100`}
                  </p>
                </div>
                <div
                  id="numbers-correct-answer"
                  className="mt-3 space-y-1 rounded-2xl border border-base-300/60 bg-base-100/40 p-3 text-sm"
                >
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-base-content/50">
                    Correct number
                  </p>
                  <p
                    id="numbers-correct-value"
                    className={isZh ? 'font-cjk text-base font-semibold' : 'text-base font-semibold'}
                  >
                    {current.value}
                  </p>
                  <p id="numbers-correct-zh" className="text-sm font-medium text-primary">
                    {current.zhText}
                  </p>
                  {readingAid && current.pinyin ? (
                    <p id="numbers-correct-pinyin" className="text-sm text-base-content/70">
                      {current.pinyin}
                    </p>
                  ) : null}
                  {(language === 'zh' ||
                    current.variants.length > 1 ||
                    (current.variants.length === 1 &&
                      current.variants[0] !== current.zhText)) && (
                    <p id="numbers-correct-variants" className="text-xs text-base-content/55">
                      {current.variants.join(' · ')}
                    </p>
                  )}
                </div>
                <button
                  id="numbers-next"
                  type="button"
                  onClick={nextQuestion}
                  className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-sm font-semibold text-primary-content shadow-sm"
                >
                  {qIndex === NUMBER_LISTEN_ROUND_LIMIT - 1 ? 'See results' : 'Next number'}
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </AppShell>
  );
}
