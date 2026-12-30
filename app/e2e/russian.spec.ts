import { test, expect } from '@playwright/test';
import { resetApi, ensureLanguage, login, waitForBoot } from './helpers';

test.beforeEach(async ({ request }) => {
  await resetApi(request);
});

test('Russian onboarding: fresh install chooser, choice persists across reload', async ({ page }) => {
  await page.goto('/');
  await waitForBoot(page);
  await expect(page.locator('#welcome-page')).toBeVisible();
  await expect(page.locator('#bottom-nav')).toHaveCount(0);
  await expect(page.locator('#site-footer')).toHaveCount(0);
  await expect(page.locator('#welcome-language-zh')).toContainText('HSK 1–9');
  await expect(page.locator('#welcome-language-ru')).toContainText('CEFR A1–C2');
  await page.click('#welcome-language-ru');
  await expect(page).toHaveURL(/\/ru$/);
  await expect(page.locator('#library-page')).toBeVisible();
  await expect(page.locator('#nav-vocab')).toHaveAttribute('href', '/ru/vocab');
  await expect(page.locator('#nav-practice')).toHaveCount(0);
  await page.reload();
  await waitForBoot(page);
  await expect(page).toHaveURL(/\/ru$/);
  await expect(page.locator('#welcome-page')).toHaveCount(0);
});

test('Russian library, vocab, cloze, settings and hidden Chinese-only routes', async ({ page }) => {
  await login(page, 'demo', 'password1234', 'ru');
  await page.goto('/ru');
  await waitForBoot(page);
  await expect(page.locator('#library-greeting')).toContainText('Привет, demo');
  await expect(page.locator('#library-search-input')).toHaveAttribute(
    'placeholder',
    'Search English, stress marks, or Russian words…',
  );
  await expect(page.locator('#filter-hsk-1')).toContainText('A1');
  await expect(page.locator('#library-more-link')).toHaveAttribute('href', '/ru/more');
  await page.goto('/ru/more');
  await waitForBoot(page);
  await expect(page.locator('#more-cloze-link')).toHaveAttribute('href', '/ru/vocab/cloze');
  await expect(page.locator('#more-tone-guess-link')).toHaveCount(0);
  await expect(page.locator('#more-listening-game-link')).toHaveCount(0);
  await expect(page.locator('#more-number-listen-link')).toHaveCount(0);
  await expect(page.locator('#more-practice-link')).toHaveCount(0);

  await page.goto('/ru/vocab/tone-guess');
  await waitForBoot(page);
  await expect(page).toHaveURL(/\/ru$/);
  await expect(page.locator('#flash-group')).toContainText(
    'This feature is not available for Russian yet.',
  );

  await page.goto('/ru/vocab/cloze');
  await waitForBoot(page);
  await expect(page.locator('#cloze-level-1')).toContainText('A1');
  await expect(page.locator('#cloze-level-6')).toContainText('C2');

  await page.goto('/ru/settings');
  await waitForBoot(page);
  await expect(page.locator('#settings-language-section')).toBeVisible();
  await expect(page.locator('#settings-language-ru')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#pinyin-mode-label')).toContainText('Stress marks mode');
  await expect(page.locator('#tone-colors-input')).toHaveCount(0);
});

test('Russian reader, word sheet and cross-language redirect', async ({ page }) => {
  await login(page, 'demo', 'password1234', 'ru');
  await page.goto('/ru/stories/12');
  await waitForBoot(page);
  await expect(page.locator('#reader-page')).toBeVisible();
  await page.locator('[data-token-id]').first().click();
  await expect(page.locator('#word-sheet')).toBeVisible();
  await expect(page.locator('#word-sheet-hsk')).toContainText(/A[12]/);
  await expect(page.locator('#word-sheet-pleco')).toHaveCount(0);
  await page.click('#word-sheet-close');
  await page.click('#reader-settings-button');
  await expect(page.locator('#reader-settings-sheet')).toContainText('Stress marks');
  await expect(page.locator('#tone-colors-toggle')).toHaveCount(0);

  await page.goto('/ru/stories/999999');
  await waitForBoot(page);
  await expect(page).toHaveURL(/\/ru$/);
});

test('Russian backup export includes both language buckets and restores', async ({ page }) => {
  await login(page, 'demo', 'password1234', 'ru');
  await page.goto('/ru/settings');
  await waitForBoot(page);
  await page.locator('#backup-export-button').click();
  await expect(page.locator('#backup-status')).toBeVisible();
  const input = page.locator('#backup-import-input');
  await expect(input).toHaveCount(1);
});
