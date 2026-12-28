import { useEffect, useState } from 'react';
import { Icon } from './Icon';
import { usePlayer } from '../lib/audio/PlayerProvider';
import { formatSpeed, formatTime } from '../lib/readerHelpers';

const RATE_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2];

function nextRate(current: number): number {
  const normalized = Number.isFinite(current) && current > 0 ? current : 1;
  const idx = RATE_STEPS.findIndex((rate) => Math.abs(rate - normalized) < 0.001);
  return RATE_STEPS[(idx + 1) % RATE_STEPS.length];
}

/**
 * App-wide "now playing" drop-down rendered at the top of the screen whenever
 * the global audio queue is active. Mirrors the OS lock-screen/notification
 * controls (play/pause, prev/next, scrub, speed, stop).
 */
export function GlobalMediaBar({ hidden = false }: { hidden?: boolean }) {
  const {
    snapshot,
    entries,
    currentEntry,
    error,
    toggle,
    next,
    previous,
    seek,
    setRate,
    stop,
    clearError,
  } = usePlayer();
  const [expanded, setExpanded] = useState(false);
  const [scrubbing, setScrubbing] = useState(false);
  const [scrubMs, setScrubMs] = useState(0);

  const active = entries.length > 0 && !snapshot.ended;

  useEffect(() => {
    if (!active) {
      setExpanded(false);
      setScrubbing(false);
    }
  }, [active]);

  if (hidden || !active) return null;

  const meta = currentEntry?.meta ?? {};
  const title =
    (typeof meta.title === 'string' && meta.title.trim() !== '' && meta.title) ||
    currentEntry?.id ||
    'Now playing';
  const subtitleParts = [meta.artist, meta.album]
    .filter((part): part is string => typeof part === 'string' && part.trim() !== '')
    .map((part) => part.trim());
  const subtitle = subtitleParts.length > 0 ? subtitleParts.join(' · ') : 'BornFluent';
  const artworkUrl =
    typeof meta.artworkUrl === 'string' && meta.artworkUrl.trim() !== ''
      ? meta.artworkUrl
      : null;
  const durationMs = Math.max(0, snapshot.durationMs || 0);
  const rawPosition = Math.max(0, snapshot.positionMs || 0);
  const positionMs = scrubbing
    ? Math.min(durationMs || scrubMs, Math.max(0, scrubMs))
    : durationMs > 0
      ? Math.min(durationMs, rawPosition)
      : rawPosition;
  const percent = durationMs > 0 ? Math.min(100, Math.max(0, (positionMs / durationMs) * 100)) : 0;
  const canPrev = snapshot.index > 0;
  const canNext = snapshot.index < entries.length - 1;
  const currentRate = snapshot.rate && snapshot.rate > 0 ? snapshot.rate : 1;

  const commitScrub = (value: number) => {
    setScrubbing(false);
    void seek(Math.max(0, Math.min(durationMs || value, value)));
  };

  return (
    <div
      id="global-media-bar"
      role="region"
      aria-label="Now playing"
      data-playing={snapshot.playing ? 'true' : 'false'}
      data-index={snapshot.index}
      data-queue-length={entries.length}
      data-title={title}
      className="bf-media-enter pointer-events-auto fixed inset-x-0 z-40 mx-auto w-full max-w-2xl px-2.5 sm:px-5"
      style={{ top: 'calc(var(--bf-safe-top) + 0.5rem)' }}
    >
      <div className="overflow-hidden rounded-2xl border border-base-300/70 bg-base-100/95 shadow-[0_18px_40px_-16px_rgb(0_0_0/0.65)] backdrop-blur-xl">
        <div className="flex items-center gap-1.5 p-2">
          <button
            id="global-media-expand"
            type="button"
            onClick={() => setExpanded((value) => !value)}
            aria-label={expanded ? 'Collapse media controls' : 'Expand media controls'}
            aria-expanded={expanded ? 'true' : 'false'}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-xl px-1 py-0.5 text-left transition-colors hover:bg-base-200/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-primary/15 text-primary">
              {artworkUrl ? (
                <img
                  src={artworkUrl}
                  alt=""
                  className="size-full object-cover"
                  onError={(event) => {
                    (event.currentTarget as HTMLImageElement).style.display = 'none';
                  }}
                />
              ) : (
                <Icon name="hero-musical-note" className="size-5" />
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span
                id="global-media-title"
                className="block truncate text-sm font-semibold leading-tight tracking-tight"
              >
                {title}
              </span>
              <span
                id="global-media-subtitle"
                className="block truncate text-[0.68rem] leading-tight text-base-content/55"
              >
                {subtitle}
              </span>
            </span>
            <Icon
              name={expanded ? 'hero-chevron-up' : 'hero-chevron-down'}
              className="size-4 shrink-0 text-base-content/45"
            />
          </button>

          <button
            id="global-media-prev"
            type="button"
            onClick={() => void previous()}
            disabled={!canPrev}
            aria-label="Previous track"
            className="flex size-9 shrink-0 items-center justify-center rounded-full text-base-content/75 transition-colors hover:bg-base-200 hover:text-base-content disabled:cursor-not-allowed disabled:opacity-30"
          >
            <Icon name="hero-backward" className="size-4" />
          </button>

          <button
            id="global-media-toggle"
            type="button"
            onClick={() => void toggle()}
            aria-label={snapshot.playing ? 'Pause' : 'Play'}
            className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-content shadow-md transition-all duration-150 hover:brightness-105 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <Icon name={snapshot.playing ? 'hero-pause' : 'hero-play'} className="size-5" />
          </button>

          <button
            id="global-media-next"
            type="button"
            onClick={() => void next()}
            disabled={!canNext}
            aria-label="Next track"
            className="flex size-9 shrink-0 items-center justify-center rounded-full text-base-content/75 transition-colors hover:bg-base-200 hover:text-base-content disabled:cursor-not-allowed disabled:opacity-30"
          >
            <Icon name="hero-forward" className="size-4" />
          </button>

          <button
            id="global-media-stop"
            type="button"
            onClick={() => {
              clearError();
              void stop();
            }}
            aria-label="Stop playback"
            className="flex size-8 shrink-0 items-center justify-center rounded-full text-base-content/50 transition-colors hover:bg-base-200 hover:text-base-content"
          >
            <Icon name="hero-x-mark" className="size-4" />
          </button>
        </div>

        <div className="h-0.5 w-full bg-base-300/40" aria-hidden="true">
          <div className="h-full bg-primary transition-[width] duration-150" style={{ width: `${percent}%` }} />
        </div>

        {expanded && (
          <div className="space-y-2 border-t border-base-300/50 px-3 pb-3 pt-2.5">
            <input
              id="global-media-seek"
              type="range"
              min={0}
              max={Math.max(1, Math.round(durationMs))}
              step={100}
              value={Math.round(positionMs)}
              disabled={durationMs <= 0}
              aria-label="Seek"
              onChange={(event) => {
                const value = Number(event.target.value);
                setScrubbing(true);
                setScrubMs(value);
              }}
              onPointerUp={(event) => {
                if (scrubbing) {
                  commitScrub(Number((event.currentTarget as HTMLInputElement).value));
                }
              }}
              onMouseUp={(event) => {
                if (scrubbing) {
                  commitScrub(Number((event.currentTarget as HTMLInputElement).value));
                }
              }}
              onTouchEnd={(event) => {
                if (scrubbing) {
                  commitScrub(Number((event.currentTarget as HTMLInputElement).value));
                }
              }}
              onKeyUp={(event) => {
                if (scrubbing) {
                  commitScrub(Number((event.currentTarget as HTMLInputElement).value));
                }
              }}
              onBlur={(event) => {
                if (scrubbing) {
                  commitScrub(Number((event.currentTarget as HTMLInputElement).value));
                }
              }}
              className="h-2 w-full cursor-pointer accent-primary disabled:cursor-not-allowed disabled:opacity-40"
            />
            <div className="flex items-center justify-between gap-2 text-[0.68rem] font-medium tabular-nums text-base-content/55">
              <span id="global-media-position">{formatTime(positionMs)}</span>
              <div className="flex items-center gap-2">
                <span id="global-media-queue-position">
                  {snapshot.index + 1}/{entries.length}
                </span>
                <button
                  id="global-media-rate"
                  type="button"
                  onClick={() => void setRate(nextRate(currentRate))}
                  aria-label="Change playback speed"
                  className="rounded-full border border-base-300/70 bg-base-200/50 px-2 py-0.5 text-[0.68rem] font-semibold tabular-nums text-primary transition-colors hover:bg-base-300"
                >
                  {formatSpeed(currentRate)}×
                </button>
              </div>
              <span id="global-media-duration">{formatTime(durationMs)}</span>
            </div>
            {snapshot.buffering && (
              <p id="global-media-buffering" className="text-[0.68rem] text-primary">
                Buffering…
              </p>
            )}
            {error && (
              <p id="global-media-error" role="alert" className="text-[0.68rem] text-error">
                {error}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
