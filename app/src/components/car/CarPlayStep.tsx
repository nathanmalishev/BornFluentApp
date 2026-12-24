import { Icon } from '../Icon';
import { elixirShortFloat } from './carUrl';

export interface CarPlaySentenceData {
  id: number;
  startMs: number;
  endMs: number;
  boundaryMs: number;
  pausePoints: number[];
  enText: string;
  enAudioKey: string;
  enAudioUrl: string;
}

export interface CarPlayStepProps {
  finished: boolean;
  onReplay: () => void;
  onChangeStories: () => void;

  storyIndex: number;
  playlistLength: number;
  storyPlayNumber: number;
  storyPlayTotal: number;
  chapterIndex: number;
  chapterCount: number;
  sentenceIndex: number;
  sentenceCount: number;
  storyTitle: string;
  storySubtitle: string;
  sentenceZh: string;
  sentencePinyin: string;
  sentenceEn: string;
  shadowStatus: string | null;

  playing: boolean;
  canPrevStory: boolean;
  canNextStory: boolean;
  canPrevSentence: boolean;
  canNextSentence: boolean;
  onExit: () => void;
  onPrevStory: () => void;
  onNextStory: () => void;
  onPrevSentence: () => void;
  onNextSentence: () => void;
  onTogglePlay: () => void;

  audioUrl: string;
  chapterId?: number;
  storyId?: number;
  seekMs: number;
  seekRequest: number;
  shadowEnabled: boolean;
  shadowMode: boolean;
  englishPauseSeconds: number;
  shadowPauseSeconds: number;
  repeatSentence: boolean;
  repeatPauseSeconds: number;
  playbackSpeed: number;
  mediaTitle: string;
  mediaArtist: string;
  mediaAlbum: string;

  sentenceData: CarPlaySentenceData[];
  preloadUrls: string[];
}

export function CarPlayStep(props: CarPlayStepProps) {
  const {
    finished,
    onReplay,
    onChangeStories,
    storyIndex,
    playlistLength,
    storyPlayNumber,
    storyPlayTotal,
    chapterIndex,
    chapterCount,
    sentenceIndex,
    sentenceCount,
    storyTitle,
    storySubtitle,
    sentenceZh,
    sentencePinyin,
    sentenceEn,
    shadowStatus,
    playing,
    canPrevStory,
    canNextStory,
    canPrevSentence,
    canNextSentence,
    onExit,
    onPrevStory,
    onNextStory,
    onPrevSentence,
    onNextSentence,
    onTogglePlay,
    audioUrl,
    chapterId,
    storyId,
    seekMs,
    seekRequest,
    shadowEnabled,
    shadowMode,
    englishPauseSeconds,
    shadowPauseSeconds,
    repeatSentence,
    repeatPauseSeconds,
    playbackSpeed,
    mediaTitle,
    mediaArtist,
    mediaAlbum,
    sentenceData,
    preloadUrls,
  } = props;

  if (finished) {
    return (
      <section
        id="car-finished"
        className="space-y-4 rounded-3xl border border-base-300/70 bg-base-100/60 p-6 text-center"
      >
        <Icon name="hero-check-circle" className="mx-auto size-10 text-primary" />
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">Your car mode queue is finished</h2>
          <p className="text-sm text-base-content/60">
            All selected stories have been played.
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <button
            type="button"
            id="car-replay-button"
            onClick={onReplay}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-sm font-semibold text-primary-content shadow-sm transition-all duration-150 hover:brightness-105 active:scale-[0.99]"
          >
            <Icon name="hero-arrow-path" className="size-5" />
            Play again
          </button>
          <button
            type="button"
            id="car-change-stories-button"
            onClick={onChangeStories}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-base-300/70 bg-base-200/50 px-4 py-3 text-sm font-semibold text-base-content/75 transition-colors hover:bg-base-200"
          >
            Select stories
          </button>
        </div>
      </section>
    );
  }

  const playingAttr = String(playing);
  const englishPauseAttr = elixirShortFloat(englishPauseSeconds);
  const halfAttr = elixirShortFloat(shadowPauseSeconds);
  const repeatPauseAttr = elixirShortFloat(repeatPauseSeconds);
  const speedAttr = elixirShortFloat(playbackSpeed);

  return (
    <div
      id="car-player"
      data-audio-url={audioUrl || ''}
      data-chapter-id={chapterId != null ? String(chapterId) : ''}
      data-story-id={storyId != null ? String(storyId) : ''}
      data-playing={playingAttr}
      data-seek-ms={String(seekMs)}
      data-seek-request={String(seekRequest)}
      data-shadow-enabled={String(shadowEnabled)}
      data-english-mode={String(shadowEnabled)}
      data-shadow-mode={String(shadowMode)}
      data-shadow-pause-seconds={halfAttr}
      data-english-mode-pause-seconds={englishPauseAttr}
      data-repeat-sentence={String(repeatSentence)}
      data-repeat-pause-seconds={repeatPauseAttr}
      data-speed={speedAttr}
      data-media-title={mediaTitle}
      data-media-artist={mediaArtist}
      data-media-album={mediaAlbum}
      data-media-chapter-index={String(chapterIndex)}
      data-media-chapter-count={String(chapterCount)}
      className="space-y-4"
    >
      <audio id="car-audio" src={audioUrl || undefined} preload="auto" className="hidden"></audio>
      <audio id="car-english-audio" preload="auto" className="hidden"></audio>
      <div id="car-preload-targets" className="hidden" aria-hidden="true">
        {preloadUrls.map((url) => (
          <span key={url} data-car-preload-audio-url={url}></span>
        ))}
      </div>
      <div id="car-sentence-data" className="hidden">
        {sentenceData.map((sentence) => (
          <span
            key={sentence.id}
            data-car-sentence-id={sentence.id}
            data-start-ms={sentence.startMs}
            data-end-ms={sentence.endMs}
            data-boundary-ms={sentence.boundaryMs}
            data-pause-points={sentence.pausePoints.join(',')}
            data-en-text={sentence.enText}
            data-en-audio-key={sentence.enAudioKey}
            data-en-audio-url={sentence.enAudioUrl}
          ></span>
        ))}
      </div>

      <section className="space-y-3 rounded-3xl border border-base-300/70 bg-base-100/60 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p
              className="truncate text-sm font-semibold text-base-content/85"
              id="car-current-story-title"
            >
              {storyTitle}
            </p>
            <p
              className="mt-0.5 truncate font-cjk text-xs text-base-content/50"
              id="car-current-story-subtitle"
            >
              {storySubtitle}
            </p>
          </div>
          <button
            type="button"
            id="car-exit-button"
            onClick={onExit}
            className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full border border-base-300/70 bg-base-200/50 px-3 py-1.5 text-xs font-semibold text-base-content/65 transition-colors hover:bg-base-200"
          >
            <Icon name="hero-x-mark" className="size-3.5" />
            Exit
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-base-content/50">
          <span id="car-story-progress">
            Story {storyIndex + 1}/{playlistLength}
          </span>
          <span aria-hidden="true">·</span>
          <span id="car-story-play-progress">
            Play {storyPlayNumber}/{storyPlayTotal}
          </span>
          <span aria-hidden="true">·</span>
          <span id="car-chapter-progress">
            Chapter {chapterIndex + 1}/{chapterCount}
          </span>
          <span aria-hidden="true">·</span>
          <span id="car-sentence-progress">
            Sentence {sentenceIndex + 1}/{sentenceCount}
          </span>
          <span
            id="car-shadow-status"
            className={
              shadowStatus
                ? 'shrink-0 rounded-full bg-primary/15 px-2 py-0.5 text-[0.6rem] font-semibold uppercase tracking-wide text-primary'
                : 'hidden shrink-0 rounded-full bg-primary/15 px-2 py-0.5 text-[0.6rem] font-semibold uppercase tracking-wide text-primary'
            }
          >
            {shadowStatus || ''}
          </span>
        </div>

        <div className="rounded-2xl bg-base-200/40 px-4 py-5 text-center">
          <p
            id="car-current-zh-text"
            className="font-cjk text-2xl leading-relaxed tracking-tight text-base-content"
          >
            {sentenceZh}
          </p>
          {sentencePinyin && sentencePinyin !== '' && (
            <p
              id="car-current-pinyin"
              className="mt-2 text-sm font-medium tracking-wide text-base-content/60"
            >
              {sentencePinyin}
            </p>
          )}
          {sentenceEn && sentenceEn !== '' && (
            <p
              id="car-current-en"
              className="mt-2 text-xs leading-relaxed text-base-content/55"
            >
              {sentenceEn}
            </p>
          )}
        </div>

        <p className="text-center text-xs text-base-content/45">
          Car mode continues automatically through your queue.
        </p>
      </section>

      <div
        id="car-control-bar"
        className="fixed inset-x-0 bottom-[max(0.5rem,var(--bf-safe-bottom))] z-20 mx-auto w-full max-w-2xl px-2.5 sm:px-5"
      >
        <div className="flex items-center justify-between gap-1 rounded-2xl border border-base-300/70 bg-base-100/95 px-2.5 py-2.5 shadow-xl backdrop-blur-md sm:gap-2 sm:px-3">
          <button
            type="button"
            id="car-prev-story-button"
            onClick={onPrevStory}
            disabled={!canPrevStory}
            aria-label="Previous story"
            className="flex size-10 shrink-0 flex-col items-center justify-center rounded-xl text-base-content/75 transition-colors hover:bg-base-200 hover:text-base-content disabled:cursor-not-allowed disabled:opacity-30 sm:size-11"
          >
            <Icon name="hero-backward" className="size-5" />
            <span className="text-[0.5rem] font-semibold uppercase tracking-wide">Story</span>
          </button>

          <button
            type="button"
            id="car-prev-sentence-button"
            onClick={onPrevSentence}
            disabled={!canPrevSentence}
            aria-label="Previous sentence"
            className="flex size-11 shrink-0 items-center justify-center rounded-full text-base-content/75 transition-colors hover:bg-base-200 hover:text-base-content disabled:cursor-not-allowed disabled:opacity-30 sm:size-12"
          >
            <Icon name="hero-chevron-left" className="size-6" />
          </button>

          <button
            type="button"
            id="car-play-button"
            onClick={onTogglePlay}
            aria-label={playing ? 'Pause car mode' : 'Play car mode'}
            className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary text-primary-content shadow-md transition-all duration-150 hover:brightness-105 active:scale-95 sm:size-14"
          >
            <Icon name={playing ? 'hero-pause' : 'hero-play'} className="size-6" />
          </button>

          <button
            type="button"
            id="car-next-sentence-button"
            onClick={onNextSentence}
            disabled={!canNextSentence}
            aria-label="Next sentence"
            className="flex size-11 shrink-0 items-center justify-center rounded-full text-base-content/75 transition-colors hover:bg-base-200 hover:text-base-content disabled:cursor-not-allowed disabled:opacity-30 sm:size-12"
          >
            <Icon name="hero-chevron-right" className="size-6" />
          </button>

          <button
            type="button"
            id="car-next-story-button"
            onClick={onNextStory}
            disabled={!canNextStory}
            aria-label="Next story"
            className="flex size-10 shrink-0 flex-col items-center justify-center rounded-xl text-base-content/75 transition-colors hover:bg-base-200 hover:text-base-content disabled:cursor-not-allowed disabled:opacity-30 sm:size-11"
          >
            <Icon name="hero-forward" className="size-5" />
            <span className="text-[0.5rem] font-semibold uppercase tracking-wide">Story</span>
          </button>
        </div>
      </div>
    </div>
  );
}
