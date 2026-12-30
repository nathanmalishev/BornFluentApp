#!/usr/bin/env node
/**
 * Generates the BornFluent store listing visual assets from the existing web
 * build and brand mark:
 *
 *   store-assets/app-store/icon-1024.png              (1024x1024, no alpha)
 *   store-assets/app-store/screenshots/*.png          (1320x2868, 6.9" iPhone)
 *   store-assets/google-play/icon-512.png             (512x512, no alpha)
 *   store-assets/google-play/feature-graphic-1024x500.png (1024x500, no alpha)
 *   store-assets/google-play/screenshots/*.png        (1080x1920, phone)
 *   store-assets/google-play/screenshots/tablet/*.png (1600x2560, tablet)
 *
 * Requirements:
 *   - app/dist already built (this script never builds the app)
 *   - Playwright + pngjs installed in app/node_modules
 *   - free local ports 8788 (api-mock) and 4174 (vite preview)
 *
 * The script owns both servers: it starts them, resets the mock API, captures
 * everything, validates the output, and shuts the servers down on exit.
 *
 * Usage: node scripts/generate-store-assets.mjs
 */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const appDir = path.join(repoRoot, 'app');
const apiMockDir = path.join(repoRoot, 'api-mock');
const outRoot = path.join(repoRoot, 'store-assets');
const appStoreDir = path.join(outRoot, 'app-store');
const playDir = path.join(outRoot, 'google-play');

const requireFromApp = createRequire(path.join(appDir, 'package.json'));
const { chromium } = requireFromApp('playwright');
const { PNG } = requireFromApp('pngjs');

const API_HOST = '127.0.0.1';
const API_PORT = 8788;
const WEB_HOST = '127.0.0.1';
const WEB_PORT = 4174;
const API_BASE = `http://${API_HOST}:${API_PORT}`;
const WEB_BASE = `http://${WEB_HOST}:${WEB_PORT}`;

const logoSvgPath = path.join(appDir, 'public/images/logo-mark.svg');
const interFontPath = path.join(
  appDir,
  'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
);

const DEMO_USERNAME = 'demo';
const DEMO_PASSWORD = 'password1234';

const VIEWPORTS = {
  appStore: { label: 'app-store', viewport: { width: 440, height: 956 }, dsf: 3 },
  playPhone: { label: 'google-play phone', viewport: { width: 360, height: 640 }, dsf: 3 },
  playTablet: { label: 'google-play tablet', viewport: { width: 800, height: 1280 }, dsf: 2 },
};

const NUMBER_LISTENING_ROUTE =
  '/vocab/listen/numbers?level=easy&seed=42&q=0&o=46,70,9,23,30,96,29,48,57,87';
const SPOT_NUMBER_ROUTE =
  '/vocab/listen/numbers/spot?level=easy&seed=3&r=0&lives=3&phase=ready';

/**
 * Store screenshot set (8 best screens). Ordered by listing importance.
 * `ready` must be visible and `expect` substrings present in rendered text
 * before capture, so blank/loading/error states never ship.
 */
const SCREENS = [
  {
    name: '01-library',
    route: '/',
    ready: '#continue-hero',
    expect: ['Your story is waiting', 'Hello!'],
  },
  {
    name: '02-reader',
    route: '/stories/26',
    ready: '#reader-page',
    expect: ['我的家', 'My Family'],
  },
  {
    name: '03-vocabulary',
    route: '/vocab',
    ready: '#vocab-page',
    expect: ['Start review', 'Due today'],
  },
  {
    name: '04-flashcards',
    route: ({ todayId }) =>
      `/vocab/review?mode=read&completed=0&total=2&seed=42&card=${todayId}&revealed=true`,
    ready: '#flashcard-pinyin',
    expect: ['today', 'Again'],
  },
  {
    name: '05-tone-guess',
    route: '/vocab/tone-guess',
    ready: '#tone-guess-setup',
    expect: ['Choose your words', 'Tone difficulty'],
  },
  {
    name: '06-listening-game',
    route: '/vocab/listen',
    ready: '#listening-setup',
    expect: ['Choose your HSK level', 'HSK categories'],
  },
  {
    name: '07-number-listening',
    route: NUMBER_LISTENING_ROUTE,
    ready: '#numbers-question',
    expect: ['Question 1 of 10', 'Listen, then type the number'],
  },
  {
    name: '08-spot-your-number',
    route: SPOT_NUMBER_ROUTE,
    ready: '#spot-start',
    expect: ['Spot Your Number', 'Start listening'],
  },
];

const TABLET_SCREEN_NAMES = new Set([
  '01-library',
  '02-reader',
  '03-vocabulary',
  '04-flashcards',
  '05-tone-guess',
  '06-listening-game',
]);

const results = [];
const services = [];
let browser = null;
let cleanupPromise = null;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function formatBytes(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

function checkPortFree(port) {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', (error) => {
      if (error.code === 'EADDRINUSE') {
        reject(
          new Error(
            `Port ${port} is already in use. Stop the process listening there and re-run the generator.`,
          ),
        );
      } else {
        reject(error);
      }
    });
    server.once('listening', () => server.close(() => resolve()));
    server.listen(port, '127.0.0.1');
  });
}

function startService(name, scriptPath, args, { cwd, env }) {
  const child = spawn(process.execPath, [scriptPath, ...args], {
    cwd,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  const append = (chunk) => {
    output = (output + chunk.toString()).slice(-6000);
  };
  child.stdout.on('data', append);
  child.stderr.on('data', append);
  const service = { name, child, getOutput: () => output };
  services.push(service);
  return service;
}

async function waitForHttp(url, service, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (service.child.exitCode !== null || service.child.signalCode !== null) {
      throw new Error(
        `${service.name} exited before becoming ready:\n${service.getOutput()}`,
      );
    }
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1000) });
      if (response.ok) return;
    } catch {
      /* not listening yet */
    }
    await sleep(200);
  }
  throw new Error(
    `Timed out waiting for ${service.name} at ${url}:\n${service.getOutput()}`,
  );
}

async function stopChild(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, 'exit');
  child.kill('SIGTERM');
  const outcome = await Promise.race([
    exited.then(() => 'exited'),
    sleep(2500).then(() => 'timeout'),
  ]);
  if (outcome === 'timeout') {
    child.kill('SIGKILL');
    await Promise.race([once(child, 'exit'), sleep(1000)]);
  }
}

async function cleanup() {
  if (cleanupPromise) return cleanupPromise;
  cleanupPromise = (async () => {
    if (browser) {
      const current = browser;
      browser = null;
      await current.close().catch(() => {});
    }
    for (const service of services.reverse()) {
      await stopChild(service.child).catch(() => {});
    }
  })();
  return cleanupPromise;
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    await cleanup();
    process.exit(signal === 'SIGINT' ? 130 : 143);
  });
}

async function startServers() {
  const distIndex = path.join(appDir, 'dist/index.html');
  if (!fs.existsSync(distIndex)) {
    throw new Error(
      `Missing ${path.relative(repoRoot, distIndex)}. Build the web app first; this script never rebuilds app/dist.`,
    );
  }
  await checkPortFree(API_PORT);
  await checkPortFree(WEB_PORT);

  const api = startService('api-mock', 'src/server.mjs', [], {
    cwd: apiMockDir,
    env: {
      ...process.env,
      HOST: API_HOST,
      PORT: String(API_PORT),
      PERSIST: '0',
      ENABLE_TEST_RESET: '1',
    },
  });
  await waitForHttp(`${API_BASE}/health`, api, 20000);

  const preview = startService(
    'vite-preview',
    'node_modules/vite/bin/vite.js',
    ['preview', '--port', String(WEB_PORT), '--strictPort', '--host', WEB_HOST],
    {
      cwd: appDir,
      env: { ...process.env, VITE_API_PROXY_TARGET: API_BASE },
    },
  );
  await waitForHttp(`${WEB_BASE}/`, preview, 30000);
}

async function resetApi() {
  const response = await fetch(`${API_BASE}/__test__/reset`, { method: 'POST' });
  if (!response.ok) {
    throw new Error(
      `API reset failed (${response.status}): ${await response.text().catch(() => '')}`,
    );
  }
}

async function findTodayWordId() {
  const response = await fetch(`${API_BASE}/api/v1/dictionary`);
  if (!response.ok) {
    throw new Error(`Could not load dictionary (${response.status})`);
  }
  const payload = await response.json();
  const entry = (payload.entries ?? []).find((item) => item.simplified === '今天');
  if (!entry || !Number.isInteger(entry.id)) {
    throw new Error('Could not find the 今天 dictionary entry in the mock API');
  }
  return entry.id;
}

// ---------------------------------------------------------------------------
// PNG helpers / validation
// ---------------------------------------------------------------------------

function inspectPng(buffer) {
  const png = PNG.sync.read(buffer);
  const { width, height, data } = png;
  const colors = new Set();
  let sum = 0;
  let sumSquares = 0;
  let count = 0;
  const step = Math.max(1, Math.floor(Math.min(width, height) / 160));
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const i = (y * width + x) * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      colors.add(((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3));
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      sum += luma;
      sumSquares += luma * luma;
      count += 1;
    }
  }
  const mean = sum / count;
  const variance = Math.max(0, sumSquares / count - mean * mean);
  const colorType = buffer[25];
  return {
    width,
    height,
    colorType,
    hasAlpha: colorType === 4 || colorType === 6,
    uniqueColors: colors.size,
    lumaMean: mean,
    lumaStdDev: Math.sqrt(variance),
    bytes: buffer.length,
  };
}

/** Ensures a rendered PNG is opaque 8-bit RGB (color type 2, no alpha channel). */
function encodeOpaqueRgbPng(buffer, width, height, label) {
  const png = PNG.sync.read(buffer);
  if (png.width !== width || png.height !== height) {
    throw new Error(
      `${label}: expected ${width}x${height}, rendered ${png.width}x${png.height}`,
    );
  }
  for (let i = 3; i < png.data.length; i += 4) {
    if (png.data[i] !== 255) {
      throw new Error(`${label}: rendered image contains transparent pixels`);
    }
  }
  const rgba = new PNG({ width, height });
  rgba.data.set(png.data);
  const out = PNG.sync.write(rgba, {
    colorType: 2,
    inputColorType: 6,
    inputHasAlpha: true,
  });
  if (out[25] !== 2) {
    throw new Error(`${label}: failed to encode RGB PNG without alpha (colorType=${out[25]})`);
  }
  return out;
}

function validateOpaqueAsset(file, buffer, width, height, minBytes) {
  const stats = inspectPng(buffer);
  const issues = [];
  if (stats.width !== width || stats.height !== height) {
    issues.push(`dimensions ${stats.width}x${stats.height} != ${width}x${height}`);
  }
  if (stats.hasAlpha || stats.colorType !== 2) {
    issues.push(`PNG has an alpha channel (colorType=${stats.colorType})`);
  }
  if (stats.uniqueColors < 12) issues.push(`looks blank (${stats.uniqueColors} colors)`);
  if (buffer.length < minBytes) {
    issues.push(`file too small (${formatBytes(buffer.length)})`);
  }
  if (issues.length > 0) {
    throw new Error(`${path.relative(repoRoot, file)}: ${issues.join('; ')}`);
  }
  results.push({
    file: path.relative(repoRoot, file),
    width: stats.width,
    height: stats.height,
    bytes: buffer.length,
    alpha: stats.hasAlpha,
    kind: 'asset',
  });
  console.log(
    `  ${path.relative(repoRoot, file)} — ${stats.width}x${stats.height}, ${formatBytes(buffer.length)}, no alpha`,
  );
}

function validateScreenshot(file, buffer, width, height, minBytes = 15000) {
  const stats = inspectPng(buffer);
  const issues = [];
  if (stats.width !== width || stats.height !== height) {
    issues.push(`dimensions ${stats.width}x${stats.height} != ${width}x${height}`);
  }
  if (stats.uniqueColors < 24) {
    issues.push(`looks blank/flat (${stats.uniqueColors} distinct colors)`);
  }
  if (stats.lumaStdDev < 6) {
    issues.push(`too uniform (luma stddev ${stats.lumaStdDev.toFixed(1)})`);
  }
  if (buffer.length < minBytes) {
    issues.push(`file too small (${formatBytes(buffer.length)})`);
  }
  if (issues.length > 0) {
    throw new Error(`${path.relative(repoRoot, file)}: ${issues.join('; ')}`);
  }
  results.push({
    file: path.relative(repoRoot, file),
    width: stats.width,
    height: stats.height,
    bytes: buffer.length,
    alpha: stats.hasAlpha,
    kind: 'screenshot',
  });
  console.log(
    `  ${path.relative(repoRoot, file)} — ${stats.width}x${stats.height}, ${formatBytes(buffer.length)}`,
  );
}

// ---------------------------------------------------------------------------
// Brand assets (icons + feature graphic)
// ---------------------------------------------------------------------------

function fullBleedLogoSvg(logoSvg) {
  const transformed = logoSvg.replace(
    /<rect x="8" y="8" width="496" height="496" rx="116"/g,
    '<rect x="0" y="0" width="512" height="512"',
  );
  if (transformed === logoSvg) {
    throw new Error('Could not derive the full-bleed icon from logo-mark.svg');
  }
  return transformed;
}

async function renderIcon(page, svg, size) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<!doctype html><html><head><meta charset="utf-8"><style>
      *{margin:0;padding:0;box-sizing:border-box}
      html,body{width:${size}px;height:${size}px;background:#F8EAD4;overflow:hidden}
      svg{display:block;width:${size}px;height:${size}px}
    </style></head><body>${svg}</body></html>`,
    { waitUntil: 'load' },
  );
  await page.evaluate(() => document.fonts?.ready);
  await page.waitForTimeout(250);
  return page.screenshot({ type: 'png' });
}

function featureGraphicHtml(logoMarkSvg, interFontBase64) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    @font-face{font-family:'Inter';font-style:normal;font-weight:100 900;font-display:block;src:url(data:font/woff2;base64,${interFontBase64}) format('woff2');}
    *{margin:0;padding:0;box-sizing:border-box}
    html,body{width:1024px;height:500px;overflow:hidden}
    .canvas{position:relative;width:1024px;height:500px;display:flex;align-items:center;gap:44px;padding:0 64px;color:#1D1917;font-family:'Inter',sans-serif;
      background:
        radial-gradient(620px 460px at 92% 4%, rgba(237,90,46,0.17) 0%, rgba(237,90,46,0) 64%),
        radial-gradient(520px 420px at 4% 100%, rgba(246,196,83,0.24) 0%, rgba(246,196,83,0) 68%),
        linear-gradient(135deg, #FFFBF3 0%, #FAEDD8 58%, #F3E1C6 100%);
    }
    .canvas::before{content:'';position:absolute;inset:0;pointer-events:none;opacity:0.5;
      background:radial-gradient(circle at 50% 50%, rgba(29,25,23,0.08) 0 1px, transparent 1px);
      background-size:26px 26px;
    }
    .mark{position:relative;flex:0 0 236px;width:236px;height:236px;filter:drop-shadow(0 24px 38px rgba(96,48,18,0.28));}
    .mark svg{display:block;width:100%;height:100%}
    .copy{position:relative;display:flex;flex-direction:column;justify-content:center;min-width:0}
    .wordmark{font-family:'Iowan Old Style','Palatino Linotype',Palatino,Georgia,'Times New Roman',serif;font-size:108px;line-height:0.96;letter-spacing:-4px;font-weight:600;white-space:nowrap;color:#1D1917}
    .wordmark .fluent{color:#ED5A2E;font-weight:700;margin-left:2px}
    .tagline{margin-top:22px;font-size:20px;font-weight:750;letter-spacing:4.6px;color:#B9451D;text-transform:uppercase;white-space:nowrap}
    .rule{margin-top:20px;width:108px;height:4px;border-radius:999px;background:linear-gradient(90deg,#F2B93E,#ED5A2E)}
    .subtitle{margin-top:18px;font-size:26px;font-weight:600;letter-spacing:-0.6px;color:rgba(29,25,23,0.78);white-space:nowrap}
  </style></head><body><div class="canvas">
    <div class="mark">${logoMarkSvg}</div>
    <div class="copy">
      <div class="wordmark"><span>Born</span><span class="fluent">Fluent</span></div>
      <div class="tagline">Graded Reader</div>
      <div class="rule"></div>
      <div class="subtitle">Read, listen &amp; review Chinese &amp; Russian</div>
    </div>
  </div></body></html>`;
}

async function generateBrandAssets() {
  console.log('Generating icons and feature graphic...');
  const logoSvg = await fsp.readFile(logoSvgPath, 'utf8');
  const interFontBase64 = (await fsp.readFile(interFontPath)).toString('base64');
  const fullBleedSvg = fullBleedLogoSvg(logoSvg);

  const context = await browser.newContext({
    viewport: { width: 1024, height: 1024 },
    deviceScaleFactor: 1,
    colorScheme: 'light',
  });
  const page = await context.newPage();
  try {
    // App Store icon: 1024x1024, opaque RGB.
    const appIconRaw = await renderIcon(page, fullBleedSvg, 1024);
    const appIcon = encodeOpaqueRgbPng(appIconRaw, 1024, 1024, 'app-store icon');
    const appIconFile = path.join(appStoreDir, 'icon-1024.png');
    await fsp.mkdir(appStoreDir, { recursive: true });
    await fsp.writeFile(appIconFile, appIcon);
    validateOpaqueAsset(appIconFile, appIcon, 1024, 1024, 20000);

    // Google Play icon: 512x512, opaque RGB.
    const playIconRaw = await renderIcon(page, fullBleedSvg, 512);
    const playIcon = encodeOpaqueRgbPng(playIconRaw, 512, 512, 'google-play icon');
    const playIconFile = path.join(playDir, 'icon-512.png');
    await fsp.mkdir(playDir, { recursive: true });
    await fsp.writeFile(playIconFile, playIcon);
    validateOpaqueAsset(playIconFile, playIcon, 512, 512, 8000);

    // Keep the Fastlane icon in sync with the Play listing icon.
    await fsp.mkdir(path.join(repoRoot, 'fastlane/metadata/android/en-US/images'), { recursive: true });
    await fsp.copyFile(
      playIconFile,
      path.join(repoRoot, 'fastlane/metadata/android/en-US/images/icon.png'),
    );

    // Google Play feature graphic: 1024x500, opaque RGB.
    await page.setViewportSize({ width: 1024, height: 500 });
    await page.setContent(featureGraphicHtml(logoSvg, interFontBase64), {
      waitUntil: 'load',
    });
    await page.evaluate(() => document.fonts?.ready);
    await page.waitForTimeout(350);
    const featureRaw = await page.screenshot({ type: 'png' });
    const feature = encodeOpaqueRgbPng(featureRaw, 1024, 500, 'feature graphic');
    const featureFile = path.join(playDir, 'feature-graphic-1024x500.png');
    await fsp.writeFile(featureFile, feature);
    validateOpaqueAsset(featureFile, feature, 1024, 500, 20000);
  } finally {
    await context.close();
  }
}

// ---------------------------------------------------------------------------
// Screenshots
// ---------------------------------------------------------------------------

async function waitForBootSplash(page) {
  await page.waitForFunction(
    () => !document.querySelector('[data-boot-splash="true"]'),
    null,
    { timeout: 20000 },
  );
}

async function settleScreen(page, screen) {
  await waitForBootSplash(page);
  await page.waitForSelector(screen.ready, { state: 'visible', timeout: 20000 });
  await page.evaluate(() => document.fonts?.ready);
  await page.waitForFunction(
    (needles) => {
      const text = (document.body.innerText || '').toLowerCase();
      return needles.every((needle) => text.includes(needle.toLowerCase()));
    },
    screen.expect,
    { timeout: 20000 },
  );
  // All images currently in the viewport must be fully decoded.
  await page.waitForFunction(
    () =>
      [...document.images]
        .filter((img) => {
          const rect = img.getBoundingClientRect();
          return (
            rect.width > 0 &&
            rect.height > 0 &&
            rect.bottom > 0 &&
            rect.top < window.innerHeight
          );
        })
        .every((img) => img.complete && img.naturalWidth > 0),
    null,
    { timeout: 15000 },
  );
  await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(700);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(150);
}

async function assertCleanPage(page, screen) {
  const state = await page.evaluate(() => {
    const isVisible = (el) => {
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      return (
        style.display !== 'none' &&
        style.visibility !== 'hidden' &&
        rect.width > 0 &&
        rect.height > 0
      );
    };
    const overlaySelectors = ['[role="dialog"]', 'dialog[open]', '.modal-open', '.modal-box'];
    const overlays = overlaySelectors.flatMap((selector) =>
      [...document.querySelectorAll(selector)].filter(isVisible),
    ).length;
    const text = document.body.innerText || '';
    const patterns = [
      [/something went wrong/i, 'error message'],
      [/practice is not configured/i, 'practice not configured'],
      [/audio unavailable/i, 'audio unavailable'],
      [/not available\. choose another range/i, 'number game unavailable'],
      [/out of lives/i, 'game over'],
    ];
    const errorPatterns = [];
    for (const [pattern, label] of patterns) {
      if (pattern.test(text)) errorPatterns.push(label);
    }
    const visibleAlerts = [...document.querySelectorAll('[role="alert"], .alert-error')]
      .filter(isVisible)
      .map((el) => (el.textContent || '').trim())
      .filter(Boolean);
    return {
      booting: Boolean(document.querySelector('[data-boot-splash="true"]')),
      overlays,
      errorPatterns,
      visibleAlerts,
      horizontalOverflow: document.documentElement.scrollWidth - window.innerWidth,
    };
  });

  const issues = [];
  if (state.booting) issues.push('boot splash still visible');
  if (state.overlays > 0) issues.push(`${state.overlays} modal/overlay visible`);
  if (state.errorPatterns.length > 0) {
    issues.push(`error text: ${state.errorPatterns.join(', ')}`);
  }
  if (state.visibleAlerts.length > 0) {
    issues.push(`visible alert: ${state.visibleAlerts[0].slice(0, 120)}`);
  }
  if (state.horizontalOverflow > 2) {
    issues.push(`horizontal overflow of ${state.horizontalOverflow}px`);
  }
  if (issues.length > 0) {
    throw new Error(`${screen.name}: ${issues.join('; ')}`);
  }
}

async function logInViaUi(page) {
  const userInput = page.locator('#user_username');
  const passInput = page.locator('#user_password');
  const submit = page.locator('#login-submit');
  await userInput.waitFor({ state: 'visible', timeout: 20000 });
  await userInput.fill(DEMO_USERNAME);
  await passInput.fill(DEMO_PASSWORD);
  await submit.click();
  await page.waitForFunction(() => !location.pathname.startsWith('/users/log-in'), null, {
    timeout: 20000,
  });
  await page.waitForTimeout(1200);
}

async function captureViewport(browserInstance, config, screens, outDir, todayId) {
  console.log(`\nCapturing ${config.label} screenshots (${screens.length})...`);
  await resetApi();
  await fsp.mkdir(outDir, { recursive: true });

  const context = await browserInstance.newContext({
    viewport: config.viewport,
    deviceScaleFactor: config.dsf,
    isMobile: true,
    hasTouch: true,
    locale: 'en-US',
    colorScheme: 'light',
  });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') pageErrors.push(message.text());
  });

  try {
    // Fresh browser context -> first-run language chooser; pick Chinese (default listing).
    await page.goto(`${WEB_BASE}/`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForBootSplash(page);
    if ((await page.locator('#welcome-page').count()) > 0) {
      await page.click('#welcome-language-zh');
      await page.waitForTimeout(600);
    }
    await page.goto(`${WEB_BASE}/users/log-in`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForBootSplash(page);
    await logInViaUi(page);

    const expectedWidth = config.viewport.width * config.dsf;
    const expectedHeight = config.viewport.height * config.dsf;

    for (const screen of screens) {
      const route =
        typeof screen.route === 'function' ? screen.route({ todayId }) : screen.route;
      await page.goto(`${WEB_BASE}${route}`, {
        waitUntil: 'domcontentloaded',
        timeout: 30000,
      });
      await settleScreen(page, screen);
      await assertCleanPage(page, screen);

      const buffer = await page.screenshot({
        type: 'png',
        animations: 'disabled',
        caret: 'hide',
      });
      const file = path.join(outDir, `${screen.name}.png`);
      await fsp.writeFile(file, buffer);
      validateScreenshot(file, buffer, expectedWidth, expectedHeight);
      if (pageErrors.length > 0) {
        console.log(
          `    note: browser console errors on ${screen.name}: ${pageErrors.splice(0, 3).join(' | ')}`,
        );
      }
    }
  } finally {
    await context.close();
  }
}

async function generateScreenshots(browserInstance, todayId) {
  await fsp.rm(path.join(appStoreDir, 'screenshots'), { recursive: true, force: true });
  await fsp.rm(path.join(playDir, 'screenshots'), { recursive: true, force: true });

  await captureViewport(
    browserInstance,
    VIEWPORTS.appStore,
    SCREENS,
    path.join(appStoreDir, 'screenshots'),
    todayId,
  );
  await captureViewport(
    browserInstance,
    VIEWPORTS.playPhone,
    SCREENS,
    path.join(playDir, 'screenshots'),
    todayId,
  );
  await captureViewport(
    browserInstance,
    VIEWPORTS.playTablet,
    SCREENS.filter((screen) => TABLET_SCREEN_NAMES.has(screen.name)),
    path.join(playDir, 'screenshots/tablet'),
    todayId,
  );

  // Keep the Fastlane phone screenshots in sync with the Play listing set.
  const fastlaneShots = path.join(
    repoRoot,
    'fastlane/metadata/android/en-US/images/phoneScreenshots',
  );
  await fsp.mkdir(fastlaneShots, { recursive: true });
  for (const screen of SCREENS) {
    await fsp.copyFile(
      path.join(playDir, 'screenshots', `${screen.name}.png`),
      path.join(fastlaneShots, `${screen.name}.png`),
    );
  }
}

async function main() {
  console.log('Starting mock API and vite preview...');
  await startServers();
  const todayId = await findTodayWordId();

  browser = await chromium.launch();

  await generateBrandAssets();
  await generateScreenshots(browser, todayId);

  console.log(`\nAll store assets generated and validated (${results.length} files):`);
  for (const result of results) {
    const alphaNote = result.kind === 'asset' ? ', no alpha' : '';
    console.log(
      `  ${result.file} — ${result.width}x${result.height}, ${formatBytes(result.bytes)}${alphaNote}`,
    );
  }
}

main()
  .catch((error) => {
    console.error(`\nFailed to generate store assets: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await cleanup();
  });
