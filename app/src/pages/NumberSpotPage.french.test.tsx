import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent } from '@testing-library/react';
import { defaultApiMock, renderApp, waitFor } from '../test/utils';
import { spotRound, spotRoundSeed, toFrenchWords } from '../lib/numbers';

const byId = (id: string) => document.getElementById(id);

function seedWithFirstItemMatch(wantTarget: boolean): number {
  for (let seed = 1; seed < 500; seed += 1) {
    const sequence = spotRound('easy', spotRoundSeed(seed, 0), {
      total: 8,
      targetCount: 1,
      language: 'fr',
    });
    if (sequence.items[0].target === wantTarget) return seed;
  }
  throw new Error('no seed found');
}

function spotFrUrl(level: 'easy' | 'medium' | 'hard', seed: number) {
  return `/fr/vocab/listen/numbers/spot?level=${level}&seed=${seed}&r=0&lives=3&phase=ready`;
}

beforeEach(() => {
  sessionStorage.clear();
});

describe('NumberSpotPage (French)', () => {
  it('shows setup and French target words, uses fr clips, and accepts a correct tap', async () => {
    const seed = seedWithFirstItemMatch(true);
    await renderApp({
      route: spotFrUrl('easy', seed),
      language: 'fr',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });
    await waitFor(() => expect(byId('spot-start')).toBeInTheDocument());

    const sequence = spotRound('easy', spotRoundSeed(seed, 0), {
      total: 8,
      targetCount: 1,
      language: 'fr',
    });
    expect(sequence.targetChinese).toBe(toFrenchWords(sequence.target));
    expect(byId('spot-target')).toHaveTextContent(String(sequence.target));
    expect(byId('spot-target')).not.toHaveClass('font-cjk');
    expect(byId('spot-target-chinese')).toHaveTextContent(sequence.targetChinese);
    expect(byId('spot-back-link')).toHaveAttribute('href', '/fr/vocab/listen/numbers');

    fireEvent.click(byId('spot-start')!);
    await waitFor(() => expect(byId('spot-tap')).toBeInTheDocument());
    await waitFor(() =>
      expect((byId('spot-audio') as HTMLAudioElement).src).toContain(
        '/api/v1/media/fr/seed/audio/numbers/',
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

  it('shows setup copy for French and encodes French target words for wrong taps', async () => {
    const seed = seedWithFirstItemMatch(false);
    await renderApp({
      route: spotFrUrl('easy', seed),
      language: 'fr',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });
    await waitFor(() => expect(byId('spot-start')).toBeInTheDocument());

    const sequence = spotRound('easy', spotRoundSeed(seed, 0), {
      total: 8,
      targetCount: 1,
      language: 'fr',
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
      route: '/fr/vocab/listen/numbers/spot',
      language: 'fr',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });
    await waitFor(() => expect(byId('spot-setup')).toBeInTheDocument());
    expect(byId('spot-setup')).not.toHaveTextContent('Chinese');
    expect(byId('spot-setup')).not.toHaveTextContent('Spanish');
  });
});
