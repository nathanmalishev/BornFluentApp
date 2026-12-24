import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from './Icon';
import { FlashGroup } from './FlashGroup';
import { useApp } from '../lib/store';

export type NavKey = 'library' | 'vocab' | 'practice' | 'settings' | 'account';

/** Port of LanguageAppWeb.Layouts.app/1 — app shell with footer + bottom nav. */
export function AppShell({
  children,
  activeNav,
  hideNav = false,
  hideFooter = false,
  mainClass,
}: {
  children: ReactNode;
  activeNav?: NavKey;
  hideNav?: boolean;
  hideFooter?: boolean;
  mainClass?: string;
}) {
  const { signedIn } = useApp();
  const accountPath = signedIn ? '/account' : '/users/log-in';
  const accountActive = activeNav === 'account' && signedIn;

  const mainDefault = [
    'mx-auto w-full max-w-2xl flex-1',
    'px-4 pt-5 sm:px-6',
    hideNav ? 'pb-10' : 'pb-28',
  ].join(' ');

  return (
    <div className="app-top-safe min-h-dvh bg-base-100 text-base-content">
      <div className="flex min-h-dvh flex-col bg-base-100 text-base-content">
        <main id="main-content" className={mainClass || mainDefault}>
          {children}

          {!hideFooter && (
            <footer
              id="site-footer"
              className="mt-10 flex flex-col items-center gap-1 border-t border-base-300/60 py-4 text-center text-xs text-base-content/45"
            >
              <div className="flex items-center gap-3">
                <Link to="/privacy" className="transition-colors hover:text-base-content">
                  Privacy
                </Link>
                <span aria-hidden="true">·</span>
                <Link to="/terms" className="transition-colors hover:text-base-content">
                  Terms
                </Link>
              </div>
              <p>BornFluent · Mandarin graded reader</p>
            </footer>
          )}
        </main>

        {!hideNav && (
          <nav
            id="bottom-nav"
            aria-label="Primary navigation"
            className="fixed inset-x-0 bottom-0 z-30 border-t border-base-300/70 bg-base-100/90 backdrop-blur-md supports-[backdrop-filter]:bg-base-100/75"
          >
            <div className="mx-auto flex w-full max-w-2xl items-stretch gap-1 px-2 pb-[max(0.5rem,var(--bf-safe-bottom))] pt-1.5">
              <NavLink id="nav-library" href="/" icon="hero-book-open" label="Library" active={activeNav === 'library'} />
              <NavLink id="nav-vocab" href="/vocab" icon="hero-rectangle-stack" label="Vocab" active={activeNav === 'vocab'} />
              <NavLink id="nav-practice" href="/practice" icon="hero-microphone" label="Practice" active={activeNav === 'practice'} />
              <NavLink
                id="nav-settings"
                href="/settings"
                icon="hero-adjustments-horizontal"
                label="Settings"
                active={activeNav === 'settings'}
              />
              <NavLink id="nav-account" href={accountPath} icon="hero-user-circle" label="Account" active={accountActive} />
            </div>
          </nav>
        )}
      </div>

      <FlashGroup />
    </div>
  );
}

function NavLink({
  id,
  href,
  icon,
  label,
  active,
}: {
  id: string;
  href: string;
  icon: string;
  label: string;
  active: boolean;
}) {
  return (
    <Link
      id={id}
      to={href}
      aria-current={active ? 'page' : undefined}
      className={[
        'flex min-h-11 flex-1 flex-col items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-[0.7rem] font-medium transition-colors duration-150',
        active
          ? 'bg-primary/10 text-primary'
          : 'text-base-content/60 hover:bg-base-200/70 hover:text-base-content',
      ].join(' ')}
    >
      <Icon name={icon} className={`size-6 ${!active ? 'opacity-80' : ''}`} />
      <span>{label}</span>
    </Link>
  );
}
