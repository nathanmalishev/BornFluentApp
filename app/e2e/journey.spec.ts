import { test, expect } from '@playwright/test';
import { resetApi, login, waitForBoot } from './helpers';

test.beforeEach(async ({ request }) => {
  await resetApi(request);
});

test('auth: guest browse, protected redirect, bad login, good login, logout', async ({ page }) => {
  await page.goto('/');
  await waitForBoot(page);
  await expect(page.locator('#library-greeting')).toHaveText('你好，reader');
  await expect(page.locator('#library-sign-in')).toBeVisible();

  // Protected route redirects to login with return_to.
  await page.goto('/vocab');
  await expect(page).toHaveURL(/\/users\/log-in\?return_to=%2Fvocab/);
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();

  // Wrong credentials → alert with API error.
  await page.fill('#user_username', 'demo');
  await page.fill('#user_password', 'not-the-password');
  await page.click('#login-submit');
  await expect(page.getByRole('alert').first()).toBeVisible();

  // Correct credentials → redirected back to /vocab.
  await page.fill('#user_password', 'password1234');
  await page.click('#login-submit');
  await expect(page).toHaveURL(/\/vocab$/);
  await expect(page.getByRole('heading', { name: 'Vocabulary' })).toBeVisible();

  // Account page, profile details, logout.
  await page.goto('/account');
  await waitForBoot(page);
  await expect(page.locator('#account-username')).toHaveText('demo');
  await expect(page.locator('#account-words-saved')).toHaveText('6');
  await expect(page.locator('#account-words-known')).toHaveText('2');
  await page.click('#logout-button');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('#library-greeting')).toHaveText('你好，reader');
  const token = await page.evaluate(() => localStorage.getItem('bf:token'));
  expect(token).toBeNull();
});

test('library: seeded progress, search, level filters, open reader', async ({ page, request }) => {
  await resetApi(request);
  await login(page);
  await page.goto('/');
  await waitForBoot(page);
  await expect(page.locator('#library-greeting')).toHaveText('你好，demo');
  // Seeded in-progress story (Hello! 35%) + completed story; Continue hero.
  await expect(page.locator('#continue-hero')).toBeVisible();
  await expect(page.locator('#continue-hero')).toContainText('Hello!');
  await expect(page.locator('#continue-hero')).toContainText('35%');
  await expect(page.locator('#library-new-shelf')).toBeVisible();
  await expect(page.locator('#browse-stories')).toBeVisible();

  // Search filters the browse grid.
  const search = page.locator('#library-search-input');
  await search.fill('family');
  await expect(page).toHaveURL(/[?&]q=family/);
  await expect(page.locator('#library-search-summary')).toBeVisible();
  await expect(page.locator('#browse-stories')).toContainText('My Family');
  await expect(page.locator('#browse-stories')).not.toContainText('Are You Hungry?');
  await page.click('#library-search-clear');
  await expect(page).toHaveURL(/\/$/);

  // HSK level filter.
  await page.locator('#filter-hsk-2').click();
  await expect(page).toHaveURL(/[?&]level=2/);
  await expect(page.locator('#browse-stories')).toContainText('HSK 2');
  await expect(page.locator('#browse-stories')).not.toContainText('Are You Hungry?');

  // Open a story from the grid.
  await page.locator('#filter-hsk-all').click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('#filter-hsk-all')).toHaveAttribute('aria-pressed', 'true');
  const href = await page
    .locator('#browse-stories a[href^="/stories/"]')
    .first()
    .getAttribute('href');
  await page.locator(`#browse-stories a[href="${href}"]`).first().click({ timeout: 15000 });
  await expect(page).toHaveURL(new RegExp(href!.replace('/', '\\/')));
  await expect(page.locator('#reader-page')).toBeVisible();
});

test('reader: tokens, word sheet marking, settings, chapter navigation, audio request', async ({ page, request }) => {
  await resetApi(request);
  await login(page);
  await page.goto('/stories/26');
  await waitForBoot(page);
  const reader = page.locator('#reader-page');
  await expect(reader).toBeVisible();
  await expect(reader).toHaveAttribute('data-chapter-id', '2601');
  await expect(page.locator('#audio-player')).toBeVisible();
  await expect(page.locator('#audio-chapter-label')).toContainText('Chapter 1/3');
  await expect(page.locator('#sentence-2601001')).toBeVisible();

  // Open word sheet by tapping a token.
  await page.getByRole('button', { name: '我', exact: true }).first().click();
  await expect(page.locator('#word-sheet')).toBeVisible();
  await expect(page.locator('#word-sheet-surface')).toHaveText('我');
  await page.click('#mark-known-button');
  await expect(page.locator('#word-sheet-status')).toHaveText('Known');
  await page.locator('#word-sheet-close, #word-sheet-backdrop').first().click();
  await expect(page.locator('#word-sheet')).not.toBeVisible();

  // Reader settings sheet updates settings immediately.
  await page.click('#reader-settings-button');
  await expect(page.locator('#reader-settings-sheet')).toBeVisible();
  await page.click('#pinyin-mode-full');
  await expect(reader).toHaveAttribute('data-pinyin-mode', 'full');
  await page.click('#show-english-toggle');
  await expect(reader).toHaveAttribute('data-show-english', 'true');
  await expect(page.getByText('My Family', { exact: true }).first()).toBeVisible();
  await page.click('#continuous-reading-toggle');
  await expect(page.locator('#chapter-tabs')).toBeVisible();
  await page.locator('#reader-settings-close').click();

  // Chapter navigation via top bar.
  await page.click('#chapter-next-button');
  await expect(reader).toHaveAttribute('data-chapter-id', '2602');

  // Audio playback starts (and resolves chapter audio from the API).
  const requests: string[] = [];
  page.on('request', (req) => requests.push(req.url()));
  await page.click('#audio-play-button');
  await expect(page.locator('#audio-play-button')).toHaveAttribute('aria-label', 'Pause audio');
});

test('vocab: due summary, stats, import words, search', async ({ page, request }) => {
  await resetApi(request);
  await login(page);
  await page.goto('/vocab');
  await waitForBoot(page);
  await expect(page.getByRole('heading', { name: 'Vocabulary' })).toBeVisible();
  await expect(page.locator('#due-count')).toHaveText('2');
  await expect(page.locator('#vocab-stats')).toContainText('6');
  await expect(page.locator('#start-review-link')).toBeVisible();

  // Import two new words into a category.
  await page.click('#vocab-import-toggle');
  await expect(page.locator('#vocab-import-panel')).toBeVisible();
  await page.fill('#vocab-import-words', '猫, 狗');
  await page.selectOption('#vocab-import-status', 'learning');
  await page.fill('#vocab-import-new-category', 'Animals');
  await page.click('#vocab-import-submit');
  await expect(page.getByText('Imported 2 words into Animals')).toBeVisible();
  await expect(page.locator('#vocab-list')).toContainText('猫');
  await expect(page.locator('#vocab-list')).toContainText('狗');

  // Search filters the list.
  await page.fill('#vocab-search', '猫');
  await expect(page.locator('#vocab-list')).toContainText('猫');
  await expect(page.locator('#vocab-list')).not.toContainText('狗');
  await expect(page.locator('#vocab-list')).not.toContainText('谢谢');
});

test('flashcards: reveal, rate through session, completion and empty state', async ({ page, request }) => {
  await resetApi(request);
  await login(page);
  await page.goto('/vocab/review');
  await waitForBoot(page);
  await expect(page.getByRole('heading', { name: 'Flashcards' })).toBeVisible();
  await expect(page.getByText('Reviewed 0 of 2')).toBeVisible();

  // Card 1
  await page.getByRole('button', { name: 'Show answer' }).click();
  await expect(page.locator('#flashcard-ratings')).toBeVisible();
  await expect(page.locator('#rate-good')).toBeVisible();
  await page.click('#rate-good');

  // Card 2
  await page.getByRole('button', { name: 'Show answer' }).click();
  await page.click('#rate-easy');

  await expect(page.getByText('Review complete')).toBeVisible();
  await expect(page.getByText('You reviewed 2 words.')).toBeVisible();

  // Due queue is empty afterwards (allow the local IndexedDB write to flush).
  await page.waitForTimeout(500);
  await page.goto('/vocab/review');
  await waitForBoot(page);
  await expect(page.getByText(/caught up/i).first()).toBeVisible();
});

test('settings: preferences persist and save flash', async ({ page, request }) => {
  await resetApi(request);
  await login(page);
  await page.goto('/settings');
  await waitForBoot(page);
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await expect(page.locator('#pinyin-mode-smart')).toHaveAttribute('aria-pressed', 'true');

  await page.click('#pinyin-mode-full');
  await expect(page.locator('#pinyin-mode-full')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('label', { has: page.locator('#tone-colors-input') }).click();
  await expect(page.locator('#tone-colors-input')).not.toBeChecked();
  await page.click('#theme-light');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.click('#save-settings-button');
  await expect(page.getByText('Settings saved.')).toBeVisible();

  // Reload: settings hydrated from local store / sync (let IDB write flush).
  await page.waitForTimeout(500);
  await page.reload();
  await waitForBoot(page);
  await expect(page.locator('#pinyin-mode-full')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

  // Offline section present, auto-cache toggle toggles.
  await expect(page.getByText('Offline & downloads')).toBeVisible();
  const toggle = page.locator('#auto-cache-stories-input');
  await expect(toggle).toBeChecked();
  await page.locator('label', { has: toggle }).click();
  await expect(toggle).not.toBeChecked();
  await expect(page.locator('#download-vocab-button')).toBeVisible();
});
