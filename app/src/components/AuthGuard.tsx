import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useApp } from '../lib/store';
import { languagePath } from '../lib/languages';

/** Mirrors LanguageAppWeb.UserAuth.require_authenticated_user/2. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { signedIn, booted, language } = useApp();
  const location = useLocation();
  if (!booted) return null;
  if (!signedIn) {
    const returnTo = encodeURIComponent(location.pathname + location.search);
    const loginPath = languagePath(language, '/users/log-in');
    return <Navigate to={`${loginPath}?return_to=${returnTo}`} replace />;
  }
  return <>{children}</>;
}
