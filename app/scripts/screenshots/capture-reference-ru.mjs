// Capture reference Russian/Chinese web UI screenshots from the local server.
// Usage: node capture-ref-ru.mjs [baseUrl]
// Requires the reference server at baseUrl (default http://127.0.0.1:4011)
// and Playwright from /Users/nathan/coding/language_device/app/node_modules.
//
// Test user created for these captures:
//   username: t2_reviewer / password: password1234
//   default_language: ru, pinyin_mode: full, show_english: true
//   RU + ZH saved words, categories ("Lesson 1", "Travel"), story progress
//
// Viewport: 390x844 (mobile, 1x DPR), matching the mobile-first app shell.

import { chromium } from "/Users/nathan/coding/language_device/app/node_modules/playwright/index.mjs";
import fs from "node:fs";
import path from "node:path";

const base = process.argv[2] || "http://127.0.0.1:4011";
const outDir = "/Users/nathan/coding/language_device/.claude/plans/russian-language-support/research/ref-ru-screens";
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();
const results = [];

async function dismissFlashes(page) {
  try {
    const buttons = page.locator('#flash-group button[aria-label="close"]');
    const count = await buttons.count();
    for (let i = 0; i < count; i++) {
      const b = buttons.nth(i);
      if (await b.isVisible().catch(() => false)) {
        await b.click({ timeout: 1000 }).catch(() => {});
      }
    }
  } catch (_e) {}
}

async function shot(page, name, { fullPage = false } = {}) {
  await page.waitForTimeout(350);
  const file = path.join(outDir, name);
  try {
    await page.screenshot({ path: file, fullPage });
    const info = {
      file: name,
      url: page.url(),
      fullPage,
      width: 390,
      height: 844,
      ok: true,
    };
    results.push(info);
    console.log("shot", name, page.url(), fullPage ? "full" : "viewport");
  } catch (e) {
    results.push({ file: name, url: page.url(), ok: false, error: e.message });
    console.log("FAILED shot", name, e.message);
  }
}

async function waitLive(page, selector, timeout = 15000) {
  await page.waitForSelector(selector, { timeout });
  await page.waitForTimeout(500);
}

// ---------- Anonymous/fresh context ----------
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("pageerror(anon):", e.message.slice(0, 160)));

  // 01 onboarding
  await page.goto(base + "/welcome", { waitUntil: "domcontentloaded" });
  await waitLive(page, "#welcome-page");
  await shot(page, "01-onboarding-welcome.png");
  await shot(page, "01b-onboarding-welcome-full.png", { fullPage: true });

  // 02 RU library anonymous
  await page.goto(base + "/ru", { waitUntil: "domcontentloaded" });
  await waitLive(page, "#library-page");
  await shot(page, "02-library-ru-anon.png");
  await shot(page, "02b-library-ru-anon-full.png", { fullPage: true });

  await ctx.close();
}

// Fresh context choosing Chinese through onboarding -> Chinese library
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("pageerror(zh):", e.message.slice(0, 160)));
  await page.goto(base + "/welcome", { waitUntil: "domcontentloaded" });
  await waitLive(page, "#welcome-page");
  await Promise.all([
    page.waitForURL(base + "/", { timeout: 15000 }).catch(() => {}),
    page.locator("#welcome-language-zh").click(),
  ]);
  await waitLive(page, "#library-page");
  await shot(page, "03-library-zh-anon.png");
  await shot(page, "03b-library-zh-anon-full.png", { fullPage: true });
  await ctx.close();
}

// ---------- Logged-in context ----------
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("pageerror(auth):", e.message.slice(0, 160)));

  await page.goto(base + "/users/log-in", { waitUntil: "domcontentloaded" });
  await page.locator('input[autocomplete="username"]').fill("t2_reviewer");
  await page.locator('input[autocomplete="current-password"]').fill("password1234");
  await page.locator("#login-submit").click();
  await page.waitForURL(/\/ru$/, { timeout: 15000 }).catch(() => {});
  await waitLive(page, "#library-page");
  await dismissFlashes(page);
  await page.waitForTimeout(300);

  // 10 RU library logged in (continue hero + action links)
  await shot(page, "10-library-ru-logged-in.png");
  await shot(page, "10b-library-ru-logged-in-full.png", { fullPage: true });

  // 04 RU reader
  await page.goto(base + "/ru/stories/122", { waitUntil: "domcontentloaded" });
  await waitLive(page, "#reader-page");
  await shot(page, "04-reader-ru.png");
  // word sheet: click a token (дом)
  try {
    const token = page.locator("#token-15354");
    if (await token.count()) {
      await token.click();
      await waitLive(page, "#word-sheet");
      await shot(page, "06-reader-ru-word-sheet.png");
      await page.locator("#word-sheet-close").click().catch(() => {});
      await page.waitForTimeout(400);
    }
  } catch (e) {
    console.log("word sheet failed:", e.message.slice(0, 160));
  }
  // reading settings sheet
  try {
    await page.locator("#reader-settings-button").click();
    await waitLive(page, "#reader-settings-sheet");
    await shot(page, "05-reader-ru-reading-settings.png");
    await shot(page, "05b-reader-ru-reading-settings-full.png", { fullPage: true });
    await page.locator("#reader-settings-close").click().catch(() => {});
    await page.waitForTimeout(300);
  } catch (e) {
    console.log("reader settings failed:", e.message.slice(0, 160));
  }

  // 07 Chinese reader
  await page.goto(base + "/stories/1", { waitUntil: "domcontentloaded" });
  await waitLive(page, "#reader-page");
  await shot(page, "07-reader-zh.png");
  try {
    await page.locator("#reader-settings-button").click();
    await waitLive(page, "#reader-settings-sheet");
    await shot(page, "08-reader-zh-reading-settings.png");
    await page.locator("#reader-settings-close").click().catch(() => {});
    await page.waitForTimeout(300);
  } catch (e) {
    console.log("zh reader settings failed:", e.message.slice(0, 160));
  }

  // 09 Cross-language story id under /ru -> redirect /ru with flash
  await page.goto(base + "/ru/stories/1", { waitUntil: "domcontentloaded" });
  await page.waitForURL(base + "/ru", { timeout: 15000 }).catch(() => {});
  await waitLive(page, "#library-page");
  await shot(page, "09-reader-ru-crosslang-redirect.png");
  await dismissFlashes(page);

  // 11 RU vocab
  await page.goto(base + "/ru/vocab", { waitUntil: "domcontentloaded" });
  await waitLive(page, "#vocab-page");
  await shot(page, "11-vocab-ru.png");
  await shot(page, "11b-vocab-ru-full.png", { fullPage: true });
  try {
    await page.locator("#vocab-import-toggle").click();
    await waitLive(page, "#vocab-import-panel");
    await shot(page, "12-vocab-ru-import.png");
    await shot(page, "12b-vocab-ru-import-full.png", { fullPage: true });
    await page.locator("#vocab-import-toggle").click().catch(() => {});
    await page.waitForTimeout(300);
  } catch (e) {
    console.log("vocab import failed:", e.message.slice(0, 160));
  }

  // 13 RU flashcards
  await page.goto(base + "/ru/vocab/review?level=1", { waitUntil: "domcontentloaded" });
  await waitLive(page, "#flashcards-page");
  await page.waitForSelector("#flashcard-study", { timeout: 10000 }).catch(() => {});
  await shot(page, "13-flashcards-ru.png");
  try {
    await page.locator("#show-answer-button").click();
    await waitLive(page, "#flashcard-ratings");
    await shot(page, "14-flashcards-ru-revealed.png");
  } catch (e) {
    console.log("flashcards reveal failed:", e.message.slice(0, 160));
  }
  try {
    await page.locator("#flashcard-mobile-settings-button").click();
    await waitLive(page, "#flashcard-settings-modal");
    await shot(page, "15-flashcards-ru-settings.png");
  } catch (e) {
    console.log("flashcard settings modal failed:", e.message.slice(0, 160));
  }

  // 16 RU settings
  await page.goto(base + "/ru/settings", { waitUntil: "domcontentloaded" });
  await waitLive(page, "#settings-page");
  await shot(page, "16-settings-ru.png");
  await shot(page, "16b-settings-ru-full.png", { fullPage: true });

  // 18 Chinese settings (unprefixed legacy route resolves to zh)
  await page.goto(base + "/settings", { waitUntil: "domcontentloaded" });
  await waitLive(page, "#settings-page");
  await shot(page, "18-settings-zh.png");
  await shot(page, "18b-settings-zh-full.png", { fullPage: true });

  // 19-22 RU custom story wizard
  await page.goto(base + "/ru/custom", { waitUntil: "domcontentloaded" });
  await waitLive(page, "#custom-story-page");
  await page.waitForSelector("#custom-kind-step", { timeout: 10000 }).catch(() => {});
  await shot(page, "19-custom-ru-step1.png");
  await shot(page, "19b-custom-ru-step1-full.png", { fullPage: true });

  await page.goto(base + "/ru/custom/new/prompt", { waitUntil: "domcontentloaded" });
  await waitLive(page, "#custom-story-page");
  await page.waitForSelector("#custom-details-step", { timeout: 10000 }).catch(() => {});
  await shot(page, "20-custom-ru-prompt.png");
  await shot(page, "20b-custom-ru-prompt-full.png", { fullPage: true });

  await page.goto(
    base + "/ru/custom/new/word_list?word_list=" + encodeURIComponent("привет, мама, незнакомое") + "&hsk_level=1",
    { waitUntil: "domcontentloaded" }
  );
  await waitLive(page, "#custom-story-page");
  await page.waitForSelector("#custom-details-step", { timeout: 10000 }).catch(() => {});
  await shot(page, "21-custom-ru-wordlist.png");
  await shot(page, "21b-custom-ru-wordlist-full.png", { fullPage: true });

  await page.goto(base + "/ru/custom/stories", { waitUntil: "domcontentloaded" });
  await waitLive(page, "#custom-story-page");
  await page.waitForSelector("#custom-stories-step", { timeout: 10000 }).catch(() => {});
  await shot(page, "22-custom-ru-stories.png");

  // 23-24 Chinese custom story wizard
  await page.goto(base + "/custom", { waitUntil: "domcontentloaded" });
  await waitLive(page, "#custom-story-page");
  await page.waitForSelector("#custom-kind-step", { timeout: 10000 }).catch(() => {});
  await shot(page, "23-custom-zh-step1.png");

  await page.goto(base + "/custom/new/prompt", { waitUntil: "domcontentloaded" });
  await waitLive(page, "#custom-story-page");
  await page.waitForSelector("#custom-details-step", { timeout: 10000 }).catch(() => {});
  await shot(page, "24-custom-zh-prompt.png");

  // 25 RU community (empty) / 26 Chinese community (1 story)
  await page.goto(base + "/ru/community", { waitUntil: "domcontentloaded" });
  await waitLive(page, "#community-page");
  await shot(page, "25-community-ru.png");

  await page.goto(base + "/community", { waitUntil: "domcontentloaded" });
  await waitLive(page, "#community-page");
  await shot(page, "26-community-zh.png");

  // 27 RU car mode
  await page.goto(base + "/ru/car-mode", { waitUntil: "domcontentloaded" });
  await waitLive(page, "#car-mode-page");
  await page.waitForSelector("#car-mode-select", { timeout: 10000 }).catch(() => {});
  await shot(page, "27-car-mode-ru-select.png");
  await shot(page, "27a-car-mode-ru-select-full.png", { fullPage: true });
  try {
    const storyOption = page.locator("#car-story-option-123");
    if ((await storyOption.count()) === 0) {
      await page.locator('[id^="car-story-option-"]').first().click();
    } else {
      await storyOption.click();
    }
    await page.waitForTimeout(500);
    await page.locator("#car-continue-button").click();
    await waitLive(page, "#car-mode-options");
    await shot(page, "27b-car-mode-ru-options.png");
    await shot(page, "27c-car-mode-ru-options-full.png", { fullPage: true });
    try {
      await page.locator("#car-start-button").click();
      await waitLive(page, "#car-player");
      await shot(page, "27d-car-mode-ru-play.png");
    } catch (e) {
      console.log("car play failed:", e.message.slice(0, 160));
    }
  } catch (e) {
    console.log("car options failed:", e.message.slice(0, 160));
  }

  // 28 Chinese car mode
  await page.goto(base + "/car-mode", { waitUntil: "domcontentloaded" });
  await waitLive(page, "#car-mode-page");
  await page.waitForSelector("#car-mode-select", { timeout: 10000 }).catch(() => {});
  await shot(page, "28-car-mode-zh-select.png");

  // 29 RU account / 30 RU categories
  await page.goto(base + "/ru/account", { waitUntil: "domcontentloaded" });
  await waitLive(page, "#account-page");
  await shot(page, "29-account-ru.png");

  await page.goto(base + "/ru/vocab/categories", { waitUntil: "domcontentloaded" });
  await waitLive(page, "#categories-page");
  await shot(page, "30-categories-ru.png");

  // 31-34 RU-only features redirect to /ru with flash
  const redirects = [
    ["/ru/vocab/tone-guess", "31-ru-tone-guess-redirect.png"],
    ["/ru/vocab/listen", "32-ru-listening-redirect.png"],
    ["/ru/practice", "33-ru-practice-redirect.png"],
    ["/ru/vocab/listen/numbers", "34-ru-numbers-redirect.png"],
    ["/ru/vocab/listen/numbers/spot", "34b-ru-number-spot-redirect.png"],
    ["/ru/practice/setup", "33b-ru-practice-setup-redirect.png"],
  ];
  for (const [pathName, fileName] of redirects) {
    await page.goto(base + pathName, { waitUntil: "domcontentloaded" });
    await page.waitForURL(base + "/ru", { timeout: 15000 }).catch(() => {});
    await waitLive(page, "#library-page");
    await shot(page, fileName);
    await dismissFlashes(page);
    await page.waitForTimeout(200);
  }

  // 35 attribution
  await page.goto(base + "/attribution", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#attribution-page", { timeout: 10000 }).catch(() => {});
  await shot(page, "35-attribution.png");

  // 36 /zh alias library
  await page.goto(base + "/zh", { waitUntil: "domcontentloaded" });
  await waitLive(page, "#library-page");
  await shot(page, "36-library-zh-prefix.png");

  await ctx.close();
}

fs.writeFileSync(path.join(outDir, "capture-results.json"), JSON.stringify(results, null, 2));
await browser.close();
console.log(`done: ${results.filter((r) => r.ok).length}/${results.length} shots`);
