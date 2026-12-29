import { describe, expect, it } from 'vitest';
import {
  nextGroupIndex,
  nextStoryIndex,
  previousGroupIndex,
  previousStoryIndex,
  type QueueEntry,
} from './engine';

function entry(id: string, groupKey?: string, storyKey?: string): QueueEntry {
  return { id, url: `https://example.test/${id}.mp3`, groupKey, storyKey };
}

describe('queue group navigation', () => {
  const grouped = [
    entry('s1-zh', 's1', 'story1'),
    entry('s1-en', 's1', 'story1'),
    entry('s1-replay', 's1', 'story1'),
    entry('s2-zh', 's2', 'story1'),
    entry('s2-en', 's2', 'story1'),
  ];

  it('skips every clip of the current sentence group on next', () => {
    expect(nextGroupIndex(grouped, 0)).toBe(3);
    expect(nextGroupIndex(grouped, 1)).toBe(3);
    expect(nextGroupIndex(grouped, 2)).toBe(3);
    expect(nextGroupIndex(grouped, 3)).toBeNull();
    expect(nextGroupIndex(grouped, 4)).toBeNull();
  });

  it('jumps to the start of the previous sentence group on previous', () => {
    expect(previousGroupIndex(grouped, 4)).toBe(0);
    expect(previousGroupIndex(grouped, 3)).toBe(0);
    expect(previousGroupIndex(grouped, 2)).toBeNull();
    expect(previousGroupIndex(grouped, 0)).toBeNull();
  });

  it('falls back to adjacent entries when no group key is present', () => {
    const ungrouped = [entry('a'), entry('b'), entry('c')];
    expect(nextGroupIndex(ungrouped, 0)).toBe(1);
    expect(nextGroupIndex(ungrouped, 2)).toBeNull();
    expect(previousGroupIndex(ungrouped, 2)).toBe(1);
    expect(previousGroupIndex(ungrouped, 0)).toBeNull();
  });

  const stories = [
    entry('a1-zh', 'a1', 'storyA'),
    entry('a1-en', 'a1', 'storyA'),
    entry('a2-zh', 'a2', 'storyA'),
    entry('b1-zh', 'b1', 'storyB'),
    entry('b1-en', 'b1', 'storyB'),
    entry('c1-zh', 'c1', 'storyC'),
  ];

  it('skips whole stories for car transport next/previous', () => {
    expect(nextStoryIndex(stories, 0)).toBe(3);
    expect(nextStoryIndex(stories, 1)).toBe(3);
    expect(nextStoryIndex(stories, 2)).toBe(3);
    expect(nextStoryIndex(stories, 3)).toBe(5);
    expect(nextStoryIndex(stories, 4)).toBe(5);
    expect(nextStoryIndex(stories, 5)).toBeNull();

    expect(previousStoryIndex(stories, 5)).toBe(3);
    expect(previousStoryIndex(stories, 4)).toBe(0);
    expect(previousStoryIndex(stories, 3)).toBe(0);
    expect(previousStoryIndex(stories, 2)).toBeNull();
    expect(previousStoryIndex(stories, 0)).toBeNull();
  });

  it('falls back to sentence groups when entries have no story key', () => {
    const noStoryKeys = grouped.map(({ id, url, groupKey }) => ({ id, url, groupKey }));
    expect(nextStoryIndex(noStoryKeys, 0)).toBe(3);
    expect(previousStoryIndex(noStoryKeys, 4)).toBe(0);
  });
});
