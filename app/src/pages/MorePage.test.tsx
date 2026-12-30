import { describe, expect, it } from 'vitest';
import { renderApp, waitFor } from '../test/utils';

const byId = (id: string) => document.getElementById(id);

describe('MorePage', () => {
  it('shows guest-accessible features and a sign-in prompt', async () => {
    await renderApp({ route: '/more', signedIn: false });
    await waitFor(() => expect(byId('more-page')).toBeInTheDocument());

    expect(byId('more-title')).toHaveTextContent('More');
    expect(byId('more-back-link')).toHaveAttribute('href', '/');
    expect(byId('more-sign-in-link')).toHaveAttribute('href', '/users/log-in');

    expect(byId('more-car-mode-link')).toHaveAttribute('href', '/car-mode');
    expect(byId('more-community-link')).toHaveAttribute('href', '/community');
    expect(byId('more-rules-link')).toHaveAttribute('href', '/rules');
    expect(byId('more-feedback-link')).toHaveAttribute('href', '/feedback');

    expect(byId('more-daily-link')).toBeNull();
    expect(byId('more-flashcards-link')).toBeNull();
    expect(byId('more-cloze-link')).toBeNull();
    expect(byId('more-vocab-link')).toBeNull();
    expect(byId('more-vocab-car-mode-link')).toBeNull();
    expect(byId('more-custom-link')).toBeNull();
  });

  it('lists all Chinese games, listening modes, car mode and vocabulary tools for signed-in users', async () => {
    await renderApp({ route: '/more', signedIn: true });
    await waitFor(() => expect(byId('more-page')).toBeInTheDocument());

    expect(byId('more-sign-in-link')).toBeNull();
    expect(byId('more-daily-link')).toHaveAttribute('href', '/vocab/daily');
    expect(byId('more-flashcards-link')).toHaveAttribute('href', '/vocab/review');
    expect(byId('more-cloze-link')).toHaveAttribute('href', '/vocab/cloze');
    expect(byId('more-tone-guess-link')).toHaveAttribute('href', '/vocab/tone-guess');
    expect(byId('more-listening-game-link')).toHaveAttribute('href', '/vocab/listen');
    expect(byId('more-number-listen-link')).toHaveAttribute('href', '/vocab/listen/numbers');
    expect(byId('more-number-spot-link')).toHaveAttribute('href', '/vocab/listen/numbers/spot');
    expect(byId('more-practice-link')).toHaveAttribute('href', '/practice');
    expect(byId('more-group-listening')).toHaveTextContent('Listening');
    expect(byId('more-group-listening')).toContainElement(byId('more-number-listen-link'));
    expect(byId('more-group-listening')).toContainElement(byId('more-listening-game-link'));
    expect(byId('more-group-listening')).toContainElement(byId('more-car-mode-link'));
    expect(byId('more-vocab-car-mode-link')).toBeNull();
    expect(byId('more-group-speaking')).toHaveTextContent('Speaking');
    expect(byId('more-group-speaking')).toContainElement(byId('more-practice-link'));
    expect(byId('more-group-vocab')).toContainElement(byId('more-flashcards-link'));
    expect(byId('more-group-vocab')).toContainElement(byId('more-vocab-link'));
    expect(byId('more-car-mode-link')).toHaveAttribute('href', '/car-mode');
    expect(byId('more-vocab-car-mode-link')).toBeNull();
    expect(byId('more-vocab-link')).toHaveAttribute('href', '/vocab');
    expect(byId('more-categories-link')).toHaveAttribute('href', '/vocab/categories');
    expect(byId('more-community-link')).toHaveAttribute('href', '/community');
    expect(byId('more-custom-link')).toHaveAttribute('href', '/custom');
    expect(byId('more-custom-stories-link')).toHaveAttribute('href', '/custom/stories');
    expect(byId('more-rules-link')).toHaveAttribute('href', '/rules');
    expect(byId('more-progress-link')).toHaveAttribute('href', '/progress');
    expect(byId('more-feedback-link')).toHaveAttribute('href', '/feedback');
  });

  it('hides language-gated tools on the Russian /ru/more route', async () => {
    await renderApp({ route: '/ru/more', signedIn: true, language: 'ru' });
    await waitFor(() => expect(byId('more-page')).toBeInTheDocument());

    expect(byId('more-back-link')).toHaveAttribute('href', '/ru');
    expect(byId('more-cloze-link')).toHaveAttribute('href', '/ru/vocab/cloze');
    expect(byId('more-car-mode-link')).toHaveAttribute('href', '/ru/car-mode');
    expect(byId('more-vocab-car-mode-link')).toBeNull();
    expect(byId('more-vocab-link')).toHaveAttribute('href', '/ru/vocab');
    expect(byId('more-community-link')).toHaveAttribute('href', '/ru/community');
    expect(byId('more-custom-link')).toHaveAttribute('href', '/ru/custom');
    expect(byId('more-rules-link')).toHaveAttribute('href', '/ru/rules');

    expect(byId('more-group-listening')).toContainElement(byId('more-car-mode-link'));
    expect(byId('more-vocab-car-mode-link')).toBeNull();
    expect(document.getElementById('more-group-speaking')).toBeNull();
    expect(byId('more-tone-guess-link')).toBeNull();
    expect(byId('more-listening-game-link')).toBeNull();
    expect(byId('more-number-listen-link')).toBeNull();
    expect(byId('more-number-spot-link')).toBeNull();
    expect(byId('more-practice-link')).toBeNull();
  });
});
