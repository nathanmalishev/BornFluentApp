// Canonical screenshot screen list shared by web/iOS/Android capture scripts.
// `auth: true` screenshots are taken while signed in as the seeded `demo` user
// (hydrated from mock API sync: 6 vocab words, 2 story progress rows, defaults).
export const SCREENS = [
  { name: '01-library-signed-out', route: '/', auth: false },
  { name: '02-login', route: '/users/log-in', auth: false },
  { name: '03-register', route: '/users/register', auth: false },
  { name: '04-library', route: '/', auth: true },
  { name: '05-reader', route: '/stories/26', auth: true },
  { name: '06-vocab', route: '/vocab', auth: true },
  { name: '07-flashcards', route: '/vocab/review', auth: true },
  { name: '08-tone-guess', route: '/vocab/tone-guess', auth: true },
  { name: '09-listening-game', route: '/vocab/listen', auth: true },
  { name: '10-practice-setup', route: '/practice/setup', auth: true },
  { name: '11-practice', route: '/practice?mode=words&level=1', auth: true },
  { name: '12-car-mode', route: '/car-mode', auth: true },
  { name: '13-community', route: '/community', auth: true },
  { name: '14-custom-new', route: '/custom', auth: true },
  { name: '15-custom-stories', route: '/custom/stories', auth: true },
  { name: '16-settings', route: '/settings', auth: true },
  { name: '17-account', route: '/account', auth: true },
  { name: '18-terms', route: '/terms', auth: false },
];

export const VIEWPORT = { width: 393, height: 852, dpr: 3 };
