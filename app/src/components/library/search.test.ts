import { describe, expect, it } from 'vitest';
import type { Chapter, DictionaryEntry, Sentence, Story, Token } from '../../lib/types';
import {
  compactSearchText,
  normalizeSearchText,
  searchStoryMatches,
} from './search';

function entry(
  id: number,
  simplified: string,
  pinyin: string,
  definitions: string[],
  traditional = simplified,
): DictionaryEntry {
  return {
    id,
    simplified,
    traditional,
    pinyin,
    definitions,
    hskLevel: 1,
    pos: null,
    frequencyRank: id,
    audioKey: null,
  };
}

function token(
  position: number,
  surface: string,
  pinyin: string,
  dictionaryEntryId: number,
): Token {
  return {
    position,
    surface,
    pinyin,
    hskLevel: 1,
    charStart: 0,
    charEnd: surface.length,
    startMs: 0,
    endMs: 100,
    dictionaryEntryId,
  };
}

function sentence(
  id: number,
  zhText: string,
  pinyin: string,
  enText: string,
  tokens: Token[],
): Sentence {
  return {
    id,
    position: id,
    zhText,
    pinyin,
    enText,
    speaker: 'narrator',
    audioKey: null,
    englishAudioKey: null,
    audioStartMs: 0,
    audioEndMs: 1000,
    tokens,
  };
}

function chapter(id: number, sentences: Sentence[]): Chapter {
  return {
    id,
    position: id,
    titleZh: null,
    titleEn: null,
    audioKey: null,
    audioDurationMs: 1000,
    sentences,
  };
}

function story(
  id: number,
  titleEn: string,
  titleZh: string,
  description: string,
  chapters: Chapter[],
  status = 'published',
): Story {
  return {
    id,
    slug: `story-${id}`,
    titleZh,
    titleEn,
    description,
    hskLevel: 1,
    source: 'seed',
    status,
    publishedAt: '2026-01-01T00:00:00Z',
    cast: null,
    coverKey: null,
    coverUrl: null,
    chapters,
  };
}

describe('library search helpers', () => {
  it('normalizes tones and preserves ü', () => {
    expect(normalizeSearchText('PÍNG GUǑ')).toBe('ping guo');
    expect(normalizeSearchText('  wǒ   chī  ')).toBe('wo chi');
    expect(normalizeSearchText('nǚ')).toBe('nü');
    expect(normalizeSearchText('nú')).toBe('nu');
    expect(normalizeSearchText('nü')).toBe('nü');
    expect(compactSearchText('ping guo')).toBe('pingguo');
  });

  it('matches characters, traditional, toneless pinyin, English definitions, and ranks by frequency', () => {
    const dictionary = new Map<number, DictionaryEntry>([
      [1, entry(1, '苹果', 'píng guǒ', ['apple', 'fruit'], '蘋果')],
      [2, entry(2, '香蕉', 'xiāng jiāo', ['banana'])],
      [3, entry(3, '我们', 'wǒ men', ['we; us'])],
    ]);

    const high = story(10, 'High Frequency', '高频故事', 'Apples', [
      chapter(101, [
        sentence(1001, '我吃苹果。', 'wǒ chī píng guǒ.', 'I eat an apple.', [
          token(0, '苹果', 'píng guǒ', 1),
          token(1, '苹果', 'píng guǒ', 1),
        ]),
        sentence(1002, '苹果很甜。', 'píng guǒ hěn tián.', 'The apple is sweet.', [
          token(0, '苹果', 'píng guǒ', 1),
        ]),
      ]),
    ]);

    const low = story(11, 'Low Frequency', '低频故事', 'One apple', [
      chapter(102, [
        sentence(1003, '一个苹果。', 'yí gè píng guǒ.', 'One apple.', [
          token(0, '苹果', 'píng guǒ', 1),
        ]),
      ]),
    ]);

    const other = story(12, 'Other Story', '其他故事', 'A banana', [
      chapter(103, [
        sentence(1004, '我吃香蕉。', 'wǒ chī xiāng jiāo.', 'I eat a banana.', [
          token(0, '香蕉', 'xiāng jiāo', 2),
        ]),
      ]),
    ]);

    const draft = story(
      13,
      'Draft',
      '草稿',
      'Draft apple',
      [
        chapter(104, [
          sentence(1005, '苹果。', 'píng guǒ.', 'Apple.', [token(0, '苹果', 'píng guǒ', 1)]),
        ]),
      ],
      'draft',
    );

    const titleOnly = story(14, 'Apple Orchard', '果园', 'Trees', []);
    const sentenceOnly = story(15, 'Tropical', '火龙果故事', 'Fruit', [
      chapter(105, [
        sentence(1006, '我们看见火龙果。', 'wǒ men kàn jiàn huǒ lóng guǒ.', 'We saw a dragonfruit.', [
          token(0, '我们', 'wǒ men', 3),
        ]),
      ]),
    ]);

    const stories = [high, low, other, draft, titleOnly, sentenceOnly];

    for (const query of ['苹果', '蘋果', 'píng guǒ', 'ping guo', 'PING', 'apple', 'APPLE']) {
      const matches = searchStoryMatches(query, stories, dictionary);
      expect(matches.get(high.id)?.count, query).toBe(3);
      expect(matches.get(low.id)?.count, query).toBe(1);
      expect(matches.get(high.id)?.snippet).toBe('我吃苹果。');
      expect(matches.has(other.id), query).toBe(false);
      expect(matches.has(draft.id), query).toBe(false);
    }

    const titleMatches = searchStoryMatches('orchard', stories, dictionary);
    expect(titleMatches.get(titleOnly.id)).toEqual({
      count: 0,
      snippet: null,
      titleMatch: true,
    });

    const sentenceMatches = searchStoryMatches('dragonfruit', stories, dictionary);
    expect(sentenceMatches.get(sentenceOnly.id)?.count).toBe(1);
    expect(sentenceMatches.get(sentenceOnly.id)?.snippet).toBe('我们看见火龙果。');
    expect(sentenceMatches.has(high.id)).toBe(false);
  });

  it('applies sentence fallback per sentence rather than per story', () => {
    const dictionary = new Map<number, DictionaryEntry>([
      [1, entry(1, '苹果', 'píng guǒ', ['apple'])],
    ]);
    const mixed = story(20, 'Mixed', '混合故事', '', [
      chapter(201, [
        sentence(2001, '我吃苹果。', 'wǒ chī píng guǒ.', 'I eat an apple.', [
          token(0, '苹果', 'píng guǒ', 1),
        ]),
        sentence(2002, '苹果很甜。', 'píng guǒ hěn tián.', 'The apple is sweet.', []),
        sentence(2003, '一个苹果。', 'yí gè píng guǒ.', 'One apple.', []),
      ]),
    ]);

    const matches = searchStoryMatches('苹果', [mixed], dictionary);
    expect(matches.get(mixed.id)?.count).toBe(3);
    expect(matches.get(mixed.id)?.snippet).toBe('我吃苹果。');
  });

  it('keeps ü distinct from u when matching pinyin', () => {
    const dictionary = new Map<number, DictionaryEntry>([
      [1, entry(1, '女', 'nǚ', ['woman'])],
      [2, entry(2, '奴', 'nú', ['slave'])],
    ]);
    const womanStory = story(30, 'Woman', '女字故事', '', [
      chapter(301, [
        sentence(3001, '一个女人。', 'yí gè nǚ rén.', 'One woman.', [
          token(0, '女', 'nǚ', 1),
        ]),
      ]),
    ]);
    const slaveStory = story(31, 'Slave', '奴字故事', '', [
      chapter(302, [
        sentence(3002, '一个奴隶。', 'yí gè nú lì.', 'One slave.', [
          token(0, '奴', 'nú', 2),
        ]),
      ]),
    ]);
    const stories = [womanStory, slaveStory];

    expect(searchStoryMatches('nǚ', stories, dictionary).get(womanStory.id)?.count).toBe(1);
    expect(searchStoryMatches('nǚ', stories, dictionary).has(slaveStory.id)).toBe(false);
    expect(searchStoryMatches('nü', stories, dictionary).get(womanStory.id)?.count).toBe(1);
    expect(searchStoryMatches('nü', stories, dictionary).has(slaveStory.id)).toBe(false);
    expect(searchStoryMatches('nú', stories, dictionary).get(slaveStory.id)?.count).toBe(1);
    expect(searchStoryMatches('nú', stories, dictionary).has(womanStory.id)).toBe(false);
    expect(searchStoryMatches('nu', stories, dictionary).get(slaveStory.id)?.count).toBe(1);
    expect(searchStoryMatches('nu', stories, dictionary).has(womanStory.id)).toBe(false);
  });

  it('returns no matches for blank queries and restricts to the given stories', () => {
    const dictionary = new Map<number, DictionaryEntry>([
      [1, entry(1, '苹果', 'píng guǒ', ['apple'])],
    ]);
    const high = story(40, 'High', '高频', '', [
      chapter(401, [
        sentence(4001, '我吃苹果。', 'wǒ chī píng guǒ.', 'I eat an apple.', [
          token(0, '苹果', 'píng guǒ', 1),
        ]),
      ]),
    ]);
    const low = story(41, 'Low', '低频', '', [
      chapter(402, [
        sentence(4002, '一个苹果。', 'yí gè píng guǒ.', 'One apple.', [
          token(0, '苹果', 'píng guǒ', 1),
        ]),
      ]),
    ]);

    expect(searchStoryMatches('', [high, low], dictionary).size).toBe(0);
    expect(searchStoryMatches(null, [high, low], dictionary).size).toBe(0);
    expect(searchStoryMatches('   ', [high, low], dictionary).size).toBe(0);

    const restricted = searchStoryMatches('苹果', [low], dictionary);
    expect(Array.from(restricted.keys())).toEqual([low.id]);
    expect(searchStoryMatches('苹果', [], dictionary).size).toBe(0);
  });
});
