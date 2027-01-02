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

// ---------------------------------------------------------------------------
// Russian test fixtures (language-scoped IDs collide with Chinese on purpose).
// ---------------------------------------------------------------------------

function ruEntry(
  id: number,
  simplified: string,
  pinyin: string,
  definitions: string[],
  hskLevel: number,
  audioKey: string | null = null,
): DictionaryEntry {
  return {
    id,
    simplified,
    traditional: null,
    pinyin,
    definitions,
    hskLevel,
    pos: null,
    frequencyRank: id,
    audioKey,
  };
}

export const testRuDictionary: DictionaryEntry[] = [
  ruEntry(1, 'я', 'я́', ['I'], 1, null),
  ruEntry(2, 'мама', 'ма́ма', ['mother', 'mom'], 1, 'ru/seed/audio/words/test-mama.mp3'),
  ruEntry(3, 'дом', 'до́м', ['house', 'home'], 1, null),
  ruEntry(4, 'друг', 'дру́г', ['friend'], 2, 'ru/seed/audio/words/test-drug.mp3'),
  ruEntry(5, 'по-русски', 'по-ру́сски', ['in Russian'], 2, null),
  ruEntry(6, 'история', 'исто́рия', ['story'], 3, null),
  ruEntry(7, 'путешествие', 'путеше́ствие', ['journey'], 4, null),
  ruEntry(8, 'вдохновение', 'вдохнове́ние', ['inspiration'], 5, null),
  ruEntry(9, 'уверенность', 'уве́ренность', ['confidence'], 6, null),
];

export const testRuDictionaryFile: DictionaryFile = {
  schemaVersion: 1,
  entries: testRuDictionary,
};

export const testRuForms = {
  schemaVersion: 1,
  language: 'ru',
  forms: {
    'я': 1,
    'меня': 1,
    'мне': 1,
    'мной': 1,
    'мама': 2,
    'мамы': 2,
    'маме': 2,
    'дом': 3,
    'дома': 3,
    'дому': 3,
    'друг': 4,
    'друга': 4,
    'другу': 4,
    'по-русски': 5,
    'история': 6,
    'истории': 6,
    'путешествие': 7,
    'вдохновение': 8,
    'уверенность': 9,
  },
};

interface RuTokenSpec {
  surface: string;
  pinyin: string;
  entryId: number | null;
  charStart: number;
  charEnd: number;
}

interface RuSentenceSpec {
  zh: string;
  pinyin: string;
  en: string;
  tokens: RuTokenSpec[];
  audio?: boolean;
}

function ruSentence(
  id: number,
  position: number,
  spec: RuSentenceSpec,
  slug: string,
  audio: boolean,
): Sentence {
  const prefix = audio ? `ru/seed/audio/${slug}/chapter-1/` : '';
  return {
    id,
    position,
    zhText: spec.zh,
    pinyin: spec.pinyin,
    enText: spec.en,
    speaker: 'narrator',
    audioKey: audio ? `${prefix}sentence-${position + 1}.mp3` : null,
    englishAudioKey: audio ? `${prefix}sentence-${position + 1}-en.mp3` : null,
    audioStartMs: audio ? 50 + position * 1200 : 0,
    audioEndMs: audio ? 900 + position * 1200 : 0,
    tokens: spec.tokens.map((token, idx) => ({
      position: idx,
      surface: token.surface,
      pinyin: token.pinyin,
      hskLevel:
        token.entryId != null
          ? testRuDictionary.find((entry) => entry.id === token.entryId)?.hskLevel ?? null
          : null,
      charStart: token.charStart,
      charEnd: token.charEnd,
      startMs: audio ? 50 + position * 1200 + idx * 300 : 0,
      endMs: audio ? 350 + position * 1200 + idx * 300 : 0,
      dictionaryEntryId: token.entryId,
    })),
  };
}

function makeRuStory(
  id: number,
  slug: string,
  titleZh: string,
  titleEn: string,
  hskLevel: number,
  opts: { audio?: boolean; cover?: boolean; duplicateTitle?: boolean } = {},
): Story {
  const withAudio = opts.audio === true;
  const withCover = opts.cover === true;
  const sentenceSpecs: RuSentenceSpec[] = [
    {
      zh: 'Это мой дом.',
      pinyin: 'Э́то мой дом.',
      en: 'This is my house.',
      tokens: [
        { surface: 'Это', pinyin: 'э́тот', entryId: 3, charStart: 0, charEnd: 3 },
        { surface: 'мой', pinyin: 'мо́й', entryId: null, charStart: 4, charEnd: 7 },
        { surface: 'дом', pinyin: 'до́м', entryId: 3, charStart: 8, charEnd: 11 },
      ],
    },
    {
      zh: 'Привет, мама!',
      pinyin: 'Приве́т, ма́ма!',
      en: 'Hello, mom!',
      tokens: [
        { surface: 'Привет', pinyin: 'приве́т', entryId: null, charStart: 0, charEnd: 6 },
        { surface: 'мама', pinyin: 'ма́ма', entryId: 2, charStart: 8, charEnd: 12 },
      ],
    },
  ];
  const chapterId = id * 100 + 1;
  return {
    id,
    slug,
    titleZh,
    titleEn,
    description: `${titleEn} — a Russian graded story.`,
    hskLevel,
    source: 'seed',
    status: 'published',
    publishedAt: '2026-01-01T00:00:00Z',
    cast: null,
    coverKey: withCover ? `ru/seed/covers/${slug}.svg` : null,
    coverUrl: withCover ? `/covers/ru/${slug}.svg` : null,
    language: 'ru',
    chapters: [
      {
        id: chapterId,
        position: 0,
        titleZh: 'Часть 1',
        titleEn: 'Chapter 1',
        audioKey: withAudio ? `ru/seed/audio/${slug}/chapter-1.mp3` : null,
        audioDurationMs: withAudio ? 4000 : null,
        sentences: sentenceSpecs.map((spec, index) =>
          ruSentence(chapterId * 1000 + index + 1, index, spec, slug, withAudio),
        ),
      },
    ],
  };
}

export const testRuStories: Story[] = [
  // Coverless, text-only story (null cover/audio/timings).
  makeRuStory(1, 'ru1-1', 'Мой день', 'My Day', 1),
  // Duplicate title at the same level, with cover + audio.
  makeRuStory(2, 'ru1-2', 'Мой день', 'My Day Again', 1, { audio: true, cover: true }),
  makeRuStory(3, 'ru2-1', 'Новый друг', 'A New Friend', 2, { audio: true, cover: true }),
  makeRuStory(4, 'ru3-1', 'История', 'A Story', 3, { audio: true, cover: true }),
  makeRuStory(5, 'ru4-1', 'Путешествие', 'A Journey', 4, { audio: true, cover: true }),
  makeRuStory(6, 'ru5-1', 'Вдохновение', 'Inspiration', 5, { audio: true, cover: true }),
  makeRuStory(7, 'ru6-1', 'Уверенность', 'Confidence', 6, { audio: true, cover: true }),
];

export const testRuCatalog: Catalog = {
  schemaVersion: 1,
  language: 'ru',
  generatedAt: '2026-01-01T00:00:00Z',
  stories: testRuStories,
};

export const testRuCommunityStories = [
  {
    story: { ...testRuStories[2], id: 9101, source: 'custom' },
    author_username: 'ru_author',
    word_list: ['мама', 'дом'],
    upvotes_count: 2,
    upvoted: false,
    created_at: '2026-01-04T10:00:00Z',
  },
];

// ---------------------------------------------------------------------------
// Spanish test fixtures (language-scoped IDs collide with Chinese/Russian on
// purpose; stress-marked readings live in the legacy `pinyin` field).
// ---------------------------------------------------------------------------

function esEntry(
  id: number,
  simplified: string,
  pinyin: string,
  definitions: string[],
  hskLevel: number,
  pos: string | null = null,
  audioKey: string | null = null,
): DictionaryEntry {
  return {
    id,
    simplified,
    traditional: null,
    pinyin,
    definitions,
    hskLevel,
    pos,
    frequencyRank: id,
    audioKey,
  };
}

export const testEsDictionary: DictionaryEntry[] = [
  esEntry(1, 'hola', 'hóla', ['hello', 'hi'], 1, 'interjection', 'es/seed/audio/words/test-hola.mp3'),
  esEntry(2, 'ser', 'ser', ['to be (essential characteristic)'], 1, 'verb', 'es/seed/audio/words/test-ser.mp3'),
  esEntry(3, 'casa', 'cása', ['house', 'home'], 1, 'noun', 'es/seed/audio/words/test-casa.mp3'),
  esEntry(4, 'niño', 'níño', ['child', 'boy'], 1, 'noun', null),
  esEntry(5, 'escuela', 'escuéla', ['school'], 1, 'noun', 'es/seed/audio/words/test-escuela.mp3'),
  esEntry(6, 'viaje', 'viáje', ['trip', 'journey'], 2, 'noun', null),
  esEntry(7, 'historia', 'história', ['history', 'story'], 2, 'noun', 'es/seed/audio/words/test-historia.mp3'),
  esEntry(8, 'decisión', 'decisión', ['decision'], 3, 'noun', null),
  esEntry(9, 'biblioteca', 'bibliotéca', ['library'], 4, 'noun', null),
  esEntry(10, 'atención', 'atención', ['attention'], 5, 'noun', null),
  esEntry(11, 'faro', 'fáro', ['lighthouse'], 6, 'noun', null),
];

export const testEsDictionaryFile: DictionaryFile = {
  schemaVersion: 1,
  language: 'es',
  entries: testEsDictionary,
};

export const testEsForms = {
  schemaVersion: 1,
  language: 'es',
  forms: {
    'hola': 1,
    'ser': 2,
    'soy': 2,
    'eres': 2,
    'es': 2,
    'somos': 2,
    'sois': 2,
    'son': 2,
    'era': 2,
    'fui': 2,
    'sido': 2,
    'sé': 2,
    'casa': 3,
    'casas': 3,
    'niño': 4,
    'niña': 4,
    'niños': 4,
    'niñas': 4,
    'escuela': 5,
    'escuelas': 5,
    'viaje': 6,
    'viajes': 6,
    'historia': 7,
    'historias': 7,
    'decisión': 8,
    'decisiones': 8,
    'biblioteca': 9,
    'bibliotecas': 9,
    'atención': 10,
    'atenciones': 10,
    'faro': 11,
    'faros': 11,
  },
};

interface EsTokenSpec {
  surface: string;
  pinyin: string;
  entryId: number | null;
}

interface EsSentenceSpec {
  zh: string;
  pinyin: string;
  en: string;
  speaker?: string;
  tokens: EsTokenSpec[];
}

function esSentence(
  id: number,
  position: number,
  spec: EsSentenceSpec,
  slug: string,
): Sentence {
  let cursor = 0;
  const tokens = spec.tokens.map((token, idx) => {
    const found = spec.zh.indexOf(token.surface, cursor);
    const charStart = found >= 0 ? found : cursor;
    const charEnd = charStart + token.surface.length;
    cursor = charEnd;
    const entry =
      token.entryId != null
        ? testEsDictionary.find((item) => item.id === token.entryId) ?? null
        : null;
    return {
      position: idx,
      surface: token.surface,
      pinyin: token.pinyin,
      hskLevel: entry?.hskLevel ?? null,
      charStart,
      charEnd,
      startMs: 100 + position * 1200 + idx * 300,
      endMs: 100 + position * 1200 + idx * 300 + 280,
      dictionaryEntryId: token.entryId,
    };
  });
  return {
    id,
    position,
    zhText: spec.zh,
    pinyin: spec.pinyin,
    enText: spec.en,
    speaker: spec.speaker ?? 'narrator',
    audioKey: `es/seed/audio/${slug}/chapter-1/sentence-${position + 1}.mp3`,
    englishAudioKey: `es/seed/audio/${slug}/chapter-1/sentence-${position + 1}-en.mp3`,
    audioStartMs: position * 1200,
    audioEndMs: position * 1200 + 900,
    tokens,
  };
}

interface EsStorySpec {
  id: number;
  slug: string;
  titleZh: string;
  titleEn: string;
  description: string;
  hskLevel: number;
  cast: NonNullable<Story['cast']>;
  chapterTitleZh: string;
  chapterTitleEn: string;
  sentences: EsSentenceSpec[];
}

function makeEsStory(spec: EsStorySpec): Story {
  const chapterId = spec.id * 100 + 1;
  return {
    id: spec.id,
    slug: spec.slug,
    titleZh: spec.titleZh,
    titleEn: spec.titleEn,
    description: spec.description,
    hskLevel: spec.hskLevel,
    source: 'seed',
    status: 'published',
    publishedAt: '2026-01-15T12:00:00Z',
    cast: spec.cast,
    coverKey: `es/seed/covers/${spec.slug}.svg`,
    coverUrl: `/covers/es/${spec.slug}.svg`,
    language: 'es',
    chapters: [
      {
        id: chapterId,
        position: 0,
        titleZh: spec.chapterTitleZh,
        titleEn: spec.chapterTitleEn,
        audioKey: `es/seed/audio/${spec.slug}/chapter-1.mp3`,
        audioDurationMs: 6000 + spec.sentences.length * 1200,
        sentences: spec.sentences.map((sentence, index) =>
          esSentence(chapterId * 1000 + index + 1, index, sentence, spec.slug),
        ),
      },
    ],
  };
}

export const testEsStories: Story[] = [
  makeEsStory({
    id: 1,
    slug: 'es1-1',
    titleZh: 'Mi familia',
    titleEn: 'My Family',
    description: 'A simple story about a family and their home.',
    hskLevel: 1,
    cast: {
      characters: ['madre', 'hija'],
      genders: { narrator: 'female', madre: 'female', hija: 'female' },
      voices: {
        narrator: 'es-ES-ElviraNeural',
        madre: 'es-ES-XimenaNeural',
        hija: 'es-ES-XimenaNeural',
      },
    },
    chapterTitleZh: 'La mañana',
    chapterTitleEn: 'Morning',
    sentences: [
      {
        zh: 'Hola, soy una niña.',
        pinyin: 'Hóla, soy úna níña.',
        en: 'Hello, I am a girl.',
        speaker: 'narrator',
        tokens: [
          { surface: 'Hola', pinyin: 'Hóla', entryId: 1 },
          { surface: 'soy', pinyin: 'soy', entryId: 2 },
          { surface: 'una', pinyin: 'úna', entryId: null },
          { surface: 'niña', pinyin: 'níña', entryId: 4 },
        ],
      },
      {
        zh: 'Vivo en una casa.',
        pinyin: 'Vívo en úna cása.',
        en: 'I live in a house.',
        speaker: 'narrator',
        tokens: [
          { surface: 'Vivo', pinyin: 'Vívo', entryId: null },
          { surface: 'en', pinyin: 'en', entryId: null },
          { surface: 'una', pinyin: 'úna', entryId: null },
          { surface: 'casa', pinyin: 'cása', entryId: 3 },
        ],
      },
    ],
  }),
  makeEsStory({
    id: 2,
    slug: 'es1-2',
    titleZh: 'Un día en la escuela',
    titleEn: 'A Day at School',
    description: 'A teacher and a student share a simple day at school.',
    hskLevel: 1,
    cast: {
      characters: ['profesor', 'estudiante'],
      genders: { narrator: 'female', profesor: 'male', estudiante: 'female' },
      voices: {
        narrator: 'es-ES-ElviraNeural',
        profesor: 'es-ES-AlvaroNeural',
        estudiante: 'es-ES-XimenaNeural',
      },
    },
    chapterTitleZh: 'En la clase',
    chapterTitleEn: 'In Class',
    sentences: [
      {
        zh: 'Hola, soy una estudiante.',
        pinyin: 'Hóla, soy úna estudiánte.',
        en: 'Hello, I am a student.',
        speaker: 'estudiante',
        tokens: [
          { surface: 'Hola', pinyin: 'Hóla', entryId: 1 },
          { surface: 'soy', pinyin: 'soy', entryId: 2 },
          { surface: 'una', pinyin: 'úna', entryId: null },
          { surface: 'estudiante', pinyin: 'estudiánte', entryId: null },
        ],
      },
      {
        zh: 'Hola, soy el profesor.',
        pinyin: 'Hóla, soy el profesór.',
        en: 'Hello, I am the teacher.',
        speaker: 'profesor',
        tokens: [
          { surface: 'Hola', pinyin: 'Hóla', entryId: 1 },
          { surface: 'soy', pinyin: 'soy', entryId: 2 },
          { surface: 'el', pinyin: 'el', entryId: null },
          { surface: 'profesor', pinyin: 'profesór', entryId: null },
        ],
      },
    ],
  }),
  makeEsStory({
    id: 3,
    slug: 'es2-1',
    titleZh: 'Un viaje a la escuela',
    titleEn: 'A Trip to School',
    description: 'A level two story about a trip and a story at home.',
    hskLevel: 2,
    cast: {
      characters: ['narrator', 'amigo'],
      genders: { narrator: 'female', amigo: 'male' },
      voices: { narrator: 'es-ES-XimenaNeural', amigo: 'es-ES-AlvaroNeural' },
    },
    chapterTitleZh: 'El viaje',
    chapterTitleEn: 'The Trip',
    sentences: [
      {
        zh: 'Un viaje a la escuela nueva.',
        pinyin: 'Un viáje a la escuéla nuéva.',
        en: 'A trip to the new school.',
        speaker: 'narrator',
        tokens: [
          { surface: 'Un', pinyin: 'Un', entryId: null },
          { surface: 'viaje', pinyin: 'viáje', entryId: 6 },
          { surface: 'a', pinyin: 'a', entryId: null },
          { surface: 'la', pinyin: 'la', entryId: null },
          { surface: 'escuela', pinyin: 'escuéla', entryId: 5 },
          { surface: 'nueva', pinyin: 'nuéva', entryId: null },
        ],
      },
      {
        zh: 'La historia de la casa.',
        pinyin: 'La história de la cása.',
        en: 'The story of the house.',
        speaker: 'amigo',
        tokens: [
          { surface: 'La', pinyin: 'La', entryId: null },
          { surface: 'historia', pinyin: 'história', entryId: 7 },
          { surface: 'de', pinyin: 'de', entryId: null },
          { surface: 'la', pinyin: 'la', entryId: null },
          { surface: 'casa', pinyin: 'cása', entryId: 3 },
        ],
      },
    ],
  }),
];

export const testEsCatalog: Catalog = {
  schemaVersion: 1,
  language: 'es',
  generatedAt: '2026-01-15T12:00:00Z',
  stories: testEsStories,
};

export const testEsCommunityStories = [
  {
    story: { ...testEsStories[2], id: 9201, source: 'custom' },
    author_username: 'es_author',
    word_list: ['hola', 'casa'],
    upvotes_count: 3,
    upvoted: false,
    created_at: '2026-01-05T10:00:00Z',
  },
];

// ---------------------------------------------------------------------------
// French test fixtures (language-scoped IDs collide with Chinese/Russian/
// Spanish on purpose; French has no separate reading aid, so `pinyin` holds
// the plain surface/reading field used by tokens/dictionary entries).
// ---------------------------------------------------------------------------

function frEntry(
  id: number,
  simplified: string,
  definitions: string[],
  hskLevel: number,
  pos: string | null = null,
  audioKey: string | null = null,
): DictionaryEntry {
  return {
    id,
    simplified,
    traditional: null,
    pinyin: simplified,
    definitions,
    hskLevel,
    pos,
    frequencyRank: id,
    audioKey,
  };
}

export const testFrDictionary: DictionaryEntry[] = [
  frEntry(1, 'bonjour', ['hello', 'good morning'], 1, 'interjection', 'fr/seed/audio/words/test-bonjour.mp3'),
  frEntry(2, 'être', ['to be'], 1, 'verb', 'fr/seed/audio/words/test-etre.mp3'),
  frEntry(3, 'maison', ['house', 'home'], 1, 'noun', 'fr/seed/audio/words/test-maison.mp3'),
  frEntry(4, 'école', ['school'], 1, 'noun', 'fr/seed/audio/words/test-ecole.mp3'),
  frEntry(5, 'enfant', ['child'], 1, 'noun', null),
  frEntry(6, 'voyage', ['trip', 'journey'], 2, 'noun', null),
  frEntry(7, 'histoire', ['story', 'history'], 2, 'noun', 'fr/seed/audio/words/test-histoire.mp3'),
  frEntry(8, 'décision', ['decision'], 3, 'noun', null),
  frEntry(9, 'bibliothèque', ['library'], 4, 'noun', null),
  frEntry(10, 'attention', ['attention'], 5, 'noun', null),
  frEntry(11, 'phare', ['lighthouse'], 6, 'noun', null),
  frEntry(12, 'habiter', ['to live', 'to dwell'], 1, 'verb', 'fr/seed/audio/words/test-habiter.mp3'),
];

export const testFrDictionaryFile: DictionaryFile = {
  schemaVersion: 1,
  language: 'fr',
  entries: testFrDictionary,
};

export const testFrForms = {
  schemaVersion: 1,
  language: 'fr',
  forms: {
    bonjour: 1,
    être: 2,
    suis: 2,
    es: 2,
    est: 2,
    sommes: 2,
    êtes: 2,
    sont: 2,
    étais: 2,
    fus: 2,
    maison: 3,
    maisons: 3,
    école: 4,
    écoles: 4,
    enfant: 5,
    enfants: 5,
    voyage: 6,
    voyages: 6,
    histoire: 7,
    histoires: 7,
    décision: 8,
    décisions: 8,
    bibliothèque: 9,
    bibliothèques: 9,
    attention: 10,
    attentions: 10,
    phare: 11,
    phares: 11,
    habiter: 12,
    habite: 12,
    habites: 12,
    habitons: 12,
    habitez: 12,
    habitent: 12,
  },
};

interface FrTokenSpec {
  surface: string;
  entryId: number | null;
}

interface FrSentenceSpec {
  zh: string;
  pinyin: string;
  en: string;
  speaker?: string;
  tokens: FrTokenSpec[];
}

function frSentence(
  id: number,
  position: number,
  spec: FrSentenceSpec,
  slug: string,
): Sentence {
  let cursor = 0;
  const tokens = spec.tokens.map((token, idx) => {
    const found = spec.zh.indexOf(token.surface, cursor);
    const charStart = found >= 0 ? found : cursor;
    const charEnd = charStart + token.surface.length;
    cursor = charEnd;
    const entry =
      token.entryId != null
        ? testFrDictionary.find((item) => item.id === token.entryId) ?? null
        : null;
    return {
      position: idx,
      surface: token.surface,
      pinyin: token.surface,
      hskLevel: entry?.hskLevel ?? null,
      charStart,
      charEnd,
      startMs: 100 + position * 1200 + idx * 300,
      endMs: 100 + position * 1200 + idx * 300 + 280,
      dictionaryEntryId: token.entryId,
    };
  });
  return {
    id,
    position,
    zhText: spec.zh,
    pinyin: spec.pinyin,
    enText: spec.en,
    speaker: spec.speaker ?? 'narrator',
    audioKey: `fr/seed/audio/${slug}/chapter-1/sentence-${position + 1}.mp3`,
    englishAudioKey: `fr/seed/audio/${slug}/chapter-1/sentence-${position + 1}-en.mp3`,
    audioStartMs: position * 1200,
    audioEndMs: position * 1200 + 900,
    tokens,
  };
}

interface FrStorySpec {
  id: number;
  slug: string;
  titleZh: string;
  titleEn: string;
  description: string;
  hskLevel: number;
  cast: NonNullable<Story['cast']>;
  chapterTitleZh: string;
  chapterTitleEn: string;
  sentences: FrSentenceSpec[];
}

function makeFrStory(spec: FrStorySpec): Story {
  const chapterId = spec.id * 100 + 1;
  return {
    id: spec.id,
    slug: spec.slug,
    titleZh: spec.titleZh,
    titleEn: spec.titleEn,
    description: spec.description,
    hskLevel: spec.hskLevel,
    source: 'seed',
    status: 'published',
    publishedAt: '2026-01-15T12:00:00Z',
    cast: spec.cast,
    coverKey: `fr/seed/covers/${spec.slug}.svg`,
    coverUrl: `/covers/fr/${spec.slug}.svg`,
    language: 'fr',
    chapters: [
      {
        id: chapterId,
        position: 0,
        titleZh: spec.chapterTitleZh,
        titleEn: spec.chapterTitleEn,
        audioKey: `fr/seed/audio/${spec.slug}/chapter-1.mp3`,
        audioDurationMs: 6000 + spec.sentences.length * 1200,
        sentences: spec.sentences.map((sentence, index) =>
          frSentence(chapterId * 1000 + index + 1, index, sentence, spec.slug),
        ),
      },
    ],
  };
}

export const testFrStories: Story[] = [
  makeFrStory({
    id: 1,
    slug: 'fr1-1',
    titleZh: 'Ma famille',
    titleEn: 'My Family',
    description: 'A simple story about a family and their home.',
    hskLevel: 1,
    cast: {
      characters: [],
      genders: { narrator: 'female' },
      voices: { narrator: 'fr-FR-DeniseNeural' },
    },
    chapterTitleZh: 'Le matin',
    chapterTitleEn: 'Morning',
    sentences: [
      {
        zh: 'Bonjour, je suis une enfant.',
        pinyin: 'Bonjour, je suis une enfant.',
        en: 'Hello, I am a child.',
        tokens: [
          { surface: 'Bonjour', entryId: 1 },
          { surface: 'je', entryId: null },
          { surface: 'suis', entryId: 2 },
          { surface: 'une', entryId: null },
          { surface: 'enfant', entryId: 5 },
        ],
      },
      {
        zh: "J'habite dans une maison.",
        pinyin: "J'habite dans une maison.",
        en: 'I live in a house.',
        tokens: [
          { surface: 'J', entryId: null },
          { surface: 'habite', entryId: 12 },
          { surface: 'dans', entryId: null },
          { surface: 'une', entryId: null },
          { surface: 'maison', entryId: 3 },
        ],
      },
    ],
  }),
  makeFrStory({
    id: 2,
    slug: 'fr1-2',
    titleZh: 'Une journée à l’école',
    titleEn: 'A Day at School',
    description: 'A teacher and a student share a simple day at school.',
    hskLevel: 1,
    cast: {
      characters: ['professeur', 'étudiante'],
      genders: { narrator: 'female', professeur: 'male', étudiante: 'female' },
      voices: {
        narrator: 'fr-FR-DeniseNeural',
        professeur: 'fr-FR-HenriNeural',
        étudiante: 'fr-FR-EloiseNeural',
      },
    },
    chapterTitleZh: 'En classe',
    chapterTitleEn: 'In Class',
    sentences: [
      {
        zh: 'Bonjour, je suis une étudiante.',
        pinyin: 'Bonjour, je suis une étudiante.',
        en: 'Hello, I am a student.',
        speaker: 'étudiante',
        tokens: [
          { surface: 'Bonjour', entryId: 1 },
          { surface: 'je', entryId: null },
          { surface: 'suis', entryId: 2 },
          { surface: 'une', entryId: null },
          { surface: 'étudiante', entryId: null },
        ],
      },
      {
        zh: 'Bonjour, je suis le professeur.',
        pinyin: 'Bonjour, je suis le professeur.',
        en: 'Hello, I am the teacher.',
        speaker: 'professeur',
        tokens: [
          { surface: 'Bonjour', entryId: 1 },
          { surface: 'je', entryId: null },
          { surface: 'suis', entryId: 2 },
          { surface: 'le', entryId: null },
          { surface: 'professeur', entryId: null },
        ],
      },
    ],
  }),
  makeFrStory({
    id: 3,
    slug: 'fr2-1',
    titleZh: 'Un voyage',
    titleEn: 'A Trip',
    description: 'A level two story about a trip and a story at home.',
    hskLevel: 2,
    cast: {
      characters: ['ami'],
      genders: { narrator: 'female', ami: 'male' },
      voices: { narrator: 'fr-FR-EloiseNeural', ami: 'fr-FR-HenriNeural' },
    },
    chapterTitleZh: 'Le voyage',
    chapterTitleEn: 'The Trip',
    sentences: [
      {
        zh: 'Un voyage à la nouvelle école.',
        pinyin: 'Un voyage à la nouvelle école.',
        en: 'A trip to the new school.',
        speaker: 'narrator',
        tokens: [
          { surface: 'Un', entryId: null },
          { surface: 'voyage', entryId: 6 },
          { surface: 'à', entryId: null },
          { surface: 'la', entryId: null },
          { surface: 'nouvelle', entryId: null },
          { surface: 'école', entryId: 4 },
        ],
      },
      {
        zh: 'Une histoire de la maison.',
        pinyin: 'Une histoire de la maison.',
        en: 'A story of the house.',
        speaker: 'ami',
        tokens: [
          { surface: 'Une', entryId: null },
          { surface: 'histoire', entryId: 7 },
          { surface: 'de', entryId: null },
          { surface: 'la', entryId: null },
          { surface: 'maison', entryId: 3 },
        ],
      },
    ],
  }),
];

export const testFrCatalog: Catalog = {
  schemaVersion: 1,
  language: 'fr',
  generatedAt: '2026-01-15T12:00:00Z',
  stories: testFrStories,
};

export const testFrCommunityStories = [
  {
    story: { ...testFrStories[2], id: 9301, source: 'custom' },
    author_username: 'fr_author',
    word_list: ['bonjour', 'maison'],
    upvotes_count: 4,
    upvoted: false,
    created_at: '2026-01-05T10:00:00Z',
  },
];
