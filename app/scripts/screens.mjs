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
  { name: '12-car-mode', route: '/car-mode/stories', auth: true },
  { name: '13-community', route: '/community', auth: true },
  { name: '14-custom-new', route: '/custom', auth: true },
  { name: '15-custom-stories', route: '/custom/stories', auth: true },
  { name: '16-settings', route: '/settings', auth: true },
  { name: '17-account', route: '/account', auth: true },
  { name: '18-terms', route: '/terms', auth: false },

  // Russian language screens (routes stay under /ru; zh screens above remain unchanged).
  { name: '19-welcome-ru', route: '/welcome', auth: false, freshInstall: true, language: 'ru' },
  { name: '20-library-ru-anon', route: '/ru', auth: false, language: 'ru' },
  { name: '21-library-ru', route: '/ru', auth: true, language: 'ru' },
  { name: '22-reader-ru', route: '/ru/stories/12', auth: true, language: 'ru' },
  { name: '24-reader-ru-settings', route: '/ru/stories/12', auth: true, language: 'ru', actions: ['open-reader-settings'] },
  { name: '25-reader-ru-word-sheet', route: '/ru/stories/12', auth: true, language: 'ru', actions: ['open-word-sheet'] },
  { name: '26-vocab-ru', route: '/ru/vocab', auth: true, language: 'ru' },
  { name: '27-vocab-ru-import', route: '/ru/vocab', auth: true, language: 'ru', actions: ['open-vocab-import'] },
  { name: '28-flashcards-ru', route: '/ru/vocab/review', auth: true, language: 'ru' },
  { name: '29-flashcards-ru-revealed', route: '/ru/vocab/review', auth: true, language: 'ru', actions: ['reveal-flashcard'] },
  { name: '30-flashcards-ru-settings', route: '/ru/vocab/review', auth: true, language: 'ru', actions: ['open-deck-settings'] },
  { name: '31-settings-ru', route: '/ru/settings', auth: true, language: 'ru' },
  { name: '32-custom-ru-step1', route: '/ru/custom', auth: true, language: 'ru' },
  { name: '33-custom-ru-prompt', route: '/ru/custom/new/prompt', auth: true, language: 'ru' },
  { name: '34-custom-ru-wordlist', route: '/ru/custom/new/word_list', auth: true, language: 'ru' },
  { name: '35-custom-ru-stories', route: '/ru/custom/stories', auth: true, language: 'ru' },
  { name: '36-community-ru', route: '/ru/community', auth: true, language: 'ru' },
  { name: '37-car-mode-ru-select', route: '/ru/car-mode/stories', auth: true, language: 'ru' },
  { name: '38-account-ru', route: '/ru/account', auth: true, language: 'ru' },
  { name: '39-categories-ru', route: '/ru/vocab/tags', auth: true, language: 'ru' }, // tags manager (legacy screen id)
  { name: '40-attribution', route: '/attribution', auth: false, language: 'ru' },
  { name: '41-unsupported-route-redirect', route: '/ru/vocab/tone-guess', auth: true, language: 'ru' },
];

export const VIEWPORT = { width: 393, height: 852, dpr: 3 };
