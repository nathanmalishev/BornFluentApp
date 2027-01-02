import { memo } from 'react';
import {
  fontSizeClass,
  groupSegments,
  showPinyin as showPinyinFor,
  speakerBadgeClass,
  toneClass,
} from '../../lib/readerHelpers';
import type { UserSettings } from '../../lib/settings';
import type { WordStatus } from '../../lib/store';
import type { ReaderSegment } from '../../lib/readerHelpers';
import type { DictionaryIndex } from '../../lib/catalog';
import { sentenceDisplay, tokenDisplay } from '../../lib/script';
import { languageConfig, type LanguageCode } from '../../lib/languages';
import type { SentenceView, TokenView } from './readerModel';

export interface SentenceListProps {
  id?: string;
  sentences: SentenceView[];
  currentSentenceId: number | null;
  settings: UserSettings;
  dictionary: DictionaryIndex;
  statusForEntry: (entryId: number | null) => WordStatus | 'new';
  activeTokenKey: string | null;
  activeSentenceId?: number | null;
  onSentenceClick: (sentence: SentenceView) => void;
  onTokenClick: (sentence: SentenceView, token: TokenView) => void;
  language?: LanguageCode;
}

/** Non-Chinese languages never have a Simplified/Traditional distinction. */
function scriptFor(settings: UserSettings, language: LanguageCode) {
  return language === 'zh' ? settings.script : 'simplified';
}

/** Port of `ReaderComponents.sentence_list/1` + `sentence_block/1`. */
export function SentenceList({
  id = 'reader-sentences',
  sentences,
  currentSentenceId,
  settings,
  dictionary,
  statusForEntry,
  activeTokenKey,
  activeSentenceId = currentSentenceId,
  onSentenceClick,
  onTokenClick,
  language = 'zh',
}: SentenceListProps) {
  return (
    <div id={id} className="space-y-2">
      {sentences.map((sentence) => (
        <SentenceBlock
          key={sentence.id}
          sentence={sentence}
          current={sentence.id === currentSentenceId}
          settings={settings}
          dictionary={dictionary}
          statusForEntry={statusForEntry}
          activeTokenKey={
            activeSentenceId == null || sentence.id === activeSentenceId ? activeTokenKey : null
          }
          onSentenceClick={onSentenceClick}
          onTokenClick={onTokenClick}
          language={language}
        />
      ))}
    </div>
  );
}

const SentenceBlock = memo(function SentenceBlock({
  sentence,
  current,
  settings,
  dictionary,
  statusForEntry,
  activeTokenKey,
  onSentenceClick,
  onTokenClick,
  language,
}: {
  sentence: SentenceView;
  current: boolean;
  settings: UserSettings;
  dictionary: DictionaryIndex;
  statusForEntry: (entryId: number | null) => WordStatus | 'new';
  activeTokenKey: string | null;
  onSentenceClick: (sentence: SentenceView) => void;
  onTokenClick: (sentence: SentenceView, token: TokenView) => void;
  language: LanguageCode;
}) {
  const groups = groupSegments(sentence.segments);
  const speaker = sentence.speaker || 'narrator';
  const showSpeaker = speaker !== '' && speaker !== 'narrator';

  return (
    <div
      id={`sentence-${sentence.id}`}
      onClick={() => onSentenceClick(sentence)}
      data-sentence-id={sentence.id}
      data-chapter-id={sentence.chapterId}
      data-position={sentence.position}
      data-speaker={speaker}
      data-start-ms={sentence.startMs}
      data-end-ms={sentence.endMs}
      data-pause-points={sentence.pausePoints.join(',')}
      data-pause-segments={sentence.pauseSegments
        .map((segment) => `${segment.start_ms}:${segment.end_ms}`)
        .join(',')}
      data-current={current ? 'true' : 'false'}
      className={[
        '-mx-3 cursor-pointer rounded-2xl px-3 py-3 transition-colors duration-200',
        current ? 'bg-base-200/55 ring-1 ring-primary/20' : 'hover:bg-base-200/35',
      ].join(' ')}
    >
      {showSpeaker && (
        <div id={`sentence-${sentence.id}-speaker`} className="mb-1.5">
          <span
            className={[
              'inline-flex items-center rounded-full px-2 py-0.5 font-cjk text-[11px] font-medium tracking-wide',
              speakerBadgeClass(speaker),
            ].join(' ')}
          >
            {speaker}
          </span>
        </div>
      )}

      {sentence.hasTokens ? (
        <div className={['flex flex-wrap items-end gap-x-0.5 gap-y-2', fontSizeClass(settings.fontSize)].join(' ')}>
          {groups.map((group, groupIndex) => (
            <span key={groupIndex} className="inline-flex items-end whitespace-nowrap">
              {group.map((segment, segmentIndex) => (
                <SentenceSegment
                  key={segmentIndex}
                  segment={segment}
                  sentence={sentence}
                  settings={settings}
                  dictionary={dictionary}
                  statusForEntry={statusForEntry}
                  activeTokenKey={activeTokenKey}
                  onTokenClick={onTokenClick}
                  language={language}
                />
              ))}
            </span>
          ))}
        </div>
      ) : (
        <p className={['font-cjk leading-[1.6] tracking-tight', fontSizeClass(settings.fontSize)].join(' ')}>
          {sentenceDisplay(
            { zhText: sentence.zhText, tokens: sentence.tokens },
            dictionary,
            scriptFor(settings, language),
          )}
        </p>
      )}

      {settings.showEnglish && sentence.enText !== '' && (
        <p
          id={`sentence-${sentence.id}-en`}
          className="mt-2 text-sm leading-relaxed text-base-content/60"
        >
          {sentence.enText}
        </p>
      )}
    </div>
  );
});

function SentenceSegment({
  segment,
  sentence,
  settings,
  dictionary,
  statusForEntry,
  activeTokenKey,
  onTokenClick,
  language,
}: {
  segment: ReaderSegment<TokenView>;
  sentence: SentenceView;
  settings: UserSettings;
  dictionary: DictionaryIndex;
  statusForEntry: (entryId: number | null) => WordStatus | 'new';
  activeTokenKey: string | null;
  onTokenClick: (sentence: SentenceView, token: TokenView) => void;
  language: LanguageCode;
}) {
  if (segment.type === 'text') {
    return <span className="whitespace-pre font-cjk leading-[1.35]">{segment.text}</span>;
  }
  const token = segment.token;
  const entry = token.entryId != null ? dictionary.byId.get(token.entryId) ?? null : null;
  const displaySurface = tokenDisplay(
    { surface: segment.surface, entryId: token.entryId },
    entry,
    scriptFor(settings, language),
  );
  return (
    <TokenSpan
      token={token}
      surface={displaySurface}
      sentence={sentence}
      settings={settings}
      status={statusForEntry(token.entryId)}
      active={activeTokenKey === token.key}
      onTokenClick={onTokenClick}
      language={language}
    />
  );
}

function TokenSpan({
  token,
  surface,
  sentence,
  settings,
  status,
  active,
  onTokenClick,
  language,
}: {
  token: TokenView;
  surface: string;
  sentence: SentenceView;
  settings: UserSettings;
  status: WordStatus | 'new';
  active: boolean;
  onTokenClick: (sentence: SentenceView, token: TokenView) => void;
  language: LanguageCode;
}) {
  const config = languageConfig(language);
  const readingAid = config.features.readingAid;
  const showPinyin = readingAid && showPinyinFor(settings.pinyinMode, status, token.pinyin);
  const toneClassValue =
    settings.toneColors && config.features.toneColors
      ? toneClass(token.tone, language)
      : null;

  return (
    <button
      type="button"
      id={`token-${token.key}`}
      onClick={(event) => {
        event.stopPropagation();
        onTokenClick(sentence, token);
      }}
      data-token-id={token.key}
      data-sentence-id={token.sentenceId}
      data-start-ms={token.timed && token.startMs !== null ? token.startMs : undefined}
      data-end-ms={token.timed && token.endMs !== null ? token.endMs : undefined}
      data-word-index={token.wordIndex ?? undefined}
      data-surface={surface}
      data-tone={readingAid ? token.tone ?? undefined : undefined}
      data-status={status}
      data-entry-id={token.entryId ?? undefined}
      data-pinyin={readingAid ? token.pinyin : undefined}
      data-active={active ? 'true' : undefined}
      aria-label={surface}
      className={[
        'group relative inline-flex flex-col items-center rounded-lg px-0.5 align-baseline transition-colors duration-150',
        'hover:bg-base-200/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60',
        'data-[active=true]:bg-primary/20 data-[active=true]:ring-1 data-[active=true]:ring-primary/40',
        status === 'known' && 'bg-success/10',
        status === 'saved' && 'bg-base-300/40',
        status === 'learning' && 'bg-primary/10',
        status === 'needs_practice' && 'bg-warning/15',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {readingAid && (
        <span
          id={`token-${token.key}-pinyin`}
          className={[
            'pointer-events-none block h-[1.15em] w-full overflow-hidden whitespace-nowrap text-center text-[0.4em] font-medium leading-none text-base-content/55 transition-opacity duration-150',
            showPinyin ? 'opacity-100' : 'select-none opacity-0',
          ].join(' ')}
          aria-hidden={showPinyin ? 'false' : 'true'}
        >
          {showPinyin ? token.pinyin : ''}
        </span>
      )}
      <span className={['font-cjk block whitespace-nowrap leading-[1.35]', toneClassValue ?? ''].join(' ')}>
        {surface}
      </span>
    </button>
  );
}

