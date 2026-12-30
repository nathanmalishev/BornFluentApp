import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent } from '@testing-library/react';
import {
  createDeferredEngine,
  type DeferredTestEngine,
} from '../test/fakeAudioEngine';

let engine: DeferredTestEngine;

// Reproduce the native Capacitor bridge timing: loadQueue resolves asynchronously
// while the previous queue's snapshot (ended: true after stop/finish) is still
// what PlayerProvider last published.
vi.mock('../lib/audio/engine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/audio/engine')>();
  return { ...actual, createAudioEngine: () => engine };
});

import { renderApp, waitFor } from '../test/utils';

beforeEach(() => {
  engine = createDeferredEngine({ loadDelayMs: 15 });
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
}

async function startSelectedCarMode() {
  fireEvent.click(byId('car-story-option-1'));
  fireEvent.click(byId('car-continue-button'));
  expect(byId('car-mode-page')).toHaveAttribute('data-step', 'options');
  fireEvent.click(byId('car-start-button'));
}

describe('CarModePage restart after a previous queue (native async bridge)', () => {
  it('stays on the play step after exiting and starting again', async () => {
    await renderApp({ route: '/car-mode/stories', signedIn: false });
    await startSelectedCarMode();

    await waitFor(() => expect(byId('car-mode-page')).toHaveAttribute('data-step', 'play'));
    fireEvent.click(byId('car-exit-button'));
    await waitFor(() => expect(byId('car-mode-page')).toHaveAttribute('data-step', 'select'));
    await engine.settle();
    expect(engine.getSnapshot().ended).toBe(true);

    fireEvent.click(byId('car-continue-button'));
    fireEvent.click(byId('car-start-button'));

    // Regression: the new entries used to render paired with the previous
    // queue's ended:true snapshot, so CarModePage instantly bounced to select.
    await waitFor(() => expect(byId('car-mode-page')).toHaveAttribute('data-step', 'play'));
    await engine.settle();
    expect(byId('car-player')).toBeInTheDocument();
    expect(byId('car-current-story-title')).toHaveTextContent('My First Day');
    expect(engine.getSnapshot().ended).toBe(false);
    expect(engine.getSnapshot().playing).toBe(true);
  });

  it('preserves car settings and stays playing after a queue finished naturally', async () => {
    await renderApp({ route: '/car-mode/stories', signedIn: false });
    await startSelectedCarMode();

    await waitFor(() => expect(byId('car-mode-page')).toHaveAttribute('data-step', 'play'));
    await engine.settle();
    await act(async () => {
      engine.finish();
    });
    await waitFor(() => expect(byId('car-mode-page')).toHaveAttribute('data-step', 'select'));
    await engine.settle();
    expect(engine.getSnapshot().ended).toBe(true);

    fireEvent.click(byId('car-continue-button'));
    fireEvent.click(byId('car-english-mode-toggle'));
    fireEvent.click(byId('car-shadow-mode-toggle'));
    fireEvent.click(byId('car-start-button'));

    await waitFor(() => expect(byId('car-mode-page')).toHaveAttribute('data-step', 'play'));
    await engine.settle();
    expect(byId('car-player')).toHaveAttribute('data-english-mode', 'true');
    expect(byId('car-player')).toHaveAttribute('data-shadow-mode', 'true');

    // A genuine end of the new queue still returns to the selection step.
    await act(async () => {
      engine.finish();
    });
    await waitFor(() => expect(byId('car-mode-page')).toHaveAttribute('data-step', 'select'));
  });

  it('returns to select when "next story" finishes a queue from mid-story (index < last)', async () => {
    await renderApp({ route: '/car-mode/stories', signedIn: false });
    await startSelectedCarMode();
    await waitFor(() => expect(byId('car-mode-page')).toHaveAttribute('data-step', 'play'));
    await engine.settle();

    // MediaSession/notification "next track" on the last selected story calls
    // finishQueue() while the current index is still the first clip, so a
    // genuine end can occur with index < queueLength - 1.
    await act(async () => {
      engine.finish(0);
    });
    await waitFor(() => expect(byId('car-mode-page')).toHaveAttribute('data-step', 'select'));
  });
});
