import type {
  AudioEngine,
  EngineEvent,
  EngineSnapshot,
  QueueEntry,
} from '../lib/audio/engine';

const emptySnapshot = (): EngineSnapshot => ({
  playing: false,
  buffering: false,
  index: 0,
  positionMs: 0,
  durationMs: 0,
  gapRemainingMs: 0,
  rate: 1,
  queueLength: 0,
  ended: false,
});

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export interface DeferredTestEngine extends AudioEngine {
  /** Simulate the current queue reaching its natural end at `index` (default last). */
  finish(index?: number): void;
  /** Resolve once all pending load() promises have settled. */
  settle(): Promise<void>;
}

/**
 * Minimal AudioEngine whose load() crosses a real async boundary before its
 * snapshot updates, matching the native Capacitor bridge (NativeAudioEngine)
 * rather than WebAudioEngine's synchronous statechange emission.
 */
export function createDeferredEngine(
  opts: { loadDelayMs?: number; pauseDelayMs?: number } = {},
): DeferredTestEngine {
  const loadDelayMs = opts.loadDelayMs ?? 15;
  const pauseDelayMs = opts.pauseDelayMs ?? 0;
  const listeners = new Set<(event: EngineEvent) => void>();
  let entries: QueueEntry[] = [];
  let snapshot: EngineSnapshot = emptySnapshot();
  let pending: Promise<void> = Promise.resolve();

  const emit = (event: EngineEvent) => {
    for (const listener of Array.from(listeners)) listener(event);
  };

  const update = (patch: Partial<EngineSnapshot>, type: 'statechange' | 'progress' = 'statechange') => {
    snapshot = { ...snapshot, ...patch };
    emit({ type, snapshot });
  };

  const engine: DeferredTestEngine = {
    kind: 'native',
    load(nextEntries, startIndex = 0) {
      const run = (async () => {
        // Native bridge: callers can render while this promise is in flight and
        // the previous snapshot (e.g. ended:true) is still current.
        await delay(loadDelayMs);
        entries = nextEntries.slice();
        const index = Math.max(
          0,
          Math.min(startIndex, Math.max(0, entries.length - 1)),
        );
        update({
          playing: false,
          buffering: false,
          index,
          positionMs: 0,
          durationMs: 0,
          gapRemainingMs: 0,
          queueLength: entries.length,
          ended: entries.length === 0,
        });
      })();
      pending = pending.then(() => run).catch(() => undefined);
      return run;
    },
    async play() {
      if (entries.length === 0) return;
      update({ playing: true, ended: false });
    },
    async pause() {
      if (pauseDelayMs > 0) await delay(pauseDelayMs);
      update({ playing: false });
    },
    async seek(positionMs) {
      update({ positionMs }, 'progress');
    },
    async setRate(rate) {
      update({ rate });
    },
    async next() {},
    async previous() {},
    getSnapshot() {
      return snapshot;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    destroy() {
      listeners.clear();
    },
    finish(index = entries.length - 1) {
      if (entries.length === 0) return;
      snapshot = {
        ...snapshot,
        index: Math.max(0, Math.min(index, entries.length - 1)),
        playing: false,
        ended: true,
        queueLength: entries.length,
      };
      emit({ type: 'progress', snapshot });
      emit({ type: 'ended' });
      emit({ type: 'statechange', snapshot });
    },
    async settle() {
      await pending;
    },
  };

  return engine;
}
