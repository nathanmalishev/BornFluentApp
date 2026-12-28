import { expect, type APIRequestContext, type Page } from '@playwright/test';

export const API_BASE = process.env.E2E_API_BASE || 'http://127.0.0.1:8787';

export async function resetApi(request: APIRequestContext): Promise<void> {
  const res = await request.post(`${API_BASE}/__test__/reset`);
  expect(res.ok(), 'mock API test reset endpoint (run api-mock with ENABLE_TEST_RESET=1)').toBeTruthy();
}

export async function waitForBoot(page: Page): Promise<void> {
  await page.waitForFunction(
    () =>
      !document.querySelector('[data-boot-splash="true"]') &&
      !document.querySelector('[data-route-loading="true"]'),
    null,
    {
      timeout: 20000,
    },
  );
}

export async function login(page: Page, username = 'demo', password = 'password1234'): Promise<void> {
  await page.goto('/users/log-in');
  await waitForBoot(page);
  await page.fill('#user_username', username);
  await page.fill('#user_password', password);
  await page.click('#login-submit');
  await expect(page).not.toHaveURL(/\/users\/log-in/);
  await page.waitForTimeout(900); // login + sync hydration
}
