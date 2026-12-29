import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { resolveMediaMock } = vi.hoisted(() => ({
  resolveMediaMock: vi.fn(),
}));

vi.mock('../mediaStore', () => ({
  resolveMedia: resolveMediaMock,
}));

import {
  cancelAllPreloads,
  cancelPreload,
  preloadClipKey,
  preloadedClipCount,
  preloadedClipKeys,
  stopClip,
} from './clipPlayer';

function resolved(key: string) {
  return { webUrl: `blob:${key}`, nativeUrl: `file://${key}`, cached: true, key };
}

beforeEach(() => {
  vi.clearAllMocks();
  cancelAllPreloads();
});

afterEach(() => {
  cancelAllPreloads();
});

describe('clipPlayer preloading', () => {
  it('warms media during idle, dedupes repeats, and cancels cleanly', async () => {
    resolveMediaMock.mockImplementation(async (key: string) => resolved(key));
    const first = await preloadClipKey('seed/audio/next.mp3');
    expect(first).toBe(true);
    expect(resolveMediaMock).toHaveBeenCalledTimes(1);
    expect(resolveMediaMock).toHaveBeenCalledWith('seed/audio/next.mp3');
    expect(preloadedClipKeys()).toContain('seed/audio/next.mp3');
    expect(preloadedClipCount()).toBe(1);

    // Repeat preload reuses the warmed entry.
    expect(await preloadClipKey('seed/audio/next.mp3')).toBe(true);
    expect(resolveMediaMock).toHaveBeenCalledTimes(1);

    // Offline-cached resolution path is reused (resolveMedia handles cache).
    resolveMediaMock.mockImplementationOnce(async (key: string) => ({
      webUrl: `blob:cached-${key}`,
      nativeUrl: `file:${key}`,
      cached: true,
      key,
    }));
    expect(await preloadClipKey('seed/audio/cached.mp3')).toBe(true);

    cancelPreload('seed/audio/next.mp3');
    expect(preloadedClipKeys()).not.toContain('seed/audio/next.mp3');
    expect(preloadedClipKeys()).toContain('seed/audio/cached.mp3');

    stopClip();
    expect(preloadedClipCount()).toBe(0);
  });

  it('cancels an in-flight preload authoritatively after resolveMedia resolves', async () => {
    let release!: (value: ReturnType<typeof resolved>) => void;
    const gate = new Promise<ReturnType<typeof resolved>>((resolve) => {
      release = resolve;
    });
    resolveMediaMock.mockImplementationOnce(() => gate);
    const inFlight = preloadClipKey('seed/audio/late.mp3');
    cancelAllPreloads();
    release(resolved('seed/audio/late.mp3'));
    expect(await inFlight).toBe(false);
    expect(preloadedClipCount()).toBe(0);
    expect(preloadedClipKeys()).not.toContain('seed/audio/late.mp3');

    let releaseStop!: (value: ReturnType<typeof resolved>) => void;
    const stopGate = new Promise<ReturnType<typeof resolved>>((resolve) => {
      releaseStop = resolve;
    });
    resolveMediaMock.mockImplementationOnce(() => stopGate);
    const stopped = preloadClipKey('seed/audio/stopped.mp3');
    stopClip();
    releaseStop(resolved('seed/audio/stopped.mp3'));
    expect(await stopped).toBe(false);
    expect(preloadedClipCount()).toBe(0);
  });

  it('dedupes in-flight preloads and respects abort signals', async () => {
    let release!: (value: ReturnType<typeof resolved>) => void;
    const gate = new Promise<ReturnType<typeof resolved>>((resolve) => {
      release = resolve;
    });
    resolveMediaMock.mockImplementationOnce(() => gate);
    const controller = new AbortController();
    const a = preloadClipKey('seed/audio/slow.mp3', { signal: controller.signal });
    const b = preloadClipKey('seed/audio/slow.mp3');
    expect(resolveMediaMock).toHaveBeenCalledTimes(1);
    controller.abort();
    release(resolved('seed/audio/slow.mp3'));
    expect(await a).toBe(false);
    expect(await b).toBe(false);
    expect(preloadedClipKeys()).not.toContain('seed/audio/slow.mp3');

    // Already-aborted calls never resolve media.
    resolveMediaMock.mockClear();
    const aborted = new AbortController();
    aborted.abort();
    expect(await preloadClipKey('seed/audio/never.mp3', { signal: aborted.signal })).toBe(false);
    expect(resolveMediaMock).not.toHaveBeenCalled();
    expect(await preloadClipKey('')).toBe(false);
  });
});
