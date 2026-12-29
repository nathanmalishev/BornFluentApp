import { test, expect } from '@playwright/test';
import { login, resetApi, waitForBoot } from './helpers';

test.beforeEach(async ({ request }) => {
  await resetApi(request);
});

test('retention: review updates streak/goal, account analytics, goal persists after reload', async ({
  page,
  request,
}) => {
  await resetApi(request);
  await login(page);

  // Signed-in library shows the local streak/goal card with empty activity.
  await page.goto('/');
  await waitForBoot(page);
  await expect(page.locator('#streak-card')).toBeVisible();
  await expect(page.locator('#streak-count')).toHaveText('0');
  await expect(page.locator('#daily-goal-progress')).toContainText('0 / 5 reviews');

  // Complete the two due flashcard reviews.
  await page.goto('/vocab/review');
  await waitForBoot(page);
  await page.getByRole('button', { name: 'Show answer' }).click();
  await page.click('#rate-good');
  await page.getByRole('button', { name: 'Show answer' }).click();
  await page.click('#rate-easy');
  await expect(page.getByText('Review complete')).toBeVisible();
  await page.waitForTimeout(300);

  // Streak and daily goal update immediately from local activity.
  await page.goto('/');
  await waitForBoot(page);
  await expect(page.locator('#streak-count')).toHaveText('1');
  await expect(page.locator('#daily-goal-progress')).toContainText('2 / 5 reviews');
  await expect(page.locator('#streak-today-active')).toBeVisible();
  await expect(page.locator('#daily-goal-bar')).toHaveAttribute('aria-valuenow', '40');
  const todayCell = page.locator('#streak-week-strip [data-active="true"]');
  await expect(todayCell).toHaveCount(1);

  // Tapping the streak card opens the dedicated progress screen.
  await page.click('#streak-card');
  await expect(page).toHaveURL(/\/progress$/);
  await expect(page.locator('#progress-page')).toBeVisible();
  await expect(page.locator('#progress-streak-current')).toHaveText('1');
  await expect(page.locator('#progress-week-reviews')).toHaveText('2 reviews');
  await expect(page.locator('#progress-privacy')).toContainText('On this device');

  // Account analytics view reflects local events and privacy copy.
  await page.goto('/account');
  await waitForBoot(page);
  await expect(page.locator('#account-analytics-content')).toBeVisible();
  await expect(page.locator('#account-analytics-reviews')).toHaveText('2');
  await expect(page.locator('#account-analytics-privacy')).toContainText('On this device');
  await expect(page.locator('#account-analytics-section')).toContainText(
    'stored on this device only',
  );

  // Change the daily review goal in Settings; it saves immediately.
  await page.goto('/settings');
  await waitForBoot(page);
  const goalInput = page.locator('#retention-daily-reviews');
  await expect(goalInput).toHaveValue('5');
  await goalInput.fill('8');
  await expect(goalInput).toHaveValue('8');
  await page.waitForTimeout(300);

  // Reload: signed-in session, goal setting, streak and activity persist locally.
  await page.reload();
  await waitForBoot(page);
  await expect(page.locator('#retention-daily-reviews')).toHaveValue('8');
  await page.goto('/');
  await waitForBoot(page);
  await expect(page.locator('#streak-count')).toHaveText('1');
  await expect(page.locator('#daily-goal-progress')).toContainText('2 / 8 reviews');
});
