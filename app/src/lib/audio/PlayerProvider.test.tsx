import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import {
  createDeferredEngine,
  type DeferredTestEngine,
} from '../../test/fakeAudioEngine';

let engine: DeferredTestEngine;

vi.mock('./engine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./engine')>();
  return { ...actual, createAudioEngine: () => engine };
});

import { PlayerProvider, usePlayer } from './PlayerProvider';

interface Observation {
  ids: string[];
  ended: boolean;
  index: number;
}

let observations: Observation[] = [];

function Probe() {
  const { entries, snapshot, playQueue, stop } = usePlayer();
  observations.push({
    ids: entries.map((entry) => entry.id),
    ended: snapshot.ended,
    index: snapshot.index,
  });
  return (
    <div>
      <button id="stop" onClick={() => void stop()}>
        stop
      </button>
      <button
        id="play"
        onClick={() =>
          void playQueue(
            [
              { id: 'new-1', url: 'https://example.test/new-1.mp3' },
              { id: 'new-2', url: 'https://example.test/new-2.mp3' },
            ],
            1,
            { autoplay: false },
          )
        }
      >
        play
      </button>
    </div>
  );
}

beforeEach(() => {
  observations = [];
  engine = createDeferredEngine({ loadDelayMs: 20 });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('PlayerProvider.playQueue', () => {
  it('never pairs new entries with the previous queue ended snapshot while native load is pending', async () => {
    render(
      <PlayerProvider>
        <Probe />
      </PlayerProvider>,
    );

    // Leave the provider in the ended state (as after exiting/finishing a queue).
    fireEvent.click(document.getElementById('stop')!);
    await engine.settle();
    await waitFor(() => expect(observations.at(-1)?.ended).toBe(true));

    // Start a new queue. On the native bridge load() is async, so before it
    // resolves consumers must already see the reset snapshot (ended:false,
    // new index) rather than the previous queue's ended:true snapshot.
    fireEvent.click(document.getElementById('play')!);
    const pending = observations.at(-1);
    expect(pending?.ids).toEqual(['new-1', 'new-2']);
    expect(pending?.ended).toBe(false);
    expect(pending?.index).toBe(1);

    await act(async () => {
      await engine.settle();
    });
    await waitFor(() => expect(observations.at(-1)?.index).toBe(1));

    expect(observations.some((o) => o.ids.includes('new-1') && o.ended)).toBe(false);
    expect(observations.at(-1)).toMatchObject({
      ids: ['new-1', 'new-2'],
      ended: false,
      index: 1,
    });
  });

  it('a stop() still crossing the native bridge cannot clobber a newly started queue', async () => {
    engine = createDeferredEngine({ loadDelayMs: 10, pauseDelayMs: 40 });
    render(
      <PlayerProvider>
        <Probe />
      </PlayerProvider>,
    );

    fireEvent.click(document.getElementById('stop')!);
    await engine.settle();
    await waitFor(() => expect(observations.at(-1)?.ended).toBe(true));

    // Start a new queue while the previous stop's pause() is still in flight.
    fireEvent.click(document.getElementById('play')!);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 80));
    });

    expect(engine.getSnapshot()).toMatchObject({ ended: false, queueLength: 2 });
    expect(observations.at(-1)).toMatchObject({ ids: ['new-1', 'new-2'], ended: false });
  });
});
