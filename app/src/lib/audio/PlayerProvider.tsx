import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  createAudioEngine,
  type AudioEngine,
  type EngineSnapshot,
  type QueueEntry,
} from './engine';

export interface PlayerContextValue {
  snapshot: EngineSnapshot;
  entries: QueueEntry[];
  currentEntry: QueueEntry | null;
  error: string | null;
  ready: boolean;
  playQueue: (entries: QueueEntry[], startIndex?: number, opts?: { rate?: number; autoplay?: boolean }) => Promise<void>;
  play: () => Promise<void>;
  pause: () => Promise<void>;
  toggle: () => Promise<void>;
  seek: (positionMs: number) => Promise<void>;
  setRate: (rate: number) => Promise<void>;
  next: () => Promise<void>;
  previous: () => Promise<void>;
  stop: () => Promise<void>;
  clearError: () => void;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

const initialSnapshot: EngineSnapshot = {
  playing: false,
  buffering: false,
  index: 0,
  positionMs: 0,
  durationMs: 0,
  gapRemainingMs: 0,
  rate: 1,
  queueLength: 0,
  ended: false,
};

export function PlayerProvider({ children }: { children: ReactNode }) {
  const engineRef = useRef<AudioEngine | null>(null);
  /** Guards async engine continuations from updating state after unmount/jsdom teardown. */
  const mountedRef = useRef(true);
  /** Monotonic token so late playQueue/stop continuations cannot clobber a newer queue. */
  const queueOpRef = useRef(0);
  const [snapshot, setSnapshot] = useState<EngineSnapshot>(initialSnapshot);
  const [entries, setEntries] = useState<QueueEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    mountedRef.current = true;
    const engine = createAudioEngine();
    engineRef.current = engine;
    setSnapshot(engine.getSnapshot());
    setReady(true);
    const unsub = engine.subscribe((event) => {
      if (!mountedRef.current) return;
      if (event.type === 'statechange' || event.type === 'progress') {
        setSnapshot(event.snapshot);
      } else if (event.type === 'error') {
        setError(event.message);
      } else if (event.type === 'ended') {
        setSnapshot((s) => ({ ...s, playing: false, ended: true }));
      }
    });
    return () => {
      mountedRef.current = false;
      unsub();
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  const playQueue = useCallback(
    async (nextEntries: QueueEntry[], startIndex = 0, opts: { rate?: number; autoplay?: boolean } = {}) => {
      const engine = engineRef.current;
      if (!engine || !mountedRef.current) return;
      const op = ++queueOpRef.current;
      setError(null);
      const safeIndex = Math.max(
        0,
        Math.min(startIndex, Math.max(0, nextEntries.length - 1)),
      );
      const currentRate = engine.getSnapshot().rate || 1;
      // Publish the new entries and a reset snapshot in one synchronous batch
      // before awaiting the engine. On native, loading crosses the async
      // Capacitor bridge, so the previous queue's snapshot (e.g. `ended: true`
      // after exiting/finishing a queue) would otherwise be briefly paired with
      // the new entries. CarModePage treats that stale `ended` as the new queue
      // finishing and bounces straight back to the story-selection step.
      setEntries(nextEntries);
      setSnapshot({
        ...initialSnapshot,
        index: safeIndex,
        rate: typeof opts.rate === 'number' ? opts.rate : currentRate,
        queueLength: nextEntries.length,
        ended: nextEntries.length === 0,
      });
      await engine.load(nextEntries, startIndex);
      if (!mountedRef.current || op !== queueOpRef.current) return;
      if (typeof opts.rate === 'number') {
        await engine.setRate(opts.rate);
        if (!mountedRef.current || op !== queueOpRef.current) return;
      }
      setSnapshot(engine.getSnapshot());
      if (opts.autoplay !== false) {
        await engine.play();
        if (!mountedRef.current || op !== queueOpRef.current) return;
        setSnapshot(engine.getSnapshot());
      }
    },
    [],
  );

  const play = useCallback(async () => {
    setError(null);
    await engineRef.current?.play();
  }, []);

  const pause = useCallback(async () => {
    await engineRef.current?.pause();
  }, []);

  const toggle = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine) return;
    if (engine.getSnapshot().playing) await engine.pause();
    else await engine.play();
  }, []);

  const seek = useCallback(async (positionMs: number) => {
    await engineRef.current?.seek(positionMs);
  }, []);

  const setRate = useCallback(async (rate: number) => {
    await engineRef.current?.setRate(rate);
  }, []);

  const next = useCallback(async () => {
    await engineRef.current?.next();
  }, []);

  const previous = useCallback(async () => {
    await engineRef.current?.previous();
  }, []);

  const stop = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine || !mountedRef.current) return;
    const op = ++queueOpRef.current;
    const currentRate = engine.getSnapshot().rate || 1;
    // Clear the provider queue immediately and cancel any in-flight playQueue;
    // otherwise a late stop() bridge round-trip could load [] after a newly
    // started queue or publish the old queue's ended snapshot.
    setEntries([]);
    setSnapshot({
      ...initialSnapshot,
      rate: currentRate,
      ended: true,
    });
    await engine.pause();
    if (!mountedRef.current || op !== queueOpRef.current) return;
    await engine.load([], 0);
    if (!mountedRef.current || op !== queueOpRef.current) return;
    setSnapshot(engine.getSnapshot());
  }, []);

  const currentEntry = entries[snapshot.index] ?? null;

  const value = useMemo<PlayerContextValue>(
    () => ({
      snapshot,
      entries,
      currentEntry,
      error,
      ready,
      playQueue,
      play,
      pause,
      toggle,
      seek,
      setRate,
      next,
      previous,
      stop,
      clearError: () => setError(null),
    }),
    [snapshot, entries, currentEntry, error, ready, playQueue, play, pause, toggle, seek, setRate, next, previous, stop],
  );

  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>;
}

export function usePlayer(): PlayerContextValue {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error('usePlayer must be used within PlayerProvider');
  return ctx;
}
