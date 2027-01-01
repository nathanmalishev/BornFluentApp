/**
 * Audio engine abstraction.
 *
 * The web implementation drives a single HTMLAudioElement (with MediaSession
 * metadata/controls). Native (iOS/Android) uses the custom Capacitor
 * `BornFluentAudio` plugin which plays a queue natively so playback continues
 * in the background with lockscreen / notification controls.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';

export interface QueueEntryMeta {
  title?: string;
  artist?: string;
  album?: string;
  artworkUrl?: string;
  storyId?: number;
  chapterId?: number;
  sentenceId?: number;
  [key: string]: unknown;
}

export interface QueueEntry {
  /** Stable id for React keys / mapping. */
  id: string;
  /** URL usable by HTMLAudio (web URL / blob URL / convertFileSrc). */
  url: string;
  /** URL usable by the native player (file:// URI when cached, remote otherwise). */
  nativeUrl?: string;
  /**
   * Text-to-speech entry: when set, the entry has no audio URL and is spoken
   * with the platform speech synthesizer (web SpeechSynthesis, native TTS).
   */
  speakText?: string;
  /** BCP-47 language tag for `speakText` (default `en-US`). */
  speakLang?: string;
  /** Clip start offset in ms within the source file (default 0). */
  startMs?: number;
  /** Clip end offset in ms (default: end of file). */
  endMs?: number;
  /** Pause inserted after this entry before advancing (ms). */
  gapAfterMs?: number;
  /**
   * Optional navigation group (e.g. one Car Mode sentence incl. English and
   * replay clips). User-initiated next/previous skip to the adjacent group
   * boundary while automatic playback still advances entry by entry.
   */
  groupKey?: string;
  /**
   * Optional story navigation group. When present, user-initiated next/prev
   * skip whole stories (Car Mode's primary car transport behavior).
   */
  storyKey?: string;
  meta?: QueueEntryMeta;
}

/** First entry of the story after the entry at `index` (falls back to group). */
export function nextStoryIndex(entries: QueueEntry[], index: number): number | null {
  if (index < 0 || index + 1 >= entries.length) return null;
  const currentStory = entries[index]?.storyKey;
  if (!currentStory) return nextGroupIndex(entries, index);
  let next = index + 1;
  while (next < entries.length && entries[next]?.storyKey === currentStory) next += 1;
  return next < entries.length ? next : null;
}

/** First entry of the story before the entry at `index` (falls back to group). */
export function previousStoryIndex(entries: QueueEntry[], index: number): number | null {
  if (index <= 0 || index >= entries.length) return null;
  const currentStory = entries[index]?.storyKey;
  if (!currentStory) return previousGroupIndex(entries, index);
  let start = index;
  while (start > 0 && entries[start - 1]?.storyKey === currentStory) start -= 1;
  if (start === 0) return null;
  let previous = start - 1;
  const previousStory = entries[previous]?.storyKey;
  if (previousStory) {
    while (previous > 0 && entries[previous - 1]?.storyKey === previousStory) previous -= 1;
  }
  return previous;
}

/** First entry of the group after the entry at `index` (or the next entry). */
export function nextGroupIndex(entries: QueueEntry[], index: number): number | null {
  if (index < 0 || index + 1 >= entries.length) return null;
  const currentGroup = entries[index]?.groupKey;
  if (!currentGroup) return index + 1;
  let next = index + 1;
  while (next < entries.length && entries[next]?.groupKey === currentGroup) next += 1;
  return next < entries.length ? next : null;
}

/** First entry of the group before the entry at `index` (or the previous entry). */
export function previousGroupIndex(entries: QueueEntry[], index: number): number | null {
  if (index <= 0 || index >= entries.length) return null;
  const currentGroup = entries[index]?.groupKey;
  if (!currentGroup) return index - 1;
  let start = index;
  while (start > 0 && entries[start - 1]?.groupKey === currentGroup) start -= 1;
  if (start === 0) return null;
  let previous = start - 1;
  const previousGroup = entries[previous]?.groupKey;
  if (previousGroup) {
    while (previous > 0 && entries[previous - 1]?.groupKey === previousGroup) previous -= 1;
  }
  return previous;
}

export interface EngineSnapshot {
  playing: boolean;
  buffering: boolean;
  index: number;
  positionMs: number;
  durationMs: number;
  /** Remaining inter-entry pause (shadow / English / repeat) while in a gap. */
  gapRemainingMs: number;
  rate: number;
  queueLength: number;
  ended: boolean;
}

export type EngineEvent =
  | { type: 'statechange'; snapshot: EngineSnapshot }
  | { type: 'progress'; snapshot: EngineSnapshot }
  | { type: 'entrychange'; index: number }
  | { type: 'ended' }
  | { type: 'error'; message: string; index: number };

export type EngineListener = (event: EngineEvent) => void;

export interface AudioEngine {
  readonly kind: 'web' | 'native';
  load(entries: QueueEntry[], startIndex?: number): Promise<void>;
  play(): Promise<void>;
  pause(): Promise<void>;
  seek(positionMs: number): Promise<void>;
  setRate(rate: number): Promise<void>;
  next(): Promise<void>;
  previous(): Promise<void>;
  getSnapshot(): EngineSnapshot;
  subscribe(listener: EngineListener): () => void;
  destroy(): void;
}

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

// ---------------------------------------------------------------------------
// Web engine (HTMLAudioElement + MediaSession)
// ---------------------------------------------------------------------------
export class WebAudioEngine implements AudioEngine {
  readonly kind = 'web' as const;
  private audio: HTMLAudioElement;
  private entries: QueueEntry[] = [];
  private index = 0;
  private rate = 1;
  private listeners = new Set<EngineListener>();
  private progressTimer: ReturnType<typeof setInterval> | null = null;
  private gapTimer: ReturnType<typeof setTimeout> | null = null;
  private gapActive = false;
  private gapDeadline = 0;
  private ended = false;
  private buffering = false;
  private loadToken = 0;
  private playIntent = false;
  private objectCreated = false;
  private speechSpeaking = false;
  private speechToken = 0;
  private speechUtterance: any = null;

  constructor() {
    this.audio = new Audio();
    this.audio.preload = 'auto';
    // Do not set crossOrigin: media URLs are public presigned/same-origin URLs
    // (often redirected to R2); forcing CORS mode would break playback when the
    // bucket has no CORS policy. Plain media elements do not need CORS.
    this.audio.addEventListener('loadedmetadata', this.onLoadedMetadata);
    this.audio.addEventListener('durationchange', this.onLoadedMetadata);
    this.audio.addEventListener('timeupdate', this.onTimeUpdate);
    this.audio.addEventListener('ended', this.onEnded);
    this.audio.addEventListener('play', this.onPlay);
    this.audio.addEventListener('pause', this.onPause);
    this.audio.addEventListener('error', this.onError);
    this.audio.addEventListener('waiting', this.onWaiting);
    this.audio.addEventListener('playing', this.onPlaying);
    this.setupMediaSession();
  }

  private setupMediaSession(): void {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      const ms = navigator.mediaSession;
      ms.setActionHandler('play', () => {
        void this.play();
      });
      ms.setActionHandler('pause', () => {
        void this.pause();
      });
      ms.setActionHandler('seekto', (d) => {
        if (typeof d.seekTime === 'number') void this.seek(Math.max(0, d.seekTime * 1000));
      });
      ms.setActionHandler('nexttrack', () => {
        void this.next();
      });
      ms.setActionHandler('previoustrack', () => {
        void this.previous();
      });
      try {
        (ms as any).setActionHandler('stop', () => {
          void this.pause();
        });
      } catch {
        /* ignore unsupported */
      }
    } catch {
      /* ignore unsupported handlers */
    }
  }

  private updateMediaSession(): void {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      const ms = navigator.mediaSession;
      const entry = this.entries[this.index];
      if (!entry) return;
      const meta = entry.meta || {};
      if (typeof (globalThis as any).MediaMetadata !== 'undefined') {
        ms.metadata = new (globalThis as any).MediaMetadata({
          title: meta.title || 'BornFluent',
          artist: meta.artist || 'BornFluent',
          album: meta.album || 'BornFluent',
          artwork: meta.artworkUrl
            ? [{ src: meta.artworkUrl, sizes: '512x512', type: 'image/svg+xml' }]
            : [],
        });
      }
      const isPlaying = this.isSpeechEntry() ? this.speechSpeaking : !this.audio.paused;
      ms.playbackState = isPlaying ? 'playing' : 'paused';
    } catch {
      /* ignore */
    }
  }

  private emit(event: EngineEvent): void {
    for (const l of this.listeners) {
      try {
        l(event);
      } catch (err) {
        console.error('audio listener error', err);
      }
    }
  }

  private isSpeechEntry(entry = this.entries[this.index]): boolean {
    return !!entry && typeof entry.speakText === 'string' && entry.speakText.trim() !== '';
  }

  private stopSpeechPlayback(): void {
    this.speechToken += 1;
    this.speechSpeaking = false;
    this.speechUtterance = null;
    try {
      if (typeof window !== 'undefined' && window.speechSynthesis?.cancel) {
        window.speechSynthesis.cancel();
      }
    } catch {
      /* ignore */
    }
  }

  private get durationMs(): number {
    const entry = this.entries[this.index];
    if (!entry || this.isSpeechEntry(entry)) return 0;
    const start = entry.startMs ?? 0;
    if (typeof entry.endMs === 'number' && entry.endMs > start) return entry.endMs - start;
    const fileDur = Number.isFinite(this.audio.duration) ? this.audio.duration * 1000 : 0;
    return Math.max(0, fileDur - start);
  }

  private currentPositionMs(): number {
    const entry = this.entries[this.index];
    if (!entry || this.isSpeechEntry(entry)) return 0;
    if (this.gapActive) return this.durationMs;
    const start = (entry.startMs ?? 0) / 1000;
    const pos = Math.max(0, (this.audio.currentTime || 0) - start) * 1000;
    const dur = this.durationMs;
    return dur > 0 ? Math.min(pos, dur) : pos;
  }

  getSnapshot(): EngineSnapshot {
    const playing =
      this.playIntent && !this.ended
        ? this.isSpeechEntry()
          ? this.speechSpeaking
          : !this.audio.paused
        : false;
    return {
      playing: playing || this.gapActive,
      buffering: this.buffering,
      index: this.index,
      positionMs: this.currentPositionMs(),
      durationMs: this.durationMs,
      gapRemainingMs: this.gapActive ? Math.max(0, this.gapDeadline - Date.now()) : 0,
      rate: this.rate,
      queueLength: this.entries.length,
      ended: this.ended,
    };
  }

  subscribe(listener: EngineListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private clearTimers(): void {
    if (this.progressTimer) {
      clearInterval(this.progressTimer);
      this.progressTimer = null;
    }
    if (this.gapTimer) {
      clearTimeout(this.gapTimer);
      this.gapTimer = null;
    }
    this.gapActive = false;
    this.gapDeadline = 0;
  }

  async load(entries: QueueEntry[], startIndex = 0): Promise<void> {
    this.clearTimers();
    this.stopSpeechPlayback();
    this.entries = entries.slice();
    this.index = Math.max(0, Math.min(startIndex, Math.max(0, entries.length - 1)));
    this.ended = entries.length === 0;
    this.playIntent = false;
    this.rate = this.rate || 1;
    if (entries.length === 0) {
      this.audio.removeAttribute('src');
      this.audio.load();
      this.emit({ type: 'statechange', snapshot: this.getSnapshot() });
      return;
    }
    await this.loadCurrent(false);
  }

  private async loadCurrent(autoPlay: boolean): Promise<void> {
    const token = ++this.loadToken;
    this.clearTimers();
    const entry = this.entries[this.index];
    if (!entry) return;
    if (this.isSpeechEntry(entry)) {
      this.buffering = false;
      this.audio.pause();
      this.audio.removeAttribute('src');
      this.audio.load();
      this.stopSpeechPlayback();
      this.updateMediaSession();
      this.emit({ type: 'entrychange', index: this.index });
      this.emit({ type: 'statechange', snapshot: this.getSnapshot() });
      if (autoPlay) await this.startSpeechPlayback(token);
      return;
    }
    this.stopSpeechPlayback();
    this.buffering = true;
    this.audio.pause();
    this.audio.src = entry.url;
    this.audio.playbackRate = this.rate;
    (this.audio as any).preservesPitch = true;
    this.audio.load();
    this.updateMediaSession();
    this.emit({ type: 'entrychange', index: this.index });
    this.emit({ type: 'statechange', snapshot: this.getSnapshot() });
    if (autoPlay) {
      await this.startPlayback(token);
    }
  }

  private async startSpeechPlayback(token: number): Promise<void> {
    const entry = this.entries[this.index];
    if (!entry || !this.isSpeechEntry(entry)) return;
    this.playIntent = true;
    this.buffering = false;
    const text = entry.speakText as string;
    const lang = entry.speakLang || 'en-US';
    const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
    const Utterance =
      typeof window !== 'undefined'
        ? (window as any).SpeechSynthesisUtterance ??
          (globalThis as any).SpeechSynthesisUtterance
        : (globalThis as any).SpeechSynthesisUtterance;
    if (!synth || typeof synth.speak !== 'function' || !Utterance) {
      // No platform speech synthesis (e.g. jsdom/headless web): skip the
      // entry so the rest of the queue continues instead of stalling.
      this.speechSpeaking = false;
      this.emit({ type: 'statechange', snapshot: this.getSnapshot() });
      setTimeout(() => {
        if (token === this.loadToken && this.playIntent) this.handleEntryFinished();
      }, 0);
      return;
    }
    this.stopSpeechPlayback();
    const speechToken = this.speechToken;
    const utterance = new Utterance(text);
    utterance.lang = lang;
    utterance.rate = Math.max(0.5, Math.min(2, this.rate));
    utterance.onend = () => {
      if (speechToken !== this.speechToken || token !== this.loadToken) return;
      this.speechSpeaking = false;
      this.handleEntryFinished();
    };
    utterance.onerror = () => {
      if (speechToken !== this.speechToken || token !== this.loadToken) return;
      this.speechSpeaking = false;
      this.handleEntryFinished();
    };
    this.speechUtterance = utterance;
    this.speechSpeaking = true;
    try {
      synth.speak(utterance);
    } catch (err: any) {
      if (speechToken !== this.speechToken || token !== this.loadToken) return;
      this.speechSpeaking = false;
      this.playIntent = false;
      this.emit({
        type: 'error',
        message: err?.message || 'Speech playback failed',
        index: this.index,
      });
      this.emit({ type: 'statechange', snapshot: this.getSnapshot() });
      return;
    }
    this.ensureProgressTimer();
    this.updateMediaSession();
    this.emit({ type: 'statechange', snapshot: this.getSnapshot() });
  }

  private onLoadedMetadata = (): void => {
    const entry = this.entries[this.index];
    if (!entry) return;
    const startSec = (entry.startMs ?? 0) / 1000;
    try {
      if (Math.abs(this.audio.currentTime - startSec) > 0.01) this.audio.currentTime = startSec;
    } catch {
      /* ignore */
    }
    this.buffering = false;
    this.emit({ type: 'progress', snapshot: this.getSnapshot() });
  };

  private async startPlayback(token: number): Promise<void> {
    this.playIntent = true;
    try {
      await this.audio.play();
    } catch (err: any) {
      if (token === this.loadToken && err?.name !== 'AbortError') {
        // Autoplay rejection or missing file; keep state consistent.
        this.playIntent = false;
        this.buffering = false;
        this.emit({ type: 'error', message: err?.message || 'Playback failed', index: this.index });
        this.emit({ type: 'statechange', snapshot: this.getSnapshot() });
      }
      return;
    }
    if (token !== this.loadToken) return;
    this.ensureProgressTimer();
    this.updateMediaSession();
    this.emit({ type: 'statechange', snapshot: this.getSnapshot() });
  }

  private ensureProgressTimer(): void {
    if (this.progressTimer) return;
    this.progressTimer = setInterval(() => this.tick(), 80);
  }

  private tick(): void {
    const entry = this.entries[this.index];
    if (!entry) return;
    if (this.isSpeechEntry(entry)) {
      this.emit({ type: 'progress', snapshot: this.getSnapshot() });
      return;
    }
    const end = entry.endMs;
    if (typeof end === 'number' && end > 0) {
      const posMs = this.audio.currentTime * 1000;
      if (posMs >= end - 15) {
        this.handleEntryFinished();
        return;
      }
    }
    const snap = this.getSnapshot();
    this.emit({ type: 'progress', snapshot: snap });
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator && 'setPositionState' in navigator.mediaSession) {
      try {
        const dur = snap.durationMs / 1000;
        if (dur > 0 && Number.isFinite(dur)) {
          (navigator.mediaSession as any).setPositionState({
            duration: dur,
            playbackRate: this.rate,
            position: Math.min(dur, snap.positionMs / 1000),
          });
        }
      } catch {
        /* ignore */
      }
    }
  }

  private onTimeUpdate = (): void => {
    this.emit({ type: 'progress', snapshot: this.getSnapshot() });
  };

  private onEnded = (): void => {
    if (this.gapActive) return;
    this.handleEntryFinished();
  };

  private handleEntryFinished(): void {
    const entry = this.entries[this.index];
    if (!entry) return;
    if (this.gapTimer) return;
    this.clearTimers();
    const wasPlaying = this.playIntent;
    if (this.isSpeechEntry(entry)) this.stopSpeechPlayback();
    this.audio.pause();
    const gap = entry.gapAfterMs ?? 0;
    this.emit({ type: 'progress', snapshot: this.getSnapshot() });
    if (gap > 0 && wasPlaying) {
      this.gapActive = true;
      this.gapDeadline = Date.now() + gap;
      this.emit({ type: 'statechange', snapshot: this.getSnapshot() });
      this.gapTimer = setTimeout(() => {
        this.gapTimer = null;
        this.gapActive = false;
        this.gapDeadline = 0;
        if (wasPlaying) void this.nextInternal(true);
      }, gap);
      return;
    }
    if (wasPlaying) void this.nextInternal(true);
    else this.emit({ type: 'statechange', snapshot: this.getSnapshot() });
  }

  private async nextInternal(autoPlay: boolean): Promise<void> {
    if (this.index + 1 >= this.entries.length) {
      this.finishQueue();
      return;
    }
    this.index += 1;
    await this.loadCurrent(autoPlay);
  }

  async next(): Promise<void> {
    if (this.entries.length === 0) return;
    const next = nextStoryIndex(this.entries, this.index);
    if (next == null) {
      this.finishQueue();
      return;
    }
    const wasPlaying = this.playIntent;
    this.index = next;
    await this.loadCurrent(wasPlaying);
  }

  async previous(): Promise<void> {
    if (this.entries.length === 0) return;
    const previous = previousStoryIndex(this.entries, this.index);
    if (previous == null) {
      await this.seek(0);
      return;
    }
    const wasPlaying = this.playIntent;
    this.index = previous;
    await this.loadCurrent(wasPlaying);
  }

  private finishQueue(): void {
    this.clearTimers();
    this.ended = true;
    this.playIntent = false;
    this.buffering = false;
    this.emit({ type: 'progress', snapshot: this.getSnapshot() });
    this.emit({ type: 'ended' });
    this.emit({ type: 'statechange', snapshot: this.getSnapshot() });
  }

  async play(): Promise<void> {
    if (this.entries.length === 0) return;
    this.ended = false;
    if (this.gapActive) {
      this.playIntent = true;
      return;
    }
    const token = this.loadToken;
    if (this.isSpeechEntry()) {
      if (!this.speechSpeaking) await this.startSpeechPlayback(token);
      return;
    }
    if (!this.audio.src) {
      await this.loadCurrent(true);
      return;
    }
    await this.startPlayback(token);
  }

  async pause(): Promise<void> {
    this.playIntent = false;
    if (this.gapTimer) {
      clearTimeout(this.gapTimer);
      this.gapTimer = null;
      this.gapActive = false;
      this.gapDeadline = 0;
    }
    if (this.isSpeechEntry()) {
      // SpeechSynthesis pause/resume is unreliable across browsers; stop the
      // utterance and restart it from the beginning when playback resumes.
      this.stopSpeechPlayback();
    } else {
      this.audio.pause();
    }
    this.updateMediaSession();
    this.emit({ type: 'statechange', snapshot: this.getSnapshot() });
  }

  async seek(positionMs: number): Promise<void> {
    const entry = this.entries[this.index];
    if (!entry || this.isSpeechEntry(entry)) return;
    const start = entry.startMs ?? 0;
    const dur = this.durationMs;
    const clamped = Math.max(0, Math.min(dur || positionMs, positionMs));
    this.audio.currentTime = (start + clamped) / 1000;
    this.emit({ type: 'progress', snapshot: this.getSnapshot() });
  }

  async setRate(rate: number): Promise<void> {
    this.rate = rate;
    this.audio.playbackRate = rate;
    (this.audio as any).preservesPitch = true;
    this.emit({ type: 'statechange', snapshot: this.getSnapshot() });
  }

  private onPlay = (): void => {
    this.ensureProgressTimer();
    this.updateMediaSession();
    this.emit({ type: 'statechange', snapshot: this.getSnapshot() });
  };

  private onPause = (): void => {
    if (!this.gapActive) this.updateMediaSession();
    this.emit({ type: 'statechange', snapshot: this.getSnapshot() });
  };

  private onWaiting = (): void => {
    this.buffering = true;
    this.emit({ type: 'statechange', snapshot: this.getSnapshot() });
  };

  private onPlaying = (): void => {
    this.buffering = false;
    this.emit({ type: 'statechange', snapshot: this.getSnapshot() });
  };

  private onError = (): void => {
    if (!this.audio.src) return;
    this.buffering = false;
    this.playIntent = false;
    this.emit({
      type: 'error',
      message: `Audio failed to load (${this.audio.error?.code ?? 'unknown'})`,
      index: this.index,
    });
    this.emit({ type: 'statechange', snapshot: this.getSnapshot() });
  };

  destroy(): void {
    this.clearTimers();
    this.stopSpeechPlayback();
    this.listeners.clear();
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
  }
}

function absoluteArtworkUrl(url: string): string {
  if (!url) return '';
  if (/^https?:\/\//i.test(url) || url.startsWith('file://')) return url;
  try {
    if (typeof location !== 'undefined' && location.origin) {
      return `${location.origin}${url.startsWith('/') ? url : `/${url}`}`;
    }
  } catch {
    /* ignore */
  }
  return url;
}

// ---------------------------------------------------------------------------
// Native engine (Capacitor plugin: ios/App/App/BornFluentAudioPlugin.swift,
// android/.../BornFluentAudioPlugin.kt)
// ---------------------------------------------------------------------------
interface NativePlugin {
  loadQueue(options: { entries: string; startIndex: number; rate: number }): Promise<{ snapshot: any }>;
  play(): Promise<{ snapshot: any }>;
  pause(): Promise<{ snapshot: any }>;
  seek(options: { positionMs: number }): Promise<{ snapshot: any }>;
  setRate(options: { rate: number }): Promise<{ snapshot: any }>;
  next(): Promise<{ snapshot: any }>;
  previous(): Promise<{ snapshot: any }>;
  getState(): Promise<{ snapshot: any }>;
  synthesizeSpeech(options: { text: string; lang: string }): Promise<{ url?: string }>;
  addListener(eventName: string, cb: (data: any) => void): Promise<{ remove: () => Promise<void> } | any>;
}

const NativeAudio = registerPlugin<NativePlugin>('BornFluentAudio');

export class NativeAudioEngine implements AudioEngine {
  readonly kind = 'native' as const;
  private entries: QueueEntry[] = [];
  private listeners = new Set<EngineListener>();
  private snapshot: EngineSnapshot = emptySnapshot();
  private listenerHandles: any[] = [];
  private nativeRate = 1;
  /** Incremented on each load so stale bridge responses/events are ignored. */
  private loadGeneration = 0;
  private loading = false;

  constructor() {
    this.attach();
  }

  private attach(): void {
    const on = (name: string, handler: (data: any) => void) => {
      try {
        const p = NativeAudio.addListener(name, handler);
        if (p && typeof (p as any).then === 'function') {
          (p as Promise<any>).then((h) => this.listenerHandles.push(h)).catch(() => undefined);
        } else {
          this.listenerHandles.push(p);
        }
      } catch {
        /* ignore */
      }
    };
    // While a new load is crossing the bridge, any native event still in
    // flight belongs to the previous queue; the loadQueue response carries the
    // authoritative snapshot for the new one.
    const stale = () => this.loading;
    on('stateChange', (data) => {
      if (stale()) return;
      if (data?.snapshot) {
        this.snapshot = { ...this.snapshot, ...data.snapshot };
        this.emit({ type: 'statechange', snapshot: this.snapshot });
      }
    });
    on('progress', (data) => {
      if (stale()) return;
      if (data?.snapshot) {
        this.snapshot = { ...this.snapshot, ...data.snapshot };
        this.emit({ type: 'progress', snapshot: this.snapshot });
      }
    });
    on('entryChange', (data) => {
      if (stale()) return;
      if (typeof data?.index === 'number') {
        this.snapshot = { ...this.snapshot, index: data.index };
        this.emit({ type: 'entrychange', index: data.index });
      }
    });
    on('ended', () => {
      if (stale()) return;
      this.snapshot = { ...this.snapshot, ended: true, playing: false };
      this.emit({ type: 'ended' });
      this.emit({ type: 'statechange', snapshot: this.snapshot });
    });
    on('error', (data) => {
      if (stale()) return;
      this.emit({ type: 'error', message: data?.message || 'Playback failed', index: data?.index ?? this.snapshot.index });
    });
  }

  private applySnapshot(res: any): void {
    if (res?.snapshot) {
      this.snapshot = { ...this.snapshot, ...res.snapshot };
      this.emit({ type: 'statechange', snapshot: this.snapshot });
    }
  }

  private emit(event: EngineEvent): void {
    for (const l of this.listeners) {
      try {
        l(event);
      } catch (err) {
        console.error('audio listener error', err);
      }
    }
  }

  getSnapshot(): EngineSnapshot {
    return this.snapshot;
  }

  subscribe(listener: EngineListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async load(entries: QueueEntry[], startIndex = 0): Promise<void> {
    const token = ++this.loadGeneration;
    this.loading = true;
    let resolvedEntries = entries;
    if (entries.some((e) => e.speakText && !e.url && !e.nativeUrl)) {
      resolvedEntries = await Promise.all(
        entries.map(async (e) => {
          if (!e.speakText || e.url || e.nativeUrl) return e;
          try {
            const res = await NativeAudio.synthesizeSpeech({
              text: e.speakText,
              lang: e.speakLang || 'en-US',
            });
            const url = res?.url || '';
            if (!url) throw new Error('Empty speech URL');
            return { ...e, url, nativeUrl: url };
          } catch (err) {
            console.warn('Native speech synthesis failed', err);
            return e;
          }
        }),
      );
      if (token !== this.loadGeneration) return;
    }
    this.entries = resolvedEntries.slice();
    const payload = resolvedEntries.map((e) => ({
      id: e.id,
      url: e.nativeUrl || e.url,
      startMs: e.startMs ?? 0,
      endMs: e.endMs ?? 0,
      gapAfterMs: e.gapAfterMs ?? 0,
      groupKey: e.groupKey || '',
      storyKey: e.storyKey || '',
      title: e.meta?.title || '',
      artist: e.meta?.artist || 'BornFluent',
      album: e.meta?.album || 'BornFluent',
      artworkUrl: absoluteArtworkUrl(e.meta?.artworkUrl || ''),
    }));
    try {
      const res = await NativeAudio.loadQueue({
        entries: JSON.stringify(payload),
        startIndex: Math.max(0, Math.min(startIndex, Math.max(0, entries.length - 1))),
        rate: this.nativeRate,
      });
      if (token !== this.loadGeneration) return;
      this.loading = false;
      this.applySnapshot(res);
      this.emit({ type: 'entrychange', index: this.snapshot.index });
    } catch (err) {
      if (token === this.loadGeneration) this.loading = false;
      throw err;
    }
  }

  private async applyIfCurrent(res: Promise<{ snapshot: any }>, token: number): Promise<void> {
    const result = await res;
    if (token !== this.loadGeneration) return;
    this.applySnapshot(result);
  }

  async play(): Promise<void> {
    await this.applyIfCurrent(NativeAudio.play(), this.loadGeneration);
  }

  async pause(): Promise<void> {
    await this.applyIfCurrent(NativeAudio.pause(), this.loadGeneration);
  }

  async seek(positionMs: number): Promise<void> {
    await this.applyIfCurrent(NativeAudio.seek({ positionMs }), this.loadGeneration);
  }

  async setRate(rate: number): Promise<void> {
    const token = this.loadGeneration;
    const res = await NativeAudio.setRate({ rate });
    if (token !== this.loadGeneration) return;
    this.nativeRate = rate;
    this.applySnapshot(res);
  }

  async next(): Promise<void> {
    await this.applyIfCurrent(NativeAudio.next(), this.loadGeneration);
  }

  async previous(): Promise<void> {
    await this.applyIfCurrent(NativeAudio.previous(), this.loadGeneration);
  }

  destroy(): void {
    this.loadGeneration += 1;
    this.loading = false;
    this.listeners.clear();
    for (const h of this.listenerHandles) {
      try {
        h?.remove?.();
      } catch {
        /* ignore */
      }
    }
    this.listenerHandles = [];
  }
}

export function createAudioEngine(): AudioEngine {
  if (Capacitor.isNativePlatform()) return new NativeAudioEngine();
  return new WebAudioEngine();
}
