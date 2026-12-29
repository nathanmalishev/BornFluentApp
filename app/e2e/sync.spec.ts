import { test, expect, type Page } from '@playwright/test';
import { API_BASE, login, resetApi, waitForBoot } from './helpers';

test.beforeEach(async ({ request }) => {
  await resetApi(request);
});

function oppositeStatus(status: string): string {
  return status === 'saved' ? 'known' : 'saved';
}

async function readLocalWordProgress(page: Page, entryId: number): Promise<any> {
  return page.evaluate(async (id) => {
    return await new Promise((resolve, reject) => {
      const req = indexedDB.open('bornfluent');
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction('kv', 'readonly');
        const get = tx.objectStore('kv').get('app-state-v1');
        get.onerror = () => reject(get.error);
        get.onsuccess = () => resolve(get.result?.wordProgress?.[String(id)] ?? null);
      };
    });
  }, entryId);
}

async function seedPendingEditAndRemoteConflict(
  page: Page,
  request: any,
  opts: { failPost: () => boolean; captured: any[] },
): Promise<{ localRow: any; remoteRow: any; token: string; remoteStatus: string }> {
  await page.route('**/api/v1/sync', async (route) => {
    const req = route.request();
    if (req.method() === 'POST' && opts.failPost()) {
      try {
        const body = req.postDataJSON();
        if (body) opts.captured.push(body);
      } catch {
        /* ignore */
      }
      await route.fulfill({
        status: 422,
        contentType: 'application/json',
        body: JSON.stringify({
          error: { code: 'validation_failed', message: 'Could not sync these changes.' },
        }),
      });
      return;
    }
    await route.continue();
  });

  await page.goto('/vocab');
  await waitForBoot(page);
  const markButton = page.locator('button[id^="mark-known-"]').first();
  await expect(markButton).toBeVisible();
  await markButton.click();
  await expect
    .poll(() => opts.captured.flatMap((body) => body.wordProgress || []).length)
    .toBeGreaterThan(0);
  const localRow = opts.captured.flatMap((body) => body.wordProgress || [])[0];
  expect(localRow.dictionaryEntryId).toBeTruthy();

  // Simulate a remote edit on another device via the real mock sync API.
  const token = await page.evaluate(() => localStorage.getItem('bf:token'));
  expect(token).toBeTruthy();
  const remoteStatus = oppositeStatus(localRow.status);
  const remoteRow = {
    ...localRow,
    status: remoteStatus,
    updatedAt: '2030-01-01T00:00:00.000Z',
  };
  const post = await request.post(`${API_BASE}/api/v1/sync`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { wordProgress: [remoteRow] },
  });
  expect(post.ok()).toBeTruthy();

  await page.goto('/account');
  await waitForBoot(page);
  await expect(page.locator('#sync-status')).toHaveText("Couldn't sync");
  await expect(page.locator('#sync-pending-count')).not.toHaveText('0');

  // Pulling server state (foreground visibility refresh) detects the conflict
  // without overwriting local.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.locator('#sync-conflict-dialog')).toBeVisible();
  await expect(page.locator('#sync-conflict-dialog')).toContainText(
    'You changed this on another device',
  );
  return { localRow, remoteRow, token, remoteStatus };
}

test('sync: 422 error surface, retry, conflict detection, Keep mine pushes local version', async ({
  page,
  request,
}) => {
  await login(page);
  let failPost = true;
  const captured: any[] = [];
  const { localRow, token } = await seedPendingEditAndRemoteConflict(page, request, {
    failPost: () => failPost,
    captured,
  });

  failPost = false;
  await page.click('#sync-conflict-keep-mine-0');
  await expect(page.locator('#sync-conflict-dialog')).toBeHidden();
  await expect(page.locator('#sync-status')).toHaveText('Synced just now', { timeout: 10000 });
  await expect(page.locator('#sync-pending-count')).toHaveText('0');

  const res = await request.get(`${API_BASE}/api/v1/sync`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const serverState = await res.json();
  const serverRow = serverState.wordProgress.find(
    (row: any) => row.dictionaryEntryId === localRow.dictionaryEntryId,
  );
  expect(serverRow).toBeTruthy();
  expect(serverRow.status).toBe(localRow.status);
  expect(serverRow.updatedAt).not.toBe('2030-01-01T00:00:00.000Z');
});

test('sync: conflict Keep theirs applies the other device version and clears the pending change', async ({
  page,
  request,
}) => {
  await login(page);
  let failPost = true;
  const captured: any[] = [];
  const { localRow, remoteStatus } = await seedPendingEditAndRemoteConflict(page, request, {
    failPost: () => failPost,
    captured,
  });

  failPost = false;
  await page.click('#sync-conflict-keep-theirs-0');
  await expect(page.locator('#sync-conflict-dialog')).toBeHidden();
  await expect
    .poll(async () => (await readLocalWordProgress(page, localRow.dictionaryEntryId))?.status)
    .toBe(remoteStatus);
  const local = await readLocalWordProgress(page, localRow.dictionaryEntryId);
  expect(local.updatedAt).toBe('2030-01-01T00:00:00.000Z');
});
