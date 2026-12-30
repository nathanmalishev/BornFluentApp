import type { LanguageRulesDoc } from './types';

export const zhRules: LanguageRulesDoc = {
  code: 'zh',
  title: 'Chinese rules',
  subtitle: 'A quick cheat sheet for tones, pronunciation, grammar and the exceptions worth knowing.',
  nativeTagline: '中文规则速查',
  quickFacts: [
    { label: 'Tones', value: '4 + neutral' },
    { label: 'Writing', value: 'Characters · no spaces' },
    { label: 'Grammar', value: 'Word order + particles' },
    { label: 'Best first rule', value: '3rd + 3rd → 2nd + 3rd' },
  ],
  sections: [
    {
      id: 'tones',
      title: 'The four tones',
      shortTitle: 'Tones',
      icon: 'hero-musical-note',
      summary: 'Every syllable has a tone, and changing the tone changes the word.',
      blocks: [
        {
          kind: 'paragraph',
          text: 'Mandarin has **four main tones** plus a **neutral tone**. Tone is part of the word, not just emotion: 妈 mā and 马 mǎ are different words. Tone marks sit on the main vowel of a syllable.',
        },
        {
          kind: 'table',
          columns: ['Tone', 'Mark', 'Shape', 'Example', 'Meaning'],
          rows: [
            ['1st tone', 'ˉ', 'High and level', 'mā 妈', 'mother'],
            ['2nd tone', 'ˊ', 'Rising', 'má 麻', 'hemp / numb'],
            ['3rd tone', 'ˇ', 'Low, dipping', 'mǎ 马', 'horse'],
            ['4th tone', 'ˋ', 'Sharp fall', 'mà 骂', 'scold'],
            ['Neutral', '· (no mark)', 'Short and light', 'ma 吗', 'question particle'],
          ],
        },
        {
          kind: 'callout',
          tone: 'note',
          title: 'A third tone is usually just low',
          text: 'In isolation or at the end of a phrase, a 3rd tone often has a dipping rise (214). In the middle of a sentence it is usually just a low syllable, without the rise. Tone marks still show the dictionary 3rd tone.',
        },
        {
          kind: 'callout',
          tone: 'tip',
          title: 'Tone marks show the dictionary tone',
          text: 'Sandhi changes how tones are **spoken**, not how they are written. Pinyin normally writes 你好 as **nǐ hǎo** and 不是 as **bù shì**, even though they are pronounced **ní hǎo** and **bú shì**.',
        },
      ],
    },
    {
      id: 'tone-sandhi',
      title: 'Third-tone sandhi',
      shortTitle: '3rd-tone sandhi',
      icon: 'hero-arrow-path',
      summary: 'Two 3rd tones in a row: the first one becomes 2nd.',
      blocks: [
        {
          kind: 'patterns',
          items: [
            {
              pattern: '3rd + 3rd → 2nd + 3rd',
              gloss: 'The first 3rd tone turns into a rising 2nd tone. This is the most important tone rule in Mandarin.',
              examples: [
                { native: '你好', reading: 'nǐ hǎo → ní hǎo', meaning: 'hello' },
                { native: '很好', reading: 'hěn hǎo → hén hǎo', meaning: 'very good' },
                { native: '可以', reading: 'kěyǐ → kéyǐ', meaning: 'can / okay' },
                { native: '手表', reading: 'shǒubiǎo → shóubiǎo', meaning: 'wristwatch' },
              ],
            },
          ],
        },
        {
          kind: 'list',
          items: [
            'With **three or more 3rd tones** in a row, apply the rule inside natural phrase groups. The exact pattern depends on grouping (for example, 我 + 很好), and two adjacent full dipping 3rd tones never surface in normal speech.',
            'The rule applies **across word boundaries** too: 我很好 wǒ hěn hǎo is not just a single-word rule.',
            'Sandhi is normally **not written** in pinyin. Read `nǐ hǎo` aloud as `ní hǎo`; keep the written `nǐ hǎo` in a dictionary or exam answer.',
          ],
        },
        {
          kind: 'callout',
          tone: 'warn',
          title: 'Do not over-apply it',
          text: 'Only a 3rd tone directly before another 3rd tone changes. A 3rd tone before a 1st, 2nd, 4th or neutral tone stays a low 3rd (for example 好书 hǎo shū and 好大 hǎo dà).',
        },
      ],
    },
    {
      id: 'bu-yi',
      title: '不 and 一: two tone-changing words',
      shortTitle: '不 & 一',
      icon: 'hero-bolt',
      summary: 'Two of the most common syllables change tone depending on what follows.',
      blocks: [
        {
          kind: 'patterns',
          items: [
            {
              pattern: 'bù + 4th tone → bú + 4th',
              gloss: 'Before a 4th tone, 不 is pronounced with a rising 2nd tone. Otherwise it stays bù (4th).',
              examples: [
                { native: '不是', reading: 'bù shì → bú shì', meaning: 'is not' },
                { native: '不要', reading: 'bù yào → bú yào', meaning: 'do not want / don\'t' },
                { native: '不去', reading: 'bù qù → bú qù', meaning: 'not going' },
                { native: '不客气', reading: 'bù kèqi → bú kèqi', meaning: 'you\'re welcome' },
                { native: '不好', reading: 'bù hǎo', meaning: 'not good (3rd tone: stays bù)' },
                { native: '不知道', reading: 'bù zhīdào', meaning: 'don\'t know (1st tone: stays bù)' },
              ],
            },
            {
              pattern: 'yī + 4th tone → yí + 4th',
              gloss: 'Before a 4th tone, 一 is pronounced yí (2nd tone).',
              examples: [
                { native: '一个', reading: 'yī ge → yí ge', meaning: 'one (measure word)' },
                { native: '一样', reading: 'yīyàng → yíyàng', meaning: 'the same' },
                { native: '一次', reading: 'yī cì → yí cì', meaning: 'once' },
                { native: '一半', reading: 'yībàn → yíbàn', meaning: 'half' },
              ],
            },
            {
              pattern: 'yī + 1st / 2nd / 3rd → yì',
              gloss: 'Before any other tone, 一 is pronounced yì (4th tone).',
              examples: [
                { native: '一天', reading: 'yī tiān → yì tiān', meaning: 'one day' },
                { native: '一年', reading: 'yī nián → yì nián', meaning: 'one year' },
                { native: '一起', reading: 'yīqǐ → yìqǐ', meaning: 'together' },
                { native: '一点', reading: 'yīdiǎn → yìdiǎn', meaning: 'a little' },
              ],
            },
          ],
        },
        {
          kind: 'table',
          columns: ['一 stays yī when…', 'Examples'],
          rows: [
            ['Counting or ordinal numbers', '一、二、三 (yī, èr, sān) · 第一 dì-yī (first) · 十一月 shíyī yuè (November)'],
            ['At the end of a number or word', '十一 shíyī (eleven) · 星期一 xīngqīyī (Monday) · 统一 tǒngyī (unify)'],
            ['In dates and years read digit by digit', '一月 yīyuè (January) · 一号 yī hào (the 1st) · 二〇二一年 èr líng èr yī nián (2021)'],
          ],
          note: '一百 yìbǎi, 一千 yìqiān and 一万 yíwàn do change in normal speech. 一 stays yī when counting slowly, after 第, at the end of a number, and in dates/years read digit by digit.',
        },
        {
          kind: 'callout',
          tone: 'tip',
          title: 'The neutral 不 in A-not-A questions',
          text: 'In 好不好 (hǎo bu hǎo), 是不是 (shì bu shì) and 去不去 (qù bu qù), the middle 不 is **neutral tone**, not bù or bú. The same happens to the 一 in reduplicated verbs: 看一看 kàn yi kàn, 走一走 zǒu yi zǒu.',
        },
        {
          kind: 'callout',
          tone: 'warn',
          title: 'Neutral syllables after yī',
          text: 'When 一 is followed by a neutral-tone syllable, its tone follows the **original** tone of that syllable: 一个 yí ge (个 was originally 4th). In reduplicated verbs 一 is simply neutral and unmarked: 看一看 kàn yi kàn.',
        },
      ],
    },
    {
      id: 'neutral-tone',
      title: 'Neutral tone (轻声)',
      shortTitle: 'Neutral tone',
      icon: 'hero-speaker-wave',
      summary: 'Some syllables lose their tone and become short and light.',
      blocks: [
        {
          kind: 'paragraph',
          text: 'The neutral tone is not a fifth fixed pitch. It is a **weak, short syllable** whose pitch is relative to the tone before it. It has no tone mark in pinyin.',
        },
        {
          kind: 'list',
          items: [
            '**Particles and suffixes:** 的 de, 了 le, 吗 ma, 呢 ne, 吧 ba, 着 zhe, 过 guo; 桌子 zhuōzi, 石头 shítou, 我们 wǒmen.',
            '**Reduplicated family words:** 妈妈 māma, 爸爸 bàba, 哥哥 gēge, 姐姐 jiějie, 弟弟 dìdi.',
            '**Very common everyday words:** 朋友 péngyou, 学生 xuésheng, 先生 xiānsheng, 东西 dōngxi, 衣服 yīfu, 豆腐 dòufu, 喜欢 xǐhuan, 明白 míngbai, 知道 zhīdao, 客气 kèqi, 便宜 piányi.',
            '**Second syllable of many compounds:** 一个 yí ge, 那个 nàge, 谢谢 xièxie, 不客气 bú kèqi.',
          ],
        },
        {
          kind: 'examples',
          items: [
            { native: '妈妈', reading: 'māma', meaning: 'mother', note: 'second syllable is light, not mā' },
            { native: '朋友', reading: 'péngyou', meaning: 'friend' },
            { native: '桌子', reading: 'zhuōzi', meaning: 'table' },
            { native: '你知道吗？', reading: 'nǐ zhīdao ma?', meaning: 'Do you know?' },
            { native: '谢谢！', reading: 'xièxie!', meaning: 'Thank you!' },
            { native: '一个', reading: 'yí ge', meaning: 'one' },
          ],
        },
        {
          kind: 'callout',
          tone: 'note',
          title: 'Pitch depends on the previous tone',
          text: 'After a 1st tone, a neutral tone sits fairly low; after a 4th tone, it is low and short. Don\'t give it a full tone contour — that can sound like a different word.',
        },
      ],
    },
    {
      id: 'pinyin',
      title: 'Pinyin & pronunciation',
      shortTitle: 'Pinyin',
      icon: 'hero-language',
      summary: 'How tones are marked, how ü is written, and which letters are not pronounced the English way.',
      blocks: [
        {
          kind: 'patterns',
          items: [
            {
              pattern: 'a → o/e → last vowel',
              gloss: 'Where to put the tone mark: if there is an a, mark the a; otherwise mark o or e; otherwise mark the last vowel. In iu/ui, mark the second vowel.',
              examples: [
                { native: '好', reading: 'hǎo', note: 'on a' },
                { native: '国', reading: 'guó', note: 'on o' },
                { native: '谢', reading: 'xiè', note: 'on e' },
                { native: '水', reading: 'shuǐ', note: 'ui → mark i' },
                { native: '六', reading: 'liù', note: 'iu → mark u' },
                { native: '有', reading: 'yǒu', note: 'on o' },
              ],
            },
          ],
        },
        {
          kind: 'table',
          columns: ['Spelling', 'Pronounced', 'Examples'],
          rows: [
            ['ü after j, q, x, y', 'still ü — the two dots are omitted', 'jū 居 · qù 去 · xū 需 · yú 鱼'],
            ['ü after n, l', 'ü — two dots are written', 'nǚ 女 · lǜ 绿 · lüè 略'],
            ['i after z, c, s, zh, ch, sh, r', 'a syllabic “buzzing” consonant, not “ee”', 'zi 字 · ci 词 · si 四 · zhi 知 · chi 吃 · shi 是 · ri 日'],
            ['y and w', 'spelling gateways when there is no initial consonant', 'yi 一 · wu 五 · yu 鱼 · ye 也 · yue 月 · yuan 元 · wo 我'],
            ['iu / ui / un', 'shortcuts for iou / uei / uen', 'liù 六 · shuǐ 水 · lùn 论'],
            ['bo, po, mo, fo', 'a “w” glide before o', 'bō 波 · pò 破 · mō 摸 · fó 佛'],
            ['-ian, -üan, -ong', '-ian sounds like “yen”; -ong like “oong”', 'tiān 天 · yuán 元 · zhōng 中'],
          ],
        },
        {
          kind: 'table',
          columns: ['Letter', 'Say it like…', 'Watch out'],
          rows: [
            ['z / c / s', 'ts in “cats” (z unaspirated, c aspirated) / s', 'c is a strong puff of air; z has almost none'],
            ['zh / ch / sh / r', 'retroflex sounds with the tongue curled back', 'r is not English “r”; it starts like a voiced sh'],
            ['j / q / x', 'tongue forward: j (unaspirated), q (aspirated), x (sh-like)', 'q is not English “kw”; x is not “ks”'],
            ['h', 'a rougher h from the back of the throat', 'not silent'],
            ['e', 'a back “uh” vowel, lips spread', 'not the “e” in “bed”'],
            ['er', 'a curled “ar” with the tongue tip up', 'not “er” as in “teacher”'],
          ],
        },
        {
          kind: 'list',
          items: [
            '**Apostrophe = syllable boundary:** Xī\'ān 西安 (Xi\'an) vs xiān 先 (first); nǚ\'ér 女儿 (daughter); pí\'ǎo 皮袄 (fur coat); fāng\'àn 方案 (plan).',
            '**Erhua (儿化):** in northern speech 儿 at the end of a word is not a separate syllable: 哪儿 nǎr (where), 一点儿 yìdiǎnr (a little), 玩儿 wánr (play). In 儿子 érzi it **is** a separate syllable.',
            '**No consonant clusters:** each Chinese syllable is (optional initial) + final. But pinyin letters can look like clusters because they are digraphs: zh, ch, sh, ng.',
          ],
        },
        {
          kind: 'callout',
          tone: 'tip',
          title: 'Tone mark or no tone mark?',
          text: 'A mark means a full tone; no mark usually means **neutral tone**. In careful pinyin, neutral tone can be written with no mark (吗 ma) or occasionally with a dot (·ma).',
        },
      ],
    },
    {
      id: 'characters',
      title: 'Characters & writing',
      shortTitle: 'Characters',
      icon: 'hero-book-open',
      summary: 'How characters, words, components and punctuation fit together.',
      blocks: [
        {
          kind: 'paragraph',
          text: 'A Chinese character is a **syllable and a morpheme**, not necessarily a word. Most modern words are two or more characters: 朋友 (friend), 学习 (study), 电脑 (computer), 图书馆 (library). Chinese text has **no spaces between words** — the reader knows where words begin from context.',
        },
        {
          kind: 'examples',
          items: [
            { native: '火车', reading: 'huǒchē', meaning: 'train', note: '火 fire + 车 vehicle' },
            { native: '电话', reading: 'diànhuà', meaning: 'telephone', note: '电 electric + 话 speech' },
            { native: '牛奶', reading: 'niúnǎi', meaning: 'milk', note: '牛 cow + 奶 milk' },
            { native: '电脑', reading: 'diànnǎo', meaning: 'computer', note: '电 electric + 脑 brain' },
          ],
        },
        {
          kind: 'table',
          columns: ['Component', 'Meaning hint', 'Examples'],
          rows: [
            ['氵/ 水', 'water', '河 hé (river) · 海 hǎi (sea) · 汉 hàn (Chinese)'],
            ['讠/ 言', 'speech, words', '说 shuō (speak) · 话 huà (words) · 请 qǐng (please)'],
            ['亻/ 人', 'person', '你 nǐ (you) · 他 tā (he) · 们 men (plural)'],
            ['扌/ 手', 'hand', '打 dǎ (hit) · 找 zhǎo (look for) · 抱 bào (hug)'],
            ['艹', 'grass, plants', '花 huā (flower) · 草 cǎo (grass) · 茶 chá (tea)'],
            ['宀', 'roof, house', '家 jiā (home) · 安 ān (peace) · 字 zì (character)'],
            ['忄/ 心', 'heart, feeling', '快 kuài (fast/happy) · 慢 màn (slow) · 想 xiǎng (think)'],
            ['马 mǎ', 'often a sound hint', '妈 mā (mother) · 吗 ma (question) · 骂 mà (scold)'],
          ],
        },
        {
          kind: 'list',
          items: [
            '**Stroke order basics:** top to bottom (三); left to right (林); horizontal before vertical (十); left-falling before right-falling (人); outside before inside, then close the frame (国); for symmetrical characters, centre before the sides (小).',
            '**Seven basic strokes:** 横 héng (horizontal), 竖 shù (vertical), 撇 piě (left-falling), 点 diǎn (dot), 捺 nà (right-falling), 提 tí (rising), 折 zhé (bend).',
            '**Simplified vs traditional:** the app can display either, but audio and saved words stay the same. Examples: 汉字 / 漢字, 学习 / 學習, 说话 / 說話, 电脑 / 電腦, 图书馆 / 圖書館.',
            '**Punctuation is full-width:** ，(comma), 。(full stop), 、(enumeration comma), ？ ！ ： ； “ ” 《 》(book titles). No space is needed around punctuation.',
          ],
        },
        {
          kind: 'callout',
          tone: 'tip',
          title: 'Learn words, not just characters',
          text: 'A character often has several meanings and readings (多音字). Learning whole words — 东西 dōngxi (thing), 知道 zhīdao (know), 音乐 yīnyuè (music) — is much more reliable than guessing character by character.',
        },
      ],
    },
    {
      id: 'sentence',
      title: 'Building a sentence',
      shortTitle: 'Sentences',
      icon: 'hero-queue-list',
      summary: 'Chinese has no verb conjugation, cases or articles. Word order and particles do the work.',
      blocks: [
        {
          kind: 'paragraph',
          text: 'Nouns do not change for gender, number or case, and verbs do not change for person or tense. Instead, the sentence follows a clear order: **subject → time → place → verb → object**, with time and place usually **before** the verb.',
        },
        {
          kind: 'patterns',
          items: [
            {
              pattern: 'Subject + Time + Place + Verb + Object',
              gloss: 'The core word order. Time and place come before the verb, not at the end like in English.',
              examples: [
                { native: '我明天在家吃早饭。', reading: 'Wǒ míngtiān zài jiā chī zǎofàn.', meaning: 'I\'m eating breakfast at home tomorrow.' },
                { native: '他每天七点起床。', reading: 'Tā měitiān qī diǎn qǐchuáng.', meaning: 'He gets up at seven every day.' },
                { native: '我们昨天去了学校。', reading: 'Wǒmen zuótiān qù le xuéxiào.', meaning: 'We went to school yesterday.' },
              ],
            },
            {
              pattern: 'Modifier + 的 + Noun',
              gloss: 'Descriptions and possessors go before the noun. 的 links them.',
              examples: [
                { native: '我的书', reading: 'wǒ de shū', meaning: 'my book' },
                { native: '红色的车', reading: 'hóngsè de chē', meaning: 'a red car' },
                { native: '很有意思的书', reading: 'hěn yǒu yìsi de shū', meaning: 'a very interesting book' },
              ],
            },
            {
              pattern: 'Subject + 是 + Noun',
              gloss: '是 links two nouns. With adjectives, do not use 是.',
              examples: [
                { native: '我是学生。', reading: 'Wǒ shì xuésheng.', meaning: 'I am a student.' },
                { native: '他是我的朋友。', reading: 'Tā shì wǒ de péngyou.', meaning: 'He is my friend.' },
                { native: '我很好。', reading: 'Wǒ hěn hǎo.', meaning: 'I am fine. (not 我是好)' },
              ],
            },
            {
              pattern: 'Place + 有 + Noun / Noun + 在 + Place',
              gloss: '有 introduces existence (“there is”); 在 states where something is.',
              examples: [
                { native: '桌子上有一本书。', reading: 'Zhuōzi shàng yǒu yì běn shū.', meaning: 'There is a book on the table.' },
                { native: '书在桌子上。', reading: 'Shū zài zhuōzi shàng.', meaning: 'The book is on the table.' },
                { native: '我有两个哥哥。', reading: 'Wǒ yǒu liǎng ge gēge.', meaning: 'I have two older brothers.' },
              ],
            },
            {
              pattern: 'Subject + 在 + Verb',
              gloss: '在 before a verb marks an ongoing action.',
              examples: [
                { native: '我在吃饭。', reading: 'Wǒ zài chī fàn.', meaning: 'I\'m eating.' },
                { native: '他在看书。', reading: 'Tā zài kàn shū.', meaning: 'He is reading.' },
              ],
            },
            {
              pattern: 'Topic + Comment',
              gloss: 'A known object can move to the front as the topic; the comment says something about it.',
              examples: [
                { native: '这本书我看过。', reading: 'Zhè běn shū wǒ kàn guo.', meaning: 'This book — I\'ve read it.' },
                { native: '这件事我不知道。', reading: 'Zhè jiàn shì wǒ bù zhīdao.', meaning: 'That matter — I don\'t know about it.' },
              ],
            },
          ],
        },
        {
          kind: 'callout',
          tone: 'note',
          title: '在 has three jobs',
          text: '**在 + place** = be at / in a place (我在家); **在 + place + verb** = do something at a place (我在家吃饭); **在 + verb** = be doing something (我在吃饭).',
        },
        {
          kind: 'callout',
          tone: 'tip',
          title: 'When can 的 be dropped?',
          text: 'With close relationships, homes and schools, 的 is often left out: 我妈妈 (my mum), 我家 (my home), 我们学校 (our school). Keep 的 in ordinary descriptions: 我的书, 漂亮的衣服, 新买的手机.',
        },
      ],
    },
    {
      id: 'particles',
      title: 'Aspect, particles & complements',
      shortTitle: 'Particles',
      icon: 'hero-sparkles',
      summary: 'Chinese has no tenses. Time words and particles show whether an action is complete, experienced, ongoing or a state.',
      blocks: [
        {
          kind: 'patterns',
          items: [
            {
              pattern: 'Verb + 了',
              gloss: 'Completed action.',
              examples: [
                { native: '我吃了早饭。', reading: 'Wǒ chī le zǎofàn.', meaning: 'I ate/have eaten breakfast.' },
                { native: '他买了一本书。', reading: 'Tā mǎi le yì běn shū.', meaning: 'He bought a book.' },
              ],
            },
            {
              pattern: 'Sentence + 了',
              gloss: 'Change of state or new situation (“now…”, “it has become…”).',
              examples: [
                { native: '下雨了。', reading: 'Xià yǔ le.', meaning: 'It\'s raining now / it has started to rain.' },
                { native: '天冷了。', reading: 'Tiān lěng le.', meaning: 'It has got cold.' },
                { native: '他去北京了。', reading: 'Tā qù Běijīng le.', meaning: 'He has gone to Beijing.' },
              ],
            },
            {
              pattern: '没(有) + Verb',
              gloss: 'Negates a completed action or a past event. Do not add 了 after 没.',
              examples: [
                { native: '我没吃早饭。', reading: 'Wǒ méi chī zǎofàn.', meaning: 'I didn\'t eat breakfast.' },
                { native: '他昨天没来。', reading: 'Tā zuótiān méi lái.', meaning: 'He didn\'t come yesterday.' },
                { native: '我没有时间。', reading: 'Wǒ méiyǒu shíjiān.', meaning: 'I don\'t have time.' },
              ],
            },
            {
              pattern: 'Verb + 过',
              gloss: 'Experience: “have done at least once before”.',
              examples: [
                { native: '我去过中国。', reading: 'Wǒ qù guo Zhōngguó.', meaning: 'I have been to China.' },
                { native: '我没去过北京。', reading: 'Wǒ méi qù guo Běijīng.', meaning: 'I have never been to Beijing.' },
                { native: '你吃过中国菜吗？', reading: 'Nǐ chī guo Zhōngguó cài ma?', meaning: 'Have you ever eaten Chinese food?' },
              ],
            },
            {
              pattern: 'Verb + 着',
              gloss: 'An ongoing state or posture, not an action in progress.',
              examples: [
                { native: '门开着。', reading: 'Mén kāi zhe.', meaning: 'The door is open.' },
                { native: '他站着。', reading: 'Tā zhàn zhe.', meaning: 'He is standing.' },
                { native: '她穿着红衣服。', reading: 'Tā chuān zhe hóng yīfu.', meaning: 'She is wearing red clothes.' },
              ],
            },
            {
              pattern: '在 / 正在 + Verb (+ 呢)',
              gloss: 'Action happening right now.',
              examples: [
                { native: '我正在吃饭呢。', reading: 'Wǒ zhèngzài chī fàn ne.', meaning: 'I\'m eating right now.' },
                { native: '你在做什么呢？', reading: 'Nǐ zài zuò shénme ne?', meaning: 'What are you doing?' },
              ],
            },
            {
              pattern: 'Verb + result complement',
              gloss: 'A second verb/adjective shows the result of the action.',
              examples: [
                { native: '我吃完了。', reading: 'Wǒ chī wán le.', meaning: 'I\'ve finished eating.' },
                { native: '我看见他了。', reading: 'Wǒ kànjiàn tā le.', meaning: 'I saw him.' },
                { native: '你听懂了吗？', reading: 'Nǐ tīngdǒng le ma?', meaning: 'Did you understand (by listening)?' },
                { native: '我找到了。', reading: 'Wǒ zhǎodào le.', meaning: 'I found it.' },
                { native: '我写错了。', reading: 'Wǒ xiě cuò le.', meaning: 'I wrote it wrong.' },
              ],
            },
            {
              pattern: '要 … 了',
              gloss: 'Something is about to happen.',
              examples: [
                { native: '要下雨了。', reading: 'Yào xià yǔ le.', meaning: 'It\'s about to rain.' },
                { native: '我要走了。', reading: 'Wǒ yào zǒu le.', meaning: 'I\'m about to leave.' },
              ],
            },
          ],
        },
        {
          kind: 'table',
          columns: ['Particle', 'Role', 'Example'],
          rows: [
            ['的 de', 'links a modifier/possessor to a noun', '我的书 · 漂亮的衣服'],
            ['地 de', 'turns an adjective into an adverb before a verb', '认真地学习 · 慢慢地走'],
            ['得 de', 'introduces a degree/result complement after a verb or adjective', '跑得很快 · 说得好 · 高兴得跳起来'],
          ],
          note: '得 is also pronounced dé (得到 dédào, obtain) and děi (must: 我得走了 wǒ děi zǒu le).',
        },
        {
          kind: 'patterns',
          items: [
            {
              pattern: '把 + Object + Verb + result/place',
              gloss: 'Disposal construction: what happens to a known object. The object is definite, and the verb needs a complement (not a bare verb).',
              examples: [
                { native: '我把书放在桌子上了。', reading: 'Wǒ bǎ shū fàng zài zhuōzi shàng le.', meaning: 'I put the book on the table.' },
                { native: '他把作业做完了。', reading: 'Tā bǎ zuòyè zuò wán le.', meaning: 'He finished his homework.' },
                { native: '我没把书拿走。', reading: 'Wǒ méi bǎ shū ná zǒu.', meaning: 'I didn\'t take the book away.' },
              ],
            },
            {
              pattern: 'Receiver + 被 + (agent) + Verb + result',
              gloss: 'Passive. Often used when something happens to the receiver, especially something unwanted.',
              examples: [
                { native: '我的手机被偷了。', reading: 'Wǒ de shǒujī bèi tōu le.', meaning: 'My phone was stolen.' },
                { native: '他被老师批评了。', reading: 'Tā bèi lǎoshī pīpíng le.', meaning: 'He was criticized by the teacher.' },
                { native: '门被风吹开了。', reading: 'Mén bèi fēng chuī kāi le.', meaning: 'The door was blown open by the wind.' },
              ],
            },
            {
              pattern: '是 … 的',
              gloss: 'Emphasises time, place, manner or agent of a past event.',
              examples: [
                { native: '我是昨天来的。', reading: 'Wǒ shì zuótiān lái de.', meaning: 'It was yesterday that I came.' },
                { native: '他是坐火车去的。', reading: 'Tā shì zuò huǒchē qù de.', meaning: 'He went by train.' },
              ],
            },
          ],
        },
        {
          kind: 'callout',
          tone: 'exception',
          title: '了 is not simply “past tense”',
          text: 'For habits or general facts, do not use 了: 我每天吃早饭 (I eat breakfast every day). With negation, use 没(有) + verb without 了: 我没吃早饭 (not 我没吃了早饭). 我知道了 means “I see / got it”, a change of state.',
        },
        {
          kind: 'callout',
          tone: 'tip',
          title: '看不懂 vs 没看懂',
          text: 'Potential complement (**看不懂** = cannot understand it even though you try) is different from a past result (**没看懂** = didn\'t understand). The same contrast appears in 听不见 (can\'t hear) vs 没听见 (didn\'t hear), and 找不到 (can\'t find) vs 没找到 (didn\'t find).',
        },
      ],
    },
    {
      id: 'questions',
      title: 'Questions & negation',
      shortTitle: 'Questions',
      icon: 'hero-question-mark-circle',
      summary: 'Yes/no questions, A-not-A, question words that stay in place, and 不 vs 没.',
      blocks: [
        {
          kind: 'patterns',
          items: [
            {
              pattern: 'Statement + 吗？',
              gloss: 'The simplest yes/no question. The word order does not change.',
              examples: [
                { native: '你是学生吗？', reading: 'Nǐ shì xuésheng ma?', meaning: 'Are you a student?' },
                { native: '他会说中文吗？', reading: 'Tā huì shuō Zhōngwén ma?', meaning: 'Can he speak Chinese?' },
                { native: '你吃饭了吗？', reading: 'Nǐ chī fàn le ma?', meaning: 'Have you eaten?' },
              ],
            },
            {
              pattern: 'A + 不/没 + A？',
              gloss: 'A-not-A question. The middle 不/没 is neutral in speech.',
              examples: [
                { native: '好不好？', reading: 'hǎo bu hǎo?', meaning: 'Is it good?' },
                { native: '你是不是老师？', reading: 'nǐ shì bu shì lǎoshī?', meaning: 'Are you a teacher?' },
                { native: '你去不去？', reading: 'nǐ qù bu qù?', meaning: 'Are you going or not?' },
                { native: '你有没有时间？', reading: 'nǐ yǒu méi yǒu shíjiān?', meaning: 'Do you have time?' },
                { native: '你喜不喜欢茶？', reading: 'nǐ xǐ bu xǐhuan chá?', meaning: 'Do you like tea?' },
              ],
            },
            {
              pattern: 'Question word stays in the answer\'s position',
              gloss: 'Do not move question words to the front and do not add 吗 when a question word is already present.',
              examples: [
                { native: '你叫什么名字？', reading: 'Nǐ jiào shénme míngzi?', meaning: 'What is your name? (literally: you called what name)' },
                { native: '你去哪儿？', reading: 'Nǐ qù nǎr?', meaning: 'Where are you going? (go where)' },
                { native: '他是谁？', reading: 'Tā shì shéi?', meaning: 'Who is he?' },
                { native: '你为什么学中文？', reading: 'Nǐ wèishénme xué Zhōngwén?', meaning: 'Why are you learning Chinese?' },
                { native: '这个多少钱？', reading: 'Zhège duōshao qián?', meaning: 'How much is this?' },
              ],
            },
          ],
        },
        {
          kind: 'table',
          columns: ['Question word', 'Asks about', 'Example'],
          rows: [
            ['谁 shéi / shuí', 'who', '他是谁？ · 你找谁？'],
            ['什么 shénme', 'what', '你喜欢什么？'],
            ['哪 nǎ (+ measure word)', 'which', '哪本书？ · 哪个地方？'],
            ['哪儿 / 哪里 nǎr / nǎli', 'where', '你去哪儿？'],
            ['怎么 zěnme', 'how / in what way', '你怎么去学校？'],
            ['为什么 wèishénme', 'why', '你为什么迟到？'],
            ['几 jǐ (+ measure word)', 'how many (small number)', '你有几个孩子？'],
            ['多少 duōshao', 'how much / how many (general)', '这个多少钱？ · 来了多少人？'],
            ['什么时候', 'when', '你什么时候来？'],
            ['多 + adjective', 'how + adjective', '多大？ · 多远？ · 多长时间？'],
          ],
        },
        {
          kind: 'table',
          columns: ['Use', '不 bù', '没(有) méi(yǒu)'],
          rows: [
            ['Present, future, habit, opinion', '我不去。 (I\'m not going.) · 他不喝咖啡。 (He doesn\'t drink coffee.)', '—'],
            ['Completed past / event didn\'t happen', '—', '我昨天没去。 (I didn\'t go yesterday.) · 他没来。 (He didn\'t come.)'],
            ['Possession', '—', '我没有钱。 (I don\'t have money.)'],
            ['Ordinary adjective negation', '今天不冷。 (It\'s not cold today.) · 他不好。', '—'],
            ['Command', '别 / 不要 + verb: 别走！ · 不要说话。', '—'],
            ['“Need not”', '不用 + verb: 不用谢。', '—'],
          ],
        },
        {
          kind: 'table',
          columns: ['Meaning', '不', '没'],
          rows: [
            ['I can\'t see (it is out of sight / impossible)', '看不见', '—'],
            ['I didn\'t see it (past result)', '—', '没看见'],
            ['I can\'t understand (on listening)', '听不懂', '—'],
            ['I didn\'t understand (past result)', '—', '没听懂'],
            ['I can\'t find it', '找不到', '—'],
            ['I didn\'t find it', '—', '没找到'],
          ],
          note: 'In speech, 不 before a 4th tone is pronounced bú: 不在 bú zài, 不去 bú qù.',
        },
        {
          kind: 'callout',
          tone: 'tip',
          title: '还是 vs 或者',
          text: '**还是 háishi** asks a choice in a question: 你喝茶还是喝咖啡？ (Tea or coffee?). **或者 huòzhě** offers a choice in a statement: 我喜欢茶或者咖啡。 (I like tea or coffee.) 还是 can also mean “had better”: 你还是早点睡吧。',
        },
        {
          kind: 'callout',
          tone: 'note',
          title: 'Negative pronouns need 都/也',
          text: 'With a question word + 都/也, nothing is left out: 谁也不知道 (nobody knows), 我什么都没买 (I didn\'t buy anything), 他哪儿都不去 (he isn\'t going anywhere).',
        },
      ],
    },
    {
      id: 'comparison',
      title: 'Comparison & connectors',
      shortTitle: 'Comparison',
      icon: 'hero-scale',
      summary: '比, 一样, 最, 越来越, and the connector pairs that hold sentences together.',
      blocks: [
        {
          kind: 'patterns',
          items: [
            {
              pattern: 'A + 比 + B + Adjective',
              gloss: 'A is more adjective than B. Add degree after the adjective, not 很.',
              examples: [
                { native: '他比我高。', reading: 'Tā bǐ wǒ gāo.', meaning: 'He is taller than me.' },
                { native: '今天比昨天冷一点。', reading: 'Jīntiān bǐ zuótiān lěng yìdiǎn.', meaning: 'Today is a little colder than yesterday.' },
                { native: '这本书比那本有意思得多。', reading: 'Zhè běn shū bǐ nà běn yǒu yìsi de duō.', meaning: 'This book is much more interesting than that one.' },
              ],
            },
            {
              pattern: 'A + 没有 + B + (这么/那么) + Adjective',
              gloss: 'A is not as adjective as B.',
              examples: [
                { native: '我没有他高。', reading: 'Wǒ méiyǒu tā gāo.', meaning: 'I\'m not as tall as him.' },
                { native: '今天没有昨天那么冷。', reading: 'Jīntiān méiyǒu zuótiān nàme lěng.', meaning: 'Today isn\'t as cold as yesterday.' },
              ],
            },
            {
              pattern: 'A + 跟/和 + B + 一样 + Adjective',
              gloss: 'A is the same as B. Negative: 跟/和 … 不一样.',
              examples: [
                { native: '我跟他一样高。', reading: 'Wǒ gēn tā yíyàng gāo.', meaning: 'I\'m as tall as him.' },
                { native: '这个跟那个不一样。', reading: 'Zhège gēn nàge bù yíyàng.', meaning: 'This one is different from that one.' },
              ],
            },
            {
              pattern: '最 + Adjective/Verb',
              gloss: 'The most / -est.',
              examples: [
                { native: '他是我最好的朋友。', reading: 'Tā shì wǒ zuì hǎo de péngyou.', meaning: 'He is my best friend.' },
                { native: '我最喜欢喝茶。', reading: 'Wǒ zuì xǐhuan hē chá.', meaning: 'I like drinking tea the most.' },
              ],
            },
            {
              pattern: '越来越 + Adjective / 越 A 越 B',
              gloss: 'More and more; the more…, the more….',
              examples: [
                { native: '天气越来越冷了。', reading: 'Tiānqì yuèláiyuè lěng le.', meaning: 'The weather is getting colder and colder.' },
                { native: '他越说越快。', reading: 'Tā yuè shuō yuè kuài.', meaning: 'The more he talks, the faster he speaks.' },
                { native: '这本书越看越有意思。', reading: 'Zhè běn shū yuè kàn yuè yǒu yìsi.', meaning: 'The more you read this book, the more interesting it gets.' },
              ],
            },
            {
              pattern: '太 + Adjective + 了 / 不太 + Adjective',
              gloss: 'Too + adjective; not very + adjective.',
              examples: [
                { native: '太贵了！', reading: 'Tài guì le!', meaning: 'That\'s too expensive!' },
                { native: '今天不太冷。', reading: 'Jīntiān bú tài lěng.', meaning: 'It\'s not very cold today.' },
                { native: '今天比较热。', reading: 'Jīntiān bǐjiào rè.', meaning: 'It\'s fairly hot today.' },
              ],
            },
          ],
        },
        {
          kind: 'table',
          columns: ['Connector', 'Meaning', 'Example'],
          rows: [
            ['因为 … 所以 …', 'because … therefore …', '因为下雨，所以我没有出去。'],
            ['虽然 … 但是 …', 'although … but …', '虽然很累，但是很高兴。'],
            ['不但 … 而且 …', 'not only … but also …', '他不但会说中文，而且会说日语。'],
            ['如果 … 就 …', 'if … then …', '如果明天下雨，我们就不去了。'],
            ['只要 … 就 …', 'as long as … then …', '只要你努力，就会成功。'],
            ['只有 … 才 …', 'only if … then …', '只有多练习，才能说好中文。'],
            ['一边 … 一边 …', 'doing two things at once', '他一边听音乐，一边做作业。'],
            ['又 … 又 …', 'both … and …', '这个苹果又大又甜。'],
            ['除了 … 以外，还/都 …', 'besides … also/all …', '除了他以外，大家都来了。'],
          ],
        },
        {
          kind: 'callout',
          tone: 'warn',
          title: 'No 很 after 比',
          text: 'Say 他比我高 (he is taller than me), **not** 他比我很高. To add degree after 比, use 一点 (a little), 得多 (much), 多了 or 更/还 before the adjective.',
        },
      ],
    },
    {
      id: 'measure',
      title: 'Measure words, numbers & time',
      shortTitle: 'Measure words',
      icon: 'hero-calculator',
      summary: 'Number + measure word + noun; 二 vs 两; dates, clock time and money.',
      blocks: [
        {
          kind: 'paragraph',
          text: 'Countable nouns need a **measure word** between a number or demonstrative and the noun: **Num/这/那/哪/每 + measure word + noun**. 个 is the default, but many nouns prefer a specific measure word.',
        },
        {
          kind: 'table',
          columns: ['Measure word', 'Used for', 'Examples'],
          rows: [
            ['个 gè', 'general people/things', '一个人 · 一个苹果 · 一个问题'],
            ['位 wèi', 'polite people', '一位老师 · 两位客人'],
            ['名 míng', 'people (formal/news)', '一名学生 · 三名医生'],
            ['口 kǒu', 'family members', '我家有五口人'],
            ['只 zhī', 'animals; one of a pair', '一只猫 · 一只手 · 一只鞋'],
            ['条 tiáo', 'long/flexible things', '一条鱼 · 一条路 · 一条裤子'],
            ['张 zhāng', 'flat surfaces', '一张纸 · 一张桌子 · 一张照片'],
            ['本 běn', 'books/notebooks', '一本书 · 一本词典'],
            ['件 jiàn', 'clothes; matters', '一件衣服 · 一件事'],
            ['双 shuāng', 'pairs used together', '一双鞋 · 一双筷子'],
            ['对 duì', 'couples / matching pair', '一对夫妻 · 一对耳环'],
            ['杯 / 瓶 / 碗', 'cups / bottles / bowls', '一杯茶 · 一瓶水 · 一碗饭'],
            ['台 tái', 'machines', '一台电脑 · 一台电视'],
            ['辆 liàng', 'vehicles', '一辆车 · 一辆自行车'],
            ['间 jiān', 'rooms', '一间房 · 一间教室'],
            ['家 jiā', 'families; businesses', '一家人 · 一家公司 · 一家餐厅'],
            ['座 zuò', 'mountains/buildings', '一座山 · 一座桥 · 一座城市'],
            ['棵 kē', 'trees', '一棵树'],
            ['朵 duǒ', 'flowers/clouds', '一朵花 · 一朵云'],
            ['把 bǎ', 'chairs/umbrellas/knives/keys', '一把椅子 · 一把伞 · 一把刀 · 一把钥匙'],
            ['封 fēng', 'letters', '一封信'],
            ['首 shǒu', 'songs/poems', '一首歌 · 一首诗'],
            ['次 / 遍 / 趟', 'times / times through / trips', '一次 · 一遍 · 一趟'],
            ['种 zhǒng', 'kinds', '一种水果 · 两种语言'],
          ],
        },
        {
          kind: 'table',
          columns: ['Use 两 liǎng', 'Use 二 èr'],
          rows: [
            ['Before a measure word: 两个人, 两本书, 两天, 两点钟', 'Numbers/ordinals/dates: 十二, 二十, 第二, 二月, 二号'],
            ['Before 百/千/万 in speech: 两百, 两千, 两万', 'In the year, phone and maths: 二〇二五年, 一二三'],
            ['“two” on its own before a noun', 'After 第 (ordinal): 第一, 第二'],
          ],
          note: '两点钟 (2 o’clock) and 二月 (February) are the classic exceptions. 俩 liǎ is colloquial for 两个 and never takes another measure word: 我们俩, not 俩个人.',
        },
        {
          kind: 'callout',
          tone: 'exception',
          title: 'Calendar month vs duration',
          text: 'Calendar months use 月 directly: 三月 (March), 五月 (May). A duration of months needs 个: 三个月 (three months), 两个月 (two months). “Two hours” is normally 两个小时, although 两小时 is also heard.',
        },
        {
          kind: 'patterns',
          items: [
            {
              pattern: '年 → 月 → 日/号 → 星期 → 点/分',
              gloss: 'Chinese dates and times go from big to small.',
              examples: [
                { native: '2025年3月8日', reading: 'èr líng èr wǔ nián sān yuè bā rì', meaning: '8 March 2025' },
                { native: '今天几月几号？', reading: 'Jīntiān jǐ yuè jǐ hào?', meaning: 'What date is it today?' },
                { native: '现在几点？', reading: 'Xiànzài jǐ diǎn?', meaning: 'What time is it now?' },
                { native: '三点半 / 八点一刻 / 差五分八点', reading: 'sān diǎn bàn / bā diǎn yí kè / chà wǔ fēn bā diǎn', meaning: '3:30 / 8:15 / 7:55' },
              ],
            },
            {
              pattern: 'Subject + Time + Verb + Object + Duration',
              gloss: 'Time when goes before the verb; duration goes after the verb.',
              examples: [
                { native: '我明天去北京。', reading: 'Wǒ míngtiān qù Běijīng.', meaning: 'I\'m going to Beijing tomorrow.' },
                { native: '我学了两年中文。', reading: 'Wǒ xué le liǎng nián Zhōngwén.', meaning: 'I studied Chinese for two years.' },
                { native: '我每天学习两个小时。', reading: 'Wǒ měitiān xuéxí liǎng ge xiǎoshí.', meaning: 'I study for two hours every day.' },
              ],
            },
          ],
        },
        {
          kind: 'list',
          items: [
            '**Days:** 星期一/周一 (Monday), 星期二/周二 … 星期六/周六; 星期日/星期天/周日 (Sunday).',
            '**Time words:** 今天, 明天, 昨天, 前天, 后天; 今年, 明年, 去年; 这个月, 上个月, 下个月; 上午, 中午, 下午, 晚上.',
            '**Money:** 块 (yuán, colloquial), 毛 (jiǎo), 分. 三块五 = 3.50 yuan; 两块八 = 2.80 yuan. 多少钱？ = How much?',
            '**Phone numbers:** read digit by digit; 1 is often read yāo to avoid confusion: 110 = yāo yāo líng, 120 = yāo èr líng.',
            '**Age:** 我今年二十岁 (I\'m 20). Do not say 我有二十岁. Use 几岁 for a child and 多大 for an adult.',
            '**半小时 / 一个半小时:** 半个小时 = half an hour; 一个半小时 = an hour and a half; 两个半小时 = two and a half hours.',
          ],
        },
      ],
    },
    {
      id: 'traps',
      title: 'Exceptions & common traps',
      shortTitle: 'Traps',
      icon: 'hero-exclamation-triangle',
      summary: 'The high-value exceptions, multiple readings and English-speaker mistakes that come up most often.',
      blocks: [
        {
          kind: 'callout',
          tone: 'exception',
          title: 'Top grammar traps',
          text: '**No 是 with adjectives:** 我很好, not 我是好. **No 有 with age:** 我二十岁, not 我有二十岁. **No 了 after 没:** 我没吃, not 我没吃了. **No 很 after 比:** 他比我高, not 他比我很高. **Two 3rd tones change the first:** 你好 → ní hǎo.',
        },
        {
          kind: 'table',
          columns: ['Verb', 'Use it for', 'Examples'],
          rows: [
            ['会 huì', 'learned skill; future likelihood', '我会说中文。 · 明天会下雨吗？'],
            ['能 néng', 'ability, possibility, permission', '我能吃三碗饭。 · 明天你能来吗？'],
            ['可以 kěyǐ', 'permission, suggestion, quality', '我可以借你的书吗？ · 这个办法可以。'],
            ['知道 zhīdao', 'know a fact', '我知道他叫什么。'],
            ['认识 rènshi', 'know/recognise a person, word or place', '我认识他。 · 你认识这个字吗？'],
            ['明白 míngbai', 'understand (an idea/explanation)', '我明白了。'],
          ],
        },
        {
          kind: 'table',
          columns: ['Character', 'Readings', 'Examples'],
          rows: [
            ['行', 'xíng / háng', '行走 xíngzǒu (walk) · 银行 yínháng (bank) · 行业 hángyè (industry)'],
            ['长', 'cháng / zhǎng', '很长 hěn cháng (very long) · 长大 zhǎngdà (grow up) · 校长 xiàozhǎng (principal)'],
            ['重', 'zhòng / chóng', '重要 zhòngyào (important) · 很重 hěn zhòng (heavy) · 重复 chóngfù (repeat)'],
            ['乐', 'lè / yuè', '快乐 kuàilè (happy) · 音乐 yīnyuè (music)'],
            ['好', 'hǎo / hào', '很好 hěn hǎo (very good) · 爱好 àihào (hobby)'],
            ['还', 'hái / huán', '还有 háiyǒu (still have) · 还钱 huánqián (return money)'],
            ['得', 'de / dé / děi', '跑得快 pǎo de kuài (run fast) · 得到 dédào (obtain) · 我得走了 wǒ děi zǒu le (I must go)'],
            ['了', 'le / liǎo', '好了 le (done/okay) · 了解 liǎojiě (understand)'],
            ['着', 'zhe / zháo / zhuó', '看着 zhe (looking) · 着急 zháojí (anxious) · 睡着 shuìzháo (fall asleep) · 着重 zhuózhòng (emphasise)'],
            ['觉', 'jué / jiào', '觉得 juéde (feel/think) · 睡觉 shuìjiào (sleep) · 午觉 wǔjiào (nap)'],
            ['发', 'fā / fà', '发现 fāxiàn (discover) · 发生 fāshēng (happen) · 头发 tóufa (hair) · 理发 lǐfà (cut hair)'],
            ['教', 'jiāo / jiào', '教书 jiāoshū (teach) · 教师 jiàoshī (teacher) · 教室 jiàoshì (classroom)'],
            ['空', 'kōng / kòng', '空气 kōngqì (air) · 有空 yǒukòng (have free time)'],
            ['差', 'chà / chā / chāi', '差不多 chàbuduō (almost) · 很差 hěn chà (very bad) · 差别 chābié (difference) · 出差 chūchāi (business trip)'],
          ],
        },
        {
          kind: 'table',
          columns: ['Pair', 'Difference', 'Example'],
          rows: [
            ['去了 vs 去过', '完成 an event vs 经历 an experience', '我昨天去了北京。 (I went yesterday.) · 我去过北京。 (I have been to Beijing.)'],
            ['几 vs 多少', '几 expects a small number and needs a measure word; 多少 is general', '你有几个孩子？ · 这个多少钱？'],
            ['二 vs 两', '两 before measure words; 二 in numbers/ordinals/dates', '两个人 · 第二 · 二月 · 两点钟'],
            ['和 vs 跟', '和 joins nouns; 跟 is common with 一样/不一样', '我和你 · 我跟他一样高'],
            ['还是 vs 或者', '还是 in questions; 或者 in statements', '你喝茶还是咖啡？ · 茶或者咖啡都可以。'],
            ['因为 … 所以 …', 'Chinese allows (and often uses) both halves together', '因为下雨，所以我不去了。'],
          ],
        },
        {
          kind: 'callout',
          tone: 'tip',
          title: 'Polite basics',
          text: '**您 nín** is polite “you”. **请问 qǐngwèn** = excuse me, may I ask…; **贵姓 guìxìng?** = what is your surname? (我姓王). **谢谢 xièxie** → **不客气 bú kèqi** (you\'re welcome). **对不起 duìbuqǐ** → **没关系 méiguānxi** (it\'s okay). **你吃了吗？** is a friendly greeting, not a real invitation.',
        },
        {
          kind: 'callout',
          tone: 'note',
          title: '儿化 in one line',
          text: 'A final 儿 is often fused into the previous syllable (哪儿 nǎr, 一点儿 yìdiǎnr, 一会儿 yíhuìr, 玩儿 wánr). It is never a separate syllable in these words — unlike 儿子 érzi (son).',
        },
      ],
    },
  ],
};
