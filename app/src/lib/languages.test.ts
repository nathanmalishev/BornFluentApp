import { describe, expect, it } from 'vitest';
import {
  coverPath,
  getLanguage,
  invalidLanguageSegment,
  isSupportedLanguage,
  languageConfig,
  languageFromPath,
  languageHomePath,
  languageLevels,
  languagePath,
  languagePaths,
  languageSwitchPath,
  levelLabel,
  maxLevel,
  minLevel,
  normalizeLanguage,
  parseLevel,
  seedKey,
  stripLanguagePrefix,
  supportedLanguages,
} from './languages';

describe('language registry', () => {
  it('registers Chinese, Russian and Spanish with Chinese as the default fallback', () => {
    expect(supportedLanguages().map((l) => l.code)).toEqual(['zh', 'ru', 'es']);
    expect(getLanguage('zh')?.name).toBe('Chinese');
    expect(getLanguage('ru')?.name).toBe('Russian');
    expect(getLanguage('ru')?.nativeName).toBe('Русский');
    expect(getLanguage('es')?.name).toBe('Spanish');
    expect(getLanguage('es')?.nativeName).toBe('Español');
    expect(languageConfig('unknown').code).toBe('zh');
    expect(getLanguage('unknown')).toBeNull();
  });

  it('normalizes all supported aliases and rejects unknown values', () => {
    expect(normalizeLanguage('zh')).toBe('zh');
    expect(normalizeLanguage(' zh-CN ')).toBe('zh');
    expect(normalizeLanguage('Chinese')).toBe('zh');
    expect(normalizeLanguage('MANDARIN')).toBe('zh');
    expect(normalizeLanguage('ru')).toBe('ru');
    expect(normalizeLanguage('ru-RU')).toBe('ru');
    expect(normalizeLanguage('Russian')).toBe('ru');
    expect(normalizeLanguage('es')).toBe('es');
    expect(normalizeLanguage('es-ES')).toBe('es');
    expect(normalizeLanguage('Spanish')).toBe('es');
    expect(normalizeLanguage('ESPAÑOL')).toBe('es');
    expect(normalizeLanguage('castellano')).toBe('es');
    expect(normalizeLanguage('de')).toBeNull();
    expect(normalizeLanguage('')).toBeNull();
    expect(normalizeLanguage(null)).toBeNull();
    expect(isSupportedLanguage('russian')).toBe(true);
    expect(isSupportedLanguage('spanish')).toBe(true);
    expect(isSupportedLanguage('fr')).toBe(false);
  });
});

describe('levels', () => {
  it('keeps Chinese HSK 1–9 labels and parsing', () => {
    expect(languageLevels('zh')).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(levelLabel('zh', 3)).toBe('HSK 3');
    expect(parseLevel('zh', 5)).toBe(5);
    expect(parseLevel('zh', '5')).toBe(5);
    expect(parseLevel('zh', 'HSK 3')).toBe(3);
    expect(parseLevel('zh', 'hsk3')).toBe(3);
    expect(parseLevel('zh', '0')).toBeNull();
    expect(parseLevel('zh', '10')).toBeNull();
    expect(parseLevel('zh', 'HSK 10')).toBeNull();
    expect(parseLevel('zh', 'A1')).toBeNull();
    expect(minLevel('zh')).toBe(1);
    expect(maxLevel('zh')).toBe(9);
  });

  it('uses CEFR A1–C2 mapped to integers 1–6 for Russian', () => {
    expect(languageLevels('ru')).toEqual([1, 2, 3, 4, 5, 6]);
    expect(languageLevels('ru').map((level) => levelLabel('ru', level))).toEqual([
      'A1',
      'A2',
      'B1',
      'B2',
      'C1',
      'C2',
    ]);
    expect(parseLevel('ru', 5)).toBe(5);
    expect(parseLevel('ru', '5')).toBe(5);
    expect(parseLevel('ru', 'b2')).toBe(4);
    expect(parseLevel('ru', ' A1 ')).toBe(1);
    expect(parseLevel('ru', 'C2')).toBe(6);
    expect(parseLevel('ru', '7')).toBeNull();
    expect(parseLevel('ru', 'HSK 3')).toBeNull();
    expect(parseLevel('ru', 'D1')).toBeNull();
    expect(minLevel('ru')).toBe(1);
    expect(maxLevel('ru')).toBe(6);
  });

  it('uses CEFR A1–C2 mapped to integers 1–6 for Spanish', () => {
    expect(languageLevels('es')).toEqual([1, 2, 3, 4, 5, 6]);
    expect(languageLevels('es').map((level) => levelLabel('es', level))).toEqual([
      'A1',
      'A2',
      'B1',
      'B2',
      'C1',
      'C2',
    ]);
    expect(parseLevel('es', 5)).toBe(5);
    expect(parseLevel('es', '5')).toBe(5);
    expect(parseLevel('es', 'b2')).toBe(4);
    expect(parseLevel('es', ' A1 ')).toBe(1);
    expect(parseLevel('es', 'C2')).toBe(6);
    expect(parseLevel('es', '7')).toBeNull();
    expect(parseLevel('es', 'HSK 3')).toBeNull();
    expect(parseLevel('es', 'D1')).toBeNull();
    expect(minLevel('es')).toBe(1);
    expect(maxLevel('es')).toBe(6);
  });
});

describe('features and speech', () => {
  it('enables Chinese-only capabilities for zh and disables them for ru', () => {
    const zh = languageConfig('zh').features;
    expect(zh).toMatchObject({
      readingAid: true,
      readingAidLabel: 'Pinyin',
      tones: true,
      toneColors: true,
      toneGuesser: true,
      numberGames: true,
      listeningGame: true,
      customStories: true,
      carMode: true,
      assessment: true,
    });
    expect(zh.readingAidModes).toEqual(['off', 'smart', 'full']);

    const ru = languageConfig('ru').features;
    expect(ru).toMatchObject({
      readingAid: true,
      readingAidLabel: 'Stress marks',
      tones: false,
      toneColors: false,
      toneGuesser: false,
      numberGames: false,
      listeningGame: false,
      customStories: true,
      carMode: true,
      assessment: false,
    });
    expect(ru.readingAidModes).toEqual(['off', 'smart', 'full']);
  });

  it('enables Spanish stress marks and games while disabling tones and assessment', () => {
    const es = languageConfig('es').features;
    expect(es).toMatchObject({
      readingAid: true,
      readingAidLabel: 'Stress marks',
      tones: false,
      toneColors: false,
      toneGuesser: false,
      numberGames: true,
      listeningGame: true,
      customStories: true,
      carMode: true,
      assessment: false,
    });
    expect(es.readingAidModes).toEqual(['off', 'smart', 'full']);
  });

  it('exposes language locales and voice pools', () => {
    const zh = languageConfig('zh');
    expect(zh.speech.locale).toBe('zh-CN');
    expect(zh.speech.defaultWordVoice).toBe('zh-CN-XiaoxiaoNeural');
    expect(zh.speech.femaleVoices).toContain('zh-CN-XiaoxiaoNeural');
    expect(zh.speech.maleVoices).toContain('zh-CN-YunxiNeural');

    const ru = languageConfig('ru');
    expect(ru.speech.locale).toBe('ru-RU');
    expect(ru.speech.defaultWordVoice).toBe('ru-RU-SvetlanaNeural');
    expect(ru.speech.femaleVoices).toEqual([
      'ru-RU-SvetlanaNeural',
      'ru-RU-DariyaNeural',
    ]);
    expect(ru.speech.maleVoices).toEqual(['ru-RU-DmitryNeural']);
    expect(ru.speech.voices.map((v) => v.id)).toEqual([
      'ru-RU-SvetlanaNeural',
      'ru-RU-DariyaNeural',
      'ru-RU-DmitryNeural',
    ]);
  });

  it('exposes Spanish locale and voice pool', () => {
    const es = languageConfig('es');
    expect(es.locale).toBe('es-ES');
    expect(es.speech.locale).toBe('es-ES');
    expect(es.speech.defaultWordVoice).toBe('es-ES-ElviraNeural');
    expect(es.speech.femaleVoices).toEqual([
      'es-ES-ElviraNeural',
      'es-ES-XimenaNeural',
    ]);
    expect(es.speech.maleVoices).toEqual(['es-ES-AlvaroNeural']);
    expect(es.speech.voices.map((v) => v.id)).toEqual([
      'es-ES-ElviraNeural',
      'es-ES-XimenaNeural',
      'es-ES-AlvaroNeural',
    ]);
  });
});

describe('paths and routing helpers', () => {
  it('exposes language-scoped content and seed paths', () => {
    expect(languagePaths('zh')).toMatchObject({
      contentBase: '/content',
      catalogPath: '/content/catalog.json',
      dictionaryPath: '/content/dictionary.json',
      formsPath: null,
      coversPath: '/covers',
      seedPrefix: 'seed',
    });
    expect(languagePaths('ru')).toMatchObject({
      contentBase: '/content/ru',
      catalogPath: '/content/ru/catalog.json',
      dictionaryPath: '/content/ru/dictionary.json',
      formsPath: '/content/ru/forms.json',
      coversPath: '/covers/ru',
      seedPrefix: 'ru/seed',
    });
    expect(languagePaths('es')).toMatchObject({
      contentBase: '/content/es',
      catalogPath: '/content/es/catalog.json',
      dictionaryPath: '/content/es/dictionary.json',
      formsPath: '/content/es/forms.json',
      coversPath: '/covers/es',
      seedPrefix: 'es/seed',
    });
    expect(coverPath('zh', 'story')).toBe('/covers/story.svg');
    expect(coverPath('ru', 'ru1-4')).toBe('/covers/ru/ru1-4.svg');
    expect(coverPath('es', 'es1-1')).toBe('/covers/es/es1-1.svg');
    expect(seedKey('zh', 'audio/words/abc.mp3')).toBe('seed/audio/words/abc.mp3');
    expect(seedKey('ru', '/audio/words/abc.mp3')).toBe('ru/seed/audio/words/abc.mp3');
    expect(seedKey('es', '/audio/words/abc.mp3')).toBe('es/seed/audio/words/abc.mp3');
  });

  it('builds language-prefixed paths with Chinese unprefixed', () => {
    expect(languagePath('zh', '/')).toBe('/');
    expect(languagePath('zh', '/vocab')).toBe('/vocab');
    expect(languagePath('zh', '/vocab?tab=1')).toBe('/vocab?tab=1');
    expect(languagePath('ru', '/')).toBe('/ru');
    expect(languagePath('ru', '/vocab')).toBe('/ru/vocab');
    expect(languagePath('ru', '/vocab?tab=1')).toBe('/ru/vocab?tab=1');
    expect(languagePath('ru', '/ru/vocab')).toBe('/ru/vocab');
    expect(languagePath('zh', '/ru/vocab')).toBe('/vocab');
    expect(languagePath('ru', 'vocab')).toBe('/ru/vocab');
    expect(languageHomePath('ru')).toBe('/ru');
    expect(languageHomePath('zh')).toBe('/');
    expect(languagePath('es', '/')).toBe('/es');
    expect(languagePath('es', '/vocab')).toBe('/es/vocab');
    expect(languagePath('es', '/vocab?tab=1')).toBe('/es/vocab?tab=1');
    expect(languagePath('es', '/es/vocab')).toBe('/es/vocab');
    expect(languagePath('zh', '/es/vocab')).toBe('/vocab');
    expect(languagePath('ru', '/es/vocab')).toBe('/ru/vocab');
    expect(languagePath('es', 'vocab')).toBe('/es/vocab');
    expect(languageHomePath('es')).toBe('/es');
  });

  it('strips prefixes and switches language preserving route/query', () => {
    expect(stripLanguagePrefix('/ru')).toBe('/');
    expect(stripLanguagePrefix('/ru/')).toBe('/');
    expect(stripLanguagePrefix('/ru/vocab?x=1')).toBe('/vocab?x=1');
    expect(stripLanguagePrefix('/zh/settings')).toBe('/settings');
    expect(stripLanguagePrefix('/settings')).toBe('/settings');
    expect(languageSwitchPath('ru', '/vocab?level=2')).toBe('/ru/vocab?level=2');
    expect(languageSwitchPath('zh', '/ru/vocab?level=2')).toBe('/vocab?level=2');
    expect(languageSwitchPath('ru', '/vocab?level=2')).toBe('/ru/vocab?level=2');
    expect(stripLanguagePrefix('/es')).toBe('/');
    expect(stripLanguagePrefix('/es/')).toBe('/');
    expect(stripLanguagePrefix('/es/vocab?x=1')).toBe('/vocab?x=1');
    expect(languageSwitchPath('es', '/vocab?level=2')).toBe('/es/vocab?level=2');
    expect(languageSwitchPath('ru', '/es/vocab?level=2')).toBe('/ru/vocab?level=2');
    expect(languageSwitchPath('zh', '/es/vocab?level=2')).toBe('/vocab?level=2');
  });

  it('derives route language and flags unknown single-segment paths', () => {
    expect(languageFromPath('/')).toBe('zh');
    expect(languageFromPath('/vocab')).toBe('zh');
    expect(languageFromPath('/zh/vocab')).toBe('zh');
    expect(languageFromPath('/ru')).toBe('ru');
    expect(languageFromPath('/ru/vocab?x=1')).toBe('ru');
    expect(languageFromPath('/russian/foo')).toBe('zh');
    expect(languageFromPath('/es')).toBe('es');
    expect(languageFromPath('/es/x')).toBe('es');
    expect(languageFromPath('/es/vocab?x=1')).toBe('es');
    expect(languageFromPath('/es/settings')).toBe('es');
    expect(languageFromPath('/spanish/foo')).toBe('zh');
    expect(invalidLanguageSegment('/de/vocab')).toBe('de');
    expect(invalidLanguageSegment('/ru/vocab')).toBeNull();
    expect(invalidLanguageSegment('/zh/vocab')).toBeNull();
    expect(invalidLanguageSegment('/es')).toBeNull();
    expect(invalidLanguageSegment('/es/vocab')).toBeNull();
    expect(invalidLanguageSegment('/es/settings')).toBeNull();
    expect(invalidLanguageSegment('/vocab')).toBeNull();
    expect(invalidLanguageSegment('/welcome')).toBeNull();
  });
});
