import { lazy, Suspense, useEffect, useRef, type ReactNode } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { LocalNotifications } from '@capacitor/local-notifications';
import { AppProvider, useApp } from './lib/store';
import { PlayerProvider } from './lib/audio/PlayerProvider';
import { RequireAuth } from './components/AuthGuard';
import { LibraryPage } from './pages/LibraryPage';
import { CommunityPage } from './pages/CommunityPage';
import { WelcomePage } from './pages/WelcomePage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { VocabPage } from './pages/VocabPage';
import { PracticePage } from './pages/PracticePage';
import { SettingsPage } from './pages/SettingsPage';
import { AccountPage } from './pages/AccountPage';
import { ProgressPage } from './pages/ProgressPage';
import {
  invalidLanguageSegment,
  languageConfig,
  languageFromPath,
  languageHomePath,
  stripLanguagePrefix,
  supportedLanguages,
} from './lib/languages';
import { AppShell } from './components/AppShell';

// Route-level code splitting keeps secondary screens (reader, tone guess,
// listening, custom stories...) off the initial parse path. Every bottom-nav
// destination (Library, Vocab, Practice, Settings, Account) is imported
// eagerly so tapping a bottom-nav button never waits on a chunk fetch or a
// Suspense fallback; their data refreshes run in the background.
const routeLoaders = {
  reader: () => import('./pages/ReaderPage').then((m) => ({ default: m.ReaderPage })),
  carModeHome: () =>
    import('./pages/CarModeHomePage').then((m) => ({ default: m.CarModeHomePage })),
  carMode: () => import('./pages/CarModePage').then((m) => ({ default: m.CarModePage })),
  vocabCarMode: () =>
    import('./pages/VocabCarPage').then((m) => ({ default: m.VocabCarPage })),
  tags: () => import('./pages/TagsPage').then((m) => ({ default: m.TagsPage })),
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
  rules: () => import('./pages/RulesPage').then((m) => ({ default: m.RulesPage })),
  feedback: () => import('./pages/FeedbackPage').then((m) => ({ default: m.FeedbackPage })),
  more: () => import('./pages/MorePage').then((m) => ({ default: m.MorePage })),
} as const;

type RouteLoaderKey = keyof typeof routeLoaders;

function routeLoaderForPath(path: string): RouteLoaderKey | null {
  const raw = path.split(/[?#]/)[0] || '/';
  const pathname = stripLanguagePrefix(raw);
  if (pathname === '/') return null;
  if (pathname.startsWith('/stories/')) return 'reader';
  if (pathname === '/car-mode') return 'carModeHome';
  if (pathname === '/car-mode/stories') return 'carMode';
  if (pathname === '/car-mode/vocab' || pathname === '/vocab/car-mode') return 'vocabCarMode';
  if (pathname === '/vocab/tags' || pathname === '/vocab/categories') return 'tags';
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
  if (pathname === '/rules') return 'rules';
  if (pathname === '/feedback') return 'feedback';
  if (pathname === '/more') return 'more';
  if (['/privacy', '/terms', '/support', '/data-deletion', '/attribution', '/license'].includes(pathname)) return 'legal';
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
const CarModeHomePage = lazy(routeLoaders.carModeHome);
const CarModePage = lazy(routeLoaders.carMode);
const VocabCarPage = lazy(routeLoaders.vocabCarMode);
const TagsPage = lazy(routeLoaders.tags);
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
const RulesPage = lazy(routeLoaders.rules);
const FeedbackPage = lazy(routeLoaders.feedback);
const MorePage = lazy(routeLoaders.more);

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
  const { login, logout, cacheStoryNow, startVocabDownload, dictionary, setLanguage, resetLanguage } =
    useApp();
  const navigate = useNavigate();
  const appRef = useRef({
    login,
    logout,
    navigate,
    cacheStoryNow,
    startVocabDownload,
    dictionary,
    setLanguage,
    resetLanguage,
  });
  appRef.current = {
    login,
    logout,
    navigate,
    cacheStoryNow,
    startVocabDownload,
    dictionary,
    setLanguage,
    resetLanguage,
  };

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
        } else if (action === 'setLanguage') {
          appRef.current.setLanguage(link.params.get('language') || 'zh');
        } else if (action === 'resetLanguage') {
          appRef.current.resetLanguage();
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

function FeatureRoute({
  feature,
  children,
}: {
  feature: 'toneGuesser' | 'listeningGame' | 'numberGames' | 'assessment';
  children: ReactNode;
}) {
  const { language, features, pushFlash } = useApp();
  const blocked = !features[feature];
  const name = languageConfig(language).name;
  const message =
    feature === 'numberGames'
      ? `Number games are not available for ${name} yet.`
      : feature === 'assessment'
        ? `Pronunciation practice is not available for ${name} yet.`
        : `This feature is not available for ${name} yet.`;
  const flashedRef = useRef(false);
  useEffect(() => {
    if (blocked && !flashedRef.current) {
      flashedRef.current = true;
      pushFlash('info', message);
    }
  }, [blocked, message, pushFlash]);
  if (blocked) return <Navigate to={languageHomePath(language)} replace />;
  return <>{children}</>;
}

function RequireLanguageChoice({ children }: { children: ReactNode }) {
  const { languageChosen } = useApp();
  if (!languageChosen) return <Navigate to="/welcome" replace />;
  return <>{children}</>;
}

function RootHomeRoute() {
  const { languageChosen, preferredLanguage } = useApp();
  if (!languageChosen) return <Navigate to="/welcome" replace />;
  if (preferredLanguage !== 'zh') {
    return <Navigate to={languageHomePath(preferredLanguage)} replace />;
  }
  return <LibraryPage />;
}

function InvalidLanguagePage({ segment }: { segment: string }) {
  const { preferredLanguage } = useApp();
  return (
    <AppShell hideNav>
      <div className="mx-auto flex min-h-[60svh] max-w-sm flex-col items-center justify-center gap-4 text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Language</p>
        <h1 className="text-2xl font-semibold tracking-tight">Unsupported language</h1>
        <p className="text-sm text-base-content/70">
          “{segment}” is not available yet. Choose{' '}
          {supportedLanguages()
            .map((config) => config.name)
            .join(', ')
            .replace(/, ([^,]*)$/, ' or $1')}{' '}
          to continue.
        </p>
        <Link to={languageHomePath(preferredLanguage)} className="btn btn-primary">
          Back to library
        </Link>
      </div>
    </AppShell>
  );
}

function LegacyCategoriesRedirect({ prefix }: { prefix: '' | '/zh' | '/ru' | '/es' | '/fr' }) {
  const location = useLocation();
  const base = prefix ? `${prefix}/vocab/tags` : '/vocab/tags';
  return <Navigate to={`${base}${location.search}`} replace />;
}

function CatchAllRoute() {
  const location = useLocation();
  const invalid = invalidLanguageSegment(location.pathname);
  if (invalid) return <InvalidLanguagePage segment={invalid} />;
  return <NotFoundPage />;
}

type RouteEntry = { path: string; element: ReactNode };

function routePath(prefix: '' | '/zh' | '/ru' | '/es' | '/fr', suffix: string): string {
  if (suffix === '/') return prefix || '/';
  return `${prefix}${suffix}`;
}

function studyRoutes(prefix: '' | '/zh' | '/ru' | '/es' | '/fr'): RouteEntry[] {
  const p = (suffix: string) => routePath(prefix, suffix);
  const guarded = (element: ReactNode) => (
    <RequireLanguageChoice>{element}</RequireLanguageChoice>
  );
  const authGuarded = (element: ReactNode) => (
    <RequireLanguageChoice>
      <RequireAuth>{element}</RequireAuth>
    </RequireLanguageChoice>
  );
  const routes: RouteEntry[] = [
    {
      path: p('/'),
      element: prefix === '' ? <RootHomeRoute /> : guarded(<LibraryPage />),
    },
    { path: p('/welcome'), element: <WelcomePage /> },
    { path: p('/stories/:id'), element: <ReaderPage /> },
    { path: p('/car-mode'), element: guarded(<CarModeHomePage />) },
    { path: p('/car-mode/stories'), element: guarded(<CarModePage />) },
    { path: p('/car-mode/vocab'), element: authGuarded(<VocabCarPage />) },
    { path: p('/community'), element: guarded(<CommunityPage />) },
    { path: p('/rules'), element: guarded(<RulesPage />) },
    { path: p('/feedback'), element: guarded(<FeedbackPage />) },
    { path: p('/more'), element: guarded(<MorePage />) },
    { path: p('/privacy'), element: <LegalPage kind="privacy" /> },
    { path: p('/terms'), element: <LegalPage kind="terms" /> },
    { path: p('/support'), element: <LegalPage kind="support" /> },
    { path: p('/data-deletion'), element: <LegalPage kind="data-deletion" /> },
    { path: p('/attribution'), element: <LegalPage kind="attribution" /> },
    { path: p('/license'), element: <LegalPage kind="license" /> },
    { path: p('/users/log-in'), element: <LoginPage /> },
    { path: p('/users/register'), element: <RegisterPage /> },
    { path: p('/vocab'), element: authGuarded(<VocabPage />) },
    { path: p('/vocab/car-mode'), element: authGuarded(<VocabCarPage />) },
    { path: p('/vocab/tags'), element: authGuarded(<TagsPage />) },
    {
      path: p('/vocab/categories'),
      element: authGuarded(<LegacyCategoriesRedirect prefix={prefix} />),
    },
    { path: p('/vocab/review'), element: authGuarded(<FlashcardsPage />) },
    {
      path: p('/vocab/tone-guess'),
      element: authGuarded(
        <FeatureRoute feature="toneGuesser">
          <ToneGuessPage />
        </FeatureRoute>,
      ),
    },
    { path: p('/vocab/cloze'), element: authGuarded(<ClozePage />) },
    { path: p('/vocab/daily'), element: authGuarded(<DailyChallengePage />) },
    {
      path: p('/vocab/listen'),
      element: authGuarded(
        <FeatureRoute feature="listeningGame">
          <ListeningGamePage />
        </FeatureRoute>,
      ),
    },
    {
      path: p('/vocab/listen/numbers'),
      element: authGuarded(
        <FeatureRoute feature="numberGames">
          <NumberListeningPage />
        </FeatureRoute>,
      ),
    },
    {
      path: p('/vocab/listen/numbers/spot'),
      element: authGuarded(
        <FeatureRoute feature="numberGames">
          <NumberSpotPage />
        </FeatureRoute>,
      ),
    },
    {
      path: p('/practice'),
      element: authGuarded(
        <FeatureRoute feature="assessment">
          <PracticePage />
        </FeatureRoute>,
      ),
    },
    {
      path: p('/practice/setup'),
      element: authGuarded(
        <FeatureRoute feature="assessment">
          <PracticeSetupPage />
        </FeatureRoute>,
      ),
    },
    { path: p('/settings'), element: authGuarded(<SettingsPage />) },
    { path: p('/account'), element: authGuarded(<AccountPage />) },
    { path: p('/progress'), element: authGuarded(<ProgressPage />) },
    { path: p('/custom'), element: authGuarded(<CustomNewPage />) },
    { path: p('/custom/new/:kind'), element: authGuarded(<CustomDetailsPage />) },
    { path: p('/custom/stories'), element: authGuarded(<CustomStoriesPage />) },
    { path: p('/users/log-out'), element: <Navigate to={languageHomePath(prefix === '' ? 'zh' : languageFromPath(prefix))} replace /> },
  ];
  if (prefix !== '') {
    routes.push({
      path: prefix,
      element: <Navigate to={languageHomePath(languageFromPath(prefix))} replace />,
    });
  }
  return routes;
}

export function AppRoutes() {
  useRoutePrefetching();
  const routes: RouteEntry[] = [
    ...studyRoutes(''),
    ...studyRoutes('/zh'),
    ...studyRoutes('/ru'),
    ...studyRoutes('/es'),
    ...studyRoutes('/fr'),
    { path: '*', element: <CatchAllRoute /> },
  ];
  return (
    <>
      <ScrollToTop />
      <DeepLinkHandler />
      <ScreenshotBridge />
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          {routes.map((route) => (
            <Route key={route.path} path={route.path} element={route.element} />
          ))}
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
