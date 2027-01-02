import { Link } from 'react-router-dom';
import { Icon } from '../Icon';
import { PlecoLink } from '../PlecoLink';
import { useApp, type WordStatus } from '../../lib/store';
import { languagePath, languageConfig } from '../../lib/languages';

export interface WordSheetData {
  tokenKey: string;
  sentenceId: number | null;
  entryId: number | null;
  /** Canonical simplified surface used for Pleco and stored lookups. */
  surface: string;
  /** Display-only surface (honours the Simplified/Traditional preference). */
  displaySurface?: string;
  pinyin: string;
  hskLevel: number | null;
  definitions: string[];
}

export type MarkStatus = 'learning' | 'known' | 'needs_practice';

function statusLabel(status: string): string {
  switch (status) {
    case 'known':
      return 'Known';
    case 'saved':
      return 'Saved';
    case 'learning':
      return 'Learning';
    case 'needs_practice':
      return 'Needs practice';
    default:
      return 'Not saved yet';
  }
}

const MARK_BUTTON_BASE =
  'min-h-11 rounded-xl border px-2 py-2 text-xs font-semibold transition-colors duration-150';
const MARK_BUTTON_INACTIVE =
  'border-base-300 bg-base-200/60 text-base-content/75 hover:bg-base-300 hover:text-base-content';

function markButtonClass(active: boolean, activeClasses: string): string {
  return [MARK_BUTTON_BASE, active ? activeClasses : MARK_BUTTON_INACTIVE].join(' ');
}

export interface WordSheetProps {
  wordSheet: WordSheetData;
  signedIn: boolean;
  status: WordStatus | 'new';
  onClose: () => void;
  onMark: (status: MarkStatus) => void;
}

/** Port of `ReaderComponents.word_sheet/1` + `.WordMarking` hook behavior. */
export function WordSheet({ wordSheet, signedIn, status, onClose, onMark }: WordSheetProps) {
  const { language } = useApp();
  const config = languageConfig(language);
  const hasEntry = wordSheet.entryId != null;
  const displaySurface = wordSheet.displaySurface || wordSheet.surface;

  return (
    <div
      id="word-sheet"
      data-entry-id={wordSheet.entryId ?? undefined}
      data-token-id={wordSheet.tokenKey}
      role="dialog"
      aria-modal="true"
      aria-labelledby="word-sheet-surface"
      className="fixed inset-0 z-40 flex items-end justify-center"
    >
      <button
        type="button"
        id="word-sheet-backdrop"
        onClick={onClose}
        aria-label="Close"
        className="absolute inset-0 bg-black/50 backdrop-blur-[2px]"
      ></button>

      <div className="relative w-full max-w-2xl rounded-t-3xl border-t border-base-300/70 bg-base-100 px-5 pb-[max(1.25rem,var(--bf-safe-bottom))] pt-3 shadow-2xl">
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-base-300"></div>

        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h2 id="word-sheet-surface" className="font-cjk text-3xl font-semibold leading-tight">
                {language === 'zh' && config.features.tones ? (
                  <PlecoLink
                    id="word-sheet-pleco"
                    word={wordSheet.surface}
                    pinyin={wordSheet.pinyin}
                    ariaLabel={`Open ${displaySurface} in Pleco`}
                    className="inline-flex items-baseline gap-1.5 underline-offset-4 transition-colors hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  >
                    {displaySurface}
                  </PlecoLink>
                ) : (
                  displaySurface
                )}
              </h2>
              {config.features.readingAid && (
                <span id="word-sheet-pinyin" className="text-base text-base-content/65">
                  {wordSheet.pinyin}
                </span>
              )}
              {wordSheet.hskLevel != null && (
                <span
                  id="word-sheet-hsk"
                  className="rounded-full bg-primary/15 px-2.5 py-0.5 text-xs font-semibold text-primary"
                >
                  {config.levelLabel(wordSheet.hskLevel)}
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            id="word-sheet-close"
            onClick={onClose}
            aria-label="Close word details"
            className="flex size-10 shrink-0 items-center justify-center rounded-full bg-base-200/70 text-base-content/70 transition-colors hover:bg-base-300 hover:text-base-content"
          >
            <Icon name="hero-x-mark" className="size-5" />
          </button>
        </div>

        <div
          id="word-sheet-definitions"
          className="mt-4 space-y-1 text-sm leading-relaxed text-base-content/85"
        >
          {wordSheet.definitions.map((definition, index) => (
            <p key={index}>{definition}</p>
          ))}
          {wordSheet.definitions.length === 0 && (
            <p id="word-sheet-no-definition" className="text-base-content/55">
              No definition available.
            </p>
          )}
        </div>

        <p
          id="word-sheet-status"
          className="mt-3 text-xs font-medium uppercase tracking-[0.14em] text-base-content/50"
        >
          {statusLabel(status)}
        </p>

        {signedIn && hasEntry ? (
          <div className="mt-4 grid grid-cols-3 gap-2">
            <button
              type="button"
              id="mark-learning-button"
              onClick={(event) => {
                event.stopPropagation();
                onMark('learning');
              }}
              data-mark-word-status="learning"
              aria-pressed={status === 'learning' ? 'true' : 'false'}
              className={markButtonClass(
                status === 'learning',
                'border-primary bg-primary text-primary-content',
              )}
            >
              Learning
            </button>
            <button
              type="button"
              id="mark-known-button"
              onClick={(event) => {
                event.stopPropagation();
                onMark('known');
              }}
              data-mark-word-status="known"
              aria-pressed={status === 'known' ? 'true' : 'false'}
              className={markButtonClass(
                status === 'known',
                'border-success bg-success text-success-content',
              )}
            >
              Known
            </button>
            <button
              type="button"
              id="mark-needs-practice-button"
              onClick={(event) => {
                event.stopPropagation();
                onMark('needs_practice');
              }}
              data-mark-word-status="needs_practice"
              aria-pressed={status === 'needs_practice' ? 'true' : 'false'}
              className={markButtonClass(
                status === 'needs_practice',
                'border-warning bg-warning text-warning-content',
              )}
            >
              Practice
            </button>
          </div>
        ) : signedIn ? (
          <p
            id="word-sheet-no-entry"
            className="mt-4 rounded-xl bg-base-200/60 px-3 py-2.5 text-sm text-base-content/65"
          >
            This word isn't in the dictionary yet.
          </p>
        ) : (
          <div
            id="word-sheet-sign-in"
            className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/10 px-3 py-2.5"
          >
            <p className="text-sm text-base-content/75">
              Sign in to save words and track progress.
            </p>
            <Link
              id="word-sheet-sign-in-link"
              to={languagePath(language, '/users/log-in')}
              className="shrink-0 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-content transition-opacity hover:opacity-90"
            >
              Sign in
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
