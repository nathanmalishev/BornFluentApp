import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent } from '@testing-library/react';
import { defaultApiMock, renderApp, screen, waitFor } from '../test/utils';
import { listNumberRounds } from '../lib/numbers';

const byId = (id: string) => document.getElementById(id);

const EASY_VALUES = '46,70,9,23,30,96,29,48,57,87';
const ROUNDS = listNumberRounds('easy', 42, 10);

beforeEach(() => {
  sessionStorage.clear();
});

describe('NumberListeningPage', () => {
  it('shows the setup screen and starts a deterministic session', async () => {
    await renderApp({
      route: '/vocab/listen/numbers',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });

    expect(byId('numbers-setup')).toBeInTheDocument();
    expect(byId('numbers-level-easy')).toBeInTheDocument();
    expect(byId('numbers-level-medium')).toBeInTheDocument();
    expect(byId('numbers-level-hard')).toBeInTheDocument();
    expect(byId('numbers-back-link')).toHaveAttribute('href', '/vocab/listen');

    fireEvent.click(byId('numbers-level-easy')!);
    await waitFor(() => {
      expect(byId('numbers-question')).toBeInTheDocument();
    });
    expect(byId('numbers-progress')).toHaveTextContent('easy · Question 1 of 10');
    expect(byId('numbers-replay')).toBeInTheDocument();
    expect(byId('numbers-question')).toHaveAttribute('data-audio-blocked', 'false');
    expect(byId('numbers-question')?.getAttribute('data-audio-url')).toContain(
      '/api/v1/media/seed/audio/numbers/',
    );
  });

  it('grades digits, Chinese variants, pinyin, and restores state from the URL', async () => {
    await renderApp({
      route: `/vocab/listen/numbers?level=easy&seed=42&q=0&o=${EASY_VALUES}`,
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });
    await waitFor(() => expect(byId('numbers-question')).toBeInTheDocument());

    expect(byId('numbers-question')).toHaveAttribute('data-audio-text', ROUNDS[0].zhText);
    expect(byId('numbers-progress')).toHaveTextContent('easy · Question 1 of 10');

    fireEvent.change(byId('numbers-answer-input')!, { target: { value: '46' } });
    fireEvent.submit(byId('numbers-answer-form')!);
    await waitFor(() => expect(byId('numbers-result')).toBeInTheDocument());
    expect(byId('numbers-result')).toHaveAttribute('data-correct', 'true');
    expect(byId('numbers-result-title')).toHaveTextContent('Correct');
    expect(byId('numbers-score')).toHaveTextContent('100 / 100');
    expect(byId('numbers-submitted-answer')).toHaveTextContent('46');

    fireEvent.click(byId('numbers-next')!);
    await waitFor(() => {
      expect(byId('numbers-progress')).toHaveTextContent('easy · Question 2 of 10');
    });
    expect(byId('numbers-question')).toHaveAttribute('data-audio-text', ROUNDS[1].zhText);
    fireEvent.change(byId('numbers-answer-input')!, { target: { value: '七十' } });
    fireEvent.submit(byId('numbers-answer-form')!);
    await waitFor(() => expect(byId('numbers-score')).toHaveTextContent('100 / 100'));

    fireEvent.click(byId('numbers-next')!);
    await waitFor(() => {
      expect(byId('numbers-progress')).toHaveTextContent('easy · Question 3 of 10');
    });
    fireEvent.change(byId('numbers-answer-input')!, { target: { value: 'jiu' } });
    fireEvent.submit(byId('numbers-answer-form')!);
    await waitFor(() => expect(byId('numbers-score')).toHaveTextContent('100 / 100'));
  });

  it('keeps the variants row for single-digit Chinese rounds', async () => {
    await renderApp({
      route: '/vocab/listen/numbers?level=easy&seed=42&q=0&o=5,46,70,9,23,30,96,29,48,57',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });
    await waitFor(() => expect(byId('numbers-question')).toBeInTheDocument());
    expect(byId('numbers-question')).toHaveAttribute('data-audio-text', '五');

    fireEvent.change(byId('numbers-answer-input')!, { target: { value: '5' } });
    fireEvent.submit(byId('numbers-answer-form')!);
    await waitFor(() => expect(byId('numbers-result')).toBeInTheDocument());
    expect(byId('numbers-result')).toHaveAttribute('data-correct', 'true');
    expect(byId('numbers-correct-variants')).toBeInTheDocument();
    expect(byId('numbers-correct-variants')).toHaveTextContent('五');
  });

  it('marks wrong answers incorrect and shows all accepted readings', async () => {
    await renderApp({
      route: `/vocab/listen/numbers?level=medium&seed=42&q=0&o=${listNumberRounds('medium', 42, 10).map((r) => r.value).join(',')}`,
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });
    await waitFor(() => expect(byId('numbers-question')).toBeInTheDocument());

    fireEvent.change(byId('numbers-answer-input')!, { target: { value: '999999' } });
    fireEvent.submit(byId('numbers-answer-form')!);
    await waitFor(() => expect(byId('numbers-result')).toBeInTheDocument());
    expect(byId('numbers-result')).toHaveAttribute('data-correct', 'false');
    expect(byId('numbers-result-title')).toHaveTextContent('Not quite');
    expect(byId('numbers-score')).toHaveTextContent('0 / 100');
    expect(byId('numbers-correct-variants')).toBeInTheDocument();
  });

  it('recomputes a missing score from a restored answer and ignores bad snapshot values', async () => {
    const first = listNumberRounds('easy', 1, 10)[0].value;
    await renderApp({
      route: `/vocab/listen/numbers?level=easy&seed=1&a=${first}`,
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });
    await waitFor(() => expect(byId('numbers-result')).toBeInTheDocument());
    expect(byId('numbers-result')).toHaveAttribute('data-correct', 'true');
    expect(byId('numbers-score')).toHaveTextContent('100 / 100');

    await renderApp({
      route: '/vocab/listen/numbers?level=easy&seed=1&o=100000',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });
    await waitFor(() => expect(byId('numbers-question')).toBeInTheDocument());
    expect(byId('numbers-unavailable')).not.toBeInTheDocument();
  });

  it('shows a retryable audio error, blocks scoring, and recovers after retry', async () => {
    await renderApp({
      route: `/vocab/listen/numbers?level=easy&seed=42&q=0&o=${EASY_VALUES}&e=1`,
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });
    await waitFor(() => expect(byId('numbers-question')).toBeInTheDocument());
    expect(byId('numbers-audio-error')).toBeInTheDocument();
    expect(byId('numbers-audio-retry')).toBeInTheDocument();
    expect(byId('numbers-answer-form')).not.toBeInTheDocument();
    expect(byId('numbers-question')).toHaveAttribute('data-audio-blocked', 'true');

    fireEvent.click(byId('numbers-audio-retry')!);
    await waitFor(() => {
      expect(byId('numbers-answer-form')).toBeInTheDocument();
    });
    expect(byId('numbers-audio-error')).not.toBeInTheDocument();
    expect(byId('numbers-question')).toHaveAttribute('data-audio-blocked', 'false');
  });

  it('marks playback failures from the audio element into the URL state', async () => {
    await renderApp({
      route: `/vocab/listen/numbers?level=easy&seed=42&q=0&o=${EASY_VALUES}`,
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });
    await waitFor(() => expect(byId('numbers-audio')).toBeInTheDocument());
    fireEvent.error(byId('numbers-audio')!);
    await waitFor(() => expect(byId('numbers-audio-error')).toBeInTheDocument());
    expect(byId('numbers-answer-form')).not.toBeInTheDocument();
  });

  it('rejects empty answers and leaves setup for invalid params', async () => {
    await renderApp({
      route: `/vocab/listen/numbers?level=easy&seed=42&q=0&o=${EASY_VALUES}`,
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });
    await waitFor(() => expect(byId('numbers-answer-form')).toBeInTheDocument());
    fireEvent.change(byId('numbers-answer-input')!, { target: { value: '   ' } });
    fireEvent.submit(byId('numbers-answer-form')!);
    expect(byId('numbers-answer-error')).toHaveTextContent('Type the number you heard.');

    await renderApp({
      route: '/vocab/listen/numbers?foo=bar',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });
    await waitFor(() => expect(byId('numbers-setup')).toBeInTheDocument());
  });

  it('shows the URL-restorable summary and restarts a session', async () => {
    await renderApp({
      route: `/vocab/listen/numbers?level=easy&seed=42&q=10&o=${EASY_VALUES}&r=90,80,70,100,90,80,70,100,90,80`,
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });
    await waitFor(() => expect(byId('numbers-summary')).toBeInTheDocument());
    expect(byId('numbers-summary-score')).toHaveTextContent('You got 8 of 10 numbers right.');

    fireEvent.click(byId('numbers-restart')!);
    await waitFor(() => expect(byId('numbers-question')).toBeInTheDocument());
    expect(byId('numbers-progress')).toHaveTextContent('Question 1 of 10');
    expect(byId('numbers-answer-form')).toBeInTheDocument();

    fireEvent.click(byId('numbers-change')!);
    await waitFor(() => expect(byId('numbers-setup')).toBeInTheDocument());
  });
});
