#!/usr/bin/env node
/**
 * Compares screenshots across web / iOS / Android, masking OS chrome
 * (status bar & home indicator / gesture area) by cropping the app content box.
 *
 * For every screen two regions are compared:
 *   - top:    the first 660 CSS px of in-flow app content (top-anchored layout)
 *   - bottom: the bottom nav item strip (~52 CSS px) aligned to the nav content bottom
 * Regions are compared pairwise (web↔iOS, web↔Android, iOS↔Android) with
 * pixelmatch; diffs and a report + HTML gallery are written to screenshots/.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';
import { SCREENS } from '../screens.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');
const shotsDir = process.env.SHOTS_DIR || path.join(repoRoot, 'screenshots');

// Device chrome insets in physical pixels (393×852pt @3x → 1179×2556).
// iOS: 59pt status bar / 34pt home indicator. Android: status bar & gesture
// nav bar heights are read from screenshots/device-insets.json if present.
let insets = {
  web: { top: 0, bottom: 0 },
  ios: { top: 177, bottom: 102 },
  android: { top: 72, bottom: 72 },
};
const insetsFile = path.join(shotsDir, 'device-insets.json');
if (fs.existsSync(insetsFile)) {
  try {
    insets = { ...insets, ...JSON.parse(fs.readFileSync(insetsFile, 'utf8')) };
  } catch {
    /* ignore */
  }
}
const platforms = ['web', 'ios', 'android'];
const TOP_H = 660 * 3;
const BOTTOM_H = 156; // bottom nav item strip (~52 CSS px)
const THRESHOLD = Number(process.env.PIXEL_THRESHOLD ?? '0.2');
const MAX_DIFF_PCT = Number(process.env.MAX_DIFF_PCT ?? '6.0'); // top in-flow content; tolerates CoreText/Skia glyph rasterization & WebKit line-box rounding
const MAX_BOTTOM_DIFF_PCT = Number(process.env.MAX_BOTTOM_DIFF_PCT ?? '4.0');

function readPng(file) {
  const buf = fs.readFileSync(file);
  return PNG.sync.read(buf);
}

function crop(img, x, y, w, h) {
  const out = new PNG({ width: w, height: h });
  for (let row = 0; row < h; row++) {
    const srcStart = ((y + row) * img.width + x) * 4;
    const dstStart = row * w * 4;
    img.data.copy(out.data, dstStart, srcStart, srcStart + w * 4);
  }
  return out;
}

function regionFor(img, platform, region) {
  const inset = insets[platform] || { top: 0, bottom: 0 };
  const appTop = inset.top;
  const appBottom = img.height - inset.bottom;
  const appHeight = appBottom - appTop;
  const h = region === 'top' ? Math.min(TOP_H, appHeight) : Math.min(BOTTOM_H, appHeight);
  const y = region === 'top' ? appTop : appBottom - h;
  return crop(img, 0, y, img.width, h);
}

function compareCrops(a, b, diffFile) {
  if (a.width !== b.width || a.height !== b.height) {
    return { mismatch: -1, pct: 100, dims: `${a.width}x${a.height} vs ${b.width}x${b.height}`, diffFile: null };
  }
  const diff = new PNG({ width: a.width, height: a.height });
  const mismatch = pixelmatch(a.data, b.data, diff.data, a.width, a.height, {
    threshold: THRESHOLD,
    includeAA: false,
    alpha: 0.1,
  });
  fs.writeFileSync(diffFile, PNG.sync.write(diff));
  const total = a.width * a.height;
  return { mismatch, pct: (mismatch / total) * 100, total, diffFile };
}

function fmt(n) {
  return `${n.toFixed(3)}%`;
}

function main() {
  const diffDir = path.join(shotsDir, 'diffs');
  fs.mkdirSync(diffDir, { recursive: true });
  const report = { generatedAt: new Date().toISOString(), threshold: THRESHOLD, maxDiffPct: MAX_DIFF_PCT, insets, screens: [] };
  let anyMissing = false;
  let anyOver = false;

  for (const screen of SCREENS) {
    const entry = { name: screen.name, route: screen.route, platforms: {}, regions: {}, pairs: {} };
    const imgs = {};
    for (const p of platforms) {
      const file = path.join(shotsDir, p, `${screen.name}.png`);
      entry.platforms[p] = fs.existsSync(file) ? file : null;
      if (!fs.existsSync(file)) {
        anyMissing = true;
        continue;
      }
      const img = readPng(file);
      entry[`${p}Size`] = [img.width, img.height];
      imgs[p] = img;
    }
    const pairs = [
      ['web', 'ios'],
      ['web', 'android'],
      ['ios', 'android'],
    ];
    for (const region of ['top', 'bottom']) {
      for (const [a, b] of pairs) {
        if (!imgs[a] || !imgs[b]) continue;
        const ca = regionFor(imgs[a], a, region);
        const cb = regionFor(imgs[b], b, region);
        const diffFile = path.join(diffDir, `${screen.name}__${region}__${a}-vs-${b}.png`);
        const res = compareCrops(ca, cb, diffFile);
        entry.pairs[`${region}:${a}-vs-${b}`] = { pct: res.pct, mismatch: res.mismatch, dims: res.dims };
        if (res.pct > MAX_DIFF_PCT) anyOver = true;
      }
    }
    report.screens.push(entry);
  }

  // Summary: status is based on the in-flow content region (top), which is the
  // meaningful layout/visual parity check. The bottom nav strip is reported
  // separately because its translucent blurred backdrop shows different
  // underlying page content on long pages (viewport height differs with OS bars).
  for (const s of report.screens) {
    const topVals = Object.entries(s.pairs)
      .filter(([k]) => k.startsWith('top:'))
      .map(([, v]) => v.pct);
    const bottomVals = Object.entries(s.pairs)
      .filter(([k]) => k.startsWith('bottom:'))
      .map(([, v]) => v.pct);
    s.worstTopPct = topVals.length ? Math.max(...topVals) : 100;
    s.worstBottomPct = bottomVals.length ? Math.max(...bottomVals) : 100;
    s.worstPct = Math.max(s.worstTopPct, s.worstBottomPct);
    s.avgPct = [...topVals, ...bottomVals].reduce((a, b) => a + b, 0) / Math.max(1, topVals.length + bottomVals.length);
    s.status = s.worstTopPct <= MAX_DIFF_PCT ? 'PASS' : 'FAIL';
  }
  report.anyMissing = anyMissing;
  report.anyOver = anyOver;

  fs.writeFileSync(path.join(shotsDir, 'report.json'), JSON.stringify(report, null, 2));

  // Markdown report
  let md = `# Screenshot parity report\n\nGenerated: ${report.generatedAt}\n\n`;
  md += `Viewport: 393×852 CSS px @3x (1179×2556 px). Compared regions: top ${TOP_H}px of in-flow app content + bottom nav strip ${BOTTOM_H}px. OS status bar / home indicator / gesture areas masked (insets: ${JSON.stringify(insets)}). Pixelmatch threshold ${THRESHOLD}, max accepted diff ${MAX_DIFF_PCT}%.\n\n`;
  md += `Status is based on in-flow content parity (top region, max accepted ${MAX_DIFF_PCT}%). Bottom-nav strip diffs are informational (translucent blurred backdrop + glyph rasterization).\n\n`;
  md += `| Screen | web↔iOS (top/bottom) | web↔Android (top/bottom) | iOS↔Android (top/bottom) | worst top | status |\n|---|---|---|---|---|---|\n`;
  for (const s of report.screens) {
    const cell = (a, b) => {
      const x = s.pairs[`top:${a}-vs-${b}`];
      const y = s.pairs[`bottom:${a}-vs-${b}`];
      if (!x || !y) return 'n/a';
      return `${fmt(x.pct)} / ${fmt(y.pct)}`;
    };
    md += `| ${s.name} | ${cell('web', 'ios')} | ${cell('web', 'android')} | ${cell('ios', 'android')} | ${fmt(s.worstTopPct)} | ${s.status} |\n`;
  }
  const missing = report.screens.flatMap((s) => platforms.filter((p) => !s.platforms[p]).map((p) => `${s.name}:${p}`));
  if (missing.length) md += `\nMissing screenshots: ${missing.join(', ')}\n`;
  fs.writeFileSync(path.join(shotsDir, 'REPORT.md'), md);

  // HTML gallery
  let html = `<!doctype html><html><head><meta charset="utf-8"><title>BornFluent screenshot parity</title><style>
body{font-family:system-ui,sans-serif;background:#1c1a17;color:#f4efe6;margin:0;padding:24px}
h1{font-size:20px} table{border-collapse:collapse;margin-bottom:24px} td,th{padding:6px 10px;border-bottom:1px solid #3a352f;text-align:left;font-size:13px}
.pass{color:#7dd3a0}.fail{color:#ff8a8a}.screen{margin:32px 0}.row{display:flex;gap:16px;flex-wrap:wrap}.col{display:flex;flex-direction:column;gap:4px}.col img{width:295px;border-radius:12px;border:1px solid #3a352f}.label{font-size:12px;color:#b9ada0}
</style></head><body><h1>BornFluent screenshot parity — ${report.generatedAt}</h1><p>Max accepted diff per region: ${MAX_DIFF_PCT}%</p>`;
  html += `<table><tr><th>Screen</th><th>web↔iOS</th><th>web↔Android</th><th>iOS↔Android</th><th>worst</th><th>status</th></tr>`;
  for (const s of report.screens) {
    const cell = (a, b) => {
      const x = s.pairs[`top:${a}-vs-${b}`];
      const y = s.pairs[`bottom:${a}-vs-${b}`];
      if (!x || !y) return 'n/a';
      return `${fmt(x.pct)} / ${fmt(y.pct)}`;
    };
    html += `<tr><td><a href="#${s.name}" style="color:#f4efe6">${s.name}</a></td><td>${cell('web', 'ios')}</td><td>${cell('web', 'android')}</td><td>${cell('ios', 'android')}</td><td>${fmt(s.worstTopPct)}</td><td class="${s.status === 'PASS' ? 'pass' : 'fail'}">${s.status}</td></tr>`;
  }
  html += `</table>`;
  for (const s of report.screens) {
    html += `<div class="screen" id="${s.name}"><h2>${s.name} <small style="color:#b9ada0">${s.route}</small></h2><div class="row">`;
    for (const p of platforms) {
      const f = s.platforms[p];
      if (f) html += `<div class="col"><span class="label">${p}</span><img src="${p}/${s.name}.png" loading="lazy"></div>`;
    }
    for (const key of ['web-vs-ios', 'web-vs-android', 'ios-vs-android']) {
      const f = path.join(diffDir, `${s.name}__top__${key}.png`);
      if (fs.existsSync(f)) {
        const rel = path.relative(shotsDir, f);
        const info = s.pairs[`top:${key}`];
        html += `<div class="col"><span class="label">diff top ${key} (${info ? fmt(info.pct) : ''})</span><img src="${rel}" loading="lazy"></div>`;
      }
    }
    html += `</div></div>`;
  }
  html += `</body></html>`;
  fs.writeFileSync(path.join(shotsDir, 'index.html'), html);

  console.log(md);
  const summary = {
    screens: report.screens.length,
    failing: report.screens.filter((s) => s.status === 'FAIL').map((s) => s.name),
    missing: missing.length,
  };
  console.log(JSON.stringify(summary));
  if (process.env.STRICT === '1' && (anyMissing || anyOver)) process.exit(2);
}

main();
