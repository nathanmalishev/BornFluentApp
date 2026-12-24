import { useEffect, useMemo, useRef, useState } from 'react';
import type { F0Contour, F0Point } from './f0';
import type { PracticeChartPayload, PracticeChartSpan, PracticeExpectedShape } from './practiceTypes';

const CHART_WIDTH = 640;
const CHART_HEIGHT = 200;
const CHART_MARGIN = { left: 44, right: 16, top: 36, bottom: 28 };

export interface RecordingDetail {
  blobUrl: string;
  durationMs: number;
  mime?: string;
  size?: number;
}

export interface PitchChartProps {
  payload: PracticeChartPayload | null;
  actualContour?: F0Contour | null;
  recording?: RecordingDetail | null;
  onPlayModel?: () => void;
}

const TONE_LABEL_CLASSES: Record<number, string> = {
  1: 'fill-sky-600 dark:fill-sky-400',
  2: 'fill-emerald-600 dark:fill-emerald-400',
  3: 'fill-amber-600 dark:fill-amber-400',
  4: 'fill-rose-600 dark:fill-rose-400',
};

const ACTUAL_SOLID_GAP_MS = 220;
const ACTUAL_BRIDGED_GAP_MS = 600;

function round1(value: number): number {
  return Math.round(Number(value) * 10) / 10;
}

function expectedShapeFor(
  expected: Record<string, PracticeExpectedShape> | undefined,
  index: unknown,
): PracticeExpectedShape | null {
  if (!expected) return null;
  const record = expected as Record<string, PracticeExpectedShape>;
  return record[String(index)] ?? null;
}

function extractReferencePoints(reference: unknown): F0Point[] {
  if (!reference) return [];
  if (Array.isArray(reference)) return reference as F0Point[];
  if (typeof reference === 'object') {
    const record = reference as Record<string, unknown>;
    if (Array.isArray(record.points)) return record.points as F0Point[];
    if (Array.isArray(record.contour)) return record.contour as F0Point[];
  }
  return [];
}

export function buildActualPaths(
  points: Array<Partial<F0Point>>,
  xFor: (tMs: number) => number,
  yFor: (semitone: number) => number,
  spans: PracticeChartSpan[] = [],
): { solid: string; bridged: string } {
  if (!Array.isArray(points) || points.length === 0) return { solid: '', bridged: '' };

  const solidCommands: string[] = [];
  const bridgeCommands = new Set<string>();
  const voiced: Array<{ tMs: number; x: number; y: number }> = [];
  let currentRun: Array<[number, number]> = [];
  let lastVoiced: { tMs: number; x: number; y: number } | null = null;

  const addBridge = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    bridgeCommands.add(`M ${round1(from.x)} ${round1(from.y)} L ${round1(to.x)} ${round1(to.y)}`);
  };

  const flushSolid = () => {
    if (currentRun.length === 0) return;
    const path = currentRun
      .map(([x, y], index) => `${index === 0 ? 'M' : 'L'} ${round1(x)} ${round1(y)}`)
      .join(' ');
    solidCommands.push(path);
    currentRun = [];
  };

  for (const point of points) {
    if (
      point &&
      point.voiced &&
      point.semitone !== null &&
      point.semitone !== undefined &&
      Number.isFinite(Number(point.semitone))
    ) {
      const tMs = Number(point.t_ms) || 0;
      const x = xFor(tMs);
      const y = yFor(Number(point.semitone));
      const current = { tMs, x, y };
      voiced.push(current);

      if (!lastVoiced) {
        currentRun.push([x, y]);
        lastVoiced = current;
        continue;
      }

      const gapMs = tMs - lastVoiced.tMs;

      if (gapMs <= ACTUAL_SOLID_GAP_MS) {
        currentRun.push([x, y]);
      } else {
        if (gapMs <= ACTUAL_BRIDGED_GAP_MS) addBridge(lastVoiced, current);
        flushSolid();
        currentRun.push([x, y]);
      }

      lastVoiced = current;
    }
  }

  flushSolid();

  // Guarantee every scored syllable has some amber ink: if F0 tracking
  // produced no voiced point inside a span, bridge across it with a dashed
  // line when there is pitch on both sides.
  if (Array.isArray(spans) && spans.length > 0 && voiced.length > 1) {
    for (const span of spans) {
      const startMs = Number(span.start_ms);
      const endMs = Number(span.end_ms);
      if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) continue;

      const covered = voiced.some((point) => point.tMs >= startMs && point.tMs <= endMs);
      if (covered) continue;

      let before: { tMs: number; x: number; y: number } | null = null;
      let after: { tMs: number; x: number; y: number } | null = null;

      for (const point of voiced) {
        if (point.tMs < startMs) before = point;
        if (point.tMs > endMs && !after) after = point;
      }

      if (before && after && after.tMs - before.tMs <= 1800) {
        addBridge(before, after);
      }
    }
  }

  return { solid: solidCommands.join(' '), bridged: [...bridgeCommands].join(' ') };
}

interface PreparedSpan {
  span: PracticeChartSpan;
  xStart: number;
  xEnd: number;
  bandPath: string | null;
  linePath: string | null;
  endPoint: { x: number; y: number } | null;
  label: string;
  labelClass: string;
  labelX: number;
  labelY: number;
}

interface ChartLayout {
  width: number;
  height: number;
  margin: typeof CHART_MARGIN;
  plotWidth: number;
  plotHeight: number;
  duration: number;
  viewStartMs: number;
  viewEndMs: number;
  viewDuration: number;
  yMin: number;
  yMax: number;
  xFor: (tMs: number) => number;
  yFor: (semitone: number) => number;
  spans: PracticeChartSpan[];
  preparedSpans: PreparedSpan[];
  gridMidY: number;
  ticks: Array<{ y: number; label: string }>;
  separatorXs: number[];
  referencePath: string;
  actualSolid: string;
  actualBridged: string;
  summary: string;
  actualError: string | null;
}

function buildLayout(
  payload: PracticeChartPayload | null,
  spans: PracticeChartSpan[],
  actualContour: F0Contour | null | undefined,
  recording: RecordingDetail | null | undefined,
): ChartLayout | null {
  if (!payload || spans.length === 0) return null;

  const lastSpan = spans[spans.length - 1];
  const lastEnd = Number(lastSpan?.end_ms) || 0;
  const duration = Math.max(
    1,
    Number(payload.duration_ms) || 0,
    Number(recording?.durationMs) || 0,
    lastEnd,
  );
  const yRange =
    Array.isArray(payload.y_range) && payload.y_range.length === 2
      ? payload.y_range
      : [-8, 8];

  const actualPoints = Array.isArray(actualContour?.points) ? actualContour?.points ?? [] : [];
  const referencePoints = extractReferencePoints(payload.reference);
  const observedValues = [...actualPoints, ...referencePoints]
    .filter((point) => point && point.voiced && point.semitone !== null && point.semitone !== undefined)
    .map((point) => Number(point.semitone))
    .filter((value) => Number.isFinite(value));

  const minObserved = observedValues.length
    ? Math.floor(Math.min(...observedValues)) - 1
    : yRange[0];
  const maxObserved = observedValues.length
    ? Math.ceil(Math.max(...observedValues)) + 1
    : yRange[1];
  const yMin = Math.min(yRange[0], minObserved);
  const yMax = Math.max(yRange[1], maxObserved);
  const plotWidth = CHART_WIDTH - CHART_MARGIN.left - CHART_MARGIN.right;
  const plotHeight = CHART_HEIGHT - CHART_MARGIN.top - CHART_MARGIN.bottom;

  // Zoom the visible timeline to the scored speech region (with a little
  // padding) so sentence syllables and short words use the full chart width.
  const speechStart = spans.reduce((min, span) => {
    const value = Number(span.start_ms);
    return Number.isFinite(value) ? Math.min(min, value) : min;
  }, Number.POSITIVE_INFINITY);
  const speechEnd = spans.reduce((max, span) => {
    const value = Number(span.end_ms);
    return Number.isFinite(value) ? Math.max(max, value) : max;
  }, 0);
  const hasSpeechBounds = Number.isFinite(speechStart) && speechEnd > speechStart;
  const paddingMs = 150;
  const viewStartMs = hasSpeechBounds ? Math.max(0, speechStart - paddingMs) : 0;
  const viewEndMs = hasSpeechBounds ? Math.min(duration, speechEnd + paddingMs) : duration;
  const viewDuration = Math.max(1, viewEndMs - viewStartMs);

  const xFor = (tMs: number) => {
    const clamped = Math.max(viewStartMs, Math.min(viewEndMs, Number(tMs) || 0));
    return CHART_MARGIN.left + ((clamped - viewStartMs) / viewDuration) * plotWidth;
  };
  const yFor = (semitone: number) => {
    const clamped = Math.max(yMin, Math.min(yMax, Number(semitone) || 0));
    const range = yMax === yMin ? 1 : yMax - yMin;
    return CHART_MARGIN.top + ((yMax - clamped) / range) * plotHeight;
  };

  const ticks = [yMin, 0, yMax].map((tick) => ({
    y: yFor(tick),
    label: `${tick > 0 ? '+' : ''}${tick}`,
  }));
  const gridMidY = yFor(0);

  const separatorXs: number[] = [];
  const preparedSpans: PreparedSpan[] = [];
  let spanPosition = 0;

  for (const span of spans) {
    const start = Number(span.start_ms) || 0;
    const end = Number(span.end_ms) || start;
    const xStart = xFor(start);
    const xEnd = xFor(end);
    separatorXs.push(xStart);

    let bandPath: string | null = null;
    let linePath: string | null = null;
    let endPoint: { x: number; y: number } | null = null;

    const shape = expectedShapeFor(payload.expected, span.index);
    if (shape && Array.isArray(shape.line) && shape.line.length > 0) {
      const spanDuration = Math.max(1, end - start);

      if (Array.isArray(shape.band) && shape.band.length > 0) {
        const bandPoints = shape.band.map(([frac, lo, hi]) => {
          const tMs = start + Number(frac) * spanDuration;
          return { x: xFor(tMs), yLo: yFor(Number(lo)), yHi: yFor(Number(hi)) };
        });
        bandPath = [
          ...bandPoints.map(
            (point, index) => `${index === 0 ? 'M' : 'L'} ${round1(point.x)} ${round1(point.yHi)}`,
          ),
          ...[...bandPoints]
            .reverse()
            .map((point) => `L ${round1(point.x)} ${round1(point.yLo)}`),
          'Z',
        ].join(' ');
      }

      const linePoints = shape.line.map(([frac, value]) => {
        const tMs = start + Number(frac) * spanDuration;
        return [xFor(tMs), yFor(Number(value))] as [number, number];
      });
      linePath = linePoints
        .map(([x, y], index) => `${index === 0 ? 'M' : 'L'} ${round1(x)} ${round1(y)}`)
        .join(' ');
      const last = linePoints[linePoints.length - 1];
      endPoint = { x: last[0], y: last[1] };
    }

    const heard = span.heard_tone == null ? '?' : span.heard_tone;
    const label = `${span.hanzi ?? ''} T${span.surface_tone ?? ''}→${heard}`;
    const toneColors = !payload || payload.tone_colors !== false;
    const toneClass =
      toneColors && TONE_LABEL_CLASSES[Number(span.surface_tone)]
        ? TONE_LABEL_CLASSES[Number(span.surface_tone)]
        : 'fill-base-content/70';
    const labelRow = spans.length > 4 ? spanPosition % 2 : 0;
    const labelY = CHART_MARGIN.top - (labelRow === 0 ? 8 : 22);
    const labelX = Math.max(CHART_MARGIN.left + 2, xEnd - 2);

    preparedSpans.push({
      span,
      xStart,
      xEnd,
      bandPath,
      linePath,
      endPoint,
      label,
      labelClass: toneClass,
      labelX,
      labelY,
    });
    spanPosition += 1;
  }

  separatorXs.push(xFor(Number(lastSpan?.end_ms) || 0));

  const actualPaths = buildActualPaths(actualPoints, xFor, yFor, spans);
  const referencePath = buildActualPaths(referencePoints, xFor, yFor).solid;

  const summary =
    spans
      .map(
        (span) =>
          `${span.hanzi} T${span.surface_tone} → heard ${
            span.heard_tone == null ? '?' : span.heard_tone
          }`,
      )
      .join(', ') || 'Tone chart';

  const actualError = actualContour
    ? actualContour.error ||
      (Array.isArray(actualContour.points) &&
      actualContour.points.some((point) => point && point.voiced && point.semitone != null)
        ? null
        : 'no_pitch')
    : null;

  return {
    width: CHART_WIDTH,
    height: CHART_HEIGHT,
    margin: CHART_MARGIN,
    plotWidth,
    plotHeight,
    duration,
    viewStartMs,
    viewEndMs,
    viewDuration,
    yMin,
    yMax,
    xFor,
    yFor,
    spans,
    preparedSpans,
    gridMidY,
    ticks,
    separatorXs,
    referencePath,
    actualSolid: actualPaths.solid,
    actualBridged: actualPaths.bridged,
    summary,
    actualError,
  };
}

export function PitchChart({ payload, actualContour, recording, onPlayModel }: PitchChartProps) {
  const spans = useMemo(
    () => (payload && Array.isArray(payload.spans) ? payload.spans : []),
    [payload],
  );
  const layout = useMemo(
    () => buildLayout(payload, spans, actualContour, recording),
    [payload, spans, actualContour, recording?.durationMs],
  );

  const [playing, setPlaying] = useState(false);
  const [currentMs, setCurrentMs] = useState(0);
  const [revealActive, setRevealActive] = useState(false);
  const [revealMs, setRevealMs] = useState(0);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const playingRef = useRef(false);
  const revealRef = useRef(false);
  const sliceEndMsRef = useRef<number | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const reducedMotionRef = useRef(false);
  const layoutRef = useRef<ChartLayout | null>(layout);
  layoutRef.current = layout;
  const seekToSpanRef = useRef<(span: PracticeChartSpan, play: boolean) => void>(() => undefined);

  const hasAudio = Boolean(recording?.blobUrl);
  const blobUrl = recording?.blobUrl || '';

  useEffect(() => {
    try {
      reducedMotionRef.current = Boolean(
        window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      );
    } catch {
      reducedMotionRef.current = false;
    }
  }, []);

  function stopRaf() {
    if (rafIdRef.current != null) {
      if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafIdRef.current);
      else clearTimeout(rafIdRef.current as unknown as ReturnType<typeof setTimeout>);
      rafIdRef.current = null;
    }
  }

  function scheduleFrame(callback: (time: number) => void): number {
    if (typeof requestAnimationFrame === 'function') return requestAnimationFrame(callback);
    return window.setTimeout(() => callback(performance.now()), 50) as unknown as number;
  }

  function resetPlaybackState() {
    playingRef.current = false;
    revealRef.current = false;
    sliceEndMsRef.current = null;
    stopRaf();
    setPlaying(false);
    setRevealActive(false);
    setCurrentMs(0);
    setRevealMs(0);
  }

  function handleEndedOrPause() {
    playingRef.current = false;
    revealRef.current = false;
    sliceEndMsRef.current = null;
    stopRaf();
    setPlaying(false);
    setRevealActive(false);
  }

  // Own a single Audio element for the recording (matches reference setupAudio).
  useEffect(() => {
    if (typeof Audio === 'undefined') return;
    const audio = new Audio();
    audio.preload = 'auto';
    const onEnded = () => handleEndedOrPause();
    const onPause = () => handleEndedOrPause();
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('pause', onPause);
    audioRef.current = audio;
    return () => {
      stopRaf();
      try {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      } catch {
        /* ignore */
      }
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('pause', onPause);
      audioRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    resetPlaybackState();
    if (!blobUrl) {
      try {
        if (audio.getAttribute('src')) {
          audio.pause();
          audio.removeAttribute('src');
          audio.load();
        }
      } catch {
        /* ignore */
      }
      return;
    }
    if (audio.getAttribute('src') !== blobUrl) {
      audio.src = blobUrl;
      try {
        audio.load();
      } catch {
        /* ignore */
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blobUrl]);

  // Reset playback when the chart payload switches to a different attempt.
  useEffect(() => {
    resetPlaybackState();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payload?.attempt_id]);

  function startRaf() {
    stopRaf();
    const tick = () => {
      const audio = audioRef.current;
      if (!audio) return;
      const tMs = (audio.currentTime || 0) * 1000;
      if (sliceEndMsRef.current != null && tMs >= sliceEndMsRef.current) {
        sliceEndMsRef.current = null;
        try {
          audio.pause();
        } catch {
          /* ignore */
        }
        playingRef.current = false;
        revealRef.current = false;
        setPlaying(false);
        setRevealActive(false);
        stopRaf();
        return;
      }
      if (!playingRef.current) return;
      setCurrentMs(tMs);
      if (revealRef.current) setRevealMs(tMs);
      rafIdRef.current = scheduleFrame(tick);
    };
    rafIdRef.current = scheduleFrame(tick);
  }

  function togglePlay() {
    const audio = audioRef.current;
    if (!audio || !hasAudio) return;
    if (playingRef.current) {
      try {
        audio.pause();
      } catch {
        /* ignore */
      }
      playingRef.current = false;
      revealRef.current = false;
      stopRaf();
      setPlaying(false);
      setRevealActive(false);
      return;
    }
    sliceEndMsRef.current = null;
    const startMs = Math.max(0, (audio.currentTime || 0) * 1000);
    setRevealMs(startMs);
    const reveal = !reducedMotionRef.current;
    revealRef.current = reveal;
    setRevealActive(reveal);
    playingRef.current = true;
    setPlaying(true);
    const promise = audio.play();
    if (promise && typeof (promise as Promise<void>).catch === 'function') {
      (promise as Promise<void>).catch(() => {
        playingRef.current = false;
        revealRef.current = false;
        stopRaf();
        setPlaying(false);
        setRevealActive(false);
      });
    }
    startRaf();
  }

  function seekToMs(tMs: number, play: boolean) {
    if (!hasAudio) return;
    const audio = audioRef.current;
    if (!audio) return;
    const chart = layoutRef.current;
    const duration = chart ? chart.duration : 1;
    const clamped = Math.max(0, Math.min(duration, tMs));
    try {
      audio.currentTime = clamped / 1000;
    } catch {
      /* ignore seek errors before metadata loaded */
    }
    setRevealMs(clamped);
    setCurrentMs(clamped);
    if (play) {
      sliceEndMsRef.current = null;
      const reveal = !reducedMotionRef.current;
      revealRef.current = reveal;
      setRevealActive(reveal);
      playingRef.current = true;
      setPlaying(true);
      const promise = audio.play();
      if (promise && typeof (promise as Promise<void>).catch === 'function') {
        (promise as Promise<void>).catch(() => {
          playingRef.current = false;
          revealRef.current = false;
          stopRaf();
          setPlaying(false);
          setRevealActive(false);
        });
      }
      startRaf();
    } else {
      revealRef.current = false;
      setRevealActive(false);
    }
  }

  function seekToSpan(span: PracticeChartSpan, play: boolean) {
    if (!hasAudio) return;
    const audio = audioRef.current;
    if (!audio) return;
    const startMs = Number(span.start_ms) || 0;
    const endMs = Number(span.end_ms) || startMs;
    if (playingRef.current) {
      try {
        audio.pause();
      } catch {
        /* ignore */
      }
      stopRaf();
      playingRef.current = false;
      setPlaying(false);
    }
    try {
      audio.currentTime = startMs / 1000;
    } catch {
      /* ignore */
    }
    setRevealMs(startMs);
    setCurrentMs(startMs);
    if (play) {
      sliceEndMsRef.current = endMs;
      const reveal = !reducedMotionRef.current;
      revealRef.current = reveal;
      setRevealActive(reveal);
      playingRef.current = true;
      setPlaying(true);
      const promise = audio.play();
      if (promise && typeof (promise as Promise<void>).catch === 'function') {
        (promise as Promise<void>).catch(() => {
          playingRef.current = false;
          revealRef.current = false;
          sliceEndMsRef.current = null;
          stopRaf();
          setPlaying(false);
          setRevealActive(false);
        });
      }
      startRaf();
    } else {
      revealRef.current = false;
      setRevealActive(false);
    }
  }

  // Clicking a syllable row or character chip seeks to that span (reference
  // document click listener in practice.js).
  useEffect(() => {
    const onDocClick = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (!target || typeof target.closest !== 'function') return;
      const el = target.closest("[id^='practice-syllable-'], [id^='practice-char-']");
      if (!el) return;
      const match = /^practice-(?:syllable|char)-(\d+)$/.exec(el.id);
      if (!match) return;
      const chart = layoutRef.current;
      if (!chart) return;
      const span = chart.spans.find((candidate) => Number(candidate.index) === Number(match[1]));
      if (!span) return;
      seekToSpanRef.current(span, true);
    };
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, []);

  seekToSpanRef.current = seekToSpan;

  function handleChartClick(event: React.MouseEvent<SVGSVGElement>) {
    const chart = layoutRef.current;
    if (!chart) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    const viewX = ((event.clientX - rect.left) / rect.width) * chart.width;
    const frac = (viewX - CHART_MARGIN.left) / chart.plotWidth;
    const viewSpan = chart.viewEndMs - chart.viewStartMs;
    const tMs = Math.max(
      0,
      Math.min(
        chart.duration,
        chart.viewStartMs + Math.max(0, Math.min(1, frac)) * viewSpan,
      ),
    );
    seekToMs(tMs, false);
  }

  if (!layout) {
    return (
      <p id="practice-chart-placeholder" className="text-xs text-base-content/50">
        Record to see your tone curve.
      </p>
    );
  }

  const clampedMs = playing || revealActive ? Math.max(0, Math.min(layout.duration, currentMs)) : layout.duration;
  let active: { xStart: number; xEnd: number } | null = null;
  if (hasAudio) {
    for (const span of layout.spans) {
      const start = Number(span.start_ms) || 0;
      const end = Number(span.end_ms) || start;
      if (clampedMs >= start && clampedMs < end) {
        active = { xStart: layout.xFor(start), xEnd: layout.xFor(end) };
        break;
      }
    }
    if (!active && layout.spans.length > 0) {
      const last = layout.spans[layout.spans.length - 1];
      const start = Number(last.start_ms) || 0;
      const end = Number(last.end_ms) || start;
      if (clampedMs >= end) active = { xStart: layout.xFor(start), xEnd: layout.xFor(end) };
    }
  }

  const playheadX = layout.xFor(Math.max(0, Math.min(layout.duration, currentMs)));
  const clipWidth =
    reducedMotionRef.current || !revealActive
      ? layout.plotWidth
      : Math.max(0, layout.xFor(revealMs) - CHART_MARGIN.left);
  const statusText = recording && !actualContour ? 'Drawing pitch…' : '';

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <button
          id="practice-play-recording"
          type="button"
          onClick={togglePlay}
          disabled={!hasAudio}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-primary px-3 py-1.5 text-xs font-semibold text-primary-content transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <span data-play-label>{playing ? 'Pause recording' : 'Play recording'}</span>
        </button>
        <button
          id="practice-play-model"
          type="button"
          onClick={onPlayModel}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-base-300 bg-base-100 px-3 py-1.5 text-xs font-semibold text-base-content transition-colors hover:bg-base-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          Play model
        </button>
        <span className="inline-flex items-center gap-1 text-xs text-base-content/55">
          <span className="inline-block h-0.5 w-4 rounded bg-teal-600 dark:bg-teal-300"></span>
          Target
        </span>
        <span className="inline-flex items-center gap-1 text-xs text-base-content/55">
          <span className="inline-block h-0.5 w-4 rounded bg-amber-500 dark:bg-amber-400"></span>
          You
        </span>
        <span id="practice-chart-status" className="text-xs text-base-content/55" aria-live="polite">
          {statusText}
        </span>
      </div>

      <div className="relative mt-2">
        <svg
          id="practice-chart-svg"
          viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
          role="img"
          aria-label={layout.summary}
          className="h-auto w-full touch-manipulation select-none"
          onClick={handleChartClick}
        >
          <defs>
            <clipPath id="practice-actual-clip">
              <rect
                id="practice-actual-clip-rect"
                x={CHART_MARGIN.left}
                y={CHART_MARGIN.top}
                width={round1(clipWidth)}
                height={layout.plotHeight}
              />
            </clipPath>
          </defs>

          <line
            x1={CHART_MARGIN.left}
            x2={CHART_MARGIN.left + layout.plotWidth}
            y1={layout.gridMidY}
            y2={layout.gridMidY}
            className="stroke-base-300/70"
            strokeWidth={1}
            strokeDasharray="2 3"
          />

          {layout.ticks.map((tick, index) => (
            <text
              key={index}
              x={CHART_MARGIN.left - 6}
              y={tick.y + 3}
              textAnchor="end"
              className="fill-base-content/50 text-[9px]"
            >
              {tick.label}
            </text>
          ))}

          {layout.separatorXs.map((x, index) => (
            <line
              key={index}
              x1={x}
              x2={x}
              y1={CHART_MARGIN.top}
              y2={CHART_MARGIN.top + layout.plotHeight}
              className="stroke-base-300/50"
              strokeWidth={1}
            />
          ))}

          {layout.referencePath && (
            <path
              id="practice-reference-curve"
              d={layout.referencePath}
              fill="none"
              className="stroke-violet-500/70 dark:stroke-violet-300/70"
              strokeWidth={1.5}
              strokeDasharray="3 3"
              strokeLinecap="round"
            />
          )}

          <rect
            id="practice-active-span"
            x={active ? round1(active.xStart) : CHART_MARGIN.left}
            y={CHART_MARGIN.top}
            width={active ? round1(Math.max(2, active.xEnd - active.xStart)) : 0}
            height={layout.plotHeight}
            className="fill-primary/10 stroke-primary/40"
            strokeWidth={1}
            rx={4}
          />

          {layout.preparedSpans.map((prepared, index) => (
            <g key={`expected-${prepared.span.index ?? index}`}>
              {prepared.bandPath && (
                <path d={prepared.bandPath} className="fill-teal-500/15" />
              )}
              {prepared.linePath && (
                <path
                  d={prepared.linePath}
                  fill="none"
                  className="stroke-teal-600 dark:stroke-teal-300"
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  strokeLinecap="round"
                />
              )}
              {prepared.endPoint && (
                <circle
                  cx={round1(prepared.endPoint.x)}
                  cy={round1(prepared.endPoint.y)}
                  r={3.5}
                  className="fill-teal-600 dark:fill-teal-300"
                />
              )}
            </g>
          ))}

          {(layout.actualSolid || layout.actualBridged) && (
            <g clipPath="url(#practice-actual-clip)">
              {layout.actualBridged && (
                <path
                  id="practice-actual-bridge"
                  d={layout.actualBridged}
                  fill="none"
                  className="stroke-amber-500/60 dark:stroke-amber-400/60"
                  strokeWidth={1.8}
                  strokeDasharray="3 4"
                  strokeLinecap="round"
                />
              )}
              {layout.actualSolid && (
                <path
                  id="practice-actual-curve"
                  d={layout.actualSolid}
                  fill="none"
                  className="stroke-amber-500 dark:stroke-amber-400"
                  strokeWidth={2.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
            </g>
          )}

          {layout.preparedSpans.map((prepared, index) => (
            <text
              key={`label-${prepared.span.index ?? index}`}
              x={prepared.labelX}
              y={prepared.labelY}
              textAnchor="end"
              className={`${prepared.labelClass} text-[10px]`}
            >
              {prepared.label}
            </text>
          ))}

          <line
            id="practice-playhead"
            x1={round1(playheadX)}
            x2={round1(playheadX)}
            y1={CHART_MARGIN.top}
            y2={CHART_MARGIN.top + layout.plotHeight}
            className="stroke-primary"
            strokeWidth={1.5}
          />
        </svg>
      </div>

      <p
        id="practice-chart-fallback"
        className={
          layout.actualError
            ? 'mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-xs text-amber-800 dark:text-amber-200'
            : 'mt-2 hidden rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-xs text-amber-800 dark:text-amber-200'
        }
      >
        {layout.actualError
          ? 'Pitch curve unavailable for this recording — showing text feedback only.'
          : ''}
      </p>

      <div id="practice-chart-sr" className="sr-only">
        <table>
          <caption>Tone targets and heard tones</caption>
          <thead>
            <tr>
              <th>Syllable</th>
              <th>Target</th>
              <th>Heard</th>
              <th>Outcome</th>
            </tr>
          </thead>
          <tbody>
            {layout.spans.map((span, index) => {
              const heard =
                span.heard_tone == null ? 'unclear' : `tone ${span.heard_tone}`;
              return (
                <tr key={index}>
                  <td>{span.hanzi}</td>
                  <td>T{span.surface_tone}</td>
                  <td>{heard}</td>
                  <td>{span.policy_outcome || ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
