import type { Catalog, DictionaryEntry, DictionaryFile, Story } from '../lib/types';

const TRADITIONAL_FORMS: Record<string, string> = {
  学习: '學習',
  老师: '老師',
  谢谢: '謝謝',
  学校: '學校',
  我们: '我們',
  书: '書',
  苹果: '蘋果',
  猫: '貓',
  吃饭: '吃飯',
  喜欢: '喜歡',
  中国: '中國',
  旅游: '旅遊',
  读: '讀',
};

function traditionalFor(simplified: string): string {
  return TRADITIONAL_FORMS[simplified] ?? simplified;
}

export const testDictionary: DictionaryEntry[] = [
  ['你', 'nǐ', ['you'], 1],
  ['好', 'hǎo', ['good; well'], 1],
  ['我', 'wǒ', ['I; me'], 1],
  ['是', 'shì', ['to be'], 1],
  ['的', 'de', ['of; possessive particle'], 1],
  ['学习', 'xuéxí', ['to study; to learn'], 1],
  ['老师', 'lǎoshī', ['teacher'], 1],
  ['谢谢', 'xièxie', ['thank you'], 1],
  ['今天', 'jīntiān', ['today'], 1],
  ['学校', 'xuéxiào', ['school'], 1],
  ['朋友', 'péngyou', ['friend'], 1],
  ['我们', 'wǒmen', ['we; us'], 1],
  ['书', 'shū', ['book'], 1],
  ['苹果', 'píngguǒ', ['apple'], 1],
  ['猫', 'māo', ['cat'], 1],
  ['狗', 'gǒu', ['dog'], 1],
  ['去', 'qù', ['to go'], 1],
  ['吃饭', 'chīfàn', ['to eat a meal'], 1],
  ['喜欢', 'xǐhuan', ['to like'], 1],
  ['中国', 'zhōngguó', ['China'], 2],
  ['北京', 'běijīng', ['Beijing'], 2],
  ['旅游', 'lǚyóu', ['to travel'], 2],
  ['故事', 'gùshi', ['story'], 2],
  ['读', 'dú', ['to read'], 2],
].map(([simplified, pinyin, definitions, hskLevel], i) => ({
  id: i + 1,
  simplified: simplified as string,
  traditional: traditionalFor(simplified as string),
  pinyin: pinyin as string,
  definitions: definitions as string[],
  hskLevel: hskLevel as number,
  pos: null,
  frequencyRank: i + 1,
  audioKey: `seed/audio/words/test-${i + 1}.mp3`,
}));

const entryId = (simplified: string) => testDictionary.find((e) => e.simplified === simplified)!.id;

interface SentenceSpec {
  zh: string;
  pinyin: string;
  en: string;
  words: [surface: string, pinyin: string, simplified: string][];
}

function makeSentence(id: number, position: number, spec: SentenceSpec, baseMs: number) {
  let charPos = 0;
  const chars = Array.from(spec.zh);
  // Build tokens by locating each word surface in order.
  const tokens = spec.words.map(([surface, pinyin, simplified], idx) => {
    const startIdx = spec.zh.indexOf(surface, charPos);
    const charStart = startIdx >= 0 ? Array.from(spec.zh.slice(0, startIdx)).length : charPos;
    const charEnd = charStart + Array.from(surface).length;
    charPos = startIdx >= 0 ? startIdx + surface.length : charPos + surface.length;
    return {
      position: idx,
      surface,
      pinyin,
      hskLevel: testDictionary.find((e) => e.id === entryId(simplified))?.hskLevel ?? 1,
      charStart,
      charEnd,
      startMs: 50 + idx * 400,
      endMs: 50 + (idx + 1) * 400,
      dictionaryEntryId: entryId(simplified),
    };
  });
  const totalMs = tokens.length * 400 + 300;
  const sentence = {
    id,
    position,
    zhText: spec.zh,
    pinyin: spec.pinyin,
    enText: spec.en,
    speaker: 'narrator',
    audioKey: `seed/audio/test/chapter-1/sentence-${position + 1}.mp3`,
    englishAudioKey: `seed/audio/test/chapter-1/sentence-${position + 1}-en.mp3`,
    audioStartMs: baseMs,
    audioEndMs: baseMs + totalMs,
    tokens,
  };
  return { sentence, nextBase: baseMs + totalMs + 100 };
}

function makeStory(
  id: number,
  slug: string,
  titleZh: string,
  titleEn: string,
  description: string,
  hskLevel: number,
  chaptersSpec: { titleZh: string; titleEn: string; sentences: SentenceSpec[] }[],
  coverUrl: string,
): Story {
  let chapterBase = 0;
  const chapters = chaptersSpec.map((ch, ci) => {
    let base = 0;
    const sentences = ch.sentences.map((s, si) => {
      const { sentence, nextBase } = makeSentence((id * 100 + ci + 1) * 1000 + si + 1, si, s, base);
      base = nextBase;
      return sentence;
    });
    const chapter = {
      id: id * 100 + ci + 1,
      position: ci,
      titleZh: ch.titleZh,
      titleEn: ch.titleEn,
      audioKey: `seed/audio/${slug}/chapter-${ci + 1}.mp3`,
      audioDurationMs: base + 500,
      sentences,
    };
    chapterBase += base;
    return chapter;
  });
  return {
    id,
    slug,
    titleZh,
    titleEn,
    description,
    hskLevel,
    source: 'seed',
    status: 'published',
    publishedAt: '2026-01-01T00:00:00Z',
    cast: null,
    coverKey: `seed/covers/${slug}.svg`,
    coverUrl,
    chapters,
  };
}

export const testStories: Story[] = [
  makeStory(
    1,
    'authored-hsk1-01',
    '我的第一天',
    'My First Day',
    'A simple story about a first day at school.',
    1,
    [
      {
        titleZh: '第一章',
        titleEn: 'Chapter One',
        sentences: [
          { zh: '你好，我是学生。', pinyin: 'nǐ hǎo, wǒ shì xuésheng.', en: 'Hello, I am a student.', words: [['你好', 'nǐ hǎo', '你'], ['我', 'wǒ', '我'], ['是', 'shì', '是']] },
          { zh: '我喜欢学习。', pinyin: 'wǒ xǐhuan xuéxí.', en: 'I like to study.', words: [['我', 'wǒ', '我'], ['喜欢', 'xǐhuan', '喜欢'], ['学习', 'xuéxí', '学习']] },
        ],
      },
      {
        titleZh: '第二章',
        titleEn: 'Chapter Two',
        sentences: [
          { zh: '我们去学校。', pinyin: 'wǒmen qù xuéxiào.', en: 'We go to school.', words: [['我们', 'wǒmen', '我们'], ['去', 'qù', '去'], ['学校', 'xuéxiào', '学校']] },
        ],
      },
    ],
    '/covers/authored-hsk1-01.svg',
  ),
  makeStory(
    2,
    'authored-hsk1-02',
    '我的朋友',
    'My Friend',
    'A short story about a friend and a cat.',
    1,
    [
      {
        titleZh: '第一章',
        titleEn: 'Chapter One',
        sentences: [
          { zh: '我的朋友喜欢猫。', pinyin: 'wǒ de péngyou xǐhuan māo.', en: 'My friend likes cats.', words: [['我', 'wǒ', '我'], ['朋友', 'péngyou', '朋友'], ['喜欢', 'xǐhuan', '喜欢'], ['猫', 'māo', '猫']] },
          { zh: '谢谢老师。', pinyin: 'xièxie lǎoshī.', en: 'Thank you, teacher.', words: [['谢谢', 'xièxie', '谢谢'], ['老师', 'lǎoshī', '老师']] },
        ],
      },
    ],
    '/covers/authored-hsk1-02.svg',
  ),
  makeStory(
    3,
    'authored-hsk2-01',
    '北京故事',
    'A Beijing Story',
    'A level two story about studying in Beijing.',
    2,
    [
      {
        titleZh: '第一章',
        titleEn: 'Chapter One',
        sentences: [
          { zh: '我们在北京学习。', pinyin: 'wǒmen zài běijīng xuéxí.', en: 'We study in Beijing.', words: [['我们', 'wǒmen', '我们'], ['北京', 'běijīng', '北京'], ['学习', 'xuéxí', '学习']] },
          { zh: '我喜欢读故事。', pinyin: 'wǒ xǐhuan dú gùshi.', en: 'I like to read stories.', words: [['我', 'wǒ', '我'], ['喜欢', 'xǐhuan', '喜欢'], ['读', 'dú', '读'], ['故事', 'gùshi', '故事']] },
        ],
      },
    ],
    '/covers/authored-hsk2-01.svg',
  ),
];

export const testCatalog: Catalog = {
  schemaVersion: 1,
  generatedAt: '2026-01-01T00:00:00Z',
  stories: testStories,
};

export const testDictionaryFile: DictionaryFile = {
  schemaVersion: 1,
  entries: testDictionary,
};

export function entry(entryIdOrSimplified: number | string): DictionaryEntry {
  if (typeof entryIdOrSimplified === 'number') {
    return testDictionary.find((e) => e.id === entryIdOrSimplified)!;
  }
  return testDictionary.find((e) => e.simplified === entryIdOrSimplified)!;
}
