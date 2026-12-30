import type { LanguageCode } from '../languages';

export type RuleCalloutTone = 'tip' | 'warn' | 'exception' | 'note';

export interface RuleExample {
  /** Target-language example (characters or Cyrillic). */
  native: string;
  /** Pinyin, a pronunciation note, or a spoken-form variant. */
  reading?: string;
  /** English meaning or short gloss. */
  meaning?: string;
  /** Extra usage note shown under the example. */
  note?: string;
}

export interface RulePattern {
  /** Grammar formula, e.g. `A + 比 + B + adjective`. */
  pattern: string;
  /** Short explanation of what the pattern does. */
  gloss: string;
  examples?: RuleExample[];
}

export type RuleBlock =
  | { kind: 'paragraph'; text: string }
  | { kind: 'list'; items: string[] }
  | { kind: 'table'; columns: string[]; rows: string[][]; note?: string }
  | { kind: 'examples'; items: RuleExample[] }
  | { kind: 'patterns'; items: RulePattern[] }
  | { kind: 'callout'; tone: RuleCalloutTone; title: string; text: string };

export interface RuleSection {
  id: string;
  title: string;
  /** Compact label for the jump-to chip row. */
  shortTitle: string;
  icon: string;
  summary: string;
  blocks: RuleBlock[];
}

export interface RuleQuickFact {
  label: string;
  value: string;
}

export interface LanguageRulesDoc {
  code: LanguageCode;
  title: string;
  subtitle: string;
  /** One-line native-language subtitle. */
  nativeTagline: string;
  quickFacts: RuleQuickFact[];
  sections: RuleSection[];
}
