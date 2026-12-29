import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent } from '@testing-library/react';
import { defaultApiMock, screen, testCatalog, waitFor } from '../test/utils';
import { listListeningRounds } from '../lib/listening';
import type { Catalog, Story } from '../lib/types';

function makeListeningCatalog(): Catalog {
  const stories: Story[] = testCatalog.stories.map((story) => ({
    ...story,
    chapters: story.chapters.map((chapter) => ({
      ...chapter,
      sentences: chapter.sentences.map((sentence) => ({
        ...sentence,
        tokens: sentence.tokens.map((token) => ({ ...token })),
      })),
    })),
  }));
  const story1 = stories.find((story) => story.id === 1)!;
  const chapter = story1.chapters[0];
  const template = chapter.sentences[0];
  for (let index = 0; index < 5; index += 1) {
    chapter.sentences.push({
      ...template,
      id: 900001 + index,
      position: 10 + index,
      zhText: `听力练习第${index + 1}句。`,
      pinyin: `tīng lì liàn xí dì ${index + 1} jù.`,
      enText: `Listening practice sentence ${index + 1}.`,
      audioKey: `seed/audio/listening/test-${index + 1}.mp3`,
      tokens: [],
    });
  }
  return { ...testCatalog, stories };
}

function listeningApi(overrides: {
  grade?: (sentenceId: number, answer: string) => any;
  misses?: () => any;
} = {}) {
  const base = defaultApiMock({ signedIn: true });
  return (req: any) => {
    if (req.path === '/api/v1/listening/grade' && req.method === 'POST') {
      if (overrides.grade) return overrides.grade(req.body?.sentence_id, req.body?.answer);
      return { score: 90, passed: true };
    }
    if (req.path === '/api/v1/listening/misses' && req.method === 'GET') {
      if (overrides.misses) return overrides.misses();
      return { missed_counts: {}, focus_sentence_ids: [] };
    }
    return base(req);
  };
}

// The shared renderApp harness calls indexedDB.deleteDatabase while the
// previous test's connection is still open; fake-indexeddb blocks that request.
// Skipping deletion is safe here because every renderApp seeds the whole
// persisted state object via kvSet (which overwrites the existing record).
const realDeleteDatabase = indexedDB.deleteDatabase.bind(indexedDB);
beforeAll(() => {
  (indexedDB as any).deleteDatabase = () => undefined;
});
afterAll(() => {
  (indexedDB as any).deleteDatabase = realDeleteDatabase;
});

async function renderListening(opts: any) {
  // The content loaders cache their first fetch promise per module graph, so
  // reset modules to allow tests to swap in the 10-sentence catalog override.
  vi.resetModules();
  const fresh = await import('../test/utils');
  return fresh.renderApp(opts);
}

describe('ListeningGamePage', () => {
  it('renders HSK setup with counts, disabled short levels, review badges, and empty state', async () => {
    await renderListening({
      route: '/vocab/listen',
      signedIn: true,
      state: {
        listeningMisses: {
          '101001': {
            sentenceId: 101001,
            missCount: 1,
            lastScore: 50,
            lastMissedAt: '2026-01-01T00:00:00.000Z',
          },
        },
      },
      api: listeningApi({
        misses: () => ({ missed_counts: { '2': 2 }, focus_sentence_ids: [] }),
      }),
    });

    expect(document.getElementById('listening-setup')).toBeInTheDocument();
    expect(document.getElementById('listening-back-link')).toHaveAttribute('href', '/vocab');
    expect(document.getElementById('listening-level-1')).toBeDisabled();
    expect(document.getElementById('listening-level-1-count')).toHaveTextContent(
      '5 / 10 needed',
    );
    expect(document.getElementById('listening-level-2-count')).toHaveTextContent(
      '2 / 10 needed',
    );
    expect(document.getElementById('listening-level-3-count')).toHaveTextContent(
      '0 / 10 needed',
    );
    expect(document.getElementById('listening-level-1-missed')).toHaveTextContent(
      '1 to review',
    );
    await waitFor(() => {
      expect(document.getElementById('listening-level-2-missed')).toHaveTextContent(
        '2 to review',
      );
    });
    expect(document.getElementById('listening-empty')).toBeInTheDocument();
    expect(screen.getByText('Not enough sentences yet')).toBeInTheDocument();
    expect(document.getElementById('listening-numbers-hub')).toBeInTheDocument();
    expect(document.getElementById('listening-numbers-practice-link')).toHaveAttribute(
      'href',
      '/vocab/listen/numbers',
    );
    expect(document.getElementById('listening-numbers-spot-link')).toHaveAttribute(
      'href',
      '/vocab/listen/numbers/spot',
    );
  });

  it('shows the unavailable state for a session URL with too few sentences', async () => {
    await renderListening({
      route: '/vocab/listen?level=1&seed=42&q=0',
      signedIn: true,
      api: listeningApi(),
    });
    await waitFor(() => {
      expect(document.getElementById('listening-empty')).toBeInTheDocument();
    });
    expect(screen.getByText('Not enough sentences at HSK 1')).toBeInTheDocument();
    expect(document.getElementById('listening-question')).not.toBeInTheDocument();
    fireEvent.click(document.getElementById('listen-change-level')!);
    await waitFor(() => {
      expect(document.getElementById('listening-setup')).toBeInTheDocument();
    });
  });

  it('auto-shows the missed sentence first, grades a passing answer, and advances', async () => {
    const catalog = makeListeningCatalog();
    const missedSentence = listListeningRounds(catalog.stories, {
      hskLevel: 1,
      seed: 42,
      limit: 10,
    }).find((round) => round.sentence.id === 900003)!.sentence;

    await renderListening({
      route: '/vocab/listen?level=1&seed=42&q=0',
      signedIn: true,
      catalog,
      state: {
        listeningMisses: {
          '900003': {
            sentenceId: 900003,
            missCount: 1,
            lastScore: 40,
            lastMissedAt: '2026-01-01T00:00:00.000Z',
          },
        },
      },
      api: listeningApi({ grade: () => ({ score: 85, passed: true }) }),
    });

    await waitFor(() => {
      expect(document.getElementById('listening-question')).toBeInTheDocument();
    });
    expect(document.getElementById('listening-question')).toHaveAttribute(
      'data-audio-text',
      missedSentence.zhText,
    );
    expect(document.getElementById('listening-progress')).toHaveTextContent(
      'Question 1 of 10',
    );
    expect(document.getElementById('listening-selection-label')).toHaveTextContent(
      'HSK 1 · 10 questions',
    );
    expect(document.getElementById('listen-replay')).toBeInTheDocument();

    const input = document.getElementById('listen-answer-input') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Listening sentence' } });
    fireEvent.submit(document.getElementById('listen-answer-form')!);

    await waitFor(() => {
      expect(document.getElementById('listen-result')).toBeInTheDocument();
    });
    expect(document.getElementById('listen-result')).toHaveAttribute('data-passed', 'true');
    expect(document.getElementById('listen-result-title')).toHaveTextContent('Passed');
    expect(document.getElementById('listen-score')).toHaveTextContent('85 / 100');
    expect(document.getElementById('listen-submitted-answer')).toHaveTextContent(
      'Listening sentence',
    );
    expect(document.getElementById('listen-correct-zh')).toHaveTextContent(
      missedSentence.zhText,
    );
    expect(document.getElementById('listen-correct-pinyin')).toHaveTextContent(
      missedSentence.pinyin,
    );
    expect(document.getElementById('listen-correct-en')).toHaveTextContent(
      missedSentence.enText,
    );
    expect(document.getElementById('listening-score')).toHaveTextContent('1 passed / 1');

    fireEvent.click(document.getElementById('listen-next')!);
    await waitFor(() => {
      expect(document.getElementById('listening-progress')).toHaveTextContent(
        'Question 2 of 10',
      );
    });
    expect(document.getElementById('listen-answer-input')).toBeInTheDocument();
    expect(document.getElementById('listen-result')).not.toBeInTheDocument();
  });

  it('records a failed answer locally and shows the review badge on setup', async () => {
    const catalog = makeListeningCatalog();
    await renderListening({
      route: '/vocab/listen?level=1&seed=42&q=0',
      signedIn: true,
      catalog,
      api: listeningApi({ grade: () => ({ score: 79, passed: false }) }),
    });
    await waitFor(() => {
      expect(document.getElementById('listening-question')).toBeInTheDocument();
    });
    fireEvent.change(document.getElementById('listen-answer-input')!, {
      target: { value: 'wrong meaning' },
    });
    fireEvent.submit(document.getElementById('listen-answer-form')!);

    await waitFor(() => {
      expect(document.getElementById('listen-result')).toBeInTheDocument();
    });
    expect(document.getElementById('listen-result')).toHaveAttribute('data-passed', 'false');
    expect(document.getElementById('listen-result-title')).toHaveTextContent('Not yet');
    expect(document.getElementById('listen-score')).toHaveTextContent('79 / 100');
    expect(document.getElementById('listening-score')).toHaveTextContent('0 passed / 1');

    fireEvent.click(document.getElementById('listen-change-level')!);
    await waitFor(() => {
      expect(document.getElementById('listening-setup')).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(document.getElementById('listening-level-1-missed')).toHaveTextContent(
        '1 to review',
      );
    });
  });

  it('shows a retryable offline grade error without losing the pending answer', async () => {
    const catalog = makeListeningCatalog();
    let calls = 0;
    await renderListening({
      route: '/vocab/listen?level=1&seed=42&q=0',
      signedIn: true,
      catalog,
      api: listeningApi({
        grade: () => {
          calls += 1;
          if (calls === 1) throw new Error('offline');
          return { score: 90, passed: true };
        },
      }),
    });
    await waitFor(() => {
      expect(document.getElementById('listening-question')).toBeInTheDocument();
    });
    fireEvent.change(document.getElementById('listen-answer-input')!, {
      target: { value: '我听到了' },
    });
    fireEvent.submit(document.getElementById('listen-answer-form')!);

    await waitFor(() => {
      expect(document.getElementById('listen-grade-error')).toBeInTheDocument();
    });
    expect(document.getElementById('listen-submitted-answer')).toHaveTextContent('我听到了');
    expect(document.getElementById('listen-result')).not.toBeInTheDocument();
    expect(document.getElementById('listening-progress')).toHaveTextContent(
      'Question 1 of 10',
    );

    fireEvent.click(document.getElementById('listen-retry-grade')!);
    await waitFor(() => {
      expect(document.getElementById('listen-result')).toBeInTheDocument();
    });
    expect(document.getElementById('listen-result')).toHaveAttribute('data-passed', 'true');
    expect(document.getElementById('listen-score')).toHaveTextContent('90 / 100');
    expect(calls).toBe(2);
  });

  it('still uses the API grader when offline mode is enabled but the device is online', async () => {
    const catalog = makeListeningCatalog();
    let gradeCalls = 0;
    await renderListening({
      route: '/vocab/listen?level=1&seed=42&q=0',
      signedIn: true,
      catalog,
      state: {
        offline: {
          offlineMode: true,
          autoCacheStories: true,
          vocabDownload: {
            status: 'complete',
            downloaded: 24,
            total: 24,
            failed: 0,
            updatedAt: null,
          },
        },
      },
      api: listeningApi({
        grade: () => {
          gradeCalls += 1;
          return { score: 10, passed: false };
        },
      }),
    });
    await waitFor(() => {
      expect(document.getElementById('listening-question')).toBeInTheDocument();
    });
    const zhText = document
      .getElementById('listening-question')!
      .getAttribute('data-audio-text')!;
    fireEvent.change(document.getElementById('listen-answer-input')!, {
      target: { value: zhText },
    });
    fireEvent.submit(document.getElementById('listen-answer-form')!);

    await waitFor(() => {
      expect(document.getElementById('listen-result')).toBeInTheDocument();
    });
    expect(document.getElementById('listen-result')).toHaveAttribute('data-passed', 'false');
    expect(document.getElementById('listen-score')).toHaveTextContent('10 / 100');
    expect(gradeCalls).toBe(1);
  });

  it('grades answers locally when the device is actually offline', async () => {
    const catalog = makeListeningCatalog();
    let gradeCalls = 0;
    await renderListening({
      route: '/vocab/listen?level=1&seed=42&q=0',
      signedIn: true,
      catalog,
      api: listeningApi({
        grade: () => {
          gradeCalls += 1;
          return { score: 10, passed: false };
        },
      }),
    });
    await waitFor(() => {
      expect(document.getElementById('listening-question')).toBeInTheDocument();
    });
    window.dispatchEvent(new Event('offline'));
    await new Promise((resolve) => setTimeout(resolve, 20));
    const zhText = document
      .getElementById('listening-question')!
      .getAttribute('data-audio-text')!;
    fireEvent.change(document.getElementById('listen-answer-input')!, {
      target: { value: zhText },
    });
    fireEvent.submit(document.getElementById('listen-answer-form')!);

    await waitFor(() => {
      expect(document.getElementById('listen-result')).toBeInTheDocument();
    });
    expect(document.getElementById('listen-result')).toHaveAttribute('data-passed', 'true');
    expect(document.getElementById('listen-score')).toHaveTextContent('100 / 100');
    expect(gradeCalls).toBe(0);
    window.dispatchEvent(new Event('online'));
  });

  it('shows the URL-restorable summary and restarts a game', async () => {
    const catalog = makeListeningCatalog();
    await renderListening({
      route:
        '/vocab/listen?level=1&seed=42&q=10&r=90,80,70,100,90,80,70,100,90,80',
      signedIn: true,
      catalog,
      api: listeningApi(),
    });
    await waitFor(() => {
      expect(document.getElementById('listening-game-summary')).toBeInTheDocument();
    });
    expect(document.getElementById('listening-summary-score')).toHaveTextContent(
      'You passed 8 of 10 questions at HSK 1.',
    );
    expect(document.getElementById('listening-summary-average')).toHaveTextContent(
      'Average score: 85 / 100',
    );
    expect(document.getElementById('listening-summary-item-0')).toBeInTheDocument();
    expect(document.getElementById('listening-summary-item-9')).toBeInTheDocument();

    fireEvent.click(document.getElementById('listen-restart')!);
    await waitFor(() => {
      expect(document.getElementById('listening-question')).toBeInTheDocument();
    });
    expect(document.getElementById('listening-progress')).toHaveTextContent(
      'Question 1 of 10',
    );
    expect(document.getElementById('listen-answer-input')).toBeInTheDocument();
  });

  it('renders the 10-question flow with a custom catalog setup', async () => {
    const catalog = makeListeningCatalog();
    await renderListening({
      route: '/vocab/listen',
      signedIn: true,
      catalog,
      api: listeningApi(),
    });
    expect(document.getElementById('listening-level-1')).not.toBeDisabled();
    expect(document.getElementById('listening-level-1-count')).toHaveTextContent(
      '10 sentences',
    );
    expect(document.getElementById('listening-empty')).not.toBeInTheDocument();
    fireEvent.click(document.getElementById('listening-level-1')!);
    await waitFor(() => {
      expect(document.getElementById('listening-question')).toBeInTheDocument();
    });
    expect(document.getElementById('listen-answer-form')).toBeInTheDocument();
  });
});
