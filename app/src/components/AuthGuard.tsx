import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useApp } from '../lib/store';

/** Mirrors LanguageAppWeb.UserAuth.require_authenticated_user/2. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { signedIn, booted } = useApp();
  const location = useLocation();
  if (!booted) return null;
  if (!signedIn) {
    const returnTo = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/users/log-in?return_to=${returnTo}`} replace />;
  }
  return <>{children}</>;
}
