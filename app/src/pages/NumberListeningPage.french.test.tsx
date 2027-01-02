import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent } from '@testing-library/react';
import { defaultApiMock, renderApp, waitFor } from '../test/utils';
import { listNumberRounds, toChinese, toFrenchWords } from '../lib/numbers';

const byId = (id: string) => document.getElementById(id);

const FR_VALUES = listNumberRounds('easy', 42, 10, 'fr')
  .map((round) => round.value)
  .join(',');

beforeEach(() => {
  sessionStorage.clear();
});

describe('NumberListeningPage (French)', () => {
  it('shows French setup copy and starts a French session under /fr', async () => {
    await renderApp({
      route: '/fr/vocab/listen/numbers',
      language: 'fr',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });

    const setup = byId('numbers-setup');
    expect(setup).toBeInTheDocument();
    expect(setup).toHaveTextContent('French words');
    expect(setup).not.toHaveTextContent('Spanish words');
    expect(setup).not.toHaveTextContent('Chinese characters');
    expect(byId('numbers-back-link')).toHaveAttribute('href', '/fr/vocab/listen');

    fireEvent.click(byId('numbers-level-easy')!);
    await waitFor(() => expect(byId('numbers-question')).toBeInTheDocument());
    expect(byId('numbers-question')?.getAttribute('data-audio-url')).toContain(
      '/api/v1/media/fr/seed/audio/numbers/',
    );
    const audioText = byId('numbers-question')?.getAttribute('data-audio-text') ?? '';
    expect(audioText).not.toMatch(/\p{Script=Han}/u);
    expect(byId('numbers-answer-input')).toHaveAttribute(
      'placeholder',
      'e.g. 105 or cent cinq',
    );
  });

  it('grades French words accent/hyphen-insensitively and digits under /fr', async () => {
    await renderApp({
      route: `/fr/vocab/listen/numbers?level=easy&seed=42&q=0&o=${FR_VALUES}`,
      language: 'fr',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });
    await waitFor(() => expect(byId('numbers-question')).toBeInTheDocument());

    // First value is 46 -> "quarante-six".
    expect(byId('numbers-question')).toHaveAttribute('data-audio-text', toFrenchWords(46));

    fireEvent.change(byId('numbers-answer-input')!, {
      target: { value: 'QUARANTE SIX' },
    });
    fireEvent.submit(byId('numbers-answer-form')!);
    await waitFor(() => expect(byId('numbers-result')).toBeInTheDocument());
    expect(byId('numbers-result')).toHaveAttribute('data-correct', 'true');
    expect(byId('numbers-result-title')).toHaveTextContent('Correct');
    expect(byId('numbers-score')).toHaveTextContent('100 / 100');
    expect(byId('numbers-correct-zh')).toHaveTextContent('quarante-six');
    expect(byId('numbers-correct-value')).not.toHaveClass('font-cjk');
    expect(byId('numbers-correct-pinyin')).not.toBeInTheDocument();
    expect(byId('numbers-correct-variants')).toBeNull();

    fireEvent.click(byId('numbers-next')!);
    await waitFor(() => {
      expect(byId('numbers-progress')).toHaveTextContent('easy · Question 2 of 10');
    });
    // Second value is 70 -> "soixante-dix"; digits are accepted too.
    expect(byId('numbers-question')).toHaveAttribute('data-audio-text', 'soixante-dix');
    fireEvent.change(byId('numbers-answer-input')!, { target: { value: '70' } });
    fireEvent.submit(byId('numbers-answer-form')!);
    await waitFor(() => expect(byId('numbers-score')).toHaveTextContent('100 / 100'));
  });

  it('matches accented and composed French number words (71, 80, 99)', async () => {
    await renderApp({
      route: '/fr/vocab/listen/numbers?level=easy&seed=42&q=0&o=71,80,99,81,91,100,101,200,201,999',
      language: 'fr',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });
    await waitFor(() => expect(byId('numbers-question')).toBeInTheDocument());
    expect(toFrenchWords(71)).toBe('soixante et onze');
    expect(byId('numbers-question')).toHaveAttribute('data-audio-text', 'soixante et onze');
    expect(byId('numbers-question')?.getAttribute('data-audio-url')).toContain(
      '/api/v1/media/fr/seed/audio/numbers/',
    );

    fireEvent.change(byId('numbers-answer-input')!, { target: { value: 'soixante-et-onze' } });
    fireEvent.submit(byId('numbers-answer-form')!);
    await waitFor(() => expect(byId('numbers-result')).toBeInTheDocument());
    expect(byId('numbers-result')).toHaveAttribute('data-correct', 'true');
    expect(byId('numbers-score')).toHaveTextContent('100 / 100');
  });

  it('rejects Chinese numerals and restores French word answers from the URL', async () => {
    await renderApp({
      route: `/fr/vocab/listen/numbers?level=easy&seed=42&q=0&o=${FR_VALUES}`,
      language: 'fr',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });
    await waitFor(() => expect(byId('numbers-question')).toBeInTheDocument());
    fireEvent.change(byId('numbers-answer-input')!, {
      target: { value: toChinese(46) },
    });
    fireEvent.submit(byId('numbers-answer-form')!);
    await waitFor(() => expect(byId('numbers-result')).toBeInTheDocument());
    expect(byId('numbers-result')).toHaveAttribute('data-correct', 'false');
    expect(byId('numbers-score')).toHaveTextContent('0 / 100');

    await renderApp({
      route: `/fr/vocab/listen/numbers?level=easy&seed=42&q=0&o=${FR_VALUES}&a=quarante%20six`,
      language: 'fr',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });
    await waitFor(() => expect(byId('numbers-result')).toBeInTheDocument());
    expect(byId('numbers-result')).toHaveAttribute('data-correct', 'true');
  });
});
