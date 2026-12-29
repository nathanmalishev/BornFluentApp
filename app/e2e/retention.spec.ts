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
  await expect(page.locator('#progress-milestone-7')).toHaveAttribute('data-earned', 'false');
  await expect(page.locator('#progress-milestone-next')).toContainText('Next milestone: 7 days');
  await expect(page.locator('#progress-weekly-recap')).toBeVisible();
  await expect(page.locator('#progress-recap-reviews')).toHaveText('2');
  await expect(page.locator('#progress-recap-next-link')).toBeVisible();

  // Account analytics view reflects local events and privacy copy.
  await page.goto('/account');
  await waitForBoot(page);
  await expect(page.locator('#account-analytics-content')).toBeVisible();
  await expect(page.locator('#account-analytics-reviews')).toHaveText('2');
  await expect(page.locator('#account-analytics-privacy')).toContainText('On this device');
  await expect(page.locator('#account-analytics-section')).toContainText(
    'stored on this device only',
  );
  await expect(page.locator('#account-progress-link')).toHaveAttribute('href', '/progress');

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

test('retention: daily challenge completes, updates progress/streak, and persists after reload', async ({
  page,
  request,
}) => {
  await resetApi(request);
  await login(page);

  await page.goto('/');
  await waitForBoot(page);
  await expect(page.locator('#library-daily-challenge-link')).toHaveAttribute(
    'href',
    '/vocab/daily',
  );
  await expect(page.locator('#library-daily-challenge-link')).toHaveAttribute(
    'data-completed',
    'false',
  );

  await page.goto('/progress');
  await waitForBoot(page);
  await expect(page.locator('#progress-daily-challenge-link')).toHaveAttribute(
    'data-completed',
    'false',
  );

  await page.goto('/vocab/daily');
  await waitForBoot(page);
  await expect(page.locator('#daily-status')).toHaveAttribute('data-status', 'not_started');
  await page.click('#daily-start');
  await expect(page.locator('#daily-arena')).toBeVisible();

  let guard = 0;
  while (guard < 15 && (await page.locator('#daily-arena').isVisible().catch(() => false))) {
    guard += 1;
    await page.locator('#daily-options button').first().click();
    await expect(page.locator('#daily-feedback')).toBeVisible();
    await page.click('#daily-next');
    await expect(page.locator('#daily-feedback')).toHaveCount(0);
  }
  expect(guard).toBeGreaterThanOrEqual(8);

  await expect(page.locator('#daily-status')).toHaveAttribute('data-status', 'complete');
  await expect(page.locator('#daily-completed-score')).toBeVisible();
  await expect(page.locator('#daily-replay')).toBeVisible();

  // Completing the challenge counts as activity and updates the streak.
  await page.goto('/progress');
  await waitForBoot(page);
  await expect(page.locator('#progress-streak-current')).toHaveText('1');
  await expect(page.locator('#progress-daily-challenge-link')).toHaveAttribute(
    'data-completed',
    'true',
  );
  await expect(page.locator('#progress-activity-breakdown')).toContainText('Daily challenge');

  // Reloading keeps today's completion.
  await page.goto('/vocab/daily');
  await waitForBoot(page);
  await expect(page.locator('#daily-status')).toHaveAttribute('data-status', 'complete');
  await expect(page.locator('#daily-completed-score')).toContainText('Score');

  await page.goto('/');
  await waitForBoot(page);
  await expect(page.locator('#library-daily-challenge-link')).toHaveAttribute(
    'data-completed',
    'true',
  );
});


test('progress follow-ups: milestones, weekly recap, account link, and 393x852 no-overflow', async ({
  page,
  request,
}) => {
  await resetApi(request);
  await login(page);

  await page.setViewportSize({ width: 393, height: 852 });
  await page.goto('/progress');
  await waitForBoot(page);
  await expect(page.locator('#progress-milestones')).toBeVisible();
  await expect(page.locator('#progress-milestone-7')).toBeVisible();
  await expect(page.locator('#progress-milestone-30')).toBeVisible();
  await expect(page.locator('#progress-milestone-100')).toBeVisible();
  await expect(page.locator('#progress-weekly-recap')).toBeVisible();
  await expect(page.locator('#progress-month-range')).toBeVisible();
  await expect(page.locator('#progress-month-legend')).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);

  await page.goto('/account');
  await waitForBoot(page);
  await expect(page.locator('#account-progress-link')).toHaveAttribute('href', '/progress');
  await page.click('#account-progress-link');
  await expect(page).toHaveURL(/\/progress$/);
  await waitForBoot(page);
  await expect(page.locator('#progress-page')).toBeVisible();
});
