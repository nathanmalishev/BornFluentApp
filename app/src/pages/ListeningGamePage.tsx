import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  languageConfig,
  languageLevels,
  languagePath,
  levelLabel,
  parseLevel as parseLanguageLevel,
  type LanguageCode,
} from '../lib/languages';
import { AppShell } from '../components/AppShell';
import { Icon } from '../components/Icon';
import { speakText, stopSpeech } from '../components/games/speech';
import { api, ApiError } from '../lib/api';
import { useApp } from '../lib/store';
import { hapticForScore } from '../lib/haptics';
import {
  DEFAULT_LIMIT,
  PASSING_SCORE,
  availableListeningCounts,
  gradeListening as gradeListeningLocal,
  listListeningFocusSentenceIds,
  listListeningRounds,
  missedCounts,
  type ListeningMiss,
  type ListeningRound,
} from '../lib/listening';
import { playSentenceClip, stopClip } from '../lib/audio/clipPlayer';

const MAX_ANSWER_GRAPHEMES = 300;
const LISTENING_URL_KEYS = ['level', 'seed', 'q', 'a', 's', 'r', 'm'] as const;

interface ServerMisses {
  counts: Record<number, number>;
  focusIds: number[];
}

function randomSeed(): number {
  return Math.floor(Math.random() * 999_999_999) + 1;
}

function parseLevelForLanguage(value: unknown, language: LanguageCode): number | null {
  if (language === 'zh') {
    if (typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 9) {
      return value;
    }
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (/^[1-9]$/.test(trimmed)) return Number(trimmed);
    }
    return null;
  }
  return parseLanguageLevel(language, value);
}

function parseSeed(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!/^\+?\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed <= 0 || parsed > 999_999_999) return null;
  return parsed;
}

function parseScore(value: unknown): number | null {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100) {
    return value;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!/^\+?\d+$/.test(trimmed)) return null;
    const parsed = Number(trimmed);
    if (Number.isSafeInteger(parsed) && parsed >= 0 && parsed <= 100) return parsed;
  }
  return null;
}

function parseHistory(value: string | null): number[] {
  if (value === null || value === '') return [];
  const parts = value.split(',');
  const parsed = parts.map((part) => parseScore(part));
  if (!parsed.every((score): score is number => score !== null)) return [];
  return parsed.slice(0, DEFAULT_LIMIT);
}

function parseSentenceId(value: string): number | null {
  const trimmed = value.trim();
  if (!/^\+?\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) return null;
  return parsed;
}

function parseFocusIds(value: string): number[] | null {
  const parts = value.split(',');
  const parsed = parts.map(parseSentenceId);
  if (!parsed.every((id): id is number => id !== null)) return null;
  const unique: number[] = [];
  for (const id of parsed) {
    if (!unique.includes(id)) unique.push(id);
  }
  return unique.slice(0, DEFAULT_LIMIT);
}

function normalizeAnswer(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const normalized = raw.replace(/[\p{Cc}]+/gu, ' ').trim();
  if (normalized === '') return null;
  let length: number;
  const Segmenter = (Intl as any).Segmenter;
  if (typeof Segmenter === 'function') {
    try {
      length = Array.from(
        new Segmenter(undefined, { granularity: 'grapheme' }).segment(normalized),
      ).length;
    } catch {
      length = Array.from(normalized).length;
    }
  } else {
    length = Array.from(normalized).length;
  }
  if (length > MAX_ANSWER_GRAPHEMES) return null;
  return normalized;
}

function buildSessionParams(
  level: number,
  seed: number,
  q: number,
  history: number[],
  answer: string | null,
  score: number | null,
  focusIds: number[],
): Record<string, string> {
  const params: Record<string, string> = {
    level: String(level),
    seed: String(seed),
    q: String(q),
  };
  if (history.length > 0) params.r = history.join(',');
  if (focusIds.length > 0) params.m = focusIds.join(',');
  if (answer !== null) params.a = answer;
  if (typeof score === 'number' && Number.isInteger(score)) params.s = String(score);
  return params;
}

function listeningParamsMatch(
  current: URLSearchParams,
  expected: Record<string, string>,
): boolean {
  for (const key of current.keys()) {
    if (!(LISTENING_URL_KEYS as readonly string[]).includes(key)) return false;
  }
  const normalized: Record<string, string> = {};
  for (const key of LISTENING_URL_KEYS) {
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

function gradeErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'invalid_grade') {
      return 'The grader returned an unreadable result. Please try again.';
    }
    if (error.code === 'rate_limited') {
      return 'Too many checks in a row. Try again in 1 seconds.';
    }
  }
  return "We couldn't check your answer right now. Please try again.";
}

function progressPercent(answeredCount: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(100, Math.max(0, Math.trunc((answeredCount * 100) / total)));
}

function resultClass(passed: boolean): string {
  return passed
    ? 'rounded-3xl border border-emerald-500/40 bg-emerald-500/10 p-4 shadow-sm'
    : 'rounded-3xl border border-rose-500/40 bg-rose-500/10 p-4 shadow-sm';
}

export function ListeningGamePage() {
  const { catalog, user, listeningMisses, recordListeningResult, recordActivity, online, language, features } = useApp();
  const offlineGrading = !online;
  const [searchParams, setSearchParams] = useSearchParams();
  const query = searchParams.toString();
  const params = useMemo(() => new URLSearchParams(query), [query]);
  const config = languageConfig(language);
  const isChinese = language === 'zh';
  const levels = useMemo(() => languageLevels(language), [language]);

  const level = parseLevelForLanguage(params.get('level'), language);
  const parsedSeed = parseSeed(params.get('seed'));
  const hasValidSession = level !== null && parsedSeed !== null;
  const setup = !hasValidSession;

  const userId = user?.id ?? 1;

  const availableCounts = useMemo(
    () => availableListeningCounts(catalog.stories, language),
    [catalog.stories, language],
  );

  const [serverMisses, setServerMisses] = useState<ServerMisses | null>(null);

  useEffect(() => {
    if (!setup) return;
    if (offlineGrading) {
      setServerMisses(null);
      return;
    }
    let cancelled = false;
    api
      .listeningMisses()
      .then((res) => {
        if (cancelled) return;
        const counts: Record<number, number> = {};
        for (const l of languageLevels(language)) {
          const raw =
            res?.missed_counts?.[String(l)] ??
            (res?.missed_counts as Record<number, number> | undefined)?.[l];
          counts[l] = typeof raw === 'number' && Number.isFinite(raw) ? raw : 0;
        }
        const focusIds = Array.isArray(res?.focus_sentence_ids)
          ? res.focus_sentence_ids.filter(
              (id): id is number => typeof id === 'number' && Number.isInteger(id) && id > 0,
            )
          : [];
        setServerMisses({ counts, focusIds });
      })
      .catch(() => {
        /* best-effort merge; local store remains the source of truth */
      });
    return () => {
      cancelled = true;
    };
  }, [setup, offlineGrading, language]);

  const localMissRows = useMemo<ListeningMiss[]>(
    () =>
      Object.values(listeningMisses).map((miss) => ({
        userId,
        sentenceId: miss.sentenceId,
        missCount: miss.missCount,
        lastScore: miss.lastScore,
        lastMissedAt: miss.lastMissedAt,
      })),
    [listeningMisses, userId],
  );

  const localMissedCounts = useMemo(
    () => missedCounts(localMissRows, catalog.stories, userId, language),
    [localMissRows, catalog.stories, userId, language],
  );

  const displayMissedCount = useCallback(
    (l: number) =>
      Math.max(localMissedCounts[l] ?? 0, serverMisses?.counts[l] ?? 0),
    [localMissedCounts, serverMisses],
  );

  const loadFocusIds = useCallback(
    (targetLevel: number): number[] => {
      const local = listListeningFocusSentenceIds(
        localMissRows,
        catalog.stories,
        userId,
        targetLevel,
        DEFAULT_LIMIT,
        language,
      );
      if (!serverMisses) return local;
      const allowed = new Set<number>();
      for (const story of catalog.stories) {
        if (
          story.status !== 'published' ||
          story.source === 'custom' ||
          story.hskLevel !== targetLevel
        ) {
          continue;
        }
        for (const chapter of story.chapters ?? []) {
          for (const sentence of chapter.sentences ?? []) {
            if (
              typeof sentence.zhText === 'string' &&
              sentence.zhText !== '' &&
              typeof sentence.enText === 'string' &&
              sentence.enText !== ''
            ) {
              allowed.add(sentence.id);
            }
          }
        }
      }
      const combined = [...local];
      for (const id of serverMisses.focusIds) {
        if (allowed.has(id) && !combined.includes(id)) combined.push(id);
      }
      return combined.slice(0, DEFAULT_LIMIT);
    },
    [localMissRows, catalog.stories, userId, serverMisses, language],
  );

  const history = useMemo(() => parseHistory(params.get('r')), [query]);
  const qIndex = history.length;

  const focusCacheRef = useRef<{ key: string; ids: number[] } | null>(null);
  const focusIds = useMemo(() => {
    if (!hasValidSession || level === null || parsedSeed === null) return [];
    const hasM = params.has('m');
    const mRaw = hasM ? params.get('m') : null;
    if (mRaw !== null && mRaw !== '') {
      const parsedFocus = parseFocusIds(mRaw);
      return parsedFocus && parsedFocus.length > 0 ? parsedFocus : [];
    }
    if (mRaw === null && qIndex === 0) {
      const cacheKey = `${level}|${parsedSeed}|${qIndex}`;
      if (focusCacheRef.current?.key === cacheKey) {
        return focusCacheRef.current.ids;
      }
      const loaded = loadFocusIds(level);
      focusCacheRef.current = { key: cacheKey, ids: loaded };
      return loaded;
    }
    return [];
  }, [hasValidSession, query, level, parsedSeed, qIndex, loadFocusIds]);

  const rounds = useMemo<ListeningRound[]>(() => {
    if (!hasValidSession || level === null || parsedSeed === null) return [];
    return listListeningRounds(catalog.stories, {
      hskLevel: level,
      seed: parsedSeed,
      limit: DEFAULT_LIMIT,
      focusSentenceIds: focusIds,
      language,
    });
  }, [hasValidSession, level, parsedSeed, catalog.stories, focusIds, language]);

  const unavailable = hasValidSession && rounds.length < DEFAULT_LIMIT;
  const summary = hasValidSession && !unavailable && qIndex >= DEFAULT_LIMIT;
  const current =
    hasValidSession && !unavailable && !summary ? rounds[qIndex] ?? null : null;

  const rawAnswer = params.get('a');
  const answer =
    hasValidSession && !unavailable && !summary ? normalizeAnswer(rawAnswer) : null;
  const score = answer !== null ? parseScore(params.get('s')) : null;
  const pending =
    hasValidSession && !unavailable && !summary && answer !== null && score === null;
  const graded =
    hasValidSession && !unavailable && !summary && answer !== null && score !== null;
  const passed = graded && score !== null && score >= PASSING_SCORE;
  const answeredCount = qIndex + (graded ? 1 : 0);
  const passedCount =
    history.filter((value) => value >= PASSING_SCORE).length + (passed ? 1 : 0);

  const expectedParams = useMemo(() => {
    if (!hasValidSession || level === null || parsedSeed === null) {
      return {} as Record<string, string>;
    }
    return buildSessionParams(
      level,
      parsedSeed,
      qIndex,
      history,
      answer,
      score,
      focusIds,
    );
  }, [
    hasValidSession,
    level,
    parsedSeed,
    qIndex,
    history,
    answer,
    score,
    focusIds,
  ]);
  const expectedKey = JSON.stringify(expectedParams);

  useEffect(() => {
    if (!listeningParamsMatch(params, expectedParams)) {
      setSearchParams(new URLSearchParams(expectedParams), { replace: true });
    }
  }, [query, expectedKey]);

  const applyParams = useCallback(
    (next: Record<string, string>) => {
      setSearchParams(new URLSearchParams(next), { replace: true });
    },
    [setSearchParams],
  );

  const changeLevel = useCallback(() => {
    setSearchParams(new URLSearchParams(), { replace: true });
  }, [setSearchParams]);

  const chooseLevel = (targetLevel: number) => {
    const parsed = parseLevelForLanguage(targetLevel, language);
    if (parsed === null) return;
    if ((availableCounts[parsed] ?? 0) < DEFAULT_LIMIT) return;
    const focus = loadFocusIds(parsed);
    applyParams(
      buildSessionParams(parsed, randomSeed(), 0, [], null, null, focus),
    );
  };

  const sentence = current?.sentence ?? null;
  const sentenceChapter = sentence
    ? catalog.sentenceStory.get(sentence.id)?.chapter ?? null
    : null;
  const hasStandaloneSentenceAudio = Boolean(
    sentence?.audioKey && sentence.audioKey.trim() !== '',
  );
  const hasChapterAudio = Boolean(
    sentenceChapter?.audioKey && sentenceChapter.audioKey.trim() !== '',
  );
  const audioUrl =
    (hasStandaloneSentenceAudio ? sentence?.audioKey : sentenceChapter?.audioKey) ?? '';
  const audioStartMs = sentence
    ? hasStandaloneSentenceAudio
      ? 0
      : sentence.audioStartMs ?? 0
    : 0;
  const audioEndMs = sentence
    ? hasStandaloneSentenceAudio
      ? null
      : sentence.audioEndMs ?? null
    : null;

  const playCurrentAudio = useCallback(() => {
    if (!sentence) return;
    stopSpeech();
    if (hasStandaloneSentenceAudio || hasChapterAudio) {
      void playSentenceClip(sentence, sentenceChapter, {
        onError: () => speakText(sentence.zhText, language),
      });
    } else {
      stopClip();
      speakText(sentence.zhText, language);
    }
  }, [sentence, sentenceChapter, hasStandaloneSentenceAudio, hasChapterAudio, language]);

  const lastAudioRef = useRef<{ questionId: string; answered: boolean }>({
    questionId: '',
    answered: false,
  });
  const questionId = current?.questionKey ?? '';
  const audioAnswered = answer !== null;

  useEffect(() => {
    const last = lastAudioRef.current;
    if (questionId !== last.questionId) {
      lastAudioRef.current = { questionId, answered: audioAnswered };
      stopClip();
      stopSpeech();
      if (questionId && !audioAnswered) playCurrentAudio();
    } else if (last.answered && !audioAnswered) {
      lastAudioRef.current = { questionId, answered: false };
      stopClip();
      stopSpeech();
      if (questionId) playCurrentAudio();
    } else {
      lastAudioRef.current = { questionId, answered: audioAnswered };
      if (audioAnswered) {
        stopClip();
        stopSpeech();
      }
    }
  }, [questionId, audioAnswered]);

  useEffect(() => {
    return () => {
      stopClip();
      stopSpeech();
    };
  }, []);

  const [inputValue, setInputValue] = useState('');
  const [answerError, setAnswerError] = useState<string | null>(null);
  const [gradeError, setGradeError] = useState<{ key: string; message: string } | null>(
    null,
  );
  const [retryTick, setRetryTick] = useState(0);
  const startedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    setInputValue('');
    setAnswerError(null);
  }, [level, parsedSeed, qIndex, answer]);

  const gradingKey =
    pending && current && answer !== null && level !== null && parsedSeed !== null
      ? `${level}|${parsedSeed}|${qIndex}|${current.questionKey}|${answer}`
      : null;

  const activeGradeError =
    gradeError && gradingKey && gradeError.key === gradingKey
      ? gradeError.message
      : null;

  useEffect(() => {
    if (
      !pending ||
      !current ||
      answer === null ||
      !gradingKey ||
      level === null ||
      parsedSeed === null
    ) {
      if (!pending) startedKeyRef.current = null;
      return;
    }
    if (gradeError && gradeError.key === gradingKey) return;
    if (startedKeyRef.current === gradingKey) return;
    startedKeyRef.current = gradingKey;
    let cancelled = false;
    const gradingRequest = offlineGrading
      ? Promise.resolve(gradeListeningLocal(current.sentence, answer, language))
      : api.gradeListening(current.sentence.id, answer);
    gradingRequest
      .then((res) => {
        if (cancelled) return;
        const nextScore = res?.score;
        if (
          typeof nextScore !== 'number' ||
          !Number.isInteger(nextScore) ||
          nextScore < 0 ||
          nextScore > 100
        ) {
          setGradeError({
            key: gradingKey,
            message: 'The grader returned an unreadable result. Please try again.',
          });
          return;
        }
        recordListeningResult(current.sentence.id, nextScore);
        recordActivity(
          {
            type: 'listening_graded',
            score: nextScore,
            hskLevel:
              catalog.sentenceStory.get(current.sentence.id)?.story.hskLevel ?? undefined,
          },
          {
            dedupeKey: `listening_graded:${level}:${parsedSeed}:${qIndex}:${current.sentence.id}`,
            dedupeWindowMs: 6 * 60 * 60_000,
          },
        );
        setServerMisses(null);
        applyParams(
          buildSessionParams(
            level,
            parsedSeed,
            qIndex,
            history,
            answer,
            nextScore,
            focusIds,
          ),
        );
      })
      .catch((error) => {
        if (cancelled) return;
        setGradeError({ key: gradingKey, message: gradeErrorMessage(error) });
      });
    return () => {
      cancelled = true;
      if (startedKeyRef.current === gradingKey) startedKeyRef.current = null;
    };
  }, [pending, gradingKey, retryTick, offlineGrading, language]);

  const retryGrade = () => {
    setGradeError(null);
    startedKeyRef.current = null;
    setRetryTick((tick) => tick + 1);
  };

  const submitAnswer = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (
      !hasValidSession ||
      unavailable ||
      summary ||
      !current ||
      answer !== null ||
      level === null ||
      parsedSeed === null
    ) {
      return;
    }
    const normalized = normalizeAnswer(inputValue);
    if (normalized === null) {
      if (!isChinese && inputValue.replace(/[\p{Cc}]+/gu, ' ').trim() === '') {
        setAnswerError('Type what you heard before checking your answer.');
        return;
      }
      setAnswerError(
        isChinese
          ? `Your answer must be 1 to ${MAX_ANSWER_GRAPHEMES} characters. Enter what you heard in English, Chinese, or pinyin.`
          : `Your answer must be 1 to ${MAX_ANSWER_GRAPHEMES} characters. Enter what you heard in ${config.name} or English.`,
      );
      return;
    }
    setAnswerError(null);
    applyParams(
      buildSessionParams(
        level,
        parsedSeed,
        qIndex,
        history,
        normalized,
        null,
        focusIds,
      ),
    );
  };

  const nextQuestion = () => {
    if (
      !hasValidSession ||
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
    if (nextHistory.length >= DEFAULT_LIMIT) {
      const avg = nextHistory.reduce((sum, value) => sum + value, 0) / nextHistory.length;
      hapticForScore(avg);
    }
    applyParams(
      buildSessionParams(
        level,
        parsedSeed,
        nextHistory.length,
        nextHistory,
        null,
        null,
        focusIds,
      ),
    );
  };

  const restart = () => {
    if (level === null) return;
    const focus = loadFocusIds(level);
    applyParams(
      buildSessionParams(level, randomSeed(), 0, [], null, null, focus),
    );
  };

  const subtitle = setup
    ? isChinese
      ? 'Choose an HSK level, hear ten sentences, and write what you understood.'
      : 'Choose a level, hear ten sentences, and write what you understood.'
    : 'Hear the sentence and type what you understood.';
  const anyPlayable = levels.some(
    (l) => (availableCounts[l] ?? 0) >= DEFAULT_LIMIT,
  );
  const setupHeading = isChinese ? 'Choose your HSK level' : 'Choose your CEFR level';
  const setupIntro = isChinese
    ? 'Each game has 10 listening questions. Answer in English, Chinese characters, or pinyin (tones optional). You pass a question with a score of 80 or higher. Only Chinese-character answers can score 100; pinyin and English answers are capped at 90.'
    : `Each game has 10 listening questions. Answer in ${config.name} or English. You pass a question with a score of 80 or higher. Only a correct ${config.name} sentence can score 100; English answers are capped at 90.`;
  const levelsHeading = isChinese ? 'HSK categories' : 'CEFR levels';
  const emptyLevelCopy = isChinese
    ? 'A listening game needs at least 10 published sentences at one HSK level.'
    : 'A listening game needs at least 10 published sentences at one CEFR level.';
  const answerHint = isChinese
    ? 'Write the sentence in English, Chinese characters, or pinyin. Tone marks are optional. Score 100 requires Chinese characters.'
    : `Write the sentence in ${config.name} or English. A score of 100 requires a correct ${config.name} sentence; English answers are capped at 90.`;
  const summaryAverage =
    history.length > 0
      ? Math.trunc(history.reduce((sum, value) => sum + value, 0) / history.length)
      : 0;

  return (
    <AppShell activeNav="vocab">
      <div id="listening-page" className="space-y-5 py-2">
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-medium uppercase tracking-[0.18em] text-primary">
              Listening
            </p>
            <h1 className="text-2xl font-semibold tracking-tight">Listening game</h1>
            <p className="text-sm text-base-content/70">{subtitle}</p>
          </div>
          <Link
            id="listening-back-link"
            to={languagePath(language, '/vocab')}
            aria-label="Back to vocabulary"
            className="flex size-11 shrink-0 items-center justify-center rounded-full border border-base-300/70 bg-base-200/50 text-base-content/70 transition-colors hover:bg-base-200 hover:text-base-content focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <Icon name="hero-arrow-left" className="size-5" />
          </Link>
        </header>

        {setup ? (
          <div id="listening-setup" className="space-y-5">
            <section className="rounded-3xl border border-primary/25 bg-gradient-to-br from-primary/15 via-base-200/70 to-base-200/40 p-5 shadow-sm">
              <div className="flex items-start gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                  <Icon name="hero-language" className="size-5" />
                </span>
                <div className="min-w-0">
                  <h2 id="listening-setup-heading" className="text-base font-semibold tracking-tight">
                    {setupHeading}
                  </h2>
                  <p
                    id="listening-setup-intro"
                    className="mt-0.5 text-sm leading-relaxed text-base-content/65"
                  >
                    {setupIntro}
                  </p>
                </div>
              </div>
            </section>

            <section id="listening-levels" className="space-y-2">
              <h2
                id="listening-levels-heading"
                className="px-0.5 text-xs font-semibold uppercase tracking-[0.18em] text-base-content/55"
              >
                {levelsHeading}
              </h2>
              <div className="grid grid-cols-3 gap-2">
                {levels.map((l) => {
                  const count = availableCounts[l] ?? 0;
                  const playable = count >= DEFAULT_LIMIT;
                  const missed = displayMissedCount(l);
                  return (
                    <button
                      key={l}
                      id={`listening-level-${l}`}
                      type="button"
                      onClick={() => chooseLevel(l)}
                      disabled={!playable}
                      className={[
                        'flex min-h-24 flex-col items-center justify-center gap-1 rounded-2xl border px-3 py-3 text-center shadow-sm transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
                        playable
                          ? 'border-primary/25 bg-primary/5 hover:-translate-y-0.5 hover:border-primary/50 hover:bg-primary/10 active:scale-[0.98]'
                          : 'cursor-not-allowed border-base-300/50 bg-base-200/30 opacity-55',
                      ].join(' ')}
                    >
                      <span className="text-lg font-semibold tracking-tight">{levelLabel(language, l)}</span>
                      <span
                        id={`listening-level-${l}-count`}
                        className="text-[0.65rem] font-medium uppercase tracking-wider text-base-content/50"
                      >
                        {playable
                          ? `${count} sentences`
                          : `${count} / ${DEFAULT_LIMIT} needed`}
                      </span>
                      {missed > 0 ? (
                        <span
                          id={`listening-level-${l}-missed`}
                          className="text-[0.6rem] font-semibold uppercase tracking-wider text-primary"
                        >
                          {`${missed} to review`}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </section>

            {features.numberGames && (
            <section id="listening-numbers-hub" className="space-y-2">
              <h2 className="px-0.5 text-xs font-semibold uppercase tracking-[0.18em] text-base-content/55">
                Numbers only
              </h2>
              <div className="grid gap-2 sm:grid-cols-2">
                <Link
                  id="listening-numbers-practice-link"
                  to={languagePath(language, '/vocab/listen/numbers')}
                  className="flex items-center gap-3 rounded-2xl border border-primary/25 bg-primary/5 px-4 py-3 shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary/50 hover:bg-primary/10"
                >
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
                    <Icon name="hero-hashtag" className="size-5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold tracking-tight">
                      Number listening
                    </span>
                    <span className="block text-xs text-base-content/60">
                      Hear a number and write it
                    </span>
                  </span>
                </Link>
                <Link
                  id="listening-numbers-spot-link"
                  to={languagePath(language, '/vocab/listen/numbers/spot')}
                  className="flex items-center gap-3 rounded-2xl border border-primary/25 bg-primary/5 px-4 py-3 shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary/50 hover:bg-primary/10"
                >
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
                    <Icon name="hero-bell-alert" className="size-5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold tracking-tight">
                      Spot Your Number
                    </span>
                    <span className="block text-xs text-base-content/60">
                      Tap only when you hear yours
                    </span>
                  </span>
                </Link>
              </div>
            </section>
            )}

            {!anyPlayable ? (
              <div
                id="listening-empty"
                className="rounded-3xl border border-dashed border-base-300 bg-base-200/40 p-8 text-center"
              >
                <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                  <Icon name="hero-language" className="size-7" />
                </div>
                <h2 className="mt-4 text-lg font-semibold">Not enough sentences yet</h2>
                <p id="listening-empty-copy" className="mt-1 text-sm text-base-content/65">
                  {emptyLevelCopy}
                </p>
              </div>
            ) : null}
          </div>
        ) : unavailable ? (
          <div
            id="listening-empty"
            className="rounded-3xl border border-dashed border-base-300 bg-base-200/40 p-8 text-center"
          >
            <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <Icon name="hero-language" className="size-7" />
            </div>
            <h2 id="listening-unavailable-title" className="mt-4 text-lg font-semibold">
              {`Not enough sentences at ${level !== null ? levelLabel(language, level) : ''}`}
            </h2>
            <p className="mt-1 text-sm text-base-content/65">
              This category needs at least 10 published sentences for a full game.
            </p>
            <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-center">
              <button
                id="listen-change-level"
                type="button"
                onClick={changeLevel}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-content shadow-sm transition-all duration-150 hover:brightness-110 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <Icon name="hero-adjustments-horizontal" className="size-4" />
                Choose another level
              </button>
            </div>
          </div>
        ) : summary ? (
          <div
            id="listening-game-summary"
            className="rounded-3xl border border-primary/25 bg-gradient-to-br from-primary/15 via-base-200/70 to-base-200/40 p-6 text-center shadow-sm"
          >
            <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-primary/15 text-primary">
              <Icon name="hero-trophy" className="size-7" />
            </div>
            <h2 className="mt-4 text-xl font-semibold tracking-tight">
              Listening session complete
            </h2>
            <p id="listening-summary-score" className="mt-1 text-sm text-base-content/65">
              {`You passed ${history.filter((value) => value >= PASSING_SCORE).length} of ${DEFAULT_LIMIT} questions at ${level !== null ? levelLabel(language, level) : ''}.`}
            </p>
            <p
              id="listening-summary-average"
              className="mt-1 text-xs font-medium text-base-content/55"
            >
              {`Average score: ${summaryAverage} / 100`}
            </p>

            <div id="listening-summary-list" className="mt-5 space-y-2 text-left">
              {history.map((value, index) => (
                <div
                  key={index}
                  id={`listening-summary-item-${index}`}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-base-300/60 bg-base-100/40 px-3 py-2"
                >
                  <span className="text-sm font-medium text-base-content/70">
                    {`Question ${index + 1}`}
                  </span>
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    <span>{`${value} / 100`}</span>
                    <span
                      className={[
                        'rounded-full px-2 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wider',
                        value >= PASSING_SCORE
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
                      ].join(' ')}
                    >
                      {value >= PASSING_SCORE ? 'Passed' : 'Not yet'}
                    </span>
                  </span>
                </div>
              ))}
            </div>

            <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-center">
              <button
                id="listen-restart"
                type="button"
                onClick={restart}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-content shadow-sm transition-all duration-150 hover:brightness-110 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <Icon name="hero-arrow-path" className="size-4" />
                Play again
              </button>
              <button
                id="listen-change-level"
                type="button"
                onClick={changeLevel}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-primary/35 bg-primary/10 px-5 py-2.5 text-sm font-semibold text-primary transition-colors hover:bg-primary/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <Icon name="hero-adjustments-horizontal" className="size-4" />
                Change level
              </button>
              <Link
                id="listening-summary-back-link"
                to={languagePath(language, '/vocab')}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-base-300 bg-base-100/50 px-5 py-2.5 text-sm font-medium text-base-content/80 transition-colors hover:bg-base-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <Icon name="hero-rectangle-stack" className="size-4" />
                Back to vocabulary
              </Link>
            </div>
          </div>
        ) : (
          <div
            id="listening-question"
            data-question-id={current?.questionKey ?? ''}
            data-answered={String(answer !== null)}
            data-audio-url={audioUrl}
            data-audio-text={sentence?.zhText ?? ''}
            data-audio-start-ms={audioStartMs}
            data-audio-end-ms={audioEndMs ?? ''}
            className="space-y-4"
          >
            <audio id="listen-audio" preload="auto" className="hidden" />

            <div
              id="listening-selection"
              className="flex items-center justify-between gap-2 rounded-2xl border border-base-300/60 bg-base-200/40 px-3 py-1.5 text-xs"
            >
              <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-base-content/70">
                <Icon name="hero-language" className="size-3.5 shrink-0 text-primary" />
                <span id="listening-selection-label" className="truncate">
                  {`${level !== null ? levelLabel(language, level) : ''} · ${DEFAULT_LIMIT} questions`}
                </span>
              </span>
              <button
                id="listen-change-level"
                type="button"
                onClick={changeLevel}
                className="min-h-8 shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold text-primary transition-colors hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                Change
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-3 text-xs font-medium text-base-content/60">
                <span id="listening-progress">
                  {`Question ${qIndex + 1} of ${DEFAULT_LIMIT}`}
                </span>
                <span id="listening-score">
                  {`${passedCount} passed`} / {answeredCount}
                </span>
              </div>
              <div
                className="h-1.5 overflow-hidden rounded-full bg-base-300/60"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={DEFAULT_LIMIT}
                aria-valuenow={answeredCount}
              >
                <div
                  className="h-full rounded-full bg-primary transition-all duration-300"
                  style={{
                    width: `${progressPercent(answeredCount, DEFAULT_LIMIT)}%`,
                  }}
                />
              </div>
            </div>

            <div className="flex flex-col items-center gap-2 pt-1">
              <button
                id="listen-replay"
                type="button"
                onClick={playCurrentAudio}
                aria-label="Replay sentence audio"
                className="flex size-16 items-center justify-center rounded-full border border-primary/35 bg-primary/10 text-primary shadow-sm transition-all duration-150 hover:bg-primary/20 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <Icon name="hero-speaker-wave" className="size-8" />
              </button>
              <p className="text-center text-xs text-base-content/50">
                Listen, then write what you understood. Tap to replay.
              </p>
            </div>

            {answer === null ? (
              <form
                id="listen-answer-form"
                onSubmit={submitAnswer}
                className="space-y-3"
              >
                <div className="fieldset mb-2">
                  <label htmlFor="listen-answer-input">
                    <span className="label mb-1">Your answer</span>
                    <input
                      id="listen-answer-input"
                      name="answer"
                      type="text"
                      className="w-full input"
                      maxLength={MAX_ANSWER_GRAPHEMES}
                      autoComplete="off"
                      placeholder="Type what you heard…"
                      required
                      value={inputValue}
                      onChange={(event) => setInputValue(event.target.value)}
                    />
                  </label>
                </div>
                <p id="listen-answer-hint" className="text-xs leading-relaxed text-base-content/55">
                  {answerHint}
                </p>
                {answerError ? (
                  <p
                    id="listen-answer-error"
                    className="text-sm font-medium text-rose-600 dark:text-rose-300"
                  >
                    {answerError}
                  </p>
                ) : null}
                <button
                  id="listen-submit-answer"
                  type="submit"
                  className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-sm font-semibold text-primary-content shadow-sm transition-all duration-150 hover:brightness-110 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  Check answer
                  <Icon name="hero-arrow-right" className="size-4" />
                </button>
              </form>
            ) : (
              <div
                id="listen-answer-submitted"
                className="rounded-2xl border border-base-300/60 bg-base-200/40 p-4"
              >
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-base-content/50">
                  Your answer
                </p>
                <p
                  id="listen-submitted-answer"
                  className="mt-1 break-words text-sm text-base-content/80"
                >
                  {answer}
                </p>
              </div>
            )}

            {pending ? (
              activeGradeError === null ? (
                <div
                  id="listen-pending"
                  className="rounded-3xl border border-primary/25 bg-primary/5 p-4 text-center shadow-sm"
                >
                  <p className="text-sm font-medium text-base-content/70">
                    Checking your answer…
                  </p>
                </div>
              ) : (
                <div
                  id="listen-grade-error"
                  className="rounded-3xl border border-amber-500/40 bg-amber-500/10 p-4 shadow-sm"
                >
                  <p className="text-sm font-medium text-base-content/80">
                    {activeGradeError}
                  </p>
                  <button
                    id="listen-retry-grade"
                    type="button"
                    onClick={retryGrade}
                    className="mt-3 inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-2 text-sm font-semibold text-primary-content shadow-sm transition-all duration-150 hover:brightness-110 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  >
                    <Icon name="hero-arrow-path" className="size-4" />
                    Try again
                  </button>
                </div>
              )
            ) : null}

            {graded ? (
              <div id="listen-result" data-passed={String(passed)} className={resultClass(passed)}>
                <div className="flex items-start gap-3">
                  <span
                    className={[
                      'mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-2xl',
                      passed
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                        : 'bg-rose-500/15 text-rose-600 dark:text-rose-300',
                    ].join(' ')}
                  >
                    <Icon
                      name={passed ? 'hero-check-circle' : 'hero-x-circle'}
                      className="size-6"
                    />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p id="listen-result-title" className="text-sm font-semibold">
                        {passed ? 'Passed' : 'Not yet'}
                      </p>
                      <p id="listen-score" className="text-sm font-semibold tabular-nums">
                        {`${score} / 100`}
                      </p>
                    </div>
                    <p className="mt-0.5 text-xs text-base-content/55">
                      80 or above passes.
                    </p>

                    <div
                      id="listen-correct-answer"
                      className="mt-3 space-y-1 rounded-2xl border border-base-300/60 bg-base-100/40 p-3 text-sm"
                    >
                      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-base-content/50">
                        Correct sentence
                      </p>
                      <p
                        id="listen-correct-zh"
                        className="font-cjk text-base font-semibold leading-relaxed"
                      >
                        {sentence?.zhText}
                      </p>
                      {config.features.readingAid && (
                        <p id="listen-correct-pinyin" className="text-sm font-medium text-primary">
                          {sentence?.pinyin}
                        </p>
                      )}
                      <p id="listen-correct-en" className="text-sm text-base-content/70">
                        {sentence?.enText}
                      </p>
                    </div>
                  </div>
                </div>

                <button
                  id="listen-next"
                  type="button"
                  onClick={nextQuestion}
                  className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-sm font-semibold text-primary-content shadow-sm transition-all duration-150 hover:brightness-110 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  {qIndex === DEFAULT_LIMIT - 1 ? 'See results' : 'Next question'}
                  <Icon name="hero-arrow-right" className="size-4" />
                </button>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </AppShell>
  );
}
