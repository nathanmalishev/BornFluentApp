#!/usr/bin/env node
/**
 * Captures the canonical screen list from the iOS simulator.
 *
 * Uses cold launches with the BF_SCREENSHOT_URL environment variable (read by
 * the BornFluentAudio plugin's `getScreenshotUrl` method) so no system
 * "Open in BornFluent?" confirmation dialog interferes.
 *
 * Requires: a screenshot-mode build (VITE_SCREENSHOT_MODE=1 with
 * VITE_API_BASE_URL=http://localhost:8787 so the app talks to the mock) at
 * build/ios/Build/Products/Debug-iphonesimulator/App.app, an iPhone 15 Pro
 * simulator, and the mock API reachable at http://localhost:8787.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCREENS } from '../screens.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');
const appDir = path.resolve(here, '../..');
const outDir = process.env.OUT_DIR || path.join(repoRoot, 'screenshots/ios');
const bundleId = 'dev.bornfluent.app';
const appPath =
  process.env.IOS_APP_PATH || path.join(appDir, 'build/ios/Build/Products/Debug-iphonesimulator/App.app');

function sh(cmd, args, opts = {}) {
  return execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', ...opts });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findSimulator() {
  if (process.env.IOS_UDID) return process.env.IOS_UDID;
  const out = sh('xcrun', ['simctl', 'list', 'devices', 'available']);
  let runtime = '';
  let candidate = null;
  for (const line of out.split('\n')) {
    const rt = line.match(/^-- (.+) --$/);
    if (rt) runtime = rt[1];
    if (line.includes('iPhone 15 Pro (') && !line.includes('Max')) {
      const m = line.match(/\(([0-9A-F-]{36})\)/);
      if (m) {
        candidate = m[1];
        if (runtime.includes('17.4') || runtime.includes('17.5')) return candidate;
      }
    }
  }
  if (!candidate) throw new Error('No iPhone 15 Pro simulator found');
  return candidate;
}

function screenshot(udid, file) {
  sh('xcrun', ['simctl', 'io', udid, 'screenshot', '--type=png', file]);
}

function launchWithUrl(udid, url, waitMs) {
  try {
    sh('xcrun', ['simctl', 'terminate', udid, bundleId]);
  } catch {
    /* not running */
  }
  const env = { ...process.env, SIMCTL_CHILD_BF_SCREENSHOT_URL: url };
  sh('xcrun', ['simctl', 'launch', udid, bundleId], { env });
  return sleep(waitMs);
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  const udid = findSimulator();
  console.log(`[ios] simulator ${udid}`);
  try {
    sh('xcrun', ['simctl', 'boot', udid]);
  } catch {
    /* already booted */
  }
  sh('xcrun', ['simctl', 'bootstatus', udid, '-b']);
  try {
    sh('xcrun', ['simctl', 'ui', udid, 'appearance', 'dark']);
  } catch {
    /* ignore */
  }
  try {
    sh('xcrun', ['simctl', 'status_bar', udid, 'override', '--time', '9:41', '--batteryState', 'charged', '--batteryLevel', '100', '--wifiBars', '3', '--cellularBars', '4']);
  } catch {
    /* optional */
  }
  if (!fs.existsSync(appPath)) throw new Error(`App bundle not found at ${appPath}`);
  try {
    sh('xcrun', ['simctl', 'terminate', udid, bundleId]);
  } catch {
    /* ignore */
  }
  try {
    sh('xcrun', ['simctl', 'uninstall', udid, bundleId]);
  } catch {
    /* not installed */
  }
  sh('xcrun', ['simctl', 'install', udid, appPath]);

  const routeUrl = (route) => `bornfluent://open?path=${encodeURIComponent(route)}`;

  // Fresh install, no session yet: first cold start is slow (webview boot).
  await launchWithUrl(udid, `bornfluent://screenshot?action=setLanguage&language=zh&then=${encodeURIComponent('/')}`, 9000);
  screenshot(udid, path.join(outDir, '01-library-signed-out.png'));
  console.log('[ios] 01-library-signed-out');

  for (const screen of SCREENS.filter((s) => !s.auth && s.name !== '01-library-signed-out')) {
    if (screen.freshInstall) {
      await launchWithUrl(
        udid,
        `bornfluent://screenshot?action=resetLanguage&then=${encodeURIComponent(screen.route)}`,
        6000,
      );
    } else {
      await launchWithUrl(
        udid,
        `bornfluent://screenshot?action=setLanguage&language=${screen.language || 'zh'}&then=${encodeURIComponent(screen.route)}`,
        screen.route.startsWith('/users') ? 6000 : 5000,
      );
    }
    screenshot(udid, path.join(outDir, `${screen.name}.png`));
    console.log(`[ios] ${screen.name}`);
  }

  // Log in as seeded demo user (hydrates sync state), capture Library.
  for (const screen of SCREENS.filter((s) => s.auth)) {
    if (screen.name === '04-library') {
      await launchWithUrl(udid, `bornfluent://screenshot?action=setLanguage&language=zh&then=${encodeURIComponent('/')}`, 3000);
      await launchWithUrl(udid, `bornfluent://screenshot?action=login&then=${encodeURIComponent('/')}`, 8000);
    } else {
      const slow = screen.route.startsWith('/community') || screen.route.startsWith('/custom');
      await launchWithUrl(udid, routeUrl(screen.route), slow ? 6500 : 5500);
    }
    screenshot(udid, path.join(outDir, `${screen.name}.png`));
    console.log(`[ios] ${screen.name}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
