import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from './Icon';
import { FlashGroup } from './FlashGroup';
import { GlobalMediaBar } from './GlobalMediaBar';
import { SyncConflictDialog } from './SyncConflictDialog';
import { useApp } from '../lib/store';
import { usePlayer } from '../lib/audio/PlayerProvider';
import { hapticLightImpact } from '../lib/haptics';
import { languagePath } from '../lib/languages';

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
  const { signedIn, language, languageConfig, features } = useApp();
  const { entries, snapshot } = usePlayer();
  const accountPath = languagePath(language, signedIn ? '/account' : '/users/log-in');
  const accountActive = activeNav === 'account' && signedIn;
  const link = (path: string) => languagePath(language, path);
  const showMediaBar = !hideNav && entries.length > 0 && !snapshot.ended;

  const mainDefault = [
    'mx-auto w-full max-w-2xl flex-1',
    'px-4 sm:px-6',
    showMediaBar ? 'pt-[5.25rem]' : 'pt-5',
    hideNav ? 'pb-10' : 'pb-32',
  ].join(' ');

  return (
    <div className="app-top-safe min-h-dvh bg-base-100 text-base-content">
      <GlobalMediaBar hidden={hideNav} />
      <div className="flex min-h-dvh flex-col bg-base-100 text-base-content">
        <main id="main-content" className={mainClass || mainDefault}>
          {children}

          {!hideFooter && (
            <footer
              id="site-footer"
              className="mt-10 flex flex-col items-center gap-1 border-t border-base-300/60 py-4 text-center text-xs text-base-content/45"
            >
              <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
                <Link to={link('/rules')} className="transition-colors hover:text-base-content">
                  Rules
                </Link>
                <span aria-hidden="true">·</span>
                <Link to={link('/privacy')} className="transition-colors hover:text-base-content">
                  Privacy
                </Link>
                <span aria-hidden="true">·</span>
                <Link to={link('/terms')} className="transition-colors hover:text-base-content">
                  Terms
                </Link>
                <span aria-hidden="true">·</span>
                <Link to={link('/license')} className="transition-colors hover:text-base-content">
                  License
                </Link>
                <span aria-hidden="true">·</span>
                <Link to={link('/attribution')} className="transition-colors hover:text-base-content">
                  Attribution
                </Link>
                <span aria-hidden="true">·</span>
                <Link to={link('/support')} className="transition-colors hover:text-base-content">
                  Support
                </Link>
                <span aria-hidden="true">·</span>
                <Link to={link('/data-deletion')} className="transition-colors hover:text-base-content">
                  Data deletion
                </Link>
              </div>
              <p>BornFluent · {languageConfig.ui.footerTagline}</p>
            </footer>
          )}
        </main>

        {!hideNav && (
          <nav
            id="bottom-nav"
            aria-label="Primary navigation"
            className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-3"
            style={{ paddingBottom: 'max(0.75rem, var(--bf-safe-bottom))' }}
          >
            <div className="pointer-events-auto flex w-full max-w-md items-stretch gap-1 rounded-[1.75rem] border border-base-300/60 bg-base-100/75 p-1.5 shadow-[0_12px_36px_-12px_rgb(0_0_0/0.55),0_1px_0_0_rgb(255_255_255/0.05)_inset] backdrop-blur-xl backdrop-saturate-150 supports-[backdrop-filter]:bg-base-100/60">
              <NavLink id="nav-library" href={link('/')} icon="hero-book-open" label="Library" active={activeNav === 'library'} />
              <NavLink id="nav-vocab" href={link('/vocab')} icon="hero-rectangle-stack" label="Vocab" active={activeNav === 'vocab'} />
              {features.assessment && (
                <NavLink id="nav-practice" href={link('/practice')} icon="hero-microphone" label="Practice" active={activeNav === 'practice'} />
              )}
              <NavLink
                id="nav-settings"
                href={link('/settings')}
                icon="hero-adjustments-horizontal"
                label="Settings"
                active={activeNav === 'settings'}
              />
              <NavLink id="nav-account" href={accountPath} icon="hero-user-circle" label="Account" active={accountActive} />
            </div>
          </nav>
        )}
      </div>

      <SyncConflictDialog />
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
      onClick={() => hapticLightImpact()}
      aria-current={active ? 'page' : undefined}
      className={[
        'touch-manipulation flex min-h-[3.25rem] flex-1 flex-col items-center justify-center gap-0.5 rounded-[1.35rem] px-1 py-2 text-[0.64rem] font-semibold tracking-tight transition-all duration-100 active:scale-95',
        active
          ? 'bg-primary text-primary-content shadow-md shadow-primary/25'
          : 'text-base-content/55 hover:bg-base-200/60 hover:text-base-content',
      ].join(' ')}
    >
      <Icon name={icon} className={`size-[1.35rem] ${!active ? 'opacity-85' : ''}`} />
      <span className="leading-none">{label}</span>
    </Link>
  );
}
