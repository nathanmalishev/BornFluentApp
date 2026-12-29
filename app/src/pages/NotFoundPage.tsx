import { Link } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { useApp } from '../lib/store';
import { languagePath } from '../lib/languages';

export function NotFoundPage() {
  const { language } = useApp();
  return (
    <AppShell hideNav>
      <div className="mx-auto flex min-h-[60svh] max-w-sm flex-col items-center justify-center gap-4 text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">404</p>
        <h1 className="text-2xl font-semibold tracking-tight">Page not found</h1>
        <p className="text-sm text-base-content/70">
          The page you were looking for doesn't exist or has moved.
        </p>
        <Link to={languagePath(language, '/')} className="btn btn-primary">
          Back to library
        </Link>
      </div>
    </AppShell>
  );
}
