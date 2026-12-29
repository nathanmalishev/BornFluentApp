#!/usr/bin/env node
/**
 * Compares mobile-web Russian screenshots against the captured reference RU
 * baseline (plan R6-T2). Reports per-screen pixel diff ratios and writes a
 * report; intentional deviations are listed in
 * screenshots/ru-intentional-deviations.json.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');
const referenceDir =
  process.env.REFERENCE_DIR ||
  path.join(repoRoot, '.claude/plans/russian-language-support/research/ref-ru-screens');
const targetDir = process.env.TARGET_DIR || path.join(repoRoot, 'screenshots/web');
const reportPath =
  process.env.REPORT_PATH || path.join(repoRoot, 'screenshots/reference-ru-report.json');
const threshold = Number(process.env.DIFF_THRESHOLD || '0.30');

const PAIRS = [
  ['01-onboarding-welcome.png', '19-welcome-ru.png'],
  ['02-library-ru-anon.png', '20-library-ru-anon.png'],
  ['10-library-ru-logged-in.png', '21-library-ru.png'],
  ['04-reader-ru.png', '23-reader-ru-coverless.png'],
  ['16-settings-ru.png', '31-settings-ru.png'],
  ['11-vocab-ru.png', '26-vocab-ru.png'],
  ['13-flashcards-ru.png', '28-flashcards-ru.png'],
  ['19-custom-ru-step1.png', '32-custom-ru-step1.png'],
  ['25-community-ru.png', '36-community-ru.png'],
  ['27-car-mode-ru-select.png', '37-car-mode-ru-select.png'],
  ['29-account-ru.png', '38-account-ru.png'],
  ['30-categories-ru.png', '39-categories-ru.png'],
  ['35-attribution.png', '40-attribution.png'],
];

async function loadPng(file) {
  const buf = await fs.readFile(file);
  return PNG.sync.read(buf);
}

async function main() {
  const results = [];
  let failed = 0;
  for (const [refName, targetName] of PAIRS) {
    const refPath = path.join(referenceDir, refName);
    const targetPath = path.join(targetDir, targetName);
    try {
      const ref = await loadPng(refPath);
      const target = await loadPng(targetPath);
      const width = Math.min(ref.width, target.width);
      const height = Math.min(ref.height, target.height);
      const a = new PNG({ width, height });
      const b = new PNG({ width, height });
      PNG.bitblt(ref, a, 0, 0, width, height, 0, 0);
      PNG.bitblt(target, b, 0, 0, width, height, 0, 0);
      const diff = new PNG({ width, height });
      const mismatched = pixelmatch(a.data, b.data, diff.data, width, height, {
        threshold: 0.2,
        includeAA: false,
      });
      const ratio = mismatched / Math.max(1, width * height);
      const ok = ratio <= threshold;
      if (!ok) failed += 1;
      results.push({ reference: refName, target: targetName, ratio, ok });
    } catch (error) {
      results.push({
        reference: refName,
        target: targetName,
        ratio: null,
        ok: false,
        error: String(error?.message || error),
      });
      failed += 1;
    }
  }
  const report = {
    threshold,
    generatedAt: new Date().toISOString(),
    passed: results.filter((r) => r.ok).length,
    failed,
    results,
    intentionalDeviations: 'screenshots/ru-intentional-deviations.json',
  };
  await fs.mkdir(path.dirname(reportPath), { recursive: true });
  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify(report, null, 2));
  if (failed > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
