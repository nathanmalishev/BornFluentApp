import { Link } from 'react-router-dom';
import { useApp } from '../lib/store';

/** BornFluent brand lockup — mirrors LanguageAppWeb.Layouts.brand/1. */
export function Brand({
  id = 'brand',
  size = 'sm',
  tagline,
  to,
  className = '',
}: {
  id?: string;
  size?: 'sm' | 'lg';
  tagline?: boolean;
  to?: string;
  className?: string;
}) {
  const { languageConfig } = useApp();
  const showTagline = tagline === undefined ? size === 'lg' : tagline;
  const markClass = size === 'lg' ? 'size-14' : 'size-7';
  const wordClass = size === 'lg' ? 'text-4xl' : 'text-xl';
  const dim = size === 'lg' ? '56' : '28';

  const inner = (
    <>
      <img
        src="/images/logo-mark.svg"
        alt=""
        width={dim}
        height={dim}
        className={`shrink-0 rounded-[22%] shadow-sm ${markClass}`}
      />
      <span className="flex min-w-0 flex-col leading-none">
        <span className={`font-serif tracking-tight text-base-content ${wordClass}`}>
          <span className="font-semibold">Born</span>
          <span className="font-bold text-primary">Fluent</span>
        </span>
        {showTagline && (
          <span className="mt-2 text-[0.66rem] font-semibold uppercase tracking-[0.18em] text-base-content/55">
            {languageConfig.ui.brandTagline}
          </span>
        )}
      </span>
    </>
  );

  if (to) {
    return (
      <Link
        id={id}
        to={to}
        aria-label="BornFluent home"
        className={`inline-flex items-center gap-2.5 rounded-xl outline-none transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-primary/60 ${className}`}
      >
        {inner}
      </Link>
    );
  }
  return (
    <span id={id} className={`inline-flex items-center gap-2.5 ${className}`}>
      {inner}
    </span>
  );
}
