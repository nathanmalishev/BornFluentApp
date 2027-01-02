import { expect, type APIRequestContext, type Page } from '@playwright/test';

export const API_BASE = process.env.E2E_API_BASE || 'http://127.0.0.1:8787';

export type E2eLanguage = 'zh' | 'ru' | 'es' | 'fr';

/** Chinese stays unprefixed; Russian/Spanish/French routes live under `/ru`, `/es`, `/fr`. */
export function languagePrefix(language: E2eLanguage): string {
  return language === 'zh' ? '' : `/${language}`;
}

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

export async function ensureLanguage(page: Page, language: E2eLanguage = 'zh'): Promise<void> {
  await page.goto('/');
  await waitForBoot(page);
  const welcome = page.locator('#welcome-page');
  if ((await welcome.count()) > 0) {
    await page.click(`#welcome-language-${language}`);
    await page.waitForTimeout(500);
  }
}

export async function login(
  page: Page,
  username = 'demo',
  password = 'password1234',
  language: E2eLanguage = 'zh',
): Promise<void> {
  await ensureLanguage(page, language);
  await page.goto(`${languagePrefix(language)}/users/log-in`);
  await waitForBoot(page);
  await page.fill('#user_username', username);
  await page.fill('#user_password', password);
  await page.click('#login-submit');
  await expect(page).not.toHaveURL(/\/users\/log-in/);
  await page.waitForTimeout(900); // login + sync hydration
}
