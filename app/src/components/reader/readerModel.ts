/**
 * View-model construction for the story reader.
 *
 * Port of the `build_chapter_sections/1`, `build_chapter_data/1`,
 * `build_sentence_view/2`, `token_view/3` and word-timeline logic in
 * `LanguageAppWeb.ReaderLive` (reference).
 *
 * Audio contract:
 * - `sentence.audioStartMs/audioEndMs` are absolute offsets in the chapter MP3.
 * - `token.startMs/endMs` are relative to the sentence clip; chapter-absolute
 *   token offset = sentence.audioStartMs + token.startMs.
 */
import type { Chapter, Sentence, Story, Token } from '../../lib/types';
import type { DictionaryIndex } from '../../lib/catalog';
import { levelLabel, type LanguageCode } from '../../lib/languages';
import {
  buildSegments,
  normalizeDefinitions,
  sentencePauseSegments,
  tokenPinyin,
  toneOf,
  type ReaderSegment,
  type TimeSegment,
} from '../../lib/readerHelpers';

export interface TokenView {
  /** Stable id/key for DOM ids and selection (token.id when present). */
  key: string;
  position: number;
  sentenceId: number;
  surface: string;
  pinyin: string;
  tone: 1 | 2 | 3 | 4 | null;
  hskLevel: number | null;
  charStart: number | null;
  charEnd: number | null;
  /** Chapter-absolute start/end (null when the token is untimed). */
  startMs: number | null;
  endMs: number | null;
  timed: boolean;
  /** 1-based word index in the chapter word timeline (null when untimed). */
  wordIndex: number | null;
  entryId: number | null;
  definitions: string[];
}

export interface SentenceView {
  id: number;
  chapterId: number;
  position: number;
  sentenceIndex: number;
  speaker: string;
  zhText: string;
  pinyin: string;
  enText: string;
  tokens: TokenView[];
  segments: ReaderSegment<TokenView>[];
  hasTokens: boolean;
  startMs: number;
  endMs: number;
  pausePoints: number[];
  pauseSegments: TimeSegment[];
}

export interface WordTimelineEntry {
  sentenceId: number;
  tokenKey: string;
  sentenceIndex: number;
  tokenPosition: number;
  startMs: number;
  endMs: number;
  surface: string;
  /** 1-based index across the chapter timeline. */
  wordIndex: number;
}

export interface ChapterSection {
  id: number;
  chapter: Chapter;
  index: number;
  sentences: SentenceView[];
  audioKey: string | null;
  hasAudio: boolean;
  durationMs: number;
  wordTimeline: WordTimelineEntry[];
}

function intOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) ? value : null;
}

function rawString(record: Record<string, unknown>, camel: string, snake: string): string {
  const camelValue = record[camel];
  if (typeof camelValue === 'string') return camelValue;
  const snakeValue = record[snake];
  return typeof snakeValue === 'string' ? snakeValue : '';
}

function graphemeLength(text: string): number {
  if (!text) return 0;
  const SegmenterCtor = (Intl as unknown as {
    Segmenter?: new (
      locales?: string | string[],
      options?: { granularity: 'grapheme' },
    ) => { segment(input: string): Iterable<{ segment: string }> };
  }).Segmenter;
  if (typeof SegmenterCtor === 'function') {
    return Array.from(new SegmenterCtor('en', { granularity: 'grapheme' }).segment(text)).length;
  }
  return Array.from(text).length;
}

function tokenFallbackDuration(surface: string): number {
  return Math.max(graphemeLength(surface), 1) * 200;
}

function buildTokenView(
  raw: Token & Record<string, unknown>,
  sentence: Sentence & Record<string, unknown>,
  sentenceId: number,
  sentenceStartMs: number,
  tokenIndex: number,
  dictionary: DictionaryIndex,
  language: LanguageCode = 'zh',
): TokenView {
  const record = raw as unknown as Record<string, unknown>;
  const entryFromRaw =
    (record.dictionaryEntry as Token['dictionaryEntry'] | undefined) ??
    (record.dictionary_entry as Token['dictionaryEntry'] | undefined) ??
    null;
  const rawEntryId =
    intOrNull(record.dictionaryEntryId) ??
    intOrNull(record.dictionary_entry_id) ??
    intOrNull(entryFromRaw?.id);
  const entryId = rawEntryId ?? null;
  const entry = entryId != null ? dictionary.byId.get(entryId) ?? entryFromRaw : entryFromRaw;

  const surface = rawString(record, 'surface', 'surface') || '';
  const tokenPinyinValue = tokenPinyin(raw) || entry?.pinyin || '';
  const hskLevel =
    intOrNull(record.hskLevel) ?? intOrNull(record.hsk_level) ?? entry?.hskLevel ?? null;

  const definitionsSource =
    entry?.definitions ??
    record.definitions ??
    entryFromRaw?.definitions ??
    null;
  const definitions = normalizeDefinitions(definitionsSource);

  const rawStart = intOrNull(record.startMs) ?? intOrNull(record.start_ms);
  const rawEnd = intOrNull(record.endMs) ?? intOrNull(record.end_ms);
  const timed = rawStart !== null || rawEnd !== null;

  let startMs: number | null = null;
  let endMs: number | null = null;
  if (timed) {
    const startRel = rawStart ?? 0;
    const endRel =
      rawEnd !== null && rawEnd >= startRel
        ? rawEnd
        : startRel + tokenFallbackDuration(surface);
    startMs = sentenceStartMs + startRel;
    endMs = sentenceStartMs + endRel;
  }

  const rawId = record.id;
  const key =
    typeof rawId === 'number' || (typeof rawId === 'string' && rawId !== '')
      ? String(rawId)
      : `${sentenceId}-${tokenIndex + 1}`;

  const position = intOrNull(record.position) ?? tokenIndex;

  return {
    key,
    position,
    sentenceId,
    surface,
    pinyin: tokenPinyinValue,
    tone: toneOf(tokenPinyinValue, language),
    hskLevel,
    charStart: intOrNull(record.charStart) ?? intOrNull(record.char_start),
    charEnd: intOrNull(record.charEnd) ?? intOrNull(record.char_end),
    startMs,
    endMs,
    timed,
    wordIndex: null,
    entryId,
    definitions,
  };
}

function buildSentenceBase(
  rawSentence: Sentence & Record<string, unknown>,
  sentenceIndex: number,
  chapterId: number,
  dictionary: DictionaryIndex,
  language: LanguageCode = 'zh',
): SentenceView {
  const record = rawSentence as unknown as Record<string, unknown>;
  const rawTokens = (Array.isArray(rawSentence.tokens) ? rawSentence.tokens : []) as Array<
    Token & Record<string, unknown>
  >;
  const sentenceStartMs =
    intOrNull(record.audioStartMs) ?? intOrNull(record.audio_start_ms) ?? 0;
  const maxTokenEndMs = rawTokens.reduce((max, token) => {
    const t = token as unknown as Record<string, unknown>;
    const end = intOrNull(t.endMs) ?? intOrNull(t.end_ms) ?? 0;
    return Math.max(max, end);
  }, 0);
  const explicitEnd = intOrNull(record.audioEndMs) ?? intOrNull(record.audio_end_ms);
  const sentenceEndMs = explicitEnd !== null ? explicitEnd : sentenceStartMs + maxTokenEndMs;

  const zhText = rawString(record, 'zhText', 'zh_text');
  const pinyin = typeof record.pinyin === 'string' ? record.pinyin : '';
  const enText = rawString(record, 'enText', 'en_text');
  const speaker = typeof record.speaker === 'string' && record.speaker !== '' ? record.speaker : 'narrator';

  const pauseSegments = sentencePauseSegments(
    zhText,
    rawTokens,
    sentenceStartMs,
    sentenceEndMs,
    language,
  );
  const pausePoints = pauseSegments.map((segment) => segment.end_ms);

  const tokens = rawTokens.map((token, index) =>
    buildTokenView(
      token,
      rawSentence,
      rawSentence.id,
      sentenceStartMs,
      index,
      dictionary,
      language,
    ),
  );

  return {
    id: rawSentence.id,
    chapterId,
    position: intOrNull(record.position) ?? sentenceIndex,
    sentenceIndex,
    speaker,
    zhText,
    pinyin,
    enText,
    tokens,
    segments: [],
    hasTokens: tokens.length > 0,
    startMs: sentenceStartMs,
    endMs: sentenceEndMs,
    pausePoints,
    pauseSegments,
  };
}

export function buildChapterData(
  chapter: Chapter,
  chapterIndex: number,
  dictionary: DictionaryIndex,
  language: LanguageCode = 'zh',
): ChapterSection {
  const chapterRecord = chapter as unknown as Record<string, unknown>;
  const rawSentences = (Array.isArray(chapter.sentences) ? chapter.sentences : []) as Array<
    Sentence & Record<string, unknown>
  >;
  const rawSentenceViews = rawSentences.map((sentence, index) =>
    buildSentenceBase(sentence, index, chapter.id, dictionary, language),
  );

  const timelineRaw = rawSentenceViews.flatMap((sentenceView) =>
    sentenceView.tokens
      .filter(
        (token): token is TokenView & { startMs: number; endMs: number } =>
          token.timed && token.startMs !== null && token.endMs !== null,
      )
      .map((token) => ({
        sentenceId: sentenceView.id,
        tokenKey: token.key,
        sentenceIndex: sentenceView.sentenceIndex,
        tokenPosition: token.position,
        startMs: token.startMs,
        endMs: token.endMs,
        surface: token.surface,
      })),
  );

  timelineRaw.sort(
    (a, b) =>
      a.startMs - b.startMs ||
      a.sentenceIndex - b.sentenceIndex ||
      a.tokenPosition - b.tokenPosition,
  );

  const wordTimeline: WordTimelineEntry[] = timelineRaw.map((word, index) => ({
    ...word,
    wordIndex: index + 1,
  }));

  const wordIndexByToken = new Map<string, number>();
  for (const word of wordTimeline) wordIndexByToken.set(word.tokenKey, word.wordIndex);

  const sentences: SentenceView[] = rawSentenceViews.map((sentenceView) => {
    const tokens = sentenceView.tokens.map((token) => ({
      ...token,
      wordIndex: wordIndexByToken.get(token.key) ?? null,
    }));
    const segments = buildSegments<TokenView>(sentenceView.zhText, tokens);
    return {
      ...sentenceView,
      tokens,
      segments,
      hasTokens: tokens.length > 0,
    };
  });

  const audioKeyRaw =
    typeof chapterRecord.audioKey === 'string'
      ? chapterRecord.audioKey
      : typeof chapterRecord.audio_key === 'string'
        ? (chapterRecord.audio_key as string)
        : typeof chapterRecord.audioUrl === 'string'
          ? (chapterRecord.audioUrl as string)
          : typeof chapterRecord.audio_url === 'string'
            ? (chapterRecord.audio_url as string)
            : null;
  const audioKey = audioKeyRaw && audioKeyRaw.trim() !== '' ? audioKeyRaw.trim() : null;

  const chapterDuration = intOrNull(chapterRecord.audioDurationMs) ?? intOrNull(chapterRecord.audio_duration_ms);
  const durationMs =
    chapterDuration !== null && chapterDuration > 0
      ? chapterDuration
      : sentences.reduce((max, sentence) => Math.max(max, sentence.endMs || 0), 0);

  return {
    id: chapter.id,
    chapter,
    index: chapterIndex,
    sentences,
    audioKey,
    hasAudio: audioKey !== null,
    durationMs,
    wordTimeline,
  };
}

export function buildChapterSections(
  chapters: Chapter[],
  dictionary: DictionaryIndex,
  language: LanguageCode = 'zh',
): ChapterSection[] {
  return chapters.map((chapter, index) =>
    buildChapterData(chapter, index, dictionary, language),
  );
}

export function chapterTitle(chapter: Chapter | null | undefined, index: number): string {
  const titleZh = chapter?.titleZh;
  if (typeof titleZh === 'string' && titleZh !== '') return titleZh;
  return `Chapter ${index + 1}`;
}

export function chapterLabel(chapter: Chapter, index: number): string {
  if (typeof chapter.titleEn === 'string' && chapter.titleEn !== '') return chapter.titleEn;
  if (typeof chapter.titleZh === 'string' && chapter.titleZh !== '') return chapter.titleZh;
  return `Chapter ${index + 1}`;
}

/** Mirrors the reference hook's `indexForTime/1` (returns 0 when timeline non-empty). */
export function indexForTime(timeline: WordTimelineEntry[], ms: number): number {
  if (timeline.length === 0) return -1;
  let lo = 0;
  let hi = timeline.length - 1;
  let idx = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (timeline[mid].startMs <= ms) {
      idx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return idx;
}

/** Mirrors `currentSentenceIndex/1` in the reader audio hook. */
export function currentSentenceIndexForTime(sentences: SentenceView[], ms: number): number {
  if (sentences.length === 0) return -1;
  let lo = 0;
  let hi = sentences.length - 1;
  let idx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (sentences[mid].startMs <= ms) {
      idx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return idx;
}

/** Mirrors `word_progress_style/2` in ReaderComponents (returns the CSS width value). */
export function wordProgressWidth(current: number, total: number): string {
  if (total <= 0 || current <= 0) return '0%';
  const percent = Math.min(Math.max((current / total) * 100, 0), 100);
  const rounded = Math.round(percent * 10) / 10;
  return `${rounded.toFixed(1)}%`;
}

export interface PausePoint {
  id: string;
  startMs: number;
  endMs: number;
}

/** Mirrors `refreshPausePoints/0` in the reader audio hook. */
export function buildPausePoints(sentences: SentenceView[]): PausePoint[] {
  const points: PausePoint[] = [];
  for (const sentence of sentences) {
    const start = sentence.startMs;
    const segments = sentence.pauseSegments
      .map((segment) => ({ startMs: segment.start_ms, endMs: segment.end_ms }))
      .filter(
        (segment) =>
          Number.isFinite(segment.startMs) &&
          Number.isFinite(segment.endMs) &&
          segment.endMs > segment.startMs &&
          segment.endMs > start,
      );
    if (segments.length > 0) {
      for (const segment of segments) {
        points.push({
          id: `${sentence.id}:${segment.endMs}`,
          startMs: segment.startMs,
          endMs: segment.endMs,
        });
      }
      continue;
    }
    for (const endMs of sentence.pausePoints) {
      if (Number.isFinite(endMs) && endMs > start) {
        points.push({
          id: `${sentence.id}:${endMs}`,
          startMs: start,
          endMs,
        });
      }
    }
    if (sentence.pausePoints.length === 0 && sentence.endMs > start) {
      points.push({ id: `${sentence.id}:${sentence.endMs}`, startMs: start, endMs: sentence.endMs });
    }
  }
  points.sort((a, b) => a.endMs - b.endMs || a.startMs - b.startMs);
  return points;
}

export function isSteppableSection(section: ChapterSection | undefined | null): boolean {
  return !!section && section.hasAudio && section.wordTimeline.length > 0;
}

export function storyPageTitle(story: Story, language: LanguageCode = 'zh'): string {
  const base = [story.titleEn, story.titleZh]
    .filter((part) => typeof part === 'string' && part !== '')
    .join(' · ');
  return `${base === '' ? 'Reader' : base} · ${levelLabel(language, story.hskLevel)}`;
}
