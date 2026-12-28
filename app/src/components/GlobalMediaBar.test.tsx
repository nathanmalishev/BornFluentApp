import { describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach } from 'vitest';
import { PlayerProvider, usePlayer } from '../lib/audio/PlayerProvider';
import type { QueueEntry } from '../lib/audio/engine';
import { GlobalMediaBar } from './GlobalMediaBar';

afterEach(() => cleanup());

const entries: QueueEntry[] = [
  {
    id: 'entry-1',
    url: 'https://example.test/one.mp3',
    meta: { title: 'My First Day', artist: 'Chapter 1', album: 'BornFluent' },
  },
  {
    id: 'entry-2',
    url: 'https://example.test/two.mp3',
    meta: { title: 'My Friend', artist: 'Chapter 2', album: 'BornFluent' },
  },
];

function Harness() {
  const { playQueue } = usePlayer();
  return (
    <button id="test-start" type="button" onClick={() => void playQueue(entries, 0, { autoplay: false })}>
      start
    </button>
  );
}

describe('GlobalMediaBar', () => {
  it('appears when a queue is active and provides play/pause, prev/next, seek, speed and stop controls', async () => {
    const { container } = render(
      <PlayerProvider>
        <Harness />
        <GlobalMediaBar />
      </PlayerProvider>,
    );

    expect(container.querySelector('#global-media-bar')).toBeNull();
    fireEvent.click(container.querySelector('#test-start')!);

    await waitFor(() => {
      expect(container.querySelector('#global-media-bar')).not.toBeNull();
    });
    expect(container.querySelector('#global-media-title')?.textContent).toBe('My First Day');
    expect(container.querySelector('#global-media-subtitle')?.textContent).toContain('Chapter 1');
    expect(container.querySelector('#global-media-bar')).toHaveAttribute('data-queue-length', '2');
    expect(container.querySelector('#global-media-bar')).toHaveAttribute('data-index', '0');
    expect(container.querySelector('#global-media-toggle')).toHaveAttribute('aria-label', 'Play');
    expect(container.querySelector('#global-media-prev')).toBeDisabled();

    // Expand drops down the scrubber/speed panel.
    fireEvent.click(container.querySelector('#global-media-expand')!);
    await waitFor(() => {
      expect(container.querySelector('#global-media-seek')).not.toBeNull();
    });
    expect(container.querySelector('#global-media-queue-position')?.textContent).toBe('1/2');
    expect(container.querySelector('#global-media-rate')).not.toBeNull();

    // Next advances the active entry; previous returns.
    fireEvent.click(container.querySelector('#global-media-next')!);
    await waitFor(() => {
      expect(container.querySelector('#global-media-title')?.textContent).toBe('My Friend');
    });
    expect(container.querySelector('#global-media-bar')).toHaveAttribute('data-index', '1');
    expect(container.querySelector('#global-media-next')).toBeDisabled();
    fireEvent.click(container.querySelector('#global-media-prev')!);
    await waitFor(() => {
      expect(container.querySelector('#global-media-title')?.textContent).toBe('My First Day');
    });

    // Stop closes the bar entirely.
    fireEvent.click(container.querySelector('#global-media-stop')!);
    await waitFor(() => {
      expect(container.querySelector('#global-media-bar')).toBeNull();
    });
  });
});
