/**
 * Pure data logic for the tone guesser.
 *
 * Ports:
 * - `lib/language_app/vocabulary/tone_pools.ex` (curated 100-word pools)
 * - `lib/language_app/vocabulary/tone_pairs.ex` (base pinyin, tone pairs)
 * - `lib/language_app/vocabulary/sentence_rounds.ex` (fill-in-the-blank rounds)
 * - pure helpers from `lib/language_app_web/live/tone_guess_live.ex`
 * - the alignment part of `lib/language_app/practice/pinyin.ex` used for
 *   sentence-context pronunciation.
 *
 * Seeded shuffles implement Erlang/OTP's exact `:rand.seed_s(:exsss, {s,
 * s+1, s+2})` / `:rand.uniform_s/2` algorithm so deterministic sessions match
 * the web reference.
 */

import { buildSegments } from "./readerHelpers";
import type { DictionaryEntry, Sentence, Story, Token } from "./types";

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
    if (value - rem <= maxMinusRange) {
      return [Number(rem) + 1, nextRng];
    }
    current = nextRng;
  }
}

function seededShuffle<T>(
  list: T[],
  rng: ExsssRng,
): [T[], ExsssRng] {
  const tuple = [...list];
  let current = rng;
  for (let index = tuple.length - 1; index > 0; index -= 1) {
    const [pick, nextRng] = uniformS(index + 1, current);
    current = nextRng;
    const other = pick - 1;
    if (index !== other) {
      const tmp = tuple[index];
      tuple[index] = tuple[other];
      tuple[other] = tmp;
    }
  }
  return [tuple, current];
}

function randomSide(rng: ExsssRng): ["left" | "right", ExsssRng] {
  const [pick, nextRng] = uniformS(2, rng);
  return [pick === 1 ? "left" : "right", nextRng];
}

// ---------------------------------------------------------------------------
// Tone pools (embedded data from the reference priv/data/tone_pools.json)
// ---------------------------------------------------------------------------

export const TONE_POOL_LEVELS = [
  "easy",
  "medium",
  "hard",
  "expert",
] as const;
export type TonePoolLevel = (typeof TONE_POOL_LEVELS)[number];

export interface TonePoolWord {
  simplified: string;
  pinyin: string;
  hskLevel: number | null;
  frequencyRank: number | null;
  tones: number[];
}

export interface TonePoolMeta {
  key: TonePoolLevel;
  label: string;
  description: string;
  focus: string;
  toneContrasts: Record<string, number>;
  wordCount: number;
}

interface RawTonePoolLevel {
  label: string;
  description: string;
  focus: string;
  toneContrasts: Record<string, number>;
  words: TonePoolWord[];
}

interface TonePoolsData {
  levels: Record<TonePoolLevel, RawTonePoolLevel>;
}

const TONE_POOLS_DATA = {"levels":{"easy":{"label":"Easy","description":"High-frequency single syllables with clear tone contrasts.","focus":"Tone 1 vs Tone 4 anchors, plus Tone 1/Tone 3 and Tone 3/Tone 4.","toneContrasts":{"T1-T3":11,"T1-T4":19,"T3-T4":20},"words":[{"simplified":"个","pinyin":"gè","hskLevel":1,"frequencyRank":19,"tones":[4]},{"simplified":"歌","pinyin":"gē","hskLevel":1,"frequencyRank":702,"tones":[1]},{"simplified":"一","pinyin":"yī","hskLevel":1,"frequencyRank":21,"tones":[1]},{"simplified":"亿","pinyin":"yì","hskLevel":2,"frequencyRank":3215,"tones":[4]},{"simplified":"中","pinyin":"zhōng","hskLevel":1,"frequencyRank":71,"tones":[1]},{"simplified":"重","pinyin":"zhòng","hskLevel":1,"frequencyRank":608,"tones":[4]},{"simplified":"地","pinyin":"dì","hskLevel":1,"frequencyRank":132,"tones":[4]},{"simplified":"低","pinyin":"dī","hskLevel":2,"frequencyRank":951,"tones":[1]},{"simplified":"新","pinyin":"xīn","hskLevel":1,"frequencyRank":150,"tones":[1]},{"simplified":"信","pinyin":"xìn","hskLevel":2,"frequencyRank":419,"tones":[4]},{"simplified":"话","pinyin":"huà","hskLevel":1,"frequencyRank":157,"tones":[4]},{"simplified":"花","pinyin":"huā","hskLevel":1,"frequencyRank":435,"tones":[1]},{"simplified":"见","pinyin":"jiàn","hskLevel":1,"frequencyRank":178,"tones":[4]},{"simplified":"间","pinyin":"jiān","hskLevel":1,"frequencyRank":546,"tones":[1]},{"simplified":"叫","pinyin":"jiào","hskLevel":1,"frequencyRank":200,"tones":[4]},{"simplified":"教","pinyin":"jiāo","hskLevel":1,"frequencyRank":988,"tones":[1]},{"simplified":"分","pinyin":"fēn","hskLevel":1,"frequencyRank":372,"tones":[1]},{"simplified":"份","pinyin":"fèn","hskLevel":2,"frequencyRank":608,"tones":[4]},{"simplified":"接","pinyin":"jiē","hskLevel":2,"frequencyRank":425,"tones":[1]},{"simplified":"借","pinyin":"jiè","hskLevel":2,"frequencyRank":1495,"tones":[4]},{"simplified":"变","pinyin":"biàn","hskLevel":2,"frequencyRank":501,"tones":[4]},{"simplified":"边","pinyin":"biān","hskLevel":2,"frequencyRank":803,"tones":[1]},{"simplified":"片","pinyin":"piàn","hskLevel":2,"frequencyRank":560,"tones":[4]},{"simplified":"篇","pinyin":"piān","hskLevel":2,"frequencyRank":1691,"tones":[1]},{"simplified":"书","pinyin":"shū","hskLevel":1,"frequencyRank":560,"tones":[1]},{"simplified":"树","pinyin":"shù","hskLevel":1,"frequencyRank":1481,"tones":[4]},{"simplified":"动","pinyin":"dòng","hskLevel":1,"frequencyRank":588,"tones":[4]},{"simplified":"东","pinyin":"dōng","hskLevel":1,"frequencyRank":1509,"tones":[1]},{"simplified":"杯","pinyin":"bēi","hskLevel":1,"frequencyRank":684,"tones":[1]},{"simplified":"背","pinyin":"bèi","hskLevel":2,"frequencyRank":1623,"tones":[4]},{"simplified":"班","pinyin":"bān","hskLevel":1,"frequencyRank":1238,"tones":[1]},{"simplified":"办","pinyin":"bàn","hskLevel":2,"frequencyRank":691,"tones":[4]},{"simplified":"克","pinyin":"kè","hskLevel":2,"frequencyRank":738,"tones":[4]},{"simplified":"科","pinyin":"kē","hskLevel":2,"frequencyRank":1543,"tones":[1]},{"simplified":"七","pinyin":"qī","hskLevel":1,"frequencyRank":1419,"tones":[1]},{"simplified":"气","pinyin":"qì","hskLevel":2,"frequencyRank":772,"tones":[4]},{"simplified":"记","pinyin":"jì","hskLevel":1,"frequencyRank":1123,"tones":[4]},{"simplified":"鸡","pinyin":"jī","hskLevel":2,"frequencyRank":1356,"tones":[1]},{"simplified":"等","pinyin":"děng","hskLevel":1,"frequencyRank":83,"tones":[3]},{"simplified":"灯","pinyin":"dēng","hskLevel":2,"frequencyRank":2001,"tones":[1]},{"simplified":"该","pinyin":"gāi","hskLevel":2,"frequencyRank":116,"tones":[1]},{"simplified":"改","pinyin":"gǎi","hskLevel":2,"frequencyRank":1070,"tones":[3]},{"simplified":"家","pinyin":"jiā","hskLevel":1,"frequencyRank":124,"tones":[1]},{"simplified":"假","pinyin":"jiǎ","hskLevel":2,"frequencyRank":1053,"tones":[3]},{"simplified":"手","pinyin":"shǒu","hskLevel":1,"frequencyRank":190,"tones":[3]},{"simplified":"收","pinyin":"shōu","hskLevel":2,"frequencyRank":834,"tones":[1]},{"simplified":"听","pinyin":"tīng","hskLevel":1,"frequencyRank":190,"tones":[1]},{"simplified":"挺","pinyin":"tǐng","hskLevel":2,"frequencyRank":737,"tones":[3]},{"simplified":"请","pinyin":"qǐng","hskLevel":1,"frequencyRank":216,"tones":[3]},{"simplified":"轻","pinyin":"qīng","hskLevel":2,"frequencyRank":1814,"tones":[1]},{"simplified":"生","pinyin":"shēng","hskLevel":2,"frequencyRank":558,"tones":[1]},{"simplified":"省","pinyin":"shěng","hskLevel":2,"frequencyRank":1081,"tones":[3]},{"simplified":"组","pinyin":"zǔ","hskLevel":2,"frequencyRank":578,"tones":[3]},{"simplified":"租","pinyin":"zū","hskLevel":2,"frequencyRank":2332,"tones":[1]},{"simplified":"包","pinyin":"bāo","hskLevel":1,"frequencyRank":755,"tones":[1]},{"simplified":"饱","pinyin":"bǎo","hskLevel":2,"frequencyRank":4742,"tones":[3]},{"simplified":"西","pinyin":"xī","hskLevel":1,"frequencyRank":958,"tones":[1]},{"simplified":"洗","pinyin":"xǐ","hskLevel":1,"frequencyRank":1298,"tones":[3]},{"simplified":"腿","pinyin":"tuǐ","hskLevel":2,"frequencyRank":1216,"tones":[3]},{"simplified":"推","pinyin":"tuī","hskLevel":2,"frequencyRank":1277,"tones":[1]},{"simplified":"有","pinyin":"yǒu","hskLevel":1,"frequencyRank":9,"tones":[3]},{"simplified":"右","pinyin":"yòu","hskLevel":1,"frequencyRank":1481,"tones":[4]},{"simplified":"就","pinyin":"jiù","hskLevel":1,"frequencyRank":15,"tones":[4]},{"simplified":"九","pinyin":"jiǔ","hskLevel":1,"frequencyRank":2040,"tones":[3]},{"simplified":"好","pinyin":"hǎo","hskLevel":1,"frequencyRank":20,"tones":[3]},{"simplified":"号","pinyin":"hào","hskLevel":1,"frequencyRank":278,"tones":[4]},{"simplified":"也","pinyin":"yě","hskLevel":1,"frequencyRank":23,"tones":[3]},{"simplified":"页","pinyin":"yè","hskLevel":1,"frequencyRank":2404,"tones":[4]},{"simplified":"去","pinyin":"qù","hskLevel":1,"frequencyRank":38,"tones":[4]},{"simplified":"取","pinyin":"qǔ","hskLevel":2,"frequencyRank":1198,"tones":[3]},{"simplified":"想","pinyin":"xiǎng","hskLevel":1,"frequencyRank":44,"tones":[3]},{"simplified":"像","pinyin":"xiàng","hskLevel":2,"frequencyRank":151,"tones":[4]},{"simplified":"那","pinyin":"nà","hskLevel":1,"frequencyRank":48,"tones":[4]},{"simplified":"哪","pinyin":"nǎ","hskLevel":1,"frequencyRank":547,"tones":[3]},{"simplified":"做","pinyin":"zuò","hskLevel":1,"frequencyRank":53,"tones":[4]},{"simplified":"左","pinyin":"zuǒ","hskLevel":1,"frequencyRank":1382,"tones":[3]},{"simplified":"点","pinyin":"diǎn","hskLevel":1,"frequencyRank":58,"tones":[3]},{"simplified":"电","pinyin":"diàn","hskLevel":1,"frequencyRank":1027,"tones":[4]},{"simplified":"大","pinyin":"dà","hskLevel":1,"frequencyRank":66,"tones":[4]},{"simplified":"打","pinyin":"dǎ","hskLevel":1,"frequencyRank":153,"tones":[3]},{"simplified":"两","pinyin":"liǎng","hskLevel":1,"frequencyRank":81,"tones":[3]},{"simplified":"辆","pinyin":"liàng","hskLevel":2,"frequencyRank":699,"tones":[4]},{"simplified":"最","pinyin":"zuì","hskLevel":1,"frequencyRank":89,"tones":[4]},{"simplified":"嘴","pinyin":"zuǐ","hskLevel":2,"frequencyRank":1059,"tones":[3]},{"simplified":"小","pinyin":"xiǎo","hskLevel":1,"frequencyRank":100,"tones":[3]},{"simplified":"笑","pinyin":"xiào","hskLevel":1,"frequencyRank":382,"tones":[4]},{"simplified":"买","pinyin":"mǎi","hskLevel":1,"frequencyRank":240,"tones":[3]},{"simplified":"卖","pinyin":"mài","hskLevel":2,"frequencyRank":590,"tones":[4]},{"simplified":"唱","pinyin":"chàng","hskLevel":1,"frequencyRank":813,"tones":[4]},{"simplified":"场","pinyin":"chǎng","hskLevel":2,"frequencyRank":286,"tones":[3]},{"simplified":"水","pinyin":"shuǐ","hskLevel":1,"frequencyRank":335,"tones":[3]},{"simplified":"睡","pinyin":"shuì","hskLevel":1,"frequencyRank":464,"tones":[4]},{"simplified":"晚","pinyin":"wǎn","hskLevel":1,"frequencyRank":558,"tones":[3]},{"simplified":"万","pinyin":"wàn","hskLevel":2,"frequencyRank":557,"tones":[4]},{"simplified":"句","pinyin":"jù","hskLevel":2,"frequencyRank":598,"tones":[4]},{"simplified":"举","pinyin":"jǔ","hskLevel":2,"frequencyRank":2311,"tones":[3]},{"simplified":"狗","pinyin":"gǒu","hskLevel":2,"frequencyRank":620,"tones":[3]},{"simplified":"够","pinyin":"gòu","hskLevel":2,"frequencyRank":1173,"tones":[4]},{"simplified":"考","pinyin":"kǎo","hskLevel":1,"frequencyRank":2030,"tones":[3]},{"simplified":"靠","pinyin":"kào","hskLevel":2,"frequencyRank":622,"tones":[4]}]},"medium":{"label":"Medium","description":"Adds Tone 2 and high-frequency two-syllable contrasts.","focus":"Tone 2 vs Tone 1/Tone 4, with high-frequency disyllables; no Tone 2/Tone 3 yet.","toneContrasts":{"T1-T2":6,"T1-T2/T2-T4":2,"T1-T3":2,"T1-T4":10,"T1-T4/T2-T4":2,"T2-T4":26,"T3-T4":2},"words":[{"simplified":"是","pinyin":"shì","hskLevel":1,"frequencyRank":4,"tones":[4]},{"simplified":"十","pinyin":"shí","hskLevel":1,"frequencyRank":865,"tones":[2]},{"simplified":"这","pinyin":"zhè","hskLevel":1,"frequencyRank":11,"tones":[4]},{"simplified":"折","pinyin":"zhé","hskLevel":4,"frequencyRank":3422,"tones":[2]},{"simplified":"和","pinyin":"hé","hskLevel":1,"frequencyRank":19,"tones":[2]},{"simplified":"喝","pinyin":"hē","hskLevel":1,"frequencyRank":428,"tones":[1]},{"simplified":"人","pinyin":"rén","hskLevel":1,"frequencyRank":19,"tones":[2]},{"simplified":"任","pinyin":"rèn","hskLevel":3,"frequencyRank":1943,"tones":[4]},{"simplified":"要","pinyin":"yào","hskLevel":1,"frequencyRank":19,"tones":[4]},{"simplified":"摇","pinyin":"yáo","hskLevel":4,"frequencyRank":3118,"tones":[2]},{"simplified":"会","pinyin":"huì","hskLevel":1,"frequencyRank":23,"tones":[4]},{"simplified":"回","pinyin":"huí","hskLevel":1,"frequencyRank":225,"tones":[2]},{"simplified":"还","pinyin":"huán","hskLevel":1,"frequencyRank":37,"tones":[2]},{"simplified":"换","pinyin":"huàn","hskLevel":2,"frequencyRank":618,"tones":[4]},{"simplified":"照","pinyin":"zhào","hskLevel":3,"frequencyRank":1165,"tones":[4]},{"simplified":"着","pinyin":"zháo","hskLevel":4,"frequencyRank":38,"tones":[2]},{"simplified":"为","pinyin":"wèi","hskLevel":2,"frequencyRank":58,"tones":[4]},{"simplified":"围","pinyin":"wéi","hskLevel":3,"frequencyRank":2818,"tones":[2]},{"simplified":"过","pinyin":"guò","hskLevel":1,"frequencyRank":60,"tones":[4]},{"simplified":"国","pinyin":"guó","hskLevel":1,"frequencyRank":1527,"tones":[2]},{"simplified":"二","pinyin":"èr","hskLevel":1,"frequencyRank":664,"tones":[4]},{"simplified":"而","pinyin":"ér","hskLevel":4,"frequencyRank":75,"tones":[2]},{"simplified":"年","pinyin":"nián","hskLevel":1,"frequencyRank":79,"tones":[2]},{"simplified":"念","pinyin":"niàn","hskLevel":3,"frequencyRank":2410,"tones":[4]},{"simplified":"天","pinyin":"tiān","hskLevel":1,"frequencyRank":83,"tones":[1]},{"simplified":"甜","pinyin":"tián","hskLevel":3,"frequencyRank":2472,"tones":[2]},{"simplified":"太","pinyin":"tài","hskLevel":1,"frequencyRank":87,"tones":[4]},{"simplified":"台","pinyin":"tái","hskLevel":3,"frequencyRank":696,"tones":[2]},{"simplified":"次","pinyin":"cì","hskLevel":1,"frequencyRank":99,"tones":[4]},{"simplified":"词","pinyin":"cí","hskLevel":2,"frequencyRank":1572,"tones":[2]},{"simplified":"前","pinyin":"qián","hskLevel":1,"frequencyRank":127,"tones":[2]},{"simplified":"千","pinyin":"qiān","hskLevel":2,"frequencyRank":1728,"tones":[1]},{"simplified":"菜","pinyin":"cài","hskLevel":1,"frequencyRank":1448,"tones":[4]},{"simplified":"才","pinyin":"cái","hskLevel":2,"frequencyRank":133,"tones":[2]},{"simplified":"成","pinyin":"chéng","hskLevel":2,"frequencyRank":227,"tones":[2]},{"simplified":"称","pinyin":"chēng","hskLevel":2,"frequencyRank":1100,"tones":[1]},{"simplified":"问","pinyin":"wèn","hskLevel":1,"frequencyRank":246,"tones":[4]},{"simplified":"闻","pinyin":"wén","hskLevel":2,"frequencyRank":2427,"tones":[2]},{"simplified":"岁","pinyin":"suì","hskLevel":1,"frequencyRank":266,"tones":[4]},{"simplified":"随","pinyin":"suí","hskLevel":3,"frequencyRank":915,"tones":[2]},{"simplified":"到","pinyin":"dào","hskLevel":1,"frequencyRank":29,"tones":[4]},{"simplified":"刀","pinyin":"dāo","hskLevel":3,"frequencyRank":1285,"tones":[1]},{"simplified":"上","pinyin":"shàng","hskLevel":1,"frequencyRank":29,"tones":[4]},{"simplified":"伤","pinyin":"shāng","hskLevel":3,"frequencyRank":715,"tones":[1]},{"simplified":"八","pinyin":"bā","hskLevel":1,"frequencyRank":1362,"tones":[1]},{"simplified":"把","pinyin":"bǎ","hskLevel":3,"frequencyRank":50,"tones":[3]},{"simplified":"但","pinyin":"dàn","hskLevel":2,"frequencyRank":55,"tones":[4]},{"simplified":"单","pinyin":"dān","hskLevel":4,"frequencyRank":931,"tones":[1]},{"simplified":"真","pinyin":"zhēn","hskLevel":1,"frequencyRank":76,"tones":[1]},{"simplified":"阵","pinyin":"zhèn","hskLevel":4,"frequencyRank":3920,"tones":[4]},{"simplified":"出","pinyin":"chū","hskLevel":1,"frequencyRank":85,"tones":[1]},{"simplified":"处","pinyin":"chù","hskLevel":4,"frequencyRank":505,"tones":[4]},{"simplified":"爱","pinyin":"ài","hskLevel":1,"frequencyRank":130,"tones":[4]},{"simplified":"矮","pinyin":"ǎi","hskLevel":4,"frequencyRank":3952,"tones":[3]},{"simplified":"吃","pinyin":"chī","hskLevel":1,"frequencyRank":142,"tones":[1]},{"simplified":"尺","pinyin":"chǐ","hskLevel":4,"frequencyRank":4305,"tones":[3]},{"simplified":"并","pinyin":"bìng","hskLevel":3,"frequencyRank":148,"tones":[4]},{"simplified":"冰","pinyin":"bīng","hskLevel":4,"frequencyRank":2036,"tones":[1]},{"simplified":"比","pinyin":"bǐ","hskLevel":1,"frequencyRank":155,"tones":[3]},{"simplified":"避","pinyin":"bì","hskLevel":4,"frequencyRank":6063,"tones":[4]},{"simplified":"知道","pinyin":"zhīdào","hskLevel":1,"frequencyRank":105,"tones":[1,4]},{"simplified":"直到","pinyin":"zhídào","hskLevel":3,"frequencyRank":1292,"tones":[2,4]},{"simplified":"时间","pinyin":"shíjiān","hskLevel":1,"frequencyRank":127,"tones":[2,1]},{"simplified":"事件","pinyin":"shìjiàn","hskLevel":3,"frequencyRank":973,"tones":[4,4]},{"simplified":"成为","pinyin":"chéngwéi","hskLevel":2,"frequencyRank":267,"tones":[2,2]},{"simplified":"称为","pinyin":"chēngwéi","hskLevel":3,"frequencyRank":2946,"tones":[1,2]},{"simplified":"座位","pinyin":"zuòwèi","hskLevel":2,"frequencyRank":4477,"tones":[4,4]},{"simplified":"作为","pinyin":"zuòwéi","hskLevel":4,"frequencyRank":405,"tones":[4,2]},{"simplified":"同时","pinyin":"tóngshí","hskLevel":2,"frequencyRank":566,"tones":[2,2]},{"simplified":"同事","pinyin":"tóngshì","hskLevel":2,"frequencyRank":2337,"tones":[2,4]},{"simplified":"城市","pinyin":"chéngshì","hskLevel":3,"frequencyRank":593,"tones":[2,4]},{"simplified":"诚实","pinyin":"chéngshí","hskLevel":4,"frequencyRank":5528,"tones":[2,2]},{"simplified":"练习","pinyin":"liànxí","hskLevel":2,"frequencyRank":3084,"tones":[4,2]},{"simplified":"联系","pinyin":"liánxì","hskLevel":3,"frequencyRank":667,"tones":[2,4]},{"simplified":"生命","pinyin":"shēngmìng","hskLevel":3,"frequencyRank":705,"tones":[1,4]},{"simplified":"声明","pinyin":"shēngmíng","hskLevel":3,"frequencyRank":2813,"tones":[1,2]},{"simplified":"受到","pinyin":"shòudào","hskLevel":2,"frequencyRank":858,"tones":[4,4]},{"simplified":"收到","pinyin":"shōudào","hskLevel":2,"frequencyRank":1171,"tones":[1,4]},{"simplified":"汽车","pinyin":"qìchē","hskLevel":1,"frequencyRank":898,"tones":[4,1]},{"simplified":"骑车","pinyin":"qí chē","hskLevel":2,"frequencyRank":7235,"tones":[2,1]},{"simplified":"失去","pinyin":"shīqù","hskLevel":3,"frequencyRank":949,"tones":[1,4]},{"simplified":"市区","pinyin":"shìqū","hskLevel":4,"frequencyRank":5603,"tones":[4,1]},{"simplified":"事实","pinyin":"shìshí","hskLevel":3,"frequencyRank":1092,"tones":[4,2]},{"simplified":"实施","pinyin":"shíshī","hskLevel":4,"frequencyRank":2584,"tones":[2,1]},{"simplified":"实现","pinyin":"shíxiàn","hskLevel":2,"frequencyRank":1144,"tones":[2,4]},{"simplified":"事先","pinyin":"shìxiān","hskLevel":4,"frequencyRank":4757,"tones":[4,1]},{"simplified":"事业","pinyin":"shìyè","hskLevel":3,"frequencyRank":1326,"tones":[4,4]},{"simplified":"失业","pinyin":"shīyè","hskLevel":4,"frequencyRank":4758,"tones":[1,4]},{"simplified":"承认","pinyin":"chéngrèn","hskLevel":4,"frequencyRank":1327,"tones":[2,4]},{"simplified":"成人","pinyin":"chéngrén","hskLevel":4,"frequencyRank":4923,"tones":[2,2]},{"simplified":"实际","pinyin":"shíjì","hskLevel":2,"frequencyRank":1981,"tones":[2,4]},{"simplified":"世纪","pinyin":"shìjì","hskLevel":3,"frequencyRank":1599,"tones":[4,4]},{"simplified":"食物","pinyin":"shíwù","hskLevel":2,"frequencyRank":1768,"tones":[2,4]},{"simplified":"事物","pinyin":"shìwù","hskLevel":4,"frequencyRank":3523,"tones":[4,4]},{"simplified":"实验","pinyin":"shíyàn","hskLevel":3,"frequencyRank":1879,"tones":[2,4]},{"simplified":"试验","pinyin":"shìyàn","hskLevel":3,"frequencyRank":2151,"tones":[4,4]},{"simplified":"现金","pinyin":"xiànjīn","hskLevel":3,"frequencyRank":2030,"tones":[4,1]},{"simplified":"先进","pinyin":"xiānjìn","hskLevel":3,"frequencyRank":3190,"tones":[1,4]},{"simplified":"机器","pinyin":"jīqì","hskLevel":3,"frequencyRank":2625,"tones":[1,4]},{"simplified":"极其","pinyin":"jíqí","hskLevel":4,"frequencyRank":4627,"tones":[2,2]}]},"hard":{"label":"Hard","description":"Mid-frequency words including the hardest tonal contrasts.","focus":"Tone 2 vs Tone 3 minimal pairs, multiple tone contrasts, and Tone 3 sandhi patterns.","toneContrasts":{"T1-T2/T3-T4":1,"T1-T3":7,"T1-T3/T2-T4":2,"T1-T3/T3-T4":1,"T1-T4/T2-T3":2,"T1-T4/T3-T4":2,"T2-T3":26,"T2-T3/T2-T4":1,"T2-T4/T3-T4":2,"T3-T4":6},"words":[{"simplified":"了","pinyin":"liǎo","hskLevel":3,"frequencyRank":3,"tones":[3]},{"simplified":"聊","pinyin":"liáo","hskLevel":6,"frequencyRank":2302,"tones":[2]},{"simplified":"只","pinyin":"zhǐ","hskLevel":2,"frequencyRank":98,"tones":[3]},{"simplified":"值","pinyin":"zhí","hskLevel":3,"frequencyRank":1322,"tones":[2]},{"simplified":"鱼","pinyin":"yú","hskLevel":2,"frequencyRank":1189,"tones":[2]},{"simplified":"与","pinyin":"yǔ","hskLevel":6,"frequencyRank":147,"tones":[3]},{"simplified":"每","pinyin":"měi","hskLevel":3,"frequencyRank":340,"tones":[3]},{"simplified":"煤","pinyin":"méi","hskLevel":5,"frequencyRank":8197,"tones":[2]},{"simplified":"无","pinyin":"wú","hskLevel":4,"frequencyRank":344,"tones":[2]},{"simplified":"舞","pinyin":"wǔ","hskLevel":5,"frequencyRank":1675,"tones":[3]},{"simplified":"脸","pinyin":"liǎn","hskLevel":2,"frequencyRank":629,"tones":[3]},{"simplified":"连","pinyin":"lián","hskLevel":3,"frequencyRank":406,"tones":[2]},{"simplified":"政府","pinyin":"zhèngfǔ","hskLevel":4,"frequencyRank":527,"tones":[4,3]},{"simplified":"征服","pinyin":"zhēngfú","hskLevel":4,"frequencyRank":5954,"tones":[1,2]},{"simplified":"强","pinyin":"qiáng","hskLevel":3,"frequencyRank":529,"tones":[2]},{"simplified":"抢","pinyin":"qiǎng","hskLevel":5,"frequencyRank":1191,"tones":[3]},{"simplified":"活","pinyin":"huó","hskLevel":3,"frequencyRank":556,"tones":[2]},{"simplified":"火","pinyin":"huǒ","hskLevel":3,"frequencyRank":1181,"tones":[3]},{"simplified":"选","pinyin":"xuǎn","hskLevel":2,"frequencyRank":590,"tones":[3]},{"simplified":"悬","pinyin":"xuán","hskLevel":6,"frequencyRank":7493,"tones":[2]},{"simplified":"使用","pinyin":"shǐyòng","hskLevel":2,"frequencyRank":641,"tones":[3,4]},{"simplified":"实用","pinyin":"shíyòng","hskLevel":4,"frequencyRank":8149,"tones":[2,4]},{"simplified":"米","pinyin":"mǐ","hskLevel":2,"frequencyRank":663,"tones":[3]},{"simplified":"迷","pinyin":"mí","hskLevel":3,"frequencyRank":2123,"tones":[2]},{"simplified":"法","pinyin":"fǎ","hskLevel":4,"frequencyRank":706,"tones":[3]},{"simplified":"罚","pinyin":"fá","hskLevel":5,"frequencyRank":3393,"tones":[2]},{"simplified":"鞋","pinyin":"xié","hskLevel":2,"frequencyRank":1249,"tones":[2]},{"simplified":"血","pinyin":"xiě","hskLevel":3,"frequencyRank":726,"tones":[3]},{"simplified":"往","pinyin":"wǎng","hskLevel":2,"frequencyRank":760,"tones":[3]},{"simplified":"王","pinyin":"wáng","hskLevel":4,"frequencyRank":1039,"tones":[2]},{"simplified":"眼","pinyin":"yǎn","hskLevel":2,"frequencyRank":762,"tones":[3]},{"simplified":"盐","pinyin":"yán","hskLevel":4,"frequencyRank":3653,"tones":[2]},{"simplified":"只能","pinyin":"zhǐ néng","hskLevel":2,"frequencyRank":874,"tones":[3,2]},{"simplified":"职能","pinyin":"zhínéng","hskLevel":5,"frequencyRank":15427,"tones":[2,2]},{"simplified":"离","pinyin":"lí","hskLevel":2,"frequencyRank":912,"tones":[2]},{"simplified":"礼","pinyin":"lǐ","hskLevel":5,"frequencyRank":2414,"tones":[3]},{"simplified":"同意","pinyin":"tóngyì","hskLevel":3,"frequencyRank":985,"tones":[2,4]},{"simplified":"统一","pinyin":"tǒngyī","hskLevel":4,"frequencyRank":3308,"tones":[3,1]},{"simplified":"及时","pinyin":"jíshí","hskLevel":3,"frequencyRank":2280,"tones":[2,2]},{"simplified":"即使","pinyin":"jíshǐ","hskLevel":5,"frequencyRank":1004,"tones":[2,3]},{"simplified":"值得","pinyin":"zhídé","hskLevel":3,"frequencyRank":1037,"tones":[2,2]},{"simplified":"只得","pinyin":"zhǐdé","hskLevel":6,"frequencyRank":15228,"tones":[3,2]},{"simplified":"牛","pinyin":"niú","hskLevel":3,"frequencyRank":1148,"tones":[2]},{"simplified":"扭","pinyin":"niǔ","hskLevel":6,"frequencyRank":4948,"tones":[3]},{"simplified":"市场","pinyin":"shìchǎng","hskLevel":3,"frequencyRank":1190,"tones":[4,3]},{"simplified":"时常","pinyin":"shícháng","hskLevel":5,"frequencyRank":7880,"tones":[2,2]},{"simplified":"图","pinyin":"tú","hskLevel":3,"frequencyRank":1231,"tones":[2]},{"simplified":"土","pinyin":"tǔ","hskLevel":3,"frequencyRank":2399,"tones":[3]},{"simplified":"反","pinyin":"fǎn","hskLevel":4,"frequencyRank":1290,"tones":[3]},{"simplified":"烦","pinyin":"fán","hskLevel":4,"frequencyRank":2084,"tones":[2]},{"simplified":"阻止","pinyin":"zǔzhǐ","hskLevel":4,"frequencyRank":2318,"tones":[3,3]},{"simplified":"组织","pinyin":"zǔzhī","hskLevel":5,"frequencyRank":590,"tones":[3,1]},{"simplified":"经典","pinyin":"jīngdiǎn","hskLevel":4,"frequencyRank":2400,"tones":[1,3]},{"simplified":"景点","pinyin":"jǐngdiǎn","hskLevel":6,"frequencyRank":13894,"tones":[3,3]},{"simplified":"机遇","pinyin":"jīyù","hskLevel":4,"frequencyRank":6091,"tones":[1,4]},{"simplified":"给予","pinyin":"jǐyǔ","hskLevel":6,"frequencyRank":2680,"tones":[3,3]},{"simplified":"主管","pinyin":"zhǔguǎn","hskLevel":5,"frequencyRank":2737,"tones":[3,3]},{"simplified":"主观","pinyin":"zhǔguān","hskLevel":5,"frequencyRank":9403,"tones":[3,1]},{"simplified":"典礼","pinyin":"diǎnlǐ","hskLevel":5,"frequencyRank":5455,"tones":[3,3]},{"simplified":"电力","pinyin":"diànlì","hskLevel":6,"frequencyRank":3716,"tones":[4,4]},{"simplified":"鼓掌","pinyin":"gǔzhǎng","hskLevel":5,"frequencyRank":6623,"tones":[3,3]},{"simplified":"故障","pinyin":"gùzhàng","hskLevel":6,"frequencyRank":4690,"tones":[4,4]},{"simplified":"大家","pinyin":"dàjiā","hskLevel":2,"frequencyRank":189,"tones":[4,1]},{"simplified":"打架","pinyin":"dǎjià","hskLevel":5,"frequencyRank":5413,"tones":[3,4]},{"simplified":"见到","pinyin":"jiàndào","hskLevel":2,"frequencyRank":341,"tones":[4,4]},{"simplified":"剪刀","pinyin":"jiǎndāo","hskLevel":5,"frequencyRank":9563,"tones":[3,1]},{"simplified":"想到","pinyin":"xiǎngdào","hskLevel":2,"frequencyRank":733,"tones":[3,4]},{"simplified":"向导","pinyin":"xiàngdǎo","hskLevel":5,"frequencyRank":15744,"tones":[4,3]},{"simplified":"位置","pinyin":"wèizhì","hskLevel":4,"frequencyRank":1003,"tones":[4,4]},{"simplified":"为止","pinyin":"wéizhǐ","hskLevel":5,"frequencyRank":2138,"tones":[2,3]},{"simplified":"显示","pinyin":"xiǎnshì","hskLevel":3,"frequencyRank":1030,"tones":[3,4]},{"simplified":"现实","pinyin":"xiànshí","hskLevel":3,"frequencyRank":1237,"tones":[4,2]},{"simplified":"经理","pinyin":"jīnglǐ","hskLevel":2,"frequencyRank":1838,"tones":[1,3]},{"simplified":"经历","pinyin":"jīnglì","hskLevel":3,"frequencyRank":1047,"tones":[1,4]},{"simplified":"加入","pinyin":"jiārù","hskLevel":4,"frequencyRank":1056,"tones":[1,4]},{"simplified":"假如","pinyin":"jiǎrú","hskLevel":4,"frequencyRank":3671,"tones":[3,2]},{"simplified":"以来","pinyin":"yǐlái","hskLevel":3,"frequencyRank":1117,"tones":[3,2]},{"simplified":"依赖","pinyin":"yīlài","hskLevel":6,"frequencyRank":4839,"tones":[1,4]},{"simplified":"建立","pinyin":"jiànlì","hskLevel":3,"frequencyRank":1182,"tones":[4,4]},{"simplified":"简历","pinyin":"jiǎnlì","hskLevel":4,"frequencyRank":7973,"tones":[3,4]},{"simplified":"习惯","pinyin":"xíguàn","hskLevel":2,"frequencyRank":1251,"tones":[2,4]},{"simplified":"吸管","pinyin":"xīguǎn","hskLevel":4,"frequencyRank":18880,"tones":[1,3]},{"simplified":"讲","pinyin":"jiǎng","hskLevel":2,"frequencyRank":555,"tones":[3]},{"simplified":"将","pinyin":"jiāng","hskLevel":5,"frequencyRank":100,"tones":[1]},{"simplified":"它","pinyin":"tā","hskLevel":2,"frequencyRank":114,"tones":[1]},{"simplified":"塔","pinyin":"tǎ","hskLevel":6,"frequencyRank":2198,"tones":[3]},{"simplified":"当","pinyin":"dāng","hskLevel":2,"frequencyRank":155,"tones":[1]},{"simplified":"挡","pinyin":"dǎng","hskLevel":5,"frequencyRank":3211,"tones":[3]},{"simplified":"死","pinyin":"sǐ","hskLevel":3,"frequencyRank":177,"tones":[3]},{"simplified":"寺","pinyin":"sì","hskLevel":6,"frequencyRank":7938,"tones":[4]},{"simplified":"长","pinyin":"zhǎng","hskLevel":2,"frequencyRank":246,"tones":[3]},{"simplified":"张","pinyin":"zhāng","hskLevel":3,"frequencyRank":316,"tones":[1]},{"simplified":"朝","pinyin":"cháo","hskLevel":3,"frequencyRank":1321,"tones":[2]},{"simplified":"吵","pinyin":"chǎo","hskLevel":3,"frequencyRank":2738,"tones":[3]},{"simplified":"养","pinyin":"yǎng","hskLevel":2,"frequencyRank":1346,"tones":[3]},{"simplified":"羊","pinyin":"yáng","hskLevel":3,"frequencyRank":2574,"tones":[2]},{"simplified":"型","pinyin":"xíng","hskLevel":4,"frequencyRank":1361,"tones":[2]},{"simplified":"醒","pinyin":"xǐng","hskLevel":4,"frequencyRank":1399,"tones":[3]},{"simplified":"皮","pinyin":"pí","hskLevel":3,"frequencyRank":1409,"tones":[2]},{"simplified":"匹","pinyin":"pǐ","hskLevel":5,"frequencyRank":3794,"tones":[3]}]},"expert":{"label":"Expert","description":"Advanced, lower-frequency words with neutral tones and connected-speech changes.","focus":"Neutral tone, Tone 3 sandhi, 一/不 sandhi, and subtle advanced contrasts.","toneContrasts":{"T1-T2":2,"T1-T2/T2-T4":2,"T1-T2/T3-T4":1,"T1-T3":3,"T1-T3/T2-T3":3,"T1-T3/T3-T4":5,"T1-T4":1,"T1-T4/T2-T3":1,"T1-T4/T2-T4":1,"T2-T3":3,"T2-T4":1,"T3-T4":8,"neutral/other":19},"words":[{"simplified":"架势","pinyin":"jiàshi","hskLevel":8,"frequencyRank":16551,"tones":[4]},{"simplified":"假使","pinyin":"jiǎshǐ","hskLevel":9,"frequencyRank":36984,"tones":[3,3]},{"simplified":"笛子","pinyin":"dízi","hskLevel":9,"frequencyRank":23092,"tones":[2]},{"simplified":"底子","pinyin":"dǐzi","hskLevel":9,"frequencyRank":26414,"tones":[3]},{"simplified":"柿子","pinyin":"shìzi","hskLevel":9,"frequencyRank":20350,"tones":[4]},{"simplified":"师资","pinyin":"shīzī","hskLevel":9,"frequencyRank":45241,"tones":[1,1]},{"simplified":"莲子","pinyin":"liánzǐ","hskLevel":9,"frequencyRank":20235,"tones":[2,3]},{"simplified":"帘子","pinyin":"liánzi","hskLevel":9,"frequencyRank":28809,"tones":[2]},{"simplified":"路子","pinyin":"lùzi","hskLevel":8,"frequencyRank":13393,"tones":[4]},{"simplified":"炉子","pinyin":"lúzi","hskLevel":8,"frequencyRank":16127,"tones":[2]},{"simplified":"庄园","pinyin":"zhuāngyuán","hskLevel":8,"frequencyRank":12957,"tones":[1,2]},{"simplified":"状元","pinyin":"zhuàngyuan","hskLevel":9,"frequencyRank":23703,"tones":[4]},{"simplified":"罐头","pinyin":"guàntou","hskLevel":8,"frequencyRank":11202,"tones":[4]},{"simplified":"关头","pinyin":"guāntóu","hskLevel":8,"frequencyRank":13674,"tones":[1,2]},{"simplified":"胆子","pinyin":"dǎnzi","hskLevel":8,"frequencyRank":9776,"tones":[3]},{"simplified":"担子","pinyin":"dànzi","hskLevel":9,"frequencyRank":19039,"tones":[4]},{"simplified":"牢牢","pinyin":"láoláo","hskLevel":7,"frequencyRank":9553,"tones":[2,2]},{"simplified":"姥姥","pinyin":"lǎolao","hskLevel":8,"frequencyRank":12173,"tones":[3]},{"simplified":"包袱","pinyin":"bāofu","hskLevel":7,"frequencyRank":9285,"tones":[1]},{"simplified":"抱负","pinyin":"bàofù","hskLevel":9,"frequencyRank":20578,"tones":[4,4]},{"simplified":"点子","pinyin":"diǎnzi","hskLevel":7,"frequencyRank":9273,"tones":[3]},{"simplified":"垫子","pinyin":"diànzi","hskLevel":9,"frequencyRank":20740,"tones":[4]},{"simplified":"点心","pinyin":"diǎnxin","hskLevel":7,"frequencyRank":8628,"tones":[3]},{"simplified":"电信","pinyin":"diànxìn","hskLevel":8,"frequencyRank":11442,"tones":[4,4]},{"simplified":"鄙视","pinyin":"bǐshì","hskLevel":7,"frequencyRank":8470,"tones":[3,4]},{"simplified":"比试","pinyin":"bǐshi","hskLevel":9,"frequencyRank":22158,"tones":[3]},{"simplified":"靴子","pinyin":"xuēzi","hskLevel":7,"frequencyRank":7637,"tones":[1]},{"simplified":"学子","pinyin":"xuézǐ","hskLevel":9,"frequencyRank":37016,"tones":[2,3]},{"simplified":"报酬","pinyin":"bàochou","hskLevel":7,"frequencyRank":6322,"tones":[4]},{"simplified":"报仇","pinyin":"bàochóu","hskLevel":7,"frequencyRank":8334,"tones":[4,2]},{"simplified":"见识","pinyin":"jiànshi","hskLevel":7,"frequencyRank":5520,"tones":[4]},{"simplified":"坚实","pinyin":"jiānshí","hskLevel":8,"frequencyRank":12299,"tones":[1,2]},{"simplified":"假装","pinyin":"jiǎzhuāng","hskLevel":7,"frequencyRank":4610,"tones":[3,1]},{"simplified":"嫁妆","pinyin":"jiàzhuang","hskLevel":9,"frequencyRank":26214,"tones":[4]},{"simplified":"父子","pinyin":"fùzǐ","hskLevel":6,"frequencyRank":8135,"tones":[4,3]},{"simplified":"斧子","pinyin":"fǔzi","hskLevel":9,"frequencyRank":29863,"tones":[3]},{"simplified":"欺负","pinyin":"qīfu","hskLevel":6,"frequencyRank":4731,"tones":[1]},{"simplified":"起伏","pinyin":"qǐfú","hskLevel":8,"frequencyRank":9804,"tones":[3,2]},{"simplified":"截止","pinyin":"jiézhǐ","hskLevel":6,"frequencyRank":9317,"tones":[2,3]},{"simplified":"戒指","pinyin":"jièzhi","hskLevel":7,"frequencyRank":4707,"tones":[4]},{"simplified":"哇","pinyin":"wa","hskLevel":6,"frequencyRank":762,"tones":[5]},{"simplified":"挖","pinyin":"wā","hskLevel":6,"frequencyRank":2449,"tones":[1]},{"simplified":"嘛","pinyin":"ma","hskLevel":6,"frequencyRank":614,"tones":[5]},{"simplified":"码","pinyin":"mǎ","hskLevel":7,"frequencyRank":2833,"tones":[3]},{"simplified":"啦","pinyin":"la","hskLevel":6,"frequencyRank":246,"tones":[5]},{"simplified":"蜡","pinyin":"là","hskLevel":8,"frequencyRank":12778,"tones":[4]},{"simplified":"解体","pinyin":"jiětǐ","hskLevel":9,"frequencyRank":16739,"tones":[3,3]},{"simplified":"阶梯","pinyin":"jiētī","hskLevel":9,"frequencyRank":17459,"tones":[1,1]},{"simplified":"饱满","pinyin":"bǎomǎn","hskLevel":8,"frequencyRank":16473,"tones":[3,3]},{"simplified":"爆满","pinyin":"bàomǎn","hskLevel":9,"frequencyRank":24881,"tones":[4,3]},{"simplified":"首府","pinyin":"shǒufǔ","hskLevel":8,"frequencyRank":13328,"tones":[3,3]},{"simplified":"收复","pinyin":"shōufù","hskLevel":9,"frequencyRank":26991,"tones":[1,4]},{"simplified":"古董","pinyin":"gǔdǒng","hskLevel":8,"frequencyRank":10388,"tones":[3,3]},{"simplified":"鼓动","pinyin":"gǔdòng","hskLevel":9,"frequencyRank":18489,"tones":[3,4]},{"simplified":"简短","pinyin":"jiǎnduǎn","hskLevel":8,"frequencyRank":10248,"tones":[3,3]},{"simplified":"间断","pinyin":"jiànduàn","hskLevel":8,"frequencyRank":12754,"tones":[4,4]},{"simplified":"予以","pinyin":"yǔyǐ","hskLevel":7,"frequencyRank":8707,"tones":[3,3]},{"simplified":"寓意","pinyin":"yùyì","hskLevel":9,"frequencyRank":18653,"tones":[4,4]},{"simplified":"统统","pinyin":"tǒngtǒng","hskLevel":7,"frequencyRank":7958,"tones":[3,3]},{"simplified":"通通","pinyin":"tōngtōng","hskLevel":8,"frequencyRank":14122,"tones":[1,1]},{"simplified":"税收","pinyin":"shuìshōu","hskLevel":7,"frequencyRank":7717,"tones":[4,1]},{"simplified":"水手","pinyin":"shuǐshǒu","hskLevel":8,"frequencyRank":11321,"tones":[3,3]},{"simplified":"享有","pinyin":"xiǎngyǒu","hskLevel":7,"frequencyRank":7670,"tones":[3,3]},{"simplified":"香油","pinyin":"xiāngyóu","hskLevel":9,"frequencyRank":30870,"tones":[1,2]},{"simplified":"一体","pinyin":"yītǐ","hskLevel":7,"frequencyRank":7220,"tones":[1,3]},{"simplified":"遗体","pinyin":"yítǐ","hskLevel":7,"frequencyRank":8520,"tones":[2,3]},{"simplified":"小区","pinyin":"xiǎoqū","hskLevel":7,"frequencyRank":6982,"tones":[3,1]},{"simplified":"小曲","pinyin":"xiǎoqǔ","hskLevel":9,"frequencyRank":34172,"tones":[3,3]},{"simplified":"高贵","pinyin":"gāoguì","hskLevel":7,"frequencyRank":6767,"tones":[1,4]},{"simplified":"搞鬼","pinyin":"gǎoguǐ","hskLevel":9,"frequencyRank":35904,"tones":[3,3]},{"simplified":"不已","pinyin":"bùyǐ","hskLevel":7,"frequencyRank":6315,"tones":[4,3]},{"simplified":"不宜","pinyin":"bùyí","hskLevel":8,"frequencyRank":10511,"tones":[4,2]},{"simplified":"一面","pinyin":"yīmiàn","hskLevel":7,"frequencyRank":2535,"tones":[1,4]},{"simplified":"以免","pinyin":"yǐmiǎn","hskLevel":7,"frequencyRank":6746,"tones":[3,3]},{"simplified":"一一","pinyin":"yīyī","hskLevel":7,"frequencyRank":2016,"tones":[1,1]},{"simplified":"异议","pinyin":"yìyì","hskLevel":7,"frequencyRank":9182,"tones":[4,4]},{"simplified":"只管","pinyin":"zhǐguǎn","hskLevel":6,"frequencyRank":15701,"tones":[3,3]},{"simplified":"直观","pinyin":"zhíguān","hskLevel":9,"frequencyRank":21729,"tones":[2,1]},{"simplified":"一齐","pinyin":"yīqí","hskLevel":6,"frequencyRank":13522,"tones":[1,2]},{"simplified":"遗弃","pinyin":"yíqì","hskLevel":8,"frequencyRank":10752,"tones":[2,4]},{"simplified":"理财","pinyin":"lǐcái","hskLevel":6,"frequencyRank":9621,"tones":[3,2]},{"simplified":"理睬","pinyin":"lǐcǎi","hskLevel":8,"frequencyRank":16350,"tones":[3,3]},{"simplified":"法语","pinyin":"Fǎyǔ","hskLevel":6,"frequencyRank":9377,"tones":[3,3]},{"simplified":"发育","pinyin":"fāyù","hskLevel":7,"frequencyRank":6591,"tones":[1,4]},{"simplified":"补习","pinyin":"bǔxí","hskLevel":6,"frequencyRank":22013,"tones":[3,2]},{"simplified":"不惜","pinyin":"bùxī","hskLevel":7,"frequencyRank":5983,"tones":[4,1]},{"simplified":"一行","pinyin":"yīxíng","hskLevel":6,"frequencyRank":13419,"tones":[1,2]},{"simplified":"异性","pinyin":"yìxìng","hskLevel":7,"frequencyRank":5644,"tones":[4,4]},{"simplified":"大道","pinyin":"dàdào","hskLevel":6,"frequencyRank":3934,"tones":[4,4]},{"simplified":"打倒","pinyin":"dǎdǎo","hskLevel":7,"frequencyRank":7962,"tones":[3,3]},{"simplified":"远远","pinyin":"yuǎnyuǎn","hskLevel":6,"frequencyRank":3328,"tones":[3,3]},{"simplified":"渊源","pinyin":"yuānyuán","hskLevel":9,"frequencyRank":18462,"tones":[1,2]},{"simplified":"舞蹈","pinyin":"wǔdǎo","hskLevel":6,"frequencyRank":2684,"tones":[3,3]},{"simplified":"误导","pinyin":"wùdǎo","hskLevel":7,"frequencyRank":9535,"tones":[4,3]},{"simplified":"仪式","pinyin":"yíshì","hskLevel":6,"frequencyRank":2371,"tones":[2,4]},{"simplified":"一时","pinyin":"yīshí","hskLevel":6,"frequencyRank":3531,"tones":[1,2]},{"simplified":"不值","pinyin":"bùzhí","hskLevel":6,"frequencyRank":16754,"tones":[4,2]},{"simplified":"不知","pinyin":"bùzhī","hskLevel":7,"frequencyRank":1487,"tones":[4,1]},{"simplified":"纲领","pinyin":"gānglǐng","hskLevel":9,"frequencyRank":25287,"tones":[1,3]},{"simplified":"杠铃","pinyin":"gànglíng","hskLevel":9,"frequencyRank":42600,"tones":[4,2]}]}}} as unknown as TonePoolsData;

const TONE_POOL_WORDS: Record<TonePoolLevel, TonePoolWord[]> = {
  easy: TONE_POOLS_DATA.levels.easy.words,
  medium: TONE_POOLS_DATA.levels.medium.words,
  hard: TONE_POOLS_DATA.levels.hard.words,
  expert: TONE_POOLS_DATA.levels.expert.words,
};

function poolWordKey(simplified: string, pinyin: string): string {
  return `${simplified}\u0000${pinyin}`;
}

const TONE_POOL_KEYS: Record<TonePoolLevel, Set<string>> = {
  easy: new Set(
    TONE_POOL_WORDS.easy.map((word) => poolWordKey(word.simplified, word.pinyin)),
  ),
  medium: new Set(
    TONE_POOL_WORDS.medium.map((word) => poolWordKey(word.simplified, word.pinyin)),
  ),
  hard: new Set(
    TONE_POOL_WORDS.hard.map((word) => poolWordKey(word.simplified, word.pinyin)),
  ),
  expert: new Set(
    TONE_POOL_WORDS.expert.map((word) => poolWordKey(word.simplified, word.pinyin)),
  ),
};

const TONE_POOL_META: Record<TonePoolLevel, TonePoolMeta> = {
  easy: {
    key: "easy",
    label: TONE_POOLS_DATA.levels.easy.label,
    description: TONE_POOLS_DATA.levels.easy.description,
    focus: TONE_POOLS_DATA.levels.easy.focus,
    toneContrasts: { ...TONE_POOLS_DATA.levels.easy.toneContrasts },
    wordCount: TONE_POOL_WORDS.easy.length,
  },
  medium: {
    key: "medium",
    label: TONE_POOLS_DATA.levels.medium.label,
    description: TONE_POOLS_DATA.levels.medium.description,
    focus: TONE_POOLS_DATA.levels.medium.focus,
    toneContrasts: { ...TONE_POOLS_DATA.levels.medium.toneContrasts },
    wordCount: TONE_POOL_WORDS.medium.length,
  },
  hard: {
    key: "hard",
    label: TONE_POOLS_DATA.levels.hard.label,
    description: TONE_POOLS_DATA.levels.hard.description,
    focus: TONE_POOLS_DATA.levels.hard.focus,
    toneContrasts: { ...TONE_POOLS_DATA.levels.hard.toneContrasts },
    wordCount: TONE_POOL_WORDS.hard.length,
  },
  expert: {
    key: "expert",
    label: TONE_POOLS_DATA.levels.expert.label,
    description: TONE_POOLS_DATA.levels.expert.description,
    focus: TONE_POOLS_DATA.levels.expert.focus,
    toneContrasts: { ...TONE_POOLS_DATA.levels.expert.toneContrasts },
    wordCount: TONE_POOL_WORDS.expert.length,
  },
};

/** Ordered difficulty levels. */
export function tonePoolLevels(): TonePoolLevel[] {
  return [...TONE_POOL_LEVELS];
}

/** Returns metadata for a difficulty level, or null. */
export function tonePoolMeta(level: unknown): TonePoolMeta | null {
  const normalized = normalizeTonePoolLevel(level);
  return normalized === null ? null : { ...TONE_POOL_META[normalized], toneContrasts: { ...TONE_POOL_META[normalized].toneContrasts } };
}

/** Returns curated word maps for a level (empty for unknown). */
export function tonePoolWords(level: unknown): TonePoolWord[] {
  const normalized = normalizeTonePoolLevel(level);
  if (normalized === null) return [];
  return TONE_POOL_WORDS[normalized].map((word) => ({
    ...word,
    tones: [...word.tones],
  }));
}

/** Number of curated words in a level. */
export function tonePoolWordCount(level: unknown): number {
  const normalized = normalizeTonePoolLevel(level);
  return normalized === null ? 0 : TONE_POOL_WORDS[normalized].length;
}

/** Set of `{simplified, pinyin}` keys in a level's pool. */
export function tonePoolKeys(level: unknown): Set<string> {
  const normalized = normalizeTonePoolLevel(level);
  return normalized === null ? new Set() : new Set(TONE_POOL_KEYS[normalized]);
}

/** Filters dictionary entries to those in the given difficulty pool. */
export function filterTonePoolEntries<T extends { simplified: string; pinyin?: string | null }>(
  entries: T[],
  level: unknown,
): T[] {
  const allowed = tonePoolKeys(level);
  if (allowed.size === 0) return [];
  return (entries ?? []).filter((entry) =>
    allowed.has(poolWordKey(entry.simplified, entry.pinyin ?? "")),
  );
}

/** Alias mirroring `TonePools.filter_entries/2`. */
export const filterEntries = filterTonePoolEntries;

/** True for a valid level string. */
export function validTonePoolLevel(level: unknown): boolean {
  return normalizeTonePoolLevel(level) !== null;
}

/** Normalizes a level string to a level, or null when invalid. */
export function normalizeTonePoolLevel(level: unknown): TonePoolLevel | null {
  if (typeof level !== "string") return null;
  const trimmed = level.trim();
  if (
    trimmed === "easy" ||
    trimmed === "medium" ||
    trimmed === "hard" ||
    trimmed === "expert"
  ) {
    return trimmed;
  }
  return null;
}

/** Legacy HSK level (1..9) -> difficulty mapping from ToneGuessLive. */
export function legacyDifficulty(level: number): TonePoolLevel {
  if (level >= 1 && level <= 2) return "easy";
  if (level >= 3 && level <= 4) return "medium";
  if (level >= 5 && level <= 6) return "hard";
  return "expert";
}

// ---------------------------------------------------------------------------
// TonePairs base pinyin / tone signature
// ---------------------------------------------------------------------------

const BASE_MARK_CHARACTERS: Record<
  "a" | "e" | "i" | "o" | "u" | "v",
  [string, string, string, string]
> = {
  a: ["ā", "á", "ǎ", "à"],
  e: ["ē", "é", "ě", "è"],
  i: ["ī", "í", "ǐ", "ì"],
  o: ["ō", "ó", "ǒ", "ò"],
  u: ["ū", "ú", "ǔ", "ù"],
  v: ["ǖ", "ǘ", "ǚ", "ǜ"],
};

const TONE_MARK_TO_BASE_TONE = new Map<
  string,
  { base: "a" | "e" | "i" | "o" | "u" | "v"; tone: 1 | 2 | 3 | 4 }
>();
const BASE_TONE_TO_MARK = new Map<string, string>();
for (const base of Object.keys(BASE_MARK_CHARACTERS) as Array<
  "a" | "e" | "i" | "o" | "u" | "v"
>) {
  const marks = BASE_MARK_CHARACTERS[base];
  for (let i = 0; i < marks.length; i += 1) {
    const tone = (i + 1) as 1 | 2 | 3 | 4;
    TONE_MARK_TO_BASE_TONE.set(marks[i], { base, tone });
    BASE_TONE_TO_MARK.set(`${base}${tone}`, marks[i]);
  }
}

const TONE_STRIP_MARKS: Readonly<Record<string, string>> = {
  ā: "a",
  á: "a",
  ǎ: "a",
  à: "a",
  ē: "e",
  é: "e",
  ě: "e",
  è: "e",
  ī: "i",
  í: "i",
  ǐ: "i",
  ì: "i",
  ō: "o",
  ó: "o",
  ǒ: "o",
  ò: "o",
  ū: "u",
  ú: "u",
  ǔ: "u",
  ù: "u",
  ǖ: "ü",
  ǘ: "ü",
  ǚ: "ü",
  ǜ: "ü",
  ü: "ü",
  ń: "n",
  ň: "n",
  ǹ: "n",
  ḿ: "m",
};

function normalizePinyin(pinyin: string): string {
  return pinyin
    .normalize("NFC")
    .trim()
    .toLowerCase()
    .replace(/[\s'’\-·]/gu, "");
}

/** Pinyin with tone marks removed and spacing/punctuation ignored. */
export function basePinyin(pinyin: unknown): string {
  if (typeof pinyin !== "string") return "";
  const normalized = normalizePinyin(pinyin);
  return Array.from(normalized)
    .map((char) => TONE_STRIP_MARKS[char] ?? char)
    .join("");
}

/** Normalized pinyin keeping tone marks (used to check actual tone contrast). */
export function toneSignature(pinyin: unknown): string {
  if (typeof pinyin !== "string") return "";
  return normalizePinyin(pinyin);
}

// ---------------------------------------------------------------------------
// Pinyin syllable parsing + Hanzi alignment (from practice/pinyin.ex)
// ---------------------------------------------------------------------------

interface ParsedSyllable {
  base: string;
  tone: number;
  erhua: boolean;
}

export interface CitationEntry {
  hanzi: string;
  citationPinyin: string;
  citationTone: number;
}

interface LetterToken {
  kind: "letter";
  base: string;
  tone: number | null;
}

interface DigitToken {
  kind: "digit";
  tone: number;
}

type PinyinToken = LetterToken | DigitToken;

type RunItem = { kind: "sep"; text: string } | { kind: "run"; tokens: PinyinToken[] };

const INVENTORY = new Set(
  `a ai an ang ao
  ba bai ban bang bao bei ben beng bi bian biao bie bin bing bo bu
  ca cai can cang cao ce cen ceng ci cong cou cu cuan cui cun cuo
  cha chai chan chang chao che chen cheng chi chong chou chu chua chuai chuan chuang chui chun chuo
  da dai dan dang dao de dei den deng di dian diao die ding diu dong dou du duan dui dun duo
  e ei en eng er
  fa fan fang fei fen feng fo fou fu
  ga gai gan gang gao ge gei gen geng gong gou gu gua guai guan guang gui gun guo
  ha hai han hang hao he hei hen heng hong hou hu hua huai huan huang hui hun huo
  ji jia jian jiang jiao jie jin jing jiong jiu ju juan jue jun
  ka kai kan kang kao ke kei ken keng kong kou ku kua kuai kuan kuang kui kun kuo
  la lai lan lang lao le lei leng li lia lian liang liao lie lin ling liu lo long lou lu lv luan lve lun luo
  ma mai man mang mao me mei men meng mi mian miao mie min ming miu mo mou mu
  na nai nan nang nao ne nei nen neng ni nian niang niao nie nin ning niu nong nou nu nv nuan nve nun nuo
  o ou
  pa pai pan pang pao pei pen peng pi pian piao pie pin ping po pou pu
  qi qia qian qiang qiao qie qin qing qiong qiu qu quan que qun
  ran rang rao re ren reng ri rong rou ru rua ruan rui run ruo
  sa sai san sang sao se sen seng si song sou su suan sui sun suo
  sha shai shan shang shao she shei shen sheng shi shou shu shua shuai shuan shuang shui shun shuo
  ta tai tan tang tao te teng ti tian tiao tie ting tong tou tu tuan tui tun tuo
  wa wai wan wang wei wen weng wo wu
  xi xia xian xiang xiao xie xin xing xiong xiu xu xuan xue xun
  ya yan yang yao ye yi yin ying yo yong you yu yuan yue yun
  za zai zan zang zao ze zei zen zeng zi zong zou zu zuan zui zun zuo
  zha zhai zhan zhang zhao zhe zhei zhen zheng zhi zhong zhou zhu zhua zhuai zhuan zhuang zhui zhun zhuo`.split(
    /\s+/,
  ),
);

function extractPinyinTokens(pinyin: string): Array<{ kind: "other"; char: string } | PinyinToken> {
  const normalized = pinyin
    .normalize("NFC")
    .toLowerCase()
    .replace(/u:/g, "ü");
  return Array.from(normalized).map((char) => {
    const marked = TONE_MARK_TO_BASE_TONE.get(char);
    if (marked) {
      return { kind: "letter" as const, base: marked.base, tone: marked.tone };
    }
    if (char === "ü" || char === "v") {
      return { kind: "letter" as const, base: "v", tone: null };
    }
    if (/^[a-z]$/.test(char)) {
      return { kind: "letter" as const, base: char, tone: null };
    }
    if (/^[1-5]$/.test(char)) {
      return { kind: "digit" as const, tone: Number(char) };
    }
    return { kind: "other" as const, char };
  });
}

function splitPinyinItems(
  tokens: Array<{ kind: "other"; char: string } | PinyinToken>,
): RunItem[] {
  const items: RunItem[] = [];
  let index = 0;
  while (index < tokens.length) {
    const token = tokens[index];
    if (token.kind === "other") {
      let text = "";
      while (index < tokens.length && tokens[index].kind === "other") {
        text += (tokens[index] as { kind: "other"; char: string }).char;
        index += 1;
      }
      items.push({ kind: "sep", text });
    } else {
      const run: PinyinToken[] = [];
      while (index < tokens.length && tokens[index].kind !== "other") {
        run.push(tokens[index] as PinyinToken);
        index += 1;
      }
      items.push({ kind: "run", tokens: run });
    }
  }
  return items;
}

function erhuaBase(base: string): string | null {
  if (base.endsWith("r") && base !== "r" && base !== "er") {
    const stripped = base.slice(0, base.length - 1);
    if (INVENTORY.has(stripped)) return stripped;
  }
  return null;
}

function buildParsedSyllable(
  base: string,
  tone: number | null,
): ParsedSyllable | null {
  const normalizedTone =
    typeof tone === "number" && Number.isInteger(tone) && tone >= 1 && tone <= 5
      ? tone
      : 5;
  if (INVENTORY.has(base)) {
    return { base, tone: normalizedTone, erhua: false };
  }
  const erhua = erhuaBase(base);
  if (erhua !== null) {
    return { base: erhua, tone: normalizedTone, erhua: true };
  }
  return null;
}

function parseMarkedRun(tokens: LetterToken[]): ParsedSyllable[] | null {
  const baseChars = tokens.map((token) => token.base);
  const marks = tokens.map((token) => token.tone);
  const count = baseChars.length;
  if (count === 0) return [];

  const dp = new Map<number, ParsedSyllable[] | null>();
  dp.set(count, []);

  for (let pos = count - 1; pos >= 0; pos -= 1) {
    const maxLen = Math.min(7, count - pos);
    const candidates: Array<{ len: number; syllables: ParsedSyllable[] }> = [];
    for (let len = 1; len <= maxLen; len += 1) {
      const tail = dp.get(pos + len);
      if (tail === null || tail === undefined) continue;
      const segmentMarks = marks.slice(pos, pos + len);
      const markCount = segmentMarks.filter((mark) => mark !== null).length;
      if (markCount > 1) continue;
      const base = baseChars.slice(pos, pos + len).join("");
      const firstMark = segmentMarks.find((mark) => mark !== null) ?? null;
      const syllable = buildParsedSyllable(base, firstMark);
      if (!syllable) continue;
      candidates.push({ len, syllables: [syllable, ...tail] });
    }
    if (candidates.length === 0) {
      dp.set(pos, null);
    } else {
      let best = candidates[0];
      for (const candidate of candidates) {
        if (
          candidate.syllables.length < best.syllables.length ||
          (candidate.syllables.length === best.syllables.length &&
            candidate.len > best.len)
        ) {
          best = candidate;
        }
      }
      dp.set(pos, best.syllables);
    }
  }

  const result = dp.get(0);
  return result === null || result === undefined ? null : result;
}

function parseNumericRun(tokens: PinyinToken[]): ParsedSyllable[] | null {
  const syllables: ParsedSyllable[] = [];
  let current: LetterToken[] = [];

  for (const token of tokens) {
    if (token.kind === "digit") {
      if (current.length === 0) continue;
      const base = [...current].reverse().map((item) => item.base).join("");
      const parsed = buildParsedSyllable(base, token.tone);
      if (!parsed) return null;
      syllables.push(parsed);
      current = [];
    } else {
      current = [token, ...current];
    }
  }

  const rest = [...current].reverse();
  if (rest.length === 0) return syllables;
  const trailing = parseMarkedRun(rest);
  if (!trailing) return null;
  return [...syllables, ...trailing];
}

function parseRun(tokens: PinyinToken[]): ParsedSyllable[] | null {
  const hasDigit = tokens.some((token) => token.kind === "digit");
  if (hasDigit) return parseNumericRun(tokens);
  return parseMarkedRun(tokens as LetterToken[]);
}

function parseSyllables(pinyin: string): ParsedSyllable[] | null {
  const tokens = extractPinyinTokens(pinyin);
  const items = splitPinyinItems(tokens);
  const result: ParsedSyllable[] = [];
  for (const item of items) {
    if (item.kind !== "run") continue;
    const parsed = parseRun(item.tokens);
    if (!parsed) return null;
    result.push(...parsed);
  }
  return result;
}

function markTargetIndex(chars: string[]): number | null {
  for (const target of ["a", "o", "e"]) {
    const index = chars.indexOf(target);
    if (index !== -1) return index;
  }
  for (let i = chars.length - 1; i >= 0; i -= 1) {
    if (chars[i] === "i" || chars[i] === "u" || chars[i] === "v") return i;
  }
  return null;
}

function displayBase(base: string, tone: number): string {
  if (tone === 5) return base.replace(/v/g, "ü");
  const chars = Array.from(base);
  const targetIndex = markTargetIndex(chars);
  if (targetIndex === null) return base.replace(/v/g, "ü");
  const target = chars[targetIndex];
  const marked = BASE_TONE_TO_MARK.get(`${target}${tone}`);
  if (!marked) return base.replace(/v/g, "ü");
  chars[targetIndex] = marked;
  return chars.join("").replace(/v/g, "ü");
}

function formatDisplaySyllable(syllable: ParsedSyllable): string {
  return `${displayBase(syllable.base, syllable.tone)}${syllable.erhua ? "r" : ""}`;
}

function hanziGraphemes(text: string): string[] {
  return Array.from(text).filter((char) => /^\p{Script=Han}$/u.test(char));
}

function alignHanzi(
  hanzi: string[],
  syllables: ParsedSyllable[],
): CitationEntry[] | null {
  function doAlign(
    hanziIndex: number,
    syllableIndex: number,
    acc: CitationEntry[],
  ): CitationEntry[] | null {
    if (hanziIndex === hanzi.length && syllableIndex === syllables.length) {
      return acc;
    }
    if (hanziIndex >= hanzi.length || syllableIndex >= syllables.length) {
      return null;
    }
    const syllable = syllables[syllableIndex];
    const entry: CitationEntry = {
      hanzi: hanzi[hanziIndex],
      citationPinyin: formatDisplaySyllable(syllable),
      citationTone: syllable.tone,
    };
    if (syllable.erhua && hanzi[hanziIndex + 1] === "儿") {
      const erhuaEntry: CitationEntry = {
        hanzi: "儿",
        citationPinyin: "r",
        citationTone: 2,
      };
      return doAlign(hanziIndex + 2, syllableIndex + 1, [
        ...acc,
        entry,
        erhuaEntry,
      ]);
    }
    return doAlign(hanziIndex + 1, syllableIndex + 1, [...acc, entry]);
  }
  return doAlign(0, 0, []);
}

/**
 * Aligns Hanzi in `text` with pinyin syllables. Returns the citation entries
 * or an error object when the pinyin or count does not align.
 */
export function syllablesFromTextAndPinyin(
  text: string,
  pinyin: string,
): { ok: true; entries: CitationEntry[] } | { ok: false; error: string } {
  if (typeof text !== "string" || typeof pinyin !== "string") {
    return { ok: false, error: "invalid arguments" };
  }
  const syllables = parseSyllables(pinyin);
  if (!syllables) return { ok: false, error: "invalid_pinyin" };
  const hanzi = hanziGraphemes(text);
  const entries = alignHanzi(hanzi, syllables);
  if (!entries) {
    return {
      ok: false,
      error: `syllable_mismatch:${hanzi.length}:${syllables.length}`,
    };
  }
  return { ok: true, entries };
}

/** Split pinyin into display syllables (utility matching Pinyin.split_syllables). */
export function splitPinyinSyllables(pinyin: string): string[] | null {
  const parsed = parseSyllables(pinyin);
  if (!parsed) return null;
  return parsed.map(formatDisplaySyllable);
}

// ---------------------------------------------------------------------------
// TonePairs rounds
// ---------------------------------------------------------------------------

export interface TonePairRound {
  base: string;
  left: DictionaryEntry;
  right: DictionaryEntry;
  targetSide: "left" | "right";
}

export interface TonePairRoundOptions {
  limit?: number | null;
  hskLevel?: number | null;
  difficulty?: TonePoolLevel | string | null;
  entryIds?: number[] | null;
  seed?: number | string | null;
}

export const DEFAULT_TONE_ROUND_LIMIT = 20;

function randomSeed(): number {
  return Math.floor(Math.random() * 999_999_999) + 1;
}

function normalizeTonePairLimit(limit: unknown): number {
  if (typeof limit === "number" && Number.isInteger(limit) && limit > 0) {
    return limit;
  }
  return DEFAULT_TONE_ROUND_LIMIT;
}

function normalizeSentenceLimit(limit: unknown): number {
  if (typeof limit === "number" && Number.isInteger(limit) && limit >= 0) {
    return limit;
  }
  return DEFAULT_TONE_ROUND_LIMIT;
}

function normalizeHskInt(level: unknown): number | null {
  if (
    typeof level === "number" &&
    Number.isInteger(level) &&
    level >= 1 &&
    level <= 9
  ) {
    return level;
  }
  return null;
}

function normalizeEntryIds(ids: unknown): number[] | null {
  if (ids === null || ids === undefined) return null;
  if (!Array.isArray(ids)) return null;
  const seen = new Set<number>();
  const result: number[] = [];
  for (const id of ids) {
    if (typeof id === "number" && Number.isInteger(id) && !seen.has(id)) {
      seen.add(id);
      result.push(id);
    }
  }
  return result;
}

function normalizeToneSeed(seed: unknown): number {
  if (typeof seed === "number" && Number.isInteger(seed) && seed >= 0) {
    return seed % 1_000_000_000;
  }
  if (typeof seed === "string") {
    const trimmed = seed.trim();
    if (/^\+?\d+$/.test(trimmed)) {
      const parsed = Number(trimmed);
      if (Number.isSafeInteger(parsed) && parsed >= 0) {
        return parsed % 1_000_000_000;
      }
    }
    return randomSeed();
  }
  return randomSeed();
}

function sortDictionaryEntries(entries: DictionaryEntry[]): DictionaryEntry[] {
  return [...entries].sort((a, b) => {
    const af = typeof a.frequencyRank === "number" ? a.frequencyRank : null;
    const bf = typeof b.frequencyRank === "number" ? b.frequencyRank : null;
    if (af === null && bf === null) return a.id - b.id;
    if (af === null) return 1;
    if (bf === null) return -1;
    if (af !== bf) return af - bf;
    return a.id - b.id;
  });
}

function compareIdArrays(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return a.length - b.length;
}

function tonePairWith(left: DictionaryEntry, right: DictionaryEntry): boolean {
  return (
    left.simplified !== right.simplified &&
    toneSignature(left.pinyin) !== toneSignature(right.pinyin) &&
    basePinyin(left.pinyin) !== "" &&
    basePinyin(left.pinyin) === basePinyin(right.pinyin)
  );
}

function findPair(
  entries: DictionaryEntry[],
): [DictionaryEntry, DictionaryEntry] | null {
  for (let i = 0; i < entries.length; i += 1) {
    for (let j = i + 1; j < entries.length; j += 1) {
      if (tonePairWith(entries[i], entries[j])) {
        return [entries[i], entries[j]];
      }
    }
  }
  return null;
}

/**
 * Builds a shuffled list of tone-pair rounds from the supplied dictionary
 * entries (ordered by frequency rank/id like the reference DB query).
 */
export function listTonePairRounds(
  entries: DictionaryEntry[],
  opts: TonePairRoundOptions = {},
): TonePairRound[] {
  const limit = normalizeTonePairLimit(opts.limit);
  const hskLevel = normalizeHskInt(opts.hskLevel);
  const difficulty = normalizeTonePoolLevel(opts.difficulty);
  const entryIds = normalizeEntryIds(opts.entryIds);
  const seed = normalizeToneSeed(opts.seed);

  if (entryIds !== null && entryIds.length === 0) return [];

  let prepared = sortDictionaryEntries(entries ?? []).filter(
    (entry) => entry.pinyin !== null && entry.pinyin !== undefined,
  );
  if (hskLevel !== null) {
    prepared = prepared.filter((entry) => entry.hskLevel === hskLevel);
  }
  if (difficulty !== null) {
    prepared = filterTonePoolEntries(prepared, difficulty);
  }
  if (entryIds !== null) {
    const allowed = new Set(entryIds);
    prepared = prepared.filter((entry) => allowed.has(entry.id));
  }

  const groupsByBase = new Map<string, DictionaryEntry[]>();
  for (const entry of prepared) {
    const base = basePinyin(entry.pinyin);
    const group = groupsByBase.get(base);
    if (group) group.push(entry);
    else groupsByBase.set(base, [entry]);
  }

  const groups = Array.from(groupsByBase.entries())
    .filter(([base, group]) => base !== "" && group.length >= 2)
    .sort((a, b) => {
      if (a[0] !== b[0]) return a[0] < b[0] ? -1 : 1;
      return compareIdArrays(
        a[1].map((entry) => entry.id),
        b[1].map((entry) => entry.id),
      );
    });

  let rng = seedRng(seed);
  let shuffledGroups: Array<[string, DictionaryEntry[]]>;
  [shuffledGroups, rng] = seededShuffle(groups, rng);

  const rounds: TonePairRound[] = [];
  for (const [base, group] of shuffledGroups) {
    if (rounds.length >= limit) break;
    let shuffledGroup: DictionaryEntry[];
    [shuffledGroup, rng] = seededShuffle(group, rng);
    const pair = findPair(shuffledGroup);
    if (!pair) continue;
    let side: "left" | "right";
    [side, rng] = randomSide(rng);
    rounds.push({
      base,
      left: pair[0],
      right: pair[1],
      targetSide: side,
    });
  }
  return rounds;
}

/** Alias mirroring `TonePairs.list_rounds/1` (entries passed explicitly). */
export const listRounds = listTonePairRounds;

// ---------------------------------------------------------------------------
// SentenceRounds
// ---------------------------------------------------------------------------

export interface SentenceBlank {
  index: number;
  tokenPosition: number;
  charStart: number | null;
  charEnd: number | null;
  entry: DictionaryEntry;
  options: DictionaryEntry[];
}

export interface SentenceRound {
  questionKey: string;
  sentence: Sentence;
  blanks: SentenceBlank[];
}

export interface SentenceRoundOptions {
  limit?: number | null;
  hskLevel?: number | null;
  seed?: number | string | null;
}

function numericField(
  token: Token,
  camel: string,
  snake: string,
): number | null {
  const record = token as unknown as Record<string, unknown>;
  const value = record[camel] ?? record[snake];
  return typeof value === "number" && Number.isInteger(value) ? value : null;
}

function tokenPosition(token: Token): number {
  const position = numericField(token, "position", "position");
  return position ?? 0;
}

function tokenContextPinyin(
  sentence: Sentence,
  token: Token,
  entry: DictionaryEntry,
): { ok: true; pinyin: string } | { ok: false } {
  const sentencePinyin = sentence.pinyin;
  if (
    typeof sentencePinyin === "string" &&
    sentencePinyin.trim() !== ""
  ) {
    const text = sentence.zhText || "";
    const charStart = numericField(token, "charStart", "char_start");
    const charEnd = numericField(token, "charEnd", "char_end");
    const aligned = syllablesFromTextAndPinyin(text, sentencePinyin);
    if (!aligned.ok) return { ok: false };
    const syllables = aligned.entries;
    const chars = Array.from(text);
    const hanziIndices: number[] = [];
    chars.forEach((char, index) => {
      if (/^\p{Script=Han}$/u.test(char)) hanziIndices.push(index);
    });
    const mapping = new Map<number, string>();
    const pairCount = Math.min(hanziIndices.length, syllables.length);
    for (let i = 0; i < pairCount; i += 1) {
      mapping.set(hanziIndices[i], syllables[i].citationPinyin);
    }
    if (
      charStart === null ||
      charEnd === null ||
      !(charEnd > charStart)
    ) {
      return { ok: false };
    }
    const parts: string[] = [];
    for (let index = charStart; index < charEnd; index += 1) {
      const part = mapping.get(index);
      if (typeof part !== "string") return { ok: false };
      parts.push(part);
    }
    return { ok: true, pinyin: parts.join(" ") };
  }
  return { ok: true, pinyin: entry.pinyin };
}

function sentencePairWith(
  left: DictionaryEntry,
  right: DictionaryEntry,
): boolean {
  return (
    left.id !== right.id &&
    left.simplified !== right.simplified &&
    toneSignature(left.pinyin) !== toneSignature(right.pinyin) &&
    basePinyin(left.pinyin) !== "" &&
    basePinyin(left.pinyin) === basePinyin(right.pinyin)
  );
}

interface SentenceCandidate {
  token: Token;
  entry: DictionaryEntry;
  variants: DictionaryEntry[];
}

interface SentenceItem {
  sentence: Sentence;
  candidates: SentenceCandidate[];
}

function sentenceCandidates(
  sentence: Sentence,
  entriesById: Map<number, DictionaryEntry>,
  variantsByBase: Map<string, DictionaryEntry[]>,
): SentenceItem {
  const sortedTokens = [...(sentence.tokens ?? [])].sort(
    (a, b) => tokenPosition(a) - tokenPosition(b),
  );
  const candidates: SentenceCandidate[] = [];

  for (const token of sortedTokens) {
    let entry: DictionaryEntry | undefined;
    if (token.dictionaryEntry) {
      entry = token.dictionaryEntry;
    } else if (
      typeof token.dictionaryEntryId === "number" &&
      Number.isInteger(token.dictionaryEntryId)
    ) {
      entry = entriesById.get(token.dictionaryEntryId);
    }
    if (!entry) continue;

    const context = tokenContextPinyin(sentence, token, entry);
    if (!context.ok) continue;
    const contextualEntry: DictionaryEntry = { ...entry, pinyin: context.pinyin };
    const base = basePinyin(contextualEntry.pinyin);
    const variants = (variantsByBase.get(base) ?? []).filter((variant) =>
      sentencePairWith(contextualEntry, variant),
    );
    if (
      base !== "" &&
      contextualEntry.simplified !== null &&
      contextualEntry.simplified !== undefined &&
      contextualEntry.simplified !== "" &&
      variants.length > 0
    ) {
      candidates.push({
        token,
        entry: contextualEntry,
        variants,
      });
    }
  }
  return { sentence, candidates };
}

function buildSentenceRound(
  sentence: Sentence,
  candidates: SentenceCandidate[],
  rng: ExsssRng,
): [SentenceRound, ExsssRng] {
  let currentRng = rng;
  let blankCount = 1;
  if (candidates.length >= 2) {
    const [pick, nextRng] = uniformS(2, currentRng);
    currentRng = nextRng;
    blankCount = pick === 1 ? 1 : 2;
  }

  let shuffledCandidates: SentenceCandidate[];
  [shuffledCandidates, currentRng] = seededShuffle(candidates, currentRng);

  const selected = shuffledCandidates
    .slice(0, blankCount)
    .slice()
    .sort((a, b) => tokenPosition(a.token) - tokenPosition(b.token));

  const blanks: SentenceBlank[] = [];
  for (let index = 0; index < selected.length; index += 1) {
    const candidate = selected[index];
    let shuffledVariants: DictionaryEntry[];
    [shuffledVariants, currentRng] = seededShuffle(
      candidate.variants,
      currentRng,
    );
    const variant = shuffledVariants[0];
    let options: DictionaryEntry[];
    [options, currentRng] = seededShuffle(
      [candidate.entry, variant],
      currentRng,
    );
    blanks.push({
      index,
      tokenPosition: tokenPosition(candidate.token),
      charStart: numericField(candidate.token, "charStart", "char_start"),
      charEnd: numericField(candidate.token, "charEnd", "char_end"),
      entry: candidate.entry,
      options,
    });
  }

  const questionKey = `${sentence.id}-${blanks
    .map((blank) => `${blank.tokenPosition}:${blank.entry.id}`)
    .join("-")}`;

  return [{ questionKey, sentence, blanks }, currentRng];
}

function fetchSentenceRows(
  stories: Story[],
  hskLevel: number | null,
): Sentence[] {
  interface Row {
    story: Story;
    chapterPosition: number;
    sentence: Sentence;
  }
  const rows: Row[] = [];
  for (const story of stories ?? []) {
    if (story.status !== "published" || story.source === "custom") continue;
    if (hskLevel !== null && story.hskLevel !== hskLevel) continue;
    for (const chapter of story.chapters ?? []) {
      for (const sentence of chapter.sentences ?? []) {
        if (
          sentence.zhText === null ||
          sentence.zhText === undefined ||
          sentence.zhText === ""
        ) {
          continue;
        }
        rows.push({
          story,
          chapterPosition: chapter.position ?? 0,
          sentence,
        });
      }
    }
  }
  rows.sort((a, b) => {
    const al = typeof a.story.hskLevel === "number" ? a.story.hskLevel : Number.POSITIVE_INFINITY;
    const bl = typeof b.story.hskLevel === "number" ? b.story.hskLevel : Number.POSITIVE_INFINITY;
    if (al !== bl) return al - bl;
    if (a.story.id !== b.story.id) return a.story.id - b.story.id;
    if (a.chapterPosition !== b.chapterPosition) {
      return a.chapterPosition - b.chapterPosition;
    }
    const ap = a.sentence.position ?? 0;
    const bp = b.sentence.position ?? 0;
    if (ap !== bp) return ap - bp;
    return a.sentence.id - b.sentence.id;
  });
  return rows.map((row) => row.sentence);
}

/**
 * Builds deterministic fill-in-the-blank sentence rounds from published,
 * non-custom catalog stories and dictionary entries.
 */
export function listSentenceRounds(
  stories: Story[],
  entries: DictionaryEntry[],
  opts: SentenceRoundOptions = {},
): SentenceRound[] {
  const limit = normalizeSentenceLimit(opts.limit);
  const hskLevel = normalizeHskInt(opts.hskLevel);
  const seed = normalizeToneSeed(opts.seed);

  if (limit === 0) return [];

  const sortedEntries = sortDictionaryEntries(entries ?? []).filter(
    (entry) => entry.pinyin !== null && entry.pinyin !== undefined,
  );
  const entriesById = new Map<number, DictionaryEntry>();
  const variantsByBase = new Map<string, DictionaryEntry[]>();
  for (const entry of sortedEntries) {
    if (!entriesById.has(entry.id)) entriesById.set(entry.id, entry);
    const base = basePinyin(entry.pinyin);
    if (base === "") continue;
    const group = variantsByBase.get(base);
    if (group) group.push(entry);
    else variantsByBase.set(base, [entry]);
  }

  const sentences = fetchSentenceRows(stories ?? [], hskLevel);
  const sentenceItems = sentences
    .map((sentence) =>
      sentenceCandidates(sentence, entriesById, variantsByBase),
    )
    .filter((item) => item.candidates.length > 0);

  let rng = seedRng(seed);
  let shuffledItems: SentenceItem[];
  [shuffledItems, rng] = seededShuffle(sentenceItems, rng);

  const rounds: SentenceRound[] = [];
  for (const item of shuffledItems) {
    if (rounds.length >= limit) break;
    let round: SentenceRound;
    [round, rng] = buildSentenceRound(item.sentence, item.candidates, rng);
    rounds.push(round);
  }
  return rounds;
}

// ---------------------------------------------------------------------------
// ToneGuessLive pure helpers + session scoring
// ---------------------------------------------------------------------------

export const TONE_GUESS_ROUND_LIMIT = 20;
export const TONE_GUESS_LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

export type ToneGuessSource =
  | "difficulty"
  | "sentence"
  | "my_words"
  | "hsk";

export interface ToneGuessRoundBase {
  questionId: string;
}

export type WordRoundWithId = TonePairRound & ToneGuessRoundBase;
export type SentenceRoundWithId = SentenceRound & ToneGuessRoundBase;

export function targetEntry(round: TonePairRound): DictionaryEntry {
  return round.targetSide === "left" ? round.left : round.right;
}

export function correctSide(
  targetSide: "left" | "right",
  side: string,
): boolean {
  return targetSide === side;
}

export function questionNumber(
  answeredCount: number,
  answered: boolean,
): number {
  return answered ? Math.max(answeredCount, 1) : answeredCount + 1;
}

export function progressPercent(
  answeredCount: number,
  total: number,
): number {
  if (total <= 0) return 0;
  return Math.min(
    100,
    Math.max(0, Math.trunc((answeredCount * 100) / total)),
  );
}

export function lastRound(q: unknown, total: unknown): boolean {
  return (
    typeof q === "number" &&
    Number.isInteger(q) &&
    typeof total === "number" &&
    Number.isInteger(total) &&
    total > 0 &&
    q === total - 1
  );
}

export function parsePicked(value: unknown): "left" | "right" | null {
  if (value === "left") return "left";
  if (value === "right") return "right";
  return null;
}

export function parseNonNegativeInt(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value) && value >= 0) {
    return value;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (/^\+?\d+$/.test(trimmed)) {
      const parsed = Number(trimmed);
      if (
        Number.isSafeInteger(parsed) &&
        parsed >= 0 &&
        parsed <= 999_999_999
      ) {
        return parsed;
      }
    }
  }
  return null;
}

export function padAnswers(
  answers: Array<number | null>,
  count: number,
): Array<number | null> {
  const taken = answers.slice(0, count);
  return [
    ...taken,
    ...Array.from({ length: Math.max(count - taken.length, 0) }, () => null),
  ];
}

export function parseAnswers(
  value: unknown,
  count: number,
): Array<number | null> {
  if (typeof value !== "string" || count <= 0) return [];
  const parts = value.split(",");
  const parsed = parts.map((part) => {
    const trimmed = part.trim();
    if (/^\+?\d+$/.test(trimmed)) {
      const number = Number(trimmed);
      if (Number.isSafeInteger(number) && number > 0) return number;
    }
    return null;
  });
  return padAnswers(parsed, count);
}

export function validateAnswers(
  answers: Array<number | null>,
  blanks: Array<{ options: Array<{ id: number }> }>,
): Array<number | null> {
  return blanks.map((blank, index) => {
    const answer = answers[index] ?? null;
    if (answer === null) return null;
    return blank.options.some((option) => option.id === answer)
      ? answer
      : null;
  });
}

export function encodeAnswers(
  answers: Array<number | null> | null | undefined,
): string | null {
  const list = answers ?? [];
  if (!list.some((value) => typeof value === "number" && Number.isInteger(value))) {
    return null;
  }
  return list
    .map((value) =>
      typeof value === "number" && Number.isInteger(value) ? String(value) : "",
    )
    .join(",");
}

export function sentenceAnswersCorrect(
  blanks: Array<{ entry: { id: number } }>,
  selectedAnswers: Array<number | null>,
): boolean {
  const len = Math.min(blanks.length, selectedAnswers.length);
  for (let i = 0; i < len; i += 1) {
    if (blanks[i].entry.id !== selectedAnswers[i]) return false;
  }
  return true;
}

export function parseEntryIds(value: unknown): number[] | null {
  if (typeof value !== "string" || value === "") return null;
  const parts = value.split(",");
  const parsed: Array<number | null> = parts.map((part) => {
    const trimmed = part.trim();
    if (/^\+?\d+$/.test(trimmed)) {
      const number = Number(trimmed);
      if (Number.isSafeInteger(number) && number > 0) return number;
    }
    return null;
  });
  if (!parsed.every((item): item is number => item !== null)) return null;
  return [...new Set(parsed)].sort((a, b) => a - b);
}

export function encodeEntryIds(ids: unknown): string | null {
  if (!Array.isArray(ids)) return null;
  const values = [
    ...new Set(
      ids.filter(
        (id): id is number => typeof id === "number" && Number.isInteger(id),
      ),
    ),
  ].sort((a, b) => a - b);
  if (values.length === 0) return null;
  return values.join(",");
}

export function parseLevel(level: unknown): number | null {
  if (
    typeof level === "number" &&
    Number.isInteger(level) &&
    level >= 1 &&
    level <= 9
  ) {
    return level;
  }
  if (typeof level === "string") {
    const trimmed = level.trim();
    if (/^[1-9]$/.test(trimmed)) return Number(trimmed);
  }
  return null;
}

export type ParsedToneGuessSet =
  | { kind: "setup" }
  | { kind: "session"; source: ToneGuessSource; level: TonePoolLevel | number | null };

export function parseSet(
  params: Record<string, unknown> | null | undefined,
): ParsedToneGuessSet {
  const set = params?.set;
  if (set === "difficulty") {
    const level = normalizeTonePoolLevel(params?.level);
    return level === null
      ? { kind: "setup" }
      : { kind: "session", source: "difficulty", level };
  }
  if (set === "hsk") {
    const level = parseLevel(params?.level);
    return level === null
      ? { kind: "setup" }
      : {
          kind: "session",
          source: "difficulty",
          level: legacyDifficulty(level),
        };
  }
  if (set === "my") {
    return { kind: "session", source: "my_words", level: null };
  }
  if (set === "sentence") {
    const level = parseLevel(params?.level);
    return level === null
      ? { kind: "setup" }
      : { kind: "session", source: "sentence", level };
  }
  return { kind: "setup" };
}

export function difficultyLabel(difficulty: unknown): string {
  return tonePoolMeta(difficulty)?.label ?? "Difficulty";
}

export function selectionLabel(
  source: ToneGuessSource | null | undefined,
  level: TonePoolLevel | number | null | undefined,
): string {
  if (source === "difficulty") {
    return tonePoolMeta(level)?.label ?? "Words";
  }
  if (source === "hsk" && typeof level === "number") {
    return `HSK ${level}`;
  }
  if (source === "my_words") return "My words";
  if (source === "sentence" && typeof level === "number") {
    return `HSK ${level} sentences`;
  }
  return "Words";
}

export function emptyTitle(
  source: ToneGuessSource | null | undefined,
  level: TonePoolLevel | number | null | undefined,
): string {
  if (source === "difficulty") {
    return `No ${difficultyLabel(level)} tone pairs yet`;
  }
  if (source === "hsk" && typeof level === "number") {
    return `No tone pairs at HSK ${level}`;
  }
  if (source === "my_words") return "No tone pairs in your words";
  if (source === "sentence" && typeof level === "number") {
    return `No sentence questions at HSK ${level}`;
  }
  return "No tone pairs yet";
}

export function emptyDescription(
  source: ToneGuessSource | null | undefined,
  level: TonePoolLevel | number | null | undefined,
): string {
  if (source === "difficulty") {
    return `The ${difficultyLabel(level)} word pool doesn't have two dictionary words with the same sound and different tones yet. Try another level or your own words.`;
  }
  if (source === "hsk" && typeof level === "number") {
    return `HSK ${level} doesn't have two words with the same sound and different tones yet. Try another level or your own words.`;
  }
  if (source === "my_words") {
    return "Save at least two words that share a sound with different tones, then come back.";
  }
  if (source === "sentence" && typeof level === "number") {
    return `HSK ${level} needs a published sentence with a word that has a tone partner in the dictionary.`;
  }
  return "Tone guess needs dictionary words with the same sound and different tones.";
}

export function blankPrompt(index: number, total: number): string {
  if (index === 0 && total === 1) return "Guess the missing word";
  return `Guess word ${index + 1} of ${total}`;
}

export function selectedAnswer(
  selectedAnswers: Array<number | null> | null | undefined,
  index: number,
): number | null {
  return (selectedAnswers ?? [])[index] ?? null;
}

/** Word-mode round building as done by `ToneGuessLive.build_rounds/5`. */
export function buildWordRounds(
  entries: DictionaryEntry[],
  source: ToneGuessSource | null,
  level: TonePoolLevel | number | null,
  seed: number,
  entryIds?: number[] | null,
): WordRoundWithId[] {
  let rounds: TonePairRound[];
  if (source === "difficulty") {
    rounds = listTonePairRounds(entries, {
      difficulty: typeof level === "string" ? level : null,
      limit: TONE_GUESS_ROUND_LIMIT,
      seed,
    });
  } else if (source === "my_words") {
    rounds = listTonePairRounds(entries, {
      entryIds: entryIds ?? null,
      limit: TONE_GUESS_ROUND_LIMIT,
      seed,
    });
  } else {
    rounds = listTonePairRounds(entries, {
      limit: TONE_GUESS_ROUND_LIMIT,
      seed,
    });
  }
  return rounds.map((round, index) => ({
    ...round,
    questionId: `${index}-${round.left.id}-${round.right.id}`,
  }));
}

/** Sentence-mode round building as done by `ToneGuessLive.build_rounds/5`. */
export function buildSentenceRounds(
  stories: Story[],
  entries: DictionaryEntry[],
  hskLevel: number | null,
  seed: number,
): SentenceRoundWithId[] {
  return listSentenceRounds(stories, entries, {
    hskLevel,
    limit: TONE_GUESS_ROUND_LIMIT,
    seed,
  }).map((round, index) => ({
    ...round,
    questionId: `${index}-${round.questionKey}`,
  }));
}

export interface WordSessionEvaluation {
  picked: "left" | "right" | null;
  selectedAnswers: number[];
  answered: boolean;
  correct: boolean;
  answeredCount: number;
}

/** Scores/reconstructs word-mode session state from the URL pick param. */
export function evaluateWordSession(
  q: number,
  total: number,
  current: TonePairRound | null | undefined,
  pickedParam: unknown,
): WordSessionEvaluation {
  const picked = parsePicked(pickedParam);
  const answered = current !== null && current !== undefined && picked !== null;
  const correct = answered && picked === current!.targetSide;
  const answeredCount = Math.min(q, total) + (answered ? 1 : 0);
  return {
    picked: answered ? picked : null,
    selectedAnswers: [],
    answered,
    correct,
    answeredCount,
  };
}

export interface SentenceSessionEvaluation {
  picked: null;
  selectedAnswers: Array<number | null>;
  answered: boolean;
  correct: boolean;
  answeredCount: number;
}

/** Scores/reconstructs sentence-mode session state from the URL answers param. */
export function evaluateSentenceSession(
  q: number,
  total: number,
  current: SentenceRound | null | undefined,
  ansParam: unknown,
): SentenceSessionEvaluation {
  const blanks = current ? current.blanks : [];
  const answers = validateAnswers(
    parseAnswers(ansParam, blanks.length),
    blanks,
  );
  const complete =
    current !== null &&
    current !== undefined &&
    blanks.length > 0 &&
    answers.every((answer) => typeof answer === "number" && Number.isInteger(answer));
  const correct = complete && sentenceAnswersCorrect(blanks, answers);
  const answeredCount = Math.min(q, total) + (complete ? 1 : 0);
  return {
    picked: null,
    selectedAnswers: answers,
    answered: complete,
    correct,
    answeredCount,
  };
}

export interface SentenceDisplaySegment {
  type: "text" | "blank";
  text?: string;
  index?: number;
  blank?: SentenceBlank;
  selectedEntry?: DictionaryEntry | null;
}

/** Builds the rendered sentence segments for sentence-mode blanks. */
export function buildSentenceSegments(
  sentence: Sentence,
  blanks: SentenceBlank[],
  selectedAnswers: Array<number | null> | null | undefined,
): SentenceDisplaySegment[] {
  const segments = buildSegments(sentence.zhText ?? "", sentence.tokens ?? []);
  return segments.map((segment) => {
    if (segment.type === "token") {
      const blank = blanks.find(
        (item) => item.tokenPosition === segment.token.position,
      );
      if (!blank) return { type: "text", text: segment.surface };
      const selectedId = (selectedAnswers ?? [])[blank.index] ?? null;
      const selectedEntry =
        blank.options.find((option) => option.id === selectedId) ?? null;
      return {
        type: "blank",
        index: blank.index,
        blank,
        selectedEntry,
      };
    }
    return { type: "text", text: segment.text };
  });
}
