import { Link } from 'react-router-dom';
import { Brand } from '../Brand';
import { Icon } from '../Icon';
import { useApp } from '../../lib/store';
import { languagePath } from '../../lib/languages';

/** Shared header for the three custom-story wizard steps. */
export function CustomStoryHeader({ credits }: { credits: number }) {
  const { language } = useApp();
  return (
    <header className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <Brand id="custom-brand" size="sm" to={languagePath(language, '/')} />
        <div className="flex shrink-0 items-center gap-1.5">
          <span
            id="custom-credits-balance"
            className="flex min-h-9 items-center gap-1 rounded-full border border-base-300/70 bg-base-200/60 px-2.5 py-1.5 text-[0.68rem] font-semibold text-base-content/75 sm:min-h-11 sm:gap-1.5 sm:px-3 sm:py-2 sm:text-xs"
          >
            <Icon name="hero-bolt" className="size-3.5 text-primary sm:size-4" />
            Credits: <span className="tabular-nums">{credits}</span>
          </span>
          <Link
            id="custom-community-link"
            to={languagePath(language, '/community')}
            className="flex min-h-9 shrink-0 items-center gap-1 rounded-full border border-base-300/70 bg-base-200/60 px-2.5 py-1.5 text-[0.68rem] font-semibold text-base-content/75 transition-colors hover:bg-base-200 sm:min-h-11 sm:gap-1.5 sm:px-3 sm:py-2 sm:text-xs"
          >
            <Icon name="hero-users" className="size-3.5 sm:size-4" />
            Community
          </Link>
        </div>
      </div>
      <div className="space-y-1">
        <p className="text-[0.65rem] font-semibold uppercase tracking-[0.18em] text-primary">
          Custom stories
        </p>
        <h1 className="text-xl font-semibold leading-tight tracking-tight sm:text-2xl">
          Story / Dialogue creation
        </h1>
        <p className="text-sm leading-relaxed text-base-content/65">
          Choose a starting point, add the details, and generate an original graded story or
          multi-voice dialogue — with narration and word timings.
        </p>
      </div>
    </header>
  );
}
