import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent } from '@testing-library/react';
import { defaultApiMock, renderApp, waitFor } from '../test/utils';

// Same fake-indexeddb deleteDatabase guard used by VocabPage tests: earlier
// renders keep a connection open, which blocks deleteDatabase.
(indexedDB as any).deleteDatabase = () => undefined;

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const byId = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
};

const PAST = new Date(Date.now() - 60_000).toISOString();
const FUTURE = new Date(Date.now() + 86_400_000).toISOString();

function wordProgress(
  dictionaryEntryId: number,
  status: string,
  opts: {
    dueAt?: string | null;
    tagIds?: number[];
    updatedAt?: string;
  } = {},
) {
  return {
    dictionaryEntryId,
    status,
    dueAt:
      opts.dueAt !== undefined
        ? opts.dueAt
        : status === 'learning' || status === 'needs_practice'
          ? PAST
          : null,
    intervalDays: 0,
    easeFactor: 2.5,
    reps: 0,
    lapses: 0,
    knownStreak: 0,
    lastReviewedAt: null,
    tagIds: opts.tagIds ?? [],
    referenceSentenceId: null,
    updatedAt: opts.updatedAt ?? '2026-01-01T00:00:00Z',
  };
}

describe('VocabCarPage', () => {
  it('renders saved words with search, status/tag filters and selection', async () => {
    await renderApp({
      route: '/car-mode/vocab',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        tags: [
          { id: 1, name: 'Food', createdAt: '2026-01-01T00:00:00Z' },
          { id: 2, name: 'Travel', createdAt: '2026-01-01T00:00:00Z' },
        ],
        wordProgress: {
          '14': wordProgress(14, 'needs_practice', {
            tagIds: [1, 2],
            updatedAt: '2026-03-03T00:00:00Z',
          }),
          '13': wordProgress(13, 'learning', {
            dueAt: FUTURE,
            tagIds: [2],
            updatedAt: '2026-03-02T00:00:00Z',
          }),
          '6': wordProgress(6, 'known', {
            updatedAt: '2026-03-01T00:00:00Z',
          }),
        },
      },
    });

    await waitFor(() => expect(byId('vocab-car-page')).toBeInTheDocument());
    expect(byId('vocab-car-title')).toHaveTextContent('Select words');
    expect(byId('vocab-car-home-link')).toHaveAttribute('href', '/vocab');
    expect(byId('vocab-car-selected-count')).toHaveTextContent('No words selected');
    expect(byId('vocab-car-continue-button')).toBeDisabled();

    expect(byId('vocab-car-word-14')).toHaveTextContent('苹果');
    expect(byId('vocab-car-word-14')).toHaveTextContent('píngguǒ');
    expect(byId('vocab-car-word-14')).toHaveTextContent('apple');
    expect(byId('vocab-car-word-14')).toHaveTextContent('Food');
    expect(byId('vocab-car-word-14')).toHaveTextContent('Travel');
    expect(byId('vocab-car-word-13')).toHaveTextContent('书');
    expect(byId('vocab-car-word-13')).toHaveTextContent('Travel');
    expect(byId('vocab-car-word-13')).not.toHaveTextContent('Food');
    expect(byId('vocab-car-word-6')).toHaveTextContent('学习');
    expect(byId('vocab-car-word-6')).not.toHaveTextContent('Food');
    expect(byId('vocab-car-range')).toHaveTextContent('1-3 of 3');

    // Manual select + clear.
    fireEvent.click(byId('vocab-car-word-14'));
    expect(byId('vocab-car-word-14')).toHaveAttribute('aria-pressed', 'true');
    expect(byId('vocab-car-selected-count')).toHaveTextContent('1 word selected');
    expect(byId('vocab-car-continue-button')).toBeEnabled();
    fireEvent.click(byId('vocab-car-clear-selection'));
    expect(byId('vocab-car-selected-count')).toHaveTextContent('No words selected');
    expect(byId('vocab-car-word-14')).toHaveAttribute('aria-pressed', 'false');

    // Search + "Select all shown".
    fireEvent.change(byId<HTMLInputElement>('vocab-car-search'), {
      target: { value: 'PING' },
    });
    expect(byId('vocab-car-word-14')).toBeInTheDocument();
    expect(document.getElementById('vocab-car-word-13')).toBeNull();
    expect(byId('vocab-car-range')).toHaveTextContent('1-1 of 1');
    fireEvent.click(byId('vocab-car-select-shown'));
    expect(byId('vocab-car-selected-count')).toHaveTextContent('1 word selected');
    expect(byId('vocab-car-word-14')).toHaveAttribute('aria-pressed', 'true');

    fireEvent.change(byId<HTMLInputElement>('vocab-car-search'), {
      target: { value: '' },
    });
    expect(byId('vocab-car-word-13')).toBeInTheDocument();

    // Status filter and tag filters (ANY/ALL/untagged).
    fireEvent.click(byId('vocab-car-status-needs_practice'));
    expect(byId('vocab-car-word-14')).toBeInTheDocument();
    expect(document.getElementById('vocab-car-word-13')).toBeNull();
    expect(document.getElementById('vocab-car-word-6')).toBeNull();

    fireEvent.click(byId('vocab-car-status-all'));
    fireEvent.click(byId('vocab-car-tag-1'));
    expect(byId('vocab-car-tag-1')).toHaveAttribute('aria-pressed', 'true');
    expect(byId('vocab-car-word-14')).toBeInTheDocument();
    expect(document.getElementById('vocab-car-word-13')).toBeNull();
    expect(document.getElementById('vocab-car-word-6')).toBeNull();

    // Two tags default to ANY: entries 14 (both) and 13 (Travel).
    fireEvent.click(byId('vocab-car-tag-2'));
    expect(byId('vocab-car-tag-match-any')).toHaveAttribute('aria-pressed', 'true');
    expect(byId('vocab-car-word-14')).toBeInTheDocument();
    expect(byId('vocab-car-word-13')).toBeInTheDocument();
    expect(document.getElementById('vocab-car-word-6')).toBeNull();

    // ALL requires every selected tag: only entry 14 has both.
    fireEvent.click(byId('vocab-car-tag-match-all'));
    expect(byId('vocab-car-tag-match-all')).toHaveAttribute('aria-pressed', 'true');
    expect(byId('vocab-car-word-14')).toBeInTheDocument();
    expect(document.getElementById('vocab-car-word-13')).toBeNull();
    expect(document.getElementById('vocab-car-word-6')).toBeNull();

    // Untagged clears tag selection and shows only the untagged word.
    fireEvent.click(byId('vocab-car-tag-untagged'));
    expect(byId('vocab-car-tag-untagged')).toHaveAttribute('aria-pressed', 'true');
    expect(byId('vocab-car-word-6')).toBeInTheDocument();
    expect(document.getElementById('vocab-car-word-14')).toBeNull();
    expect(document.getElementById('vocab-car-word-13')).toBeNull();

    fireEvent.click(byId('vocab-car-tag-all'));
    expect(byId('vocab-car-range')).toHaveTextContent('1-3 of 3');
    fireEvent.change(byId<HTMLInputElement>('vocab-car-search'), {
      target: { value: 'zzz-no-match' },
    });
    expect(byId('vocab-car-search-empty')).toBeInTheDocument();
    fireEvent.click(byId('vocab-car-clear-filters'));
    expect(byId('vocab-car-range')).toHaveTextContent('1-3 of 3');
    expect(byId('vocab-car-tag-all')).toHaveAttribute('aria-pressed', 'true');
  });

  it('configures options, starts playback, navigates words, marks status and exits', async () => {
    await renderApp({
      route: '/car-mode/vocab',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        tags: [
          { id: 1, name: 'Food', createdAt: '2026-01-01T00:00:00Z' },
          { id: 2, name: 'Travel', createdAt: '2026-01-01T00:00:00Z' },
        ],
        wordProgress: {
          '14': wordProgress(14, 'needs_practice', {
            tagIds: [1, 2],
            updatedAt: '2026-03-03T00:00:00Z',
          }),
          '13': wordProgress(13, 'learning', {
            dueAt: FUTURE,
            tagIds: [2],
            updatedAt: '2026-03-02T00:00:00Z',
          }),
        },
      },
    });

    fireEvent.click(byId('vocab-car-word-14'));
    fireEvent.click(byId('vocab-car-word-13'));
    fireEvent.click(byId('vocab-car-continue-button'));

    expect(byId('vocab-car-title')).toHaveTextContent('Set up playback');
    expect(byId('vocab-car-options')).toBeInTheDocument();
    expect(byId('vocab-car-options-selected-count')).toHaveTextContent('2 words selected');
    expect(byId('vocab-car-pause-label')).toHaveTextContent('3s');

    fireEvent.click(byId('vocab-car-pause-option-5'));
    expect(byId('vocab-car-pause-label')).toHaveTextContent('5s');
    fireEvent.click(byId('vocab-car-pause-option-custom'));
    expect(byId('vocab-car-pause-seconds')).toBeInTheDocument();
    fireEvent.change(byId('vocab-car-pause-seconds'), { target: { value: '6.5' } });
    expect(byId('vocab-car-pause-label')).toHaveTextContent('6.5s');
    fireEvent.change(byId('vocab-car-pause-seconds'), { target: { value: '99' } });
    expect(byId('vocab-car-pause-label')).toHaveTextContent('6.5s');

    fireEvent.click(byId('vocab-car-repeat-toggle'));
    expect(byId('vocab-car-repeat-toggle')).toHaveAttribute('aria-checked', 'true');
    expect(byId('vocab-car-shuffle-toggle')).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(byId('vocab-car-speed-0-75'));
    expect(byId('vocab-car-speed-0-75')).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(byId('vocab-car-start-button'));

    await waitFor(() => expect(byId('vocab-car-player')).toBeInTheDocument());
    expect(byId('vocab-car-title')).toHaveTextContent('Now playing');
    expect(document.getElementById('bottom-nav')).toBeNull();
    expect(byId('vocab-car-player')).toHaveAttribute('data-word-id', '14');
    expect(byId('vocab-car-player')).toHaveAttribute('data-pause-seconds', '6.5');
    expect(byId('vocab-car-player')).toHaveAttribute('data-repeat-word', 'true');
    expect(byId('vocab-car-player')).toHaveAttribute('data-speed', '0.75');
    expect(byId('vocab-car-word-progress')).toHaveTextContent('Word 1/2');
    expect(byId('vocab-car-current-word')).toHaveTextContent('苹果');
    expect(byId('vocab-car-current-pinyin')).toHaveTextContent('píngguǒ');
    expect(byId('vocab-car-current-definition')).toHaveTextContent('apple');
    expect(byId('vocab-car-current-tags')).toHaveTextContent('Food');
    expect(byId('vocab-car-current-tags')).toHaveTextContent('Travel');
    expect(byId('vocab-car-repeat-progress')).toHaveTextContent('Repeat 1/2');
    expect(byId('vocab-car-prev-word-button')).toBeDisabled();
    expect(byId('vocab-car-next-word-button')).toBeEnabled();

    // Play/pause toggle.
    expect(byId('vocab-car-play-button')).toHaveAttribute(
      'aria-label',
      'Pause vocab car mode',
    );
    fireEvent.click(byId('vocab-car-play-button'));
    await waitFor(() =>
      expect(byId('vocab-car-play-button')).toHaveAttribute(
        'aria-label',
        'Play vocab car mode',
      ),
    );
    expect(byId('vocab-car-player')).toHaveAttribute('data-playing', 'false');
    fireEvent.click(byId('vocab-car-play-button'));
    await waitFor(() =>
      expect(byId('vocab-car-play-button')).toHaveAttribute(
        'aria-label',
        'Pause vocab car mode',
      ),
    );

    // Mark known / needs practice updates the live status without leaving play.
    expect(byId('vocab-car-mark-known')).toBeInTheDocument();
    expect(document.getElementById('vocab-car-mark-practice')).toBeNull();
    fireEvent.click(byId('vocab-car-mark-known'));
    await waitFor(() => expect(byId('vocab-car-player')).toHaveTextContent('Known'));
    expect(document.getElementById('vocab-car-mark-known')).toBeNull();
    expect(byId('vocab-car-mark-practice')).toBeInTheDocument();
    fireEvent.click(byId('vocab-car-mark-practice'));
    await waitFor(() => expect(byId('vocab-car-player')).toHaveTextContent('Needs practice'));

    // Next/previous word navigation.
    fireEvent.click(byId('vocab-car-next-word-button'));
    await waitFor(() => expect(byId('vocab-car-current-word')).toHaveTextContent('书'));
    expect(byId('vocab-car-word-progress')).toHaveTextContent('Word 2/2');
    expect(byId('vocab-car-current-definition')).toHaveTextContent('book');
    expect(byId('vocab-car-current-tags')).toHaveTextContent('Travel');
    expect(byId('vocab-car-current-tags')).not.toHaveTextContent('Food');
    expect(byId('vocab-car-prev-word-button')).toBeEnabled();
    expect(byId('vocab-car-next-word-button')).toBeDisabled();

    fireEvent.click(byId('vocab-car-prev-word-button'));
    await waitFor(() => expect(byId('vocab-car-current-word')).toHaveTextContent('苹果'));
    expect(byId('vocab-car-word-progress')).toHaveTextContent('Word 1/2');

    // Exit returns to selection with selection preserved and nav restored.
    fireEvent.click(byId('vocab-car-exit-button'));
    expect(byId('vocab-car-title')).toHaveTextContent('Select words');
    expect(byId('vocab-car-selected-count')).toHaveTextContent('2 words selected');
    expect(byId('vocab-car-word-14')).toHaveAttribute('aria-pressed', 'true');
    expect(byId('vocab-car-word-13')).toHaveAttribute('aria-pressed', 'true');
    expect(document.getElementById('bottom-nav')).toBeInTheDocument();
  });

  it('configures English mode with its pause and reflects it in playback', async () => {
    await renderApp({
      route: '/car-mode/vocab',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        wordProgress: {
          '14': wordProgress(14, 'needs_practice', {
            updatedAt: '2026-03-03T00:00:00Z',
          }),
        },
      },
    });

    fireEvent.click(byId('vocab-car-word-14'));
    fireEvent.click(byId('vocab-car-continue-button'));
    expect(byId('vocab-car-english-mode-toggle')).toHaveAttribute('aria-checked', 'false');
    expect(document.getElementById('vocab-car-english-pause-controls')).toBeNull();

    fireEvent.click(byId('vocab-car-english-mode-toggle'));
    expect(byId('vocab-car-english-mode-toggle')).toHaveAttribute('aria-checked', 'true');
    expect(byId('vocab-car-english-pause-label')).toHaveTextContent('3s');
    fireEvent.click(byId('vocab-car-english-pause-option-2'));
    expect(byId('vocab-car-english-pause-label')).toHaveTextContent('2s');
    fireEvent.click(byId('vocab-car-english-pause-option-custom'));
    fireEvent.change(byId('vocab-car-english-pause-seconds'), {
      target: { value: '1.5' },
    });
    expect(byId('vocab-car-english-pause-label')).toHaveTextContent('1.5s');

    fireEvent.click(byId('vocab-car-start-button'));
    await waitFor(() => expect(byId('vocab-car-player')).toBeInTheDocument());
    expect(byId('vocab-car-player')).toHaveAttribute('data-english-mode', 'true');
    expect(byId('vocab-car-player')).toHaveAttribute('data-english-pause-seconds', '1.5');
    expect(byId('vocab-car-player')).toHaveAttribute('data-clip', 'word');
  });

  it('shows an empty state when no words are saved', async () => {
    await renderApp({
      route: '/car-mode/vocab',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });

    expect(byId('vocab-car-words-empty')).toBeInTheDocument();
    expect(byId('vocab-car-selected-count')).toHaveTextContent('No words selected');
    expect(byId('vocab-car-continue-button')).toBeDisabled();
    expect(document.getElementById('vocab-car-word-list')).toBeNull();
  });

  it('plays Russian saved words on the /ru route and skips words without audio', async () => {
    await renderApp({
      route: '/ru/car-mode/vocab',
      signedIn: true,
      language: 'ru',
      api: defaultApiMock({ signedIn: true }),
      state: {
        wordProgress: {
          '2': wordProgress(2, 'learning', {
            updatedAt: '2026-03-03T00:00:00Z',
          }),
          '3': wordProgress(3, 'learning', {
            updatedAt: '2026-03-02T00:00:00Z',
          }),
          '4': wordProgress(4, 'needs_practice', {
            updatedAt: '2026-03-01T00:00:00Z',
          }),
        },
      },
    });

    await waitFor(() => expect(byId('vocab-car-page')).toBeInTheDocument());
    expect(byId('vocab-car-home-link')).toHaveAttribute('href', '/ru/vocab');
    expect(byId('vocab-car-word-2')).toHaveTextContent('мама');
    // Entry 3 (дом) has no audio clip in the fixture, so it is disabled.
    expect(byId('vocab-car-word-3')).toBeDisabled();
    expect(byId('vocab-car-word-3')).toHaveTextContent('No audio');

    fireEvent.click(byId('vocab-car-word-2'));
    fireEvent.click(byId('vocab-car-continue-button'));
    expect(byId('vocab-car-options')).toHaveTextContent('Russian word');
    fireEvent.click(byId('vocab-car-start-button'));

    await waitFor(() => expect(byId('vocab-car-player')).toBeInTheDocument());
    expect(byId('vocab-car-player')).toHaveAttribute('data-word-id', '2');
    expect(byId('vocab-car-current-word')).toHaveTextContent('мама');
    expect(byId('vocab-car-current-definition')).toHaveTextContent('mother · mom');
  });
});
