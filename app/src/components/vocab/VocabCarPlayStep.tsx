import { Icon } from '../Icon';
import { formatSpeed } from '../../lib/readerHelpers';
import { StatusBadge } from './vocabShared';
import { TagChip } from './TagChip';
import type { VocabCarWord } from './vocabCarQueue';

export interface VocabCarPlayStepProps {
  word: VocabCarWord | null;
  wordIndex: number;
  wordCount: number;
  repeatIndex: number;
  repeatTotal: number;
  playing: boolean;
  pauseStatus: string | null;
  canPrevWord: boolean;
  canNextWord: boolean;
  pauseSeconds: number;
  englishMode: boolean;
  englishPauseSeconds: number;
  clip: 'word' | 'en';
  repeatWord: boolean;
  shuffle: boolean;
  showReadingAid?: boolean;
  playbackSpeed: number;
  onExit: () => void;
  onPrevWord: () => void;
  onNextWord: () => void;
  onTogglePlay: () => void;
  onMarkKnown: () => void;
  onMarkPractice: () => void;
}

export function VocabCarPlayStep({
  word,
  wordIndex,
  wordCount,
  repeatIndex,
  repeatTotal,
  playing,
  pauseStatus,
  canPrevWord,
  canNextWord,
  pauseSeconds,
  englishMode,
  englishPauseSeconds,
  clip,
  repeatWord,
  shuffle,
  showReadingAid = true,
  playbackSpeed,
  onExit,
  onPrevWord,
  onNextWord,
  onTogglePlay,
  onMarkKnown,
  onMarkPractice,
}: VocabCarPlayStepProps) {
  const status = word?.status || 'saved';
  const displayWord = word?.displayWord || '';
  const pinyin = word?.pinyin || '';
  const definition = word?.definition || '';

  return (
    <div
      id="vocab-car-player"
      data-word-id={word ? String(word.dictionaryEntryId) : ''}
      data-word-index={String(wordIndex)}
      data-word-count={String(wordCount)}
      data-repeat-index={String(repeatIndex)}
      data-repeat-total={String(repeatTotal)}
      data-playing={String(playing)}
      data-pause-seconds={formatSpeed(pauseSeconds)}
      data-english-mode={String(englishMode)}
      data-english-pause-seconds={formatSpeed(englishPauseSeconds)}
      data-clip={clip}
      data-repeat-word={String(repeatWord)}
      data-shuffle={String(shuffle)}
      data-speed={formatSpeed(playbackSpeed)}
      className="space-y-4"
    >
      <section className="space-y-3 rounded-3xl border border-base-300/70 bg-base-100/60 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-base-content/50">
              Vocabulary
            </p>
            <p
              id="vocab-car-word-progress"
              className="mt-0.5 text-sm font-semibold text-base-content/85"
            >
              Word {wordIndex + 1}/{Math.max(1, wordCount)}
            </p>
          </div>
          <button
            type="button"
            id="vocab-car-exit-button"
            onClick={onExit}
            className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full border border-base-300/70 bg-base-200/50 px-3 py-1.5 text-xs font-semibold text-base-content/65 transition-colors hover:bg-base-200"
          >
            <Icon name="hero-x-mark" className="size-3.5" />
            Exit
          </button>
        </div>

        <div className="rounded-2xl bg-base-200/40 px-4 py-8 text-center">
          <p
            id="vocab-car-current-word"
            className="font-cjk text-4xl leading-tight tracking-tight text-base-content"
          >
            {displayWord}
          </p>
          {showReadingAid && pinyin && (
            <p
              id="vocab-car-current-pinyin"
              className="mt-3 text-base font-medium tracking-wide text-base-content/60"
            >
              {pinyin}
            </p>
          )}
          {definition && (
            <p
              id="vocab-car-current-definition"
              className="mt-3 text-sm leading-relaxed text-base-content/60"
            >
              {definition}
            </p>
          )}
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <StatusBadge status={status} />
            {word && word.tagIds.length > 0 && (
              <span id="vocab-car-current-tags" className="contents">
                {word.tagIds.map((tagId, index) => {
                  const name = word.tagNames[index] ?? '';
                  if (!name) return null;
                  return (
                    <TagChip
                      key={tagId}
                      id={`vocab-car-current-tag-${tagId}`}
                      tag={{ id: tagId, name }}
                    />
                  );
                })}
              </span>
            )}
            {repeatTotal > 1 && (
              <span
                id="vocab-car-repeat-progress"
                className="inline-flex items-center rounded-full bg-primary/10 px-2 py-0.5 text-[0.68rem] font-semibold text-primary"
              >
                Repeat {repeatIndex + 1}/{repeatTotal}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center justify-center gap-2">
          {status !== 'known' && (
            <button
              type="button"
              id="vocab-car-mark-known"
              onClick={onMarkKnown}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-sm font-semibold text-emerald-700 transition-colors hover:bg-emerald-500/20 dark:text-emerald-300"
            >
              <Icon name="hero-check" className="size-4" />
              Mark known
            </button>
          )}
          {status !== 'needs_practice' && (
            <button
              type="button"
              id="vocab-car-mark-practice"
              onClick={onMarkPractice}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-sm font-semibold text-amber-700 transition-colors hover:bg-amber-500/20 dark:text-amber-300"
            >
              <Icon name="hero-arrow-path" className="size-4" />
              Needs practice
            </button>
          )}
        </div>

        <p className="text-center text-xs text-base-content/45">
          Vocab car mode continues automatically through your queue.
        </p>
      </section>

      {pauseStatus && (
        <div
          className="pointer-events-none fixed inset-x-0 z-30 flex justify-center px-4"
          style={{ bottom: 'calc(max(0.5rem, var(--bf-safe-bottom)) + 5.75rem)' }}
        >
          <span
            id="vocab-car-pause-status"
            role="status"
            aria-live="polite"
            className="bf-flash-enter inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-base-100/90 px-3.5 py-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-primary shadow-lg shadow-black/20 backdrop-blur-md"
          >
            <span className="size-1.5 animate-pulse rounded-full bg-primary" aria-hidden="true" />
            {pauseStatus}
          </span>
        </div>
      )}

      <div
        id="vocab-car-control-bar"
        className="fixed inset-x-0 bottom-[max(0.5rem,var(--bf-safe-bottom))] z-20 mx-auto w-full max-w-2xl px-2.5 sm:px-5"
      >
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-base-300/70 bg-base-100/95 px-3 py-2.5 shadow-xl backdrop-blur-md">
          <button
            type="button"
            id="vocab-car-prev-word-button"
            onClick={onPrevWord}
            disabled={!canPrevWord}
            aria-label="Previous word"
            className="flex size-12 shrink-0 items-center justify-center rounded-full text-base-content/75 transition-colors hover:bg-base-200 hover:text-base-content disabled:cursor-not-allowed disabled:opacity-30"
          >
            <Icon name="hero-chevron-left" className="size-7" />
          </button>

          <button
            type="button"
            id="vocab-car-play-button"
            onClick={onTogglePlay}
            aria-label={playing ? 'Pause vocab car mode' : 'Play vocab car mode'}
            className="flex size-14 shrink-0 items-center justify-center rounded-full bg-primary text-primary-content shadow-md transition-all duration-150 hover:brightness-105 active:scale-95"
          >
            <Icon name={playing ? 'hero-pause' : 'hero-play'} className="size-7" />
          </button>

          <button
            type="button"
            id="vocab-car-next-word-button"
            onClick={onNextWord}
            disabled={!canNextWord}
            aria-label="Next word"
            className="flex size-12 shrink-0 items-center justify-center rounded-full text-base-content/75 transition-colors hover:bg-base-200 hover:text-base-content disabled:cursor-not-allowed disabled:opacity-30"
          >
            <Icon name="hero-chevron-right" className="size-7" />
          </button>
        </div>
      </div>
    </div>
  );
}
