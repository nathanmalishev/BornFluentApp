import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fireEvent } from '@testing-library/react';
import { renderApp, screen, waitFor, defaultApiMock, testCatalog, testDictionary } from '../test/utils';
import type { DictionaryEntry, DictionaryFile } from '../lib/types';

const extraEntries: DictionaryEntry[] = [
  {
    id: 101,
    simplified: '树',
    traditional: '樹',
    pinyin: 'shù',
    definitions: ['tree'],
    hskLevel: 1,
    pos: null,
    frequencyRank: 101,
    audioKey: 'seed/audio/words/test-101.mp3',
  },
  {
    id: 102,
    simplified: '妈',
    traditional: '媽',
    pinyin: 'mā',
    definitions: ['mother'],
    hskLevel: 1,
    pos: null,
    frequencyRank: 102,
    audioKey: 'seed/audio/words/test-102.mp3',
  },
  {
    id: 103,
    simplified: '马',
    traditional: '馬',
    pinyin: 'mǎ',
    definitions: ['horse'],
    hskLevel: 1,
    pos: null,
    frequencyRank: 103,
    audioKey: 'seed/audio/words/test-103.mp3',
  },
  {
    id: 104,
    simplified: '石',
    traditional: '石',
    pinyin: 'shí',
    definitions: ['stone'],
    hskLevel: 1,
    pos: null,
    frequencyRank: 104,
    audioKey: 'seed/audio/words/test-104.mp3',
  },
];

const dictionaryFile: DictionaryFile = {
  schemaVersion: 1,
  entries: [...testDictionary, ...extraEntries],
};

function progress(entryId: number) {
  return {
    dictionaryEntryId: entryId,
    status: 'known',
    dueAt: null,
    intervalDays: 0,
    easeFactor: 2.5,
    reps: 0,
    lapses: 0,
    knownStreak: 0,
    lastReviewedAt: null,
    categoryId: null,
    referenceSentenceId: null,
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

async function renderTone(route = '/vocab/tone-guess', state: Record<string, any> = {}) {
  return renderApp({
    route,
    signedIn: true,
    state,
    catalog: testCatalog,
    dictionary: dictionaryFile,
    api: defaultApiMock({ signedIn: true }),
  });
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

describe('ToneGuessPage', () => {
  it('renders the setup screen with pools, sentence levels, and my-words count', async () => {
    await renderTone();

    expect(document.getElementById('tone-guess-setup')).toBeInTheDocument();
    for (const key of ['easy', 'medium', 'hard', 'expert']) {
      expect(document.getElementById(`tone-guess-difficulty-${key}`)).toBeInTheDocument();
    }
    expect(screen.getAllByText('100 words')).toHaveLength(4);
    for (let level = 1; level <= 9; level += 1) {
      expect(document.getElementById(`tone-guess-sentence-level-${level}`)).toBeInTheDocument();
    }
    expect(document.getElementById('tone-guess-my-words-count')).toHaveTextContent(
      'No saved words yet — save words while reading.',
    );
    expect(document.getElementById('tone-guess-back-link')).toHaveAttribute('href', '/vocab');
  });

  it('plays a word round, shows feedback and compare, then completes to summary', async () => {
    await renderTone();
    fireEvent.click(document.getElementById('tone-guess-difficulty-easy')!);

    await waitFor(() => {
      expect(document.getElementById('tone-guess-arena')).toBeInTheDocument();
    });
    expect(document.getElementById('tone-guess-progress')).toHaveTextContent('Question 1 of 1');
    expect(document.getElementById('tone-guess-selection-label')).toHaveTextContent('Easy');
    expect(screen.getByText('书')).toBeInTheDocument();
    expect(screen.getByText('树')).toBeInTheDocument();

    const arena = document.getElementById('tone-guess-arena')!;
    const targetSide = arena.getAttribute('data-target-side');
    expect(targetSide === 'left' || targetSide === 'right').toBe(true);
    const targetId = targetSide === 'left' ? 'tone-guess-left' : 'tone-guess-right';

    fireEvent.click(document.getElementById(targetId)!);

    await waitFor(() => {
      expect(document.getElementById('tone-guess-feedback')).toBeInTheDocument();
    });
    expect(document.getElementById('tone-guess-feedback-title')).toHaveTextContent('Correct!');
    expect(document.getElementById('tone-guess-score')).toHaveTextContent('1 correct / 1');
    expect(document.getElementById('tone-guess-compare')).toBeInTheDocument();
    expect(document.getElementById('tone-guess-compare-left-definition')).toBeInTheDocument();
    expect(document.getElementById('tone-guess-compare-right-definition')).toBeInTheDocument();
    expect(document.getElementById('tone-guess-next')).toHaveTextContent('See results');

    fireEvent.click(document.getElementById('tone-guess-next')!);

    await waitFor(() => {
      expect(document.getElementById('tone-guess-summary')).toBeInTheDocument();
    });
    expect(document.getElementById('tone-guess-summary-score')).toHaveTextContent(
      'You got 1 of 1 right.',
    );
    expect(document.getElementById('tone-guess-summary-selection')).toHaveTextContent('Easy');

    fireEvent.click(document.getElementById('tone-guess-restart')!);
    await waitFor(() => {
      expect(document.getElementById('tone-guess-arena')).toBeInTheDocument();
    });

    fireEvent.click(document.getElementById('tone-guess-change-set')!);
    await waitFor(() => {
      expect(document.getElementById('tone-guess-setup')).toBeInTheDocument();
    });
  });

  it('shows the correct word when the wrong card is chosen', async () => {
    await renderTone();
    fireEvent.click(document.getElementById('tone-guess-difficulty-easy')!);
    await waitFor(() => {
      expect(document.getElementById('tone-guess-arena')).toBeInTheDocument();
    });
    const arena = document.getElementById('tone-guess-arena')!;
    const targetSide = arena.getAttribute('data-target-side');
    const wrongId = targetSide === 'left' ? 'tone-guess-right' : 'tone-guess-left';
    fireEvent.click(document.getElementById(wrongId)!);

    await waitFor(() => {
      expect(document.getElementById('tone-guess-feedback')).toBeInTheDocument();
    });
    expect(document.getElementById('tone-guess-feedback-title')).toHaveTextContent('Not quite');
    expect(document.getElementById('tone-guess-score')).toHaveTextContent('0 correct / 1');
    expect(document.getElementById('tone-guess-answer-word')).toBeInTheDocument();
    expect(document.getElementById('tone-guess-compare')).toBeInTheDocument();
  });

  it('filters My words to saved vocabulary entries', async () => {
    await renderTone('/vocab/tone-guess', {
      wordProgress: {
        '102': progress(102),
        '103': progress(103),
      },
    });
    expect(document.getElementById('tone-guess-my-words-count')).toHaveTextContent(
      '2 words from your vocabulary',
    );
    fireEvent.click(document.getElementById('tone-guess-my-words-button')!);
    await waitFor(() => {
      expect(document.getElementById('tone-guess-arena')).toBeInTheDocument();
    });
    expect(document.getElementById('tone-guess-selection-label')).toHaveTextContent('My words');
    expect(screen.getByText('妈')).toBeInTheDocument();
    expect(screen.getByText('马')).toBeInTheDocument();
  });

  it('plays a sentence-mode round with blanks and shows the answer translation', async () => {
    await renderTone();
    fireEvent.click(document.getElementById('tone-guess-sentence-level-1')!);

    await waitFor(() => {
      expect(document.getElementById('tone-guess-sentence-arena')).toBeInTheDocument();
    });
    expect(document.getElementById('tone-guess-selection-label')).toHaveTextContent(
      'HSK 1 sentences',
    );
    expect(document.getElementById('tone-guess-progress')).toHaveTextContent('Question 1 of 1');
    expect(document.getElementById('tone-guess-blank-0')).toHaveTextContent('＿＿');
    expect(document.getElementById('tone-guess-blank-0-option-4')).toBeInTheDocument();
    expect(document.getElementById('tone-guess-blank-0-option-104')).toBeInTheDocument();
    expect(document.getElementById('tone-guess-replay')).toBeInTheDocument();

    fireEvent.click(document.getElementById('tone-guess-blank-0-option-4')!);

    await waitFor(() => {
      expect(document.getElementById('tone-guess-feedback')).toBeInTheDocument();
    });
    expect(document.getElementById('tone-guess-feedback-title')).toHaveTextContent('Correct!');
    expect(document.getElementById('tone-guess-blank-0')).toHaveTextContent('是');
    expect(document.getElementById('tone-guess-sentence-answer-0')).toHaveTextContent('是');
    expect(document.getElementById('tone-guess-sentence-translation')).toBeInTheDocument();
    expect(document.getElementById('tone-guess-next')).toHaveTextContent('See results');

    fireEvent.click(document.getElementById('tone-guess-next')!);
    await waitFor(() => {
      expect(document.getElementById('tone-guess-summary')).toBeInTheDocument();
    });
    expect(document.getElementById('tone-guess-summary-selection')).toHaveTextContent(
      'HSK 1 sentences',
    );
  });

  it('shows the empty state for a set without tone pairs', async () => {
    await renderTone('/vocab/tone-guess?set=sentence&level=3&seed=7&q=0');
    await waitFor(() => {
      expect(document.getElementById('tone-guess-empty')).toBeInTheDocument();
    });
    expect(document.getElementById('tone-guess-empty')).toHaveTextContent(
      'No sentence questions at HSK 3',
    );
    fireEvent.click(document.getElementById('tone-guess-empty-change-set')!);
    await waitFor(() => {
      expect(document.getElementById('tone-guess-setup')).toBeInTheDocument();
    });
  });

  it('canonicalizes a legacy HSK URL to the matching difficulty session', async () => {
    await renderTone('/vocab/tone-guess?set=hsk&level=1&seed=42&q=0');
    await waitFor(() => {
      expect(document.getElementById('tone-guess-arena')).toBeInTheDocument();
    });
    expect(document.getElementById('tone-guess-selection-label')).toHaveTextContent('Easy');
  });
});
