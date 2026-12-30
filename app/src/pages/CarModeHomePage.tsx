import { Link } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { Icon } from '../components/Icon';
import { languagePath } from '../lib/languages';
import { useApp } from '../lib/store';

/**
 * Car Mode chooser: two large touch targets (Vocab / Stories) so the user can
 * pick what to play hands-free before entering the respective car mode.
 */
export function CarModeHomePage() {
  const { language } = useApp();
  return (
    <AppShell
      activeNav="library"
      hideFooter
      mainClass="mx-auto w-full max-w-2xl flex-1 px-4 pb-32 pt-4 sm:px-6"
    >
      <div id="car-mode-home" className="space-y-6">
        <header className="space-y-2">
          <div className="flex items-center gap-2">
            <Link
              id="car-mode-home-back-link"
              to={languagePath(language, '/')}
              className="flex size-10 shrink-0 items-center justify-center rounded-full border border-base-300/70 bg-base-200/60 text-base-content/70 transition-colors hover:bg-base-300 hover:text-base-content"
              aria-label="Back to library"
            >
              <Icon name="hero-arrow-left" className="size-5" />
            </Link>
            <p className="text-[0.68rem] font-semibold uppercase tracking-[0.2em] text-primary">
              Car mode
            </p>
          </div>
          <h1 id="car-mode-home-title" className="text-2xl font-semibold tracking-tight">
            Choose what to play
          </h1>
          <p className="text-sm leading-relaxed text-base-content/60">
            Hands-free listening with large playback controls — pick vocab or stories.
          </p>
        </header>

        <div className="grid gap-3.5">
          <Link
            id="car-mode-vocab-link"
            to={languagePath(language, '/car-mode/vocab')}
            className="group flex min-h-36 items-center gap-4 rounded-3xl border border-base-300/70 bg-base-200/45 p-5 text-left transition-all duration-150 hover:-translate-y-0.5 hover:border-primary/45 hover:bg-base-200/75 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary">
              <Icon name="hero-bookmark" className="size-7" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-2xl font-semibold tracking-tight">Vocab</span>
              <span className="mt-1 block text-sm leading-relaxed text-base-content/60">
                Play your saved words hands-free.
              </span>
            </span>
            <Icon
              name="hero-chevron-right"
              className="size-6 shrink-0 text-base-content/35 transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
            />
          </Link>

          <Link
            id="car-mode-stories-link"
            to={languagePath(language, '/car-mode/stories')}
            className="group flex min-h-36 items-center gap-4 rounded-3xl border border-base-300/70 bg-base-200/45 p-5 text-left transition-all duration-150 hover:-translate-y-0.5 hover:border-primary/45 hover:bg-base-200/75 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary">
              <Icon name="hero-book-open" className="size-7" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-2xl font-semibold tracking-tight">Stories</span>
              <span className="mt-1 block text-sm leading-relaxed text-base-content/60">
                Listen to graded stories hands-free.
              </span>
            </span>
            <Icon
              name="hero-chevron-right"
              className="size-6 shrink-0 text-base-content/35 transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
            />
          </Link>
        </div>
      </div>
    </AppShell>
  );
}
