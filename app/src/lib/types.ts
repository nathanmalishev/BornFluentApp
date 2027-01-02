/**
 * Shared content, catalog, dictionary and API types.
 *
 * Content shapes mirror the bundled `app/public/content/catalog.json` and
 * `app/public/content/dictionary.json` files. The pure domain modules
 * (srs.ts, settings.ts, readerHelpers.ts, toneGuess.ts, listening.ts,
 * flashcards.ts) also import from this file.
 */
import type { LanguageCode } from './languages';

export type ProgressStatus = 'new' | 'saved' | 'learning' | 'known' | 'needs_practice';

export type DefinitionValue =
  | string
  | Array<string | Record<string, unknown>>
  | Record<string, unknown>
  | null;

export interface DictionaryEntry {
  id: number;
  simplified: string;
  traditional: string | null;
  pinyin: string;
  definitions: string[];
  hskLevel: number | null;
  pos: string | null;
  frequencyRank: number | null;
  audioKey: string | null;
}

export interface Token {
  position: number;
  surface: string;
  pinyin: string;
  hskLevel: number | null;
  charStart: number;
  charEnd: number;
  startMs: number;
  endMs: number;
  dictionaryEntryId: number | null;
  /** Optional embedded dictionary entry (fixture convenience). */
  dictionaryEntry?: DictionaryEntry | null;
}

export interface Sentence {
  id: number;
  position: number;
  zhText: string;
  pinyin: string;
  enText: string;
  speaker: string;
  audioKey: string | null;
  englishAudioKey: string | null;
  audioStartMs: number;
  audioEndMs: number;
  tokens: Token[];
}

export interface Chapter {
  id: number;
  position: number;
  titleZh: string | null;
  titleEn: string | null;
  audioKey: string | null;
  audioDurationMs: number | null;
  sentences: Sentence[];
}

export interface StoryCast {
  characters?: string[];
  genders?: Record<string, string>;
  voices?: Record<string, string>;
}

export interface Story {
  id: number;
  /** Optional content-language metadata (Russian/Spanish/French bundled content). */
  language?: LanguageCode;
  slug: string;
  titleZh: string;
  titleEn: string;
  description: string;
  hskLevel: number;
  source: 'seed' | 'generated' | 'custom' | string;
  status: string;
  publishedAt: string | null;
  cast: StoryCast | null;
  coverKey: string | null;
  coverUrl: string | null;
  chapters: Chapter[];
}

export interface Catalog {
  schemaVersion: number;
  language?: LanguageCode;
  generatedAt: string | null;
  stories: Story[];
}

export interface DictionaryFile {
  schemaVersion?: number;
  language?: LanguageCode;
  entries: DictionaryEntry[];
}

export type DictionaryData = DictionaryFile;

export interface ApiUser {
  id: number;
  username: string;
  credits: number;
  termsAcceptedAt: string | null;
  createdAt: string;
}

export interface CommunityStory {
  story: Story;
  author_username: string;
  word_list: string[];
  upvotes_count: number;
  upvoted: boolean;
  created_at: string;
}

/**
 * Per-user word progress / SRS state used by the pure domain layer.
 * `dueAt` and `lastReviewedAt` are `Date` objects here; storage layers
 * serialise them to ISO strings at the boundary.
 */
export interface WordProgress {
  id?: number;
  userId?: number;
  dictionaryEntryId: number;
  status: ProgressStatus;
  dueAt: Date | null;
  intervalDays: number;
  easeFactor: number;
  reps: number;
  lapses: number;
  knownStreak: number;
  lastReviewedAt: Date | null;
  tagIds?: number[];
  referenceSentenceId?: number | null;
  updatedAt?: Date | string | null;
  dictionaryEntry?: DictionaryEntry | null;
  tags?: Array<{ id: number; name: string }> | null;
}
