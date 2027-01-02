import { test, expect } from '@playwright/test';
import { resetApi, login, waitForBoot } from './helpers';

test.beforeEach(async ({ request }) => {
  await resetApi(request);
});

test('French onboarding: fresh install chooser, /fr home, persists across reload', async ({
  page,
}) => {
  await page.goto('/');
  await waitForBoot(page);
  await expect(page.locator('#welcome-page')).toBeVisible();
  await expect(page.locator('#bottom-nav')).toHaveCount(0);
  await expect(page.locator('#site-footer')).toHaveCount(0);

  const card = page.locator('#welcome-language-fr');
  await expect(card).toBeVisible();
  await expect(card).toContainText('Français');
  await expect(card).toContainText('FRENCH');
  await expect(card).toContainText('CEFR A1–C2');
  await expect(card).toContainText('Listening games, French audio');

  await page.click('#welcome-language-fr');
  await expect(page).toHaveURL(/\/fr$/);
  await expect(page.locator('#library-page')).toBeVisible();
  await expect(page.locator('#library-greeting')).toContainText('Bonjour, ');
  await expect(page.locator('#nav-vocab')).toHaveAttribute('href', '/fr/vocab');

  await page.reload();
  await waitForBoot(page);
  await expect(page).toHaveURL(/\/fr$/);
  await expect(page.locator('#welcome-page')).toHaveCount(0);
  await expect(page.locator('#library-greeting')).toContainText('Bonjour, reader');
});

test('French settings: language cards, hidden reading aid, zh↔fr route prefix', async ({
  page,
}) => {
  await login(page, 'demo', 'password1234', 'fr');
  await page.goto('/fr/settings');
  await waitForBoot(page);

  await expect(page.locator('#settings-page')).toBeVisible();
  await expect(page.locator('#settings-language-section')).toBeVisible();
  for (const code of ['zh', 'ru', 'es', 'fr']) {
    await expect(page.locator(`#settings-language-${code}`)).toBeVisible();
  }
  await expect(page.locator('#settings-language-fr')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#settings-language-fr')).toContainText('Français');
  await expect(page.locator('#settings-language-fr')).toContainText(
    'CEFR A1–C2 · Listening games, French audio',
  );
  await expect(page.locator('#settings-rules-link')).toHaveAttribute('href', '/fr/rules');
  await expect(page.locator('#settings-rules-link')).toContainText('French rules');

  // French has no reading-aid control and hides Chinese-only options.
  await expect(page.locator('#pinyin-mode-label')).toHaveCount(0);
  await expect(page.locator('#pinyin-mode-off')).toHaveCount(0);
  await expect(page.locator('#tone-colors-input')).toHaveCount(0);
  await expect(page.locator('#script-simplified')).toHaveCount(0);
  await expect(page.locator('#show-english-input')).toBeVisible();
  await expect(page.locator('#settings-page')).toContainText(
    'How French text and translations appear in the reader.',
  );
  await expect(page.locator('#offline-section')).toContainText(
    'Extra offline downloads for number audio and community stories.',
  );

  await page.click('#settings-language-zh');
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.locator('#settings-language-zh')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#nav-vocab')).toHaveAttribute('href', '/vocab');
  await page.click('#settings-language-fr');
  await expect(page).toHaveURL(/\/fr\/settings$/);
  await expect(page.locator('#settings-language-fr')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#nav-vocab')).toHaveAttribute('href', '/fr/vocab');
});

test('French library: greeting, 19 official stories, CEFR filters, search copy, no tone guesser', async ({
  page,
}) => {
  await login(page, 'demo', 'password1234', 'fr');
  await page.goto('/fr');
  await waitForBoot(page);

  await expect(page.locator('#library-page')).toBeVisible();
  await expect(page.locator('#library-greeting')).toHaveText('Bonjour, demo');
  await expect(page.locator('#library-search-input')).toHaveAttribute(
    'placeholder',
    'Search English, French, or accents…',
  );
  await expect(page.locator('#library-search-hint')).toContainText(
    'Find stories by meaning or words — ranked by how often the word appears.',
  );
  await expect(page.locator('#library-category-library')).toContainText('19 stories');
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
  await expect(page.locator('#library-more-link')).toHaveAttribute('href', '/fr/more');
  await expect(page.locator('#library-car-mode-link')).toHaveAttribute('href', '/fr/car-mode');
  await expect(page.locator('#site-footer')).toContainText('French graded reader');

  await page.click('#filter-category-official');
  await expect(page.locator('#library-count')).toHaveText('19 stories');
  await page.click('#filter-hsk-1');
  await expect(page.locator('#library-count')).toHaveText('4 stories');
  const firstCard = page.locator('#story-card-1');
  await expect(firstCard).toBeVisible();
  await expect(firstCard).toContainText('A1');
  await expect(firstCard).not.toContainText('HSK');
});

test('French reader: no reading aid, fr/seed audio, CEFR word sheet and settings, not-found redirect', async ({
  page,
}) => {
  await login(page, 'demo', 'password1234', 'fr');
  await page.goto('/fr/stories/1');
  await waitForBoot(page);

  const reader = page.locator('#reader-page');
  await expect(reader).toBeVisible();
  await expect(page).toHaveTitle(/My Family/);
  await expect(page).toHaveTitle(/A1/);
  await expect(reader).toHaveAttribute('data-pinyin-mode', 'off');
  await expect(reader).toHaveAttribute('data-tone-colors', 'false');
  await expect(reader.getByRole('heading', { name: 'Le matin' }).first()).toBeVisible();
  await expect(reader).toContainText('Morning');
  const sentence = page.locator('#sentence-101001');
  await expect(sentence).toBeVisible();
  await expect(sentence).toHaveAttribute('data-sentence-id', '101001');
  const surfaces = await sentence
    .locator('[data-token-id]')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-surface')));
  expect(surfaces).toEqual([
    'J',
    'habite',
    'dans',
    'une',
    'petite',
    'maison',
    'avec',
    'ma',
    'famille',
  ]);

  await expect(page.locator('#audio-player')).toHaveAttribute(
    'data-audio-url',
    /\/api\/v1\/media\/fr\/seed\/audio\/fr1-1\/chapter-1\.mp3/,
  );
  await expect(page.locator('#reader-audio')).toHaveAttribute(
    'src',
    /\/api\/v1\/media\/fr\/seed\/audio\/fr1-1\/chapter-1\.mp3/,
  );

  // No reading-aid span or data-pinyin attribute on French tokens.
  const token = sentence.locator('[data-token-id][data-surface="maison"]').first();
  await expect(token).toBeVisible();
  await expect(token).not.toHaveAttribute('data-pinyin', /.*/);
  await expect(sentence.locator('[id$="-pinyin"]')).toHaveCount(0);

  await token.click();
  await expect(page.locator('#word-sheet')).toBeVisible();
  await expect(page.locator('#word-sheet-surface')).toHaveText('maison');
  await expect(page.locator('#word-sheet-pinyin')).toHaveCount(0);
  await expect(page.locator('#word-sheet-hsk')).toHaveText('A1');
  await expect(page.locator('#word-sheet-pleco')).toHaveCount(0);
  await page.click('#word-sheet-close');
  await expect(page.locator('#word-sheet')).toBeHidden();

  await page.click('#reader-settings-button');
  const settingsSheet = page.locator('#reader-settings-sheet');
  await expect(settingsSheet).toBeVisible();
  await expect(settingsSheet).not.toContainText('Stress marks');
  await expect(settingsSheet).not.toContainText('Pinyin');
  await expect(page.locator('#pinyin-mode-off')).toHaveCount(0);
  await expect(page.locator('#tone-colors-toggle')).toHaveCount(0);
  await expect(page.locator('#show-english-toggle')).toBeVisible();
  await page.click('#reader-settings-close');

  await page.goto('/fr/stories/999999');
  await waitForBoot(page);
  await expect(page).toHaveURL(/\/fr$/);
});

test('French vocab import and flashcards: French copy, CEFR badges, no reading aid or Pleco', async ({
  page,
}) => {
  await login(page, 'demo', 'password1234', 'fr');

  await page.goto('/fr/vocab/review');
  await waitForBoot(page);
  await expect(page.locator('#flashcards-page')).toBeVisible();
  await expect(page.locator('#flashcard-empty')).toBeVisible();
  await expect(page.locator('#flashcards-page')).not.toContainText('HSK');

  await page.goto('/fr/vocab');
  await waitForBoot(page);
  await expect(page.locator('#vocab-page')).toBeVisible();
  await expect(page.locator('#vocab-search')).toHaveAttribute(
    'placeholder',
    'French or English',
  );

  await page.click('#vocab-import-toggle');
  await expect(page.locator('#vocab-import-panel')).toContainText(
    'Paste French words separated by commas and choose zero or more tags.',
  );
  await expect(page.locator('#vocab-import-words')).toHaveAttribute(
    'placeholder',
    'bonjour, mère, maison',
  );

  await page.fill('#vocab-import-words', '你好 привет');
  await page.click('#vocab-import-submit');
  await expect(page.locator('#vocab-import-error')).toContainText(
    'Enter at least one French word separated by commas.',
  );

  await page.fill('#vocab-import-words', 'supercalifragilisticoexpialidoso');
  await page.click('#vocab-import-submit');
  await expect(page.locator('#vocab-import-error')).toContainText(
    'No words were imported. Make sure each entry contains French letters or accents.',
  );

  await page.fill('#vocab-import-words', 'bonjour, maison');
  await page.click('#vocab-import-submit');
  const bonjour = page.locator('#vocab-word-123');
  const maison = page.locator('#vocab-word-81');
  await expect(bonjour).toBeVisible();
  await expect(maison).toBeVisible();
  await expect(bonjour).toContainText('bonjour');
  await expect(bonjour).toContainText('A1');
  await expect(bonjour).not.toContainText('HSK');
  await expect(page.locator('#vocab-pleco-123')).toHaveCount(0);
  await expect(page.locator('#vocab-pleco-81')).toHaveCount(0);

  await page.goto('/fr/vocab/review');
  await waitForBoot(page);
  const card = page.locator('#flashcard');
  await expect(card).toBeVisible();
  await expect(card).toContainText(/A1/);
  await expect(card).not.toContainText('HSK');
  await page.click('#show-answer-button');
  await expect(page.locator('#flashcard-ratings')).toBeVisible();
  await expect(page.locator('#flashcard-pinyin')).toHaveCount(0);
  await expect(page.locator('#flashcard-pleco')).toHaveCount(0);
});

test('French listening game and number games: CEFR setup, French numbers and spot flow', async ({
  page,
}) => {
  await login(page, 'demo', 'password1234', 'fr');

  await page.goto('/fr/vocab/listen');
  await waitForBoot(page);
  await expect(page.locator('#listening-setup')).toBeVisible();
  await expect(page.locator('#listening-setup-heading')).toContainText('Choose your CEFR level');
  await expect(page.locator('#listening-setup-intro')).toContainText('Answer in French or English');
  await expect(page.locator('#listening-levels-heading')).toContainText('CEFR levels');
  await expect(page.locator('#listening-level-1')).toContainText('A1');
  await expect(page.locator('#listening-level-6')).toContainText('C2');
  await expect(page.locator('#listening-level-7')).toHaveCount(0);

  await page.click('#listening-level-1');
  await expect(page.locator('#listening-question')).toBeVisible();
  await expect(page.locator('#listening-selection-label')).toContainText('A1 · 10 questions');
  await expect(page.locator('#listening-question')).toHaveAttribute(
    'data-audio-url',
    /fr\/seed\/audio\//,
  );
  await expect(page.locator('#listen-answer-hint')).toContainText(
    'Write the sentence in French or English.',
  );

  await page.goto('/fr/vocab/listen/numbers');
  await waitForBoot(page);
  await expect(page.locator('#numbers-setup')).toBeVisible();
  await expect(page.locator('#numbers-setup')).toContainText('French words');
  await expect(page.locator('#numbers-setup')).not.toContainText('Chinese characters');
  await expect(page.locator('#numbers-back-link')).toHaveAttribute('href', '/fr/vocab/listen');
  await page.click('#numbers-level-easy');
  const question = page.locator('#numbers-question');
  await expect(question).toBeVisible();
  await expect(question).toHaveAttribute(
    'data-audio-url',
    /\/api\/v1\/media\/fr\/seed\/audio\/numbers\//,
  );
  const audioText = (await question.getAttribute('data-audio-text')) ?? '';
  expect(audioText).toBeTruthy();
  expect(audioText).not.toMatch(/[\u4e00-\u9fff]/);
  await expect(page.locator('#numbers-answer-input')).toHaveAttribute(
    'placeholder',
    'e.g. 105 or cent cinq',
  );
  await page.fill('#numbers-answer-input', audioText.replace(/-/g, ' '));
  await page.click('#numbers-submit');
  await expect(page.locator('#numbers-result')).toHaveAttribute('data-correct', 'true');
  await expect(page.locator('#numbers-score')).toContainText('100 / 100');
  await expect(page.locator('#numbers-correct-zh')).toHaveText(audioText);
  await expect(page.locator('#numbers-correct-pinyin')).toHaveCount(0);
  await expect(page.locator('#numbers-correct-variants')).toHaveCount(0);

  await page.goto('/fr/vocab/listen/numbers/spot');
  await waitForBoot(page);
  await expect(page.locator('#spot-setup')).toBeVisible();
  await expect(page.locator('#spot-back-link')).toHaveAttribute(
    'href',
    '/fr/vocab/listen/numbers',
  );
  await page.click('#spot-level-easy');
  await expect(page.locator('#spot-game')).toBeVisible();
  const targetWords = (await page.locator('#spot-target-chinese').innerText()).trim();
  expect(targetWords).not.toBe('');
  expect(targetWords).not.toMatch(/[\u4e00-\u9fff]/);
});

test('French cloze: inflected token surface replaces the dictionary lemma without reading aid', async ({
  page,
}) => {
  await login(page, 'demo', 'password1234', 'fr');

  await page.goto('/fr/vocab');
  await waitForBoot(page);
  await page.waitForLoadState('networkidle');
  await page.click('#vocab-import-toggle');
  await page.fill('#vocab-import-words', 'Habite');
  await page.click('#vocab-import-submit');
  await expect(page.locator('#vocab-word-169')).toBeVisible();
  await expect(page.locator('#flash-group')).toContainText('Imported 1 word');
  await page.waitForFunction(async () => {
    const state = await new Promise<any>((resolve) => {
      const req = indexedDB.open('bornfluent');
      req.onerror = () => resolve(null);
      req.onsuccess = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('kv')) {
          db.close();
          resolve(null);
          return;
        }
        const tx = db.transaction('kv', 'readonly');
        const get = tx.objectStore('kv').get('app-state-v1');
        get.onsuccess = () => {
          db.close();
          resolve(get.result);
        };
        get.onerror = () => {
          db.close();
          resolve(null);
        };
      };
    });
    return !!state?.languages?.fr?.wordProgress?.['169'];
  });

  await page.goto('/fr/vocab/cloze');
  await waitForBoot(page);
  await page.click('#cloze-source-my');
  await page.click('#cloze-start');
  await expect(page.locator('#cloze-arena')).toBeVisible();

  const correctOption = page.locator('#cloze-option-169');
  await expect(correctOption).toBeVisible();
  const optionLabel = (await correctOption.getAttribute('aria-label')) ?? '';
  expect(optionLabel.startsWith('Choose ')).toBe(true);
  const surface = optionLabel.slice('Choose '.length);
  expect(surface).not.toBe('');
  expect(surface).not.toBe('habiter');
  await correctOption.click();
  await expect(page.locator('#cloze-blank')).toHaveText(surface);
  await expect(page.locator('#cloze-sentence-pinyin')).toHaveCount(0);
});

test('French gated routes, community, custom wizard, rules and attribution', async ({
  page,
}) => {
  await login(page, 'demo', 'password1234', 'fr');

  await page.goto('/fr/vocab/tone-guess');
  await waitForBoot(page);
  await expect(page).toHaveURL(/\/fr$/);
  await expect(page.locator('#flash-group')).toContainText(
    'This feature is not available for French yet.',
  );

  await page.goto('/fr/practice');
  await waitForBoot(page);
  await expect(page).toHaveURL(/\/fr$/);
  await expect(page.locator('#flash-group')).toContainText(
    'Pronunciation practice is not available for French yet.',
  );

  await page.goto('/fr/community');
  await waitForBoot(page);
  await expect(page.locator('#community-page')).toBeVisible();
  await expect(page.locator('#community-hsk-filters')).toHaveAttribute(
    'aria-label',
    'Filter community stories by level',
  );
  await expect(page.locator('#community-filter-hsk-1')).toContainText('A1');
  await expect(page.locator('#community-hsk-filters')).not.toContainText('HSK');
  await expect(page.locator('#community-list')).toContainText('My Family');
  await expect(page.locator('#community-create-link')).toHaveAttribute('href', '/fr/custom');

  await page.goto('/fr/custom');
  await waitForBoot(page);
  if (await page.locator('#custom-terms-gate').isVisible().catch(() => false)) {
    await page.locator('#custom-terms-checkbox').check();
    await page.click('#custom-terms-accept');
  }
  await expect(page.locator('#custom-kind-step')).toBeVisible();
  await expect(page.locator('#custom-kind-word_list')).toContainText(
    'French words or phrases as a pool.',
  );
  await page.click('#custom-kind-word_list');
  await expect(page).toHaveURL(/\/fr\/custom\/new\/word_list/);
  await waitForBoot(page);
  await expect(page.locator('#custom-hsk-level')).toHaveValue('1');
  await expect(page.locator('#custom-hsk-level option')).toHaveText([
    'A1',
    'A2',
    'B1',
    'B2',
    'C1',
    'C2',
  ]);
  await expect(page.locator('#custom-voice')).toHaveValue('fr-FR-DeniseNeural');
  await expect(page.locator('#custom-voice option[value="fr-FR-EloiseNeural"]')).toHaveCount(1);
  await expect(page.locator('#custom-voice option[value="fr-FR-HenriNeural"]')).toHaveCount(1);
  await expect(page.locator('#custom-story-title')).toHaveAttribute(
    'placeholder',
    'Mon voyage à Paris',
  );
  await expect(page.locator('#custom-word-list')).toHaveAttribute(
    'placeholder',
    'bonjour, mère, maison',
  );

  await page.goto('/fr/rules');
  await waitForBoot(page);
  await expect(page.locator('#rules-title')).toHaveText('French rules');
  await expect(page.locator('#rules-back-link')).toHaveAttribute('href', '/fr');
  await expect(page.locator('#rules-quick-facts')).toContainText('CEFR A1–C2');
  await expect(page.locator('#rule-alphabet')).toContainText('Bonjour');
  await page.locator('#rules-toc a[data-rule-topic="past"]').click();
  await expect(page.locator('#rule-past')).toContainText('passé composé');
  await expect(page.locator('#rule-past')).toContainText('imparfait');
  await expect(page.locator('#rules-page')).not.toContainText('HSK');

  await page.goto('/attribution');
  await waitForBoot(page);
  const attribution = page.locator('#attribution-page');
  await expect(attribution).toBeVisible();
  await expect(attribution).toContainText('French vocabulary and stories');
  await expect(attribution.locator('#attribution-french')).toContainText(
    'Azure AI Speech French neural voices',
  );
});

test('French car mode, account/progress CEFR copy, offline packs and backup export', async ({
  page,
}) => {
  await login(page, 'demo', 'password1234', 'fr');

  await page.goto('/fr/car-mode/stories');
  await waitForBoot(page);
  await expect(page.locator('#car-mode-select')).toContainText(
    'Choose whole CEFR categories or pick individual stories to play automatically.',
  );
  await expect(page.locator('#car-category-hsk-1')).toContainText('A1');
  await expect(page.locator('#car-story-option-1')).toContainText('My Family');
  await page.click('#car-story-option-1');
  await page.click('#car-continue-button');
  await expect(page.locator('#car-mode-options')).toContainText(
    'Play each sentence in French, play English, then play French again.',
  );
  await page.click('#car-start-button');
  await expect(page.locator('#car-player')).toHaveAttribute(
    'data-audio-url',
    /\/api\/v1\/media\/fr\/seed\/audio\/fr1-1\/chapter-1\.mp3/,
  );
  await expect(page.locator('#car-current-zh-text')).toContainText(
    "J'habite dans une petite maison avec ma famille.",
  );
  await expect(page.locator('#car-current-pinyin')).toHaveCount(0);

  await page.goto('/fr/account');
  await waitForBoot(page);
  await expect(page.locator('#account-settings-link')).toContainText(
    'Theme, font size, and audio',
  );
  await expect(page.locator('#account-settings-link')).not.toContainText('Stress marks');
  await page.click('#account-progress-link');
  await expect(page).toHaveURL(/\/fr\/progress$/);
  await waitForBoot(page);
  await expect(page.locator('#progress-page')).toContainText('Vocabulary by CEFR level');
  await expect(page.locator('#progress-page')).not.toContainText('Vocabulary by HSK level');

  await page.goto('/fr/settings');
  await waitForBoot(page);
  await expect(page.locator('#pack-list')).toBeVisible();
  await expect(page.locator('#pack-numbers-fr')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('#pack-numbers')).toHaveCount(0);
  await expect(page.locator('#pack-numbers-es')).toHaveCount(0);
  await expect(page.locator('#pack-community-story-fr-9301')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('#pack-community-story-fr-9301')).toContainText('My Family');

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.click('#backup-export-button'),
  ]);
  const stream = await download.createReadStream();
  let text = '';
  for await (const chunk of stream) text += chunk.toString('utf8');
  const envelope = JSON.parse(text);
  expect(envelope.version).toBe(2);
  expect(envelope.data.languages.fr).toBeTruthy();
  expect(envelope.data.languages.es).toBeTruthy();
  expect(envelope.data.languages.zh).toBeTruthy();
  await expect(page.locator('#backup-status')).toContainText('Downloaded');

  await page.locator('#backup-import-input').setInputFiles({
    name: 'french-backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(text, 'utf8'),
  });
  await expect(page.locator('#backup-preview')).toBeVisible();
  await expect(page.locator('#backup-preview-fr')).toContainText('French:');
  await expect(page.locator('#backup-preview-es')).toContainText('Spanish:');
  await expect(page.locator('#backup-preview-zh')).toContainText('Chinese:');
});
