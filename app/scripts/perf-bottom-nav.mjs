#!/usr/bin/env node
/**
 * Bottom-nav responsiveness benchmark.
 *
 * Boots the production web build (`vite preview`) against the mock API and
 * measures click -> route mounted -> first painted frame for every bottom-nav
 * destination:
 *   Library, Vocab, Practice, Settings, Account
 *
 * It runs with a realistic large vocabulary (1,000 / 3,000 saved words) and
 * with 4x CDP CPU throttling to approximate a mid-range phone WebView.
 *
 * Usage: npm run perf:nav
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, '..');
const repoRoot = path.resolve(appRoot, '..');
const apiRoot = path.join(repoRoot, 'api-mock');

const API_PORT = 8787;
const WEB_PORT = 4173;
const API_BASE = `http://127.0.0.1:${API_PORT}`;
const WEB_BASE = `http://127.0.0.1:${WEB_PORT}`;

const dictionary = JSON.parse(
  fs.readFileSync(path.join(appRoot, 'public/content/dictionary.json'), 'utf8'),
);
const dictionaryIds = dictionary.entries.map((entry) => entry.id);
const ruDictionary = JSON.parse(
  fs.readFileSync(path.join(appRoot, 'public/content/ru/dictionary.json'), 'utf8'),
);
const ruDictionaryIds = ruDictionary.entries.map((entry) => entry.id);
const esDictionary = JSON.parse(
  fs.readFileSync(path.join(appRoot, 'public/content/es/dictionary.json'), 'utf8'),
);
const esDictionaryIds = esDictionary.entries.map((entry) => entry.id);
const frDictionary = JSON.parse(
  fs.readFileSync(path.join(appRoot, 'public/content/fr/dictionary.json'), 'utf8'),
);
const frDictionaryIds = frDictionary.entries.map((entry) => entry.id);

function navCasesFor(language) {
  if (language === 'ru') {
    return [
      { name: 'Library', selector: '#nav-library', path: '/ru', ready: '#library-greeting' },
      { name: 'Vocab', selector: '#nav-vocab', path: '/ru/vocab', ready: '#vocab-page' },
      { name: 'Settings', selector: '#nav-settings', path: '/ru/settings', ready: '#settings-page' },
      { name: 'Account', selector: '#nav-account', path: '/ru/account', ready: '#account-page' },
    ];
  }
  if (language === 'es' || language === 'fr') {
    return [
      { name: 'Library', selector: '#nav-library', path: `/${language}`, ready: '#library-greeting' },
      { name: 'Vocab', selector: '#nav-vocab', path: `/${language}/vocab`, ready: '#vocab-page' },
      { name: 'Settings', selector: '#nav-settings', path: `/${language}/settings`, ready: '#settings-page' },
      { name: 'Account', selector: '#nav-account', path: `/${language}/account`, ready: '#account-page' },
    ];
  }
  return [
    { name: 'Library', selector: '#nav-library', path: '/', ready: '#library-greeting' },
    { name: 'Vocab', selector: '#nav-vocab', path: '/vocab', ready: '#vocab-page' },
    { name: 'Practice', selector: '#nav-practice', path: '/practice', ready: '#practice-page' },
    { name: 'Settings', selector: '#nav-settings', path: '/settings', ready: '#settings-page' },
    { name: 'Account', selector: '#nav-account', path: '/account', ready: '#account-page' },
  ];
}
const NAV_CASES = navCasesFor('zh');

async function waitForUrl(url, timeoutMs = 20_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {
      /* not ready */
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  return false;
}

async function ensureServers() {
  const spawned = [];
  if (!(await waitForUrl(`${API_BASE}/health`, 500))) {
    spawned.push(
      spawn(process.execPath, ['src/server.mjs'], {
        cwd: apiRoot,
        env: {
          ...process.env,
          HOST: '127.0.0.1',
          PORT: String(API_PORT),
          PERSIST: '0',
          ENABLE_TEST_RESET: '1',
        },
        stdio: 'ignore',
      }),
    );
    if (!(await waitForUrl(`${API_BASE}/health`))) throw new Error('mock API failed to start');
  }
  if (!(await waitForUrl(WEB_BASE, 500))) {
    spawned.push(
      spawn('npx', ['vite', 'preview', '--port', String(WEB_PORT), '--strictPort', '--host', '127.0.0.1'], {
        cwd: appRoot,
        stdio: 'ignore',
      }),
    );
    if (!(await waitForUrl(WEB_BASE))) throw new Error('vite preview failed to start');
  }
  return () => {
    for (const child of spawned) {
      try {
        child.kill('SIGTERM');
      } catch {
        /* ignore */
      }
    }
  };
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? Math.round((sorted[mid - 1] + sorted[mid]) / 2) : sorted[mid];
}

async function measureScenario(browser, { words, throttle, rounds, language = 'zh' }) {
  const navCases = navCasesFor(language);
  const ids =
    language === 'ru'
      ? ruDictionaryIds
      : language === 'es'
        ? esDictionaryIds
        : language === 'fr'
          ? frDictionaryIds
          : dictionaryIds;
  if (!Array.isArray(ids) || ids.length === 0) {
    throw new Error(`No dictionary ids available for ${language}`);
  }
  if (!ids.every((id) => typeof id === 'number' && Number.isFinite(id))) {
    throw new Error(`Dictionary ids for ${language} must all be numeric`);
  }
  // Never emit undefined dictionaryEntryId values for vocabulary larger than
  // the bundled dictionary (es has 549 entries, ru 317, zh >= 3000).
  const effectiveWords = Math.min(words, ids.length);
  if (effectiveWords !== words) {
    console.log(
      `perf: capping ${language} scenario from ${words} to ${effectiveWords} words (dictionary size)`,
    );
  }
  const prefix = language === 'zh' ? '' : `/${language}`;
  const context = await browser.newContext({
    viewport: { width: 393, height: 852 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    locale: 'en-US',
    colorScheme: 'dark',
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  if (throttle > 1) {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
  }

  let baseSync = null;
  await page.route('**/api/v1/sync*', async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue();
      return;
    }
    if (!baseSync) {
      const res = await route.fetch();
      baseSync = await res.json();
    }
    const now = new Date().toISOString();
    const rows = [];
    for (let i = 0; i < effectiveWords; i += 1) {
      rows.push({
        dictionaryEntryId: ids[i],
        status: i % 3 === 0 ? 'learning' : i % 3 === 1 ? 'known' : 'saved',
        dueAt: now,
        intervalDays: 1,
        easeFactor: 2.5,
        reps: 1,
        lapses: 0,
        knownStreak: 0,
        lastReviewedAt: null,
        tagIds: [],
        referenceSentenceId: null,
        updatedAt: now,
      });
    }
    await route.fulfill({ json: { ...baseSync, wordProgress: rows } });
  });

  const boot = () =>
    page.waitForFunction(
      () =>
        !document.querySelector('[data-boot-splash="true"]') &&
        !document.querySelector('[data-route-loading="true"]'),
      null,
      { timeout: 60_000 },
    );

  await page.goto(`${WEB_BASE}/`);
  await boot();
  await page.waitForSelector('#welcome-page, #library-page', { timeout: 15000 }).catch(() => undefined);
  // Fresh install/screenshot bridge: choose the study language first.
  const langButton = page.locator(`#welcome-language-${language}`);
  if ((await langButton.count()) > 0) {
    await langButton.click();
    await page.waitForTimeout(700);
  }
  await page.goto(`${WEB_BASE}${prefix}/users/log-in`);
  await boot();
  await page.fill('#user_username', 'demo');
  await page.fill('#user_password', 'password1234');
  await page.click('#login-submit');
  await page.waitForURL(language === 'zh' ? /\/$/ : new RegExp(`/${language}$`));
  await page.waitForTimeout(900);

  await page.goto(`${WEB_BASE}${prefix || '/'}`);
  await boot();
  await page.waitForTimeout(1200);

  const samples = new Map(navCases.map((item) => [item.name, []]));
  for (let round = 0; round < rounds; round += 1) {
    for (const nav of navCases) {
      const result = await page.evaluate(async ({ selector, path, ready }) => {
        const link = document.querySelector(selector);
        if (!link) throw new Error(`missing ${selector}`);
        const t0 = performance.now();
        link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
        let urlMs = null;
        let readyMs = null;
        await new Promise((resolve) => {
          function frame() {
            const now = performance.now();
            if (urlMs === null && location.pathname === path) urlMs = now - t0;
            if (readyMs === null && document.querySelector(ready)) {
              readyMs = now - t0;
              resolve();
              return;
            }
            if (now - t0 > 10_000) {
              resolve();
              return;
            }
            requestAnimationFrame(frame);
          }
          requestAnimationFrame(frame);
        });
        await new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        );
        return {
          urlMs: urlMs ?? 10_000,
          readyMs: readyMs ?? 10_000,
          paintedMs: performance.now() - t0,
        };
      }, nav);
      samples.get(nav.name).push(result);
      await page.waitForTimeout(350);
    }
  }

  // Verify pagination: with a large vocabulary only the first batch is mounted.
  let vocabCards = null;
  let vocabCardsAfterMore = null;
  if (effectiveWords > 12) {
    await page.goto(`${WEB_BASE}${prefix}/vocab`);
    await boot();
    await page.waitForTimeout(400);
    vocabCards = await page.locator('#vocab-list article').count();
    const loadMore = page.locator('#vocab-load-more');
    if ((await loadMore.count()) > 0) {
      await loadMore.click();
      vocabCardsAfterMore = await page.locator('#vocab-list article').count();
    }
  }

  await context.close();

  return {
    words: effectiveWords,
    requestedWords: words,
    nav: Object.fromEntries(
      navCases.map((nav) => {
        const list = samples.get(nav.name);
        return [
          nav.name,
          {
            urlMs: median(list.map((s) => s.urlMs)),
            readyMs: median(list.map((s) => s.readyMs)),
            paintedMs: median(list.map((s) => s.paintedMs)),
            paintedMaxMs: Math.round(Math.max(...list.map((s) => s.paintedMs))),
          },
        ];
      }),
    ),
    pagination: { initial: vocabCards, afterLoadMore: vocabCardsAfterMore },
  };
}

async function main() {
  const stopServers = await ensureServers();
  const browser = await chromium.launch();
  const scenarios = [
    { words: 6, throttle: 1, language: 'zh' },
    { words: 6, throttle: 4, language: 'zh' },
    { words: 1000, throttle: 1, language: 'zh' },
    { words: 1000, throttle: 4, language: 'zh' },
    { words: 3000, throttle: 1, language: 'zh' },
    { words: 3000, throttle: 4, language: 'zh' },
    { words: 6, throttle: 1, language: 'ru' },
    { words: 1000, throttle: 4, language: 'ru' },
    { words: 6, throttle: 1, language: 'es' },
    { words: 1000, throttle: 4, language: 'es' },
  ];
  const results = [];
  let failures = 0;
  try {
    await fetch(`${API_BASE}/__test__/reset`, { method: 'POST' });
    for (const scenario of scenarios) {
      const data = await measureScenario(browser, { ...scenario, rounds: 3 });
      results.push({ ...scenario, ...data });
    }
  } finally {
    await browser.close();
    stopServers();
  }

  console.log(
    '\nBottom-nav latency (click -> URL / page mounted / painted frame, ms; median of 3)\n',
  );
  console.log(
    '| Words | CPU | ' +
      navCasesFor('zh').map((n) => `${n.name} ready/paint`).join(' | ') +
      ' |',
  );
  console.log(
    '|---:|---:|' + navCasesFor('zh').map(() => '---|').join(''),
  );
  for (const result of results) {
    const cases = navCasesFor(result.language || 'zh');
    const cells = cases.map((nav) => {
      const s = result.nav[nav.name];
      return `${Math.round(s.readyMs)} / ${Math.round(s.paintedMs)} (max ${s.paintedMaxMs})`;
    });
    console.log(
      `| ${result.words} | ${result.throttle}x | ${cells.join(' | ')} |`,
    );
    if (process.env.PERF_REPORT_ONLY === '1') continue;
    for (const nav of navCasesFor(result.language || 'zh')) {
      const s = result.nav[nav.name];
      const budget = nav.name === 'Vocab' ? 100 : 200;
      const threshold = result.throttle > 1 ? budget : 100;
      if (s.paintedMs > threshold) {
        console.error(
          `FAIL ${result.words} words @${result.throttle}x ${nav.name}: painted ${Math.round(s.paintedMs)}ms > ${threshold}ms`,
        );
        failures += 1;
      }
    }
  }
  const pagination = results.find((r) => r.words === 3000)?.pagination;
  if (pagination) {
    console.log(
      `\nVocab mounted cards: ${pagination.initial} initially` +
        (pagination.afterLoadMore !== null
          ? `, ${pagination.afterLoadMore} after "Show more".`
          : ' (no pagination loaded).'),
    );
  }
  if (process.env.PERF_REPORT_ONLY === '1') return;
  if (pagination && (pagination.initial !== 12 || pagination.afterLoadMore !== 24)) {
    console.error('FAIL vocab pagination', pagination);
    failures += 1;
  }
  if (failures > 0) process.exitCode = 1;
  else console.log('\nPASS: all bottom-nav budgets met.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
