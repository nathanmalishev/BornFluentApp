// Client-side F0 extraction for the tone chart.
//
// TypeScript port of the reference `assets/js/practice/f0.js`: the recorded
// Blob is decoded with AudioContext.decodeAudioData, downmixed to mono,
// resampled to ~16 kHz, and tracked with a compact YIN autocorrelation
// implementation. Output is normalized to semitones relative to the speaker's
// median F0; raw Hz is never shown to learners.

export const DEFAULT_F0_OPTIONS = {
  targetSampleRate: 16000,
  frameSize: 1024,
  hopMs: 20,
  fmin: 65,
  fmax: 500,
  clarityThreshold: 0.4,
  rmsThreshold: 0.0025,
  rmsRelativeGate: 0.025,
  maxPoints: 400,
  maxSemitones: 12,
  smoothingWindow: 2,
};

export interface F0Options {
  targetSampleRate?: number;
  frameSize?: number;
  hopMs?: number;
  fmin?: number;
  fmax?: number;
  clarityThreshold?: number;
  rmsThreshold?: number;
  rmsRelativeGate?: number;
  maxPoints?: number;
  maxSemitones?: number;
  smoothingWindow?: number;
}

export interface F0Point {
  t_ms: number;
  semitone: number | null;
  voiced: boolean;
}

export interface F0Contour {
  points: F0Point[];
  medianHz: number | null;
  voicedRatio: number;
  error: string | null;
}

interface F0Settings {
  targetSampleRate: number;
  frameSize: number;
  hopMs: number;
  fmin: number;
  fmax: number;
  clarityThreshold: number;
  rmsThreshold: number;
  rmsRelativeGate: number;
  maxPoints: number;
  maxSemitones: number;
  smoothingWindow: number;
}

interface RawFrame {
  t_ms: number;
  voiced: boolean;
  f0Hz: number | null;
  clarity: number;
  rms: number;
}

interface Analysis {
  error?: string;
  settings: F0Settings;
  frameSize?: number;
  hop?: number;
  minLag?: number;
  maxLag?: number;
  frameCount?: number;
  rmsValues?: Float32Array;
  thresholdRms?: number;
  gracePeriodMs?: number;
}

interface DecodedMono {
  samples: Float32Array;
  sampleRate: number;
  originalSampleRate?: number;
  error?: string;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function resampleLinear(samples: Float32Array, sourceRate: number, targetRate: number): Float32Array {
  if (!samples || samples.length === 0) return new Float32Array(0);
  const ratio = sourceRate / targetRate;
  const newLength = Math.max(1, Math.round(samples.length / ratio));
  const out = new Float32Array(newLength);

  for (let i = 0; i < newLength; i++) {
    const pos = i * ratio;
    const i0 = Math.min(Math.floor(pos), samples.length - 1);
    const i1 = Math.min(i0 + 1, samples.length - 1);
    const frac = pos - i0;
    out[i] = samples[i0] * (1 - frac) + samples[i1] * frac;
  }

  return out;
}

export async function decodeBlobToMono(blob: Blob, targetSampleRate = 16000): Promise<DecodedMono> {
  const failure = (error: string): DecodedMono => ({ samples: new Float32Array(0), sampleRate: 0, error });

  try {
    if (!blob) return failure('missing_blob');
    if (blob.size === 0) return failure('empty_blob');
    if (typeof window === 'undefined') return failure('no_audio_context');

    const w = window as unknown as {
      AudioContext?: new () => any;
      webkitAudioContext?: new () => any;
    };
    const AudioContextCtor = w.AudioContext || w.webkitAudioContext;
    if (!AudioContextCtor) return failure('no_audio_context');

    const ctx = new AudioContextCtor();
    let decoded: any = null;

    try {
      const arrayBuffer = await blob.arrayBuffer();
      decoded = await new Promise((resolve, reject) => {
        let settled = false;
        const ok = (buffer: any) => {
          if (!settled) {
            settled = true;
            resolve(buffer);
          }
        };
        const fail = (error: any) => {
          if (!settled) {
            settled = true;
            reject(error);
          }
        };

        try {
          const maybePromise = ctx.decodeAudioData(arrayBuffer, ok, fail);
          if (maybePromise && typeof maybePromise.then === 'function') {
            maybePromise.then(ok).catch(fail);
          }
        } catch (error) {
          fail(error);
        }
      });
    } finally {
      try {
        if (typeof ctx.close === 'function') ctx.close();
      } catch {
        /* ignore close failures */
      }
    }

    if (!decoded || decoded.length === 0 || decoded.duration <= 0) {
      return failure('empty_audio');
    }

    const channels = Math.max(1, decoded.numberOfChannels || 1);
    const length = decoded.length;
    const mono = new Float32Array(length);

    for (let channel = 0; channel < channels; channel++) {
      const data = decoded.getChannelData(channel);
      for (let i = 0; i < length; i++) mono[i] += data[i] / channels;
    }

    const sourceRate = decoded.sampleRate;
    const rate = targetSampleRate || sourceRate;
    const samples = Math.abs(sourceRate - rate) > 1 ? resampleLinear(mono, sourceRate, rate) : mono;

    return { samples, sampleRate: rate, originalSampleRate: sourceRate };
  } catch {
    return failure('decode_failed');
  }
}

function createAnalysis(samples: Float32Array, sampleRate: number, opts?: F0Options): Analysis {
  const settings: F0Settings = { ...DEFAULT_F0_OPTIONS, ...(opts || {}) };

  if (!samples || samples.length === 0) {
    return { error: 'empty_samples', settings };
  }

  const frameSize = Math.min(settings.frameSize, samples.length);
  const hop = Math.max(1, Math.round((sampleRate * settings.hopMs) / 1000));
  const minLag = Math.max(2, Math.floor(sampleRate / settings.fmax));
  const maxLag = Math.min(frameSize - 2, Math.ceil(sampleRate / settings.fmin));

  if (samples.length < frameSize || maxLag <= minLag || frameSize - maxLag < 16) {
    return { error: 'too_short', settings };
  }

  const frameCount = Math.floor((samples.length - frameSize) / hop) + 1;
  const rmsValues = new Float32Array(frameCount);
  let maxRms = 0;

  for (let frame = 0; frame < frameCount; frame++) {
    const offset = frame * hop;
    let sum = 0;

    for (let i = 0; i < frameSize; i++) {
      const value = samples[offset + i];
      sum += value * value;
    }

    const rms = Math.sqrt(sum / frameSize);
    rmsValues[frame] = rms;
    if (rms > maxRms) maxRms = rms;
  }

  const thresholdRms = Math.max(settings.rmsThreshold, maxRms * (settings.rmsRelativeGate || 0));

  return {
    settings,
    frameSize,
    hop,
    minLag,
    maxLag,
    frameCount,
    rmsValues,
    thresholdRms,
    gracePeriodMs: 40,
  };
}

function analyzeFrame(
  samples: Float32Array,
  offset: number,
  frameSize: number,
  sampleRate: number,
  analysis: Analysis,
): { voiced: boolean; f0Hz: number | null; clarity: number } {
  const minLag = analysis.minLag as number;
  const maxLag = analysis.maxLag as number;
  const settings = analysis.settings;
  const windowSize = frameSize - maxLag;
  const diff = new Float32Array(maxLag + 1);

  for (let tau = 1; tau <= maxLag; tau++) {
    let sum = 0;
    for (let j = 0; j < windowSize; j++) {
      const delta = samples[offset + j] - samples[offset + j + tau];
      sum += delta * delta;
    }
    diff[tau] = sum;
  }

  const cmnd = new Float32Array(maxLag + 1);
  let runningSum = 0;
  cmnd[0] = 1;

  for (let tau = 1; tau <= maxLag; tau++) {
    runningSum += diff[tau];
    cmnd[tau] = runningSum === 0 ? 1 : (diff[tau] * tau) / runningSum;
  }

  let tauEstimate = -1;

  for (let tau = minLag; tau <= maxLag; tau++) {
    if (cmnd[tau] < settings.clarityThreshold) {
      let local = tau;
      while (local + 1 <= maxLag && cmnd[local + 1] < cmnd[local]) local++;
      tauEstimate = local;
      break;
    }
  }

  if (tauEstimate === -1) {
    let minValue = Infinity;
    let minTau = -1;

    for (let tau = minLag; tau <= maxLag; tau++) {
      if (cmnd[tau] < minValue) {
        minValue = cmnd[tau];
        minTau = tau;
      }
    }

    if (minTau === -1 || minValue > 0.65) {
      return { voiced: false, f0Hz: null, clarity: 0 };
    }

    tauEstimate = minTau;
  }

  const clarity = Math.max(0, Math.min(1, 1 - cmnd[tauEstimate]));

  if (clarity < settings.clarityThreshold) {
    return { voiced: false, f0Hz: null, clarity };
  }

  let betterTau = tauEstimate;

  if (tauEstimate > minLag && tauEstimate < maxLag) {
    const s0 = cmnd[tauEstimate - 1];
    const s1 = cmnd[tauEstimate];
    const s2 = cmnd[tauEstimate + 1];
    const denom = 2 * (s0 - 2 * s1 + s2);

    if (Math.abs(denom) > 1e-9) {
      const offsetTau = Math.max(-1, Math.min(1, (s0 - s2) / denom));
      betterTau = tauEstimate + offsetTau;
    }
  }

  const f0Hz = sampleRate / betterTau;

  if (!Number.isFinite(f0Hz) || f0Hz < settings.fmin || f0Hz > settings.fmax) {
    return { voiced: false, f0Hz: null, clarity };
  }

  return { voiced: true, f0Hz, clarity };
}

function collectRawFrames(samples: Float32Array, sampleRate: number, analysis: Analysis): RawFrame[] {
  const frames: RawFrame[] = [];
  const frameSize = analysis.frameSize as number;
  const hop = analysis.hop as number;
  const frameCount = analysis.frameCount as number;
  const rmsValues = analysis.rmsValues as Float32Array;
  const thresholdRms = analysis.thresholdRms as number;
  const settings = analysis.settings;

  for (let frame = 0; frame < frameCount; frame++) {
    const offset = frame * hop;
    const tMs = Math.round(((offset + frameSize / 2) / sampleRate) * 1000);
    const rms = rmsValues[frame];

    if (rms < thresholdRms) {
      frames.push({ t_ms: tMs, voiced: false, f0Hz: null, clarity: 0, rms });
      continue;
    }

    const result = analyzeFrame(samples, offset, frameSize, sampleRate, analysis);
    const voiced = result.voiced && result.clarity >= settings.clarityThreshold;

    frames.push({
      t_ms: tMs,
      voiced,
      f0Hz: voiced ? result.f0Hz : null,
      clarity: result.clarity,
      rms,
    });
  }

  return frames;
}

function median(values: number[] | null): number | null {
  if (!values || values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function finalizeContour(frames: RawFrame[], settings: F0Settings): F0Contour {
  const fmin = settings.fmin;
  const fmax = settings.fmax;

  // Octave-jump guard relative to the last accepted pitch.
  let lastGoodHz: number | null = null;

  for (const frame of frames) {
    if (!frame.voiced || !Number.isFinite(frame.f0Hz as number)) {
      frame.voiced = false;
      frame.f0Hz = null;
      continue;
    }

    let f0 = frame.f0Hz as number;

    if (lastGoodHz) {
      const ratio = f0 / lastGoodHz;

      if (ratio > 1.8 || ratio < 1 / 1.8) {
        const candidates = [f0 / 2, f0, f0 * 2].filter(
          (value) => value >= fmin * 0.8 && value <= fmax * 1.25,
        );
        let best: number | null = null;
        let bestDistance = Infinity;

        for (const candidate of candidates) {
          const distance = Math.abs(Math.log2(candidate / lastGoodHz));
          if (distance < bestDistance) {
            bestDistance = distance;
            best = candidate;
          }
        }

        if (best && bestDistance < 0.75) {
          f0 = best;
        } else {
          frame.voiced = false;
          frame.f0Hz = null;
          continue;
        }
      }
    }

    frame.f0Hz = f0;
    lastGoodHz = f0;
  }

  // Short median smoothing over voiced neighbours.
  const window = Math.max(1, settings.smoothingWindow || 2);
  const smoothed: Array<number | null> = frames.map((frame) => (frame.voiced ? frame.f0Hz : null));

  for (let i = 0; i < frames.length; i++) {
    if (!frames[i].voiced) continue;
    const neighbours: number[] = [];

    for (let j = Math.max(0, i - window); j <= Math.min(frames.length - 1, i + window); j++) {
      if (frames[j].voiced && Number.isFinite(frames[j].f0Hz as number)) {
        neighbours.push(frames[j].f0Hz as number);
      }
    }

    const localMedian = median(neighbours);
    if (localMedian) smoothed[i] = localMedian;
  }

  const voicedValues = smoothed.filter((value): value is number => Number.isFinite(value));

  if (voicedValues.length === 0) {
    return { points: [], medianHz: null, voicedRatio: 0, error: 'no_pitch' };
  }

  const medianHz = median(voicedValues) as number;
  const maxSemitones = settings.maxSemitones || 12;

  let points: F0Point[] = frames.map((frame, index) => {
    const f0 = smoothed[index];

    if (!frame.voiced || !Number.isFinite(f0 as number) || !medianHz) {
      return { t_ms: frame.t_ms, semitone: null, voiced: false };
    }

    const semitone = 12 * Math.log2((f0 as number) / medianHz);
    const clamped = Math.max(-maxSemitones, Math.min(maxSemitones, semitone));

    return { t_ms: frame.t_ms, semitone: round2(clamped), voiced: true };
  });

  points = downsamplePoints(points, settings.maxPoints);

  return {
    points,
    medianHz: round2(medianHz),
    voicedRatio: Math.round((voicedValues.length / frames.length) * 1000) / 1000,
    error: null,
  };
}

function downsamplePoints(points: F0Point[], maxPoints: number): F0Point[] {
  if (!points || points.length <= maxPoints) return points;

  const stride = Math.ceil(points.length / maxPoints);
  const keep = new Set<number>();

  for (let i = 0; i < points.length; i += stride) keep.add(i);
  keep.add(points.length - 1);

  // Preserve every voiced run's endpoints (and a midpoint for longer runs) so
  // short sentence syllables don't vanish between sampled frames.
  let runStart: number | null = null;

  for (let i = 0; i < points.length; i++) {
    const voiced = Boolean(points[i] && points[i].voiced);

    if (voiced && runStart === null) runStart = i;

    if (runStart !== null && (!voiced || i === points.length - 1)) {
      const runEnd = voiced ? i : i - 1;
      keep.add(runStart);
      keep.add(runEnd);
      if (runEnd - runStart >= 2) keep.add(Math.floor((runStart + runEnd) / 2));
      runStart = null;
    }
  }

  return [...keep].sort((a, b) => a - b).map((index) => points[index]);
}

export function extractContour(samples: Float32Array, sampleRate: number, opts: F0Options = {}): F0Contour {
  const analysis = createAnalysis(samples, sampleRate, opts);

  if (analysis.error) {
    return { points: [], medianHz: null, voicedRatio: 0, error: analysis.error };
  }

  const frames = collectRawFrames(samples, sampleRate, analysis);
  return finalizeContour(frames, analysis.settings);
}

export async function extractContourChunked(
  samples: Float32Array,
  sampleRate: number,
  opts: F0Options = {},
): Promise<F0Contour> {
  const analysis = createAnalysis(samples, sampleRate, opts);

  if (analysis.error) {
    return { points: [], medianHz: null, voicedRatio: 0, error: analysis.error };
  }

  const frameSize = analysis.frameSize as number;
  const hop = analysis.hop as number;
  const frameCount = analysis.frameCount as number;
  const rmsValues = analysis.rmsValues as Float32Array;
  const thresholdRms = analysis.thresholdRms as number;
  const settings = analysis.settings;
  const frames: RawFrame[] = [];
  const chunkSize = 24;

  for (let frame = 0; frame < frameCount; frame++) {
    const offset = frame * hop;
    const tMs = Math.round(((offset + frameSize / 2) / sampleRate) * 1000);
    const rms = rmsValues[frame];

    if (rms < thresholdRms) {
      frames.push({ t_ms: tMs, voiced: false, f0Hz: null, clarity: 0, rms });
    } else {
      const result = analyzeFrame(samples, offset, frameSize, sampleRate, analysis);
      const voiced = result.voiced && result.clarity >= settings.clarityThreshold;
      frames.push({
        t_ms: tMs,
        voiced,
        f0Hz: voiced ? result.f0Hz : null,
        clarity: result.clarity,
        rms,
      });
    }

    if ((frame + 1) % chunkSize === 0) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  return finalizeContour(frames, settings);
}

export async function extractContourFromBlob(blob: Blob, opts: F0Options = {}): Promise<F0Contour> {
  try {
    const decoded = await decodeBlobToMono(
      blob,
      opts.targetSampleRate || DEFAULT_F0_OPTIONS.targetSampleRate,
    );

    if (decoded.error) {
      return { points: [], medianHz: null, voicedRatio: 0, error: decoded.error };
    }

    return await extractContourChunked(decoded.samples, decoded.sampleRate, opts);
  } catch {
    return { points: [], medianHz: null, voicedRatio: 0, error: 'extraction_failed' };
  }
}
