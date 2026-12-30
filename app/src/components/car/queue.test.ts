import { describe, expect, it } from 'vitest';
import { testStories } from '../../test/fixtures';
import type { Story } from '../../lib/types';
import {
  buildCarQueue,
  playableStoryChapters,
  sentenceTiming,
  type CarQueueOptions,
} from './queue';

function cloneStory(story: Story, mutate?: (copy: Story) => void): Story {
  const copy: Story = JSON.parse(JSON.stringify(story));
  mutate?.(copy);
  return copy;
}

const baseOptions: CarQueueOptions = {
  shadowEnabled: false,
  shadowMode: false,
  englishPauseSeconds: 3,
  shadowPauseSeconds: 3,
  repeatSentence: false,
  repeatPauseSeconds: 4,
  repeatStory: false,
  repeatStoryCount: 2,
};

describe('car queue builder', () => {
  it('builds one Chinese entry per sentence across chapters with metadata', () => {
    const story = testStories[0];
    const drafts = buildCarQueue([story], baseOptions);

    expect(drafts).toHaveLength(3);
    const [first, second, third] = drafts;

    expect(first.id).toBeDefined();
    expect(first.mediaKey).toBe(story.chapters[0].sentences[0].audioKey);
    expect(first.startMs).toBeUndefined();
    expect(first.endMs).toBeUndefined();
    expect(first.gapAfterMs).toBeUndefined();
    expect(first.meta).toMatchObject({
      title: 'My First Day',
      artist: '1/1 · Chapter One · 1/2',
      album: 'BornFluent',
      artworkUrl: '/covers/authored-hsk1-01.svg',
      storyId: 1,
      storyIndex: 0,
      storyCount: 1,
      storyPlay: 1,
      storyPlayTotal: 1,
      chapterId: 101,
      chapterIndex: 0,
      chapterCount: 2,
      sentenceId: 101001,
      sentenceIndex: 0,
      sentenceCount: 2,
      kind: 'zh',
      repeatIndex: 0,
      mediaKey: story.chapters[0].sentences[0].audioKey,
    });

    expect(second.meta).toMatchObject({
      sentenceId: 101002,
      sentenceIndex: 1,
      sentenceCount: 2,
      chapterIndex: 0,
    });
    expect(third.meta).toMatchObject({
      chapterId: 102,
      chapterIndex: 1,
      chapterCount: 2,
      sentenceId: 102001,
      sentenceIndex: 0,
      sentenceCount: 1,
      artist: '1/1 · Chapter Two · 2/2',
    });

    // IDs are unique across the queue.
    expect(new Set(drafts.map((d) => d.id)).size).toBe(drafts.length);
  });

  it('tags all clips of a sentence with the same navigation group key', () => {
    const story = testStories[0];
    const drafts = buildCarQueue([story], {
      ...baseOptions,
      shadowEnabled: true,
      repeatSentence: true,
    });

    // Sentence 1: zh, en, zh replay, zh repeat — all share one group key.
    const sentenceOne = drafts.slice(0, 4);
    expect(new Set(sentenceOne.map((d) => d.groupKey)).size).toBe(1);
    expect(sentenceOne[0].groupKey).toBeTruthy();
    // Next sentence gets a different group key.
    const sentenceTwo = drafts.slice(4, 8);
    expect(new Set(sentenceTwo.map((d) => d.groupKey)).size).toBe(1);
    expect(sentenceTwo[0].groupKey).not.toBe(sentenceOne[0].groupKey);

    // Repeated plays of the same sentence are distinct sentence groups, but
    // stay in the same story group so car next/back skips the whole story.
    const repeated = buildCarQueue([story], {
      ...baseOptions,
      repeatStory: true,
      repeatStoryCount: 2,
    });
    expect(repeated[0].groupKey).not.toBe(repeated[3].groupKey);
    expect(repeated[0].storyKey).toBeTruthy();
    expect(new Set(repeated.map((d) => d.storyKey)).size).toBe(1);

    // A second story gets its own story key.
    const twoStories = buildCarQueue([testStories[0], testStories[1]], baseOptions);
    expect(twoStories[0].storyKey).not.toBe(twoStories[3].storyKey);
  });

  it('puts current story progress first in media metadata', () => {
    const drafts = buildCarQueue([testStories[0], testStories[1], testStories[2]], baseOptions);

    const story1 = drafts.find((d) => d.meta.storyIndex === 0)!;
    const story2 = drafts.find((d) => d.meta.storyIndex === 1)!;
    const story3 = drafts.find((d) => d.meta.storyIndex === 2)!;

    expect(story1.meta.storyCount).toBe(3);
    expect(story1.meta.artist).toBe('1/3 · Chapter One · 1/2');
    expect(story2.meta.artist).toBe('2/3 · Chapter One · 1/1');
    expect(story3.meta.artist).toBe('3/3 · Chapter One · 1/1');
  });

  it('falls back to a chapter audio slice when a sentence has no standalone clip', () => {
    const story = cloneStory(testStories[0], (copy) => {
      copy.chapters[0].sentences[0].audioKey = null;
    });
    const drafts = buildCarQueue([story], baseOptions);
    const sentence = story.chapters[0].sentences[0];
    const chapter = story.chapters[0];

    expect(drafts[0].mediaKey).toBe(chapter.audioKey);
    expect(drafts[0].startMs).toBe(sentence.audioStartMs);
    expect(drafts[0].endMs).toBe(sentence.audioEndMs);
    // The next sentence still uses its standalone clip.
    expect(drafts[1].mediaKey).toBe(story.chapters[0].sentences[1].audioKey);
    expect(drafts[1].startMs).toBeUndefined();
    expect(drafts[1].endMs).toBeUndefined();
  });

  it('skips sentences/chapters without any playable Chinese audio', () => {
    const story = cloneStory(testStories[0], (copy) => {
      for (const chapter of copy.chapters) {
        chapter.audioKey = null;
        for (const sentence of chapter.sentences) sentence.audioKey = null;
      }
    });
    expect(playableStoryChapters(story)).toHaveLength(0);
    expect(buildCarQueue([story], baseOptions)).toHaveLength(0);
  });

  it('English mode pauses after Chinese before the English clip, then replays Chinese', () => {
    const story = testStories[0];
    const drafts = buildCarQueue([story], {
      ...baseOptions,
      shadowEnabled: true,
      englishPauseSeconds: 5,
      shadowPauseSeconds: 8,
    });

    // 3 sentences, each: zh(+gap), en, zh replay.
    expect(drafts).toHaveLength(9);
    const firstSentence = drafts.slice(0, 3);
    const sentence = story.chapters[0].sentences[0];

    expect(firstSentence.map((d) => d.meta.kind)).toEqual(['zh', 'en', 'zh']);
    expect(firstSentence[0].mediaKey).toBe(sentence.audioKey);
    expect(firstSentence[0].gapAfterMs).toBe(5000);
    expect(firstSentence[1].mediaKey).toBe(sentence.englishAudioKey);
    expect(firstSentence[1].gapAfterMs).toBeUndefined();
    expect(firstSentence[2].meta.repeatIndex).toBe(1);
    expect(firstSentence[2].gapAfterMs).toBeUndefined();
    expect(new Set(firstSentence.map((d) => d.id)).size).toBe(3);
  });

  it('English mode skips the English entry when no English clip exists', () => {
    const story = cloneStory(testStories[1], (copy) => {
      copy.chapters[0].sentences[0].englishAudioKey = null;
    });
    const drafts = buildCarQueue([story], {
      ...baseOptions,
      shadowEnabled: true,
    });
    // Sentence 1: zh(+gap), zh replay (no EN). Sentence 2: zh(+gap), en, zh.
    expect(drafts).toHaveLength(5);
    expect(drafts.slice(0, 2).map((d) => d.meta.kind)).toEqual(['zh', 'zh']);
    expect(drafts[0].gapAfterMs).toBe(3000);
    expect(drafts[1].gapAfterMs).toBeUndefined();
    expect(drafts.slice(2).map((d) => d.meta.kind)).toEqual(['zh', 'en', 'zh']);
    expect(drafts[2].gapAfterMs).toBe(3000);
  });

  it('Shadow mode adds a shadow pause after each sentence', () => {
    const drafts = buildCarQueue([testStories[1]], {
      ...baseOptions,
      shadowMode: true,
      shadowPauseSeconds: 8,
    });
    expect(drafts).toHaveLength(2);
    expect(drafts[0].gapAfterMs).toBe(8000);
    expect(drafts[1].gapAfterMs).toBe(8000);
  });

  it('Repeat sentence appends a replay with the repeat pause', () => {
    const drafts = buildCarQueue([testStories[1]], {
      ...baseOptions,
      repeatSentence: true,
      repeatPauseSeconds: 6.5,
    });
    expect(drafts).toHaveLength(4);
    expect(drafts[0].meta.kind).toBe('zh');
    expect(drafts[0].gapAfterMs).toBeUndefined();
    expect(drafts[1].meta.repeatIndex).toBe(1);
    expect(drafts[1].mediaKey).toBe(drafts[0].mediaKey);
    expect(drafts[1].gapAfterMs).toBe(6500);
    // Repeat pause wins over shadow pause after the repeated sentence.
    const shadowDrafts = buildCarQueue([testStories[1]], {
      ...baseOptions,
      repeatSentence: true,
      repeatPauseSeconds: 6.5,
      shadowMode: true,
      shadowPauseSeconds: 5,
    });
    expect(shadowDrafts[0].gapAfterMs).toBeUndefined();
    expect(shadowDrafts[1].gapAfterMs).toBe(6500);
  });

  it('English mode + Shadow mode pauses before English and after the Chinese replay', () => {
    const drafts = buildCarQueue([testStories[1]], {
      ...baseOptions,
      shadowEnabled: true,
      shadowMode: true,
      englishPauseSeconds: 2,
      shadowPauseSeconds: 5,
    });
    // 2 sentences * (zh, en, zh replay) = 6 entries.
    expect(drafts).toHaveLength(6);
    const first = drafts.slice(0, 3);
    expect(first.map((d) => d.meta.kind)).toEqual(['zh', 'en', 'zh']);
    // English pause and shadow pause are independent values.
    expect(first[0].gapAfterMs).toBe(2000);
    expect(first[1].gapAfterMs).toBeUndefined();
    expect(first[2].gapAfterMs).toBe(5000);
  });

  it('English mode + Repeat sentence without Shadow mode repeats immediately after the replay', () => {
    const drafts = buildCarQueue([testStories[1]], {
      ...baseOptions,
      shadowEnabled: true,
      shadowMode: false,
      englishPauseSeconds: 2,
      repeatSentence: true,
      repeatPauseSeconds: 7,
    });
    const first = drafts.slice(0, 4);
    expect(first.map((d) => d.meta.kind)).toEqual(['zh', 'en', 'zh', 'zh']);
    expect(first.map((d) => d.meta.repeatIndex)).toEqual([0, 0, 1, 2]);
    expect(first[0].gapAfterMs).toBe(2000);
    expect(first[1].gapAfterMs).toBeUndefined();
    expect(first[2].gapAfterMs).toBeUndefined();
    expect(first[3].gapAfterMs).toBe(7000);
  });

  it('English mode + Shadow mode + Repeat sentence sequences all entries', () => {
    const drafts = buildCarQueue([testStories[1]], {
      ...baseOptions,
      shadowEnabled: true,
      shadowMode: true,
      englishPauseSeconds: 2,
      shadowPauseSeconds: 5,
      repeatSentence: true,
      repeatPauseSeconds: 7,
    });
    // 2 sentences * (zh, en, zh replay, zh repeat) = 8 entries.
    expect(drafts).toHaveLength(8);
    const first = drafts.slice(0, 4);
    expect(first.map((d) => d.meta.kind)).toEqual(['zh', 'en', 'zh', 'zh']);
    expect(first.map((d) => d.meta.repeatIndex)).toEqual([0, 0, 1, 2]);
    expect(first[0].gapAfterMs).toBe(2000);
    expect(first[1].gapAfterMs).toBeUndefined();
    expect(first[2].gapAfterMs).toBe(5000);
    expect(first[3].gapAfterMs).toBe(7000);
    expect(new Set(first.map((d) => d.id)).size).toBe(4);
  });

  it('Repeat story repeats the story entries and records storyPlay', () => {
    const story = testStories[0];
    const drafts = buildCarQueue([story], {
      ...baseOptions,
      repeatStory: true,
      repeatStoryCount: 3,
    });
    expect(drafts).toHaveLength(9);
    expect(drafts.map((d) => d.meta.storyPlay)).toEqual([1, 1, 1, 2, 2, 2, 3, 3, 3]);
    expect(drafts.every((d) => d.meta.storyPlayTotal === 3)).toBe(true);
    expect(new Set(drafts.map((d) => d.id)).size).toBe(9);

    // Invalid/low counts clamp to the 2..50 range; disabled repeat story = 1 play.
    expect(
      buildCarQueue([testStories[1]], {
        ...baseOptions,
        repeatStory: true,
        repeatStoryCount: 1,
      }).map((d) => d.meta.storyPlay),
    ).toEqual([1, 1, 2, 2]);
    const clampedHigh = buildCarQueue([testStories[1]], {
      ...baseOptions,
      repeatStory: true,
      repeatStoryCount: 99,
    });
    expect(clampedHigh).toHaveLength(2 * 50);
    expect(Math.max(...clampedHigh.map((d) => d.meta.storyPlay))).toBe(50);
    expect(
      buildCarQueue([testStories[1]], {
        ...baseOptions,
        repeatStory: false,
        repeatStoryCount: 5,
      }).map((d) => d.meta.storyPlay),
    ).toEqual([1, 1]);
  });

  it('keeps selected story order and repeats each story before moving on', () => {
    const [story1, story2, story3] = testStories;
    const drafts = buildCarQueue([story1, story3, story2], {
      ...baseOptions,
      repeatStory: true,
      repeatStoryCount: 2,
    });
    const pairs = drafts
      .filter((d) => d.meta.kind === 'zh')
      .map((d) => `${d.meta.storyIndex}:${d.meta.storyId}:${d.meta.storyPlay}`);
    // story1 has 3 sentences, story3 has 2, story2 has 2.
    expect(pairs).toEqual([
      '0:1:1', '0:1:1', '0:1:1',
      '0:1:2', '0:1:2', '0:1:2',
      '1:3:1', '1:3:1',
      '1:3:2', '1:3:2',
      '2:2:1', '2:2:1',
      '2:2:2', '2:2:2',
    ]);
  });

  it('computes sentence timing and pause points from tokens', () => {
    const sentence = testStories[0].chapters[0].sentences[0];
    const timing = sentenceTiming(sentence);
    expect(timing.startMs).toBe(sentence.audioStartMs);
    expect(timing.endMs).toBe(sentence.audioEndMs);
    expect(timing.pausePoints.length).toBeGreaterThan(0);
    expect(timing.boundaryMs).toBe(timing.pausePoints[timing.pausePoints.length - 1]);
  });
});
