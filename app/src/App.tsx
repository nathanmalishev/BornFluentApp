import { useEffect, useRef } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { AppProvider, useApp } from './lib/store';
import { PlayerProvider } from './lib/audio/PlayerProvider';
import { RequireAuth } from './components/AuthGuard';
import { LibraryPage } from './pages/LibraryPage';
import { ReaderPage } from './pages/ReaderPage';
import { CarModePage } from './pages/CarModePage';
import { CommunityPage } from './pages/CommunityPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { VocabPage } from './pages/VocabPage';
import { CategoriesPage } from './pages/CategoriesPage';
import { FlashcardsPage } from './pages/FlashcardsPage';
import { ToneGuessPage } from './pages/ToneGuessPage';
import { ListeningGamePage } from './pages/ListeningGamePage';
import { PracticePage } from './pages/PracticePage';
import { PracticeSetupPage } from './pages/PracticeSetupPage';
import { SettingsPage } from './pages/SettingsPage';
import { AccountPage } from './pages/AccountPage';
import { CustomNewPage } from './pages/CustomNewPage';
import { CustomDetailsPage } from './pages/CustomDetailsPage';
import { CustomStoriesPage } from './pages/CustomStoriesPage';
import { LegalPage } from './pages/LegalPage';
import { NotFoundPage } from './pages/NotFoundPage';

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
    // Handle the URL that launched the app (cold start).
    void CapApp.getLaunchUrl()
      .then((res) => {
        if (res?.url) parseAndNavigate(res.url);
      })
      .catch(() => undefined);
    return () => {
      void handle.then((h) => h.remove()).catch(() => undefined);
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

export function AppRoutes() {
  return (
    <>
      <ScrollToTop />
      <DeepLinkHandler />
      <ScreenshotBridge />
      <Routes>
        <Route path="/" element={<LibraryPage />} />
        <Route path="/stories/:id" element={<ReaderPage />} />
        <Route path="/car-mode" element={<CarModePage />} />
        <Route path="/community" element={<CommunityPage />} />
        <Route path="/privacy" element={<LegalPage kind="privacy" />} />
        <Route path="/terms" element={<LegalPage kind="terms" />} />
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
          path="/vocab/listen"
          element={
            <RequireAuth>
              <ListeningGamePage />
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
