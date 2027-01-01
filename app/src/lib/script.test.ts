import { describe, expect, it } from 'vitest';
import type { DictionaryEntry } from './types';
import {
  entryDisplay,
  hasTraditionalForms,
  scriptCharMap,
  sentenceDisplay,
  tokenDisplay,
} from './script';

function entry(
  id: number,
  simplified: string,
  traditional: string | null,
  frequencyRank: number | null = id,
  rest: Partial<DictionaryEntry> = {},
): DictionaryEntry {
  return {
    id,
    simplified,
    traditional,
    pinyin: 'pinyin',
    definitions: ['def'],
    hskLevel: 1,
    pos: null,
    frequencyRank,
    audioKey: null,
    ...rest,
  };
}

const dictionary = [
  entry(1, '学习', '學習', 10),
  entry(2, '学', '學', 5),
  entry(3, '习', '習', 50),
  entry(4, '书', '書', 20),
  entry(5, '里', '裡', 100),
  entry(6, '里', '裏', 300),
  entry(7, '猫', null, 40),
  entry(8, '老', '老', 30),
];

describe('entryDisplay', () => {
  it('returns simplified by default and traditional when available', () => {
    expect(entryDisplay(dictionary[0], 'simplified')).toBe('学习');
    expect(entryDisplay(dictionary[0], 'traditional')).toBe('學習');
  });

  it('falls back to simplified when traditional is missing or empty', () => {
    expect(entryDisplay(dictionary[6], 'traditional')).toBe('猫');
    expect(entryDisplay({ simplified: '你', traditional: '' }, 'traditional')).toBe('你');
    expect(entryDisplay(null, 'traditional')).toBe('');
  });
});

describe('tokenDisplay', () => {
  it('prefers exact dictionary entry mapping and never mutates input', () => {
    const e = dictionary[0];
    const snapshot = JSON.stringify(e);
    expect(tokenDisplay({ surface: '学习' }, e, 'traditional')).toBe('學習');
    expect(tokenDisplay({ surface: '学习' }, e, 'simplified')).toBe('学习');
    expect(JSON.stringify(e)).toBe(snapshot);
  });

  it('maps an inflected token surface containing the entry and falls back safely', () => {
    expect(tokenDisplay({ surface: '学习了' }, dictionary[0], 'traditional')).toBe('學習了');
    expect(tokenDisplay({ surface: '了' }, dictionary[0], 'traditional')).toBe('了');
    expect(tokenDisplay('你好', null, 'traditional')).toBe('你好');
  });
});

describe('scriptCharMap', () => {
  it('builds a deterministic single-character map preferring the most frequent entry', () => {
    const map = scriptCharMap(dictionary);
    expect(map.get('学')).toBe('學');
    expect(map.get('习')).toBe('習');
    expect(map.get('书')).toBe('書');
    // 里 has two variants: the lower frequencyRank (100) wins deterministically.
    expect(map.get('里')).toBe('裡');
    expect(hasTraditionalForms(dictionary)).toBe(true);
  });

  it('handles punctuation and mixed text via sentenceDisplay fallback', () => {
    expect(sentenceDisplay({ zhText: '学习，书。' }, dictionary, 'traditional')).toBe(
      '學習，書。',
    );
    expect(sentenceDisplay({ zhText: '学习，书。' }, dictionary, 'simplified')).toBe(
      '学习，书。',
    );
    // No mutation of canonical-ish input
    const sentence = { zhText: '学习' };
    sentenceDisplay(sentence, dictionary, 'traditional');
    expect(sentence.zhText).toBe('学习');
  });

  it('uses token/entry mappings for tokenized sentences and preserves intervening text', () => {
    const sentence = {
      zhText: '我爱学习！',
      tokens: [
        { surface: '我', entryId: 1, charStart: 0, charEnd: 1 },
        { surface: '学习', entryId: 1, charStart: 2, charEnd: 4 },
      ],
    };
    // 我 not in dictionary map -> stays 我; 学习 token mapped via entry id 1.
    expect(sentenceDisplay(sentence, dictionary, 'traditional')).toBe('我爱學習！');
  });

  it('missing traditional entries keep simplified characters', () => {
    expect(sentenceDisplay({ zhText: '猫好' }, dictionary, 'traditional')).toBe('猫好');
  });
});

describe('non-Chinese display (es/ru)', () => {
  const spanishDictionary = [
    entry(1, 'ser', null),
    entry(2, 'casa', null),
  ];

  it('returns Spanish surface/target text unchanged in both scripts', () => {
    expect(entryDisplay(spanishDictionary[0], 'traditional', 'es')).toBe('ser');
    expect(entryDisplay(spanishDictionary[1], 'simplified', 'es')).toBe('casa');
    expect(
      tokenDisplay({ surface: 'Soy' }, spanishDictionary[0], 'traditional', 'es'),
    ).toBe('Soy');
    expect(
      sentenceDisplay(
        {
          zhText: 'Soy una mujer.',
          tokens: [
            { surface: 'Soy', dictionaryEntryId: 1, charStart: 0, charEnd: 3 },
          ],
        },
        spanishDictionary,
        'traditional',
        'es',
      ),
    ).toBe('Soy una mujer.');
    expect(entryDisplay(null, 'traditional', 'es')).toBe('');
  });

  it('keeps Russian display unchanged', () => {
    expect(entryDisplay(entry(9, 'дом', null), 'traditional', 'ru')).toBe('дом');
    expect(
      tokenDisplay({ surface: 'дом' }, entry(9, 'дом', null), 'traditional', 'ru'),
    ).toBe('дом');
  });
});
