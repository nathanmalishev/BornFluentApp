/**
 * Car Mode URL state parsing/building.
 *
 * Mirrors the reference `/car-mode` query params plus independent English-mode
 * pause values (`english_pause`, `english_custom`):
 * step, stories, shadow, shadow_mode, pause, custom, repeat_sentence,
 * repeat_pause, repeat_custom, repeat_story, repeat_count, speed, plus the
 * play-step keys story, story_id, story_play, chapter, sentence, t, playing,
 * finished. `english` is accepted as an alias for `shadow` on read.
 */
import type { UserSettings } from '../../lib/settings';
import {
  parsePauseSeconds,
  parseSpeed,
  pausePreset,
} from '../../lib/readerHelpers';
import {
  DEFAULT_REPEAT_STORY_COUNT,
  MAX_REPEAT_STORY_COUNT,
  MIN_REPEAT_STORY_COUNT,
} from './queue';

export type CarStep = 'select' | 'options' | 'play';

export interface CarOptionsState {
  /** English mode (reference `shadow_enabled`). */
  shadowEnabled: boolean;
  shadowMode: boolean;
  /** Pause after the Chinese sentence before English playback (English mode). */
  englishPauseSeconds: number;
  englishPauseCustom: boolean;
  /** Pause after each sentence in Shadow mode. */
  shadowPauseSeconds: number;
  shadowPauseCustom: boolean;
  repeatSentence: boolean;
  repeatPauseSeconds: number;
  repeatPauseCustom: boolean;
  repeatStory: boolean;
  repeatStoryCount: number;
  playbackSpeed: number;
}

export interface CarPlayUrlState {
  storyIndex: number;
  storyId: number | null;
  storyPlay: number;
  chapterIndex: number;
  sentenceIndex: number;
  /** Clip-relative seek in ms, or null when `t` was absent from the URL. */
  seekMs: number | null;
  playing: boolean;
  finished: boolean;
}

export interface CarUrlSnapshot extends CarOptionsState {
  step: CarStep;
  selectedStoryIds: number[];
  play: CarPlayUrlState;
}

export interface ParsedCarUrl extends CarUrlSnapshot {}

/** Elixir `to_string/1` style float (5 -> "5.0", 0.251 -> "0.251"). */
export function elixirShortFloat(value: number): string {
  if (!Number.isFinite(value)) return '0.0';
  return Number.isInteger(value) ? `${value}.0` : String(value);
}

function parseBoolParam(value: string | null, fallback: boolean): boolean {
  if (value === '1' || value === 'true') return true;
  if (value === '0' || value === 'false') return false;
  return fallback;
}

function parsePositiveInt(value: unknown, fallback: number): number {
  const n = parseIntegerStrict(value);
  return n != null && n >= 1 ? n : fallback;
}

function parseNonNegInt(value: unknown, fallback: number): number {
  const n = parseIntegerStrict(value);
  return n != null && n >= 0 ? n : fallback;
}

export function parseIntegerStrict(value: unknown): number | null {
  if (typeof value === 'number') return Number.isInteger(value) ? value : null;
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!/^[+-]?\d+$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return Number.isSafeInteger(n) ? n : null;
}

export function parseStoryIdsParam(value: string | null): number[] {
  if (typeof value !== 'string') return [];
  const out: number[] = [];
  const seen = new Set<number>();
  for (const part of value.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const id = parseIntegerStrict(trimmed);
    if (id == null || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

export function parseStepParam(value: string | null): CarStep {
  if (value === 'options' || value === 'play' || value === 'select') return value;
  return 'select';
}

/** Car Mode defaults mirror mount/1 assigns (guest uses DEFAULT_SETTINGS). */
export function defaultsFromSettings(settings: UserSettings): CarOptionsState {
  const shadowPauseSeconds = parsePauseSeconds(settings.shadowPauseSeconds) ?? 3;
  const repeatPauseSeconds = parsePauseSeconds(settings.repeatPauseSeconds) ?? 3;
  const playbackSpeed = parseSpeed(settings.playbackSpeed) ?? 1;
  return {
    shadowEnabled: !!settings.shadowReading,
    shadowMode: false,
    englishPauseSeconds: shadowPauseSeconds,
    englishPauseCustom: !pausePreset(shadowPauseSeconds),
    shadowPauseSeconds,
    shadowPauseCustom: !pausePreset(shadowPauseSeconds),
    repeatSentence: false,
    repeatPauseSeconds,
    repeatPauseCustom: !pausePreset(repeatPauseSeconds),
    repeatStory: false,
    repeatStoryCount: DEFAULT_REPEAT_STORY_COUNT,
    playbackSpeed,
  };
}

export function parseCarUrl(
  searchParams: URLSearchParams,
  defaults: CarOptionsState,
): ParsedCarUrl {
  const get = (key: string) => {
    const value = searchParams.get(key);
    return value == null ? null : value;
  };
  const has = (key: string) => searchParams.has(key);

  const step = parseStepParam(get('step'));
  const selectedStoryIds = has('stories') ? parseStoryIdsParam(get('stories')) : [];

  const englishRaw = get('english');
  let shadowEnabled = defaults.shadowEnabled;
  if (englishRaw === '1' || englishRaw === 'true') shadowEnabled = true;
  else if (englishRaw === '0' || englishRaw === 'false') shadowEnabled = false;
  else shadowEnabled = parseBoolParam(get('shadow'), defaults.shadowEnabled);

  const shadowMode = parseBoolParam(get('shadow_mode'), defaults.shadowMode);

  const englishPause = parsePauseSeconds(get('english_pause')) ?? defaults.englishPauseSeconds;
  let englishPauseCustom: boolean;
  if (has('english_custom')) {
    englishPauseCustom = parseBoolParam(get('english_custom'), defaults.englishPauseCustom);
  } else if (has('english_pause')) {
    englishPauseCustom = !pausePreset(englishPause);
  } else {
    englishPauseCustom = defaults.englishPauseCustom;
  }

  const pause = parsePauseSeconds(get('pause')) ?? defaults.shadowPauseSeconds;
  let shadowPauseCustom: boolean;
  if (has('custom')) {
    shadowPauseCustom = parseBoolParam(get('custom'), defaults.shadowPauseCustom);
  } else if (has('pause')) {
    shadowPauseCustom = !pausePreset(pause);
  } else {
    shadowPauseCustom = defaults.shadowPauseCustom;
  }

  const repeatSentence = parseBoolParam(get('repeat_sentence'), defaults.repeatSentence);
  const repeatPause = parsePauseSeconds(get('repeat_pause')) ?? defaults.repeatPauseSeconds;
  let repeatPauseCustom: boolean;
  if (has('repeat_custom')) {
    repeatPauseCustom = parseBoolParam(get('repeat_custom'), defaults.repeatPauseCustom);
  } else if (has('repeat_pause')) {
    repeatPauseCustom = !pausePreset(repeatPause);
  } else {
    repeatPauseCustom = defaults.repeatPauseCustom;
  }

  const repeatStory = parseBoolParam(get('repeat_story'), defaults.repeatStory);
  const repeatCountRaw = parseIntegerStrict(get('repeat_count'));
  const repeatStoryCount =
    repeatCountRaw != null &&
    repeatCountRaw >= MIN_REPEAT_STORY_COUNT &&
    repeatCountRaw <= MAX_REPEAT_STORY_COUNT
      ? repeatCountRaw
      : defaults.repeatStoryCount;

  const speed = parseSpeed(get('speed')) ?? defaults.playbackSpeed;

  const finished = get('finished') === '1';
  const storyIndex = parseNonNegInt(get('story'), 0);
  const storyIdParsed = parseIntegerStrict(get('story_id'));
  const storyPlay = parsePositiveInt(get('story_play'), 1);
  const chapterIndex = parseNonNegInt(get('chapter'), 0);
  const sentenceIndex = parseNonNegInt(get('sentence'), 0);
  const seekMs = has('t') ? parseNonNegInt(get('t'), 0) : null;
  const playing = parseBoolParam(get('playing'), true);

  const resolvedStep: CarStep =
    step === 'play' && selectedStoryIds.length === 0 ? 'select' : step;

  return {
    step: resolvedStep,
    selectedStoryIds,
    shadowEnabled,
    shadowMode,
    englishPauseSeconds: englishPause,
    englishPauseCustom,
    shadowPauseSeconds: pause,
    shadowPauseCustom,
    repeatSentence,
    repeatPauseSeconds: repeatPause,
    repeatPauseCustom,
    repeatStory,
    repeatStoryCount,
    playbackSpeed: speed,
    play: {
      storyIndex,
      storyId: storyIdParsed,
      storyPlay,
      chapterIndex,
      sentenceIndex,
      seekMs,
      playing,
      finished,
    },
  };
}

function boolParam(value: boolean): string {
  return value ? '1' : '0';
}

export function buildCarParams(snapshot: CarUrlSnapshot): URLSearchParams {
  const params = new URLSearchParams();
  params.set('step', snapshot.step);
  params.set('stories', snapshot.selectedStoryIds.join(','));
  params.set('shadow', boolParam(snapshot.shadowEnabled));
  params.set('shadow_mode', boolParam(snapshot.shadowMode));
  params.set('english_pause', elixirShortFloat(snapshot.englishPauseSeconds));
  params.set('english_custom', boolParam(snapshot.englishPauseCustom));
  params.set('pause', elixirShortFloat(snapshot.shadowPauseSeconds));
  params.set('custom', boolParam(snapshot.shadowPauseCustom));
  params.set('repeat_sentence', boolParam(snapshot.repeatSentence));
  params.set('repeat_pause', elixirShortFloat(snapshot.repeatPauseSeconds));
  params.set('repeat_custom', boolParam(snapshot.repeatPauseCustom));
  params.set('repeat_story', boolParam(snapshot.repeatStory));
  params.set('repeat_count', String(snapshot.repeatStoryCount));
  params.set('speed', elixirShortFloat(snapshot.playbackSpeed));

  if (snapshot.step === 'play') {
    const play = snapshot.play;
    if (play.finished) {
      params.set('story', String(Math.max(snapshot.selectedStoryIds.length - 1, 0)));
      params.set('story_play', '1');
      params.set('chapter', '0');
      params.set('sentence', '0');
      params.set('t', '0');
      params.set('playing', '0');
      params.set('finished', '1');
    } else {
      params.set('story', String(play.storyIndex));
      if (play.storyId != null) params.set('story_id', String(play.storyId));
      params.set('story_play', String(play.storyPlay));
      params.set('chapter', String(play.chapterIndex));
      params.set('sentence', String(play.sentenceIndex));
      params.set('t', String(Math.max(0, Math.round(play.seekMs ?? 0))));
      params.set('playing', boolParam(play.playing));
      params.set('finished', '0');
    }
  }
  return params;
}

export function carPath(params: URLSearchParams): string {
  const query = params.toString();
  return query ? `/car-mode/stories?${query}` : '/car-mode/stories';
}
