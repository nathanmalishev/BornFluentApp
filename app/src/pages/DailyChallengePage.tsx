import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { languageConfig, languagePath, type LanguageCode } from '../lib/languages';
import { Link, useSearchParams } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { Icon } from '../components/Icon';
import { speakText } from '../components/games/speech';
import { useApp } from '../lib/store';
import { entryDisplay, sentenceDisplay } from '../lib/script';
import type { DictionaryIndex } from '../lib/catalog';
import type { DictionaryEntry } from '../lib/types';
import { playWordClip } from '../lib/audio/clipPlayer';
import { hapticForScore } from '../lib/haptics';
import { localDateKey } from '../lib/activity';
import {
  applyDailyCompletion,
  canonicalDailyQuestionIndex,
  encodeDailyAnswers,
  evaluateDailySession,
  formatDailyDefinition,
  loadDailyProgress,
  parseDailyQuestionIndex,
  saveDailyProgress,
  todayChallenge,
  type DailyChallengeStore,
  type DailyOption,
  type DailyQuestion,
} from '../lib/dailyChallenge';

function optionButtonClass(
  answered: boolean,
  selectedId: string | null,
  correctId: string,
  optionId: string,
): string {
  const base =
    'relative flex min-h-20 w-full flex-col items-center justify-center gap-1 rounded-2xl border p-3 text-center shadow-sm transition-all duration-150 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default';
  const condition =
    answered && optionId === correctId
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

function blankClass(answered: boolean, correct: boolean): string {
  if (!answered) {
    return 'inline-flex min-h-10 min-w-14 items-center justify-center rounded-xl border border-dashed border-primary/50 bg-primary/10 px-2 align-middle text-primary';
  }
  return correct
    ? 'inline-flex min-h-10 min-w-14 items-center justify-center rounded-xl border border-emerald-500/60 bg-emerald-500/10 px-2 align-middle text-emerald-700 dark:text-emerald-300'
    : 'inline-flex min-h-10 min-w-14 items-center justify-center rounded-xl border border-rose-500/60 bg-rose-500/10 px-2 align-middle text-rose-700 dark:text-rose-300';
}

function feedbackClass(correct: boolean): string {
  return correct
    ? 'rounded-3xl border border-emerald-500/40 bg-emerald-500/10 p-4 shadow-sm'
    : 'rounded-3xl border border-rose-500/40 bg-rose-500/10 p-4 shadow-sm';
}

function graphemeIndexRange(
  text: string,
  substring: string,
): { start: number; end: number } | null {
  const index = text.indexOf(substring);
  if (index < 0) return null;
  const start = Array.from(text.slice(0, index)).length;
  return { start, end: start + Array.from(substring).length };
}

function clozeSentenceParts(
  question: DailyQuestion,
  dictionary: DictionaryIndex,
  script: 'simplified' | 'traditional',
  blankDisplay: string,
  language: LanguageCode = 'zh',
): { before: string; blank: string; after: string } {
  const round = question.cloze;
  if (!round) return { before: '', blank: blankDisplay, after: '' };
  const display = sentenceDisplay(round.sentence, dictionary, script, language);
  const chars = Array.from(display);
  const blank = round.blank;
  let range: { start: number; end: number } | null = null;
  if (
    typeof blank.charStart === 'number' &&
    typeof blank.charEnd === 'number' &&
    blank.charStart >= 0 &&
    blank.charEnd > blank.charStart &&
    blank.charEnd <= chars.length
  ) {
    range = { start: blank.charStart, end: blank.charEnd };
  } else {
    range = graphemeIndexRange(
      round.sentence.zhText,
      blank.surface ?? blank.entry.simplified,
    );
  }
  if (!range) return { before: display, blank: blankDisplay, after: '' };
  return {
    before: chars.slice(0, range.start).join(''),
    blank: chars.slice(range.start, range.end).join('') || blankDisplay,
    after: chars.slice(range.end).join(''),
  };
}

function chineseOptionDisplay(
  question: DailyQuestion,
  option: DailyOption,
  dictionary: DictionaryIndex,
  script: 'simplified' | 'traditional',
  language: LanguageCode = 'zh',
): string {
  if (question.type === 'cloze' || question.type === 'listening') {
    const entryId = Number(option.id);
    const entry = Number.isInteger(entryId) ? dictionary.byId.get(entryId) : null;
    if (question.type === 'cloze' && question.cloze?.blank.surface) {
      const blank = question.cloze.blank;
      if (option.id === String(blank.entry.id)) return blank.surface ?? option.label;
    }
    if (entry && option.label === entry.simplified) return entryDisplay(entry, script, language);
  }
  return option.label;
}

export function DailyChallengePage() {
  const { user, dictionary, catalog, wordProgress, settings, recordActivity, language } = useApp();
  const readingAid = languageConfig(language).features.readingAid;
  const [searchParams, setSearchParams] = useSearchParams();
  const query = searchParams.toString();
  const params = useMemo(() => new URLSearchParams(query), [query]);
  const active = params.has('q') || params.has('answers');
  const userId = user?.id ?? 0;
  const todayKey = localDateKey();

  const nowRef = useRef(new Date());
  const challenge = useMemo(
    () =>
      todayChallenge({
        date: nowRef.current,
        userId,
        dictionary: dictionary.entries,
        stories: catalog.stories,
        wordProgress,
        now: nowRef.current,
        language,
      }),
    [userId, dictionary.entries, catalog.stories, wordProgress, todayKey, language],
  );
  const total = challenge.questions.length;

  const [store, setStore] = useState<DailyChallengeStore | null>(null);
  const storeRef = useRef<DailyChallengeStore | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [practiceSummary, setPracticeSummary] = useState<{
    score: number;
    correct: number;
    total: number;
  } | null>(null);
  const completingRef = useRef<string | null>(null);
  const nextButtonRef = useRef<HTMLButtonElement | null>(null);
  const arenaRef = useRef<HTMLDivElement | null>(null);
  const prevQuestionKeyRef = useRef<string | null>(null);
  const prevAnsweredRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    void loadDailyProgress(language).then((next) => {
      if (cancelled) return;
      storeRef.current = next;
      setStore(next);
      setLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, [userId, todayKey, language]);

  const record = store
    ? store.records[`${userId}:${challenge.dateKey}`] ?? null
    : null;
  const completed = record?.completed === true;

  const answersParam = params.get('answers');
  const requestedQuestionIndex = parseDailyQuestionIndex(params.get('q'));
  const questionIndex = canonicalDailyQuestionIndex(
    challenge,
    answersParam,
    requestedQuestionIndex,
  );
  const evaluation = useMemo(
    () => evaluateDailySession(challenge, answersParam, questionIndex),
    [challenge, answersParam, questionIndex],
  );
  const question = questionIndex < total ? challenge.questions[questionIndex] : null;
  const selectedOptionId =
    evaluation.currentAnswer !== null ? String(evaluation.currentAnswer) : null;

  useEffect(() => {
    const key = question?.key ?? null;
    if (evaluation.answered && !prevAnsweredRef.current) {
      nextButtonRef.current?.focus();
    } else if (key && prevQuestionKeyRef.current && key !== prevQuestionKeyRef.current) {
      const firstOption = arenaRef.current?.querySelector<HTMLButtonElement>(
        '#daily-options button',
      );
      firstOption?.focus();
    }
    prevQuestionKeyRef.current = key;
    prevAnsweredRef.current = evaluation.answered;
  }, [question?.key, evaluation.answered]);

  const applyParams = useCallback(
    (next: Record<string, string>) => {
      setSearchParams(new URLSearchParams(next), { replace: true });
    },
    [setSearchParams],
  );

  const completeChallenge = useCallback(
    async (snapshot?: ReturnType<typeof evaluateDailySession>) => {
      const evalNow =
        snapshot ?? evaluateDailySession(challenge, answersParam, total);
      if (total === 0 || evalNow.answeredCount < total) return;
      const runKey = `${challenge.dateKey}:${encodeDailyAnswers(evalNow.answers) ?? ''}`;
      if (completingRef.current === runKey) return;
      completingRef.current = runKey;
      const baseStore = storeRef.current ?? (await loadDailyProgress(language));
      const result = applyDailyCompletion(baseStore, {
        language,
        userId,
        dateKey: challenge.dateKey,
        score: evalNow.score,
        correct: evalNow.correctCount,
        answeredCount: evalNow.answeredCount,
        questionKeys: challenge.questionKeys,
        completedAt: new Date().toISOString(),
      });
      storeRef.current = result.store;
      setStore(result.store);
      await saveDailyProgress(result.store, language);
      hapticForScore(evalNow.score);
      if (result.newlyCompleted) {
        recordActivity(
          { type: 'daily_challenge', score: result.record.score },
          {
            dedupeKey: `daily_challenge:${userId}:${challenge.dateKey}`,
            dedupeWindowMs: 24 * 60 * 60_000,
          },
        );
      } else {
        setPracticeSummary({
          score: evalNow.score,
          correct: evalNow.correctCount,
          total,
        });
      }
      setSearchParams(new URLSearchParams(), { replace: true });
    },
    [
      challenge,
      answersParam,
      total,
      userId,
      recordActivity,
      setSearchParams,
    ],
  );

  // Canonicalize stale/invalid question indices instead of rendering a dead end.
  useEffect(() => {
    if (!loaded || !active || total === 0) return;
    if (params.get('q') === null) return;
    if (requestedQuestionIndex === questionIndex) return;
    const next = new URLSearchParams(query);
    next.set('q', String(questionIndex));
    setSearchParams(next, { replace: true });
  }, [
    loaded,
    active,
    total,
    query,
    params,
    requestedQuestionIndex,
    questionIndex,
    setSearchParams,
  ]);

  // Support resuming/finishing from a URL already at q=total.
  useEffect(() => {
    if (!loaded || !active || total === 0 || questionIndex < total) return;
    if (evaluation.answeredCount < total) return;
    void completeChallenge();
  }, [
    loaded,
    active,
    total,
    questionIndex,
    evaluation.answeredCount,
    completeChallenge,
  ]);

  const startChallenge = () => {
    setPracticeSummary(null);
    completingRef.current = null;
    applyParams({ q: '0' });
  };

  const answerOption = (optionId: string) => {
    if (!active || !question || evaluation.answered) return;
    const numeric = Number(optionId);
    if (!Number.isInteger(numeric) || numeric <= 0) return;
    const nextAnswers = evaluation.answers.slice();
    nextAnswers[questionIndex] = numeric;
    const next: Record<string, string> = { q: String(questionIndex) };
    const encoded = encodeDailyAnswers(nextAnswers);
    if (encoded) next.answers = encoded;
    applyParams(next);
  };

  const nextQuestion = () => {
    if (!question) return;
    if (questionIndex + 1 >= total) {
      void completeChallenge(evaluation);
      return;
    }
    const next: Record<string, string> = { q: String(questionIndex + 1) };
    const encoded = encodeDailyAnswers(evaluation.answers);
    if (encoded) next.answers = encoded;
    applyParams(next);
  };

  const playQuestionAudio = (entry: DictionaryEntry) => {
    if (entry.audioKey && entry.audioKey.trim() !== '') {
      void playWordClip(entry, { onError: () => speakText(entry.simplified, language) });
    } else {
      speakText(entry.simplified, language);
    }
  };

  const script = language === 'zh' ? settings.script : 'simplified';
  const targetEntry: DictionaryEntry | null =
    question?.entry ??
    (question?.entryId != null ? dictionary.byId.get(question.entryId) ?? null : null);

  const status = !loaded
    ? 'loading'
    : completed && !active
      ? 'complete'
      : active
        ? 'in_progress'
        : 'not_started';

  const selectedOption =
    question && selectedOptionId
      ? question.options.find((option) => option.id === selectedOptionId) ?? null
      : null;
  const correctOption = question
    ? question.options.find((option) => option.id === question.correctOptionId) ?? null
    : null;

  const parts =
    question?.type === 'cloze'
      ? clozeSentenceParts(
          question,
          dictionary,
          script,
          selectedOption
            ? chineseOptionDisplay(question, selectedOption, dictionary, script, language)
            : '＿＿',
          language,
        )
      : null;

  const rem = Math.max(0, total - evaluation.answeredCount);

  return (
    <AppShell activeNav="vocab">
      <div id="daily-page" className="space-y-5 py-2">
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-medium uppercase tracking-[0.18em] text-primary">Daily</p>
            <h1 className="text-2xl font-semibold tracking-tight">Daily challenge</h1>
            <p className="text-sm text-base-content/70">
              {language === 'zh'
                ? 'One short mixed challenge each day — a little reading, listening, and review.'
                : 'One short mixed challenge each day — a little reading and review.'}
            </p>
          </div>
          <Link
            id="daily-back-link"
            to={languagePath(language, '/progress')}
            aria-label="Back to progress"
            className="flex size-11 shrink-0 items-center justify-center rounded-full border border-base-300/70 bg-base-200/50 text-base-content/70 transition-colors hover:bg-base-200 hover:text-base-content focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <Icon name="hero-arrow-left" className="size-5" />
          </Link>
        </header>

        {status === 'loading' ? (
          <div
            id="daily-loading"
            role="status"
            className="rounded-3xl border border-base-300/60 bg-base-200/40 p-8 text-center text-sm text-base-content/60"
          >
            Loading today&apos;s challenge…
          </div>
        ) : (
          <>
            <section
              id="daily-status"
              data-status={status}
              className="rounded-3xl border border-primary/25 bg-gradient-to-br from-primary/15 via-base-200/70 to-base-200/40 p-5 shadow-sm"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-primary">
                    {status === 'complete'
                      ? 'Completed today'
                      : status === 'in_progress'
                        ? completed
                          ? 'Practice replay'
                          : 'In progress'
                        : 'Not started'}
                  </p>
                  <p className="mt-1 text-sm text-base-content/70">
                    {challenge.dateKey} · {total} {total === 1 ? 'question' : 'questions'}
                  </p>
                  {status === 'complete' && record && (
                    <p id="daily-completed-score" className="mt-1 text-lg font-semibold">
                      Score {record.score}% · {record.answeredCount} of {record.questionKeys.length}{' '}
                      answered
                    </p>
                  )}
                  {status === 'in_progress' && (
                    <p className="mt-1 text-xs text-base-content/60">
                      {`${rem} ${rem === 1 ? 'question' : 'questions'} remaining`}
                    </p>
                  )}
                  {status === 'not_started' && (
                    <p className="mt-1 text-xs text-base-content/60">
                      {language === 'zh'
                        ? 'Mixes cloze reading, tone, meaning, and listening where audio is available.'
                        : 'Mixes cloze reading and meaning questions.'}
                    </p>
                  )}
                </div>
                <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                  <Icon name="hero-calendar-days" className="size-6" />
                </span>
              </div>

              {status === 'not_started' && (
                <button
                  id="daily-start"
                  type="button"
                  onClick={startChallenge}
                  className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-sm font-semibold text-primary-content shadow-sm transition-all duration-150 hover:brightness-110 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <Icon name="hero-play" className="size-4" />
                  Start daily challenge
                </button>
              )}

              {status === 'complete' && (
                <>
                  {practiceSummary && (
                    <p
                      id="daily-practice-summary"
                      className="mt-2 rounded-xl bg-base-100/50 px-3 py-2 text-xs text-base-content/70"
                    >
                      Practice run: {practiceSummary.correct} of {practiceSummary.total} correct (
                      {practiceSummary.score}%).
                    </p>
                  )}
                  <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                    <button
                      id="daily-replay"
                      type="button"
                      onClick={startChallenge}
                      className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-2xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-content shadow-sm transition-all duration-150 hover:brightness-110 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    >
                      <Icon name="hero-arrow-path" className="size-4" />
                      Practice again
                    </button>
                    <Link
                      id="daily-completed-progress-link"
                      to={languagePath(language, '/progress')}
                      className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-2xl border border-base-300 bg-base-100/50 px-5 py-2.5 text-sm font-medium text-base-content/80 transition-colors hover:bg-base-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    >
                      <Icon name="hero-fire" className="size-4" />
                      View progress
                    </Link>
                  </div>
                </>
              )}
            </section>

            {status === 'in_progress' && question && (
              <>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-3 text-xs font-medium text-base-content/60">
                    <span id="daily-progress" aria-live="polite">
                      {`Question ${questionIndex + 1} of ${total}`}
                    </span>
                    <span id="daily-remaining" aria-live="polite">{`${rem} remaining`}</span>
                  </div>
                  <div
                    className="h-1.5 overflow-hidden rounded-full bg-base-300/60"
                    role="progressbar"
                    aria-label="Daily challenge progress"
                    aria-valuemin={0}
                    aria-valuemax={total}
                    aria-valuenow={evaluation.answeredCount}
                  >
                    <div
                      className="h-full rounded-full bg-primary transition-all duration-300"
                      style={{ width: `${Math.round((evaluation.answeredCount / total) * 100)}%` }}
                    />
                  </div>
                </div>

                <div
                  id="daily-arena"
                  ref={arenaRef}
                  data-question-key={question.key}
                  data-question-type={question.type}
                  data-answered={String(evaluation.answered)}
                  className="space-y-4"
                >
                  <div
                    id="daily-question"
                    className="rounded-3xl border border-base-300/70 bg-gradient-to-br from-base-200/90 via-base-200/70 to-base-100/60 p-5 text-center shadow-sm"
                  >
                    <p
                      id="daily-prompt"
                      className="text-xs font-semibold uppercase tracking-[0.16em] text-base-content/50"
                    >
                      {question.prompt}
                    </p>

                    {question.type === 'cloze' && parts && (
                      <p
                        id="daily-cloze-sentence"
                        className="mt-3 font-cjk text-2xl font-semibold leading-loose tracking-tight sm:text-3xl"
                      >
                        <span>{parts.before}</span>
                        <span
                          id="daily-blank"
                          className={blankClass(evaluation.answered, evaluation.correct)}
                        >
                          {evaluation.answered
                            ? selectedOption
                              ? chineseOptionDisplay(question, selectedOption, dictionary, script, language)
                              : parts.blank
                            : '＿＿'}
                        </span>
                        <span>{parts.after}</span>
                      </p>
                    )}

                    {question.type === 'listening' && targetEntry && (
                      <div className="mt-3 flex flex-col items-center gap-2">
                        <button
                          id="daily-play-audio"
                          type="button"
                          onClick={() => playQuestionAudio(targetEntry)}
                          aria-label="Play audio"
                          className="flex size-16 items-center justify-center rounded-full border border-primary/35 bg-primary/10 text-primary shadow-sm transition-all duration-150 hover:bg-primary/20 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                        >
                          <Icon name="hero-speaker-wave" className="size-8" />
                        </button>
                        <p className="text-xs text-base-content/50">Tap to hear the word</p>
                      </div>
                    )}

                    {(question.type === 'meaning' || question.type === 'tone') && targetEntry && (
                      <p
                        id="daily-word"
                        className="mt-3 font-cjk text-5xl font-semibold leading-tight tracking-tight"
                      >
                        {entryDisplay(targetEntry, script, language)}
                      </p>
                    )}

                    {question.type === 'listening' && targetEntry && evaluation.answered && (
                      <p
                        id="daily-word"
                        className="mt-3 font-cjk text-4xl font-semibold leading-tight tracking-tight"
                      >
                        {entryDisplay(targetEntry, script, language)}
                      </p>
                    )}
                  </div>

                  <div id="daily-options" className="grid grid-cols-2 gap-3">
                    {question.options.map((option) => {
                      const display = chineseOptionDisplay(question, option, dictionary, script, language);
                      const compact = question.type === 'meaning';
                      return (
                        <button
                          key={option.id}
                          id={`daily-option-${option.id}`}
                          type="button"
                          onClick={() => answerOption(option.id)}
                          disabled={evaluation.answered}
                          aria-label={`Choose ${display}`}
                          aria-pressed={selectedOptionId === option.id}
                          className={optionButtonClass(
                            evaluation.answered,
                            selectedOptionId,
                            question.correctOptionId,
                            option.id,
                          )}
                        >
                          {compact ? (
                            <span className="text-sm font-medium leading-snug text-base-content/85">
                              {display}
                            </span>
                          ) : (
                            <span className="font-cjk break-words text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">
                              {display}
                            </span>
                          )}
                          {!compact &&
                            readingAid &&
                            option.sublabel &&
                            (question.type === 'cloze' ||
                              question.type === 'tone' ||
                              evaluation.answered) && (
                              <span className="text-sm font-medium text-primary">
                                {option.sublabel}
                              </span>
                            )}
                        </button>
                      );
                    })}
                  </div>

                  {evaluation.answered && (
                    <div
                      id="daily-feedback"
                      className={feedbackClass(evaluation.correct)}
                      role="status"
                      aria-live="polite"
                      aria-atomic="true"
                    >
                      <div className="flex items-start gap-3">
                        <span
                          className={[
                            'mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-2xl',
                            evaluation.correct
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                              : 'bg-rose-500/15 text-rose-600 dark:text-rose-300',
                          ].join(' ')}
                        >
                          <Icon
                            name={evaluation.correct ? 'hero-check-circle' : 'hero-x-circle'}
                            className="size-6"
                          />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p id="daily-feedback-title" className="text-sm font-semibold">
                            {evaluation.correct ? 'Correct!' : 'Not quite'}
                          </p>
                          <div
                            id="daily-answer"
                            className="mt-0.5 space-y-0.5 text-sm leading-relaxed text-base-content/75"
                          >
                            <p>
                              <span id="daily-answer-text" className="font-semibold">
                                {correctOption
                                  ? chineseOptionDisplay(
                                      question,
                                      correctOption,
                                      dictionary,
                                      script,
                                      language,
                                    )
                                  : ''}
                              </span>
                              {targetEntry && (
                                <>
                                  {readingAid && (
                                    <>
                                      {' '}
                                      <span className="font-semibold text-primary">
                                        {targetEntry.pinyin}
                                      </span>
                                    </>
                                  )}{' '}
                                  <span className="text-base-content/60">
                                    — {formatDailyDefinition(targetEntry)}
                                  </span>
                                </>
                              )}
                            </p>
                            {question.type === 'cloze' && question.cloze?.sentence.enText && (
                              <p id="daily-translation" className="text-xs text-base-content/55">
                                {question.cloze.sentence.enText}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>

                      <button
                        id="daily-next"
                        ref={nextButtonRef}
                        type="button"
                        onClick={nextQuestion}
                        className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-sm font-semibold text-primary-content shadow-sm transition-all duration-150 hover:brightness-110 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                      >
                        {questionIndex + 1 >= total ? 'Finish challenge' : 'Next question'}
                        <Icon name="hero-arrow-right" className="size-4" />
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
