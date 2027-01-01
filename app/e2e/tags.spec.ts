import { test, expect } from '@playwright/test';
import { login, resetApi, waitForBoot } from './helpers';

test.beforeEach(async ({ request }) => {
  await resetApi(request);
});

test('tags: manager CRUD, multi-tag import, ANY/ALL/untagged filters, scoped review, legacy redirect', async ({
  page,
}) => {
  await login(page);

  // Create two tags on the canonical tags page.
  await page.goto('/vocab/tags');
  await waitForBoot(page);
  await expect(page.locator('#tags-page')).toBeVisible();
  await page.fill('#tag-new-name', 'Food');
  await page.click('#tag-create-submit');
  await expect(page.locator('#tags-list')).toContainText('Food');
  await page.fill('#tag-new-name', 'Class 5');
  await page.click('#tag-create-submit');
  await expect(page.locator('#tags-list')).toContainText('Class 5');
  await expect(page.locator('#tags-count')).toHaveText('2');

  // Rename via URL edit param (?edit=<id>).
  await page.click('#tag-edit-2');
  await expect(page).toHaveURL(/\/vocab\/tags\?edit=2/);
  await page.fill('#tag-edit-name-2', 'Lesson 1');
  await page.click('#tag-save-2');
  await expect(page.locator('#tags-list')).toContainText('Lesson 1');
  await expect(page.locator('#tags-list')).not.toContainText('Class 5');

  // Import two words with two tags. Renaming created a canonical server tag
  // (id 3) while the old server row (id 2 "Class 5") stays suppressed locally.
  await page.goto('/vocab');
  await waitForBoot(page);
  await page.click('#vocab-import-toggle');
  await expect(page.locator('#vocab-import-tag-3')).toBeVisible();
  await expect(page.locator('#vocab-import-tag-2')).toHaveCount(0);
  await page.fill('#vocab-import-words', '猫, 狗');
  await page.click('#vocab-import-tag-label-1');
  await page.click('#vocab-import-tag-label-3');
  await expect(page.locator('#vocab-import-tag-1')).toBeChecked();
  await expect(page.locator('#vocab-import-tag-3')).toBeChecked();
  await page.click('#vocab-import-submit');
  await expect(page.getByText('Imported 2 words with tags:')).toBeVisible();
  await expect(page.locator('#vocab-tag-filter-1')).toBeVisible();
  await expect(page.locator('#vocab-tag-filter-3')).toBeVisible();

  // ANY selected by default: both imported words match both tags.
  await page.click('#vocab-tag-filter-1');
  await expect(page).toHaveURL(/tags=1/);
  await page.click('#vocab-tag-filter-3');
  await expect(page).toHaveURL(/tags=1%2C3|tags=1,3/);
  await expect(page.locator('#vocab-tag-match-toggle')).toBeVisible();
  await page.click('#vocab-tag-match-all');
  await expect(page).toHaveURL(/tag_match=all/);
  await expect(page.locator('#vocab-list')).toContainText('猫');
  await expect(page.locator('#vocab-list')).toContainText('狗');

  // Untagged scope shows seeded words without tags and clears tag selection.
  await page.click('#vocab-tag-filter-untagged');
  await expect(page).toHaveURL(/tags=untagged/);
  await expect(page.locator('#vocab-list')).not.toContainText('猫');

  // Reload restores the URL-driven filter.
  await page.reload();
  await waitForBoot(page);
  await expect(page.locator('#vocab-tag-filter-untagged')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#vocab-list')).not.toContainText('猫');

  // Scoped review via URL restores tag labels and canonicalizes removals.
  await page.goto('/vocab/review?tags=1,3&tag_match=all');
  await waitForBoot(page);
  await expect(page.locator('#flashcards-page')).toBeVisible();
  await expect(page.locator('#flashcard-tag-label-1')).toContainText('Food');
  await expect(page.locator('#flashcard-tag-label-3')).toContainText('Lesson 1');
  await page.click('#flashcard-tag-label-1');
  await expect(page).toHaveURL(/tags=3/);
  await page.reload();
  await waitForBoot(page);
  await expect(page.locator('#flashcard-tag-label-3')).toContainText('Lesson 1');
  await expect(page.locator('#flashcard-tag-label-1')).toHaveCount(0);

  // Legacy route canonicalizes to /vocab/tags preserving query params.
  await page.goto('/vocab/categories?edit=1');
  await waitForBoot(page);
  await expect(page).toHaveURL(/\/vocab\/tags\?edit=1/);
  await expect(page.locator('#tags-page')).toBeVisible();

  // Deleting a tag keeps the words' other tags and syncs the word updates
  // while the backend keeps returning the old tag row.
  page.once('dialog', (dialog) => dialog.accept());
  const deleteSync = page.waitForResponse(
    (res) =>
      res.url().includes('/api/v1/sync') && res.request().method() === 'POST',
  );
  await page.click('#tag-delete-1');
  await deleteSync;
  await expect(page.locator('#tags-list')).not.toContainText('Food');
  await page.goto('/vocab');
  await waitForBoot(page);
  await expect(page.locator('#vocab-list')).toContainText('猫');
  await expect(page.locator('#vocab-list')).toContainText('Lesson 1');

  // The deleted tag stays suppressed after sync/reload even though the backend
  // never processes deleteTags (it still returns the old row).
  await page.goto('/vocab/tags');
  await waitForBoot(page);
  await expect(page.locator('#tags-list')).not.toContainText('Food');
  await expect(page.locator('#tags-list')).toContainText('Lesson 1');
  await page.reload();
  await waitForBoot(page);
  await expect(page.locator('#tags-list')).not.toContainText('Food');
});
