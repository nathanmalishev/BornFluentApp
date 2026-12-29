/**
 * Small haptics wrapper around @capacitor/haptics.
 *
 * Safe no-op on web/test environments, when the platform is not native, or
 * when the user prefers reduced motion. All calls are fire-and-forget and
 * swallow plugin errors so feedback can never break an interaction.
 */
import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

function hapticsEnabled(): boolean {
  try {
    if (!Capacitor.isNativePlatform()) return false;
    if (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return false;
    }
  } catch {
    return false;
  }
  return true;
}

export function hapticLightImpact(): void {
  if (!hapticsEnabled()) return;
  void Promise.resolve(Haptics.impact({ style: ImpactStyle.Light })).catch(() => undefined);
}

export function hapticSelection(): void {
  if (!hapticsEnabled()) return;
  void Promise.resolve(Haptics.selectionChanged()).catch(() => undefined);
}

export function hapticSuccess(): void {
  if (!hapticsEnabled()) return;
  void Promise.resolve(Haptics.notification({ type: NotificationType.Success })).catch(() => undefined);
}

export function hapticError(): void {
  if (!hapticsEnabled()) return;
  void Promise.resolve(Haptics.notification({ type: NotificationType.Error })).catch(() => undefined);
}

export function hapticForScore(percent: number): void {
  if (percent >= 60) hapticSuccess();
  else hapticError();
}
