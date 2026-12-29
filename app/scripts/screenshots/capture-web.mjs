#!/usr/bin/env node
/**
 * Captures the canonical screen list from the mobile-web build (Playwright,
 * 393×852 @3x, touch/mobile emulation).
 *
 * Usage: WEB_BASE_URL=http://127.0.0.1:4173 node scripts/screenshots/capture-web.mjs
 */
import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCREENS, VIEWPORT } from '../screens.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');
const outDir = process.env.OUT_DIR || path.join(repoRoot, 'screenshots/web');
const base = (process.env.WEB_BASE_URL || 'http://127.0.0.1:4173').replace(/\/$/, '');

async function settle(page, ms = 900) {
  await page.waitForFunction(() => !document.querySelector('[data-boot-splash="true"]'), null, {
    timeout: 20000,
  });
  try {
    await page.evaluate(() => (document).fonts?.ready);
  } catch {
    /* ignore */
  }
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.waitForTimeout(ms);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(120);
}


async function seedState(page, { language = 'zh', freshInstall = false } = {}) {
  await page.goto(`${base}/users/log-in`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await settle(page, 100);
  await page.evaluate(
    async ({ language: lang, freshInstall: fresh }) => {
      await new Promise((resolve, reject) => {
        const req = indexedDB.open('bornfluent');
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction('kv', 'readwrite');
          const store = tx.objectStore('kv');
          if (fresh) {
            store.delete('app-state-v1');
          } else {
            const getReq = store.get('app-state-v1');
            getReq.onsuccess = () => {
              const current = getReq.result || {};
              store.put(
                {
                  ...current,
                  schemaVersion: 3,
                  preferredLanguage: lang,
                  languageChosen: true,
                },
                'app-state-v1',
              );
            };
          }
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
        req.onerror = () => reject(req.error);
      });
    },
    { language, freshInstall },
  );
}

async function runActions(page, actions = []) {
  for (const action of actions) {
    if (action === 'open-reader-settings') {
      await page.click('#reader-settings-button').catch(() => undefined);
    } else if (action === 'open-word-sheet') {
      await page.click('[data-token-id]').catch(() => undefined);
    } else if (action === 'open-vocab-import') {
      await page.click('#vocab-import-toggle').catch(() => undefined);
    } else if (action === 'reveal-flashcard') {
      await page.click('#show-answer-button').catch(() => undefined);
    } else if (action === 'open-deck-settings') {
      await page.click('#flashcard-mobile-settings-button').catch(() => undefined);
    }
    await page.waitForTimeout(250);
  }
}

async function main() {
  await fs.mkdir(outDir, { recursive: true });
  const browser = await chromium.launch();
  const contextOpts = {
    viewport: { width: VIEWPORT.width, height: VIEWPORT.height },
    deviceScaleFactor: VIEWPORT.dpr,
    isMobile: true,
    hasTouch: true,
    locale: 'en-US',
    colorScheme: 'dark',
  };

  // --- Signed-out screens ---
  const anonCtx = await browser.newContext(contextOpts);
  const anonPage = await anonCtx.newPage();
  for (const screen of SCREENS.filter((s) => !s.auth)) {
    await seedState(anonPage, {
      language: screen.language || 'zh',
      freshInstall: screen.freshInstall === true,
    });
    await anonPage.goto(`${base}${screen.route}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await settle(anonPage);
    await runActions(anonPage, screen.actions || []);
    await anonPage.screenshot({ path: path.join(outDir, `${screen.name}.png`) });
    console.log(`[web] ${screen.name}`);
  }
  await anonCtx.close();

  // --- Signed-in screens (login through the real UI as seeded demo/demo) ---
  const ctx = await browser.newContext(contextOpts);
  const page = await ctx.newPage();
  await seedState(page, { language: 'zh', freshInstall: false });
  await page.goto(`${base}/users/log-in`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await settle(page);
  await page.fill('#user_username', 'demo');
  await page.fill('#user_password', 'password1234');
  await page.click('#login-submit');
  await page.waitForFunction(() => !location.pathname.startsWith('/users/log-in'), null, {
    timeout: 20000,
  });
  await page.waitForTimeout(1200); // login + sync hydration
  for (const screen of SCREENS.filter((s) => s.auth)) {
    await page.goto(`${base}${screen.route}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await settle(page, screen.route.startsWith('/community') || screen.route.startsWith('/custom') ? 1400 : 900);
    await runActions(page, screen.actions || []);
    await page.screenshot({ path: path.join(outDir, `${screen.name}.png`) });
    console.log(`[web] ${screen.name}`);
  }
  await ctx.close();
  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
