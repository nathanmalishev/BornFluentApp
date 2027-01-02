import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { languageConfig, languagePath, levelLabel, type LanguageCode } from '../lib/languages';
import { Link, useSearchParams } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { Icon } from '../components/Icon';
import { formatDefinitions } from '../components/games/format';
import { useApp } from '../lib/store';
import { entryDisplay, sentenceDisplay } from '../lib/script';
import { hapticForScore } from '../lib/haptics';
import type { DictionaryIndex } from '../lib/catalog';
import type { DictionaryEntry } from '../lib/types';
import {
  CLOZE_LEVELS,
  clozeLevels,
  DEFAULT_CLOZE_LIMIT,
  buildClozeRounds,
  buildClozeSessionParams,
  clozeIsLast,
  clozeProgressPercent,
  clozeQuestionNumber,
  clozeSourceLabel,
  encodeClozeAnswers,
  evaluateClozeSession,
  parseClozeParams,
  type ClozeRound,
  type ClozeSource,
} from '../lib/cloze';

const CLOZE_URL_KEYS = ['level', 'seed', 'q', 'answers', 'source'] as const;

function randomSeed(): number {
  return Math.floor(Math.random() * 999_999_999) + 1;
}

function normalizedParams(params: URLSearchParams): Record<string, string> {
  const normalized: Record<string, string> = {};
  for (const key of CLOZE_URL_KEYS) {
    const value = params.get(key);
    if (value === null || value === '') continue;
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

function optionClass(
  answered: boolean,
  selectedId: number | null,
  correctId: number,
  optionId: number,
): string {
  const base =
    'relative flex min-h-24 w-full flex-col items-center justify-center gap-1 rounded-2xl border p-3 text-center shadow-sm transition-all duration-150 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default';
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

interface SegmentParts {
  before: string;
  blank: string;
  after: string;
}

function graphemeIndexRange(text: string, substring: string): { start: number; end: number } | null {
  const index = text.indexOf(substring);
  if (index < 0) return null;
  const start = Array.from(text.slice(0, index)).length;
  return { start, end: start + Array.from(substring).length };
}

function sentenceParts(
  round: ClozeRound,
  dictionary: DictionaryIndex,
  script: 'simplified' | 'traditional',
  blankDisplay: string,
  language: LanguageCode = 'zh',
): SegmentParts {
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
  if (!range) {
    return { before: display, blank: blankDisplay, after: '' };
  }
  return {
    before: chars.slice(0, range.start).join(''),
    blank: chars.slice(range.start, range.end).join('') || blankDisplay,
    after: chars.slice(range.end).join(''),
  };
}

export function ClozePage() {
  const { catalog, dictionary, settings, wordProgress, recordActivity, language } = useApp();
  const readingAid = languageConfig(language).features.readingAid;
  const [searchParams, setSearchParams] = useSearchParams();
  const query = searchParams.toString();
  const params = useMemo(() => new URLSearchParams(query), [query]);
  const parsed = useMemo(() => parseClozeParams(params, language), [params, language]);
  const session = parsed.kind === 'session' ? parsed : null;

  const [setupLevel, setSetupLevel] = useState(1);
  const [setupSource, setSetupSource] = useState<ClozeSource>('stories');

  const savedEntryIds = useMemo(() => {
    const ids = new Set<number>();
    for (const progress of Object.values(wordProgress)) {
      if (Number.isInteger(progress.dictionaryEntryId)) ids.add(progress.dictionaryEntryId);
    }
    return Array.from(ids).sort((a, b) => a - b);
  }, [wordProgress]);
  const myWordsCount = savedEntryIds.length;

  const rounds = useMemo(() => {
    if (!session) return [];
    return buildClozeRounds({
      stories: catalog.stories,
      entries: dictionary.entries,
      level: session.level,
      seed: session.seed,
      source: session.source,
      savedEntryIds,
      limit: DEFAULT_CLOZE_LIMIT,
      language,
    });
  }, [session?.level, session?.seed, session?.source, savedEntryIds, catalog.stories, dictionary.entries, language]);

  const total = rounds.length;
  const questionIndex = session ? Math.min(session.q, total) : 0;
  const current = questionIndex < rounds.length ? rounds[questionIndex] : null;
  const answersParam = encodeClozeAnswers(session?.answers ?? []);
  const evaluation = useMemo(
    () => evaluateClozeSession(rounds, answersParam, questionIndex),
    [rounds, answersParam, questionIndex],
  );
  const finished = total === 0 || questionIndex >= total;

  const expectedParams = useMemo(() => {
    if (!session) return {} as Record<string, string>;
    return buildClozeSessionParams({
      level: session.level,
      seed: session.seed,
      q: questionIndex,
      answers: evaluation.answers,
      source: session.source,
    });
  }, [session, questionIndex, evaluation.answers]);
  const expectedKey = JSON.stringify(expectedParams);

  useEffect(() => {
    if (!session) return;
    if (!recordsEqual(normalizedParams(params), expectedParams)) {
      setSearchParams(new URLSearchParams(expectedParams), { replace: true });
    }
  }, [query, session, expectedKey]);

  const applyParams = useCallback(
    (next: Record<string, string>) => {
      setSearchParams(new URLSearchParams(next), { replace: true });
    },
    [setSearchParams],
  );

  const start = (level: number = setupLevel, source: ClozeSource = setupSource) => {
    applyParams(
      buildClozeSessionParams({ level, seed: randomSeed(), q: 0, answers: [], source }),
    );
  };

  const changeSet = () => {
    setSearchParams(new URLSearchParams(), { replace: true });
  };

  const answerOption = (optionId: number) => {
    if (!session || !current || evaluation.answered) return;
    const correct = optionId === current.blank.entry.id;
    const key = `${session.source}:${session.level}:${session.seed}:${questionIndex}`;
    const nextAnswers = evaluation.answers.slice();
    nextAnswers[questionIndex] = optionId;
    recordActivity(
      {
        type: 'cloze',
        score: correct ? 100 : 0,
        hskLevel: session.level,
      },
      { dedupeKey: `cloze:${key}`, dedupeWindowMs: 6 * 60 * 60_000 },
    );
    applyParams(
      buildClozeSessionParams({
        level: session.level,
        seed: session.seed,
        q: questionIndex,
        answers: nextAnswers,
        source: session.source,
      }),
    );
  };

  const nextQuestion = () => {
    if (!session || !current) return;
    if (clozeIsLast(questionIndex, total)) {
      hapticForScore(total > 0 ? (evaluation.correctCount / total) * 100 : 0);
    }
    applyParams(
      buildClozeSessionParams({
        level: session.level,
        seed: session.seed,
        q: questionIndex + 1,
        answers: evaluation.answers,
        source: session.source,
      }),
    );
  };

  const restart = () => {
    if (!session) return;
    applyParams(
      buildClozeSessionParams({
        level: session.level,
        seed: randomSeed(),
        q: 0,
        answers: [],
        source: session.source,
      }),
    );
  };

  // Record one cloze activity per answered question (deduped across reloads).
  const nextButtonRef = useRef<HTMLButtonElement | null>(null);
  const arenaRef = useRef<HTMLDivElement | null>(null);
  const prevQuestionKeyRef = useRef<string | null>(null);
  const prevAnsweredRef = useRef(false);

  useEffect(() => {
    const key = current?.questionKey ?? null;
    if (evaluation.answered && !prevAnsweredRef.current) {
      nextButtonRef.current?.focus();
    } else if (key && prevQuestionKeyRef.current && key !== prevQuestionKeyRef.current) {
      const firstOption = arenaRef.current?.querySelector<HTMLButtonElement>(
        '#cloze-options button',
      );
      firstOption?.focus();
    }
    prevQuestionKeyRef.current = key;
    prevAnsweredRef.current = evaluation.answered;
  }, [current?.questionKey, evaluation.answered]);

  const summaryMissed = useMemo(() => {
    if (!finished || total === 0) return [];
    const missed: DictionaryEntry[] = [];
    for (let index = 0; index < rounds.length; index += 1) {
      const answer = evaluation.answers[index];
      if (answer !== null && answer !== rounds[index].blank.entry.id) {
        missed.push(rounds[index].blank.entry);
      }
    }
    return missed;
  }, [finished, total, rounds, evaluation.answers]);

  const subtitle = session
    ? `Read the sentence and choose the word that fits${
        session.source === 'my' ? ' from your saved words' : ''
      }.`
    : 'Read a sentence with a blank and choose the missing word.';

  const progress = (
    <>
      <div
        id="cloze-selection"
        className="flex items-center justify-between gap-2 rounded-2xl border border-base-300/60 bg-base-200/40 px-3 py-1.5 text-xs"
      >
        <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-base-content/70">
          <Icon name="hero-adjustments-horizontal" className="size-3.5 shrink-0 text-primary" />
          <span id="cloze-selection-label" className="truncate">
            {session ? `${levelLabel(language, session.level)} · ${clozeSourceLabel(session.source)}` : ''}
          </span>
        </span>
        <button
          id="cloze-change-set"
          type="button"
          onClick={changeSet}
          className="min-h-8 shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold text-primary transition-colors hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          Change
        </button>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-3 text-xs font-medium text-base-content/60">
          <span id="cloze-progress" aria-live="polite">
            {`Question ${clozeQuestionNumber(evaluation.answeredCount, evaluation.answered)} of ${total}`}
          </span>
          <span id="cloze-score" aria-live="polite">
            {`${evaluation.correctCount} correct`} / {evaluation.answeredCount}
          </span>
        </div>
        <div
          className="h-1.5 overflow-hidden rounded-full bg-base-300/60"
          role="progressbar"
          aria-label="Cloze progress"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={evaluation.answeredCount}
        >
          <div
            className="h-full rounded-full bg-primary transition-all duration-300"
            style={{ width: `${clozeProgressPercent(evaluation.answeredCount, total)}%` }}
          />
        </div>
      </div>
    </>
  );

  const script = language === 'zh' ? settings.script : 'simplified';
  const selectedEntry =
    current && evaluation.currentAnswer !== null
      ? current.blank.options.find((option) => option.id === evaluation.currentAnswer) ?? null
      : null;
  const selectedDisplay = selectedEntry
    ? selectedEntry.id === current?.blank.entry.id && current.blank.surface
      ? current.blank.surface
      : entryDisplay(selectedEntry, script, language)
    : null;
  const parts = current
    ? sentenceParts(
        current,
        dictionary,
        script,
        selectedDisplay ?? '＿＿',
        language,
      )
    : null;

  return (
    <AppShell activeNav="vocab">
      <div id="cloze-page" className="space-y-5 py-2">
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-medium uppercase tracking-[0.18em] text-primary">Reading</p>
            <h1 className="text-2xl font-semibold tracking-tight">Cloze</h1>
            <p className="text-sm text-base-content/70">{subtitle}</p>
          </div>
          <Link
            id="cloze-back-link"
            to={languagePath(language, '/vocab')}
            aria-label="Back to vocabulary"
            className="flex size-11 shrink-0 items-center justify-center rounded-full border border-base-300/70 bg-base-200/50 text-base-content/70 transition-colors hover:bg-base-200 hover:text-base-content focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <Icon name="hero-arrow-left" className="size-5" />
          </Link>
        </header>

        {!session ? (
          <div id="cloze-setup" className="space-y-5">
            <section className="rounded-3xl border border-primary/25 bg-gradient-to-br from-primary/15 via-base-200/70 to-base-200/40 p-5 shadow-sm">
              <div className="flex items-start gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                  <Icon name="hero-document-text" className="size-5" />
                </span>
                <div className="min-w-0">
                  <h2 className="text-base font-semibold tracking-tight">Fill in the missing word</h2>
                  <p className="mt-0.5 text-sm leading-relaxed text-base-content/65">
                    Practice reading comprehension with sentences from{' '}
                    {language === 'zh' ? 'HSK' : languageConfig(language).name} stories or your
                    own saved words. Works offline.
                  </p>
                </div>
              </div>
            </section>

            <section id="cloze-levels" className="space-y-2">
              <h2 className="px-0.5 text-xs font-semibold uppercase tracking-[0.18em] text-base-content/55">
                {languageConfig(language).levelScheme === 'cefr' ? 'CEFR level' : 'HSK level'}
              </h2>
              <div className="grid grid-cols-3 gap-2">
                {clozeLevels(language).map((level) => (
                  <button
                    key={level}
                    id={`cloze-level-${level}`}
                    type="button"
                    onClick={() => setSetupLevel(level)}
                    aria-pressed={setupLevel === level}
                    className={
                      setupLevel === level
                        ? 'flex min-h-20 flex-col items-center justify-center gap-0.5 rounded-2xl border border-primary/60 bg-primary/15 px-3 py-3 text-center shadow-sm transition-all duration-150 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary'
                        : 'flex min-h-20 flex-col items-center justify-center gap-0.5 rounded-2xl border border-base-300/70 bg-base-200/50 px-3 py-3 text-center shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:border-primary/50 hover:bg-base-200 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary'
                    }
                  >
                    <span className="text-lg font-semibold tracking-tight">
                      {levelLabel(language, level)}
                    </span>
                    <span className="text-[0.65rem] font-medium uppercase tracking-wider text-base-content/50">
                      Sentences
                    </span>
                  </button>
                ))}
              </div>
            </section>

            <section id="cloze-sources" className="space-y-2">
              <h2 className="px-0.5 text-xs font-semibold uppercase tracking-[0.18em] text-base-content/55">
                Word source
              </h2>
              <div className="grid grid-cols-2 gap-2">
                <button
                  id="cloze-source-stories"
                  type="button"
                  onClick={() => setSetupSource('stories')}
                  aria-pressed={setupSource === 'stories'}
                  className={
                    setupSource === 'stories'
                      ? 'flex min-h-16 flex-col items-start justify-center gap-0.5 rounded-2xl border border-primary/60 bg-primary/15 p-4 text-left shadow-sm transition-all duration-150 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary'
                      : 'flex min-h-16 flex-col items-start justify-center gap-0.5 rounded-2xl border border-base-300/70 bg-base-200/50 p-4 text-left shadow-sm transition-all duration-150 hover:border-primary/50 hover:bg-base-200 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary'
                  }
                >
                  <span className="text-sm font-semibold tracking-tight">Stories</span>
                  <span className="text-xs text-base-content/60">
                    Sentences from {language === 'zh' ? 'HSK' : languageConfig(language).name} stories
                  </span>
                </button>
                <button
                  id="cloze-source-my"
                  type="button"
                  onClick={() => setSetupSource('my')}
                  aria-pressed={setupSource === 'my'}
                  className={
                    setupSource === 'my'
                      ? 'flex min-h-16 flex-col items-start justify-center gap-0.5 rounded-2xl border border-primary/60 bg-primary/15 p-4 text-left shadow-sm transition-all duration-150 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary'
                      : 'flex min-h-16 flex-col items-start justify-center gap-0.5 rounded-2xl border border-base-300/70 bg-base-200/50 p-4 text-left shadow-sm transition-all duration-150 hover:border-primary/50 hover:bg-base-200 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary'
                  }
                >
                  <span className="text-sm font-semibold tracking-tight">My words</span>
                  <span id="cloze-my-words-count" className="text-xs text-base-content/60">
                    {myWordsCount === 0
                      ? 'No saved words yet'
                      : `${myWordsCount} saved ${myWordsCount === 1 ? 'word' : 'words'}`}
                  </span>
                </button>
              </div>
            </section>

            <button
              id="cloze-start"
              type="button"
              onClick={() => start()}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-sm font-semibold text-primary-content shadow-sm transition-all duration-150 hover:brightness-110 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <Icon name="hero-play" className="size-4" />
              Start cloze
            </button>
          </div>
        ) : finished && total === 0 ? (
          <div
            id="cloze-empty"
            className="rounded-3xl border border-dashed border-base-300 bg-base-200/40 p-8 text-center"
          >
            <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <Icon name="hero-document-text" className="size-7" />
            </div>
            <h2 className="mt-4 text-lg font-semibold">No cloze sentences yet</h2>
            <p className="mt-1 text-sm text-base-content/65">
              {session?.source === 'my'
                ? `No saved words appear in ${levelLabel(language, session.level)} story sentences. Try another level or save more words while reading.`
                : `No story sentences with dictionary words are available for ${levelLabel(language, session.level)}.`}
            </p>
            <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-center">
              <button
                id="cloze-empty-change-set"
                type="button"
                onClick={changeSet}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-content shadow-sm transition-all duration-150 hover:brightness-110 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <Icon name="hero-adjustments-horizontal" className="size-4" />
                Choose another set
              </button>
              <Link
                id="cloze-empty-back-link"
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
            id="cloze-summary"
            className="rounded-3xl border border-primary/25 bg-gradient-to-br from-primary/15 via-base-200/70 to-base-200/40 p-6 text-center shadow-sm"
          >
            <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-primary/15 text-primary">
              <Icon name="hero-trophy" className="size-7" />
            </div>
            <h2 className="mt-4 text-xl font-semibold tracking-tight">Cloze session complete</h2>
            <p id="cloze-summary-score" className="mt-1 text-sm text-base-content/65">
              {`You got ${evaluation.correctCount} of ${total} right.`}
            </p>
            <p id="cloze-summary-percent" className="mt-1 text-xs font-medium text-base-content/50">
              {`${clozeProgressPercent(evaluation.correctCount, total)}%`}
            </p>
            {summaryMissed.length > 0 && (
              <div id="cloze-missed-words" className="mt-4 rounded-2xl bg-base-100/50 p-3 text-left">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-base-content/50">
                  Missed words
                </p>
                <ul className="mt-2 space-y-1.5 text-sm">
                  {summaryMissed.map((entry) => (
                    <li key={entry.id} className="flex flex-wrap items-baseline gap-x-2">
                      <span className="font-cjk font-semibold">
                        {entryDisplay(entry, script, language)}
                      </span>
                      {readingAid && (
                        <span className="font-medium text-primary">{entry.pinyin}</span>
                      )}
                      <span className="text-xs text-base-content/60">
                        {formatDefinitions(entry.definitions, 1)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-center">
              <button
                id="cloze-retry"
                type="button"
                onClick={restart}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-content shadow-sm transition-all duration-150 hover:brightness-110 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <Icon name="hero-arrow-path" className="size-4" />
                Play again
              </button>
              <button
                id="cloze-summary-change-set"
                type="button"
                onClick={changeSet}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-primary/35 bg-primary/10 px-5 py-2.5 text-sm font-semibold text-primary transition-colors hover:bg-primary/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <Icon name="hero-adjustments-horizontal" className="size-4" />
                Change set
              </button>
              <Link
                id="cloze-summary-back-link"
                to={languagePath(language, '/vocab')}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-base-300 bg-base-100/50 px-5 py-2.5 text-sm font-medium text-base-content/80 transition-colors hover:bg-base-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <Icon name="hero-rectangle-stack" className="size-4" />
                Back to vocabulary
              </Link>
            </div>
          </div>
        ) : current && parts ? (
          <>
            {progress}
            <div
              id="cloze-arena"
              ref={arenaRef}
              data-question-id={current.questionKey}
              data-answered={String(evaluation.answered)}
              data-hsk-level={session?.level}
              className="space-y-4"
            >
              <div
                id="cloze-sentence-card"
                className="rounded-3xl border border-base-300/70 bg-gradient-to-br from-base-200/90 via-base-200/70 to-base-100/60 p-5 text-center shadow-sm"
              >
                <p
                  id="cloze-sentence-text"
                  className="font-cjk text-2xl font-semibold leading-loose tracking-tight sm:text-3xl"
                >
                  <span>{parts.before}</span>
                  <span
                    id="cloze-blank"
                    className={blankClass(evaluation.answered, evaluation.correct)}
                  >
                    {evaluation.answered
                      ? selectedDisplay ?? parts.blank
                      : '＿＿'}
                  </span>
                  <span>{parts.after}</span>
                </p>
                {readingAid &&
                  (evaluation.answered || settings.pinyinMode === 'full') &&
                  current.sentence.pinyin && (
                    <p
                      id="cloze-sentence-pinyin"
                      className="mt-2 text-sm font-medium text-primary"
                    >
                      {current.sentence.pinyin}
                    </p>
                  )}
                {(evaluation.answered || settings.showEnglish) && current.sentence.enText && (
                  <p
                    id="cloze-sentence-english"
                    className="mt-1 text-xs leading-relaxed text-base-content/60"
                  >
                    {current.sentence.enText}
                  </p>
                )}
              </div>

              <div id="cloze-options" className="grid grid-cols-2 gap-3">
                {current.blank.options.map((option) => {
                  const isCorrect = option.id === current.blank.entry.id;
                  const display =
                    isCorrect && current.blank.surface
                      ? current.blank.surface
                      : entryDisplay(option, script, language);
                  const reading =
                    isCorrect && current.blank.reading
                      ? current.blank.reading
                      : option.pinyin;
                  return (
                    <button
                      key={option.id}
                      id={`cloze-option-${option.id}`}
                      type="button"
                      onClick={() => answerOption(option.id)}
                      disabled={evaluation.answered}
                      aria-label={`Choose ${display}`}
                      aria-pressed={evaluation.currentAnswer === option.id}
                      className={optionClass(
                        evaluation.answered,
                        evaluation.currentAnswer,
                        current.blank.entry.id,
                        option.id,
                      )}
                    >
                      <span className="font-cjk break-words text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
                        {display}
                      </span>
                      {readingAid && (
                        <span className="text-base font-medium text-primary">{reading}</span>
                      )}
                      {evaluation.answered && (
                        <span className="line-clamp-2 text-xs leading-relaxed text-base-content/65">
                          {formatDefinitions(option.definitions, 1)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {evaluation.answered && (
                <div
                  id="cloze-feedback"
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
                      <p id="cloze-feedback-title" className="text-sm font-semibold">
                        {evaluation.correct ? 'Correct!' : 'Not quite'}
                      </p>
                      <p id="cloze-answer-word" className="mt-0.5 text-sm leading-relaxed text-base-content/75">
                        <span className="font-cjk font-semibold">
                          {entryDisplay(current.blank.entry, script, language)}
                        </span>{' '}
                        {readingAid && (
                          <>
                            <span className="font-semibold text-primary">
                              {current.blank.entry.pinyin}
                            </span>{' '}
                          </>
                        )}
                        <span className="text-base-content/60">
                          — {formatDefinitions(current.blank.entry.definitions, 2)}
                        </span>
                      </p>
                      {current.sentence.enText && (
                        <p id="cloze-translation" className="mt-1 text-xs text-base-content/55">
                          {current.sentence.enText}
                        </p>
                      )}
                    </div>
                  </div>

                  <button
                    id="cloze-next"
                    ref={nextButtonRef}
                    type="button"
                    onClick={nextQuestion}
                    className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-sm font-semibold text-primary-content shadow-sm transition-all duration-150 hover:brightness-110 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  >
                    {clozeIsLast(questionIndex, total) ? 'See results' : 'Next sentence'}
                    <Icon name="hero-arrow-right" className="size-4" />
                  </button>
                </div>
              )}
            </div>
          </>
        ) : null}
      </div>
    </AppShell>
  );
}
