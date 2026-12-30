#!/usr/bin/env node
/**
 * Generates all BornFluent brand raster assets from the canonical
 * "Paper & Ink" mark (public/images/logo-mark.svg) using Playwright/Chromium:
 *
 *   iOS AppIcon + splash images
 *   Android legacy / round / adaptive launcher icons + splash screens
 *   Web apple-touch-icon, favicon.svg, favicon.ico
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
// Full-bleed variant of the mark: the rounded tile fills the whole canvas so
// iOS/Android can apply their own masks without exposing transparent padding.
function fullBleedSvg(scale = 1) {
  let svg = logoSvg.replace(
    /<rect x="8" y="8" width="496" height="496" rx="116"/g,
    '<rect x="0" y="0" width="512" height="512"',
  );
  if (scale !== 1) {
    const marker = '<g id="bf-art">';
    if (!svg.includes(marker)) throw new Error('logo-mark.svg is missing <g id="bf-art">');
    svg = svg.replace(
      marker,
      `<g id="bf-art" transform="translate(256 256) scale(${scale}) translate(-256 -256)">`,
    );
  }
  return svg;
}
const logoFullBleed = fullBleedSvg();
const logoAdaptive = fullBleedSvg(0.92);
const tmpDir = path.join(appDir, 'build/icons');
fs.mkdirSync(tmpDir, { recursive: true });

const BG = '#fff8fb';
const PAPER = '#F8EAD4';

function html({ width, height, logoSize, bg, transparent = false, svg = logoSvg, radius = 0 }) {
  return `<!doctype html><html><head><style>
*{margin:0;padding:0;box-sizing:border-box}
html,body{background:transparent}
.wrap{width:${width}px;height:${height}px;background:${transparent ? 'transparent' : bg};display:flex;align-items:center;justify-content:center;overflow:hidden;border-radius:${radius}}
svg{width:${logoSize}px;height:${logoSize}px;display:block}
</style></head><body><div class="wrap">${svg}</div></body></html>`;
}

async function render(page, file, { width, height, logoSize, bg = BG, transparent = false, svg, radius }) {
  await page.setViewportSize({ width, height });
  await page.setContent(html({ width, height, logoSize, bg, transparent, svg, radius }));
  await page.evaluate(() => document.fonts?.ready);
  const buffer = await page.screenshot({ path: file, omitBackground: true });
  return buffer;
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

/** Packs PNG images into a Windows .ico (PNG-compressed entries). */
function encodeIco(entries) {
  const count = entries.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(count, 4);
  const dir = Buffer.alloc(16 * count);
  let offset = 6 + 16 * count;
  entries.forEach(({ size, buffer }, i) => {
    const o = i * 16;
    dir.writeUInt8(size >= 256 ? 0 : size, o);
    dir.writeUInt8(size >= 256 ? 0 : size, o + 1);
    dir.writeUInt8(0, o + 2);
    dir.writeUInt8(0, o + 3);
    dir.writeUInt16LE(1, o + 4);
    dir.writeUInt16LE(32, o + 6);
    dir.writeUInt32LE(buffer.length, o + 8);
    dir.writeUInt32LE(offset, o + 12);
    offset += buffer.length;
  });
  return Buffer.concat([header, dir, ...entries.map((e) => e.buffer)]);
}


async function main() {
  const browser = await chromium.launch();
  const page = await browser.newPage({ deviceScaleFactor: 1 });

  // Keep the tab icon SVG in sync with the canonical mark.
  fs.copyFileSync(logoPath, path.join(appDir, 'public/favicon.svg'));

  // Master app icon (1024x1024): full-bleed paper tile (OS applies the mask).
  const iconMaster = path.join(tmpDir, 'icon-1024.png');
  await render(page, iconMaster, {
    width: 1024,
    height: 1024,
    logoSize: 1024,
    bg: PAPER,
    svg: logoFullBleed,
  });

  // Web apple-touch-icon (180x180): also full-bleed so iOS rounds it itself.
  const appleTouchIcon = path.join(appDir, 'public/apple-touch-icon.png');
  await render(page, appleTouchIcon, {
    width: 180,
    height: 180,
    logoSize: 180,
    bg: PAPER,
    svg: logoFullBleed,
  });
  console.log('apple-touch-icon ->', appleTouchIcon);

  // Round Android legacy icon: same full-bleed art clipped to a circle.
  const roundIconMaster = path.join(tmpDir, 'icon-round-1024.png');
  await render(page, roundIconMaster, {
    width: 1024,
    height: 1024,
    logoSize: 1024,
    bg: PAPER,
    svg: logoFullBleed,
    radius: '50%',
  });

  // iOS AppIcon (single 1024 universal).
  const iosIcon = path.join(appDir, 'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png');
  fs.copyFileSync(iconMaster, iosIcon);
  console.log('ios icon ->', iosIcon);

  // iOS splash images (soft-white + centered mark).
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
  // Adaptive foreground: full-bleed paper tile with the mark kept inside the
  // 66% safe zone, so any launcher mask crops only paper.
  const fgMaster = path.join(tmpDir, 'android-foreground-432.png');
  await render(page, fgMaster, {
    width: 432,
    height: 432,
    logoSize: 432,
    bg: PAPER,
    svg: logoAdaptive,
  });
  for (const [density, legacy, fg] of densities) {
    const dir = path.join(resDir, `mipmap-${density}`);
    if (!fs.existsSync(dir)) continue;
    sipsResize(iconMaster, path.join(dir, 'ic_launcher.png'), legacy, legacy);
    sipsResize(roundIconMaster, path.join(dir, 'ic_launcher_round.png'), legacy, legacy);
    sipsResize(fgMaster, path.join(dir, 'ic_launcher_foreground.png'), fg, fg);
    console.log('android mipmap', density);
  }
  fs.writeFileSync(
    path.join(resDir, 'values/ic_launcher_background.xml'),
    `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">${PAPER}</color>
</resources>
`,
  );

  // Android splash screens (portrait/landscape densities): soft-white + centered mark.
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

  // Web favicons (multi-size .ico with PNG entries).
  const icoEntries = [];
  for (const size of [16, 32, 48, 64]) {
    const tmp = path.join(tmpDir, `favicon-${size}.png`);
    const buffer = await render(page, tmp, {
      width: size,
      height: size,
      logoSize: size,
      transparent: true,
      svg: logoSvg,
    });
    icoEntries.push({ size, buffer });
  }
  fs.writeFileSync(path.join(appDir, 'public/favicon.ico'), encodeIco(icoEntries));
  console.log('favicon.ico -> multi-size');

  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
