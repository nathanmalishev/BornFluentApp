/**
 * Pleco dictionary deep links.
 *
 * Pleco's documented URL API uses the `plecoapi://` x-callback-url scheme:
 *   plecoapi://x-callback-url/df?hw=<word>&py=<pinyin>&sec=dict
 * Supported on iOS (3.2.5+) and Android (3.2.13+).
 */
import { Capacitor, registerPlugin } from '@capacitor/core';

interface ExternalUrlPlugin {
  openUrl?: (options: { url: string }) => Promise<{ opened?: boolean }>;
}

const ExternalUrl = registerPlugin<ExternalUrlPlugin>('BornFluentAudio');

export const PLEO_APP_STORE_URL =
  'https://apps.apple.com/app/pleco-chinese-dictionary/id341922306';
export const PLEO_PLAY_STORE_URL =
  'https://play.google.com/store/apps/details?id=com.pleco.chinesesystem';

export function plecoWordUrl(simplified: string, pinyin?: string | null): string {
  const hw = String(simplified ?? '').trim();
  const parts = [`hw=${encodeURIComponent(hw)}`];
  const py = String(pinyin ?? '').trim();
  if (py !== '') parts.push(`py=${encodeURIComponent(py)}`);
  parts.push('sec=dict');
  return `plecoapi://x-callback-url/df?${parts.join('&')}`;
}

export function plecoSearchUrl(term: string): string {
  return `plecoapi://x-callback-url/s?q=${encodeURIComponent(String(term ?? '').trim())}`;
}

export function plecoStoreUrl(): string {
  const platform = Capacitor.getPlatform();
  if (platform === 'android') return PLEO_PLAY_STORE_URL;
  if (platform === 'ios') return PLEO_APP_STORE_URL;
  return 'https://www.pleco.com/';
}

/** Opens a word in Pleco; falls back to the app store when Pleco isn't installed. */
export async function openInPleco(
  simplified: string,
  pinyin?: string | null,
): Promise<boolean> {
  const url = plecoWordUrl(simplified, pinyin);
  if (Capacitor.isNativePlatform()) {
    try {
      const res = await ExternalUrl.openUrl?.({ url });
      if (res?.opened) return true;
    } catch {
      /* plugin unavailable or open failed */
    }
    try {
      const store = await ExternalUrl.openUrl?.({ url: plecoStoreUrl() });
      return store?.opened === true;
    } catch {
      return false;
    }
  }
  if (typeof window !== 'undefined') {
    try {
      window.location.href = url;
      return true;
    } catch {
      return false;
    }
  }
  return false;
}
