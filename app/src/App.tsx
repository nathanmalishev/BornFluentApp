import { lazy, Suspense, useEffect, useRef } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { LocalNotifications } from '@capacitor/local-notifications';
import { AppProvider, useApp } from './lib/store';
import { PlayerProvider } from './lib/audio/PlayerProvider';
import { RequireAuth } from './components/AuthGuard';
import { LibraryPage } from './pages/LibraryPage';
import { CommunityPage } from './pages/CommunityPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { VocabPage } from './pages/VocabPage';
import { PracticePage } from './pages/PracticePage';
import { SettingsPage } from './pages/SettingsPage';
import { AccountPage } from './pages/AccountPage';
import { ProgressPage } from './pages/ProgressPage';

// Route-level code splitting keeps secondary screens (reader, tone guess,
// listening, custom stories...) off the initial parse path. Every bottom-nav
// destination (Library, Vocab, Practice, Settings, Account) is imported
// eagerly so tapping a bottom-nav button never waits on a chunk fetch or a
// Suspense fallback; their data refreshes run in the background.
const routeLoaders = {
  reader: () => import('./pages/ReaderPage').then((m) => ({ default: m.ReaderPage })),
  carMode: () => import('./pages/CarModePage').then((m) => ({ default: m.CarModePage })),
  categories: () => import('./pages/CategoriesPage').then((m) => ({ default: m.CategoriesPage })),
  flashcards: () => import('./pages/FlashcardsPage').then((m) => ({ default: m.FlashcardsPage })),
  toneGuess: () => import('./pages/ToneGuessPage').then((m) => ({ default: m.ToneGuessPage })),
  cloze: () => import('./pages/ClozePage').then((m) => ({ default: m.ClozePage })),
  dailyChallenge: () =>
    import('./pages/DailyChallengePage').then((m) => ({ default: m.DailyChallengePage })),
  practiceSetup: () =>
    import('./pages/PracticeSetupPage').then((m) => ({ default: m.PracticeSetupPage })),
  listening: () =>
    import('./pages/ListeningGamePage').then((m) => ({ default: m.ListeningGamePage })),
  numberListen: () =>
    import('./pages/NumberListeningPage').then((m) => ({ default: m.NumberListeningPage })),
  numberSpot: () =>
    import('./pages/NumberSpotPage').then((m) => ({ default: m.NumberSpotPage })),
  customNew: () => import('./pages/CustomNewPage').then((m) => ({ default: m.CustomNewPage })),
  customDetails: () =>
    import('./pages/CustomDetailsPage').then((m) => ({ default: m.CustomDetailsPage })),
  customStories: () =>
    import('./pages/CustomStoriesPage').then((m) => ({ default: m.CustomStoriesPage })),
  legal: () => import('./pages/LegalPage').then((m) => ({ default: m.LegalPage })),
} as const;

type RouteLoaderKey = keyof typeof routeLoaders;

function routeLoaderForPath(path: string): RouteLoaderKey | null {
  const pathname = path.split(/[?#]/)[0] || '/';
  if (pathname === '/') return null;
  if (pathname.startsWith('/stories/')) return 'reader';
  if (pathname === '/car-mode') return 'carMode';
  if (pathname === '/vocab/categories') return 'categories';
  if (pathname === '/vocab/review') return 'flashcards';
  if (pathname === '/vocab/tone-guess') return 'toneGuess';
  if (pathname === '/vocab/cloze') return 'cloze';
  if (pathname === '/vocab/daily') return 'dailyChallenge';
  if (pathname === '/vocab/listen') return 'listening';
  if (pathname === '/vocab/listen/numbers') return 'numberListen';
  if (pathname === '/vocab/listen/numbers/spot') return 'numberSpot';
  if (pathname === '/practice/setup') return 'practiceSetup';
  if (pathname === '/custom') return 'customNew';
  if (pathname.startsWith('/custom/new/')) return 'customDetails';
  if (pathname === '/custom/stories') return 'customStories';
  if (['/privacy', '/terms', '/support', '/data-deletion'].includes(pathname)) return 'legal';
  return null;
}

const preloadedLoaders = new Set<RouteLoaderKey>();
function preloadLoader(key: RouteLoaderKey): void {
  if (preloadedLoaders.has(key)) return;
  preloadedLoaders.add(key);
  void routeLoaders[key]().catch(() => {
    preloadedLoaders.delete(key);
  });
}

export function preloadRoute(path: string): void {
  const key = routeLoaderForPath(path);
  if (key) preloadLoader(key);
}

const ReaderPage = lazy(routeLoaders.reader);
const CarModePage = lazy(routeLoaders.carMode);
const CategoriesPage = lazy(routeLoaders.categories);
const FlashcardsPage = lazy(routeLoaders.flashcards);
const ToneGuessPage = lazy(routeLoaders.toneGuess);
const ClozePage = lazy(routeLoaders.cloze);
const DailyChallengePage = lazy(routeLoaders.dailyChallenge);
const ListeningGamePage = lazy(routeLoaders.listening);
const NumberListeningPage = lazy(routeLoaders.numberListen);
const NumberSpotPage = lazy(routeLoaders.numberSpot);
const PracticeSetupPage = lazy(routeLoaders.practiceSetup);
const CustomNewPage = lazy(routeLoaders.customNew);
const CustomDetailsPage = lazy(routeLoaders.customDetails);
const CustomStoriesPage = lazy(routeLoaders.customStories);
const LegalPage = lazy(routeLoaders.legal);

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

/**
 * Parses `bornfluent://<host><path>?<query>` deep links manually: some
 * WebView URL parsers leave `hostname` empty for non-special schemes.
 */
function parseAppLink(raw: string): { host: string; path: string; params: URLSearchParams } | null {
  const m = /^bornfluent:\/\/([^/?#]*)([^?#]*)(?:\?([^#]*))?(?:#.*)?$/.exec(raw);
  if (m) {
    return { host: (m[1] || '').toLowerCase(), path: m[2] || '/', params: new URLSearchParams(m[3] || '') };
  }
  try {
    const u = new URL(raw);
    if (u.protocol === 'bornfluent:') {
      return { host: (u.hostname || '').toLowerCase(), path: u.pathname || '/', params: new URLSearchParams(u.search) };
    }
  } catch {
    /* ignore */
  }
  return null;
}

/**
 * Deep links: `bornfluent://open?path=/vocab&level=2` (iOS simulator
 * `xcrun simctl openurl`, Android `adb shell am start -a android.intent.action.VIEW`).
 */
function DeepLinkHandler() {
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const parseAndNavigate = (url: string) => {
      const link = parseAppLink(url);
      if (!link) return;
      // Screenshot-harness links are handled by ScreenshotBridge.
      if (link.host === 'screenshot') return;
      const pathParam = link.params.get('path') || link.path || '/';
      const params = new URLSearchParams(link.params);
      params.delete('path');
      const query = params.toString();
      const target = `${pathParam.startsWith('/') ? pathParam : '/' + pathParam}${query ? (pathParam.includes('?') ? '&' : '?') + query : ''}`;
      navigateRef.current(target);
    };
    const handle = CapApp.addListener('appUrlOpen', (event) => {
      if (event.url) parseAndNavigate(event.url);
    });
    // Notification taps navigate to the route stored in `extra.route`
    // (works for warm and cold starts; the app deep link is the fallback).
    const notificationHandle = LocalNotifications.addListener(
      'localNotificationActionPerformed',
      (event) => {
        const extra = event?.notification?.extra as { route?: unknown } | undefined;
        const route = typeof extra?.route === 'string' ? extra.route : null;
        if (route && route.startsWith('/')) {
          navigateRef.current(route);
        }
      },
    );
    // Handle the URL that launched the app (cold start).
    void CapApp.getLaunchUrl()
      .then((res) => {
        if (res?.url) parseAndNavigate(res.url);
      })
      .catch(() => undefined);
    return () => {
      void handle.then((h) => h.remove()).catch(() => undefined);
      void notificationHandle.then((h) => h.remove()).catch(() => undefined);
    };
  }, []);
  return null;
}

/**
 * Test/screenshot harness bridge (enabled only when built with
 * VITE_SCREENSHOT_MODE=1). Lets native screenshot automation drive auth via
 * deep links, e.g. `bornfluent://screenshot?action=login&then=/vocab`.
 */
function ScreenshotBridge() {
  const { login, logout, cacheStoryNow, startVocabDownload, dictionary } = useApp();
  const navigate = useNavigate();
  const appRef = useRef({ login, logout, navigate, cacheStoryNow, startVocabDownload, dictionary });
  appRef.current = { login, logout, navigate, cacheStoryNow, startVocabDownload, dictionary };

  useEffect(() => {
    if ((import.meta as any).env?.VITE_SCREENSHOT_MODE !== '1') return;
    if (!Capacitor.isNativePlatform()) return;
    const run = async (url: string) => {
      const link = parseAppLink(url);
      if (!link || link.host === '') return;
      if (link.host === 'open') {
        // Route launcher: bornfluent://open?path=%2Fvocab%3Fmode%3Dread
        const pathParam = link.params.get('path') || '/';
        const params = new URLSearchParams(link.params);
        params.delete('path');
        const qs = params.toString();
        appRef.current.navigate(
          `${pathParam.startsWith('/') ? pathParam : '/' + pathParam}${qs ? (pathParam.includes('?') ? '&' : '?') + qs : ''}`,
        );
        return;
      }
      if (link.host !== 'screenshot') return;
      const action = link.params.get('action') || '';
      const thenPath = link.params.get('then');
      try {
        if (action === 'login') {
          await appRef.current.login(
            link.params.get('username') || 'demo',
            link.params.get('password') || 'password1234',
          );
        } else if (action === 'logout') {
          await appRef.current.logout();
        } else if (action === 'cacheStory') {
          // Test helper: download + cache a story's audio files (offline feature).
          await appRef.current.cacheStoryNow(Number(link.params.get('storyId') || '1'));
        } else if (action === 'downloadVocab') {
          // Test helper: download a subset of vocabulary audio clips.
          const limit = Math.max(1, Math.min(500, Number(link.params.get('limit') || '25')));
          const keys = appRef.current.dictionary.entries
            .map((e) => e.audioKey)
            .filter((k): k is string => !!k)
            .slice(0, limit);
          await appRef.current.startVocabDownload({ keys });
        }
      } catch (err) {
        console.error('screenshot bridge action failed', err);
      }
      if (thenPath) appRef.current.navigate(thenPath.startsWith('/') ? thenPath : `/${thenPath}`);
    };
    const sub = CapApp.addListener('appUrlOpen', (event) => {
      if (event.url) void run(event.url);
    });
    const Plugin = registerPlugin<{ getScreenshotUrl?: () => Promise<{ url: string }> }>('BornFluentAudio');
    void (async () => {
      try {
        if (Plugin.getScreenshotUrl) {
          const res = await Plugin.getScreenshotUrl();
          if (res?.url) {
            await run(res.url);
            return;
          }
        }
      } catch {
        /* fall back to Capacitor App launch URL */
      }
      try {
        const res = await CapApp.getLaunchUrl();
        if (res?.url) await run(res.url);
      } catch {
        /* ignore */
      }
    })();
    return () => {
      void sub.then((h) => h.remove()).catch(() => undefined);
    };
  }, []);
  return null;
}

function RouteFallback() {
  return (
    <div
      data-route-loading="true"
      role="status"
      aria-label="Loading page"
      className="app-top-safe min-h-dvh bg-base-100"
    >
      <div className="mx-auto w-full max-w-2xl px-4 pt-5 sm:px-6">
        <div className="animate-pulse space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="h-8 w-40 rounded-xl bg-base-200" />
            <div className="h-11 w-24 rounded-full bg-base-200" />
          </div>
          <div className="h-4 w-2/3 rounded-lg bg-base-200" />
          <div className="flex gap-2">
            <div className="h-10 w-16 rounded-full bg-base-200" />
            <div className="h-10 w-20 rounded-full bg-base-200" />
            <div className="h-10 w-20 rounded-full bg-base-200" />
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {Array.from({ length: 6 }).map((_, index) => (
              <div key={index} className="space-y-2">
                <div className="aspect-[16/10] rounded-2xl bg-base-200" />
                <div className="h-3.5 w-4/5 rounded bg-base-200" />
                <div className="h-3 w-1/2 rounded bg-base-200" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function useRoutePrefetching(): void {
  useEffect(() => {
    if ((import.meta as any).env?.MODE === 'test') return;
    let idleId: number | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const preloadAll = () => {
      for (const key of Object.keys(routeLoaders) as RouteLoaderKey[]) preloadLoader(key);
    };
    const idle = (globalThis as any).requestIdleCallback as
      | ((cb: () => void, opts?: { timeout: number }) => number)
      | undefined;
    if (typeof idle === 'function') {
      idleId = idle(preloadAll, { timeout: 4000 });
    } else {
      timer = setTimeout(preloadAll, 2500);
    }

    const onIntent = (event: Event) => {
      const target = event.target as Element | null;
      const anchor = target?.closest?.('a[href]') as HTMLAnchorElement | null;
      const href = anchor?.getAttribute('href');
      if (!href || !href.startsWith('/')) return;
      preloadRoute(href);
    };
    document.addEventListener('pointerover', onIntent, { passive: true });
    document.addEventListener('touchstart', onIntent, { passive: true });
    document.addEventListener('focusin', onIntent);

    return () => {
      if (idleId !== undefined) (globalThis as any).cancelIdleCallback?.(idleId);
      if (timer !== undefined) clearTimeout(timer);
      document.removeEventListener('pointerover', onIntent);
      document.removeEventListener('touchstart', onIntent);
      document.removeEventListener('focusin', onIntent);
    };
  }, []);
}

export function AppRoutes() {
  useRoutePrefetching();
  return (
    <>
      <ScrollToTop />
      <DeepLinkHandler />
      <ScreenshotBridge />
      <Suspense fallback={<RouteFallback />}>
        <Routes>
        <Route path="/" element={<LibraryPage />} />
        <Route path="/stories/:id" element={<ReaderPage />} />
        <Route path="/car-mode" element={<CarModePage />} />
        <Route path="/community" element={<CommunityPage />} />
        <Route path="/privacy" element={<LegalPage kind="privacy" />} />
        <Route path="/terms" element={<LegalPage kind="terms" />} />
        <Route path="/support" element={<LegalPage kind="support" />} />
        <Route path="/data-deletion" element={<LegalPage kind="data-deletion" />} />
        <Route path="/users/log-in" element={<LoginPage />} />
        <Route path="/users/register" element={<RegisterPage />} />
        <Route
          path="/vocab"
          element={
            <RequireAuth>
              <VocabPage />
            </RequireAuth>
          }
        />
        <Route
          path="/vocab/categories"
          element={
            <RequireAuth>
              <CategoriesPage />
            </RequireAuth>
          }
        />
        <Route
          path="/vocab/review"
          element={
            <RequireAuth>
              <FlashcardsPage />
            </RequireAuth>
          }
        />
        <Route
          path="/vocab/tone-guess"
          element={
            <RequireAuth>
              <ToneGuessPage />
            </RequireAuth>
          }
        />
        <Route
          path="/vocab/cloze"
          element={
            <RequireAuth>
              <ClozePage />
            </RequireAuth>
          }
        />
        <Route
          path="/vocab/daily"
          element={
            <RequireAuth>
              <DailyChallengePage />
            </RequireAuth>
          }
        />
        <Route
          path="/vocab/listen"
          element={
            <RequireAuth>
              <ListeningGamePage />
            </RequireAuth>
          }
        />
        <Route
          path="/vocab/listen/numbers"
          element={
            <RequireAuth>
              <NumberListeningPage />
            </RequireAuth>
          }
        />
        <Route
          path="/vocab/listen/numbers/spot"
          element={
            <RequireAuth>
              <NumberSpotPage />
            </RequireAuth>
          }
        />
        <Route
          path="/practice"
          element={
            <RequireAuth>
              <PracticePage />
            </RequireAuth>
          }
        />
        <Route
          path="/practice/setup"
          element={
            <RequireAuth>
              <PracticeSetupPage />
            </RequireAuth>
          }
        />
        <Route
          path="/settings"
          element={
            <RequireAuth>
              <SettingsPage />
            </RequireAuth>
          }
        />
        <Route
          path="/account"
          element={
            <RequireAuth>
              <AccountPage />
            </RequireAuth>
          }
        />
        <Route
          path="/progress"
          element={
            <RequireAuth>
              <ProgressPage />
            </RequireAuth>
          }
        />
        <Route
          path="/custom"
          element={
            <RequireAuth>
              <CustomNewPage />
            </RequireAuth>
          }
        />
        <Route
          path="/custom/new/:kind"
          element={
            <RequireAuth>
              <CustomDetailsPage />
            </RequireAuth>
          }
        />
        <Route
          path="/custom/stories"
          element={
            <RequireAuth>
              <CustomStoriesPage />
            </RequireAuth>
          }
        />
          <Route path="/users/log-out" element={<Navigate to="/" replace />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppProvider>
        <PlayerProvider>
          <AppRoutes />
        </PlayerProvider>
      </AppProvider>
    </BrowserRouter>
  );
}
