import { test, expect } from '@playwright/test';
import { resetApi, login, waitForBoot } from './helpers';

test.beforeEach(async ({ request }) => {
  await resetApi(request);
});

test('Spanish onboarding: fresh install chooser, /es home, persists across reload', async ({
  page,
}) => {
  await page.goto('/');
  await waitForBoot(page);
  await expect(page.locator('#welcome-page')).toBeVisible();
  await expect(page.locator('#bottom-nav')).toHaveCount(0);
  await expect(page.locator('#site-footer')).toHaveCount(0);

  const card = page.locator('#welcome-language-es');
  await expect(card).toBeVisible();
  await expect(card).toContainText('Español');
  await expect(card).toContainText('SPANISH');
  await expect(card).toContainText('CEFR A1–C2');
  await expect(card).toContainText('Listening games, Spanish audio');

  await page.click('#welcome-language-es');
  await expect(page).toHaveURL(/\/es$/);
  await expect(page.locator('#library-page')).toBeVisible();
  await expect(page.locator('#library-greeting')).toContainText('Hola, ');
  await expect(page.locator('#nav-vocab')).toHaveAttribute('href', '/es/vocab');

  await page.reload();
  await waitForBoot(page);
  await expect(page).toHaveURL(/\/es$/);
  await expect(page.locator('#welcome-page')).toHaveCount(0);
  await expect(page.locator('#library-greeting')).toContainText('Hola, reader');
});

test('Spanish settings: language cards, zh↔es route prefix, stress marks labels, no Chinese-only options', async ({
  page,
}) => {
  await login(page, 'demo', 'password1234', 'es');
  await page.goto('/es/settings');
  await waitForBoot(page);

  await expect(page.locator('#settings-page')).toBeVisible();
  await expect(page.locator('#settings-language-section')).toBeVisible();
  for (const code of ['zh', 'ru', 'es']) {
    await expect(page.locator(`#settings-language-${code}`)).toBeVisible();
  }
  await expect(page.locator('#settings-language-es')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#settings-language-zh')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#settings-language-ru')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#settings-language-es')).toContainText('Español');
  await expect(page.locator('#settings-language-es')).toContainText(
    'CEFR A1–C2 · Listening games, Spanish audio',
  );
  await expect(page.locator('#settings-rules-link')).toHaveAttribute('href', '/es/rules');
  await expect(page.locator('#settings-rules-link')).toContainText('Spanish rules');

  // Spanish reading aid uses "Stress marks" labels and hides Chinese-only options.
  await expect(page.locator('#pinyin-mode-label')).toContainText('Stress marks mode');
  await expect(page.locator('#pinyin-mode-off')).toContainText('No stress marks');
  await expect(page.locator('#pinyin-mode-full')).toContainText('Always shown');
  await expect(page.locator('#settings-page')).toContainText(
    'How Spanish text and translations appear in the reader.',
  );
  await expect(page.locator('#settings-page')).toContainText(
    'Show stress marks above words as you read.',
  );
  await expect(page.locator('#tone-colors-input')).toHaveCount(0);
  await expect(page.locator('#script-simplified')).toHaveCount(0);
  await expect(page.locator('#script-traditional')).toHaveCount(0);
  await expect(page.locator('#settings-page')).not.toContainText('Traditional Chinese');
  await expect(page.locator('#offline-section')).toContainText(
    'Extra offline downloads for number audio and community stories.',
  );

  // Switching languages keeps the /settings route and re-prefixes it.
  await page.click('#settings-language-zh');
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.locator('#settings-language-zh')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#nav-vocab')).toHaveAttribute('href', '/vocab');
  await page.click('#settings-language-es');
  await expect(page).toHaveURL(/\/es\/settings$/);
  await expect(page.locator('#settings-language-es')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#nav-vocab')).toHaveAttribute('href', '/es/vocab');
});

test('Spanish library: greeting, 37 official stories, CEFR filters, search copy, no tone guesser', async ({
  page,
}) => {
  await login(page, 'demo', 'password1234', 'es');
  await page.goto('/es');
  await waitForBoot(page);

  await expect(page.locator('#library-page')).toBeVisible();
  await expect(page.locator('#library-greeting')).toHaveText('Hola, demo');
  await expect(page.locator('#library-search-input')).toHaveAttribute(
    'placeholder',
    'Search English, stress marks, or Spanish words…',
  );
  await expect(page.locator('#library-search-hint')).toContainText(
    'Find stories by meaning, stress marks, or Spanish words — ranked by how often the word appears.',
  );
  await expect(page.locator('#library-category-library')).toContainText('37 stories');
  await expect(page.locator('#library-category-library')).toContainText(
    'CEFR A1–C2 graded stories',
  );
  await expect(page.locator('#library-category-library')).not.toContainText('HSK');
  for (const [level, label] of [
    [1, 'A1'],
    [2, 'A2'],
    [3, 'B1'],
    [4, 'B2'],
    [5, 'C1'],
    [6, 'C2'],
  ] as const) {
    await expect(page.locator(`#filter-hsk-${level}`)).toContainText(label);
  }
  await expect(page.locator('#filter-hsk-7')).toHaveCount(0);
  await expect(page.locator('#library-tone-guess-link')).toHaveCount(0);
  await expect(page.locator('#library-more-link')).toHaveAttribute('href', '/es/more');
  await expect(page.locator('#library-car-mode-link')).toHaveAttribute('href', '/es/car-mode');
  await expect(page.locator('#site-footer')).toContainText('Spanish graded reader');

  // Official category exposes exactly 37 Spanish stories; A1 narrows to 7.
  await page.click('#filter-category-official');
  await expect(page).toHaveURL(/category=official/);
  await expect(page.locator('#library-count')).toHaveText('37 stories');
  await page.click('#filter-hsk-1');
  await expect(page).toHaveURL(/level=1/);
  await expect(page.locator('#library-count')).toHaveText('7 stories');
  const firstCard = page.locator('#story-card-1');
  await expect(firstCard).toBeVisible();
  await expect(firstCard).toContainText('A1');
  await expect(firstCard).not.toContainText('HSK');
});

test('Spanish reader: sentences, stress reading, es/seed audio, word sheet CEFR, settings labels and not-found redirect', async ({
  page,
}) => {
  await login(page, 'demo', 'password1234', 'es');
  await page.goto('/es/stories/1');
  await waitForBoot(page);

  const reader = page.locator('#reader-page');
  await expect(reader).toBeVisible();
  await expect(page).toHaveTitle(/My Family/);
  await expect(page).toHaveTitle(/A1/);
  await expect(reader).toHaveAttribute('data-tone-colors', 'false');
  // Default settings use continuous reading; the chapter heading renders either way.
  await expect(reader.getByRole('heading', { name: 'La mañana' }).first()).toBeVisible();
  await expect(reader).toContainText('Morning');
  const sentence = page.locator('#sentence-101001');
  await expect(sentence).toBeVisible();
  await expect(sentence).toHaveAttribute('data-sentence-id', '101001');
  const surfaces = await sentence
    .locator('[data-token-id]')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-surface')));
  expect(surfaces).toEqual([
    'Soy',
    'una',
    'mujer',
    'y',
    'vivo',
    'en',
    'una',
    'casa',
    'pequeña',
  ]);

  // Audio resolves from the Spanish seed namespace.
  await expect(page.locator('#audio-player')).toHaveAttribute(
    'data-audio-url',
    /\/api\/v1\/media\/es\/seed\/audio\/es1-1\/chapter-1\.mp3/,
  );
  await expect(page.locator('#reader-audio')).toHaveAttribute(
    'src',
    /\/api\/v1\/media\/es\/seed\/audio\/es1-1\/chapter-1\.mp3/,
  );

  // Stress marks appear above Spanish words.
  const token = sentence.locator('[data-token-id][data-surface="casa"]').first();
  await expect(token).toBeVisible();
  await expect(token).toHaveAttribute('data-pinyin', 'cása');

  await token.click();
  await expect(page.locator('#word-sheet')).toBeVisible();
  await expect(page.locator('#word-sheet-surface')).toHaveText('casa');
  await expect(page.locator('#word-sheet-pinyin')).toHaveText('cása');
  await expect(page.locator('#word-sheet-hsk')).toHaveText('A1');
  await expect(page.locator('#word-sheet-pleco')).toHaveCount(0);
  await page.click('#word-sheet-close');
  await expect(page.locator('#word-sheet')).toBeHidden();

  await page.click('#reader-settings-button');
  const settingsSheet = page.locator('#reader-settings-sheet');
  await expect(settingsSheet).toBeVisible();
  await expect(settingsSheet).toContainText('Stress marks');
  await expect(page.locator('#tone-colors-toggle')).toHaveCount(0);
  await page.click('#pinyin-mode-off');
  await expect(settingsSheet).toContainText('No stress marks');
  await expect(reader).toHaveAttribute('data-pinyin-mode', 'off');
  await page.click('#pinyin-mode-full');
  await expect(settingsSheet).toContainText('Full stress marks');
  await expect(reader).toHaveAttribute('data-pinyin-mode', 'full');
  await page.click('#reader-settings-close');

  // Unknown story ids redirect back to the Spanish library.
  await page.goto('/es/stories/999999');
  await waitForBoot(page);
  await expect(page).toHaveURL(/\/es$/);
});

test('Spanish vocab import and flashcards: Spanish copy, CEFR badges, no Pleco', async ({
  page,
}) => {
  await login(page, 'demo', 'password1234', 'es');

  // With no Spanish progress yet, flashcards render the empty state without HSK wording.
  await page.goto('/es/vocab/review');
  await waitForBoot(page);
  await expect(page.locator('#flashcards-page')).toBeVisible();
  await expect(page.locator('#flashcard-empty')).toBeVisible();
  await expect(page.locator('#flashcards-page')).not.toContainText('HSK');

  await page.goto('/es/vocab');
  await waitForBoot(page);
  await expect(page.locator('#vocab-page')).toBeVisible();
  await expect(page.locator('#vocab-search')).toHaveAttribute(
    'placeholder',
    'Spanish, stress marks, or English',
  );

  await page.click('#vocab-import-toggle');
  await expect(page.locator('#vocab-import-panel')).toBeVisible();
  await expect(page.locator('#vocab-import-panel')).toContainText(
    'Paste Spanish words separated by commas and choose zero or more tags.',
  );
  await expect(page.locator('#vocab-import-words')).toHaveAttribute(
    'placeholder',
    'hola, madre, casa',
  );

  // Han/Cyrillic-only input is rejected with Spanish empty-import copy.
  await page.fill('#vocab-import-words', '你好 привет');
  await page.click('#vocab-import-submit');
  await expect(page.locator('#vocab-import-error')).toContainText(
    'Enter at least one Spanish word separated by commas.',
  );

  // Invalid tokens mention Spanish letters.
  await page.fill('#vocab-import-words', 'supercalifragilisticoexpialidoso');
  await page.click('#vocab-import-submit');
  await expect(page.locator('#vocab-import-error')).toContainText(
    'No words were imported. Make sure each entry contains Spanish letters.',
  );

  // Real Spanish words import as CEFR-badged cards with no Pleco link.
  await page.fill('#vocab-import-words', 'hola, casa');
  await page.click('#vocab-import-submit');
  const hola = page.locator('#vocab-word-55');
  const casa = page.locator('#vocab-word-57');
  await expect(hola).toBeVisible();
  await expect(casa).toBeVisible();
  await expect(hola).toContainText('hola');
  await expect(hola).toContainText('A1');
  await expect(hola).not.toContainText('HSK');
  await expect(casa).toContainText('casa');
  await expect(casa).toContainText('A1');
  await expect(page.locator('#vocab-pleco-55')).toHaveCount(0);
  await expect(page.locator('#vocab-pleco-57')).toHaveCount(0);

  // Imported due words appear in the Spanish flashcards deck with CEFR labels.
  await page.goto('/es/vocab/review');
  await waitForBoot(page);
  const card = page.locator('#flashcard');
  await expect(card).toBeVisible();
  await expect(card).toContainText(/A1/);
  await expect(card).not.toContainText('HSK');
  await page.click('#show-answer-button');
  await expect(page.locator('#flashcard-pinyin')).toBeVisible();
  await expect(page.locator('#flashcard-pleco')).toHaveCount(0);
});

test('Spanish listening game and number games: CEFR setup, hub links, Spanish numbers and spot flow', async ({
  page,
}) => {
  await login(page, 'demo', 'password1234', 'es');

  await page.goto('/es/vocab/listen');
  await waitForBoot(page);
  await expect(page.locator('#listening-setup')).toBeVisible();
  await expect(page.locator('#listening-setup-heading')).toContainText('Choose your CEFR level');
  await expect(page.locator('#listening-setup-intro')).toContainText(
    'Answer in Spanish or English',
  );
  await expect(page.locator('#listening-levels-heading')).toContainText('CEFR levels');
  await expect(page.locator('#listening-level-1')).toContainText('A1');
  await expect(page.locator('#listening-level-6')).toContainText('C2');
  await expect(page.locator('#listening-level-7')).toHaveCount(0);

  const numberPractice = page.locator('#listening-numbers-practice-link');
  const numberSpot = page.locator('#listening-numbers-spot-link');
  await expect(numberPractice).toBeVisible();
  await expect(numberPractice).toContainText('Number listening');
  await expect(numberPractice).toHaveAttribute('href', '/es/vocab/listen/numbers');
  await expect(numberSpot).toBeVisible();
  await expect(numberSpot).toContainText(/Spot Your Number/i);
  await expect(numberSpot).toHaveAttribute('href', '/es/vocab/listen/numbers/spot');

  await page.click('#listening-level-1');
  await expect(page.locator('#listening-question')).toBeVisible();
  await expect(page.locator('#listening-selection-label')).toContainText(
    'A1 · 10 questions',
  );
  await expect(page.locator('#listening-question')).toHaveAttribute(
    'data-audio-url',
    /es\/seed\/audio\//,
  );
  await expect(page.locator('#listen-answer-hint')).toContainText(
    'Write the sentence in Spanish or English.',
  );

  // Number listening: Spanish setup copy, es/seed number audio, Spanish word answer.
  await page.goto('/es/vocab/listen/numbers');
  await waitForBoot(page);
  await expect(page.locator('#numbers-setup')).toBeVisible();
  await expect(page.locator('#numbers-setup')).toContainText('Spanish words');
  await expect(page.locator('#numbers-setup')).not.toContainText('Chinese characters');
  await expect(page.locator('#numbers-back-link')).toHaveAttribute('href', '/es/vocab/listen');
  await expect(page.locator('#numbers-offline-pack-link')).toHaveAttribute(
    'href',
    '/es/settings#offline-packs-section',
  );
  await page.click('#numbers-level-easy');
  const question = page.locator('#numbers-question');
  await expect(question).toBeVisible();
  await expect(question).toHaveAttribute(
    'data-audio-url',
    /\/api\/v1\/media\/es\/seed\/audio\/numbers\//,
  );
  const audioText = (await question.getAttribute('data-audio-text')) ?? '';
  expect(audioText).toBeTruthy();
  expect(audioText).not.toMatch(/[\u4e00-\u9fff]/);
  await expect(page.locator('#numbers-answer-input')).toHaveAttribute(
    'placeholder',
    'e.g. 105 or ciento cinco',
  );
  await page.fill('#numbers-answer-input', audioText);
  await page.click('#numbers-submit');
  await expect(page.locator('#numbers-result')).toHaveAttribute('data-correct', 'true');
  await expect(page.locator('#numbers-score')).toContainText('100 / 100');
  await expect(page.locator('#numbers-correct-zh')).toHaveText(audioText);
  await expect(page.locator('#numbers-correct-pinyin')).toHaveCount(0);
  // Spanish variants equal the main answer, so no duplicate variants row renders.
  await expect(page.locator('#numbers-correct-variants')).toHaveCount(0);

  // Spot your number renders and shows Spanish target words.
  await page.goto('/es/vocab/listen/numbers/spot');
  await waitForBoot(page);
  await expect(page.locator('#spot-setup')).toBeVisible();
  await expect(page.locator('#spot-back-link')).toHaveAttribute(
    'href',
    '/es/vocab/listen/numbers',
  );
  await page.click('#spot-level-easy');
  await expect(page.locator('#spot-game')).toBeVisible();
  await expect(page.locator('#spot-target')).toBeVisible();
  const targetWords = (await page.locator('#spot-target-chinese').innerText()).trim();
  expect(targetWords).not.toBe('');
  expect(targetWords).not.toMatch(/[\u4e00-\u9fff]/);
});

test('Spanish cloze: inflected token surface replaces the dictionary lemma', async ({ page }) => {
  await login(page, 'demo', 'password1234', 'es');

  // Import an inflected verb form ("Soy"); it resolves to the lemma entry "ser" (id 7).
  await page.goto('/es/vocab');
  await waitForBoot(page);
  await page.click('#vocab-import-toggle');
  await page.fill('#vocab-import-words', 'Soy');
  await page.click('#vocab-import-submit');
  await expect(page.locator('#vocab-word-7')).toBeVisible();
  await page.waitForTimeout(600);

  await page.goto('/es/vocab/cloze');
  await waitForBoot(page);
  await page.click('#cloze-source-my');
  await page.click('#cloze-start');
  await expect(page.locator('#cloze-arena')).toBeVisible();

  const correctOption = page.locator('#cloze-option-7');
  await expect(correctOption).toBeVisible();
  const optionLabel = (await correctOption.getAttribute('aria-label')) ?? '';
  expect(optionLabel.startsWith('Choose ')).toBe(true);
  const surface = optionLabel.slice('Choose '.length);
  expect(surface).not.toBe('');
  expect(surface).not.toBe('ser');
  await expect(correctOption).not.toContainText('ser');

  await correctOption.click();
  await expect(page.locator('#cloze-blank')).toHaveText(surface);
  await expect(page.locator('#cloze-sentence-text')).toContainText(surface);
});

test('Spanish gated routes: tone guess and practice redirect to /es with Spanish flash copy', async ({
  page,
}) => {
  await login(page, 'demo', 'password1234', 'es');

  await page.goto('/es/vocab/tone-guess');
  await waitForBoot(page);
  await expect(page).toHaveURL(/\/es$/);
  await expect(page.locator('#flash-group')).toContainText(
    'This feature is not available for Spanish yet.',
  );

  await page.goto('/es/practice');
  await waitForBoot(page);
  await expect(page).toHaveURL(/\/es$/);
  await expect(page.locator('#flash-group')).toContainText(
    'Pronunciation practice is not available for Spanish yet.',
  );
});

test('Spanish community, custom story wizard and rules', async ({ page }) => {
  await login(page, 'demo', 'password1234', 'es');

  await page.goto('/es/community');
  await waitForBoot(page);
  await expect(page.locator('#community-page')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Community stories' })).toBeVisible();
  await expect(page.locator('#community-hsk-filters')).toHaveAttribute(
    'aria-label',
    'Filter community stories by level',
  );
  // The mock community has A1 stories only; labels are CEFR and out-of-range level 7 is absent.
  await expect(page.locator('#community-filter-hsk-all')).toContainText('All');
  await expect(page.locator('#community-filter-hsk-1')).toContainText('A1');
  await expect(page.locator('#community-hsk-filters')).not.toContainText('HSK');
  await expect(page.locator('#community-filter-hsk-7')).toHaveCount(0);
  await expect(page.locator('#community-list')).toContainText('My Family');
  await expect(page.locator('#community-list')).toContainText('A Day at School');
  await page.click('#community-filter-hsk-1');
  await expect(page.locator('#community-filter-hsk-1')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#community-list')).toContainText('My Family');
  await expect(page.locator('#community-create-link')).toHaveAttribute('href', '/es/custom');
  await expect(page.locator('#community-offline-packs-link')).toHaveAttribute(
    'href',
    '/es/settings#offline-packs-section',
  );

  await page.goto('/es/custom');
  await waitForBoot(page);
  if (await page.locator('#custom-terms-gate').isVisible().catch(() => false)) {
    await page.locator('#custom-terms-checkbox').check();
    await page.click('#custom-terms-accept');
  }
  await expect(page.locator('#custom-kind-step')).toBeVisible();
  await expect(page.locator('#custom-kind-word_list')).toContainText(
    'Spanish words or phrases as a pool.',
  );
  await page.click('#custom-kind-word_list');
  await expect(page).toHaveURL(/\/es\/custom\/new\/word_list/);
  await waitForBoot(page);
  await expect(page.locator('#custom-details-step')).toBeVisible();
  await expect(page.locator('#custom-details-step')).toContainText(
    'Add a pool of Spanish words to weave into the story.',
  );
  await expect(page.locator('#custom-hsk-level')).toHaveValue('1');
  await expect(page.locator('#custom-hsk-level option')).toHaveText([
    'A1',
    'A2',
    'B1',
    'B2',
    'C1',
    'C2',
  ]);
  await expect(page.locator('#custom-voice')).toHaveValue('es-ES-ElviraNeural');
  await expect(page.locator('#custom-voice option[value="es-ES-XimenaNeural"]')).toHaveCount(1);
  await expect(page.locator('#custom-voice option[value="es-ES-AlvaroNeural"]')).toHaveCount(1);
  await expect(page.locator('#custom-story-title')).toHaveAttribute(
    'placeholder',
    'Mi viaje a Madrid',
  );
  await expect(page.locator('#custom-word-list')).toHaveAttribute(
    'placeholder',
    'hola, madre, casa',
  );
  await expect(page.locator('#custom-details-step')).toContainText('CEFR level');

  await page.goto('/es/rules');
  await waitForBoot(page);
  await expect(page.locator('#rules-page')).toBeVisible();
  await expect(page.locator('#rules-title')).toHaveText('Spanish rules');
  await expect(page.locator('#rules-back-link')).toHaveAttribute('href', '/es');
  await expect(page.locator('#rules-quick-facts')).toContainText('CEFR A1–C2');
  await expect(page.locator('#rule-alphabet')).toContainText('niño');
  await page.locator('#rules-toc a[data-rule-topic="questions"]').click();
  await expect(page.locator('#rule-questions')).toContainText('¿Cómo estás?');
  await expect(page.locator('#rule-questions')).toContainText('¡Qué día tan bonito!');
  await expect(page.locator('#rules-page')).not.toContainText('HSK');
});

test('Spanish car mode, account/progress CEFR copy and attribution', async ({ page }) => {
  await login(page, 'demo', 'password1234', 'es');

  await page.goto('/es/car-mode/stories');
  await waitForBoot(page);
  await expect(page.locator('#car-mode-select')).toBeVisible();
  await expect(page.locator('#car-mode-select')).toContainText(
    'Choose whole CEFR categories or pick individual stories to play automatically.',
  );
  await expect(page.locator('#car-category-hsk-1')).toContainText('A1');
  await expect(page.locator('#car-category-hsk-1')).not.toContainText('HSK');
  await expect(page.locator('#car-story-option-1')).toContainText('My Family');
  await expect(page.locator('#car-story-option-1')).toContainText('A1');

  await page.click('#car-story-option-1');
  await page.click('#car-continue-button');
  await expect(page.locator('#car-mode-options')).toBeVisible();
  await expect(page.locator('#car-mode-options')).toContainText(
    'Play each sentence in Spanish, play English, then play Spanish again.',
  );
  await page.click('#car-start-button');
  await expect(page.locator('#car-player')).toBeVisible();
  await expect(page.locator('#car-player')).toHaveAttribute(
    'data-audio-url',
    /\/api\/v1\/media\/es\/seed\/audio\/es1-1\/chapter-1\.mp3/,
  );
  await expect(page.locator('#car-current-zh-text')).toContainText(
    'Soy una mujer y vivo en una casa pequeña.',
  );
  await expect(page.locator('#car-current-en')).toContainText(
    'I am a woman and I live in a small house.',
  );

  await page.goto('/es/account');
  await waitForBoot(page);
  await expect(page.locator('#account-page')).toBeVisible();
  await expect(page.locator('#account-settings-link')).toContainText(
    'Stress marks, theme, font size, and audio',
  );
  await expect(page.locator('#account-progress-link')).toHaveAttribute('href', '/es/progress');
  await page.click('#account-progress-link');
  await expect(page).toHaveURL(/\/es\/progress$/);
  await waitForBoot(page);
  await expect(page.locator('#progress-page')).toBeVisible();
  await expect(page.locator('#progress-page')).toContainText('Vocabulary by CEFR level');
  await expect(page.locator('#progress-page')).not.toContainText('Vocabulary by HSK level');

  await page.goto('/attribution');
  await waitForBoot(page);
  const attribution = page.locator('#attribution-page');
  await expect(attribution).toBeVisible();
  await expect(attribution).toContainText('Spanish vocabulary and stories');
  await expect(attribution.locator('#attribution-spanish')).toContainText(
    'hermitdave/FrequencyWords Spanish list (MIT)',
  );
  await expect(attribution).toContainText('Chinese vocabulary and stories');
  await expect(attribution).toContainText('Russian vocabulary and stories');
});

test('Spanish settings offline packs and backup export include Spanish data', async ({
  page,
}) => {
  await login(page, 'demo', 'password1234', 'es');
  await page.goto('/es/settings');
  await waitForBoot(page);

  await expect(page.locator('#settings-page')).toBeVisible();
  await expect(page.locator('#pack-list')).toBeVisible();
  await expect(page.locator('#pack-list')).toContainText(
    'Download number audio or community stories explicitly.',
  );
  // Number packs are scoped to Spanish; the legacy zh pack is hidden here.
  await expect(page.locator('#pack-numbers-es')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('#pack-numbers')).toHaveCount(0);
  // Spanish community packs are offered (stories from the es catalog).
  await expect(page.locator('#pack-community-story-es-9201')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('#pack-community-story-es-9201')).toContainText('My Family');

  // Export backup: v2 envelope includes the es bucket alongside zh/ru.
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.click('#backup-export-button'),
  ]);
  const stream = await download.createReadStream();
  let text = '';
  for await (const chunk of stream) text += chunk.toString('utf8');
  const envelope = JSON.parse(text);
  expect(envelope.version).toBe(2);
  expect(envelope.app).toBe('bornfluent');
  expect(envelope.data.languages.es).toBeTruthy();
  expect(envelope.data.languages.zh).toBeTruthy();
  expect(envelope.data.languages.ru).toBeTruthy();
  await expect(page.locator('#backup-status')).toContainText('Downloaded');
  await expect(page.locator('#backup-import-input')).toHaveCount(1);

  // Re-importing the exported backup previews all three language buckets.
  await page.locator('#backup-import-input').setInputFiles({
    name: 'spanish-backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(text, 'utf8'),
  });
  await expect(page.locator('#backup-preview')).toBeVisible();
  await expect(page.locator('#backup-preview-es')).toContainText('Spanish:');
  await expect(page.locator('#backup-preview-zh')).toContainText('Chinese:');
  await expect(page.locator('#backup-preview-ru')).toContainText('Russian:');
});
