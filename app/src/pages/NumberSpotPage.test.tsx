import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent } from '@testing-library/react';
import { defaultApiMock, renderApp, waitFor } from '../test/utils';
import { spotRound, spotRoundSeed } from '../lib/numbers';

const byId = (id: string) => document.getElementById(id);

function spotUrl(level: 'easy' | 'medium' | 'hard', seed: number, extra = '') {
  const base = `/vocab/listen/numbers/spot?level=${level}&seed=${seed}&r=0&lives=3&phase=ready`;
  return extra ? `${base}${extra}` : base;
}

function seedWithFirstItemMatch(wantTarget: boolean): number {
  for (let seed = 1; seed < 500; seed += 1) {
    const sequence = spotRound('easy', spotRoundSeed(seed, 0), {
      total: 8,
      targetCount: 1,
    });
    if (sequence.items[0].target === wantTarget) return seed;
  }
  throw new Error('no seed found');
}

beforeEach(() => {
  sessionStorage.clear();
});

describe('NumberSpotPage', () => {
  it('shows setup, starts a run, and plays the sequence', async () => {
    await renderApp({
      route: '/vocab/listen/numbers/spot',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });

    expect(byId('spot-setup')).toBeInTheDocument();
    expect(byId('spot-back-link')).toHaveAttribute('href', '/vocab/listen/numbers');
    expect(byId('spot-level-easy')).toBeInTheDocument();
    expect(byId('spot-level-medium')).toBeInTheDocument();
    expect(byId('spot-level-hard')).toBeInTheDocument();

    fireEvent.click(byId('spot-level-easy')!);
    await waitFor(() => expect(byId('spot-game')).toBeInTheDocument());
    expect(byId('spot-game')).toHaveAttribute('data-phase', 'ready');
    expect(byId('spot-lives')).toHaveTextContent('❤ ❤ ❤');
    expect(byId('spot-start')).toBeInTheDocument();

    fireEvent.click(byId('spot-start')!);
    await waitFor(() => {
      expect(byId('spot-game')).toHaveAttribute('data-phase', 'playing');
    });
    expect(byId('spot-tap')).toBeInTheDocument();
    expect(byId('spot-replay')).toBeInTheDocument();
    expect(byId('spot-listening-hint')).toBeInTheDocument();
  });

  it('accepts a correct tap and advances to the next round', async () => {
    const seed = seedWithFirstItemMatch(true);
    await renderApp({
      route: spotUrl('easy', seed),
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });
    await waitFor(() => expect(byId('spot-start')).toBeInTheDocument());
    const sequence = spotRound('easy', spotRoundSeed(seed, 0), {
      total: 8,
      targetCount: 1,
    });
    expect(byId('spot-target')).toHaveTextContent(String(sequence.target));

    fireEvent.click(byId('spot-start')!);
    await waitFor(() => expect(byId('spot-tap')).toBeInTheDocument());
    await waitFor(() => expect((byId('spot-audio') as HTMLAudioElement).src).toContain('/api/'));
    // Wait for the play() promise to resolve and record the clip start time.
    await new Promise((resolve) => setTimeout(resolve, 0));
    fireEvent.click(byId('spot-tap')!);

    await waitFor(() => expect(byId('spot-result')).toBeInTheDocument());
    expect(byId('spot-result')).toHaveAttribute('data-result', 'correct');
    expect(byId('spot-result-title')).toHaveTextContent("Correct! That's your number.");
    expect(byId('spot-result-detail')).toHaveTextContent(`You heard ${sequence.target}.`);

    fireEvent.click(byId('spot-next')!);
    await waitFor(() => {
      expect(byId('spot-game')).toHaveAttribute('data-phase', 'ready');
    });
    expect(byId('spot-round')).toHaveTextContent('easy · Round 2 of 5');
    expect(byId('spot-lives')).toHaveTextContent('❤ ❤ ❤');
  });

  it('wrong taps cost a life and show the wrong result', async () => {
    const seed = seedWithFirstItemMatch(false);
    await renderApp({
      route: spotUrl('easy', seed),
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });
    await waitFor(() => expect(byId('spot-start')).toBeInTheDocument());
    const sequence = spotRound('easy', spotRoundSeed(seed, 0), {
      total: 8,
      targetCount: 1,
    });
    fireEvent.click(byId('spot-start')!);
    await waitFor(() => expect(byId('spot-tap')).toBeInTheDocument());
    await new Promise((resolve) => setTimeout(resolve, 0));
    fireEvent.click(byId('spot-tap')!);

    await waitFor(() => expect(byId('spot-result')).toBeInTheDocument());
    expect(byId('spot-result')).toHaveAttribute('data-result', 'wrong');
    expect(byId('spot-result-title')).toHaveTextContent('That was a different number.');
    expect(byId('spot-result-detail')).toHaveTextContent(
      `You tapped at the wrong time. Your number was ${sequence.target}.`,
    );
    expect(byId('spot-lives')).toHaveTextContent('❤ ❤');
  });

  it('audio errors do not cost a life and can be retried', async () => {
    const seed = 42;
    await renderApp({
      route: spotUrl('easy', seed),
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });
    await waitFor(() => expect(byId('spot-start')).toBeInTheDocument());
    const targetText = byId('spot-target')?.textContent;
    const roundText = byId('spot-round')?.textContent;
    const livesText = byId('spot-lives')?.textContent;

    fireEvent.click(byId('spot-start')!);
    await waitFor(() => expect(byId('spot-tap')).toBeInTheDocument());
    await new Promise((resolve) => setTimeout(resolve, 0));
    fireEvent.error(byId('spot-audio')!);

    await waitFor(() => expect(byId('spot-audio-error')).toBeInTheDocument());
    expect(byId('spot-retry-audio')).toBeInTheDocument();
    expect(byId('spot-target')).toHaveTextContent(targetText ?? '');
    expect(byId('spot-round')).toHaveTextContent(roundText ?? '');
    expect(byId('spot-lives')).toHaveTextContent(livesText ?? '');

    fireEvent.click(byId('spot-retry-audio')!);
    await waitFor(() => {
      expect(byId('spot-game')).toHaveAttribute('data-phase', 'playing');
    });
    expect(byId('spot-lives')).toHaveTextContent('❤ ❤ ❤');
  });

  it('keeps the graded result unchanged when replaying the sequence', async () => {
    const seed = 3;
    await renderApp({
      route: `/vocab/listen/numbers/spot?level=easy&seed=${seed}&r=0&lives=3&phase=result&result=correct`,
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });
    await waitFor(() => expect(byId('spot-result')).toBeInTheDocument());
    expect(byId('spot-result')).toHaveAttribute('data-result', 'correct');
    expect(byId('spot-replay-result')).toBeInTheDocument();

    fireEvent.click(byId('spot-replay-result')!);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(byId('spot-result')).toHaveAttribute('data-result', 'correct');
    expect(byId('spot-tap')).not.toBeInTheDocument();
  });

  it('shows game over at zero lives and the completion summary at five rounds', async () => {
    await renderApp({
      route: '/vocab/listen/numbers/spot?level=easy&seed=3&r=1&lives=0&phase=result&result=timeout',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });
    await waitFor(() => expect(byId('spot-game-over')).toBeInTheDocument());
    expect(byId('spot-game-over')).toHaveTextContent('Out of lives');
    expect(byId('spot-game-over')).toHaveTextContent('You made it to round 2.');
    expect(byId('spot-restart')).toBeInTheDocument();

    await renderApp({
      route: '/vocab/listen/numbers/spot?level=easy&seed=3&r=5&lives=2&phase=ready',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });
    await waitFor(() => expect(byId('spot-complete')).toBeInTheDocument());
    expect(byId('spot-complete')).toHaveTextContent('Run complete!');
    expect(byId('spot-complete')).toHaveTextContent('You finished 5 rounds with 2 lives left.');
    expect(byId('spot-change-level')).toBeInTheDocument();
  });

  it('canonicalizes invalid params and supports changing range', async () => {
    await renderApp({
      route: '/vocab/listen/numbers/spot?foo=bar',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });
    await waitFor(() => expect(byId('spot-setup')).toBeInTheDocument());

    await renderApp({
      route: spotUrl('hard', 42),
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });
    await waitFor(() => expect(byId('spot-game')).toBeInTheDocument());
    fireEvent.click(byId('spot-change-level')!);
    await waitFor(() => expect(byId('spot-setup')).toBeInTheDocument());
  });
});
