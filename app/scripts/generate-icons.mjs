#!/usr/bin/env node
/**
 * Generates BornFluent app icons + splash images for iOS and Android from the
 * brand mark SVG (public/images/logo-mark.svg) using Playwright/Chromium.
 */
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(here, '..');
const logoPath = path.join(appDir, 'public/images/logo-mark.svg');
const logoSvg = fs.readFileSync(logoPath, 'utf8');
const tmpDir = path.join(appDir, 'build/icons');
fs.mkdirSync(tmpDir, { recursive: true });

const BG = '#1c1a17';

function html({ width, height, logoSize, bg, transparent = false }) {
  return `<!doctype html><html><head><style>
*{margin:0;padding:0;box-sizing:border-box}
body{width:${width}px;height:${height}px;background:${transparent ? 'transparent' : bg};display:flex;align-items:center;justify-content:center;overflow:hidden}
svg{width:${logoSize}px;height:${logoSize}px;display:block}
</style></head><body>${logoSvg}</body></html>`;
}

async function render(page, file, { width, height, logoSize, bg = BG, transparent = false }) {
  await page.setViewportSize({ width, height });
  await page.setContent(html({ width, height, logoSize, bg, transparent }));
  await page.screenshot({ path: file, omitBackground: transparent });
}

function sipsResize(src, dst, width, height) {
  execFileSync('sips', ['-z', String(height), String(width), src, '--out', dst], { stdio: 'ignore' });
}

function sipsDims(file) {
  const out = execFileSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', file], { encoding: 'utf8' });
  const w = Number(/pixelWidth:\s*(\d+)/.exec(out)?.[1]);
  const h = Number(/pixelHeight:\s*(\d+)/.exec(out)?.[1]);
  return { w, h };
}

async function main() {
  const browser = await chromium.launch();
  const page = await browser.newPage({ deviceScaleFactor: 1 });

  // Master app icon (1024x1024): dark background + brand mark.
  const iconMaster = path.join(tmpDir, 'icon-1024.png');
  await render(page, iconMaster, { width: 1024, height: 1024, logoSize: 700 });

  // iOS AppIcon (single 1024 universal).
  const iosIcon = path.join(appDir, 'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png');
  fs.copyFileSync(iconMaster, iosIcon);
  console.log('ios icon ->', iosIcon);

  // iOS splash images (uniform dark + centered logo).
  const iosSplashDir = path.join(appDir, 'ios/App/App/Assets.xcassets/Splash.imageset');
  for (const f of fs.readdirSync(iosSplashDir)) {
    if (!f.endsWith('.png')) continue;
    const target = path.join(iosSplashDir, f);
    const { w } = sipsDims(target);
    const splash = path.join(tmpDir, `ios-splash-${w}.png`);
    await render(page, splash, { width: w, height: w, logoSize: Math.round(w * 0.2) });
    fs.copyFileSync(splash, target);
    console.log('ios splash ->', f, w);
  }

  // Android legacy + adaptive icons.
  const resDir = path.join(appDir, 'android/app/src/main/res');
  const densities = [
    ['mdpi', 48, 108],
    ['hdpi', 72, 162],
    ['xhdpi', 96, 216],
    ['xxhdpi', 144, 324],
    ['xxxhdpi', 192, 432],
  ];
  const fgMaster = path.join(tmpDir, 'android-foreground-432.png');
  await render(page, fgMaster, { width: 432, height: 432, logoSize: 250, transparent: true });
  for (const [density, legacy, fg] of densities) {
    const dir = path.join(resDir, `mipmap-${density}`);
    if (!fs.existsSync(dir)) continue;
    sipsResize(iconMaster, path.join(dir, 'ic_launcher.png'), legacy, legacy);
    sipsResize(iconMaster, path.join(dir, 'ic_launcher_round.png'), legacy, legacy);
    sipsResize(fgMaster, path.join(dir, 'ic_launcher_foreground.png'), fg, fg);
    console.log('android mipmap', density);
  }
  fs.writeFileSync(
    path.join(resDir, 'values/ic_launcher_background.xml'),
    `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#1C1A17</color>
</resources>
`,
  );

  // Android splash screens (portrait/landscape densities): dark + centered logo.
  const splashDirs = fs
    .readdirSync(resDir)
    .filter((d) => d.startsWith('drawable-port-') || d.startsWith('drawable-land-'));
  for (const dirName of splashDirs) {
    const dir = path.join(resDir, dirName);
    const file = path.join(dir, 'splash.png');
    if (!fs.existsSync(file)) continue;
    const { w, h } = sipsDims(file);
    // Render at a 4x-reduced canvas size to keep it fast, then upscale.
    const rw = Math.round(w / 4);
    const rh = Math.round(h / 4);
    const tmp = path.join(tmpDir, `android-splash-${dirName}.png`);
    await render(page, tmp, { width: rw, height: rh, logoSize: Math.round(rw * 0.3) });
    sipsResize(tmp, file, w, h);
  }
  console.log('android splash done');

  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
