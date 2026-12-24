// Flexible types for the practice result payload returned by the mobile API
// (Practice.result_for_attempt/2 serialized to JSON) and the chart payload
// pushed to the PitchChart hook.

export interface PracticeScores {
  overall?: number | null;
  pronunciation?: number | null;
  initial?: number | null;
  final?: number | null;
  tone?: number | null;
  fluency?: number | null;
  integrity?: number | null;
  [key: string]: number | null | undefined;
}

export interface PracticeSyllable {
  index?: number;
  hanzi?: string;
  pinyin?: string | null;
  citation_pinyin?: string | null;
  surface_pinyin?: string | null;
  surface_tone?: number | null;
  citation_tone?: number | null;
  expected_tone?: number | null;
  heard_tone?: number | null;
  accept_set?: number[];
  accept_labels?: string[];
  rule_fired?: string | null;
  outcome?: string | null;
  policy_outcome?: string | null;
  color_class?: string | null;
  label?: string | null;
  copy?: string | null;
  copy_zh?: string | null;
  style_note?: string | null;
  coach_hint?: string | null;
  tone_decision?: string | null;
  [key: string]: unknown;
}

export interface PracticeCharacter {
  index?: number;
  grapheme_index?: number;
  hanzi?: string;
  token_id?: number | null;
  token_position?: number | null;
  token_surface?: string | null;
  token_start_ms?: number | null;
  token_end_ms?: number | null;
  syllable?: PracticeSyllable;
  [key: string]: unknown;
}

export interface PracticeDimensionSummary {
  score?: number | null;
  decision?: string | null;
  color_class?: string | null;
}

export interface PracticeSummary {
  assessable?: boolean;
  reason?: string | null;
  provider?: string | null;
  model_version?: string | null;
  engine_route?: string | null;
  test?: boolean;
  scores?: PracticeScores;
  dimensions?: Record<string, PracticeDimensionSummary>;
  outcome_counts?: Record<string, number>;
  worst_dimension?: string | null;
  worst_tip?: string | null;
  overall_outcome?: string | null;
  [key: string]: unknown;
}

export interface PracticeExpectedShape {
  line?: number[][];
  band?: number[][];
}

export interface PracticeChartSpan {
  index?: number | string;
  hanzi?: string;
  citation_tone?: number;
  surface_tone?: number;
  expected_tone?: number;
  heard_tone?: number | null;
  policy_outcome?: string | null;
  start_ms?: number;
  end_ms?: number;
  accept_set?: number[];
  approximate?: boolean;
  [key: string]: unknown;
}

export interface PracticeChartPayload {
  duration_ms?: number;
  spans?: PracticeChartSpan[];
  expected?: Record<string, PracticeExpectedShape>;
  y_range?: number[];
  reference?: unknown;
  tone_colors?: boolean;
  attempt_id?: number | string;
  [key: string]: unknown;
}

export interface PracticeResult {
  attempt_id?: number;
  kind?: string;
  sentence_id?: number | null;
  dictionary_entry_id?: number | null;
  text?: string;
  assessable?: boolean;
  'assessable?'?: boolean;
  reason?: string | null;
  message?: string | null;
  scores?: PracticeScores;
  syllables?: PracticeSyllable[];
  characters?: PracticeCharacter[];
  sandhi_notes?: string[];
  notes?: string[];
  summary?: PracticeSummary;
  provider?: string | null;
  engine_route?: string | null;
  model_version?: string | null;
  duration_ms?: number | null;
  credits?: number | null;
  latency_ms?: number | null;
  test?: boolean;
  is_test?: boolean;
  'test?'?: boolean;
  chart?: PracticeChartPayload | null;
  alignment_error?: boolean;
  [key: string]: unknown;
}
