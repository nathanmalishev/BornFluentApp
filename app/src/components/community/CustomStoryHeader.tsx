import { Link } from 'react-router-dom';
import { Brand } from '../Brand';
import { Icon } from '../Icon';
import { useApp } from '../../lib/store';
import { languagePath } from '../../lib/languages';

/** Shared header for the three custom-story wizard steps. */
export function CustomStoryHeader({ credits }: { credits: number }) {
  const { language } = useApp();
  return (
    <header className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Brand id="custom-brand" size="sm" to={languagePath(language, '/')} />
            <span className="h-3.5 w-px shrink-0 bg-base-content/20"></span>
            <p className="truncate text-[0.68rem] font-semibold uppercase tracking-[0.2em] text-primary">
              Custom stories
            </p>
          </div>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">
            Story / Dialogue creation
          </h1>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span
            id="custom-credits-balance"
            className="flex min-h-11 items-center gap-1.5 rounded-full border border-base-300/70 bg-base-200/60 px-3 py-2 text-xs font-semibold text-base-content/75"
          >
            <Icon name="hero-bolt" className="size-4 text-primary" />
            Credits: <span className="tabular-nums">{credits}</span>
          </span>
          <Link
            id="custom-community-link"
            to={languagePath(language, '/community')}
            className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-base-300/70 bg-base-200/60 px-3 py-2 text-xs font-semibold text-base-content/75 transition-colors hover:bg-base-200"
          >
            <Icon name="hero-users" className="size-4" />
            Community
          </Link>
        </div>
      </div>
      <p className="text-sm leading-relaxed text-base-content/65">
        Choose a starting point, add the details, and generate an original graded story or
        multi-voice dialogue — with narration and word timings.
      </p>
    </header>
  );
}
