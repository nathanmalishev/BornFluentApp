import { useCallback, useEffect, useState } from 'react';
import { useApp } from '../../lib/store';

export const TERMS_STORAGE_KEY = 'bf:custom-terms-accepted';

export function hasLocalTermsAcceptance(): boolean {
  try {
    return (
      localStorage.getItem(TERMS_STORAGE_KEY) === 'true' ||
      sessionStorage.getItem(TERMS_STORAGE_KEY) === 'true'
    );
  } catch {
    return false;
  }
}

export function setLocalTermsAcceptance(): void {
  try {
    localStorage.setItem(TERMS_STORAGE_KEY, 'true');
  } catch {
    /* ignore */
  }
  try {
    sessionStorage.setItem(TERMS_STORAGE_KEY, 'true');
  } catch {
    /* ignore */
  }
}

/**
 * Custom-story terms acceptance: server flag (`user.termsAcceptedAt`) or the
 * local `bf:custom-terms-accepted` acceptance flag (used for guests / when the
 * API has no accept endpoint).
 */
export function useTermsAccepted() {
  const { user } = useApp();
  const [localAccepted, setLocalAccepted] = useState(() => hasLocalTermsAcceptance());

  useEffect(() => {
    if (user?.termsAcceptedAt && !localAccepted) setLocalAccepted(true);
  }, [user?.termsAcceptedAt, localAccepted]);

  const accepted = Boolean(user?.termsAcceptedAt) || localAccepted || hasLocalTermsAcceptance();

  const accept = useCallback(() => {
    setLocalTermsAcceptance();
    setLocalAccepted(true);
  }, []);

  return { accepted, accept };
}
