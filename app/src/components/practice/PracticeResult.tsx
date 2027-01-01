import { Icon } from '../Icon';
import { toneClass, toneOf } from '../../lib/readerHelpers';
import type { LanguageCode } from '../../lib/languages';
import type { PracticeCharacter, PracticeResult, PracticeSyllable } from './practiceTypes';

export interface PracticeResultViewProps {
  result: PracticeResult;
  hasNext: boolean;
  settings?: { toneColors?: boolean } | null;
  language?: LanguageCode;
  detailsOpen: boolean;
  onToggleDetails: () => void;
  onRetry: () => void;
  onNext: () => void;
}

const WORD_DIMENSIONS: Array<{ key: string; label: string; id: string }> = [
  { key: 'overall', label: 'Overall', id: 'practice-score-overall' },
  { key: 'pronunciation', label: 'Pronunciation', id: 'practice-score-pronunciation' },
  { key: 'tone', label: 'Tone', id: 'practice-score-tone' },
  { key: 'initial', label: 'Initial', id: 'practice-score-initial' },
  { key: 'final', label: 'Final', id: 'practice-score-final' },
];

const SENTENCE_DIMENSIONS: Array<{ key: string; label: string; id: string }> = [
  { key: 'overall', label: 'Overall', id: 'practice-score-overall' },
  { key: 'pronunciation', label: 'Pronunciation', id: 'practice-score-pronunciation' },
  { key: 'fluency', label: 'Fluency', id: 'practice-score-fluency' },
  { key: 'tone', label: 'Tone', id: 'practice-score-tone' },
  { key: 'initial', label: 'Initial', id: 'practice-score-initial' },
  { key: 'final', label: 'Final', id: 'practice-score-final' },
];

export function isAssessableResult(result: PracticeResult): boolean {
  const value = result.assessable !== undefined ? result.assessable : result['assessable?'];
  return value !== false;
}

export function isTestModeResult(result: PracticeResult): boolean {
  return result.test === true || result.is_test === true || result['test?'] === true;
}

export function scoreValue(scores: PracticeResult['scores'], key: string): unknown {
  if (!scores) return undefined;
  if (Object.prototype.hasOwnProperty.call(scores, key)) return scores[key];
  return undefined;
}

export function decisionForScore(score: unknown): string | null {
  if (typeof score !== 'number' || !Number.isFinite(score)) return null;
  if (score >= 80) return 'no_correction';
  if (score >= 65) return 'uncertain';
  return 'review';
}

export function dimensionDecision(result: PracticeResult, key: string): string | null {
  const score = scoreValue(result.scores, key);
  const dimensions = result.summary?.dimensions;
  let decision: unknown = null;
  if (dimensions && typeof dimensions === 'object') {
    const entry = (dimensions as Record<string, unknown>)[key];
    if (entry && typeof entry === 'object') {
      decision = (entry as { decision?: unknown }).decision;
    }
  }
  if (typeof decision === 'string' && decision !== '') return decision;
  return decisionForScore(score);
}

export function formatScore(score: unknown): string {
  if (typeof score === 'number' && Number.isFinite(score)) return String(Math.round(score));
  return '—';
}

export function scoreCardClass(decision: string | null | undefined): string {
  switch (decision) {
    case 'no_correction':
      return 'border-emerald-500/35 bg-emerald-500/10';
    case 'uncertain':
      return 'border-amber-500/35 bg-amber-500/10';
    case 'review':
      return 'border-rose-500/35 bg-rose-500/10';
    default:
      return 'border-base-300/70 bg-base-200/40';
  }
}

function outcomeKey(outcome: unknown): string | null {
  if (typeof outcome === 'string') return outcome;
  return null;
}

function syllableOutcome(syllable: PracticeSyllable | undefined): string | null {
  if (!syllable) return null;
  return outcomeKey(syllable.outcome) ?? outcomeKey(syllable.policy_outcome);
}

export function outcomeBorderClass(outcome: unknown): string {
  switch (outcomeKey(outcome)) {
    case 'exact':
      return 'border-emerald-500/30 bg-emerald-500/[0.04]';
    case 'accepted_variant':
      return 'border-emerald-500/35 bg-emerald-500/[0.06]';
    case 'unclear':
      return 'border-amber-500/35 bg-amber-500/[0.06]';
    case 'wrong':
      return 'border-rose-500/40 bg-rose-500/[0.06]';
    default:
      return 'border-base-300/70 bg-base-200/40';
  }
}

export function outcomeBadgeClass(outcome: unknown): string {
  switch (outcomeKey(outcome)) {
    case 'exact':
      return 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300';
    case 'accepted_variant':
      return 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300';
    case 'unclear':
      return 'border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300';
    case 'wrong':
      return 'border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-300';
    default:
      return 'border-base-300/70 bg-base-200/60 text-base-content/70';
  }
}

export function outcomeTextClass(outcome: unknown): string {
  switch (outcomeKey(outcome)) {
    case 'exact':
      return 'text-emerald-700 dark:text-emerald-300';
    case 'accepted_variant':
      return 'text-emerald-700 dark:text-emerald-300';
    case 'unclear':
      return 'text-amber-700 dark:text-amber-300';
    case 'wrong':
      return 'text-rose-700 dark:text-rose-300';
    default:
      return 'text-base-content/65';
  }
}

export function toneChipText(syllable: PracticeSyllable | undefined): string {
  const expected = syllable?.citation_tone ?? syllable?.expected_tone ?? '—';
  const heard = Number.isInteger(syllable?.heard_tone) ? syllable?.heard_tone : '—';
  return `expected ${expected} → heard ${heard}`;
}

export function toneChipCompact(syllable: PracticeSyllable | undefined): string {
  const expected = syllable?.citation_tone ?? syllable?.expected_tone ?? '—';
  const heard = Number.isInteger(syllable?.heard_tone) ? syllable?.heard_tone : '?';
  return `${expected}→${heard}`;
}

export function pinyinClass(
  pinyin: string | null | undefined,
  toneColors: boolean,
  language: LanguageCode = 'zh',
): string | null {
  if (!toneColors) return null;
  if (typeof pinyin !== 'string' || pinyin === '') return null;
  return toneClass(toneOf(pinyin, language), language);
}

export type SentenceDisplaySegment =
  | { type: 'plain'; text: string }
  | { type: 'token'; characters: PracticeCharacter[] };

export function sentenceDisplaySegments(result: PracticeResult): SentenceDisplaySegment[] {
  const characters = Array.isArray(result.characters) ? result.characters : [];
  const byGrapheme = new Map<number, PracticeCharacter>();
  for (const character of characters) {
    if (typeof character.grapheme_index === 'number') {
      byGrapheme.set(character.grapheme_index, character);
    }
  }
  const graphemes = Array.from(typeof result.text === 'string' ? result.text : '');

  type Entry =
    | { kind: 'plain'; grapheme: string }
    | { kind: 'char'; character: PracticeCharacter; tokenKey: string };

  const entries: Entry[] = graphemes.map((grapheme, index) => {
    const character = byGrapheme.get(index);
    if (!character) return { kind: 'plain', grapheme };
    let tokenKey: string;
    if (Number.isInteger(character.token_id)) tokenKey = `token:${character.token_id}`;
    else if (Number.isInteger(character.token_position)) tokenKey = `position:${character.token_position}`;
    else tokenKey = `solo:${index}`;
    return { kind: 'char', character, tokenKey };
  });

  const segments: SentenceDisplaySegment[] = [];
  let i = 0;
  while (i < entries.length) {
    const entry = entries[i];
    if (entry.kind === 'plain') {
      let text = '';
      while (i < entries.length && entries[i].kind === 'plain') {
        text += (entries[i] as { kind: 'plain'; grapheme: string }).grapheme;
        i += 1;
      }
      segments.push({ type: 'plain', text });
    } else {
      const key = entry.tokenKey;
      const chunk: PracticeCharacter[] = [];
      while (i < entries.length) {
        const current = entries[i];
        if (current.kind !== 'char' || current.tokenKey !== key) break;
        chunk.push(current.character);
        i += 1;
      }
      segments.push({ type: 'token', characters: chunk });
    }
  }
  return segments;
}

function sandhiNotes(result: PracticeResult): string[] {
  const notes = result.sandhi_notes ?? result.notes;
  return Array.isArray(notes) ? notes.filter((note) => typeof note === 'string') : [];
}

export function PracticeResultView({
  result,
  hasNext,
  settings,
  language = 'zh',
  detailsOpen,
  onToggleDetails,
  onRetry,
  onNext,
}: PracticeResultViewProps) {
  const sentence = result.kind === 'sentence';
  const assessable = isAssessableResult(result);
  const showTestModeNotice = isTestModeResult(result);
  const dimensions = sentence ? SENTENCE_DIMENSIONS : WORD_DIMENSIONS;
  const toneColors = settings ? settings.toneColors === true : true;
  const segments = sentence ? sentenceDisplaySegments(result) : [];
  const notes = sandhiNotes(result);
  const syllables = Array.isArray(result.syllables) ? result.syllables : [];
  const detailsVisible = detailsOpen === true;
  const overallScore = formatScore(scoreValue(result.scores, 'overall'));

  return (
    <section
      id="practice-result"
      data-assessable={String(assessable)}
      data-kind={result.kind || 'word'}
      data-details-open={String(detailsVisible)}
      className="rounded-2xl border border-base-300/70 bg-base-200/40 p-2.5 sm:p-4"
    >
      {showTestModeNotice && (
        <div
          id="practice-test-mode-notice"
          className="mb-2 rounded-lg border border-sky-500/30 bg-sky-500/10 px-2.5 py-1.5 text-[0.7rem] font-medium text-sky-700 dark:text-sky-300"
        >
          Test mode: these are fixture scores, not real pronunciation feedback.
        </div>
      )}

      <div id="practice-result-summary" className="flex flex-wrap items-center gap-1">
        {assessable ? (
          <>
            <div
              id="practice-overall-compact"
              className={`flex items-baseline gap-1.5 rounded-xl border px-2.5 py-1 ${scoreCardClass(
                dimensionDecision(result, 'overall'),
              )}`}
            >
              <span className="text-[0.62rem] font-semibold uppercase tracking-[0.14em] text-base-content/55">
                Overall
              </span>
              <span className="text-lg font-semibold tabular-nums">{overallScore}</span>
            </div>

            <button
              id="practice-details-toggle"
              type="button"
              onClick={onToggleDetails}
              aria-expanded={detailsVisible}
              aria-controls="practice-result-details"
              className="inline-flex min-h-9 items-center gap-1 rounded-full border border-base-300 bg-base-100 px-2.5 py-1.5 text-xs font-semibold text-base-content/75 transition-colors hover:bg-base-200"
            >
              <Icon name={detailsVisible ? 'hero-chevron-up' : 'hero-chevron-down'} className="size-3.5" />
              {detailsVisible ? 'Hide details' : 'Details'}
            </button>
          </>
        ) : (
          <div
            id="practice-unassessable-compact"
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-amber-800 dark:text-amber-200"
          >
            <Icon name="hero-exclamation-circle" className="size-4" />
            <span className="text-sm font-semibold">No score</span>
          </div>
        )}

        <div className="ml-auto flex items-center gap-1">
          <button
            id="practice-retry-button"
            type="button"
            onClick={onRetry}
            className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full border border-base-300 bg-base-100 px-2.5 py-1.5 text-xs font-semibold text-base-content transition-colors hover:bg-base-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <Icon name="hero-arrow-path" className="size-3.5" />
            Retry
          </button>
          <button
            id={sentence ? 'practice-next-sentence-button' : 'practice-next-word-button'}
            type="button"
            onClick={onNext}
            disabled={!hasNext}
            aria-label={sentence ? 'Next sentence' : 'Next word'}
            className="inline-flex min-h-9 items-center justify-center gap-1 rounded-full bg-primary px-3 py-1.5 text-xs font-semibold text-primary-content transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            Next
            <Icon name="hero-arrow-right" className="size-3.5" />
          </button>
        </div>
      </div>

      {assessable ? (
        <div
          id="practice-result-details"
          className={`mt-2.5 min-h-0 space-y-2.5${detailsVisible ? '' : ' hidden'}`}
        >
          <div
            id="practice-score-cards"
            className={
              sentence
                ? 'grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-6'
                : 'grid grid-cols-2 gap-1.5 sm:grid-cols-5'
            }
          >
            {dimensions.map(({ key, label, id }) => (
              <div
                key={id}
                id={id}
                className={`rounded-xl border px-2.5 py-2 ${scoreCardClass(dimensionDecision(result, key))}`}
              >
                <p className="text-[0.62rem] font-semibold uppercase tracking-[0.14em] text-base-content/55">
                  {label}
                </p>
                <p className="mt-0.5 text-lg font-semibold tabular-nums">
                  {formatScore(scoreValue(result.scores, key))}
                </p>
              </div>
            ))}
          </div>

          {sentence ? (
            segments.length > 0 ? (
              <div
                id="practice-sentence-characters"
                className="flex flex-wrap items-end gap-x-2 gap-y-2 rounded-xl border border-base-300/60 bg-base-100/70 px-3 py-3"
              >
                {segments.map((segment, segmentIndex) => {
                  if (segment.type === 'plain') {
                    return (
                      <span
                        key={`plain-${segmentIndex}`}
                        className="pb-3 text-xl leading-none text-base-content/45"
                      >
                        {segment.text}
                      </span>
                    );
                  }
                  return (
                    <span
                      key={`token-${segmentIndex}`}
                      className="inline-flex flex-wrap items-end gap-1"
                    >
                      {segment.characters.map((character, charIndex) => {
                        const syllable = character.syllable;
                        const index = syllable?.index ?? character.index ?? charIndex;
                        const surfacePinyin =
                          syllable?.surface_pinyin || syllable?.pinyin || '—';
                        return (
                          <span
                            key={`${index}-${charIndex}`}
                            id={`practice-char-${index}`}
                            data-outcome={syllable?.policy_outcome ?? syllable?.outcome ?? ''}
                            data-grapheme-index={character.grapheme_index}
                            data-token-position={character.token_position ?? undefined}
                            title={syllable?.copy ?? undefined}
                            className={`inline-flex flex-col items-center rounded-lg border px-1.5 py-1 ${outcomeBorderClass(
                              syllableOutcome(syllable),
                            )}`}
                          >
                            <span className="font-cjk text-lg font-semibold leading-none">
                              {syllable?.hanzi || character.hanzi}
                            </span>
                            <span
                              id={`practice-syllable-${index}`}
                              className={`mt-0.5 text-[0.65rem] font-semibold leading-none ${outcomeTextClass(
                                syllableOutcome(syllable),
                              )}`}
                            >
                              {surfacePinyin}
                            </span>
                            <span className="mt-0.5 text-[0.6rem] font-medium leading-none text-base-content/55">
                              {toneChipCompact(syllable)}
                            </span>
                          </span>
                        );
                      })}
                    </span>
                  );
                })}
              </div>
            ) : (
              <p
                id="practice-sentence-alignment-message"
                className="rounded-xl border border-base-300/60 bg-base-100/70 px-3 py-2.5 text-sm text-base-content/65"
              >
                Per-character feedback is unavailable for this recording; sentence scores are shown
                above.
              </p>
            )
          ) : (
            <div id="practice-syllables" className="space-y-1.5">
              {syllables.map((syllable, syllableIndex) => {
                const index = syllable.index ?? syllableIndex;
                const surfacePinyin = syllable.surface_pinyin || syllable.pinyin || '—';
                const pinyinToneClass = pinyinClass(surfacePinyin, toneColors, language);
                const outcome = syllableOutcome(syllable);
                const showSandhi = syllable.surface_tone != null && syllable.citation_tone != null && syllable.surface_tone !== syllable.citation_tone;
                return (
                  <div
                    key={index}
                    id={`practice-syllable-${index}`}
                    data-outcome={syllable.policy_outcome ?? syllable.outcome ?? ''}
                    className={`flex items-start gap-2.5 rounded-xl border px-2.5 py-2.5 ${outcomeBorderClass(outcome)}`}
                  >
                    <div className="flex w-14 shrink-0 flex-col items-center gap-0.5">
                      <span className="font-cjk text-2xl font-semibold leading-none">
                        {syllable.hanzi}
                      </span>
                      <span
                        id={`practice-syllable-pinyin-${index}`}
                        className={`text-xs font-medium${pinyinToneClass ? ` ${pinyinToneClass}` : ''}`}
                      >
                        {surfacePinyin}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          id={`practice-syllable-chip-${index}`}
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${outcomeBadgeClass(
                            outcome,
                          )}`}
                        >
                          {syllable.label} · {toneChipText(syllable)}
                        </span>
                        {showSandhi && (
                          <span className="text-[0.7rem] font-medium text-base-content/55">
                            T{syllable.citation_tone} → T{syllable.surface_tone}
                          </span>
                        )}
                      </div>

                      <p
                        id={`practice-syllable-copy-${index}`}
                        className="text-sm leading-snug text-base-content/75"
                      >
                        {syllable.copy}
                      </p>

                      {syllable.style_note && (
                        <p className="text-xs leading-snug text-base-content/55">
                          {syllable.style_note}
                        </p>
                      )}

                      {syllable.coach_hint && (
                        <p className="text-xs font-medium leading-snug text-amber-700 dark:text-amber-300">
                          {syllable.coach_hint}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {notes.length > 0 && (
            <div
              id="practice-sandhi-notes"
              className="rounded-xl border border-primary/25 bg-primary/5 px-3 py-2.5"
            >
              <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-primary/85">
                Pronunciation notes
              </h3>
              <ul className="mt-1.5 space-y-1">
                {notes.map((note, index) => (
                  <li
                    key={index}
                    id={`practice-sandhi-note-${index}`}
                    className="text-sm leading-snug text-base-content/80"
                  >
                    {note}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {result.summary?.worst_tip && (
            <p
              id="practice-tip"
              className="flex items-start gap-2 rounded-xl bg-base-200/70 px-3 py-2.5 text-sm leading-snug text-base-content/80"
            >
              <Icon name="hero-sparkles" className="mt-0.5 size-4 shrink-0 text-primary" />
              <span>{result.summary.worst_tip}</span>
            </p>
          )}
        </div>
      ) : (
        <div
          id="practice-unassessable-message"
          className="mt-2.5 rounded-xl border border-base-300/70 bg-base-200/60 px-3 py-2.5 text-sm leading-relaxed text-base-content/80"
        >
          <p className="font-semibold text-base-content">No score for this recording</p>
          <p id="practice-unassessable-copy" className="mt-1 text-xs">
            {result.message || "We couldn't assess that recording — please try again."}
          </p>
        </div>
      )}
    </section>
  );
}
