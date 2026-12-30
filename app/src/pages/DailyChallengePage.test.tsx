import { beforeAll, describe, expect, it } from 'vitest';
import { fireEvent } from '@testing-library/react';
import {
  defaultApiMock,
  renderApp,
  waitFor,
  testDictionary,
} from '../test/utils';
import { testStories } from '../test/fixtures';
import { getAllActivityEvents, kvGet } from '../lib/db';
import { localDateKey } from '../lib/activity';
import { DAILY_CHALLENGE_KEY, todayChallenge } from '../lib/dailyChallenge';

const byId = (id: string) => document.getElementById(id);

beforeAll(() => {
  (indexedDB as any).deleteDatabase = () => undefined;
});

async function renderDaily(route = '/vocab/daily', opts: Record<string, any> = {}) {
  return renderApp({
    route,
    signedIn: true,
    catalog: { schemaVersion: 1, generatedAt: '2026-01-01T00:00:00Z', stories: testStories },
    dictionary: { schemaVersion: 1, entries: testDictionary },
    api: defaultApiMock({ signedIn: true }),
    ...opts,
  });
}

async function answerAllQuestions(): Promise<string[]> {
  const keys: string[] = [];
  let guard = 0;
  while (byId('daily-arena') && guard < 20) {
    guard += 1;
    const key = byId('daily-arena')!.getAttribute('data-question-key')!;
    keys.push(key);
    const option = byId('daily-options')?.querySelector('button') as HTMLButtonElement | null;
    expect(option).not.toBeNull();
    fireEvent.click(option!);
    await waitFor(() => expect(byId('daily-feedback')).toBeInTheDocument());
    fireEvent.click(byId('daily-next')!);
    await waitFor(() => {
      const current = byId('daily-arena')?.getAttribute('data-question-key') ?? null;
      if (current === key) throw new Error('waiting for next question or completion');
    });
  }
  return keys;
}

describe('DailyChallengePage', () => {
  it('shows not-started status, runs the mixed challenge, persists completion, and records activity once', async () => {
    const today = localDateKey();
    await renderDaily();

    await waitFor(() => {
      expect(byId('daily-status')).toHaveAttribute('data-status', 'not_started');
    });
    expect(byId('daily-start')).toBeInTheDocument();

    fireEvent.click(byId('daily-start')!);
    await waitFor(() => expect(byId('daily-arena')).toBeInTheDocument());
    expect(byId('daily-status')).toHaveAttribute('data-status', 'in_progress');
    expect(byId('daily-progress')).toHaveTextContent('Question 1 of');
    expect(byId('daily-remaining')).toBeInTheDocument();

    // Record the questions rendered before advancing.
    const expectedKeys = await answerAllQuestions();

    await waitFor(() => {
      expect(byId('daily-status')).toHaveAttribute('data-status', 'complete');
    });
    expect(byId('daily-completed-score')).toHaveTextContent('Score');
    expect(byId('daily-replay')).toBeInTheDocument();
    expect(byId('daily-completed-progress-link')).toHaveAttribute('href', '/progress');

    const stored: any = await kvGet(DAILY_CHALLENGE_KEY);
    const record = stored.records[`1:${today}`];
    expect(record).toBeTruthy();
    expect(record.completed).toBe(true);
    expect(record.answeredCount).toBe(expectedKeys.length);
    expect(record.questionKeys).toEqual(expectedKeys);

    const events = await getAllActivityEvents();
    const dailyEvents = events.filter((event) => event.type === 'daily_challenge');
    expect(dailyEvents).toHaveLength(1);
    expect(dailyEvents[0].localDate).toBe(today);

    // Replaying for practice does not farm another activity event.
    fireEvent.click(byId('daily-replay')!);
    await waitFor(() => expect(byId('daily-arena')).toBeInTheDocument());
    await answerAllQuestions();
    await waitFor(() => {
      expect(byId('daily-status')).toHaveAttribute('data-status', 'complete');
    });
    expect(byId('daily-practice-summary')).toBeInTheDocument();
    const eventsAfterReplay = await getAllActivityEvents();
    expect(eventsAfterReplay.filter((event) => event.type === 'daily_challenge')).toHaveLength(1);
  });

  it('announces progress/feedback and moves focus after answering and advancing', async () => {
    await renderDaily();
    await waitFor(() => expect(byId('daily-start')).toBeInTheDocument());
    fireEvent.click(byId('daily-start')!);
    await waitFor(() => expect(byId('daily-arena')).toBeInTheDocument());
    expect(byId('daily-progress')).toHaveAttribute('aria-live', 'polite');
    expect(byId('daily-remaining')).toHaveAttribute('aria-live', 'polite');

    const firstOption = byId('daily-options')?.querySelector('button') as HTMLButtonElement;
    fireEvent.click(firstOption);
    await waitFor(() => expect(byId('daily-feedback')).toBeInTheDocument());
    expect(byId('daily-feedback')).toHaveAttribute('aria-live', 'polite');
    await waitFor(() => expect(document.activeElement?.id).toBe('daily-next'));

    fireEvent.click(byId('daily-next')!);
    await waitFor(() => {
      expect(document.activeElement?.id).toMatch(/^daily-option-/);
    });
  });

  it('resumes from URL state and keeps a persisted completed record across reload', async () => {
    const today = localDateKey();
    const challenge = todayChallenge({
      date: new Date(),
      userId: 1,
      dictionary: testDictionary,
      stories: testStories,
      wordProgress: {},
    });
    // Start at question 2 with the first question already answered correctly.
    const first = challenge.questions[0];
    const answers = `${first.correctOptionId},`;
    await renderDaily(`/vocab/daily?q=1&answers=${encodeURIComponent(answers)}`);
    await waitFor(() => expect(byId('daily-arena')).toBeInTheDocument());
    expect(byId('daily-progress')).toHaveTextContent('Question 2 of');

    // Seed a completed record for today and reload the page.
    const savedStore = {
      version: 1,
      records: {
        [`1:${today}`]: {
          completed: true,
          score: 80,
          correct: 4,
          answeredCount: 5,
          questionKeys: challenge.questions.slice(0, 5).map((q) => q.key),
          completedAt: new Date().toISOString(),
        },
      },
    };
    await renderDaily('/vocab/daily', { extraKv: { [DAILY_CHALLENGE_KEY]: savedStore } });
    await waitFor(() => {
      expect(byId('daily-status')).toHaveAttribute('data-status', 'complete');
    });
    expect(byId('daily-completed-score')).toHaveTextContent('Score 80%');
  });

  it('recovers from q=total and q=999 with missing answers instead of dead-ending', async () => {
    const challenge = todayChallenge({
      date: new Date(),
      userId: 1,
      dictionary: testDictionary,
      stories: testStories,
      wordProgress: {},
    });
    const total = challenge.questions.length;

    await renderDaily(`/vocab/daily?q=${total}`);
    await waitFor(() => expect(byId('daily-arena')).toBeInTheDocument());
    expect(byId('daily-status')).toHaveAttribute('data-status', 'in_progress');
    expect(byId('daily-progress')).toHaveTextContent('Question 1 of');
    expect(byId('daily-options')?.querySelectorAll('button').length).toBeGreaterThan(0);

    await renderDaily('/vocab/daily?q=999');
    await waitFor(() => expect(byId('daily-arena')).toBeInTheDocument());
    expect(byId('daily-status')).toHaveAttribute('data-status', 'in_progress');
    expect(byId('daily-progress')).toHaveTextContent('Question 1 of');
    expect(byId('daily-options')?.querySelectorAll('button').length).toBeGreaterThan(0);
  });

  it('canonicalizes a stale q=total URL to the first unanswered question', async () => {
    const challenge = todayChallenge({
      date: new Date(),
      userId: 1,
      dictionary: testDictionary,
      stories: testStories,
      wordProgress: {},
    });
    const total = challenge.questions.length;
    const first = challenge.questions[0];
    const secondAnswer = challenge.questions[1].correctOptionId;
    const answers = encodeURIComponent(`,${secondAnswer}`);
    await renderDaily(`/vocab/daily?q=${total}&answers=${answers}`);
    await waitFor(() => expect(byId('daily-arena')).toBeInTheDocument());
    expect(byId('daily-progress')).toHaveTextContent('Question 1 of');
    expect(byId('daily-status')).toHaveAttribute('data-status', 'in_progress');
    expect(byId('daily-arena')).toHaveAttribute(
      'data-question-key',
      first.key,
    );
  });

  it('adds status-aware entry points on progress, library, and vocab', async () => {
    const today = localDateKey();
    const savedStore = {
      version: 1,
      records: {
        [`1:${today}`]: {
          completed: true,
          score: 50,
          correct: 1,
          answeredCount: 2,
          questionKeys: ['a', 'b'],
          completedAt: new Date().toISOString(),
        },
      },
    };
    await renderDaily('/progress', { extraKv: { [DAILY_CHALLENGE_KEY]: savedStore } });
    await waitFor(() => {
      expect(byId('progress-daily-challenge-link')).toHaveAttribute('data-completed', 'true');
    });
    expect(byId('progress-daily-challenge-link')).toHaveAttribute('href', '/vocab/daily');
    expect(byId('progress-daily-challenge-link')?.textContent).toContain('Practice again');
    expect(byId('progress-empty-daily-link')).toBeInTheDocument();

    await renderDaily('/', { extraKv: { [DAILY_CHALLENGE_KEY]: savedStore } });
    await waitFor(() => {
      expect(byId('library-daily-challenge-link')).toHaveAttribute('data-completed', 'true');
    });
    expect(byId('library-daily-challenge-link')).toHaveAttribute('href', '/vocab/daily');

    await renderDaily('/vocab');
    await waitFor(() => {
      expect(byId('vocab-page')).toBeInTheDocument();
    });
    expect(byId('daily-challenge-link')).toBeNull();
  });
});
