#!/usr/bin/env node
/**
 * Captures the canonical screen list from the Android emulator (393×852dp @3x
 * via `wm size 1179x2556` + `wm density 480`).
 *
 * Uses cold launches (`am start -S -a VIEW -d <url>`) so the launch URL is
 * consumed deterministically on boot, mirroring the iOS capture flow.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCREENS } from '../screens.mjs';
import { PNG } from 'pngjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');
const appDir = path.resolve(here, '../..');
const outDir = process.env.OUT_DIR || path.join(repoRoot, 'screenshots/android');
const pkg = 'dev.bornfluent.app';
const apkPath =
  process.env.ANDROID_APK_PATH || path.join(appDir, 'android/app/build/outputs/apk/debug/app-debug.apk');
const sdkPath = process.env.ANDROID_HOME || '/opt/homebrew/share/android-commandlinetools';
const adb = process.env.ADB || path.join(sdkPath, 'platform-tools/adb');

function sh(cmd, args, opts = {}) {
  return execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', ...opts });
}
function adbSh(args, opts = {}) {
  return sh(adb, args, opts);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function screenshot(file) {
  const buf = execFileSync(adb, ['exec-out', 'screencap', '-p'], { maxBuffer: 64 * 1024 * 1024 });
  fs.writeFileSync(file, buf);
}

function snapBuffer() {
  return execFileSync(adb, ['exec-out', 'screencap', '-p'], { maxBuffer: 64 * 1024 * 1024 });
}

/** Heuristic: wait until the screenshot has rendered UI content (not just the dark splash). */
async function waitForRendered(file, maxMs = 22000) {
  const start = Date.now();
  let lastPng = null;
  while (Date.now() - start < maxMs) {
    const buf = snapBuffer();
    let colors = 0;
    let bright = 0;
    try {
      const png = PNG.sync.read(buf);
      const seen = new Set();
      for (let y = 0; y < png.height; y += 9) {
        for (let x = 0; x < png.width; x += 9) {
          const i = (png.width * y + x) << 2;
          const r = png.data[i], g = png.data[i + 1], b = png.data[i + 2];
          const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
          seen.add(key);
          if (r + g + b > 220) bright += 1;
        }
      }
      colors = seen.size;
      bright = bright / ((png.width / 9) * (png.height / 9));
    } catch {
      await sleep(400);
      continue;
    }
    lastPng = buf;
    if (colors > 24 && bright > 0.004) {
      await sleep(600);
      fs.writeFileSync(file, lastPng);
      return;
    }
    await sleep(500);
  }
  fs.writeFileSync(file, lastPng || snapBuffer());
}

async function launchWithUrl(url, minWaitMs = 5200, cold = false) {
  const escaped = url.replace(/&/g, '\\&');
  if (cold) {
    try {
      adbSh(['shell', 'am', 'force-stop', pkg]);
    } catch {
      /* ignore */
    }
  }
  adbSh(['shell', 'am', 'start', '-W', '-a', 'android.intent.action.VIEW', '-d', escaped, pkg]);
  await sleep(minWaitMs);
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  adbSh(['shell', 'wm', 'size', '1179x2556']);
  adbSh(['shell', 'wm', 'density', '480']);
  adbSh(['shell', 'settings', 'put', 'system', 'screen_off_timeout', '1800000']);
  adbSh(['shell', 'svc', 'power', 'stayon', 'true']);
  adbSh(['shell', 'settings', 'put', 'global', 'window_animation_scale', '0']);
  adbSh(['shell', 'settings', 'put', 'global', 'transition_animation_scale', '0']);
  adbSh(['shell', 'settings', 'put', 'global', 'animator_duration_scale', '0']);
  if (!fs.existsSync(apkPath)) throw new Error(`APK not found at ${apkPath}`);
  sh(adb, ['install', '-r', apkPath], { stdio: 'inherit' });
  adbSh(['shell', 'pm', 'clear', pkg]);
  try {
    adbSh(['shell', 'pm', 'grant', pkg, 'android.permission.POST_NOTIFICATIONS']);
    adbSh(['shell', 'pm', 'grant', pkg, 'android.permission.RECORD_AUDIO']);
  } catch {
    /* optional */
  }
  try {
    adbSh(['shell', 'input', 'keyevent', 'KEYCODE_WAKEUP']);
  } catch {
    /* ignore */
  }

  const routeUrl = (route) => `bornfluent://open?path=${encodeURIComponent(route)}`;

  await launchWithUrl(`bornfluent://screenshot?action=setLanguage&language=zh&then=${encodeURIComponent('/')}`, 5500);
  await waitForRendered(path.join(outDir, '01-library-signed-out.png'));
  console.log('[android] 01-library-signed-out');

  for (const screen of SCREENS.filter((s) => !s.auth && s.name !== '01-library-signed-out')) {
    if (screen.freshInstall) {
      await launchWithUrl(
        `bornfluent://screenshot?action=resetLanguage&then=${encodeURIComponent(screen.route)}`,
        5200,
      );
    } else {
      await launchWithUrl(
        `bornfluent://screenshot?action=setLanguage&language=${screen.language || 'zh'}&then=${encodeURIComponent(screen.route)}`,
        5200,
      );
    }
    await waitForRendered(path.join(outDir, `${screen.name}.png`), 14000);
    console.log(`[android] ${screen.name}`);
  }

  for (const screen of SCREENS.filter((s) => s.auth)) {
    if (screen.name === '04-library') {
      await launchWithUrl(`bornfluent://screenshot?action=setLanguage&language=zh&then=${encodeURIComponent('/')}`, 3000);
      await launchWithUrl(`bornfluent://screenshot?action=login&then=${encodeURIComponent('/')}`, 7500);
    } else {
      await launchWithUrl(routeUrl(screen.route), screen.route.startsWith('/community') || screen.route.startsWith('/custom') ? 1600 : 1200);
    }
    await waitForRendered(path.join(outDir, `${screen.name}.png`), 18000);
    console.log(`[android] ${screen.name}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
