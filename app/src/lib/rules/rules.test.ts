import { describe, expect, it } from 'vitest';
import { ruleAnchorId, rulesForLanguage } from './index';
import { esRules } from './spanish';

describe('language rules data', () => {
  it('has complete, uniquely anchored sections for both languages', () => {
    for (const code of ['zh', 'ru'] as const) {
      const doc = rulesForLanguage(code);
      expect(doc.code).toBe(code);
      expect(doc.title.length).toBeGreaterThan(0);
      expect(doc.subtitle.length).toBeGreaterThan(0);
      expect(doc.quickFacts.length).toBeGreaterThan(0);
      expect(doc.sections.length).toBeGreaterThanOrEqual(10);

      const ids = doc.sections.map((section) => section.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const section of doc.sections) {
        expect(section.title.length).toBeGreaterThan(0);
        expect(section.shortTitle.length).toBeGreaterThan(0);
        expect(section.summary.length).toBeGreaterThan(0);
        expect(section.blocks.length).toBeGreaterThan(0);
        expect(ruleAnchorId(section.id)).toBe(`rule-${section.id}`);
      }
    }
  });

  it('covers the headline rules for Chinese', () => {
    const zh = JSON.stringify(rulesForLanguage('zh'));
    expect(zh).toContain('3rd + 3rd → 2nd + 3rd');
    expect(zh).toContain('nǐ hǎo → ní hǎo');
    expect(zh).toContain('bù shì → bú shì');
    expect(zh).toContain('yī ge → yí ge');
    expect(zh).toContain('yī tiān → yì tiān');
    expect(zh).toContain('nǚ');
    expect(zh).toContain('两个人');
    expect(zh).toContain('二 vs 两');
  });

  it('covers Spanish rules with CEFR-oriented sections and quick facts', () => {
    const doc = rulesForLanguage('es');
    expect(doc.code).toBe('es');
    expect(doc.title).toBe('Spanish rules');
    expect(doc.subtitle.length).toBeGreaterThan(0);
    expect(doc.nativeTagline.length).toBeGreaterThan(0);
    expect(doc.quickFacts).toHaveLength(5);
    expect(doc.sections.length).toBeGreaterThanOrEqual(6);
    const ids = doc.sections.map((section) => section.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const section of doc.sections) {
      expect(section.title.length).toBeGreaterThan(0);
      expect(section.shortTitle.length).toBeGreaterThan(0);
      expect(section.summary.length).toBeGreaterThan(0);
      expect(section.blocks.length).toBeGreaterThan(0);
      expect(ruleAnchorId(section.id)).toBe(`rule-${section.id}`);
    }
    const es = JSON.stringify(doc);
    expect(es).toContain('niño');
    expect(es).toContain('¿Cómo estás?');
    expect(es).toContain('tengo');
    expect(es).toContain('preterite');
    expect(es).toContain('imperfect');
    expect(es).toContain('CEFR');
    expect(es).not.toContain('HSK');
  });

  it('keeps Spanish stress readings free of known misspellings and accented monosyllables', () => {
    const es = JSON.stringify(rulesForLanguage('es'));
    for (const bad of ['Españá', 'léé', 'difísil', 'soluzión', 'fásil', 'la pared']) {
      expect(es).not.toContain(bad);
    }
    const readings: string[] = [];
    for (const section of esRules.sections) {
      for (const block of section.blocks) {
        if (block.kind === 'examples') {
          for (const item of block.items) {
            if (item.reading) readings.push(item.reading);
          }
        }
      }
    }
    expect(readings.length).toBeGreaterThan(10);
    for (const reading of readings) {
      expect(reading).not.toMatch(/\b(?:Lá|Ún|Múy|Óy|fuí|pán|Él|és|sú|Mí|dós|háy|tán)\b/u);
    }
  });

  it('covers French rules with CEFR-oriented sections and quick facts', () => {
    const doc = rulesForLanguage('fr');
    expect(doc.code).toBe('fr');
    expect(doc.title).toBe('French rules');
    expect(doc.subtitle.length).toBeGreaterThan(0);
    expect(doc.nativeTagline.length).toBeGreaterThan(0);
    expect(doc.quickFacts).toHaveLength(5);
    expect(doc.sections.length).toBeGreaterThanOrEqual(6);
    const ids = doc.sections.map((section) => section.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const section of doc.sections) {
      expect(section.title.length).toBeGreaterThan(0);
      expect(section.shortTitle.length).toBeGreaterThan(0);
      expect(section.summary.length).toBeGreaterThan(0);
      expect(section.blocks.length).toBeGreaterThan(0);
      expect(ruleAnchorId(section.id)).toBe(`rule-${section.id}`);
    }
    const fr = JSON.stringify(doc);
    expect(fr).toContain('Bonjour');
    expect(fr).toContain('quatre-vingt-dix-neuf');
    expect(fr).toContain('être');
    expect(fr).toContain('passé composé');
    expect(fr).toContain('imparfait');
    expect(fr).toContain('CEFR');
    expect(fr).not.toContain('HSK');
  });

  it('covers the headline rules for Russian', () => {
    const ru = JSON.stringify(rulesForLanguage('ru'));
    for (const caseName of [
      'Именительный',
      'Родительный',
      'Дательный',
      'Винительный',
      'Творительный',
      'Предложный',
    ]) {
      expect(ru).toContain(caseName);
    }
    expect(ru).toContain('Imperfective');
    expect(ru).toContain('Perfective');
    expect(ru).toContain('Мне 20 лет');
    expect(ru).toContain('жи / ши with и');
    expect(ru).toContain('звоня́т');
  });
});
