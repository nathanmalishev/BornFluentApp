import type { LanguageCode } from '../languages';
import type { LanguageRulesDoc } from './types';
import { zhRules } from './zh';
import { ruRules } from './ru';
import { esRules } from './spanish';
import { frRules } from './french';

const RULES: Record<LanguageCode, LanguageRulesDoc> = {
  zh: zhRules,
  ru: ruRules,
  es: esRules,
  fr: frRules,
};

/** Rules & cheatsheet document for a study language. */
export function rulesForLanguage(code: LanguageCode): LanguageRulesDoc {
  return RULES[code] ?? RULES.zh;
}

/** URL slug for a section, used by the in-page anchor links. */
export function ruleAnchorId(sectionId: string): string {
  return `rule-${sectionId}`;
}

export type { LanguageRulesDoc, RuleBlock, RuleCalloutTone, RuleExample, RulePattern, RuleQuickFact, RuleSection } from './types';
