import { describe, expect, it } from 'vitest';
import {
  nextGroupIndex,
  previousGroupIndex,
  type QueueEntry,
} from './engine';

function entry(id: string, groupKey?: string): QueueEntry {
  return { id, url: `https://example.test/${id}.mp3`, groupKey };
}

describe('queue group navigation', () => {
  const grouped = [
    entry('s1-zh', 's1'),
    entry('s1-en', 's1'),
    entry('s1-replay', 's1'),
    entry('s2-zh', 's2'),
    entry('s2-en', 's2'),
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
});
