/**
 * Vocab Car Mode playback queue builder.
 *
 * Builds a flat list of queue entries from selected saved words. Each word is
 * one navigation group (optionally repeated) with a recall pause after it, so
 * the global PlayerProvider engine can keep playing through every word and
 * pause in the background on native platforms.
 *
 * Pure builder: imports no media/storage modules (resolution is a separate
 * async helper using a dynamic import so unit tests can run without IndexedDB).
 */
import type { QueueEntry, QueueEntryMeta } from '../../lib/audio/engine';
import type { DictionaryEntry } from '../../lib/types';

export const VOCAB_CAR_PAGE_SIZE = 12;
export const VOCAB_CAR_SPEED_PRESETS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;

export interface VocabCarWord {
  dictionaryEntryId: number;
  entry: DictionaryEntry;
  displayWord: string;
  pinyin: string;
  definition: string;
  status: string;
  tagIds: number[];
  tagNames: string[];
  hskLevel: number | null;
  /** Empty string when the dictionary entry has no stored word clip. */
  audioKey: string;
}

export interface VocabCarOptionsState {
  /** Recall pause after each word, in seconds. */
  pauseSeconds: number;
  pauseCustom: boolean;
  /** Play each word twice before pausing. */
  repeatWord: boolean;
  shuffle: boolean;
  playbackSpeed: number;
}

export interface VocabCarQueueOptions {
  pauseSeconds: number;
  repeatWord: boolean;
}

export interface VocabCarQueueMeta extends QueueEntryMeta {
  kind: 'vocab';
  dictionaryEntryId: number;
  wordIndex: number;
  wordCount: number;
  repeatIndex: number;
  repeatTotal: number;
  displayWord: string;
  pinyin: string;
  definition: string;
  status: string;
  tagIds: number[];
  tagNames: string[];
  hskLevel: number | null;
  mediaKey: string;
}

export interface VocabCarQueueDraft {
  id: string;
  mediaKey: string;
  gapAfterMs?: number;
  /** Navigation group shared by all repeats of one word. */
  groupKey?: string;
  meta: VocabCarQueueMeta;
}

function nonEmptyKey(key: unknown): key is string {
  return typeof key === 'string' && key.trim() !== '';
}

function secondsToGapMs(seconds: number): number {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) return 0;
  return Math.round(seconds * 1000);
}

/** Returns words in playback order, optionally shuffled without mutating input. */
export function orderVocabCarWords(
  words: VocabCarWord[],
  shuffle: boolean,
  random: () => number = Math.random,
): VocabCarWord[] {
  const out = words.slice();
  if (!shuffle || out.length < 2) return out;
  for (let i = out.length - 1; i > 0; i -= 1) {
    const raw = random();
    const fraction = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.999999999) : 0;
    const j = Math.floor(fraction * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Builds the ordered vocab car-mode queue. Words without a stored audio clip
 * are skipped; `wordCount` reflects only the playable words in the queue.
 */
export function buildVocabCarQueue(
  words: VocabCarWord[],
  options: VocabCarQueueOptions,
): VocabCarQueueDraft[] {
  const playable = words.filter((word) => nonEmptyKey(word.audioKey));
  if (playable.length === 0) return [];

  const pauseMs = secondsToGapMs(options.pauseSeconds);
  const repeatTotal = options.repeatWord ? 2 : 1;
  const wordCount = playable.length;
  const drafts: VocabCarQueueDraft[] = [];

  playable.forEach((word, index) => {
    const mediaKey = word.audioKey.trim();
    const groupKey = `vocab:${word.dictionaryEntryId}`;
    const tagIds = Array.isArray(word.tagIds) ? word.tagIds : [];
    const tagNames = Array.isArray(word.tagNames) ? word.tagNames : [];
    const artistBase = tagNames.find((name) => name.trim() !== '') || 'Vocabulary';
    for (let repeatIndex = 0; repeatIndex < repeatTotal; repeatIndex += 1) {
      const isLast = repeatIndex === repeatTotal - 1;
      const gap = isLast ? pauseMs : 0;
      drafts.push({
        id: `${word.dictionaryEntryId}:${repeatIndex}`,
        mediaKey,
        groupKey,
        gapAfterMs: gap > 0 ? gap : undefined,
        meta: {
          title: word.displayWord,
          artist: `${index + 1}/${wordCount} · ${artistBase}`,
          album: 'BornFluent',
          kind: 'vocab',
          dictionaryEntryId: word.dictionaryEntryId,
          wordIndex: index,
          wordCount,
          repeatIndex,
          repeatTotal,
          displayWord: word.displayWord,
          pinyin: word.pinyin,
          definition: word.definition,
          status: word.status,
          tagIds,
          tagNames,
          hskLevel: word.hskLevel,
          mediaKey,
        },
      });
    }
  });

  return drafts;
}

/**
 * Resolves every draft's media key with `Promise.all` before playback.
 * The budget is resolved offline-first via `resolveMedia` (cached file/blob
 * URL when available, remote media endpoint otherwise).
 */
export async function resolveVocabCarQueue(
  drafts: VocabCarQueueDraft[],
): Promise<QueueEntry[]> {
  if (drafts.length === 0) return [];
  const { resolveMedia } = await import('../../lib/mediaStore');
  return Promise.all(
    drafts.map(async (draft) => {
      const media = await resolveMedia(draft.mediaKey);
      const entry: QueueEntry = {
        id: draft.id,
        url: media.webUrl,
        nativeUrl: media.nativeUrl,
        groupKey: draft.groupKey,
        meta: draft.meta,
      };
      if (typeof draft.gapAfterMs === 'number' && draft.gapAfterMs > 0) {
        entry.gapAfterMs = draft.gapAfterMs;
      }
      return entry;
    }),
  );
}

export function isVocabCarQueueMeta(meta: unknown): meta is VocabCarQueueMeta {
  if (!meta || typeof meta !== 'object') return false;
  const m = meta as Record<string, unknown>;
  return (
    m.kind === 'vocab' &&
    typeof m.dictionaryEntryId === 'number' &&
    typeof m.wordIndex === 'number' &&
    typeof m.wordCount === 'number' &&
    typeof m.repeatIndex === 'number'
  );
}

export function vocabCarSelectedCountLabel(count: number): string {
  if (count === 0) return 'No words selected';
  if (count === 1) return '1 word selected';
  return `${count} words selected`;
}

export function vocabCarPauseId(seconds: number): string {
  if (Math.abs(seconds - 2) < 0.001) return '2';
  if (Math.abs(seconds - 3) < 0.001) return '3';
  if (Math.abs(seconds - 5) < 0.001) return '5';
  if (Math.abs(seconds - 8) < 0.001) return '8';
  return String(seconds);
}
