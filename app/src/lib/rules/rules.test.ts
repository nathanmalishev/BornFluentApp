import { describe, expect, it } from 'vitest';
import { ruleAnchorId, rulesForLanguage } from './index';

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
