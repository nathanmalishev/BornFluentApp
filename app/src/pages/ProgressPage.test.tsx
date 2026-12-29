import { describe, expect, it } from 'vitest';
import { renderApp } from '../test/utils';

const byId = (id: string) => document.getElementById(id);

function localDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate(),
  ).padStart(2, '0')}`;
}

function progress(dictionaryEntryId: number, status: string, updatedAt: string) {
  return {
    dictionaryEntryId,
    status,
    dueAt: null,
    intervalDays: 0,
    easeFactor: 2.5,
    reps: 0,
    lapses: 0,
    knownStreak: 0,
    lastReviewedAt: null,
    categoryId: null,
    referenceSentenceId: null,
    updatedAt,
  };
}

describe('ProgressPage', () => {
  it('shows streak analytics, words learned, stories and activity breakdown', async () => {
    const now = new Date();
    const today = localDateKey(now);
    const yesterday = localDateKey(new Date(now.getTime() - 86_400_000));
    const stamp = now.toISOString();

    await renderApp({
      route: '/progress',
      signedIn: true,
      state: {
        wordProgress: {
          '14': progress(14, 'known', stamp),
          '13': progress(13, 'learning', stamp),
          '6': progress(6, 'needs_practice', stamp),
          '15': progress(15, 'saved', stamp),
        },
        storyProgress: {
          '1': {
            storyId: 1,
            chapterId: 101,
            sentenceId: 101001,
            percentComplete: 100,
            completedAt: stamp,
            lastReadAt: stamp,
            updatedAt: stamp,
          },
          '2': {
            storyId: 2,
            chapterId: 201,
            sentenceId: 201001,
            percentComplete: 35,
            completedAt: null,
            lastReadAt: stamp,
            updatedAt: stamp,
          },
        },
        activity: [
          {
            occurredAt: now.toISOString(),
            localDate: today,
            tzOffsetMin: -now.getTimezoneOffset(),
            type: 'word_reviewed',
            count: 2,
          },
          {
            occurredAt: new Date(now.getTime() - 86_400_000).toISOString(),
            localDate: yesterday,
            tzOffsetMin: -now.getTimezoneOffset(),
            type: 'story_read',
            durationMs: 5 * 60_000,
          },
        ],
      },
    });

    expect(byId('progress-page')).not.toBeNull();
    expect(byId('progress-back-link')?.getAttribute('href')).toBe('/');
    expect(byId('progress-streak-current')?.textContent).toBe('2');
    expect(byId('progress-streak-longest')?.textContent).toBe('2');
    expect(byId('progress-today-active')).not.toBeNull();
    expect(byId('progress-streak-last-active')?.textContent).toBe(today.slice(5));

    expect(byId('progress-words-learned')?.textContent).toBe('1');
    expect(byId('progress-words-saved')?.textContent).toBe('4');
    expect(byId('progress-words-breakdown')?.textContent).toContain('1 learning');
    expect(byId('progress-words-breakdown')?.textContent).toContain('1 needs practice');
    expect(byId('progress-stories-completed')?.textContent).toBe('1');
    expect(byId('progress-stories-in-progress')?.textContent).toContain('1 in progress');

    expect(byId('progress-week-reviews')?.textContent).toBe('2 reviews');
    expect(byId('progress-week-minutes')?.textContent).toContain('5 min');
    expect(document.querySelectorAll('#progress-week-chart [data-date]')).toHaveLength(7);
    expect(document.querySelectorAll('#progress-month-grid [data-date]')).toHaveLength(30);
    expect(document.querySelectorAll('#progress-month-grid [data-active="true"]')).toHaveLength(2);
    expect(byId('progress-activity-breakdown')?.textContent).toContain('Word reviews');
    expect(byId('progress-activity-breakdown')?.textContent).toContain('Story reading');
    expect(byId('progress-hsk-1')).not.toBeNull();
    expect(byId('progress-privacy')?.textContent).toContain('On this device');
  });

  it('shows an empty activity state without errors', async () => {
    await renderApp({ route: '/progress', signedIn: true });

    expect(byId('progress-page')).not.toBeNull();
    expect(byId('progress-streak-current')?.textContent).toBe('0');
    expect(byId('progress-words-learned')?.textContent).toBe('0');
    expect(byId('progress-activity-empty')).not.toBeNull();
    expect(document.querySelectorAll('#progress-month-grid [data-active="true"]')).toHaveLength(0);
  });
});
