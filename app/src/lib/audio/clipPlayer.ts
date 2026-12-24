/**
 * Lightweight one-shot clip player for word / sentence / flashcard audio.
 * Uses a single HTMLAudioElement so clips never overlap. (Background playback
 * of full stories goes through PlayerProvider / the native audio plugin.)
 */
import { resolveMedia } from '../mediaStore';
import type { Chapter, DictionaryEntry, Sentence } from '../types';

let audio: HTMLAudioElement | null = null;
let currentKey: string | null = null;
const endedHandlers = new Map<number, () => void>();
let handlerSeq = 0;

export interface ClipPlayOptions {
  rate?: number;
  onEnded?: () => void;
  onError?: (message: string) => void;
}

function getAudio(): HTMLAudioElement {
  if (!audio) {
    audio = new Audio();
    audio.preload = 'auto';
    audio.addEventListener('ended', () => {
      const key = currentKey;
      currentKey = null;
      if (key) {
        for (const h of endedHandlers.values()) h();
      }
    });
  }
  return audio;
}

export function stopClip(): void {
  if (audio) {
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  }
  currentKey = null;
}

export async function playUrl(url: string, opts: ClipPlayOptions = {}): Promise<void> {
  const el = getAudio();
  try {
    el.pause();
    el.src = url;
    el.playbackRate = opts.rate ?? 1;
    (el as any).preservesPitch = true;
    const id = ++handlerSeq;
    if (opts.onEnded) endedHandlers.set(id, opts.onEnded);
    const cleanup = () => {
      endedHandlers.delete(id);
      el.removeEventListener('ended', cleanup);
    };
    el.addEventListener('ended', cleanup);
    currentKey = url;
    await el.play();
  } catch (err: any) {
    if (err?.name !== 'AbortError') {
      opts.onError?.(err?.message || 'Unable to play audio');
    }
  }
}

export async function playKey(key: string, opts: ClipPlayOptions = {}): Promise<void> {
  try {
    const resolved = await resolveMedia(key);
    await playUrl(resolved.webUrl, opts);
  } catch (err: any) {
    opts.onError?.(err?.message || 'Unable to play audio');
  }
}

export async function playWordClip(entry: DictionaryEntry, opts: ClipPlayOptions = {}): Promise<void> {
  if (entry.audioKey) {
    await playKey(entry.audioKey, opts);
    return;
  }
  opts.onError?.('No audio available');
}

/**
 * Sentence audio: prefers the standalone sentence clip, falls back to the
 * chapter MP3 slice using audioStartMs/audioEndMs (same contract as the web).
 */
export async function playSentenceClip(
  sentence: Sentence,
  chapter?: Chapter | null,
  opts: ClipPlayOptions = {},
): Promise<void> {
  if (sentence.audioKey) {
    await playKey(sentence.audioKey, opts);
    return;
  }
  if (chapter?.audioKey) {
    await playSegment(chapter.audioKey, sentence.audioStartMs, sentence.audioEndMs, opts);
    return;
  }
  opts.onError?.('No audio available');
}

/** Plays a [startMs, endMs] segment of a chapter file for one-shot playback. */
export async function playSegment(
  key: string,
  startMs: number,
  endMs: number | null,
  opts: ClipPlayOptions = {},
): Promise<void> {
  try {
    const resolved = await resolveMedia(key);
    const el = getAudio();
    el.pause();
    el.src = resolved.webUrl;
    el.playbackRate = opts.rate ?? 1;
    (el as any).preservesPitch = true;
    let stopped = false;
    const check = () => {
      if (stopped) return;
      if (endMs && el.currentTime * 1000 >= endMs - 15) {
        cleanup();
        el.pause();
        opts.onEnded?.();
      }
    };
    const cleanup = () => {
      stopped = true;
      clearInterval(timer);
      el.removeEventListener('timeupdate', check);
    };
    const timer = setInterval(check, 60);
    el.addEventListener('timeupdate', check);
    await new Promise<void>((resolve) => {
      const onMeta = () => {
        el.removeEventListener('loadedmetadata', onMeta);
        try {
          el.currentTime = startMs / 1000;
        } catch {
          /* ignore */
        }
        resolve();
      };
      if (el.readyState >= 1) onMeta();
      else el.addEventListener('loadedmetadata', onMeta);
    });
    currentKey = key;
    await el.play();
  } catch (err: any) {
    if (err?.name !== 'AbortError') opts.onError?.(err?.message || 'Unable to play audio');
  }
}
