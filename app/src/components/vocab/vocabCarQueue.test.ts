import { describe, expect, it } from 'vitest';
import type { DictionaryEntry } from '../../lib/types';
import {
  buildVocabCarQueue,
  isVocabCarQueueMeta,
  orderVocabCarWords,
  vocabCarSelectedCountLabel,
  type VocabCarWord,
} from './vocabCarQueue';

function entry(id: number, word: string, audioKey: string | null): DictionaryEntry {
  return {
    id,
    simplified: word,
    traditional: null,
    pinyin: 'pinyin',
    definitions: ['meaning'],
    hskLevel: 1,
    pos: null,
    frequencyRank: id,
    audioKey,
  };
}

function word(
  id: number,
  audioKey: string | null,
  tags: { id: number; name: string }[] = [],
): VocabCarWord {
  return {
    dictionaryEntryId: id,
    entry: entry(id, `word-${id}`, audioKey),
    displayWord: `word-${id}`,
    pinyin: 'pinyin',
    definition: 'meaning',
    status: 'learning',
    tagIds: tags.map((tag) => tag.id),
    tagNames: tags.map((tag) => tag.name),
    hskLevel: 1,
    audioKey: audioKey ?? '',
  };
}

describe('vocabCarQueue', () => {
  it('builds one entry per word with a recall pause after each word', () => {
    const drafts = buildVocabCarQueue([word(1, 'a.mp3'), word(2, 'b.mp3')], {
      pauseSeconds: 3,
      repeatWord: false,
    });

    expect(drafts).toHaveLength(2);
    expect(drafts[0]).toMatchObject({
      id: '1:0',
      mediaKey: 'a.mp3',
      groupKey: 'vocab:1',
      gapAfterMs: 3000,
    });
    expect(drafts[1]).toMatchObject({
      id: '2:0',
      mediaKey: 'b.mp3',
      groupKey: 'vocab:2',
      gapAfterMs: 3000,
    });
    expect(drafts[0].meta).toMatchObject({
      kind: 'vocab',
      dictionaryEntryId: 1,
      wordIndex: 0,
      wordCount: 2,
      repeatIndex: 0,
      repeatTotal: 1,
      title: 'word-1',
      artist: '1/2 · Vocabulary',
    });
    expect(drafts[1].meta.wordIndex).toBe(1);
    expect(isVocabCarQueueMeta(drafts[0].meta)).toBe(true);
    expect(isVocabCarQueueMeta({ kind: 'zh' })).toBe(false);
  });

  it('uses the first tag name for artist metadata and carries all tags', () => {
    const drafts = buildVocabCarQueue(
      [
        word(1, 'a.mp3', [
          { id: 2, name: 'Food' },
          { id: 5, name: 'Travel' },
        ]),
      ],
      { pauseSeconds: 3, repeatWord: false },
    );
    expect(drafts).toHaveLength(1);
    expect(drafts[0].meta.artist).toBe('1/1 · Food');
    expect(drafts[0].meta.tagIds).toEqual([2, 5]);
    expect(drafts[0].meta.tagNames).toEqual(['Food', 'Travel']);
  });

  it('skips words without audio and counts only playable words', () => {
    const drafts = buildVocabCarQueue(
      [word(1, null), word(2, 'b.mp3'), word(3, '  '), word(4, 'd.mp3')],
      { pauseSeconds: 5, repeatWord: false },
    );
    expect(drafts.map((d) => d.mediaKey)).toEqual(['b.mp3', 'd.mp3']);
    expect(drafts[0].meta.wordCount).toBe(2);
    expect(drafts[0].meta.wordIndex).toBe(0);
    expect(drafts[1].meta.wordIndex).toBe(1);
    expect(drafts[0].meta.artist).toBe('1/2 · Vocabulary');
    expect(drafts[0].gapAfterMs).toBe(5000);
  });

  it('repeats each word before the pause only on the final repeat', () => {
    const drafts = buildVocabCarQueue([word(1, 'a.mp3')], {
      pauseSeconds: 4,
      repeatWord: true,
    });
    expect(drafts).toHaveLength(2);
    expect(drafts[0]).toMatchObject({ id: '1:0', groupKey: 'vocab:1' });
    expect(drafts[0].gapAfterMs).toBeUndefined();
    expect(drafts[0].meta.repeatIndex).toBe(0);
    expect(drafts[0].meta.repeatTotal).toBe(2);
    expect(drafts[1]).toMatchObject({
      id: '1:1',
      mediaKey: 'a.mp3',
      groupKey: 'vocab:1',
      gapAfterMs: 4000,
    });
    expect(drafts[1].meta.repeatIndex).toBe(1);
  });

  it('builds English mode as target word, English meaning, then target replay', () => {
    const drafts = buildVocabCarQueue([word(1, 'a.mp3')], {
      pauseSeconds: 4,
      repeatWord: false,
      englishMode: true,
      englishPauseSeconds: 2,
    });
    expect(drafts).toHaveLength(3);
    expect(drafts[0]).toMatchObject({
      id: '1:0',
      mediaKey: 'a.mp3',
      groupKey: 'vocab:1',
      gapAfterMs: 2000,
    });
    expect(drafts[0].meta).toMatchObject({
      clip: 'word',
      repeatIndex: 0,
      repeatTotal: 2,
    });
    expect(drafts[1]).toMatchObject({
      id: '1:en',
      mediaKey: '',
      groupKey: 'vocab:1',
      speakText: 'meaning',
      speakLang: 'en-US',
    });
    expect(drafts[1].meta).toMatchObject({ clip: 'en', definition: 'meaning' });
    expect(drafts[2]).toMatchObject({
      id: '1:1',
      mediaKey: 'a.mp3',
      groupKey: 'vocab:1',
      gapAfterMs: 4000,
    });
    expect(drafts[2].meta).toMatchObject({ clip: 'word', repeatIndex: 1 });
  });

  it('repeats the target word after the English replay in English mode', () => {
    const drafts = buildVocabCarQueue([word(1, 'a.mp3')], {
      pauseSeconds: 4,
      repeatWord: true,
      englishMode: true,
      englishPauseSeconds: 2,
    });
    expect(drafts.map((d) => d.id)).toEqual(['1:0', '1:en', '1:1', '1:2']);
    expect(drafts.map((d) => d.meta.clip)).toEqual(['word', 'en', 'word', 'word']);
    expect(drafts.map((d) => d.meta.repeatTotal)).toEqual([3, 3, 3, 3]);
    expect(drafts[2].gapAfterMs).toBeUndefined();
    expect(drafts[3].gapAfterMs).toBe(4000);
  });

  it('skips the English clip when the word has no definition', () => {
    const w = { ...word(1, 'a.mp3'), definition: '' };
    const drafts = buildVocabCarQueue([w], {
      pauseSeconds: 4,
      repeatWord: false,
      englishMode: true,
      englishPauseSeconds: 2,
    });
    expect(drafts.map((d) => d.id)).toEqual(['1:0', '1:1']);
    expect(drafts.some((d) => d.speakText)).toBe(false);
  });

  it('returns an empty queue when no words have audio', () => {
    expect(
      buildVocabCarQueue([word(1, null)], { pauseSeconds: 3, repeatWord: false }),
    ).toEqual([]);
  });

  it('orders words deterministically without mutating the input', () => {
    const input = [word(1, 'a'), word(2, 'b'), word(3, 'c')];
    expect(orderVocabCarWords(input, false)).toEqual(input);

    const shuffled = orderVocabCarWords(input, true, () => 0);
    expect(shuffled.map((w) => w.dictionaryEntryId)).toEqual([2, 3, 1]);
    expect(input.map((w) => w.dictionaryEntryId)).toEqual([1, 2, 3]);
  });

  it('formats selected counts', () => {
    expect(vocabCarSelectedCountLabel(0)).toBe('No words selected');
    expect(vocabCarSelectedCountLabel(1)).toBe('1 word selected');
    expect(vocabCarSelectedCountLabel(3)).toBe('3 words selected');
  });
});
