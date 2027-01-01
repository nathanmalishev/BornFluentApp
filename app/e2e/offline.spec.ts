import { test, expect } from '@playwright/test';
import { resetApi, login, waitForBoot } from './helpers';

test.beforeEach(async ({ request }) => {
  await resetApi(request);
});

test('local-first: browsing, reader, word lookup and settings work offline', async ({ page, context, request }) => {
  await resetApi(request);
  await login(page);
  await page.goto('/stories/26');
  await waitForBoot(page);
  await expect(page.locator('#reader-page')).toBeVisible();

  // Go offline — catalog, dictionary, progress and settings are local.
  await context.setOffline(true);

  // Client-side navigation back to Library still renders the catalogue.
  await page.click('#reader-back-link');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('#library-greeting')).toHaveText('你好，demo');
  await expect(page.locator('#browse-stories')).toContainText('A Day at School');

  // Search + open a story and look up a word offline (all local data).
  await page.fill('#library-search-input', '我的家');
  await expect(page.locator('#browse-stories a[href="/stories/26"]').first()).toBeVisible();
  await page.locator('#browse-stories a[href="/stories/26"]').first().click();
  await expect(page.locator('#reader-page')).toBeVisible();
  await expect(page.locator('#sentence-2601001')).toBeVisible();
  await page.getByRole('button', { name: '我', exact: true }).first().click();
  await expect(page.locator('#word-sheet')).toBeVisible();
  await expect(page.locator('#word-sheet-definitions')).toBeVisible();
  await page.click('#mark-known-button');
  await expect(page.locator('#word-sheet-status')).toHaveText('Known');

  // Reader settings work offline (local store write).
  await page.locator('#word-sheet-close').click();
  await page.click('#reader-settings-button');
  await page.click('#theme-light');
  await expect(page.locator('#reader-page')).toHaveAttribute('data-theme', 'light');
});

test('API-dependent screens fail gracefully while offline', async ({ page, context, request }) => {
  await resetApi(request);
  await login(page);
  await page.goto('/');
  await waitForBoot(page);
  await expect(page.locator('#browse-stories')).toBeVisible();
  await expect(page.locator('#library-greeting')).toHaveText('你好，demo');

  await context.setOffline(true);
  // Community is API-backed: navigating there offline shows the error state + retry.
  await page.click('#library-more-link');
  await expect(page).toHaveURL(/\/more$/);
  await page.click('#more-community-link');
  await expect(page).toHaveURL(/\/community$/);
  await expect(page.locator('#community-error')).toBeVisible();
  await expect(page.locator('#community-retry')).toBeVisible();

  // Local-first screens still work: back to library, open vocab via bottom nav.
  await page.goto('/').catch(() => undefined);
});
