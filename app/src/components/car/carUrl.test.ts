import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../lib/settings';
import {
  buildCarParams,
  defaultsFromSettings,
  elixirShortFloat,
  parseCarUrl,
  parseStoryIdsParam,
} from './carUrl';

describe('car URL state', () => {
  it('derives defaults from settings (guest defaults when not signed in)', () => {
    const defaults = defaultsFromSettings({
      ...DEFAULT_SETTINGS,
      shadowReading: true,
      shadowPauseSeconds: 5,
      repeatPauseSeconds: 7.5,
      playbackSpeed: 0.75,
      repeatSentence: true,
    });
    expect(defaults).toEqual({
      shadowEnabled: true,
      shadowMode: false,
      englishPauseSeconds: 5,
      englishPauseCustom: false,
      shadowPauseSeconds: 5,
      shadowPauseCustom: false,
      repeatSentence: false,
      repeatPauseSeconds: 7.5,
      repeatPauseCustom: true,
      repeatStory: false,
      repeatStoryCount: 2,
      playbackSpeed: 0.75,
    });

    const guest = defaultsFromSettings(DEFAULT_SETTINGS);
    expect(guest.shadowEnabled).toBe(false);
    expect(guest.englishPauseSeconds).toBe(3);
    expect(guest.shadowPauseSeconds).toBe(3);
    expect(guest.repeatPauseSeconds).toBe(3);
    expect(guest.playbackSpeed).toBe(1);
    expect(guest.repeatStoryCount).toBe(2);
  });

  it('parses select/options params and aliases', () => {
    const defaults = defaultsFromSettings(DEFAULT_SETTINGS);
    const parsed = parseCarUrl(
      new URLSearchParams(
        'step=options&stories=2,1,2,999&english=1&shadow_mode=1&english_pause=4.5&english_custom=0&pause=7.5&custom=1&repeat_sentence=1&repeat_pause=6.5&repeat_story=1&repeat_count=3&speed=0.251',
      ),
      defaults,
    );
    expect(parsed.step).toBe('options');
    expect(parsed.selectedStoryIds).toEqual([2, 1, 999]);
    expect(parsed.shadowEnabled).toBe(true);
    expect(parsed.shadowMode).toBe(true);
    expect(parsed.englishPauseSeconds).toBe(4.5);
    expect(parsed.englishPauseCustom).toBe(false);
    expect(parsed.shadowPauseSeconds).toBe(7.5);
    expect(parsed.shadowPauseCustom).toBe(true);
    expect(parsed.repeatSentence).toBe(true);
    expect(parsed.repeatPauseSeconds).toBe(6.5);
    expect(parsed.repeatPauseCustom).toBe(true);
    expect(parsed.repeatStory).toBe(true);
    expect(parsed.repeatStoryCount).toBe(3);
    expect(parsed.playbackSpeed).toBe(0.251);
  });

  it('falls back to legacy shadow alias and keeps defaults for invalid values', () => {
    const defaults = defaultsFromSettings(DEFAULT_SETTINGS);
    const parsed = parseCarUrl(
      new URLSearchParams('step=play&stories=1&english=maybe&shadow=1&pause=99&repeat_count=0'),
      defaults,
    );
    expect(parsed.shadowEnabled).toBe(true);
    expect(parsed.shadowPauseSeconds).toBe(3);
    expect(parsed.repeatStoryCount).toBe(2);
    expect(parsed.step).toBe('play');

    const empty = parseCarUrl(new URLSearchParams('step=play'), defaults);
    expect(empty.selectedStoryIds).toEqual([]);
    expect(empty.step).toBe('select');
  });

  it('parses play position params and finished state', () => {
    const defaults = defaultsFromSettings(DEFAULT_SETTINGS);
    const parsed = parseCarUrl(
      new URLSearchParams(
        'step=play&stories=1&story=0&story_id=1&story_play=2&chapter=1&sentence=0&t=2600&playing=0&finished=0',
      ),
      defaults,
    );
    expect(parsed.play).toEqual({
      storyIndex: 0,
      storyId: 1,
      storyPlay: 2,
      chapterIndex: 1,
      sentenceIndex: 0,
      seekMs: 2600,
      playing: false,
      finished: false,
    });

    const finished = parseCarUrl(
      new URLSearchParams('step=play&stories=1,2&finished=1'),
      defaults,
    );
    expect(finished.play.finished).toBe(true);
    expect(finished.play.seekMs).toBeNull();
  });

  it('builds canonical params with reference keys and short-float precision', () => {
    const params = buildCarParams({
      step: 'play',
      selectedStoryIds: [1, 2],
      shadowEnabled: true,
      shadowMode: true,
      englishPauseSeconds: 6.5,
      englishPauseCustom: true,
      shadowPauseSeconds: 5,
      shadowPauseCustom: false,
      repeatSentence: true,
      repeatPauseSeconds: 6.5,
      repeatPauseCustom: true,
      repeatStory: true,
      repeatStoryCount: 3,
      playbackSpeed: 0.251,
      play: {
        storyIndex: 1,
        storyId: 2,
        storyPlay: 2,
        chapterIndex: 1,
        sentenceIndex: 0,
        seekMs: 2600.4,
        playing: true,
        finished: false,
      },
    });
    expect(params.get('step')).toBe('play');
    expect(params.get('stories')).toBe('1,2');
    expect(params.get('shadow')).toBe('1');
    expect(params.get('shadow_mode')).toBe('1');
    expect(params.get('english_pause')).toBe('6.5');
    expect(params.get('english_custom')).toBe('1');
    expect(params.get('pause')).toBe('5.0');
    expect(params.get('custom')).toBe('0');
    expect(params.get('repeat_sentence')).toBe('1');
    expect(params.get('repeat_pause')).toBe('6.5');
    expect(params.get('repeat_custom')).toBe('1');
    expect(params.get('repeat_story')).toBe('1');
    expect(params.get('repeat_count')).toBe('3');
    expect(params.get('speed')).toBe('0.251');
    expect(params.get('story')).toBe('1');
    expect(params.get('story_id')).toBe('2');
    expect(params.get('story_play')).toBe('2');
    expect(params.get('chapter')).toBe('1');
    expect(params.get('sentence')).toBe('0');
    expect(params.get('t')).toBe('2600');
    expect(params.get('playing')).toBe('1');
    expect(params.get('finished')).toBe('0');

    // Non-play steps omit play-only keys.
    const selectParams = buildCarParams({
      step: 'select',
      selectedStoryIds: [],
      shadowEnabled: false,
      shadowMode: false,
      englishPauseSeconds: 3,
      englishPauseCustom: false,
      shadowPauseSeconds: 3,
      shadowPauseCustom: false,
      repeatSentence: false,
      repeatPauseSeconds: 3,
      repeatPauseCustom: false,
      repeatStory: false,
      repeatStoryCount: 2,
      playbackSpeed: 1,
      play: {
        storyIndex: 0,
        storyId: 1,
        storyPlay: 1,
        chapterIndex: 0,
        sentenceIndex: 0,
        seekMs: 0,
        playing: false,
        finished: false,
      },
    });
    expect(selectParams.get('story')).toBeNull();
    expect(selectParams.get('finished')).toBeNull();

    // Finished state canonical params.
    const finishedParams = buildCarParams({
      step: 'play',
      selectedStoryIds: [1, 2],
      shadowEnabled: false,
      shadowMode: false,
      englishPauseSeconds: 3,
      englishPauseCustom: false,
      shadowPauseSeconds: 3,
      shadowPauseCustom: false,
      repeatSentence: false,
      repeatPauseSeconds: 3,
      repeatPauseCustom: false,
      repeatStory: false,
      repeatStoryCount: 2,
      playbackSpeed: 1,
      play: {
        storyIndex: 0,
        storyId: 1,
        storyPlay: 1,
        chapterIndex: 0,
        sentenceIndex: 0,
        seekMs: 0,
        playing: false,
        finished: true,
      },
    });
    expect(finishedParams.get('finished')).toBe('1');
    expect(finishedParams.get('story')).toBe('1');
    expect(finishedParams.get('story_id')).toBeNull();
    expect(finishedParams.get('playing')).toBe('0');
  });

  it('parses story ids and formats elixir floats', () => {
    expect(parseStoryIdsParam('1, 2,,abc,2,-3')).toEqual([1, 2, -3]);
    expect(parseStoryIdsParam(null)).toEqual([]);
    expect(elixirShortFloat(5)).toBe('5.0');
    expect(elixirShortFloat(0.251)).toBe('0.251');
    expect(elixirShortFloat(1.005)).toBe('1.005');
  });
});
