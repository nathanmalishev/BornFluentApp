import { beforeAll, describe, expect, it } from 'vitest';
import { fireEvent } from '@testing-library/react';
import { defaultApiMock, renderApp, waitFor, testDictionary } from '../test/utils';
import { testStories } from '../test/fixtures';
import { buildClozeRounds, buildClozeSessionParams } from '../lib/cloze';
import { getAllActivityEvents } from '../lib/db';

const byId = (id: string) => document.getElementById(id);

beforeAll(() => {
  (indexedDB as any).deleteDatabase = () => undefined;
});

function progress(entryId: number) {
  return {
    dictionaryEntryId: entryId,
    status: 'learning',
    dueAt: new Date(Date.now() - 60_000).toISOString(),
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

async function renderCloze(
  route = '/vocab/cloze',
  state: Record<string, any> = {},
  opts: { preserveData?: boolean } = {},
) {
  return renderApp({
    route,
    signedIn: true,
    state,
    preserveData: opts.preserveData,
    catalog: { schemaVersion: 1, generatedAt: '2026-01-01T00:00:00Z', stories: testStories },
    dictionary: { schemaVersion: 1, entries: testDictionary },
    api: defaultApiMock({ signedIn: true }),
  });
}

describe('ClozePage', () => {
  it('renders setup with HSK levels, source choices, and my-words count', async () => {
    await renderCloze();

    expect(byId('cloze-setup')).toBeInTheDocument();
    for (let level = 1; level <= 9; level += 1) {
      expect(byId(`cloze-level-${level}`)).toBeInTheDocument();
    }
    expect(byId('cloze-level-1')).toHaveAttribute('aria-pressed', 'true');
    expect(byId('cloze-source-stories')).toHaveAttribute('aria-pressed', 'true');
    expect(byId('cloze-source-my')).toBeInTheDocument();
    expect(byId('cloze-my-words-count')).toHaveTextContent('No saved words yet');
    expect(byId('cloze-start')).toBeInTheDocument();
    expect(byId('cloze-back-link')).toHaveAttribute('href', '/vocab');
  });

  it('starts a round, answers with feedback, progresses, and completes to summary + activity', async () => {
    await renderCloze();
    fireEvent.click(byId('cloze-level-1')!);
    fireEvent.click(byId('cloze-start')!);

    await waitFor(() => expect(byId('cloze-arena')).toBeInTheDocument());
    expect(byId('cloze-selection-label')).toHaveTextContent('HSK 1 · Stories');
    expect(byId('cloze-progress')?.textContent).toContain('Question 1 of');
    expect(byId('cloze-sentence-card')).toBeInTheDocument();
    expect(byId('cloze-options')?.querySelectorAll('button').length).toBeGreaterThanOrEqual(3);

    // Answer each question until the summary appears.
    let guard = 0;
    while (!byId('cloze-summary') && guard < 20) {
      guard += 1;
      const firstOption = byId('cloze-options')?.querySelector('button') as HTMLButtonElement | null;
      expect(firstOption).not.toBeNull();
      fireEvent.click(firstOption!);
      expect(byId('cloze-feedback')).toBeInTheDocument();
      expect(byId('cloze-feedback-title')).toBeInTheDocument();
      expect(byId('cloze-answer-word')).toBeInTheDocument();
      fireEvent.click(byId('cloze-next')!);
    }
    expect(byId('cloze-summary')).toBeInTheDocument();
    expect(byId('cloze-summary-score')?.textContent).toMatch(/You got \d+ of \d+ right\./);

    // Each answer recorded a cloze activity event.
    await waitFor(async () => {
      const events = await getAllActivityEvents();
      expect(events.filter((event) => event.type === 'cloze').length).toBeGreaterThan(0);
    });

    expect(byId('cloze-summary-back-link')).toHaveAttribute('href', '/vocab');
  });

  it('announces feedback and moves focus after answering and advancing', async () => {
    await renderCloze();
    fireEvent.click(byId('cloze-start')!);
    await waitFor(() => expect(byId('cloze-arena')).toBeInTheDocument());

    const firstOption = byId('cloze-options')?.querySelector('button') as HTMLButtonElement;
    fireEvent.click(firstOption);
    await waitFor(() => expect(byId('cloze-feedback')).toBeInTheDocument());
    expect(byId('cloze-feedback')).toHaveAttribute('aria-live', 'polite');
    expect(byId('cloze-progress')).toHaveAttribute('aria-live', 'polite');
    await waitFor(() => expect(document.activeElement?.id).toBe('cloze-next'));

    fireEvent.click(byId('cloze-next')!);
    await waitFor(() => {
      expect(document.activeElement?.id).toMatch(/^cloze-option-/);
    });
  });

  it('rejects malformed answers and canonicalizes invalid params to setup', async () => {
    await renderCloze('/vocab/cloze?level=99&seed=abc');
    expect(byId('cloze-setup')).toBeInTheDocument();
    expect(byId('cloze-arena')).not.toBeInTheDocument();

    const rounds = buildClozeRounds({
      stories: testStories,
      entries: testDictionary,
      level: 1,
      seed: 42,
      limit: 10,
    });
    expect(rounds.length).toBeGreaterThan(1);
    const answers = [rounds[0].blank.entry.id];
    const query = buildClozeSessionParams({
      level: 1,
      seed: 42,
      q: 1,
      answers,
    });
    await renderCloze(`/vocab/cloze?${new URLSearchParams(query).toString()}`);
    expect(byId('cloze-arena')).toBeInTheDocument();
    expect(byId('cloze-progress')?.textContent).toContain('Question 2 of');
    expect(byId('cloze-score')?.textContent).toContain('1 correct / 1');
    expect(byId('cloze-blank')?.textContent).toBe('＿＿');
  });

  it('records each answered cloze question once and stays idempotent across reloads', async () => {
    const startParams = buildClozeSessionParams({
      level: 1,
      seed: 42,
      q: 0,
      answers: [],
    });
    await renderCloze(`/vocab/cloze?${new URLSearchParams(startParams).toString()}`);
    await waitFor(() => expect(byId('cloze-arena')).toBeInTheDocument());

    // Answer question 1 -> exactly one event.
    const firstOption = byId('cloze-options')?.querySelector('button') as HTMLButtonElement;
    const selectedId = Number(firstOption.id.replace('cloze-option-', ''));
    fireEvent.click(firstOption);
    await waitFor(async () => {
      const events = await getAllActivityEvents();
      expect(events.filter((event) => event.type === 'cloze')).toHaveLength(1);
    });

    // Reload the same answered URL: no additional event is recorded on mount.
    const answered = buildClozeSessionParams({
      level: 1,
      seed: 42,
      q: 0,
      answers: [selectedId],
    });
    await renderCloze(`/vocab/cloze?${new URLSearchParams(answered).toString()}`, {}, {
      preserveData: true,
    });
    expect(byId('cloze-arena')).toBeInTheDocument();
    expect(byId('cloze-feedback')).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(
      (await getAllActivityEvents()).filter((event) => event.type === 'cloze'),
    ).toHaveLength(1);

    // Answering a later question adds one event.
    fireEvent.click(byId('cloze-next')!);
    await waitFor(() =>
      expect(byId('cloze-progress')?.textContent).toContain('Question 2 of'),
    );
    const secondOption = byId('cloze-options')?.querySelector('button') as HTMLButtonElement;
    fireEvent.click(secondOption);
    await waitFor(async () => {
      const events = await getAllActivityEvents();
      expect(events.filter((event) => event.type === 'cloze')).toHaveLength(2);
    });
  });

  it('shows the empty state for my words when nothing is saved', async () => {
    const rounds = buildClozeRounds({
      stories: testStories,
      entries: testDictionary,
      level: 1,
      seed: 42,
      source: 'my',
      savedEntryIds: [],
    });
    expect(rounds).toEqual([]);
    await renderCloze('/vocab/cloze?level=1&seed=42&q=0&source=my');
    expect(byId('cloze-empty')).toBeInTheDocument();
    expect(byId('cloze-empty-change-set')).toBeInTheDocument();
  });

  it('uses saved words as targets for my words source and shows traditional display', async () => {
    const saved = testDictionary.find((e) => e.simplified === '学习')!;
    await renderCloze('/vocab/cloze?level=1&seed=5&q=0&source=my', {
      settings: { script: 'traditional' },
      wordProgress: { [String(saved.id)]: progress(saved.id) },
    });
    expect(byId('cloze-arena')).toBeInTheDocument();
    expect(byId('cloze-selection-label')).toHaveTextContent('HSK 1 · My words');
    // Correct entry appears among options displayed in traditional script.
    expect(byId('cloze-options')?.textContent).toContain('學習');
  });
});
