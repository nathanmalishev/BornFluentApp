#!/usr/bin/env node
/** Adds local Capacitor plugins (native/) to generated capacitor.config.json files after `cap sync`. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'app');
const localPlugins = ['BornFluentAudioPlugin'];
const files = [
  path.join(root, 'ios/App/App/capacitor.config.json'),
  path.join(root, 'android/app/src/main/assets/capacitor.config.json'),
];
for (const f of files) {
  if (!fs.existsSync(f)) continue;
  let json;
  try { json = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { continue; }
  json.packageClassList = Array.from(new Set([...(json.packageClassList || []), ...localPlugins]));
  fs.writeFileSync(f, JSON.stringify(json, null, '\t') + '\n');
  console.log('patched', path.relative(root, f));
}
