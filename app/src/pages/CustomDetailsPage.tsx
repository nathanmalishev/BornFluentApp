import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { languageConfig, languageLevels, languagePath, levelLabel } from '../lib/languages';
import { AppShell } from '../components/AppShell';
import { Icon } from '../components/Icon';
import { CustomStoryHeader } from '../components/community/CustomStoryHeader';
import { CustomTermsGate } from '../components/community/CustomTermsGate';
import { useTermsAccepted } from '../components/community/terms';
import {
  DEFAULT_STORY_LENGTH,
  STORY_LENGTH_OPTIONS,
  averageLevel,
  clampStoryTokens,
  computeHskHint,
  defaultVoiceForLanguage,
  detailsHeading,
  detailsSubheading,
  fallbackCustomOptions,
  isCustomKind,
  isStoryLength,
  kindLabel,
  levelPreferenceLabel,
  levelSchemeName,
  targetLanguageName,
  normalizeCustomOptions,
  normalizeWordListValidation,
  parseFormInt,
  parseLevel,
  storyLengthForTokens,
  storyLengthOption,
  storyLengthTokens,
  type CustomStoryFormat,
  type CustomStoryKind,
  type CustomVocabPreference,
  type NormalizedCustomOptions,
  type StoryLength,
  type WordListValidationResult,
} from '../components/community/customHelpers';
import { api, ApiError, errorMessage } from '../lib/api';
import { tagScopeMatches, useApp, type TagScope } from '../lib/store';
import { tagChipClass } from '../components/vocab/TagChip';

export interface CustomWordTagFilter {
  tagIds: number[];
  untagged: boolean;
  match: 'any' | 'all';
}

function normalizeCustomTagIds(ids: number[]): number[] {
  return Array.from(
    new Set(ids.filter((id) => Number.isInteger(id) && id > 0)),
  ).sort((a, b) => a - b);
}

/**
 * Parses saved-word tag filters from the URL. Canonical params are
 * `tags=untagged` or `tags=<sorted comma-separated tag ids>` plus
 * `tag_match=all` when two or more tags are combined with ALL. Legacy
 * `category=<id>|uncategorized` links are read and canonicalized away by the
 * page's URL mirror.
 */
export function parseCustomWordTagFilter(
  params: URLSearchParams,
): CustomWordTagFilter {
  const rawTags = params.get('tags');
  const legacy = params.get('category');
  if (rawTags != null && rawTags.trim() !== '') {
    const value = rawTags.trim();
    if (value === 'untagged') return { tagIds: [], untagged: true, match: 'any' };
    const tagIds = normalizeCustomTagIds(
      value.split(',').map((part) => Number(part.trim())),
    );
    const match =
      tagIds.length >= 2 && params.get('tag_match') === 'all' ? 'all' : 'any';
    return { tagIds, untagged: false, match };
  }
  if (legacy != null && legacy.trim() !== '' && legacy.trim() !== 'all') {
    const value = legacy.trim();
    if (value === 'uncategorized' || value === 'untagged') {
      return { tagIds: [], untagged: true, match: 'any' };
    }
    const id = Number(value);
    if (Number.isInteger(id) && id > 0) {
      return { tagIds: [id], untagged: false, match: 'any' };
    }
  }
  return { tagIds: [], untagged: false, match: 'any' };
}

/** Returns the canonical URL query entries for a saved-word tag filter. */
export function customWordTagFilterParams(
  filter: CustomWordTagFilter,
): { tags?: string; tag_match?: 'all' } {
  if (filter.untagged) return { tags: 'untagged' };
  const tagIds = normalizeCustomTagIds(filter.tagIds);
  if (tagIds.length === 0) return {};
  const out: { tags?: string; tag_match?: 'all' } = { tags: tagIds.join(',') };
  if (tagIds.length >= 2 && filter.match === 'all') out.tag_match = 'all';
  return out;
}

function FieldError({ id, messages }: { id?: string; messages?: string[] }) {
  if (!messages || messages.length === 0) return null;
  return (
    <p id={id} className="mt-1.5 flex gap-2 items-center text-sm text-error">
      <Icon name="hero-exclamation-circle" className="size-5" />
      {messages[0]}
    </p>
  );
}

function firstFieldError(
  fields: Record<string, string[] | undefined>,
  ...keys: string[]
): string[] | undefined {
  for (const key of keys) {
    const messages = fields[key];
    if (messages && messages.length > 0) return messages;
  }
  return undefined;
}

export function CustomDetailsPage() {
  const { language } = useApp();
  const { kind } = useParams();
  if (!isCustomKind(kind)) {
    return <Navigate to={languagePath(language, '/custom')} replace />;
  }
  return <CustomDetails kind={kind} />;
}

function CustomDetails({ kind }: { kind: CustomStoryKind }) {
  const { user, setCredits, pushFlash, dictionary, wordProgress, tags, recordActivity, language } =
    useApp();
  const { accepted, accept } = useTermsAccepted();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [title, setTitle] = useState(() => searchParams.get('title') || '');
  const [prompt, setPrompt] = useState(() => searchParams.get('prompt') || '');
  const [wordListText, setWordListText] = useState(() => searchParams.get('word_list') || '');
  const [format, setFormat] = useState<CustomStoryFormat>(() =>
    searchParams.get('format') === 'dialogue' ? 'dialogue' : 'story',
  );
  const [hskLevel, setHskLevel] = useState(
    () =>
      parseLevel(searchParams.get('hsk_level'), language) ??
      (languageConfig(language).levelScheme === 'cefr' ? 1 : 3),
  );
  const [storyLength, setStoryLength] = useState<StoryLength>(() => {
    const fromUrl = searchParams.get('length');
    if (isStoryLength(fromUrl)) return fromUrl;
    // Backwards-compatible with old `max_story_tokens` links.
    const legacyTokens = parseFormInt(searchParams.get('max_story_tokens'));
    if (legacyTokens != null && legacyTokens > 0) return storyLengthForTokens(legacyTokens);
    return DEFAULT_STORY_LENGTH;
  });
  const [wordTagFilter, setWordTagFilter] = useState<CustomWordTagFilter>(() =>
    parseCustomWordTagFilter(searchParams),
  );
  const [vocabPreference, setVocabPreference] = useState<CustomVocabPreference>(() =>
    searchParams.get('vocab_preference') === 'my_words' ? 'my_words' : 'level',
  );
  const [voice, setVoice] = useState(
    () => searchParams.get('voice') || defaultVoiceForLanguage(language),
  );

  const knownTagIds = useMemo(() => new Set(tags.map((tag) => tag.id)), [tags]);
  const effectiveTagFilter = useMemo<CustomWordTagFilter>(() => {
    if (wordTagFilter.untagged) return { tagIds: [], untagged: true, match: 'any' };
    const tagIds = normalizeCustomTagIds(
      wordTagFilter.tagIds.filter((id) => knownTagIds.has(id)),
    );
    return {
      tagIds,
      untagged: false,
      match: tagIds.length >= 2 ? wordTagFilter.match : 'any',
    };
  }, [wordTagFilter, knownTagIds]);

  const [options, setOptions] = useState<NormalizedCustomOptions>(
    fallbackCustomOptions(language),
  );
  const [optionsLoaded, setOptionsLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [validation, setValidation] = useState<WordListValidationResult | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const mirrorReady = useRef(false);
  const hadLegacyCategoryParam = useRef(searchParams.has('category'));

  const load = useCallback(async () => {
    setLoadError(null);
    const [optionsResult, requestsResult] = await Promise.allSettled([
      api.customOptions(),
      api.customRequests(10),
    ]);
    let failed = false;
    if (optionsResult.status === 'fulfilled') {
      setOptions(normalizeCustomOptions(optionsResult.value, language));
      setOptionsLoaded(true);
    } else {
      setOptions(fallbackCustomOptions(language));
      failed = true;
    }
    if (requestsResult.status === 'fulfilled') {
      if (typeof requestsResult.value.credits === 'number') {
        setCredits(requestsResult.value.credits);
      }
    } else {
      failed = true;
    }
    if (failed) {
      setLoadError('Could not load custom story options. Check your connection and try again.');
    }
  }, [setCredits, language]);

  useEffect(() => {
    if (accepted) void load();
  }, [accepted, load]);

  // Keep the selected voice valid once the real option list arrives.
  useEffect(() => {
    if (optionsLoaded && options.voices.length > 0 && !options.voices.some((v) => v.id === voice)) {
      setVoice(options.voices[0].id);
    }
  }, [optionsLoaded, options.voices, voice]);

  // Mirror the draft into the URL query string like the reference LiveView.
  // Legacy `?category=` links are rewritten on mount so they canonicalize to
  // `tags` / `tag_match` immediately.
  useEffect(() => {
    if (!mirrorReady.current) {
      mirrorReady.current = true;
      if (!hadLegacyCategoryParam.current) return;
    }
    const next = new URLSearchParams();
    const tagParams = customWordTagFilterParams(effectiveTagFilter);
    const entries: [string, string][] = [
      ['title', title],
      ['prompt', prompt],
      ['word_list', wordListText],
      ['format', format],
      ['length', storyLength],
      ['hsk_level', String(hskLevel)],
      ...(tagParams.tags ? ([['tags', tagParams.tags]] as [string, string][]) : []),
      ...(tagParams.tag_match
        ? ([['tag_match', tagParams.tag_match]] as [string, string][])
        : []),
      ['vocab_preference', vocabPreference],
      ['voice', voice],
    ];
    for (const [key, value] of entries) {
      if ((key === 'title' || key === 'prompt' || key === 'word_list') && value === '') continue;
      if (
        (key === 'tags' || key === 'tag_match') &&
        kind !== 'known_words' &&
        vocabPreference !== 'my_words'
      ) {
        continue;
      }
      if ((key === 'hsk_level' || key === 'vocab_preference') && kind === 'known_words') continue;
      next.set(key, value);
    }
    setSearchParams(next, { replace: true });
  }, [
    title,
    prompt,
    wordListText,
    format,
    storyLength,
    hskLevel,
    effectiveTagFilter,
    vocabPreference,
    voice,
    kind,
    setSearchParams,
  ]);

  // Debounced word-list validation.
  useEffect(() => {
    if (kind !== 'word_list') {
      setValidation(null);
      return;
    }
    const text = wordListText;
    if (!text.trim()) {
      setValidation(null);
      return;
    }
    setValidation(null);
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const res = await api.validateWordList(text);
        if (active) setValidation(normalizeWordListValidation(res));
      } catch {
        if (active) setValidation(null);
      }
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [kind, wordListText]);

  const recognized = validation?.recognized || [];
  const unrecognized = validation?.unrecognized || [];
  const hskHint = useMemo(
    () => (kind === 'word_list' ? computeHskHint(validation, hskLevel) : null),
    [kind, validation, hskLevel],
  );

  const myWordsCount = useMemo(
    () =>
      Object.values(wordProgress).filter(
        (p) => p && (p.status === 'known' || p.status === 'learning' || p.status === 'needs_practice'),
      ).length,
    [wordProgress],
  );

  const tagById = useMemo(
    () => new Map(tags.map((tag) => [tag.id, tag.name])),
    [tags],
  );

  // Saved words available to "My Word List Only": anything not marked "new",
  // tagged with the known tags stored on the word progress row.
  const knownWordRows = useMemo(() => {
    const rows: {
      entry: (typeof dictionary)['entries'][number];
      status: string;
      tagIds: number[];
    }[] = [];
    for (const progress of Object.values(wordProgress)) {
      if (!progress || progress.status === 'new') continue;
      const entry = dictionary.byId.get(progress.dictionaryEntryId);
      if (!entry) continue;
      const rawTagIds = Array.isArray(progress.tagIds) ? progress.tagIds : [];
      const tagIds = normalizeCustomTagIds(
        rawTagIds.filter((id) => knownTagIds.has(id)),
      );
      rows.push({ entry, status: progress.status, tagIds });
    }
    return rows.sort((a, b) => a.entry.simplified.localeCompare(b.entry.simplified));
  }, [wordProgress, dictionary, knownTagIds]);

  const tagCounts = useMemo(() => {
    const counts = new Map<number, number>();
    let untagged = 0;
    for (const row of knownWordRows) {
      if (row.tagIds.length === 0) {
        untagged += 1;
        continue;
      }
      for (const tagId of row.tagIds) {
        counts.set(tagId, (counts.get(tagId) || 0) + 1);
      }
    }
    return { counts, untagged };
  }, [knownWordRows]);

  const sortedTags = useMemo(
    () => [...tags].sort((a, b) => a.name.localeCompare(b.name)),
    [tags],
  );

  const tagScope = useMemo<TagScope>(() => {
    if (effectiveTagFilter.untagged) return 'untagged';
    if (effectiveTagFilter.tagIds.length === 0) return 'all';
    return {
      tagIds: effectiveTagFilter.tagIds,
      match: effectiveTagFilter.match,
    };
  }, [effectiveTagFilter]);

  const selectedKnownRows = useMemo(
    () => knownWordRows.filter((row) => tagScopeMatches(row.tagIds, tagScope)),
    [knownWordRows, tagScope],
  );

  const selectedKnownWords = useMemo(
    () => selectedKnownRows.map((row) => row.entry.simplified),
    [selectedKnownRows],
  );

  // "My Word List Only" drops the manual level picker and uses the rounded
  // average HSK/CEFR level of the selected words instead.
  const autoKnownLevel = useMemo(
    () =>
      averageLevel(
        selectedKnownRows
          .map((row) => row.entry.hskLevel)
          .filter((level): level is number => typeof level === 'number'),
        language,
      ) ?? 1,
    [selectedKnownRows, language],
  );

  const knownWordsCount = selectedKnownRows.length;

  const selectedTagsLabel = useMemo(() => {
    if (effectiveTagFilter.untagged) return 'untagged words';
    if (effectiveTagFilter.tagIds.length === 0) return 'all tags';
    const names = effectiveTagFilter.tagIds
      .map((id) => tagById.get(id))
      .filter((name): name is string => !!name);
    if (names.length === 0) return 'selected tags';
    if (names.length === 1) return names[0];
    return effectiveTagFilter.match === 'all' ? names.join(' + ') : names.join(', ');
  }, [effectiveTagFilter, tagById]);

  function toggleWordTag(tagId: number) {
    setWordTagFilter((prev) => {
      const base = prev.untagged
        ? []
        : normalizeCustomTagIds(prev.tagIds.filter((id) => knownTagIds.has(id)));
      const tagIds = base.includes(tagId)
        ? base.filter((id) => id !== tagId)
        : normalizeCustomTagIds([...base, tagId]);
      return {
        tagIds,
        untagged: false,
        match: tagIds.length >= 2 ? prev.match : 'any',
      };
    });
  }

  function toggleUntaggedWords() {
    setWordTagFilter((prev) =>
      prev.untagged
        ? { tagIds: [], untagged: false, match: 'any' }
        : { tagIds: [], untagged: true, match: 'any' },
    );
  }

  function clearWordTagFilter() {
    setWordTagFilter({ tagIds: [], untagged: false, match: 'any' });
  }

  function setWordTagMatch(match: 'any' | 'all') {
    setWordTagFilter((prev) => ({
      ...prev,
      untagged: false,
      match: prev.tagIds.length >= 2 ? match : 'any',
    }));
  }

  const credits = user?.credits ?? 0;
  const lengthBounds = options.maxStoryTokens;
  const selectedLength = storyLengthOption(storyLength);
  const selectedLengthTokens = clampStoryTokens(
    storyLengthTokens(storyLength, lengthBounds),
    lengthBounds,
  );
  const cost = selectedLengthTokens * options.creditCostPerToken;
  const insufficientCredits = credits < cost;
  const usesMyWordList = kind === 'known_words' || vocabPreference === 'my_words';
  const noKnownWords = kind === 'known_words' && knownWordsCount === 0;
  const disableSubmit = submitting || insufficientCredits || noKnownWords;

  const errTitle = firstFieldError(fieldErrors, 'title');
  const errPrompt = firstFieldError(fieldErrors, 'prompt');
  const errWordList = firstFieldError(fieldErrors, 'word_list', 'word_list_text');
  const errFormat = firstFieldError(fieldErrors, 'format');
  const errHsk = firstFieldError(fieldErrors, 'hsk_level', 'hskLevel');
  const errVoice = firstFieldError(fieldErrors, 'voice');
  const errMaxTokens = firstFieldError(
    fieldErrors,
    'max_story_tokens',
    'maxStoryTokens',
    'length',
  );
  const errVocab = firstFieldError(fieldErrors, 'vocab_preference', 'vocabPreference');
  const errKind = firstFieldError(fieldErrors, 'kind');

  const targetName = targetLanguageName(language);
  const levelScheme = levelSchemeName(language);
  const isChinese = language === 'zh';
  const wordSeparator = isChinese ? ' ' : ', ';
  const vocabOptions: { value: CustomVocabPreference; label: string; description: string }[] = [
    {
      value: 'level',
      label: isChinese ? 'HSK level vocabulary' : 'Level vocabulary',
      description: `Use the standard ${levelScheme} vocabulary for the chosen level.`,
    },
    {
      value: 'my_words',
      label: 'Prefer my word list',
      description:
        'Pick tags from your saved vocabulary below and weave those words in when they fit.',
    },
  ];

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!accepted) {
      pushFlash(
        'error',
        'Please review and accept the Terms of Service before generating a custom story.',
      );
      return;
    }
    if (submitting) return;
    // Reject before hitting the API if the selected story length costs more
    // credits than the account has available.
    if (insufficientCredits) {
      pushFlash(
        'error',
        `You need ${cost} credits for a ${selectedLength.label} story but only have ${credits}. Choose a shorter length or add credits.`,
      );
      return;
    }
    if (noKnownWords) {
      pushFlash(
        'error',
        'Pick tags with saved words before generating a custom story.',
      );
      return;
    }
    setSubmitting(true);
    setFieldErrors({});
    setSubmitError(null);

    const finalHskLevel = kind === 'known_words' ? autoKnownLevel : hskLevel;
    const joinWords = (words: string[]) => words.join(wordSeparator);
    const selectedWordsText = joinWords(selectedKnownWords);
    let wordListPayload = '';
    if (kind === 'known_words') {
      wordListPayload = selectedWordsText;
    } else if (kind === 'word_list') {
      const manual = wordListText.trim();
      wordListPayload =
        vocabPreference === 'my_words' && selectedWordsText
          ? [manual, selectedWordsText].filter(Boolean).join(wordSeparator)
          : wordListText;
    } else if (vocabPreference === 'my_words') {
      wordListPayload = selectedWordsText;
    }
    const payload = {
      kind,
      format,
      title,
      prompt: kind === 'word_list' ? '' : prompt,
      word_list_text: wordListPayload,
      hsk_level: finalHskLevel,
      vocab_preference: kind === 'known_words' ? 'my_words' : vocabPreference,
      voice,
      max_story_tokens: selectedLengthTokens,
    };

    try {
      const res = await api.createCustomRequest(payload);
      const charged = res?.request?.creditsCharged ?? cost;
      setCredits(Math.max(0, credits - charged));
      recordActivity(
        { type: 'custom_story_generated', hskLevel: finalHskLevel },
        {
          dedupeKey: `custom_story_generated:${res?.request?.id ?? Date.now()}`,
          dedupeWindowMs: 24 * 60 * 60_000,
        },
      );
      pushFlash('info', 'Your story is queued. You can keep browsing while it generates.');
      navigate(languagePath(language, '/custom/stories'));
    } catch (err) {
      if (err instanceof ApiError) {
        const fields = err.fields || {};
        setFieldErrors(fields);
        if (fields.credits && fields.credits.length > 0) {
          pushFlash(
            'error',
            `You don't have enough credits to generate this story. You need ${cost} credits for a ${selectedLength.label} story.`,
          );
          try {
            const res = await api.customRequests(10);
            if (typeof res.credits === 'number') setCredits(res.credits);
          } catch {
            /* keep current balance */
          }
        } else if (fields.terms_accepted && fields.terms_accepted.length > 0) {
          pushFlash(
            'error',
            'Please review and accept the Terms of Service before generating a custom story.',
          );
        } else if (Object.keys(fields).length === 0) {
          setSubmitError(err.message || 'Could not queue story generation. Please try again.');
        }
      } else {
        setSubmitError(errorMessage(err) || 'Could not queue story generation. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  const promptField = (
    <>
      <div className="fieldset mb-2">
        <label htmlFor="custom-story-prompt">
          <span className="label mb-1">
            {kind === 'known_words' ? 'Story prompt (optional)' : 'Story prompt'}
          </span>
          <textarea
            id="custom-story-prompt"
            name="custom_story[prompt]"
            rows={kind === 'known_words' ? 3 : 4}
            maxLength={2000}
            placeholder={
              language === 'ru'
                ? 'A story about a student who gets lost in Moscow and makes a new friend.'
                : language === 'es'
                  ? 'A story about a student who gets lost in Madrid and makes a new friend.'
                  : language === 'fr'
                    ? 'A story about a student who gets lost in Paris and makes a new friend.'
                    : 'A story about a student who gets lost in Beijing and makes a new friend.'
            }
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            className={`w-full textarea ${errPrompt?.length ? 'textarea-error' : ''}`}
          />
        </label>
        <FieldError id="custom-story-prompt-error" messages={errPrompt} />
      </div>
      <p className="-mt-3 text-xs leading-relaxed text-base-content/55">
        {kind === 'known_words'
          ? 'Optional: describe the scene or situation. Leave blank and we will invent one using your selected words.'
          : `Describe the characters, setting, or situation. We'll keep the language within your chosen ${levelScheme} level.`}
      </p>
    </>
  );

  return (
    <AppShell activeNav="library">
      <div id="custom-story-page" className="space-y-6 py-1">
        <CustomStoryHeader credits={credits} />

        {accepted ? (
          <>
            {loadError && (
              <div
                id="custom-load-error"
                role="alert"
                className="flex items-start gap-2.5 rounded-2xl border border-error/30 bg-error/10 px-3 py-2.5 text-xs leading-relaxed text-error"
              >
                <Icon name="hero-exclamation-circle" className="mt-0.5 size-4 shrink-0" />
                <span className="min-w-0 flex-1">{loadError}</span>
                <button
                  type="button"
                  id="custom-load-retry"
                  onClick={() => void load()}
                  className="shrink-0 rounded-full border border-error/40 bg-base-100/40 px-3 py-1.5 text-xs font-semibold text-error"
                >
                  Retry
                </button>
              </div>
            )}

            {insufficientCredits && (
              <div
                id="custom-credits-notice"
                className="flex items-start gap-2.5 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-xs leading-relaxed text-amber-800 dark:text-amber-200"
              >
                <Icon name="hero-bolt" className="mt-0.5 size-4 shrink-0" />
                <span>
                  You need {cost} credits for a {selectedLength.label} story (≈{' '}
                  {selectedLengthTokens} tokens at {options.creditCostPerToken}{' '}
                  {options.creditCostPerToken === 1 ? 'credit' : 'credits'} per token). Choose a
                  shorter length or ask an administrator to add credits to your account.
                </span>
              </div>
            )}

            {noKnownWords && (
              <div
                id="custom-no-words-notice"
                className="flex items-start gap-2.5 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-xs leading-relaxed text-amber-800 dark:text-amber-200"
              >
                <Icon name="hero-rectangle-stack" className="mt-0.5 size-4 shrink-0" />
                <span>
                  No saved words in {selectedTagsLabel}. Pick different tags or save words to
                  your word list first.
                </span>
              </div>
            )}

            <section
              id="custom-details-step"
              className="rounded-3xl border border-base-300/70 bg-base-200/40 p-4 shadow-sm sm:p-5"
            >
              <div className="flex items-center justify-between gap-2">
                <Link
                  to={languagePath(language, '/custom')}
                  id="custom-details-back"
                  className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-base-300/70 bg-base-100/50 px-3.5 py-2 text-xs font-semibold text-base-content/70 transition-colors hover:bg-base-200"
                >
                  <Icon name="hero-arrow-left" className="size-4" />
                  Back
                </Link>
                <p className="text-right text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-base-content/50 sm:text-xs">
                  Step 2 of 3
                </p>
              </div>

              <div className="mt-3 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-semibold leading-tight tracking-tight">
                    {detailsHeading(kind)}
                  </h2>
                  <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[0.65rem] font-semibold text-primary">
                    {kindLabel(kind)}
                  </span>
                </div>
                <p className="text-sm leading-relaxed text-base-content/60">
                  {detailsSubheading(kind, language)}
                </p>
              </div>

              <form
                id="custom-story-form"
                onSubmit={onSubmit}
                noValidate
                className="mt-4 space-y-5"
              >
                <div className="fieldset mb-2">
                  <label htmlFor="custom-story-title">
                    <span className="label mb-1">Story name (optional)</span>
                    <input
                      type="text"
                      id="custom-story-title"
                      name="custom_story[title]"
                      maxLength={200}
                      placeholder={
                        language === 'ru'
                          ? 'Моя поездка в Москву'
                          : language === 'es'
                            ? 'Mi viaje a Madrid'
                            : language === 'fr'
                              ? 'Mon voyage à Paris'
                              : 'My trip to Beijing / 我的旅行'
                      }
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className={`w-full input ${errTitle?.length ? 'input-error' : ''}`}
                    />
                  </label>
                  <FieldError id="custom-story-title-error" messages={errTitle} />
                </div>
                <p className="-mt-3 text-xs leading-relaxed text-base-content/55">
                  Give your story a name, or leave blank and we'll choose one.
                </p>

                {(kind === 'prompt' || kind === 'known_words') && promptField}

                {kind === 'word_list' && (
                  <>
                    <div className="fieldset mb-2">
                      <label htmlFor="custom-word-list">
                        <span className="label mb-1">Word list</span>
                        <textarea
                          id="custom-word-list"
                          name="custom_story[word_list]"
                          rows={3}
                          placeholder={
                            language === 'ru'
                              ? 'привет, мама, папа'
                              : language === 'es'
                                ? 'hola, madre, casa'
                                : language === 'fr'
                                  ? 'bonjour, mère, maison'
                                  : '你好，学习，朋友'
                          }
                          value={wordListText}
                          onChange={(e) => setWordListText(e.target.value)}
                          className={`w-full textarea ${errWordList?.length ? 'textarea-error' : ''}`}
                        />
                      </label>
                      <FieldError id="custom-word-list-error" messages={errWordList} />
                    </div>
                    <p id="custom-word-list-help" className="-mt-3 text-xs leading-relaxed text-base-content/55">
                      {isChinese
                        ? 'Separate Chinese words or phrases with spaces, commas or new lines. Add as many as you like — phrases built from HSK words (like 对了) are welcome. Words we don\'t recognize are discarded and listed below. We treat the list as a vocabulary pool and weave in as many as fit your chosen HSK level; higher-level words may be used less or skipped.'
                        : `Separate ${targetName} words or phrases with spaces, commas or new lines. Add as many as you like — phrases built from ${targetName} dictionary words are welcome. Words we don't recognize are discarded and listed below. We treat the list as a vocabulary pool and weave in as many as fit your chosen ${levelScheme} level; higher-level words may be used less or skipped.`}
                    </p>
                    {validation && (
                      <p
                        id="custom-word-list-recognized"
                        className="-mt-3 text-xs leading-relaxed text-base-content/55"
                      >
                        {recognized.length} recognized word(s)
                      </p>
                    )}
                  </>
                )}

                {usesMyWordList && (
                  <div
                    id="custom-word-list-picker"
                    className="space-y-3 rounded-2xl border border-base-300/70 bg-base-100/40 p-3.5"
                  >
                    <div className="fieldset mb-0" id="custom-word-tags">
                      <span className="label mb-1">Word list tags</span>
                      <div
                        id="custom-word-tag-filters"
                        className="flex flex-wrap gap-1.5"
                        role="group"
                        aria-label="Filter saved words by tags"
                      >
                        <button
                          type="button"
                          id="custom-word-tag-all"
                          onClick={clearWordTagFilter}
                          aria-pressed={
                            !effectiveTagFilter.untagged &&
                            effectiveTagFilter.tagIds.length === 0
                          }
                          className={[
                            'inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors',
                            !effectiveTagFilter.untagged &&
                            effectiveTagFilter.tagIds.length === 0
                              ? 'border-primary bg-primary text-primary-content'
                              : 'border-base-300/70 bg-base-200/50 text-base-content/70 hover:bg-base-300 hover:text-base-content',
                          ].join(' ')}
                        >
                          All tags ({knownWordRows.length})
                        </button>
                        {sortedTags.map((tag) => {
                          const active =
                            !effectiveTagFilter.untagged &&
                            effectiveTagFilter.tagIds.includes(tag.id);
                          const count = tagCounts.counts.get(tag.id) || 0;
                          return (
                            <button
                              key={tag.id}
                              type="button"
                              id={`custom-word-tag-${tag.id}`}
                              onClick={() => toggleWordTag(tag.id)}
                              aria-pressed={active}
                              className={[
                                'inline-flex min-h-10 items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors',
                                active
                                  ? 'border-primary bg-primary text-primary-content'
                                  : `border-transparent ${tagChipClass(tag)}`,
                              ].join(' ')}
                            >
                              <Icon name="hero-tag" className="size-3" />
                              <span className="truncate max-w-[10rem]">{tag.name}</span>
                              <span className="rounded-full bg-base-300/50 px-1.5 py-0.5 text-[0.62rem] tabular-nums">
                                {count}
                              </span>
                            </button>
                          );
                        })}
                        {tagCounts.untagged > 0 && (
                          <button
                            type="button"
                            id="custom-word-tag-untagged"
                            onClick={toggleUntaggedWords}
                            aria-pressed={effectiveTagFilter.untagged}
                            className={[
                              'inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors',
                              effectiveTagFilter.untagged
                                ? 'border-primary bg-primary text-primary-content'
                                : 'border-base-300/70 bg-base-200/50 text-base-content/70 hover:bg-base-300 hover:text-base-content',
                            ].join(' ')}
                          >
                            Untagged ({tagCounts.untagged})
                          </button>
                        )}
                      </div>
                      {!effectiveTagFilter.untagged &&
                        effectiveTagFilter.tagIds.length >= 2 && (
                          <div
                            id="custom-word-tag-match"
                            className="mt-2 flex items-center gap-1.5"
                            role="group"
                            aria-label="Tag match mode"
                          >
                            <span className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-base-content/50">
                              Match
                            </span>
                            {(['any', 'all'] as const).map((mode) => {
                              const active = effectiveTagFilter.match === mode;
                              return (
                                <button
                                  key={mode}
                                  type="button"
                                  id={`custom-word-tag-match-${mode}`}
                                  onClick={() => setWordTagMatch(mode)}
                                  aria-pressed={active}
                                  className={[
                                    'min-h-10 rounded-xl border px-3 py-1.5 text-xs font-semibold capitalize transition-colors',
                                    active
                                      ? 'border-primary bg-primary text-primary-content'
                                      : 'border-base-300/70 bg-base-200/50 text-base-content/70 hover:bg-base-300 hover:text-base-content',
                                  ].join(' ')}
                                >
                                  {mode}
                                </button>
                              );
                            })}
                          </div>
                        )}
                    </div>

                    <div
                      id="custom-known-words-info"
                      className="flex items-start gap-2.5 rounded-xl border border-base-300/70 bg-base-200/40 px-3 py-2.5 text-xs leading-relaxed text-base-content/70"
                    >
                      <Icon
                        name="hero-check-badge"
                        className="mt-0.5 size-4 shrink-0 text-primary"
                      />
                      <span>
                        {knownWordsCount > 0
                          ? kind === 'known_words'
                            ? `Using ${knownWordsCount} word(s) from ${selectedTagsLabel}. Auto level: ${levelLabel(
                                language,
                                autoKnownLevel,
                              )} (average of the selected words). The story will draw only from these words.`
                            : `Using ${knownWordsCount} word(s) from ${selectedTagsLabel} as preferred vocabulary. These words will be passed to the story generator and given preference when they fit.`
                          : `No saved words in ${selectedTagsLabel}. Pick different tags or save words from the reader or vocabulary list first.`}
                      </span>
                    </div>
                    <FieldError id="custom-hsk-level-error" messages={errHsk} />

                    {knownWordsCount > 0 && (
                      <div id="custom-known-words-preview" className="flex flex-wrap gap-1">
                        {selectedKnownRows.slice(0, 12).map((row) => (
                          <span
                            key={row.entry.id}
                            className="font-cjk rounded-md bg-base-100/70 px-1.5 py-0.5 text-[0.7rem] text-base-content/70 ring-1 ring-base-300/60"
                          >
                            {row.entry.simplified}
                          </span>
                        ))}
                        {knownWordsCount > 12 && (
                          <span className="self-center text-[0.7rem] text-base-content/45">
                            +{knownWordsCount - 12} more
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <fieldset className="space-y-2">
                  <legend className="label mb-1 px-0 text-sm font-medium text-base-content/80">
                    Story / Dialogue
                  </legend>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <label
                      htmlFor="custom-format-story"
                      className={[
                        'flex cursor-pointer items-start gap-3 rounded-2xl border p-3 transition-colors',
                        format === 'story'
                          ? 'border-primary/50 bg-primary/10'
                          : 'border-base-300/70 bg-base-100/40 hover:border-base-300 hover:bg-base-200/60',
                      ].join(' ')}
                    >
                      <input
                        type="radio"
                        id="custom-format-story"
                        name="custom_story[format]"
                        value="story"
                        checked={format === 'story'}
                        onChange={() => setFormat('story')}
                        className="mt-0.5 size-4 accent-primary"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium text-base-content">Story</span>
                        <span className="mt-0.5 block text-xs leading-relaxed text-base-content/55">
                          A single-narrator narrative story.
                        </span>
                      </span>
                    </label>

                    <label
                      htmlFor="custom-format-dialogue"
                      className={[
                        'flex cursor-pointer items-start gap-3 rounded-2xl border p-3 transition-colors',
                        format === 'dialogue'
                          ? 'border-primary/50 bg-primary/10'
                          : 'border-base-300/70 bg-base-100/40 hover:border-base-300 hover:bg-base-200/60',
                      ].join(' ')}
                    >
                      <input
                        type="radio"
                        id="custom-format-dialogue"
                        name="custom_story[format]"
                        value="dialogue"
                        checked={format === 'dialogue'}
                        onChange={() => setFormat('dialogue')}
                        className="mt-0.5 size-4 accent-primary"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium text-base-content">
                          Dialogue
                        </span>
                        <span className="mt-0.5 block text-xs leading-relaxed text-base-content/55">
                          Characters talk together, with distinct voices matched to their roles.
                        </span>
                      </span>
                    </label>
                  </div>
                  {errFormat && errFormat.length > 0 && (
                    <p id="custom-format-error" className="text-sm text-error">
                      {errFormat[0]}
                    </p>
                  )}
                </fieldset>

                <div className="grid gap-4 sm:grid-cols-2">
                  {kind === 'known_words' ? (
                    <div className="fieldset mb-2">
                      <span className="label mb-1">Story level (auto)</span>
                      <div
                        id="custom-auto-level"
                        className="flex min-h-11 items-center gap-2 rounded-lg border border-base-300/70 bg-base-100/40 px-3 py-2 text-sm text-base-content/75"
                      >
                        <Icon name="hero-sparkles" className="size-4 shrink-0 text-primary" />
                        <span>
                          Auto · {levelLabel(language, autoKnownLevel)}
                          <span className="ml-1 text-xs text-base-content/50">
                            (average of words)
                          </span>
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="fieldset mb-2">
                      <label htmlFor="custom-hsk-level">
                        <span className="label mb-1">{levelPreferenceLabel(language)}</span>
                        <select
                          id="custom-hsk-level"
                          name="custom_story[hsk_level]"
                          value={hskLevel}
                          onChange={(e) => setHskLevel(Number(e.target.value))}
                          className="w-full select"
                        >
                          {languageLevels(language).map((level) => (
                            <option key={level} value={level}>
                              {levelLabel(language, level)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <FieldError id="custom-hsk-level-error" messages={errHsk} />
                    </div>
                  )}

                  <div className="fieldset mb-2">
                    <label htmlFor="custom-voice">
                      <span className="label mb-1">Main voice</span>
                      <select
                        id="custom-voice"
                        name="custom_story[voice]"
                        value={voice}
                        onChange={(e) => setVoice(e.target.value)}
                        className="w-full select"
                      >
                        {options.voices.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <FieldError id="custom-voice-error" messages={errVoice} />
                  </div>
                </div>
                <p className="-mt-3 text-xs leading-relaxed text-base-content/55">
                  The main voice narrates the story. Character voices are chosen randomly and
                  matched to the role's gender where possible.
                </p>

                <fieldset className="space-y-2" id="custom-story-length">
                  <legend className="label mb-1 px-0 text-sm font-medium text-base-content/80">
                    Story length
                  </legend>
                  <div
                    id="custom-story-length-options"
                    className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4"
                  >
                    {STORY_LENGTH_OPTIONS.map((option) => {
                      const tokens = clampStoryTokens(
                        storyLengthTokens(option.id, lengthBounds),
                        lengthBounds,
                      );
                      const lengthCost = tokens * options.creditCostPerToken;
                      const selected = storyLength === option.id;
                      return (
                        <label
                          key={option.id}
                          htmlFor={`custom-story-length-${option.id}`}
                          className={[
                            'flex cursor-pointer flex-col gap-1.5 rounded-2xl border p-3 transition-colors',
                            selected
                              ? 'border-primary/50 bg-primary/10'
                              : 'border-base-300/70 bg-base-100/40 hover:border-base-300 hover:bg-base-200/60',
                          ].join(' ')}
                        >
                          <span className="flex items-center gap-2">
                            <input
                              type="radio"
                              id={`custom-story-length-${option.id}`}
                              name="custom_story[length]"
                              value={option.id}
                              checked={selected}
                              onChange={() => setStoryLength(option.id)}
                              className="size-4 accent-primary"
                            />
                            <span className="text-sm font-semibold text-base-content">
                              {option.label}
                            </span>
                          </span>
                          <span className="text-xs font-medium text-base-content/70">
                            {option.paragraphs}
                          </span>
                          <span className="text-[0.7rem] leading-relaxed text-base-content/55">
                            {option.description}
                          </span>
                          <span className="mt-auto flex flex-wrap items-center gap-1 pt-1 text-[0.68rem] font-semibold text-primary">
                            <span id={`custom-story-length-tokens-${option.id}`}>
                              ≈ {tokens} tokens
                            </span>
                            <span className="text-base-content/30">·</span>
                            <span id={`custom-story-length-cost-${option.id}`}>
                              {lengthCost} {lengthCost === 1 ? 'credit' : 'credits'}
                            </span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                  <FieldError id="custom-max-story-tokens-error" messages={errMaxTokens} />
                  <p className="text-xs leading-relaxed text-base-content/55">
                    Pick the approximate length. The token estimate is reserved from your credits
                    when you generate; unused credits are refunded once the story is ready.
                  </p>
                </fieldset>

                {hskHint && (
                  <div
                    id="custom-hsk-suggestion"
                    className="flex items-start gap-2.5 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-xs leading-relaxed text-amber-800 dark:text-amber-200"
                  >
                    <Icon name="hero-light-bulb" className="mt-0.5 size-4 shrink-0" />
                    <span>
                      Your word list includes words above {levelLabel(language, hskHint.selectedLevel)} (e.g.{' '}
                      {hskHint.aboveWords.slice(0, 4).join(isChinese ? '、' : ', ')}). Consider choosing{' '}
                      {levelLabel(language, hskHint.suggestedLevel)} or higher — at{' '}
                      {levelLabel(language, hskHint.selectedLevel)} the story will still generate,
                      but it will use fewer of the words you provided.
                    </span>
                  </div>
                )}

                {kind !== 'known_words' && (
                  <fieldset className="space-y-2">
                    <legend className="label mb-1 px-0 text-sm font-medium text-base-content/80">
                      Vocabulary preference
                    </legend>
                    <div className="grid gap-2">
                      {vocabOptions.map((option) => (
                        <label
                          key={option.value}
                          htmlFor={`custom-vocab-preference-${option.value}`}
                          className={[
                            'flex cursor-pointer items-start gap-3 rounded-2xl border p-3 transition-colors',
                            vocabPreference === option.value
                              ? 'border-primary/50 bg-primary/10'
                              : 'border-base-300/70 bg-base-100/40 hover:border-base-300 hover:bg-base-200/60',
                          ].join(' ')}
                        >
                          <input
                            type="radio"
                            id={`custom-vocab-preference-${option.value}`}
                            name="custom_story[vocab_preference]"
                            value={option.value}
                            checked={vocabPreference === option.value}
                            onChange={() => setVocabPreference(option.value)}
                            className="mt-0.5 size-4 accent-primary"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-medium text-base-content">
                              {option.label}
                              {option.value === 'my_words' && (
                                <span className="ml-1 rounded-full bg-base-200 px-1.5 py-0.5 text-[0.65rem] font-semibold tabular-nums text-base-content/60">
                                  {myWordsCount}
                                </span>
                              )}
                            </span>
                            <span className="mt-0.5 block text-xs leading-relaxed text-base-content/55">
                              {option.description}
                            </span>
                          </span>
                        </label>
                      ))}
                    </div>
                    {errVocab && errVocab.length > 0 && (
                      <p id="custom-vocab-preference-error" className="text-sm text-error">
                        {errVocab[0]}
                      </p>
                    )}
                  </fieldset>
                )}

                {errKind && errKind.length > 0 && (
                  <p id="custom-kind-error" className="text-sm text-error">
                    {errKind[0]}
                  </p>
                )}

                {kind === 'word_list' && unrecognized.length > 0 && (
                  <div
                    id="custom-unrecognized-words"
                    className="rounded-2xl border border-base-300/70 bg-base-100/40 px-3 py-2.5 text-xs leading-relaxed text-base-content/65"
                  >
                    <p className="font-semibold text-base-content/75">Unrecognized words</p>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {unrecognized.map((word, i) => (
                        <span
                          key={`${word}-${i}`}
                          className="font-cjk rounded-md bg-base-200 px-1.5 py-0.5 text-[0.7rem] text-base-content/70 ring-1 ring-base-300/60"
                        >
                          {word}
                        </span>
                      ))}
                    </div>
                    <p className="mt-1.5 text-[0.7rem] text-base-content/50">
                      These words aren't in the {isChinese ? 'HSK' : targetName} dictionary and
                      will be discarded when you generate the story.
                    </p>
                  </div>
                )}

                {submitError && (
                  <p
                    id="custom-submit-error"
                    role="alert"
                    className="flex items-start gap-2 rounded-2xl border border-error/30 bg-error/10 px-3 py-2.5 text-xs leading-relaxed text-error"
                  >
                    <Icon name="hero-exclamation-circle" className="mt-0.5 size-4 shrink-0" />
                    <span>{submitError}</span>
                  </p>
                )}

                <div className="flex flex-col gap-3 border-t border-base-300/60 pt-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1">
                    <p id="custom-cost-summary" className="text-xs font-medium text-base-content/70">
                      {selectedLength.label} · ≈ {selectedLengthTokens} tokens · {cost}{' '}
                      {cost === 1 ? 'credit' : 'credits'}
                    </p>
                    <p className="text-xs leading-relaxed text-base-content/50">
                      Stories are AI-generated, verified automatically, and shared to the community
                      gallery once approved.
                    </p>
                  </div>
                  <button
                    type="submit"
                    id="custom-story-submit"
                    disabled={disableSubmit}
                    aria-disabled={disableSubmit ? 'true' : 'false'}
                    className={[
                      'inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-content shadow-sm transition-transform duration-150',
                      disableSubmit
                        ? 'cursor-not-allowed opacity-50'
                        : 'hover:brightness-105 active:scale-95',
                    ].join(' ')}
                  >
                    <Icon name="hero-sparkles" className="size-4" />
                    Generate story
                  </button>
                </div>
              </form>
            </section>
          </>
        ) : (
          <CustomTermsGate onAccepted={accept} />
        )}
      </div>
    </AppShell>
  );
}
