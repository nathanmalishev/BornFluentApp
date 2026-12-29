import { test, expect } from '@playwright/test';
import { API_BASE, login, resetApi, waitForBoot } from './helpers';

test.beforeEach(async ({ request }) => {
  await resetApi(request);
});

test('offline packs: install small numbers pack, persist offline, remove, and no auto-download', async ({
  page,
  context,
  request,
}) => {
  await resetApi(request);

  // Use two real number-audio keys from the mock manifest with tiny injected bodies.
  const manifestRes = await request.get(`${API_BASE}/api/v1/media-manifest`);
  expect(manifestRes.ok()).toBeTruthy();
  const realManifest = await manifestRes.json();
  const numberKeys = (realManifest.keys || [])
    .filter((entry: any) => typeof entry.key === 'string' && entry.key.includes('seed/audio/numbers/'))
    .slice(0, 2)
    .map((entry: any) => ({ key: entry.key, bytes: 1024, sha256: entry.sha256 }));
  expect(numberKeys).toHaveLength(2);

  const servedNumberRequests: string[] = [];
  await page.route('**/api/v1/media-manifest', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ version: 'e2e-v1', keys: numberKeys }),
    });
  });
  await page.route('**/api/v1/media/**', async (route) => {
    const url = route.request().url();
    if (url.includes('/seed/audio/numbers/')) {
      servedNumberRequests.push(url);
      await route.fulfill({
        status: 200,
        contentType: 'audio/mpeg',
        body: Buffer.from('ID3fake-mp3-bytes'),
      });
      return;
    }
    await route.fulfill({ status: 404, body: 'not available in pack e2e' });
  });

  await login(page);
  await page.goto('/settings');
  await waitForBoot(page);
  const pack = page.locator('#pack-numbers');
  await expect(pack).toBeVisible();
  await expect(pack).toHaveAttribute('data-pack-state', 'available');
  await expect(pack).toContainText('2 files');

  // Install the small pack; progress UI and install state appear.
  await page.click('#pack-install-numbers');
  await expect(pack).toHaveAttribute('data-pack-state', 'installed', { timeout: 15000 });
  await expect(pack).toContainText('2/2 files on device');
  await expect(page.locator('#pack-remove-numbers')).toBeVisible();
  expect(servedNumberRequests.length).toBe(2);

  // Reload -> pack remains installed from IndexedDB + cached media.
  await page.reload();
  await waitForBoot(page);
  await expect(page.locator('#pack-numbers')).toHaveAttribute('data-pack-state', 'installed');
  await expect(page.locator('#pack-numbers')).toContainText('2/2 files on device');

  // Offline: the installed pack is still shown and can be removed locally.
  await context.setOffline(true);
  await expect(page.locator('#pack-numbers')).toHaveAttribute('data-pack-state', 'installed');
  await page.click('#pack-remove-numbers');
  await expect(page.locator('#pack-numbers')).toHaveAttribute('data-pack-state', 'available');
  await expect(page.locator('#pack-install-numbers')).toBeDisabled();
  await context.setOffline(false);

  // Enabling offline mode never downloads number packs automatically.
  servedNumberRequests.length = 0;
  await expect(page.locator('#pack-install-numbers')).toBeEnabled();
  const offlineLabel = page.locator('label', { has: page.locator('#offline-mode-input') });
  await offlineLabel.click();
  await expect(page.locator('#offline-mode-input')).toBeChecked();
  await page.waitForTimeout(1200);
  expect(servedNumberRequests).toEqual([]);
  await expect(page.locator('#pack-numbers')).toHaveAttribute('data-pack-state', 'available');
  await offlineLabel.click();
});
