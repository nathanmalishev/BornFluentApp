import { describe, expect, it } from 'vitest';
import { fireEvent, waitFor } from '@testing-library/react';
import { defaultApiMock, renderApp } from '../test/utils';
import { getAllActivityEvents, kvGet } from './db';
import { localDateKey } from './activity';

const PAST = new Date(Date.now() - 60_000).toISOString();

function wordProgress(dictionaryEntryId: number, status: string) {
  return {
    dictionaryEntryId,
    status,
    dueAt: PAST,
    intervalDays: 0,
    easeFactor: 2.5,
    reps: 0,
    lapses: 0,
    knownStreak: 0,
    lastReviewedAt: null,
    categoryId: null,
    referenceSentenceId: null,
    updatedAt: new Date().toISOString(),
  };
}

function byId(id: string) {
  return document.getElementById(id);
}

describe('activity recording', () => {
  it('records a word_reviewed event with local date and no free-form content', async () => {
    await renderApp({
      route: '/vocab/review',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        wordProgress: { '14': wordProgress(14, 'needs_practice') },
      },
    });
    fireEvent.click(byId('show-answer-button')!);
    await waitFor(() => expect(byId('rate-good')).not.toBeNull());
    fireEvent.click(byId('rate-good')!);
    await waitFor(() => expect(byId('flashcard-summary')).not.toBeNull());

    await waitFor(async () => {
      const events = await getAllActivityEvents();
      expect(events).toHaveLength(1);
    });
    const events = await getAllActivityEvents();
    expect(events[0]).toMatchObject({
      type: 'word_reviewed',
      count: 1,
      localDate: localDateKey(),
      hskLevel: 1,
    });
    expect(events[0].occurredAt).toBeTruthy();
    expect(typeof events[0].tzOffsetMin).toBe('number');
    // No user text / sentence content is logged.
    expect(JSON.stringify(events[0])).not.toContain('苹果');
    expect(Object.keys(events[0]).sort()).toEqual(
      ['count', 'hskLevel', 'id', 'language', 'localDate', 'occurredAt', 'type', 'tzOffsetMin'].sort(),
    );
    expect(events[0].language).toBe('zh');

    // State mirrors the activity log.
    await waitFor(async () => {
      const saved: any = await kvGet('app-state-v1');
      expect(saved.activity).toHaveLength(1);
    });
  });

  it('records story_read once when opening a story (no double count on re-render)', async () => {
    await renderApp({ route: '/stories/1', signedIn: true });
    await waitFor(() => expect(byId('reader-page')).not.toBeNull());
    await waitFor(async () => {
      const events = await getAllActivityEvents();
      expect(events.some((event) => event.type === 'story_read')).toBe(true);
    });
    const count = (await getAllActivityEvents()).filter((e) => e.type === 'story_read').length;
    expect(count).toBe(1);
  });

  it('does not record activity when local analytics are disabled', async () => {
    await renderApp({
      route: '/vocab/review',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        retention: {
          analyticsEnabled: false,
        },
        wordProgress: { '14': wordProgress(14, 'needs_practice') },
      },
    });
    fireEvent.click(byId('show-answer-button')!);
    await waitFor(() => expect(byId('rate-good')).not.toBeNull());
    fireEvent.click(byId('rate-good')!);
    await waitFor(() => expect(byId('flashcard-summary')).not.toBeNull());
    expect(await getAllActivityEvents()).toEqual([]);
  });
});
