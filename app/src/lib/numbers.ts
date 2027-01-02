/**
 * Number utilities for the listening-game number modes.
 *
 * Exact TypeScript port of `lib/language_app/numbers.ex`:
 * Mandarin number→Chinese conversion (standard, colloquial 两/shorthand,
 * digit-by-digit), Spanish and French cardinal number words (0..99,999),
 * learner answer parsing/matching (digits, Chinese characters, tone-less
 * pinyin, or accent/punctuation-insensitive Spanish/French words),
 * deterministic number-round generation, and deterministic sequence/hit-window
 * validation for the Spot Your Number game.
 *
 * Seeded randomness uses the exact Erlang/OTP exsss PRNG, and `phash2` used for
 * catalog sampling / spoken-variant selection / target positions is ported from
 * OTP's `make_hash2` for the small-integer/atom/tuple terms used here, so seeded
 * sessions match the web reference.
 */

import { normalizeLanguage, type LanguageCode } from './languages';

export const NUMBER_LEVELS = ['easy', 'medium', 'hard'] as const;
export type NumberLevel = (typeof NUMBER_LEVELS)[number];

export const NUMBER_LISTEN_ROUND_LIMIT = 10;
export const NUMBER_SPOT_ROUND_LIMIT = 5;
export const NUMBER_SPOT_MAX_LIVES = 3;
export const NUMBER_SPOT_TOTAL_ITEMS = 8;
export const NUMBER_HIT_WINDOW_MS = 3000;

const DIGITS: Record<number, string> = {
  0: '零',
  1: '一',
  2: '二',
  3: '三',
  4: '四',
  5: '五',
  6: '六',
  7: '七',
  8: '八',
  9: '九',
};

const DIGIT_VALUES: Record<string, number> = {
  零: 0,
  〇: 0,
  一: 1,
  二: 2,
  两: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
};

const UNITS: Record<string, number> = {
  十: 10,
  百: 100,
  千: 1000,
  万: 10000,
};

const PINYIN: Record<string, string> = {
  零: 'líng',
  〇: 'líng',
  一: 'yī',
  二: 'èr',
  两: 'liǎng',
  三: 'sān',
  四: 'sì',
  五: 'wǔ',
  六: 'liù',
  七: 'qī',
  八: 'bā',
  九: 'jiǔ',
  十: 'shí',
  百: 'bǎi',
  千: 'qiān',
  万: 'wàn',
};

// ---------------------------------------------------------------------------
// Exact Erlang phash2 (subset used by the numbers module)
// ---------------------------------------------------------------------------

const HCONST = 0x9e3779b9;
const HCONST_3 = 0xdaa66d2b;
const HCONST_4 = 0x78dde6e4;
const HCONST_9 = 0x8ff34781;
const HCONST_11 = 0xcc623af3;
const ATOM_POS_HVALUE = 30563; // :erlang.phash2(:pos) / :pos bucket hvalue

function mix32(a: number, b: number, c: number): [number, number, number] {
  a = (a - b - c) >>> 0;
  a = (a ^ (c >>> 13)) >>> 0;
  b = (b - c - a) >>> 0;
  b = (b ^ (a << 8)) >>> 0;
  c = (c - a - b) >>> 0;
  c = (c ^ (b >>> 13)) >>> 0;
  a = (a - b - c) >>> 0;
  a = (a ^ (c >>> 12)) >>> 0;
  b = (b - c - a) >>> 0;
  b = (b ^ (a << 16)) >>> 0;
  c = (c - a - b) >>> 0;
  c = (c ^ (b >>> 5)) >>> 0;
  a = (a - b - c) >>> 0;
  a = (a ^ (c >>> 3)) >>> 0;
  b = (b - c - a) >>> 0;
  b = (b ^ (a << 10)) >>> 0;
  c = (c - a - b) >>> 0;
  c = (c ^ (b >>> 15)) >>> 0;
  return [a, b, c];
}

function uint32Hash(hash: number, expr: number, constant: number): number {
  const a = (constant + (expr >>> 0)) >>> 0;
  const b = constant >>> 0;
  return mix32(a, b, hash >>> 0)[2] >>> 0;
}

function hashTerm(hash: number, value: unknown): number {
  if (typeof value === 'number') {
    let y = value | 0;
    if (y < 0) {
      hash = uint32Hash(hash, -y, HCONST);
    }
    return uint32Hash(hash, y, HCONST);
  }
  if (value === 'pos') {
    if (hash === 0) return ATOM_POS_HVALUE >>> 0;
    return uint32Hash(hash, ATOM_POS_HVALUE, HCONST_3);
  }
  if (Array.isArray(value)) {
    hash = uint32Hash(hash, value.length, HCONST_9);
    for (const item of value) hash = hashTerm(hash, item);
    return hash;
  }
  return hash;
}

function phash2(value: unknown): number {
  return hashTerm(0, value) & ((1 << 27) - 1);
}

// ---------------------------------------------------------------------------
// Exact Erlang exsss PRNG (Xorshift116**, 58-bit state words)
// ---------------------------------------------------------------------------

const MASK64 = (1n << 64n) - 1n;
const MASK58 = (1n << 58n) - 1n;

interface ExsssRng {
  head: bigint;
  tail: bigint;
}

function splitmix64Next(x0: bigint): [bigint, bigint] {
  const x = (x0 + 0x9e3779b97f4a7c15n) & MASK64;
  let z = x;
  z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & MASK64;
  z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & MASK64;
  z = (z ^ (z >> 31n)) & MASK64;
  return [z, x];
}

function seed58(x0: bigint): [bigint, bigint] {
  let x = x0 & MASK64;
  for (;;) {
    const [z0, nextX] = splitmix64Next(x);
    const z = z0 & MASK58;
    if (z !== 0n) return [z, nextX];
    x = nextX;
  }
}

function seedRng(seed: number): ExsssRng {
  const a1 = BigInt(seed);
  const a2 = BigInt(seed + 1);
  const a3 = BigInt(seed + 2);
  const [, x0] = seed58(a1);
  const [s0, x1] = seed58(a2 ^ x0);
  const [s1] = seed58(a3 ^ x1);
  return { head: s0, tail: s1 };
}

function bsl58(value: bigint, shift: number): bigint {
  const mask = (1n << (58n - BigInt(shift))) - 1n;
  return (value & mask) << BigInt(shift);
}

function exsssNext(rng: ExsssRng): [bigint, ExsssRng] {
  const t0 = rng.tail & MASK58;
  const h = rng.head & MASK58;
  const b = h ^ bsl58(h, 24);
  const newHead = b ^ t0 ^ (b >> 11n) ^ (t0 >> 41n);
  const s = t0;
  const va = s + bsl58(s, 2);
  const maskedVa = va & MASK58;
  const vb = ((maskedVa & ((1n << 51n) - 1n)) << 7n) | (maskedVa >> 51n);
  const value = (vb * 9n) & MASK58;
  return [value, { head: t0, tail: newHead }];
}

function uniformS(n: number, rng: ExsssRng): [number, ExsssRng] {
  if (!Number.isInteger(n) || n < 1) {
    throw new Error(`uniform_s range must be a positive integer, got ${n}`);
  }
  const range = BigInt(n);
  const maxMinusRange = (1n << 58n) - range;
  let current = rng;
  for (;;) {
    const [value, nextRng] = exsssNext(current);
    if (value < range) return [Number(value) + 1, nextRng];
    const rem = value % range;
    if (value - rem <= maxMinusRange) return [Number(rem) + 1, nextRng];
    current = nextRng;
  }
}

// ---------------------------------------------------------------------------
// Chinese conversion / variants / parsing
// ---------------------------------------------------------------------------

export function normalizeNumberLevel(level: unknown): NumberLevel {
  if (level === 'easy' || level === 'medium' || level === 'hard') return level;
  if (typeof level === 'string') {
    const trimmed = level.trim();
    if (trimmed === 'easy' || trimmed === '1') return 'easy';
    if (trimmed === 'medium' || trimmed === '2') return 'medium';
    if (trimmed === 'hard' || trimmed === '3') return 'hard';
  }
  return 'easy';
}

export function numberLevelLabel(level: NumberLevel): string {
  switch (normalizeNumberLevel(level)) {
    case 'medium':
      return '100–999';
    case 'hard':
      return '1,000–99,999';
    default:
      return '1–99';
  }
}

export function numberLevels(): readonly NumberLevel[] {
  return NUMBER_LEVELS;
}

function chineseUnder10000(number: number): string {
  const parts: string[] = [];
  const digits: Array<[number, string]> = [
    [Math.floor(number / 1000), '千'],
    [Math.floor((number % 1000) / 100), '百'],
    [Math.floor((number % 100) / 10), '十'],
    [number % 10, ''],
  ];
  let started = false;
  let zeroPending = false;
  for (const [digit, unit] of digits) {
    if (digit === 0) {
      if (started) zeroPending = true;
      continue;
    }
    if (zeroPending && started) parts.push('零');
    parts.push(`${DIGITS[digit]}${unit}`);
    started = true;
    zeroPending = false;
  }
  return parts.join('');
}

export function toChinese(number: number): string {
  if (number === 0) return '零';
  if (number < 20 && number >= 10) {
    const tens = Math.floor(number / 10);
    const ones = number % 10;
    const prefix = tens === 1 ? '十' : `${DIGITS[tens]}十`;
    return ones === 0 ? prefix : `${prefix}${DIGITS[ones]}`;
  }
  if (number < 10000) return chineseUnder10000(number);
  if (number >= 10000 && number < 100000) {
    const high = Math.floor(number / 10000);
    const low = number % 10000;
    if (low === 0) return `${chineseUnder10000(high)}万`;
    if (low < 1000) return `${chineseUnder10000(high)}万零${chineseUnder10000(low)}`;
    return `${chineseUnder10000(high)}万${chineseUnder10000(low)}`;
  }
  return chineseUnder10000(number);
}

export function digitByDigit(number: number): string {
  return String(number)
    .split('')
    .map((digit) => DIGITS[Number(digit)])
    .join('');
}

function shortenTrailing(text: string, number: number): string {
  if (number < 1000) return text;
  if (number < 10000 && number % 100 === 0 && number % 1000 >= 100) {
    const digit = DIGITS[Math.floor((number % 1000) / 100)];
    const suffix = `${digit}百`;
    if (text.endsWith(suffix)) {
      const base = text.slice(0, -suffix.length);
      if (base !== '' && base !== text) return `${base}${digit}`;
    }
    return text;
  }
  if (number >= 10000 && number % 1000 === 0 && number % 10000 >= 1000) {
    const digitValue = Math.floor((number % 10000) / 1000);
    const digit = DIGITS[digitValue];
    const suffix = `${digit}千`;
    if (text.endsWith(suffix)) {
      const base = text.slice(0, -suffix.length);
      if (base !== '' && base !== text) return `${base}${digit}`;
    }
    return text;
  }
  return text;
}

export function colloquial(number: number): string {
  let text = toChinese(number);
  if (text.startsWith('二百')) text = `两百${text.slice(2)}`;
  if (text.startsWith('二千')) text = `两千${text.slice(2)}`;
  if (text.startsWith('二万')) text = `两万${text.slice(2)}`;
  text = text.replaceAll('二万', '两万');
  return shortenTrailing(text, number);
}

type NumberLanguage = 'zh' | 'es' | 'fr';

/** Mirrors `Numbers.normalize_language/1`: Spanish/French or Chinese fallback. */
export function normalizeNumberLanguage(language: unknown): NumberLanguage {
  const normalized = normalizeLanguage(language);
  if (normalized === 'es' || normalized === 'fr') return normalized;
  return 'zh';
}

// ---------------------------------------------------------------------------
// Spanish number words 0..99,999
// ---------------------------------------------------------------------------

const ES_UNITS: Record<number, string> = {
  0: 'cero',
  1: 'uno',
  2: 'dos',
  3: 'tres',
  4: 'cuatro',
  5: 'cinco',
  6: 'seis',
  7: 'siete',
  8: 'ocho',
  9: 'nueve',
};

const ES_TEENS: Record<number, string> = {
  10: 'diez',
  11: 'once',
  12: 'doce',
  13: 'trece',
  14: 'catorce',
  15: 'quince',
  16: 'dieciséis',
  17: 'diecisiete',
  18: 'dieciocho',
  19: 'diecinueve',
};

const ES_TWENTIES: Record<number, string> = {
  20: 'veinte',
  21: 'veintiuno',
  22: 'veintidós',
  23: 'veintitrés',
  24: 'veinticuatro',
  25: 'veinticinco',
  26: 'veintiséis',
  27: 'veintisiete',
  28: 'veintiocho',
  29: 'veintinueve',
};

const ES_TENS: Record<number, string> = {
  30: 'treinta',
  40: 'cuarenta',
  50: 'cincuenta',
  60: 'sesenta',
  70: 'setenta',
  80: 'ochenta',
  90: 'noventa',
};

const ES_HUNDREDS: Record<number, string> = {
  1: 'ciento',
  2: 'doscientos',
  3: 'trescientos',
  4: 'cuatrocientos',
  5: 'quinientos',
  6: 'seiscientos',
  7: 'setecientos',
  8: 'ochocientos',
  9: 'novecientos',
};

const ES_UNDER_30: Record<string, number> = {
  cero: 0,
  uno: 1,
  un: 1,
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
  seis: 6,
  siete: 7,
  ocho: 8,
  nueve: 9,
  diez: 10,
  once: 11,
  doce: 12,
  trece: 13,
  catorce: 14,
  quince: 15,
  dieciseis: 16,
  diecisiete: 17,
  dieciocho: 18,
  diecinueve: 19,
  veinte: 20,
  veintiuno: 21,
  veintiun: 21,
  veintidos: 22,
  veintitres: 23,
  veinticuatro: 24,
  veinticinco: 25,
  veintiseis: 26,
  veintisiete: 27,
  veintiocho: 28,
  veintinueve: 29,
};

const ES_TENS_WORDS: Record<string, number> = {
  treinta: 30,
  cuarenta: 40,
  cincuenta: 50,
  sesenta: 60,
  setenta: 70,
  ochenta: 80,
  noventa: 90,
};

const ES_HUNDRED_WORDS: Record<string, number> = {
  cien: 100,
  ciento: 100,
  doscientos: 200,
  trescientos: 300,
  cuatrocientos: 400,
  quinientos: 500,
  seiscientos: 600,
  setecientos: 700,
  ochocientos: 800,
  novecientos: 900,
};

function spanishUnder100(number: number): string {
  if (number < 10) return ES_UNITS[number];
  if (number < 20) return ES_TEENS[number];
  if (number < 30) return ES_TWENTIES[number];
  const tens = Math.floor(number / 10) * 10;
  const units = number % 10;
  const base = ES_TENS[tens];
  return units === 0 ? base : `${base} y ${ES_UNITS[units]}`;
}

function apocopateBeforeMil(phrase: string): string {
  if (phrase.endsWith('veintiuno')) {
    return `${phrase.slice(0, -'veintiuno'.length)}veintiún`;
  }
  if (phrase.endsWith('uno')) {
    return `${phrase.slice(0, -'uno'.length)}un`;
  }
  return phrase;
}

/** Converts 0..99,999 to standard Spanish cardinal words. */
export function toSpanishWords(number: number): string {
  if (!Number.isInteger(number) || number < 0) return String(number);
  if (number === 0) return 'cero';
  if (number < 100) return spanishUnder100(number);
  if (number === 100) return 'cien';
  if (number < 1000) {
    const hundreds = Math.floor(number / 100);
    const rest = number % 100;
    const base = ES_HUNDREDS[hundreds];
    return rest === 0 ? base : `${base} ${spanishUnder100(rest)}`;
  }
  if (number < 100_000) {
    const thousands = Math.floor(number / 1000);
    const rest = number % 1000;
    const prefix =
      thousands === 1
        ? 'mil'
        : `${apocopateBeforeMil(spanishUnder100(thousands))} mil`;
    return rest === 0 ? prefix : `${prefix} ${toSpanishWords(rest)}`;
  }
  return String(number);
}

/** Accent- and punctuation-insensitive Spanish word normalization. */
export function normalizeSpanishWords(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Mn}+/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, ' ')
    .trim()
    .replace(/\s+/gu, ' ');
}

function parseSpanishUnder100(tokens: string[]): number | null {
  if (tokens.length === 1) {
    const single = tokens[0];
    const value = ES_UNDER_30[single] ?? ES_TENS_WORDS[single];
    return value ?? null;
  }
  if (tokens.length === 3 && tokens[1] === 'y') {
    const tensValue = ES_TENS_WORDS[tokens[0]];
    const unitValue = ES_UNDER_30[tokens[2]];
    if (
      typeof tensValue === 'number' &&
      typeof unitValue === 'number' &&
      unitValue >= 1 &&
      unitValue <= 9
    ) {
      return tensValue + unitValue;
    }
    return null;
  }
  return null;
}

function parseSpanishUnder1000(tokens: string[]): number | null {
  if (tokens.length === 0) return null;
  const [head, ...rest] = tokens;
  const base = ES_HUNDRED_WORDS[head];
  if (base === undefined) return parseSpanishUnder100(tokens);
  if (rest.length === 0) return base;
  if (rest[0] === 'y') {
    const value = parseSpanishUnder100(rest.slice(1));
    return value === null ? null : base + value;
  }
  const value = parseSpanishUnder100(rest);
  return value === null ? null : base + value;
}

function parseSpanishThousandsMultiplier(tokens: string[]): number | null {
  if (tokens.length === 0) return 1;
  const value = parseSpanishUnder100(tokens);
  if (value !== null && value >= 1 && value <= 99) return value;
  return null;
}

function parseSpanishTokens(tokens: string[]): number | null {
  const milIndex = tokens.indexOf('mil');
  if (milIndex === -1) return parseSpanishUnder1000(tokens);
  const thousandsTokens = tokens.slice(0, milIndex);
  const remainder = tokens.slice(milIndex + 1);
  const multiplier = parseSpanishThousandsMultiplier(thousandsTokens);
  if (multiplier === null) return null;
  const remainderValue = remainder.length === 0 ? 0 : parseSpanishUnder1000(remainder);
  if (remainderValue === null) return null;
  return multiplier * 1000 + remainderValue;
}

/** Parses digits or Spanish number words into an integer, or null. */
export function parseSpanishNumberAnswer(answer: unknown): number | null {
  if (typeof answer !== 'string') return null;
  const raw = answer.trim();
  if (raw === '') return null;
  if (/^\d+$/.test(raw)) {
    const parsed = Number(raw);
    return Number.isSafeInteger(parsed) ? parsed : null;
  }
  if (/^\d{1,3}([.,\s]\d{3})+$/.test(raw)) {
    const parsed = Number(raw.replace(/[.,\s]/g, ''));
    return Number.isSafeInteger(parsed) ? parsed : null;
  }
  return parseSpanishTokens(normalizeSpanishWords(raw).split(' ').filter(Boolean));
}

/** Accent- and punctuation-insensitive Spanish number word matching. */
export function spanishNumberMatches(number: number, answer: unknown): boolean {
  if (!Number.isInteger(number) || number < 0 || typeof answer !== 'string') return false;
  return (
    parseSpanishNumberAnswer(answer) === number ||
    normalizeSpanishWords(answer) === normalizeSpanishWords(toSpanishWords(number))
  );
}

// ---------------------------------------------------------------------------
// French number words 0..99,999
// ---------------------------------------------------------------------------

const FR_SMALL: Record<number, string> = {
  0: 'zéro',
  1: 'un',
  2: 'deux',
  3: 'trois',
  4: 'quatre',
  5: 'cinq',
  6: 'six',
  7: 'sept',
  8: 'huit',
  9: 'neuf',
  10: 'dix',
  11: 'onze',
  12: 'douze',
  13: 'treize',
  14: 'quatorze',
  15: 'quinze',
  16: 'seize',
};

const FR_UNITS: Record<number, string> = {
  1: 'un',
  2: 'deux',
  3: 'trois',
  4: 'quatre',
  5: 'cinq',
  6: 'six',
  7: 'sept',
  8: 'huit',
  9: 'neuf',
};

const FR_TENS: Record<number, string> = {
  20: 'vingt',
  30: 'trente',
  40: 'quarante',
  50: 'cinquante',
  60: 'soixante',
};

const FR_SMALL_WORDS: Record<string, number> = {
  zero: 0,
  un: 1,
  deux: 2,
  trois: 3,
  quatre: 4,
  cinq: 5,
  six: 6,
  sept: 7,
  huit: 8,
  neuf: 9,
  dix: 10,
  onze: 11,
  douze: 12,
  treize: 13,
  quatorze: 14,
  quinze: 15,
  seize: 16,
};

const FR_UNITS_WORDS: Record<string, number> = {
  un: 1,
  deux: 2,
  trois: 3,
  quatre: 4,
  cinq: 5,
  six: 6,
  sept: 7,
  huit: 8,
  neuf: 9,
};

const FR_TENS_WORDS: Record<string, number> = {
  vingt: 20,
  trente: 30,
  quarante: 40,
  cinquante: 50,
  soixante: 60,
};

function frenchUnder100(number: number): string {
  if (number < 17) return FR_SMALL[number];
  if (number < 20) return `dix-${FR_UNITS[number - 10]}`;
  if (number < 70) {
    const tens = Math.floor(number / 10) * 10;
    const units = number % 10;
    const base = FR_TENS[tens];
    if (units === 0) return base;
    if (units === 1) return `${base} et un`;
    return `${base}-${FR_UNITS[units]}`;
  }
  if (number === 71) return 'soixante et onze';
  if (number < 80) return `soixante-${frenchUnder100(number - 60)}`;
  if (number === 80) return 'quatre-vingts';
  return `quatre-vingt-${frenchUnder100(number - 80)}`;
}

function frenchUnder1000(number: number): string {
  const hundreds = Math.floor(number / 100);
  const rest = number % 100;
  if (hundreds === 0) return frenchUnder100(rest);
  if (hundreds === 1) {
    return rest === 0 ? 'cent' : `cent ${frenchUnder100(rest)}`;
  }
  return rest === 0
    ? `${FR_UNITS[hundreds]} cents`
    : `${FR_UNITS[hundreds]} cent ${frenchUnder100(rest)}`;
}

/** Converts 0..99,999 to standard French cardinal words. */
export function toFrenchWords(number: number): string {
  if (!Number.isInteger(number) || number < 0) return String(number);
  if (number === 0) return 'zéro';
  if (number < 100) return frenchUnder100(number);
  if (number < 1000) return frenchUnder1000(number);
  if (number < 100_000) {
    const thousands = Math.floor(number / 1000);
    const rest = number % 1000;
    const prefix =
      thousands === 1
        ? 'mille'
        : `${frenchUnder100(thousands).replace(/vingts$/, 'vingt')} mille`;
    return rest === 0 ? prefix : `${prefix} ${frenchUnder1000(rest)}`;
  }
  return String(number);
}

/** Accent- and punctuation-insensitive French word normalization. */
export function normalizeFrenchWords(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Mn}+/gu, '')
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .replace(/[^a-z0-9]+/gu, ' ')
    .trim()
    .replace(/\s+/gu, ' ');
}

function frenchParseUnder20(tokens: string[]): number | null {
  if (tokens.length === 1) {
    const value = FR_SMALL_WORDS[tokens[0]];
    return value === undefined ? null : value;
  }
  if (tokens.length === 2 && tokens[0] === 'dix') {
    const value = FR_UNITS_WORDS[tokens[1]];
    if (value !== undefined && value >= 7 && value <= 9) return 10 + value;
  }
  return null;
}

function frenchParseQuatre(rest: string[]): number | null {
  if (rest.length === 1 && (rest[0] === 'vingts' || rest[0] === 'vingt')) return 80;
  if (rest[0] === 'vingts') return null;
  if (rest[0] === 'vingt') {
    const value = frenchParseUnder20(rest.slice(1));
    if (value !== null && value >= 1 && value <= 19) return 80 + value;
    return null;
  }
  return null;
}

function frenchParseUnder100(tokens: string[]): number | null {
  if (tokens.length === 1 && tokens[0] === 'zero') return 0;
  if (tokens.length === 1 && tokens[0] === 'quatre') return 4;
  if (tokens.length >= 2 && tokens[0] === 'quatre') return frenchParseQuatre(tokens.slice(1));
  if (tokens.length === 1 && tokens[0] === 'soixante') return 60;
  if (
    tokens.length === 3 &&
    tokens[0] === 'soixante' &&
    tokens[1] === 'et' &&
    tokens[2] === 'un'
  ) {
    return 61;
  }
  if (
    tokens.length === 3 &&
    tokens[0] === 'soixante' &&
    tokens[1] === 'et' &&
    tokens[2] === 'onze'
  ) {
    return 71;
  }
  if (tokens.length >= 2 && tokens[0] === 'soixante') {
    const value = frenchParseUnder20(tokens.slice(1));
    if (value !== null && value >= 2 && value <= 19 && value !== 11) return 60 + value;
    return null;
  }
  if (tokens.length >= 1 && FR_TENS_WORDS[tokens[0]] !== undefined) {
    const base = FR_TENS_WORDS[tokens[0]];
    const rest = tokens.slice(1);
    if (rest.length === 0) return base;
    if (rest.length === 2 && rest[0] === 'et' && rest[1] === 'un') return base + 1;
    if (rest.length === 1) {
      const unitValue = FR_UNITS_WORDS[rest[0]];
      if (unitValue !== undefined && unitValue >= 2 && unitValue <= 9) {
        return base + unitValue;
      }
      return null;
    }
    return null;
  }
  return frenchParseUnder20(tokens);
}

function frenchParseUnder1000(tokens: string[]): number | null {
  if (tokens.length === 1 && tokens[0] === 'cent') return 100;
  if (tokens.length === 1 && tokens[0] === 'cents') return null;
  if (tokens.length >= 2 && tokens[0] === 'cent') {
    const value = frenchParseUnder100(tokens.slice(1));
    if (value !== null && value >= 1 && value <= 99) return 100 + value;
    return null;
  }
  if (
    tokens.length >= 2 &&
    (tokens[1] === 'cent' || tokens[1] === 'cents')
  ) {
    const unitValue = FR_UNITS_WORDS[tokens[0]];
    if (unitValue !== undefined && unitValue >= 2 && unitValue <= 9) {
      const rest = tokens.slice(2);
      if (rest.length === 0) return unitValue * 100;
      if (tokens[1] === 'cent') {
        const value = frenchParseUnder100(rest);
        if (value !== null && value >= 1 && value <= 99) return unitValue * 100 + value;
      }
      return null;
    }
  }
  const value = frenchParseUnder100(tokens);
  if (value !== null && value >= 0 && value <= 99) return value;
  return null;
}

function frenchParseThousandsMultiplier(tokens: string[]): number | null {
  if (tokens.length === 0) return 1;
  const value = frenchParseUnder100(tokens);
  if (value !== null && value >= 1 && value <= 99) return value;
  return null;
}

function frenchParseRemainder(tokens: string[]): number | null {
  if (tokens.length === 0) return 0;
  const value = frenchParseUnder1000(tokens);
  if (value !== null && value >= 0 && value <= 999) return value;
  return null;
}

function frenchParseTokens(tokens: string[]): number | null {
  const milIndex = tokens.indexOf('mille');
  if (milIndex === -1) return frenchParseRemainder(tokens);
  const thousandsTokens = tokens.slice(0, milIndex);
  const remainder = tokens.slice(milIndex + 1);
  const multiplier = frenchParseThousandsMultiplier(thousandsTokens);
  if (multiplier === null) return null;
  const remainderValue = frenchParseRemainder(remainder);
  if (remainderValue === null) return null;
  const value = multiplier * 1000 + remainderValue;
  return value <= 99_999 ? value : null;
}

function normalizeFrenchDigits(text: string): string {
  return text
    .replace(/[０-９]/gu, (char) =>
      String.fromCharCode(char.charCodeAt(0) - 0xff10 + '0'.charCodeAt(0)),
    )
    .replace(/，/g, ',')
    .replace(/．/g, '.')
    .replace(/　/g, ' ');
}

/** Parses digits or French number words into an integer, or null. */
export function parseFrenchNumberAnswer(answer: unknown): number | null {
  if (typeof answer !== 'string') return null;
  const raw = normalizeFrenchDigits(answer).trim();
  if (raw === '') return null;
  if (/^\d+$/u.test(raw)) {
    const parsed = Number(raw);
    return Number.isSafeInteger(parsed) ? parsed : null;
  }
  if (/^\d{1,3}([.,\s\u00A0\u202F]\d{3})+$/u.test(raw)) {
    const parsed = Number(raw.replace(/[.,\s\u00A0\u202F]/gu, ''));
    return Number.isSafeInteger(parsed) ? parsed : null;
  }
  const normalizedWords = normalizeFrenchWords(answer);
  if (normalizedWords === '') return null;
  return frenchParseTokens(normalizedWords.split(' ').filter(Boolean));
}

/** Accent- and punctuation-insensitive French number word matching. */
export function frenchNumberMatches(number: number, answer: unknown): boolean {
  if (!Number.isInteger(number) || number < 0 || typeof answer !== 'string') return false;
  return (
    parseFrenchNumberAnswer(answer) === number ||
    normalizeFrenchWords(answer) === normalizeFrenchWords(toFrenchWords(number))
  );
}

function latinNumberWords(number: number, language: 'es' | 'fr'): string {
  return language === 'es' ? toSpanishWords(number) : toFrenchWords(number);
}

export function numberVariants(
  number: number,
  language: LanguageCode = 'zh',
): string[] {
  const normalized = normalizeNumberLanguage(language);
  if (normalized === 'es') return [toSpanishWords(number)];
  if (normalized === 'fr') return [toFrenchWords(number)];
  const variants = [toChinese(number), colloquial(number), digitByDigit(number)].filter(
    (value) => value !== '',
  );
  return Array.from(new Set(variants));
}

export function toPinyin(chineseText: string): string {
  return Array.from(chineseText)
    .map((grapheme) => PINYIN[grapheme] ?? grapheme)
    .join(' ');
}

export function pinyinVariants(
  number: number,
  language: LanguageCode = 'zh',
): string[] {
  const normalized = normalizeNumberLanguage(language);
  if (normalized === 'es' || normalized === 'fr') return [];
  return numberVariants(number).map((variant) => toPinyin(variant));
}

export function toWords(number: number, language: LanguageCode = 'zh'): string {
  const normalized = normalizeNumberLanguage(language);
  if (normalized === 'es') return toSpanishWords(number);
  if (normalized === 'fr') return toFrenchWords(number);
  return toChinese(number);
}

function parseChinese(text: string): number | null {
  const chars = Array.from(text);
  const hasUnit = chars.some((char) => char in UNITS);
  if (!hasUnit) {
    if (chars.every((char) => char in DIGIT_VALUES)) {
      return Number(chars.map((char) => DIGIT_VALUES[char]).join(''));
    }
    return null;
  }
  if (chars.every((char) => char in DIGIT_VALUES || char in UNITS)) {
    return parseChineseWithUnits(chars);
  }
  return null;
}

function nextLowerUnit(unit: string | undefined): number {
  if (unit === '万') return 1000;
  if (unit === '千') return 100;
  if (unit === '百') return 10;
  return 1;
}

function parseChineseWithUnits(chars: string[]): number {
  const shorthand =
    chars.length >= 3 &&
    !chars.some((char) => char === '零' || char === '〇') &&
    chars[chars.length - 1] in DIGIT_VALUES &&
    chars[chars.length - 2] in UNITS;
  if (shorthand) {
    const prefix = chars.slice(0, -1);
    const lastDigit = chars[chars.length - 1];
    const digit = DIGIT_VALUES[lastDigit];
    let lastUnit: string | undefined;
    for (let i = prefix.length - 1; i >= 0; i -= 1) {
      if (prefix[i] in UNITS) {
        lastUnit = prefix[i];
        break;
      }
    }
    return (
      parseChineseWithUnitsNormal(prefix) + digit * nextLowerUnit(lastUnit)
    );
  }
  return parseChineseWithUnitsNormal(chars);
}

function parseChineseWithUnitsNormal(chars: string[]): number {
  let total = 0;
  let section = 0;
  let number = 0;
  for (const char of chars) {
    if (char in DIGIT_VALUES) {
      number = DIGIT_VALUES[char];
    } else if (char === '万') {
      section += number;
      if (section !== 0) {
        total += section * 10000;
        section = 0;
      }
      number = 0;
    } else if (char in UNITS) {
      const unit = UNITS[char];
      const multiplier = number === 0 ? 1 : number;
      section += multiplier * unit;
      number = 0;
    }
  }
  return total + section + number;
}

export function parseNumberAnswer(
  answer: unknown,
  language: LanguageCode = 'zh',
): number | null {
  const normalized = normalizeNumberLanguage(language);
  if (normalized === 'es') return parseSpanishNumberAnswer(answer);
  if (normalized === 'fr') return parseFrenchNumberAnswer(answer);
  if (typeof answer !== 'string') return null;
  const cleaned = answer.trim().replace(/[\s,。.、，!?！？]/gu, '');
  if (cleaned === '') return null;
  if (/^\d+$/.test(cleaned)) {
    const parsed = Number(cleaned);
    return Number.isSafeInteger(parsed) ? parsed : null;
  }
  if (/^\p{Script=Han}+$/u.test(cleaned)) return parseChinese(cleaned);
  return null;
}

function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[^\p{Script=Han}\p{L}\d]/gu, '')
    .toLowerCase();
}

function normalizePinyinText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[^\p{L}]/gu, '')
    .toLowerCase();
}

export function numberMatches(
  number: number,
  answer: unknown,
  language: LanguageCode = 'zh',
): boolean {
  const normalized = normalizeNumberLanguage(language);
  if (normalized === 'es') return spanishNumberMatches(number, answer);
  if (normalized === 'fr') return frenchNumberMatches(number, answer);
  if (!Number.isInteger(number) || typeof answer !== 'string') return false;
  const cleanedChinese = normalizeText(answer);
  const parsed = parseNumberAnswer(answer);
  if (parsed === number) return true;
  if (numberVariants(number).some((variant) => normalizeText(variant) === cleanedChinese)) {
    return true;
  }
  const normalizedPinyin = normalizePinyinText(answer);
  return pinyinVariants(number).some(
    (variant) => normalizePinyinText(variant) === normalizedPinyin,
  );
}

// ---------------------------------------------------------------------------
// Deterministic round generation
// ---------------------------------------------------------------------------

export function normalizeNumberSeed(seed: unknown): number {
  if (typeof seed === 'number' && Number.isInteger(seed) && seed >= 0) {
    return seed % 1_000_000_000;
  }
  if (typeof seed === 'string') {
    const trimmed = seed.trim();
    if (/^[+-]?\d+$/.test(trimmed)) {
      const parsed = Number(trimmed);
      if (Number.isInteger(parsed) && parsed >= 0) return parsed % 1_000_000_000;
    }
  }
  return 1;
}

function sampleRange(min: number, max: number, count: number, salt: number): number[] {
  const keyed: Array<[number, number]> = [];
  for (let value = min; value <= max; value += 1) {
    keyed.push([phash2([salt, value]), value]);
  }
  keyed.sort((a, b) => (a[0] !== b[0] ? a[0] - b[0] : a[1] - b[1]));
  return keyed
    .slice(0, count)
    .map(([, value]) => value)
    .sort((a, b) => a - b);
}

export function numberCatalog(level: unknown): number[] {
  const normalized = normalizeNumberLevel(level);
  if (normalized === 'easy') {
    return Array.from({ length: 99 }, (_, index) => index + 1);
  }
  if (normalized === 'medium') return sampleRange(100, 999, 120, 101);
  return [
    ...sampleRange(1000, 9999, 100, 202),
    ...sampleRange(10000, 99999, 50, 303),
  ];
}

function pickSpokenVariant(
  number: number,
  readingVariants: string[],
  seed: number,
  index: number,
  language: LanguageCode = 'zh',
): string {
  const normalized = normalizeNumberLanguage(language);
  if (normalized === 'es' || normalized === 'fr') {
    return latinNumberWords(number, normalized);
  }
  const bucket = phash2([seed, index]) % 3;
  let kind: string;
  if (bucket === 0) kind = toChinese(number);
  else if (bucket === 1) kind = colloquial(number);
  else kind = number >= 100 ? digitByDigit(number) : toChinese(number);
  return readingVariants.includes(kind) ? kind : readingVariants[0];
}

export interface NumberRound {
  id: string;
  index: number;
  value: number;
  chinese: string;
  zhText: string;
  pinyin: string;
  variants: string[];
  pinyinVariants: string[];
}

export function buildNumberRound(
  number: number,
  seed: unknown,
  index: number,
  language: LanguageCode = 'zh',
): NumberRound {
  const normalizedSeed = normalizeNumberSeed(seed);
  const normalizedLanguage = normalizeNumberLanguage(language);
  if (normalizedLanguage === 'es' || normalizedLanguage === 'fr') {
    const words = latinNumberWords(number, normalizedLanguage);
    return {
      id: `${index}-${number}`,
      index,
      value: number,
      chinese: words,
      zhText: words,
      pinyin: '',
      variants: [words],
      pinyinVariants: [],
    };
  }
  const variants = numberVariants(number);
  const spoken = pickSpokenVariant(number, variants, normalizedSeed, index + 1);
  return {
    id: `${index}-${number}`,
    index,
    value: number,
    chinese: toChinese(number),
    zhText: spoken,
    pinyin: toPinyin(spoken),
    variants,
    pinyinVariants: variants.map((variant) => toPinyin(variant)),
  };
}

function randomNumber(level: NumberLevel, rng: ExsssRng): [number, ExsssRng] {
  const values = numberCatalog(level);
  const [pick, nextRng] = uniformS(values.length, rng);
  return [values[pick - 1], nextRng];
}

function pickUniqueNumber(
  level: NumberLevel,
  rng: ExsssRng,
  used: Set<number>,
): { number: number; rng: ExsssRng } | null {
  let current = rng;
  for (let tries = 0; tries <= 200; tries += 1) {
    const [number, nextRng] = randomNumber(level, current);
    current = nextRng;
    if (!used.has(number)) return { number, rng: current };
  }
  return null;
}

export function listNumberRounds(
  level: unknown,
  seed: unknown,
  limit = NUMBER_LISTEN_ROUND_LIMIT,
  language: LanguageCode = 'zh',
): NumberRound[] {
  if (!Number.isInteger(limit) || limit <= 0) return [];
  const normalizedLevel = normalizeNumberLevel(level);
  const normalizedSeed = normalizeNumberSeed(seed);
  let rng = seedRng(normalizedSeed);
  const used = new Set<number>();
  const rounds: NumberRound[] = [];
  for (let index = 0; index < limit; index += 1) {
    const picked = pickUniqueNumber(normalizedLevel, rng, used);
    if (!picked) break;
    rng = picked.rng;
    used.add(picked.number);
    rounds.push(buildNumberRound(picked.number, normalizedSeed, index, language));
  }
  return rounds;
}

// ---------------------------------------------------------------------------
// Spot Your Number
// ---------------------------------------------------------------------------

export interface SpotItem {
  index: number;
  number: number;
  zhText: string;
  pinyin: string;
  variants: string[];
  target: boolean;
  durationMs: number;
  gapMs: number;
  startMs: number;
  endMs: number;
  hitDeadlineMs: number;
}

export interface SpotSequence {
  id: string;
  level: NumberLevel;
  seed: number;
  target: number;
  targetChinese: string;
  targetPinyin: string;
  total: number;
  items: SpotItem[];
  totalDurationMs: number;
}

export interface SpotRoundOptions {
  total?: number;
  targetCount?: number;
  minGapMs?: number;
  maxGapMs?: number;
  language?: LanguageCode;
}

function normalizeTotal(total: unknown): number {
  if (typeof total === 'number' && Number.isInteger(total) && total >= 4 && total <= 12) {
    return total;
  }
  return 8;
}

function normalizeTargetCount(count: unknown, total: number): number {
  if (typeof count === 'number' && Number.isInteger(count) && count >= 1) {
    return Math.min(count, Math.max(Math.floor(total / 2), 1));
  }
  return 1;
}

function randomDistractor(
  level: NumberLevel,
  target: number,
  rng: ExsssRng,
  used: Set<number>,
): [number, ExsssRng] {
  let current = rng;
  for (let tries = 0; tries <= 200; tries += 1) {
    const [number, nextRng] = randomNumber(level, current);
    current = nextRng;
    if (number !== target && !used.has(number)) return [number, current];
  }
  return [target + 1, current];
}

function pickPositions(total: number, count: number, seed: number): number[] {
  const positions = Array.from({ length: total }, (_, index) => index);
  positions.sort((a, b) => {
    const ha = phash2([seed, 'pos', a]);
    const hb = phash2([seed, 'pos', b]);
    return ha !== hb ? ha - hb : a - b;
  });
  return positions.slice(0, count);
}

function hitWindowMs(durationMs: number): number {
  return Math.max(durationMs, NUMBER_HIT_WINDOW_MS);
}

function estimateDurationMs(spoken: string, language: LanguageCode = 'zh'): number {
  const normalized = normalizeNumberLanguage(language);
  if (normalized === 'es' || normalized === 'fr') {
    return Math.max(700, 62 * Array.from(spoken).length + 350);
  }
  return Math.max(700, 180 * Array.from(spoken).length + 350);
}

function randomGap(minGap: number, maxGap: number, rng: ExsssRng): [number, ExsssRng] {
  const max = Math.max(maxGap, minGap);
  const [value, nextRng] = uniformS(max - minGap + 1, rng);
  return [minGap + value - 1, nextRng];
}

export function spotRoundSeed(seed: unknown, roundIndex: number): number {
  return (normalizeNumberSeed(seed) + roundIndex * 7919) % 999_999_999;
}

export function spotRound(
  level: unknown,
  seed: unknown,
  opts: SpotRoundOptions = {},
): SpotSequence {
  const normalizedLevel = normalizeNumberLevel(level);
  const normalizedSeed = normalizeNumberSeed(seed);
  const language = normalizeNumberLanguage(opts.language);
  let rng = seedRng(normalizedSeed);
  const total = normalizeTotal(opts.total);
  const targetCount = normalizeTargetCount(opts.targetCount, total);
  const minGap = typeof opts.minGapMs === 'number' ? opts.minGapMs : 800;
  const maxGap = typeof opts.maxGapMs === 'number' ? opts.maxGapMs : 2000;

  let target: number;
  [target, rng] = randomNumber(normalizedLevel, rng);

  const distractors: number[] = [];
  const distractorSet = new Set<number>();
  const distractorCount = Math.max(total - targetCount, 0);
  for (let index = 0; index < distractorCount; index += 1) {
    let number: number;
    [number, rng] = randomDistractor(normalizedLevel, target, rng, distractorSet);
    distractorSet.add(number);
    distractors.push(number);
  }

  const targetPositions = new Set(pickPositions(total, targetCount, normalizedSeed));
  const items: SpotItem[] = [];
  let remaining = distractors;
  let cursor = 0;

  for (let index = 0; index < total; index += 1) {
    let number: number;
    if (targetPositions.has(index)) {
      number = target;
    } else {
      number = remaining[0];
      remaining = remaining.slice(1);
    }
    const variants = numberVariants(number, language);
    const spoken = pickSpokenVariant(number, variants, normalizedSeed, index + 1, language);
    const durationMs = estimateDurationMs(spoken, language);
    let gap: number;
    [gap, rng] = randomGap(minGap, maxGap, rng);
    items.push({
      index,
      number,
      zhText: spoken,
      pinyin: language === 'es' || language === 'fr' ? '' : toPinyin(spoken),
      variants,
      target: number === target,
      durationMs,
      gapMs: gap,
      startMs: cursor,
      endMs: cursor + durationMs,
      hitDeadlineMs: cursor + hitWindowMs(durationMs),
    });
    cursor += durationMs + gap;
  }

  return {
    id: `${normalizedLevel}-${normalizedSeed}`,
    level: normalizedLevel,
    seed: normalizedSeed,
    target,
    targetChinese:
      language === 'es'
        ? toSpanishWords(target)
        : language === 'fr'
          ? toFrenchWords(target)
          : toChinese(target),
    targetPinyin:
      language === 'es' || language === 'fr' ? '' : toPinyin(toChinese(target)),
    total,
    items,
    totalDurationMs: items.length > 0 ? items[items.length - 1].hitDeadlineMs : 0,
  };
}

export type SpotJudgement = 'correct' | 'wrong_number' | 'too_slow' | 'invalid_tap';

function parseNonNegInt(value: unknown): number | null {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0) return value;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^\d+$/.test(trimmed)) {
      const parsed = Number(trimmed);
      return Number.isSafeInteger(parsed) ? parsed : null;
    }
  }
  return null;
}

export function judgeSpot(
  sequence: Pick<SpotSequence, 'items'>,
  payload: Record<string, unknown>,
): SpotJudgement {
  const clipIndex = parseNonNegInt(payload.clip_index ?? payload.clipIndex);
  const offset = parseNonNegInt(payload.offset_ms ?? payload.offsetMs ?? 0);
  if (clipIndex === null || offset === null) return 'invalid_tap';
  const item = sequence.items[clipIndex];
  if (!item) return 'invalid_tap';
  if (offset < 0) return 'invalid_tap';
  if (!item.target) return 'wrong_number';
  if (offset <= hitWindowMs(item.durationMs)) return 'correct';
  return 'too_slow';
}
