import { useState, type MouseEvent } from 'react';
import { Icon } from '../Icon';
import { formatSpeed } from '../../lib/readerHelpers';
import type { UserSettings } from '../../lib/settings';

const SPEEDS: readonly number[] = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0];

function speedId(speed: number): string {
  switch (speed) {
    case 0.5:
      return '0-5';
    case 0.75:
      return '0-75';
    case 1.0:
      return '1-0';
    case 1.25:
      return '1-25';
    case 1.5:
      return '1-5';
    case 2.0:
      return '2-0';
    default:
      return String(speed).replace('.', '-');
  }
}

function speedClose(a: unknown, b: unknown): boolean {
  return typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 0.001;
}

function floatAttr(value: number): string {
  return Number.isInteger(value) ? value.toFixed(1) : String(value);
}

function pillClass(active: boolean): string {
  return active
    ? 'min-h-11 rounded-xl border border-primary bg-primary px-3 py-2 text-xs font-semibold text-primary-content transition-colors'
    : 'min-h-11 rounded-xl border border-base-300/70 bg-base-200/50 px-3 py-2 text-xs font-medium text-base-content/70 transition-colors hover:bg-base-300 hover:text-base-content';
}

function translateButtonClass(showEnglish: boolean): string {
  return showEnglish
    ? 'border-primary/60 bg-primary/10 ring-1 ring-primary/25'
    : 'border-base-300/70 bg-base-200/50 hover:border-primary/35 hover:bg-base-200';
}

export interface AudioPlayerProps {
  audioUrl: string;
  hasAudio: boolean;
  playing: boolean;
  chapterId: number | null;
  chapterIndex: number;
  chapterCount: number;
  wordCount: number;
  currentWordIndex: number;
  currentWordSurface: string;
  seekMs: number;
  seekRequest: number;
  durationMs: number;
  canStepPrev: boolean;
  canStepNext: boolean;
  settings: UserSettings;
  progressWidth: string;
  wordStarts: number[];
  prevWordDisabled: boolean;
  nextWordDisabled: boolean;
  prevLineDisabled: boolean;
  nextLineDisabled: boolean;
  shadowStatusSeconds: number | null;
  onTogglePlay: () => void;
  onPrevLine: () => void;
  onNextLine: () => void;
  onPrevWord: () => void;
  onNextWord: () => void;
  onSeekMs: (ms: number) => void;
  onSpeedSelect: (speed: number) => void;
  onToggleTranslate: () => void;
}

/** Port of `ReaderComponents.audio_player/1`. */
export function AudioPlayer({
  audioUrl,
  hasAudio,
  playing,
  chapterId,
  chapterIndex,
  chapterCount,
  wordCount,
  currentWordIndex,
  currentWordSurface,
  seekMs,
  seekRequest,
  durationMs,
  canStepPrev,
  canStepNext,
  settings,
  progressWidth,
  wordStarts,
  prevWordDisabled,
  nextWordDisabled,
  prevLineDisabled,
  nextLineDisabled,
  shadowStatusSeconds,
  onTogglePlay,
  onPrevLine,
  onNextLine,
  onPrevWord,
  onNextWord,
  onSeekMs,
  onSpeedSelect,
  onToggleTranslate,
}: AudioPlayerProps) {
  const [speedMenuOpen, setSpeedMenuOpen] = useState(false);

  const handleProgressClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (!hasAudio || wordCount === 0 || wordStarts.length === 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(Math.max((event.clientX - rect.left) / rect.width, 0), 1);
    const idx = Math.min(wordStarts.length - 1, Math.max(0, Math.floor(ratio * wordStarts.length)));
    onSeekMs(wordStarts[idx]);
  };

  return (
    <div
      id="audio-player"
      data-audio-url={audioUrl}
      data-chapter-id={chapterId ?? undefined}
      data-chapter-index={chapterIndex}
      data-chapter-count={chapterCount}
      data-has-audio={hasAudio ? 'true' : 'false'}
      data-playing={playing ? 'true' : 'false'}
      data-speed={floatAttr(settings.playbackSpeed)}
      data-seek-ms={seekMs}
      data-seek-request={seekRequest}
      data-auto-scroll={settings.autoScroll ? 'true' : 'false'}
      data-continuous-reading={settings.continuousReading ? 'true' : 'false'}
      data-can-step-prev={canStepPrev ? 'true' : 'false'}
      data-can-step-next={canStepNext ? 'true' : 'false'}
      data-shadow-reading={settings.shadowReading ? 'true' : 'false'}
      data-shadow-pause-seconds={floatAttr(settings.shadowPauseSeconds)}
      data-repeat-sentence={settings.repeatSentence ? 'true' : 'false'}
      data-repeat-pause-seconds={floatAttr(settings.repeatPauseSeconds)}
      data-duration-ms={durationMs}
      className="fixed inset-x-0 bottom-[max(0.4rem,var(--bf-safe-bottom))] z-20 mx-auto w-full max-w-2xl px-2.5 sm:px-5"
    >
      <div className="relative rounded-2xl border border-base-300/70 bg-base-100/95 p-3 shadow-xl backdrop-blur-md">
        <audio
          id="reader-audio"
          src={audioUrl || undefined}
          preload="metadata"
          className="hidden"
        ></audio>

        <div className="flex items-center gap-1 sm:gap-2">
          <button
            type="button"
            id="audio-play-button"
            onClick={onTogglePlay}
            disabled={!hasAudio}
            aria-label={playing ? 'Pause audio' : 'Play audio'}
            className={[
              'flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-content shadow-md transition-all duration-150 sm:size-12',
              hasAudio
                ? 'hover:brightness-105 active:scale-95'
                : 'cursor-not-allowed opacity-40',
            ].join(' ')}
          >
            <Icon name={playing ? 'hero-pause' : 'hero-play'} className="size-6" />
          </button>

          <button
            type="button"
            id="audio-prev-10-button"
            onClick={onPrevLine}
            disabled={prevLineDisabled}
            aria-label="Previous line"
            className="flex size-9 shrink-0 items-center justify-center rounded-full text-base-content/75 transition-colors hover:bg-base-200 hover:text-base-content disabled:cursor-not-allowed disabled:opacity-30 sm:size-10"
          >
            <Icon name="hero-chevron-double-left" className="size-4" />
          </button>

          <button
            type="button"
            id="audio-prev-button"
            onClick={onPrevWord}
            disabled={prevWordDisabled}
            aria-label="Previous word"
            className="flex size-9 shrink-0 items-center justify-center rounded-full text-base-content/75 transition-colors hover:bg-base-200 hover:text-base-content disabled:cursor-not-allowed disabled:opacity-30 sm:size-10"
          >
            <Icon name="hero-chevron-left" className="size-5" />
          </button>

          <button
            type="button"
            id="audio-next-button"
            onClick={onNextWord}
            disabled={nextWordDisabled}
            aria-label="Next word"
            className="flex size-9 shrink-0 items-center justify-center rounded-full text-base-content/75 transition-colors hover:bg-base-200 hover:text-base-content disabled:cursor-not-allowed disabled:opacity-30 sm:size-10"
          >
            <Icon name="hero-chevron-right" className="size-5" />
          </button>

          <button
            type="button"
            id="audio-next-10-button"
            onClick={onNextLine}
            disabled={nextLineDisabled}
            aria-label="Next line"
            className="flex size-9 shrink-0 items-center justify-center rounded-full text-base-content/75 transition-colors hover:bg-base-200 hover:text-base-content disabled:cursor-not-allowed disabled:opacity-30 sm:size-10"
          >
            <Icon name="hero-chevron-double-right" className="size-4" />
          </button>

          <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-1.5">
            <button
              type="button"
              id="audio-speed-button"
              onClick={() => setSpeedMenuOpen((open) => !open)}
              aria-label="Change playback speed"
              aria-expanded={speedMenuOpen ? 'true' : 'false'}
              aria-controls="audio-speed-menu"
              className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl border border-base-300/70 bg-base-200/50 px-2 text-xs font-semibold tabular-nums text-primary transition-colors hover:bg-base-300"
            >
              {formatSpeed(settings.playbackSpeed)}×
            </button>

            <button
              type="button"
              id="audio-translate-button"
              onClick={onToggleTranslate}
              aria-label="Toggle English translation"
              aria-pressed={settings.showEnglish ? 'true' : 'false'}
              title="Toggle English translation"
              className={[
                'flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl border p-1.5 transition-all duration-150 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
                translateButtonClass(settings.showEnglish),
              ].join(' ')}
            >
              <img
                src="/images/logo-mark.svg"
                alt=""
                width="28"
                height="28"
                className={[
                  'size-7 rounded-[22%] shadow-sm transition-opacity duration-150',
                  settings.showEnglish ? 'opacity-100' : 'opacity-60 grayscale',
                ].join(' ')}
              />
            </button>
          </div>
        </div>

        <div
          id="audio-speed-menu"
          role="group"
          aria-label="Playback speed"
          className={[
            'absolute bottom-full right-2 z-30 mb-2',
            speedMenuOpen ? '' : 'hidden',
          ]
            .filter(Boolean)
            .join(' ')}
        >
          <div className="grid grid-cols-3 gap-1 rounded-2xl border border-base-300/70 bg-base-100/95 p-1.5 shadow-2xl backdrop-blur-md">
            {SPEEDS.map((speed) => {
              const active = speedClose(settings.playbackSpeed, speed);
              return (
                <button
                  key={speed}
                  type="button"
                  id={`audio-speed-option-${speedId(speed)}`}
                  onClick={() => {
                    setSpeedMenuOpen(false);
                    onSpeedSelect(speed);
                  }}
                  aria-pressed={active ? 'true' : 'false'}
                  className={[pillClass(active), 'w-full'].join(' ')}
                >
                  {formatSpeed(speed)}×
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-2">
          <div className="flex items-center justify-between gap-2 text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-base-content/50">
            <span className="flex min-w-0 items-center gap-1.5">
              <span id="audio-chapter-label" className="truncate">
                Chapter {chapterIndex + 1}/{chapterCount}
              </span>
              <span
                id="audio-shadow-status"
                className={[
                  'shrink-0 rounded-full bg-primary/15 px-1.5 py-0.5 text-[0.6rem] font-semibold uppercase tracking-wide text-primary',
                  shadowStatusSeconds == null ? 'hidden' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                {shadowStatusSeconds != null ? `Repeat · ${shadowStatusSeconds}s` : ''}
              </span>
            </span>
            <span id="audio-word-label" className="shrink-0 tabular-nums">
              <span id="audio-word-current">{currentWordIndex}</span>
              {' / '}
              <span id="audio-word-total">{wordCount}</span>
            </span>
          </div>

          <p
            id="audio-current-word"
            className="mt-0.5 truncate font-cjk text-sm font-medium leading-tight text-base-content/80"
          >
            {currentWordSurface}
          </p>

          <div className="mt-1.5 flex items-center gap-2">
            <button
              type="button"
              id="audio-progress"
              onClick={handleProgressClick}
              disabled={!hasAudio || wordCount === 0}
              aria-label="Seek by word"
              className="relative flex h-6 flex-1 cursor-pointer items-center disabled:cursor-not-allowed disabled:opacity-40"
            >
              <span className="relative block h-2 w-full rounded-full bg-base-300/70">
                <span
                  id="audio-progress-fill"
                  className="absolute inset-y-0 left-0 rounded-full bg-primary"
                  style={{ width: progressWidth }}
                ></span>
              </span>
            </button>
          </div>
        </div>

        {!hasAudio && (
          <p id="audio-missing" className="mt-2 text-center text-xs text-base-content/55">
            Audio isn't available for this chapter.
          </p>
        )}
      </div>
    </div>
  );
}

