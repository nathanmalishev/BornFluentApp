import { describe, expect, it } from 'vitest';
import {
  buildNumberRound,
  colloquial,
  digitByDigit,
  judgeSpot,
  listNumberRounds,
  numberCatalog,
  numberLevelLabel,
  numberLevels,
  numberMatches,
  numberVariants,
  parseNumberAnswer,
  parseSpanishNumberAnswer,
  pinyinVariants,
  spanishNumberMatches,
  spotRound,
  spotRoundSeed,
  toChinese,
  toPinyin,
  toSpanishWords,
  toWords,
} from './numbers';

describe('number conversion', () => {
  it('converts common numbers', () => {
    expect(toChinese(0)).toBe('零');
    expect(toChinese(7)).toBe('七');
    expect(toChinese(10)).toBe('十');
    expect(toChinese(15)).toBe('十五');
    expect(toChinese(22)).toBe('二十二');
    expect(toChinese(105)).toBe('一百零五');
    expect(toChinese(200)).toBe('二百');
    expect(toChinese(999)).toBe('九百九十九');
    expect(toChinese(1001)).toBe('一千零一');
    expect(toChinese(1100)).toBe('一千一百');
    expect(toChinese(1200)).toBe('一千二百');
    expect(toChinese(10_000)).toBe('一万');
    expect(toChinese(12_050)).toBe('一万二千零五十');
  });

  it('produces colloquial and digit-by-digit variants', () => {
    expect(digitByDigit(105)).toBe('一零五');
    expect(colloquial(200)).toBe('两百');
    expect(colloquial(2000)).toBe('两千');
    expect(colloquial(1200)).toBe('一千二');
    expect(colloquial(12000)).toBe('一万二');
    expect(colloquial(1100)).toBe('一千一');
    expect(colloquial(11000)).toBe('一万一');
    expect(numberVariants(200)).toContain('两百');
    expect(numberVariants(105)).toContain('一零五');
    expect(numberVariants(12_050)).toContain('一万二千零五十');
  });
});

describe('number answer parsing and matching', () => {
  it('parses digits and Chinese numerals', () => {
    expect(parseNumberAnswer('105')).toBe(105);
    expect(parseNumberAnswer(' 1,200 ')).toBe(1200);
    expect(parseNumberAnswer('一百零五')).toBe(105);
    expect(parseNumberAnswer('一千二')).toBe(1200);
    expect(parseNumberAnswer('一千零二')).toBe(1002);
    expect(parseNumberAnswer('十猫')).toBeNull();
    expect(parseNumberAnswer('二百')).toBe(200);
    expect(parseNumberAnswer('一零五')).toBe(105);
    expect(parseNumberAnswer('zero')).toBeNull();
  });

  it('matches accepted variants and tone-less pinyin', () => {
    expect(numberMatches(105, '105')).toBe(true);
    expect(numberMatches(105, '一百零五')).toBe(true);
    expect(numberMatches(105, '一零五')).toBe(true);
    expect(numberMatches(105, 'yi bai ling wu')).toBe(true);
    expect(numberMatches(105, toPinyin(toChinese(105)))).toBe(true);
    expect(numberMatches(1200, '一千二')).toBe(true);
    expect(numberMatches(1100, '一千一')).toBe(true);
    expect(numberMatches(1100, 'yi qian yi')).toBe(true);
    expect(numberMatches(1002, '一千二')).toBe(false);
    expect(numberMatches(10, '十猫')).toBe(false);
    expect(numberMatches(200, '两百')).toBe(true);
    expect(numberMatches(105, '一百零六')).toBe(false);
    expect(numberMatches(105, null)).toBe(false);
  });
});

describe('Spanish numbers', () => {
  it('converts 0..99,999 to standard Spanish words', () => {
    const cases: Array<[number, string]> = [
      [0, 'cero'],
      [1, 'uno'],
      [7, 'siete'],
      [10, 'diez'],
      [15, 'quince'],
      [16, 'dieciséis'],
      [21, 'veintiuno'],
      [22, 'veintidós'],
      [26, 'veintiséis'],
      [29, 'veintinueve'],
      [30, 'treinta'],
      [31, 'treinta y uno'],
      [99, 'noventa y nueve'],
      [100, 'cien'],
      [101, 'ciento uno'],
      [105, 'ciento cinco'],
      [110, 'ciento diez'],
      [121, 'ciento veintiuno'],
      [200, 'doscientos'],
      [500, 'quinientos'],
      [700, 'setecientos'],
      [999, 'novecientos noventa y nueve'],
      [1000, 'mil'],
      [1001, 'mil uno'],
      [1100, 'mil cien'],
      [1200, 'mil doscientos'],
      [2000, 'dos mil'],
      [21_000, 'veintiún mil'],
      [31_000, 'treinta y un mil'],
      [34_445, 'treinta y cuatro mil cuatrocientos cuarenta y cinco'],
      [99_999, 'noventa y nueve mil novecientos noventa y nueve'],
    ];
    for (const [number, words] of cases) {
      expect(toSpanishWords(number)).toBe(words);
      expect(toWords(number, 'es')).toBe(words);
    }
    expect(toWords(105)).toBe('一百零五');
    expect(numberVariants(21, 'es')).toEqual(['veintiuno']);
    expect(numberVariants(21, 'es')).not.toEqual(numberVariants(21, 'zh'));
    expect(numberVariants(105)).toEqual(numberVariants(105, 'zh'));
    expect(pinyinVariants(105, 'es')).toEqual([]);
  });

  it('parses digits and Spanish words and matches accent-insensitively', () => {
    expect(parseNumberAnswer('1,200', 'es')).toBe(1200);
    expect(parseNumberAnswer('1.000', 'es')).toBe(1000);
    expect(parseNumberAnswer('34.445', 'es')).toBe(34_445);
    expect(parseNumberAnswer('1.5', 'es')).toBeNull();
    expect(parseNumberAnswer('1,5', 'es')).toBeNull();
    expect(parseNumberAnswer('veintidós', 'es')).toBe(22);
    expect(parseNumberAnswer('veintidos', 'es')).toBe(22);
    expect(parseNumberAnswer('treinta y un mil', 'es')).toBe(31_000);
    expect(parseNumberAnswer('veintiún mil', 'es')).toBe(21_000);
    expect(parseNumberAnswer('veintiun mil', 'es')).toBe(21_000);
    expect(parseNumberAnswer('noventa y nueve mil novecientos noventa y nueve', 'es')).toBe(
      99_999,
    );
    expect(parseNumberAnswer('cero', 'es')).toBe(0);
    expect(parseNumberAnswer('hola', 'es')).toBeNull();
    expect(parseNumberAnswer('105', 'es')).toBe(105);
    expect(parseNumberAnswer('105')).toBe(105);

    expect(spanishNumberMatches(22, 'veintidos')).toBe(true);
    expect(spanishNumberMatches(105, '¡Ciento cinco!')).toBe(true);
    expect(spanishNumberMatches(105, 'CIENTO CINCO')).toBe(true);
    expect(spanishNumberMatches(1200, '1200')).toBe(true);
    expect(spanishNumberMatches(31_000, 'treinta y un mil')).toBe(true);
    expect(numberMatches(105, '¡Ciento cinco!', 'es')).toBe(true);
    expect(numberMatches(105, '一百零五', 'es')).toBe(false);
    expect(numberMatches(105, 'ciento seis', 'es')).toBe(false);
    expect(numberMatches(105, null, 'es')).toBe(false);
    expect(spanishNumberMatches(22, 'veintidós')).toBe(true);
    expect(parseSpanishNumberAnswer('dieciséis')).toBe(16);
  });

  it('builds deterministic Spanish listening rounds', () => {
    const rounds = listNumberRounds('easy', 42, 10, 'es');
    const same = listNumberRounds('easy', 42, 10, 'es');
    expect(rounds).toHaveLength(10);
    expect(rounds.map((r) => r.value)).toEqual(same.map((r) => r.value));
    expect(new Set(rounds.map((r) => r.value)).size).toBe(10);
    expect(rounds.map((r) => r.value)).toEqual([46, 70, 9, 23, 30, 96, 29, 48, 57, 87]);
    for (const round of rounds) {
      const expected = toSpanishWords(round.value);
      expect(round.chinese).toBe(expected);
      expect(round.zhText).toBe(expected);
      expect(round.pinyin).toBe('');
      expect(round.variants).toEqual([expected]);
      expect(round.pinyinVariants).toEqual([]);
    }

    const built = buildNumberRound(21, 42, 0, 'es');
    expect(built.id).toBe('0-21');
    expect(built.zhText).toBe('veintiuno');
    expect(built.chinese).toBe('veintiuno');
    expect(built.pinyin).toBe('');
    expect(built.variants).toEqual(['veintiuno']);
    expect(built.pinyinVariants).toEqual([]);
    expect(buildNumberRound(21, 42, 0, 'es')).toEqual(built);
  });

  it('builds deterministic Spanish Spot Your Number sequences', () => {
    const sequence = spotRound('medium', 77, { total: 8, targetCount: 1, language: 'es' });
    const same = spotRound('medium', 77, { total: 8, targetCount: 1, language: 'es' });
    expect(sequence.items).toEqual(same.items);
    expect(sequence.target).toBe(735);
    expect(sequence.targetChinese).toBe('setecientos treinta y cinco');
    expect(sequence.targetPinyin).toBe('');
    expect(sequence.items).toHaveLength(8);
    expect(sequence.items.filter((item) => item.target)).toHaveLength(1);
    expect(sequence.items.map((item) => item.number)).toEqual([
      594, 284, 123, 504, 467, 735, 428, 169,
    ]);

    for (const item of sequence.items) {
      const expected = toSpanishWords(item.number);
      expect(item.zhText).toBe(expected);
      expect(item.pinyin).toBe('');
      expect(item.variants).toEqual([expected]);
      expect(item.durationMs).toBe(Math.max(700, 62 * Array.from(expected).length + 350));
    }

    const targetItem = sequence.items.find((item) => item.target)!;
    const wrongItem = sequence.items.find((item) => !item.target)!;
    expect(judgeSpot(sequence, { clip_index: targetItem.index, offset_ms: 100 })).toBe('correct');
    expect(
      judgeSpot(sequence, {
        clip_index: targetItem.index,
        offset_ms: Math.max(targetItem.durationMs, 3000) + 100,
      }),
    ).toBe('too_slow');
    expect(judgeSpot(sequence, { clip_index: wrongItem.index, offset_ms: 100 })).toBe(
      'wrong_number',
    );
  });
});

describe('number listening rounds', () => {
  it('exposes levels and labels', () => {
    expect(numberLevels()).toEqual(['easy', 'medium', 'hard']);
    expect(numberLevelLabel('easy')).toBe('1–99');
    expect(numberLevelLabel('medium')).toBe('100–999');
    expect(numberLevelLabel('hard')).toBe('1,000–99,999');
    expect(numberCatalog('easy')).toHaveLength(99);
    expect(numberCatalog('medium')).toHaveLength(120);
    expect(numberCatalog('hard')).toHaveLength(150);
  });

  it('is deterministic by seed, unique, and level-scoped', () => {
    const rounds = listNumberRounds('easy', 42, 10);
    const same = listNumberRounds('easy', 42, 10);
    expect(rounds).toHaveLength(10);
    expect(rounds.map((r) => r.value)).toEqual(same.map((r) => r.value));
    expect(new Set(rounds.map((r) => r.value)).size).toBe(10);
    expect(rounds.every((r) => r.value >= 1 && r.value <= 99)).toBe(true);
    expect(rounds.every((r) => r.variants.includes(r.zhText))).toBe(true);
    expect(rounds.map((r) => r.value)).toEqual([
      46, 70, 9, 23, 30, 96, 29, 48, 57, 87,
    ]);
    expect(rounds.map((r) => r.zhText)).toEqual([
      '四十六', '七十', '九', '二十三', '三十', '九十六', '二十九', '四十八', '五十七', '八十七',
    ]);

    const medium = listNumberRounds('medium', 42, 10);
    expect(medium.every((r) => r.value >= 100 && r.value <= 999)).toBe(true);
    const hard = listNumberRounds('hard', 42, 10);
    expect(hard.every((r) => r.value >= 1000 && r.value <= 99_999)).toBe(true);
  });

  it('builds round metadata and handles invalid limits', () => {
    const round = buildNumberRound(105, 1, 0);
    expect(round.id).toBe('0-105');
    expect(round.chinese).toBe('一百零五');
    expect(round.zhText).toBe('一零五');
    expect(round.pinyin).toBe(toPinyin(round.zhText));
    expect(listNumberRounds('easy', 1, 0)).toEqual([]);
  });
});

describe('spot your number', () => {
  it('builds a deterministic sequence with the target present', () => {
    const sequence = spotRound('medium', 77, { total: 8, targetCount: 1 });
    const same = spotRound('medium', 77, { total: 8, targetCount: 1 });
    expect(sequence.items).toEqual(same.items);
    expect(sequence.items).toHaveLength(8);
    expect(sequence.items.filter((item) => item.target)).toHaveLength(1);
    expect(sequence.items.some((item) => item.number === sequence.target)).toBe(true);
    expect(sequence.target).toBe(735);
    expect(sequence.items.map((item) => item.number)).toEqual([
      594, 284, 123, 504, 467, 735, 428, 169,
    ]);
    expect(sequence.items.every((item) => item.durationMs > 0)).toBe(true);
    expect(spotRoundSeed(77, 1)).toBe((77 + 7919) % 999_999_999);
  });

  it('judges target taps within the window and rejects wrong or late taps', () => {
    const sequence = spotRound('easy', 5, { total: 4, targetCount: 1 });
    const targetItem = sequence.items.find((item) => item.target)!;
    const wrongItem = sequence.items.find((item) => !item.target)!;

    expect(judgeSpot(sequence, { clip_index: targetItem.index, offset_ms: 100 })).toBe('correct');
    expect(judgeSpot(sequence, { clip_index: targetItem.index, offset_ms: 2900 })).toBe('correct');
    expect(judgeSpot(sequence, { clip_index: targetItem.index, offset_ms: 3100 })).toBe('too_slow');
    expect(
      judgeSpot(sequence, {
        clip_index: targetItem.index,
        offset_ms: targetItem.durationMs + 5000,
      }),
    ).toBe('too_slow');
    expect(judgeSpot(sequence, { clip_index: wrongItem.index, offset_ms: 100 })).toBe(
      'wrong_number',
    );
    expect(judgeSpot(sequence, { clip_index: 99 })).toBe('invalid_tap');
  });
});
