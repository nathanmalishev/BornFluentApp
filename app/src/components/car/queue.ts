/**
 * Car Mode playback queue builder.
 *
 * Builds a flat list of queue entries from the selected stories/chapters/
 * sentences according to the car options. The queue is resolved with
 * `resolveMedia` before being handed to the global PlayerProvider engine, so
 * native background playback can continue through every sentence, English
 * clip, repeat and pause using `gapAfterMs`.
 *
 * Pure builder: imports no media/storage modules (resolution is a separate
 * async helper using a dynamic import so unit tests can run without IndexedDB).
 */
import type { Chapter, Sentence, Story } from '../../lib/types';
import type { QueueEntry, QueueEntryMeta } from '../../lib/audio/engine';
import { sentencePausePoints } from '../../lib/readerHelpers';

export const STORY_PAGE_SIZE = 6;
export const MIN_REPEAT_STORY_COUNT = 2;
export const MAX_REPEAT_STORY_COUNT = 50;
export const DEFAULT_REPEAT_STORY_COUNT = 2;

export interface CarQueueOptions {
  /** English mode (reference `shadow_enabled` / URL `shadow`). */
  shadowEnabled: boolean;
  /** Shadow mode (URL `shadow_mode`). */
  shadowMode: boolean;
  /** Pause after the Chinese sentence before English (English mode), in seconds. */
  englishPauseSeconds: number;
  /** Pause after the final Chinese replay / sentence in Shadow mode, in seconds. */
  shadowPauseSeconds: number;
  repeatSentence: boolean;
  /** Pause after the repeated Chinese sentence, in seconds. */
  repeatPauseSeconds: number;
  repeatStory: boolean;
  repeatStoryCount: number;
}

export interface CarQueueMeta extends QueueEntryMeta {
  title: string;
  artist: string;
  album: string;
  artworkUrl?: string;
  storyId: number;
  storyIndex: number;
  /** Total stories in the selected car-mode playlist. */
  storyCount: number;
  storyPlay: number;
  storyPlayTotal: number;
  chapterId: number;
  chapterIndex: number;
  chapterCount: number;
  sentenceId: number;
  sentenceIndex: number;
  sentenceCount: number;
  mediaKey: string;
  kind: 'zh' | 'en';
  repeatIndex: number;
}

export interface CarQueueDraft {
  id: string;
  mediaKey: string;
  startMs?: number;
  endMs?: number;
  gapAfterMs?: number;
  /**
   * Navigation group shared by all clips of one sentence (Chinese, English,
   * replays). Native/OS next-previous media buttons skip to the start of the
   * adjacent group instead of stepping through individual clips.
   */
  groupKey?: string;
  /** Navigation group shared by every clip of one story (including repeats). */
  storyKey?: string;
  meta: CarQueueMeta;
}

export interface SentenceTiming {
  startMs: number;
  endMs: number;
  boundaryMs: number;
  pausePoints: number[];
}

function nonEmptyKey(key: unknown): key is string {
  return typeof key === 'string' && key.trim() !== '';
}

function sortSentences(chapter: Chapter): Sentence[] {
  return (chapter.sentences || [])
    .slice()
    .sort((a, b) => a.position - b.position);
}

function sortChapters(story: Story): Chapter[] {
  return (story.chapters || [])
    .slice()
    .sort((a, b) => a.position - b.position);
}

/** Reference `build_car_sentence/1` timing: start/end/boundary/pause points. */
export function sentenceTiming(sentence: Sentence): SentenceTiming {
  const startMs = sentence.audioStartMs || 0;
  const maxTokenEnd = (sentence.tokens || []).reduce(
    (max, token) => Math.max(max, token.endMs || 0),
    0,
  );
  let endMs =
    typeof sentence.audioEndMs === 'number'
      ? sentence.audioEndMs
      : startMs + maxTokenEnd;
  endMs = Math.max(endMs, startMs + 1);
  const pausePoints = sentencePausePoints(
    sentence.zhText,
    sentence.tokens || [],
    startMs,
    endMs,
  );
  const lastPause = pausePoints.length > 0 ? pausePoints[pausePoints.length - 1] : null;
  const boundaryMs = lastPause != null ? lastPause : endMs;
  return { startMs, endMs, boundaryMs, pausePoints };
}

/**
 * Playable chapters of a story: sorted by position, with sorted sentences,
 * keeping chapters that have at least one playable Chinese sentence (a
 * sentence clip or chapter audio fallback).
 */
export function playableStoryChapters(story: Story): Chapter[] {
  return sortChapters(story)
    .map((chapter) => ({
      ...chapter,
      sentences: sortSentences(chapter),
    }))
    .filter((chapter) => {
      if (!chapter.sentences || chapter.sentences.length === 0) return false;
      const chapterHasAudio = nonEmptyKey(chapter.audioKey);
      return (
        chapterHasAudio ||
        chapter.sentences.some((sentence) => nonEmptyKey(sentence.audioKey))
      );
    });
}

export function chapterAlbumTitle(
  chapter: Chapter | null | undefined,
  chapterIndex: number,
  chapterCount: number,
): string {
  const title = chapter && (chapter.titleEn || chapter.titleZh);
  if (typeof title === 'string' && title.trim() !== '') {
    return `${title} · ${chapterIndex + 1}/${chapterCount}`;
  }
  return `Chapter ${chapterIndex + 1}/${chapterCount}`;
}

function secondsToGapMs(seconds: number): number {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) return 0;
  return Math.round(seconds * 1000);
}

function clampRepeatCount(count: number): number {
  if (!Number.isFinite(count)) return DEFAULT_REPEAT_STORY_COUNT;
  const n = Math.trunc(count);
  return Math.min(MAX_REPEAT_STORY_COUNT, Math.max(MIN_REPEAT_STORY_COUNT, n));
}

interface StorySentenceDraft {
  zh: CarQueueDraft | null;
  en: CarQueueDraft | null;
}

/** Lock-screen / notification subtitle: story progress first, then chapter progress. */
export function carMediaArtist(
  storyIndex: number,
  storyCount: number,
  chapter: Chapter | null | undefined,
  chapterIndex: number,
  chapterCount: number,
): string {
  return `${storyIndex + 1}/${Math.max(1, storyCount)} · ${chapterAlbumTitle(
    chapter,
    chapterIndex,
    chapterCount,
  )}`;
}

function buildSentenceDrafts(params: {
  sentence: Sentence;
  chapter: Chapter;
  story: Story;
  storyIndex: number;
  storyCount: number;
  storyPlay: number;
  storyPlayTotal: number;
  chapterIndex: number;
  chapterCount: number;
  sentenceIndex: number;
  sentenceCount: number;
}): StorySentenceDraft {
  const {
    sentence,
    chapter,
    story,
    storyIndex,
    storyCount,
    storyPlay,
    storyPlayTotal,
    chapterIndex,
    chapterCount,
    sentenceIndex,
    sentenceCount,
  } = params;

  const storyTitle = story.titleEn || story.titleZh || 'Car mode';
  const artist = carMediaArtist(
    storyIndex,
    storyCount,
    chapter,
    chapterIndex,
    chapterCount,
  );
  const artworkUrl = story.coverUrl || undefined;

  const sentenceKey = nonEmptyKey(sentence.audioKey) ? sentence.audioKey.trim() : null;
  const chapterKey = nonEmptyKey(chapter.audioKey) ? chapter.audioKey.trim() : null;
  let zhMediaKey: string | null = null;
  let startMs: number | undefined;
  let endMs: number | undefined;
  if (sentenceKey) {
    zhMediaKey = sentenceKey;
  } else if (chapterKey) {
    zhMediaKey = chapterKey;
    const timing = sentenceTiming(sentence);
    startMs = timing.startMs;
    endMs = timing.endMs;
  }

  const baseMeta = {
    title: storyTitle,
    artist,
    album: 'BornFluent',
    artworkUrl,
    storyId: story.id,
    storyIndex,
    storyCount,
    storyPlay,
    storyPlayTotal,
    chapterId: chapter.id,
    chapterIndex,
    chapterCount,
    sentenceId: sentence.id,
    sentenceIndex,
    sentenceCount,
  };

  const groupKey = `${story.id}:${storyIndex}:${storyPlay}:${chapter.id}:${sentence.id}`;
  const storyKey = `${storyIndex}:${story.id}`;

  let zh: CarQueueDraft | null = null;
  if (zhMediaKey) {
    zh = {
      id: `${story.id}:${storyIndex}:${storyPlay}:${chapter.id}:${sentence.id}:zh:0`,
      mediaKey: zhMediaKey,
      startMs,
      endMs,
      groupKey,
      storyKey,
      meta: {
        ...baseMeta,
        mediaKey: zhMediaKey,
        kind: 'zh',
        repeatIndex: 0,
      },
    };
  }

  let en: CarQueueDraft | null = null;
  if (nonEmptyKey(sentence.englishAudioKey)) {
    const enKey = sentence.englishAudioKey.trim();
    en = {
      id: `${story.id}:${storyIndex}:${storyPlay}:${chapter.id}:${sentence.id}:en:0`,
      mediaKey: enKey,
      groupKey,
      storyKey,
      meta: {
        ...baseMeta,
        mediaKey: enKey,
        kind: 'en',
        repeatIndex: 0,
      },
    };
  }

  return { zh, en };
}

/**
 * Builds the complete car-mode queue in playback order.
 *
 * Per sentence (mirrors the reference CarAudio boundary logic):
 * - Chinese entry (standalone `sentence.audioKey`, else chapter slice).
 * - English mode (`shadowEnabled`): the first Chinese entry carries
 *   `gapAfterMs = englishPauseSeconds * 1000` (the pause before English),
 *   then the English clip plays (no gap after it), then a Chinese replay.
 * - Shadow mode: adds `gapAfterMs = shadowPauseSeconds * 1000` after the
 *   final Chinese replay entry (before the next sentence). In Chinese-only
 *   mode it is applied after the sentence's single Chinese entry.
 * - Repeat sentence: appends one extra Chinese replay with
 *   `gapAfterMs = repeatPauseSeconds * 1000` after it. In English mode with
 *   Shadow mode, the shadow pause stays before that extra replay.
 * - Repeat story: repeats the whole story's entries `repeatStoryCount` times
 *   (storyPlay 1..N).
 */
export function buildCarQueue(
  stories: Story[],
  options: CarQueueOptions,
): CarQueueDraft[] {
  const drafts: CarQueueDraft[] = [];
  const englishPauseMs = secondsToGapMs(options.englishPauseSeconds);
  const shadowPauseMs = secondsToGapMs(options.shadowPauseSeconds);
  const repeatPauseMs = secondsToGapMs(options.repeatPauseSeconds);
  const storyPlays = options.repeatStory
    ? clampRepeatCount(options.repeatStoryCount)
    : 1;

  stories.forEach((story, storyIndex) => {
    const chapters = playableStoryChapters(story);
    if (chapters.length === 0) return;
    const chapterCount = chapters.length;

    for (let storyPlay = 1; storyPlay <= storyPlays; storyPlay += 1) {
      chapters.forEach((chapter, chapterIndex) => {
        const sentences = chapter.sentences;
        const sentenceCount = sentences.length;
        sentences.forEach((sentence, sentenceIndex) => {
          const { zh, en } = buildSentenceDrafts({
            sentence,
            chapter,
            story,
            storyIndex,
            storyCount: stories.length,
            storyPlay,
            storyPlayTotal: storyPlays,
            chapterIndex,
            chapterCount,
            sentenceIndex,
            sentenceCount,
          });
          if (!zh) return;

          const withGap = (
            draft: CarQueueDraft,
            gapMs: number,
            suffix: string,
            repeatIndex: number,
          ): CarQueueDraft => ({
            ...draft,
            id: `${story.id}:${storyIndex}:${storyPlay}:${chapter.id}:${sentence.id}:zh:${repeatIndex}${suffix}`,
            gapAfterMs: gapMs > 0 ? gapMs : undefined,
            meta: { ...draft.meta, repeatIndex },
          });

          if (options.shadowEnabled) {
            // Chinese -> (English pause) -> English -> Chinese replay.
            drafts.push({
              ...zh,
              gapAfterMs: englishPauseMs > 0 ? englishPauseMs : undefined,
            });
            if (en) drafts.push(en);
            if (options.repeatSentence) {
              const replayGap = options.shadowMode ? shadowPauseMs : 0;
              drafts.push(withGap(zh, replayGap, ':replay', 1));
              drafts.push(withGap(zh, repeatPauseMs, ':repeat', 2));
            } else {
              const replayGap = options.shadowMode ? shadowPauseMs : 0;
              drafts.push(withGap(zh, replayGap, ':replay', 1));
            }
            return;
          }

          // Chinese only.
          if (options.repeatSentence) {
            drafts.push(zh);
            drafts.push(withGap(zh, repeatPauseMs, ':repeat', 1));
            return;
          }
          if (options.shadowMode && shadowPauseMs > 0) {
            drafts.push({
              ...zh,
              gapAfterMs: shadowPauseMs,
            });
            return;
          }
          drafts.push(zh);
        });
      });
    }
  });

  return drafts;
}

/**
 * Resolves every draft's media key with `Promise.all` before playback.
 * The budget is resolved offline-first via `resolveMedia` (cached file/blob
 * URL when available, remote media endpoint otherwise).
 */
export async function resolveCarQueue(drafts: CarQueueDraft[]): Promise<QueueEntry[]> {
  if (drafts.length === 0) return [];
  const { resolveMedia } = await import('../../lib/mediaStore');
  return Promise.all(
    drafts.map(async (draft) => {
      const media = await resolveMedia(draft.mediaKey);
      const entry: QueueEntry = {
        id: draft.id,
        url: media.webUrl,
        nativeUrl: media.nativeUrl,
        groupKey: draft.groupKey,
        storyKey: draft.storyKey,
        meta: draft.meta,
      };
      if (typeof draft.startMs === 'number') entry.startMs = draft.startMs;
      if (typeof draft.endMs === 'number') entry.endMs = draft.endMs;
      if (typeof draft.gapAfterMs === 'number' && draft.gapAfterMs > 0) {
        entry.gapAfterMs = draft.gapAfterMs;
      }
      return entry;
    }),
  );
}

export function isCarQueueMeta(meta: unknown): meta is CarQueueMeta {
  if (!meta || typeof meta !== 'object') return false;
  const m = meta as Record<string, unknown>;
  return (
    typeof m.storyId === 'number' &&
    typeof m.chapterId === 'number' &&
    typeof m.sentenceId === 'number' &&
    (m.kind === 'zh' || m.kind === 'en')
  );
}
