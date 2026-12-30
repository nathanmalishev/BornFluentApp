import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { QueueEntry } from './engine';

const h = vi.hoisted(() => {
  const eventHandlers = new Map<string, (data: any) => void>();
  const loadResolvers: Array<(value: { snapshot: any }) => void> = [];
  const pauseResolvers: Array<(value: { snapshot: any }) => void> = [];
  let deferPause = false;
  const snapshot = (patch: Record<string, unknown> = {}) => ({
    playing: false,
    buffering: false,
    index: 0,
    positionMs: 0,
    durationMs: 0,
    gapRemainingMs: 0,
    rate: 1,
    queueLength: 1,
    ended: false,
    ...patch,
  });
  const plugin = {
    loadQueue: () =>
      new Promise<{ snapshot: any }>((resolve) => {
        loadResolvers.push(resolve);
      }),
    play: async () => ({ snapshot: snapshot({ playing: true }) }),
    pause: () => {
      if (!deferPause) return Promise.resolve({ snapshot: snapshot({ playing: false }) });
      return new Promise<{ snapshot: any }>((resolve) => {
        pauseResolvers.push(resolve);
      });
    },
    seek: async () => ({ snapshot: snapshot() }),
    setRate: async () => ({ snapshot: snapshot() }),
    next: async () => ({ snapshot: snapshot() }),
    previous: async () => ({ snapshot: snapshot() }),
    getState: async () => ({ snapshot: snapshot() }),
    addListener: async (name: string, cb: (data: any) => void) => {
      eventHandlers.set(name, cb);
      return { remove: async () => {} };
    },
  };
  return {
    plugin,
    eventHandlers,
    loadResolvers,
    pauseResolvers,
    snapshot,
    setDeferPause: (value: boolean) => {
      deferPause = value;
    },
  };
});

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true },
  registerPlugin: () => h.plugin,
}));

import { NativeAudioEngine } from './engine';

const entry = (id: string): QueueEntry => ({
  id,
  url: `https://example.test/${id}.mp3`,
});

async function resolveLoad(index: number, snap: Record<string, unknown>) {
  h.loadResolvers[index]({ snapshot: h.snapshot(snap) });
  await Promise.resolve();
}

beforeEach(() => {
  h.eventHandlers.clear();
  h.loadResolvers.length = 0;
  h.pauseResolvers.length = 0;
  h.setDeferPause(false);
});

describe('NativeAudioEngine bridge generation guards', () => {
  it('ignores native events from the previous queue while a new load is pending', async () => {
    const engine = new NativeAudioEngine();
    const events: string[] = [];
    engine.subscribe((event) => events.push(event.type));

    const loadA = engine.load([entry('a')]);
    await resolveLoad(0, { queueLength: 1, index: 0, ended: false });
    await loadA;
    expect(engine.getSnapshot().ended).toBe(false);

    const loadB = engine.load([entry('b'), entry('c')]);
    events.length = 0;

    // Stale events still in flight from queue A while queue B crosses the bridge.
    h.eventHandlers.get('stateChange')?.({ snapshot: h.snapshot({ ended: true }) });
    h.eventHandlers.get('ended')?.({});
    h.eventHandlers.get('progress')?.({ snapshot: h.snapshot({ ended: true }) });
    expect(events).toEqual([]);

    await resolveLoad(1, { queueLength: 2, index: 0, ended: false });
    await loadB;
    expect(engine.getSnapshot()).toMatchObject({ queueLength: 2, ended: false });
  });

  it('ignores an out-of-order pause response carrying the old ended snapshot', async () => {
    const engine = new NativeAudioEngine();

    const loadA = engine.load([entry('a')]);
    await resolveLoad(0, { queueLength: 1, index: 0, ended: false });
    await loadA;

    h.setDeferPause(true);
    const pausePromise = engine.pause();

    const loadB = engine.load([entry('b'), entry('c')]);
    await resolveLoad(1, { queueLength: 2, index: 0, ended: false });
    await loadB;

    // The old pause call resolves after the new queue loaded, still reporting
    // the previous single-entry ended queue. It must not overwrite queue B.
    h.pauseResolvers[0]({
      snapshot: h.snapshot({ queueLength: 1, ended: true, playing: false }),
    });
    await pausePromise;

    expect(engine.getSnapshot()).toMatchObject({
      queueLength: 2,
      ended: false,
    });
  });
});
