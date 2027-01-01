import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent } from '@testing-library/react';
import { defaultApiMock, renderApp, waitFor } from '../test/utils';
import { spotRound, spotRoundSeed, toSpanishWords } from '../lib/numbers';

const byId = (id: string) => document.getElementById(id);

function seedWithFirstItemMatch(wantTarget: boolean): number {
  for (let seed = 1; seed < 500; seed += 1) {
    const sequence = spotRound('easy', spotRoundSeed(seed, 0), {
      total: 8,
      targetCount: 1,
      language: 'es',
    });
    if (sequence.items[0].target === wantTarget) return seed;
  }
  throw new Error('no seed found');
}

function spotEsUrl(level: 'easy' | 'medium' | 'hard', seed: number) {
  return `/es/vocab/listen/numbers/spot?level=${level}&seed=${seed}&r=0&lives=3&phase=ready`;
}

beforeEach(() => {
  sessionStorage.clear();
});

describe('NumberSpotPage (Spanish)', () => {
  it('shows setup and Spanish target words, uses es clips, and accepts a correct tap', async () => {
    const seed = seedWithFirstItemMatch(true);
    await renderApp({
      route: spotEsUrl('easy', seed),
      language: 'es',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });
    await waitFor(() => expect(byId('spot-start')).toBeInTheDocument());

    const sequence = spotRound('easy', spotRoundSeed(seed, 0), {
      total: 8,
      targetCount: 1,
      language: 'es',
    });
    expect(sequence.targetChinese).toBe(toSpanishWords(sequence.target));
    expect(byId('spot-target')).toHaveTextContent(String(sequence.target));
    expect(byId('spot-target')).not.toHaveClass('font-cjk');
    expect(byId('spot-target-chinese')).toHaveTextContent(sequence.targetChinese);
    expect(byId('spot-back-link')).toHaveAttribute('href', '/es/vocab/listen/numbers');

    fireEvent.click(byId('spot-start')!);
    await waitFor(() => expect(byId('spot-tap')).toBeInTheDocument());
    await waitFor(() =>
      expect((byId('spot-audio') as HTMLAudioElement).src).toContain(
        '/api/v1/media/es/seed/audio/numbers/',
      ),
    );
    expect(byId('spot-listening-hint')).toHaveTextContent(sequence.targetChinese);

    await new Promise((resolve) => setTimeout(resolve, 0));
    fireEvent.click(byId('spot-tap')!);
    await waitFor(() => expect(byId('spot-result')).toBeInTheDocument());
    expect(byId('spot-result')).toHaveAttribute('data-result', 'correct');
    expect(byId('spot-result-detail')).toHaveTextContent(
      `You heard ${sequence.targetChinese}.`,
    );
  });

  it('shows setup copy for Spanish and encodes Spanish target words for wrong taps', async () => {
    const seed = seedWithFirstItemMatch(false);
    await renderApp({
      route: spotEsUrl('easy', seed),
      language: 'es',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });
    await waitFor(() => expect(byId('spot-start')).toBeInTheDocument());

    const sequence = spotRound('easy', spotRoundSeed(seed, 0), {
      total: 8,
      targetCount: 1,
      language: 'es',
    });
    fireEvent.click(byId('spot-start')!);
    await waitFor(() => expect(byId('spot-tap')).toBeInTheDocument());
    await new Promise((resolve) => setTimeout(resolve, 0));
    fireEvent.click(byId('spot-tap')!);
    await waitFor(() => expect(byId('spot-result')).toBeInTheDocument());
    expect(byId('spot-result')).toHaveAttribute('data-result', 'wrong');
    expect(byId('spot-result-detail')).toHaveTextContent(
      `You tapped at the wrong time. Your number was ${sequence.targetChinese}.`,
    );

    await renderApp({
      route: '/es/vocab/listen/numbers/spot',
      language: 'es',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });
    await waitFor(() => expect(byId('spot-setup')).toBeInTheDocument());
    expect(byId('spot-setup')).toHaveTextContent(
      'You get a target number, then hear a stream of random numbers.',
    );
    expect(byId('spot-setup')).not.toHaveTextContent('Chinese');
  });
});
